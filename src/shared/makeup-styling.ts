import {fromPreset,original,type Choice,type Library} from './configurator';
import type {ParameterBlock} from './parameter-blocks';

export const makeupLibraryId='makeup_styling';
export type MakeupPresetScope='all'|'makeup'|'hair';

export function chooseMakeupPreset(lib:Library,current:Choice,preset:Choice,scope:MakeupPresetScope):Choice{
 if(scope==='all')return fromPreset(preset);
 const next=fromPreset(current);
 for(const variable of lib.variables){
  const id=variable.id;
  if((scope==='hair')!==id.startsWith('hair_'))continue;
  next.selections[id]=[...preset.selections[id]??[]];
  const custom=preset.custom_values[id];
  if(custom!==undefined)next.custom_values[id]=custom;
  else delete next.custom_values[id];
  const color=preset.colors?.[id];
  if(color)(next.colors??={})[id]=structuredClone(color);
  else if(next.colors)delete next.colors[id];
 }
 return next;
}

export function adoptedSkinMakeup(lib:Library,block?:ParameterBlock):string|undefined{
 if(!block)return;
 const written=/^底妆质感[：:][ \t]*([^\r\n]+)/m.exec(block.text)?.[1]?.trim();
 if(written)return written;
 const choice=block.lookChoice;
 const custom=choice?.custom_values.makeup;
 if(typeof custom==='string'&&custom.trim())return custom.trim();
 const ids=choice?.selections.makeup;
 if(!Array.isArray(ids))return;
 if(ids.includes(original))return '沿用原设定';
 return lib.variables.find(v=>v.id==='makeup')?.options.filter(o=>ids.includes(o.id)).map(o=>o.name).join('、')||undefined;
}
