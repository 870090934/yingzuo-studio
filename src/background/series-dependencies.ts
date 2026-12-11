import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {draftSignature} from '../shared/draft-comparison';
import {sha256} from '../shared/sha256';
import {readStoryboardPlan,type StoryboardPlan} from '../shared/storyboard';
import {seriesCandidates} from '../shared/storyboard-history';
import type {
 SeriesAnchor,SeriesCandidateRef,SeriesDependency,SeriesDependencyCandidate,SeriesDependencyChoice,SeriesDependencyPlan,
 SeriesDependencyPreview,SeriesDependencyReason,SeriesDependencyReceipt,SeriesDependencyRequest,SeriesDependencyView,
} from '../shared/series-dependencies';
import type {AssetMeta,Creation,Job} from '../shared/types';
import {lookDraftId,type Ledger} from './look-draft';
import {seriesFinalCreationVersion} from './series-final';
import type {Store} from './store';

export const seriesDependencyPlanPrefix='seriesDependencies:v1:plan:';
export const seriesDependencyReceiptPrefix='seriesDependencies:v1:receipt:';
export interface SeriesDependencyRecord {revision:number;edges:SeriesDependency[]}
export interface SeriesDependencyEvent {token:string;receipt:SeriesDependencyReceipt}
export class SeriesDependencyError extends Error {
 constructor(readonly code:string,message:string){super(message);}
}
type Meta={id:string;value:unknown};
type Writes=Parameters<Store['write']>[0];
type CandidateProof={anchor:SeriesAnchor;guards:Writes};
type Ticket={document:string;preview:SeriesDependencyPreview;expires:number};
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
const id=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const revision=(value:unknown):value is number=>Number.isSafeInteger(value)&&(value as number)>=0;
const error=(code:string,message:string)=>new SeriesDependencyError(code,message);
const invalid=()=>error('SERIES_DEPENDENCY_INVALID','分镜依赖请求无效');
const stale=()=>error('SERIES_DEPENDENCY_STALE','分镜或依赖版本已变化，请重新核对');
const lost=()=>error('SERIES_DEPENDENCY_CANDIDATE','选定候选或原图片已变化，请重新选择');
const planKey=(planId:string)=>seriesDependencyPlanPrefix+planId;
const receiptKey=(planId:string,operationId:string)=>seriesDependencyReceiptPrefix+planId+':'+operationId;
const incoming=(edges:readonly SeriesDependency[],shotId:string)=>edges.filter(edge=>edge.targetShotId===shotId);
const edgeMatch=(edge:SeriesDependency,choice:SeriesDependencyChoice)=>
 edge.sourceShotId===choice.sourceShotId&&edge.targetShotId===choice.targetShotId;
const record=(row:Meta|undefined):SeriesDependencyRecord=>row?.value as SeriesDependencyRecord|undefined??{revision:0,edges:[]};
const blobDigest=async(blob:Blob)=>sha256(new Uint8Array(await blob.arrayBuffer()));

function parse(raw:unknown):SeriesDependencyRequest {
 if(!raw||typeof raw!=='object')throw invalid();
 const q=raw as SeriesDependencyRequest;
 if(q.op==='cancel'&&id(q.token))return q;
 if(q.op==='check'&&id(q.planId)&&id(q.operationId))return q;
 if(!('planId' in q)||!('planRevision' in q)||!id(q.planId)||!revision(q.planRevision))throw invalid();
 if(q.op==='read')return q;
 if(q.op==='candidates'&&id(q.sourceShotId))return q;
 if(q.op==='confirm'&&id(q.token)&&id(q.operationId))return q;
 if(q.op==='preview'&&revision(q.expectedRevision)){
  const c=q.choice;
  if(c&&id(c.sourceShotId)&&id(c.targetShotId)&&c.sourceShotId!==c.targetShotId&&
   (c.action==='bind'&&(c.candidate===undefined||id(c.candidate?.creationId)&&hash(c.candidate?.creationVersion))||
    c.action==='remove'&&c.candidate===undefined))return q;
 }
 throw invalid();
}

