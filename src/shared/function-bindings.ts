import {evolinkOptions,type EvolinkOptions} from './evolink';
import type {Preferences,Provider} from './types';

export const imageFunctions={generate:'成片',continue:'继续创作',edit:'局部修改',character:'人物卡三视图',decompose:'拆解',white:'白模',sketch:'线稿'} as const;
export type ImageFunction=keyof typeof imageFunctions;
export type FunctionDefaults={revision:number;images:Partial<Record<ImageFunction,EvolinkOptions>>};
export type FrozenImageBinding={functionId:ImageFunction;revision:number;connectionId:'evolink';recipe?:{id:string;version:number};level:'function-default'|'explicit-stage'|'recipe-stage'|'recipe'|'capability-default'};

export function isImageFunction(value:unknown):value is ImageFunction{
  return typeof value==='string'&&Object.hasOwn(imageFunctions,value);
}
export function strictImageOptions(raw:unknown){
  if(!raw||typeof raw!=='object'||!('model'in raw)||!('resolution'in raw)||!('quality'in raw))throw Error('请选择完整的模型与参数');
  const result=evolinkOptions(raw);
  if(result.resolution!==raw.resolution)throw Error('该模型不支持所选分辨率');
  return result;
}
export function readFunctionDefaults(value:unknown):FunctionDefaults{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('功能绑定格式无效');
  const v=value as FunctionDefaults;
  if(Object.keys(v).some(k=>k!=='images'&&k!=='revision')||!Number.isSafeInteger(v.revision)||v.revision<0||
     !v.images||typeof v.images!=='object'||Array.isArray(v.images))throw Error('功能绑定修订无效');
  const images:FunctionDefaults['images']={};
  for(const [key,options] of Object.entries(v.images)){
    if(!isImageFunction(key))throw Error('未登记的生图功能');
    images[key]=strictImageOptions(options);
  }
  return {revision:v.revision,images};
}
export function freezeImageRoute(id:ImageFunction,provider:Provider,prefs:Preferences,explicit?:EvolinkOptions){
  if(provider!=='evolink')return {};
  const configured=prefs.functionDefaults?.images[id];
  if(!configured)return {evolink:explicit===undefined?evolinkOptions(prefs.evolink):strictImageOptions(explicit)};
  const binding:FrozenImageBinding={functionId:id,revision:prefs.functionDefaults!.revision,connectionId:'evolink',level:explicit?'explicit-stage':'function-default'};
  return {functionBinding:binding,evolink:strictImageOptions(explicit??configured)};
}


export const preparationImageStages=['decompose','white','sketch','generate'] as const;
export type PreparationImageStage=typeof preparationImageStages[number];
export type StageOptions=Partial<Record<PreparationImageStage,EvolinkOptions>>;
export interface PreparationRoutes {default?:EvolinkOptions;stages?:StageOptions}
export interface PreparationRouting {recipe?:{id:string;version:number};stages?:StageOptions}

function fields(value:unknown,allowed:readonly string[],label:string):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))
    throw Error(label+'含未登记字段或格式无效');
  return value as Record<string,unknown>;
}
function stageOptions(raw:unknown):StageOptions{
  const rows=fields(raw,preparationImageStages,'阶段参数');
  return Object.fromEntries(Object.entries(rows).map(([stage,value])=>[stage,strictImageOptions(value)]));
}
export function readPreparationRoutes(raw:unknown):PreparationRoutes{
  const value=fields(raw,['default','stages'],'配方模型绑定');
  const routes={...(value.default!==undefined?{default:strictImageOptions(value.default)}:{}),
    ...(value.stages!==undefined?{stages:stageOptions(value.stages)}:{})};
  if(!routes.default&&!Object.keys(routes.stages??{}).length)throw Error('配方模型绑定为空');
  return routes;
}
export function readPreparationRouting(raw:unknown):PreparationRouting{
  const value=fields(raw,['recipe','stages'],'本次加工路由');
  const routes:PreparationRouting={};
  if(value.recipe!==undefined){
    const {id,version}=fields(value.recipe,['id','version'],'配方引用');
    if(typeof id!=='string'||!id||id.length>128||typeof version!=='number'||!Number.isSafeInteger(version)||version<1)
      throw Error('请选择有效配方版本');
    routes.recipe={id,version};
  }
  if(value.stages!==undefined)routes.stages=stageOptions(value.stages);
  return routes;
}
