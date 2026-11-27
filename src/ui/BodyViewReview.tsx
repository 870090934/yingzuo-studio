import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {bodyReviewIdentity,bodyViewIssue,bodyViewSlots,isBodyReviewReady,
 type BodyReviewSlot,type BodyReviewViews,type BodyViewImage,type BodyViewSlot} from '../shared/body-view-review';
import {draftSignature} from '../shared/draft-comparison';
import {LOCAL_IMAGE_BYTES,type AppState,type CharacterCard} from '../shared/types';
import {imageFormat} from '../background/image-format';
import {Field,ImagePicker} from './common';

const slotLabels={front:'正面',side:'侧面',back:'背面'};
const slotGuidance={front:'头足完整，正面自然站立。',side:'约 90°，标明人物自身左右侧。',back:'约 180°，确认头、双足与可见背部衣件。'};
const READ_TIMEOUT_MS=15_000;
function animated(bytes:Uint8Array,mime:string){
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(mime==='image/webp')return bytes[12]===86&&bytes[13]===80&&bytes[14]===56&&bytes[15]===88&&!!(bytes[20]&2);
 if(mime!=='image/png')return false;
 for(let offset=8;offset+12<=bytes.byteLength;){
  const size=data.getUint32(offset);
  if(size>bytes.byteLength-offset-12)break;
  const type=data.getUint32(offset+4);
  if(type===0x6163544c)return true;
  if(type===0x49454e44)break;
  offset+=12+size;
 }
 return false;
}

async function readBodyFile(file:File,signal:AbortSignal):Promise<Omit<BodyViewImage,'url'>&{blob:Blob}>{
 if(!file.size||file.size>LOCAL_IMAGE_BYTES)throw Error('请选择 20 MiB 以内的非空图片');
 const bytes=await file.arrayBuffer();
 signal.throwIfAborted();
 const mime=imageFormat(new Uint8Array(bytes));
 if(!mime||!['image/png','image/jpeg','image/webp'].includes(mime)||animated(new Uint8Array(bytes),mime))
  throw Error('仅支持 PNG、JPEG 或 WebP 静态图片');
 const blob=new Blob([bytes],{type:mime});
 const bitmap=await createImageBitmap(blob);
 const {width,height}=bitmap;
 bitmap.close();
 signal.throwIfAborted();
 if(!width||!height||width*height>64_000_000)throw Error('图片尺寸无效或超过 6400 万像素');
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 signal.throwIfAborted();
 const sha256=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
 return {sha256,width,height,mime,blob};
}

