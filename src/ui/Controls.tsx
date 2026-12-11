import type {Mode,Ratio,Template,TemplateVariable} from '../shared/types';
import {Field} from './common';

export const RATIOS:Ratio[]=['3:4','1:1','4:3','9:16','16:9','auto'];
export const modeLabel=(mode:Mode)=>mode==='reference'?'原图＋人物卡＋提示词':'提示词＋人物卡';
export function templateVariables(template?:Template):TemplateVariable[]{
 if(!template)return [];
 const keys=[...template.instruction.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m=>m[1].trim());
 return [...new Set(keys)].map(key=>template.variables.find(v=>v.key===key)??{key,required:true,defaultValue:''});
}
export function variableDefaults(template?:Template,savedValues:Record<string,string>={}){return Object.fromEntries(templateVariables(template).map(v=>[v.key,savedValues[v.key]??v.defaultValue]));}
export function VariableFields({template,values,onChange}:{template?:Template;values:Record<string,string>;onChange:(values:Record<string,string>)=>void}){
 const fields=templateVariables(template);if(!fields.length)return null;
 return <div className="variable-fields">{fields.map(v=><Field key={v.key} label={`${v.key}${v.required?' *':''}`} hint={v.required?'填写后用于本次方案':undefined}>{v.type==='boolean'||v.type==='enum'?<select value={values[v.key]??v.defaultValue} onChange={e=>onChange({...values,[v.key]:e.target.value})}><option value="">请选择</option>{(v.type==='boolean'?['true','false']:v.values??[]).map(option=><option key={option} value={option}>{option}</option>)}</select>:template?.instruction.includes('【映作画面结构】')&&['精度','变体'].includes(v.key)?<select value={values[v.key]??v.defaultValue} onChange={e=>onChange({...values,[v.key]:e.target.value})}>{(v.key==='精度'?['标准','高精度']:['关闭','开启']).map(option=><option key={option}>{option}</option>)}</select>:<input type={v.type==='integer'||v.type==='number'?'number':'text'} min={v.minimum} max={v.maximum} step={v.type==='integer'?1:'any'} value={values[v.key]??v.defaultValue} onChange={e=>onChange({...values,[v.key]:e.target.value})} placeholder={v.defaultValue||`填写${v.key}`} maxLength={v.maxLength??16000}/>}</Field>)}</div>;
}
export function RatioSelect({value,onChange}:{value:Ratio;onChange:(value:Ratio)=>void}){
 return <select value={value} onChange={e=>onChange(e.target.value as Ratio)}>
  <option value="auto">自动 · 跟随第 1 张参考图</option>
  {RATIOS.filter(r=>r!=='auto').map(r=><option key={r} value={r}>{r}</option>)}
 </select>;
}
export function CountSelect({value,onChange}:{value:number;onChange:(value:number)=>void}){return <select value={value} onChange={e=>onChange(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option value={n} key={n}>{n} 张</option>)}</select>;}
