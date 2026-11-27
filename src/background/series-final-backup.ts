import {draftSignature} from '../shared/draft-comparison';
import type {SeriesFinalSelection} from '../shared/series-final';
import type {AssetMeta,Creation,Job,Snapshot} from '../shared/types';
import {
 readSeriesFinalRequest,seriesFinalCreationVersion,seriesFinalReceiptPrefix,seriesFinalReviewPrefix,
 type SeriesFinalReceiptRecord,type SeriesFinalReviewRecord,
} from './series-final';
import type {Store} from './store';

type Meta={id:string;value:unknown};
type Entity='assets'|'jobs'|'creations';
type Policy='keep'|'copy';
export interface SeriesFinalArchive {
 schema:1;
 reviews:{planId:string;record:SeriesFinalReviewRecord}[];
 receipts:SeriesFinalReceiptRecord[];
}
export interface SeriesFinalArchiveEvidence {
 assets:readonly AssetMeta[];
 jobs:readonly Job[];
 creations:readonly Creation[];
 imageIds:ReadonlySet<string>;
}
export interface SeriesFinalRestoreOptions {
 policy:Policy;
 planIds:ReadonlyMap<string,string>;
 remap:(table:Entity,id:string)=>string;
 projected:SeriesFinalArchiveEvidence;
}

const fail=()=>Error('正式片备份的候选、版本或回执闭包不完整');
const stale=()=>Error('正式片备份与目标记录冲突，请核对同源记录或另存副本');
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id);
const binding=(job:Job)=>[job.kind,job.status,job.nativeId,job.snapshot,job.resultIds];

export async function collectSeriesFinalArchive(rows:readonly Meta[],evidence:SeriesFinalArchiveEvidence):Promise<SeriesFinalArchive|undefined>{
 const reviews:SeriesFinalArchive['reviews']=[],receipts:SeriesFinalReceiptRecord[]=[];
 for(const row of rows){
  if(row.id.startsWith(seriesFinalReviewPrefix))
   reviews.push({planId:row.id.slice(seriesFinalReviewPrefix.length),record:row.value as SeriesFinalReviewRecord});
  if(row.id.startsWith(seriesFinalReceiptPrefix)){
   const value=row.value as SeriesFinalReceiptRecord;
   if(row.id!==seriesFinalReceiptPrefix+value?.request?.planId+':'+value?.request?.requestId)throw fail();
   receipts.push(value);
  }
 }
 if(!reviews.length&&!receipts.length)return;
 return validateSeriesFinalArchive({schema:1,reviews,receipts},evidence);
}

export async function validateSeriesFinalArchive(value:unknown,evidence:SeriesFinalArchiveEvidence):Promise<SeriesFinalArchive>{
 const archive=value as SeriesFinalArchive;
 if(archive?.schema!==1||!Array.isArray(archive.reviews)||!Array.isArray(archive.receipts))throw fail();
 const plans=new Map<string,SeriesFinalReviewRecord>();
 for(const {planId,record} of archive.reviews){
  if(!validId(planId)||plans.has(planId)||!Number.isSafeInteger(record?.revision)||record.revision<1||
     !record.selections||typeof record.selections!=='object'||Array.isArray(record.selections))throw fail();
  plans.set(planId,record);
 }
 const version=selectionValidator(evidence);
 const keys=new Set<string>();
 const events=new Map<string,SeriesFinalReceiptRecord[]>();
 for(const entry of archive.receipts){
  const request=readSeriesFinalRequest(entry?.request),receipt=entry?.receipt;
  if(request.op!=='select'||!plans.has(request.planId)||!receipt||receipt.requestId!==request.requestId||
     receipt.selection?.planId!==request.planId||receipt.selection.shotId!==request.shotId||
     receipt.selection.creationId!==request.creationId||receipt.selection.creationVersion!==request.creationVersion)throw fail();
  const key=request.planId+':'+request.requestId;
  if(keys.has(key))throw fail();
  keys.add(key);
  await version(receipt.selection);
  if(receipt.previousSelection)await version(receipt.previousSelection);
  if(entry.original){
   const original=readSeriesFinalRequest(entry.original.request);
   if(original.op!=='select'||entry.original.receipt?.requestId!==original.requestId||
      entry.original.receipt.selection?.planId!==original.planId||entry.original.receipt.selection.shotId!==original.shotId||
      entry.original.receipt.selection.creationId!==original.creationId||
      entry.original.receipt.selection.creationVersion!==original.creationVersion)throw fail();
  }
  const list=events.get(request.planId)??[];
  list.push(entry);
  events.set(request.planId,list);
 }
 for(const [planId,record] of plans)validateHistory(record,events.get(planId)??[]);
 return structuredClone(archive);
}

