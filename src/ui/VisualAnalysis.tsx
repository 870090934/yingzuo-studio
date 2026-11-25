import {useEffect,useState} from 'react';
import type {Job,Preferences} from '../shared/types';
import {openStudioWindow} from './color-studio/Studio';
import {type PaletteColor} from '../shared/palette';
import {rpc} from './api';

export function StructurePanel({analysis,prefs,notify}:{analysis:Job['analysis'];prefs:Preferences;notify:(s:string,error?:boolean)=>void}){
 if(!Array.isArray(analysis?.sections)||!analysis.sections.length)return null;
 async function collect(item:{label:string;value:string}){const selected=window.getSelection()?.toString().trim();const value=selected&&item.value.includes(selected)?selected:item.value;try{await rpc('structure.collect',{label:item.label,value,enabled:true});notify('已收录到设置中的画面结构摘录');}catch(error){notify((error as Error).message,true);}}
 return <section className="structure-page" aria-label="分项视觉证据">
  <dl>{analysis.sections.map((item,i)=><div key={i}><dt>{item.label}</dt><dd>{item.value} <button className="text-button" title="选中文字可仅收录选段" onMouseDown={e=>e.preventDefault()} onClick={()=>void collect(item)}>{prefs.structureNotes?.some(note=>note.label===item.label&&note.value===item.value)?'已收录':'收录'}</button></dd></div>)}</dl>
  {analysis.variant&&<details><summary>同风格变体提示词</summary><p>{analysis.variant}</p></details>}
 </section>;
}

function ColorBand({colors}:{colors:PaletteColor[]}){
 return <div className="color-band" aria-hidden="true">{colors.map(c=><span key={c.hex} style={{backgroundColor:c.hex,flexGrow:c.percent}}/>)}</div>;
}
export function PalettePanel({id,prefs,override,change,notify}:{id:string;prefs:Preferences;override?:boolean;change:(v:boolean)=>void;notify:(s:string,error?:boolean)=>void}){
 const [sample,setSample]=useState<{id:string;colors?:PaletteColor[];error?:string}>();
 useEffect(()=>{
  let active=true;
  rpc<PaletteColor[]>('asset.palette',{id}).then(colors=>{if(active)setSample({id,colors});},error=>{if(active)setSample({id,error:error.message});});
  return ()=>{active=false;};
 },[id]);
 const colors=id===sample?.id?sample.colors:undefined;

 if(!colors)return <p role="status">{sample?.id===id&&sample.error||'正在从样片提取色卡…'}</p>;

 return <section className="visual-palette"><div className="palette-actions"><label><input type="checkbox" checked={override??!!prefs.defaultPalette} onChange={e=>change(e.target.checked)}/>本次生成参考色卡</label>
 <small>{override===undefined?'跟随全局':'本次设置'} · {colors.length} 色</small>
 <button className="text-button" onClick={()=>openStudioWindow(id)}>在工作室取色与收藏</button></div>
 <ColorBand colors={colors}/><div className="color-details">{colors.map(c=><span key={c.hex}><i style={{backgroundColor:c.hex}}/>{c.role} {c.hex} · {c.percent}%</span>)}</div></section>;
}

export function PaletteSettings({prefs,notify}:{prefs:Preferences;notify:(s:string,error?:boolean)=>void}){
 const [busy,setBusy]=useState(false);
 async function save(patch:Partial<Preferences>){setBusy(true);try{await rpc('prefs.save',{prefs:patch});}catch(error){notify((error as Error).message,true);}finally{setBusy(false);}}
 return <section className="settings-section"><h3>样片色卡</h3>
 <label className="check"><input type="checkbox" disabled={busy} checked={!!prefs.paletteMode} onChange={e=>void save({paletteMode:e.target.checked})}/>开启色卡模式</label>
 <label className="check"><input type="checkbox" disabled={busy||!prefs.paletteMode} checked={!!prefs.defaultPalette} onChange={e=>void save({defaultPalette:e.target.checked})}/>默认参考色卡出图</label>
 {!!prefs.structureNotes?.length&&<details><summary>画面结构摘录（{prefs.structureNotes.length}）</summary>{prefs.structureNotes.map(item=><p key={item.label+item.value}><strong>{item.label}</strong> {item.value} <button className="text-button" onClick={()=>void rpc('structure.collect',{...item,enabled:false}).catch(e=>notify(e.message,true))}>移除</button></p>)}</details>}
 <button className="button small" onClick={()=>openStudioWindow()}>在色彩工作室管理收藏</button></section>;
}

