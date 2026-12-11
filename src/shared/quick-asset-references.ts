import {referenceCollectionIndex,referenceCollectionName} from './asset-collections';
import {isClassifiedAsset} from './category-reverse-actions';
import {normalizeGenerationInputs,otherReferenceName,referenceAssetLibraries} from './preparation';
import {referenceInputs,referenceIdsForSlot,referenceSlots} from './workbench-reference';
import type {AppState,WorkbenchDraft} from './types';

/** Route saved images by the verified preparation or library they came from. */
export function addQuickAssetReferences(state:AppState,ids:readonly string[]){
 const processingSlot=(name:string)=>referenceSlots.find(slot=>referenceAssetLibraries[slot]===name);
 const assets=new Map(state.assets.map(asset=>[asset.id,asset]));
 const creations=new Map(state.creations.map(creation=>[creation.id,creation]));
 const collections=referenceCollectionIndex(state.prefs.referenceLibraries);
 const inputs=referenceInputs(state);
 const draft:WorkbenchDraft={...state.draft,inputs};
 const destinations=new Set<string>();
 let count=0;
 for(const id of ids){
  const asset=assets.get(id);
  if(!asset||asset.deletedAt)throw Error('有图片已不可用，请重新选择。');
  if(isClassifiedAsset(asset)&&!asset.classifiedReferenceCollection)throw Error('「'+asset.name+'」受原结果权限限制，请从来源任务核对可用处置。');
  const creation=asset.creationId?creations.get(asset.creationId):undefined;
  const preparation=creation?.assetId===id?creation.snapshot?.preparation?.kind:undefined;
  const collection=asset.classifiedReferenceCollection??(preparation&&preparation!=='reverse'?referenceAssetLibraries[preparation]:undefined)??
   collections.get(asset.collection)??asset.directorReferenceCollections?.map(name=>collections.get(name)).find(Boolean)??referenceAssetLibraries.source;
  destinations.add(collection);
  const slot=processingSlot(collection);
  if(collection===referenceAssetLibraries.source){
   const before=[draft.sourceId,...inputs.extraSourceIds??[]];
   if(!before.includes(id)){
    if(draft.sourceId)inputs.extraSourceIds=[...inputs.extraSourceIds??[],id];
    else draft.sourceId=id;
    count++;
   }
   inputs.source=true;
  }else if(slot){
   const before=referenceIdsForSlot(inputs,slot).filter((value):value is string=>!!value);
   if(!before.includes(id)){
    if(slot==='sketch'&&before.length)throw Error('线稿位置已有图片。请在工作台先确认要替换的线稿。');
    if(slot==='depth'&&before.length)throw Error('深度图位置已有图片。请在工作台核对后替换。');
    const [first,...extras]=[...before,id];
    inputs[`${slot}Id`]=first;
    if(slot==='white')inputs.extraWhiteIds=extras;
    if(slot==='decompose')inputs.extraDecomposeIds=extras;
    if(slot!=='depth'&&draft.preparationJobs){draft.preparationJobs={...draft.preparationJobs};delete draft.preparationJobs[slot];}
    count++;
   }
   inputs[slot]=true;
  }else{
   const groups=inputs.otherReferences??[];
   const group=groups.find(value=>referenceCollectionName(value.name)===collection);
   if(group?.assetIds.includes(id))continue;
   const groupName=otherReferenceName(collection.endsWith('参考')?collection.slice(0,-2):collection);
   inputs.otherReferences=group?groups.map(value=>value===group?{...value,assetIds:[...value.assetIds,id]}:value):
    [...groups,{name:groupName,assetIds:[id],enabled:true}];
   count++;
  }
 }
 return {draft:{...draft,inputs:normalizeGenerationInputs(inputs,state.prefs.quick.mode)},count,destinations:[...destinations]};
}
