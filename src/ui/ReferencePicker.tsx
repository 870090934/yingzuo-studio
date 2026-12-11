import {referenceCollectionIndex,referenceCollectionName} from '../shared/asset-collections';
import {useEffect,useRef,useState} from 'react';
import type {AppState} from '../shared/types';
import {AssetImage,Empty,Icon,ImageButton,ImagePicker} from './common';
import {dateLabel,upload} from './api';
import {isClassifiedAsset,canUseAssetReference} from '../shared/category-reverse-actions';
import {preparationReferences} from './preparationReferences';
import {referenceIdsForSlot} from './frontend-first/live-reference';
import {otherReferenceSuggestions,referenceAssetLibraries} from '../shared/preparation';
import {imageRatio,useImageMasonry} from './useImageMasonry';

export type ReferenceSlot='source'|'decompose'|'white'|'sketch'|'depth'|'other';
export const referenceLabels:Record<ReferenceSlot,string>={...referenceAssetLibraries,other:'其他参考'};
type OtherGroup={name?:string;names:string[];hasLibrary:boolean;onChoose:(name:string)=>void;onCreate:(name:string,isCurrent:()=>boolean)=>Promise<void>;onLibrary:()=>Promise<void>};
type Props={state:AppState;slot:ReferenceSlot;onToggle:(id:string,isCurrent:()=>boolean)=>Promise<void>;unifiedHistory?:boolean;immediate?:boolean;
 localSelection?:{label:string;collection:string;ids:string[];remaining:number};
 other?:OtherGroup;onSelect:(ids:string[],isCurrent:()=>boolean,original?:string[],fromHistory?:boolean)=>Promise<void>};

