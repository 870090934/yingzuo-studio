import {generationPrompt} from '../shared/domain';
import { readLookContext, type LookHost } from './look-context';
import { LookDraft, advanceLedgerRevision, effectiveBlocks, lookDraftId, same, storedOutcome, type Ledger, type OwnerPatch, type Entry } from './look-draft';
import { compileOwner, digest, owners, recoverChoice, visibleLooks } from './look-owners';
import { inspectLook,protectedKeys,monochromeConflict } from './portrait-look';
import { Store } from './store';
import { normalizeGenerationInputs } from '../shared/preparation';
import {committedCompilerRef} from './look-receipt-compat';
import type { InspectChoice, Operation, Outcome, Reason, Receipt, Origin, Inspection } from '../shared/portrait-look';
import type { PortraitLookWriteAPI, WriteDirectory } from '../shared/portrait-look-b';

type Guards=Parameters<Store['write']>[0];
class Rejected extends Error {
 constructor(readonly code:Reason['code'],message:string){super(message);}
}
function reject(code:Reason['code'],message:string):never{throw new Rejected(code,message);}
const stale=():never=>reject('STALE_CONTEXT','草稿或专业资料已变化，请重新预览');
// Collect exactly the host records used by compilation; validate again inside the commit transaction.
export function guardedReader(db:Store,guards:Guards){
 return new Proxy(db,{get(target,key){
  if(key==='get')return async(table:Parameters<Store['get']>[0],id:string)=>{
   const seen=await db.get(table,id);
   guards.push({table,id,update:current=>{if(!same(current,seen))stale();}});return seen;
  };
  if(key==='all')return async(table:Parameters<Store['all']>[0])=>{
   const seen=await db.all(table);
   guards.push({table,verifyAll:current=>{if(!same(current,seen))stale();}});return seen;
  };
  return Reflect.get(target,key,target);
 }});
}
function hostFor(db:Store,s:Ledger,guards:Guards=[]){
 return readLookContext(guardedReader(db,guards),{get:async()=>({prefs:s.prefs,draft:s.draft,colorRevision:s.colorRevision})},s);
}
function receipts(s:Ledger,h:LookHost|undefined){
 return Promise.all(s.journal.filter(e=>e.receipt.creationKey===s.creationKey).map(async e=>({
  ...e.receipt,canUndo:!!h&&canReverse(s,e,h)&&!!await committedCompilerRef(s,h,e,'undo')
 })));
}
function canReverse(s:Ledger,e:Entry,h:LookHost){
 return e.receipt.action==='apply'&&!!e.confirmed&&e.contextEpoch===s.epoch&&!h.stopReason&&!!h.context.person&&
  same(e.confirmed.ownerRefs.filter(r=>e.patches.some(p=>p.owner===r.owner)),h.context.owners.filter(r=>e.patches.some(p=>p.owner===r.owner)))&&
  same(h.context.person.card,e.receipt.card)&&e.receipt.writes.every(w=>s.keys[w.difference.effectiveKey]?.generation===w.generation);
}
function origins(s:Ledger){return new Map(Object.entries(s.keys).flatMap(([key,v]):[string,Origin][]=>v.origin?[[key,v.origin]]:[]));}
function patchBlocks(s:Ledger,patches:OwnerPatch[],reverse:boolean){
 const inputs=structuredClone(s.draft.inputs??normalizeGenerationInputs(s.prefs.quick.inputs,s.prefs.quick.mode));
 const blocks=[...effectiveBlocks(s)];
 for(const p of patches){
  const target=reverse?p.before:p.after,i=blocks.findIndex(b=>b.id===p.owner);
  if(target&&i>=0)blocks[i]=target;else if(target)blocks.push(target);else if(i>=0)blocks.splice(i,1);
 }
 inputs.parameters=blocks.length?blocks:undefined;
 s.draft={...s.draft,inputs};
 if(patches.some(p=>p.owner==='photographic_color'))s.colorRevision=crypto.randomUUID();
}
function applyPatches(s:Ledger,h:LookHost,i:Inspection):OwnerPatch[]{
 return owners.flatMap(owner=>{
  const picked=i.suggestions.filter(x=>x.owner===owner&&i.picked.includes(x.id));if(!picked.length)return [];
  const before=effectiveBlocks(s).find(b=>b.id===owner)??null,data=h.libraries[owner],choice=recoverChoice(data,before??undefined);
  if(!choice)reject('REBUILD_OWNER','当前模块需由原编辑器重建');
  for(const v of picked){
   delete choice.custom_values[v.variableId];if(choice.colors)delete choice.colors[v.variableId];
   choice.selections[v.variableId]=[...v.optionIds];
  }
  const compiled=compileOwner(data,choice,i.mode==='short');if(compiled.issues.length)reject('CONFLICT',compiled.issues.join('；'));
  return [{owner,before,after:{...before,...compiled.block}}];
 });
}
// Other keys in the same owner may have been edited since adoption.
function inversePatches(s:Ledger,h:LookHost,entry:Entry):OwnerPatch[]{
 return entry.patches.map(p=>{
  const live=effectiveBlocks(s).find(b=>b.id===p.owner)??null;
  if(same(live,p.after))return p;
  const data=h.libraries[p.owner],choice=recoverChoice(data,live??undefined),before=recoverChoice(data,p.before??undefined);
  if(!choice||!before||!live)reject('REBUILD_OWNER','无法逐项还原当前专业模块');
  const compact=compileOwner(data,choice,true).block.text===live.text;
  for(const {difference:d} of entry.receipt.writes){
   if(d.owner!==p.owner||d.source!=='selection')continue;
   const variable=JSON.parse(d.effectiveKey).at(-1) as string;
   for(const field of ['selections','custom_values','colors'] as const){
    const target=choice[field],source=before[field];
    if(target)delete target[variable];
    if(source&&Object.hasOwn(source,variable))Object.assign(choice[field]??={}, {[variable]:structuredClone(source[variable])});
   }
  }
  const compiled=compileOwner(data,choice,compact);
  if(compiled.issues.length)reject('CONFLICT',compiled.issues.join('；'));
  return {owner:p.owner,before:{...live,...compiled.block},after:live};
 });
}
// Re-run the workbench compiler with the exact blocks that dispatch would persist.
async function previewWrite(db:Store,s:Ledger,h:LookHost,choice:InspectChoice,guards:Guards=[]){
 const i=await inspectLook(h,choice,await receipts(s,h),origins(s));
 if(i.stopReason||i.bodyState!=='candidate')return i;
 for(const mode of ['full','short'] as const){
  const candidate={...s,draft:structuredClone(s.draft),prefs:structuredClone(s.prefs)};
  patchBlocks(candidate,applyPatches(s,h,{...i,mode}),false);
  if(i.confirmationIds.some(id=>i.differences.find(r=>r.id===id)?.source==='derived'))candidate.prefs.quick.ratio=i.taskRatio!;
  const out=await hostFor(db,candidate,guards);
  if(out.stopReason||!out.snapshot){
   i.stopReason=out.stopReason??{code:'REBUILD_OWNER',message:'无法编译候选工作台草稿',keys:[]};
   i.bodyState='unavailable';i.full='';i.short='';i.taskRatio=null;i.attachments=[];return i;
  }
  i[mode]=generationPrompt(out.snapshot);i.taskRatio=out.snapshot.ratio;i.attachments=out.context.references;
 }
 i.previewDigest=await digest([h.context.basis,choice.look,i.confirmationIds,choice.mode,i.full,i.short,i.taskRatio,i.attachments]);
 return i;
}
export class LookWriter implements PortraitLookWriteAPI {
 private queue:Promise<unknown>=Promise.resolve();
 private plans=new Map<string,{choice:InspectChoice;digest:string;expires:number}>();
 constructor(private repo:LookDraft){}
 async open():Promise<WriteDirectory>{
  const s=await this.repo.start(),h=await hostFor(this.repo.db,s);
  return {schema:2,readOnly:false,operations:['open','inspect','dispatch','check'],creationKey:s.creationKey,
   pending:(s.pending??[]).map(({creationKey,requestId,action})=>({creationKey,requestId,action})),context:h.context,looks:visibleLooks(h.entries),capabilities:owners,stopReason:h.stopReason,
   features:{persistentReceipts:true,undo:true,lookGeneration:true,history:true,settleMissing:true}};
 }
 async inspect(choice:InspectChoice){
  const s=await this.repo.start(),h=await hostFor(this.repo.db,s);
  const i=await previewWrite(this.repo.db,s,h,choice);
  if(i.bodyState==='candidate'&&!i.stopReason&&i.confirmationIds.length){
   const now=Date.now();for(const [k,p] of this.plans)if(p.expires<=now)this.plans.delete(k);
   if(this.plans.size>=256)this.plans.delete(this.plans.keys().next().value!);
   i.approval=crypto.randomUUID();this.plans.set(i.approval,{choice:structuredClone(choice),digest:i.previewDigest,expires:now+300000});
  }
  return i;
 }
 async history(creationKey:string){
  const state=await this.repo.current();
  if(!state||state.creationKey!==creationKey)throw Error('当前草稿已变化，请刷新后读取回执');
  // Always return the immutable archive. Undo is available only with a valid live context.
  let h:LookHost|undefined;
  try{h=await hostFor(this.repo.db,state);}catch{/* Unavailable libraries do not erase receipts. */}
  const rows=await receipts(state,h);
  return {creationKey,receipts:rows};
 }
 async check(creationKey:string,requestId:string,settleMissing=false):Promise<Outcome>{
  if(!creationKey||typeof creationKey!=='string'||!requestId||typeof requestId!=='string'||requestId.length>160)throw Error('原操作查询键无效');
  if(settleMissing)return this.repo.settleMissing(creationKey,requestId);
  const s=await this.repo.current(),pending=s?.pending?.some(p=>p.creationKey===creationKey&&p.requestId===requestId)??false;return (s&&storedOutcome(s,{creationKey,requestId})?.outcome)??
   {creationKey,requestId,state:'unknown',pending,reason:{code:'RESULT_UNKNOWN',message:'尚未查到原操作回执',keys:[]}};
 }
 dispatch(op:Operation):Promise<Outcome>{
  const run=this.queue.then(()=>this.execute(op));this.queue=run.catch(()=>{});return run;
 }
 private async execute(op:Operation):Promise<Outcome>{
  if(!op||!['apply','undo'].includes(op.action)||typeof op.requestId!=='string'||!op.requestId||op.requestId.length>160||
     typeof op.creationKey!=='string'||typeof (op.action==='apply'?op.approval:op.receiptId)!=='string')throw Error('人像风格写请求无效');
  const signature=await digest(op),{state:s,claimed}=await this.repo.register(op,signature),base={creationKey:op.creationKey,requestId:op.requestId};
  const replay=(old:NonNullable<ReturnType<typeof storedOutcome>>):Outcome=>(old.signature===signature||old.signature==='not-received')?old.outcome:
   {...base,state:'blocked',reason:{code:'REQUEST_MISMATCH',message:'同一请求编号已用于另一操作',keys:[]}};
  const previous=storedOutcome(s,op);if(previous)return replay(previous);
  const matches=(p:{creationKey:string;requestId:string})=>p.creationKey===op.creationKey&&p.requestId===op.requestId;
  if(!claimed){
   const p=s.pending.find(matches);
   if(p?.signature!==signature)return {...base,state:'blocked',reason:{code:'REQUEST_MISMATCH',message:'请求编号已占用',keys:[]}};
   return this.check(op.creationKey,op.requestId);
  }
  const guards:Guards=[];
  try{
   if(s.creationKey!==op.creationKey)stale();
   const h=await hostFor(this.repo.db,s,guards),entry=await this.change(op,s,h,guards);
   const outcome:Outcome={...base,state:op.action==='apply'?'applied':'undone',receiptId:entry.receipt.id,draftRevision:String(s.revision+1)};
   const expected=s.revision;
   await this.repo.db.write([...guards,{table:'meta',id:lookDraftId,update:row=>{
    const live=row?.value as Ledger|undefined;
    if(!live||live.creationKey!==s.creationKey||live.revision!==expected||storedOutcome(live,op)||!live.pending?.some(matches))return stale();
    advanceLedgerRevision(live,s,entry.receipt.writes.map(write=>write.difference.owner));
    s.pending=live.pending.filter(p=>!matches(p));
    s.results=[...live.results,{signature,outcome}];s.journal.push(entry);return {id:lookDraftId,value:s};
   }}]);
   return outcome;
  }catch(e){
   // The dispatch transaction has settled. Record a rejection only if a reread in
   // the same write transaction finds no committed outcome for this request.
   const failure=e instanceof Rejected?e:new Rejected('STALE_PLAN','原操作未提交，请重新预览');
   const outcome:Outcome={...base,state:failure.code==='STALE_PLAN'?'expired':'blocked',reason:{code:failure.code,message:failure.message,keys:[]}};
   const row=await this.repo.db.mutate('meta',lookDraftId,row=>{
    const live=row!.value as Ledger;live.pending=live.pending.filter(p=>!matches(p));if(!storedOutcome(live,op))live.results.push({signature,outcome});return row!;
   });
   return replay(storedOutcome(row.value as Ledger,op)!);
  }
 }
 private async change(op:Operation,s:Ledger,h:LookHost,guards:Guards):Promise<Entry>{
  if(h.stopReason)reject(h.stopReason.code,h.stopReason.message);
  const gen=String(s.revision+1),id=crypto.randomUUID(),ratioBefore=s.prefs.quick.ratio;
  let receipt:Receipt,patches:OwnerPatch[];
  let confirmed:Entry['confirmed'];
  if(op.action==='apply'){
   const plan=this.plans.get(op.approval);if(!plan||plan.expires<=Date.now())reject('STALE_PLAN','确认已过期，请重新预览');
   const i=await previewWrite(this.repo.db,s,h,plan.choice,guards);
   if(i.stopReason)reject(i.stopReason.code,i.stopReason.message);
   if(i.previewDigest!==plan.digest||!i.confirmationIds.length||i.bodyState!=='candidate')stale();
   patches=applyPatches(s,h,i);
   confirmed={basis:h.context.basis,full:i.full,short:i.short,ratio:i.taskRatio,attachments:i.attachments,ownerRefs:h.context.owners};
   const writes=i.differences.filter(d=>i.confirmationIds.includes(d.id)).map(d=>({difference:{...d,afterOrigin:{kind:'look' as const,look:i.look,receiptId:id}},generation:gen}));
   receipt={id,look:i.look,lookTitle:h.entries.find(e=>e.summary.id===i.look.id)!.summary.title,subject:h.context.person!.displayName,
    creationKey:s.creationKey,requestId:op.requestId,mode:i.mode,shot:h.context.shot,card:h.context.person!.card,action:'apply',
    atRevision:gen,writes,previewDigest:i.previewDigest,canUndo:true};
   patchBlocks(s,patches,false);
   if(writes.some(w=>w.difference.source==='derived'))s.prefs.quick.ratio=i.taskRatio!;
  }else{
   const original=s.journal.find(e=>e.receipt.id===op.receiptId);
   if(!original||!canReverse(s,original,h))reject('UNDO_SUPERSEDED','原操作涉及的配置或人物已变化');
   patches=inversePatches(s,h,original);
   if(original.ownerVersions!==await digest(h.context.owners.filter(x=>patches.some(p=>p.owner===x.owner))))reject('STALE_OWNER','模块版本或锁定已变化，请重新预览');
   const old=original.receipt;
   const compilerRef=await committedCompilerRef(s,h,original,'undo');
   if(!compilerRef)reject('STALE_PLAN','原采用回执与当前专业设置不一致');
   const currentView=await inspectLook(h,{creationKey:s.creationKey,look:compilerRef,mode:old.mode,picked:[]});
   if(currentView.stopReason)reject(currentView.stopReason.code,currentView.stopReason.message);
   for(const w of old.writes){
    if(w.difference.kind==='reconfirm')continue;
    const mono=monochromeConflict(h,w.difference.owner,w.difference.before?.optionIds);
    if(mono)reject('CONFLICT',mono);
    const d=currentView.differences.find(row=>row.effectiveKey===w.difference.effectiveKey);
    const variable=JSON.parse(w.difference.effectiveKey).at(-1);
    if(d?.state==='locked'||protectedKeys(h.context,w.difference.owner,variable,variable==='PC_A01_HUE_BIAS').length)reject('LOCKED','当前保护项与撤销目标冲突');
   }
   const reversed=old.writes.map(({difference:d})=>({generation:gen,difference:{...d,before:d.after,after:d.before,
    beforeOrigin:s.keys[d.effectiveKey]?.origin??null,afterOrigin:d.beforeOrigin,kind:!d.before?'remove' as const:'replace' as const}}));
   patchBlocks(s,patches,true);
   if(reversed.some(w=>w.difference.source==='derived'))s.prefs.quick.ratio=original.ratioBefore!;
   const restored=await hostFor(this.repo.db,s,guards);
   if(restored.stopReason)reject(restored.stopReason.code,restored.stopReason.message);
   for(const p of patches)if(p.before&&!recoverChoice(restored.libraries[p.owner],p.before))reject('REBUILD_OWNER','无法重建撤销目标');
   const check=await inspectLook(restored,{creationKey:s.creationKey,look:compilerRef,mode:old.mode,picked:[]});
   if(check.stopReason)reject(check.stopReason.code,check.stopReason.message);
   const hue=patches.find(p=>p.owner==='photographic_color')?.before;
   if(hue&&check.differences.some(d=>d.owner==='photographic_color'&&d.reason?.code==='CONFLICT'&&
      d.before?.optionIds?.some(k=>k.startsWith('PC_A01_HUE_BIAS_')&&!k.endsWith('_NEUTRAL'))))reject('CONFLICT','原配色与当前中性色要求冲突');
   confirmed={basis:h.context.basis,full:check.full,short:check.short,ratio:check.taskRatio,attachments:check.attachments,ownerRefs:h.context.owners};
   receipt={...old,id,requestId:op.requestId,action:'undo',reverses:old.id,writes:reversed,shot:h.context.shot,atRevision:gen,
     canUndo:false,previewDigest:check.previewDigest};
  }
  for(const {difference:d} of receipt.writes)s.keys[d.effectiveKey]={owner:d.owner,generation:gen,
   origin:op.action==='apply'?{kind:'look',look:receipt.look,receiptId:id}:d.afterOrigin};
  return {receipt,confirmed,patches,ratioBefore,contextEpoch:s.epoch,ownerVersions:await digest(h.context.owners.filter(x=>patches.some(p=>p.owner===x.owner)))};
 }
}
