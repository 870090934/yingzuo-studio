import {draftSignature} from './draft-comparison';
import {sha256} from './sha256';
import {DEFAULT_PREPARATION_PROMPTS,normalizeOutputs} from './preparation';
import type {PreparationKind,Preferences,Template} from './types';

const digest=(text:string)=>sha256(new TextEncoder().encode(text));

export function instructionVersion(text:string):number{
 let hash=2166136261;
 for(const c of text)hash=Math.imul(hash^c.charCodeAt(0),16777619);
 return hash>>>0;
}
export async function preparationRecipe(selection:PreparationKind[],generateAfter:boolean,reverseId:string|undefined,
 templates:readonly Template[],prefs:Preferences){
 const outputs=normalizeOutputs(selection);
 if(!outputs.length)throw Error('请至少选择一项加工输出');
 const steps=await Promise.all(outputs.map(async output=>{
  if(output==='reverse'){
   const id=reverseId??prefs.quick.reverseTemplateId;
   if(!id)return {output,origin:'builtin',version:1};
   const t=templates.find(t=>t.id===id&&t.kind==='reverse'&&!t.deletedAt);
   if(!t)throw Error('所选反推方案已不可用，请重新选择');
   return {output,origin:'template',id:t.id,version:t.version,digest:await digest(draftSignature(t)!)};
  }
  const body=prefs.preparationPrompts?.[output]??DEFAULT_PREPARATION_PROMPTS[output];
  return {output,origin:'preparation',version:instructionVersion(body),digest:await digest(body)};
 }));
 return {adapter:'workbench.prepare.v1' as const,steps,generateAfter};
}
export type PreparationRecipe=Awaited<ReturnType<typeof preparationRecipe>>;

