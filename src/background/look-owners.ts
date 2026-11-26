import {blank, effective, preview, validateChoice, type Choice, type Library} from '../shared/configurator';
import {blockRatio} from '../shared/camera-ratio';
import {builtinLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import legacySpecs from '../shared/portrait-look-catalog.json';
import photography from '../shared/portrait-look-photography.json';
import formalSpecs from '../shared/portrait-look-content.json';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {LookSummary, Owner, OwnerRef} from '../shared/portrait-look';

import {sha256} from './images';
import {draftSignature} from '../shared/draft-comparison';

export const owners: readonly Owner[] = ['camera_variation','photographic_color','lighting','skin_surface','female_body','image_quality'];
const libraryHashes = new WeakMap<Library,Promise<string>>();
export const digest = (value:unknown) => sha256(new TextEncoder().encode(draftSignature(value)));
export interface OwnerData {lib:Library; locks:string[]; saved?:Choice; ref:OwnerRef}
export type Libraries = Record<Owner,OwnerData>;

export async function readOwners(get:(id:Owner)=>Promise<SavedParameters|undefined>):Promise<Libraries>{
 const pairs=await Promise.all(owners.map(async id=>{
  const record=await get(id);
  if(record){validateSavedParameters(record);if(record.id!==id)throw Error('专业库记录与归属不一致');}
  const lib=record?.config.library??builtinLibraries[id];
  let hash = libraryHashes.get(lib);
  if (!hash) {hash = digest(lib); libraryHashes.set(lib,hash);}
  return [id,{lib,locks:record?.config.lockedVariables??[],saved:record?.config.choice,
   ref:{owner:id,libraryVersion:lib.version,libraryDigest:await hash,settingsVersion:record?.version??0,adapterVersion:'1'}}] as const;
 }));
 return Object.fromEntries(pairs) as Libraries;
}

export function compileOwner(data:Pick<OwnerData,'lib'|'locks'>,c:Choice,compact:boolean){
 validateChoice(data.lib,c);
 const out=preview(data.lib,c,compact,data.locks);
 const keys=new Set(data.lib.variables.flatMap(v=>v.options.map(o=>o.id)));
 const block:ParameterBlock={id:data.lib.library_id,name:data.lib.name,text:out.text,
  optionIds:[...new Set(out.codes.map(code=>code.split('·').at(-1)!).filter(code=>keys.has(code)))],ratio:blockRatio(data.lib,c),
  ...(data.lib.library_id==='photographic_color'?{libraryVersion:data.lib.version}:{}),
  ...(c.gradingRecipe?{gradingRecipe:c.gradingRecipe}:{}),
  ...(!['camera_variation','photographic_color'].includes(data.lib.library_id)||c.layers?.length||c.supplement||Object.keys(c.custom_values).length||Object.keys(c.colors??{}).length?{lookChoice:structuredClone(c)}:{}),
  ...(c.adoptedPalette?{adoptedPalette:c.adoptedPalette}:{})};
 return {block,issues:[...out.issues,...out.missing]};
}

// Rehydrate only when the actual editor output matches, including derived snapshot fields.
export function recoverChoice(data:Pick<OwnerData,'lib'|'locks'|'saved'>,block?:ParameterBlock):Choice|undefined {
 if(!block)return blank();
 if(block.id!==data.lib.library_id||block.name!==data.lib.name)return;
 if(block.presetId&&!data.lib.presets.some(p=>p.id===block.presetId))return;
 const accepted=['id','name','text','optionIds','ratio','libraryVersion','presetId','adoptedPalette','gradingRecipe','lookChoice','bodySubject'];
 if(Object.entries(block).some(([key,value])=>value!==undefined&&!accepted.includes(key)))return;
 if(block.libraryVersion&&block.libraryVersion!==data.lib.version)return;
 const reconstructed=blank();
 for(const v of data.lib.variables){
  const ids=v.options.filter(o=>block.optionIds?.includes(o.id)).map(o=>o.id);
  if(ids.length)reconstructed.selections[v.id]=ids;
 }
 reconstructed.adoptedPalette=block.adoptedPalette;
 for(const choice of [block.lookChoice,reconstructed,data.saved]){
  if(!choice||JSON.stringify(choice.gradingRecipe)!==JSON.stringify(block.gradingRecipe)||JSON.stringify(choice.adoptedPalette)!==JSON.stringify(block.adoptedPalette))continue;
  for(const compact of [false,true]){
   let rebuilt:ParameterBlock;
   try { rebuilt=compileOwner(data,choice,compact).block; } catch {continue;}
   if(rebuilt.text===block.text&&rebuilt.ratio===block.ratio&&
      ((block.optionIds===undefined&&['skin_surface','female_body','image_quality'].includes(block.id))||
       JSON.stringify(rebuilt.optionIds)===JSON.stringify(block.optionIds)))return structuredClone(choice);
  }
 }
}

export interface Entry {summary:LookSummary; modules:Partial<Record<Owner,Choice>>; archived?:boolean}
export function legacyLook(versions:readonly OwnerRef[]){
 return {id:legacySpecs[0].id,revision:[legacySpecs[0].revision,...(['camera_variation','photographic_color'] as const)
  .map(id=>versions.find(ref=>ref.owner===id)!.libraryDigest)].join('.')};
}
const familyAliases:Record<string,{family:string;researchCoordinate:string}>=photography.aliases;
export function catalog(libs:Libraries):Entry[]{
 const versions=owners.map(id=>libs[id].ref),legacy=legacySpecs[0];
 // Preserve the original revision recipe for v0.1.58 receipts.
 const entries:Entry[]=[{archived:true,summary:{...legacyLook(versions),title:legacy.title,category:legacy.category,
  description:legacy.description,referenceAssetIds:[]},modules:Object.fromEntries(Object.entries(legacy.modules)
  .map(([id,selections])=>[id,{selections,custom_values:{}}]))}];
 for(const spec of [...formalSpecs,...photography.cards]){
  const metadata='family' in spec?{family:spec.family,researchCoordinate:spec.researchCoordinate}:familyAliases[spec.id];
  const supplements:Record<string,NonNullable<LookSummary['illustrations']>>=photography.supplemental;
  const kind=spec.category;
  if(kind!=='portrait'&&kind!=='technique'&&kind!=='layout')throw Error('未知风格类别');
  const modules:Entry['modules']={},unavailable:string[]=[];
  function add(owner:Owner,choice:Choice){
   try {validateChoice(libs[owner].lib,choice);modules[owner]=choice;}
   catch {unavailable.push(libs[owner].lib.name);}
  }
  for(const [owner,rows] of Object.entries(spec.modules)){
   add(owner as Owner,{selections:Object.fromEntries(rows.map((row:{variableId:string;optionIds:string[]})=>[row.variableId,row.optionIds])),custom_values:{}});
  }
  if(kind!=='layout'&&(!('offerBodyPreservation' in spec)||spec.offerBodyPreservation))add('female_body',{selections:{physics:['PH08','PH09']},custom_values:{}});
  entries.push({modules,summary:{id:spec.id,revision:[spec.revision,...versions.map(ref=>ref.libraryDigest)].join('.'),
   ...metadata,
   title:spec.name,description:spec.description,referenceAssetIds:[],catalogKind:kind,
   category:{portrait:'人像摄影',layout:'相册版式',technique:'局部艺术技法'}[kind],
   availability:kind==='layout'?'reference':unavailable.length||spec.availability==='partial'?'partial':'available',
   limitation:[spec.limitation,unavailable.length?'当前自定义专业库缺少兼容参数：'+unavailable.join('、'):''].filter(Boolean).join(' '),
   brief:{full:spec.expression.full,short:spec.expression.short},scenarios:[spec.scene],illustrations:[...spec.illustrations,...(supplements[metadata?.researchCoordinate]??[])]}});
 }
 return entries;
}
export function visibleLooks(entries:Entry[]){return entries.filter(e=>!e.archived).map(e=>e.summary);}
export function optionGroups(data:OwnerData,choice:Choice){
 const values=effective(data.lib,choice);
 return data.lib.variables.flatMap(v=>values[v.id]?.length?[{v,ids:values[v.id]}]:[]);
}