/** Retain both original and replacement evidence for explicit rebinds after a candidate is recycled. */
export function retainsSeriesDependencyAsset(rows:readonly Meta[],assetId:string):boolean {
 return rows.some(row=>{
  if(row.id.startsWith(seriesDependencyPlanPrefix))
   return record(row).edges.some(edge=>edge.candidate?.assetId===assetId);
  if(!row.id.startsWith(seriesDependencyReceiptPrefix))return false;
  const receipt=(row.value as SeriesDependencyEvent|undefined)?.receipt;
  return receipt?.before?.candidate?.assetId===assetId||receipt?.after?.candidate?.assetId===assetId;
 });
}

function imageAvailable(image:{blob?:Blob}|undefined):image is {blob:Blob} {
 return image?.blob instanceof Blob&&image.blob.size>0&&['image/png','image/jpeg','image/webp'].includes(image.blob.type);
}

function candidateRows(creation:Creation,asset:AssetMeta|undefined,job:Job|undefined) {
 const frozen=creation.snapshot?.storyboard;
 return !!frozen?.shot&&!!job?.snapshot&&!!asset&&!isClassifiedAsset(asset)&&seriesCandidates(frozen,[creation],[job],[asset]).length===1;
}

async function candidateProof(store:Store,planId:string,sourceShotId:string,ref:SeriesCandidateRef):Promise<CandidateProof|undefined> {
 const creation=await store.get('creations',ref.creationId);
 const frozen=creation?.snapshot?.storyboard;
 if(!creation||!frozen||frozen.planId!==planId||frozen.shot?.id!==sourceShotId||
    await seriesFinalCreationVersion(creation)!==ref.creationVersion)return;
 const [asset,job,image]=await Promise.all([store.get('assets',creation.assetId),store.get('jobs',creation.jobId),store.get('images',creation.assetId)]);
 if(!job||!candidateRows(creation,asset,job)||!imageAvailable(image))return;
 const assetVersion=await blobDigest(image.blob);
 const currentJob=(row:Job|undefined)=>row&&same([row.kind,row.status,row.resultIds,row.snapshot?.storyboard,row.nativeId],
  [job.kind,job.status,job.resultIds,job.snapshot.storyboard,job.nativeId]);
 return {
  anchor:{creationId:ref.creationId,creationVersion:ref.creationVersion,planId,shotId:sourceShotId,planRevision:frozen.revision,jobId:job.id,
   assetId:creation.assetId,assetVersion,...(job.nativeId?{attemptId:job.nativeId}:{})},
  guards:[
   {table:'creations',id:creation.id,update:(current:Creation|undefined)=>{if(!same(current,creation))throw lost();}},
   {table:'jobs',id:job.id,update:(current:Job|undefined)=>{if(!currentJob(current))throw lost();}},
   {table:'assets',id:creation.assetId,update:(current:AssetMeta|undefined)=>{if(!candidateRows(creation,current,job))throw lost();}},
   {table:'images',id:creation.assetId,verifyContent:async (current:{blob?:Blob}|undefined)=>{
    if(!imageAvailable(current)||await blobDigest(current.blob)!==assetVersion)throw lost();
   }},
  ],
 };
}

function ensureAcyclic(edges:readonly SeriesDependency[]) {
 const open=new Set<string>(),done=new Set<string>();
 function visit(shotId:string){
  if(open.has(shotId))throw error('SERIES_DEPENDENCY_CYCLE','分镜依赖形成环，请调整来源镜头');
  if(done.has(shotId))return;
  open.add(shotId);
  for(const edge of incoming(edges,shotId))visit(edge.sourceShotId);
  open.delete(shotId);
  done.add(shotId);
 }
 for(const edge of edges)visit(edge.targetShotId);
}

export class SeriesDependencies {
 private tickets=new Map<string,Ticket>();
 constructor(private store:Store,private currentPlan:()=>Promise<StoryboardPlan|undefined>){}

 private async current(target:SeriesDependencyPlan) {
  const plan=await this.currentPlan();
  if(!plan||plan.id!==target.planId||plan.revision!==target.planRevision)throw stale();
  return readStoryboardPlan(plan);
 }

