import {useEffect,useRef,useState} from 'react';
import type {Preferences} from '../shared/types';
import {DEFAULT_PREPARATION_PROMPTS} from '../shared/preparation';
import {rpc} from './api';
import {recipeCategoryLabel,type PreparationCategory} from './recipe-categories';

export function PreparationSettings({prefs,notify,only}:{prefs:Preferences;notify:(text:string,error?:boolean)=>void;only?:PreparationCategory}){
 const [prompts,setPrompts]=useState(()=>({...DEFAULT_PREPARATION_PROMPTS,...prefs.preparationPrompts}));const dirty=useRef(false);const [busy,setBusy]=useState(false);
 useEffect(()=>{if(!dirty.current)setPrompts({...DEFAULT_PREPARATION_PROMPTS,...prefs.preparationPrompts});},[prefs.preparationPrompts]);
 const visible:readonly PreparationCategory[]=only?[only]:['decompose','white','sketch'];
 async function save(){if(visible.some(kind=>!prompts[kind].trim())){notify('拆解、白模和线稿提示词均不能为空',true);return;}setBusy(true);try{await rpc('prefs.save',{prefs:{preparationPrompts:only?{[only]:prompts[only]}:prompts}});dirty.current=false;notify((only?recipeCategoryLabel(only):'加工')+'提示词已保存，将用于新任务');}catch(e){notify((e as Error).message,true);}finally{setBusy(false);}}
 return <section className="settings-section preparation-settings"><div className="section-heading"><div><span className="eyebrow">输出参考图</span><h3>{only?recipeCategoryLabel(only)+'提示词':'拆解、白模与线稿提示词'}</h3></div></div><p className="muted">三项独立设置。只使用本次样片制作参考图，已排队任务保留提交时的版本。反推仍使用方案库中的反推方案。</p>{visible.map(kind=>{const name=recipeCategoryLabel(kind);return <details key={kind} open={only===kind||undefined}><summary>{name}提示词</summary><p className="muted">{prompts[kind]!==prefs.preparationPrompts?.[kind]&&dirty.current?'本页待保存正文':prompts[kind]===DEFAULT_PREPARATION_PROMPTS[kind]?'当前正文与内置默认相同，历史写入来源未记录':'当前设置中的加工正文'}</p><textarea rows={12} aria-label={`${name}固定提示词`} maxLength={24000} value={prompts[kind]} disabled={busy} onChange={e=>{dirty.current=true;setPrompts(p=>({...p,[kind]:e.target.value}));}}/><button type="button" className="text-button" aria-label={`恢复默认${name}提示词`} disabled={busy} onClick={()=>{dirty.current=true;setPrompts(p=>({...p,[kind]:DEFAULT_PREPARATION_PROMPTS[kind]}));}}>恢复用户提供的默认正文</button></details>;})}<button className="primary small" aria-label="保存拆解与白模提示词" disabled={busy} onClick={()=>void save()}>{busy?'保存中…':'保存输出提示词'}</button></section>;
}
