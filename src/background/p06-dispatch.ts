import {reversePrompt} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {executionDigest,type FrozenAsset} from '../shared/p06-execution';
import {sha256} from '../shared/sha256';
import type {Job,NativeImage,NativeJob,Snapshot} from '../shared/types';
import type {ExecutionAdapter} from './p06-execution-adapter';
import {prepareBudget,requireLocalBudget} from './prompt-budget';
import type {Store} from './store';

export const blobDigest=async(blob:Blob)=>sha256(new Uint8Array(await blob.arrayBuffer()));
export const snapshotDigest=(snapshot:Snapshot)=>executionDigest('snapshot-v1',JSON.parse(JSON.stringify(snapshot)));
export function executionImageGuard(id:string,digest:string){
 return {table:'images' as const,id,verifyContent:async(row:{blob:Blob}|undefined)=>{
  if(!row||await blobDigest(row.blob)!==digest)throw Error('SOURCE_STALE');
 }};
}
export async function measureExecution(db:Store,snapshot:Snapshot,stage:string,index:number,measured?:Awaited<ReturnType<typeof prepareBudget>>){
 if(stage==='reverse'){
  const assetId=snapshot.sourceId;
  const image=assetId&&await db.get('images',assetId);
  if(!assetId||!image)throw Error('SOURCE_STALE');
  return {text:reversePrompt(snapshot),images:[{assetId,ordinal:1,role:'source',bytesSha256:await blobDigest(image.blob)}]};
 }
 const result=measured??await prepareBudget(db,snapshot,{index});
 requireLocalBudget(result.report);
 const images=await Promise.all(result.report.orderedImages.map(async({assetId,ordinal,role})=>{
  const blob=result.blobs[ordinal-1];if(!blob)throw Error('SOURCE_STALE');
  return {assetId,ordinal,role,bytesSha256:await blobDigest(blob)};
 }));
 return {text:result.prompt,images};
}
export async function validateFrozenDispatch(db:Store,job:Job,policy:ExecutionAdapter|undefined,measured?:Awaited<ReturnType<typeof prepareBudget>>){
 const record=job.execution!;
 const current=await measureExecution(db,job.snapshot,job.kind,job.index,measured);
 if(!policy||policy.domain!==record.domain||policy.revision!==record.revision||
    !policy.allow(record.action,record.stage,current.images.map(i=>i.assetId)))throw Error('DENIED');
 if(await snapshotDigest(job.snapshot)!==record.snapshotDigest||draftSignature(current)!==draftSignature(record.frozen))throw Error('STALE_PREFLIGHT');
 return current;
}
export function attestHandoff(job:Job,ack:NativeJob,id:string,text:string,refs:NativeImage[],images:FrozenAsset[]){
 if(!ack||ack.id!==id||ack.kind!==(job.kind==='reverse'?'reverse':'generate'))throw Error('ATTEMPT_MISMATCH');
 const roles=ack.inputRoles;
 const verified=roles&&draftSignature(roles)===draftSignature(refs);
 const record=job.execution!;
 (record.attempts??=[]).push({jobId:job.id,attemptId:id,channel:record.domain,evidenceRef:'handoff-'+id,text,...(verified?{images}: {})});
}
export function validateDependency(parent:Job,dep:NonNullable<Job['dependencies']>[number],child:Job|undefined,next:Snapshot){
 const record=child?.execution;
 const expected=parent.execution?.expectedDependencies?.find(d=>d.kind===dep.kind&&d.jobId===dep.jobId);
 if(!expected||expected.attemptId!==(child?.nativeId??child?.nativeReverseId)||expected.attemptId!==record?.plannedAttemptId)throw Error('ATTEMPT_MISMATCH');
 if(!record||!child||child.id!==dep.jobId||child.kind!==dep.kind||child.status!=='done'||child.groupId!==parent.groupId||
    record.domain!==parent.execution?.domain||record.operationId!==parent.execution.operationId||record.revision!==parent.execution.revision||
    child.snapshot.sourceId!==parent.snapshot.sourceId)throw Error('SOURCE_STALE');
 if(dep.kind==='reverse'){
  const r=record.reverseResult;
  if(!r||!r.attemptId||r.attemptId!==child.nativeReverseId||r.text!==child.reversePrompt||
     (!next.generationRecipe&&next.inputs?.recipe!==false&&next.prompt!==r.text))throw Error('SOURCE_STALE');
 }else{
  const r=record.result;
  if(!r||!r.attemptId||r.attemptId!==child.nativeId||child.resultIds.length!==1||child.resultIds[0]!==r.assetId||next.inputs?.[`${dep.kind}Id`]!==r.assetId)throw Error('SOURCE_STALE');
 }
}
