import {effective,type Choice,type Library} from './configurator';
import type {ParameterBlock} from './parameter-blocks';
const outputRatios=['1:1','3:4','4:3','9:16','16:9'] as const;
export function closestReferenceRatio(image:{width:number;height:number}|undefined){
 if(!image||!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<=0||image.height<=0)return;
 const aspect=image.width/image.height;
 const distance=(value:string)=>{
  const [width,height]=value.split(':').map(Number);
  return Math.abs(Math.log(aspect*height/width));
 };
 return outputRatios.reduce((closest,ratio)=>distance(ratio)<distance(closest)?ratio:closest);
}
function exactOutputRatio(line:string){
 const match=line.match(/\d+(?:\.\d+)?:\d+(?:\.\d+)?/)?.[0];
 return outputRatios.find(ratio=>ratio===match);
}
export function registeredCameraRatio(lib:Library,optionId:string){
 const option=lib.variables.find(v=>v.id==='aspect_ratio')?.options.find(o=>o.id===optionId);
 return option?exactOutputRatio(option.name):undefined;
}
export function blockRatio(lib:Library,c:Choice):ParameterBlock['ratio']{
 if((lib.source_library_id??lib.library_id)!=='camera_variation')return;
 const id=effective(lib,c).aspect_ratio?.[0];if(!id&&!c.custom_values.aspect_ratio)return;
 const line=c.custom_values.aspect_ratio||lib.variables.find(v=>v.id==='aspect_ratio')?.options.find(o=>o.id===id)?.name||'';
 return exactOutputRatio(line)??'auto';
}