function selectionValidator(evidence:SeriesFinalArchiveEvidence){
 const jobs=new Map(evidence.jobs.map(item=>[item.id,item]));
 const creations=new Map(evidence.creations.map(item=>[item.id,item]));
 const assets=new Map(evidence.assets.map(item=>[item.id,item]));
 const versions=new Map<string,Promise<string>>();
 return async(selection:SeriesFinalSelection)=>{
  const creation=creations.get(selection?.creationId),asset=assets.get(selection?.assetId),job=jobs.get(selection?.jobId);
  const shot=creation?.snapshot?.storyboard;
  if(!creation||!asset||!job||!shot||job.kind!=='generate'||job.status!=='done'||
     creation.assetId!==asset.id||creation.jobId!==job.id||asset.creationId!==creation.id||
     asset.kind!=='result'||(asset as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial||
     !evidence.imageIds.has(asset.id)||job.resultIds.length!==1||job.resultIds[0]!==asset.id||
     shot.planId!==selection.planId||shot.shot?.id!==selection.shotId||shot.revision!==selection.planRevision||
     !Number.isSafeInteger(selection.reviewRevision)||selection.reviewRevision<1||
     !same(job.snapshot.storyboard,shot))throw fail();
  if(!versions.has(creation.id))versions.set(creation.id,seriesFinalCreationVersion(creation));
  if(await versions.get(creation.id)!==selection.creationVersion)throw fail();
 };
}

function validateHistory(record:SeriesFinalReviewRecord,entries:SeriesFinalReceiptRecord[]){
 const changes=entries.filter(({receipt})=>!same(receipt.previousSelection,receipt.selection))
  .sort((a,b)=>a.receipt.selection.reviewRevision-b.receipt.selection.reviewRevision);
 const repeated=entries.filter(({receipt})=>same(receipt.previousSelection,receipt.selection))
  .sort((a,b)=>a.request.expectedReviewRevision-b.request.expectedReviewRevision);
 const current=new Map<string,SeriesFinalSelection>();
 if(changes.length!==record.revision)throw fail();
 let revision=0,index=0;
 for(const {request,receipt} of changes){
  const {shotId}=request;
  if(request.expectedReviewRevision!==revision||receipt.selection.reviewRevision!==revision+1||
     !same(receipt.previousSelection,current.get(shotId)))throw fail();
  current.set(shotId,receipt.selection);
  revision++;
  while(repeated[index]?.request.expectedReviewRevision===revision){
   const duplicate=repeated[index++];
   if(!same(current.get(duplicate.request.shotId),duplicate.receipt.selection))throw fail();
  }
 }
 if(index!==repeated.length||!same(record.selections,Object.fromEntries(current)))throw fail();
}

export function seriesFinalRestorePlanIds(archive:SeriesFinalArchive|undefined,policy:Policy):ReadonlyMap<string,string>{
 return new Map((archive?.reviews??[]).map(({planId})=>[planId,policy==='copy'?crypto.randomUUID():planId]));
}

export function remapSeriesFinalSnapshot(snapshot:Snapshot,planIds:ReadonlyMap<string,string>):Snapshot{
 const shot=snapshot.storyboard;
 const next=shot&&planIds.get(shot.planId);
 return next&&next!==shot?.planId?{...snapshot,storyboard:{...shot!,planId:next}}:snapshot;
}

/** Append after generic asset/image/job/creation writes. One Store.write commits or rolls back the complete restore. */
export async function prepareSeriesFinalRestore(
 archive:SeriesFinalArchive|undefined,opts:SeriesFinalRestoreOptions,
):Promise<Parameters<Store['write']>[0]>{
 if(!archive)return [];
 const versions=new Map<string,Promise<string>>();
 const resultingCreations=new Map(opts.projected.creations.map(item=>[item.id,item]));
 const mappedPlan=(id:string)=>{
  const value=opts.planIds.get(id);
  if(!validId(value)||(opts.policy==='keep'?value!==id:value===id))throw stale();
  return value;
 };
 const mapSelection=async(selection:SeriesFinalSelection):Promise<SeriesFinalSelection>=>{
  const creationId=opts.remap('creations',selection.creationId);
  const creation=resultingCreations.get(creationId);
  if(!creation)throw fail();
  if(!versions.has(creationId))versions.set(creationId,seriesFinalCreationVersion(creation));
  const creationVersion=(await versions.get(creationId))!;
  if(opts.policy==='keep'&&creationVersion!==selection.creationVersion)throw stale();
  return {...selection,planId:mappedPlan(selection.planId),creationId,creationVersion,
   assetId:opts.remap('assets',selection.assetId),jobId:opts.remap('jobs',selection.jobId)};
 };
 const reads=await Promise.all(archive.reviews.map(async({planId,record})=>({
  planId:mappedPlan(planId),record:{revision:record.revision,selections:Object.fromEntries(await Promise.all(
   Object.entries(record.selections).map(async([id,selection])=>[id,await mapSelection(selection)])))},
 })));
 const receipts=await Promise.all(archive.receipts.map(async entry=>{
  const selection=await mapSelection(entry.receipt.selection);
  const previousSelection=entry.receipt.previousSelection&&await mapSelection(entry.receipt.previousSelection);
  if(opts.policy==='keep')return entry;
  const requestId=crypto.randomUUID();
  return {request:{...entry.request,planId:selection.planId,creationId:selection.creationId,creationVersion:selection.creationVersion,requestId},
   receipt:{requestId,selection,previousSelection},original:entry.original??{request:entry.request,receipt:entry.receipt}};
 }));
 const mapped=await validateSeriesFinalArchive({schema:1,reviews:reads,receipts},opts.projected);
 const ops:Parameters<Store['write']>[0]=[];
 const targets=new Map(mapped.receipts.map(({receipt})=>[receipt.selection.creationId,receipt.selection]));
 const jobs=new Map(opts.projected.jobs.map(item=>[item.id,item]));
 for(const selection of targets.values()){
  const creation=resultingCreations.get(selection.creationId)!;
  const expectedJob=jobs.get(selection.jobId)!;
  ops.push({table:'assets',id:selection.assetId,update:(row:AssetMeta|undefined)=>{
   if(row?.kind!=='result'||row.creationId!==selection.creationId||
      (row as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial)throw stale();
  }},{table:'creations',id:selection.creationId,update:(row:Creation|undefined)=>{
   if(!same(row,creation))throw stale();
  }},{table:'jobs',id:selection.jobId,update:(row:Job|undefined)=>{
   if(!row||!same(binding(row),binding(expectedJob)))throw stale();
  }},{table:'images',id:selection.assetId,update:(row:{blob:Blob}|undefined)=>{
   if(!row?.blob?.size||!row.blob.type.startsWith('image/'))throw stale();
  }});
 }
 for(const {planId,record} of mapped.reviews)ops.push(restoreRow(seriesFinalReviewPrefix+planId,record,opts.policy));
 for(const entry of mapped.receipts)
  ops.push(restoreRow(seriesFinalReceiptPrefix+entry.request.planId+':'+entry.request.requestId,entry,opts.policy));
 return ops;
}

function restoreRow(id:string,value:unknown,policy:Policy):Parameters<Store['write']>[0][number]{
 return {table:'meta',id,update:(row:Meta|undefined)=>{
  if(row&&(policy==='copy'||!same(row.value,value)))throw stale();
  return row?undefined:{id,value};
 }};
}
