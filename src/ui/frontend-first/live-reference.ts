import {identitySnapshot} from '../../shared/domain';
import {referenceCollectionName} from '../../shared/asset-collections';
import {otherReferenceName} from '../../shared/preparation';
import {canUseAssetReference} from '../../shared/category-reverse-actions';
import type {AppState,GenerationInputs} from '../../shared/types';

import {referenceInputs,referenceIdsForSlot,referenceSlots,type Slot} from '../../shared/workbench-reference';
export {referenceInputs,referenceIdsForSlot,referenceSlots} from '../../shared/workbench-reference';
type ReferenceKey='identity'|'source'|'processing'|'other'|Slot;

export function referenceSelectionPatch(state:AppState,value:unknown):Partial<GenerationInputs>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('参考选项无效');
 const {key,checked,group}=value as {key:ReferenceKey;checked:boolean;group?:string};
 if(Object.keys(value).length!==(key==='other'?3:2)||typeof checked!=='boolean')throw Error('参考选项无效');
 const inputs=referenceInputs(state);
 if(key==='other'){
  const name=otherReferenceName(group);
  const target=inputs.otherReferences?.find(row=>row.name===name);
  if(!target)throw Error('参考分组已变化，请重新选择');
  if(checked&&(!target.assetIds.length||!target.assetIds.every(id=>[...state.assets,...state.draftReferenceAssets??[]].some(item=>item.id===id&&canUseAssetReference(item,referenceCollectionName(name))))))
   throw Error('请先添加可用的参考图');
  return {otherReferences:inputs.otherReferences!.map(row=>row===target?{...row,enabled:checked}:row)};
 }
 const available=new Set([...state.assets,...state.draftReferenceAssets??[]].filter(asset=>!asset.deletedAt).map(asset=>asset.id));
 const usable=(ids:(string|undefined)[])=>ids.some(id=>!!id&&available.has(id));
 if(key==='identity'){
  const ids=[state.prefs.quick.characterId,...inputs.additionalCardIds??[]];
  if(checked&&!state.cards.some(card=>{
   if(card.deletedAt||!ids.includes(card.id))return false;
   try{return usable(identitySnapshot(card).referenceIds);}catch{return false;}
  }))throw Error('请先选择有人物参考图的人物卡');
  return {identity:checked};
 }
 if(key==='source'){
  if(checked&&!state.draft.sourceId)throw Error('请先选择主样片');
  if(checked&&!usable([state.draft.sourceId]))throw Error('主样片已不可用');
  return {source:checked};
 }
 if(key==='processing'){
  const enabled=referenceSlots.filter(slot=>usable(referenceIdsForSlot(inputs,slot)));
  if(checked&&!enabled.length)throw Error('请先添加加工参考图');
  return {white:checked&&enabled.includes('white'),sketch:checked&&enabled.includes('sketch'),decompose:checked&&enabled.includes('decompose'),depth:checked&&enabled.includes('depth')};
 }
 if(!referenceSlots.includes(key))throw Error('未知的参考类型');
 if(checked&&!usable(referenceIdsForSlot(inputs,key)))throw Error('请先添加参考图');
 return {[key]:checked};
}

export function removeWorkbenchReference(state:AppState,value:unknown):AppState['draft']{
 const action=value as {key?:string;assetId?:string;group?:string}|undefined;
 if(!action||typeof action.assetId!=='string'||!action.assetId)throw Error('参考图片编号无效');
 const {key,assetId,group}=action;
 const inputs=referenceInputs(state),draft={...state.draft,inputs};
 const requireMatch=(ids:(string|undefined)[])=>{
  if(!ids.includes(assetId))throw Error('参考图已变化，请重新核对');
  return ids.filter((id):id is string=>!!id&&id!==assetId);
 };
 if(key==='source'){
  const [next,...additional]=requireMatch([draft.sourceId,...inputs.extraSourceIds??[]]);
  if(next!==draft.sourceId&&draft.promptSourceId){draft.prompt='';delete draft.promptSourceId;}
  draft.sourceId=next;
  inputs.source=!!next&&inputs.source;
  inputs.extraSourceIds=additional;
 }else if(key==='other'){
  const name=otherReferenceName(group);
  const current=inputs.otherReferences?.find(entry=>entry.name===name);
  const ids=requireMatch(current?.assetIds??[]);
  inputs.otherReferences=inputs.otherReferences!.map(entry=>entry===current?{...entry,assetIds:ids,enabled:!!ids.length&&entry.enabled}:entry);
 }else{
  const slot=referenceSlots.find(item=>item===key);
  if(!slot)throw Error('参考类型无效');
  const [next,...additional]=requireMatch(referenceIdsForSlot(inputs,slot));
  inputs[slot]=!!next&&!!inputs[slot];
  inputs[`${slot}Id`]=next;
  if(slot==='white')inputs.extraWhiteIds=additional;
  if(slot==='decompose')inputs.extraDecomposeIds=additional;
  if(slot!=='depth'&&draft.preparationJobs){
   draft.preparationJobs={...draft.preparationJobs};
   delete draft.preparationJobs[slot];
  }
 }
 return draft;
}
