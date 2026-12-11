import {useState} from 'react';
import {quickRecipeKinds,quickRecipeLabels,quickRecipeOptions,type QuickRecipeChanges,type QuickRecipeKind} from '../shared/quick-recipes';
import type {Template} from '../shared/types';

type Selection={id:string;enabled:boolean};
export type QuickRecipeSelections=Record<QuickRecipeKind,Selection>;

export function QuickRecipeConfiguration({templates,initial,professionalBody,disabled,onApply}:{
 templates:Template[];initial:QuickRecipeSelections;professionalBody:boolean;disabled:boolean;
 onApply:(changes:QuickRecipeChanges)=>void;
}){
 const [values,setValues]=useState(initial);
 const [original]=useState(initial);
 const [versions]=useState(()=>new Map(templates.map(template=>[template.id,template.version])));
 const changes:QuickRecipeChanges={};
 let missing=false;
 for(const kind of quickRecipeKinds){
  const selected=values[kind];
  if(selected.id===original[kind].id&&selected.enabled===original[kind].enabled)continue;
  const version=versions.get(selected.id);
  if(selected.enabled&&version===undefined)missing=true;
  changes[kind]={enabled:selected.enabled,...(version!==undefined?{template:{id:selected.id,version}}:{})};
 }
 return <form className="quick-recipe-configuration" onSubmit={event=>{
  event.preventDefault();if(!disabled&&!missing&&Object.keys(changes).length)onApply(changes);
 }}>
  {quickRecipeKinds.map(kind=>{
   const selected=values[kind],name=quickRecipeLabels[kind];
   const options=quickRecipeOptions(templates,kind);
   const chosen=options.find(option=>option.id===selected.id);
   return <fieldset key={kind} disabled={disabled}>
    <legend>{name}</legend>
    <select aria-label={name} value={selected.id} onChange={event=>{
     const id=event.target.value;
     setValues(current=>({...current,[kind]:{id,enabled:!!id&&current[kind].enabled}}));
    }}>
     <option value="">选择配方</option>
     {selected.id&&!chosen&&<option value={selected.id} disabled>当前配方已不可用</option>}
     {options.map(template=><option key={template.id} value={template.id}>
      {template.name} · v{template.version}{template.isDefault?' · 默认':''}
     </option>)}
    </select>
    <label><input type="checkbox" checked={selected.enabled} disabled={!chosen&&!selected.enabled}
     aria-label={name+(kind==='reverse'?'参与反推':'应用到生图')}
     onChange={event=>{const enabled=event.target.checked;setValues(current=>({...current,[kind]:{...current[kind],enabled}}));}}/>
     {kind==='reverse'?'参与反推输出':'应用到生图'}</label>
    {kind==='reverse'&&<small>用于「确认输出」和「一键生成」。</small>}
    {kind==='body'&&professionalBody&&selected.enabled&&<small>应用后将替换当前专业身材配置。</small>}
   </fieldset>;
  })}
  <div className="actions">
   <button type="submit" className="primary" disabled={disabled||missing||!Object.keys(changes).length}>应用配置</button>
  </div>
 </form>;
}