 private async candidates(plan:StoryboardPlan,sourceShotId:string):Promise<SeriesDependencyCandidate[]> {
  if(!plan.shots.some(shot=>shot.id===sourceShotId))throw stale();
  const [creations,jobs,assets]=await Promise.all([this.store.all('creations'),this.store.all('jobs'),this.store.all('assets')]);
  const related=creations.filter(item=>item.snapshot?.storyboard?.planId===plan.id&&item.snapshot.storyboard.shot?.id===sourceShotId);
  const frozen=related[0]?.snapshot.storyboard;
  if(!frozen)return [];
  const result:SeriesDependencyCandidate[]=[];
  for(const {asset,creation,job,revision} of seriesCandidates(frozen,related,jobs.filter(job=>job.snapshot),assets)){
   if(isClassifiedAsset(asset)||!imageAvailable(await this.store.get('images',asset.id)))continue;
   result.push({creationId:creation.id,creationVersion:await seriesFinalCreationVersion(creation),jobId:job.id,
    assetId:asset.id,name:asset.name,frozenRevision:revision});
  }
  return result;
 }

 private async status(plan:StoryboardPlan,state:SeriesDependencyRecord):Promise<SeriesDependencyView> {
  const valid=new Set(plan.shots.map(shot=>shot.id));
  const candidates=new Map<string,Promise<CandidateProof|undefined>>();
  const raw=await Promise.all(state.edges.map(async edge=>{
   let reason:SeriesDependencyReason|undefined;
   if(!valid.has(edge.targetShotId))reason='target-removed';
   else if(!valid.has(edge.sourceShotId))reason='source-removed';
   else if(!edge.candidate)reason='anchor-required';
   else {
    const anchor=edge.candidate,key=anchor.creationVersion+':'+edge.sourceShotId;
    if(!candidates.has(key))candidates.set(key,candidateProof(this.store,plan.id,edge.sourceShotId,anchor));
    const live=await candidates.get(key);
    if(!live||!same(live.anchor,anchor))reason='candidate-unavailable';
   }
   return {edge,reason};
  }));
  const byTarget=new Map<string,typeof raw>();
  for(const row of raw)byTarget.set(row.edge.targetShotId,[...byTarget.get(row.edge.targetShotId)??[],row]);
  const states=new Map<string,SeriesDependencyView['shots'][number]['state']>();
  function resolve(shotId:string):SeriesDependencyView['shots'][number]['state']{
   const saved=states.get(shotId);if(saved)return saved;
   const edges=byTarget.get(shotId)??[];
   const state=edges.some(row=>!!row.reason||resolve(row.edge.sourceShotId)==='waiting')?'waiting':edges.length?'local-ready':'independent';
   states.set(shotId,state);
   return state;
  }
  ensureAcyclic(state.edges);
  const shots=plan.shots.map(({id:shotId})=>{
   const state=resolve(shotId);
   return {shotId,state,canDispatch:state==='independent'};
  });
  return {planId:plan.id,planRevision:plan.revision,revision:state.revision,shots,
   edges:raw.map(row=>({...row,reason:row.reason??(resolve(row.edge.sourceShotId)==='waiting'?'upstream-waiting':undefined)}))};
 }

 /** Called from the original dispatch gate. Current executors do not consume cross-shot image bindings. */
 async assertDispatch(input:StoryboardPlan,selected?:readonly string[]):Promise<void>{
  const state=record(await this.store.get('meta',planKey(input.id)));
  if(!state.edges.length)return;
  const plan=await this.current({planId:input.id,planRevision:input.revision});
  if(!same(plan,readStoryboardPlan(input)))throw stale();
  const targets=new Set(selected??plan.shots.map(shot=>shot.id));
  if(state.edges.some(edge=>targets.has(edge.targetShotId)))
   throw error('SERIES_DEPENDENCY_ADAPTER','后继镜依赖需要收据化的参考图槽位。可继续选择独立镜提交');
 }

