import type {TemplateVariable,VariableType} from '../shared/types';

export function TemplateVariableType({variable:v,onChange}:{variable:TemplateVariable;onChange:(v:TemplateVariable)=>void}){
 function choose(type:string){
  const base={key:v.key,required:v.required,defaultValue:v.defaultValue};
  onChange(!type?base:{...base,type:type as VariableType,...(type==='enum'?{values:[]}: {})});
 }
 return <>
  <label>变量类型<select value={v.type??''} onChange={e=>choose(e.target.value)}>
   <option value="">旧版文字</option><option value="text">文字</option><option value="integer">整数</option>
   <option value="number">数值</option><option value="boolean">布尔</option><option value="enum">枚举</option>
  </select></label>
  {v.type==='enum'&&<label>允许值（每行一项）<textarea value={v.values?.join('\n')??''} onChange={e=>onChange({...v,values:e.target.value.split('\n')})}/></label>}
  {(v.type==='number'||v.type==='integer')&&(['minimum','maximum'] as const).map((k,i)=><label key={k}>{i?'最大值':'最小值'}
   <input type="number" step={v.type==='integer'?1:'any'} value={v[k]??''} onChange={e=>onChange({...v,[k]:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>)}
  {v.type==='text'&&<label>字数上限<input type="number" min={1} max={16000} value={v.maxLength??''} onChange={e=>onChange({...v,maxLength:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>}
 </>;
}
