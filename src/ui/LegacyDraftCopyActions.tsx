import {useRef,useState} from 'react';
import {rpc} from './api';
import type {LegacyDraftCopy} from '../background/legacy-draft-copy';

type Inspection=Awaited<ReturnType<LegacyDraftCopy['inspect']>>;
function body(item:Inspection['original']){
 if(!item.present)return '原件不存在';
 if(!item.hasPrompt)return '未保存正文字段';
 return item.text===''?'（空正文）':item.text??'无法解释的正文格式';
}

export function LegacyDraftCopyActions({editedText}:{editedText?:string}){
 const [info,setInfo]=useState<Inspection>();
 const [message,setMessage]=useState('');
 const [pending,setPending]=useState(false);
 const busy=useRef(false);
 async function request(save:boolean){
  if(busy.current)return;
  busy.current=true;setPending(true);setMessage('');
  try{
   if(save&&(!info?.canCopy||!info.digest))return;
   const next=save?await rpc<Inspection>('draft.legacy.saveCopy',{
    expectedDigest:info!.digest,expectedRevision:info!.revision,
    ...(editedText===undefined?{}:{text:editedText})
   }):await rpc<Inspection>('draft.legacy.inspect');
   setInfo(next);
   if(save)setMessage('兼容副本已保存，原稿保留。');
  }catch(error){setInfo(undefined);setMessage((error as Error).message);}
  finally{busy.current=false;setPending(false);}
 }
 return <details onToggle={event=>{if(event.currentTarget.open)void request(false);}}>
  <summary>旧稿与兼容副本</summary>
  {info&&<>
   {info.diverged&&<p role="status">原稿与副本已分叉，请分别查看两份正文。</p>}
   <div>当前原稿<pre>{body(info.original)}</pre></div>
   {info.diverged&&info.base&&<div>创建副本时的原稿<pre>{body(info.base)}</pre></div>}
   {info.copy&&<div>兼容副本 · 修订 {info.revision}<pre>{body(info.copy)}</pre></div>}
   {!info.canCopy&&!info.diverged&&<p>此原稿仅可查看。</p>}
   {info.canCopy&&(!info.copy||editedText!==undefined)&&<button type="button" data-save-legacy-copy="" disabled={pending}
    onClick={()=>void request(true)}>{info.copy?'将当前正文保存到副本':'另存兼容副本'}</button>}
  </>}
  <button type="button" disabled={pending} onClick={()=>void request(false)}>重新读取旧稿和副本</button>
  {message&&<p role="status">{message}</p>}
 </details>;
}
