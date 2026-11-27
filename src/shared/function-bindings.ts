import {evolinkOptions,type EvolinkOptions} from './evolink';
import type {Preferences,Provider} from './types';

export const imageFunctions={generate:'成片',continue:'继续创作',edit:'局部修改',character:'人物卡三视图',decompose:'拆解',white:'白模',sketch:'线稿'} as const;
export type ImageFunction=keyof typeof imageFunctions;
export type FunctionDefaults={revision:number;images:Partial<Record<ImageFunction,EvolinkOptions>>};
export type FrozenImageBinding={functionId:ImageFunction;revision:number;connectionId:'evolink';level:'function-default'|'explicit-stage'};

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
  if(!configured)return {evolink:evolinkOptions(explicit??prefs.evolink)};
  const binding:FrozenImageBinding={functionId:id,revision:prefs.functionDefaults!.revision,connectionId:'evolink',level:explicit?'explicit-stage':'function-default'};
  return {functionBinding:binding,evolink:strictImageOptions(explicit??configured)};
}
