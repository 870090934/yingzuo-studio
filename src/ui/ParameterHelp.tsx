import {useEffect,useState} from 'react';
import {referencesOf,type Illustrated,type Library,type Variable} from '../shared/configurator';
import {ReferenceEditor} from './ParameterReference';
import {helpLabels,matchesHelp,optionHelp,presetHelp,variableHelp,type HelpKey,type HelpText} from '../shared/parameter-help';

type Target={kind:'variable'|'option'|'preset';id:string;variable?:string};
type HelpItem={semantic?:import('../shared/color/photographic').ColorMeaning}&HelpText&Illustrated&{id:string;name:string;prompt?:string;short_prompt?:string};
type Props={lib:Library;save?:(lib:Library)=>void;notify:(text:string,error?:boolean)=>void};
type EditKey=HelpKey|'prompt'|'short_prompt';
const labels={...helpLabels,prompt:'完整提示词',short_prompt:'精简提示词'};
const explanationKey='photography.showParameterNotes';
const explanationEvent='yingzuo:parameter-explanations';

export function useParameterExplanations(){
 const [visible,setVisible]=useState(()=>localStorage.getItem(explanationKey)==='on');
 useEffect(()=>{
  const sync=()=>setVisible(localStorage.getItem(explanationKey)==='on');
  const storage=(event:StorageEvent)=>{if(event.key===explanationKey||event.key===null)sync();};
  window.addEventListener(explanationEvent,sync);
  window.addEventListener('storage',storage);
  return ()=>{
   window.removeEventListener(explanationEvent,sync);
   window.removeEventListener('storage',storage);
  };
 },[]);
 return [visible,(value:boolean)=>{
  localStorage.setItem(explanationKey,value?'on':'off');
  window.dispatchEvent(new Event(explanationEvent));
 }] as const;
}

