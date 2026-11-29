import {registeredCameraRatio} from '../shared/camera-ratio';
import {draftSignature} from '../shared/draft-comparison';
import type {Template} from '../shared/types';
import {photographyLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {effective,layerContributes,type Library,type Choice,type Fields} from '../shared/configurator';
import {retainLockedFields} from '../shared/parameter-locks';
import {advanceLedgerRevision,paragraphSourceRevision,effectiveBlocks,lookDraftId,type Ledger} from './look-draft';
import {compileOwner,recoverChoice} from './look-owners';
import type {AgentAuthority,AgentPlan,AgentTransactions,DiffRow,Edit,MappedOwner,PlanApproval,
 DirectorUndoReceipt,DirectorUndoTransactions,TransactionPreview,TransactionReceipt,TxReason,TxResult} from '../shared/global-agent-g2';

const fields={camera_variation:['aspect_ratio','focal_length'],lighting:['CR','LH']} as const;
class Rejected extends Error {constructor(readonly reason:TxReason){super(reason);}}
function reject(reason:TxReason):never{throw new Rejected(reason);}
const equal=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
function request<T>(r:IDBRequest<T>):Promise<T>{
 return new Promise((resolve,fail)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>fail(r.error);});
}
// Only IDB requests may be awaited inside body. Resolve to callers strictly after transaction completion.
async function transact<T>(db:IDBDatabase,mode:IDBTransactionMode,body:(store:IDBObjectStore)=>Promise<T>,tables:string[]=['meta']):Promise<T>{
 const tx=db.transaction(tables,mode);
 const finished=new Promise<void>((resolve,fail)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>fail(tx.error??Error('abort'));});
 try{const [value]=await Promise.all([body(tx.objectStore('meta')),finished]);return value;}
 catch(error){try{tx.abort();}catch{}await finished.catch(()=>{});throw error;}
}
async function result<T>(work:()=>Promise<T>):Promise<TxResult<T>>{
 try{return {ok:true,value:await work()};}catch(e){return {ok:false,reason:e instanceof Rejected?e.reason:'INTERRUPTED'};}
}
function validId(id:string){return typeof id==='string'&&id.length>0&&id.length<=128;}
function validatePlan(plan:AgentPlan,excluded:readonly string[],auth:AgentAuthority){
 if(plan.id!==auth.plan.id||plan.revision!==auth.plan.revision)reject('STALE');
 if(!Array.isArray(plan.edits)||!plan.edits.length||plan.edits.length>64)reject('CONFLICT');
 const ids=new Set(plan.edits.map(e=>e.id));
 if(ids.size!==plan.edits.length||[...ids].some(id=>!validId(id))||new Set(excluded).size!==excluded.length||excluded.some(id=>!ids.has(id)))reject('CONFLICT');
 const edits=plan.edits.filter(e=>!excluded.includes(e.id));
 if(!edits.length)reject('CONFLICT');
 const targets=new Set<string>();
 for(const e of edits){
  if(!Object.hasOwn(fields,e.owner)||!(fields[e.owner as MappedOwner] as readonly string[]).includes(e.field))reject('BLOCKED_MAPPING');
  if(!auth.owners.includes(e.owner))reject('DENIED');
  if(e.field==='LH'?!validId(e.instanceId!):e.instanceId!==undefined)reject('BLOCKED_MAPPING');
  const key=JSON.stringify([e.owner,e.field,e.instanceId]);if(targets.has(key))reject('CONFLICT');targets.add(key);
 }
 return edits;
}
const ownerKey=(owner:string)=>'parameter-library:'+owner;
type Records={draft:Ledger;owners:Map<MappedOwner,SavedParameters>};
async function readRecords(store:IDBObjectStore,edits:readonly Edit[],a:AgentAuthority):Promise<Records>{
 const owners=[...new Set(edits.map(e=>e.owner as MappedOwner))];
 const [draftRow,...records]=await Promise.all([lookDraftId,...owners.map(ownerKey)].map(k=>request(store.get(k))));
 const draft=draftRow?.value as Ledger;
 if(draft?.schema!==2||!draft.draft.inputs&&!draft.prefs?.quick?.inputs)reject('BLOCKED_MAPPING');
 if(draft.creationKey!==a.creationKey)reject('STALE');
 if(draft.draft.storyboard)reject('BLOCKED_MAPPING');
 if(draft.pending.length||Object.values(draft.keys).some(k=>owners.includes(k.owner as MappedOwner)))reject('BLOCKED_MAPPING');
 const map=new Map<MappedOwner,SavedParameters>();
 owners.forEach((id,i)=>{
  const row=records[i]?.value as SavedParameters;
  if(!row||row.id!==id)reject('BLOCKED_MAPPING');
  try{validateSavedParameters(row);}catch{reject('BLOCKED_MAPPING');}
  map.set(id,row);
 });
 return {draft,owners:map};
}
function target(lib:Library,c:Choice,e:Edit):Fields{
 if(!e.instanceId)return c;
 const layers=c.layers??[],ids=layers.map(l=>l.instanceId);
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)reject('BLOCKED_MAPPING');
 const layer=layers.find(l=>l.instanceId===e.instanceId);
 if(!layer||!layer.selections.LS?.length||!layerContributes(lib,c,layer))reject('BLOCKED_MAPPING');
 return layer;
}
export function stageProfessionalEdits(records:Records,edits:readonly Edit[],excluded:readonly string[],auth:Pick<AgentAuthority,'plan'|'creationKey'>,token:string){
 const old=records.draft,draft=structuredClone(old),blocks=[...effectiveBlocks(draft)],rows:DiffRow[]=[],warnings=new Set<string>();
 const updates:SavedParameters[]=[];
 for(const [owner,record] of records.owners){
  const lib=record.config.library??photographyLibraries[owner],locks=record.config.lockedVariables??[];
  const data={lib,locks,saved:record.config.choice},index=blocks.findIndex(b=>b.id===owner),block=blocks[index];
  const active=recoverChoice(data,block);if(!active)reject('BLOCKED_MAPPING');
  if(owner==='camera_variation'&&block?.ratio&&block.ratio!==draft.prefs.quick.ratio)reject('BLOCKED_MAPPING');
  const editor=structuredClone(record.config.choice);
  const compact=block?compileOwner(data,active,false).block.text!==block.text:record.config.compact;
  for(const e of edits.filter(e=>e.owner===owner)){
   const variable=lib.variables.find(v=>v.id===e.field);
   if(record.config.library&&!equal(record.config.library,photographyLibraries[owner]))reject('BLOCKED_MAPPING');
   if(!variable||!variable.options.some(o=>o.id===e.optionId)||variable.selection_type!=='single')reject('BLOCKED_MAPPING');
   if(locks.includes(e.field)||variable.parent_variable&&locks.includes(variable.parent_variable))reject('LOCKED');
   const a=target(lib,active,e),b=target(lib,editor,e);
   if([a,b].some(f=>f.custom_values[e.field]||f.colors?.[e.field]))reject('BLOCKED_MAPPING');
   const diff:DiffRow={...e,before:[...(effective(lib,a)[e.field]??[])],editorBefore:[...(effective(lib,b)[e.field]??[])],
    after:[e.optionId],ownerRevision:record.version,libraryVersion:lib.version};
   if(record.config.preset)diff.editorPreset={before:record.config.preset,after:''};
   a.selections[e.field]=[e.optionId];b.selections[e.field]=[e.optionId];rows.push(diff);
  }
  // Reuse M13 ID/colour binding validation even for a global edit with existing lamps.
  try{retainLockedFields(lib,editor,editor,locks);retainLockedFields(lib,active,active,locks);}catch{reject('BLOCKED_MAPPING');}
  const compiled=compileOwner(data,active,compact);compiled.issues.forEach(s=>warnings.add(s));
  if(index<0)blocks.push(compiled.block);else blocks[index]=compiled.block;
  const ratio=rows.find(r=>r.owner===owner&&r.field==='aspect_ratio');
  if(ratio){if(!registeredCameraRatio(lib,ratio.after[0])||!compiled.block.ratio)reject('BLOCKED_MAPPING');ratio.ratio={before:draft.prefs.quick.ratio,after:compiled.block.ratio};draft.prefs.quick.ratio=compiled.block.ratio;}
  const next={...record,version:record.version+1,config:{...record.config,choice:editor,preset:''}};
  validateSavedParameters(next);updates.push(next);
 }
 draft.draft.inputs={...(draft.draft.inputs??draft.prefs.quick.inputs)!,parameters:blocks};
 advanceLedgerRevision(old,draft);
 const preview:TransactionPreview={token,creationKey:auth.creationKey,planId:auth.plan.id,planRevision:auth.plan.revision,draftRevision:old.revision,
  rows,excluded:[...excluded],warnings:[...warnings]};
 return {preview,draft,updates};
}
interface Prepared {auth:AgentAuthority;edits:Edit[];excluded:string[];preview:TransactionPreview;basis:string}
const basis=(records:Records)=>draftSignature([records.draft,[...records.owners]])!;
function validAuthority(a:AgentAuthority){
 return validId(a.workspaceId)&&validId(a.sessionId)&&validId(a.creationKey)&&validId(a.plan?.id)&&
  Number.isSafeInteger(a.plan?.revision)&&a.plan.revision>=0&&Number.isSafeInteger(a.scopeRevision)&&a.scopeRevision>=0&&Array.isArray(a.owners);
}
const journalKey=(workspace:string,session:string,op:string)=>'global-agent:g2:'+JSON.stringify([workspace,session,op]);

