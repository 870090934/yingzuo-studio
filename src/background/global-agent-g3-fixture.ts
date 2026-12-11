import {makeStoryboardSnapshots,snapshotReferences} from '../shared/domain';
import {DEFAULT_PREFS} from '../shared/defaults';
import {newStoryboard,storyboardPresets} from '../shared/storyboard-presets';
import type {TaskGrant,TaskScope} from '../shared/global-agent-g3';
import type {CharacterCard,CreateRequest,NativeImage,NativeJob} from '../shared/types';
import researchCases from '../../collaboration/verification/global-agent-g1/professional/shots.json';
import {sha256} from './images';
import type {JobBridge} from './jobs';
import {Store} from './store';
import {createLocalQueue} from './global-agent-g3-queue';
import {createTaskHost} from './global-agent-g3';

type Outcome='done'|'unknown'|'failed'|'pending'|'cancel-unknown';
type RemoteAttempt={shotId:string;outcome:Outcome|'cancelled';createdAt:number;output:Blob};
export interface FixtureEvent {
 kind:'submit'|'query'|'cancel'|'upload'|'download';nativeId?:string;shotId?:string;
 prompt?:string;ratio?:string;referenceKeys?:string[];images?:NativeImage[];explicitQuery?:boolean;
}

// 3 x 4 lossless test images, one identity tile and one distinguishable output per shot.
// Pixel i is [40+18*i,100+5*i,180-9*i]. No asset files, network or image services.
const tiles=[
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGPQSNkCQQx4WQAlpw8BJ4RCdQAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGOwylwNQQx4WQA0Cw+psvwUIAAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGPwyVsEQQx4WQBCbxBR0neBPgAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGOIK54JQQx4WQBQ0xD5XXcLmAAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGMoqJgAQQx4WQBfNxGhx7m5TgAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGNoqm2HIAa8LABtmxJJ3JtsTgAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGOY0lQHQQx4WQB7/xLxFxJAiwAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGNY1l4KQQx4WQCKYxOZjgP0AQAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGPY0ZMDQQx4WQCYxxRBL/HUrQAAAABJRU5ErkJggg==',
 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGM4NTEZghjwsgCnKxTpPRqkugAAAABJRU5ErkJggg==',
].map(text=>new Blob([Uint8Array.from(atob(text),c=>c.charCodeAt(0))],{type:'image/png'}));

