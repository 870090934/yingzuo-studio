import {DEFAULT_PREFS} from '../shared/defaults';
import {ACTIVE_STATUSES,makeSnapshot} from '../shared/domain';
import {normalizeGenerationInputs,otherReferenceName,referenceAssetLibraries} from '../shared/preparation';
import {referenceCollectionIndex} from '../shared/asset-collections';
import {directorReferenceLabel,type DirectorImageReplacement,type DirectorImageState,type DirectorReferenceTarget} from '../shared/director-image';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {DirectorChatReference} from '../shared/director-chat';
import type {DirectorMessage} from '../shared/director-workspace';
import type {AssetMeta,Preferences,Ratio,WorkbenchDraft} from '../shared/types';
import {guardOrdinaryReferenceAssets} from './asset-access';
import type {DraftStore} from './draft';
import type {JobManager} from './jobs';
import type {Store} from './store';

type State={draft?:WorkbenchDraft;prefs?:Preferences};

export function createDirectorImages(db:Store,jobs:JobManager,drafts:DraftStore,readLocal:()=>Promise<State>,broadcast:()=>Promise<unknown>){
 const jobKey=(turnId:string)=>'director:image:'+turnId;
 async function jobId(turnId:string){
  const id=(await db.get('meta',jobKey(turnId)))?.value;
  return typeof id==='string'?id:undefined;
 }
 async function enqueue(turnId:string,text:string,ratio:Ratio,attachments:DirectorChatReference[]){
  const existing=await jobId(turnId);
  if(existing)return existing;
  const ids=attachments.map(photo=>photo.id);
  const request={kind:'generate',provider:'codex',mode:'prompt',batch:'variants',count:1,ratio,prompt:text,
   sourceId:ids[0],inputs:{source:!!ids.length,extraSourceIds:ids.slice(1),identity:false,recipe:true,white:false,decompose:false},
   forceNew:true} as const;
  const snapshot={...makeSnapshot(request,[],[],DEFAULT_PREFS,[]),directorImage:true as const};
  try{
   const [job]=await jobs.create(request,snapshot,guardOrdinaryReferenceAssets(ids),rows=>[{
    table:'meta',id:jobKey(turnId),update:previous=>{
     if(previous)throw Error('本消息已提交过出图任务');
     return {id:jobKey(turnId),value:rows[0].id};
    },
   }]);
   return job.id;
  }catch(error){
   const previous=await jobId(turnId);
   if(previous)return previous;
   throw error;
  }
 }
 async function readJobs(messages:DirectorMessage[]):Promise<Record<string,DirectorImageState>>{
  const entries=await Promise.all([...new Set(messages.flatMap(row=>row.role==='assistant'&&row.imageJobId?[row.imageJobId]:[]))].map(async id=>{
   const job=await db.get('jobs',id);
   if(!job?.snapshot.directorImage)return;
   const asset=job.status==='done'&&job.resultIds[0]?await db.get('assets',job.resultIds[0]):undefined;
   if(job.status==='done'&&(!asset||asset.deletedAt!==undefined))
    return [id,{status:'done',stage:'已完成',error:'图片已从本机移除'} satisfies DirectorImageState] as const;
   return [id,{status:job.status,stage:job.stage,error:job.error,assetId:asset?.id,mime:asset?.mime} satisfies DirectorImageState] as const;
  }));
  return Object.fromEntries(entries.flatMap(row=>row?[row]:[]));
 }
 async function control(messages:DirectorMessage[],messageId:string,operation:'cancel'|'reconcile'){
  const id=messages.find(row=>row.id===messageId&&row.role==='assistant')?.imageJobId;
  const job=id?await db.get('jobs',id):undefined;
  if(!job?.snapshot.directorImage)throw Error('出图任务不属于当前会话');
  if(operation==='cancel'){
   if(!ACTIVE_STATUSES.has(job.status))throw Error('只有进行中的任务可以取消');
   await jobs.cancel(job.id,job.nativeId);
  }else if(operation==='reconcile'){
   if(job.status!=='interrupted')throw Error('任务无需核对');
   await jobs.reconcile(job.id,job.nativeId);
  }else throw Error('任务操作无效');
 }
 function targetFor(target:DirectorReferenceTarget,state:State){
  if(target.slot!=='other'){
   if(!Object.hasOwn(referenceAssetLibraries,target.slot))throw Error('参考位置无效');
   return target;
  }
  const group=otherReferenceName(target.group);
  const aliases=referenceCollectionIndex(state.prefs?.referenceLibraries);
  const groups=inputsFor(state).otherReferences??[];
  const existing=groups.find(item=>item.name===group)??groups.find(item=>aliases.has(group)&&aliases.get(item.name)===aliases.get(group));
  if(!existing&&!aliases.has(group))throw Error('找不到这个参考分组，请核对名称');
  return {slot:'other',group:existing?.name??group} as const;
 }
 function inputsFor(state:State){
  const quick=state.prefs?.quick,inputs=normalizeGenerationInputs(state.draft?.inputs??quick?.inputs,quick?.mode);
  if(!state.draft?.inputs&&!quick?.characterId)inputs.identity=false;
  return inputs;
 }
 function draftAssets(state:State,target:DirectorReferenceTarget){
  const inputs=inputsFor(state);
  if(target.slot==='source')return [state.draft?.sourceId,...inputs.extraSourceIds??[]].filter((id):id is string=>!!id);
  if(target.slot==='other')return inputs.otherReferences?.find(group=>group.name===target.group)?.assetIds??[];
  const id=inputs[`${target.slot}Id`];
  return [...id?[id]:[],...target.slot==='white'?inputs.extraWhiteIds??[]:target.slot==='decompose'?inputs.extraDecomposeIds??[]:[]];
 }
 async function promote(assetId:string,target:DirectorReferenceTarget,registered:Preferences['referenceLibraries']){
  const aliases=referenceCollectionIndex(registered);
  const collection=target.slot==='other'?aliases.get(target.group)??target.group:referenceAssetLibraries[target.slot];
  const inCollection=(name:string)=>(aliases.get(name)??name)===collection;
  let saved=false;
  await db.write([...guardOrdinaryReferenceAssets([assetId]),{table:'assets',id:assetId,update:(asset:AssetMeta|undefined)=>{
   if(!asset||inCollection(asset.collection)||asset.directorReferenceCollections?.some(inCollection))return;
   const next={...asset,collection:asset.collection||collection,
    directorReferenceCollections:[...asset.directorReferenceCollections??[],collection]};
   delete next.directorDraftImage;
   saved=true;
   return next;
  }}]);
  await broadcast().catch(()=>undefined);
  return saved?'已保存到「'+collection+'」':'该图片已在资产库中，已复用原图';
 }
 async function saveCurrent(raw:DirectorReferenceTarget,id?:string){
  return drafts.serialize(async()=>{
   const state=await readLocal(),target=targetFor(raw,state),ids=draftAssets(state,target);
   const assetId=id??ids[0];
   if(!assetId||!ids.includes(assetId))throw Error('当前没有这张'+directorReferenceLabel(target)+'参考图，请重新选择');
   return promote(assetId,target,state.prefs?.referenceLibraries);
  });
 }
 async function place(assetId:string,raw:DirectorReferenceTarget,save:boolean,approved?:string):Promise<{text:string;placement?:DirectorImageReplacement}>{
  const state=await readLocal(),target=targetFor(raw,state),before=state.draft??{},inputs=inputsFor(state);
  const asset=await db.get('assets',assetId);
  if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||!await db.get('images',assetId))
   throw Error('这张图片已不可用');
  const current=draftAssets(state,target),label=directorReferenceLabel(target);
  if(approved!==undefined&&approved!==current[0])throw Error('当前参考图已变化，请重新确认');
  if((target.slot==='sketch'||target.slot==='depth')&&current[0]!==undefined&&current[0]!==assetId&&approved===undefined)
   return {text:label+'位置已有图片，请确认是否替换。',placement:{assetId,currentId:current[0],target,save}};
  const draft:WorkbenchDraft={...before,inputs};
  const group=target.slot==='other'?inputs.otherReferences?.find(item=>item.name===target.group):undefined;
  const present=current.includes(assetId),enabled=target.slot==='other'?group?.enabled:inputs[target.slot];
  if(!present||!enabled){
   if(target.slot==='source'){
    if(!present){
     if(draft.sourceId)inputs.extraSourceIds=[...inputs.extraSourceIds??[],assetId];
     else draft.sourceId=assetId;
    }
    inputs.source=true;
   }else if(target.slot==='other'){
    const groups=inputs.otherReferences??[];
    const next={name:target.group,assetIds:[...new Set([...group?.assetIds??[],assetId])],enabled:true};
    inputs.otherReferences=group?groups.map(row=>row===group?next:row):[...groups,next];
   }else{
    if(!present){
     const key=`${target.slot}Id` as const;
     if(target.slot==='sketch'||target.slot==='depth'||!inputs[key])inputs[key]=assetId;
     else if(target.slot==='white')inputs.extraWhiteIds=[...inputs.extraWhiteIds??[],assetId];
     else inputs.extraDecomposeIds=[...inputs.extraDecomposeIds??[],assetId];
     if(target.slot!=='depth'&&draft.preparationJobs){draft.preparationJobs={...draft.preparationJobs};delete draft.preparationJobs[target.slot];}
    }
    inputs[target.slot]=true;
   }
   const committed=await drafts.save(draft,before,undefined,state.prefs?.quick.characterId??'',undefined,undefined,undefined,
    guardOrdinaryReferenceAssets([assetId]),target.slot==='source'?{keepIndependentPreparation:true}:undefined);
   if(!committed.saved)throw Error('当前草稿已变化，请重新选择参考图');
   await broadcast().catch(()=>undefined);
  }
  const placed='已将这张图设为'+label+'参考。';
  if(!save)return {text:placed};
  try{return {text:placed+'\n\n'+await promote(assetId,target,state.prefs?.referenceLibraries)+'。'};}
  catch(error){return {text:placed+'\n\n入库失败。'+(error instanceof Error?error.message:'资料库写入中断')+'。可只重试保存。'};}
 }
 return {enqueue,jobId,readJobs,control,saveCurrent,place};
}
export type DirectorImages=ReturnType<typeof createDirectorImages>;
