import type {RegisteredMedia,TemplateCover,TemplateCoverPreview,TemplateCoverReceipt,TemplateCoverTarget} from '../shared/registered-media';
import type {Template} from '../shared/types';
import {captureLocalMedia,guardLocalMedia,readRegisteredThumbnail} from './registered-media';
import type {Store} from './store';

export const templateCoverPrefix='media:template-cover:';
const receiptPrefix='media:template-cover-op:';
const templateCoverKey=({id,version}:TemplateCoverTarget)=>templateCoverPrefix+encodeURIComponent(id)+':'+version;
const changed=()=>Error('方案或封面已变化，请重新预览');
const previewLifetime=120_000;
type OperationRow={document:string;target:TemplateCoverTarget;previewId:string;receipt:TemplateCoverReceipt};
type Preview={document:string;target:TemplateCoverTarget;expectedRevision:number;media:RegisteredMedia|null;until:number};

function validateTarget(target:TemplateCoverTarget){
 if(!target||typeof target.id!=='string'||!target.id.trim()||!['generation','body'].includes(target.kind)||
    !Number.isSafeInteger(target.version)||target.version<1)throw changed();
}
function checkTarget(value:Template|undefined,target:TemplateCoverTarget){
 if(!value||value.id!==target.id||value.kind!==target.kind||value.version!==target.version||value.deletedAt!==undefined)throw changed();
}
function sameTarget(left:TemplateCoverTarget,right:TemplateCoverTarget){
 return left.id===right.id&&left.kind===right.kind&&left.version===right.version;
}

export class TemplateCovers {
 private readonly previews=new Map<string,Preview>();

 constructor(private readonly db:Store) {}

 async read(target:TemplateCoverTarget):Promise<{registered:boolean;url:string|null}>{
  validateTarget(target);
  checkTarget(await this.db.get('templates',target.id),target);
  const key=templateCoverKey(target);
  const item=(await this.db.get('meta',key))?.value as TemplateCover|undefined;
  if(!item?.media||!sameTarget(item.target,target))return {registered:false,url:null};
  const url=await readRegisteredThumbnail(this.db,item.media);
  const [row,template]=await Promise.all([this.db.get('meta',key),this.db.get('templates',target.id)]);
  checkTarget(template,target);
  const live=row?.value as TemplateCover|undefined;
  return live?.revision===item.revision&&sameTarget(live.target,target)?{registered:true,url}:{registered:!!live?.media,url:null};
 }

 async preview(document:string,target:TemplateCoverTarget,assetId:string|null):Promise<TemplateCoverPreview>{
  if(!document)throw changed();
  validateTarget(target);
  checkTarget(await this.db.get('templates',target.id),target);
  const before=(await this.db.get('meta',templateCoverKey(target)))?.value as TemplateCover|undefined,now=Date.now();
  const media=assetId===null?null:await captureLocalMedia(this.db,assetId);
  const url=media?await readRegisteredThumbnail(this.db,media):null;
  if(media&&!url)throw changed();
  const id=crypto.randomUUID();
  for(const [key,pending] of this.previews)if(pending.until<=now||pending.document===document)this.previews.delete(key);
  this.previews.set(id,{document,target,expectedRevision:before?.revision??0,media,until:now+previewLifetime});
  return {id,target,before:!!before?.media,after:!!media,url};
 }

 cancel(document:string,previewId:string){
  if(this.previews.get(previewId)?.document===document)this.previews.delete(previewId);
 }

 async receipt(target:TemplateCoverTarget,operationId:string):Promise<TemplateCoverReceipt|null>{
  validateTarget(target);
  if(typeof operationId!=='string'||!/^[a-f\d-]{36}$/i.test(operationId))return null;
  const row=(await this.db.get('meta',receiptPrefix+operationId))?.value as OperationRow|undefined;
  return row&&sameTarget(row.target,target)?row.receipt:null;
 }

 async confirm(document:string,target:TemplateCoverTarget,previewId:string,operationId:string):Promise<TemplateCoverReceipt>{
  if(!document||typeof operationId!=='string'||!/^[a-f\d-]{36}$/i.test(operationId))throw changed();
  validateTarget(target);
  checkTarget(await this.db.get('templates',target.id),target);
  const operationKey=receiptPrefix+operationId;
  const binding=async()=>{
   const saved=(await this.db.get('meta',operationKey))?.value as OperationRow|undefined;
   if(saved&&(saved.document!==document||!sameTarget(saved.target,target)||saved.previewId!==previewId))throw changed();
   return saved?.receipt;
  };
  const existing=await binding();
  if(existing)return existing;
  const preview=this.previews.get(previewId);
  if(!preview||preview.document!==document||preview.until<=Date.now()||!sameTarget(preview.target,target))throw changed();
  const {expectedRevision,media}=preview;
  const revision=expectedRevision+1,key=templateCoverKey(target);
  const receipt={operationId,revision,hasCover:!!media};
  try {
   await this.db.write([
    {table:'templates',id:target.id,update:(value:Template|undefined)=>checkTarget(value,target)},
    ...(media?guardLocalMedia(media):[]),
    {table:'meta',id:key,update:(entry:{value:TemplateCover}|undefined)=>{
     if((entry?.value.revision??0)!==expectedRevision)throw changed();
     return {id:key,value:{target,revision,media} satisfies TemplateCover};
    }},
    {table:'meta',id:operationKey,update:(entry:unknown)=>{
     if(entry)throw changed();
     return {id:operationKey,value:{document,target,previewId,receipt} satisfies OperationRow};
    },beforeCommit:()=>{
     if(this.previews.get(previewId)!==preview||preview.until<=Date.now())throw changed();
    }},
   ]);
  }catch(error){const repeated=await binding();if(repeated)return repeated;throw error;}
  this.previews.delete(previewId);
  return receipt;
 }
}
