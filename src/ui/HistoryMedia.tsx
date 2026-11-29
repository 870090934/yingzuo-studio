import {useEffect,useRef,useState} from 'react';
import type {HistoryMedia as Media,HistoryMediaSlot} from '../shared/history-media';
import {rpc} from './api';

export function HistoryMedia({creationId,workAssetId,slot,role,thumbnail=false,className='',onOpen}:{
 creationId:string;workAssetId:string;slot:HistoryMediaSlot;role:string;thumbnail?:boolean;
 className?:string;onOpen?:(assetId:string)=>void;
}) {
 const kind=slot.kind;
 const index='index' in slot?slot.index:undefined;
 const key=JSON.stringify([creationId,workAssetId,kind,index,thumbnail]);
 const [entry,setEntry]=useState<{key:string;media:Media}>();
 const liveKey=useRef(key);liveKey.current=key;
 const mounted=useRef(false);
 const load=()=>rpc<Media>('assetWorkbench.request',{request:{op:'history.read',request:{creationId,workAssetId,slot,thumbnail}}});
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);

 useEffect(()=>{
  let active=true,sequence=0;
  const currentSlot:HistoryMediaSlot=kind==='work'||kind==='parent'?{kind}:{kind,index:index!};
  async function refresh() {
   const epoch=++sequence;
   if(document.hidden)return;
   try {
    const media=await rpc<Media>('assetWorkbench.request',{request:{op:'history.read',request:{creationId,workAssetId,slot:currentSlot,thumbnail}}});
    if(active&&epoch===sequence)setEntry({key,media});
   }catch {
    if(active&&epoch===sequence)setEntry({key,media:{status:'unavailable'}});
   }
  }
  function recheck() {
   setEntry(undefined);
   void refresh();
  }
  void refresh();
  const timer=window.setInterval(()=>void refresh(),2500);
  document.addEventListener('visibilitychange',recheck);
  return ()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',recheck);};
 },[creationId,workAssetId,kind,index,key,thumbnail]);

 const media=entry?.key===key?entry.media:undefined;
 if(media?.status!=='available')return <span className={className} role="status">{media?.status==='unknown'?'历史图片未记录':media?'关联图片不可用':'正在核对历史图片'}</span>;
 const alt=role+' · '+media.name;
 const assetId=media.assetId;
 const image=<img className={className} src={media.url} alt={alt}/>;
 async function open(){
  const current=await load().catch(()=>({status:'unavailable'} as const));
  if(!mounted.current||liveKey.current!==key||document.hidden)return;
  setEntry({key,media:current});
  if(current.status==='available'&&current.assetId===assetId)onOpen?.(current.assetId);
 }
 return onOpen?<button type="button" className="image-button" title={alt} onClick={()=>void open()}>{image}</button>:image;
}