 async handle(raw:unknown,document:string) {
  const q=parse(raw);
  const now=Date.now();
  for(const [token,ticket] of this.tickets)if(ticket.expires<=now)this.tickets.delete(token);
  if(q.op==='cancel'){
   if(this.tickets.get(q.token)?.document===document)this.tickets.delete(q.token);
   return true;
  }
  if(q.op==='check'){
   if((await this.currentPlan())?.id!==q.planId)throw stale();
   return ((await this.store.get('meta',receiptKey(q.planId,q.operationId)))?.value as SeriesDependencyEvent|undefined)?.receipt??null;
  }
  const plan=await this.current(q);
  const saved=record(await this.store.get('meta',planKey(plan.id)));
  if(q.op==='read'||q.op==='candidates'){
   const view=q.op==='read'?await this.status(plan,saved):await this.candidates(plan,q.sourceShotId);
   if(!same(await this.current(q),plan))throw stale();
   return view;
  }
  if(q.op==='confirm')return this.confirm(q,document,plan,saved);
  if(saved.revision!==q.expectedRevision)throw stale();
  const {choice}=q;
  const before=saved.edges.find(edge=>edgeMatch(edge,choice));
  const target=plan.shots.find(shot=>shot.id===choice.targetShotId);
  if(target?.locked)throw error('SERIES_DEPENDENCY_LOCKED','目标镜头已锁定，请先明确解锁');
  let after:SeriesDependency|undefined;
  if(choice.action==='remove'){
   if(!before)throw stale();
  }else{
   if(!target||!plan.shots.some(shot=>shot.id===choice.sourceShotId))throw stale();
   if(!before&&saved.edges.length>=256)throw invalid();
   const proof=choice.candidate&&await candidateProof(this.store,plan.id,choice.sourceShotId,choice.candidate);
   if(choice.candidate&&!proof)throw lost();
   if(before&&same(proof?.anchor,before.candidate))throw error('SERIES_DEPENDENCY_NO_CHANGE','锚点版本没有变化');
   after={anchorId:before?.anchorId??crypto.randomUUID(),revision:(before?.revision??0)+1,
    sourceShotId:choice.sourceShotId,targetShotId:choice.targetShotId,purpose:'continuity',
    ...(proof?{candidate:proof.anchor}:{})};
   ensureAcyclic([...saved.edges.filter(edge=>edge!==before),after]);
  }
  if(!same(await this.current(q),plan))throw stale();
  for(const [token,ticket] of this.tickets)if(ticket.document===document)this.tickets.delete(token);
  const preview:SeriesDependencyPreview={planId:plan.id,planRevision:plan.revision,before,after,choice,
   expectedRevision:saved.revision,token:crypto.randomUUID()};
  this.tickets.set(preview.token,{document,preview,expires:now+300_000});
  return preview;
 }

 private async confirm(q:Extract<SeriesDependencyRequest,{op:'confirm'}>,document:string,plan:StoryboardPlan,state:SeriesDependencyRecord) {
  const key=receiptKey(q.planId,q.operationId);
  const replay=(row:Meta|undefined)=>{
   const previous=row?.value as SeriesDependencyEvent|undefined;
   if(previous&&previous.token!==q.token)throw stale();
   return previous?.receipt;
  };
  const previous=replay(await this.store.get('meta',key));
  if(previous)return previous;
  const ticket=this.tickets.get(q.token),preview=ticket?.preview;
  if(!preview||ticket.document!==document||preview.expectedRevision!==state.revision||
     preview.planId!==plan.id||preview.planRevision!==plan.revision||state.revision>=Number.MAX_SAFE_INTEGER)throw stale();
  const before=state.edges.find(edge=>edgeMatch(edge,preview.choice));
  if(!same(before,preview.before))throw stale();
  const bound=preview.after?.candidate;
  const proof=bound&&await candidateProof(this.store,plan.id,preview.choice.sourceShotId,bound);
  if(bound&&(!proof||!same(proof.anchor,bound)))throw lost();
  if(!same(await this.current(q),plan))throw stale();
  const {sourceShotId,targetShotId}=preview.choice;
  const receipt:SeriesDependencyReceipt={planId:plan.id,planRevision:plan.revision,operationId:q.operationId,
   revision:state.revision+1,sourceShotId,targetShotId,before,after:preview.after};
  const edges=state.edges.filter(edge=>edge!==before);
  if(preview.after)edges.push(preview.after);
  let known:SeriesDependencyReceipt|undefined;
  await this.store.write([
   {table:'meta',id:lookDraftId,update:(row:Meta|undefined)=>{
    if(row&& !same(readStoryboardPlan((row.value as Ledger).draft.storyboard),plan))throw stale();
   }},
   ...proof?.guards??[],
   {table:'meta',id:key,update:(row:Meta|undefined)=>{
    known=replay(row);
    return known?undefined:{id:key,value:{token:q.token,receipt} satisfies SeriesDependencyEvent};
   }},
   {table:'meta',id:planKey(q.planId),update:(row:Meta|undefined)=>{
    if(known)return;
    if(!same(record(row),state))throw stale();
    return {id:planKey(q.planId),value:{revision:receipt.revision,edges} satisfies SeriesDependencyRecord};
   }},
  ],true);
  this.tickets.delete(q.token);
  return known??receipt;
 }
}
