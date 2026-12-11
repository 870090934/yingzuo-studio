import {categoryIdentity,matchesCategoryIdentity} from '../shared/category-reverse-actions';
import {categoryImageOptions,categoryItems,categoryName,categoryReferenceLibraries,readCategoryModels} from '../shared/category-reverse-config';
import {dataUrl,makeAsset} from './images';
import {categoryAssetId,categoryCatalogPrefix,categoryMaterialKey,type CategoryMaterial} from './category-reverse-actions';
import {historicalVisualJob} from './draft';
import {digest as materialDigest} from './look-owners';
import type {CategoryOutputGrant} from './category-reverse-actions';
import {categoryRecipePack,categoryRecipes,imageRecipesFor,isStructuralCategory,recipeImageRatio,sameImageAspect,selectedImageRecipeIds,type CategoryRecipeStamp,type ImageDimensions} from '../shared/category-reverse-recipes';
import {DEFAULT_PREPARATION_PROMPTS} from '../shared/preparation';
import {preparationPlan} from '../shared/preparation-snapshot';
import {buildCategoryInstruction,validateCategoryText} from '../shared/category-reverse-professional';
import {categoryReversePreview,projectCategoryTrace,type CategoryTraceProjection} from '../shared/category-reverse-preview';
import type {CategorySelection,CategoryBatch,CategoryBatchChange,CategoryAttempt,CategoryChild,CategoryDispatchRequest,CategoryRetryTarget,CategoryTrack} from '../shared/category-reverse-host';
import type {Preferences,Template} from '../shared/types';
import {ANALYSIS_FORMAT,parseVisualResult} from '../shared/visual-analysis';
import type {Store} from './store';
import {sourceFraming} from './source-framing';
import {permitsBodyTrace,assertCategoryMaterialSend,canViewCategoryMaterialAsset,type CategoryImageMeta} from './category-reverse-actions';
import type {ClassifiedAdapter,ClassifiedCall,ClassifiedReturn} from './category-reverse-adapter';

