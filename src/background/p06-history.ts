import {historyFields,type ExecutionAdapter,type HistoryAccess,type HistoryField} from './p06-execution-adapter';
import type {Store} from './store';
import type {FrozenAsset} from '../shared/p06-execution';

export interface FrozenEvidence {text?:string;images?:FrozenAsset[]}
export interface AttemptEvidence extends FrozenEvidence {attemptId:string;jobId:string;channel:string;evidenceRef:string}
export interface ExecutionRecord {
 plannedAttemptId:string;expectedDependencies?:{kind:string;jobId:string;attemptId:string}[];
 operationId:string;domain:string;revision:number;action:'prepare'|'generate'|'pipeline';stage:string;
 result?:{assetId:string;bytesSha256:string;attemptId:string};reverseResult?:{attemptId:string;text:string};
 frozen:FrozenEvidence;attempts?:AttemptEvidence[];dependencyAssets?:FrozenAsset[];snapshotDigest:string;
}
const unavailable={state:'unrecorded'} as const,denied={state:'denied'} as const;
function images(layer:'frozenImages'|'sentImages',rows:FrozenAsset[]|undefined,access:HistoryAccess,ref?:string){
 if(!access.count||!access.role||!access.ordinal||!access.coverage||layer==='sentImages'&&!access.evidenceRef)return denied;
 if(!rows)return unavailable;
 const visible=rows.filter(r=>access.images(layer,r));
 if(rows.length&&!visible.length)return denied;
 return {state:visible.length===rows.length?'known':'partial',value:visible.map(({assetId,role,ordinal})=>({assetId,role,ordinal})),...(ref?{evidenceRef:ref}:{})};
}
export async function readExecutionEvidence(db:Store,adapter:ExecutionAdapter|undefined,request:{jobId:string;attemptId?:string;fields:HistoryField[]}){
 if(!request||typeof request.jobId!=='string'||!Array.isArray(request.fields)||!request.fields.length||
    new Set(request.fields).size!==request.fields.length||request.fields.some(f=>!historyFields.includes(f)))throw Error('INVALID_REQUEST');
 const job=await db.get('jobs',request.jobId),permit=job&&adapter?.history(job);
 if(!job||!permit||job.execution&&job.execution.domain!==adapter?.domain)throw Error('DENIED');
 const record=job.execution;
 const attempts=(record?.attempts??[]).filter(a=>a.jobId===job.id&&a.channel===record?.domain&&a.evidenceRef==='handoff-'+a.attemptId&&a.attemptId===record?.plannedAttemptId&&
   (a.attemptId===job.nativeId||a.attemptId===job.nativeReverseId)&&(!request.attemptId||request.attemptId===a.attemptId));
 const a=attempts.length===1?attempts[0]:undefined;
 const known=(value:unknown)=>value===undefined?unavailable:{state:'known',value};
 function project(field:HistoryField){
  if(!permit!.fields.includes(field))return denied;
  switch(field){
   case 'jobIdentity':return known(job!.id);
   case 'attemptIdentity':return known(a&&{attemptId:a.attemptId,channel:a.channel});
   case 'frozenOrigin':return known(job!.draftTarget);
   case 'frozenText':return known(record?.frozen.text);
   case 'frozenImages':return images(field,record?.frozen.images,permit!);
   case 'sentText':return !permit!.evidenceRef?denied:a&&a.text!==undefined?{state:'known',value:a.text,evidenceRef:a.evidenceRef}:unavailable;
   case 'sentImages':return images(field,a?.images,permit!,a?.evidenceRef);
  }
 }
 return {projection:'historyOnly',fields:Object.fromEntries(request.fields.map(f=>[f,project(f)]))};
}
