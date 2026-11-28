import {categoryIdentity,matchesCategoryIdentity} from '../shared/category-reverse-actions';
import {historicalVisualJob} from './draft';
import {digest as materialDigest} from './look-owners';
import type {CategoryOutputGrant} from './category-reverse-actions';
import {preparationPlan} from '../shared/preparation-snapshot';
import {buildCategoryInstruction,validateCategoryText} from '../shared/category-reverse-professional';
import {categoryReversePreview,projectCategoryTrace,type CategoryTraceProjection} from '../shared/category-reverse-preview';
import type {CategorySelection,CategoryBatch,CategoryAttempt,CategoryChild,CategoryDispatchRequest,CategoryRetryTarget,CategoryTrack} from '../shared/category-reverse-host';
import type {Preferences,Template} from '../shared/types';
import {ANALYSIS_FORMAT,parseVisualResult} from '../shared/visual-analysis';
import type {Store} from './store';
import {permitsBodyTrace,assertCategoryMaterialSend,canViewCategoryMaterialAsset,type CategoryImageMeta} from './category-reverse-actions';
import type {ClassifiedAdapter,ClassifiedCall,ClassifiedReturn} from './category-reverse-adapter';

const prefix='categoryReverse:v1:';
const key=(kind:string,id:string)=>prefix+kind+':'+id;
const uid=()=>crypto.randomUUID();
const lifetime=5*60_000;
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
async function digest(value:string|Blob){return hex(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):await value.arrayBuffer()));}
function requireId(value:string){if(typeof value!=='string'||!value.trim()||value.length>256)throw Error('无效的操作或记录编号');}
type Grant='localPreview'|'catalogSave'|'currentReference'|'parameterAdopt'|'archiveExport'|'modelSend';
type TracePurpose='view'|'copy'|'save-with-asset';
type TraceRights=Partial<Record<keyof CategoryTraceProjection['parts'],TracePurpose[]>>;
export interface ClassifiedOutput {
 overallVersioned?:true;
 outputId:string;outputRevision:1;childId:string;outputSetId:string;track:CategoryTrack;categoryId:string;
 sourceId:string;sourceRevision:string;sourceName:string;attemptSource:'offline-synthetic';
 grants:Grant[];grantRevision:number;attemptId:string;callId:string;trace:CategoryTraceProjection;
 observations?:ReturnType<typeof validateCategoryText>['observations'];text?:string;image?:Blob;
 recipe?:{id:string;revision:number;name:string;variables:Record<string,string>};
}
interface Frozen {
 selection:CategorySelection; sourceAuthority?:string; sourceRevision:string; sourceName:string; calls:ClassifiedCall[]; quotes:number[]; adapterId?:string;unit?:string;recipe?:ClassifiedOutput['recipe'];
}
interface Preview {scope?:string;intentId?:string;id:string;digest:string;expires:number;frozen:Frozen;retryAuthority?:string;retry?:CategoryRetryTarget}
interface BatchRecord {batch:CategoryBatch;frozen:Frozen}
interface Operation {operationId:string;batchId:string;signature:string}
type Meta={id:string;value:unknown};
type Checks=Parameters<Store['write']>[0];
function sourceMetadata(asset:CategoryImageMeta|undefined){
 return asset&&[asset.id,asset.createdAt,asset.deletedAt,asset.name,asset.categoryReverseMaterial];
}
// Read only the rows consumed by this plan. The same transaction validates them before claiming the preview.
function planReader(db:Store){
 const checks:Checks=[],authority=new Map<string,string>();
 const stale=()=>Error('来源、授权或配方已变化，请重新预检');
 const get:Store['get']=async(table,id)=>{
  const row=await db.get(table,id);
  if(table==='images'){
   const image=row as {blob:Blob}|undefined;
   const hash=image?.blob?.size?await digest(image.blob):undefined;
   checks.push({table,id,verifyContent:async current=>{
    if(!hash||!current?.blob?.size||await digest(current.blob)!==hash)throw stale();
   }});
  }else{
   const stamp=(value:unknown)=>JSON.stringify(table==='assets'?sourceMetadata(value as CategoryImageMeta|undefined):value);
   const expected=stamp(row);
   const expires=id.startsWith('category-reverse:grant:')?(row as {value?:{expiresAt?:number}}|undefined)?.value?.expiresAt:undefined;
   if(table==='meta')authority.set(id,expected);
   checks.push({table,id,update:current=>{if(stamp(current)!==expected)throw stale();},
    beforeCommit:expires===undefined?undefined:()=>{if(!(expires>Date.now()))throw stale();}});
  }
  return row;
 };
 return {get,checks,authority};
}
function validCharge(amount:unknown):amount is number{return typeof amount==='number'&&Number.isFinite(amount)&&amount>=0;}
function recordMeasurement(a:CategoryAttempt,result:ClassifiedReturn){
 if(result.state==='pendingCheck'){if(a.measurement!=='confirmed'){a.charged=null;a.measurement='pending';}return;}
 if(validCharge(result.charged)){a.charged=result.charged;a.measurement='confirmed';}
 else if(a.measurement!=='confirmed'){a.charged=null;a.measurement=result.charged===null?'pending':'missing';}
}
class AttemptFinished extends Error {}
export class CategoryOperationRejected extends Error {
 readonly code='CATEGORY_NOT_COMMITTED';
}
function attempt(call:ClassifiedCall,quoted:number,unit:string):CategoryAttempt{return {attemptId:uid(),callId:uid(),track:call.track,state:'queued',measurement:'pending',charged:null,quoted,unit};}
function part(record:ClassifiedReturn,k:'submittedPrompt'|'returnedDescription',attemptId:string){
 const value=record[k];
 return value?{attemptId,status:'available' as const,disclosed:{view:value,copy:value,'save-with-asset':value}}:
 {attemptId,status:k==='returnedDescription'?'not-returned' as const:'unverifiable' as const};
}
export class CategoryReverseHost {
 private previews=new Map<string,Preview>();
 // One high-water mark per trusted document. Cancellation may arrive before the request it cancels.
 private intents=new Map<string,{sequence:number;id?:string;expires:number}>();
 private registerIntent(scope:string,id:string,open:boolean){
  const now=Date.now(),sequence=Number(id);
  if(!Number.isSafeInteger(sequence)||String(sequence)!==id||Math.abs(now-sequence)>=lifetime)throw Error('预检意图已过期，请重新预检');
  for(const [document,intent] of this.intents)if(intent.expires<=now)this.intents.delete(document);
  const previous=this.intents.get(scope);
  if(previous&&(open?sequence<=previous.sequence:sequence<previous.sequence)){
   if(open)throw Error('选项已变化，请重新预检');
   return;
  }
  this.intents.set(scope,{sequence,id:open?id:undefined,expires:Math.max(now,sequence)+lifetime});
 }
 private async readableSource(id:string,reader:Pick<Store,'get'>=this.db){
  requireId(id);
  const [source,image]=await Promise.all([reader.get('assets',id),reader.get('images',id)]);
  if(!source||!image?.blob?.size||source.deletedAt||!await canViewCategoryMaterialAsset(reader,source))throw Error('来源不可读取');
  return {...source,blob:image.blob};
 }
 private async history(sourceAssetId:string,withJobs:boolean){
  const source=await this.readableSource(sourceAssetId);
  const sourceRevision=await digest(source.blob);
  const rows=await this.range<BatchRecord>('batch');
  const batches=rows.filter(row=>row?.batch?.sourceAssetId===sourceAssetId&&
    (!row.frozen?.sourceRevision||row.frozen.sourceRevision===sourceRevision))
    .map(row=>row.batch).sort((a,b)=>b.createdAt-a.createdAt);
  const jobs=withJobs?(await this.db.all('jobs')).filter(j=>j.kind==='reverse'&&j.status==='done'&&
    j.snapshot?.sourceId===sourceAssetId&&!j.snapshot.reverseMode&&!j.snapshot.professionalReverse)
    .sort((a,b)=>b.updatedAt-a.updatedAt).map(historicalVisualJob).map(j=>({
     jobId:j.id,sourceId:sourceAssetId,updatedAt:j.updatedAt,text:j.reversePrompt,
     recipe:j.snapshot.reverseTemplate?{name:j.snapshot.reverseTemplate.name,revision:j.snapshot.reverseTemplate.version}:undefined,
     sections:Array.isArray(j.analysis?.sections)?j.analysis.sections.filter(s=>s&&typeof s.label==='string'&&typeof s.value==='string'):[],
     variant:j.analysis?.variant
    })):[];
  const live=await this.readableSource(sourceAssetId);
  if(await digest(live.blob)!==sourceRevision)throw Error('来源已变化，请重新查看');
  return {batches,jobs};
 }
 private invalidate(scope:string,intentId:string){
  this.registerIntent(scope,intentId,false);
  for(const [key,p] of this.previews)if(p.scope===scope&&p.intentId===intentId)this.previews.delete(key);
 }
 private current(p:Preview){
  return this.previews.get(p.id)===p&&p.expires>Date.now()&&
    (!p.intentId||this.intents.get(p.scope!)?.id===p.intentId);
 }
 constructor(private db:Store,private prefs:()=>Promise<Preferences>,private adapter?:ClassifiedAdapter){}
 private async read<T>(kind:string,id:string){return (await this.db.get('meta',key(kind,id)))?.value as T|undefined;}
 private async range<T>(kind:string){
  const db=await this.db.open(),start=key(kind,'');
  return new Promise<T[]>((resolve,reject)=>{const req=db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(start,start+'\uffff'));
   req.onsuccess=()=>resolve((req.result as Meta[]).map(row=>row.value as T));req.onerror=()=>reject(req.error);});
 }
 async getOutput(id:string,checks?:Checks){
  const reader=planReader(this.db);
  const output=await this.read<ClassifiedOutput>('output',id);if(!output)return;
  const row=await reader.get('meta','category-reverse:grant:'+id);
  const grant=row?.value as CategoryOutputGrant|undefined;
  if(!grant||grant.revoked||output.outputId!==id||grant.outputId!==id||grant.outputRevision!==output.outputRevision||grant.sourceId!==output.sourceId||
     grant.sourceRevision!==output.sourceRevision||!Number.isSafeInteger(grant.grantRevision)||!Number.isSafeInteger(output.grantRevision)||grant.grantRevision<output.grantRevision||!Array.isArray(grant.scopes)||
     !grant.scopes.includes('localPreview')||(grant.expiresAt!==undefined&&grant.expiresAt<=Date.now()))return;
  const current=await this.readableSource(output.sourceId,reader).catch(()=>undefined);
  if(!current||current.deletedAt||await digest(current.blob)!==output.sourceRevision)return;
  const trace=structuredClone(output.trace);
  if(trace&&trace.attemptId!==output.attemptId)trace.parts={};
  const purposes:TracePurpose[]=['view','copy','save-with-asset'];
  const body=grant.bodyRights;
  const bodyPurposes:TracePurpose[]=[];
  if(output.track==='text'&&output.categoryId!=='overall'&&typeof output.text==='string'){
   const allowed=body===undefined?['view']:matchesCategoryIdentity(body?.identity,output)&&body.digest===await materialDigest(output.text)&&Array.isArray(body.purposes)?body.purposes:[];
   for(const purpose of purposes){
    if(!allowed.includes(purpose))continue;
    if(permitsBodyTrace(output,grant,purpose))bodyPurposes.push(purpose);
   }
  }
  if(output.categoryId==='overall'&&output.track==='text'&&output.text&&permitsBodyTrace(output,grant,'view')){
   const right=grant.overallRights?.find(r=>r.resultRevision===1);
   if(grant.overallRights===undefined&&!output.overallVersioned||
    right&&matchesCategoryIdentity(right.identity,output)&&right.recipeId===output.recipe?.id&&right.recipeRevision===output.recipe?.revision&&
    right.digest===await materialDigest(output.text)&&right.purposes.includes('view'))bodyPurposes.push('view');
  }
  if(checks){
   const batchId=await this.read<string>('child',output.childId);
   if(!batchId)throw Error('结果原尝试未记录');
   const assertBatch=(r:BatchRecord|undefined)=>{
    const child=r?.batch.children.find(c=>c.childId===output.childId);
    const attempt=child?.attempts.find(a=>a.attemptId===output.attemptId);
    if(r?.batch.sourceAssetId!==output.sourceId||r.frozen.sourceRevision!==output.sourceRevision||child?.outputSetId!==output.outputSetId||
     child.categoryId!==output.categoryId||attempt?.callId!==output.callId||attempt.track!==output.track||attempt.outputId!==id||attempt.state!=='succeeded')throw Error('结果的原调用或尝试已变化');
   };
   assertBatch(await this.read<BatchRecord>('batch',batchId));
   const rawStamp=JSON.stringify(output),imageDigest=output.image&&await digest(output.image);
   checks.push(...reader.checks,{table:'meta',id:key('child',output.childId),update:live=>{if(live?.value!==batchId)throw Error('结果集合已变化');}},
    {table:'meta',id:key('batch',batchId),update:live=>assertBatch(live?.value)},
    {table:'meta',id:key('output',id),verifyContent:async live=>{
     const record=live?.value as ClassifiedOutput|undefined;
     if(!record||JSON.stringify(record)!==rawStamp||(record.image&&await digest(record.image))!==imageDigest)throw Error('原结果已变化，请重新核对');
    }});
  }
  for(const segment of Object.keys(trace?.parts??{}) as (keyof TraceRights)[]){
   const entry=trace.parts[segment];if(!entry?.disclosed)continue;
   for(const purpose of ['view','copy','save-with-asset'] as const){
    if(!grant.traceRights?.[segment]?.includes(purpose))delete entry.disclosed[purpose];
   }
  }
  return {...output,bodyPurposes,trace,grantRevision:grant.grantRevision,grants:[...grant.scopes]};
 }
 private remember(preview:Preview){for(const [id,p] of this.previews)if(p.expires<Date.now())this.previews.delete(id);this.previews.set(preview.id,preview);}
 private async plan(selection:CategorySelection){
  if(!Array.isArray(selection.categories)||selection.categories.length>10||!['text','image','both'].includes(selection.globalMode)||
     !selection.overrides||typeof selection.overrides!=='object'||Array.isArray(selection.overrides)||typeof selection.includeOverallPrompt!=='boolean')throw Error('分类选择格式无效');
  for(const [id,mode] of Object.entries(selection.overrides))if(!selection.categories.includes(id)||!['text','image','both'].includes(mode))throw Error('覆盖项必须属于已选分类');
  const reader=planReader(this.db);
  const source=await this.readableSource(selection.sourceAssetId,reader).catch(()=>undefined);
  const recipe=selection.selectedRecipe;
  const checked=categoryReversePreview({source:source&&!source.deletedAt?source:undefined,categories:selection.categories,globalMode:selection.globalMode,overrides:selection.overrides,
   includeOverallPrompt:selection.includeOverallPrompt,recipe:recipe?{id:recipe.recipeId,version:recipe.revision,name:''}:undefined});
  if(source)try{await assertCategoryMaterialSend(reader,[source.id]);}catch{checked.issues.push('该分类素材未获本次发送授权。');}
  const prefs=await this.prefs();
  const chosen=selection.includeOverallPrompt&&recipe?await reader.get('templates',recipe.recipeId):undefined;
  const templates:Template[]=chosen?[chosen]:[];
  if(selection.includeOverallPrompt&&!templates.some(t=>t.id===recipe?.recipeId&&t.version===recipe.revision&&t.kind==='reverse'&&!t.deletedAt))checked.issues.push('反推配方已变化，请重新选择。');
  const frozen:Frozen={selection,sourceName:source?.name??'',sourceRevision:source?await digest(source.blob):'',calls:[],quotes:[],adapterId:this.adapter?.id,unit:this.adapter?.unit};
  if(reader.authority.size)frozen.sourceAuthority=await digest(JSON.stringify([...reader.authority]));
  const template=selection.includeOverallPrompt&&templates.find(t=>t.id===recipe?.recipeId&&t.version===recipe.revision);
  if(template)frozen.recipe={id:template.id,revision:template.version,name:template.name,
   variables:Object.fromEntries(template.variables.map(v=>[v.key,recipe?.variables?.[v.key]??v.defaultValue]))};
  const rows=checked.rows.map(row=>{
   const tracks:CategoryTrack[]=row.mode==='both'?['image','text']:[row.mode];
   let available=!!this.adapter?.unit?.trim()&&!checked.issues.length;
   if(!checked.issues.length)for(const track of tracks){
    const legacy=row.id==='overall'?'reverse':track==='image'&&(row.id==='white'||row.id==='sketch')?row.id:null;
    const preparation=legacy?preparationPlan({kind:'reverse',sourceId:selection.sourceAssetId,reverseTemplateId:recipe?.recipeId,variables:recipe?.variables},[legacy],false,[],templates,prefs,[]).preparations[0].snapshot.preparation:undefined;
    const call={categoryId:row.id,track,instruction:preparation?.instruction??buildCategoryInstruction(row.id,track),revision:preparation?.version??1};
    const price=this.adapter?.quote(call);
    available=available&&typeof price==='number'&&Number.isFinite(price)&&price>=0;
    frozen.calls.push(call);frozen.quotes.push(price??-1);
   }
   return {...row,available:available&&!checked.issues.length,plannedCalls:available?tracks.length:null,reason:available?'隔离合成通道':row.reason};
  });
  const canDispatch=rows.length>0&&!checked.issues.length&&rows.every(r=>r.available);
  return {frozen,rows,issues:checked.issues,canDispatch,checks:reader.checks};
 }
 async preview(selection:CategorySelection,scope?:string,intentId?:string){
  if(intentId!==undefined){
   requireId(intentId);
   if(!scope)throw Error('预检来源无效');
   this.registerIntent(scope,intentId,true);
  }
  // Store only the supported fields; message envelopes are never frozen as recipe data.
  const {sourceAssetId,categories,globalMode,overrides,includeOverallPrompt,selectedRecipe}=selection;
  const plan=await this.plan({sourceAssetId,categories,globalMode,overrides,includeOverallPrompt,selectedRecipe});
  const previewDigest=await digest(JSON.stringify(plan.frozen)),previewId=uid();
  if(intentId&&this.intents.get(scope!)?.id!==intentId)throw Error('选项已变化，请重新预检');
  if(plan.canDispatch)this.remember({scope,intentId,id:previewId,digest:previewDigest,frozen:plan.frozen,expires:Date.now()+lifetime});
  return {previewId,previewDigest,canDispatch:plan.canDispatch,issues:plan.issues,rows:plan.rows,totalCost:plan.canDispatch?plan.frozen.quotes.reduce((s,n)=>s+n,0):null,unit:plan.canDispatch?this.adapter!.unit:null};
 }
 private async record(id:string){const row=await this.read<BatchRecord>('batch',id);if(!row)throw Error('批次不存在');return row;}
 private async change(batchId:string,fn:(row:BatchRecord)=>void,extra:Parameters<Store['write']>[0]=[]){
  const id=key('batch',batchId);await this.db.write([{table:'meta',id,update:row=>{if(!row)throw Error('批次不存在');fn(row.value);return row;}},...extra]);
 }
 private async source(frozen:Frozen,send=true){
  const reader=planReader(this.db);
  const src=await this.readableSource(frozen.selection.sourceAssetId,reader);
  if(send)await assertCategoryMaterialSend(reader,[src.id]);
  if(await digest(src.blob)!==frozen.sourceRevision)throw Error('来源图片已变更');
  return {blob:src.blob,checks:reader.checks,authority:reader.authority.size?await digest(JSON.stringify([...reader.authority])):undefined};
 }
 private async run(batchId:string,childId:string,attemptId:string){
  const {batch,frozen}=await this.record(batchId),child=batch.children.find(c=>c.childId===childId)!;
  const original=child.attempts.find(a=>a.attemptId===attemptId)!;
  const call=frozen.calls.find(c=>c.categoryId===child.categoryId&&c.track===original.track)!;
  let source:Blob,claimed=false;
  try{
   const input=await this.source(frozen);source=input.blob;
   await this.change(batchId,row=>{
    const a=this.find(row,childId,attemptId);
    if(a.state==='queued'){a.state='running';claimed=true;}
   },input.checks);
  }catch{
   await this.change(batchId,row=>{
    const a=this.find(row,childId,attemptId);
    if(a.state==='queued'){a.state='failed';recordMeasurement(a,{state:'failed',charged:0});a.error='未能核验来源，未派发';}
   });return;
  }
  if(!claimed)return;
  let result:ClassifiedReturn;
  try{result=await this.adapter!.execute(call,source,child.attempts.filter(a=>a.track===original.track).length,attemptId);}
  catch{result={state:'pendingCheck',charged:null,error:'通道交接结果待核对'};}
  await this.finish({batch,frozen},child,original,result);
 }
 private async finish(record:BatchRecord,child:CategoryChild,original:CategoryAttempt,result:ClassifiedReturn){
  const {batch,frozen}=record,{batchId}=batch,{childId}=child,{attemptId}=original;
  const call=frozen.calls.find(c=>c.categoryId===child.categoryId&&c.track===original.track)!;
  let output:ClassifiedOutput|undefined;
  if(result.state==='succeeded')try{
   const outputId=uid(),access={view:call.instruction,copy:call.instruction,'save-with-asset':call.instruction};
   output={outputId,outputRevision:1,childId,outputSetId:child.outputSetId,categoryId:call.categoryId,track:call.track,sourceId:batch.sourceAssetId,sourceName:frozen.sourceName,sourceRevision:frozen.sourceRevision,attemptId,callId:original.callId,attemptSource:this.adapter!.id,
    grants:['localPreview','catalogSave','currentReference','parameterAdopt','archiveExport'],grantRevision:1,trace:{outputId,outputRevision:1,attemptId,parts:{originalInstruction:{attemptId,status:'available',disclosed:access},submittedPrompt:part(result,'submittedPrompt',attemptId),returnedDescription:part(result,'returnedDescription',attemptId)}}};
   if(call.track==='image'){
    if(!result.image?.size||!['image/png','image/jpeg','image/webp'].includes(result.image.type))throw Error('未返回可用图片');
    if(typeof createImageBitmap==='function'){const decoded=await createImageBitmap(result.image);decoded.close();}
    output.image=result.image;
   }
   else if(call.categoryId==='overall'){const parsed=parseVisualResult(result.raw??'');if(!result.raw?.trim()||(!parsed&&call.instruction.includes(ANALYSIS_FORMAT)))throw Error('整体反推正文无效');output.text=parsed?.prompt??result.raw;output.recipe=frozen.recipe;output.overallVersioned=true;}
   else {const parsed=validateCategoryText(call.categoryId,result.raw??'',{originalInstruction:call.instruction,submittedPrompt:result.submittedPrompt});output.text=parsed.text;output.observations=parsed.observations;}
  }catch(e){output=undefined;result={...result,state:'failed',error:e instanceof Error?e.message:'输出格式无效'};}
  const bodyRights=output?.track==='text'&&output.categoryId!=='overall'&&output.text?{
   identity:categoryIdentity(output),digest:await materialDigest(output.text),purposes:['view','copy','save-with-asset']
  }:undefined;
  const overallRights=output?.categoryId==='overall'&&output.recipe&&output.text?[{
   identity:categoryIdentity(output),resultRevision:1,recipeId:output.recipe.id,recipeRevision:output.recipe.revision,
   digest:await materialDigest(output.text),purposes:['view','copy','save-copy','adopt']
  }]:undefined;
  try{await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state!=='running'&&a.state!=='pendingCheck')throw new AttemptFinished();
   a.state=result.state;recordMeasurement(a,result);if(result.error)a.error=result.error;else delete a.error;if(output)a.outputId=output.outputId;
  },output?[{table:'meta',value:{id:key('output',output.outputId),value:output}},{table:'meta',value:{id:'category-reverse:grant:'+output.outputId,value:{
   outputId:output.outputId,outputRevision:output.outputRevision,sourceId:output.sourceId,sourceRevision:output.sourceRevision,
   grantRevision:output.grantRevision,scopes:output.grants,...(bodyRights?{bodyRights}:{}),...(overallRights?{overallRights}:{}),
   traceRights:Object.fromEntries(Object.keys(output.trace.parts).map(segment=>[segment,['view','copy','save-with-asset']]))}}}]:[]);}catch(error){if(!(error instanceof AttemptFinished))throw error;}
 }
 private find(row:BatchRecord,childId:string,attemptId:string){const a=row.batch.children.find(c=>c.childId===childId)?.attempts.find(a=>a.attemptId===attemptId);if(!a)throw Error('尝试不存在');return a;}
 private async replay(op:string,signature:string){requireId(op);const original=await this.read<Operation>('operation',op);if(!original)return;
  if(original.signature!==signature)throw Error('操作号已绑定其他请求');const row=await this.record(original.batchId);await this.source(row.frozen,false);return row.batch;}
 private markers(p:Preview,operationId:string,batchId:string,signature:string,retriedAttempt?:()=>string):Parameters<Store['write']>[0]{
  return [{table:'meta',id:key('used',p.id),beforeCommit:()=>{if(!this.current(p))throw Error('预检已消费或过期');},update:current=>{if(current||!this.current(p))throw Error('预检已消费或过期');return {id:key('used',p.id),value:operationId};}},
   {table:'meta',id:key('operation',operationId),update:current=>{if(current)throw Error('操作已记录');return {id:key('operation',operationId),value:{operationId,batchId,signature,...(retriedAttempt?{target:p.retry,attemptId:retriedAttempt()}: {})}};}}];
 }
 async start(id:string,hash:string,op:string,scope?:string){
  const signature=JSON.stringify(['start',id,hash]),existing=await this.replay(op,signature);if(existing)return existing;
  const p=this.previews.get(id);if(!p||p.retry||!this.current(p)||p.scope!==scope||p.digest!==hash)throw Error('预检无效，请重新预览');
  const check=await this.plan(p.frozen.selection);if(!check.canDispatch||await digest(JSON.stringify(check.frozen))!==hash)throw Error('来源、能力或报价已变更');
  const f=p.frozen,batch:CategoryBatch={batchId:uid(),sourceAssetId:f.selection.sourceAssetId,createdAt:Date.now(),children:[]};
  f.calls.forEach((call,i)=>{let child=batch.children.find(c=>c.categoryId===call.categoryId);
   if(!child){child={categoryId:call.categoryId,childId:uid(),outputSetId:uid(),attempts:[]};batch.children.push(child);}
   child.attempts.push(attempt(call,f.quotes[i],this.adapter!.unit));
  });
  try{await this.db.write([...check.checks,...this.markers(p,op,batch.batchId,signature),{table:'meta',value:{id:key('batch',batch.batchId),value:{batch,frozen:f}}},
   ...batch.children.map(c=>({table:'meta' as const,value:{id:key('child',c.childId),value:batch.batchId}}))]);}
  catch(e){const replay=await this.replay(op,signature);if(replay)return replay;throw e;}
  await Promise.all(batch.children.flatMap(c=>c.attempts.map(a=>this.run(batch.batchId,c.childId,a.attemptId))));
  return (await this.record(batch.batchId)).batch;
 }
 private retryCall(row:BatchRecord,target:CategoryRetryTarget){
  const {batchId,childId,previousAttemptId,callId,track}=target;
  for(const id of [batchId,childId,previousAttemptId,callId])requireId(id);
  if(row.batch.batchId!==batchId||!['image','text'].includes(track))throw Error('重试目标无效');
  const child=row.batch.children.find(c=>c.childId===childId);
  const last=child?.attempts.filter(a=>a.track===track).at(-1);
  if(!child||!last||last.attemptId!==previousAttemptId||last.callId!==callId||
     !['failed','cancelled'].includes(last.state))throw Error('该尝试无法独立重试');
  if(row.batch.children.flatMap(c=>c.attempts).filter(a=>a.callId===callId).length!==1)throw Error('该调用不能独立重试');
  const i=row.frozen.calls.findIndex(c=>c.categoryId===child.categoryId&&c.track===track);
  const call=row.frozen.calls[i],quoted=call&&this.adapter?.quote(call);
  if(!call||!this.adapter||this.adapter.id!==row.frozen.adapterId||!this.adapter.unit?.trim()||
     this.adapter.unit!==row.frozen.unit||!validCharge(quoted)||quoted!==row.frozen.quotes[i])throw Error('独立重试报价不可用');
  return {child,call,quoted,unit:this.adapter.unit};
 }
 private async retryInputs(row:BatchRecord,target:CategoryRetryTarget){
  const {child,call,quoted,unit}=this.retryCall(row,target);
  const overall=child.categoryId==='overall';
  const plan=await this.plan({
   sourceAssetId:row.batch.sourceAssetId,categories:overall?[]:[child.categoryId],globalMode:target.track,
   overrides:{},includeOverallPrompt:overall,selectedRecipe:overall?row.frozen.selection.selectedRecipe:null
  });
  if(!plan.canDispatch||plan.frozen.sourceRevision!==row.frozen.sourceRevision||
     JSON.stringify(plan.frozen.calls[0])!==JSON.stringify(call)||plan.frozen.quotes[0]!==quoted||
     (overall&&JSON.stringify(plan.frozen.recipe)!==JSON.stringify(row.frozen.recipe)))throw Error('原轨来源、配方或报价已变化，请重新预检');
  return {child,call,quoted,unit,checks:plan.checks,authority:plan.frozen.sourceAuthority};
 }
 async previewRetry(target:CategoryRetryTarget,scope?:string,intentId?:string){
  if(intentId){if(!scope)throw Error('预检来源无效');this.registerIntent(scope,intentId,true);}
  const {batchId,childId,previousAttemptId,callId,track}=target;
  const retry={batchId,childId,previousAttemptId,callId,track};
  const row=await this.record(batchId),input=await this.retryInputs(row,retry);
  const {child,call,quoted,unit}=input;
  const hash=await digest(JSON.stringify([uid(),retry,call,quoted,unit,input.authority]));
  if(intentId&&this.intents.get(scope!)?.id!==intentId)throw Error('重试预检已失效');
  this.remember({id:hash,digest:hash,scope,intentId,retry,frozen:row.frozen,retryAuthority:input.authority,expires:Date.now()+lifetime});
  return {previewId:hash,previewDigest:hash,canDispatch:true,issues:[],totalCost:quoted,unit,rows:[{id:child.categoryId,mode:track,explicit:true,available:true,reason:'仅重试该轨',plannedCalls:1}]};
 }
 async retry(req:Extract<CategoryDispatchRequest,{op:'retry-one'}>,scope?:string){
  const {batchId,childId,previousAttemptId,callId,track,previewDigest,operationId}=req;
  const signature=JSON.stringify(['retry',batchId,childId,previousAttemptId,callId,track,previewDigest]);
  const existing=await this.replay(operationId,signature);if(existing)return existing;
  const p=this.previews.get(previewDigest),r=p?.retry;
  if(!p||!r||!this.current(p)||p.scope!==scope||r.batchId!==batchId||r.childId!==childId||r.callId!==callId||
    r.track!==track||r.previousAttemptId!==previousAttemptId)throw Error('重试预检已失效');
  const input=await this.retryInputs(await this.record(batchId),r);
  if(input.authority!==p.retryAuthority)throw Error('来源授权已变化，请重新预检');
  let next='';
  try{await this.change(batchId,row=>{
   if(JSON.stringify(row.frozen)!==JSON.stringify(p.frozen))throw Error('原批次已变化');
   const {child,call,quoted,unit}=this.retryCall(row,r);
   const a=attempt(call,quoted,unit);next=a.attemptId;child.attempts.push(a);
  },[...input.checks,...this.markers(p,operationId,batchId,signature,()=>next)]);}
  catch(e){const replay=await this.replay(operationId,signature);if(replay)return replay;throw e;}
  await this.run(batchId,childId,next);return (await this.record(batchId)).batch;
 }
 private async submit(id:string,send:()=>Promise<CategoryBatch>){
  try{return await send();}
  catch(error){
   // Only a completed host rejection with no durable operation may clear the client's journal.
   if(!await this.read<Operation>('operation',id))throw new CategoryOperationRejected(error instanceof Error?error.message:'未能提交分类操作');
   throw error;
  }
 }
 async readBody(identity:import('../shared/category-reverse-actions').CategoryOutputIdentity,purpose:unknown){
  const checks:Checks=[];
  const output=await this.getOutput(identity?.outputId,checks);
  if(!output||output.categoryId==='overall'||output.track!=='text'||!matchesCategoryIdentity(identity,output)||
     purpose!=='copy'||!output.bodyPurposes.includes('copy'))throw Error('当前无权复制该版分类正文');
  await this.db.write(checks);
  return {text:output.text!};
 }
 async handle(req:CategoryDispatchRequest,scope?:string){
  switch(req?.op){
   case 'preview':return this.preview(req,scope,req.intentId);
   case 'invalidate-preview':requireId(req.intentId);if(scope)this.invalidate(scope,req.intentId);return {invalidated:true};
   case 'history':return this.history(req.sourceAssetId,true);
   case 'start':return this.submit(req.operationId,()=>this.start(req.previewId,req.previewDigest,req.operationId,scope));
   case 'list':return (await this.history(req.sourceAssetId,false)).batches;
   case 'check':{
    const row=await this.record(req.batchId),a=this.find(row,req.childId,req.attemptId);
    await this.source(row.frozen,false);
    const active=a.state==='running'||a.state==='pendingCheck';
    if((active||a.measurement==='pending')&&this.adapter?.id===row.frozen.adapterId&&this.adapter?.lookup){
     const reply=await this.adapter.lookup(a.attemptId);
     if(reply){
      if(active)await this.finish(row,row.batch.children.find(c=>c.childId===req.childId)!,a,reply);
      else if(reply.state===a.state&&validCharge(reply.charged))await this.change(req.batchId,current=>{
       const live=this.find(current,req.childId,req.attemptId);
       if(live.state===a.state&&live.measurement==='pending')recordMeasurement(live,reply);
      });
     }
    }
    await this.source(row.frozen,false);
    return (await this.record(req.batchId)).batch;
   }
   case 'cancel':{
    const record=await this.record(req.batchId),input=await this.source(record.frozen,false);
    await this.change(req.batchId,row=>{
     const a=this.find(row,req.childId,req.attemptId);
     if(a.state==='queued'){a.state='cancelled';recordMeasurement(a,{state:'cancelled',charged:0});}
     else if(a.state==='running'||a.state==='pendingCheck')a.cancelRequested=true;
    },input.checks);
    return (await this.record(req.batchId)).batch;
   }
   case 'preview-retry-one':return this.previewRetry(req,scope&&scope+'/retry',req.intentId);
   case 'invalidate-retry-preview':if(scope)this.invalidate(scope+'/retry',req.intentId);return {invalidated:true};
   case 'retry-one':return this.submit(req.operationId,()=>this.retry(req,scope&&scope+'/retry'));
   case 'query-operation':{const record=await this.read<Operation>('operation',req.operationId);if(!record)return null;
    const row=await this.record(record.batchId);if(req.sourceAssetId&&req.sourceAssetId!==row.batch.sourceAssetId)return null;
    try{await this.source(row.frozen,false);}catch{return null;}
    return {batchId:record.batchId,operationId:record.operationId};}
   case 'output-read':{const purpose=req.purpose??'view';
    if(!['view','copy','save-with-asset'].includes(purpose))throw Error('追溯用途无效');
    const checks:Checks=[];
    const record=await this.getOutput(req.outputId,req.identity?checks:undefined);if(!record||record.outputRevision!==req.outputRevision||record.sourceId!==req.sourceAssetId||!record.grants.includes('localPreview'))throw Error('该结果不可读取');
    const src=await this.db.get('assets',record.sourceId);if(!src||src.deletedAt)throw Error('来源已失效');
    if(req.purpose==='save-with-asset'&&!record.grants.includes('catalogSave'))throw Error('没有随素材保存的权限');
    let imageUrl:string|undefined;if(record.image&&(!req.purpose||req.purpose==='view')){const reader=new FileReader();imageUrl=await new Promise<string>((resolve,reject)=>{reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(record.image!);});}
    if(req.identity&&!matchesCategoryIdentity(req.identity,record))throw Error('所选结果已变化');
    const trace=projectCategoryTrace(record.trace,record.outputId,record.outputRevision,purpose).map(part=>{
     if(req.segment&&part.key!==req.segment||purpose==='copy'&&(!req.identity||!req.segment))return {...part,status:'restricted' as const,text:undefined};
     return part;
    });
    await this.db.write(checks);
    return {identity:categoryIdentity(record),text:!req.segment&&(!req.purpose||req.purpose==='view')&&record.bodyPurposes.includes('view')?record.text:undefined,imageUrl,outputId:record.outputId,outputRevision:record.outputRevision,categoryId:record.categoryId,sourceId:record.sourceId,sourceName:record.sourceName,recipe:record.recipe,trace};}
   default:throw Error('未知分类反推操作');
  }
 }
}
