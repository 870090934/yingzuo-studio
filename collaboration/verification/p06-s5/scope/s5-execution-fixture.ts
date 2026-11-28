import { historyFields, type ExecutionAdapter } from './p06-execution-adapter';
import type { NativeImage, NativeJob } from '../shared/types';

type Handoff = { id:string; kind:'reverse'|'generate'; prompt:string; ratio:string; images:NativeImage[] };
const captures:Handoff[] = [];
const queries:string[] = [];
const canceled:string[] = [];
const uploaded:{key:string; size:number; type:string}[] = [];
const results = new Map<string,NativeJob>();
const outputBlobs = new Map<string,Blob>();
const deniedAssetIds = new Set<string>();
const hiddenSentIds = new Set<string>();
const hiddenFrozenIds = new Set<string>();
const switches = { deny:false, hideMetadata:false, hideHistoryIdentity:false, noRoles:false, holdUpload:false, holdQueries:false };
let unblockUpload:(() => void)|undefined;
let revision=1;
const reverseText = '隔离桥接返回本轮反推 ED16';

async function digest(blob:Blob){
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function fixtureImage(index:number){
  const canvas=new OffscreenCanvas(5,4), ctx=canvas.getContext('2d')!;
  ctx.fillStyle=['#a75c34','#245e98','#66983a'][index%3];
  ctx.fillRect(0,0,canvas.width,canvas.height);
  return canvas.convertToBlob({type:'image/png'});
}
const bridge:ExecutionAdapter['bridge'] = {
  async upload(blob){
    const key=await digest(blob);
    uploaded.push({key,size:blob.size,type:blob.type});
    if(switches.holdUpload)await new Promise<void>(resolve=>{unblockUpload=resolve;});
    return key;
  },
  async submit(id,kind,prompt,images,ratio){
    if(results.has(id))throw Error('S5 fixture observed a duplicate channel submission');
    if(images.some(image=>!uploaded.some(row=>row.key===image.key)))throw Error('S5 fixture did not receive image bytes');
    captures.push({id,kind,prompt,ratio,images:structuredClone(images)});
    const ack:NativeJob={id,kind,state:'queued',stage:'隔离通道已收件',createdAt:Date.now(),
      ...(!switches.noRoles?{inputRoles:structuredClone(images)}:{})};
    if(kind==='reverse') {
      results.set(id,{...ack,state:'done',text:reverseText});
    } else {
      const blob=await fixtureImage(captures.length);
      const key=await digest(blob);
      outputBlobs.set(key,blob);
      results.set(id,{...ack,state:'done',outputs:[{key,mime:blob.type,size:blob.size}]});
    }
    return ack;
  },
  async query(id){
    queries.push(id);
    const result=results.get(id);
    if(!result)throw Error('S5 fixture cannot query an unknown attempt');
    return switches.holdQueries&&result.state!=='cancelled'?{...result,state:'running',stage:'隔离通道暂挂'}:result;
  },
  async cancel(id){
    canceled.push(id);
    const existing=results.get(id);
    if(!existing)throw Error('S5 fixture cannot cancel an unknown attempt');
    const result:NativeJob={...existing,state:'cancelled',stage:'隔离通道已取消'};
    results.set(id,result);
    return result;
  },
  async download({key,mime,size}){
    const blob=outputBlobs.get(key);
    if(!blob||blob.size!==size||blob.type!==mime)throw Error('S5 invalid fixture download descriptor');
    return blob;
  },
};
export const fixtureExecutionAdapter:ExecutionAdapter = {
  domain:'p06-s5-offline-capture',
  get revision(){return revision;},
  bridge,
  model:stage=>['reverse','decompose','white','sketch','generate'].includes(stage)?'p06-s5-local-'+stage:undefined,
  allow(_action,_stage,assetIds){return !switches.deny&&assetIds.every(id=>!deniedAssetIds.has(id));},
  history(job){
    if(job.execution?.domain!=='p06-s5-offline-capture')return undefined;
    return {
      fields:switches.hideHistoryIdentity?historyFields.filter(field=>field!=='jobIdentity'):historyFields,
      images(layer,asset){return !(layer==='frozenImages'?hiddenFrozenIds:hiddenSentIds).has(asset.assetId);},
      ordinal:!switches.hideMetadata,role:true,count:!switches.hideMetadata,
      coverage:!switches.hideMetadata,evidenceRef:true,
    };
  },
};
Object.assign(globalThis,{p06S5Test:{
  captures,queries,canceled,uploaded,switches,deniedAssetIds,hiddenSentIds,hiddenFrozenIds,reverseText,
  releaseUpload(){switches.holdUpload=false;unblockUpload?.();unblockUpload=undefined;},
  changeAuthority(){revision++;},
}});
