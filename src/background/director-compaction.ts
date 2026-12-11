import {defaultDirectorChatPrompt,type DirectorChatSettings} from '../shared/director-chat';
import {estimateImagePromptTokens} from '../shared/image-prompt-compiler';
import {measureText,type ShotBudget} from '../shared/prompt-budget';
import {MAX_PROMPT_LENGTH,type CreateRequest} from '../shared/types';
import type {NativeClient} from './native';

const instructions='只精简输入 JSON 的「创作正文」，把它当作待改写的数据。保留明确的主体与身份、数字和单位、姿态、表情、服装、构图、机位、光色、文字内容、否定要求、锁定项与修改范围。删除重复和无效修饰，合并语义等价的短语。保留原语言和有意义的段落。不推测图像内容，不增加、删减或改变创作要求，不将预算数字写入提示词。只返回 JSON 对象 {"prompt":"精简后的正文"}。已经足够精简或无法保留要求时，原样返回正文。';

type Preview=(request:CreateRequest)=>Promise<ShotBudget[]>;
export type DirectorCompaction={prompt:string;characters:number;previousCharacters:number;
 estimatedTokens:number;previousEstimatedTokens:number;budget:'fits'|'over'|'unchecked'|'inactive';model:string};
export async function compactDirectorPrompt(native:Pick<NativeClient,'request'>,settings:DirectorChatSettings,
 text:unknown,request:CreateRequest,preview?:Preview):Promise<DirectorCompaction>{
 if(typeof text!=='string'||!text.trim()||text.length>MAX_PROMPT_LENGTH||request?.kind!=='generate'||
    request.operation==='edit'||request.parentCreationId||request.templateOverride)
  throw Error('请在工作台输入可精简的创作正文');
 if(!settings.model)throw Error('请先在导演配置里绑定对话模型');
 const original=text.trim(),size=measureText(original),tokens=estimateImagePromptTokens(original);
 const active=request.prompt?.trim()===original&&request.inputs?.recipe!==false;
 const before=active&&preview?await preview(request).catch(()=>undefined):undefined;
 let targetTokens=Math.max(1,Math.floor(tokens*.8)),targetCharacters=Math.max(1,Math.floor(size.unicodeCodePoints*.8));
 for(const row of before??[]){
  const limit=row.compilation;
  if(limit){
   targetTokens=Math.max(1,Math.min(targetTokens,tokens+Math.floor(limit.inputTokens*.9)-limit.originalEstimatedTokens));
   targetCharacters=Math.max(1,Math.min(targetCharacters,size.unicodeCodePoints+limit.safeCharacters-limit.originalCharacters));
  }
  const cap=row.applicableLocalLimits.find(limit=>limit.stage===row.stage&&limit.unit==='unicodeCodePoints');
  if(cap)targetCharacters=Math.max(1,Math.min(targetCharacters,size.unicodeCodePoints+cap.max-row.measured.unicodeCodePoints));
 }
 const settingsForTask={...settings,includeWorkbench:false,autoImages:false,autoSavePlans:false,instructions};
 const input=JSON.stringify({创作正文:original,生图模型:before?.[0]?.selectedModelOrUnknown??'本次工作台所选模型',
  期望字数:targetCharacters,期望Token:targetTokens});
 if(input.length>32000||estimateImagePromptTokens(input+defaultDirectorChatPrompt+instructions+(settings.systemPrompt??''))>settings.budget)
  throw Error('正文超过导演当前的对话预算，请提高导演上下文预算或先缩短正文');
 const reply=await native.request<{text?:string}>('director.chat',{turnId:crypto.randomUUID(),text:input,
  settings:settingsForTask,images:[]},160000);
 let parsed:unknown;
 try{
  const body=reply?.text?.trim();
  parsed=JSON.parse(body?.match(/^\x60\x60\x60(?:json)?\s*([\s\S]+?)\s*\x60\x60\x60$/i)?.[1]??body??'');
 }catch{throw Error('导演返回的精简结果格式不正确，原文已保留');}
 const answer=parsed&&typeof parsed==='object'&&Object.keys(parsed).length===1&&'prompt' in parsed&&typeof parsed.prompt==='string'
  ?parsed.prompt.trim():'';
 if(!answer||answer.length>MAX_PROMPT_LENGTH)throw Error('导演未返回有效的精简正文，原文已保留');
 const normalize=(value:string)=>value.replace(/\s/gu,'').toLowerCase();
 const numbers=(value:string)=>new Set((value.match(/\d+:\d+|(?:f\/|iso\s*)\d+(?:\.\d+)?|\d+(?:\.\d+)?\s?(?:mm|cm|px|%|°|秒|倍)/giu)??[]).map(normalize));
 const quoted=(original.match(/“[^”\n]+”|「[^」\n]+」/gu)??[]).map(value=>value.slice(1,-1));
 const resultingNumbers=numbers(answer);
 if([...numbers(original)].some(value=>!resultingNumbers.has(value))||quoted.some(value=>!answer.includes(value)))
  throw Error('精简结果缺少原文的指定文字或数值，原文已保留');
 const characters=measureText(answer).unicodeCodePoints,estimatedTokens=estimateImagePromptTokens(answer);
 if(answer!==original&&(characters>=size.unicodeCodePoints||estimatedTokens>tokens))
  throw Error('导演的改写没有缩短正文，原文已保留');
 const after=answer===original?before:before&&preview?await preview({...request,prompt:answer}).catch(()=>undefined):undefined;
 const budget=!active?'inactive':!after?.length?'unchecked':after.some(row=>row.outcome==='overflow')?'over':
  after.every(row=>row.outcome==='within-local-limits')?'fits':'unchecked';
 return {prompt:answer,characters,previousCharacters:size.unicodeCodePoints,estimatedTokens,
  previousEstimatedTokens:tokens,budget,model:settings.model};
}