export async function createG3Fixture(options:{count?:number;unitCost?:number|null}={}){
 const count=options.count??9;
 if(!Number.isInteger(count)||count<1||count>9)throw Error('隔离夹具仅包含 1 至 9 个镜头');
 const instance=crypto.randomUUID();
 const db=new Store('global-agent-g3-fixture-'+instance);
 const initialScope:TaskScope={workspaceId:'fixture-'+instance,sessionId:'fixture-session',revision:1};
 let scope=structuredClone(initialScope),grant:TaskGrant|null=null;
 const taskId='rehearsal-'+instance,inputAssetId='fixture-identity-photo',cardId='fixture-card';
 const input=tiles[0], inputRevision=await sha256(new Uint8Array(await input.arrayBuffer()));
 const card:CharacterCard={id:cardId,name:'合成人物',sourceIds:[inputAssetId],mainSourceId:inputAssetId,
  referenceAssetIds:[inputAssetId],description:'',tags:[],activeVersionId:'fixture-identity-r1',
  versions:[{id:'fixture-identity-r1',assetId:inputAssetId,createdAt:1,confirmed:true}],createdAt:1,updatedAt:1};
 await db.saveAsset({id:inputAssetId,name:'身份色块',kind:'portrait',favorite:false,tags:[],collection:'',createdAt:1,
  width:3,height:4,mime:input.type,size:input.size,blob:input,thumb:input});
 await db.put('cards',card);
 const board=newStoryboard(storyboardPresets.find(p=>p.id==='pink-room-9'));
 const brief=researchCases.find(item=>item.caseId==='AR02')!;
 if(board.shots.length!==9||brief.shots.length!==9)throw Error('缺少已固定的九镜方案');
 board.id='fixture-pink-nine';board.brief.theme=brief.description;
 board.shots=board.shots.slice(0,count).map((shot,i)=>({...shot,id:'shot-'+String(i+1).padStart(2,'0'),focus:brief.shots[i].criterion}));
 const prefs=structuredClone(DEFAULT_PREFS);
 const request:CreateRequest={kind:'generate',provider:'codex',characterId:cardId,mode:'prompt',batch:'series',ratio:'3:4',
  inputs:{source:false,identity:true,recipe:true,decompose:false,white:false},prompt:brief.description,storyboard:board};
 async function getPlan(){
  const snapshots=makeStoryboardSnapshots(request,await db.all('cards'),[],prefs,[]);
  const ids=[...new Set(snapshots.flatMap(snapshotReferences))];
  const assetRefs=await Promise.all(ids.map(async id=>{
   const image=await db.get('images',id);
   if(!image)throw Error('隔离计划的参考图片缺失');
   return {id,revision:await sha256(new Uint8Array(await image.blob.arrayBuffer()))};
  }));
  return {taskId,snapshots,assetRefs,unitCost:options.unitCost===undefined?1:options.unitCost};
 }
 const events:FixtureEvent[]=[],outcomes=new Map<string,Outcome>(),remote=new Map<string,RemoteAttempt>();
 const remoteAttempt=(id:string)=>{const value=remote.get(id);if(!value)throw Error('原任务无回执，待核对');return value;};
 function reply(id:string):NativeJob{
  const attempt=remoteAttempt(id);
  if(attempt.outcome==='unknown')throw Error('本地通道模拟断开，原任务待核对');
  const state=(attempt.outcome==='pending'||attempt.outcome==='cancel-unknown')?'running':attempt.outcome;
  return {id,kind:'generate',state,stage:'合成通道 '+state,createdAt:attempt.createdAt,
   ...(state==='done'?{outputs:[{key:id,mime:attempt.output.type,size:attempt.output.size}]}:{}),
   ...(state==='failed'?{error:'合成任务已明确失败'}:{})};
 }
 const bridge:JobBridge={
  async upload(blob){
   const digest=await sha256(new Uint8Array(await blob.arrayBuffer()));
   if(digest!==inputRevision)throw Error('隔离通道仅接受已登记的合成身份色块');
   events.push({kind:'upload',referenceKeys:[digest]});return digest;
  },
  async submit(id,kind,prompt,images,ratio){
   const job=(await db.all('jobs')).find(j=>j.nativeId===id);
   const frozen=job?.snapshot.storyboard;
   if(kind!=='generate'||!job||!frozen||remote.has(id))throw Error('无法确认隔离任务或重复请求');
   if(images.length!==1||images[0].role!=='identity'||images[0].key!==inputRevision)throw Error('身份图片及其用途不一致');
   const shotId=frozen.shot.id,output=tiles[board.shots.findIndex(s=>s.id===shotId)+1];
   if(!output||!board.shots.some(s=>s.id===shotId))throw Error('计划没有对应分镜');
   await host.beforeSubmit(id);
   events.push({kind:'submit',nativeId:id,shotId,prompt,ratio,referenceKeys:images.map(i=>i.key),images:structuredClone(images)});
   remote.set(id,{shotId,outcome:outcomes.get(shotId)??'done',createdAt:Date.now(),output});
   return reply(id);
  },
  async query(id,recover){events.push({kind:'query',nativeId:id,explicitQuery:!!recover});return reply(id);},
  async cancel(id){
   const attempt=remoteAttempt(id);events.push({kind:'cancel',nativeId:id,shotId:attempt.shotId});
   if(attempt.outcome==='unknown'||attempt.outcome==='cancel-unknown'){
    attempt.outcome='unknown';throw Error('本地通道未确认取消，原任务待核对');
   }
   if(attempt.outcome==='pending')attempt.outcome='cancelled';
   return reply(id);
  },
  async download({key}){
   const attempt=remoteAttempt(key);
   if(attempt.outcome!=='done')throw Error('原任务尚无图像可读取');
   events.push({kind:'download',nativeId:key,shotId:attempt.shotId});return attempt.output;
  },
 };
 const queue=createLocalQueue(db,async()=>structuredClone(prefs),bridge);
 const host=createTaskHost({db,queue,getPlan,getScope:()=>structuredClone(scope),
  getGrant:(id:string)=>id===taskId&&grant?structuredClone(grant):null});
 return {host,db,taskId,scope:structuredClone(initialScope),inputAssetId,cardId,events,
  approve(value:TaskGrant){grant=structuredClone(value);},
  revoke(){grant=null;},
  setScope(value:TaskScope){scope=structuredClone(value);},
  setOutcome(shotId:string,outcome:Outcome){
   if(!board.shots.some(s=>s.id===shotId))throw Error('没有对应分镜');
   outcomes.set(shotId,outcome);
  },
  resolveOriginal(nativeId:string,outcome:'done'|'failed'|'cancelled'){
   const attempt=remoteAttempt(nativeId);
   if(['done','failed','cancelled'].includes(attempt.outcome))throw Error('原任务已经终止');
   attempt.outcome=outcome;
  },
 };
}

