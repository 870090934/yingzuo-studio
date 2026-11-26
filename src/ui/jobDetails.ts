import type {Job} from '../shared/types';
import {professionalJob} from './professional-reverse/client';

export const jobStatusNames:Record<Job['status'],string>={queued:'排队',loading:'读取图片',reversing:'反推中',generating:'生成中',done:'已完成',failed:'失败',cancelled:'已取消',interrupted:'待核对'};
export const jobKindNames:Record<Job['kind'],string>={reverse:'图片反推',decompose:'造型拆解',white:'白模参考',sketch:'线稿参考',generate:'图片创作',quick:'反推并生成',character:'人物三视图'};
export const jobDisplayName=(job:Job)=>professionalJob(job)?'专业参数反推':jobKindNames[job.kind];
export type JobPicture={id:string;label:string;result?:boolean;instruction?:string};

/** These are the frozen request's pictures, not a claim that every input reached the provider. */
export function jobPictures(job:Job):JobPicture[]{
 const s=job.snapshot;const pictures:JobPicture[]=job.resultIds.map((id,index)=>({id,label:`生成结果 ${index+1}`,result:true}));
 if(s.sourceId)pictures.push({id:s.sourceId,label:job.kind==='reverse'?'反推样片':s.preparation?'加工样片':s.operation==='edit'?'当前底图':(s.inputs?!s.inputs.source:s.mode==='prompt')?'样片（不传入生图）':'样片参考'});
 if(s.inputs?.source)s.inputs.extraSourceIds?.forEach((id,i)=>pictures.push({id,label:'样片参考 '+(i+2)}));
 if(s.inputs?.decompose&&s.inputs.decomposeId)pictures.push({id:s.inputs.decomposeId,label:'拆解参考'});
 if(s.inputs?.white&&s.inputs.whiteId)pictures.push({id:s.inputs.whiteId,label:'白模参考'});
 if(s.inputs?.sketch&&s.inputs.sketchId)pictures.push({id:s.inputs.sketchId,label:'线稿参考'});
 if(!s.preparation&&job.kind!=='reverse'){
  if(s.inputs?.white)s.inputs.extraWhiteIds?.forEach(id=>pictures.push({id,label:'附加白模参考'}));
  if(s.inputs?.decompose)s.inputs.extraDecomposeIds?.forEach(id=>pictures.push({id,label:'附加拆解参考'}));
  if(s.operation!=='edit')s.additionalIdentities?.forEach(c=>c.referenceIds.forEach(id=>pictures.push({id,label:'人物卡 · '+c.name})));
 }
 if(job.kind!=='reverse'){
  if(s.operation!=='edit')s.identity?.referenceIds.forEach((id,index)=>pictures.push({id,label:`人物参考 ${index+1}`}));
  s.modificationReferences?.forEach((reference,index)=>pictures.push({id:reference.assetId,label:`修改参考 ${index+1}`,instruction:reference.instruction}));
 }
 return pictures;
}