const prefix='categoryReverse:v1:';
const key=(kind:string,id:string)=>prefix+kind+':'+id;
const uid=()=>crypto.randomUUID();
const lifetime=5*60_000;
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
async function digest(value:string|Blob){return hex(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):await value.arrayBuffer()));}
async function decodeImageDimensions(blob:Blob):Promise<ImageDimensions|undefined>{
 if(typeof createImageBitmap!=='function')return;
 const bitmap=await createImageBitmap(blob);
 try{return {width:bitmap.width,height:bitmap.height};}finally{bitmap.close();}
}
function verifySourceAspect(call:ClassifiedCall,result:ImageDimensions){
 const source=call.sourceDimensions;
 if(source&&!sameImageAspect(source,result))
  throw Error(`模型返回的${categoryName(call.categoryId)??'图片'}为 ${result.width} × ${result.height}，与原图 ${source.width} × ${source.height} 的比例不同，结果未入库。`);
}
function requireId(value:string){if(typeof value!=='string'||!value.trim()||value.length>256)throw Error('无效的操作或记录编号');}
type Grant='localPreview'|'catalogSave'|'currentReference'|'parameterAdopt'|'archiveExport'|'modelSend';
type TracePurpose='view'|'copy'|'save-with-asset';
type TraceRights=Partial<Record<keyof CategoryTraceProjection['parts'],TracePurpose[]>>;
export interface ClassifiedOutput {
 overallVersioned?:true;
 outputId:string;outputRevision:1;createdAt?:number;childId:string;outputSetId:string;track:CategoryTrack;categoryId:string;
 sourceId:string;sourceRevision:string;sourceName:string;attemptSource:ClassifiedAdapter['id'];
 grants:Grant[];grantRevision:number;attemptId:string;callId:string;trace:CategoryTraceProjection;
 observations?:ReturnType<typeof validateCategoryText>['observations'];text?:string;image?:Blob;
 recipe?:{id:string;revision:number;name:string;variables:Record<string,string>};
 preset?:CategoryRecipeStamp;
}
interface Frozen {
 selection:CategorySelection; sourceAuthority?:string; sourceRevision:string; sourceName:string; calls:ClassifiedCall[]; quotes:(number|null)[]; adapterId?:string;unit?:string;recipe?:ClassifiedOutput['recipe'];
}
interface Preview {scope?:string;intentId?:string;id:string;digest:string;expires:number;frozen:Frozen;retryAuthority?:string;retry?:CategoryRetryTarget}
interface BatchRecord {batch:CategoryBatch;frozen:Frozen}
interface Operation {operationId:string;batchId:string;signature:string}
type Meta={id:string;value:unknown};
type Checks=Parameters<Store['write']>[0];
function sourceMetadata(asset:CategoryImageMeta|undefined){
 return asset&&[asset.id,asset.createdAt,asset.deletedAt,asset.name,asset.width,asset.height,asset.categoryReverseMaterial];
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
function attempt(call:ClassifiedCall,quoted:number|null,unit:string):CategoryAttempt{return {attemptId:uid(),callId:uid(),track:call.track,state:'queued',measurement:'pending',charged:null,quoted,unit,...(call.preset?{preset:call.preset}:{})};}
function readRecipePrompt(raw:unknown,instruction:string){
 if(typeof raw!=='string'||!raw.trim()||raw.length>12000)throw Error('分类反推未返回有效的提示词正文');
 const text=raw.trim();
 if(text===instruction.trim())throw Error('返回描述重复了执行指令');
 if(text.startsWith('{')||text.startsWith('```'))throw Error('分支要求模型返回纯提示词正文');
 return text;
}
function part(record:ClassifiedReturn,k:'submittedPrompt'|'returnedDescription',attemptId:string){
 const value=record[k];
 return value?{attemptId,status:'available' as const,disclosed:{view:value,copy:value,'save-with-asset':value}}:
 {attemptId,status:k==='returnedDescription'?'not-returned' as const:'unverifiable' as const};
}
export class CategoryReverseHost {
 private previews=new Map<string,Preview>();
 private submissions=new Map<string,number>();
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
 private async batchForSource(sourceAssetId:string,batchId:string){
  requireId(batchId);
  const row=await this.record(batchId);
  if(row.batch.sourceAssetId!==sourceAssetId)throw Error('批次不属于此来源');
  const source=await this.readableSource(sourceAssetId);
  if(row.frozen?.sourceRevision&&await digest(source.blob)!==row.frozen.sourceRevision)
   throw Error('来源已变化，请重新查看');
  return row.batch;
 }
 private async recentSources():Promise<import('../shared/category-reverse-host').RecentReverseSource[]>{
  const [batches,jobs]=await Promise.all([this.range<BatchRecord>('batch'),this.db.all('jobs')]);
  const times=new Map<string,number>();
  const remember=(id:string|undefined,usedAt:number)=>{
   if(id&&Number.isFinite(usedAt)&&usedAt>(times.get(id)??0))times.set(id,usedAt);
  };
  for(const {batch} of batches){
   if(batch?.children.some(child=>child.attempts.some(attempt=>attempt.state!=='queued'&&
    !(attempt.state==='cancelled'&&attempt.charged===0))))
    remember(batch.sourceAssetId,batch.createdAt);
  }
  for(const job of jobs){
   if(job.kind==='reverse'&&(job.status==='done'||job.nativeReverseId)||
      job.kind==='quick'&&job.nativeReverseId)
    remember(job.snapshot?.sourceId,job.finishedAt??job.updatedAt);
  }
  const ordered=[...times].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const visible:import('../shared/category-reverse-host').RecentReverseSource[]=[];
  for(let offset=0;offset<ordered.length&&visible.length<48;offset+=12){
   const verified=await Promise.all(ordered.slice(offset,offset+12).map(async([id,usedAt])=>{
    const asset=await this.db.get('assets',id);
    if(!asset||asset.deletedAt||!await canViewCategoryMaterialAsset(this.db,asset))return;
    return {id,usedAt};
   }));
   visible.push(...verified.filter(row=>row!==undefined));
  }
  return visible.slice(0,48);
 }
 async relatedOverall(sourceId:string):Promise<import('../shared/asset-relations').AssetRelation[]>{
  const batches=(await this.range<BatchRecord>('batch')).filter(row=>row?.batch?.sourceAssetId===sourceId)
   .map(row=>row.batch);
  const rows:import('../shared/asset-relations').AssetRelation[]=[];
  for(const batch of batches)for(const child of batch.children??[]){
   if(child.categoryId!=='overall')continue;
   for(const attempt of child.attempts??[]){
    if(attempt.state!=='succeeded'||!attempt.outputId)continue;
    const output=await this.getOutput(attempt.outputId);
    if(!output?.overallVersioned||output.sourceId!==sourceId||!output.grants.includes('localPreview'))continue;
    rows.push({
     related:{kind:'categoryText',id:output.outputId,title:'整体反推提示词',sourceId,revision:output.outputRevision},
     direction:'output',relation:'classification',purpose:'提取整图提示词',evidence:'recorded',
     occurredAt:output.createdAt??batch.createdAt,
     task:{kind:'category',id:batch.batchId,sourceId,view:'overall',title:'分类反推 · 整体提示词'},
    });
   }
  }
  return rows;
 }
 private invalidate(scope:string,intentId:string){
  this.registerIntent(scope,intentId,false);
  for(const [key,p] of this.previews)if(p.scope===scope&&p.intentId===intentId)this.previews.delete(key);
 }
 private current(p:Preview){
  return this.previews.get(p.id)===p&&p.expires>Date.now()&&
    (!p.intentId||this.intents.get(p.scope!)?.id===p.intentId);
 }
 constructor(private db:Store,private prefs:()=>Promise<Preferences>,private adapter?:ClassifiedAdapter,
  private onAssetsChanged?:()=>Promise<void>,private prepareAsset=makeAsset,private onBatchChanged?:(event:CategoryBatchChange)=>void){}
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
  if(checks){
   const batchId=await this.read<string>('child',output.childId);
   if(!batchId)throw Error('结果原尝试未记录');
   const assertBatch=(r:BatchRecord|undefined)=>{
    const child=r?.batch.children.find(c=>c.childId===output.childId);
    const attempt=child?.attempts.find(a=>a.attemptId===output.attemptId);
    if(r?.batch.sourceAssetId!==output.sourceId||r.frozen.sourceRevision!==output.sourceRevision||output.overallVersioned&&JSON.stringify(output.recipe)!==JSON.stringify(r.frozen.recipe)||child?.outputSetId!==output.outputSetId||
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
  return {...output,bodyPurposes,trace,grantRevision:grant.grantRevision,grants:[...grant.scopes],previewExpiresAt:grant.expiresAt};
 }
 private async outputThumbnail(record:ClassifiedOutput){
  if(!record.image)return;
  if(record.attemptSource==='native-production'){
   const id=await categoryAssetId(record.outputId,record.outputRevision);
   const asset=await this.db.get('assets',id) as CategoryImageMeta|undefined;
   if(asset&&!asset.deletedAt&&asset.categoryReverseMaterial?.key===categoryMaterialKey(record.outputId,record.outputRevision)){
    const stored=await this.db.get('images',id);
    if(stored?.thumb?.size)return stored.thumb;
   }
  }
  return (await this.prepareAsset(record.image,record.sourceName)).thumb;
 }
 private remember(preview:Preview){for(const [id,p] of this.previews)if(p.expires<Date.now())this.previews.delete(id);this.previews.set(preview.id,preview);}
 private async plan(selection:CategorySelection,legacySourceRatio=false){
  if(!Array.isArray(selection.categories)||selection.categories.length>categoryItems.length||!['text','image','both'].includes(selection.globalMode)||
     !selection.overrides||typeof selection.overrides!=='object'||Array.isArray(selection.overrides)||typeof selection.includeOverallPrompt!=='boolean')throw Error('分类选择格式无效');
  for(const [id,mode] of Object.entries(selection.overrides))if(!selection.categories.includes(id)||!['text','image','both'].includes(mode))throw Error('覆盖项必须属于已选分类');
  const packed=selection.recipePack===categoryRecipePack;
  if(selection.recipePack!==undefined&&!packed||selection.includeElementBreakdown!==undefined&&typeof selection.includeElementBreakdown!=='boolean'||
     selection.allowAutoAspect!==undefined&&typeof selection.allowAutoAspect!=='boolean')throw Error('分类配方包或选项无效');
  if(selection.imageRecipeIds!==undefined){
   if(!packed||!selection.imageRecipeIds||typeof selection.imageRecipeIds!=='object'||Array.isArray(selection.imageRecipeIds))throw Error('图片分支选择无效');
   const branches:Record<string,string[]>={};
   for(const [id,ids] of Object.entries(selection.imageRecipeIds)){
    const allowed=imageRecipesFor(id);
    if(!selection.categories.includes(id)||!allowed.length)throw Error('图片分支须属于已选分类，请重新勾选「'+(categoryName(id)??id)+'」。');
    if(!Array.isArray(ids)||!ids.every(value=>allowed.some(recipe=>recipe.id===value)))
     throw Error('「'+(categoryName(id)??id)+'」有不可用的图片分支。图片分支须属于已选分类，请重载扩展后重新选择。');
    branches[id]=selectedImageRecipeIds(id,selection.imageRecipeIds);
   }
   selection={...selection,imageRecipeIds:branches};
  }
  const reader=planReader(this.db);
  const source=await this.readableSource(selection.sourceAssetId,reader).catch(()=>undefined);
  const recipe=selection.selectedRecipe;
  const checked=categoryReversePreview({source:source&&!source.deletedAt?source:undefined,categories:selection.categories,globalMode:selection.globalMode,overrides:selection.overrides,
   includeOverallPrompt:selection.includeOverallPrompt,includeElementBreakdown:selection.includeElementBreakdown,recipe:recipe?{id:recipe.recipeId,version:recipe.revision,name:''}:undefined});
  if(source)try{await assertCategoryMaterialSend(reader,[source.id]);}catch{checked.issues.push('该分类素材未获本次发送授权。');}
  const production=this.adapter?.id==='native-production';
  const outputRows=checked.rows.map(row=>(production||packed)&&isStructuralCategory(row.id)?{...row,mode:'image' as const}:row);
  const adaptsSource=(category:string)=>category==='depth'||packed&&!legacySourceRatio;
  const needsSourceFrame=outputRows.some(row=>row.mode!=='text'&&adaptsSource(row.id)&&
   imageRecipesFor(row.id).some(recipe=>recipe.aspect==='source'&&selectedImageRecipeIds(row.id,selection.imageRecipeIds).includes(recipe.id)));
  let sourceFrame:ImageDimensions|undefined;
  if(source&&needsSourceFrame&&!checked.issues.length){
   try{
    const dimensions=await decodeImageDimensions(source.blob)??{width:source.width,height:source.height};
    if(!Number.isSafeInteger(dimensions.width)||!Number.isSafeInteger(dimensions.height)||dimensions.width<1||dimensions.height<1)throw Error();
    sourceFrame=dimensions;
   }
   catch{checked.issues.push('无法读取原图尺寸，请重新选择可用来源。');}
  }
  const prefs=await this.prefs();
  const chosen=selection.includeOverallPrompt&&recipe?await reader.get('templates',recipe.recipeId):undefined;
  const templates:Template[]=chosen?[chosen]:[];
  if(selection.includeOverallPrompt&&!templates.some(t=>t.id===recipe?.recipeId&&t.version===recipe.revision&&t.kind==='reverse'&&!t.deletedAt))checked.issues.push('反推配方已变化，请重新选择。');
  const frozen:Frozen={selection,sourceName:source?.name??'',sourceRevision:source?await digest(source.blob):'',calls:[],quotes:[],adapterId:this.adapter?.id,unit:this.adapter?.unit};
  if(reader.authority.size)frozen.sourceAuthority=await digest(JSON.stringify([...reader.authority]));
  const template=selection.includeOverallPrompt&&templates.find(t=>t.id===recipe?.recipeId&&t.version===recipe.revision);
  if(template)frozen.recipe={id:template.id,revision:template.version,name:template.name,
   variables:Object.fromEntries(template.variables.map(v=>[v.key,recipe?.variables?.[v.key]??v.defaultValue]))};
  const models=production?readCategoryModels(selection.models):undefined;
  const rows=outputRows.map(row=>{
   const depth=row.id==='depth';
   const tracks:CategoryTrack[]=row.mode==='both'?['image','text']:[row.mode];
   let available=!!this.adapter?.unit?.trim()&&!checked.issues.length;
   let plannedCalls=0;
   if(!checked.issues.length)for(const track of tracks){
    const structural=isStructuralCategory(row.id);
    const legacy=row.id==='overall'?'reverse':row.id==='decompose'?'decompose':
     track==='image'&&(row.id==='white'||row.id==='sketch')?row.id:null;
    const preparation=legacy?preparationPlan({kind:'reverse',sourceId:selection.sourceAssetId,reverseTemplateId:recipe?.recipeId,variables:recipe?.variables},[legacy],false,[],templates,prefs,[]).preparations[0].snapshot.preparation:undefined;
    const prepStage=row.id==='decompose'||row.id==='white'||row.id==='sketch'?row.id:undefined;
    const options=models&&track==='image'?categoryImageOptions(models.image,prefs.evolink,prefs.functionDefaults?.images,prepStage):undefined;
    const route=models?{provider:(track==='image'?!!options:models.text==='gemini-4-neon')?'evolink' as const:'codex' as const,
     ...(options?{options}:{})}:undefined;
    const packRecipes=(packed||depth)&&row.id!=='overall'&&row.id!=='decompose'?
     categoryRecipes.filter(item=>item.category===row.id&&item.output===track&&
      (track==='text'||selectedImageRecipeIds(row.id,selection.imageRecipeIds).includes(item.id))):[undefined];
    if(!packRecipes.length){checked.issues.push('请选择至少一个图片分支：'+(categoryName(row.id)??row.id));available=false;continue;}
    for(const [index,preset] of packRecipes.entries()){
     const override=preset&&prefs.categoryRecipeOverrides?.[preset.id];
     const processingKind=row.id==='white'||row.id==='sketch'?row.id:undefined;
     const hasCustomPreparation=processingKind&&prefs.preparationPrompts?.[processingKind]&&prefs.preparationPrompts[processingKind]!==DEFAULT_PREPARATION_PROMPTS[processingKind];
     const legacyBody=prefs.categoryReversePrompts?.[row.id]?.[track];
     const customDefault=preset?.default&&!override&&(hasCustomPreparation?preparation?.instruction:legacyBody);
     const body=preset?(override?.text??customDefault)||preset.instruction:undefined;
     const plainPrompt=preset&&track==='text'&&!customDefault;
     const instruction=preset&&(track==='image'||plainPrompt)?body!:(!preset||customDefault&&structural)&&preparation?preparation.instruction:
      buildCategoryInstruction(row.id,track,undefined,body??legacyBody);
     const sourceDimensions=track==='image'&&preset?.aspect==='source'&&adaptsSource(row.id)?sourceFrame:undefined;
     const ratio=row.id==='decompose'?'3:4':sourceDimensions?sourceFraming(sourceDimensions).ratio:
      preset&&track==='image'&&source?recipeImageRatio(preset.aspect,source.width,source.height)??(selection.allowAutoAspect?'auto':undefined):undefined;
     if(preset?.aspect==='source'&&!ratio){
      checked.issues.push('「'+preset.name+'」的原任务画幅不可用，请重新选择配方输出。');
      available=false;continue;
     }
     const stamp=preset?{id:preset.id,name:preset.name,usage:preset.usage,
      version:override?'R1.0 · 自定义 v'+override.revision:customDefault?'原有自定义正文':'R1.0'}:undefined;
     const call:ClassifiedCall={categoryId:row.id,track,instruction,revision:preparation&&!preset?preparation.version:override?.revision??1,
      ...(sourceDimensions?{sourceDimensions}:{}),
      ...(index>0&&preset?{branchId:preset.id}:{}),...(stamp?{preset:stamp}:{}),...(ratio?{ratio}:{}),...(plainPrompt?{response:'prompt' as const}:{}),...(route?{route}:{})};
     const price=this.adapter?.quote(call);
     available=available&&(production&&!!route||validCharge(price));
     frozen.calls.push(call);frozen.quotes.push(price??null);
     plannedCalls++;
    }
   }
   return {...row,available:available&&!checked.issues.length,plannedCalls:available?plannedCalls:null,reason:available?(production?'已绑定所选模型':'隔离合成通道'):row.reason};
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
  const {sourceAssetId,categories,globalMode,overrides,includeOverallPrompt,includeElementBreakdown,recipePack,imageRecipeIds,allowAutoAspect,selectedRecipe,models}=selection;
  const plan=await this.plan({sourceAssetId,categories,globalMode,overrides,includeOverallPrompt,includeElementBreakdown,recipePack,imageRecipeIds,allowAutoAspect,selectedRecipe,
   ...(models?{models:readCategoryModels(models)}:{})});
  const previewDigest=await digest(JSON.stringify(plan.frozen)),previewId=uid();
  if(intentId&&this.intents.get(scope!)?.id!==intentId)throw Error('选项已变化，请重新预检');
  if(plan.canDispatch)this.remember({scope,intentId,id:previewId,digest:previewDigest,frozen:plan.frozen,expires:Date.now()+lifetime});
  const codexOnly=plan.canDispatch&&plan.frozen.calls.length>0&&plan.frozen.calls.every(call=>call.route?.provider==='codex');
  return {previewId,previewDigest,canDispatch:plan.canDispatch,issues:plan.issues,rows:plan.rows,totalCost:plan.canDispatch&&plan.frozen.quotes.every(validCharge)?plan.frozen.quotes.reduce<number>((s,n)=>s+(n??0),0):null,unit:plan.canDispatch?this.adapter!.unit:null,
   ...(codexOnly?{codexOnly:true as const}:{})};
 }
 private async record(id:string){const row=await this.read<BatchRecord>('batch',id);if(!row)throw Error('批次不存在');return row;}
 private async change(batchId:string,fn:(row:BatchRecord)=>void,extra:Parameters<Store['write']>[0]=[]){
  let sourceAssetId='';
  const id=key('batch',batchId);
  await this.db.write([{table:'meta',id,update:row=>{
   if(!row)throw Error('批次不存在');
   const record=row.value as BatchRecord;
   fn(record);
   sourceAssetId=record.batch.sourceAssetId;
   record.batch.revision=(record.batch.revision??0)+1;
   return row;
  }},...extra]);
  this.onBatchChanged?.({sourceAssetId,batchId});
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
  const call=frozen.calls.find(c=>c.categoryId===child.categoryId&&c.branchId===child.branchId&&c.track===original.track)!;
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
  const call=frozen.calls.find(c=>c.categoryId===child.categoryId&&c.branchId===child.branchId&&c.track===original.track)!;
  let output:ClassifiedOutput|undefined;
  if(result.state==='succeeded')try{
   const outputId=uid(),access={view:call.instruction,copy:call.instruction,'save-with-asset':call.instruction};
   output={outputId,outputRevision:1,createdAt:Date.now(),childId,outputSetId:child.outputSetId,categoryId:call.categoryId,track:call.track,sourceId:batch.sourceAssetId,sourceName:frozen.sourceName,sourceRevision:frozen.sourceRevision,attemptId,callId:original.callId,attemptSource:this.adapter!.id,
    ...(call.preset?{preset:call.preset}:{}),
    grants:call.preset?.usage==='analysis_only'?['localPreview','catalogSave','archiveExport']:['localPreview','catalogSave','currentReference','parameterAdopt','archiveExport'],grantRevision:1,trace:{outputId,outputRevision:1,attemptId,parts:{originalInstruction:{attemptId,status:'available',disclosed:access},submittedPrompt:part(result,'submittedPrompt',attemptId),returnedDescription:part(result,'returnedDescription',attemptId)}}};
   if(call.track==='image'){
    if(!result.image?.size||!['image/png','image/jpeg','image/webp'].includes(result.image.type))throw Error('未返回可用图片');
    const dimensions=await decodeImageDimensions(result.image);
    if(dimensions)verifySourceAspect(call,dimensions);
    output.image=result.image;
   }
   else if(call.categoryId==='overall'){const parsed=parseVisualResult(result.raw??'');if(!result.raw?.trim()||(!parsed&&call.instruction.includes(ANALYSIS_FORMAT)))throw Error('整体反推正文无效');output.text=parsed?.prompt??result.raw;output.recipe=frozen.recipe;output.overallVersioned=true;}
   else if(call.response==='prompt')output.text=readRecipePrompt(result.raw,call.instruction);
   else {const parsed=validateCategoryText(call.categoryId,result.raw??'',{originalInstruction:call.instruction,submittedPrompt:result.submittedPrompt});output.text=parsed.text;output.observations=parsed.observations;}
  }catch(e){output=undefined;result={...result,state:'failed',error:e instanceof Error?e.message:'输出格式无效'};}
  const bodyRights=output?.track==='text'&&output.categoryId!=='overall'&&output.text?{
   identity:categoryIdentity(output),digest:await materialDigest(output.text),purposes:['view','copy','save-with-asset']
  }:undefined;
  const overallRights=output?.categoryId==='overall'&&output.recipe&&output.text?[{
   identity:categoryIdentity(output),resultRevision:1,recipeId:output.recipe.id,recipeRevision:output.recipe.revision,
   digest:await materialDigest(output.text),purposes:['view','copy','save-copy','adopt']
  }]:undefined;
  const autoArchive:Checks=[];
  if(output&&output.categoryId!=='overall'&&output.attemptSource==='native-production'){
   const {outputId,outputRevision,outputSetId,track,categoryId,sourceId,sourceRevision,callId,attemptId,grantRevision}=output;
   const materialKey=categoryMaterialKey(outputId,outputRevision);
   try{
    const source=await this.source(frozen,false);
    autoArchive.push(...source.checks);
    const material:CategoryMaterial={...(output.preset?{preset:output.preset}:{}),outputId,outputRevision,outputSetId,track,categoryId,sourceId,sourceRevision,callId,attemptId,
     digest:output.image?await digest(output.image):await materialDigest(output.text),listed:true,revision:1,grantRevision,createdAt:output.createdAt};
    const trace=Object.fromEntries(Object.entries(output.trace.parts).flatMap(([segment,part])=>{
     const text=part?.disclosed?.['save-with-asset'];
     return text&&text.length<=48000?[[segment,text]]:[];
    }));
    if(Object.keys(trace).length){material.trace=trace;material.traceDigest=await materialDigest(trace);}
    if(output.image){
     const collection=categoryReferenceLibraries[categoryId];
     const id=await categoryAssetId(outputId,outputRevision);
     const {blob,thumb,...asset}=await this.prepareAsset(output.image,frozen.sourceName+' · '+(call.preset?.name??collection));
     verifySourceAspect(call,asset);
     material.assetId=id;
     autoArchive.push({table:'assets',value:{...asset,id,collection,categoryReverseMaterial:{key:materialKey,referenceOnly:false}}},
      {table:'images',value:{id,blob,thumb}});
    }else if(output.text)material.originalText=output.text;
    autoArchive.push({table:'meta',value:{id:materialKey,value:material}});
   }catch(error){
    autoArchive.length=0;
    result={...result,state:'failed',error:error instanceof Error?error.message:'输出归库失败'};
    output=undefined;
   }
  }
  try{await this.change(batchId,row=>{const a=this.find(row,childId,attemptId);if(a.state!=='running'&&a.state!=='pendingCheck')throw new AttemptFinished();
   a.state=result.state;recordMeasurement(a,result);if(result.error)a.error=result.error;else delete a.error;if(output)a.outputId=output.outputId;
  },output?[...autoArchive,{table:'meta',value:{id:key('output',output.outputId),value:output}},{table:'meta',value:{id:'category-reverse:grant:'+output.outputId,value:{
   outputId:output.outputId,outputRevision:output.outputRevision,sourceId:output.sourceId,sourceRevision:output.sourceRevision,
   grantRevision:output.grantRevision,scopes:output.grants,...(bodyRights?{bodyRights}:{}),...(overallRights?{overallRights}:{}),
   traceRights:Object.fromEntries(Object.keys(output.trace.parts).map(segment=>[segment,['view','copy','save-with-asset']]))}}}]:[]);}catch(error){if(!(error instanceof AttemptFinished))throw error;return;}
  if(autoArchive.length)await this.onAssetsChanged?.().catch(()=>{});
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
  const f=p.frozen,batch:CategoryBatch={batchId:uid(),sourceAssetId:f.selection.sourceAssetId,createdAt:Date.now(),children:[],revision:1};
  f.calls.forEach((call,i)=>{let child=batch.children.find(c=>c.categoryId===call.categoryId&&c.branchId===call.branchId);
   if(!child){child={categoryId:call.categoryId,...(call.branchId?{branchId:call.branchId}:{}),childId:uid(),outputSetId:uid(),attempts:[]};batch.children.push(child);}
   child.attempts.push(attempt(call,f.quotes[i],this.adapter!.unit));
  });
  try{await this.db.write([...check.checks,...this.markers(p,op,batch.batchId,signature),{table:'meta',value:{id:key('batch',batch.batchId),value:{batch,frozen:f}}},
   ...batch.children.map(c=>({table:'meta' as const,value:{id:key('child',c.childId),value:batch.batchId}}))]);}
  catch(e){const replay=await this.replay(op,signature);if(replay)return replay;throw e;}
  this.onBatchChanged?.({batchId:batch.batchId,sourceAssetId:batch.sourceAssetId,created:true});
  const execution=Promise.all(batch.children.flatMap(c=>c.attempts.map(a=>this.run(batch.batchId,c.childId,a.attemptId))));
  if(this.adapter?.id==='native-production'){void execution.catch(()=>{});return batch;}
  await execution;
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
  const i=row.frozen.calls.findIndex(c=>c.categoryId===child.categoryId&&c.branchId===child.branchId&&c.track===track);
  const call=row.frozen.calls[i],quoted=call&&this.adapter?.quote(call);
  if(!call||!this.adapter||this.adapter.id!==row.frozen.adapterId||!this.adapter.unit?.trim()||
     this.adapter.unit!==row.frozen.unit||(!validCharge(quoted)&&this.adapter.id!=='native-production')||quoted!==row.frozen.quotes[i])throw Error('独立重试报价不可用');
  return {child,call,quoted:quoted??null,unit:this.adapter.unit};
 }
 private async retryInputs(row:BatchRecord,target:CategoryRetryTarget){
  const {child,call,quoted,unit}=this.retryCall(row,target);
  const overall=child.categoryId==='overall',elementBreakdown=child.categoryId==='decompose';
  const plan=await this.plan({
   sourceAssetId:row.batch.sourceAssetId,categories:overall||elementBreakdown?[]:[child.categoryId],globalMode:target.track,
   overrides:{},includeOverallPrompt:overall,includeElementBreakdown:elementBreakdown,
   recipePack:row.frozen.selection.recipePack,allowAutoAspect:row.frozen.selection.allowAutoAspect,
   imageRecipeIds:call.preset&&target.track==='image'?{[child.categoryId]:[call.preset.id]}:undefined,
   selectedRecipe:overall?row.frozen.selection.selectedRecipe:null,models:row.frozen.selection.models
  },!call.sourceDimensions);
  const {branchId:_,...binding}=call;
  if(!plan.canDispatch||plan.frozen.sourceRevision!==row.frozen.sourceRevision||
     JSON.stringify(plan.frozen.calls[0])!==JSON.stringify(binding)||plan.frozen.quotes[0]!==quoted||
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
  const execution=this.run(batchId,childId,next);
  if(this.adapter?.id==='native-production')void execution.catch(()=>{});else await execution;
  return (await this.record(batchId)).batch;
 }
 private async submit(id:string,send:()=>Promise<CategoryBatch>){
  requireId(id);
  this.submissions.set(id,(this.submissions.get(id)??0)+1);
  try{return await send();}
  catch(error){
   // Only a completed host rejection with no durable operation may clear the client's journal.
   if(!await this.read<Operation>('operation',id))throw new CategoryOperationRejected(error instanceof Error?error.message:'未能提交分类操作');
   throw error;
  }finally{
   const remaining=this.submissions.get(id)!-1;
   if(remaining)this.submissions.set(id,remaining);
   else this.submissions.delete(id);
  }
 }
 private async reconcileDispatch(operationId:string,sourceAssetId:string):Promise<import('../shared/category-reverse-host').CategoryDispatchReconciliation>{
  requireId(operationId);
  requireId(sourceAssetId);
  if(this.submissions.has(operationId))return {state:'dispatching'};
  const record=await this.read<Operation>('operation',operationId);
  if(this.submissions.has(operationId))return {state:'dispatching'};
  // Native dispatch starts only after the operation and batch are durably written together.
  if(!record)return {state:'not-committed'};
  const row=await this.record(record.batchId);
  if(row.batch.sourceAssetId!==sourceAssetId)return {state:'unavailable'};
  try{await this.source(row.frozen,false);}catch{return {state:'unavailable'};}
  return {state:'committed',batch:row.batch};
 }
 async readBody(identity:import('../shared/category-reverse-actions').CategoryOutputIdentity,purpose:unknown){
  const checks:Checks=[];
  const output=await this.getOutput(identity?.outputId,checks);
  if(!output||output.categoryId==='overall'||output.track!=='text'||!matchesCategoryIdentity(identity,output)||
     purpose!=='copy'||!output.bodyPurposes.includes('copy'))throw Error('当前无权复制该版分类正文');
  await this.db.write(checks);
  return {text:output.text!};
 }
 async readTextLibrary(categoryId:string){
  if(!Object.hasOwn(categoryReferenceLibraries,categoryId))throw Error('分类编号不在登记库内');
  const db=await this.db.open();
  const rows=await new Promise<Meta[]>((resolve,reject)=>{
   const req=db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(categoryCatalogPrefix,categoryCatalogPrefix+'\uffff'));
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
  });
  const materials=rows.map(row=>row.value as CategoryMaterial).filter(row=>row?.listed&&row.track==='text'&&row.categoryId===categoryId)
   .sort((a,b)=>(b.createdAt??0)-(a.createdAt??0));
  const found:{id:string;sourceName:string;text:string;createdAt?:number}[]=[];
  for(const material of materials){
   if(found.length===25)break;
   const output=await this.getOutput(material.outputId).catch(()=>undefined);
   if(output?.text&&output.bodyPurposes.includes('view')&&matchesCategoryIdentity(material,output))
    found.push({id:output.outputId,sourceName:output.sourceName,text:output.text,createdAt:output.createdAt});
  }
  return found;
 }
 async handle(req:CategoryDispatchRequest,scope?:string){
  switch(req?.op){
   case 'preview':return this.preview(req,scope,req.intentId);
   case 'invalidate-preview':requireId(req.intentId);if(scope)this.invalidate(scope,req.intentId);return {invalidated:true};
   case 'history':return this.history(req.sourceAssetId,req.includeLegacy!==false);
   case 'batch-read':return this.batchForSource(req.sourceAssetId,req.batchId);
   case 'recent-sources':return this.recentSources();
   case 'text-library':return this.readTextLibrary(req.categoryId);
   case 'start':return this.submit(req.operationId,()=>this.start(req.previewId,req.previewDigest,req.operationId,scope));
   case 'reconcile-dispatch':return this.reconcileDispatch(req.operationId,req.sourceAssetId);
   case 'list':return (await this.history(req.sourceAssetId,false)).batches;
   case 'check':{
    const row=await this.record(req.batchId),a=this.find(row,req.childId,req.attemptId);
    await this.source(row.frozen,false);
    const active=a.state==='running'||a.state==='pendingCheck';
    if((active||a.measurement==='pending')&&this.adapter?.id===row.frozen.adapterId&&this.adapter?.lookup){
     const child=row.batch.children.find(c=>c.childId===req.childId)!;
     const call=row.frozen.calls.find(item=>item.categoryId===child.categoryId&&item.branchId===child.branchId&&item.track===a.track);
     const reply=await this.adapter.lookup(a.attemptId,call);
     if(reply){
      if(active&&reply.state!=='pendingCheck')await this.finish(row,child,a,reply);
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
    if(req.identity&&!matchesCategoryIdentity(req.identity,record))throw Error('所选结果已变化');
    const image=purpose==='view'&&req.image!=='omit'&&!req.segment?
      req.image==='thumbnail'?await this.outputThumbnail(record):record.image:undefined;
    const imageUrl=image?await dataUrl(image):undefined;
    const trace=req.image==='thumbnail'?undefined:projectCategoryTrace(record.trace,record.outputId,record.outputRevision,purpose).map(part=>{
     if(req.segment&&part.key!==req.segment||purpose==='copy'&&(!req.identity||!req.segment))return {...part,status:'restricted' as const,text:undefined};
     return part;
    });
    await this.db.write(checks);
    return {identity:categoryIdentity(record),text:!req.segment&&purpose==='view'&&record.categoryId!=='overall'&&record.bodyPurposes.includes('view')?record.text:undefined,imageUrl,outputId:record.outputId,outputRevision:record.outputRevision,categoryId:record.categoryId,sourceId:record.sourceId,sourceName:record.sourceName,recipe:record.recipe,preset:record.preset,trace,previewExpiresAt:record.previewExpiresAt};}
   default:throw Error('未知分类反推操作');
  }
 }
}
