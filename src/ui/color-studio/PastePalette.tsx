import {useEffect,useRef,useState} from 'react';
import {palette,sampledSwatch,type Palette} from '../../shared/color/color';
import {fullRegion,type Analysis} from '../../shared/color/analysis';
import {checkImage} from '../../shared/color/image-bounds';

export function PastePalette({adopt}:{adopt:(p:Palette)=>void}){
 const root=useRef<HTMLDivElement>(null),job=useRef<Worker|undefined>(undefined),sequence=useRef(0);
 const [status,setStatus]=useState(''),[result,setResult]=useState<Palette>();
 function begin(){
  job.current?.terminate();job.current=undefined;setResult(undefined);setStatus('');
  return ++sequence.current;
 }
 async function extract(blob:Blob,token:number){
  try{
   await checkImage(blob);
   if(token!==sequence.current)return;
   const worker=new Worker(chrome.runtime.getURL('color-worker.js'));job.current=worker;
   setStatus('正在提取主要颜色…');
   worker.onmessage=({data})=>{
    worker.terminate();if(token!==sequence.current)return;
    if(data.error){setStatus(data.error);return;}
    const a:Analysis=data.analysis;
    if(!a.colors.length){setStatus('图片没有可提取的可见颜色');return;}
    const colors=a.colors.map((c,i)=>({...sampledSwatch(c,i),weight:c.percent}));
    setResult({...palette(colors,'粘贴图片配色'),source:{algorithm:a.version,region:fullRegion,sample:[a.width,a.height]}});
    setStatus('');
   };
   worker.onerror=e=>{worker.terminate();if(token===sequence.current)setStatus('取色失败 · '+e.message);};
   worker.postMessage({kind:'analyze',side:512,blob,region:fullRegion,count:6});
  }catch(e){if(token===sequence.current)setStatus((e as Error).message);}
 }
 useEffect(()=>{
  function paste(e:ClipboardEvent){
   const dialogs=document.querySelectorAll('dialog[open]');
   if(dialogs.length&&!dialogs[dialogs.length-1].contains(root.current))return;
   const image=Array.from(e.clipboardData?.files??[]).find(f=>f.type.startsWith('image/'));
   if(!image)return;
   e.preventDefault();e.stopImmediatePropagation();void extract(image,begin());
  }
  window.addEventListener('paste',paste,true);
  return ()=>{window.removeEventListener('paste',paste,true);sequence.current++;job.current?.terminate();};
 },[]);
 async function read(){
  const token=begin();
  try{
   for(const item of await navigator.clipboard.read()){
    const type=item.types.find(t=>t.startsWith('image/'));
    if(type){const blob=await item.getType(type);if(sequence.current===token)await extract(blob,token);return;}
   }
   if(token===sequence.current)setStatus('剪贴板中没有图片，请先复制图片');
  }catch{if(token===sequence.current)setStatus('请在配色设计中按 Ctrl+V 粘贴图片');}
 }
 return <div className="cs-paste-palette" ref={root}>
  <button type="button" onClick={read} title="复制图片后可直接按 Ctrl+V">粘贴图片取色</button>
  {status&&<small role="status">{status}</small>}
  {result&&<div className="cs-paste-result"><div className="cs-band" aria-label="图片候选配色">{result.colors.map(c=><i key={c.id} style={{background:c.hex,flex:c.weight}} title={c.role+' · '+c.hex+' · '+c.sourcePercent?.toFixed(1)+'%'}/>)}</div>
  <button type="button" onClick={()=>{adopt(result);begin();}}>采用图片配色</button><button type="button" onClick={begin}>取消</button></div>}
 </div>;
}
