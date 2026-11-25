import {blank,effective,fromPreset,type Choice,type Fields,type Library} from './configurator';

// A lock follows the variable. For repeating variables each layer retains its own current value.
export function retainLockedFields(lib:Library,previous:Choice,incoming:Choice,locked:string[]=[]):Choice{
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
 for(const v of fields){
  if(!lib.repeat||v.scope!==lib.repeat.scope){retain(previous,next,v.id);continue;}
  const rows=next.layers??=[];
  for(let i=0;i<Math.max(rows.length,previous.layers?.length??0);i++){
   const old=previous.layers?.[i];
   if(!rows[i])rows[i]={...blank(),enabled:old?.enabled??true};
   retain(old??blank(),rows[i],v.id);
  }
 }
 return next;
}
