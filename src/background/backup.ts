import {readFunctionDefaults} from '../shared/function-bindings';
import {assertLegacyArchiveKeepsMedia} from './registered-media-relations';
import {seriesDependencyPlanPrefix,seriesDependencyReceiptPrefix,type SeriesDependencyRecord} from './series-dependencies';
import {parseProfessionalResult,readProfessionalProfile} from '../shared/professional-reverse';
import {readFaceDesignSource,readFaceEdit} from '../shared/face-morphology';
import {approvedLibraries,checkModule,checkPhotographyBatch,paletteReviewNote,photographyReviewNote,type ModuleSelection,type PhotographyRegistry} from '../shared/photography-registry';
import {blank,original,type Fields,type Library} from '../shared/configurator';
import {matchesAdoption,validateAdoption,type AdoptedPalette} from '../shared/color/photographic';
import {validateRecipe} from '../shared/color/grading';
import {validateBinding} from '../shared/color/mapping';
import {advanceLedgerRevision,lookDraftId,type Ledger} from './look-draft';
import {readFrozenStoryboard,readStoryboardPlan,storyboardRatios} from '../shared/storyboard';
import {draftSignature} from '../shared/draft-comparison';
import {photographyLibraries,workspaceParameterLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {prefix as colorPrefix,legacyPrefix,encodeAsset,decodeAsset,designJSON,validateAsset,type StudioAsset} from '../shared/color/assets';
import {listColors} from './color-studio';
import {validatePalette} from '../shared/palette';
import {evolinkOptions} from '../shared/evolink';
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
import type {AssetMeta,BackupScope,CharacterCard,Creation,Job,Preferences,Template} from '../shared/types';
import {isArchivedReferenceId as safeId,requireArchivedReferenceIds} from '../shared/archived-references';
import {Store} from './store';
import {sha256} from './images';
import {resolvePhotographyColor,snapshotReferences,uid,validateTemplate} from '../shared/domain';
import {DEFAULT_PREFS} from '../shared/defaults';
import {normalizeProjectUrl,normalizeConversationUrl} from '../shared/web-task';
import {cleanCategoryRecipeOverrides} from '../shared/category-reverse-recipes';
import {cleanCategoryPrompts} from '../shared/category-reverse-config';
import {generationExtraPromptText,modificationText,normalizeModificationReferences,normalizePreserveSelection,validatePreserveSelection} from '../shared/requirements';
import {ART_STYLE_ID} from '../shared/art-style/catalog';
import {snapshotArtNeedsApproval} from '../shared/art-style/recipe';
import {parameterBlocks} from '../shared/parameter-blocks';
import {DEFAULT_PREPARATION_PROMPTS,generationInputMasks,normalizeGenerationInputs,normalizeOutputs,otherReferenceName} from '../shared/preparation';
import {collectCategoryArchive,prepareCategoryArchiveRestore,validateCategoryArchive,verifyCategoryArchiveText,type CategoryMaterialArchive} from './category-reverse-actions-backup';
import {collectSeriesFinalArchive,prepareSeriesFinalRestore,remapSeriesFinalSnapshot,seriesFinalRestorePlanIds,
 validateSeriesFinalArchive,type SeriesFinalArchive,type SeriesFinalArchiveEvidence} from './series-final-backup';
interface ImageEntry {id:string;path:string;thumbPath:string;hash:string;thumbHash:string;mime:string}
interface Manifest {portraitLookDraft?:import('./look-draft').Ledger;colorAssets?:StudioAsset[];colorMigration?:{id:string;original:import('../shared/palette').PaletteColor[];at:number}[];parameterLibraries?:SavedParameters[];format:'portrait-studio';schema:1|2|3;categoryMaterials?:CategoryMaterialArchive;seriesFinal?:SeriesFinalArchive;createdAt:number;assets:AssetMeta[];images:ImageEntry[];cards:CharacterCard[];templates:Template[];jobs:Job[];creations:Creation[];prefs:Preferences}
const MAX_BACKUP=256*1024*1024;
const MAX_BACKUP_ENTRY=40*1024*1024;
function checkBackupSize(size:number){
 if(size>MAX_BACKUP)throw new Error('备份超过256MB');
}
function checkBackupEntry(name:string,size:number,total:number):number{
 if(name.includes('..')||name.startsWith('/')||name.includes('\\'))throw new Error('备份路径无效');
 const next=total+size;
 if(next>MAX_BACKUP||size>MAX_BACKUP_ENTRY)throw new Error('解压后的备份过大');
 return next;
}
function archivedReferenceClosure(creations:readonly Creation[]){
 return creations.map(c=>[c.id,c.assetId,requireArchivedReferenceIds(c.actualReferenceIds,'backup')]);
}
function archivedCreationBinding(c:Creation,references:readonly string[]){
 return [c.assetId,c.jobId,c.parentId,c.createdAt,c.snapshot,c.prompt,c.effectivePrompt,c.continuationPrompt,references];
}
function archivedWorkJobBinding(job:Job){
 const {execution}=job;
 return {
  kind:job.kind,createdAt:job.createdAt,index:job.index,groupId:job.groupId,
  snapshot:job.snapshot,resultIds:job.resultIds,dependencies:job.dependencies,retryOf:job.retryOf,
  nativeId:job.nativeId,nativeReverseId:job.nativeReverseId,
  taskId:job.evolinkReceipt?.taskId,quoteId:job.evolinkReceipt?.quoteId,
  draftOperationId:job.draftOperationId,draftTarget:job.draftTarget,
  execution:execution&&{
   operationId:execution.operationId,domain:execution.domain,revision:execution.revision,
   action:execution.action,stage:execution.stage,plannedAttemptId:execution.plannedAttemptId,
   snapshotDigest:execution.snapshotDigest,expectedDependencies:execution.expectedDependencies,
   attempts:Array.isArray(execution.attempts)?execution.attempts.map(attempt=>({
    jobId:attempt?.jobId,attemptId:attempt?.attemptId,channel:attempt?.channel,evidenceRef:attempt?.evidenceRef,
   })):execution.attempts,
   result:execution.result&&{assetId:execution.result.assetId,attemptId:execution.result.attemptId},
   reverseAttemptId:execution.reverseResult?.attemptId,
  },
 };
}
const sameData=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
const libraryPrefix='parameter-library:';
function libraryDefinition(lib:Library){
 // Prompt construction and validation depend on definition order and these fields. Help copy and illustrations are independent.
 const variables=lib.variables.map(v=>({
  id:v.id,name:v.name,scope:v.scope,number:v.number,text_only:v.text_only,parent_variable:v.parent_variable,active_options:v.active_options,
  placeholder:v.placeholder,exclusiveSlots:v.exclusiveSlots,selection_type:v.selection_type,required:v.required,allow_custom:v.allow_custom,
  options:v.options.map(o=>({id:o.id,name:o.name,prompt:o.prompt,short_prompt:o.short_prompt,semantic:o.semantic,conflicts:o.conflicts,
   slot:o.slot,exclusive_all:o.exclusive_all,emit_prompt:o.emit_prompt,defaults:o.defaults}))
 }));
 return {version:lib.version,source:lib.source_library_id??lib.library_id,template:lib.template,variables,
  repeat:lib.repeat,defaults:lib.default_selections,rules:lib.validation_rules};
}
function templateDependency(record:SavedParameters):SavedParameters|undefined{
 const lib=record.config.library,base=photographyLibraries[record.id];
 if(!lib||sameData(libraryDefinition(lib),libraryDefinition(base)))return;
 // The module's selected values are already in the template. Export definitions, never the user's working configuration.
 const presets=lib.presets.filter(p=>base.presets.some(b=>b.id===p.id&&sameData(b,p)));
 const library={...lib,presets,default_preset:presets.some(p=>p.id===lib.default_preset)?lib.default_preset:undefined};
 return {id:record.id,version:0,config:{library,preset:'',favorites:[],choice:blank(),compact:false,cards:false}};
}
function sameAdoption(asset:StudioAsset|undefined,a:AdoptedPalette){
 return matchesAdoption(asset,a);
}
const staleParameters=photographyReviewNote;
const missingPalette=paletteReviewNote;
function addReviewNote(t:Template,note:string){
 if(!t.description?.includes(note))t.description=[t.description,note].filter(Boolean).join('\n');
}
function validateArchivedFields(fields:Fields){
 const object=(x:unknown)=>!!x&&typeof x==='object'&&!Array.isArray(x);
 if(!object(fields)||!object(fields.selections)||!object(fields.custom_values)
  ||Object.entries(fields.selections).some(([k,v])=>!safeId(k)||!Array.isArray(v)||v.some(id=>id!==original&&!safeId(id)))
  ||Object.entries(fields.custom_values).some(([k,v])=>!safeId(k)||typeof v!=='string'))throw Error('摄影组合参数快照格式无效');
 if(fields.colors!==undefined){
  if(!object(fields.colors))throw Error('摄影组合色彩映射格式无效');
  for(const [key,binding] of Object.entries(fields.colors))validateBinding(binding,key);
 }
}
function validateArchivedModule(row:ModuleSelection){
 if(typeof row.libraryVersion!=='string'||!row.libraryVersion.trim()||typeof row.preset!=='string'||row.preset.length>100
  ||row.text!==undefined&&(typeof row.text!=='string'||row.text.length>24000))throw Error('摄影组合模块快照格式无效');
 const c=row.choice;validateArchivedFields(c);
 if(c.layers!==undefined){
  if(!Array.isArray(c.layers))throw Error('摄影组合分层格式无效');
  for(const layer of c.layers){validateArchivedFields(layer);if(typeof layer.enabled!=='boolean')throw Error('摄影组合分层状态无效');}
 }
 if(c.supplement!==undefined&&typeof c.supplement!=='string')throw Error('摄影组合补充要求无效');
 if(c.adoptedPalette!==undefined)validateAdoption(c.adoptedPalette);
 if(c.gradingRecipe!==undefined)validateRecipe(c.gradingRecipe);
}
function checkArchivedTemplate(t:Template,registry:PhotographyRegistry){
 const plan=t.photography;
 validateTemplate({...t,photography:undefined});
 if(!plan)return;
 if(t.kind!=='generation'||plan.schema!==1)throw Error('摄影组合方案类型或版本无效');
 checkPhotographyBatch(plan.modules,registry);
 for(const row of plan.modules){
  validateArchivedModule(row);
  try{checkModule(row,registry[row.id]);}catch{addReviewNote(t,staleParameters);}
 }
}
function validReplacedRecipe(entry:Job|Creation,original?:Template){
 const s=entry.snapshot,recipe=s.generationRecipe!;
 if(recipe.photographicColor!==undefined||!s.inputs?.parameters?.some(b=>b.id==='photographic_color')
  ||'kind' in entry&&!['generate','quick'].includes(entry.kind))return false;
 // A matching revision can prove which module wording was removed. Later revisions
 // (or a deleted recipe) must not be treated as evidence about the frozen task.
 if(original?.version===recipe.version){
  if(original.kind!=='generation'||!original.photography?.modules.some(m=>m.id==='photographic_color'))return false;
  try{if(resolvePhotographyColor(original,true).text.trim())return false;}catch{return false;}
 }
 // An unresolved preparation job binds its selected image IDs only after completion.
 const pending='kind' in entry&&entry.status!=='done'&&!entry.dependenciesResolved&&entry.dependencies?.some(d=>
  (d.kind==='white'||d.kind==='sketch'||d.kind==='decompose')&&s.inputs?.[d.kind]);
 return !!(snapshotReferences(s).length||pending||s.storyboard||s.bodyTemplate||modificationText(s.modifications)||generationExtraPromptText(s.generationExtraPrompt));
}
export function cleanPrefs(v:Partial<Preferences>|undefined):Preferences {
 const p=structuredClone(DEFAULT_PREFS);if(!v)return p;
 if(v.referenceLibraries!==undefined){
  if(!Array.isArray(v.referenceLibraries)||v.referenceLibraries.length>100)throw Error('参考资产库目录无效');
  p.referenceLibraries=[...new Set(v.referenceLibraries.map(otherReferenceName))];
 }
 if(v.reverseMode!==undefined){
  if(v.reverseMode!=='legacy'&&v.reverseMode!=='professional')throw Error('反推方式无效');
  p.reverseMode=v.reverseMode;
 }
 if(Array.isArray(v.structureNotes))p.structureNotes=v.structureNotes.filter(item=>typeof item?.value==='string'&&typeof item.label==='string');
 if(v.paletteMode)p.paletteMode=true;
 if(v.defaultPalette&&p.paletteMode)p.defaultPalette=true;
 if(Array.isArray(v.favoritePalettes))p.favoritePalettes=v.favoritePalettes.filter(validatePalette);
 p.evolink=evolinkOptions(v.evolink);
 if(v.functionDefaults!==undefined)p.functionDefaults=readFunctionDefaults(v.functionDefaults);
 if(v.generationExtraPrompt!==undefined)p.generationExtraPrompt=generationExtraPromptText(v.generationExtraPrompt);
 if(v.generationExtraPromptAutomatic===true)p.generationExtraPromptAutomatic=true;
 if(v.chatgptProjectUrl!==undefined)p.chatgptProjectUrl=normalizeProjectUrl(v.chatgptProjectUrl);
 if(v.chatgptConversationUrl!==undefined)p.chatgptConversationUrl=normalizeConversationUrl(v.chatgptConversationUrl,p.chatgptProjectUrl);
 if(v.quick?.reverseProvider!==undefined&&v.quick.reverseProvider!==null){
  if(!['codex','chatgpt','evolink'].includes(v.quick.reverseProvider))throw new Error('反推模型无效');
  p.quick.reverseProvider=v.quick.reverseProvider;
 }
 if(v.quick?.provider!==undefined){if(!['codex','chatgpt','evolink'].includes(v.quick.provider))throw new Error('生成通道无效');p.quick.provider=v.quick.provider;}
 const q=v.quick;if(q){if(typeof q.characterId==='string')p.quick.characterId=q.characterId;if(typeof q.reverseTemplateId==='string')p.quick.reverseTemplateId=q.reverseTemplateId;if(['prompt','reference'].includes(q.mode))p.quick.mode=q.mode;if(['auto','1:1','3:4','4:3','16:9','9:16'].includes(q.ratio))p.quick.ratio=q.ratio;if(Number.isInteger(q.count)&&q.count>=1&&q.count<=6)p.quick.count=q.count;if(['variants','series'].includes(q.batch))p.quick.batch=q.batch;}
 if(q?.variables&&typeof q.variables==='object'&&!Array.isArray(q.variables))p.quick.variables=Object.fromEntries(Object.entries(q.variables).filter(([k,val])=>k.length<=80&&typeof val==='string').slice(0,30).map(([k,val])=>[k,String(val).slice(0,4000)]));
 if(q?.preserveOptions!==undefined){const options=normalizePreserveSelection(q.preserveOptions);for(const group of [options.identity,options.reference])if(group.length>30||group.some(s=>s.length>80))throw new Error('保留标签目录超出限制');p.quick.preserveOptions=options;}
 if(q?.preserveFrom!==undefined){const from=normalizePreserveSelection(q.preserveFrom);validatePreserveSelection(from);p.quick.preserveFrom=from;}
 if(q?.modifications!==undefined)p.quick.modifications=modificationText(q.modifications);
 if(q?.modificationReferences!==undefined)p.quick.modificationReferences=normalizeModificationReferences(q.modificationReferences);
 p.quick.inputs=generationInputMasks(q?.inputs,p.quick.mode);p.quick.outputs=normalizeOutputs(q?.outputs);
 if(!p.generationExtraPrompt)delete p.quick.inputs.useExtraPrompt;
 if(v.categoryRecipeOverrides!==undefined)p.categoryRecipeOverrides=cleanCategoryRecipeOverrides(v.categoryRecipeOverrides);
 if(v.categoryReversePrompts!==undefined)p.categoryReversePrompts=cleanCategoryPrompts(v.categoryReversePrompts);
 p.preparationPrompts={...DEFAULT_PREPARATION_PROMPTS};
 for(const kind of ['decompose','white','sketch'] as const)if(v.preparationPrompts?.[kind]!==undefined){const text=v.preparationPrompts[kind];if(typeof text!=='string'||!text.trim()||text.length>24000)throw new Error('加工提示词需填写正文且最多24000字');p.preparationPrompts[kind]=text;}
 p.maintenance=v.maintenance===true;p.disabledSites=(v.disabledSites??[]).filter(s=>typeof s==='string'&&/^[a-z0-9.-]+$/i.test(s)).slice(0,1000);p.panels={gallery:v.panels?.gallery!==false,queue:v.panels?.queue!==false};if(typeof v.defaultContinueId==='string')p.defaultContinueId=v.defaultContinueId;return p;
}
function assertArchiveScopeKeepsRelations(rows:{id:string;value:unknown}[],scope:BackupScope){
 assertLegacyArchiveKeepsMedia(rows,scope);
 if(scope.type!=='all')return;
 const hasDependencies=rows.some(row=>{
  if(row.id.startsWith(seriesDependencyReceiptPrefix))return true;
  if(!row.id.startsWith(seriesDependencyPlanPrefix))return false;
  const plan=row.value as SeriesDependencyRecord|undefined;
  // Unrecognized records must also be kept out of an incomplete archive.
  return !(plan?.revision===0&&Array.isArray(plan.edges)&&plan.edges.length===0);
 });
 if(hasDependencies)throw Error('当前 ZIP 版本无法保留系列依赖与历史锚点，已停止导出完整备份');
}
export async function exportBackup(db:Store,prefs:Preferences,scope:BackupScope={type:'all'}):Promise<Uint8Array>{
 const full=scope.type==='all';
 assertArchiveScopeKeepsRelations(await db.all('meta'),scope);
 const [allAssets,allCards,allTemplates,jobs,creations]=await Promise.all([
  db.all('assets'),db.all('cards'),db.all('templates'),full?db.all('jobs'):[],full?db.all('creations'):[],
 ]);
 const archivedReferences=archivedReferenceClosure(creations);
 const cards=scope.type==='all'?allCards:scope.type==='card'?allCards.filter(c=>c.id===scope.id):[];
 const templates=scope.type==='all'?allTemplates:scope.type==='template'?allTemplates.filter(t=>t.id===scope.id):[];
 const required=new Set([...cards.flatMap(c=>[...c.sourceIds,...c.versions.map(v=>v.assetId)]),...templates.flatMap(t=>t.coverAssetId?[t.coverAssetId]:[])]);
 const assets=scope.type==='all'?allAssets:allAssets.filter(a=>required.has(a.id));
 const categoryMaterials=await collectCategoryArchive(db,assets,scope.type==='all');
 const files:Record<string,Uint8Array>={};const images:ImageEntry[]=[];let total=0;
 for(const a of assets){
  const img=await db.get('images',a.id);
  if(!img)throw new Error(`缺少图片：${a.name}`);
  const path=`images/${a.id}.bin`,thumbPath=`thumbnails/${a.id}.webp`;
  total=checkBackupEntry(path,img.blob.size,total);
  total=checkBackupEntry(thumbPath,img.thumb.size,total);
  const data=new Uint8Array(await img.blob.arrayBuffer()),thumb=new Uint8Array(await img.thumb.arrayBuffer());
  files[path]=data;
  files[thumbPath]=thumb;
  images.push({id:a.id,path,thumbPath,hash:await sha256(data),thumbHash:await sha256(thumb),mime:a.mime});
 }
 const seriesEvidence:SeriesFinalArchiveEvidence={assets,jobs,creations,imageIds:new Set(images.map(image=>image.id))};
 const seriesFinal=scope.type==='all'?await collectSeriesFinalArchive(await db.all('meta'),seriesEvidence):undefined;
 const exportedPrefs=cleanPrefs(scope.type==='template'&&templates[0]?.photography?DEFAULT_PREFS:prefs);
 if(scope.type!=='all'){exportedPrefs.quick.modificationReferences=[];delete exportedPrefs.referenceLibraries;}
 const manifest:Manifest={format:'portrait-studio',schema:seriesFinal?3:categoryMaterials?2:1,
  ...(categoryMaterials?{categoryMaterials}:{}),...(seriesFinal?{seriesFinal}:{}),createdAt:Date.now(),assets,images,cards,templates,
  jobs,creations,prefs:exportedPrefs};
 if(scope.type==='template'&&templates[0]?.photography){
  const modules=templates[0].photography.modules;
  for(const module of modules){
   const record=(await db.get('meta',libraryPrefix+module.id))?.value as SavedParameters|undefined;
   const dependency=record&&Object.hasOwn(photographyLibraries,module.id)?templateDependency(record):undefined;
   if(dependency)(manifest.parameterLibraries??=[]).push(dependency);
   const a=module.choice.adoptedPalette;
   if(!a||manifest.colorAssets?.some(asset=>asset.id===a.assetId))continue;
   const stored=await db.get('meta',colorPrefix+a.assetId),asset=stored&&decodeAsset(stored.value);
   if(asset&&sameAdoption(asset,a))(manifest.colorAssets??=[]).push(asset);
  }
 }
 if(scope.type==='all'){
  const draft=(await db.get('meta',lookDraftId))?.value as Ledger|undefined;
  if(draft?.pending?.length)throw Error('请等人像风格采用或撤销完成后再导出完整备份');
  if(draft){manifest.portraitLookDraft={...draft,pending:draft.pending??[],prefs:cleanPrefs(draft.prefs)};manifest.prefs=manifest.portraitLookDraft.prefs;}
  const libraries=(await db.all('meta')).filter(r=>r.id.startsWith('parameter-library:')).map(r=>r.value as SavedParameters);
  const markers=(await db.all('meta')).filter(r=>r.id.startsWith(legacyPrefix)).map(r=>({id:r.id,...(r.value as {original:import('../shared/palette').PaletteColor[];at:number})}));if(markers.length)manifest.colorMigration=markers;
  const colors=await listColors(db);if(colors.length)manifest.colorAssets=colors;
  if(libraries.length)manifest.parameterLibraries=libraries;
 }
 const manifestBytes=strToU8(JSON.stringify(manifest));
 checkBackupEntry('manifest.json',manifestBytes.length,total);
 files['manifest.json']=manifestBytes;
 // Check the serialized manifest and files with the same rules used for import.
 await verifyBackupContents(files);
 // A revocation during the image reads must also prevent export.
 if(categoryMaterials&&!sameData(await collectCategoryArchive(db,assets,scope.type==='all'),categoryMaterials))
  throw Error('分类素材授权或记录在导出期间变化，请重新核对');
 if(scope.type==='all'&&!sameData(await collectSeriesFinalArchive(await db.all('meta'),seriesEvidence),seriesFinal))
  throw Error('正式片或原回执在导出期间变化，请重新导出');
 if(full&&!sameData(archivedReferenceClosure(await db.all('creations')),archivedReferences))
  throw new Error('作品归档参考在导出期间变化，请重新导出');
 assertArchiveScopeKeepsRelations(await db.all('meta'),scope);
 const bytes=zipSync(files,{level:0});
 checkBackupSize(bytes.length);
 return bytes;
}
function validateManifest(m:Manifest):void {
 if(m?.portraitLookDraft!==undefined){
  const s=m.portraitLookDraft;
  // Early B archives predate durable pending registration.
  if(s&&s.schema===2&&s.pending===undefined)s.pending=[];
  if(!s||s.schema!==2||!safeId(s.creationKey)||!Number.isSafeInteger(s.revision)||s.revision<0||
    !s.draft||!s.keys||!s.prefs?.quick||!Array.isArray(s.journal)||!Array.isArray(s.results)||!Array.isArray(s.pending)||
    s.journal.some(e=>!e?.receipt||!Array.isArray(e.receipt.writes)||!Array.isArray(e.patches))||
    s.results.some(r=>!r?.outcome||typeof r.signature!=='string'))throw Error('人像风格草稿或回执备份无效');
  normalizeGenerationInputs(s.draft.inputs);
  if(s.draft.storyboard!==undefined)readStoryboardPlan(s.draft.storyboard);
  if(s.draft.batch!==undefined&&!['series','variants'].includes(s.draft.batch))throw Error('分镜草稿的多图方式无效');
 }
 if(m?.colorMigration!==undefined&&(!Array.isArray(m.colorMigration)||m.colorMigration.length>10000||m.colorMigration.some(r=>!r.id.startsWith(legacyPrefix)||!/^legacy-[a-f0-9]{64}$/.test(r.id.slice(legacyPrefix.length))||!validatePalette(r.original)||!Number.isFinite(r.at))))throw Error('色卡迁移备份无效');
 if(m?.colorAssets!==undefined){if(!Array.isArray(m.colorAssets)||m.colorAssets.length>10000||new Set(m.colorAssets.map(x=>x.id)).size!==m.colorAssets.length)throw Error('色彩资产列表无效');m.colorAssets.forEach(validateAsset);}
 if(m?.parameterLibraries!==undefined){
  if(!Array.isArray(m.parameterLibraries)||new Set(m.parameterLibraries.map(r=>r.id)).size!==m.parameterLibraries.length)throw Error('备份参数库列表无效');
  m.parameterLibraries.forEach(validateSavedParameters);
 }
 if(m?.format!=='portrait-studio'||m.schema!==1&&m.schema!==2&&m.schema!==3)throw new Error('不是支持的人物卡工作台备份（版本1/2/3）');
 if(m.schema===2&&!m.categoryMaterials)throw Error('缺少分类素材清单；普通备份兼容版本1');
 if(m.schema===1&&m.categoryMaterials)throw Error('版本1不支持分类素材关系');
 if((m.schema===3)!==(m.seriesFinal!==undefined)||m.schema===3&&!m.seriesFinal?.reviews?.length)
  throw Error('正式片备份版本或清单无效');
 for(const k of ['assets','images','cards','templates','jobs','creations'] as const){if(!Array.isArray(m[k])||m[k].length>10000)throw new Error('备份清单无效');const ids=new Set<string>();for(const e of m[k]){if(!safeId(e.id)||ids.has(e.id))throw new Error('备份包含无效或重复ID');ids.add(e.id);}}
 const assets=new Set(m.assets.map(a=>a.id)),cards=new Set(m.cards.map(c=>c.id)),creations=new Set(m.creations.map(c=>c.id));
 const requireAsset=(id:string)=>{if(!assets.has(id))throw new Error('备份存在丢失的图片引用');};
 for(const c of m.creations){
  requireArchivedReferenceIds(c.actualReferenceIds,'backup').forEach(requireAsset);
  requireAsset(c.assetId);
  if(c.parentId&&!creations.has(c.parentId))throw new Error('父作品引用不完整');
 }
 for(const a of m.assets){if(!['source','result','portrait'].includes(a.kind)||!['image/png','image/jpeg','image/webp'].includes(a.mime)||typeof a.name!=='string'||!Array.isArray(a.tags)||a.width<=0||a.height<=0)throw new Error('图片记录无效');if(!m.images.some(i=>i.id===a.id))throw new Error('图片文件清单不完整');}
 validateCategoryArchive(m.categoryMaterials?2:1,m.categoryMaterials,m.assets,m.images);
 for(const c of m.cards){if(!Array.isArray(c.sourceIds)||c.sourceIds.length<1||c.sourceIds.length>5||!Array.isArray(c.versions)||!c.sourceIds.includes(c.mainSourceId)||typeof c.name!=='string')throw new Error('人物卡记录无效');c.sourceIds.forEach(requireAsset);if(c.faceDesign!==undefined)c.faceDesign=readFaceDesignSource(c.faceDesign,c.sourceIds);c.versions.forEach(v=>{if(!safeId(v.id))throw new Error('人物版本无效');requireAsset(v.assetId);});if(c.activeVersionId&&!c.versions.some(v=>v.id===c.activeVersionId&&v.confirmed))throw new Error('人物卡当前版本无效');}
 const registry=approvedLibraries(m.parameterLibraries??[]);
 for(const t of m.templates)checkArchivedTemplate(t,registry);
 for(const c of m.cards)if(c.referenceAssetIds!==undefined){const allowed=new Set([...c.sourceIds,...c.versions.filter(v=>v.confirmed).map(v=>v.assetId)]);if(!Array.isArray(c.referenceAssetIds)||c.referenceAssetIds.length>5||new Set(c.referenceAssetIds).size!==c.referenceAssetIds.length||c.referenceAssetIds.some(id=>!allowed.has(id)))throw new Error('人物参考选择无效');}
 for(const e of [...m.jobs,...m.creations]){const s=e.snapshot;if(!s||!['prompt','reference'].includes(s.mode)||typeof s.prompt!=='string')throw new Error('创作快照无效');if(s.provider!==undefined&&!['codex','chatgpt','evolink'].includes(s.provider))throw new Error('快照生成通道无效');if(s.evolink!==undefined)evolinkOptions(s.evolink);if(s.sourceId)requireAsset(s.sourceId);if(s.initialSourceId)requireAsset(s.initialSourceId);for(const id of s.identity?.referenceIds??[])requireAsset(id);for(const r of normalizeModificationReferences(s.modificationReferences))requireAsset(r.assetId);if(s.preserveFrom)validatePreserveSelection(normalizePreserveSelection(s.preserveFrom));modificationText(s.modifications);for(const card of s.additionalIdentities??[]){if(!cards.has(card.cardId))throw new Error('备份缺少附加人物卡');card.referenceIds.forEach(requireAsset);}
 if(s.identity&&!cards.has(s.identity.cardId))throw new Error('创作人物引用不完整');}
 const templatesById=new Map(m.templates.map(t=>[t.id,t]));
 for(const entry of [...m.jobs,...m.creations]){
  const s=entry.snapshot;
  if(s.reverseMode!==undefined||s.professionalReverse!==undefined||s.professionalSubject!==undefined){
   if(s.reverseMode!=='professional'||!('kind' in entry)||entry.kind!=='reverse'||s.professionalReverse===undefined)
    throw Error('专业反推快照与任务不匹配');
   const permitted=new Set(['reverseMode','professionalReverse','professionalSubject','provider','reverseModel','evolink','sourceId','initialSourceId','mode','ratio','count','batch','prompt','variables','preserve','preserveFrom']);
   if(Object.entries(s).some(([key,value])=>value!==undefined&&!permitted.has(key))||!s.sourceId||s.initialSourceId!==s.sourceId||
      s.mode!=='reference'||s.ratio!=='auto'||s.count!==1||s.batch!=='variants'||s.prompt!==''||!sameData(s.variables,{})||!sameData(s.preserve,[])||
      (s.provider==='evolink'?s.reverseModel!=='gemini-4-neon':s.reverseModel!==undefined))
    throw Error('专业反推快照含无效的来源或参数');
   const subject=s.professionalSubject;
   if(subject!==undefined&&(!subject||Object.keys(subject).length!==2||!safeId(subject.cardId)||!cards.has(subject.cardId)||
      !Number.isSafeInteger(subject.revision)||subject.revision<0))throw Error('专业反推快照的人物修订引用无效');
   const profile=readProfessionalProfile(s.professionalReverse);
   if(!sameData(profile.preserve,s.preserveFrom?.identity??[])||(!subject&&profile.preserve.length))
    throw Error('专业反推人物保护与冻结规则不一致');
  }
  if(s.structureAnalysis!==undefined&&(s.structureAnalysis!==true||!('kind' in entry)||entry.kind!=='reverse'||
     !s.sourceId||s.initialSourceId!==s.sourceId||s.reverseTemplate?.kind!=='reverse'||s.preparation||s.reverseMode||s.identity||
     !s.inputs?.source||s.inputs.identity!==false||snapshotReferences(s).some(id=>id!==s.sourceId)))
   throw Error('画面结构分析快照无效');
  if(s.faceIdentityProtected!==undefined&&(s.faceIdentityProtected!==true||s.operation==='edit'||!s.identity?.referenceIds.length||s.inputs?.identity===false))throw Error('面部身份保护快照无效');
  if(s.identityConfigurationScoped!==undefined&&(s.identityConfigurationScoped!==true||s.faceIdentityProtected!==true||
   !s.inputs?.parameters?.some(block=>block.id==='makeup_styling'||block.id==='face_morphology'&&block.faceAdjustment)))throw Error('人物卡与专业配置快照无效');
  if(s.omitCardDescription!==undefined&&(s.omitCardDescription!==true||s.faceIdentityProtected!==true))throw Error('人物卡描述用途快照无效');
  if(s.faceEdit!==undefined){
   if(s.operation!=='edit'||s.storyboard||s.preparation)throw Error('面部调整快照无效');
   s.faceEdit=readFaceEdit(s.faceEdit);
  }
  if(s.storyboard!==undefined){
   const shot=readFrozenStoryboard(s.storyboard);
   if(s.batch!=='series'||s.operation==='edit'||s.preparation||s.frozenLook||!s.inputs||!storyboardRatios.includes(s.ratio)||s.count!==shot.total||
      'kind' in entry&&(entry.kind!=='generate'||entry.index!==shot.position-1)||
      'actualReferenceIds' in entry&&!sameData(entry.actualReferenceIds,snapshotReferences(s)))throw Error('分镜快照与任务不匹配');
  }
  if(s.bodyTemplate||s.inputs?.bodyTemplateId){
   const body=s.bodyTemplate;
   if(!body||body.id!==s.inputs?.bodyTemplateId||!safeId(body.id)||typeof body.name!=='string'||!body.name.trim()||!Number.isInteger(body.version)||body.version<1||typeof body.instruction!=='string'||!body.instruction.trim()||body.instruction.length>24000||s.preparation||s.operation==='edit')throw new Error('身材模板快照无效');
  }
  if(s.generationRecipe){
   const recipe=s.generationRecipe;
   if(!s.inputs?.recipe||recipe.id!==s.inputs.generationRecipeId||!safeId(recipe.id)||typeof recipe.name!=='string'||!recipe.name.trim()||!Number.isInteger(recipe.version)||recipe.version<0||s.preparation||s.operation==='edit'
    ||!s.prompt.trim()&&!validReplacedRecipe(entry,templatesById.get(recipe.id)))throw new Error('生图配方快照无效');
  }else if(s.inputs?.generationRecipeId)throw new Error('缺少选中的生图配方快照');
  if(s.panelPrompt!==undefined&&(!s.generationRecipe||s.inputs?.includePanelPrompt!==true||typeof s.panelPrompt!=='string'||s.panelPrompt.length>48000))throw new Error('主面板提示词快照无效');
  if(s.inputs?.useExtraPrompt||s.generationExtraPrompt!==undefined){
   if(s.inputs&&!s.inputs.useExtraPrompt||!generationExtraPromptText(s.generationExtraPrompt)||s.preparation||s.operation==='edit')throw new Error('生图附加提示词快照无效');
  }
  if(s.editArtStyle!==undefined&&(s.operation!=='edit'||parameterBlocks([s.editArtStyle])?.[0]?.id!==ART_STYLE_ID))
   throw Error('作品艺术表现快照无效');
  if(s.palette!==undefined&&!validatePalette(s.palette))throw new Error('任务色卡格式无效');
  if(s.inputs){const inputs=normalizeGenerationInputs(s.inputs,s.mode);inputs.extraSourceIds?.forEach(requireAsset);inputs.extraWhiteIds?.forEach(requireAsset);inputs.extraDecomposeIds?.forEach(requireAsset);inputs.otherReferences?.forEach(group=>group.assetIds.forEach(requireAsset));if(inputs.decomposeId)requireAsset(inputs.decomposeId);if(inputs.whiteId)requireAsset(inputs.whiteId);if(inputs.sketchId)requireAsset(inputs.sketchId);if(inputs.depthId)requireAsset(inputs.depthId);}
  if(s.preparation){const p=s.preparation;if(!['reverse','decompose','white','sketch'].includes(p.kind)||p.referencePolicy!=='source-only'||typeof p.instruction!=='string'||!p.instruction.trim()||p.instruction.length>32768||!Number.isInteger(p.version)||p.version<0||!s.sourceId||s.count!==1||s.identity||s.modificationReferences?.length)throw new Error('加工快照无效');}
 }
 for(const r of cleanPrefs(m.prefs).quick.modificationReferences??[])requireAsset(r.assetId);
 for(const group of m.portraitLookDraft?.draft.inputs?.otherReferences??[])group.assetIds.forEach(requireAsset);
 for(const j of m.jobs){if(!['queued','loading','reversing','generating','done','failed','cancelled','interrupted'].includes(j.status))throw new Error('任务状态无效');j.resultIds.forEach(requireAsset);}
 for(const j of m.jobs){
  if(!['reverse','generate','quick','character','decompose','white','sketch'].includes(j.kind))throw new Error('加工任务类型无效');
  if(j.snapshot.reverseMode==='professional'){
   if(j.nativeId||j.resultIds.length||j.dependencies||j.preparationKey||j.reversePrompt!==undefined||j.analysis!==undefined)
    throw Error('专业反推任务混入其他流程记录');
   if(j.professionalRaw!==undefined&&(typeof j.professionalRaw!=='string'||j.professionalRaw.length>48000))
    throw Error('专业反推原始返回无效');
   if(j.professionalResult!==undefined&&(!j.professionalRaw||!sameData(j.professionalResult,parseProfessionalResult(j.professionalRaw))))
    throw Error('专业反推结果与原始返回不符');
   if(j.status==='done'&&!j.professionalResult)throw Error('专业反推任务缺少有效的独立结果');
  }else if(j.professionalRaw!==undefined||j.professionalResult!==undefined)throw Error('专业反推结果缺少冻结模式');
  if(j.snapshot.preparation&&j.snapshot.preparation.kind!==j.kind)throw new Error('加工任务类型与快照不匹配');
  if(j.dependencies!==undefined){
   if(j.kind!=='generate'||!Array.isArray(j.dependencies)||j.dependencies.length<1||j.dependencies.length>3||new Set(j.dependencies.map(d=>d.kind)).size!==j.dependencies.length||new Set(j.dependencies.map(d=>d.jobId)).size!==j.dependencies.length)throw new Error('加工依赖引用无效');
   for(const d of j.dependencies){const dependency=m.jobs.find(p=>p.id===d.jobId);if(!safeId(d.jobId)||!dependency||dependency.id===j.id||dependency.kind!==d.kind||dependency.snapshot.preparation?.kind!==d.kind||dependency.dependencies||dependency.snapshot.sourceId!==j.snapshot.sourceId)throw new Error('加工依赖引用丢失或不匹配');}
  }
  if(j.dependenciesResolved!==undefined&&typeof j.dependenciesResolved!=='boolean')throw new Error('加工依赖状态无效');
 }
}
async function verifyBackupContents(files:Record<string,Uint8Array>):Promise<Manifest>{
 if(!files['manifest.json'])throw new Error('找不到备份清单');const manifest=JSON.parse(strFromU8(files['manifest.json'])) as Manifest;validateManifest(manifest);
 for(const image of manifest.images){if(image.path!==`images/${image.id}.bin`||image.thumbPath!==`thumbnails/${image.id}.webp`)throw new Error('图片文件路径无效');for(const [p,h] of [[image.path,image.hash],[image.thumbPath,image.thumbHash]])if(!files[p]||await sha256(files[p])!==h)throw new Error(`备份图片校验失败：${image.id}`);}
 await verifyCategoryArchiveText(manifest.categoryMaterials);
 if(manifest.seriesFinal)manifest.seriesFinal=await validateSeriesFinalArchive(manifest.seriesFinal,{
  assets:manifest.assets,jobs:manifest.jobs,creations:manifest.creations,imageIds:new Set(manifest.images.map(image=>image.id))
 });
 return manifest;
}

export async function readBackup(bytes:Uint8Array):Promise<{manifest:Manifest;files:Record<string,Uint8Array>}>{
 checkBackupSize(bytes.length);
 let total=0;
 const files=unzipSync(bytes,{filter:file=>{
  total=checkBackupEntry(file.name,file.originalSize,total);
  return true;
 }});
 return {manifest:await verifyBackupContents(files),files};
}
type RestoreOps=Parameters<Store['write']>[0];
async function prepareParameterRestore(db:Store,m:Manifest,policy:'keep'|'copy',assetId:(id:string)=>string,prefs:Preferences){
 const ops:RestoreOps=[],observed=new Map<string,{id:string;value:unknown}|undefined>();
 async function observe(key:string){
  if(!observed.has(key))observed.set(key,await db.get('meta',key));
  return observed.get(key);
 }
 const colors=new Map((m.colorAssets??[]).map(asset=>[asset.id,asset]));
 const colorIds=new Map<string,string>();
 for(const a of colors.values()){
  const existing=await observe(colorPrefix+a.id);
  if(existing&&policy==='keep'){
   if(!sameData(encodeAsset(decodeAsset(existing.value)),encodeAsset(a)))throw Error('色库中存在同 ID 不同内容的色彩资产，请另存副本');
   continue;
  }
  const id=existing?uid():a.id;
  colorIds.set(a.id,id);
  const copy={...a,id,sourceId:a.sourceId&&assetId(a.sourceId)};
  ops.push({table:'meta',value:{id:colorPrefix+id,value:encodeAsset(copy)}});
 }
 async function remapAdoption(item:{adoptedPalette?:AdoptedPalette},template?:Template){
  const a=item.adoptedPalette;if(!a)return;
  const incoming=colors.get(a.assetId);
  if(incoming){
   if(incoming.revision===a.revision&&!sameAdoption(incoming,a))throw Error('采用色板与备份中相同资产版本的内容不一致，已取消整批恢复');
   if(template&&!sameAdoption(incoming,a))addReviewNote(template,missingPalette);
   const id=colorIds.get(a.assetId);if(id)a.assetId=id;
   return;
  }
  const existing=await observe(colorPrefix+a.assetId);
  if(existing){
   const local=decodeAsset(existing.value);
   if(sameAdoption(local,a))return;
   if(!template||local.revision===a.revision)throw Error('采用色板与目标库同 ID 资产不匹配，备份中缺少可重映射的原资产');
  }
  if(template)addReviewNote(template,missingPalette);
 }
 // A combination can only target registered module IDs. A copied user library is a standalone configurator.
 const sourceRegistry=approvedLibraries(m.parameterLibraries??[]),incomingIds=new Set(m.parameterLibraries?.map(r=>r.id)),checked=new Set<string>();
 for(const t of m.templates)for(const row of t.photography?.modules??[]){
  if(!checked.has(row.id)){
   const current=(await observe(libraryPrefix+row.id))?.value as SavedParameters|undefined;
   const source=sourceRegistry[row.id],target=current?.config.library??(!current&&incomingIds.has(row.id)?source:photographyLibraries[row.id]);
   if(source!==target&&!sameData(libraryDefinition(source),libraryDefinition(target)))throw Error('摄影组合“'+t.name+'”的注册库 '+row.id+' 版本或选项定义与目标不兼容，无法绑定到副本，已取消整批恢复');
   checked.add(row.id);
  }
  await remapAdoption(row.choice,t);
 }
 for(const record of m.parameterLibraries??[]){
  const key=libraryPrefix+record.id,existing=await observe(key);
  if(existing&&policy==='keep')continue;
  await remapAdoption(record.config.choice);
  for(const preset of record.config.library?.presets??[])await remapAdoption(preset);
  let next=record;
  if(existing){
   const id='lib-'+uid(),lib=record.config.library??workspaceParameterLibraries[record.id];
   next={...record,id,config:{...record.config,library:{...lib,source_library_id:lib.source_library_id??lib.library_id,library_id:id,name:lib.name+'（副本）'}}};
  }
  ops.push({table:'meta',value:{id:libraryPrefix+next.id,value:next}});
 }
 for(const block of prefs.quick.inputs?.parameters??[])await remapAdoption(block);
 // Recheck the exact inputs to the conflict decisions inside the single write transaction.
 const guards:RestoreOps=Array.from(observed,([id,before])=>({table:'meta',id,update:current=>{
  if(!sameData(current,before))throw Error('恢复期间目标参数库或色彩资产已变更，请重新导入');
 }}));
 return [...guards,...ops];
}
export async function importBackup(db:Store,bytes:Uint8Array,policy:'keep'|'copy',restoreLookDraft=false):Promise<{counts:Record<string,number>;prefs:Preferences}>{
 if(!['keep','copy'].includes(policy))throw new Error('请选择冲突处理方式');
 const {manifest:m,files}=await readBackup(bytes);
 const maps:Record<string,Map<string,string>>={};const existing:Record<string,Set<string>>={};const groups=new Map<string,string>();
 for(const table of ['assets','cards','templates','jobs','creations'] as const){existing[table]=new Set((await db.all(table)).map(x=>x.id));maps[table]=new Map(m[table].map(x=>[x.id,policy==='copy'&&existing[table].has(x.id)?uid():x.id]));}
 const remap=(table:string,id:string)=>maps[table].get(id)??id;
 const planIds=seriesFinalRestorePlanIds(m.seriesFinal,policy);
 const projected=m.seriesFinal?{
  assets:new Map(m.assets.map(item=>[item.id,item])),
  jobs:new Map(m.jobs.map(item=>[item.id,item])),
  creations:new Map(m.creations.map(item=>[item.id,item])),
  imageIds:new Set(m.images.map(image=>remap('assets',image.id)))
 }:undefined;
 // Frozen receipt and attachment coordinates are historical facts. A copy that
 // reassigns them could later send different images under the original receipt.
 for(const {snapshot} of [...m.jobs,...m.creations]){
  const f=snapshot.frozenLook;if(!f)continue;
  if(f.schema!==1||!Array.isArray(f.adopted)||!Array.isArray(f.attachments)||!f.person?.card?.id)
   throw Error('人像风格冻结记录不兼容');
  if(remap('cards',f.person.card.id)!==f.person.card.id||f.attachments.some(a=>remap('assets',a.asset.id)!==a.asset.id))
   throw Error('人像风格历史依赖原始人物及参考编号，请在空资料中恢复完整备份');
 }
 const prefs=cleanPrefs(m.prefs),ops=await prepareParameterRestore(db,m,policy,id=>remap('assets',id),prefs);
 const categoryRestore=await prepareCategoryArchiveRestore(db,m.categoryMaterials,policy,id=>remap('assets',id));
 ops.push(...categoryRestore.ops);
 // "保留现有"必须保留相同内容，不能将新作品静默绑定到同ID的不同人物或图片。
 if(policy==='keep')for(const table of ['assets','cards','templates'] as const)for(const value of m[table])if(existing[table].has(value.id)){
  if(table==='assets'){const image=await db.get('images',value.id);const expected=m.images.find(i=>i.id===value.id)!;if(!image||await sha256(new Uint8Array(await image.blob.arrayBuffer()))!==expected.hash)throw new Error('发现同ID不同内容，请选择“另存副本”以保留完整创作关联');}
  else if(table==='templates'){
   const current=await db.get('templates',value.id),incoming=value as Template;
   if(!current)throw Error('恢复期间目标模板已变更，请重新导入');
   const reviewed={...current};
   if(incoming.photography)for(const note of [staleParameters,missingPalette])if(incoming.description?.includes(note))addReviewNote(reviewed,note);
   if(!sameData(reviewed,incoming))throw Error('发现模板版本冲突，请选择“另存副本”');
   if(reviewed.description!==current.description)ops.push({table:'templates',id:value.id,update:before=>{
    if(!sameData(before,current))throw Error('恢复期间目标模板已变更，请重新导入');
    return reviewed;
   }});
  }else {const current=await db.get(table,value.id);if(!sameData(current,value))throw new Error('发现人物版本冲突，请选择“另存副本”');}
 }
 if(policy==='keep')for(const id of new Set(m.jobs.flatMap(j=>j.dependencies?.map(d=>d.jobId)??[])))if(existing.jobs.has(id)){
  const current=await db.get('jobs',id),incoming=m.jobs.find(j=>j.id===id)!;
  if(!current||current.kind!==incoming.kind||JSON.stringify(current.snapshot)!==JSON.stringify(incoming.snapshot)||JSON.stringify(current.resultIds)!==JSON.stringify(incoming.resultIds))throw new Error('发现任务依赖冲突，请选择“另存副本”以保留本轮加工关联');
 }
 const remapIdentity=(card:NonNullable<Job['snapshot']['identity']>)=>({...card,cardId:remap('cards',card.cardId),referenceIds:card.referenceIds.map(id=>remap('assets',id)),sourceAssetId:card.sourceAssetId&&remap('assets',card.sourceAssetId),portraitAssetId:card.portraitAssetId&&remap('assets',card.portraitAssetId),portraitAssetIds:card.portraitAssetIds?.map(id=>remap('assets',id))});
 const snapshot=(s:Job['snapshot'])=>({...remapSeriesFinalSnapshot(s,planIds),...(s.professionalSubject?{professionalSubject:{...s.professionalSubject,cardId:remap('cards',s.professionalSubject.cardId)}}:{}),...(s.additionalIdentities?{additionalIdentities:s.additionalIdentities.map(remapIdentity)}:{}),...(s.bodyTemplate?{bodyTemplate:{...s.bodyTemplate,id:remap('templates',s.bodyTemplate.id)}}:{}),...(s.generationRecipe?{generationRecipe:{...s.generationRecipe,id:remap('templates',s.generationRecipe.id)}}:{}),inputs:s.inputs&&{...s.inputs,...(s.inputs.otherReferences?{otherReferences:s.inputs.otherReferences.map(group=>({...group,assetIds:group.assetIds.map(id=>remap('assets',id))}))}:{}),...(s.inputs.bodyTemplateId?{bodyTemplateId:remap('templates',s.inputs.bodyTemplateId)}:{}),...(s.inputs.generationRecipeId?{generationRecipeId:remap('templates',s.inputs.generationRecipeId)}:{}),...(s.inputs.extraWhiteIds?{extraWhiteIds:s.inputs.extraWhiteIds.map(id=>remap('assets',id))}:{}),...(s.inputs.extraDecomposeIds?{extraDecomposeIds:s.inputs.extraDecomposeIds.map(id=>remap('assets',id))}:{}),...(s.inputs.additionalCardIds?{additionalCardIds:s.inputs.additionalCardIds.map(id=>remap('cards',id))}:{}),...(s.inputs.extraSourceIds?{extraSourceIds:s.inputs.extraSourceIds.map(id=>remap('assets',id))}:{}),decomposeId:s.inputs.decomposeId&&remap('assets',s.inputs.decomposeId),whiteId:s.inputs.whiteId&&remap('assets',s.inputs.whiteId),sketchId:s.inputs.sketchId&&remap('assets',s.inputs.sketchId),depthId:s.inputs.depthId&&remap('assets',s.inputs.depthId)},sourceId:s.sourceId&&remap('assets',s.sourceId),initialSourceId:s.initialSourceId&&remap('assets',s.initialSourceId),parentCreationId:s.parentCreationId&&remap('creations',s.parentCreationId),modificationReferences:s.modificationReferences?.map(r=>({...r,assetId:remap('assets',r.assetId)})),identity:s.identity&&{...s.identity,cardId:remap('cards',s.identity.cardId),referenceIds:s.identity.referenceIds.map(id=>remap('assets',id)),portraitAssetId:s.identity.portraitAssetId&&remap('assets',s.identity.portraitAssetId),portraitAssetIds:s.identity.portraitAssetIds?.map(id=>remap('assets',id)),sourceAssetId:s.identity.sourceAssetId&&remap('assets',s.identity.sourceAssetId)}});
 const counts:Record<string,number>={};
 if(restoreLookDraft&&m.portraitLookDraft){
  if(Object.values(maps).some(map=>[...map].some(([old,id])=>old!==id)))throw Error('恢复草稿需要原始参考编号，请在空资料中恢复');
  const s=m.portraitLookDraft;
  const restoredPlan=s.draft.storyboard&&planIds.get(s.draft.storyboard.id);
  if(restoredPlan&&restoredPlan!==s.draft.storyboard?.id)
   throw Error('含正式片的副本不能作为原编号的工作台草稿恢复，请使用保留现有');
  if(s.pending.length)throw Error('备份含未完成的人像风格操作，请先完成原操作查询并重新导出');
  ops.push({table:'meta',id:lookDraftId,update:row=>{
   if(row)throw Error('已有权威草稿，无法覆盖。请在空资料中恢复');
   const restored={...s,prefs:cleanPrefs(s.prefs),epoch:crypto.randomUUID(),colorRevision:crypto.randomUUID()};
   advanceLedgerRevision(s,restored);
   return {id:lookDraftId,value:restored};
  }});counts.lookDraft=1;
 }
 for(const mkr of m.colorMigration??[]){const {id,...value}=mkr;ops.push({table:'meta',id,update:existing=>existing??{id,value}});}

 const restoredCreations=m.creations.filter(c=>policy!=='keep'||!existing.creations.has(c.id));
 const keptParentIds=new Set(restoredCreations.flatMap(c=>
  policy==='keep'&&c.parentId&&existing.creations.has(c.parentId)?[c.parentId]:[]));
 const linkedCreations=[...restoredCreations,...m.creations.filter(c=>keptParentIds.has(c.id))];
 const jobsById=new Map(m.jobs.map(job=>[job.id,job]));
 const linkedJobIds=new Set(linkedCreations.map(c=>c.jobId).filter(safeId));
 // Format 3 can contain ordinary works alongside its separately validated series.
 for(const id of linkedJobIds){
  const kept=policy==='keep'&&existing.jobs.has(id)?jobsById.get(id):undefined;
  const binding=kept&&archivedWorkJobBinding(kept);
  ops.push({table:'jobs',id:remap('jobs',id),update:(row:Job|undefined)=>{
   // An old work can lack a job in the ZIP. An occupied destination cannot
   // supply that missing history, and a copied job must get its planned ID.
   if(binding? !row||!sameData(archivedWorkJobBinding(row),binding):row!==undefined)
    throw Error('恢复期间作品关联任务已变化或被占用，请重新导入');
  }});
 }
 const workImageIds=new Set(linkedCreations.map(c=>c.assetId));
 const archivedAssetIds=new Set(workImageIds);
 for(const creation of linkedCreations){
  for(const id of requireArchivedReferenceIds(creation.actualReferenceIds,'backup'))archivedAssetIds.add(id);
 }
 const archivedReferenceConflict=()=>new Error('恢复期间目标作品或归档参考已变化，请重新导入');
 const imagesById=new Map(m.images.map(image=>[image.id,image]));
 const assetsById=new Map(m.assets.map(asset=>[asset.id,asset]));
 // Both the work's own image and each archived attachment must still resolve at commit.
 for(const id of archivedAssetIds){
  const target=remap('assets',id);
  if(policy==='keep'&&existing.assets.has(id)){
   const expected=imagesById.get(id)!;
   const workImage=workImageIds.has(id)?assetsById.get(id):undefined;
   ops.push({table:'assets',id:target,update:(row:AssetMeta|undefined)=>{
    if(!row||workImage&&(row.kind!==workImage.kind||row.creationId!==workImage.creationId))throw archivedReferenceConflict();
   }},{table:'images',id:target,verifyContent:async row=>{
     if(!row?.blob||await sha256(new Uint8Array(await row.blob.arrayBuffer()))!==expected.hash)
      throw archivedReferenceConflict();
    }});
  }else{
   for(const table of ['assets','images'] as const)ops.push({table,id:target,update:row=>{
    if(row)throw archivedReferenceConflict();
   }});
  }
 }

 const guardNewSeriesRow=(table:'images'|'assets'|'jobs'|'creations',id:string)=>{
  if(projected)ops.push({table,id,update:row=>{
   if(row)throw Error('正式片备份的目标资料已改变，请重新导入');
  }});
 };
 for(const table of ['assets','cards','templates','jobs','creations'] as const){counts[table]=0;for(const v of m[table]){
  if(policy==='keep'&&existing[table].has(v.id)){
   if(table==='creations')ops.push({table,id:v.id,update:(row:Creation|undefined)=>{
    if(!row)throw archivedReferenceConflict();
    const references=requireArchivedReferenceIds(row.actualReferenceIds,'backup');
    if(keptParentIds.has(v.id)){
     const incoming=v as Creation;
     const expected=requireArchivedReferenceIds(incoming.actualReferenceIds,'backup');
     if(!sameData(archivedCreationBinding(row,references),archivedCreationBinding(incoming,expected)))
      throw archivedReferenceConflict();
    }
   }});
   continue;
  }
  let value:any={...v,id:remap(table,v.id)};
  if(table==='assets'){value.creationId=value.creationId&&remap('creations',value.creationId);const marker=categoryRestore.markers.get(v.id);if(marker)value.categoryReverseMaterial=marker;const i=m.images.find(i=>i.id===v.id)!;guardNewSeriesRow('images',value.id);ops.push({table:'images',value:{id:value.id,blob:new Blob([files[i.path] as BlobPart],{type:i.mime}),thumb:new Blob([files[i.thumbPath] as BlobPart],{type:'image/webp'})}});}
  if(table==='cards'){value.sourceIds=value.sourceIds.map((id:string)=>remap('assets',id));value.mainSourceId=remap('assets',value.mainSourceId);if(value.faceDesign)value.faceDesign={...value.faceDesign,assetId:remap('assets',value.faceDesign.assetId),creationId:remap('creations',value.faceDesign.creationId)};value.referenceAssetIds=value.referenceAssetIds?.map((id:string)=>remap('assets',id));value.versions=value.versions.map((x:any)=>({...x,assetId:remap('assets',x.assetId)}));}
  if(table==='templates'&&value.coverAssetId){value.coverAssetId=remap('assets',value.coverAssetId);}
  if(table==='jobs'){value.preparationKey=undefined;value.dependencies=value.dependencies?.map((d:any)=>({...d,jobId:remap('jobs',d.jobId)}));value.retryOf=value.retryOf&&remap('jobs',value.retryOf);value.snapshot=snapshot(value.snapshot);value.importedArtStyle=snapshotArtNeedsApproval(value.snapshot)?true:undefined;value.resultIds=value.resultIds.map((id:string)=>remap('assets',id));value.characterTargetId=value.characterTargetId&&remap('cards',value.characterTargetId);if(policy==='copy'){if(!groups.has(value.groupId))groups.set(value.groupId,uid());value.groupId=groups.get(value.groupId);}if(['queued','loading','reversing','generating'].includes(value.status)){value.status='interrupted';value.stage='从备份恢复，需手动核对原任务；无法核对时请勿重发';}}
  if(table==='creations'){
   value.snapshot=snapshot(value.snapshot);
   value.assetId=remap('assets',value.assetId);
   value.jobId=remap('jobs',value.jobId);
   value.parentId=value.parentId&&remap('creations',value.parentId);
   value.actualReferenceIds=requireArchivedReferenceIds(value.actualReferenceIds,'backup').map(id=>remap('assets',id));
   if(!projected)ops.push({table,id:value.id,update:row=>{if(row)throw archivedReferenceConflict();}});
  }
  if(projected&&(table==='assets'||table==='jobs'||table==='creations')){
   projected[table].set(v.id,value);
   if(table!=='jobs'||!linkedJobIds.has(v.id))guardNewSeriesRow(table,value.id);
  }
  ops.push({table,value});counts[table]++;
 }}
 if(projected)ops.push(...await prepareSeriesFinalRestore(m.seriesFinal,{policy,planIds,remap,projected:{
  assets:[...projected.assets.values()],jobs:[...projected.jobs.values()],creations:[...projected.creations.values()],
  imageIds:projected.imageIds
 }}));
 await db.write(ops);if(prefs.quick.inputs?.bodyTemplateId)prefs.quick.inputs.bodyTemplateId=remap('templates',prefs.quick.inputs.bodyTemplateId);if(prefs.quick.inputs?.generationRecipeId)prefs.quick.inputs.generationRecipeId=remap('templates',prefs.quick.inputs.generationRecipeId);if(prefs.quick.inputs?.additionalCardIds)prefs.quick.inputs.additionalCardIds=prefs.quick.inputs.additionalCardIds.map(id=>remap('cards',id));prefs.quick.characterId=remap('cards',prefs.quick.characterId);prefs.quick.reverseTemplateId=remap('templates',prefs.quick.reverseTemplateId);prefs.quick.modificationReferences=prefs.quick.modificationReferences?.map(r=>({...r,assetId:remap('assets',r.assetId)}));prefs.defaultContinueId=remap('templates',prefs.defaultContinueId);prefs.maintenance=false;return {counts,prefs};
}
