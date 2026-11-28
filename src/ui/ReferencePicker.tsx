import {useEffect,useRef,useState} from 'react';
import type {AppState} from '../shared/types';
import {AssetImage,Empty,Icon,ImageButton,ImagePicker} from './common';
import {dateLabel,upload} from './api';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {preparationReferences} from './preparationReferences';

export type ReferenceSlot='source'|'decompose'|'white'|'sketch';
export const referenceLabels:Record<ReferenceSlot,string>={source:'样片参考',decompose:'拆解参考',white:'白模参考',sketch:'线稿参考'};
type Props={state:AppState;slot:ReferenceSlot;onToggleSource:(id:string)=>void;unifiedHistory?:boolean;
 onSelect:(ids:string[],isCurrent:()=>boolean,original?:string[],fromHistory?:boolean)=>Promise<void>};

/** Local import only. Selecting a reference never starts a model task. */
export function ReferencePicker({state,slot,onSelect,onToggleSource,unifiedHistory=false}:Props){
 const label=referenceLabels[slot];
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[dragging,setDragging]=useState(false),[query,setQuery]=useState('');
 const hasHistory=unifiedHistory&&slot!=='source';
 const [library,setLibrary]=useState<'history'|'assets'>(()=>hasHistory?'history':'assets');
 const [origin,setOrigin]=useState('all');
 const [staged,setStaged]=useState<string[]>([]);
 const picked=slot==='source'?(state.draft.sourceId?[state.draft.sourceId,...(state.draft.inputs??state.prefs.quick.inputs)?.extraSourceIds??[]]:[]):staged;
 function toggle(id:string){
  if(slot==='source'){onToggleSource(id);return;}
  setStaged(previous=>previous.includes(id)?previous.filter(item=>item!==id):[...previous,id]);
 }
 const mounted=useRef(true),pending=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function choose(load:()=>Promise<string|string[]>,fromHistory=false){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{const value=await load();const ids=Array.isArray(value)?value:[value];if(!mounted.current)return;
   const selection=slot==='source'?[...new Set([...picked,...ids])]:ids;
   if(selection.length||slot==='source')await onSelect(selection,()=>mounted.current,slot==='source'?picked:undefined,fromHistory);}
  catch(reason){if(mounted.current)setError(reason instanceof Error?reason.message:'图片未添加成功，请重试');}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 function importFiles(files:File[]){
  if(pending.current)return;
  if(!files.length||slot==='sketch'&&files.length!==1){setError('每个参考栏位一次添加一张图片，请只选择一张。');return;}
  if(files.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type))){setError('请选择 PNG、JPG 或 WebP 图片。');return;}
  void choose(async()=>{const ids:string[]=[];for(const file of files){if(!mounted.current)break;ids.push(await upload(file,file.name||label,false));}return ids;});
 }
 const importRef=useRef(importFiles);importRef.current=importFiles;
 useEffect(()=>{
  const onPaste=(event:ClipboardEvent)=>{
   const files=Array.from(event.clipboardData?.files??[]).filter(file=>file.type.startsWith('image/'));
   if(!files.length)return;event.preventDefault();event.stopPropagation();importRef.current(files);
  };
  window.addEventListener('paste',onPaste);return()=>window.removeEventListener('paste',onPaste);
 },[]);
 async function paste(){
  await choose(async()=>{
   if(!navigator.clipboard?.read)throw new Error('请保持此窗口打开，复制图片后按 Ctrl+V。');
   let items:ClipboardItem[];
   try{items=await navigator.clipboard.read();}catch{throw new Error('无法直接读取剪贴板，请在此窗口按 Ctrl+V 粘贴图片。');}
   // Closing the picker while a permission prompt is open must not start a late import.
   if(!mounted.current)return '';
   const images=items.flatMap(item=>{const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));return type?[{item,type}]:[];});
   if(!images.length||slot==='sketch'&&images.length!==1)throw new Error(images.length?'每个参考栏位一次添加一张图片，请只复制一张。':'剪贴板里没有图片，请复制图片后再粘贴。');
   const ids:string[]=[];for(const {item,type} of images){const blob=await item.getType(type);if(!mounted.current)break;ids.push(await upload(blob,label,false));}return ids;
  });
 }
 const search=query.trim().toLocaleLowerCase();
 const matches=(asset:AppState['assets'][number],sourceName='')=>
  [asset.name,asset.collection,...asset.tags,sourceName].some(value=>value.toLocaleLowerCase().includes(search));
 const sourceName=(id?:string)=>{
  if(!id)return '来源未记录';
  if(id===state.draft.sourceId)return '当前样片';
  return state.assets.find(asset=>asset.id===id&&!asset.deletedAt)?.name??'原样片不可用';
 };
 const assets=library==='assets'?state.assets.filter(asset=>!asset.deletedAt&&!isClassifiedAsset(asset)&&matches(asset)).sort((a,b)=>b.createdAt-a.createdAt):[];
 const history=hasHistory&&library==='history'?preparationReferences(state).filter(item=>{
  if(item.kind!==slot||isClassifiedAsset(item.asset))return false;
  const current=!!item.sourceId&&item.sourceId===state.draft.sourceId;
  return (origin==='all'||(origin==='current'&&current)||(origin==='other'&&!!item.sourceId&&!current)||
   (origin==='unknown'&&!item.sourceId))&&matches(item.asset,sourceName(item.sourceId));
 }):[];
 return <section className="reference-picker" aria-label={`添加${label}窗口`} aria-busy={busy}>
  <div className={`reference-dropzone ${dragging?'is-dragging':''}`} onDragOver={event=>{event.preventDefault();event.stopPropagation();setDragging(true);}} onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDragging(false);}} onDrop={event=>{event.preventDefault();event.stopPropagation();setDragging(false);importFiles(Array.from(event.dataTransfer.files));}}>
   <Icon name="image" size={30}/><strong>{busy?'正在添加图片…':`添加${label}`}</strong>
   <p>{slot!=='sketch'?'可拖入多张图片，按顺序追加。':'拖入一张图片。'}或保持此窗口打开按 <kbd>Ctrl+V</kbd> 粘贴</p>
   <div className="actions"><ImagePicker multiple={slot!=='sketch'} disabled={busy} onFiles={importFiles}>选择图片</ImagePicker><button type="button" className="button" disabled={busy} aria-label={`粘贴${label}`} onClick={()=>void paste()}><Icon name="copy"/>从剪贴板粘贴</button></div>
   <small>支持 PNG、JPG、WebP；添加后自动勾选此参考</small>
  </div>
  {error&&<p className="requirements-error" role="alert">{error}</p>}
  {hasHistory&&<div className="actions" role="group" aria-label="参考选择来源">
   <button type="button" className="button small" disabled={busy} aria-pressed={library==='history'} onClick={()=>setLibrary('history')}>加工历史</button>
   <button type="button" className="button small" disabled={busy} aria-pressed={library==='assets'} onClick={()=>setLibrary('assets')}>本机资产</button>
  </div>}
  <div className="reference-library-heading">
   <h3>{library==='history'?label+'历史':'从资产库选择'}</h3>
   <input type="search" aria-label="搜索参考图片" placeholder="搜索图片名称或标签" value={query} onChange={event=>setQuery(event.target.value)}/>
   {library==='history'&&<label>样片来源 <select value={origin} onChange={event=>setOrigin(event.target.value)}>
    <option value="all">全部来源</option><option value="current">当前样片</option>
    <option value="other">其他样片</option><option value="unknown">来源未记录</option>
   </select></label>}
  </div>
  {library==='history'?(history.length?<div className="reference-library-grid">{history.map(({asset,sourceId})=><ImageButton
   key={asset.id} className="reference-library-item" disabled={busy} aria-label={`选作${label}：${asset.name}`}
   title="选为本栏参考 · 发送勾选保持原样" onClick={()=>void choose(async()=>asset.id,true)}>
   <AssetImage id={asset.id} alt={asset.name}/><span>{asset.name}</span><small>{sourceName(sourceId)} · {dateLabel(asset.createdAt)}</small>
  </ImageButton>)}</div>:<Empty title="暂无匹配的加工历史">可切换样片来源，或从本机资产选图。</Empty>):<>
   {slot!=='source'&&picked.length>0&&<button className="button small" disabled={busy} onClick={()=>void choose(async()=>picked)}>添加选中的 {picked.length} 张</button>}
   {assets.length?<div className="reference-library-grid">{assets.map(asset=><div key={asset.id}>{slot!=='sketch'&&<label className="check"><input type="checkbox" aria-label={'同时选用 '+asset.name} checked={picked.includes(asset.id)} disabled={busy} onChange={()=>toggle(asset.id)}/>{slot==='source'?(picked.includes(asset.id)?'参考图片'+(picked.indexOf(asset.id)+1):'选择'):'多选'}</label>}<ImageButton className="reference-library-item" disabled={busy} aria-label={`选作${label}：${asset.name}`} title={slot==='source'?'单击勾选或取消 · 双击放大':'单击选用 · 双击放大'} onClick={()=>slot==='source'?toggle(asset.id):void choose(async()=>asset.id)}><AssetImage id={asset.id} alt={asset.name}/><span>{asset.name}</span></ImageButton></div>)}</div>:<Empty title="暂无匹配图片">可以在上方上传或粘贴图片。</Empty>}
  </>}
 </section>;
}
