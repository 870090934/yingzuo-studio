import {useEffect,useRef,useState} from 'react';
import {
  creationRestoreOperation,type CreationRestoreRequest,type FrozenRecipePreview,type FrozenRecipeReceipt,
  type FrozenTextIdentity,type FrozenTextSection,
} from '../shared/creation-restore';
import {rpc} from './api';

type Save = Extract<CreationRestoreRequest,{op:'recipe-save'}>;
const request = <T,>(data:CreationRestoreRequest)=>rpc<T>(creationRestoreOperation,{request:data});
const knownError = (error:unknown)=>error instanceof Error &&
  (error.message==='DRAFT_TRANSACTION_ROLLED_BACK'||'code' in error &&
  ['CREATION_SOURCE_UNAVAILABLE','CREATION_RECIPE_CONFLICT','CREATION_RECIPE_UNMAPPED'].includes(String(error.code)));
function retained(key:string):Save|undefined {
  try {
    const value=JSON.parse(sessionStorage.getItem(key)??'null') as Partial<Save>|null;
    if(value?.op==='recipe-save'&&typeof value.operationId==='string')return value as Save;
  } catch { /* The current document retains pending state in memory. */ }
}

export function FrozenRecipeSave({source,section}:{source:FrozenTextIdentity;section:FrozenTextSection}) {
  const key='yingzuo.creation.recipe.pending.'+source.creationId+'.'+source.version+'.'+section;
  const [name,setName]=useState('');
  const [preview,setPreview]=useState<FrozenRecipePreview>();
  const [pending,setPending]=useState(()=>retained(key));
  const [receipt,setReceipt]=useState<FrozenRecipeReceipt>();
  const [notice,setNotice]=useState('');
  const active=useRef<object|undefined>(undefined);
  const [busy,setBusy]=useState(false);
  useEffect(()=>()=>{active.current=undefined;},[]);

  function forget(original:Save) {
    try {if(retained(key)?.operationId===original.operationId)sessionStorage.removeItem(key);}
    catch { /* The mounted document can still show the authoritative outcome. */ }
    setPending(undefined);
  }
  function received(value:FrozenRecipeReceipt|null,original:Save) {
    if(!value||value.operationId!==original.operationId||value.source.creationId!==original.source.creationId||
      value.source.version!==original.source.version||value.section!==original.section) {
      setNotice('原号暂未查到回执，结果仍待核对。');
      return;
    }
    forget(original);
    setReceipt(value);
  }
  async function run(action:(current:()=>boolean)=>Promise<void>) {
    if(active.current)return;
    const visit={};
    active.current=visit;
    setBusy(true);
    setNotice('');
    const current=()=>active.current===visit;
    try {await action(current);}
    catch (error) {if(current())setNotice(error instanceof Error?error.message:'无法核对作品方案');}
    finally {if(current()){active.current=undefined;setBusy(false);}}
  }
  return <details>
    <summary>另存所选正文为配方</summary>
    <label>新配方名称 <input maxLength={80} disabled={busy||!!pending} value={name} onChange={event=>{
      setName(event.target.value);setPreview(undefined);setReceipt(undefined);
    }}/></label>
    <button type="button" disabled={busy||!!pending||!name.trim()} onClick={()=>void run(async current=>{
      const result=await request<FrozenRecipePreview>({op:'recipe-preview',source,section,name});
      if(current())setPreview(result);
    })}>预览另存配方</button>
    {preview&&<section aria-label="作品另存配方预览">
      <p>{preview.name} · {preview.ratio} · 纯文字生图配方</p>
      <pre className="prompt-record">{preview.instruction}</pre>
      <button type="button" disabled={busy||!!pending} onClick={()=>void run(async current=>{
        const original:Save={op:'recipe-save',source,section,name:preview.name,digest:preview.digest,operationId:crypto.randomUUID()};
        try {sessionStorage.setItem(key,JSON.stringify(original));}
        catch { /* Preserve the pending operation in this document. */ }
        setPending(original);setPreview(undefined);
        try {
          const saved=await request<FrozenRecipeReceipt>(original);
          if(current())received(saved,original);
        } catch(error) {if(current()&&knownError(error))forget(original);throw error;}
      })}>确认另存新配方</button>
      <button type="button" disabled={busy} onClick={()=>setPreview(undefined)}>取消另存配方</button>
    </section>}
    {pending&&<button type="button" disabled={busy} onClick={()=>void run(async current=>{
      const saved=await request<FrozenRecipeReceipt|null>({op:'recipe-check',source,section,operationId:pending.operationId});
      if(current())received(saved,pending);
    })}>核对配方另存原号 {pending.operationId.slice(0,8)}</button>}
    {receipt&&<p role="status">已另存 {receipt.name} · v{receipt.version} · 原操作 {receipt.operationId.slice(0,8)}</p>}
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
