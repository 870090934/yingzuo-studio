import {checkModule} from '../../shared/photography-registry';
import {useEffect,useState} from 'react';
import {builtinLibraries,photographyConfiguratorIds,type SavedParameters} from '../../shared/parameter-catalog';
import {fromPreset,preview,type Choice} from '../../shared/configurator';
import {retainLockedFields} from '../../shared/parameter-locks';
import {applyColors,colorTargets} from '../../shared/color/mapping';
import {fromPolar,palette,swatch,type Palette} from '../../shared/color/color';
import {gradingText,type Recipe} from '../../shared/color/grading';
import type {Template} from '../../shared/types';
import {blankTemplate} from '../Templates';
import {getState,rpc} from '../api';

type Change={id:string;version:number;libraryVersion:string;preset:string;choice:Choice};
export function LinkPanel({initialScheme,kind,p,r,onPalette,onRecipe,onClose,notice}:{initialScheme?:string;kind:'配置器'|'摄影方案';p:Palette;r:Recipe;onPalette:(p:Palette)=>void;onRecipe:(r:Recipe)=>void;onClose:()=>void;notice:(s:string)=>void}){
 const [records,setRecords]=useState<SavedParameters[]>([]),[plans,setPlans]=useState<Template[]>([]),[module,setModule]=useState('lighting'),[preset,setPreset]=useState(''),[target,setTarget]=useState(''),[color,setColor]=useState(p.colors[0].id),[method,setMethod]=useState('仅色相');
 const [name,setName]=useState(''),[plan,setPlan]=useState(initialScheme??''),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false);
 const [changes,setChanges]=useState<Change[]>(),[issue,setIssue]=useState('');
 async function load(){const [rows,app]=await Promise.all([rpc<SavedParameters[]>('parameters.list'),getState()]);setRecords(rows);setPlans(app.templates.filter(t=>t.photography&&!t.deletedAt));}
 useEffect(()=>{void load().catch(e=>setIssue(e.message));},[]);
 const record=records.find(v=>v.id===module),lib=record?.config.library??builtinLibraries[module];
 const current=record?.config.choice,locks=record?.config.lockedVariables??[],base=lib.presets.find(v=>v.id===preset);
 let choice=current,sourceIssue='';
 if(current&&base){
  try{choice=retainLockedFields(lib,current,fromPreset(base),locks);}
  catch(e){choice=undefined;sourceIssue=(e as Error).message;}
 }
 const targets=choice?colorTargets(lib,choice,locks):[],chosen=targets.find(t=>t.target_id===target);
 const chosenPlan=plans.find(t=>t.id===plan);
 const selectedRecords=records.filter(row=>selected.includes(row.id));
 const planMode=kind==='摄影方案';
 function toggle(id:string){setSelected(ids=>ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]);}
 function previewChanges(){
  if(planMode){if(!chosenPlan?.photography)throw Error('请选择要载入的组合');return selectedRecords.flatMap(row=>{const snapshot=chosenPlan.photography!.modules.find(m=>m.id===row.id);if(!snapshot)return [];
   const library=row.config.library??builtinLibraries[row.id];checkModule(snapshot,library);return [{id:row.id,version:row.version,libraryVersion:library.version,preset:library.presets.some(p=>p.id===snapshot.preset)?snapshot.preset:'',choice:retainLockedFields(library,row.config.choice,structuredClone(snapshot.choice),row.config.lockedVariables)}];});}
  if(!record||!choice)throw Error('尚未读取配置');
  let next:Choice;
  if(module==='image_quality'&&method==='完整配方'){if(locks.some(k=>k==='grading'||k.startsWith('grading_')))throw Error('色彩分级含锁定项');const description=gradingText(r);if(!description)throw Error('当前没有可附加的文字调色要求');
   next=structuredClone(choice);next.gradingRecipe=structuredClone(r);next.custom_values.grading=description;next.selections.grading=[];for(const k of Object.keys(next.colors??{}))if(k.startsWith('grading_'))delete next.colors![k];}
  else{if(!chosen||chosen.locked)throw Error('请选择已启用且未锁定的目标');next=applyColors(lib,choice,locks,p,{[chosen.target_id]:color},method==='色相与色度');if(module==='image_quality')delete next.gradingRecipe;}
  return [{id:module,version:record.version,libraryVersion:lib.version,preset:'',choice:next}];
 }
 async function savePlan(){
  if(!name.trim()||!selectedRecords.length)throw Error('请填写名称并勾选需要保存的配置器');
  const modules=selectedRecords.map(row=>{
   const lib=row.config.library??builtinLibraries[row.id];
   return {id:row.id,libraryVersion:lib.version,preset:row.config.preset,choice:structuredClone(row.config.choice),
    text:preview(lib,row.config.choice,false,row.config.lockedVariables).text};
  });
  const instruction=modules.map(row=>row.text).filter(Boolean).join('\n');
  await rpc('template.save',{template:{...blankTemplate('generation'),name:name.trim(),category:'摄影组合',instruction:instruction||'沿用当前摄影设定',photography:{schema:1,modules}}});await load();notice('已保存到方案库的生图配方');
 }
 async function act(fn:()=>Promise<void>){if(busy)return;setBusy(true);setIssue('');try{await fn();}catch(e){setIssue((e as Error).message);setChanges(undefined);}finally{setBusy(false);}}
 async function confirmChanges(reviewed:Change[]){
  setChanges(undefined);
  try{await rpc('parameters.applyChoices',{changes:reviewed});}
  catch(error){
   await load().catch(()=>undefined);
   throw error;
  }
  await load();
  notice('已写回所选配置器');
 }
 return <section className="cs-link" aria-label={kind}><header><strong>{planMode?'摄影组合方案':'应用到配置器'}</strong><button onClick={onClose}>关闭面板</button></header><fieldset disabled={busy} onChange={()=>setChanges(undefined)}>
 {planMode?<><p>选择性载入会写回勾选的配置器。要把整套设为本次生图配方，请在方案库点「使用这套」。</p>
 <label>方案库<select aria-label="方案库" value={plan} onChange={e=>{setPlan(e.target.value);setSelected([]);}}><option value="">选择已有摄影组合</option>{plans.map(t=><option key={t.id} value={t.id}>{t.name} · v{t.version}</option>)}</select></label>
 {records.filter(row=>photographyConfiguratorIds.has(row.id)).map(row=><label key={row.id}><input type="checkbox" checked={selected.includes(row.id)} onChange={()=>toggle(row.id)}/>{builtinLibraries[row.id].name}{chosenPlan?.photography?.modules.some(s=>s.id===row.id)?' · 方案已包含':''}</label>)}
 <label>新方案名称<input value={name} onChange={e=>setName(e.target.value)}/></label><button onClick={()=>void act(savePlan)}>将所选当前配置保存到方案库</button></>:<>
 <label>目标配置器<select value={module} onChange={e=>{setModule(e.target.value);setPreset('');setTarget('');setMethod('仅色相');}}>{['lighting','image_quality','skin_surface'].map(id=><option key={id} value={id}>{builtinLibraries[id].name}</option>)}</select></label>
 <label>参数来源<select value={preset} onChange={e=>{setPreset(e.target.value);setTarget('');}}><option value="">当前配置</option>{lib.presets.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
 {module==='image_quality'&&<label>映射方式<select value={method} onChange={e=>setMethod(e.target.value)}>{['仅色相','色相与色度','完整配方'].map(k=><option key={k}>{k}</option>)}</select></label>}
 {module==='image_quality'&&choice?.gradingRecipe&&<button onClick={()=>onRecipe(structuredClone(choice.gradingRecipe!))}>读取当前摄影调色配方</button>}
 {method!=='完整配方'&&<><label>作用对象<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">选择具体目标</option>{targets.map(t=><option key={t.target_id} value={t.target_id} disabled={t.locked}>{t.label} · {t.before}{t.locked?' · 已锁定':''}</option>)}</select></label>
 <label>映射颜色<select value={color} onChange={e=>setColor(e.target.value)}>{p.colors.map(c=><option key={c.id} value={c.id}>{c.name} {c.hex}</option>)}</select></label>
 {chosen&&module==='image_quality'&&/^\d+(\.\d+)?$/.test(chosen.before)&&<button onClick={()=>onPalette(palette([swatch(fromPolar([Number(chosen.before),100,100],'HSV'))],chosen.label+' · 当前色相'))}>读取目标色相</button>}
 {chosen&&/^#[\da-f]{6}$/i.test(chosen.before)&&<button onClick={()=>onPalette(palette([swatch(chosen.before)],chosen.label))}>读取目标当前颜色</button>}</>}</>}
 <button disabled={!planMode&&!!sourceIssue} onClick={()=>{try{const rows=previewChanges();if(!rows.length)throw Error('请勾选方案中的模块');setChanges(rows);setIssue('');}catch(e){setIssue((e as Error).message);}}}>预览参数变更</button></fieldset>
 {changes&&<div className="cs-review">
  <p>这次仅写回选中的配置器记录，当前工作台配方保持原样。</p>
  {planMode&&chosenPlan&&<p>方案来源 {chosenPlan.name} · v{chosenPlan.version}</p>}
  {changes.map(c=>{const row=records.find(d=>d.id===c.id)!,library=row.config.library??builtinLibraries[c.id];return <details key={c.id} open><summary>{library.name} · 记录 v{row.version} · 参数库 {c.libraryVersion} · 锁定 {row.config.lockedVariables?.length??0} 项</summary><small>当前</small><p>{preview(library,row.config.choice,false,row.config.lockedVariables).text}</p><small>应用后</small><p>{preview(library,c.choice,false,row.config.lockedVariables).text}</p></details>;})}
  <button disabled={busy} onClick={()=>void act(()=>confirmChanges(changes))}>确认写回所选配置</button>
 </div>}{(issue||!planMode&&sourceIssue)&&<p role="alert">{issue||sourceIssue}</p>}</section>;
}