/** Local import only. Selecting a reference never starts a model task. */
export function ReferencePicker({state,slot,onSelect,onToggle,unifiedHistory=false,immediate=false,other,localSelection}:Props){
 const masonry=useImageMasonry();
 const label=localSelection?.label??other?.name??referenceLabels[slot];
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[dragging,setDragging]=useState(false),[query,setQuery]=useState('');
 const single=slot==='sketch'||slot==='depth';
 const hasHistory=unifiedHistory&&slot!=='source'&&slot!=='other'&&slot!=='depth';
 const [library,setLibrary]=useState<'history'|'assets'>('assets');
 const [origin,setOrigin]=useState('all');
 const [staged,setStaged]=useState<string[]>([]);
 const [groupName,setGroupName]=useState(''),[libraryDeferred,setLibraryDeferred]=useState(''),[showAll,setShowAll]=useState(false);
 const collectionName=localSelection?localSelection.collection:slot==='other'?(other?.hasLibrary?other.name:undefined):referenceAssetLibraries[slot];
 const aliases=referenceCollectionIndex(state.prefs.referenceLibraries);
 const canonicalCollection=(name:string)=>aliases.get(name)??name;
 const collection=collectionName?canonicalCollection(collectionName):undefined;
 const referenceDestination=localSelection||slot==='source'?undefined:slot==='other'?(other?.name?referenceCollectionName(other.name):undefined):referenceAssetLibraries[slot];
 const onlyLibrary=!showAll&&(slot==='decompose'||slot==='white'||single||slot==='other'&&!!collection);
 const direct=slot==='source'||immediate;
 const inputs=state.draft.inputs??state.prefs.quick.inputs;
 const picked=localSelection?.ids??(slot==='source'?(state.draft.sourceId?[state.draft.sourceId,...inputs?.extraSourceIds??[]]:[]):
  slot==='other'?(inputs?.otherReferences?.find(group=>group.name===other?.name)?.assetIds??[]):
  immediate?(inputs?referenceIdsForSlot(inputs,slot).filter((id):id is string=>!!id):[]):staged);
 function toggle(id:string){
  if(direct){void run(()=>onToggle(id,()=>mounted.current));return;}
  setStaged(previous=>previous.includes(id)?previous.filter(item=>item!==id):[...previous,id]);
 }
 const mounted=useRef(true),pending=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function run(action:()=>Promise<void>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{await action();}
  catch(reason){if(mounted.current)setError(reason instanceof Error?reason.message:'图片未添加成功，请重试');}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 async function choose(load:()=>Promise<string|string[]>,fromHistory=false){
  await run(async()=>{
   const value=await load();const ids=Array.isArray(value)?value:[value];if(!mounted.current)return;
   const selection=slot==='source'?[...new Set([...picked,...ids])]:ids;
   if(selection.length||slot==='source')await onSelect(selection,()=>mounted.current,slot==='source'?picked:undefined,fromHistory);
  });
 }
 function importFiles(files:File[]){
  if(pending.current)return;
  if(localSelection&&files.length>localSelection.remaining){setError('当前没有足够的修改参考名额');return;}
  if(slot==='other'&&!other?.name){setError('请先选择或新建参考分组，再粘贴图片');return;}
  if(!files.length||single&&files.length!==1){setError('每个参考栏位一次添加一张图片，请只选择一张。');return;}
  if(files.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type))){setError('请选择 PNG、JPG 或 WebP 图片。');return;}
  void choose(async()=>{const ids:string[]=[];for(const file of files){if(!mounted.current)break;ids.push(await upload(file,file.name||label,false,collection));}return ids;});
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
   if(slot==='other'&&!other?.name)throw Error('请先选择或新建参考分组，再粘贴图片');
   if(!navigator.clipboard?.read)throw new Error('请保持此窗口打开，复制图片后按 Ctrl+V。');
   let items:ClipboardItem[];
   try{items=await navigator.clipboard.read();}catch{throw new Error('无法直接读取剪贴板，请在此窗口按 Ctrl+V 粘贴图片。');}
   // Closing the picker while a permission prompt is open must not start a late import.
   if(!mounted.current)return '';
   const images=items.flatMap(item=>{const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));return type?[{item,type}]:[];});
   if(localSelection&&images.length>localSelection.remaining)throw Error('当前没有足够的修改参考名额');
   if(!images.length||single&&images.length!==1)throw new Error(images.length?'每个参考栏位一次添加一张图片，请只复制一张。':'剪贴板里没有图片，请复制图片后再粘贴。');
   const ids:string[]=[];for(const {item,type} of images){const blob=await item.getType(type);if(!mounted.current)break;ids.push(await upload(blob,label,false,collection));}return ids;
  });
 }
 const search=query.trim().toLocaleLowerCase();
 const matches=(asset:AppState['assets'][number],sourceName='')=>
  [asset.name,asset.collection,...asset.directorReferenceCollections??[],...asset.tags,sourceName].some(value=>value.toLocaleLowerCase().includes(search));
 const sourceName=(id?:string)=>{
  if(!id)return '来源未记录';
  if(id===state.draft.sourceId)return '当前样片';
  return state.assets.find(asset=>asset.id===id&&!asset.deletedAt)?.name??'原样片不可用';
 };
 const historicLibrary=onlyLibrary&&hasHistory?new Set(preparationReferences(state).filter(item=>item.kind===slot).map(item=>item.asset.id)):undefined;
 // The catalogue already filters preview rights. Keep those images visible, with selection gated separately.
 const assets=library==='assets'?state.assets.filter(asset=>!asset.deletedAt&&matches(asset)&&
  (!onlyLibrary||!collection||asset.classifiedReferenceCollection===collection||canonicalCollection(asset.collection)===collection||asset.directorReferenceCollections?.some(name=>canonicalCollection(name)===collection)||historicLibrary?.has(asset.id))).sort((a,b)=>b.createdAt-a.createdAt):[];
 const history=hasHistory&&library==='history'?preparationReferences(state).filter(item=>{
  if(item.kind!==slot||isClassifiedAsset(item.asset))return false;
  const current=!!item.sourceId&&item.sourceId===state.draft.sourceId;
  return (origin==='all'||(origin==='current'&&current)||(origin==='other'&&!!item.sourceId&&!current)||
   (origin==='unknown'&&!item.sourceId))&&matches(item.asset,sourceName(item.sourceId));
 }):[];
 const importArea=<div className={`reference-dropzone ${dragging?'is-dragging':''}`} onDragOver={event=>{event.preventDefault();event.stopPropagation();setDragging(true);}} onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDragging(false);}} onDrop={event=>{event.preventDefault();event.stopPropagation();setDragging(false);importFiles(Array.from(event.dataTransfer.files));}}>
   <Icon name="image" size={30}/><strong>{busy?'正在添加图片…':`添加${label}`}</strong>
   <p>{!single?'可拖入多张图片，按顺序追加。':'拖入一张图片。'}或保持此窗口打开按 <kbd>Ctrl+V</kbd> 粘贴</p>
   <div className="actions"><ImagePicker multiple={!single} disabled={busy} onFiles={importFiles}>选择图片</ImagePicker><button type="button" className="button" disabled={busy} aria-label={`粘贴${label}`} onClick={()=>void paste()}><Icon name="copy"/>从剪贴板粘贴</button></div>
   <small>支持 PNG、JPG、WebP；添加后自动勾选此参考</small>
  </div>;
 return <section className="reference-picker" aria-label={`添加${label}窗口`} aria-busy={busy}>
  {other&&<section className="reference-group-editor" aria-label="其他参考分组">
   {other.names.length>0&&<label>当前分组 <select aria-label="当前参考分组" value={other.name??''} disabled={busy} onChange={event=>other.onChoose(event.target.value)}>
    <option value="">选择分组</option>{other.names.map(name=><option key={name}>{name}</option>)}
   </select></label>}
   <form onSubmit={event=>{event.preventDefault();void run(async()=>{await other.onCreate(groupName,()=>mounted.current);if(mounted.current)setGroupName('');});}}>
    <input aria-label="新参考分组名称" value={groupName} maxLength={40} list="reference-group-suggestions" onChange={event=>setGroupName(event.target.value)} placeholder="选择类别或填写分组名"/>
    <datalist id="reference-group-suggestions">{otherReferenceSuggestions.map(name=><option key={name} value={name}/>)}</datalist>
    <button className="button" type="submit" disabled={busy||!groupName.trim()}>添加参考分组</button>
   </form>
   {other.name&&(other.hasLibrary?<p>上传或粘贴的图片将自动存入「{collection}」资产库。</p>:libraryDeferred!==other.name&&<div className="actions">
    <span>将「{other.name}」建为独立资产库？</span><button className="button" type="button" disabled={busy} onClick={()=>void run(other.onLibrary)}>新建为资产库</button>
    <button className="text-button" type="button" disabled={busy} onClick={()=>setLibraryDeferred(other.name!)}>暂不</button>
   </div>)}
  </section>}
  {!immediate&&importArea}
  {error&&<p className="requirements-error" role="alert">{error}</p>}
  {(!other||other.name)&&<>
  {hasHistory&&<div className="actions" role="group" aria-label="参考选择来源">
   <button type="button" className="button small" disabled={busy} aria-pressed={library==='history'} onClick={()=>setLibrary('history')}>加工历史</button>
   <button type="button" className="button small" disabled={busy} aria-pressed={library==='assets'} onClick={()=>setLibrary('assets')}>本机资产</button>
  </div>}
  {immediate&&<details className="reference-picker-import"><summary>上传、拖入或粘贴图片</summary>{importArea}</details>}
  <div className="reference-library-heading">
   <h3>{library==='history'?label+'历史':'从资产库选择'}</h3>
   <input type="search" aria-label="搜索参考图片" placeholder="搜索图片名称或标签" value={query} onChange={event=>setQuery(event.target.value)}/>
   {library==='assets'&&collection&&slot!=='source'&&<label className="check"><input type="checkbox" aria-label={'只看'+collection+'库'} checked={onlyLibrary} onChange={event=>setShowAll(!event.target.checked)}/>只看{collection}库</label>}
   {library==='history'&&<label>样片来源 <select value={origin} onChange={event=>setOrigin(event.target.value)}>
    <option value="all">全部来源</option><option value="current">当前样片</option>
    <option value="other">其他样片</option><option value="unknown">来源未记录</option>
   </select></label>}
  </div>
  {library==='history'?(history.length?<div ref={masonry} data-image-masonry className="reference-library-grid">{history.map(({asset,sourceId})=><ImageButton style={imageRatio(asset)}
   key={asset.id} className="reference-library-item" disabled={busy} aria-label={`选作${label}：${asset.name}`}
   title="选为本栏参考 · 发送勾选保持原样" onClick={()=>void choose(async()=>asset.id,true)}>
   <AssetImage id={asset.id} alt={asset.name}/><span>{asset.name}</span><small>{sourceName(sourceId)} · {dateLabel(asset.createdAt)}</small>
  </ImageButton>)}</div>:<Empty title="暂无匹配的加工历史">可切换样片来源，或从本机资产选图。</Empty>):<>
   {!direct&&picked.length>0&&<button className="button small" disabled={busy} onClick={()=>void choose(async()=>picked)}>添加选中的 {picked.length} 张</button>}
   {assets.length?<div ref={masonry} data-image-masonry className="reference-library-grid">{assets.map(asset=>{
    if(!canUseAssetReference(asset,referenceDestination))return <div key={asset.id} style={imageRatio(asset)} data-reference-preview-only aria-label={'仅预览：'+asset.name}>
     <div className="reference-library-item">
      <AssetImage id={asset.id} alt={asset.name}/>
      <small className="muted" title={asset.classifiedReferenceCollection?'请在「'+asset.classifiedReferenceCollection+'」使用此图':'此输出当前仅供预览'}>仅预览</small>
      <span>{asset.name}</span>
     </div>
    </div>;
    const selected=picked.includes(asset.id),disabled=busy||!!localSelection&&!localSelection.remaining&&!selected;
    return <div key={asset.id} style={imageRatio(asset)}>
     {(direct||!single)&&<label className="check">
      <input type="checkbox" aria-label={'同时选用 '+asset.name} checked={selected} disabled={disabled} onChange={()=>toggle(asset.id)}/>
      {direct?(selected?'参考图片'+(picked.indexOf(asset.id)+1):'选择'):'多选'}
     </label>}
     <ImageButton className="reference-library-item" disabled={disabled} aria-label={`选作${label}：${asset.name}`}
      title={direct?'单击勾选或取消 · 双击放大':'单击选用 · 双击放大'} onClick={()=>direct?toggle(asset.id):void choose(async()=>asset.id)}>
      <AssetImage id={asset.id} alt={asset.name}/><span>{asset.name}</span>
     </ImageButton>
    </div>;
   })}</div>:<Empty title="暂无匹配图片">可上传或粘贴图片。</Empty>}
  </>}
  </>}
 </section>;
}