export function ParameterExplanationToggle({value,onChange,label='显示详细讲解'}:{
 value:boolean;onChange:(value:boolean)=>void;label?:string;
}){
 return <label className="vc-switch"><input type="checkbox" role="switch" checked={value}
   onChange={event=>onChange(event.target.checked)}/>{label}</label>;
}
function find(lib:Library,target:Target):HelpItem|undefined{
 if(target.kind==='preset')return lib.presets.find(p=>p.id===target.id);
 if(target.kind==='variable')return lib.variables.find(v=>v.id===target.id);
 return lib.variables.find(v=>v.id===target.variable)?.options.find(o=>o.id===target.id);
}
function ItemDetails({lib,target,save,notify}:Props&{target:Target}){
 const item=find(lib,target),[draft,setDraft]=useState<Partial<Record<EditKey,string>>|null>(null);
 if(!item)return null;
 const keys:EditKey[]=target.kind==='option'?[...optionHelp,'usage_tips','prompt','short_prompt']:target.kind==='preset'?[...presetHelp,'usage_tips']:variableHelp;
 function commit(){
  if(!draft||!save)return;
  if(target.kind==='option'&&!draft.prompt?.trim()){notify('请填写完整提示词',true);return;}
  const next=structuredClone(lib),edited=find(next,target)!;
  if(edited.semantic){
   if(draft.short_prompt?.trim()&&draft.short_prompt!==edited.short_prompt){edited.semantic.phrase=draft.short_prompt;edited.semantic.editedShort=true;}
   if(draft.prompt!==edited.prompt)edited.semantic.editedFull=true;
  }
  Object.assign(edited,draft);save(next);setDraft(null);
 }
 return <div className="pc-info-card"><strong>{item.id} · {item.name}</strong>
 {save&&target.kind!=='variable'&&<ReferenceEditor images={referencesOf(item)} notify={notify} onSave={images=>{
  const next=structuredClone(lib),record=find(next,target)!;
  record.reference_images=images;record.preview_image=images[0]?.src;save(next);
 }}/>}
 {draft?<div className="pc-info-edit">{keys.map(k=><label key={k}>{labels[k]}<textarea rows={2} aria-label={labels[k]} value={draft[k]??''} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}</div>:
 <dl>{keys.filter(k=>item[k]).map(k=><div key={k}><dt>{labels[k]}</dt><dd>{item[k]}</dd></div>)}</dl>}
 <div className="actions">{draft?<><button className="button small" onClick={commit}>保存说明</button><button onClick={()=>setDraft(null)}>取消编辑</button></>:
 save&&<button className="text-button" onClick={()=>setDraft(Object.fromEntries(keys.map(k=>[k,item[k]??''])))}>编辑{target.kind==='option'?'参数':'说明'}</button>}
 {target.kind==='option'&&<button className="text-button" onClick={()=>navigator.clipboard.writeText(draft?.prompt??item.prompt??'').then(()=>notify('已复制该参数的完整提示词'),e=>notify(e.message,true))}>复制完整提示词</button>}</div></div>;
}

export function VariableHelp({v,ids,...props}:Props&{v:Variable;ids:string[]}){
 const [open,setOpen]=useState(false),[picked,setPicked]=useState<string|null>(null);
 const shown=picked??v.options.find(o=>ids.includes(o.id))?.id??v.options[0]?.id??'';
 const target:Target=shown?{kind:'option',id:shown,variable:v.id}:{kind:'variable',id:v.id};
 return <div className="pc-variable-help"><div className="pc-help-line">
 <button type="button" className="pc-info-icon" aria-label={v.name+'参数说明'} title="查看参数详情与参考图" aria-expanded={open} onClick={()=>{setOpen(!open);setPicked(null);}}>ⓘ</button></div>
 {open&&<div className="pc-help-expand"><select aria-label={v.name+'说明对象'} value={shown} onChange={e=>setPicked(e.target.value)}>
 <option value="">变量使用指导</option>{v.options.map(o=><option key={o.id} value={o.id}>{o.id} · {o.name}</option>)}</select>
 <ItemDetails key={target.id} {...props} target={target}/></div>}</div>;
}

export function ParameterNotes({v,ids}:{v:Variable;ids:string[]}){
 const picked=v.options.filter(o=>ids.includes(o.id));
 const guidance=variableHelp.filter(k=>k!=='control_content'&&v[k]&&!picked.some(o=>o[k]===v[k]));
 const sections:{id:string;title:string;item:HelpText;keys:HelpKey[]}[]=picked.map(o=>({id:o.id,title:picked.length>1?o.id+' ｜ '+o.name:'',item:o,keys:[...optionHelp,'usage_tips']}));
 sections.push({id:v.id,title:'',item:v,keys:guidance});
 return <div className="vc-notes">{sections.map(({id,title,item,keys})=>{
  const byText=new Map<string,string[]>();
  for(const k of keys){
   const text=item[k]?.trim();
   if(text)byText.set(text,[...byText.get(text)??[],helpLabels[k]]);
  }
  if(!byText.size)return null;
  return <div key={id}>{title&&<strong>{title}</strong>}
  <dl>{[...byText].map(([text,labels])=><div key={text}><dt>{labels.join('／')}</dt><dd>{text}</dd></div>)}</dl></div>;
 })}</div>;
}

function GuideText({text}:{text:string}){
 return <article className="pc-guide">{text.split(/\r?\n/).filter(Boolean).map((line,i)=>{
  if(line.startsWith('# '))return <h3 key={i}>{line.slice(2)}</h3>;
  if(line.startsWith('## '))return <h4 key={i}>{line.slice(3)}</h4>;
  return <p key={i}>{line.replace(/^- /,'• ').split(/\*\*(.+?)\*\*/g).map((s,j)=>j%2?<strong key={j}>{s}</strong>:s)}</p>;
 })}</article>;
}
export function LibraryHelp(props:Props){
 const {lib,save}=props,[query,setQuery]=useState(''),[target,setTarget]=useState<Target|null>(null),[editing,setEditing]=useState(false),[guide,setGuide]=useState('');
 const hits:{item:HelpItem;target:Target}[]=[];
 if(query.trim()){
  for(const v of lib.variables){
   if(matchesHelp(v,query))hits.push({item:v,target:{kind:'variable',id:v.id}});
   for(const o of v.options)if(matchesHelp(o,query))hits.push({item:o,target:{kind:'option',id:o.id,variable:v.id}});
  }
  for(const p of lib.presets)if(matchesHelp(p,query))hits.push({item:p,target:{kind:'preset',id:p.id}});
 }
 const guideText=lib.parameter_guide??'';
 const guideSections=query.trim()?guideText.split(/(?=^## )/m).filter(s=>query.trim().toLowerCase().split(/\s+/).every(word=>s.toLowerCase().includes(word))).join('\n'):guideText;
 return <section className="pc-library-help"><h3>参数帮助</h3><input type="search" aria-label="搜索参数说明" placeholder="搜索编号、用途、注意事项或指南" value={query} onChange={e=>{setQuery(e.target.value);setTarget(null);}}/>
 {query.trim()&&<><small>{hits.length} 条参数与预设结果</small><div className="pc-help-hits">{hits.map(h=><button key={h.target.kind+h.target.id} onClick={()=>setTarget(h.target)}>{h.item.id} · {h.item.name}</button>)}</div></>}
 {target&&<ItemDetails key={target.kind+target.id} {...props} target={target}/>}
 <div className="pc-heading"><h4>使用指南</h4>{save&&!editing&&<button className="text-button" onClick={()=>{setEditing(true);setGuide(guideText);}}>编辑指南</button>}</div>
 {editing?<><textarea aria-label="指南正文" value={guide} rows={12} onChange={e=>setGuide(e.target.value)}/><div className="actions"><button onClick={()=>{save?.({...lib,parameter_guide:guide});setEditing(false);}}>保存指南</button><button onClick={()=>setEditing(false)}>取消编辑</button></div></>:<GuideText text={guideSections}/>}
 </section>;
}
export function PresetHelp(props:Props&{id:string}){
 return <details className="pc-preset-help"><summary>预设说明</summary><ItemDetails key={props.id} {...props} target={{kind:'preset',id:props.id}}/></details>;
}