export function BodyViewReview({card,assets,onClose}:{
 card:CharacterCard;assets:AppState['assets'];onClose:()=>void
}){
 const [views,setViews]=useState<BodyReviewViews>({});
 const [basisText,setBasisText]=useState('');
 const [pending,setPending]=useState<Partial<Record<BodyViewSlot,boolean>>>({});
 const [errors,setErrors]=useState<Partial<Record<BodyViewSlot,string>>>({});
 const reads=useRef(new Map<BodyViewSlot,AbortController>());
 const urls=useRef(new Map<BodyViewSlot,string>());
 const headingId=useId();
 const heading=useRef<HTMLHeadingElement>(null);
 const identity=bodyReviewIdentity(card,assets);
 const identityKey=draftSignature([card.id,card.updatedAt,identity]);
 const basis=draftSignature({identityKey,basisText})!;
 const hasPending=bodyViewSlots.some(slot=>pending[slot]);
 const approved=isBodyReviewReady(views,basis,!!identity)&&!hasPending&&!Object.values(errors).some(Boolean);

 useEffect(()=>{
  heading.current?.focus();
  const activeReads=reads.current,activeUrls=urls.current;
  return ()=>{
   for(const read of activeReads.values())read.abort();
   for(const url of activeUrls.values())URL.revokeObjectURL(url);
   activeReads.clear();
   activeUrls.clear();
  };
 },[]);
 useLayoutEffect(()=>{
  for(const read of reads.current.values())read.abort();
  for(const url of urls.current.values())URL.revokeObjectURL(url);
  reads.current.clear();
  urls.current.clear();
  setViews({});
  setBasisText('');
  setErrors({});
  setPending({});
 },[identityKey]);

 function choose(slot:BodyViewSlot,files:File[]){
  if(files.length!==1){setErrors(current=>({...current,[slot]:'一次请选择一张图片'}));return;}
  reads.current.get(slot)?.abort();
  const controller=new AbortController();
  reads.current.set(slot,controller);
  setPending(current=>({...current,[slot]:true}));
  setErrors(current=>({...current,[slot]:undefined}));
  const timer=window.setTimeout(()=>{
   if(reads.current.get(slot)!==controller)return;
   controller.abort();
   reads.current.delete(slot);
   setPending(current=>({...current,[slot]:false}));
   setErrors(current=>({...current,[slot]:'本地图片读取超时，请重新选择'}));
  },READ_TIMEOUT_MS);
  controller.signal.addEventListener('abort',()=>window.clearTimeout(timer),{once:true});
  void readBodyFile(files[0],controller.signal).then(({blob,...image})=>{
   if(controller.signal.aborted)return;
   const previous=urls.current.get(slot);
   if(previous)URL.revokeObjectURL(previous);
   const url=URL.createObjectURL(blob);
   urls.current.set(slot,url);
   setViews(current=>({...current,[slot]:{image:{...image,url},side:current[slot]?.side}}));
  }).catch(error=>{
   if(!controller.signal.aborted)setErrors(current=>({...current,[slot]:error instanceof Error?error.message:'无法读取本地图片'}));
  }).finally(()=>{
   window.clearTimeout(timer);
   if(reads.current.get(slot)!==controller)return;
   reads.current.delete(slot);
   setPending(current=>({...current,[slot]:false}));
  });
 }
 function clear(slot:BodyViewSlot){
  reads.current.get(slot)?.abort();
  reads.current.delete(slot);
  const url=urls.current.get(slot);
  if(url)URL.revokeObjectURL(url);
  urls.current.delete(slot);
  setPending(current=>({...current,[slot]:false}));
  setErrors(current=>({...current,[slot]:undefined}));
  setViews(current=>({...current,[slot]:undefined}));
 }
 function change(slot:BodyViewSlot,patch:Partial<BodyReviewSlot>){
  setViews(current=>{
   const previous=current[slot];
   return previous?{...current,[slot]:{...previous,...patch}}:current;
  });
 }
 function changeBasis(value:string){
  if(value===basisText)return;
  setBasisText(value);
  setViews(current=>Object.fromEntries(bodyViewSlots.map(slot=>[slot,current[slot]&&{...current[slot],review:undefined}])));
 }

 return <section className="body-view-review" aria-labelledby={headingId}>
  <button type="button" className="text-button" onClick={onClose}>返回人物卡编辑</button>
  <h3 id={headingId} ref={heading} tabIndex={-1}>全身参考预审</h3>
  <p className="muted">每张图只在本窗口展示，关闭或刷新即清除。</p>
  <p className="muted">已保存的人物依据：{card.name}{identity?(identity.versionId?' · 已选确认版':' · 已选原照'):' · 当前没有有效已选身份参考'}</p>
  <Field label="体型与衣装基准" hint="可记录三张图共用的站姿、体型及衣装条件。改动会重置已审阅状态。">
   <input aria-label="体型与衣装基准" value={basisText} maxLength={160} onChange={event=>changeBasis(event.target.value)}/>
  </Field>
  <div className="body-view-slots">{bodyViewSlots.map(slot=>{
   const view=views[slot],label=slotLabels[slot];
   const issue=bodyViewIssue(slot,views);
   const reviewed=view?.review?.basis===basis&&!issue&&identity?view.review.decision:undefined;
   return <fieldset className="body-view-slot" key={slot}
    onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}}
    onDrop={event=>{event.preventDefault();if(event.dataTransfer.files.length)choose(slot,Array.from(event.dataTransfer.files));}}>
    <legend>{label}</legend>
    <small className="muted">{slotGuidance[slot]}</small>
    {view?<img src={view.image.url} alt={label+'全身照片'} />:<p className="muted">未知 · 尚无{label}图片</p>}
    <div className="actions"><ImagePicker disabled={pending[slot]} onFiles={files=>choose(slot,files)}>{view?'更换':'选择'}{label}图片</ImagePicker>
     {(view||pending[slot])&&<button className="text-button" type="button" onClick={()=>clear(slot)}>{pending[slot]?'取消读取':'清除'}{label}</button>}
    </div>
    {errors[slot]&&<p className="requirements-error" role="alert">{errors[slot]}</p>}
    {view&&<>
     {slot==='side'&&<Field label="人物自身侧别"><select aria-label="人物自身侧别" value={view.side??''}
      onChange={e=>change(slot,{side:e.target.value as BodyReviewSlot['side']||undefined,review:undefined})}>
      <option value="">请选择</option><option value="left">左侧</option><option value="right">右侧</option>
     </select></Field>}
     <Field label={label+'来源'}><select aria-label={label+'来源'} value={view.source??''} onChange={e=>change(slot,{source:e.target.value as BodyReviewSlot['source']||undefined,review:undefined})}>
      <option value="">待核对</option><option value="independent">独立拍摄或取样</option><option value="collage">由合照或拼图裁出</option><option value="unknown">来源未知</option>
     </select></Field>
     <Field label={label+'取样标记'} hint="为每张填写不同的原始拍摄或独立来源标记。">
      <input aria-label={label+'取样标记'} value={view.captureId??''} maxLength={100} onChange={e=>change(slot,{captureId:e.target.value,review:undefined})}/>
     </Field>
     <small className="muted">{view.image.width} × {view.image.height} · SHA-256 {view.image.sha256.slice(0,12)}</small>
     <p className="muted" aria-live="polite">{reviewed==='reviewed'?'已通过本地审阅':reviewed==='rejected'?'本地审阅未通过':issue??'待本地审阅'}</p>
     <div className="actions">
      <button className="button" type="button" disabled={!!issue||!identity||pending[slot]||!!errors[slot]} onClick={()=>change(slot,{review:{decision:'reviewed',basis}})}>确认{label}本地审阅</button>
      <button className="text-button" type="button" disabled={pending[slot]} onClick={()=>change(slot,{review:{decision:'rejected',basis}})}>标记{label}不通过</button>
     </div>
    </>}
   </fieldset>;
  })}</div>
  <p role="status" className="requirements-note">{approved?'临时预审齐备。三张图仅供本地对照。':hasPending?'正在读取本地图片…':'临时预审未齐备'}</p>
 </section>;
}
