import {useState} from 'react';
import {affectedPresets,readLibrary,updateCover,type Library,type Variable,type Option} from '../shared/configurator';
import {Field} from './common';

export function ParameterDataEditor({lib,onSave,notify}:{lib:Library;onSave:(lib:Library)=>void;notify:(s:string,error?:boolean)=>void}){
 const [key,setKey]=useState(lib.variables[0]?.id??''),[oid,setOid]=useState('');
 const variable=lib.variables.find(v=>v.id===key);
 const option=variable?.options.find(o=>o.id===oid);
 const [edit,setEdit]=useState<{kind:'variable'|'option';fresh:boolean;id:string;name:string;prompt:string;short:string;image:string;slot:string;multi:boolean}|null>(null);
 function begin(kind:'variable'|'option',fresh=false){
  const x=fresh?undefined:kind==='variable'?variable:option;
  setEdit({kind,fresh,id:x?.id??'',name:x?.name??'',prompt:!fresh&&kind==='option'?option?.prompt??'':'',short:!fresh&&kind==='option'?option?.short_prompt??'':'',image:!fresh&&kind==='option'?option?.preview_image??'':'',slot:!fresh&&kind==='option'?option?.slot??'':'',multi:!fresh&&variable?.selection_type==='multi'});
 }
 function commit(){
  if(!edit)return;const next=structuredClone(lib),v=next.variables.find(v=>v.id===key);
  try{
   if(edit.kind==='variable'){
    const t:Variable={...(v&&!edit.fresh?v:{}),id:edit.id,name:edit.name,selection_type:edit.multi?'multi':'single',required:v&&!edit.fresh?v.required:false,allow_custom:v&&!edit.fresh?v.allow_custom:true,options:v&&!edit.fresh?v.options:[]};
    if(edit.fresh)next.variables.push(t);else next.variables[next.variables.findIndex(v=>v.id===key)]=t;
   }else if(v){
    const o:Option={...(!edit.fresh?option:{}),id:edit.id,name:edit.name,prompt:edit.prompt,short_prompt:edit.short,slot:edit.slot||undefined};
    if(option?.semantic&&!edit.fresh)o.semantic={...option.semantic,...(edit.short.trim()&&edit.short!==option.short_prompt?{phrase:edit.short,editedShort:true}:{}),...(edit.prompt!==option.prompt?{editedFull:true}:{})};
    updateCover(o,edit.image);
    if(edit.fresh)v.options.push(o);else v.options[v.options.findIndex(o=>o.id===oid)]=o;
   }
   onSave(readLibrary(next));if(edit.kind==='variable')setKey(edit.id);else setOid(edit.id);setEdit(null);
  }catch(e){notify((e as Error).message,true);}
 }
 function remove(whole:boolean){
  if(!variable)return;if(whole&&lib.repeat?.anchor===key){notify('此变量用来识别每个'+lib.repeat.label+'，请保留。',true);return;}const ids=whole?variable.options.map(o=>o.id):[oid],hit=affectedPresets(lib,key,whole?undefined:oid);
  if(!window.confirm('删除'+(whole?variable.name:option?.name)+'？'+(hit.length?'以下预设将移除相关引用：'+hit.map(p=>p.name).join('、'):'此项没有预设引用。')))return;
  const next=structuredClone(lib);
  function clean(map:Record<string,string[]>|undefined){if(!map)return;if(whole)delete map[key];else if(map[key])map[key]=map[key].filter(i=>!ids.includes(i));}
  for(const preset of next.presets)for(const fields of [preset,...preset.layers??[]]){clean(fields.selections);if(whole)delete fields.custom_values[key];}
  clean(next.default_selections);
  if(whole)next.variables=next.variables.filter(v=>v.id!==key);
  else next.variables.find(v=>v.id===key)!.options=variable.options.filter(o=>o.id!==oid).map(o=>structuredClone(o));
  for(const v of next.variables)for(const o of v.options){clean(o.defaults);if(o.conflicts)o.conflicts=o.conflicts.filter(i=>!ids.includes(i));}
  next.validation_rules=next.validation_rules.filter(r=>!r.all.some(i=>ids.includes(i)));
  onSave(readLibrary(next));if(whole)setKey(next.variables[0]?.id??'');setOid('');setEdit(null);
 }
 return <details className="pc-admin"><summary>管理变量和选项</summary>
 <div className="actions"><select aria-label="管理变量" value={key} onChange={e=>{setKey(e.target.value);setOid('');setEdit(null);}}>{lib.variables.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select>
 <button onClick={()=>begin('variable',true)}>新增变量</button>{variable&&<><button onClick={()=>begin('variable')}>编辑变量</button><button onClick={()=>remove(true)}>删除变量</button></>}</div>
 {variable&&<div className="actions"><select aria-label="管理选项" value={oid} onChange={e=>{setOid(e.target.value);setEdit(null);}}><option value="">选择选项</option>{variable.options.map(o=><option key={o.id} value={o.id}>{o.id} · {o.name}</option>)}</select><button onClick={()=>begin('option',true)}>新增选项</button>{option&&<><button onClick={()=>begin('option')}>编辑选项</button><button onClick={()=>remove(false)}>删除选项</button></>}</div>}
 {edit&&<div className="pc-admin-form"><Field label="编号"><input value={edit.id} disabled={!edit.fresh} onChange={e=>setEdit({...edit,id:e.target.value})}/></Field><Field label="名称"><input value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field>
 {edit.kind==='option'?<>{([['prompt','完整提示词'],['short','精简提示词'],['image','预览图片地址'],['slot','互斥属性编号']] as const).map(([k,label])=><Field key={k} label={label}><textarea aria-label={label} rows={2} value={edit[k]} onChange={e=>setEdit({...edit,[k]:e.target.value})}/></Field>)}</>:<label><input type="checkbox" checked={edit.multi} onChange={e=>setEdit({...edit,multi:e.target.checked})}/>允许多选</label>}
 <button onClick={commit}>保存修改</button> <button onClick={()=>setEdit(null)}>取消编辑</button></div>}
 </details>;
}
