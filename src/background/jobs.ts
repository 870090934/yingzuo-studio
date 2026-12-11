import {guardOrdinaryReferenceAssets} from './asset-access';
import {executionAdapter,type ExecutionAdapter} from './p06-execution-adapter';
import {blobDigest,attestHandoff,measureExecution,validateFrozenDispatch,validateDependency,executionImageGuard} from './p06-dispatch';
import {executionDigest} from '../shared/p06-execution';
import {bindPreparation} from './preparation-routing';
import {processingInstruction} from '../shared/preparation-snapshot';
import {DEFAULT_PREPARATION_PROMPTS} from '../shared/preparation';
import {SeriesDependencyError,seriesDependencyPlanPrefix,type SeriesDependencyRecord} from './series-dependencies';
import {registeredPreparation} from '../shared/registered-preparation';
import {preparationRecipe} from '../shared/preparation-recipe';
import {draftSignature} from '../shared/draft-comparison';
import {freezeImageRoute} from '../shared/function-bindings';
import {faceEditText,isFaceCandidate} from '../shared/face-morphology';
import {checkCurrentPhotography,currentProfessionalLibraries} from './parameter-upgrade';
import {adoptionGuard,requireLocalAdoption} from './color-studio';
import {evolinkOptions} from '../shared/evolink';
import {sourcePalette} from './palette';
import {parseProfessionalResult} from '../shared/professional-reverse';
import {applyReverseResult} from '../shared/visual-analysis';
import {Store} from './store';
import {snapshotCategoryReferences} from '../shared/workbench-reference';
import {assertCategoryMaterialSend} from './category-reverse-actions';
import {inspectFrozenBudget,prepareBudget,requireLocalBudget,jobScene} from './prompt-budget';
import {freezeAutomaticReferenceRatio} from './reference-ratio';
import type {ShotBudget} from '../shared/prompt-budget';
import type {CharacterCard,CreateRequest,Creation,Job,NativeImage,NativeJob,Preferences,PreparationKind,Provider,Snapshot,Template} from '../shared/types';
import {frozenImageBlobs} from './look-generation';
import {ACTIVE_STATUSES,assertNoPreviousPhotographyColor,cardSnapshot,clone,creationContext,generationPrompt,generationScene,jobFingerprint,makeSnapshot,makeStoryboardSnapshots,reversePrompt,snapshotReferences,uid} from '../shared/domain';
import {storyboardDirection,type StoryboardPreview} from '../shared/storyboard';
import {generationEnvelope} from '../shared/generation-envelope';
import type {NativeClient} from './native';
import {preparationNames,referenceAssetLibraries} from '../shared/preparation';
import {snapshotArtNeedsApproval} from '../shared/art-style/recipe';
import {preparationPlan,type PreparationPlan} from '../shared/preparation-snapshot';
export type JobBridge=Pick<NativeClient,'upload'|'download'|'cancel'>&{
 prepareUpload?(blob:Blob):Promise<Blob>;
 submit(...args:[...Parameters<NativeClient['submit']>,reverseMode?:'professional']):Promise<NativeJob>;
 query(id:string,recover?:boolean):Promise<NativeJob>;
};
type QueueWrites = Parameters<Store['write']>[0];
export interface PreparationReview {registeredFlow?:unknown;routing:unknown;previewDigest:string;operationId:string}
interface PreparationReceipt {operationId:string;signature:string;previewDigest:string;jobIds:string[]}
function operationKey(id:unknown){
 if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id))throw Error('请提供有效的加工操作号');
 return 'reviewed-preparation:'+id;
}
function checkAttempt(job:Job|undefined,expected:string|undefined){
 if(expected!==undefined&&(typeof expected!=='string'||!expected||(job?.nativeId??job?.nativeReverseId)!==expected))
  throw Error('原通道尝试号已变化，请核对原任务');
}
// An anchor can be committed after preflight, including from another IndexedDB connection.
function seriesDispatchGuards(jobs:readonly Job[]):QueueWrites{
 const shots=new Map<string,Set<string>>();
 for(const {snapshot,kind} of jobs){
  const s=snapshot.storyboard;
  if(kind!=='generate'||!s)continue;
  const targets=shots.get(s.planId)??new Set<string>();
  targets.add(s.shot.id);shots.set(s.planId,targets);
 }
 return [...shots].map(([planId,targets])=>({table:'meta',id:seriesDependencyPlanPrefix+planId,update:row=>{
  if(!row)return;
  const record=row.value as SeriesDependencyRecord;
  if(!Array.isArray(record?.edges)||record.edges.some(edge=>!edge||typeof edge.targetShotId!=='string'||targets.has(edge.targetShotId)))
   throw new SeriesDependencyError('SERIES_DEPENDENCY_ADAPTER','后继镜依赖需要收据化的参考图槽位，请重新选择独立镜');
 }}));
}
type QueueBinding = (jobs: readonly Job[]) => QueueWrites;
type QueueEntry = {request: CreateRequest; frozen?: Snapshot; guards?: QueueWrites};
import {makeAsset,sha256} from './images';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
function activeAdoption(snapshot?:Snapshot){
 const block=snapshot?.inputs?.parameters?.find(parameter=>parameter.id==='photographic_color');
 if(block)return block.adoptedPalette;
 if(!snapshot||snapshot.inputs?.recipe===false)return;
 if(snapshot.generationRecipe)return snapshot.generationRecipe.photographicColor?.choice.adoptedPalette;
 // A reverse dependency replaces the entire generic template text before generation.
 if(!snapshot.prompt.trim())return;
 return snapshot.template?.photography?.modules.find(module=>module.id==='photographic_color')?.choice.adoptedPalette;
}
function storyboardJobKey(snapshot:Snapshot):string {
 const shot=snapshot.storyboard!;
 return shot.planId+'/'+shot.shot.id;
}
function receiveReverse(job:Job,text:string|undefined){
 if(job.snapshot.reverseMode==='professional'){
  // Even an invalid reply belongs to this attempt. Keep a bounded copy for readback.
  job.professionalRaw=typeof text==='string'?text.slice(0,48000):'';
  if(text&&text.length>48000)throw Error('专业反推原始返回超过 48000 字，已保留开头供检查');
  job.professionalResult=parseProfessionalResult(text??'');
 }else applyReverseResult(job,text);
}
class CancelledJobError extends Error {}
class InvalidImageResultError extends Error {}
export class JobManager {
 private active=new Set<string>();private cancelling=new Set<string>();private cancelUncertain=new Set<string>();private pumping=false;private pumpAgain=false;
 private finishing=new Map<string,Promise<void>>();
 private executions=new Map<string,Promise<void>>();
 private cancellations=new Map<string,Promise<void>>();
 private submission:Promise<unknown>=Promise.resolve();
 onChange:()=>void=()=>{};
 onProgress:(job:Job)=>void=()=>this.onChange();
 onResultSaved:(assetId:string,job:Job)=>void=()=>{};
 constructor(private db:Store,private bridge:JobBridge,private preferences:()=>Promise<Preferences>,private webBridge?:JobBridge,private evoBridge?:JobBridge,private executionPolicy:ExecutionAdapter|undefined=executionAdapter){}
 private connection(j:Job):JobBridge{if(j.execution){const policy=this.executionPolicy;if(!policy||policy.domain!==j.execution.domain||policy.revision!==j.execution.revision||!policy.allow(j.execution.action,j.execution.stage,snapshotReferences(j.snapshot)))throw Error('DENIED');return policy.bridge;}if(j.snapshot.provider==='evolink'&&(j.nativeId||j.snapshot.reverseModel==='gemini-4-neon')){if(!this.evoBridge)throw new Error('EvoLink 通道尚未就绪，请更新插件');return this.evoBridge;}if(j.snapshot.provider!=='chatgpt')return this.bridge;if(!this.webBridge)throw new Error('ChatGPT 网页通道尚未就绪');return this.webBridge;}
 private async save(job:Job,stageOnly=false){const saved=await this.db.mutate('jobs',job.id,current=>{
  if(current?.status==='done'&&job.status!=='done')return current;
  const now=Date.now(),next:Job={...job,reversePrompt:job.reversePrompt?.trim()?job.reversePrompt:current?.reversePrompt,hidden:current?.hidden??job.hidden,resultIds:[...new Set([...(current?.resultIds??[]),...job.resultIds])],updatedAt:now};
  if(current?.dependencies){
   next.dependencies=current.dependencies;
   if(current.dependenciesResolved){next.dependenciesResolved=true;next.snapshot=current.snapshot;if(ACTIVE_STATUSES.has(current.status)&&!job.nativeId)next.nativeId=current.nativeId;}
  }
  if(job.status==='queued'){if(current&&current.status!=='queued'){next.queuedAt=now;next.startedAt=undefined;next.phaseStartedAt=undefined;next.finishedAt=undefined;next.progressPhase=undefined;next.waitingForService=false;}}
  else if(ACTIVE_STATUSES.has(job.status)){
   const phase=job.status==='loading'?'loading':job.status==='reversing'?'reversing':job.progressPhase==='saving'&&job.stage==='正在保存图片'?'saving':'generating';
   next.startedAt=current?.startedAt??job.startedAt??now;next.progressPhase=phase;next.finishedAt=undefined;
   next.phaseStartedAt=current?.progressPhase!==phase||current?.waitingForService&&!job.waitingForService?now:current?.phaseStartedAt??job.phaseStartedAt??now;
  }else{next.finishedAt=current&&!ACTIVE_STATUSES.has(current.status)?current.finishedAt??now:now;if(job.status!=='interrupted'){next.waitingForService=false;next.waitingForTaskId=undefined;}}
  return next;
 });Object.assign(job,saved);if(stageOnly&&ACTIVE_STATUSES.has(saved.status))this.onProgress(saved);else this.onChange();}
 async previewBudget(request:CreateRequest):Promise<ShotBudget[]>{
  if(request.kind!=='generate')throw Error('提示词预算请使用生图、分镜或作品继续创作入口');
  const [cards,templates,prefs,creations]=await Promise.all([this.db.all('cards'),this.db.all('templates'),this.preferences(),this.db.all('creations')]);
  const snapshots=request.storyboard?makeStoryboardSnapshots(request,cards,templates,prefs,creations,true):
   [makeSnapshot(request,cards,templates,prefs,creations,{budgetPreview:true})];
  const rows:ShotBudget[]=[];
  for(const snapshot of snapshots){
   await assertCategoryMaterialSend(this.db,snapshotReferences(snapshot),false,snapshotCategoryReferences(snapshot));
   await freezeAutomaticReferenceRatio(this.db,snapshot);
   await this.freezePalette(snapshot);
   if(snapshot.storyboard)rows.push(await inspectFrozenBudget(this.db,snapshot));
   else for(let index=0;index<snapshot.count;index++)rows.push(await inspectFrozenBudget(this.db,snapshot,{index}));
  }
  return rows;
 }
 async storyboardPreview(request:CreateRequest):Promise<StoryboardPreview[]>{
  const [cards,templates,prefs,creations]=await Promise.all([this.db.all('cards'),this.db.all('templates'),this.preferences(),this.db.all('creations')]);
  const snapshots=makeStoryboardSnapshots(request,cards,templates,prefs,creations);
  return Promise.all(snapshots.map(async snapshot=>{
   await freezeAutomaticReferenceRatio(this.db,snapshot);
   await this.freezePalette(snapshot);
   const references=snapshotReferences(snapshot);
   for(const id of references)if(!await this.db.get('images',id))throw Error('参考图片已丢失，请重新选择或从备份恢复');
   const {shot,position}=snapshot.storyboard!;
   return {shotId:shot.id,position,ratio:snapshot.ratio,referenceIds:references,full:generationPrompt(snapshot),compact:storyboardDirection(snapshot,true),
    owners:snapshot.inputs?.parameters?.map(b=>b.name)??[],identity:snapshot.identity?.name};
  }));
 }
 async create(request:CreateRequest,frozen?:Snapshot,guards:Parameters<Store['write']>[0]=[],bind?:QueueBinding):Promise<Job[]> {
  return this.enqueueRequests([{request:clone(request),frozen:frozen&&clone(frozen),guards}],bind);
 }
 async createCaptured(request:CreateRequest,snapshot:Snapshot):Promise<Job[]>{
  return this.create(request,snapshot);
 }
 /** Bind the newly allocated job IDs to their authority record in the queue transaction. */
 createBoundShots(snapshots:readonly Snapshot[],bind:QueueBinding):Promise<Job[]>{
  if(!snapshots.length||snapshots.some(s=>s.count!==(s.storyboard?.total??1)))throw Error('每镜需独立冻结一张图片');
  return this.enqueueRequests(snapshots.map(snapshot=>({
   request:{kind:'generate',forceNew:true},frozen:clone(snapshot)
  })),bind);
 }
 async continueMany(requests:CreateRequest[]):Promise<Job[]>{
  if(!Array.isArray(requests)||!requests.length||!requests[0]?.parentCreationId||requests.some(req=>req?.kind!=='generate'||req.operation!=='create'||req.parentCreationId!==requests[0].parentCreationId))throw new Error('请选择同一作品的继续创作方案');
  return this.enqueueRequests(requests.map(request=>({request:clone(request)})));
 }
 async editMany(requests:CreateRequest[]):Promise<Job[]>{
  if(!Array.isArray(requests)||!requests.length||requests.length>100||
     requests.some(req=>!req||req.kind!=='generate'||req.operation!=='edit'||req.count!==1||
       typeof req.parentCreationId!=='string'||req.storyboard!==undefined||req.sourceId!==undefined)||
     new Set(requests.map(req=>req.parentCreationId)).size!==requests.length)
   throw Error('请选择 1–100 张不同的作品批量修改');
  const originals=await Promise.all(requests.map(req=>this.db.get('creations',req.parentCreationId!)));
  const guardsByWork=await Promise.all(originals.map(async row=>{
   const asset=row&&await this.db.get('assets',row.assetId);
   if(!asset||asset.deletedAt||asset.creationId!==row!.id)throw Error('部分作品已不可用，请重新选择');
   return guardOrdinaryReferenceAssets([asset.id]);
  }));
  return this.enqueueRequests(requests.map((request,index)=>({request:clone(request),guards:guardsByWork[index]})));
 }
 private enqueueRequests(entries:QueueEntry[],bind?:QueueBinding):Promise<Job[]>{
  const run=this.submission.then(()=>this.createInner(entries,bind));this.submission=run.catch(()=>{});return run;
 }
 private async photographyGuards(snapshot?:Snapshot,checkFrozen=false):Promise<Parameters<Store['write']>[0]>{
  if(!snapshot||snapshot.inputs?.recipe===false)return [];
  const selected=snapshot.generationRecipe;
  const template=selected?await this.db.get('templates',selected.id):snapshot.template;
  if(selected&&(selected.photography||selected.photographicColor||template?.photography)&&
     (!template||template.deletedAt||template.version!==selected.version||!template.photography)){
   throw Error('摄影配方版本已变化，请重新选择后再生成');
  }
  const guards:Parameters<Store['write']>[0]=await checkCurrentPhotography(this.db,template);
  // Snapshots created before the resolver can still contain the old color text.
  if(checkFrozen&&snapshot.inputs?.parameters?.some(block=>block.id==='photographic_color')){
   const previous=template?.photography?.modules.find(module=>module.id==='photographic_color');
   if(previous)assertNoPreviousPhotographyColor(snapshot.prompt,previous);
  }
  if(selected&&template?.photography)guards.push({table:'templates',id:selected.id,update:(current:Template|undefined)=>{
   if(!current||current.deletedAt||current.version!==selected.version)throw Error('摄影配方版本已变化，请重新选择后再生成');
  }});
  return guards;
 }
 async freezePreparation(request:CreateRequest,outputs:PreparationKind[],generateAfter:boolean,accountRoute?:'codex'):Promise<PreparationPlan>{
  const [cards,templates,prefs,creations]=await Promise.all([this.db.all('cards'),this.db.all('templates'),this.preferences(),this.db.all('creations')]);
  if(request.storyboard!==undefined)throw Error('请先确认输出，再用已就绪的参考拍摄分镜');
  const route=accountRoute?{...prefs,quick:{...prefs.quick,provider:accountRoute,reverseProvider:accountRoute}}:prefs;
  const plan=preparationPlan(clone(request),outputs,generateAfter,cards,templates,route,creations);
  await this.photographyGuards(plan.generation);
  await requireLocalAdoption(this.db,activeAdoption(plan.generation));
  return plan;
 }
 async previewPreparation(request:CreateRequest,outputs:PreparationKind[],generateAfter:boolean,routing:unknown,registeredFlow?:unknown){
  const plan=await this.freezePreparation(request,outputs,generateAfter);
  return this.reviewPreparationPlan(plan,request,routing,registeredFlow);
 }
 private async reviewPreparationPlan(plan:PreparationPlan,request:CreateRequest,routing:unknown,registeredFlow?:unknown){
  const flow=registeredFlow===undefined?undefined:registeredPreparation(plan,registeredFlow);
  if(flow){
   for(const stage of plan.preparations)stage.snapshot.registeredPreparation=flow;
   if(plan.generation)plan.generation.registeredPreparation=flow;
  }
  const [templates,prefs]=await Promise.all([this.db.all('templates'),this.preferences()]);
  const checked=await bindPreparation(plan,request,routing,templates,prefs);
  const snapshots=[...plan.preparations.map(p=>p.snapshot),...(plan.generation?[plan.generation]:[])];
  const refs=new Set(snapshots.flatMap(snapshotReferences));
  for(const snapshot of snapshots)await assertCategoryMaterialSend(this.db,snapshotReferences(snapshot),false,snapshotCategoryReferences(snapshot));
  const sources:{id:string;digest:string}[]=[];
  for(const id of refs){
   const image=await this.db.get('images',id);
   if(!image)throw Error('参考图片已丢失，请重新选择或从备份恢复');
   if(flow){
    const asset=await this.db.get('assets',id);
    if(!asset||asset.deletedAt||!image.blob.size)throw Error('当前加工来源不可用');
    sources.push({id,digest:await blobDigest(image.blob)});
   }
  }
  const imageBudgets=[];
  for(const {kind,snapshot} of plan.preparations){
   if(kind==='reverse')continue;
   const report=await inspectFrozenBudget(this.db,snapshot);
   requireLocalBudget(report);
   imageBudgets.push({stage:kind,report});
  }
  return {...checked,...(flow?{registeredFlow:flow,sources,previewDigest:await executionDigest('registered-preparation-v1',{digest:checked.previewDigest,sources,flow,values:[...plan.preparations.map(p=>p.snapshot.typedVariables??[]),plan.generation?.typedVariables??[]]})}:{}),imageBudgets,price:null,dependentGeneration:plan.generation?'awaiting-stage-outputs':null};
 }
 async preparationReceipt(operationId:string){
  return (await this.db.get('meta',operationKey(operationId)))?.value as PreparationReceipt|undefined;
 }
 private async replayPreparation(receipt:PreparationReceipt,signature:string){
  if(receipt.signature!==signature)throw Error('原操作号已用于不同的加工请求');
  const jobs=await Promise.all(receipt.jobIds.map(id=>this.db.get('jobs',id)));
  if(jobs.some(job=>!job))throw Error('原加工任务记录不完整，请核对原操作号');
  return jobs as Job[];
 }
 async prepare(request:CreateRequest,outputs:PreparationKind[],generateAfter:boolean,frozen?:PreparationPlan,declaration?:unknown,review?:PreparationReview,bind?:QueueBinding,draftGuards:QueueWrites=[]):Promise<Job[]>{
  const req=clone(request),selection=clone(outputs),held=frozen&&clone(frozen);
  const work=this.submission.then(async()=>{
   let signature='';
   if(review){
    const receipt=await this.preparationReceipt(review.operationId);
    signature=await sha256(new TextEncoder().encode(draftSignature({req,selection,generateAfter,declaration,review})));
    if(receipt)return this.replayPreparation(receipt,signature);
   }
   const record=async(jobs:Job[],ops:QueueWrites)=>{
    if(review){
     const id=operationKey(review.operationId);
     const value:PreparationReceipt={operationId:review.operationId,signature,previewDigest:review.previewDigest,jobIds:jobs.map(j=>j.id)};
     ops.push({table:'meta',id,update:current=>{if(current)throw Error('加工操作号已记录');return {id,value};}});
    }
    try{await this.db.write([...draftGuards,...seriesDispatchGuards(jobs),...ops],!!bind);}catch(error){
     const receipt=review&&await this.preparationReceipt(review.operationId);
     if(receipt)return this.replayPreparation(receipt,signature);
     throw error;
    }
    return jobs;
   };
   const plan=held??await this.freezePreparation(req,selection,generateAfter);
   if(req.reverseMode!==undefined||plan.preparations.some(p=>p.snapshot.reverseMode)||plan.generation?.reverseMode)throw Error('专业反推结果不能作为一键加工依赖');
   const adoption=activeAdoption(plan.generation);
   const guards=await this.photographyGuards(plan.generation,!!held&&!plan.generation?.generationRecipe?.photography);
   if(review){
    const {routing,previewDigest:expectedDigest}=review;
    if(held||routing===undefined||typeof expectedDigest!=='string')throw Error('请先核对本次阶段路由');
    const checked=await this.reviewPreparationPlan(plan,req,routing,review.registeredFlow);
    for(const source of checked.sources??[]){
     guards.push(executionImageGuard(source.id,source.digest),{table:'assets',id:source.id,update:row=>{
      if(!row||row.deletedAt)throw Error('当前加工来源不可用');
     }});
    }
    if(checked.previewDigest!==expectedDigest)throw Error('加工预检已变化，请重新核对');
    if(declaration!==undefined&&draftSignature(declaration)!==draftSignature(checked.declaration))throw Error('加工配方声明与预检不一致');
    declaration=checked.declaration;
    const ref=plan.preparations.map(p=>p.snapshot.functionBinding?.recipe).find(Boolean)??plan.generation?.functionBinding?.recipe;
    if(ref){
     guards.push({table:'templates',id:ref.id,update:(row:Template|undefined)=>{
      if(!row||row.deletedAt||row.kind!=='generation'||row.version!==ref.version)throw Error('加工模型配方已变化，请重新核对');
     }});
    }
   }
   if(declaration!==undefined){
    if(held)throw Error('已有冻结计划不能另外指定新的加工配方');
    const templates=await this.db.all('templates'),prefs=await this.preferences();
    const recipe=await preparationRecipe(selection,generateAfter,req.reverseTemplateId,templates,prefs);
    if(draftSignature(recipe)!==draftSignature(declaration))throw Error('加工配方版本或输出已变化，请重新核对');
    for(const step of recipe.steps){
     const stage=plan.preparations.find(p=>p.kind===step.output)?.snapshot;
     if(!stage||stage.preparation?.version!==step.version||step.output==='reverse'&&stage.reverseTemplate?.id!==step.id)
      throw Error('加工阶段与所选配方版本不一致');
     if(step.output!=='reverse'){
      const body=prefs.preparationPrompts?.[step.output]??DEFAULT_PREPARATION_PROMPTS[step.output];
      if(stage.preparation.instruction!==processingInstruction(step.output,body))throw Error('加工正文已变化，请重新核对');
     }else if(step.id&&draftSignature(stage.reverseTemplate)!==draftSignature(templates.find(t=>t.id===step.id))){
      throw Error('反推方案内容已变化，请重新核对');
     }
     stage.preparationRecipe=recipe;
     if(step.id)guards.push({table:'templates',id:step.id,update:(row:Template|undefined)=>{
      if(!row||row.deletedAt||row.kind!=='reverse'||row.version!==step.version||draftSignature(row)!==draftSignature(stage.reverseTemplate))throw Error('反推方案已变化，请重新核对');
     }});
    }
    if(plan.generation)plan.generation.preparationRecipe=recipe;
   }
   if(held)await requireLocalAdoption(this.db,adoption);
   if(plan.generation)await this.freezePalette(plan.generation);
   const refs=new Set(plan.preparations.flatMap(p=>snapshotReferences(p.snapshot)));
   if(plan.generation)for(const id of snapshotReferences(plan.generation))refs.add(id);
   for(const snapshot of plan.preparations.map(p=>p.snapshot))await assertCategoryMaterialSend(this.db,snapshotReferences(snapshot));
   if(plan.generation)await assertCategoryMaterialSend(this.db,snapshotReferences(plan.generation),false,snapshotCategoryReferences(plan.generation));
   for(const id of refs)if(!await this.db.get('images',id))throw new Error('参考图片已丢失，请重新选择或从备份恢复');
   const fingerprint=JSON.stringify({preparations:plan.preparations.map(p=>jobFingerprint(p.kind,p.snapshot)),generation:plan.generation&&jobFingerprint('generate',plan.generation)});
   const preparationKey=await sha256(new TextEncoder().encode(fingerprint));
   const records=await this.db.all('jobs');
   if(!req.forceNew&&!bind){
    const existing=records.find(j=>(ACTIVE_STATUSES.has(j.status)||j.status==='interrupted')&&j.preparationKey===preparationKey);if(existing)return record(records.filter(j=>j.groupId===existing.groupId).sort((a,b)=>a.createdAt-b.createdAt||a.index-b.index),[]);
    for(const groupId of new Set(records.filter(j=>ACTIVE_STATUSES.has(j.status)).map(j=>j.groupId))){
     const group=records.filter(j=>j.groupId===groupId),prep=group.filter(j=>j.snapshot.preparation).sort((a,b)=>plan.outputs.indexOf(a.kind as PreparationKind)-plan.outputs.indexOf(b.kind as PreparationKind)),final=group.find(j=>j.dependencies?.length);
     if(final?.dependenciesResolved)continue;
     const previous=JSON.stringify({preparations:prep.map(j=>jobFingerprint(j.kind,j.snapshot)),generation:final&&jobFingerprint('generate',final.snapshot)});
     if(previous===fingerprint)return record(group.sort((a,b)=>a.createdAt-b.createdAt||a.index-b.index),[]);
    }
   }
   const groupId=uid(),now=Date.now(),out:Job[]=plan.preparations.map(({kind,snapshot},index)=>({id:uid(),groupId,kind,preparationKey,status:'queued',stage:'等待'+preparationNames[kind],snapshot:clone(snapshot),index,createdAt:now,updatedAt:now,queuedAt:now,resultIds:[]}));
   const stages=plan.generation?.registeredPreparation?.flow.steps.find(stage=>stage.stepId==='generate')?.dependsOn;
   const dependencies=stages?stages.map(kind=>{
    const job=out.find(item=>item.kind===kind);
    if(!job)throw Error('冻结流程缺少本轮上游任务');
    return {kind,jobId:job.id};
   }):out.map(j=>({kind:j.kind as PreparationKind,jobId:j.id}));
   if(plan.generation)for(let index=0;index<plan.generation.count;index++)out.push({id:uid(),groupId,kind:'generate',preparationKey,status:'queued',stage:'等待本轮加工结果',snapshot:clone(plan.generation),dependencies:clone(dependencies),dependenciesResolved:false,index,createdAt:now+1,updatedAt:now,queuedAt:now,resultIds:[]});
   if(bind)guards.push(...bind(out));
   const result=await record(out,[...guards,...(adoption?[adoptionGuard(adoption)]:[]),...out.map(value=>({table:'jobs' as const,value}))]);this.onChange();void this.pump();return result;
  });this.submission=work.catch(()=>{});return work;
 }
 async freezePalette(snapshot:Snapshot){
  if(snapshot.inputs?.usePalette&&snapshot.sourceId&&!snapshot.palette&&!snapshot.preparation)snapshot.palette=await sourcePalette(this.db,snapshot.sourceId);
 }
 private async createInner(entries:QueueEntry[],bind?:QueueBinding):Promise<Job[]>{
  const [cards,templates,creations,prefs,jobs]=await Promise.all([this.db.all('cards'),this.db.all('templates'),this.db.all('creations'),this.preferences(),this.db.all('jobs')]);
  const added:Job[]=[],result:Job[]=[];
  const guards:Parameters<Store['write']>[0]=[];
  // Freeze and validate every plan before the single queue transaction.
  for(const {request:req,frozen,guards:bindingGuards} of entries){
   if(bindingGuards)guards.push(...bindingGuards);
   if((req.reverseMode!==undefined&&(req.kind!=='reverse'||req.reverseMode!=='professional'||frozen))||
      (frozen&&(frozen.reverseMode!==undefined||frozen.professionalReverse!==undefined)))throw Error('专业参数反推请直接提交当前主样片');
   if(req.storyboard!==undefined&&frozen)throw Error('静态分镜和人像风格冻结不能同时提交');
   const plans=req.storyboard===undefined?undefined:makeStoryboardSnapshots(req,cards,templates,prefs,creations);
   let snapshot:Snapshot;let target:CharacterCard|undefined;
   if(req.kind==='character'){target=cards.find(c=>c.id===req.characterId&&!c.deletedAt);if(!target)throw new Error('请先保存人物卡与源照片');snapshot={...cardSnapshot(target),provider:req.provider??prefs.quick.provider??'codex'};Object.assign(snapshot,freezeImageRoute('character',snapshot.provider!,prefs,req.evolink));}
   else if(req.kind==='decompose'||req.kind==='white'||req.kind==='sketch')snapshot=frozen??preparationPlan(req,[req.kind],false,cards,templates,prefs,creations).preparations[0].snapshot;
   else if(req.reverseMode==='professional')snapshot=makeSnapshot(req,cards,templates,prefs,creations,{professionalLibraries:await currentProfessionalLibraries(this.db)});
   else snapshot=frozen??plans?.[0]??makeSnapshot(req,cards,templates,prefs,creations);
   const generation=req.kind==='generate'||req.kind==='quick';
   if(generation&&(!frozen||req.kind==='quick'))for(const output of plans??[snapshot])
    await freezeAutomaticReferenceRatio(this.db,output);
   if(generation)guards.push(...await this.photographyGuards(snapshot,!!frozen&&!snapshot.generationRecipe?.photography));
   const adoption=generation?activeAdoption(snapshot):undefined;
   await requireLocalAdoption(this.db,adoption);
   if(adoption)guards.push(adoptionGuard(adoption));
   if(req.kind==='generate'||req.kind==='quick')await this.freezePalette(snapshot);
   if(!['codex','chatgpt','evolink'].includes(snapshot.provider??'codex'))throw new Error('生成通道无效');
   const refs=new Set((req.kind==='reverse'?[snapshot.sourceId]:snapshot.inputs||snapshot.preparation||frozen&&req.kind==='generate'?snapshotReferences(snapshot):[snapshot.sourceId,snapshot.initialSourceId,...snapshot.identity?.referenceIds??[],...snapshot.modificationReferences?.map(r=>r.assetId)??[]]).filter(Boolean) as string[]);
   if(plans)for(const plan of plans)await assertCategoryMaterialSend(this.db,snapshotReferences(plan),false,snapshotCategoryReferences(plan));
   else await assertCategoryMaterialSend(this.db,generation?snapshotReferences(snapshot):[...refs],false,generation?snapshotCategoryReferences(snapshot):undefined);
   for(const id of refs)if(!await this.db.get('images',id))throw new Error('参考图片已丢失，请重新选择或从备份恢复');
   if(plans){
    const refsChecked=new Set(snapshotReferences(snapshot));
    for(const shot of plans.slice(1)){
     if(snapshot.palette&&shot.sourceId===snapshot.sourceId&&shot.inputs?.usePalette)shot.palette=clone(snapshot.palette);
     else await this.freezePalette(shot);
     for(const id of snapshotReferences(shot)){
      if(refsChecked.has(id))continue;
      if(!await this.db.get('images',id))throw new Error('参考图片已丢失，请重新选择或从备份恢复');
      refsChecked.add(id);
     }
    }
    const inProgress=jobs.filter(j=>j.snapshot.storyboard&&(ACTIVE_STATUSES.has(j.status)||j.status==='interrupted'));
    const activeGroups=new Set(inProgress.map(j=>j.groupId));
    const byStableShot=new Map(inProgress.map(j=>[storyboardJobKey(j.snapshot),j]));
    const previous=new Map(jobs.filter(j=>j.kind==='generate'&&!j.retryOf&&activeGroups.has(j.groupId)&&j.snapshot.storyboard)
      .map(j=>[jobFingerprint(j.kind,j.snapshot),j] as const));
    const groupId=uid(),now=Date.now();
    for(const shot of plans){
     const existing=byStableShot.get(storyboardJobKey(shot))??(!req.forceNew?previous.get(jobFingerprint('generate',shot)):undefined);
     if(existing){result.push(existing);continue;}
     const job:Job={id:uid(),groupId,kind:'generate',status:'queued',stage:'排队等待',snapshot:shot,index:shot.storyboard!.position-1,createdAt:now,updatedAt:now,queuedAt:now,resultIds:[]};
     added.push(job);result.push(job);jobs.push(job);
    }
    continue;
   }
   if(snapshot.reverseMode==='professional'){
    const unknown=jobs.find(job=>job.status==='interrupted'&&job.snapshot.reverseMode==='professional'&&
      job.snapshot.provider===snapshot.provider&&job.snapshot.sourceId===snapshot.sourceId);
    if(unknown){result.push(unknown);continue;}
   }
   if(snapshot.structureAnalysis){
    const unresolved=jobs.find(job=>job.snapshot.structureAnalysis&&job.snapshot.sourceId===snapshot.sourceId&&job.status==='interrupted');
    if(unresolved){result.push(unresolved);continue;}
   }
   if(!req.forceNew){const existing=jobs.find(j=>!j.draftTarget&&ACTIVE_STATUSES.has(j.status)&&jobFingerprint(j.kind,j.snapshot)===jobFingerprint(req.kind,snapshot));if(existing){
    if(bind)throw Error('已有相同任务正在执行，请在任务中心查看原任务');
    result.push(...jobs.filter(j=>j.groupId===existing.groupId).sort((a,b)=>a.index-b.index));continue;
   }}
   const groupId=uid(),count=req.kind==='reverse'||snapshot.storyboard?1:snapshot.count,now=Date.now();const out:Job[]=[];
   for(let index=0;index<count;index++)out.push({id:uid(),groupId,kind:req.kind,status:'queued',stage:'排队等待',snapshot:clone(snapshot),index:snapshot.storyboard?snapshot.storyboard.position-1:index,createdAt:now,updatedAt:now,queuedAt:now,resultIds:[],characterTargetId:target?.id});
   added.push(...out);result.push(...out);jobs.push(...out);
  }
  if(bind){
   if(!added.length||added.length!==result.length||added.length!==entries.reduce((n,e)=>n+(e.frozen&&!e.frozen.storyboard&&e.request.kind==='generate'?e.frozen.count:1),0))throw Error('冻结镜头与新增任务不一致');
   guards.push(...bind(added));
  }
  if(added.length){await this.db.write([...seriesDispatchGuards(added),...guards,...added.map(value=>({table:'jobs' as const,value}))],added.some(job=>!!job.draftTarget));this.onChange();void this.pump();}
  return result;
 }
 async recover():Promise<void>{for(const job of await this.db.all('jobs'))if(ACTIVE_STATUSES.has(job.status)){if(job.dependencies?.length&&!job.nativeId){job.status='failed';job.stage='加工等待已中断';job.error='请先核对本轮加工任务，再手动重试最终生成';}else{job.status='interrupted';job.stage='上次执行已中断，请核对结果';}await this.save(job);}}
 async cancel(id:string,expectedAttempt?:string):Promise<void>{
  if(expectedAttempt!==undefined)checkAttempt(await this.db.get('jobs',id),expectedAttempt);
  const pending=this.cancellations.get(id);if(pending)return pending;
  const work=Promise.resolve().then(()=>this.cancelInner(id,expectedAttempt)).finally(()=>this.cancellations.delete(id));this.cancellations.set(id,work);void work.finally(()=>this.pump()).catch(()=>{});return work;
 }
 private async settleProfessionalReply(job:Job,remote:NativeJob):Promise<boolean>{
  if(job.snapshot.reverseMode!=='professional'||remote.state!=='done')return false;
  try{
   receiveReverse(job,remote.text);
   job.status='done';job.stage='专业反推完成';job.error=undefined;
  }catch(error){
   job.status='failed';job.stage='专业反推返回格式无效';job.error=(error as Error).message;
  }
  job.waitingForService=false;await this.save(job);return true;
 }
 private async cancelInner(id:string,expectedAttempt?:string):Promise<void>{
  const j=await this.db.get('jobs',id);
  checkAttempt(j,expectedAttempt);
  if(!j||!ACTIVE_STATUSES.has(j.status)&&j.status!=='interrupted')return;
  this.cancelling.add(id);j.stage='正在取消，等待通道确认';await this.save(j);
  const nativeId=j.nativeId??j.nativeReverseId;
  if(nativeId){
   try{
    const remote=await this.connection(j).cancel(nativeId);
    if(remote.evolinkReceipt)j.evolinkReceipt=remote.evolinkReceipt;
    if(remote.state==='done'){
     this.cancelUncertain.delete(id);
     if(await this.settleProfessionalReply(j,remote))return;
     if(j.nativeId){await this.finish(j,remote);return;}
     if(!remote.text?.trim())throw Error('反推没有返回有效提示词');
     applyReverseResult(j,remote.text);
     if(j.kind==='reverse'){
      j.status='done';j.stage='反推完成';j.error=undefined;j.waitingForService=false;
      await this.save(j);return;
     }
    }else if(remote.state!=='cancelled')throw Error(remote.error||'生成通道未确认取消，请先核对结果');
   }catch(error){
    this.cancelUncertain.add(id);j.status='interrupted';j.stage='取消结果未知，请重新核对';
    j.error=(error as Error).message;await this.save(j);return;
   }
  }
  this.cancelUncertain.delete(id);j.status='cancelled';j.stage='已取消';j.error=undefined;j.waitingForService=false;
  await this.save(j);this.onChange();
 }
 async retry(id:string):Promise<void>{
  await this.executions.get(id);
  if((await this.db.get('jobs',id))?.draftTarget)throw Error('请在原草稿刷新后重新确认反推');
  const j=await this.db.get('jobs',id);if(!j)throw new Error('找不到任务');if(!['failed','cancelled'].includes(j.status))throw new Error('请先核对中断任务，或等待当前任务结束');
  if(j.importedArtStyle&&snapshotArtNeedsApproval(j.snapshot))throw Error('恢复的艺术转译任务只可核对原请求。要再次生成，请在工作台重新确认范围');
  if(j.dependencies?.length&&!j.dependenciesResolved){const snapshot=await this.dependencySnapshot(j);if(!snapshot)throw new Error('本轮加工尚未完成，请等待全部依赖结果');j.snapshot=snapshot;j.dependenciesResolved=true;}
  const previousId=j.nativeId??j.nativeReverseId;
  if(previousId){try{const remote=await this.connection(j).query(previousId);if(remote.state==='done'){if(await this.settleProfessionalReply(j,remote))return;if(j.nativeId){if(await this.recoverCompletedImage(j,remote))return;}else applyReverseResult(j,remote.text);}if(['running','queued','interrupted'].includes(remote.state)){j.status='interrupted';j.stage='原任务需先核对';await this.save(j);throw new Error('原任务状态未确认，请先核对');}}catch(e){j.status='interrupted';j.stage='原任务未核对，请检查连接';await this.save(j);throw e;}}
  if(j.snapshot.provider==='evolink'){j.snapshot.evolink=evolinkOptions(j.snapshot.evolink);if((j.kind==='reverse'||j.kind==='quick')&&!j.reversePrompt)j.snapshot.reverseModel='gemini-4-neon';}
  this.cancelling.delete(id);j.status='queued';j.stage='重新排队';j.error=undefined;j.nativeId=undefined;j.evolinkReceipt=undefined;j.manualReverseRetry=j.kind==='quick'&&!j.reversePrompt;if(!j.reversePrompt)j.nativeReverseId=undefined;await this.save(j);void this.pump();
 }
 async reconcile(id:string,expectedAttempt?:string):Promise<void>{
  const waiting=await this.db.get('jobs',id);
  checkAttempt(waiting,expectedAttempt);
  if(waiting?.snapshot.provider==='chatgpt'&&ACTIVE_STATUSES.has(waiting.status)&&waiting.waitingForService){
   const remoteId=waiting.nativeId??waiting.nativeReverseId;
   if(remoteId)await this.connection(waiting).query(remoteId,true);
   return;
  }
  await this.executions.get(id);
  const j=await this.db.get('jobs',id);checkAttempt(j,expectedAttempt);if(!j||j.status!=='interrupted')return;
  const nativeId=j.nativeId??j.nativeReverseId;if(!nativeId){j.status='failed';j.stage='未提交，可重试';await this.save(j);return;}
  const remote=await this.connection(j).query(nativeId,true);
  const latest=await this.db.get('jobs',id);
  if(!latest||latest.nativeId!==j.nativeId||latest.nativeReverseId!==j.nativeReverseId)return;
  // A cancellation can finish while the original readback request is in flight.
  // Only a real completed result may supersede it; stale queued/running cannot.
  if(remote.state!=='done'&&latest.status!=='interrupted')return;
  // Explicit API readback resumes observation only; the CLI has no remote cancel.
  // Keep other channels' unknown-cancellation guard against stale progress.
  if(j.snapshot.provider==='evolink'&&(j.nativeId||j.snapshot.reverseModel==='gemini-4-neon')&&['running','queued'].includes(remote.state)){this.cancelUncertain.delete(id);this.cancelling.delete(id);}
  if(['running','queued'].includes(remote.state)&&this.cancelUncertain.has(id))return;
  if(['done','failed','cancelled'].includes(remote.state))this.cancelUncertain.delete(id);
  j.waitingForService=remote.state==='queued';j.waitingForTaskId=remote.waitingForTaskId;if(remote.evolinkReceipt)j.evolinkReceipt=remote.evolinkReceipt;
  if(remote.state==='done'){
   try{
    if(j.nativeId)await this.finish(j,remote);
    else{if(!j.snapshot.reverseMode&&!remote.text?.trim())throw new Error('反推没有返回有效提示词');receiveReverse(j,remote.text);if(j.kind==='reverse'){j.status='done';j.stage='反推完成';}else{j.status='failed';j.stage='反推已恢复，可从生图阶段重试';}await this.save(j);}
   }catch(error){await this.fail(j,error);}
  }else if(remote.state==='running'||remote.state==='queued'){j.status=j.nativeId?'generating':'reversing';j.stage=remote.stage;await this.save(j);this.track(id,this.resume(j,j.nativeId?'generate':'reverse'));}
  else{j.status=remote.state==='interrupted'?'interrupted':remote.state==='cancelled'?'cancelled':'failed';j.stage=remote.state==='interrupted'?(remote.stage||'原任务结果待核对'):'已核对，可手动重试';j.error=remote.error;j.serviceUrl=remote.serviceUrl??j.serviceUrl;await this.save(j);}
  void this.pump();
 }
 private switchReceiptKey(id:string,attempt:string|null,provider:Provider){
  if(typeof id!=='string'||!id||id.length>256||(attempt!==null&&(typeof attempt!=='string'||!attempt||attempt.length>256))||
    !['codex','chatgpt','evolink'].includes(provider))throw Error('换通道任务坐标无效');
  return 'job-switch:v1:'+JSON.stringify([id,attempt,provider]);
 }
 async checkSwitch(id:string,attempt:string|null,provider:Provider){
  const row=await this.db.get('meta',this.switchReceiptKey(id,attempt,provider));
  if(row)return {state:'recorded' as const,jobId:(row.value as {jobId:string}).jobId};
  const original=await this.db.get('jobs',id);
  if(original?.status==='done'&&(original.nativeId??original.nativeReverseId??null)===attempt)return {state:'original-completed' as const,jobId:id};
  return {state:'unknown' as const};
 }
 async switchProvider(id:string,provider:Provider,expectedAttempt?:string|null):Promise<Job[]>{
  if(!['codex','chatgpt','evolink'].includes(provider))throw new Error('生成通道无效');
  const work=this.submission.then(async()=>{
   await this.executions.get(id);
   const j=await this.db.get('jobs',id);
   const attempt=j?.nativeId??j?.nativeReverseId??null;
   const receiptId=this.switchReceiptKey(id,expectedAttempt===undefined?attempt:expectedAttempt,provider);
   const prior=await this.db.get('meta',receiptId);
   if(prior){
    const replacement=await this.db.get('jobs',(prior.value as {jobId:string}).jobId);
    if(!replacement)throw Error('已有换通道回执，原任务记录不可用');
    return [replacement];
   }
   if(expectedAttempt!==undefined&&expectedAttempt!==attempt)throw Error('原通道尝试号已变化，请核对原任务');
   if(!j||j.status!=='failed')throw new Error('仅已确认失败的任务可以换通道重试；中断任务请先核对');
   if(j.importedArtStyle&&snapshotArtNeedsApproval(j.snapshot))throw Error('恢复的艺术转译任务只可核对原请求。要再次生成，请在工作台重新确认范围');
   if(j.snapshot.frozenLook)throw Error('人像风格任务已冻结生成通道，换通道请回工作台重新预览');
   if((j.snapshot.provider??'codex')===provider)throw new Error('请选择另一生成通道');
   if(j.draftTarget)throw Error('请在原草稿刷新后重新确认反推');
   if(j.execution||j.snapshot.registeredPreparation)throw Error('此任务已冻结通道，请回到执行预检确认新的加工请求');
   const previous=(await this.db.all('jobs')).find(x=>x.retryOf===id&&x.snapshot.provider===provider&&ACTIVE_STATUSES.has(x.status));if(previous)throw Error('已有活动的换通道任务，请从任务中心核对其原尝试');
   const oldId=j.nativeId??j.nativeReverseId;
   if(oldId){let remote:NativeJob;
    try{
     remote=await this.connection(j).query(oldId);
     if(remote.id&&remote.id!==oldId)throw Error('原通道返回了不同尝试号');
    }catch(error){
     j.status='interrupted';j.stage='原通道结果待核对';await this.save(j);throw error;
    }
    if(remote.state==='done'){if(await this.settleProfessionalReply(j,remote))return [j];if(j.nativeId){if(await this.recoverCompletedImage(j,remote))return [];}else{
     if(!remote.text?.trim())throw Error('原尝试未返回可核对的反推结果');
     applyReverseResult(j,remote.text);
     if(j.kind==='reverse'){j.status='done';j.stage='已查回原反推结果';j.error=undefined;await this.save(j);return [j];}
    }}else if(!['failed','cancelled'].includes(remote.state)){j.status='interrupted';j.stage='原任务需先核对';await this.save(j);throw new Error('原任务结果尚未确认，请先核对');}}
   const now=Date.now();const next:Job={id:uid(),groupId:j.snapshot.storyboard?j.groupId:uid(),retryOf:id,kind:j.kind,status:'queued',stage:'换用'+(provider==='chatgpt'?'ChatGPT 网页':provider==='evolink'?'EvoLink API':'Codex')+'，等待启动',snapshot:{...clone(j.snapshot),functionBinding:undefined,provider,reverseModel:provider==='evolink'&&(j.kind==='reverse'||j.kind==='quick')?'gemini-4-neon':undefined,evolink:provider==='evolink'?evolinkOptions((await this.preferences()).evolink):undefined},dependencies:clone(j.dependencies),dependenciesResolved:j.dependenciesResolved,index:j.index,createdAt:now,updatedAt:now,queuedAt:now,resultIds:[],reversePrompt:j.reversePrompt,analysis:j.analysis,characterTargetId:j.characterTargetId};
   const ops:QueueWrites=[{table:'jobs',id,update:(row:Job|undefined)=>{
    if(!row||row.status!=='failed'||(row.nativeId??row.nativeReverseId??null)!==attempt||draftSignature(row.snapshot)!==draftSignature(j.snapshot))throw Error('原任务已变化，请重新核对');
   }},{table:'meta',id:receiptId,update:row=>{
    if(row)throw Error('这次换通道已有回执，请核对原任务');
    return {id:receiptId,value:{jobId:next.id}};
   }},{table:'jobs',value:next}];
   if(j.snapshot.preparation)for(const dependent of await this.db.all('jobs'))if(dependent.dependencies?.some(d=>d.jobId===id)&&!dependent.dependenciesResolved&&!dependent.nativeId){
    ops.push({table:'jobs',id:dependent.id,update:(current:Job|undefined)=>current&&!current.dependenciesResolved&&!current.nativeId?{...current,preparationKey:undefined,dependencies:current.dependencies?.map(d=>d.jobId===id?{...d,jobId:next.id}:d),updatedAt:Date.now()}:current});
   }
   await this.db.write(ops);this.onChange();void this.pump();return [next];
  });this.submission=work.catch(()=>{});return work;
 }
 private async resume(j:Job,kind:'generate'|'reverse'){try{const r=await this.wait(j,kind==='generate'?j.nativeId!:j.nativeReverseId!);if(kind==='generate')await this.finish(j,r);else{if(!j.snapshot.reverseMode&&!r.text?.trim())throw new Error('反推没有返回有效提示词');receiveReverse(j,r.text);if(j.kind==='reverse'){j.status='done';j.stage='反推完成';}else{j.status='failed';j.stage='反推已恢复，点击重试继续生图';}await this.save(j);}}catch(e){await this.fail(j,e);}}
 private track(id:string,work:Promise<void>){this.active.add(id);const done=work.finally(()=>{this.active.delete(id);this.executions.delete(id);this.cancelling.delete(id);void this.pump();});this.executions.set(id,done);void done.catch(()=>{});}
 /** Bind only these durable job IDs; never search for a previous source's latest result. */
 private async dependencySnapshot(j:Job):Promise<Snapshot|undefined>{
  const snapshot=clone(j.snapshot);if(!j.dependencies?.length||j.dependenciesResolved)return snapshot;
  const dependencies=await Promise.all(j.dependencies.map(async dep=>({dep,job:await this.db.get('jobs',dep.jobId)})));
  for(const {dep,job} of dependencies){
   if(!job||job.kind!==dep.kind||job.snapshot.sourceId!==snapshot.sourceId||!job.snapshot.preparation||job.snapshot.reverseMode)throw new Error(`${preparationNames[dep.kind]}加工依赖已丢失或来源不匹配，请重新创建本轮任务`);
   if(['failed','cancelled','interrupted'].includes(job.status))throw new Error(`${preparationNames[dep.kind]}加工${job.status==='failed'?'失败':job.status==='cancelled'?'已取消':'结果待核对'}，最终生成已停止；请先处理该加工任务，再手动重试最终生成`);
  }
  if(dependencies.some(({job})=>job!.status!=='done'))return undefined;
  for(const {dep,job} of dependencies){
   if(snapshot.registeredPreparation){
    const spec=snapshot.registeredPreparation.flow.steps.find(step=>step.stepId===dep.kind);
    if(!spec||job!.groupId!==j.groupId||draftSignature(snapshot.registeredPreparation)!==draftSignature(job!.snapshot.registeredPreparation))
     throw Error('加工任务与冻结的阶段流程不匹配');
    if(spec.outputs[0].type==='prompt+sections'&&(!Array.isArray(job!.analysis?.sections)||!job!.analysis!.sections.length||
       !job!.analysis!.sections.every(section=>typeof section?.label==='string'&&section.label.trim()&&typeof section.value==='string'&&section.value.trim())))
     throw Error('原反推任务缺少登记的结构化栏目，后继生成已停止');
   }
   if(dep.kind==='reverse'){if(!job!.reversePrompt?.trim())throw new Error('反推加工未返回有效配方，最终生成已停止');if(!snapshot.generationRecipe&&snapshot.inputs?.recipe!==false)snapshot.prompt=job!.reversePrompt;}
   else{if(job!.resultIds.length!==1||!await this.db.get('images',job!.resultIds[0]))throw new Error(`${preparationNames[dep.kind]}加工图片未成功保存，最终生成已停止`);if(!snapshot.inputs)throw new Error('最终生成缺少冻结的参考选择');snapshot.inputs[`${dep.kind}Id` as const]=job!.resultIds[0];}
  }
  await freezeAutomaticReferenceRatio(this.db,snapshot);
  generationPrompt(snapshot,generationScene(snapshot,snapshot.prompt,j.index),j.index);
  return snapshot;
 }
 private async releaseExecution(j:Job,snapshot:Snapshot){
  const record=j.execution!;
  const before=await executionDigest('snapshot-v1',JSON.parse(JSON.stringify(j.snapshot)));
  if(before!==record.snapshotDigest)throw Error('STALE_PREFLIGHT');
  const guards:QueueWrites=[];
  const allowed=new Set((record.frozen.images??[]).map(a=>a.assetId));
  if(!j.dependencies?.length||!record.expectedDependencies||draftSignature(j.dependencies)!==draftSignature(record.expectedDependencies.map(({kind,jobId})=>({kind,jobId}))))throw Error('STALE_PREFLIGHT');
  for(const dep of j.dependencies){
   const source=await this.db.get('jobs',dep.jobId);
   validateDependency(j,dep,source,snapshot);
   guards.push({table:'jobs',id:dep.jobId,update:row=>{validateDependency(j,dep,row,snapshot);}});
   if(source!.execution?.result){
    const result=source!.execution.result;
    allowed.add(result.assetId);guards.push(executionImageGuard(result.assetId,result.bytesSha256));
   }
  }
  const evidence=await measureExecution(this.db,snapshot,'generate',j.index);
  const permitted=()=>{
   const p=this.executionPolicy;
   if(!p||p.domain!==record.domain||p.revision!==record.revision||!p.allow(record.action,'generate',evidence.images.map(a=>a.assetId)))throw Error('DENIED');
  };
  permitted();
  for(const image of evidence.images!){
   if(!allowed.has(image.assetId))throw Error('SOURCE_STALE');
   const previous=record.frozen.images?.find(a=>a.assetId===image.assetId);
   if(previous&&previous.bytesSha256!==image.bytesSha256)throw Error('SOURCE_STALE');
   guards.push(executionImageGuard(image.assetId,image.bytesSha256));
  }
  const digest=await executionDigest('snapshot-v1',JSON.parse(JSON.stringify(snapshot)));
  guards.push({table:'jobs',id:j.id,beforeCommit:permitted,update:current=>{
   if(!current||current.status!=='queued'||current.dependenciesResolved||current.nativeId||draftSignature(current)!==draftSignature(j))throw Error('STALE_PREFLIGHT');
   if(!this.executionPolicy?.allow(record.action,'generate',evidence.images!.map(a=>a.assetId)))throw Error('DENIED');
   return {...current,snapshot,dependenciesResolved:true,execution:{...record,frozen:evidence,snapshotDigest:digest}};
  }});
  await this.db.write(guards,true);
  this.pumpAgain=true;
 }
 private async pump(){
  if(this.pumping){this.pumpAgain=true;return;}this.pumping=true;
  try{const jobs=(await this.db.all('jobs')).sort((a,b)=>a.createdAt-b.createdAt||a.index-b.index||a.id.localeCompare(b.id));
   for(const j of jobs){
    if(j.status!=='queued'||this.active.has(j.id))continue;
    if(j.dependencies?.length&&!j.dependenciesResolved){
     try{
      const snapshot=await this.dependencySnapshot(j);if(!snapshot)continue;
      if(j.execution){
       await this.releaseExecution(j,snapshot);continue;
      }
      const bound=await this.db.mutate('jobs',j.id,current=>{if(!current)throw new Error('任务已移除');return current.status==='queued'&&!current.nativeId&&!current.dependenciesResolved?{...current,snapshot,dependenciesResolved:true,updatedAt:Date.now()}:current;});
      if(!bound||bound.status!=='queued')continue;Object.assign(j,bound);
     }catch(error){await this.db.mutate('jobs',j.id,current=>{if(!current)throw new Error('任务已移除');return current.status==='queued'?{...current,status:'failed',stage:'本轮加工未完成，最终生成已停止',error:(error as Error).message,finishedAt:Date.now(),updatedAt:Date.now()}:current;});this.onChange();continue;}
    }
    if(j.kind==='quick'&&!j.reversePrompt){
     const siblings=jobs.filter(s=>s.groupId===j.groupId&&s.id!==j.id);
     if(!siblings.some(s=>s.reversePrompt)){
      const uncertain=siblings.some(s=>s.status==='interrupted'&&s.nativeReverseId&&!s.nativeId);
      const reversing=siblings.some(s=>this.active.has(s.id)&&!s.reversePrompt);
      if(uncertain||reversing){const stage=uncertain?'等待同组反推核对':'等待同组反推结果';if(j.stage!==stage){await this.db.mutate('jobs',j.id,current=>{if(!current)throw new Error('任务已移除');return current.status==='queued'?{...current,stage,updatedAt:Date.now()}:current;});this.onChange();}continue;}
      const failed=siblings.find(s=>s.status==='failed'&&s.nativeReverseId&&!s.nativeId);
      if(failed&&!j.manualReverseRetry){await this.db.mutate('jobs',j.id,current=>{if(!current)throw new Error('任务已移除');return current.status==='queued'?{...current,status:'failed',stage:'同组反推失败，等待手动重试',error:failed.error||'共享反推没有成功返回配方',finishedAt:Date.now(),updatedAt:Date.now()}:current;});this.onChange();continue;}
     }
    }
    this.track(j.id,this.execute(j));
   }
  }finally{this.pumping=false;if(this.pumpAgain){this.pumpAgain=false;void this.pump();}}
 }
 private async checkCancelled(j:Job){if(this.cancelling.has(j.id)||(await this.db.get('jobs',j.id))?.status==='cancelled')throw new Error('任务已取消');}
 private async reverseImages(j:Job):Promise<NativeImage[]>{const out:NativeImage[]=[];
  await assertCategoryMaterialSend(this.db,j.snapshot.frozenLook?j.snapshot.frozenLook.attachments.map(a=>a.asset.id):j.snapshot.sourceId?[j.snapshot.sourceId]:[]);
  if(j.snapshot.frozenLook){
   const look=j.snapshot.frozenLook,blobs=await frozenImageBlobs(this.db,look);
   for(const [i,blob] of blobs.entries()){
    await this.checkCancelled(j);
    out.push({key:await this.connection(j).upload(blob),role:look.attachments[i].role==='identity'?'identity':'source'});
   }
   return out;
  }
  const image=j.snapshot.sourceId&&await this.db.get('images',j.snapshot.sourceId);
  if(!image)throw Error('参考图已丢失');
  if(j.execution&&await sha256(new Uint8Array(await image.blob.arrayBuffer()))!==j.execution.frozen.images?.[0]?.bytesSha256)throw Error('SOURCE_STALE');
  await this.checkCancelled(j);
  return [{key:await this.connection(j).upload(image.blob),role:'source'}];
 }
 private async wait(j:Job,id:string):Promise<NativeJob>{
  while(true){
   await this.checkCancelled(j);const r=await this.connection(j).query(id);if(r.evolinkReceipt)j.evolinkReceipt=r.evolinkReceipt;
   // A query started before cancel may return afterwards. Only an actual completed
   // result can win that race; stale progress must never restore an active status.
   if(r.state==='done'){j.serviceUrl=r.serviceUrl??j.serviceUrl;j.waitingForService=false;j.waitingForTaskId=undefined;return r;}
   await this.checkCancelled(j);
   if(r.state==='cancelled')throw new CancelledJobError('任务已取消');
   if(['failed','interrupted'].includes(r.state)){
    j.serviceUrl=r.serviceUrl??j.serviceUrl;
    throw new Error(r.state==='interrupted'?'执行中断，结果待核对：'+(r.error??'请查看原任务'):(r.error||'本机任务失败'));
   }
   const waiting=r.state==='queued',stage=waiting?'服务端等待：'+r.stage:r.stage;
   const urlChanged=!!r.serviceUrl&&r.serviceUrl!==j.serviceUrl;
   const queueChanged=j.waitingForService!==waiting||j.waitingForTaskId!==r.waitingForTaskId;
   if(urlChanged||queueChanged||j.stage!==stage){
    j.serviceUrl=r.serviceUrl??j.serviceUrl;
    j.stage=stage;j.waitingForService=waiting;j.waitingForTaskId=r.waitingForTaskId;
    await this.save(j,!urlChanged&&!queueChanged);
   }
   await delay(1200);
  }
 }
 private async runReverse(j:Job){
  if(!j.snapshot.reverseMode){
   const sibling=(await this.db.all('jobs')).find(job=>job.groupId===j.groupId&&!job.snapshot.reverseMode&&job.reversePrompt);
   if(sibling){j.reversePrompt=sibling.reversePrompt;j.analysis=sibling.analysis;return;}
  }
  const prompt=reversePrompt(j.snapshot);
  if(j.execution)await validateFrozenDispatch(this.db,j,this.executionPolicy);
  const refs=await this.reverseImages(j);
  await this.checkCancelled(j);
  j.nativeReverseId=j.execution?.plannedAttemptId??uid();j.status='reversing';j.stage=j.snapshot.reverseMode?'正在分析专业参数':'正在反推图片';
  await this.save(j);await this.checkCancelled(j);
  const bridge=this.connection(j);
  if(j.snapshot.reverseMode)await bridge.submit(j.nativeReverseId,'reverse',prompt,refs,j.snapshot.ratio,undefined,j.snapshot.reverseMode);
  else{
   const ack=await bridge.submit(j.nativeReverseId,'reverse',prompt,refs,j.snapshot.ratio);
   if(j.execution){attestHandoff(j,ack,j.nativeReverseId,prompt,refs,j.execution.frozen.images??[]);await this.save(j);}
  }
  if(this.cancelling.has(j.id))await bridge.cancel(j.nativeReverseId);
  const reply=await this.wait(j,j.nativeReverseId);
  if(!j.snapshot.reverseMode&&!reply.text?.trim())throw Error('反推没有返回有效提示词');
  receiveReverse(j,reply.text);if(j.execution){if(reply.id!==j.nativeReverseId)throw Error('ATTEMPT_MISMATCH');j.execution.reverseResult={attemptId:reply.id,text:j.reversePrompt!};}await this.save(j);void this.pump();
 }
 private async execute(j:Job){
  try{
   j.status='loading';j.stage='读取参考图片';j.waitingForService=false;j.manualReverseRetry=false;await this.save(j);await this.checkCancelled(j);
   if((j.kind==='reverse'||j.kind==='quick')&&!(j.snapshot.reverseMode?j.professionalResult:j.reversePrompt))await this.runReverse(j);
   if(j.kind==='reverse'){j.status='done';j.stage='反推完成';await this.save(j);return;}
   await this.checkCancelled(j);
   // Allocate the actual web marker before measuring. An unsubmitted attempt has no persisted channel ID.
   const attemptId=j.execution?.plannedAttemptId??uid(),bridge=this.connection(j);
   const selectedRefs=snapshotReferences(j.snapshot),referenceCollections=snapshotCategoryReferences(j.snapshot);
   await assertCategoryMaterialSend(this.db,selectedRefs,false,referenceCollections);
   const measured=await prepareBudget(this.db,j.snapshot,{index:j.index,reversePrompt:j.reversePrompt,attemptId},
    bridge.prepareUpload?.bind(bridge));
   requireLocalBudget(measured.report);
   const outgoing=j.execution?await validateFrozenDispatch(this.db,j,this.executionPolicy,measured):undefined;
   const finalPrompt=measured.prompt,refs:NativeImage[]=[];
   if(j.snapshot.frozenLook&&generationEnvelope(j.snapshot.provider,finalPrompt,measured.report.orderedImages,j.snapshot.ratio)!==j.snapshot.frozenLook.channelText)throw Error('通道提交正文与冻结记录不一致，请重新预览');
   for(const image of measured.report.orderedImages){
    await this.checkCancelled(j);
    await assertCategoryMaterialSend(this.db,[image.assetId],false,selectedRefs.filter(id=>id===image.assetId).length===1?referenceCollections:undefined);
    refs.push({role:image.role,key:await this.connection(j).upload(measured.blobs[image.ordinal-1]!)});
   }
   await this.checkCancelled(j);
   j.nativeId=attemptId;j.effectivePrompt=measured.envelope;j.status='generating';j.stage=j.snapshot.operation==='edit'?'正在局部修改图片':'正在生成图片';await this.save(j);
   await this.checkCancelled(j);const ack=await this.connection(j).submit(j.nativeId,'generate',finalPrompt,refs,j.snapshot.ratio,j.snapshot.evolink);
   if(j.execution&&outgoing){attestHandoff(j,ack,j.nativeId,finalPrompt,refs,outgoing.images??[]);await this.save(j);}
   if(this.cancelling.has(j.id))await this.connection(j).cancel(j.nativeId);
   await this.finish(j,await this.wait(j,j.nativeId));
  }catch(e){await this.fail(j,e);}
 }
 private async fail(j:Job,error:unknown){await this.cancellations.get(j.id);const message=(error as Error).message;const current=await this.db.get('jobs',j.id);if(current?.status==='done'||current?.status==='failed'&&current.snapshot.reverseMode==='professional'&&current.professionalRaw!==undefined)return;if(this.cancelUncertain.has(j.id)){j.status='interrupted';j.stage='取消结果未知，请重新核对';j.error=current?.error??message;}else if(error instanceof CancelledJobError||current?.status==='cancelled'||this.cancelling.has(j.id)){j.status='cancelled';j.stage='已取消';j.error=undefined;j.waitingForService=false;}else{const uncertain=/待核对|断开|超时|中断|disconnected|port closed|exited/i.test(message);j.status=uncertain?'interrupted':'failed';j.stage=uncertain?'执行状态待核对':'执行失败';j.error=message;}await this.save(j);}
 private finish(j:Job,r:NativeJob):Promise<void>{const ongoing=this.finishing.get(j.id);if(ongoing)return ongoing;const work=this.finishInner(j,r).finally(()=>this.finishing.delete(j.id));this.finishing.set(j.id,work);return work;}
 private async recoverCompletedImage(j:Job,r:NativeJob):Promise<boolean>{
  try{await this.finish(j,r);return true;}catch(error){
   const invalid=!!(j.snapshot.preparation||j.snapshot.storyboard)&&error instanceof InvalidImageResultError;
   j.status=invalid?'failed':'interrupted';j.stage=invalid?'原任务未返回有效成片，可明确重试':'原结果回收失败，请先核对';j.error=(error as Error).message;await this.save(j);
   if(!invalid)throw error;return false;
  }
 }
 private async finishInner(j:Job,r:NativeJob){
  if(r.evolinkReceipt)j.evolinkReceipt=r.evolinkReceipt;
  const latest=await this.db.get('jobs',j.id);if(latest)j.resultIds=[...new Set([...latest.resultIds,...j.resultIds])];
  if(!r.outputs?.length)throw new InvalidImageResultError('执行结束但没有返回图片，请检查本机生图能力');
  if(j.snapshot.directorImage&&r.outputs.length!==1)throw new InvalidImageResultError('导演对话出图每次只接受一张有效图片');
  if(j.snapshot.storyboard&&r.outputs.length!==1)throw new InvalidImageResultError('每镜只接受一张独立成片，请核对原任务后重试');
  if(isFaceCandidate(j.snapshot)&&r.outputs.length!==1)throw new InvalidImageResultError('每个候选任务只接受一张独立原照，请核对结果');
  if(j.snapshot.preparation&&r.outputs.length!==1)throw new InvalidImageResultError('加工任务必须只返回一张有效图片，请核对后重试');
  if(j.status!=='done'){j.status='generating';j.stage='正在保存图片';j.progressPhase='saving';j.waitingForService=false;await this.save(j);}
  const base=j.snapshot.operation==='edit'?([j.snapshot.modifications,j.snapshot.faceEdit&&faceEditText(j.snapshot.faceEdit)].filter(Boolean).join('\n')||'按修改参考图调整'):generationScene(j.snapshot,jobScene(j.snapshot,j.reversePrompt),j.index);
  const prompt=[base,storyboardDirection(j.snapshot,true)].filter(Boolean).join('\n\n');
  for(const output of r.outputs){
   // 下载前检查已有任务输出，防止断线核对重复写入作品。
   const marker=`output-${j.id}-${output.key}`;const existing=await this.db.get('meta',marker);if(existing&&typeof existing.value==='string'&&await this.db.get('assets',existing.value)){j.resultIds=[...new Set([...j.resultIds,existing.value])];continue;}
   const blob=await this.connection(j).download(output);let asset;
   try{asset=await makeAsset(blob,j.snapshot.preparation?preparationNames[j.snapshot.preparation.kind]:j.kind==='character'?'人物三视图':j.snapshot.directorImage?'导演对话图片':j.snapshot.storyboard?j.snapshot.storyboard.brief.name+' · '+j.snapshot.storyboard.shot.purpose:`作品 ${j.index+1}`,j.kind==='character'?'portrait':'result');}catch(error){throw new InvalidImageResultError((error as Error).message);}
   const preparedKind=j.snapshot.preparation?.kind;
   if(preparedKind&&preparedKind!=='reverse')asset.collection=referenceAssetLibraries[preparedKind];
   const creation:Creation={id:uid(),assetId:asset.id,jobId:j.id,createdAt:Date.now(),parentId:j.snapshot.parentCreationId,snapshot:clone(j.snapshot),prompt,effectivePrompt:j.effectivePrompt,actualReferenceIds:snapshotReferences(j.snapshot)};asset.creationId=creation.id;
   creation.continuationPrompt=j.snapshot.operation==='edit'?j.snapshot.continuationPrompt:creationContext(creation);
   if(j.execution){if(r.id!==j.nativeId)throw Error('ATTEMPT_MISMATCH');j.execution.result={attemptId:r.id,assetId:asset.id,bytesSha256:await sha256(new Uint8Array(await asset.blob.arrayBuffer()))};}
   if(j.snapshot.directorImage){
    asset.kind='source';
    asset.directorDraftImage=true;
    delete asset.creationId;
   }
   const {blob:full,thumb,...meta}=asset;
   const ops:Parameters<Store['write']>[0]=[{table:'assets',value:meta},{table:'images',value:{id:asset.id,blob:full,thumb}},
    ...(!j.snapshot.directorImage?[{table:'creations' as const,value:creation}]:[]),{table:'meta',value:{id:marker,value:asset.id}}];
   if(j.characterTargetId){const version={id:uid(),assetId:asset.id,createdAt:Date.now(),confirmed:false};ops.push({table:'cards',id:j.characterTargetId,update:(c:CharacterCard|undefined)=>c?{...c,versions:[...c.versions,version],updatedAt:Date.now()}:undefined});}
   j.resultIds.push(asset.id);ops.push({table:'jobs',id:j.id,update:(current:Job|undefined)=>({...j,hidden:current?.hidden??j.hidden,updatedAt:Date.now()})});await this.db.write(ops);
   if(!j.snapshot.preparation&&j.kind!=='character'&&!j.snapshot.directorImage&&!j.snapshot.storyboard){
    try{this.onResultSaved(asset.id,j);}catch{/* Never let async naming affect completed result */}
   }
  }
  j.status='done';j.stage=j.snapshot.preparation?preparationNames[j.snapshot.preparation.kind]+'已保存':j.kind==='character'?'三视图已生成，请预览确认':'生成完成';j.error=undefined;await this.save(j);
 }
}
