import type {CategoryTrack} from '../shared/category-reverse-host';
import type {EvolinkOptions} from '../shared/evolink';
import type {CategoryImageRatio,CategoryRecipeStamp,ImageDimensions} from '../shared/category-reverse-recipes';
import type {NativeJob} from '../shared/types';
import {categoryName} from '../shared/category-reverse-config';
import {padSourceFrame,restoreSourceFrame} from './source-framing';
import {EvolinkBridge} from './evolink';
import {native,type NativeClient} from './native';

export interface ClassifiedCall {
 categoryId:string; track:CategoryTrack; instruction:string; revision:number;
 branchId?:string;
 preset?:CategoryRecipeStamp;
 ratio?:CategoryImageRatio;
 sourceDimensions?:ImageDimensions;
 response?:'prompt';
 route?:{provider:'codex'|'evolink';options?:EvolinkOptions};
}
export interface ClassifiedReturn {
 state:'succeeded'|'failed'|'cancelled'|'pendingCheck'; charged?:number|null; raw?:string; image?:Blob;
 submittedPrompt?:string; returnedDescription?:string; error?:string;
}
export interface ClassifiedAdapter {
 readonly id:'offline-synthetic'|'native-production';
 readonly unit:string;
 quote(call:ClassifiedCall):number|null;
 execute(call:ClassifiedCall,source:Blob,attemptNumber:number,attemptId:string):Promise<ClassifiedReturn>;
 lookup?(attemptId:string,call?:ClassifiedCall):Promise<ClassifiedReturn|undefined>;
}
export function createCategoryReverseAdapter(bridge:NativeClient):ClassifiedAdapter {
 const api=new EvolinkBridge(bridge);
 const connection=(call:ClassifiedCall)=>call.route?.provider==='evolink'?api:bridge;
 async function result(call:ClassifiedCall,job:NativeJob):Promise<ClassifiedReturn>{
  if(job.state==='failed'||job.state==='cancelled')return {state:job.state,charged:null,error:job.error};
  if(job.state!=='done')return {state:'pendingCheck',charged:null,error:job.state==='interrupted'?job.error:undefined};
  if(call.track==='text')return {state:'succeeded',raw:job.text,submittedPrompt:call.instruction,charged:null};
  const file=job.outputs?.[0];
  if(!file)return {state:'failed',error:'生图通道未返回图片',charged:null};
  const image=await connection(call).download(file);
  if(call.sourceDimensions){
   try{return {state:'succeeded',image:await restoreSourceFrame(image,call.sourceDimensions,categoryName(call.categoryId)??'图片'),submittedPrompt:call.instruction,charged:null};}
   catch(error){return {state:'failed',charged:null,error:(error as Error).message};}
  }
  return {state:'succeeded',image,submittedPrompt:call.instruction,charged:null};
 }
 return {id:'native-production',unit:'通道计量',quote:()=>null,
  lookup:async(attemptId,call)=>call?.route?result(call,await connection(call).query(attemptId,true)):undefined,
  async execute(call,source,_number,attemptId){
   if(!call.route)return {state:'failed',charged:0,error:'本次模型未绑定'};
   const active=connection(call);
   let key:string;
   try{
    const image=call.sourceDimensions?await padSourceFrame(source,call.sourceDimensions):source;
    key=await active.upload(image);
   }catch{return {state:'failed',charged:0,error:'本地图片准备失败，尚未派发'};}
   const sent=await active.submit(attemptId,call.track==='image'?'generate':'reverse',call.instruction,[{key,role:'source'}],call.ratio??'auto',call.route.options);
   if(!['queued','running'].includes(sent.state))return result(call,sent);
   for(let i=0;i<90;i++){
    await new Promise(resolve=>setTimeout(resolve,3500));
    const status=await active.query(attemptId);
    if(!['running','queued'].includes(status.state))return result(call,status);
   }
   return {state:'pendingCheck',charged:null,error:'结果待核对，可查询原任务'};
  }};
}
export const categoryReverseAdapter=createCategoryReverseAdapter(native);
