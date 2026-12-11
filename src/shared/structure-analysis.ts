import type {Job,Template} from './types';

export const structureAnalysisStart='structureAnalysis.start';
export const structureRecipeName='VIKO版本';

export function findStructureRecipe(templates:readonly Template[]){
 const matches=templates.filter(template=>template.kind==='reverse'&&!template.deletedAt&&
  template.name.normalize('NFKC').replace(/\s+/g,'').toLowerCase()===structureRecipeName.toLowerCase());
 return {recipe:matches.length===1?matches[0]:undefined,issue:matches.length===1?undefined:
  matches.length?'有多份同名的 VIKO版本反推配方，请在配方库保留唯一名称。':'配方库中暂未找到 VIKO版本反推配方。'};
}

export function hasStructureResult(job:Job){
 return Array.isArray(job.analysis?.sections)&&job.analysis.sections.length>0;
}

export function hasStructurePrompt(job:Job){
 return !job.draftTarget&&hasStructureResult(job)&&!!job.reversePrompt?.trim();
}

export function mergeStructurePrompt(currentPrompt:string|undefined,incoming:string):{merged:string;duplicate:boolean}{
 const addition=incoming.trim();
 if(!addition)return {merged:currentPrompt??'',duplicate:true};
 const base=(currentPrompt??'').trim();
 if(!base)return {merged:addition,duplicate:false};
 const norm=(s:string)=>s.replace(/\r\n/g,'\n').trim();
 const normBase=norm(base);
 const normAdd=norm(addition);
 const baseBlocks=normBase.split(/\n{2,}/).map(part=>part.trim()).filter(Boolean);
 const addBlocks=normAdd.split(/\n{2,}/).map(part=>part.trim()).filter(Boolean);
 if(normBase===normAdd||(addBlocks.length>0&&baseBlocks.length>=addBlocks.length&&baseBlocks.some((_,i)=>i<=baseBlocks.length-addBlocks.length&&addBlocks.every((block,j)=>baseBlocks[i+j]===block)))){
  return {merged:currentPrompt??base,duplicate:true};
 }
 return {merged:`${base}\n\n${addition}`,duplicate:false};
}