/** Isolated entry. Construct with the current workspace's existing DB and trusted UI callbacks.
 * A receiver cannot supply authority in its plan or give itself permission to apply. */
export function createAgentTransactions(db:IDBDatabase,getAuthority:()=>AgentAuthority|undefined,
 getApproval:()=>PlanApproval|undefined,clock=Date.now,
 source?:{template:Template;cards:readonly {id:string;updatedAt:number}[]}):AgentTransactions & DirectorUndoTransactions{
 const initial=getAuthority();if(!initial)reject('DENIED');
 const {workspaceId,sessionId,creationKey}=initial;
 const pending=new Map<string,Prepared>();
 type RestorePoint={auth:AgentAuthority; edits:Edit[]; before:Records; after:string; receipt:TransactionReceipt};
 const restore=new Map<string,RestorePoint>();
 const undoTokens=new Map<string,string>();
 const undoKey=(op:string)=>'director-undo:'+journalKey(workspaceId,sessionId,op);
 async function checkRestore(store:IDBObjectStore,id:string,a:AgentAuthority){
  const point=restore.get(id);
  if(!point||!equal(a,point.auth))reject('STALE');
  await checkSource(store);
  const current=await readRecords(store,point.edits,a);
  if(basis(current)!==point.after)reject('STALE');
  return {point,current};
 }
 const tables=source?['meta','templates','cards']:['meta'];
 async function checkSource(store:IDBObjectStore){
  if(!source)return;
  const tx=store.transaction;
  const [template,...cards]=await Promise.all([request(tx.objectStore('templates').get(source.template.id)),
   ...source.cards.map(card=>request(tx.objectStore('cards').get(card.id)))]);
  if(!equal(template,source.template)||cards.some((card,i)=>!card||card.deletedAt!==undefined||card.updatedAt!==source.cards[i].updatedAt))reject('STALE');
 }
 function authority(){
  const a=getAuthority();
  if(!a||!validAuthority(a)||a.workspaceId!==workspaceId||a.sessionId!==sessionId||a.creationKey!==creationKey||
   !Number.isFinite(a.expiresAt)||a.expiresAt<=clock())reject('DENIED');
  return structuredClone(a);
 }
 function checkApproval(r:PlanApproval,a:AgentAuthority){
  if(!equal(getApproval(),r)||!equal(authority(),a))reject('DENIED');
 }
 return {
  preview:(plan,excluded=[])=>result(async()=>{
   const a=authority(),omitted=[...excluded],edits=structuredClone(validatePlan(plan,omitted,a));
   const token=crypto.randomUUID();
   const item=await transact(db,'readonly',async store=>{
    await checkSource(store);
    const records=await readRecords(store,edits,a),{preview}=stageProfessionalEdits(records,edits,omitted,a,token);
    return {auth:a,edits,excluded:omitted,preview,basis:basis(records)};
   },tables);
   if(!equal(authority(),a))reject('STALE');
   if(pending.size>=32)pending.delete(pending.keys().next().value!);
   pending.set(token,item);return structuredClone(item.preview);
  }),
  apply:input=>result(async()=>{
   const r={...input},a=authority();if(!validId(r.operationId)||!validId(r.token))reject('DENIED');
   checkApproval(r,a);
   const key=journalKey(workspaceId,sessionId,r.operationId);
   let point:RestorePoint|undefined;
   const applied=await transact(db,'readwrite',async store=>{
    const prior=(await request(store.get(key)))?.value as TransactionReceipt|undefined;
    if(prior){
     checkApproval(r,a);if(prior.token!==r.token||prior.creationKey!==creationKey)reject('CONFLICT');
     if(prior.rows.some(row=>!a.owners.includes(row.owner)))reject('DENIED');
     return prior;
    }
    const item=pending.get(r.token);if(!item||!equal(a,item.auth))reject('STALE');
    await checkSource(store);
    const records=await readRecords(store,item.edits,a);
    if(basis(records)!==item.basis)reject('STALE');
    const next=stageProfessionalEdits(records,item.edits,item.excluded,a,r.token);
    if(!equal(next.preview,item.preview))reject('STALE');
    checkApproval(r,a);
    const receipt:TransactionReceipt={...next.preview,operationId:r.operationId,creationKey,
     committedDraftRevision:next.draft.revision,ownerRevisions:Object.fromEntries(next.updates.map(v=>[v.id,v.version]))};
    const adopted=receipt.rows.map(row=>({owner:row.owner,field:row.field,optionId:row.optionId,
     ...(row.instanceId?{instanceId:row.instanceId}:{}),operationId:r.operationId,receiptKey:key,
     planId:receipt.planId,planRevision:receipt.planRevision,generation:paragraphSourceRevision(next.draft,row.owner)}));
    next.draft.paragraphAdvice=[...(next.draft.paragraphAdvice??[]).filter(old=>!adopted.some(n=>
     n.owner===old.owner&&n.field===old.field&&n.instanceId===old.instanceId&&n.optionId!==old.optionId)),...adopted];
    const writes=[...next.updates.map(row=>({id:ownerKey(row.id),value:row})),{id:lookDraftId,value:next.draft}];
    for(const row of writes)await request(store.put(row));
    await request(store.add({id:key,value:receipt}));
    const verified=await Promise.all([...writes.map(w=>w.id),key].map(k=>request(store.get(k))));
    if(!equal(verified.map(v=>v?.value),[...writes.map(w=>w.value),receipt]))reject('INTERRUPTED');
    const committed:Records={draft:next.draft,owners:new Map(next.updates.map(row=>[row.id as MappedOwner,row]))};
    point={auth:a,edits:item.edits,before:records,after:basis(committed),receipt};
    checkApproval(r,a);return receipt;
   },tables);
   if(point){restore.clear();undoTokens.clear();restore.set(r.operationId,point);}
   return applied;
  }),
  previewUndo:originalOperationId=>result(async()=>{
   const a=authority(),token=crypto.randomUUID();
   const applied=await transact(db,'readonly',async store=>(await checkRestore(store,originalOperationId,a)).point.receipt,tables);
   if(!equal(a,authority()))reject('DENIED');
   undoTokens.clear();undoTokens.set(token,originalOperationId);
   return {token,originalOperationId,applied:structuredClone(applied)};
  }),
  undo:(originalOperationId,input)=>result(async()=>{
   const a=authority(),approval={...input};
   if(!validId(approval.operationId)||!validId(approval.token)||approval.operationId===originalOperationId)reject('DENIED');
   checkApproval(approval,a);
   const receipt=await transact(db,'readwrite',async store=>{
    const key=undoKey(approval.operationId);
    const prior=(await request(store.get(key)))?.value as DirectorUndoReceipt|undefined;
    if(prior){
     if(prior.token!==approval.token||prior.originalOperationId!==originalOperationId)reject('CONFLICT');
     checkApproval(approval,a);return prior;
    }
    if(undoTokens.get(approval.token)!==originalOperationId)reject('DENIED');
    const {point,current}=await checkRestore(store,originalOperationId,a);
    // Only restore fields the original commit wrote. Revisions always move forward.
    const draft=structuredClone(current.draft);
    if(point.before.draft.draft.inputs===undefined)delete draft.draft.inputs;
    else draft.draft.inputs=point.before.draft.draft.inputs;
    draft.prefs.quick.ratio=point.before.draft.prefs.quick.ratio;
    advanceLedgerRevision(current.draft,draft);
    if(draft.paragraphAdvice)draft.paragraphAdvice=draft.paragraphAdvice.filter(row=>row.operationId!==originalOperationId);
    for(const [id,saved] of point.before.owners){
     const now=current.owners.get(id)!;
     await request(store.put({id:ownerKey(id),value:{...now,config:saved.config,version:now.version+1}}));
    }
    await request(store.put({id:lookDraftId,value:draft}));
    const ack:DirectorUndoReceipt={...approval,originalOperationId,draftRevision:draft.revision};
    await request(store.add({id:key,value:ack}));
    checkApproval(approval,a);return ack;
   },tables);
   restore.delete(originalOperationId);undoTokens.delete(approval.token);return receipt;
  }),
  checkUndo:operationId=>result(async()=>{
   const a=authority();if(!validId(operationId))reject('DENIED');
   const row=await transact(db,'readonly',s=>request(s.get(undoKey(operationId))));
   if(!equal(a,authority()))reject('DENIED');
   return (row?.value as DirectorUndoReceipt|undefined)??null;
  }),
  check:operationId=>result(async()=>{
   const a=authority();if(!validId(operationId))reject('DENIED');
   const stored=await transact(db,'readonly',s=>request(s.get(journalKey(workspaceId,sessionId,operationId))));
   if(!equal(a,authority()))reject('DENIED');
   const receipt=stored?.value as TransactionReceipt|undefined;
   if(receipt&&(receipt.creationKey!==creationKey||receipt.rows.some(r=>!a.owners.includes(r.owner))))reject('DENIED');
   return receipt??null;
  })
 };
}
