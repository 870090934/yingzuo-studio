import {workspaceParameterLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {initialConfig,changeFoundation,preview,validateChoice} from '../shared/configurator';
import {listArtSchemeDefinitions,listProfessionalDirectory} from '../shared/professional-directory';
import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs,otherReferenceName} from '../shared/preparation';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {CATEGORY_GROUPS} from '../shared/category-reverse-preview';
import {categoryRecipes} from '../shared/category-reverse-recipes';
import {ART_STYLE_ID} from '../shared/art-style/catalog';
import {readStoryboardPlan,assertStoryboardEdit,emptyStoryboardShot,storyboardFacts} from '../shared/storyboard';
import {templateSaveDigest,type TemplateSaveSource} from '../shared/template-save';
import {guardOrdinaryReferenceAssets} from './asset-access';
import {compileQuickCombination,mergeQuickCombination} from './professional-combo';
import {publicChatReference,readDirectorChatContext,readDirectorChatDetail,templateEntry} from './director-chat-context';
import {readAssetRelations} from './asset-relations';
import {templateContentHash} from './p06-recipe-source';
import {seriesFinalCreationVersion} from './series-final';
import {readDirectorConfigView} from './director-config';
import {preferencesWithDefaults} from './preferences';
import type {FrozenRecipePreview,FrozenRecipeReceipt,FrozenTextSource} from '../shared/creation-restore';
import type {DirectorActionCard,DirectorChange,DirectorChatTarget} from '../shared/director-chat';
import type {AssetMeta,Preferences,Template,WorkbenchDraft} from '../shared/types';
import type {DraftStore} from './draft';
import type {Store} from './store';
import {isQuickRecipeKind,quickRecipeKinds,quickRecipeOptions,quickRecipeLabels} from '../shared/quick-recipes';
import type {CategoryBatch} from '../shared/category-reverse-host';
import type {ShotBudget} from '../shared/prompt-budget';

type Scope=Pick<DirectorChatTarget,'projectId'|'conversationId'>;

export type BusinessState={draft?:WorkbenchDraft;prefs?:Preferences;colorRevision?:string};
type Guards=Parameters<Store['write']>[0];
type Dict=Record<string,unknown>;
type Rpc=(message:Record<string,unknown>)=>Promise<any>;
type Receipt=NonNullable<DirectorActionCard['receipt']>;
type DraftUndo={original:WorkbenchDraft;committed:WorkbenchDraft;character:string};
type BusinessJournal={owner:string;cards:DirectorActionCard[];draftUndos?:Record<string,DraftUndo>};
export type PreparedAction={
 title:string;level:2|3|4;changes:DirectorChange[];blocked?:string;quote?:DirectorActionCard['quote'];
 taskKey?:DirectorActionCard['taskKey'];
 taskCount?:number;
 commit:(selection:string[],check:()=>void)=>Promise<Receipt>;
 undo?: (check:()=>void)=>Promise<Receipt>;
 draftUndo?:()=>DraftUndo|undefined;
};
export class DirectorQueueRejected extends Error {}
export type BusinessTool={id:string;description:string;level:1|2|3|4;input:string;
 invoke:(args:Dict,context:Invocation)=>Promise<unknown>};
export type PromptTransfer={mode:'append'|'replace';draft:string|undefined;characterId:string};
type Invocation={scope:Scope;turnId:string;allowWorkbench:boolean;autoSavePlans?:boolean;promptTransfer?:PromptTransfer;
 maxTaskImages?:number;rpc:Rpc;check:()=>void};
export type DirectorBusinessAction=Pick<BusinessTool,'id'|'description'|'input'>&{
 level:2|3|4;prepare:(args:Dict,context:Invocation)=>Promise<PreparedAction>;
};

export function directorObject(value:unknown):Dict{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('工具参数必须是对象');
 return value as Dict;
}
export function directorText(value:unknown,max=120,optional=false):string{
 if(value===undefined&&optional)return '';
 if(typeof value!=='string'||value.length>max||!value.trim())throw Error('工具参数为空或超出长度限制');
 return value.trim();
}
export function directorId(value:unknown):string{
 const id=directorText(value);
 if(!/^[\w.-]+$/.test(id))throw Error('业务编号格式无效');
 return id;
}
const compare=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
const matches=(query:string,...values:(string|undefined)[])=>!query||values.some(v=>v?.toLocaleLowerCase().includes(query));
const view=(value:unknown)=>typeof value==='string'?value:JSON.stringify(value??null);
const label=(id:string,label:string,before:unknown,after:unknown):DirectorChange=>({id,label,before:view(before),after:view(after)});
function checkAsset(asset:AssetMeta|undefined,revision?:string){
 if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||(revision!==undefined&&String(asset.createdAt)!==revision))
  throw Error('素材无权发送给模型、已删除或版本变化');
 return asset;
}

