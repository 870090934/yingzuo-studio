import type {DraftTargets} from './draft-targets';
import type {ExecutionCapture} from './paragraph-output';
import type {Store} from './store';
import type {JobManager} from './jobs';
import type {ExecutionAdapter} from './p06-execution-adapter';
import {executionImageGuard,measureExecution,snapshotDigest} from './p06-dispatch';
import type {FrozenEvidence} from './p06-history';
import {draftSignature} from '../shared/draft-comparison';
import type {DraftBinding,DraftTarget} from '../shared/draft-target';
import {isSeries} from '../shared/draft-target';
import type {CreateRequest,Job,PreparationKind,Snapshot} from '../shared/types';
import {categoryReferenceGuards} from './category-reverse-actions';
import {snapshotCategoryReferences} from '../shared/workbench-reference';
import {snapshotReferences} from '../shared/domain';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {maskNames,executionDigest,validateSelection,validExecutionScope,type ExecutionIntent,type ExecutionAction,type ExecutionKey,type ExecutionSelection,type FrozenAsset,type InputMasks} from '../shared/p06-execution';
import type {PreparationPlan} from '../shared/preparation-snapshot';
import {freezeAutomaticReferenceRatio} from './reference-ratio';

type Writes=Parameters<Store['write']>[0];
type Controls=ExecutionCapture['controls'];
export interface ExecChoice {action:ExecutionAction;outputs:PreparationKind[];shotIds:string[];controls?:Controls}
type Stage={stage:string;snapshot:Snapshot;index:number;hash:string;evidence:FrozenEvidence};
type Receipt={operationId:string;executionBinding:ExecutionKey;action:ExecutionAction;draftId:string;frozenDraftRevision:number;scope:DraftBinding['scope'];jobIds:string[]};
export type StoredExecution={basis:unknown;receipt:Receipt;signature:string;domain:string;revision:number};
const opKey=executionOperationKey;
const json=<T>(value:T):T=>JSON.parse(JSON.stringify(value));
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
export function executionOperationKey(id:string){
 if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id))throw Error('INVALID_REQUEST');
 return 'p06:execution:'+id;
}
function validateChoice(c:ExecChoice,t:DraftBinding){
 if(!validExecutionScope(t.scope)||!Number.isSafeInteger(t.draftRevision)||t.draftRevision<0||!c||
   !['generate','pipeline','prepare'].includes(c.action)||!Array.isArray(c.outputs)||!Array.isArray(c.shotIds)||
   c.shotIds.some(id=>typeof id!=='string')||new Set(c.outputs).size!==c.outputs.length||
   c.outputs.some(k=>!['reverse','white','sketch','decompose'].includes(k))||
   ((c.action==='generate')!==(c.outputs.length===0)))throw Error('INVALID_REQUEST');
 if(c.action!=='generate'&&(isSeries(t.scope)||t.scope.kind==='localEdit'))throw Error('UNMAPPED');
 if(c.controls&&Object.keys(c.controls).some(k=>!['provider','ratio','count','variables','evolink','modificationReferences'].includes(k)))throw Error('INVALID_REQUEST');
}
interface Ticket {key:ExecutionKey;document:string;visit:()=>void;choice:ExecChoice;effective:string;source:string;signature:string;expiry:number;revision:number;basis:unknown}
export class DraftExecution{
 private tickets=new Map<string,Ticket>();
 private previews=new Map<string,{document:string;id:string}>();
 constructor(private db:Store,private targets:DraftTargets,private jobs:JobManager,private policy?:ExecutionAdapter){}
 cancel(operationId:string,key:ExecutionKey,document:string){
  const id=opKey(operationId),ticket=this.tickets.get(id);
  if(ticket?.document===document&&same(ticket.key,key)){this.tickets.delete(id);if(this.previews.get(document)?.id===id)this.previews.delete(document);}
 }
 private async resolve(target:DraftBinding,c:ExecChoice,document:string,visit:()=>void){
  validateChoice(c,target);
  const guards:Writes=[];
  // Catalogs may be edited independently of the target draft. Compare the same read-set at enqueue.
  // The generator reads a specific parent only for an edit. Completing an independent job may add a creation.
  if(target.scope.kind==='localEdit'){
   const parentId=target.scope.creationId;
   const parent=await this.db.get('creations',parentId);
   guards.push({table:'creations',id:parentId,update:row=>{if(!same(row,parent))throw Error('STALE_PREFLIGHT');}});
  }
  const [templates,cards]=await Promise.all([this.db.all('templates'),this.db.all('cards')]);
  const snapshots:Snapshot[]=[],requests:CreateRequest[]=[];
  const state=await this.targets.executionInputs(target,document,visit,c.shotIds,{controls:c.controls??{},
   capture:(req,shots,readSet)=>{requests.push(json(req));snapshots.push(...shots);guards.push(...readSet);}});
  guards.push(...state.guards);
  const request=requests[0];if(!request||!snapshots.length)throw Error('UNMAPPED');
  if(isSeries(target.scope))request.storyboardShotIds=c.shotIds.slice();
  let plan:PreparationPlan|undefined;
  if(c.action!=='generate'){
   plan=await this.jobs.freezePreparation(request,c.outputs,c.action==='pipeline');
   if(!same(plan.outputs,c.outputs))throw Error('INVALID_REQUEST');
   if(plan.preparations.some(p=>p.kind==='reverse'&&request.reverseTemplateId&&p.snapshot.reverseTemplate?.id!==request.reverseTemplateId))throw Error('SOURCE_STALE');
   if(plan.generation){
    // Start from the actual selected P06 text, mask and owner compilation. Only checked processing outputs get slots.
    const final=structuredClone(snapshots[0]);
    if(!final.inputs)throw Error('UNMAPPED');
    for(const kind of c.outputs){
     if(kind==='reverse')continue;
     final.inputs[kind]=true;delete final.inputs[`${kind}Id`];
    }
    plan.generation=final;
   }
  }
  const stages:Stage[]=[];
  const freeze=async(stage:string,snapshot:Snapshot)=>{
   if(stage==='generate'&&!plan?.outputs.some(output=>output!=='reverse'))
    await freezeAutomaticReferenceRatio(this.db,snapshot);
   await this.jobs.freezePalette(snapshot);
   const count=stage==='generate'&&!snapshot.storyboard?snapshot.count:1;
   for(let i=0;i<count;i++){
    const index=snapshot.storyboard?snapshot.storyboard.position-1:i;
    const evidence=await measureExecution(this.db,snapshot,stage,index);
    stages.push({stage,snapshot,index,hash:await snapshotDigest(snapshot),evidence});
   }
  };
  if(plan){
   for(const p of plan.preparations)await freeze(p.kind,p.snapshot);
   if(plan.generation)await freeze('generate',plan.generation);
  }else for(const snapshot of snapshots)await freeze('generate',snapshot);
  const templateIds=new Set<string|undefined>();
  const cardIds=new Set<string|undefined>();
  for(const q of requests){
   templateIds.add(q.templateId);templateIds.add(q.reverseTemplateId);
   templateIds.add(q.inputs?.generationRecipeId);templateIds.add(q.inputs?.bodyTemplateId);
   if(q.inputs?.identity){
    cardIds.add(q.characterId);
    for(const id of q.inputs.additionalCardIds??[])cardIds.add(id);
   }
  }
  for(const {snapshot} of stages){
   for(const template of [snapshot.template,snapshot.reverseTemplate,snapshot.generationRecipe,snapshot.bodyTemplate])templateIds.add(template?.id);
   cardIds.add(snapshot.identity?.cardId);
   for(const identity of snapshot.additionalIdentities??[])cardIds.add(identity.cardId);
  }
  for(const [table,rows,ids] of [['templates',templates,templateIds],['cards',cards,cardIds]] as const){
   for(const id of ids){
    if(!id)continue;
    const original=rows.find(row=>row.id===id);
    guards.push({table,id,update:row=>{if(!same(row,original))throw Error('STALE_PREFLIGHT');}});
   }
  }
  const assets:FrozenAsset[]=[];
  for(const s of stages){
   const referenceCollections=snapshotCategoryReferences(s.snapshot),referenceIds=snapshotReferences(s.snapshot);
   for(const a of s.evidence.images??[]){
    const meta=await this.db.get('assets',a.assetId);
    if(!meta||meta.deletedAt)throw Error('DENIED');
    if(isClassifiedAsset(meta)){
     const collection=referenceCollections.get(a.assetId);
     const proof=collection&&referenceIds.filter(id=>id===a.assetId).length===1?
      await categoryReferenceGuards(this.db,meta,collection):undefined;
     if(!proof)throw Error('DENIED');
     guards.push(...proof);
    }
    if(assets.some(other=>a.assetId===other.assetId&&a.role===other.role&&a.bytesSha256===other.bytesSha256))continue;
    guards.push(executionImageGuard(a.assetId,a.bytesSha256),{table:'assets',id:a.assetId,update:r=>{if(!same(r,meta))throw Error('SOURCE_STALE');}});
    assets.push({...a,ordinal:assets.length+1});
   }
  }
  const policy=this.policy;
  const stageNames=[...new Set(stages.map(s=>s.stage))];
  const routes=stageNames.map(stageId=>({stageId,provider:policy?.domain??'unregistered',model:policy?.model(stageId)??'unregistered'}));
  const masks=Object.fromEntries(maskNames.map(k=>[k,!!request.inputs?.[k]])) as InputMasks;
  const selection={request,outputs:c.outputs.slice(),shotIds:c.shotIds.slice(),routes,count:snapshots[0].storyboard?c.shotIds.length:snapshots[0].count,masks,orderedAssets:assets};
  validateSelection(selection);
  const inputs=stages.map(s=>({stage:s.stage,index:s.index,snapshot:s.snapshot,evidence:s.evidence}));
  const effective=await executionDigest('effective-v1',json({inputs,dependencies:plan?.generation?plan.outputs:[],controls:state.host.prefs.quick,requests,adoptedRecipe:state.host.adoptedRecipe}));
  const source=await executionDigest('source-v1',json({assets,draft:target,creationKey:state.stored?state.host.creationKey:null,ledgerRevision:state.host.revision}));
  const permission=()=>!!policy&&routes.every(r=>r.model!=='unregistered'&&policy.model(r.stageId)===r.model&&policy.allow(c.action,r.stageId,assets.map(a=>a.assetId)));
  visit();
  return {selection,source,effective,plan,stages,snapshots,guards,permission,mapped:state.stored};
 }
 async describe(t:DraftBinding,c:ExecChoice,doc:string,v:()=>void){return (await this.resolve(t,c,doc,v)).selection;}
 async preview(i:ExecutionIntent,doc:string,v:()=>void,controls:Controls={}){
  const id=opKey(i.operationId);
  v();await this.targets.selectedRevision(i,doc,v);
  for(const [k,t] of this.tickets)if(t.expiry<=Date.now()){this.tickets.delete(k);if(this.previews.get(t.document)?.id===k)this.previews.delete(t.document);}
  const previous=this.tickets.get(id);
  if(previous&&previous.document!==doc)throw Error('DENIED');
  // A document has one pending execution confirmation. Supersede its in-flight preflight even if the replacement has a different operation number.
  const marker={document:doc,id};
  const prior=this.previews.get(doc);
  if(prior)this.tickets.delete(prior.id);
  this.previews.set(doc,marker);this.tickets.delete(id);
  validateSelection(i.selection);
  const t={draftId:i.draftId,draftRevision:i.expectedRevision,scope:i.scope};
  const choice={action:i.action,outputs:i.selection.outputs,shotIds:i.selection.shotIds,controls};
  const r=await this.resolve(t,choice,doc,v);
  if(!same(i.selection,r.selection))throw Error('STALE_PREFLIGHT');
  if(!r.permission()||!r.mapped)return {dispatchable:false as const,reason:r.mapped?'当前阶段缺少可核验的免费通道和执行授权。':'请先在工作台打开「人像风格」建立执行记录，再重新预检。'};
  const p=this.policy!,expiresAtMs=Date.now()+120000;
  const perShot=await Promise.all(r.snapshots.map(async snapshot=>({shotId:snapshot.storyboard?.shot.id??null,inputDigest:await executionDigest('input-v1',json(snapshot.inputs??null)),snapshotDigest:await snapshotDigest(snapshot)})));
  const basis={operationId:i.operationId,...t,action:i.action,selection:i.selection,authorityDomain:p.domain,authorityRevision:p.revision,
   sourceDigest:r.source,requestFormat:'create-request-v1',requestDigest:await executionDigest('raw-v1',i.selection.request),effectiveRequestDigest:r.effective,perShot,expiresAtMs,
   stages:i.selection.routes.map(s=>({stageId:s.stageId,route:s.provider,model:s.model,permissionPurpose:'execute-'+s.stageId,fee:{kind:'free',basisId:p.domain,policyRevision:p.revision}}))};
  const bindingId=crypto.randomUUID();
  const key={bindingId,bindingDigest:await executionDigest('binding-v1',{...basis,bindingId})};
  const signature=await executionDigest('intent-v1',i);
  v();if(this.previews.get(doc)!==marker)throw Error('STALE_PREFLIGHT');
  this.tickets.set(id,{key,document:doc,visit:v,choice,source:r.source,effective:r.effective,signature,expiry:expiresAtMs,revision:p.revision,basis:json({...basis,key})});
  return {dispatchable:true as const,basis:{...basis,key}};
 }
 async check(operationId:string,target:DraftTarget,doc:string,v:()=>void){
  await this.targets.selectedRevision(target,doc,v);
  const stored=(await this.db.get('meta',opKey(operationId)))?.value as StoredExecution|undefined;
  v();
  const unknown={state:'unknown'} as const;
  if(!stored||!this.policy||stored.domain!==this.policy.domain)return unknown;
  const receipt=stored.receipt;
  if(receipt.operationId!==operationId||receipt.draftId!==target.draftId||!same(receipt.scope,target.scope)||!receipt.jobIds.length)return unknown;
  const jobs=await Promise.all(receipt.jobIds.map(id=>this.db.get('jobs',id)));
  v();
  const policy=this.policy;
  for(const job of jobs){
   if(!job||job.draftOperationId!==operationId||job.draftTarget?.draftId!==receipt.draftId||
      job.execution?.operationId!==operationId||job.execution.domain!==policy.domain||
      job.execution.revision!==stored.revision||!policy.history(job)?.fields.includes('jobIdentity'))return unknown;
  }
  return {state:'recorded',receipt} as const;
 }
 async submit(i:ExecutionIntent,key:ExecutionKey,doc:string,v:()=>void){
  validateSelection(i.selection);
  const id=opKey(i.operationId),signature=await executionDigest('intent-v1',i);
  const existing=async()=>{
   const found=await this.check(i.operationId,i,doc,v);
   if(found.state!=='recorded')return;
   const entry=(await this.db.get('meta',id))!.value as StoredExecution;
   if(entry.signature!==signature||!same(entry.receipt.executionBinding,key))throw Error('OPERATION_MISMATCH');
   v();return found.receipt;
  };
  const previous=await existing();if(previous)return previous;
  const ticket=this.tickets.get(id);
  if(!ticket||ticket.document!==doc||!same(ticket.key,key)||signature!==ticket.signature)throw Error('STALE_PREFLIGHT');
  const check=()=>{
   v();ticket.visit();
   if(ticket!==this.tickets.get(id)||Date.now()>=ticket.expiry||this.policy?.revision!==ticket.revision)throw Error('STALE_PREFLIGHT');
  };
  check();
  const target={draftId:i.draftId,scope:i.scope,draftRevision:i.expectedRevision};
  const r=await this.resolve(target,ticket.choice,doc,v);
  if(!r.permission()||!r.mapped||r.source!==ticket.source||r.effective!==ticket.effective||!same(r.selection,i.selection))throw Error('STALE_PREFLIGHT');
  let receipt:Receipt|undefined;
  const bind=(rows:readonly Job[]):Writes=>{
   const attempts=new Map(rows.map(j=>[j.id,crypto.randomUUID()]));
   if(rows.length!==r.stages.length)throw Error('STALE_PREFLIGHT');
   for(const [n,j] of rows.entries()){
    const s=r.stages[n];
    if(j.kind!==s.stage||!same(j.snapshot,s.snapshot)||(j.kind==='generate'&&j.index!==s.index))throw Error('STALE_PREFLIGHT');
    j.draftTarget={...target,...(j.snapshot.storyboard?{scope:{kind:'seriesShot',planId:j.snapshot.storyboard.planId,planRevision:j.snapshot.storyboard.revision,shotId:j.snapshot.storyboard.shot.id}}:{})};
    j.draftOperationId=i.operationId;
    j.execution={plannedAttemptId:attempts.get(j.id)!,expectedDependencies:j.dependencies?.map(d=>({...d,attemptId:attempts.get(d.jobId)!})),domain:this.policy!.domain,revision:ticket.revision,action:i.action,operationId:i.operationId,stage:j.kind,snapshotDigest:s.hash,frozen:s.evidence};
   }
   receipt={operationId:i.operationId,executionBinding:key,action:i.action,draftId:i.draftId,scope:i.scope,frozenDraftRevision:i.expectedRevision,jobIds:rows.map(j=>j.id)};
   return [...r.guards,{table:'meta',id,beforeCommit:()=>{check();if(!r.permission())throw Error('DENIED');},update:current=>{
    check();if(!r.permission())throw Error('DENIED');if(current)throw Error('OPERATION_USED');
    return {id,value:{basis:ticket.basis,receipt:receipt!,signature,domain:this.policy!.domain,revision:ticket.revision} satisfies StoredExecution};
   }}];
  };
  try{
   if(r.plan)await this.jobs.prepare(i.selection.request,i.selection.outputs,i.action==='pipeline',r.plan,undefined,undefined,bind);
   else if(isSeries(i.scope))await this.jobs.createBoundShots(r.snapshots,bind);
   else await this.jobs.create({kind:'generate',forceNew:true},r.snapshots[0],[],bind);
  }catch(e){const replay=await existing();if(replay)return replay;throw e;}
  this.tickets.delete(id);if(this.previews.get(doc)?.id===id)this.previews.delete(doc);return receipt!;
 }
}
