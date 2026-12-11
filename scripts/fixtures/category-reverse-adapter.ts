import type {ClassifiedAdapter} from '../../src/background/category-reverse-adapter';
import templates from '../../collaboration/specifications/category-reverse-intake/v1/professional/templates.json';
const png='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWNYffb96rPvGSAUAEJCCZ0WY1CJAAAAAElFTkSuQmCC';
declare const __P03_SCENARIO__:string;
const scenario=typeof __P03_SCENARIO__==='string'?__P03_SCENARIO__:'default';
const pending=new Set<string>();
export const categoryReverseAdapter:ClassifiedAdapter={
 id:'offline-synthetic',unit:'本地合成单位',
 quote:()=>1,
 async lookup(attemptId){
  if(pending.has(attemptId))return {state:'cancelled',charged:1};
 },
 async execute(call,source,attemptNumber,attemptId){
  if(!source.size)throw Error('合成通道缺少已冻结来源');
  const sent={charged:1,submittedPrompt:call.instruction};
  if(call.categoryId==='overall')return {...sent,state:'succeeded',raw:JSON.stringify({prompt:'单图合成验收，人物面向窗边。',sections:[{label:'图像类型',value:'合成测试'}]})};
  if(call.track==='image')return {...sent,state:'succeeded',image:new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})};
  if(call.categoryId==='wardrobe'&&attemptNumber===1&&scenario==='pending-cancel'){
   pending.add(attemptId);return {state:'pendingCheck',charged:null};
  }
  if(call.categoryId==='wardrobe'&&(attemptNumber===1||scenario==='retry-fails'))return {...sent,state:'failed',error:'隔离夹具明确返回文字处理失败'};
  const example=templates.processors.find(c=>c.categoryId===call.categoryId)!.textOutput.example;
  return {...sent,state:'succeeded',raw:JSON.stringify(example),returnedDescription:example.prompt};
 }
};