export function createDirectorBusiness(db:Store,readLocal:()=>Promise<BusinessState>,drafts:DraftStore,
 broadcast:()=>Promise<unknown>,extra:DirectorBusinessAction[]=[]){
 const tools=new Map<string,BusinessTool>();
 const pending=new Map<string,{owner:string;card:DirectorActionCard;action:PreparedAction;rpc:Rpc;toolId:string}>();
 const undoing=new Set<string>();
 const scopeKey=(scope:Scope)=>JSON.stringify([scope.projectId,scope.conversationId]);
 const key=(scope:Scope)=>'director:business:'+scope.conversationId;
 async function journal(scope:Scope){
  const row=(await db.get('meta',key(scope)))?.value as BusinessJournal|undefined;
  return row?.owner===scopeKey(scope)?row:undefined;
 }
 const list=async(scope:Scope)=>{
  const row=await journal(scope);
  if(!row)return [];
  return row.cards.map(card=>{
   const available=pending.has(card.id)&&card.expiresAt>Date.now();
   if(card.status==='applying'&&!pending.has(card.id))return {...card,status:'unknown' as const};
   if(card.status==='preview'&&!available)return {...card,blocked:card.blocked??'预览已失效，请重新准备'};
   return {...card,canUndo:card.canUndo&&(available||!!row.draftUndos?.[card.id])};
  });
 };
 async function persist(scope:Scope,card:DirectorActionCard,undo?:DraftUndo){
  const owner=scopeKey(scope);
  await db.mutate('meta',key(scope),row=>{
   const previous=row?.value as BusinessJournal|undefined;
   if(previous&&previous.owner!==owner)throw Error('会话与操作回执不匹配');
   const cards=[...(previous?.cards??[]).filter(item=>item.id!==card.id),card].slice(-30);
   const draftUndos=Object.fromEntries(cards.flatMap(item=>{
    const entry=item.id===card.id&&undo?undo:previous?.draftUndos?.[item.id];
    return item.status==='recorded'&&entry?[[item.id,entry]]:[];
   }));
   return {id:key(scope),value:{owner,cards,draftUndos} satisfies BusinessJournal};
  });
 }
 async function stage(toolId:string,action:PreparedAction,context:Invocation){
  context.check();
  const now=Date.now(),owner=scopeKey(context.scope);
  for(const [id,item] of pending)if(item.card.expiresAt<=now&&item.card.status!=='applying')pending.delete(id);
  if([...pending.values()].filter(item=>item.owner===owner&&item.card.status==='preview').length>=8)
   throw Error('待确认的预览过多，请先处理现有预览');
  const card:DirectorActionCard={id:crypto.randomUUID(),turnId:context.turnId,title:action.title,level:action.level,changes:action.changes,
   status:'preview',createdAt:now,expiresAt:now+10*60_000,canUndo:!!(action.undo||action.draftUndo),blocked:action.blocked,quote:action.quote,taskKey:action.taskKey};
  pending.set(card.id,{owner,card,action,rpc:context.rpc,toolId});
  await persist(context.scope,card);
  const directPrompt=toolId==='prompt_change'&&context.promptTransfer!==undefined;
  if((directPrompt||action.level===2&&context.autoSavePlans===true)&&!card.blocked){
   context.check();
   const receipt=await confirm(context.scope,card.id,card.changes.map(row=>row.id),undefined,false,
    directPrompt?context.check:undefined);
   return {state:receipt.status,title:card.title,receipt:receipt.receipt,blocked:receipt.blocked};
  }
  return {state:'需用户确认',actionId:card.id,title:card.title,changes:card.changes.map(row=>row.label),blocked:card.blocked};
 }
 function add(tool:BusinessTool){
  if(tools.has(tool.id))throw Error('重复的导演工具编号');
  tools.set(tool.id,tool);
 }
 function read(id:string,description:string,input:string,invoke:BusinessTool['invoke']){
  add({id,description,level:1,input,invoke});
 }
 function propose(id:string,description:string,input:string,level:2|3|4,
  prepare:(args:Dict,context:Invocation)=>Promise<PreparedAction>){
  add({id,description,input,level,invoke:async(args,context)=>stage(id,await prepare(args,context),context)});
 }
 async function draftChange(title:string,basis:BusinessState,entries:{row:DirectorChange;apply:(draft:WorkbenchDraft)=>void;guards?:Guards}[]){
  const original=basis.draft??{},character=basis.prefs?.quick?.characterId??'';
  let committed:WorkbenchDraft|undefined;
  return {
   title,level:3 as const,changes:entries.map(entry=>entry.row),
   async commit(selection,check){
    const next=structuredClone(original),chosen=entries.filter(entry=>selection.includes(entry.row.id));
    for(const entry of chosen)entry.apply(next);
    const saved=await drafts.save(next,original,undefined,character,undefined,undefined,check,chosen.flatMap(entry=>entry.guards??[]));
    if(!saved.saved)throw Error('草稿已变化，请重新读取并生成预览');
    committed=saved.draft;
    await broadcast().catch(()=>undefined);
    return {label:'已更新工作台草稿',id:crypto.randomUUID()};
   },
   draftUndo:()=>committed?{original,committed,character}:undefined,
  } satisfies PreparedAction;
 }
 async function restoreDraft(undo:DraftUndo){
  const {original,committed,character}=undo;
  if(!compare((await readLocal()).draft,committed))throw Error('草稿已修改，无法安全撤销这次变更');
  const restored=structuredClone(original);
  if(committed.storyboard&&restored.storyboard&&!compare(committed.storyboard,restored.storyboard))
   restored.storyboard.revision=committed.storyboard.revision+1;
  await drafts.restoreExact(restored,committed,character,()=>{});
  await broadcast().catch(()=>undefined);
  return {label:'已撤销工作台改动',id:crypto.randomUUID()};
 }
 async function requireCurrent(context:Invocation){
  if(!context.allowWorkbench)throw Error('已关闭自动感知，请在对话设置中启用后重试');
  const live=await readLocal();
  context.check();
  return live;
 }
 async function library(owner:string){
  const base=Object.hasOwn(workspaceParameterLibraries,owner)?workspaceParameterLibraries[owner]:undefined;
  if(!base)throw Error('该目录没有可读取的参数定义');
  const row=(await db.get('meta','parameter-library:'+owner))?.value as SavedParameters|undefined;
  if(row)validateSavedParameters(row);
  return {definition:row?.config.library??base,config:row?.config,revision:row?.version??0};
 }

 read('workbench','读取当前创作、已选素材和采用的配置；支持聚焦某一项','{query?:文字, detail?:true}',async(args,context)=>{
  const live=await requireCurrent(context);
  const query=directorText(args.query,120,true).toLocaleLowerCase();
  const {adopted}=await readDirectorChatContext(db,live,undefined,{selectedOnly:true});
  const eligible=adopted.filter(row=>row.kind!=='asset'||(row.canAttach!==false&&row.selected===true));
  const found=eligible.filter(row=>matches(query,row.name,row.description,row.id)).slice(0,12);
  return {batch:live.draft?.batch??live.prefs?.quick?.batch,selected:await Promise.all(found.map(async row=>({
   ...publicChatReference(row),...(args.detail===true&&query?{detail:(await readDirectorChatDetail(db,row))?.slice(0,1600)}:{}),
  }))),more:eligible.length>found.length};
 });
 read('quick_recipe','从快速配置按真实名称和版本查找身材配方、生图配方或反推配方，包括未采用的配方',
  '{name:配方名称（可附 v1 等版本）, kind?:body|generation|reverse}',async(args,context)=>{
   await requireCurrent(context);
   const kind=args.kind;
   if(kind!==undefined&&!isQuickRecipeKind(kind))throw Error('请选择快速配置中的身材、生图或反推配方');
   const name=directorText(args.name,120);
   const normalize=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase();
   const query=normalize(name),suffix=query.match(/^(.*?)[\s·]*v([1-9]\d*)$/i);
   const templates=await db.all('templates');
   const options=(kind===undefined?quickRecipeKinds:[kind]).flatMap(type=>quickRecipeOptions(templates,type));
   const found=options.filter(row=>normalize(row.name)===query||
    !!suffix&&normalize(row.name)===suffix[1]?.trim()&&String(row.version)===suffix[2]);
   const references=found.map(row=>({...publicChatReference(templateEntry(row)),templateKind:row.kind}));
   if(!found.length)return {status:'missing',message:'找不到该名称及版本的'+(kind?quickRecipeLabels[kind]:'快速配方')+'，请核对快速配置中的名称。'};
   if(found.length>1)return {status:'ambiguous',message:'配方重名，请先确认要用哪一条。',matches:references.slice(0,12)};
   return {status:'found',recipe:references[0],templateKind:references[0].templateKind};
 });
 read('search','查询素材、历史作品、人物卡、配方、已归档反推结果及任务','{query?:文字, kind?:asset|card|template|job, offset?:整数}',async(args,context)=>{
  const query=directorText(args.query,120,true).toLocaleLowerCase(),offset=args.offset??0;
  if(!Number.isSafeInteger(offset)||Number(offset)<0||Number(offset)>10000)throw Error('搜索位置无效');
  const kind=args.kind;
  if(kind==='job'){
   const rows=(await db.all('jobs')).filter(row=>matches(query,row.id,row.kind,row.stage)).sort((a,b)=>b.createdAt-a.createdAt);
   return rows.slice(Number(offset),Number(offset)+12).map(row=>({id:row.id,kind:'job',revision:String(row.updatedAt),type:row.kind,status:row.status}));
  }
  if(!context.allowWorkbench&&kind==='template')throw Error('无权读取工作台配方，请在对话设置中启用感知工作台');
  const directory=await readDirectorChatContext(db,context.allowWorkbench?await readLocal():{});
  return [...directory.directory.values()].filter(row=>!(row.kind==='asset'&&row.canAttach===false)&&(kind===undefined||row.kind===kind)&&matches(query,row.name,row.description,row.id)&&
   (context.allowWorkbench||!['draft','professional','template'].includes(row.kind))).slice(Number(offset),Number(offset)+12).map(publicChatReference);
 });
 read('read_object','按编号及版本读已发现的素材用途、人物卡、配方、作品执行记录及反推结果；长配方可用 offset 续读',
  '{kind, id, revision, offset?:配方正文偏移}',async(args,context)=>{
  const id=directorId(args.id),kind=directorId(args.kind),revision=directorId(args.revision);
  if(kind==='template'){
   await requireCurrent(context);
   const template=await db.get('templates',id);
   if(!template||template.deletedAt!==undefined)throw Error('找不到可读取的配方，请重新查找');
   if(String(template.version)!==revision)throw Error('配方版本已变化，请重新查找');
   const offset=args.offset??0;
   if(typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>=Math.max(1,template.instruction.length))
    throw Error('配方正文偏移无效');
   const nextOffset=offset+1500;
   return {...publicChatReference(templateEntry(template)),detail:template.instruction.slice(offset,nextOffset),
    ...(nextOffset<template.instruction.length?{nextOffset}:{}),variables:offset?undefined:template.variables,ratio:template.ratio,templateKind:template.kind};
  }
  if(kind==='job'){
   const job=await db.get('jobs',id);
   if(!job||String(job.updatedAt)!==revision)throw Error('任务版本已变化，请重新查询');
   for(const asset of new Set([job.snapshot.sourceId,...(job.resultIds??[])]))if(asset)checkAsset(await db.get('assets',asset));
   return {id,revision,kind:job.kind,status:job.status,stage:job.stage,source:job.snapshot.sourceId,results:job.resultIds,
    provider:job.snapshot.provider,ratio:job.snapshot.ratio,reverse:job.reversePrompt,analysis:job.analysis,
    effectivePrompt:job.effectivePrompt,recipe:job.snapshot.reverseTemplate?.name};
  }
  const {directory}=await readDirectorChatContext(db,context.allowWorkbench?await readLocal():{},undefined,
   {selectedOnly:true,references:[{kind,id,revision}]});
  const row=directory.get(JSON.stringify([kind,id]));
  if(!row||row.revision!==revision||(!context.allowWorkbench&&['draft','professional'].includes(kind)))throw Error('对象已变化，请重新查询');
  if(kind==='asset')checkAsset(await db.get('assets',id),revision);
  const metadata=kind==='asset'?await db.get('assets',id):undefined;
  const card=kind==='card'?await db.get('cards',id):undefined;
  return {...publicChatReference(row),detail:(await readDirectorChatDetail(db,row))?.slice(0,4200),
   ...(metadata?{用途:metadata.collection,tags:metadata.tags,creationId:metadata.creationId}:{}),
   ...(card?{activeVersionId:card.activeVersionId,versions:card.versions.map(v=>({id:v.id,confirmed:v.confirmed})),
    selected:card.referenceAssetIds}:{})};
 });
 read('professional','查询专业目录、预设、参数解释、可选值、当前选择、动态层级和锁定','{owner?:专业库编号, field?:字段编号, query?:文字, offset?:整数}',async(args,context)=>{
  const query=directorText(args.query,120,true).toLocaleLowerCase();
  if(args.owner===undefined)return listProfessionalDirectory().filter(row=>matches(query,row.id,row.name,row.category)).map(({id,name,category})=>({id,name,category}));
  const owner=directorId(args.owner);
  if(owner===ART_STYLE_ID)return listArtSchemeDefinitions().filter(row=>matches(query,row.presetId,row.name)).slice(0,3);
  if(owner==='portrait-look'){
   const result=await context.rpc({op:'portraitLook.open',schema:1});
   return {looks:result.looks.filter((row:{id:string;title:string;category:string})=>matches(query,row.id,row.title,row.category))
    .slice(0,8).map(({id,revision,title,category,availability}:import('../shared/portrait-look').LookSummary)=>({id,revision,title,category,availability}))};
  }
  const {definition,config,revision}=await library(owner),offset=Number.isSafeInteger(args.offset)?Math.max(0,Number(args.offset)):0;
  if(args.field!==undefined){
   const field=definition.variables.find(row=>row.id===directorId(args.field));
   if(!field)throw Error('未找到字段');
   const {options,id,name,scope,selection_type,allow_custom,number,parent_variable,active_options}=field;
   return {owner,libraryVersion:definition.version,ownerRevision:revision,id,name,scope,selection_type,allow_custom,number,parent_variable,
    active_options,locked:config?.lockedVariables?.includes(field.id)??false,explanation:field.description??field.control_content,
    usage:field.usage_tips,notes:field.technical_notes,
    selected:config?.choice.selections[id],custom:config?.choice.custom_values[id],totalOptions:options.length,
    options:options.filter(v=>matches(query,v.id,v.name)).slice(offset,offset+8)
     .map(option=>({id:option.id,name:option.name,description:option.description,effect:option.visual_effect,
      usage:option.recommended_usage,notes:option.technical_notes}))};
  }
  return {owner,libraryVersion:definition.version,ownerRevision:revision,name:definition.name,locks:config?.lockedVariables??[],
   presets:definition.presets.filter(row=>matches(query,row.id,row.name)).slice(offset,offset+12).map(({id,name,category})=>({id,name,category})),
   fields:definition.variables.filter(row=>matches(query,row.id,row.name)).slice(offset,offset+16).map(({id,name,scope})=>({id,name,scope}))};
 });
 read('storyboard','读取系列分镜、当前计划和镜头锁定','{}',async(_,context)=>(await requireCurrent(context)).draft?.storyboard??null);
 read('work_lineage','验收成片前读取指定作品的冻结配置、实际参考用途和有效提示词；只提供文字证据，像素须另获授权',
  '{assetId, revision, detail?:true, offset?:整数}',async args=>{
   const id=directorId(args.assetId),asset=checkAsset(await db.get('assets',id),directorId(args.revision));
   const creation=asset.creationId?await db.get('creations',asset.creationId):undefined;
   if(!creation||creation.assetId!==asset.id)throw Error('这张图片没有可核对的创作记录');
   const snapshot=creation.snapshot;
   const offset=Number.isSafeInteger(args.offset)&&Number(args.offset)>=0?Number(args.offset):0;
   const rows=[];
   for(const edge of await readAssetRelations(db,id)){
    if(edge.related.kind!=='asset')continue;
    const related=await db.get('assets',edge.related.id);
    if(!related||related.deletedAt!==undefined||isClassifiedAsset(related))continue;
    rows.push({id:related.id,revision:String(related.createdAt),name:edge.related.title,direction:edge.direction,
     usage:edge.purpose,evidence:edge.evidence});
   }
   const job=await db.get('jobs',creation.jobId);
   return {id,revision:String(asset.createdAt),creationId:creation.id,snapshotVersion:await seriesFinalCreationVersion(creation),
    backend:job?.snapshot.provider??snapshot.provider,ratio:snapshot.ratio,shot:snapshot.storyboard?.shot.purpose,
    preserve:snapshot.preserveFrom??snapshot.preserve,
    configs:snapshot.inputs?.parameters?.map(block=>({owner:block.id,name:block.name,preset:block.presetOrigin})),
    recipes:[snapshot.generationRecipe,snapshot.bodyTemplate,snapshot.template].filter(row=>!!row).map(row=>({id:row.id,name:row.name,version:row.version})),
    facts:snapshot.storyboard?.brief.facts,changes:snapshot.modifications,
    references:rows.slice(offset,offset+12),next:rows.length>offset+12?offset+12:null,
    ...(args.detail===true?{effectivePrompt:(creation.effectivePrompt??creation.prompt).slice(0,3400)}:{}),
    visualEvidence:'以上是任务记录。验收像素需附上这张成片和获准比较的参考图。'};
  });
 read('series_status','查询当前系列各镜成功、失败和待核对任务编号；按已确认失败补拍可引用原任务组',
  '{offset?:整数}',async(args,context)=>{
   const plan=(await requireCurrent(context)).draft?.storyboard;
   if(!plan)throw Error('当前没有系列分镜');
   const offset=Number.isSafeInteger(args.offset)&&Number(args.offset)>=0?Number(args.offset):0;
   const jobs=(await db.all('jobs')).filter(row=>row.snapshot.storyboard?.planId===plan.id);
   return {id:plan.id,version:plan.revision,name:plan.brief.name,facts:plan.brief.facts,next:plan.shots.length>offset+12?offset+12:null,
    shots:plan.shots.slice(offset,offset+12).map(shot=>({id:shot.id,purpose:shot.purpose,locked:shot.locked===true,
     jobs:jobs.filter(row=>row.snapshot.storyboard?.shot.id===shot.id).sort((a,b)=>b.createdAt-a.createdAt).slice(0,3)
      .map(row=>({id:row.id,groupId:row.groupId,state:row.status,revision:row.snapshot.storyboard!.revision,results:row.resultIds}))}))};
  });
 read('category_catalog','查找分类反推分类、子分支和已登记文字与图片配方','{query?:文字}',async args=>{
  const query=directorText(args.query,120,true).toLocaleLowerCase();
  return {groups:CATEGORY_GROUPS,recipes:query?categoryRecipes.filter(row=>matches(query,row.id,row.name)).slice(0,16)
   .map(({id,name,output,category,usage})=>({id,name,output,category,usage})):undefined};
 });
 read('knowledge_search','按创作问题检索已启用的专业知识和技能模块，只返回索引','{query}',async args=>{
  const query=directorText(args.query,120).toLocaleLowerCase();
  const {config}=await readDirectorConfigView(db);
  return config.modules.filter(row=>row.enabled&&matches(query,row.title,row.body,row.scope,...row.tags)).slice(0,12)
   .map(({id,version,title,kind,scope,tags})=>({id,version,title,kind,scope,tags}));
 });
 read('knowledge_read','按模块编号与版本读取已启用的专业知识或技能正文','{id, version, offset?}',async args=>{
  const id=directorId(args.id);
  const {config}=await readDirectorConfigView(db);
  const row=config.modules.find(module=>module.id===id&&module.enabled&&module.version===args.version);
  if(!row)throw Error('模块未启用或版本已变化，请重新检索');
  const offset=args.offset??0;
  if(typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>=row.body.length)throw Error('正文偏移无效');
  return {id,version:row.version,title:row.title,body:row.body.slice(offset,offset+1800),
   nextOffset:offset+1800<row.body.length?offset+1800:null};
 });
 read('memory_search','检索用户在创作记忆中保存的相关偏好、经验和作品记录','{query}',async(args,context)=>{
  const query=directorText(args.query,120).toLocaleLowerCase();
  const {config}=await readDirectorConfigView(db);
  return config.memories.filter(row=>(row.projectId===null||row.projectId===context.scope.projectId)&&
   matches(query,row.title,row.body,row.kind)).slice(0,5).map(row=>({...row,body:row.body.slice(0,800)}));
 });
 read('prompt_budget','核对当前已保存的工作台实际生图提示词和模型预算，返回自动精简结果和状态。不会提交任务',
  '{shotId?, view?:full|execution, offset?}',async(args,context)=>{
   const {draft={},prefs}=await requireCurrent(context),quick=preferencesWithDefaults(prefs).quick;
   const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode);
   if(!draft.inputs&&!quick.characterId)inputs.identity=false;
   const storyboard=(draft.batch??quick.batch)==='series'?draft.storyboard:undefined;
   if(storyboard&&typeof args.shotId!=='string')throw Error('请先指定需要核对的分镜编号');
   const [report]=await context.rpc({op:'agent.budget',request:{kind:'generate',provider:quick.provider,mode:quick.mode,
    ratio:quick.ratio,count:1,sourceId:draft.sourceId,prompt:draft.prompt,characterId:quick.characterId,inputs,
    preserveFrom:quick.preserveFrom,variables:quick.variables,modifications:quick.modifications,modificationReferences:quick.modificationReferences,
    batch:draft.batch??quick.batch,...(storyboard?{storyboard,storyboardShotIds:[args.shotId]}:{})}}) as ShotBudget[];
   if(!report)throw Error('当前没有可预检的生图内容');
   const {compilation,selectedModelOrUnknown,measured,outcome}=report;
   if(!compilation)return {selectedModelOrUnknown,measured,outcome};
   const {full,execution,...metrics}=compilation;
   const offset=args.offset??0;
   if(typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0)throw Error('正文偏移无效');
   const text=args.view==='full'?full:args.view==='execution'?execution:undefined;
   return {selectedModelOrUnknown,outcome,...metrics,...(text?{text:text.slice(offset,offset+1600),
    nextOffset:offset+1600<text.length?offset+1600:null}:{})};
  });

 propose('prompt_change','将最终正文写入工作台创作提示词。明确要求写入的当前回合直接采用并返回回执，其他修改先预览','{text:可直接使用的最终正文, append?:布尔}',3,async(args,context)=>{
  const basis=await requireCurrent(context),current=basis.draft?.prompt??'',text=directorText(args.text,12000);
  const transfer=context.promptTransfer;
  if(transfer&&(transfer.draft!==draftSignature(basis.draft)||transfer.characterId!==(basis.prefs?.quick?.characterId??'')))
   throw Error('工作台草稿已变化，请核对当前正文后重新下达写入指令');
  const append=transfer?transfer.mode==='append':args.append===true;
  const next=append&&current!==text?[current,text].filter(Boolean).join('\n\n'):text;
  return draftChange(transfer?(current&&append?'追加到创作提示词':'写入创作提示词'):'采用创作提示词',
   basis,[{row:label('prompt','创作提示词',current,next),
   apply:draft=>{draft.prompt=next;draft.promptEdited=true;delete draft.promptSourceId;}}]);
 });
 propose('add_reference','准备将指定版本的资产加入工作台参考分组','{id, revision, purpose:参考用途}',3,async(args,context)=>{
  const basis=await requireCurrent(context),id=directorId(args.id),revision=directorId(args.revision);
  const asset=checkAsset(await db.get('assets',id),revision);
  const name=otherReferenceName(directorText(args.purpose,24));
  const inputs=normalizeGenerationInputs(basis.draft?.inputs??basis.prefs?.quick?.inputs,basis.prefs?.quick?.mode);
  const groups=inputs.otherReferences??[],group=groups.find(row=>row.name===name);
  return draftChange('加入创作参考',basis,[{row:label('reference',name,group?.assetIds,asset.name+' · '+revision),
   guards:guardOrdinaryReferenceAssets([id]),apply:draft=>{
    const next=group?{...group,enabled:true,assetIds:[...new Set([...group.assetIds,id])]}:{name,enabled:true,assetIds:[id]};
    draft.inputs={...inputs,otherReferences:group?groups.map(row=>row.name===name?next:row):[...groups,next]};
   }}]);
 });
 propose('use_presets','准备将一个或多个专业预设编译并采用；按差异选用，保留字段锁','{picks:[{owner,libraryVersion,ownerRevision,presetId}]}',3,async(args,context)=>{
  const basis=await requireCurrent(context);
  if(!Array.isArray(args.picks)||!args.picks.length||args.picks.length>Object.keys(workspaceParameterLibraries).length)
   throw Error('请选择要组合的已登记预设');
  if((basis.draft?.batch??basis.prefs?.quick?.batch)==='series')throw Error('请从专业配置器核对逐镜采用范围');
  const picks=args.picks.map(value=>{
   const p=directorObject(value);
   return {library:{owner:directorId(p.owner),libraryVersion:directorText(p.libraryVersion),ownerRevision:p.ownerRevision},presetId:directorId(p.presetId)};
  });
  const {blocks,guards}=await compileQuickCombination(db,picks);
  const inputs=normalizeGenerationInputs(basis.draft?.inputs??basis.prefs?.quick?.inputs,basis.prefs?.quick?.mode);
  return draftChange('采用专业预设',basis,blocks.map(block=>({row:label(block.id,block.name,
    inputs.parameters?.find(row=>row.id===block.id)?.text,block.text),guards,
   apply:draft=>{draft.inputs={...inputs,...draft.inputs,parameters:mergeQuickCombination(draft.inputs?.parameters??inputs.parameters,[block])};}})));
 });
 propose('configure_field','调整并保存某个专业配置器的字段。专业配置器负责锁定、层级、冲突与编译规则','{owner, ownerRevision, libraryVersion, field, options:[选项编号], custom?:自定义文字}',3,
  async(args,context)=>{
   const id=directorId(args.owner),{definition,config,revision}=await library(id);
   if(args.ownerRevision!==revision||args.libraryVersion!==definition.version)throw Error('专业配置版本变化，请重新读取');
   const current=config??initialConfig(definition),field=definition.variables.find(item=>item.id===args.field);
   if(!field||current.lockedVariables?.includes(field.id))throw Error('专业字段不存在或已锁定');
   if(definition.repeat?.scope===field.scope&&field.scope)throw Error('请在专业配置器中明确选择重复层');
   if(!Array.isArray(args.options)||args.options.length>20)throw Error('选项列表无效');
   const ids=args.options.map(directorId);
   if(new Set(ids).size!==ids.length||ids.some(value=>!field.options.some(option=>option.id===value)))throw Error('包含该字段不支持的选项');
   const choice=changeFoundation(definition,current.choice,field,ids);
   if(args.custom!==undefined){
    if(!field.allow_custom)throw Error('该字段不允许自由输入');
    choice.custom_values[field.id]=directorText(args.custom,1500);
   }
   validateChoice(definition,choice);
   const built=preview(definition,choice,false,current.lockedVariables);
   if(built.issues.length||built.missing.length)throw Error([...built.missing,...built.issues].join('；'));
   if(current.lockedVariables?.some(key=>!compare(current.choice.selections[key],choice.selections[key])||
     !compare(current.choice.custom_values[key],choice.custom_values[key])))throw Error('调整会影响其他锁定字段');
   let actual:number|undefined;
   return {title:'保存专业参数配置',level:3,changes:[label(field.id,definition.name+' · '+field.name,
    preview(definition,current.choice,false,current.lockedVariables).text,built.text)],
    async commit(_,check){
     check();
     const changed=await context.rpc({op:'parameters.save',id,version:revision,config:{...current,preset:'',choice},readBack:true});
     actual=changed.version;
     return {label:'专业配置已保存 · 版本 '+actual,id};
    },
    async undo(check){
     if(actual===undefined)throw Error('没有可撤销的专业配置版本');
     check();
     const restored=await context.rpc({op:'parameters.save',id,version:actual,config:current,readBack:true});
     return {label:'已恢复专业配置 · 版本 '+restored.version,id};
    },
   };
  });
 propose('plan','保留一份可确认保存的规划草稿，供用户审阅。规划不修改工作台或调用模型','{title, text}',2,
  async(args)=>{
   const title=directorText(args.title,80),text=directorText(args.text,12000),id=crypto.randomUUID();
   return {title,level:2,changes:[label('plan','规划正文',undefined,text)],
    async commit(_,check){
     check();
     await db.put('meta',{id:'director:plan:'+id,value:{title,text,createdAt:Date.now()}});
     return {id,label:'规划草稿已保存'};
    },
    async undo(check){
     check();
     await db.remove('meta','director:plan:'+id);
     return {id,label:'已撤销规划草稿'};
    }};
  });
 propose('derive_work_recipe','从已完成作品的冻结正文派生新生图配方，同一个作品版本可追溯',
  '{creationId, snapshotVersion, section:panel|prompt, name}',3,async(args,context)=>{
   const creationId=directorId(args.creationId),version=directorId(args.snapshotVersion),name=directorText(args.name,80);
   if(args.section!=='panel'&&args.section!=='prompt')throw Error('请选择作品的面板正文或配方正文');
   const section=args.section;
   const frozen=await context.rpc({op:'creation.restore',request:{op:'read',creationId}}) as FrozenTextSource;
   if(frozen.version!==version||!frozen.sections.some(row=>row.id===section))throw Error('作品正文或冻结版本已变化');
   const source={creationId,version},operationId=crypto.randomUUID();
   const preview=await context.rpc({op:'creation.restore',request:{op:'recipe-preview',source,section,name}}) as FrozenRecipePreview;
   return {title:'从作品派生配方',level:3,changes:[label('recipe',name,undefined,preview.instruction)],
    async commit(_,check){
     check();
     const receipt=await context.rpc({op:'creation.restore',request:{op:'recipe-save',source,section,name,digest:preview.digest,operationId}}) as FrozenRecipeReceipt;
     if(!receipt?.recipeId)throw Error('派生配方保存结果待核对');
     return {label:'已从原作品派生配方 · v'+receipt.version,id:receipt.recipeId};
    }};
 });
 propose('save_recipe','准备保存生图或身材配方。可按现有版本编辑，也可保留原方案并创建衍生版本','{name, text, description?, category?, kind?:generation|body, sourceId?, version?, derive?:布尔}',3,async(args,context)=>{
  const sourceId=args.sourceId===undefined?undefined:directorId(args.sourceId);
  const source=sourceId?await db.get('templates',sourceId):undefined;
  if(sourceId&&(!source||source.deletedAt!==undefined||source.version!==args.version))throw Error('方案版本已改变');
  const kind=source?.kind??args.kind??'generation';
  if(kind!=='generation'&&kind!=='body')throw Error('此保存工具仅支持生图及身材配方');
  const name=directorText(args.name,80),instruction=directorText(args.text,12000),derive=args.derive===true;
  if(source?.createdAt===0&&!derive)throw Error('内置配方请另存衍生版本');
  const t:Template={...(source??{kind,description:'',category:'自定义',preserve:[],change:[],variables:[],mode:'prompt',
   ratio:'auto',count:1,identityStrategy:'selected',version:0,sortOrder:0,createdAt:0,updatedAt:0}),kind,name,instruction,
   id:derive?'':source?.id??'',isDefault:source?.isDefault===true&&!derive,
   ...(args.description!==undefined?{description:directorText(args.description,300,true)}:{}),
   ...(args.category!==undefined?{category:directorText(args.category,60)}:{})};
  const operationId=crypto.randomUUID();
  const lineage:TemplateSaveSource|undefined=source&&derive?{id:source.id,kind,version:source.version,digest:await templateContentHash(source)}:undefined;
  const digest=await templateSaveDigest(t,lineage);
  let saved:{id:string;version:number}|undefined;
  return {title:derive?'保存衍生配方':'保存创作配方',level:3,changes:[label('recipe',name,source?.instruction,instruction)],
   async commit(_,check){
    check();
    const reply=await context.rpc({op:'template.saveExact',key:{operationId,digest},template:t,derivedFrom:lineage});
    if(reply?.state!=='recorded')throw Error(reply?.reason??'配方保存结果待核对');
    saved=reply.receipt.stored;
    return {label:'配方已保存 · v'+saved!.version,id:saved!.id};
   },
   async undo(check){
    if(!saved)throw Error('没有可撤销的保存记录');
    const identity=saved;
    await db.mutate('templates',identity.id,current=>{
     check();
     if(!current||current.deletedAt!==undefined||current.version!==identity.version)throw Error('配方已更新，无法安全撤销');
     if(source&&!derive)return {...source,version:current.version+1,updatedAt:Date.now()};
     if(current.isDefault)throw Error('配方已设为默认，请先切换默认方案');
     return {...current,deletedAt:Date.now()};
    });
    await broadcast().catch(()=>undefined);
    return {label:'已撤销配方保存',id:identity.id};
   }};
 });
 propose('character_change','准备创建人物卡或修改已有人物卡名称、标签或描述','{id?, revision?, name, description?, tags?, sourceId?, sourceRevision?}',3,async(args,context)=>{
  const id=args.id===undefined?undefined:directorId(args.id);
  const old=id?await db.get('cards',id):undefined;
  if(id&&(!old||old.deletedAt!==undefined||String(old.updatedAt)!==args.revision))throw Error('人物卡已变化，请重新查询');
  const asset=old?undefined:checkAsset(await db.get('assets',directorId(args.sourceId)),directorId(args.sourceRevision));
  const name=directorText(args.name,80),description=args.description===undefined?old?.description??'':
   args.description===''?'':directorText(args.description,4000);
  const tags=Array.isArray(args.tags)?args.tags.slice(0,20).map(tag=>directorText(tag,80)):old?.tags??[];
  let saved:{id:string;updatedAt:number}|undefined;
  return {title:'保存人物卡',level:3,changes:[label('card','人物卡',old&&{name:old.name,description:old.description}, {name,description,tags,source:asset?.name})],
   async commit(_,check){
    check();
    if(asset)checkAsset(await db.get('assets',asset.id),String(asset.createdAt));
    saved=await context.rpc({op:'card.save',card:{...old,name,description,tags,sourceIds:old?.sourceIds??[asset!.id],
     mainSourceId:old?.mainSourceId??asset!.id},expectedUpdatedAt:old?.updatedAt});
    return {label:'人物卡已保存',id:saved!.id};
   },
   async undo(check){
    if(!saved)throw Error('没有可撤销的人物卡');
    const expected=saved;
    if(!old&&(await readLocal()).prefs?.quick?.characterId===expected.id)throw Error('人物卡正在工作台使用，无法撤销创建');
    await db.mutate('cards',expected.id,current=>{
     check();
     if(!current||current.deletedAt!==undefined||current.updatedAt!==expected.updatedAt)throw Error('人物卡已更新，无法安全撤销');
     return old?{...old,updatedAt:Math.max(Date.now(),current.updatedAt+1)}:{...current,deletedAt:Date.now()};
    });
    await broadcast().catch(()=>undefined);
    return {label:'已撤销人物卡保存',id:expected.id};
   }};
 });
 propose('storyboard_change','准备新建系列计划，编辑未锁定镜头或设置全组连续性和锁定项','{id?, revision?, name?, theme?, facts?:{scene?,look?,light?,effect?:{text,locked?}}, shots?:[{id?,purpose?,camera?,performance?,focus?,continuity?}]}',3,async(args,context)=>{
  const basis=await requireCurrent(context),old=basis.draft?.storyboard;
  if(old?args.id!==old.id||args.revision!==old.revision:args.id!==undefined)throw Error('分镜版本已变化，请先读取当前计划');
  if(args.shots!==undefined&&(!Array.isArray(args.shots)||!args.shots.length||args.shots.length>16)||!old&&args.shots===undefined)
   throw Error('请输入有效分镜');
  const shots=[...(old?.shots??[])];
  for(const value of (args.shots as unknown[]??[])){
   const row=directorObject(value),at=row.id===undefined?-1:shots.findIndex(s=>s.id===row.id);
   if(row.id!==undefined&&at<0)throw Error('找不到指定镜头');
   const shot={...(at<0?emptyStoryboardShot():shots[at])};
   for(const field of ['purpose','camera','performance','focus','continuity'] as const)
    if(row[field]!==undefined)shot[field]=directorText(row[field],800);
   if(at<0)shots.push(shot);else shots[at]=shot;
  }
  const brief={...(old?.brief??{name:'系列方案',theme:'',ratioLocked:false,facts:{}}),facts:{...old?.brief.facts},
   ...(args.name!==undefined?{name:directorText(args.name,80)}:{}),...(args.theme!==undefined?{theme:directorText(args.theme,800)}:{})};
  if(args.facts!==undefined)for(const [key,value] of Object.entries(directorObject(args.facts))){
   if(!Object.hasOwn(storyboardFacts,key))throw Error('全组连续性字段未登记');
   const k=key as keyof typeof storyboardFacts,previous=brief.facts[k],next=directorObject(value),text=directorText(next.text,1200);
   if(previous?.locked&&(text!==previous.text||next.locked===false))throw Error(storyboardFacts[k]+'已锁定，请在分镜内解锁');
   if(next.locked!==undefined&&typeof next.locked!=='boolean')throw Error('锁定设置无效');
   brief.facts[k]={text,locked:next.locked===true||previous?.locked===true};
  }
  const next=readStoryboardPlan({...old,schema:1,id:old?.id??crypto.randomUUID(),revision:(old?.revision??0)+1,brief,shots});
  assertStoryboardEdit(old,next);
  return draftChange('保存系列分镜',basis,[{row:label('storyboard','系列分镜',old&&{brief:old.brief,shots:old.shots},
   {brief:next.brief,shots:next.shots}),apply:draft=>{draft.storyboard=next;draft.batch='series';}}]);
 });

 for(const tool of extra)propose(tool.id,tool.description,tool.input,tool.level,tool.prepare);
 async function confirm(scope:Scope,id:string,selection:string[],maxCost?:number,undo=false,checkTurn?:()=>void){
  directorId(id);
  if(undo){
   const stored=await journal(scope),inverse=stored?.draftUndos?.[id];
   if(inverse){
    const record=stored!.cards.find(card=>card.id===id);
    if(!record||record.status!=='recorded'||undoing.has(id))throw Error('该操作当前无法撤销');
    undoing.add(id);
    try{
     const card={...record,status:'undone' as const,receipt:await restoreDraft(inverse)};
     pending.delete(id);
     await persist(scope,card);
     return card;
    }finally{undoing.delete(id);}
   }
  }
  const item=pending.get(id);
  if(!item||item.owner!==scopeKey(scope)||item.card.expiresAt<=Date.now())throw Error('操作预览已失效');
  const {card,action}=item;
  if(!undo){
   const {config}=await readDirectorConfigView(db);
   if(config.deniedTools.includes(item.toolId))throw Error('该工具已停用，请重新核对权限');
   if(checkTurn&&!config.settings.includeWorkbench)throw Error('工作台感知已关闭，请重新核对权限');
   if(action.taskCount&&action.taskCount>config.maxTaskImages)throw Error('本次任务数量超过当前导演权限');
  }
  if(undo?card.status!=='recorded'||!action.undo:card.status!=='preview'||!!card.blocked)throw Error('该操作当前无法执行');
  if(!undo&&(!Array.isArray(selection)||!selection.length||new Set(selection).size!==selection.length||
     selection.some(value=>!card.changes.some(row=>row.id===value))))throw Error('请先勾选要采用的变更');
  if(!undo&&card.level===4&&(!card.quote||!Number.isFinite(maxCost)||maxCost!<card.quote.amount))
   throw Error('任务费用未获确认或超出预算');
  checkTurn?.();
  card.status='applying';
  await persist(scope,card);
  const check=()=>{
   checkTurn?.();
   if(pending.get(id)!==item||item.card.status!=='applying'||item.card.expiresAt<=Date.now())throw Error('原操作授权已失效');
  };
  try{
   card.receipt=undo?await action.undo!(check):await action.commit(selection,check);
   card.status=undo?'undone':'recorded';
  }catch(error){
   card.status=error instanceof DirectorQueueRejected?'rejected':'unknown';
   card.blocked=error instanceof Error?error.message:'结果未知，请核对后再继续';
  }
  await persist(scope,card,card.status==='recorded'?action.draftUndo?.():undefined);
  return card;
 }
 const registeredTools=()=>[...tools.values()].map(({id,description,input,level})=>({id,description,input,level}));
 return {
  registeredTools,
  async invoke(name:string,raw:unknown,context:Invocation){
   context.check();
   const args=(raw===undefined||raw===null)?{}:directorObject(raw);
   const {config}=await readDirectorConfigView(db);
   context.check();
   if(name==='discover'){
    const query=directorText(args.query,120,true).toLocaleLowerCase();
    const available=registeredTools().filter(tool=>!config.deniedTools.includes(tool.id));
    const rows=available.filter(tool=>matches(query,tool.id,tool.description));
    return {tools:(rows.length?rows:available).slice(0,32)};
   }
   if(config.deniedTools.includes(name))throw Error('导演配置已停用该工具');
   const tool=tools.get(name);
   if(!tool)throw Error('此能力未注册，请先查找业务工具');
   const result=await tool.invoke(args,{...context,maxTaskImages:config.maxTaskImages});
   context.check();
   return result;
  },
  list,confirm,
  async tasks(scope:Scope,actionId:string,rpc:Rpc,control?:{id:string;operation:'cancel'|'reconcile'}):Promise<unknown>{
   let card=(await list(scope)).find(row=>row.id===actionId);
   if(!card||!['recorded','unknown'].includes(card.status)||card.level!==4)throw Error('没有已确认任务回执');
   if(!card.receipt&&card.status==='unknown'&&card.taskKey){
    const {id,sourceId}=card.taskKey;
    const receipt=sourceId?
     await rpc({op:'categoryReverse.request',request:{op:'query-operation',operationId:id,sourceAssetId:sourceId}}):
     (await db.get('meta','director:queue:'+id))?.value;
    if(!receipt)throw Error('未找到原提交的回执，结果仍待核对');
    card={...card,status:'recorded',blocked:undefined,receipt:{id,label:'已核对原任务回执',
     ...(sourceId?{categorySourceId:sourceId}:{jobIds:(receipt as {jobIds:string[]}).jobIds})}};
    await persist(scope,card);
   }
   if(!card.receipt)throw Error('没有已确认任务回执');
   if(card.receipt.categorySourceId){
    const sourceAssetId=card.receipt.categorySourceId;
    const operation=await rpc({op:'categoryReverse.request',request:{op:'query-operation',operationId:card.receipt.id,sourceAssetId}});
    const batches=await rpc({op:'categoryReverse.request',request:{op:'list',sourceAssetId}}) as CategoryBatch[];
    const batch=batches.find(item=>item.batchId===operation?.batchId);
    if(!batch)throw Error('没有匹配的分类反推批次');
    if(control){
     if(!['cancel','reconcile'].includes(control.operation))throw Error('任务控制操作未注册');
     const child=batch.children.find(row=>row.attempts.some(item=>item.attemptId===control.id));
     if(!child)throw Error('任务不在本次授权内');
     await rpc({op:'categoryReverse.request',request:{op:control.operation==='cancel'?'cancel':'check',
      batchId:batch.batchId,childId:child.childId,attemptId:control.id}});
     return this.tasks(scope,actionId,rpc);
    }
    const status={running:'generating',succeeded:'done',pendingCheck:'interrupted',queued:'queued',failed:'failed',cancelled:'cancelled'} as const;
    return batch.children.flatMap(child=>child.attempts.map(row=>({id:row.attemptId,kind:child.categoryId,
     stage:(row.preset?.name??child.categoryId)+(row.cancelRequested&&['running','pendingCheck'].includes(row.state)?' · 取消请求已记录':''),
     status:status[row.state],error:row.error,outputId:row.outputId,...(row.outputId?{relatedSourceId:sourceAssetId}:{})})));
   }
   const ids=card.receipt.jobIds??[];
   if(control){
    if(!ids.includes(control.id)||!['cancel','reconcile'].includes(control.operation))throw Error('任务不在本次授权内');
    const job=await db.get('jobs',control.id);
    if(job)await rpc({op:'job.'+control.operation,id:job.id,expectedAttempt:job.nativeId??job.nativeReverseId});
   }
   return Promise.all(ids.map(async id=>{
    const job=await db.get('jobs',id);
    return job&&{id,kind:job.kind,status:job.status,stage:job.stage,error:job.error,resultIds:job.resultIds};
   }));
  },
 };
}
export type DirectorBusiness=ReturnType<typeof createDirectorBusiness>;
