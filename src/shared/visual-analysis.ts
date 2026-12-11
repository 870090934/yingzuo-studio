import type {Job} from './types';

export const ANALYSIS_FORMAT = '【映作画面结构】';
export const ANALYSIS_INSTRUCTION = [
  ANALYSIS_FORMAT,
  '识别图片类型，先记录可见证据，再整合成可独立生图的中文配方。允许混合媒介，指出主要媒介与叠加元素。',
  '写真观察姿态、视线、微表情、材质贴合、镜头和实际受光位置。动漫区分线条、铺色、阴影边界与扫描颗粒或后期柔化。海报分析主视觉、标题与信息区占比、阅读顺序、图层遮挡和清晰度。其他类型按可见特征选择栏目。',
  '描述画幅、主体相对位置与大小，明确可见事实。精度为{{精度}}；高精度时补充局部证据和层次。同风格变体为{{变体}}；开启时另外提供一段仅改变动作、视线或道具的提示词，保持媒介、光色与画风。',
].join('\n');
export const ANALYSIS_RESPONSE = '只返回一个 JSON 对象，字段为 prompt（中文成片提示词）、sections（按阅读顺序排列的数组，每项为 {"label":"栏目名","value":"画面证据"}，第一项为图像类型），以及可选的 variant（启用同风格变体时的完整提示词）。';
export interface VisualAnalysis {sections:{label:string;value:string}[];variant?:string}
type Section = VisualAnalysis['sections'][number];
function isSection(item:unknown):item is Section {
  if(!item||typeof item!=='object')return false;
  return 'label' in item&&typeof item.label==='string'&&!!item.label.trim()&&
    'value' in item&&typeof item.value==='string'&&!!item.value.trim();
}
export function parseVisualResult(text:string):{prompt:string;analysis:VisualAnalysis}|undefined {
  let raw=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  if(!raw.startsWith('{'))return;
  // Rich-text copies can prefix indented lines with HTML spaces and escape their line breaks.
  if(/\\\r?\n/.test(raw))raw=raw.replace(/\\(?=\r?\n)/g,'');
  raw=raw.replace(/^(?:&#x20;|&#32;)+/gmi,' ');
  let data;
  try {data=JSON.parse(raw);}catch{return;}
  if(typeof data?.prompt!=='string'||!data.prompt.trim())return;
  const parts=Array.isArray(data.sections)?data.sections:data.breakdown;
  if(!Array.isArray(parts)||!parts.length||parts.length>32||!parts.every(isSection))return;
  const sections=parts.map(({label,value}:Section)=>({label:label.trim(),value:value.trim()}));
  const type=data.imageType;
  if(!Array.isArray(data.sections)&&typeof type?.label==='string'&&type.label.trim()){
    const reason=typeof type.reason==='string'?type.reason.trim():'';
    const typeValue=[type.label.trim(),reason].filter(Boolean).join('\n');
    const first=sections[0];
    if(!first||first.label!=='图像类型'||first.value!==typeValue){
      sections.unshift({label:'图像类型',value:typeValue});
    }
  }
  const variant=(typeof data.variant==='string'&&data.variant.trim())
    ?data.variant.trim()
    :(typeof data.variantPrompt==='string'?data.variantPrompt.trim():'');
  return {prompt:data.prompt.trim(),analysis:{sections,...(variant?{variant}:{})}};
}
export function applyReverseResult(job:Job,text:string|undefined){
  if(!text?.trim())return;
  const result=parseVisualResult(text);
  if(result){job.reversePrompt=result.prompt;job.analysis=result.analysis;return;}
  if(job.snapshot.structureAnalysis||job.snapshot.reverseTemplate?.instruction.includes(ANALYSIS_FORMAT))
    throw new Error('结构化反推缺少有效配方或画面结构，请检查返回的 JSON');
  delete job.analysis;
  job.reversePrompt=text;
}
