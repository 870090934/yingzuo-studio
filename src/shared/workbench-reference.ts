import {referenceCollectionName} from './asset-collections';
import {normalizeGenerationInputs,referenceAssetLibraries,selectedOtherReferences} from './preparation';
import type {AppState,GenerationInputs,Snapshot} from './types';

export const referenceSlots=['white','sketch','decompose','depth'] as const;
export type Slot=typeof referenceSlots[number];

export function referenceInputs({draft,prefs:{quick}}:Pick<AppState,'draft'|'prefs'>){
 const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode);
 if(!draft.inputs&&!quick.characterId)inputs.identity=false;
 return inputs;
}

export function selectedWorkbenchCardIds(state:Pick<AppState,'draft'|'prefs'>):string[]{
 return [...new Set([state.prefs.quick.characterId,...referenceInputs(state).additionalCardIds??[]].filter(Boolean))];
}

export function referenceIdsForSlot(inputs:GenerationInputs,slot:Slot){
 if(slot==='white')return [inputs.whiteId,...inputs.extraWhiteIds??[]];
 if(slot==='decompose')return [inputs.decomposeId,...inputs.extraDecomposeIds??[]];
 return [inputs[`${slot}Id`]];
}

export function snapshotCategoryReferences(snapshot:Snapshot){
 const references=new Map<string,string>();
 const inputs=snapshot.inputs;
 if(!inputs||snapshot.operation==='edit'||snapshot.preparation)return references;
 for(const slot of referenceSlots){
  if(inputs[slot])for(const id of referenceIdsForSlot(inputs,slot))if(id)references.set(id,referenceAssetLibraries[slot]);
 }
 for(const group of selectedOtherReferences(inputs)){
  for(const id of group.assetIds)references.set(id,referenceCollectionName(group.name));
 }
 return references;
}
