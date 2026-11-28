import {useEffect,useRef,useState} from 'react';
import {projectCategoryTrace} from '../../shared/category-reverse-preview';
import {categoryRequest,type Output} from './client';

type Segments=ReturnType<typeof projectCategoryTrace>;
type SegmentKey=Segments[number]['key'];
type TracePurpose='view'|'copy';
type Reader=(purpose:TracePurpose,segment?:SegmentKey)=>Promise<Segments|undefined>;
const statusText={available:'可查看','legacy-missing':'未记录','not-returned':'未返回',unverifiable:'不可核实',restricted:'受限'} as const;

export function CategoryTraceView({initial,read,refreshWhileOpen=false}:{
  refreshWhileOpen?:boolean;initial?:Segments;
  read?:Reader;
}){
  const [segments,setSegments]=useState<Segments|undefined>(initial);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const generation=useRef(0);
  const viewRequest=useRef(0);
  const [expanded,setExpanded]=useState(false);
  const reader=useRef(read);reader.current=read;
  useEffect(()=>{
    if(!expanded||!refreshWhileOpen)return;
    let active=true,timer:number;
    const refresh=async()=>{
      const token=generation.current,request=++viewRequest.current;
      try{
        const current=await reader.current?.('view');
        if(active&&generation.current===token&&viewRequest.current===request)setSegments(current);
      }catch{if(active&&generation.current===token&&viewRequest.current===request)setSegments(undefined);}
      if(active)timer=window.setTimeout(refresh,2000);
    };
    timer=window.setTimeout(refresh,2000);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[expanded,refreshWhileOpen]);
  useEffect(()=>{
    if(initial){generation.current++;setSegments(initial);setNotice('');setBusy(false);}
  },[initial]);
  useEffect(()=>()=>{generation.current++;},[]);
  const visible=segments??projectCategoryTrace(null,'',0,'view');

  async function open(){
    if(!read)return;
    const token=++generation.current,request=++viewRequest.current;setSegments(undefined);
    setBusy(true);setNotice('');
    try{const next=await read('view');if(token===generation.current&&viewRequest.current===request)setSegments(next);}
    catch(error){if(token===generation.current)setNotice(error instanceof Error?error.message:'无法读取当前记录。');}
    finally{setBusy(false);}
  }

  async function copy(key:SegmentKey){
    if(!read||busy)return;
    setBusy(true);setNotice('');
    try{
      const token=generation.current;
      const current=await read('copy',key);if(token!==generation.current)return;
      const part=current?.find(segment=>segment.key===key&&segment.status==='available');
      if(!part?.text){setNotice('当前无权复制此段。');return;}
      await navigator.clipboard.writeText(part.text);
      setNotice('已复制此段。');
    }catch(error){setNotice(error instanceof Error?error.message:'无法复制当前内容。');}
    finally{setBusy(false);}
  }

  return <details onToggle={event=>{setExpanded(event.currentTarget.open);if(event.currentTarget.open)void open();else{generation.current++;setSegments(undefined);setBusy(false);}}}>
    <summary>提示词查看</summary>
    {busy&&!segments&&<p role="status">正在读取…</p>}
    <dl className="metadata category-reverse-trace">{visible.map(part=><div key={part.key}>
      <dt>{part.label}</dt>
      <dd><span className="category-reverse-trace-text">{part.text??statusText[part.status]}</span>
        {(part.text||part.status==='restricted')&&read&&<button type="button" className="text-button" disabled={busy}
          aria-label={'复制'+part.label} onClick={()=>void copy(part.key)}>复制此段</button>}
      </dd>
    </div>)}</dl>
    {notice&&<p role="status">{notice}</p>}
  </details>;
}

export function CategoryOutputTrace({output,sourceAssetId}:{output:Output;sourceAssetId:string}){
  return <CategoryTraceView initial={output.trace??projectCategoryTrace(null,output.outputId,output.outputRevision,'view')}
    read={async (purpose,segment)=>(await categoryRequest<Output>({
      op:'output-read',outputId:output.outputId,outputRevision:output.outputRevision,sourceAssetId,purpose,segment,identity:output.categoryId==='overall'?undefined:output.identity,
    })).trace}/>;
}

export function CategoryAssetTrace({assetId,hasRecord}:{assetId:string;hasRecord:boolean}){
  return <CategoryTraceView refreshWhileOpen read={hasRecord?async (purpose,segment)=>(await categoryRequest<
    {outputId:string;outputRevision:number;sourceAssetId:string;trace:Segments}|null
  >({op:'asset-trace',assetId,purpose,segment}))?.trace:undefined}/>;
}
