import {draftSignature} from '../shared/draft-comparison';
import {seriesCandidates} from '../shared/storyboard-history';
import type {SeriesFinalCandidate,SeriesFinalReceipt,SeriesFinalRequest,SeriesFinalReview,SeriesFinalSelection,SeriesFinalSelectRequest} from '../shared/series-final';
import type {AssetMeta,Creation,Job} from '../shared/types';
import type {Store} from './store';

export const seriesFinalReviewPrefix='seriesFinal:v1:review:';
export const seriesFinalReceiptPrefix='seriesFinal:v1:receipt:';
export type SeriesFinalReviewRecord={revision:number;selections:Record<string,SeriesFinalSelection>};
export type SeriesFinalReceiptRecord={request:SeriesFinalSelectRequest;receipt:SeriesFinalReceipt;
 original?:{request:SeriesFinalSelectRequest;receipt:SeriesFinalReceipt}};
type Meta={id:string;value:unknown};
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
const invalid=()=>Error('正式片请求格式无效');
const changed=()=>Error('正式片或候选已变化，请重新核对后确认');
const missing=()=>Error('找不到可用于正式片的原任务和图片');
const review=(row:Meta|undefined):SeriesFinalReviewRecord=>row?row.value as SeriesFinalReviewRecord:{revision:0,selections:{}};
const candidates=(asset:AssetMeta|undefined)=>asset&&!(asset as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial?[asset]:[];
const imageAvailable=(image:{blob:Blob}|undefined)=>!!image?.blob?.size&&image.blob.type.startsWith('image/');
const snapshotVersion=(creation:Creation)=>draftSignature(creation)!;
const jobEvidence=(job:Job)=>draftSignature([job.status,job.kind,job.snapshot.storyboard,job.resultIds,job.nativeId]);
export function readSeriesFinalRequest(value:unknown):SeriesFinalRequest{
 const r=value as Partial<SeriesFinalRequest>|null;
 if(!r||!validId(r.planId)||!validId(r.shotId))throw invalid();
 if(r.op==='read'&&(r.creationId===undefined||validId(r.creationId)))
  return {op:r.op,planId:r.planId,shotId:r.shotId,creationId:r.creationId};
 if(r.op==='check'&&validId(r.requestId))
  return {op:r.op,planId:r.planId,shotId:r.shotId,requestId:r.requestId};
 if(r.op==='select'&&validId(r.creationId)&&validId(r.requestId)&&typeof r.creationVersion==='string'&&
    /^[a-f0-9]{64}$/.test(r.creationVersion)&&Number.isSafeInteger(r.expectedReviewRevision)&&r.expectedReviewRevision!>=0)
  return {op:r.op,planId:r.planId,shotId:r.shotId,creationId:r.creationId,creationVersion:r.creationVersion,
   expectedReviewRevision:r.expectedReviewRevision!,requestId:r.requestId};
 throw invalid();
}

export async function seriesFinalCreationVersion(creation:Creation):Promise<string>{
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshotVersion(creation))));
 return Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function readCandidate(db:Store,request:Exclude<SeriesFinalRequest,{op:'check'}>){
 if(!request.creationId)return;
 const creation=await db.get('creations',request.creationId);
 const shot=creation?.snapshot?.storyboard;
 if(!creation||!shot||shot.planId!==request.planId||shot.shot?.id!==request.shotId)throw missing();
 const [job,asset,image]=await Promise.all([db.get('jobs',creation.jobId),db.get('assets',creation.assetId),db.get('images',creation.assetId)]);
 if(!job||!asset||!imageAvailable(image)||!seriesCandidates(shot,[creation],[job],candidates(asset)).length)throw missing();
 const signature=snapshotVersion(creation);
 const candidate:SeriesFinalCandidate={planId:request.planId,shotId:request.shotId,planRevision:shot.revision,
  creationId:creation.id,creationVersion:await seriesFinalCreationVersion(creation),
  jobId:job.id,assetId:asset.id};
 return {candidate,signature,jobSignature:jobEvidence(job)};
}

