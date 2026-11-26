import {blank,effective,fromPreset,type Choice,type Fields,type Layer,type Library} from './configurator';

function lightLayers(layers:Layer[],requireId:boolean){
 const byId=new Map<string,Layer>();
 for(const layer of layers){
  const id=layer.instanceId;
  if(typeof id!=='string'||!id.trim()){
   if(requireId)throw Error('灯层缺少稳定实例 ID，请在光影配置器核对并保存灯层后重新预览');
   continue;
  }
  if(byId.has(id))throw Error('灯层实例 ID 重复，请在光影配置器核对后重新预览');
  byId.set(id,layer);
 }
 return byId;
}

function checkLightColorBindings(lib:Library,layers:Layer[]){
 for(const {instanceId,colors} of layers){
  const binding=colors?.rgb;
  if(binding&&(!instanceId||binding.target_id!==instanceId||binding.layer!=='light'||binding.parameter_id!=='rgb'||
   binding.module_id!==lib.library_id&&binding.module_id!==lib.source_library_id))
   throw Error('灯色绑定与灯层实例不一致，请在光影配置器重新选色');
 }
}

export function retainLockedFields(lib:Library,previous:Choice,incoming:Choice,locked:string[]=[]):Choice{
 const lighting=lib.repeat?.kind==='lighting';
 const incomingLights=lighting?lightLayers(incoming.layers??[],false):undefined;
 if(lighting)checkLightColorBindings(lib,incoming.layers??[]);
 if(!locked.length)return incoming;
 const next=fromPreset(incoming);
 if(locked.includes('grading')){if(previous.gradingRecipe)next.gradingRecipe=structuredClone(previous.gradingRecipe);else delete next.gradingRecipe;}
 const fields=lib.variables.filter(v=>(lib.repeat?.kind==='lighting'&&['rgb','LC'].includes(v.id)&&locked.some(k=>k==='rgb'||k==='LC'))||locked.includes(v.id)||!!v.parent_variable&&locked.includes(v.parent_variable));
 function retain(old:Fields,target:Fields,id:string){
  if(old.colors?.[id]) (target.colors??={})[id]=structuredClone(old.colors[id]);else if(target.colors)delete target.colors[id];
  target.selections[id]=[...(effective(lib,old)[id]??[])];
  if(Object.hasOwn(old.custom_values,id))target.custom_values[id]=old.custom_values[id];
  else delete target.custom_values[id];
 }
 const layerFields=lib.repeat?fields.filter(v=>v.scope===lib.repeat!.scope):[];
 for(const v of fields)if(!layerFields.includes(v))retain(previous,next,v.id);
 if(!layerFields.length)return next;
 if(lighting){
  const current=lightLayers(previous.layers??[],true);
  if(!current.size)return next;
  if(incomingLights!.size!==(next.layers?.length??0))
   throw Error('方案灯层缺少稳定实例 ID，请先核对旧方案中的灯层或解除对应锁定');
  const nextLights=lightLayers(next.layers??[],true);
  for(const [id,old] of current){
   const target=nextLights.get(id);
   if(!target)throw Error('方案缺少当前已锁定灯层 '+id+'，请保留原灯层或解除对应锁定后再试');
   for(const v of layerFields)retain(old,target,v.id);
  }
  checkLightColorBindings(lib,next.layers??[]);
  return next;
 }
 for(const v of layerFields){
  const rows=next.layers??=[];
  for(let i=0;i<Math.max(rows.length,previous.layers?.length??0);i++){
   const old=previous.layers?.[i];
   if(!rows[i])rows[i]={...blank(),enabled:old?.enabled??true};
   retain(old??blank(),rows[i],v.id);
  }
 }
 return next;
}
