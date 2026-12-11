import type {CategoryBatch,CategoryDispatchPreview} from '../shared/category-reverse-host';
import {categoryRecipeById,categoryRecipePack} from '../shared/category-reverse-recipes';
import {ACTIVE_STATUSES,jobFingerprint,makeSnapshot,makeStoryboardSnapshots,reversePrompt,snapshotReferences} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs} from '../shared/preparation';
import {isQuickRecipeKind,quickRecipeLabels,type QuickRecipeKind} from '../shared/quick-recipes';
import type {CreateRequest,Job,PreparationKind,Snapshot,Template} from '../shared/types';
import {preferencesWithDefaults} from './preferences';
import {guardOrdinaryReferenceAssets} from './asset-access';
import {blobDigest,executionImageGuard} from './p06-dispatch';
import {prepareBudget} from './prompt-budget';
import {freezeAutomaticReferenceRatio} from './reference-ratio';
import {DirectorQueueRejected,directorId,directorObject,directorText,type BusinessState,type DirectorBusinessAction} from './director-business';
import {prepareProductionDraft} from './director-production-draft';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {checkCurrentPhotography} from './parameter-upgrade';
import type {DraftStore} from './draft';
import type {WorkbenchDraft} from '../shared/types';
import type {JobManager} from './jobs';
import type {Store} from './store';

