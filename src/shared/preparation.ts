import type {GenerationInputs,Mode,PreparationKind,WorkbenchDraft} from './types';
import {parameterBlocks} from './parameter-blocks';
export {DEFAULT_PREPARATION_PROMPTS} from './preparation-defaults';
export const preparationNames:Record<PreparationKind,string>={reverse:'反推',decompose:'拆解图',white:'白模图',sketch:'姿态线稿'};
/** Selected prepared images can supply the scene without a written recipe. Asset/dependency readiness is validated separately. */
export function hasSelectedPreparationImage(inputs:GenerationInputs|undefined):boolean {
 return !!(inputs?.decompose&&inputs.decomposeId||inputs?.white&&inputs.whiteId||inputs?.sketch&&inputs.sketchId);
}
export function defaultGenerationInputs(mode:Mode='reference'):GenerationInputs {
 return {source:mode==='reference',recipe:true,identity:true,decompose:false,white:false};
}
export function normalizeGenerationInputs(value:unknown,mode:Mode='reference'):GenerationInputs {
 if(value===undefined)return defaultGenerationInputs(mode);
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('生成参考选择无效');
 const v=value as Partial<GenerationInputs>,out=defaultGenerationInputs(mode);
 for(const field of ['extraSourceIds','extraWhiteIds','extraDecomposeIds','additionalCardIds'] as const){
  const list=v[field];if(list===undefined)continue;
  if(!Array.isArray(list)||list.length>=99||list.some(id=>typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id)))throw new Error('参考列表无效或超过99项');
  if(list.length)out[field]=[...new Set(list)];
 }
 if(v.usePalette!==undefined){if(typeof v.usePalette!=='boolean')throw new Error('色卡勾选无效');out.usePalette=v.usePalette;}
 if(v.useExtraPrompt!==undefined&&typeof v.useExtraPrompt!=='boolean')throw new Error('生成参考选择无效');
 if(v.useExtraPrompt)out.useExtraPrompt=true;
 if(v.includePanelPrompt!==undefined&&typeof v.includePanelPrompt!=='boolean')throw new Error('主面板提示词勾选无效');
 const parameters=parameterBlocks(v.parameters);if(parameters)out.parameters=parameters;
 if(v.bodyTemplateId!==undefined){
  if(typeof v.bodyTemplateId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v.bodyTemplateId))throw new Error('身材模板引用无效');
  out.bodyTemplateId=v.bodyTemplateId;
 }
 if(v.generationRecipeId!==undefined){
  if(typeof v.generationRecipeId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v.generationRecipeId))throw new Error('生图配方引用无效');
  out.generationRecipeId=v.generationRecipeId;
  if(v.includePanelPrompt&&v.recipe!==false)out.includePanelPrompt=true;
 }
 for(const key of ['source','recipe','identity','decompose','white','sketch'] as const){if(v[key]!==undefined&&typeof v[key]!=='boolean')throw new Error('生成参考选择无效');if(v[key]!==undefined)out[key]=v[key];}
 for(const key of ['decomposeId','whiteId','sketchId'] as const)if(v[key]!==undefined){if(typeof v[key]!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v[key]))throw new Error('加工图片引用无效');out[key]=v[key];}
 return out;
}
export function normalizeOutputs(value:unknown):PreparationKind[] {
 if(value===undefined)return ['reverse'];
 if(!Array.isArray(value)||value.some(v=>!['reverse','decompose','white','sketch'].includes(v)))throw new Error('加工输出选择无效');
 return (['reverse','decompose','white','sketch'] as const).filter(kind=>value.includes(kind));
}
/** Hover settings belong to the next source. Keep selection flags, never the previous image IDs. */
export function generationInputMasks(value:unknown,mode:Mode='reference'):GenerationInputs {
 const {extraSourceIds:_extraSourceIds,extraDecomposeIds:_extraDecomposeIds,extraWhiteIds:_extraWhiteIds,decomposeId:_decomposeId,whiteId:_whiteId,sketchId:_sketchId,...masks}=normalizeGenerationInputs(value,mode);return masks;
}
export function normalizePreparationJobs(value:unknown):WorkbenchDraft['preparationJobs'] {
 if(value===undefined)return undefined;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['decompose','white','sketch'].includes(key)))throw new Error('加工任务绑定无效');
 const out:NonNullable<WorkbenchDraft['preparationJobs']>={};
 for(const kind of ['decompose','white','sketch'] as const){const id=(value as Record<string,unknown>)[kind];if(id===undefined)continue;if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw new Error('加工任务绑定无效');out[kind]=id;}
 return out;
}
