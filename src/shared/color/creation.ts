import type {GenerationInputs,WorkbenchDraft} from '../types';
import type {ParameterBlock} from '../parameter-blocks';
import {colorName,type Palette} from './color';
import {paletteText} from './perceptual';
export type Wording='自然语言'|'技术'|'混合';
export function designDescription(p:Palette,mode:Wording){
 if(!p.colors.some(c=>c.weight>0))return '';
 if(mode==='混合')return paletteText(p);
 if(mode==='技术')return paletteText(p,true);
 const colors=p.colors.filter(c=>c.weight>0).sort((a,b)=>b.weight-a.weight);
 return colors.length?'画面整体以'+colors.map(c=>(c.name||colorName(c.hex))+(c.role?'（'+c.role+'）':'')).join('、')+'依次安排视觉主次。':'';
}
export function applyCreativeColor(draft:WorkbenchDraft,inputs:GenerationInputs,block:ParameterBlock,append:boolean):WorkbenchDraft{
 const blocks=(inputs.parameters??[]).filter(b=>b.id!==block.id);
 const text=draft.prompt??'';
 if(append){
  const next=text.includes(block.text)?text:[text,block.text].filter(Boolean).join('\n\n');
  if(next.length>48000)throw Error('追加后超过主提示词长度限制');
  return {...draft,prompt:next,promptSourceId:undefined,inputs:{...inputs,recipe:true,includePanelPrompt:true,parameters:blocks.length?blocks:undefined}};
 }
 if(text.includes(block.text)&&inputs.recipe)throw Error('相同色彩描述已在主提示词中，无需重复应用');
 return {...draft,inputs:{...inputs,parameters:[...blocks,structuredClone(block)]}};
}
