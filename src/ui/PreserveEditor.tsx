import {useState} from 'react';
import type {Mode,PreserveSelection} from '../shared/types';
import {DEFAULT_PRESERVE_OPTIONS,effectivePreserveSelection,normalizePreserveSelection,validatePreserveSelection} from '../shared/requirements';
import {Icon} from './common';

type Source=keyof PreserveSelection;
type Props={compact?:boolean;value:PreserveSelection;options:PreserveSelection;onChange:(value:PreserveSelection)=>void;onOptionsChange:(value:PreserveSelection)=>void;disabled?:boolean;mode?:Mode;identityEnabled?:boolean};
const sources:{key:Source;label:string;hint:string}[]=[
 {key:'identity',label:'人物卡',hint:'取自人物卡选用的创作参考；使用已确认三视图时，发型结构与发色以三视图为主。'},
 {key:'reference',label:'参考图',hint:'从本次样片保留画面要素。'},
];

export function preserveError(value:PreserveSelection):string{
 const duplicates=value.identity.filter(label=>value.reference.includes(label));
 if(duplicates.length)return `「${duplicates.join('、')}」同时选中了两个来源，请只保留一个来源。`;
 try{validatePreserveSelection(value);return '';}catch(error){return (error as Error).message;}
}

// An existing catalog is authoritative: deleted default tags should stay deleted.
export function preserveOptionsFor(value:PreserveSelection,options?:PreserveSelection):PreserveSelection{
 const base=options?normalizePreserveSelection(options):DEFAULT_PRESERVE_OPTIONS;
 return {identity:[...new Set([...base.identity,...value.identity])],reference:[...new Set([...base.reference,...value.reference])]};
}

export function PreserveEditor({compact=false,value,options,onChange,onOptionsChange,disabled=false,mode='reference',identityEnabled=true}:Props){
 const [managing,setManaging]=useState(false);
 const [drafts,setDrafts]=useState<Record<Source,string>>({identity:'',reference:''});
 const [errors,setErrors]=useState<Partial<Record<Source,string>>>({});
 const [editing,setEditing]=useState<{source:Source;old:string;name:string}>();
 const fail=(source:Source,message:string)=>setErrors(previous=>({...previous,[source]:message}));
 function nameError(source:Source,name:string,old?:string){
  if(!name)return '请填写标签名称。';
  if(name.length>80)return '标签名称最多 80 字。';
  if(options[source].some(item=>item===name&&item!==old))return '这个标签已存在，可直接点击开关。';
  if(old===undefined&&options[source].length>=30)return '每栏最多 30 个标签，请先删除不需要的标签。';
  return '';
 }
 function add(source:Source){
  const name=drafts[source].trim();const error=nameError(source,name);if(error){fail(source,error);return;}
  onOptionsChange({...options,[source]:[...options[source],name]});
  onChange({...value,[source]:[...new Set([...value[source],name])]});
  setDrafts(previous=>({...previous,[source]:''}));fail(source,'');
 }
 function rename(){
  if(!editing)return;const {source,old}=editing;const name=editing.name.trim();const error=nameError(source,name,old);if(error){fail(source,error);return;}
  onOptionsChange({...options,[source]:options[source].map(item=>item===old?name:item)});
  onChange({...value,[source]:value[source].map(item=>item===old?name:item)});setEditing(undefined);fail(source,'');
 }
 function remove(source:Source,name:string){
  onOptionsChange({...options,[source]:options[source].filter(item=>item!==name)});
  onChange({...value,[source]:value[source].filter(item=>item!==name)});
  if(editing?.source===source&&editing.old===name)setEditing(undefined);fail(source,'');
 }
 const conflict=preserveError(effectivePreserveSelection(value,identityEnabled));
 return <section className={['preserve-editor',compact&&'compact-preserve',managing&&'managing'].filter(Boolean).join(' ')} aria-label="明确保留"><div className="section-heading"><h3>明确保留</h3>{compact?<button type="button" className="text-button" aria-expanded={managing} onClick={()=>{setManaging(!managing);setEditing(undefined);}}>{managing?'完成编辑':'编辑标签'}</button>:<span className="muted">点击标签开关 · 可新增、改名或删除</span>}</div><div className="preserve-columns">
  {sources.map(({key,label,hint})=><fieldset className={`preserve-column ${key==='identity'&&!identityEnabled?'preserve-inactive':''}`} key={key} disabled={disabled||key==='identity'&&!identityEnabled&&!managing}><legend>{label}</legend><p className="preserve-hint">{key==='identity'&&!identityEnabled?'本次不使用人物卡，这些保留项暂不参与生成；重新勾选人物卡后恢复。':key==='reference'&&mode==='prompt'?'提示词模式从反推描述保留这些要素，不传入样片原图。':hint}</p><div className="preserve-tags">
   {options[key].map(name=><div className={`preserve-tag ${value[key].includes(name)?'selected':''}`} key={name}>
    <button type="button" className="preserve-toggle" aria-label={`${label}保留：${name}`} aria-pressed={value[key].includes(name)} onClick={()=>onChange({...value,[key]:value[key].includes(name)?value[key].filter(item=>item!==name):[...value[key],name]})}>{value[key].includes(name)&&<Icon name="check" size={12}/>}<span>{name}</span></button>
    <button type="button" className="preserve-tag-action" aria-label={`重命名${label}标签：${name}`} title="重命名" onClick={()=>{setEditing({source:key,old:name,name});fail(key,'');}}>改</button>
    <button type="button" className="preserve-tag-action" aria-label={`删除${label}标签：${name}`} title="删除标签" onClick={()=>remove(key,name)}><Icon name="close" size={11}/></button>
   </div>)}
  </div>{editing?.source===key&&<div className="preserve-rename"><input aria-label={`${label}标签新名称`} value={editing.name} maxLength={80} onChange={event=>{setEditing({...editing,name:event.target.value});fail(key,'');}} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();rename();}if(event.key==='Escape')setEditing(undefined);}}/><button type="button" className="text-button" aria-label={`保存${label}标签名称`} onClick={rename}>保存</button><button type="button" className="text-button" onClick={()=>setEditing(undefined)}>取消</button></div>}
  <div className="preserve-add"><input aria-label={`新增${label}保留标签`} value={drafts[key]} placeholder="输入标签，按 Enter 添加" maxLength={80} onChange={event=>{setDrafts(previous=>({...previous,[key]:event.target.value}));fail(key,'');}} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();add(key);}}}/><button type="button" className="button small" aria-label={`添加${label}保留标签`} onClick={()=>add(key)}>添加</button></div>{errors[key]&&<p className="requirements-error" role="alert">{errors[key]}</p>}</fieldset>)}
 </div>{conflict&&<p className="requirements-error" role="alert">{conflict}</p>}<p className="requirements-note">发型结构与发色可分别保留。下方修改只覆盖对应细节，其余保留要求继续生效。</p></section>;
}
