import {photographyLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import type {MappedOwner} from '../shared/global-agent-g2';
import {reviewProfessionalMix,type ProfessionalMixOwner} from '../shared/professional-mix';
import {groupFail as fail,groupOwners,planProfessionalGroup,validateGroupRequest,type GroupAction,type GroupChange,type GroupEffect,type GroupReceipt,type GroupRequest,type GroupTicket} from '../shared/professional-group';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {Template} from '../shared/types';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {advanceLedgerRevision,effectiveBlocks,lookDraftId,paragraphSourceRevision,same,type Ledger} from './look-draft';
import {digest,recoverChoice} from './look-owners';
import {stageProfessionalEdits} from './global-agent-g2';
import type {Store} from './store';
import {groupSourceKey,type GroupFieldSource} from './professional-group-source';

export interface GroupGrant {
 workspaceId:string;actorId:string;visitId:string;scopeRevision:number;creationKey:string;expiresAt:number;
 owners:readonly string[];sourceIds:readonly string[];purposes:readonly ('read'|'apply'|'undo')[];
}
export interface GroupConfirmation {operationId:string;token:string;intentDigest:string;action:GroupAction}
export interface Withdrawal {effectId:string;sourceIds:string[]}
interface OwnedEffect {effect:GroupEffect;remaining:string[];before:SavedParameters;beforeBlock:ParameterBlock|null;
 after:SavedParameters;afterBlock:ParameterBlock;generation:number}
interface Journal {
 receipt:GroupReceipt;token:string;epoch:string;context:string;sourceIds:string[];sourceDigests:string[];
 items:OwnedEffect[];hadInputs:boolean;hadParameters:boolean;fallbackInputsDigest:string;
}
const ownerKey=(id:string)=>'parameter-library:'+id;
const opKey=(g:GroupGrant,op:string)=>'professional-group:operation:'+JSON.stringify([g.workspaceId,g.actorId,g.creationKey,op]);
const valid=(v:unknown):v is string=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v);
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const meta=async<T>(tx:IDBTransaction,id:string)=>(await req(tx.objectStore('meta').get(id)))?.value as T|undefined;
async function subjects(tx:IDBTransaction,draft:Ledger){
 const cardIds=[...new Set([draft.prefs.quick.characterId,...((draft.draft.inputs??draft.prefs.quick.inputs)?.additionalCardIds??[])].filter(Boolean))];
 const cards=await Promise.all(cardIds.map(async id=>{
  const card=await req(tx.objectStore('cards').get(id));
  if(!card||card.deletedAt!==undefined||!Number.isFinite(card.updatedAt))fail('STALE');
  return [id,card.updatedAt];
 }));
 let sourceVersion:number|null=null;
 if(draft.draft.sourceId){
  const asset=await req(tx.objectStore('assets').get(draft.draft.sourceId));
  if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||!Number.isFinite(asset.createdAt))fail('DENIED');
  sourceVersion=asset.createdAt;
 }
 return {cards,sourceVersion};
}
type Snapshot=Awaited<ReturnType<typeof snapshot>>;
async function snapshot(tx:IDBTransaction,g:GroupGrant,sourceIds:string[],owners:readonly MappedOwner[]){
 const draft=await meta<Ledger>(tx,lookDraftId);
 if(!draft||draft.schema!==2||draft.creationKey!==g.creationKey||draft.draft.storyboard||draft.pending.length||
    !draft.draft.inputs&&!draft.prefs.quick.inputs)throw Error('NOT_ATOMIC');
 if(Object.values(draft.keys).some(k=>owners.some(o=>o===k.owner))||draft.paragraphAdvice?.some(a=>owners.some(o=>o===a.owner)))fail('DEPENDENCY');
 // P06 single drafts can be tied to a source without a ledgerId. Include their phantom range in the same transaction.
 const p06=await req(tx.objectStore('meta').getAll(IDBKeyRange.bound('p06:s1:draft:','p06:s1:draft:\uffff')));
 for(const {value:d} of p06){
  if(!d?.scope?.kind||d.scope.kind==='single'&&d.sourceId===draft.draft.sourceId)fail('DEPENDENCY');
 }
 const records=new Map<MappedOwner,SavedParameters>(),provenance=new Map<MappedOwner,GroupFieldSource|undefined>();
 for(const owner of owners){
  const record=await meta<SavedParameters>(tx,ownerKey(owner));
  if(!record||record.id!==owner||effectiveBlocks(draft).filter(b=>b.id===owner).length>1)throw Error('UNMAPPED_TARGET');
  validateSavedParameters(record);records.set(owner,record);
  provenance.set(owner,await meta<GroupFieldSource>(tx,groupSourceKey(draft,owner)));
 }
 const templates=await Promise.all(sourceIds.map(id=>req<Template|undefined>(tx.objectStore('templates').get(id))));
 if(templates.some(t=>!t||t.deletedAt!==undefined))fail('STALE');
 const {cards,sourceVersion}=await subjects(tx,draft);
 return {draft,records,provenance,templates:templates as Template[],cards,sourceVersion};
}
const basis=(s:Snapshot)=>[s.draft,[...s.records],[...s.provenance],s.templates,s.cards,s.sourceVersion];
const context=(s:Pick<Snapshot,'draft'|'cards'|'sourceVersion'>)=>JSON.stringify([s.draft.epoch,s.draft.draft.sourceId??null,s.sourceVersion,s.cards]);
async function atomic<T>(db:Store,mode:IDBTransactionMode,f:(tx:IDBTransaction)=>Promise<T>){
 const tx=(await db.open()).transaction(['meta','templates','cards','assets'],mode);
 const end=new Promise<void>((ok,no)=>{tx.oncomplete=()=>ok();tx.onabort=()=>no(Error('ROLLED_BACK'));});
 try{const [value]=await Promise.all([f(tx),end]);return value;}
 catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
}
interface Prepared {grant:GroupGrant;ticket:GroupTicket;state:Snapshot;sources:string[];owners:MappedOwner[];next:Ledger;
 updates:SavedParameters[];items:OwnedEffect[];original?:{id:string;record:Journal};digests:string[];fallback:string}
