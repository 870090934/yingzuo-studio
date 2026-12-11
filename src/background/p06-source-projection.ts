import {draftSignature} from '../shared/draft-comparison';
import type {DraftTarget} from '../shared/draft-target';
import type {ParagraphMapping} from '../shared/draft-paragraphs';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {SavedParameters} from '../shared/parameter-catalog';
import type {TransactionReceipt} from '../shared/global-agent-g2';
import {paragraphSourceRevision,type Ledger} from './look-draft';
import {projectProfessionalBlock,resolveProfessionalClaims,type ProfessionalClaim} from './p06-professional';
import type {Store} from './store';
import {groupSourceKey,type GroupFieldSource} from './professional-group-source';

type Guards=Parameters<Store['write']>[0];

export async function sourceProjection(db:Store,ledger:Ledger,target:DraftTarget,block:ParameterBlock,guards:Guards):Promise<ParagraphMapping>{
 const libraryId='parameter-library:'+block.id;
 const saved=(await db.get('meta',libraryId))?.value as SavedParameters|undefined;
 const protect=(id:string,value:unknown)=>guards.push({table:'meta',id,update:row=>{
  if(draftSignature(row?.value)!==draftSignature(value))throw Error('SOURCE_STALE');
 }});
 protect(libraryId,saved);
 const projection=projectProfessionalBlock(block,target.scope,saved);
 const fields=projection.fields;
 const generation=paragraphSourceRevision(ledger,block.id);
 const claims:ProfessionalClaim[]=fields.map(field=>({
  target,owner:block.id,field:field.key,instanceId:field.instanceId,purpose:'parameterSection',valueKey:field.value,level:'professional-or-manual',
  source:{kind:'professional',owner:block.id,objectId:ledger.creationKey,version:generation,contributionKey:field.key}
 }));
 if(target.scope.kind==='single'&&!ledger.draft.storyboard&&(block.id==='camera_variation'||block.id==='lighting')){
  const key=groupSourceKey(ledger,block.id);
  const entry=(await db.get('meta',key))?.value as GroupFieldSource|undefined;
  protect(key,entry);
  if(entry){
   const e=entry.effect,field=fields.find(f=>f.key===e.field&&f.instanceId===e.instanceId);
   if(e.owner!==block.id||!field||field.value!==e.optionId)throw Error('SOURCE_STALE');
   for(const origin of e.sources)claims.push({target,owner:e.owner,field:e.field,instanceId:e.instanceId,
    purpose:'parameterSection',valueKey:e.optionId,level:'professional-or-manual',
    source:{kind:'professional',owner:e.owner,objectId:origin.id,version:origin.version,contributionKey:e.field,receiptId:entry.operationId}});
  }
 }
 for(const entry of ledger.paragraphAdvice??[]){
  if(entry.owner!==block.id||entry.generation!==generation)continue;
  const receipt=(await db.get('meta',entry.receiptKey))?.value as TransactionReceipt|undefined;
  if(!receipt||receipt.creationKey!==ledger.creationKey||receipt.operationId!==entry.operationId||
   receipt.planId!==entry.planId||receipt.planRevision!==entry.planRevision||
   !receipt.rows.some(r=>r.owner===entry.owner&&r.field===entry.field&&r.instanceId===entry.instanceId&&r.optionId===entry.optionId))throw Error('SOURCE_STALE');
  protect(entry.receiptKey,receipt);
  const field=fields.find(f=>f.key===entry.field&&f.instanceId===entry.instanceId);
  if(!field)continue;
  claims.push({target,owner:entry.owner,field:entry.field,instanceId:entry.instanceId,purpose:'parameterSection',valueKey:entry.optionId,level:'professional-or-manual',
   source:{kind:'adoptedAdvice',owner:entry.owner,objectId:entry.planId,version:entry.planRevision,contributionKey:entry.field,receiptId:entry.operationId}});
 }
 const resolved=resolveProfessionalClaims(target,claims);
 const byField=new Map(resolved.map(result=>[draftSignature([result.claims[0].field,result.claims[0].instanceId]),result]));
 return {status:projection.status,reason:projection.reason,libraryVersion:projection.libraryVersion,
  fields:fields.map(f=>{
   const result=byField.get(draftSignature([f.key,f.instanceId]));
   return {...f,decision:result?.decision.state??'unmapped',contributors:(result?.claims??[]).map(c=>({...c.source,value:c.valueKey}))};
  })};
}