export async function seriesFinalRequest(db:Store,value:unknown):Promise<SeriesFinalReview|SeriesFinalReceipt|null>{
 const request=readSeriesFinalRequest(value),reviewId=seriesFinalReviewPrefix+request.planId;
 if(request.op==='read'){
  const [row,proof]=await Promise.all([db.get('meta',reviewId),readCandidate(db,request)]);
  const current=review(row);
  return {reviewRevision:current.revision,selection:Object.hasOwn(current.selections,request.shotId)?current.selections[request.shotId]:undefined,
   candidate:proof?.candidate};
 }
 const receiptId=seriesFinalReceiptPrefix+request.planId+':'+request.requestId;
 const existing=await db.get('meta',receiptId);
 if(request.op==='check'){
  const saved=existing?.value as SeriesFinalReceiptRecord|undefined;
  return saved?.request.shotId===request.shotId?saved.receipt:null;
 }
 if(existing)return replay(existing,request);
 const proof=await readCandidate(db,request);
 if(!proof||proof.candidate.creationVersion!==request.creationVersion)throw changed();
 let receipt:SeriesFinalReceipt|undefined;
 await db.write([
  {table:'assets',id:proof.candidate.assetId,update:(asset:AssetMeta|undefined)=>{
   if(!candidates(asset).length||asset?.kind!=='result'||asset.deletedAt!==undefined||asset.creationId!==proof.candidate.creationId)throw changed();
  }},
  {table:'images',id:proof.candidate.assetId,update:(image:{blob:Blob}|undefined)=>{if(!imageAvailable(image))throw changed();}},
  {table:'creations',id:proof.candidate.creationId,update:(creation:Creation|undefined)=>{
   if(!creation||snapshotVersion(creation)!==proof.signature)throw changed();
  }},
  {table:'jobs',id:proof.candidate.jobId,update:(job:Job|undefined)=>{
   if(!job||jobEvidence(job)!==proof.jobSignature)throw changed();
  }},
  {table:'meta',id:receiptId,update:(row:Meta|undefined)=>{if(row)receipt=replay(row,request);}},
  {table:'meta',id:reviewId,update:(row:Meta|undefined)=>{
   if(receipt)return;
   const current=review(row);
   if(current.revision!==request.expectedReviewRevision||current.revision>=Number.MAX_SAFE_INTEGER)throw changed();
   const previousSelection=Object.hasOwn(current.selections,request.shotId)?current.selections[request.shotId]:undefined;
   if(previousSelection?.creationVersion===request.creationVersion){
    receipt={requestId:request.requestId,previousSelection,selection:previousSelection};
    return;
   }
   const selection={...proof.candidate,reviewRevision:current.revision+1};
   receipt={requestId:request.requestId,previousSelection,selection};
   return {id:reviewId,value:{revision:selection.reviewRevision,selections:{...current.selections,[request.shotId]:selection}}};
  }},
  // These reads are issued in array order in the same transaction. Store the receipt only after confirmation.
  {table:'meta',id:receiptId,update:(row:Meta|undefined)=>row??{id:receiptId,value:{request,receipt}}},
 ]);
 return receipt!;
}

function replay(row:Meta,request:SeriesFinalSelectRequest){
 const saved=row.value as SeriesFinalReceiptRecord;
 if(draftSignature(saved.request)!==draftSignature(request))throw changed();
 return saved.receipt;
}

export function retainsSeriesFinalAsset(rows:readonly Meta[],assetId:string){
 return rows.some(row=>{
  if(!row.id.startsWith(seriesFinalReceiptPrefix))return false;
  const receipt=(row.value as SeriesFinalReceiptRecord|undefined)?.receipt;
  return receipt?.selection?.assetId===assetId||receipt?.previousSelection?.assetId===assetId;
 });
}
