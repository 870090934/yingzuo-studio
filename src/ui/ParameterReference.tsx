import {useRef,useState} from 'react';
import type {ReferenceImage} from '../shared/configurator';

async function readPicture(file:File):Promise<string>{
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 PNG、JPEG 或 WebP 图片');
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');if(!context)throw Error('无法读取图片');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/webp',.88);
 }finally{bitmap.close();}
}

export function ReferenceEditor({images,onSave,notify}:{images:ReferenceImage[];onSave:(images:ReferenceImage[])=>void;notify:(s:string,error?:boolean)=>void}){
 const [draft,setDraft]=useState<ReferenceImage[]|null>(null),[busy,setBusy]=useState(false);
 if(!draft)return <button className="text-button" onClick={()=>setDraft(structuredClone(images))}>管理参考图{images.length?' · '+images.length:''}</button>;
 async function upload(files:File[],index?:number){
  if(!files.length)return;
  setBusy(true);
  try{
   const added:ReferenceImage[]=[];
   for(const file of files)added.push({src:await readPicture(file)});
   setDraft(old=>old&&(index===undefined?[...old,...added]:old.map((entry,i)=>i===index?{...entry,src:added[0].src}:entry)));
  }catch(e){notify((e as Error).message,true);}finally{setBusy(false);}
 }
 function move(index:number,offset:number){
  setDraft(old=>{if(!old)return old;const next=[...old];[next[index],next[index+offset]]=[next[index+offset],next[index]];return next;});
 }
 return <fieldset className="vc-image-editor" disabled={busy}><legend>效果参考图</legend>
 {draft.map((image,i)=><article key={i}><ParameterReference key={image.src} src={image.src} name={'第'+(i+1)+'张'}/>
 <div className="actions"><button type="button" disabled={!i} onClick={()=>move(i,-1)}>前移</button><button type="button" disabled={i===draft.length-1} onClick={()=>move(i,1)}>后移</button><button type="button" onClick={()=>setDraft(draft.filter((_,j)=>i!==j))}>删除</button></div>
 <label>替换图片<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(Array.from(e.target.files??[]),i);e.target.value='';}}/></label>
 <details><summary>图片信息</summary>{([['generation_prompt','生成提示词'],['model','生成模型'],['seed','Seed'],['notes','用户备注']] as const).map(([key,label])=><label key={key}>{label}<input value={image[key]??''} onChange={e=>setDraft(draft.map((entry,j)=>j===i?{...entry,[key]:e.target.value}:entry))}/></label>)}</details></article>)}
 <label>添加参考图<input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(Array.from(e.target.files??[]));e.target.value='';}}/></label>
 <div className="actions"><button type="button" className="button small" onClick={()=>{onSave(draft);setDraft(null);}}>保存参考图</button><button type="button" className="text-button" onClick={()=>setDraft(null)}>取消</button></div></fieldset>;
}

export function ParameterReference({src,name}:{src:string;name:string}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [failed,setFailed]=useState(false);
 if(failed)return null;
 return <><button type="button" className="vc-reference" aria-label={'放大'+name+'参考图'} onClick={()=>dialog.current?.showModal()}>
 <img loading="lazy" src={src} alt={name+'效果参考'} onError={()=>setFailed(true)}/></button>
 <dialog ref={dialog} className="vc-lightbox" aria-label={name+'效果参考图'} onCancel={e=>e.stopPropagation()} onClick={e=>{if(e.target===dialog.current)dialog.current.close();}}>
 <button type="button" autoFocus onClick={()=>dialog.current?.close()}>关闭大图</button>
 <img src={src} alt={name+'效果参考大图'} loading="lazy"/></dialog></>;
}
