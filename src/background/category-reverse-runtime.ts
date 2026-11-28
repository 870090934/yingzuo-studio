import {preparationPlan} from '../shared/preparation-snapshot';
import {buildCategoryInstruction,validateCategoryText} from '../shared/category-reverse-professional';
import {categoryReversePreview,projectCategoryTrace,type CategoryTraceProjection} from '../shared/category-reverse-preview';
import type {CategorySelection,CategoryBatch,CategoryAttempt,CategoryChild,CategoryDispatchRequest,CategoryTrack} from '../shared/category-reverse-host';
import type {Preferences,Template} from '../shared/types';
import {ANALYSIS_FORMAT,parseVisualResult} from '../shared/visual-analysis';
import type {Store} from './store';
import {assertCategoryMaterialSend,canViewCategoryMaterialAsset,type CategoryImageMeta} from './category-reverse-actions';
import type {ClassifiedAdapter,ClassifiedCall,ClassifiedReturn} from './category-reverse-adapter';

const prefix='categoryReverse:v1:';
const key=(kind:string,id:string)=>prefix+kind+':'+id;
const uid=()=>crypto.randomUUID();
const lifetime=5*60_000;
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
async function digest(value:string|Blob){return hex(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):await value.arrayBuffer()));}
function requireId(value:string){if(typeof value!=='string'||!value.trim()||value.length>256)throw Error('无效的操作或记录编号');}
type Grant='localPreview'|'catalogSave'|'currentReference'|'parameterAdopt'|'archiveExport';
type TracePurpose='view'|'copy'|'save-with-asset';
type TraceRights=Partial<Record<keyof CategoryTraceProjection['parts'],TracePurpose[]>>;
export interface ClassifiedOutput {
 outputId:string;outputRevision:1;childId:string;outputSetId:string;track:CategoryTrack;categoryId:string;
 sourceId:string;sourceRevision:string;sourceName:string;attemptSource:'offline-synthetic';
 grants:Grant[];grantRevision:number;attemptId:string;callId:string;trace:CategoryTraceProjection;
 observations?:ReturnType<typeof validateCategoryText>['observations'];text?:string;image?:Blob;
 recipe?:{id:string;revision:number;name:string;variables:Record<string,string>};
}
interface Frozen {
 selection:CategorySelection; sourceAuthority?:string; sourceRevision:string; sourceName:string; calls:ClassifiedCall[]; quotes:number[]; adapterId?:string;unit?:string;recipe?:ClassifiedOutput['recipe'];
}
interface Preview {scope?:string;intentId?:string;id:string;digest:string;expires:number;frozen:Frozen;retry?:{batchId:string;childId:string;callId:string;previousAttemptId:string;track:CategoryTrack}}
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
function attempt(call:ClassifiedCall,quoted:number,unit:string):CategoryAttempt{return {attemptId:uid(),callId:uid(),track:call.track,state:'queued',charged:null,quoted,unit};}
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
    .sort((a,b)=>b.updatedAt-a.updatedAt).map(j=>({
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
 async getOutput(id:string){
  const output=await this.read<ClassifiedOutput>('output',id);if(!output)return;
  const row=await this.db.get('meta','category-reverse:grant:'+id);
  const grant=row?.value as {outputId:string;outputRevision:number;sourceId:string;sourceRevision:string;grantRevision:number;scopes:Grant[];traceRights?:TraceRights;revoked?:boolean;expiresAt?:number}|undefined;
  if(!grant||grant.revoked||output.outputId!==id||grant.outputId!==id||grant.outputRevision!==output.outputRevision||grant.sourceId!==output.sourceId||
     grant.sourceRevision!==output.sourceRevision||!Number.isSafeInteger(grant.grantRevision)||!Number.isSafeInteger(output.grantRevision)||grant.grantRevision<output.grantRevision||!Array.isArray(grant.scopes)||
     !grant.scopes.includes('localPreview')||(grant.expiresAt!==undefined&&grant.expiresAt<=Date.now()))return;
  const current=await this.readableSource(output.sourceId).catch(()=>undefined);
  if(!current||current.deletedAt||await digest(current.blob)!==output.sourceRevision)return;
  const trace=structuredClone(output.trace);
  for(const segment of Object.keys(trace?.parts??{}) as (keyof TraceRights)[]){
   const entry=trace.parts[segment];if(!entry?.disclosed)continue;
   for(const purpose of ['view','copy','save-with-asset'] as const){
    if(!grant.traceRights?.[segment]?.includes(purpose))delete entry.disclosed[purpose];
   }
  }
  return {...output,trace,grantRevision:grant.grantRevision,grants:[...grant.scopes]};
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
   let available=!!this.adapter&&!checked.issues.length;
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
 private async source(frozen:Frozen){const src=await this.db.asset(frozen.selection.sourceAssetId);
  await assertCategoryMaterialSend(this.db,[frozen.selection.sourceAssetId]);
  if(!src||src.deletedAt||await digest(src.blob)!==frozen.sourceRevision)throw Error('来源图片已变更');return src.blob;}
 private async run(batchId:string,childId:string,attemptId:string){
  const {batch,frozen}=await this.record(batchId),child=batch.children.find(c=>c.childId===childId)!;
  const original=child.attempts.find(a=>a.attemptId===attemptId)!;
  const call=frozen.calls.find(c=>c.categoryId===child.categoryId&&c.track===original.track)!;
  let source:Blob;
  try{source=await this.source(frozen);}catch{await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state==='queued'){a.state='failed';a.charged=0;a.error='来源图片已变更，未派发';}});return;}
  let claimed=false;
  try{
   await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state==='queued'){a.state='running';claimed=true;}},
    [{table:'assets',id:batch.sourceAssetId,update:current=>{if(!current||current.deletedAt)throw Error('来源已撤回');}}]);
  }catch(e){
   if(!(e instanceof Error)||e.message!=='来源已撤回')throw e;
   await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state==='queued'){a.state='failed';a.charged=0;a.error=e.message;}});
   return;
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
   else if(call.categoryId==='overall'){const parsed=parseVisualResult(result.raw??'');if(!result.raw?.trim()||(!parsed&&call.instruction.includes(ANALYSIS_FORMAT)))throw Error('整体反推正文无效');output.text=parsed?.prompt??result.raw;output.recipe=frozen.recipe;}
   else {const parsed=validateCategoryText(call.categoryId,result.raw??'',{originalInstruction:call.instruction,submittedPrompt:result.submittedPrompt});output.text=parsed.text;output.observations=parsed.observations;}
  }catch(e){output=undefined;result={...result,state:'failed',error:e instanceof Error?e.message:'输出格式无效'};}
  await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state!=='running'&&a.state!=='pendingCheck')throw Error('原尝试已核对');
   a.state=result.state;a.charged=result.charged;if(result.error)a.error=result.error;else delete a.error;if(output)a.outputId=output.outputId;
  },output?[{table:'meta',value:{id:key('output',output.outputId),value:output}},{table:'meta',value:{id:'category-reverse:grant:'+output.outputId,value:{
   outputId:output.outputId,outputRevision:output.outputRevision,sourceId:output.sourceId,sourceRevision:output.sourceRevision,
   grantRevision:output.grantRevision,scopes:output.grants,
   traceRights:Object.fromEntries(Object.keys(output.trace.parts).map(segment=>[segment,['view','copy','save-with-asset']]))}}}]:[]);
 }
 private find(row:BatchRecord,childId:string,attemptId:string){const a=row.batch.children.find(c=>c.childId===childId)?.attempts.find(a=>a.attemptId===attemptId);if(!a)throw Error('尝试不存在');return a;}
 private async replay(op:string,signature:string){requireId(op);const original=await this.read<Operation>('operation',op);if(!original)return;
  if(original.signature!==signature)throw Error('操作号已绑定其他请求');return (await this.record(original.batchId)).batch;}
 private markers(p:Preview,operationId:string,batchId:string,signature:string):Parameters<Store['write']>[0]{
  return [{table:'meta',id:key('used',p.id),beforeCommit:()=>{if(!this.current(p))throw Error('预检已消费或过期');},update:current=>{if(current||!this.current(p))throw Error('预检已消费或过期');return {id:key('used',p.id),value:operationId};}},
   {table:'meta',id:key('operation',operationId),update:current=>{if(current)throw Error('操作已记录');return {id:key('operation',operationId),value:{operationId,batchId,signature}};}}];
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
 private last(child:CategoryChild|undefined,track:CategoryTrack,callId:string,attemptId:string){
  const last=child?.attempts.filter(a=>a.track===track).at(-1);
  if(!last||last.callId!==callId||last.attemptId!==attemptId||!['failed','cancelled'].includes(last.state))throw Error('该尝试无法独立重试');
 }
 async previewRetry(childId:string,previousAttemptId:string,callId:string,track:CategoryTrack){
  const batchId=await this.read<string>('child',childId);if(!batchId)throw Error('分类项不存在');
  const row=await this.record(batchId),child=row.batch.children.find(c=>c.childId===childId)!;this.last(child,track,callId,previousAttemptId);
  await this.source(row.frozen);const call=row.frozen.calls.find(c=>c.categoryId===child.categoryId&&c.track===track)!;
  const quoted=this.adapter?.quote(call);if(!this.adapter||this.adapter.id!==row.frozen.adapterId||quoted!==row.frozen.quotes[row.frozen.calls.indexOf(call)])throw Error('独立重试报价不可用');
  const id=uid(),retry={batchId,childId,callId,previousAttemptId,track};const hash=await digest(JSON.stringify([id,retry,quoted]));
  this.remember({id:hash,digest:hash,frozen:row.frozen,retry,expires:Date.now()+lifetime});
  return {previewId:hash,previewDigest:hash,canDispatch:true,issues:[],totalCost:quoted,unit:this.adapter.unit,rows:[{id:child.categoryId,mode:track,explicit:true,available:true,reason:'仅重试该轨',plannedCalls:1}]};
 }
 async retry(req:Extract<CategoryDispatchRequest,{op:'retry-one'}>){
  const {childId,previousAttemptId,callId,previewDigest,operationId}=req,signature=JSON.stringify(['retry',childId,previousAttemptId,callId,previewDigest]);
  const existing=await this.replay(operationId,signature);if(existing)return existing;
  const p=this.previews.get(previewDigest),r=p?.retry;
  if(!p||!r||r.childId!==childId||r.callId!==callId||r.previousAttemptId!==previousAttemptId||p.expires<Date.now())throw Error('重试预检已失效');
  await this.source(p.frozen);let next='';
  try{await this.change(r.batchId,row=>{const child=row.batch.children.find(c=>c.childId===childId)!;this.last(child,r.track,callId,previousAttemptId);
   const i=row.frozen.calls.findIndex(c=>c.categoryId===child.categoryId&&c.track===r.track),c=row.frozen.calls[i];
   if(!this.adapter||this.adapter.quote(c)!==row.frozen.quotes[i])throw Error('重试报价已变更');
   const a=attempt(c,row.frozen.quotes[i],this.adapter.unit);next=a.attemptId;child.attempts.push(a);
  },this.markers(p,operationId,r.batchId,signature));}catch(e){const replay=await this.replay(operationId,signature);if(replay)return replay;throw e;}
  await this.run(r.batchId,childId,next);return (await this.record(r.batchId)).batch;
 }
 async handle(req:CategoryDispatchRequest,scope?:string){
  switch(req?.op){
   case 'preview':return this.preview(req,scope,req.intentId);
   case 'invalidate-preview':requireId(req.intentId);if(scope)this.invalidate(scope,req.intentId);return {invalidated:true};
   case 'history':return this.history(req.sourceAssetId,true);
   case 'start':return this.start(req.previewId,req.previewDigest,req.operationId,scope);
   case 'list':return (await this.history(req.sourceAssetId,false)).batches;
   case 'check':{const row=await this.record(req.batchId),a=this.find(row,req.childId,req.attemptId);
    if((a.state==='running'||a.state==='pendingCheck')&&this.adapter?.id===row.frozen.adapterId&&this.adapter?.lookup){
     const reply=await this.adapter.lookup(a.attemptId);if(reply&&reply.state!=='pendingCheck'){
      try{await this.finish(row,row.batch.children.find(c=>c.childId===req.childId)!,a,reply);}
      catch(e){if((await this.record(req.batchId)).batch.children.find(c=>c.childId===req.childId)?.attempts.find(x=>x.attemptId===a.attemptId)?.outputId===undefined)throw e;}
     }
    }
    return (await this.record(req.batchId)).batch;}
   case 'cancel':await this.change(req.batchId,row=>{const a=this.find(row,req.childId,req.attemptId);if(a.state==='queued'){a.state='cancelled';a.charged=0;}else if(a.state==='running'||a.state==='pendingCheck')a.cancelRequested=true;});return (await this.record(req.batchId)).batch;
   case 'preview-retry-one':return this.previewRetry(req.childId,req.previousAttemptId,req.callId,req.track);
   case 'retry-one':return this.retry(req);
   case 'query-operation':{const record=await this.read<Operation>('operation',req.operationId);return record?{batchId:record.batchId,operationId:record.operationId}:null;}
   case 'output-read':{const record=await this.getOutput(req.outputId);if(!record||record.outputRevision!==req.outputRevision||record.sourceId!==req.sourceAssetId||!record.grants.includes('localPreview'))throw Error('该结果不可读取');
    const src=await this.db.get('assets',record.sourceId);if(!src||src.deletedAt)throw Error('来源已失效');
    if(req.purpose==='save-with-asset'&&!record.grants.includes('catalogSave'))throw Error('没有随素材保存的权限');
    let imageUrl:string|undefined;if(record.image&&(!req.purpose||req.purpose==='view')){const reader=new FileReader();imageUrl=await new Promise<string>((resolve,reject)=>{reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(record.image!);});}
    return {text:!req.purpose||req.purpose==='view'?record.text:undefined,imageUrl,outputId:record.outputId,outputRevision:record.outputRevision,categoryId:record.categoryId,sourceId:record.sourceId,sourceName:record.sourceName,recipe:record.recipe,trace:projectCategoryTrace(record.trace,record.outputId,record.outputRevision,req.purpose??'view')};}
   default:throw Error('未知分类反推操作');
  }
 }
}
