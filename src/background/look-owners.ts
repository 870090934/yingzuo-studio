import {blank, effective, preview, validateChoice, type Choice, type Library} from '../shared/configurator';
import {blockRatio} from '../shared/camera-ratio';
import {builtinLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import specifications from '../shared/portrait-look-catalog.json';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {LookSummary, Owner, OwnerRef} from '../shared/portrait-look';

import {sha256} from './images';
import {draftSignature} from '../shared/draft-comparison';

export const owners: readonly Owner[] = ['camera_variation','photographic_color'];
export const digest = (value:unknown) => sha256(new TextEncoder().encode(draftSignature(value)));
export interface OwnerData {lib:Library; locks:string[]; saved?:Choice; ref:OwnerRef}
export type Libraries = Record<Owner,OwnerData>;

export async function readOwners(get:(id:Owner)=>Promise<SavedParameters|undefined>):Promise<Libraries>{
 const pairs=await Promise.all(owners.map(async id=>{
  const record=await get(id);
  if(record){validateSavedParameters(record);if(record.id!==id)throw Error('专业库记录与归属不一致');}
  const lib=record?.config.library??builtinLibraries[id];
  return [id,{lib,locks:record?.config.lockedVariables??[],saved:record?.config.choice,
   ref:{owner:id,libraryVersion:lib.version,libraryDigest:await digest(lib),settingsVersion:record?.version??0,adapterVersion:'1'}}] as const;
 }));
 return Object.fromEntries(pairs) as Libraries;
}

export function compileOwner(data:OwnerData,c:Choice,compact:boolean){
 validateChoice(data.lib,c);
 const out=preview(data.lib,c,compact,data.locks);
 const keys=new Set(data.lib.variables.flatMap(v=>v.options.map(o=>o.id)));
 const block:ParameterBlock={id:data.lib.library_id,name:data.lib.name,text:out.text,
  optionIds:out.codes.filter(code=>keys.has(code)),ratio:blockRatio(data.lib,c),
  ...(data.lib.library_id==='photographic_color'?{libraryVersion:data.lib.version}:{}),
  ...(c.adoptedPalette?{adoptedPalette:c.adoptedPalette}:{})};
 return {block,issues:[...out.issues,...out.missing]};
}

// Rehydrate only when the actual editor output matches, including derived snapshot fields.
export function recoverChoice(data:OwnerData,block?:ParameterBlock):Choice|undefined {
 if(!block)return blank();
 if(block.id!==data.lib.library_id||block.name!==data.lib.name)return;
 if(block.presetId&&!data.lib.presets.some(p=>p.id===block.presetId))return;
 const accepted=['id','name','text','optionIds','ratio','libraryVersion','presetId','adoptedPalette'];
 if(Object.entries(block).some(([key,value])=>value!==undefined&&!accepted.includes(key)))return;
 if(block.libraryVersion&&block.libraryVersion!==data.lib.version)return;
 const reconstructed=blank();
 for(const v of data.lib.variables){
  const ids=v.options.filter(o=>block.optionIds?.includes(o.id)).map(o=>o.id);
  if(ids.length)reconstructed.selections[v.id]=ids;
 }
 reconstructed.adoptedPalette=block.adoptedPalette;
 for(const choice of [reconstructed,data.saved]){
  if(!choice||JSON.stringify(choice.adoptedPalette)!==JSON.stringify(block.adoptedPalette))continue;
  for(const compact of [false,true]){
   const {block:rebuilt}=compileOwner(data,choice,compact);
   if(rebuilt.text===block.text&&rebuilt.ratio===block.ratio&&
      JSON.stringify(rebuilt.optionIds)===JSON.stringify(block.optionIds))return structuredClone(choice);
  }
 }
}

export interface Entry {summary:LookSummary; modules:Partial<Record<Owner,Choice>>}
export function catalog(libs:Libraries):Entry[]{
 return specifications.flatMap(spec=>{
  const modules:Entry['modules']={};
  for(const id of owners){
   const selections=spec.modules[id];
   if(!selections)continue;
   const choice={selections,custom_values:{}};
   try{validateChoice(libs[id].lib,choice);}catch{return [];}
   modules[id]=choice;
  }
  const revision=[spec.revision,...owners.map(id=>libs[id].ref.libraryDigest)].join('.');
  return [{summary:{id:spec.id,title:spec.title,category:spec.category,description:spec.description,revision,referenceAssetIds:[]},modules}];
 });
}
export function optionGroups(data:OwnerData,choice:Choice){
 const values=effective(data.lib,choice);
 return data.lib.variables.flatMap(v=>values[v.id]?.length?[{v,ids:values[v.id]}]:[]);
}
