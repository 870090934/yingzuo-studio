import {useLayoutEffect,useRef,useState} from 'react';
import {ACTIVE_STATUSES} from '../shared/domain';
import {findStructureRecipe,hasStructurePrompt,hasStructureResult,structureAnalysisStart,structureRecipeName} from '../shared/structure-analysis';
import type {AppState,Job} from '../shared/types';
import {Assets} from './Assets';
import {dateLabel,rpc,upload} from './api';
import {AssetImage,Modal} from './common';
import {StructurePanel} from './VisualAnalysis';
import './structure-analysis.css';

interface Props {
 state:AppState;
 sourceId?:string;
 jobId?:string;
 onResult:(id:string|undefined,sourceId:string)=>void;
 onOpenSource:(id:string)=>void;
 onApply:(job:Job)=>Promise<void>;
 onBack?:()=>void;
 onRefresh:()=>void;
 notify:(text:string,error?:boolean)=>void;
}

export function StructureAnalysisWorkbench({state,sourceId,jobId,onResult,onOpenSource,onApply,onBack,onRefresh,notify}:Props){
 const records=state.jobs.filter(job=>(!job.hidden&&job.snapshot.structureAnalysis)||hasStructureResult(job))
  .sort((a,b)=>b.updatedAt-a.updatedAt);
 const [selection,setSelection]=useState(()=>sourceId??records.find(job=>job.id===jobId)?.snapshot.sourceId??
  state.draft.sourceId??records[0]?.snapshot.sourceId);
 const [libraryOpen,setLibraryOpen]=useState(false);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const locked=useRef(false);
 const root=useRef<HTMLDivElement>(null);
 const {recipe,issue}=findStructureRecipe(state.templates);
 const result=jobId?records.find(job=>job.id===jobId):records.find(job=>job.snapshot.sourceId===selection)??(sourceId?undefined:records[0]);
 const selected=state.assets.find(asset=>asset.id===selection&&!asset.deletedAt);
 const resultSource=state.assets.find(asset=>asset.id===result?.snapshot.sourceId&&!asset.deletedAt);

 useLayoutEffect(()=>{
  function paste(event:ClipboardEvent){
   const dialog=root.current?.closest('dialog');
   if(libraryOpen||!dialog||!(event.target instanceof Node)||!dialog.contains(event.target))return;
   const file=Array.from(event.clipboardData?.files??[]).find(item=>item.type.startsWith('image/'))
    ??Array.from(event.clipboardData?.items??[]).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();
   if(!file)return;
   event.preventDefault();
   event.stopPropagation();
   void run(async()=>{
    const id=await upload(file,file.name||'粘贴的画面',false);
    setSelection(id);
    onResult(undefined,id);
    onRefresh();
   });
  }
  window.addEventListener('paste',paste,true);
  return ()=>window.removeEventListener('paste',paste,true);
 },[libraryOpen,onRefresh,onResult]);

 async function run(action:()=>Promise<void>){
  if(locked.current)return;
  locked.current=true;
  setPending(true);setError('');
  try{await action();}
  catch(reason){setError((reason as Error).message);}
  finally{locked.current=false;setPending(false);}
 }

 const pendingResult=!!result&&(ACTIVE_STATUSES.has(result.status)||result.status==='interrupted');
 async function output(){
  if(!recipe||!selected)return;
  const response=await rpc<{id:string}>(structureAnalysisStart,{request:{sourceId:selected.id,recipeId:recipe.id,version:recipe.version}});
  onResult(response.id,selected.id);
  onRefresh();
 }

 return <div className="structure-workbench" ref={root}>
  {onBack&&<button type="button" className="text-button detail-back" onClick={onBack}>返回上一层</button>}
  <section className="structure-source" aria-label="分析原图">
   {selected&&<AssetImage id={selected.id} alt={selected.name} className="structure-source-image"/>}
   <div>
    <strong>{selected?.name??'尚未选择图片'}</strong>
    <p className="muted">从图片库选择，或按 Ctrl+V 粘贴图片。</p>
    <button className="button" type="button" disabled={pending} onClick={()=>setLibraryOpen(true)}>从图片库选择</button>
   </div>
  </section>
  <div className="actions structure-output-actions">
   <button className="primary" type="button" disabled={!selected||!recipe||pending||pendingResult&&result?.snapshot.sourceId===selected.id}
    onClick={()=>void run(output)}>输出</button>
   <button className="button" type="button" disabled={pending||!result||!hasStructurePrompt(result)||!resultSource}
    onClick={()=>void run(()=>onApply(result!))}>应用到提示词</button>
   <small className="muted">固定反推配方 · {structureRecipeName}{recipe?' · v'+recipe.version:''}</small>
  </div>
  {(error||issue)&&<p role="alert">{error||issue}</p>}
  {!!records.length&&<label className="reverse-model-field">分析记录
   <select aria-label="分析记录" disabled={pending} value={result?.id??''} onChange={event=>{
    const row=records.find(job=>job.id===event.target.value);
    if(row?.snapshot.sourceId){
     setSelection(row.snapshot.sourceId);
     onResult(row.id,row.snapshot.sourceId);
    }
   }}>
    {!result&&<option value="">选择历史分析记录</option>}
    {records.map(job=><option key={job.id} value={job.id}>{state.assets.find(asset=>asset.id===job.snapshot.sourceId)?.name??'原图不可用'} · {dateLabel(job.updatedAt)}</option>)}
   </select>
  </label>}
  {resultSource&&<button className="text-button" type="button" onClick={()=>onOpenSource(resultSource.id)}>查看分析原图 · {resultSource.name}</button>}
  {result?hasStructureResult(result)?<StructurePanel prefs={state.prefs} notify={notify} analysis={result.analysis}/>:
   <p role="status">{result.error||result.stage}</p>:
   <p role="status">{jobId?'正在读取本次分析…':records.length?'这张图暂无画面结构分析记录。':'还没有画面结构分析记录。'}</p>}
  {libraryOpen&&<Modal title="选择画面结构分析原图" wide onClose={()=>setLibraryOpen(false)}>
   <Assets state={state} activeId={selection} pick={id=>{setSelection(id);onResult(undefined,id);setLibraryOpen(false);setError('');}}/>
  </Modal>}
 </div>;
}