async function changes(state:Snapshot,next:Ledger,updates:SavedParameters[],items:OwnedEffect[],effects:GroupEffect[],action:GroupAction):Promise<GroupChange[]>{
 return Promise.all(effects.map(async effect=>{
  const owner=effect.owner as MappedOwner,item=items.find(i=>i.effect.id===effect.id)!;
  const saved=state.records.get(owner)!,updated=updates.find(r=>r.id===owner)??saved;
  const before=effectiveBlocks(state.draft).find(b=>b.id===owner),after=effectiveBlocks(next).find(b=>b.id===owner);
  const remaining=item.effect.sources.filter(s=>item.remaining.includes(s.id));
  const restores=action==='undo'&&!remaining.length;
  return {effectId:effect.id,owner,field:effect.field,...(effect.instanceId?{instanceId:effect.instanceId}:{}),
   before:action==='apply'?effect.before:effect.after,after:restores?effect.before:effect.after,
   editorBefore:action==='apply'?effect.editorBefore:effect.after,editorAfter:restores?effect.editorBefore:effect.after,
   beforeSources:state.provenance.get(owner)?.effect.sources??[],afterSources:remaining,
   ownerRevision:{before:saved.version,after:updated.version},
   generation:{before:paragraphSourceRevision(state.draft,owner),after:paragraphSourceRevision(next,owner)},
   blockDigest:{before:before?await digest(before):null,after:after?await digest(after):null},
   preset:{before:saved.config.preset,after:updated.config.preset},
   ...(effect.ratio?{ratio:{before:state.draft.prefs.quick.ratio,after:next.prefs.quick.ratio}}:{})};
 }));
}
export function createProfessionalGroupHost(db:Store,getGrant:()=>GroupGrant|undefined,
 approved:()=>GroupConfirmation|undefined,clock=Date.now){
 const pending=new Map<string,Prepared & {validUntil:number}>();
 function access(action:'read'|GroupAction,ids:readonly string[],owners:readonly string[]){
  const g=getGrant();
  if(!g||![g.actorId,g.workspaceId,g.visitId,g.creationKey].every(valid)||!Number.isSafeInteger(g.scopeRevision)||
   !Number.isFinite(g.expiresAt)||g.expiresAt<=clock()||!g.purposes.includes('read')||!g.purposes.includes(action)||
   ids.some(id=>!g.sourceIds.includes(id))||owners.some(id=>!g.owners.includes(id)))throw Error('DENIED');
  return structuredClone(g);
 }
 function retain(p:Prepared){
  if(!same(access(p.ticket.action,p.sources,p.owners),p.grant))fail('DENIED');
  if(pending.size>=16)pending.delete(pending.keys().next().value!);
  pending.set(p.ticket.token,{...p,validUntil:Math.min(clock()+300000,p.grant.expiresAt)});return structuredClone(p.ticket);
 }
 async function planGroup(input:GroupRequest){
  const q=structuredClone(input);validateGroupRequest(q);
  const ids=q.sources.map(s=>s.id),owners=[...groupOwners],grant=access('apply',ids,owners);
  if(q.creationKey!==grant.creationKey)fail('DENIED');
  const state=await atomic(db,'readonly',tx=>snapshot(tx,grant,ids,owners));
  if([...state.provenance.values()].some(Boolean))fail('DEPENDENCY');
  const ownerViews=new Map<string,ProfessionalMixOwner>();
  for(const [owner,record] of state.records){
   const lib=record.config.library??photographyLibraries[owner],locks=record.config.lockedVariables??[];
   const block=effectiveBlocks(state.draft).find(b=>b.id===owner);
   if(block?.bodySubject||block?.presetId||block?.libraryVersion)fail('DEPENDENCY');
   ownerViews.set(owner,{library:lib,version:record.version,locks,current:recoverChoice({lib,locks,saved:record.config.choice},
    effectiveBlocks(state.draft).find(b=>b.id===owner)),editor:record.config.choice,compatible:same(lib,photographyLibraries[owner])});
  }
  const view=reviewProfessionalMix({scope:{kind:'workbench'},revision:state.draft.revision,owners:ownerViews,
   sources:q.sources.map((ref,i)=>({ref,template:state.templates[i]}))},q.resolutions);
  const digests=await Promise.all(state.templates.map(digest));
  const plan=planProfessionalGroup(q,view,new Map(ids.map((id,i)=>[id,digests[i]])));
  const main=q.sources.find(s=>s.role==='main')!,token=crypto.randomUUID();
  const staged=stageProfessionalEdits({draft:state.draft,owners:state.records},plan.map(e=>e.edit),[],
   {creationKey:q.creationKey,plan:{id:main.id,revision:main.version}},token);
  if(staged.preview.warnings.length)fail('UNMAPPED_TARGET');
  advanceLedgerRevision(state.draft,staged.draft,owners);
  const items=staged.preview.rows.map(row=>{
   const owner=row.owner as MappedOwner;
   const effect={...row,sources:plan.find(p=>p.edit.id===row.id)!.sources};
   return {effect,remaining:effect.sources.map(s=>s.id),before:state.records.get(owner)!,
    beforeBlock:effectiveBlocks(state.draft).find(b=>b.id===owner)??null,after:staged.updates.find(r=>r.id===owner)!,
    afterBlock:effectiveBlocks(staged.draft).find(b=>b.id===owner)!,generation:paragraphSourceRevision(staged.draft,owner)};
  });
  const effects=items.map(i=>i.effect),diff=await changes(state,staged.draft,staged.updates,items,effects,'apply');
  const intentDigest=await digest(['apply',grant,q,basis(state),diff]);
  return retain({grant,ticket:{action:'apply',token,intentDigest,effects,changes:diff},state,sources:ids,owners,next:staged.draft,
   updates:staged.updates,items,digests,fallback:await digest(state.draft.prefs.quick.inputs??null)});
 }
 async function authorizedRecord(tx:IDBTransaction,g:GroupGrant,op:string,signature:string){
  if(!valid(op))fail('DENIED');
  const row=await meta<Journal>(tx,opKey(g,op));
  if(!row)return;
  access('read',row.sourceIds,row.receipt.effects.map(e=>e.owner));
  const draft=await meta<Ledger>(tx,lookDraftId);
  if(!draft||draft.epoch!==row.epoch||draft.creationKey!==g.creationKey||draft.draft.storyboard)throw Error('DENIED');
  if(context({draft,...await subjects(tx,draft)})!==row.context)fail('STALE');
  if(row.receipt.intentDigest!==signature)fail('CONFLICT');
  return row;
 }
 async function planUndo(operationId:string,intentDigest:string,input:Withdrawal[]){
  const selection=structuredClone(input);
  if(!Array.isArray(selection)||!selection.length||selection.length>2||new Set(selection.map(s=>s.effectId)).size!==selection.length)fail('DEPENDENCY');
  const grant=access('undo',[],[]);
  const {record,state}=await atomic(db,'readonly',async tx=>{
   const record=await authorizedRecord(tx,grant,operationId,intentDigest);
   if(!record||record.receipt.action!=='apply')throw Error('STALE');
   const owners=selection.map(s=>{
    const item=record.items.find(i=>i.effect.id===s.effectId);
    if(!item||!Array.isArray(s.sourceIds)||!s.sourceIds.length||new Set(s.sourceIds).size!==s.sourceIds.length||
     s.sourceIds.some(id=>!item.remaining.includes(id))||Object.keys(s).some(k=>!['effectId','sourceIds'].includes(k)))throw Error('DEPENDENCY');
    return item.effect.owner as MappedOwner;
   });
   access('undo',record.sourceIds,owners);
   return {record,state:await snapshot(tx,grant,record.sourceIds,owners)};
  });
  const digests=await Promise.all(state.templates.map(digest));
  if(context(state)!==record.context||!same(digests,record.sourceDigests))fail('STALE');
  const next=structuredClone(state.draft),items=structuredClone(record.items),blocks=[...effectiveBlocks(next)];
  const updates:SavedParameters[]=[],effects:GroupEffect[]=[];
  for(const {effectId,sourceIds} of selection){
   const item=items.find(i=>i.effect.id===effectId)!,e=item.effect,owner=e.owner as MappedOwner;
   const index=blocks.findIndex(b=>b.id===owner),proof=state.provenance.get(owner);
   const liveSources=e.sources.filter(s=>item.remaining.includes(s.id));
   if(!same(proof,{operationId,effect:{...e,sources:liveSources}})||!same(state.records.get(owner),item.after)||
    !same(blocks[index],item.afterBlock)||paragraphSourceRevision(next,owner)!==item.generation||
    e.ratio&&next.prefs.quick.ratio!==e.ratio.after)fail('STALE');
   item.remaining=item.remaining.filter(id=>!sourceIds.includes(id));
   effects.push({...e,sources:liveSources.filter(s=>sourceIds.includes(s.id))});
   if(item.remaining.length===0){
    if(item.beforeBlock)blocks[index]=item.beforeBlock;else blocks.splice(index,1);
    updates.push({...item.before,version:item.after.version+1});
    if(e.ratio)next.prefs.quick.ratio=e.ratio.before as typeof next.prefs.quick.ratio;
   }
  }
  next.draft.inputs={...(next.draft.inputs??next.prefs.quick.inputs)!,parameters:blocks};
  if(items.every(i=>!i.remaining.length)){
   if(!record.hadParameters&&blocks.length===0)delete next.draft.inputs.parameters;
   if(!record.hadInputs&&same(next.draft.inputs,next.prefs.quick.inputs)&&await digest(next.prefs.quick.inputs??null)===record.fallbackInputsDigest)delete next.draft.inputs;
  }
  const owners=[...state.records.keys()];advanceLedgerRevision(state.draft,next,owners);
  for(const item of items)if(owners.includes(item.effect.owner as MappedOwner))item.generation=paragraphSourceRevision(next,item.effect.owner);
  const diff=await changes(state,next,updates,items,effects,'undo');
  const token=crypto.randomUUID(),signature=await digest(['undo',grant,operationId,intentDigest,selection,basis(state),record.items,diff]);
  return retain({grant,ticket:{token,intentDigest:signature,action:'undo',effects,changes:diff},state,sources:record.sourceIds,owners,
   next,updates,items,original:{id:operationId,record},digests,fallback:record.fallbackInputsDigest});
 }
 async function confirm(input:GroupConfirmation){
  const c=structuredClone(input);
  if(!valid(c.operationId)||!valid(c.token)||!['apply','undo'].includes(c.action))fail('DENIED');
  const g=access(c.action,[],[]);
  const receipt=await atomic(db,'readwrite',async tx=>{
   const prior=await authorizedRecord(tx,g,c.operationId,c.intentDigest);
   if(!same(g,access(c.action,[],[])))fail('DENIED');
   if(prior){if(prior.token!==c.token||prior.receipt.action!==c.action)fail('CONFLICT');return prior.receipt;}
   const p=pending.get(c.token);
   if(!p||p.validUntil<=clock()||!same(c,approved())||!same(g,p.grant)||p.ticket.action!==c.action||p.ticket.intentDigest!==c.intentDigest)throw Error('DENIED');
   const current=await snapshot(tx,g,p.sources,p.owners);
   if(!same(basis(current),basis(p.state)))fail('STALE');
   const metaStore=tx.objectStore('meta');
   if(p.original){
    const key=opKey(g,p.original.id);
    if(!same(await meta(tx,key),p.original.record))fail('STALE');
    metaStore.put({id:key,value:{...p.original.record,items:p.items}});
   }
   if(!same(access(c.action,p.sources,p.owners),p.grant)||!same(c,approved())||pending.get(c.token)!==p||p.validUntil<=clock())fail('DENIED');
   metaStore.put({id:lookDraftId,value:p.next});
   for(const r of p.updates)metaStore.put({id:ownerKey(r.id),value:r});
   for(const i of p.items)if(p.owners.some(o=>o===i.effect.owner)&&i.remaining.length){
    const effect={...i.effect,sources:i.effect.sources.filter(s=>i.remaining.includes(s.id))};
    metaStore.add({id:groupSourceKey(p.next,effect.owner),value:{effect,operationId:p.original?.id??c.operationId}});
   }
   const receipt:GroupReceipt={action:c.action,operationId:c.operationId,intentDigest:c.intentDigest,creationKey:g.creationKey,
    draftRevision:p.next.revision,effects:p.ticket.effects,changes:p.ticket.changes,...(p.original?{originalOperationId:p.original.id}:{})};
   const journal:Journal={receipt,token:c.token,epoch:p.next.epoch,context:context(current),sourceIds:p.sources,sourceDigests:p.digests,
    items:p.original?[]:p.items,hadInputs:!!current.draft.draft.inputs,hadParameters:!!(current.draft.draft.inputs??current.draft.prefs.quick.inputs)?.parameters,
    fallbackInputsDigest:p.fallback};
   metaStore.add({id:opKey(g,c.operationId),value:journal});
   return receipt;
  });
  pending.delete(c.token);return structuredClone(receipt);
 }
 async function check(operationId:string,signature:string){
  const g=access('read',[],[]);
  return atomic(db,'readonly',async tx=>{
   const row=await authorizedRecord(tx,g,operationId,signature);
   if(!same(g,access('read',[],[])))fail('DENIED');
   return row?.receipt??null;
  });
 }
 function cancel(token:string){
  const p=pending.get(token);
  if(!p)return false;
  if(!same(access(p.ticket.action,p.sources,p.owners),p.grant))fail('DENIED');
  return pending.delete(token);
 }
 return {planGroup,planUndo,confirm,check,cancel};

}
