import type {DraftBinding} from './draft-target';

export const draftToolNames=['p06.readDraft','p06.propose','p06.preview','p06.checkOperation'] as const;
export type AdviceSource={kind:'unknown'|'manual'}|{
 kind:'professional'|'recipe'|'reverse'|'adoptedAdvice';owner:string;objectId:string;version:string|number;contributionKey:string;receiptId?:string
};
export type AdviceChange=
 | {kind:'paragraphText';paragraphId:string;expectedParagraphRevision:number;source:AdviceSource;text:string}
 | {kind:'freeText';source:AdviceSource;text:string}
 | {kind:'ownerValue';target:{owner:string;instanceId:string;fieldKey:string};source:AdviceSource;value:string|number|boolean|null}
 | {kind:'advisory';source:AdviceSource;summary:string};
export type AdviceRequest=DraftBinding&(
 | {op:'p06.readDraft';view:'outline'|'paragraph'|'executionEvidence';paragraphId?:string;jobId?:string}
 | {op:'p06.propose';changes:AdviceChange[]}
 | {op:'p06.preview';expectedRevision:number;changes:AdviceChange[]}
 | {op:'p06.checkOperation';operationId:string});
export type AdviceDelta={changeId:string;change:AdviceChange;selectable:boolean;previousValue?:string;nextValue?:string;reason?:string;affectedShotIds?:string[]};
const keys=(v:object,names:string[])=>Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=256;
const text=(v:unknown)=>typeof v==='string'&&v.length<=48000;
const rev=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function validScope(v:unknown){
 if(!obj(v))return false;
 switch(v.kind){
  case 'single':return keys(v,['kind']);
  case 'localEdit':return keys(v,['kind','creationId','baseAssetId'])&&id(v.creationId)&&id(v.baseAssetId);
  case 'seriesGlobal':case 'seriesShot':return keys(v,['kind','planId','planRevision',...(v.kind==='seriesShot'?['shotId']:[])])&&id(v.planId)&&rev(v.planRevision)&&(v.kind!=='seriesShot'||id(v.shotId));
  default:return false;
 }
}
function source(v:unknown){
 if(!obj(v))return false;
 if(v.kind==='unknown'||v.kind==='manual')return keys(v,['kind']);
 return ['professional','recipe','reverse','adoptedAdvice'].includes(String(v.kind))&&
  keys(v,['kind','owner','objectId','version','contributionKey',...(Object.hasOwn(v,'receiptId')?['receiptId']:[])])&&
  id(v.owner)&&id(v.objectId)&&id(v.contributionKey)&&(id(v.version)||rev(v.version))&&
  (!Object.hasOwn(v,'receiptId')||id(v.receiptId))&&(v.kind!=='adoptedAdvice'||id(v.receiptId));
}
function change(v:unknown){
 if(!obj(v)||!source(v.source))return false;
 switch(v.kind){
  case 'paragraphText':return keys(v,['kind','source','paragraphId','expectedParagraphRevision','text'])&&id(v.paragraphId)&&rev(v.expectedParagraphRevision)&&text(v.text);
  case 'freeText':return keys(v,['kind','source','text'])&&text(v.text);
  case 'advisory':return keys(v,['kind','source','summary'])&&typeof v.summary==='string'&&v.summary.length>0&&v.summary.length<=2048;
  case 'ownerValue':return keys(v,['kind','source','value','target'])&&obj(v.source)&&!['unknown','manual'].includes(String(v.source.kind))&&obj(v.target)&&keys(v.target,['owner','instanceId','fieldKey'])&&Object.values(v.target).every(id)&&(v.value===null||typeof v.value==='boolean'||Number.isFinite(v.value)||text(v.value));
  default:return false;
 }
}
export function validAdviceRequest(v:unknown):v is AdviceRequest{
 if(!obj(v)||!id(v.draftId)||!rev(v.draftRevision)||!validScope(v.scope))return false;
 const base=['op','draftId','draftRevision','scope'];
 switch(v.op){
  case 'p06.readDraft':return v.view==='outline'?keys(v,[...base,'view']):v.view==='paragraph'?keys(v,[...base,'view','paragraphId'])&&id(v.paragraphId):
   v.view==='executionEvidence'&&keys(v,[...base,'view',...(Object.hasOwn(v,'jobId')?['jobId']:[])])&&(!Object.hasOwn(v,'jobId')||id(v.jobId));
  case 'p06.checkOperation':return keys(v,[...base,'operationId'])&&id(v.operationId);
  case 'p06.preview':case 'p06.propose':return keys(v,[...base,'changes',...(v.op==='p06.preview'?['expectedRevision']:[])])&&
   (v.op!=='p06.preview'||rev(v.expectedRevision))&&Array.isArray(v.changes)&&v.changes.length>0&&v.changes.length<=30&&v.changes.every(change);
  default:return false;
 }
}
