import {blockRatio} from '../shared/camera-ratio';
import {fromPreset,initialConfig,preview,validateChoice} from '../shared/configurator';
import {workspaceParameterLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {parameterBlocks,type ParameterBlock} from '../shared/parameter-blocks';
import {retainLockedFields} from '../shared/parameter-locks';
import {quickCombinationOwners,type QuickCombinationPick} from '../shared/professional-combo';
import {FACE_ID,compileFaceAdjustment} from '../shared/face-morphology';
import {adoptionGuard} from './color-studio';
import type {Store} from './store';

const allowed=new Set<string>(quickCombinationOwners);
type Guards=Parameters<Store['write']>[0];
function stale():never{throw Error('预设或库版本已变化，请从专业库重新选择预设');}

export async function compileQuickCombination(store:Pick<Store,'get'>,raw:unknown){
 if(!Array.isArray(raw)||!raw.length||raw.length>allowed.size)throw Error('请先选择要应用的专业预设');
 const picks=raw as QuickCombinationPick[];
 const seen=new Set<string>();
 for(const pick of picks){
  if(!pick?.library||Object.keys(pick).length!==2||Object.keys(pick.library).length!==3||
     !allowed.has(pick.library.owner)||seen.has(pick.library.owner)||typeof pick.library.libraryVersion!=='string'||
     !Number.isSafeInteger(pick.library.ownerRevision)||pick.library.ownerRevision<0||
     typeof pick.presetId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(pick.presetId))
   throw Error('每个专业库请选择一个有效预设');
  seen.add(pick.library.owner);
 }
 const guards:Guards=[];
 const blocks:ParameterBlock[]=[];
 for(const {library,presetId} of picks){
  const {owner,ownerRevision,libraryVersion}=library;
  const base=workspaceParameterLibraries[owner],key='parameter-library:'+owner;
  function checked(row:{value:unknown}|undefined){
   const record=row?.value as SavedParameters|undefined;
   if(record)validateSavedParameters(record);
   const definition=record?.config.library??base;
   if((record&&record.id!==owner)||(record?.version??0)!==ownerRevision||definition.library_id!==owner||
      definition.version!==libraryVersion)return stale();
   return {definition,config:record?.config??initialConfig(definition)};
  }
  const {definition,config}=checked(await store.get('meta',key));
  const preset=definition.presets.find(item=>item.id===presetId);
  if(!preset)return stale();
  const locks=config.lockedVariables??[];
  const choice=retainLockedFields(definition,config.choice,fromPreset(preset),locks);
  validateChoice(definition,choice);
  const built=preview(definition,choice,false,locks);
  if(!built.text.trim()||built.missing.length||built.issues.length)
   throw Error(definition.name+' · '+preset.name+'：'+[...built.missing,...built.issues].join('；')+'。请在配置器核对后应用。');
  const options=new Set(definition.variables.flatMap(field=>field.options.map(option=>option.id)));
  const optionIds=built.codes.map(code=>code.split('·').at(-1)!).filter(code=>options.has(code));
  const ratio=blockRatio(definition,choice);
  blocks.push({id:owner,name:definition.name,text:built.text,presetOrigin:{id:preset.id,name:preset.name,libraryVersion},
   ...(['lighting','image_quality','skin_surface',FACE_ID].includes(owner)?{lookChoice:choice}:{}),
   ...(owner===FACE_ID?{faceAdjustment:compileFaceAdjustment(definition,choice)}:{}),
   ...(owner!=='image_quality'?{optionIds}:{}),...(ratio&&ratio!=='auto'?{ratio}:{}),
   ...(owner==='photographic_color'?{libraryVersion,presetId}:{}),
   ...(choice.gradingRecipe?{gradingRecipe:choice.gradingRecipe}:{}),
   ...(choice.adoptedPalette?{adoptedPalette:choice.adoptedPalette}:{})});
  guards.push({table:'meta',id:key,update:row=>{checked(row);}});
  if(choice.adoptedPalette)guards.push(adoptionGuard(choice.adoptedPalette));
 }
 return {blocks:parameterBlocks(blocks)!,guards};
}

export function mergeQuickCombination(existing:readonly ParameterBlock[]|undefined,blocks:readonly ParameterBlock[]){
 const replaced=new Set(blocks.map(block=>block.id));
 return [...(existing??[]).filter(block=>!replaced.has(block.id)),...blocks];
}
