import {useContext,useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {rpc} from './api';
import {ImageButtonContext,useImagePreview} from './ImagePreview';
export {ImageButton} from './ImagePreview';
export function Icon({name,size=18}:{name:string;size?:number}){
 const paths:Record<string,ReactNode>={
  plus:<path d="M12 5v14M5 12h14"/>,close:<path d="m6 6 12 12M18 6 6 18"/>,image:<><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.5"/><path d="m3 16 5-5 5 5 3-3 5 5"/></>,
  spark:<><path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7Z"/><path d="m20 2 .6 1.4L22 4l-1.4.6L20 6l-.6-1.4L18 4l1.4-.6Z"/></>,
  person:<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,grid:<><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  settings:<><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor"/><circle cx="15" cy="17" r="3" fill="currentColor"/></>,download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,upload:<><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></>,
  copy:<><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v13h5"/></>,check:<path d="m5 12 4 4L19 6"/>,search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></>,
  arrow:<path d="M4 12h16m-6-6 6 6-6 6"/>,back:<path d="M20 12H4m6-6-6 6 6 6"/>,refresh:<><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/></>,
  heart:<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>,trash:<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></>,
  crop:<><path d="M8 3v13a1 1 0 0 0 1 1h12M3 8h13a1 1 0 0 1 1 1v12"/></>,template:<><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/></>,external:<><path d="M14 3h7v7M10 14 21 3M11 4H4v16h16v-7"/></>,queue:<><path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/></>,chevron:<path d="m9 5 7 7-7 7"/>,info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
 };
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]??paths.image}</svg>;
}
export function AssetImage({id,full=false,className='',alt='参考图片'}:{id?:string;full?:boolean;className?:string;alt?:string}){
 const open=useImagePreview(),insideButton=useContext(ImageButtonContext);
 const [url,setUrl]=useState('');useEffect(()=>{let alive=true;setUrl('');if(id)void rpc<{url:string}>('asset.get',{id,thumbnail:!full}).then(r=>{if(alive)setUrl(r.url);}).catch(()=>{});return()=>{alive=false;};},[id,full]);
 return url?<img src={url} className={className} alt={alt} loading="lazy" decoding="async" data-preview-asset={id} title="双击放大图片" tabIndex={open&&!insideButton?0:undefined} onDoubleClick={event=>{if(!id||!open)return;event.preventDefault();event.stopPropagation();open({id,alt,opener:event.currentTarget});}} onKeyDown={event=>{if(!insideButton&&id&&open&&(event.key==='Enter'||event.key===' ')){event.preventDefault();open({id,alt,opener:event.currentTarget});}}}/>:<span className={`image-placeholder ${className}`} aria-label={alt}><Icon name="image" size={24}/></span>;
}
function focusDialogTarget(target:HTMLElement|null|undefined){
 if(!target?.isConnected||target.matches(':disabled,[aria-disabled="true"]')||target.closest('[hidden],[inert]'))return false;
 target.focus({preventScroll:true});
 return target.ownerDocument.activeElement===target;
}
export function Modal({title,children,onClose,wide=false,suspended=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean;suspended?:boolean}){
 const titleId=useId(),ref=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{
  if(suspended)return;
  const dialog=ref.current!;
  const doc=dialog.ownerDocument;
  const active=doc.activeElement;
  const opener=active instanceof HTMLElement&&active!==doc.body?active:null;
  const parent=opener?.closest<HTMLDialogElement>('dialog[open]');
  dialog.showModal();
  return ()=>{
   const shouldRestore=doc.activeElement===doc.body||dialog.contains(doc.activeElement);
   dialog.close();
   if(!shouldRestore||focusDialogTarget(opener))return;
   if(parent?.open&&focusDialogTarget(parent.querySelector<HTMLElement>('.modal-head button,.cs-top > button,.image-preview-close')))return;
   focusDialogTarget(doc.querySelector<HTMLElement>('.studio-header .brand,.cs-top > button'));
  };
 },[suspended]);
 return <dialog ref={ref} hidden={suspended} aria-labelledby={titleId} className={`modal ${wide?'wide':''}`} onKeyDown={event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.nativeEvent.isComposing||!event.currentTarget.closest('#yz-live-layer'))return;
  event.preventDefault();event.stopPropagation();onClose();
 }} onCancel={event=>{
  if(event.target!==event.currentTarget)return;
  event.preventDefault();event.stopPropagation();onClose();
 }}>
  <div className="modal-head"><div><span className="eyebrow">映作 / STUDIO</span><h2 id={titleId}>{title}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="关闭"><Icon name="close"/></button></div>
  <div className="modal-body">{children}</div>
 </dialog>;
}
export function Field({label,hint,children}:{label:string;hint?:string;children:ReactNode}){return <label className="field"><span className="field-label">{label}</span>{children}{hint&&<small>{hint}</small>}</label>;}
export function Empty({icon='image',title,children}:{icon?:string;title:string;children?:ReactNode}){return <div className="empty"><div className="empty-icon"><Icon name={icon} size={30}/></div><h3>{title}</h3><p>{children}</p></div>;}
export function ImagePicker({onFiles,multiple=false,children,disabled=false}:{onFiles:(files:File[])=>void;multiple?:boolean;children?:ReactNode;disabled?:boolean}){
 const ref=useRef<HTMLInputElement>(null);return <><input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" multiple={multiple} hidden onChange={e=>{const files=Array.from(e.target.files??[]);if(files.length)onFiles(files);e.target.value='';}}/><button className="button" disabled={disabled} onClick={()=>ref.current?.click()}><Icon name="upload"/>{children??'上传图片'}</button></>;
}
export const splitList=(value:string)=>value.split(/[，,、\n]/).map(s=>s.trim()).filter(Boolean);
