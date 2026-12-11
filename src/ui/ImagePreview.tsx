import {createContext,useCallback,useContext,useEffect,useRef,useState,type ButtonHTMLAttributes,type PointerEvent,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {rpc} from './api';
import {professionalReferenceUrl} from './professional-reference-images';

type Preview={id:string;alt:string;opener?:HTMLElement}&
 ({kind?:undefined;owner?:undefined;sourceAssetId?:undefined;outputRevision?:undefined}|
  {kind:'professional-reference';owner:string;sourceAssetId?:undefined;outputRevision?:undefined}|
  {kind:'category-result';owner?:undefined;sourceAssetId:string;outputRevision:number});
const PreviewContext=createContext<((image:Preview)=>void)|null>(null);
export const ImageButtonContext=createContext(false);
export const useImagePreview=()=>useContext(PreviewContext);
export function ImagePreviewProvider({children}:{children:ReactNode}){
 const [preview,setPreview]=useState<Preview>();
 const open=useCallback((image:Preview)=>setPreview(image),[]);
 const close=useCallback(()=>setPreview(undefined),[]);
 return <PreviewContext.Provider value={open}>{children}{preview&&createPortal(<ImagePreview key={preview.id} image={preview} onClose={close}/>,document.body)}</PreviewContext.Provider>;
}

// Keep single-click actions, but wait briefly so a double-click never toggles a
// reference or navigates away before the image preview opens. Keyboard clicks are immediate.
export function ImageButton({children,onClick,disabled,...props}:Omit<ButtonHTMLAttributes<HTMLButtonElement>,'onClick'|'onDoubleClick'|'onDoubleClickCapture'>&{onClick?:()=>void}){
 const open=useImagePreview(),timer=useRef<number|undefined>(undefined),button=useRef<HTMLButtonElement>(null);
 const current=useRef({onClick,disabled});current.current={onClick,disabled};
 const cancel=()=>{window.clearTimeout(timer.current);timer.current=undefined;};
 useEffect(()=>cancel,[]);
 const image=()=>button.current?.querySelector<HTMLImageElement>('img[data-preview-asset]');
 const preview=()=>{const img=image();if(open&&img)open({id:img.dataset.previewAsset!,alt:img.alt,opener:button.current??undefined});};
 return <button {...props} ref={button} type={props.type??'button'} disabled={!!disabled&&!open} aria-disabled={disabled||undefined} aria-keyshortcuts="Shift+Enter" title={props.title??'单击操作 · 双击放大 · Shift+Enter 预览'}
  onKeyDown={event=>{if(event.key==='Enter'&&event.shiftKey){event.preventDefault();cancel();preview();}else props.onKeyDown?.(event);}}
  onClick={event=>{cancel();if(disabled)return;if(!open||!image()||event.detail===0){onClick?.();return;}if(event.detail===1)timer.current=window.setTimeout(()=>{if(!current.current.disabled)current.current.onClick?.();},350);}}
  onDoubleClickCapture={event=>{cancel();if(!open||!image())return;event.preventDefault();event.stopPropagation();preview();}}
 ><ImageButtonContext.Provider value={true}>{children}</ImageButtonContext.Provider></button>;
}

type View={scale:number;x:number;y:number};
export function ImagePreview({image,onClose}:{image:Preview;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),stage=useRef<HTMLDivElement>(null),size=useRef({width:0,height:0}),viewRef=useRef<View>({scale:1,x:0,y:0});
 const [view,setView]=useState<View>(viewRef.current),[url,setUrl]=useState(''),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[retry,setRetry]=useState(0);
 const [thumbnailOnly,setThumbnailOnly]=useState(false);
 const drag=useRef<{pointerId:number;x:number;y:number;start:View}|undefined>(undefined);
 const bounds=()=>({width:stage.current?.clientWidth||window.innerWidth,height:stage.current?.clientHeight||Math.max(1,window.innerHeight-110)});
 const fit=()=>{const b=bounds();return Math.min(1,Math.max(1,b.width-32)/size.current.width,Math.max(1,b.height-32)/size.current.height);};
 const commit=(next:View)=>{const b=bounds(),limitX=Math.max(0,(size.current.width*next.scale-b.width)/2),limitY=Math.max(0,(size.current.height*next.scale-b.height)/2);const value={scale:next.scale,x:Math.max(-limitX,Math.min(limitX,next.x)),y:Math.max(-limitY,Math.min(limitY,next.y))};viewRef.current=value;setView(value);};
 const reset=()=>{if(size.current.width)commit({scale:fit(),x:0,y:0});};
 const zoom=(scale:number,anchor={x:0,y:0})=>{if(!size.current.width)return;const old=viewRef.current,nextScale=Math.max(Math.min(.05,fit()),Math.min(8,scale)),ratio=nextScale/old.scale;commit({scale:nextScale,x:anchor.x-(anchor.x-old.x)*ratio,y:anchor.y-(anchor.y-old.y)*ratio});};
 const controls=useRef({zoom,reset});controls.current={zoom,reset};
 useEffect(()=>{
  const element=dialog.current!;element.showModal();
  const cancel=(event:Event)=>{event.preventDefault();event.stopPropagation();onClose();};element.addEventListener('cancel',cancel);
  const embedded=new URLSearchParams(location.search).get('embedded')==='1';
  if(embedded)window.parent.postMessage({portraitStudioOverlay:1,action:'preview-open'},'*');
  return()=>{element.removeEventListener('cancel',cancel);element.close();if(embedded)window.parent.postMessage({portraitStudioOverlay:1,action:'preview-close'},'*');if(image.opener?.isConnected)image.opener.focus();};
 },[onClose,image.opener]);
 useEffect(()=>{
  size.current={width:0,height:0};setUrl('');setError('');setLoaded(false);setThumbnailOnly(false);
  if(image.kind==='professional-reference'){
   const bundled=professionalReferenceUrl(image.owner,image.id);
   if(bundled)setUrl(bundled);else setError('当前专业图例不可用');
   return;
  }
  let alive=true;
  const request=image.kind==='category-result'?rpc<{imageUrl?:string}>('categoryReverse.request',{request:{
   op:'output-read',outputId:image.id,outputRevision:image.outputRevision,sourceAssetId:image.sourceAssetId,
  }}).then(result=>{
   if(!result.imageUrl)throw Error('原图暂不可读取');
   return {url:result.imageUrl,thumbnailOnly:false};
  }):rpc<{url:string;thumbnailOnly?:true}>('asset.get',{id:image.id,thumbnail:false});
  void request.then(result=>{
   if(alive){setUrl(result.url);setThumbnailOnly(result.thumbnailOnly===true);}
  }).catch(reason=>{if(alive)setError(reason instanceof Error?reason.message:'原图加载失败');});
  return()=>{alive=false;};
 },[image.id,image.kind,image.owner,image.sourceAssetId,image.outputRevision,retry]);
 useEffect(()=>{
  const element=stage.current!;
  const wheel=(event:WheelEvent)=>{event.preventDefault();const rect=element.getBoundingClientRect(),b=bounds();controls.current.zoom(viewRef.current.scale*Math.exp(-event.deltaY*.0015),{x:event.clientX-rect.left-b.width/2,y:event.clientY-rect.top-b.height/2});};
  element.addEventListener('wheel',wheel,{passive:false});
  const resize=()=>controls.current.reset(),observer=new ResizeObserver(resize);observer.observe(element);
  return()=>{element.removeEventListener('wheel',wheel);observer.disconnect();};
 },[]);
 const stopDrag=(event:PointerEvent<HTMLDivElement>)=>{if(drag.current?.pointerId!==event.pointerId)return;drag.current=undefined;try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{}};
 return <dialog ref={dialog} className="image-preview" aria-label="图片放大预览">
  <header className="image-preview-toolbar"><strong title={image.alt}>{image.alt||'图片预览'}</strong><div className="image-preview-tools"><span aria-live="polite">{loaded?`${Math.round(view.scale*100)}%`:'加载中'}</span><button type="button" className="image-preview-close" aria-label="关闭图片预览" onClick={onClose}>×</button></div></header>
  <div ref={stage} className={`image-preview-stage ${loaded?'ready':''}`} onDoubleClick={event=>{event.preventDefault();event.stopPropagation();}}
   onPointerDown={event=>{if(event.button!==0||!loaded)return;event.preventDefault();drag.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,start:viewRef.current};try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}}}
   onPointerMove={event=>{const d=drag.current;if(!d||event.pointerId!==d.pointerId)return;commit({...d.start,x:d.start.x+event.clientX-d.x,y:d.start.y+event.clientY-d.y});}}
   onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={()=>{drag.current=undefined;}}>
   {url&&!error&&<img src={url} alt={image.alt} draggable={false} onLoad={event=>{const img=event.currentTarget;if(!img.naturalWidth||!img.naturalHeight){setError('原图无法读取，请重试');return;}size.current={width:img.naturalWidth,height:img.naturalHeight};setLoaded(true);reset();}} onError={()=>{setLoaded(false);setError('原图加载失败，请重试');}} style={{width:size.current.width?`${size.current.width*view.scale}px`:undefined,height:size.current.height?`${size.current.height*view.scale}px`:undefined,transform:`translate(-50%, -50%) translate(${view.x}px, ${view.y}px)`,visibility:loaded?'visible':'hidden'}}/>}
   {error?<div className="image-preview-status" role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>重新加载原图</button></div>:!loaded&&<div className="image-preview-status" role="status">正在加载原图…</div>}
  </div><footer className="image-preview-hint">{thumbnailOnly?'当前授权仅预览缩略图 · ':''}滚轮缩放 · 拖动查看 · Esc 返回</footer>
 </dialog>;
}
