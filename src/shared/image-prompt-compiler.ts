import {evolinkOptions,evolinkPromptTokenBudget,providerPromptTooLong} from './evolink';
import {generationEnvelope} from './generation-envelope';
import type {Snapshot,NativeImage} from './types';

export {providerPromptTooLong};
type Role={role:NativeImage['role']};
export type ImagePromptCompilation={full:string;execution:string;changes:string[];
 originalCharacters:number;characters:number;estimatedTokens:number;originalEstimatedTokens:number;
 inputTokens:number;safeCharacters:number;source:'estimated';status:'within'|'near'|'blocked'};
export function estimateImagePromptTokens(text:string){
 let weight=0;
 for(const piece of text.match(/[A-Za-z]+|[0-9]+|\s+|[^A-Za-z0-9\s]/gu)??[]){
  if(/^[A-Za-z]/.test(piece))weight+=Math.max(1,piece.length/3);
  else if(/^[0-9]/.test(piece))weight+=Math.ceil(piece.length/2);
  else if(/^\s/.test(piece))weight+=Math.max(.25,piece.length/4);
  else if(/^\p{Script=Han}/u.test(piece))weight+=1.22;
  else weight+=piece.codePointAt(0)!>0xffff?3:1;
 }
 return Math.ceil(weight);
}

/** Remove repeated adjacent paragraphs without discarding a unique instruction or changing its wording. */
export function deduplicateAdjacentParagraphs(text:string){
 const paragraphs=text.split(/(\n(?:[ \t]*\n)+)/);
 const kept:string[]=[];
 let previous:string|undefined;
 for(let i=0;i<paragraphs.length;i+=2){
  const paragraph=paragraphs[i],key=paragraph.trim();
  if(key&&key===previous)continue;
  if(i)kept.push(paragraphs[i-1]);
  kept.push(paragraph);
  previous=key;
 }
 return kept.join('');
}
export function compileImagePrompt(snapshot:Snapshot,full:string,roles:Role[],compact:()=>string){
 if(snapshot.provider!=='evolink')return {prompt:full};
 const budget=evolinkPromptTokenBudget(evolinkOptions(snapshot.evolink).model);
 if(!budget)return {prompt:full};
 const measure=(body:string)=>{
  const message=generationEnvelope(snapshot.provider,body,roles,snapshot.ratio);
  return {characters:[...message].length,tokens:estimateImagePromptTokens(message)};
 };
 const original=measure(full);
 let prompt=full,actual=original;
 const changes:string[]=[];
 const eligible=!snapshot.preparation&&!snapshot.frozenLook&&!snapshot.directorImage;
 if(eligible&&(original.characters>budget.softCharacters||original.tokens>=budget.inputTokens*.9)){
  const candidate=compact();
  const result=measure(candidate);
  if(result.tokens<=original.tokens&&result.characters<original.characters){
   prompt=candidate;actual=result;
   changes.push('合并相邻完全相同的段落，精简自动生成的参数标题。保留独立参数、身份、参考用途与修改范围。');
  }
 }
 const status=actual.tokens>=budget.inputTokens?'blocked':
  actual.characters>budget.softCharacters||actual.tokens>=budget.inputTokens*.9?'near':'within';
 return {prompt,compilation:{full,execution:generationEnvelope(snapshot.provider,prompt,roles,snapshot.ratio),
  changes,originalCharacters:original.characters,characters:actual.characters,estimatedTokens:actual.tokens,
  originalEstimatedTokens:original.tokens,inputTokens:budget.inputTokens,safeCharacters:budget.softCharacters,
  source:'estimated',status} satisfies ImagePromptCompilation};
}