const taskGroups:Record<string,PreparationKind>={reverse:'reverse',white:'white',sketch:'sketch',decompose:'decompose'};
const names:Record<string,string>={generate:'生成',edit:'修改这张',continue:'继续创作',reverse:'整体反推',white:'白模',sketch:'线稿',decompose:'元素拆解'};
const signature=(state:BusinessState)=>draftSignature([state.draft,state.prefs,state.colorRevision??'']);
const operationKey=(id:string)=>'director:queue:'+id;
export function directorExecutionActions(db:Store,readLocal:()=>Promise<BusinessState>,jobs:JobManager,
 enqueue:(requests:CreateRequest[],run:()=>Promise<Job[]>,preparation?:boolean)=>Promise<Job[]>,
 drafts:DraftStore,broadcast:()=>Promise<unknown>):DirectorBusinessAction[]{
 return [{
  id:'prepare_task',level:4,description:'生成、局部修改、整体反推、白模、线稿或元素拆解。需要先修改草稿再生图时，把改动和执行放在同一张 Codex 执行单',
  input:'{recipeOverrides?:{body?:{id,revision},generation?:{id,revision},reverse?:{id,revision}}（仅本次）, operation:generate|edit|continue|reverse|white|sketch|decompose, parentId?:作品编号, modifications?:要求, count?:1-6, shotIds?:镜头编号数组, retryGroupId?:失败任务组, changes?:{prompt?,append?,presets?:[{owner,libraryVersion,ownerRevision,presetId}],references?:[{id,revision,purpose}],reuse?:{assetId,revision,owners:[专业库编号]}}}',
  async prepare(args,context){
   if(!context.allowWorkbench)throw Error('请在对话设置中启用感知工作台资料');
   const operation=directorId(args.operation);
   if(!Object.hasOwn(names,operation))throw Error('执行能力未登记');
   const state=await readLocal(),prefs=preferencesWithDefaults(state.prefs),quick=prefs.quick;
   const id=crypto.randomUUID(),kind=Object.hasOwn(taskGroups,operation)?taskGroups[operation]:undefined;
   const localEdit=operation==='edit';
   if(args.changes!==undefined&&operation!=='generate')throw Error('合并修改仅适用于工作台生图；局部修改请填写修改要求');
   const proposal=args.changes===undefined?undefined:await prepareProductionDraft(db,state,args.changes);
   const draft=proposal?.draft??state.draft??{};
   const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode),batch=draft.batch??quick.batch;
   if(!draft.inputs&&!quick.characterId)inputs.identity=false;
   const [cards,templates,creations]=await Promise.all([db.all('cards'),db.all('templates'),db.all('creations')]);
   const overrides=new Map<QuickRecipeKind,Template>();
   const rawOverrides=args.recipeOverrides===undefined?{}:directorObject(args.recipeOverrides);
   for(const [kind,value] of Object.entries(rawOverrides)){
    if(!isQuickRecipeKind(kind)||!(kind==='reverse'?operation==='reverse':operation==='generate'))
     throw Error('该配方类型不能用于当前执行操作');
    const ref=directorObject(value),id=directorId(ref.id),revision=directorId(ref.revision);
    const recipe=templates.find(row=>row.id===id&&row.kind===kind&&row.deletedAt===undefined);
    if(!recipe)throw Error('找不到可用的'+quickRecipeLabels[kind]+'，请重新查找');
    if(String(recipe.version)!==revision)throw Error(quickRecipeLabels[kind]+'版本已变化，请重新查找');
    overrides.set(kind,recipe);
   }
   const body=overrides.get('body'),generation=overrides.get('generation'),reverse=overrides.get('reverse');
   if(body){
    inputs.bodyTemplateId=body.id;
    if(inputs.parameters?.some(block=>block.id==='female_body'))
     inputs.parameters=inputs.parameters.filter(block=>block.id!=='female_body');
   }
   if(generation){
    inputs.generationRecipeId=generation.id;
    if(!inputs.recipe){inputs.recipe=true;inputs.includePanelPrompt=false;}
    else if(!(draft.inputs??quick.inputs)?.generationRecipeId)inputs.includePanelPrompt=!!draft.prompt?.trim();
   }
   const count=args.count??quick.count;
   if(!Number.isSafeInteger(count)||Number(count)<1||Number(count)>6)throw Error('每次请选择 1–6 张');
   let shots=Array.isArray(args.shotIds)?args.shotIds.map(directorId):undefined;
   if(args.retryGroupId!==undefined){
    if(operation!=='generate'||batch!=='series'||!draft.storyboard)throw Error('补拍必须基于当前系列方案');
    const groupId=directorId(args.retryGroupId);
    const jobsForPlan=(await db.all('jobs')).filter(job=>job.snapshot.storyboard?.planId===draft.storyboard!.id);
    const group=jobsForPlan.filter(job=>job.groupId===groupId);
    if(!group.length)throw Error('原任务组不属于当前系列');
    const originalIds=new Set(group.map(job=>job.snapshot.storyboard!.shot.id));
    const planJobs=jobsForPlan.filter(job=>originalIds.has(job.snapshot.storyboard!.shot.id));
    const failed=group.filter(job=>job.status==='failed'&&job.snapshot.storyboard!.revision===draft.storyboard!.revision&&
     !planJobs.some(other=>other.id!==job.id&&other.snapshot.storyboard!.shot.id===job.snapshot.storyboard!.shot.id&&
      (other.status==='done'||other.status==='interrupted'||ACTIVE_STATUSES.has(other.status)))).map(job=>job.snapshot.storyboard!.shot.id);
    shots??=failed;
    if(!shots.length||shots.some(shot=>!failed.includes(shot)))throw Error('仅能补拍同一版本中已确认失败且尚无成功或待核对结果的镜头');
   }
   if(shots!==undefined&&(!shots.length||new Set(shots).size!==shots.length||shots.some(shot=>!draft.storyboard?.shots.some(row=>row.id===shot))))
    throw Error('所选镜头已变化，请重新选择');
   if(operation==='generate'&&batch==='series'&&!draft.storyboard)throw Error('请先保存当前系列分镜');
   if(operation==='generate'&&batch==='series'&&!shots?.length)throw Error('请明确选择要拍的镜头；可先读取系列镜头和状态');
   const continuing=operation==='continue';
   const request:CreateRequest=localEdit||continuing?{kind:'generate',provider:'codex',operation:localEdit?'edit':'create',
    ...(continuing?{mode:'reference' as const,referenceChoice:'current' as const,batch:'variants' as const}:{}),
    count:localEdit?1:Number(count),parentCreationId:directorId(args.parentId),modifications:directorText(args.modifications,8000)}:{
    kind:kind??'generate',provider:'codex',mode:quick.mode,sourceId:draft.sourceId,prompt:draft.prompt,characterId:quick.characterId,
    reverseTemplateId:reverse?.id??quick.reverseTemplateId,variables:reverse&&reverse.id!==quick.reverseTemplateId?
     Object.fromEntries(reverse.variables.map(field=>[field.key,field.defaultValue])):
     operation==='generate'&&overrides.size?{}:quick.variables,inputs,ratio:quick.ratio,count:kind?1:Number(count),batch:kind?'variants':batch,
    ...(kind||batch!=='series'?{}:{storyboard:draft.storyboard,storyboardShotIds:shots}),
   };
   const parent=request.parentCreationId?creations.find(row=>row.id===request.parentCreationId):undefined;
   if((localEdit||continuing)&&!parent)throw Error('原作品已不存在');
   const plan=kind?await jobs.freezePreparation(request,[kind],false,'codex'):undefined;
   if(reverse&&draftSignature(plan?.preparations[0]?.snapshot.reverseTemplate)!==draftSignature(reverse))
    throw Error('反推配方已变化，请重新预检');
   const snapshots=plan?plan.preparations.map(row=>row.snapshot):request.storyboard?
    makeStoryboardSnapshots(request,cards,templates,prefs,creations):[makeSnapshot(request,cards,templates,prefs,creations)];
   if(!snapshots.length)throw Error('没有可执行的镜头');
   const taskCount=snapshots.reduce((count,snapshot)=>count+(snapshot.storyboard||kind?1:snapshot.count),0);
   if(taskCount>(context.maxTaskImages??99))
    throw Error('本次任务数量超过导演权限设置');
   const guardVersions:Parameters<Store['write']>[0]=[];
   for(const snapshot of snapshots){
    if(!kind)await freezeAutomaticReferenceRatio(db,snapshot);
    const template=snapshot.generationRecipe?templates.find(row=>row.id===snapshot.generationRecipe!.id):snapshot.template;
    guardVersions.push(...await checkCurrentPhotography(db,template));
    await jobs.freezePalette(snapshot);
   }
   const budgets=await Promise.all(snapshots.map(snapshot=>kind==='reverse'?[]:Promise.all(
    Array.from({length:snapshot.storyboard||kind?1:snapshot.count},(_,index)=>prepareBudget(db,snapshot,{
     index:snapshot.storyboard?snapshot.storyboard.position-1:index,
    })))));
   const reports=budgets.flat().map(row=>row.report);
   const refs=[...new Set(snapshots.flatMap(snapshotReferences))];
   const [assets,images]=await Promise.all([
    Promise.all(refs.map(assetId=>db.get('assets',assetId))),
    Promise.all(refs.map(assetId=>db.get('images',assetId))),
   ]);
   if(assets.some(asset=>!asset||asset.deletedAt!==undefined))throw Error('预检参考图已失效');
   if(assets.some(asset=>asset&&isClassifiedAsset(asset)))throw Error('该分类素材须在工作台通过已授权的分类结果采用');
   if(images.some(image=>!image?.blob.size))throw Error('预检参考图文件已丢失');
   const guardImages=[...guardOrdinaryReferenceAssets(refs),
    ...await Promise.all(images.map(async image=>executionImageGuard(image!.id,await blobDigest(image!.blob))))];
   const blocked=snapshots.some(snapshot=>snapshot.provider!=='codex')?'本次任务没有锁定到 Codex，请重新预检。':
    reports.some(row=>row.outcome!=='within-local-limits')?'预检未通过，请检查提示词或参考图':undefined;
   const namesById=new Map(assets.map(asset=>[asset!.id,asset!.name]));
   const brief=snapshots.map((snapshot,index)=>{
    const refs=kind==='reverse'?snapshotReferences(snapshot).map(assetId=>({assetId,role:'source'})):
     budgets[index][0].report.orderedImages;
    return {镜头:snapshot.storyboard?.shot.purpose??index+1,画幅:snapshot.ratio,
     张数:snapshot.storyboard?1:snapshot.count,通道:snapshot.provider??'codex',
     提示词:kind==='reverse'?[reversePrompt(snapshot)]:budgets[index].map(row=>row.prompt),
     附件:refs.map(({assetId,role},position)=>({序号:position+1,名称:namesById.get(assetId),编号:assetId,通道角色:role,
      用途:role==='identity'?'人物身份参考':assetId===parent?.assetId?'局部修改底图':
       kind?'加工来源':snapshot.inputs?.source&&assetId===snapshot.sourceId?'主样片':
       snapshot.inputs?.source&&snapshot.inputs.extraSourceIds?.includes(assetId)?'附加样片':
       snapshot.inputs?.white&&(assetId===snapshot.inputs.whiteId||snapshot.inputs.extraWhiteIds?.includes(assetId))?'白模参考':
       snapshot.inputs?.sketch&&assetId===snapshot.inputs.sketchId?'线稿参考':
       snapshot.inputs?.depth&&assetId===snapshot.inputs.depthId?'深度图参考':
       snapshot.inputs?.decompose&&(assetId===snapshot.inputs.decomposeId||snapshot.inputs.extraDecomposeIds?.includes(assetId))?'拆解参考':
       snapshot.modificationReferences?.find(row=>row.assetId===assetId)?.instruction||
       snapshot.inputs?.otherReferences?.find(group=>group.enabled&&group.assetIds.includes(assetId))?.name||'已勾选的创作参考'})),
    };
   });
   const templateIds=new Set(snapshots.flatMap(s=>[s.template?.id,s.reverseTemplate?.id,s.generationRecipe?.id,s.bodyTemplate?.id]).filter(id=>!!id));
   const cardIds=new Set(snapshots.flatMap(s=>[s.identity?.cardId,...(s.additionalIdentities??[]).map(item=>item.cardId)]).filter(id=>!!id));
   for(const [table,rows,ids] of [['templates',templates,templateIds],['cards',cards,cardIds]] as const)
    for(const record of rows)if(ids.has(record.id))guardVersions.push({table,id:record.id,update:item=>{
     if(draftSignature(item)!==draftSignature(record))throw Error('配方或人物卡版本已变化，请重新预检');
    }});
   if(parent)guardVersions.push({table:'creations',id:parent.id,update:item=>{
    if(draftSignature(item)!==draftSignature(parent))throw Error('原作品已变化，请重新预检');
   }});
   const bind=(queued:readonly Job[]):Parameters<Store['write']>[0]=>{
    const fingerprints=new Set(queued.map(job=>jobFingerprint(job.kind,job.snapshot)));
    return [...guardImages,...guardVersions,
     {table:'jobs',verifyAll:(current:Job[])=>{
      if(current.some(job=>{
       const blocked=ACTIVE_STATUSES.has(job.status)||job.status==='interrupted',matching=fingerprints.has(jobFingerprint(job.kind,job.snapshot));
       const shot=job.snapshot.storyboard;
       const sameShot=shot&&queued.some(next=>next.snapshot.storyboard?.planId===shot.planId&&next.snapshot.storyboard.shot.id===shot.shot.id);
       return blocked&&(matching||sameShot)||!!args.retryGroupId&&job.status==='done'&&sameShot;
      }))throw Error('镜头已有成片或任务仍在执行或待核对，请先查询原记录');
     }},
     {table:'meta',id:operationKey(id),update:old=>{
      if(old)throw Error('已有同一操作，请核对原任务');
      return {id:operationKey(id),value:{jobIds:queued.map(row=>row.id)}};
     }},
    ];
   };
   const single={id:'dispatch',label:proposal?'采用以下变更并提交 Codex 任务':'确认输出设置与附件发送',
    after:JSON.stringify({计划:brief,...(overrides.size?{本次临时配方:[...overrides].map(([kind,recipe])=>({
     类型:quickRecipeLabels[kind],名称:recipe.name,编号:recipe.id,版本:recipe.version,
    }))}:{}),
     预算:reports.map(row=>({状态:row.outcome,模型:row.selectedModelOrUnknown,附件:row.orderedImages.length}))},null,2)};
   return {title:proposal?'创作执行单':names[operation]+'任务预检',level:4,blocked,taskKey:{id},taskCount,
    quote:blocked?undefined:{amount:0,unit:'额外 API 费用（使用已选账号额度）'},
    changes:proposal?[{...single,after:JSON.stringify({变更:proposal.differences,执行配置:JSON.parse(single.after)},null,2)}]:[single],
    async commit(_,check){
     check();
     const original=state.draft??{};
     let applied:WorkbenchDraft|undefined,expected=signature(state);
     try{
      if(expected!==signature(await readLocal()))throw Error('工作台配置已变化，请重新预检');
      if(proposal){
       const saved=await drafts.save(proposal.draft,original,undefined,quick.characterId,undefined,undefined,check,proposal.guards);
       if(!saved.saved)throw Error('草稿已变化，请重新准备执行单');
       applied=saved.draft;
       if(draftSignature(applied)!==proposal.identity)throw Error('采用后的草稿与预检不一致，请重新预检');
       expected=signature({...state,draft:applied,colorRevision:saved.colorRevision});
      }
      const result=await enqueue(plan?[]:[request],async()=>{
       check();
       if(expected!==signature(await readLocal()))throw Error('工作台配置已变化，请重新预检');
       if(plan)return jobs.prepare(request,[kind!],false,plan,undefined,undefined,bind);
       if(request.storyboard)return jobs.createBoundShots(snapshots,bind);
       return jobs.create(request,snapshots[0] as Snapshot,[],bind);
      },!!plan);
      if(applied)await broadcast().catch(()=>undefined);
      return {label:applied?'已采用变更并进入实际任务队列':'进入实际任务队列',id,jobIds:result.map(job=>job.id)};
     }catch(error){
      const receipt=(await db.get('meta',operationKey(id)))?.value as {jobIds?:string[]}|undefined;
      if(receipt?.jobIds?.length)return {label:'已核对原任务回执',id,jobIds:receipt.jobIds};
      if(applied){
       try{await drafts.restoreExact(original,applied,quick.characterId,()=>{});}
       catch{throw new DirectorQueueRejected('任务未入队。草稿已有新编辑，请在工作台核对后再执行');}
       await broadcast().catch(()=>undefined);
       throw new DirectorQueueRejected('任务未入队，已恢复原草稿。'+(error instanceof Error?error.message:''));
      }
      throw new DirectorQueueRejected('任务未入队。'+(error instanceof Error?error.message:'请核对提交设置'));
     }
    },
   };
  },
 },{
  id:'category_task',level:4,description:'按已登记分类和配方预检分类反推，未指定来源时使用当前样片',
  input:'{sourceId?:素材编号, categories?:子分类编号数组, imageRecipes?:{分类编号:[图片配方编号]}, mode?:text|image|both, overall?:布尔, decompose?:布尔}',
  async prepare(args,context){
   const state=args.sourceId===undefined&&context.allowWorkbench?await readLocal():undefined;
   const sourceAssetId=directorId(args.sourceId??state?.draft?.sourceId);
   const categories=Array.isArray(args.categories)?args.categories.map(directorId):[];
   const globalMode=args.mode??'image';
   if(!['text','image','both'].includes(String(globalMode)))throw Error('分类输出方式无效');
   const imageRecipeIds=args.imageRecipes===undefined?undefined:Object.fromEntries(Object.entries(directorObject(args.imageRecipes)).map(([category,items])=>{
    if(!categories.includes(category)||!Array.isArray(items)||!items.length)throw Error('请选择已启用分类中的配方');
    const ids=items.map(directorId);
    if(new Set(ids).size!==ids.length||ids.some(id=>{
     const recipe=categoryRecipeById.get(id);
     return recipe?.category!==category||recipe.output!=='image';
    }))throw Error('图片配方与分类不匹配');
    return [category,ids];
   }));
   const operationId=crypto.randomUUID();
   const preview:CategoryDispatchPreview=await context.rpc({op:'categoryReverse.request',request:{op:'preview',intentId:operationId,
    sourceAssetId,categories,globalMode,overrides:{},models:{text:'codex',image:'codex'},recipePack:categoryRecipePack,imageRecipeIds,includeOverallPrompt:args.overall===true,
    includeElementBreakdown:args.decompose===true}});
   const allowed=preview.canDispatch&&preview.codexOnly===true;
   if(preview.rows.length>(context.maxTaskImages??99))throw Error('分类反推任务数超过导演权限设置');
   return {title:'分类反推预检',level:4,taskKey:{id:operationId,sourceId:sourceAssetId},taskCount:preview.rows.length,
    blocked:allowed?undefined:preview.issues.join('；')||'无法确认分类反推全部使用 Codex',
    quote:allowed?{amount:0,unit:'额外 API 费用（使用 Codex 账号额度）'}:undefined,
    changes:[{id:'category',label:'分类与输出',after:JSON.stringify({通道:'Codex',来源:sourceAssetId,任务:preview.rows},null,2)}],
    async commit(_,check){
     check();
     const reply=await context.rpc({op:'categoryReverse.request',request:{op:'start',previewId:preview.previewId,
      previewDigest:preview.previewDigest,operationId}}) as {batch?:CategoryBatch,state?:string}&Partial<CategoryBatch>;
     const batchId=reply.batchId??reply.batch?.batchId;
     if(!batchId)throw Error('分类反推提交结果待核对');
     return {id:operationId,label:'分类反推已提交 · '+batchId,categorySourceId:sourceAssetId};
    },
   };
  },
 }];
}
