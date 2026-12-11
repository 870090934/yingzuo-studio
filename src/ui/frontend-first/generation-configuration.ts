import {identitySnapshot} from '../../shared/domain';
import {selectedOtherReferences} from '../../shared/preparation';
import type {AppState,GenerationInputs,ModificationReference} from '../../shared/types';
import {referenceIdsForSlot,referenceSlots,removeWorkbenchReference} from './live-reference';

type Slot=typeof referenceSlots[number];
type Exclusion=
 |{key:'source'}|{key:'identity'}|{key:'body'}
 |{key:'additional-card';id:string}|{key:'modification';id:string}
 |{key:'other';id:string;group:string}
 |{key:Slot;id?:string};

interface ReferenceImage {id:string;name:string;origin:string;use:string;available:boolean}
export interface GenerationReferenceEntry {
 key:string;
 title:string;
 images:ReferenceImage[];
 status?:string;
 exclusion:Exclude<Exclusion,{key:'body'}>;
}
export type GenerationExclusion=Exclusion;

const processing:Record<Slot,[string,string]>={
 white:['白模参考','姿态、身体布局、场景、构图、服装与光照'],
 sketch:['线稿参考','姿势、取景、比例、遮挡与接触点'],
 depth:['深度图参考','空间层次、透视与前后遮挡'],
 decompose:['拆解参考','服装、发型、妆容、装饰与材质'],
};

export function projectGenerationReferences(state:AppState,inputs:GenerationInputs,modifications:readonly ModificationReference[]){
 const entries:GenerationReferenceEntry[]=[];
 const assets=new Map([...state.assets,...state.draftReferenceAssets??[]].filter(asset=>!asset.deletedAt).map(asset=>[asset.id,asset]));
 function image(id:string,use:string,origin?:string):ReferenceImage{
  const asset=assets.get(id);
  const source=asset?.directorDraftImage?'导演对话':'result'===asset?.kind?'创作输出':asset?.pageUrl?'网页采集':asset?.sourceUrl?'网页图片':'本地导入';
  return {id,name:asset?.name??'图片当前不可用',available:!!asset,
   origin:origin??(asset?[source,asset.collection].filter(Boolean).join(' · '):'资产库'),use};
 }
 if(inputs.source&&state.draft.sourceId){
  const images=[image(state.draft.sourceId,'主样片 · 画面内容、构图与场景')];
  for(const id of inputs.extraSourceIds??[])if(id!==state.draft.sourceId)images.push(image(id,'附加样片 · 按配方分工补充画面内容'));
  entries.push({key:'source',title:'样片参考',images,exclusion:{key:'source'}});
 }
 for(const slot of ['decompose','white','sketch','depth'] as const){
  if(!inputs[slot])continue;
  const [title,use]=processing[slot],binding=slot==='depth'?undefined:state.draft.preparationJobs?.[slot];
  const job=binding?state.jobs.find(item=>item.id===binding&&item.kind===slot&&item.snapshot.sourceId===state.draft.sourceId):undefined;
  const [primary,...extra]=referenceIdsForSlot(inputs,slot);
  if(!primary||binding&&(job?.status!=='done'||!job.resultIds.includes(primary)||!assets.has(primary))){
   const status=job?.status==='failed'?'本次加工失败':job?.status==='cancelled'?'本次加工已取消':
    job?.status==='interrupted'?'本次加工结果待核对':job&&job.status!=='done'?'本次加工进行中':'本次参考尚未就位';
   entries.push({key:slot,title,images:[],status,exclusion:{key:slot}});
   continue;
  }
  for(const id of new Set([primary,...extra]))if(id)entries.push({key:slot+':'+id,title,images:[image(id,use)],exclusion:{key:slot,id}});
 }
 if(inputs.identity){
  const primary=state.prefs.quick.characterId;
  for(const id of new Set([primary,...(primary?inputs.additionalCardIds??[]:[])])){
   const card=state.cards.find(item=>item.id===id&&!item.deletedAt);
   let images:ReferenceImage[]=[];
   try{
    if(card){
     const identity=identitySnapshot(card);
     images=identity.referenceIds.map(assetId=>{
      const triptych=identity.portraitAssetIds?.includes(assetId);
      return image(assetId,triptych?'身份与外貌保留项':'身份与面部特征',
       '人物卡 · '+card.name+' · '+(triptych?'已确认三视图':'人物原照'));
     });
    }
   }catch{/* An incomplete card remains visible so it can be excluded. */}
   entries.push({key:'identity:'+id,title:card?.name??'人物卡',images,status:images.length?undefined:'人物参考尚未就位',
    exclusion:id===primary?{key:'identity'}:{key:'additional-card',id}});
  }
 }
 for(const group of selectedOtherReferences(inputs))for(const id of group.assetIds)
  entries.push({key:'other:'+group.name+':'+id,title:group.name,images:[image(id,'仅参考「'+group.name+'」')],exclusion:{key:'other',id,group:group.name}});
 for(const ref of modifications)
  entries.push({key:'modification:'+ref.assetId,title:'修改参考',images:[image(ref.assetId,ref.instruction.trim()||'用途待填写')],exclusion:{key:'modification',id:ref.assetId}});
 return entries;
}

export function excludeGenerationReference(state:AppState,inputs:GenerationInputs,selection:Exclude<Exclusion,{key:'modification'}>){
 switch(selection.key){
  case 'body':return {...state.draft,inputs:{...inputs,bodyTemplateId:undefined}};
  case 'source':return {...state.draft,inputs:{...inputs,source:false}};
  case 'identity':return {...state.draft,inputs:{...inputs,identity:false}};
  case 'additional-card':return {...state.draft,inputs:{...inputs,additionalCardIds:inputs.additionalCardIds?.filter(id=>id!==selection.id)}};
  case 'other':return removeWorkbenchReference({...state,draft:{...state.draft,inputs}},
   {key:'other',assetId:selection.id,group:selection.group});
  default:return selection.id?removeWorkbenchReference({...state,draft:{...state.draft,inputs}},{key:selection.key,assetId:selection.id}):
   {...state.draft,inputs:{...inputs,[selection.key]:false}};
 }
}
