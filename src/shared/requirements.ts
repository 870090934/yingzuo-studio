import type {ModificationReference,Preferences,PreserveSelection} from './types';
import {MAX_PROMPT_LENGTH,MAX_VISUAL_INPUTS} from './types';

export const DEFAULT_PRESERVE_OPTIONS:PreserveSelection={identity:['人物','五官','发型','发色'],reference:['服装','姿势','构图','背景','画风']};
export const emptyPreserveSelection=():PreserveSelection=>({identity:[],reference:[]});
export function effectivePreserveSelection(value:PreserveSelection,identityEnabled:boolean):PreserveSelection {
 return {identity:identityEnabled?[...value.identity]:[],reference:[...value.reference]};
}
export function normalizePreserveSelection(value:unknown):PreserveSelection {
 const v=value as Partial<PreserveSelection>|undefined;
 const list=(items:unknown)=>Array.isArray(items)?[...new Set(items.filter((x):x is string=>typeof x==='string').map(x=>x.trim()).filter(Boolean))]:[];
 return {identity:list(v?.identity),reference:list(v?.reference)};
}
export function validatePreserveSelection(value:PreserveSelection):void {
 for(const items of [value.identity,value.reference])if(items.length>30||items.some(s=>!s.trim()||s.length>80))throw new Error('每栏最多30个保留标签，每个标签最多80字');
 const conflict=value.identity.filter(s=>value.reference.includes(s));if(conflict.length)throw new Error(`保留来源冲突：${conflict.join('、')}同时选在人物卡与参考图，请只保留一个来源`);
}
export function legacyPreserveSelection(items:string[]=[]):PreserveSelection {
 const out=emptyPreserveSelection();for(const item of items){const s=item.trim();if(!s)continue;out[/^(人物|身份|人物身份|五官|脸型|面部|发型|头发|发色|肤色|hair|hair color|identity|face)$/i.test(s)?'identity':'reference'].push(s);}return normalizePreserveSelection(out);
}
export function modificationText(value:unknown):string {if(typeof value!=='string')return '';const text=value.trim();if(text.length>8000)throw new Error('修改要求最多8000字');return text;}
export function generationExtraPromptText(value:unknown):string {
 if(value===undefined)return '';
 if(typeof value!=='string')throw new Error('生图附加提示词必须是文字');
 const text=value.trim();
 if(text.length>MAX_PROMPT_LENGTH)throw new Error(`生图附加提示词最多${MAX_PROMPT_LENGTH}字`);
 return text;
}
export function selectedExtraPrompt(prefs:Pick<Preferences,'generationExtraPrompt'|'generationExtraPromptAutomatic'>,selected?:boolean){
 return prefs.generationExtraPromptAutomatic||selected?generationExtraPromptText(prefs.generationExtraPrompt):'';
}
export function generationExtraPromptSection(text:string|undefined){
 return text?'\n\n生图附加提示词：\n'+text:'';
}
export function normalizeModificationReferences(value:unknown):ModificationReference[] {
 if(value===undefined)return [];if(!Array.isArray(value)||value.length>MAX_VISUAL_INPUTS)throw new Error(`修改参考图最多${MAX_VISUAL_INPUTS}张，并受生图总参考图额度限制`);
 const out:ModificationReference[]=[];
 for(const v of value){if(!v||typeof v.assetId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v.assetId)||typeof v.instruction!=='string'||v.instruction.length>1000)throw new Error('修改参考图或用途无效，每张用途最多1000字');if(out.some(r=>r.assetId===v.assetId))throw new Error('同一张修改参考图请勿重复添加');out.push({assetId:v.assetId,instruction:v.instruction.trim()});}return out;
}
