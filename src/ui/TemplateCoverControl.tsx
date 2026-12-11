import {useEffect,useState} from 'react';
import type {AssetMeta} from '../shared/types';
import type {TemplateCoverPreview,TemplateCoverReceipt,TemplateCoverTarget} from '../shared/registered-media';
import {rpc} from './api';
import {localMediaChoices} from './localAssetWorkbench';

type Cover={registered:boolean;url:string|null};
const send=<T,>(request:object)=>rpc<T>('assetWorkbench.request',{request});

export function TemplateCoverControl({target,assets}:{target:TemplateCoverTarget;assets:readonly AssetMeta[]}) {
 const [open,setOpen]=useState(false),[assetId,setAssetId]=useState('');
 const [cover,setCover]=useState<Cover>(),[preview,setPreview]=useState<TemplateCoverPreview>();
 const [operation,setOperation]=useState<string>(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const {id,kind,version}=target;

 useEffect(()=>{
  if(!open)return;
  let active=true;
  const refresh=()=>void send<Cover>({op:'cover.read',target:{id,kind,version}})
   .then(value=>{if(active)setCover(value);},()=>{if(active)setCover(undefined);});
  refresh();
  window.addEventListener('focus',refresh);
  return ()=>{active=false;window.removeEventListener('focus',refresh);};
 },[open,id,kind,version]);

 async function perform(action:()=>Promise<void>) {
  setBusy(true);setMessage('');
  try{await action();}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}
 }
 async function reload(){setCover(await send<Cover>({op:'cover.read',target}));}
 async function finish(value:TemplateCoverReceipt){
  setOperation(undefined);setPreview(undefined);setAssetId('');
  setMessage(value.hasCover?'已保存本版封面':'已移除本版封面');
  await reload();
 }
 async function confirm(){
  if(!preview)return;
  const operationId=crypto.randomUUID();
  setOperation(operationId);
  try{
   await finish(await send<TemplateCoverReceipt>({op:'cover.confirm',target,previewId:preview.id,operationId}));
  }catch(error){
   const receipt=await send<TemplateCoverReceipt|null>({op:'cover.receipt',target,operationId}).catch(()=>undefined);
   if(receipt){await finish(receipt);return;}
   if(error instanceof Error&&'code' in error){
    setOperation(undefined);setPreview(undefined);
   }
   throw error;
  }
 }
 return <details open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>本地封面</summary>
  {cover?.url?<img src={cover.url} alt="当前版本封面" width={144}/>:<p className="muted">{cover?.registered?'封面图片不可用':cover?'当前版本暂无封面':'正在核对封面'}</p>}
  <p className="muted">封面用于本地展示，绑定到此方案版本。</p>
  <label>封面素材 <select value={assetId} disabled={busy||!!preview||!!operation} onChange={event=>setAssetId(event.target.value)}>
   <option value="">请选择已有本地图</option>
   {localMediaChoices(assets).map(asset=><option key={asset.id} value={asset.id}>{asset.name} · {asset.id.slice(0,8)}</option>)}
  </select></label>
  <div className="actions">
   <button type="button" className="button small" disabled={!assetId||busy||!!preview||!!operation} onClick={()=>void perform(async()=>setPreview(await send({op:'cover.preview',target,assetId})))}>预览封面变更</button>
   <button type="button" className="text-button" disabled={!cover?.registered||busy||!!preview||!!operation} onClick={()=>void perform(async()=>setPreview(await send({op:'cover.preview',target,assetId:null})))}>移除封面</button>
  </div>
  {preview&&<div aria-label="封面变更确认">
   {preview.url&&<img src={preview.url} alt="待确认封面" width={144}/>}
   <p>{preview.after?preview.before?'替换此版本封面':'为此版本设置封面':'清除此版本封面'}</p>
   <button type="button" className="primary small" disabled={busy||!!operation} onClick={()=>void perform(confirm)}>确认封面变更</button>
   <button type="button" className="text-button" disabled={busy||!!operation} onClick={()=>void perform(async()=>{await send({op:'cover.cancel',previewId:preview.id});setPreview(undefined);})}>取消</button>
  </div>}
  {operation&&<button type="button" className="text-button" disabled={busy} onClick={()=>void perform(async()=>{
   const receipt=await send<TemplateCoverReceipt|null>({op:'cover.receipt',target,operationId:operation});
   if(receipt)await finish(receipt);else setMessage('尚无原操作的成功回执，请继续核对。');
  })}>核对原封面操作</button>}
  {message&&<p role="status">{message}</p>}
 </details>;
}
