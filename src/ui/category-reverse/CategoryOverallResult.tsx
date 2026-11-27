import {useRef,useState} from 'react';
import {Field,Modal} from '../common';
import {categoryRequest,clearPending,operationKind,pendingOperations,receiptOperations,rememberReceipt,runOperation,type Output} from './client';

type Copy={revision:number;text:string};
type Saved={outputId:string;resultRevision:number;text:string;operationId:string};
type Applied={receiptId:string;outputId:string;resultRevision:number;operationId:string;before:string;after:string;changed?:boolean};
type Diff={previewDigest:string;before:string;after:string;canConfirm:boolean};

export function CategoryOverallResult({output,sourceAssetId,onDraftChanged}:{output:Output;sourceAssetId:string;onDraftChanged:()=>void}){
  const [copies,setCopies]=useState<Copy[]>(output.editedCopies??[]);
  const [version,setVersion]=useState(1);
  const [scratch,setScratch]=useState<string>();
  const [readLarge,setReadLarge]=useState(false);
  const [review,setReview]=useState<{undo:boolean;diff:Diff}>();
  const [receipt,setReceipt]=useState<Applied>();
  const [lastUndo,setLastUndo]=useState('');
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  const submitting=useRef(false);
  const scope=sourceAssetId+'|overall|'+output.outputId;
  const text=version===1?output.text??'':copies.find(copy=>copy.revision===version)?.text??'';
  const unresolved=pendingOperations(scope);

  async function execute(operation:()=>Promise<void>){
    if(submitting.current)return;
    submitting.current=true;setPending(true);setMessage('');
    try{await operation();}
    catch(error){setMessage(error instanceof Error?error.message:'请求结果待核对。');}
    finally{submitting.current=false;setPending(false);}
  }

  function rememberCopy(saved:Saved){
    setCopies(previous=>[...previous.filter(copy=>copy.revision!==saved.resultRevision),{revision:saved.resultRevision,text:saved.text}]);
    setVersion(saved.resultRevision);setScratch(undefined);setMessage('已另存正文副本。');
  }

  async function save(){
    if(!scratch?.trim()||unresolved.length)return;
    const saved=await runOperation<Saved>(scope,{op:'save-overall',outputId:output.outputId,
      baseResultRevision:Math.max(1,...copies.map(copy=>copy.revision)),editedText:scratch});
    rememberCopy(saved);
  }

  async function preview(undo:boolean){
    const diff=await categoryRequest<Diff>(undo?{op:'preview-undo-overall',applyReceiptId:receipt?.receiptId}:
      {op:'preview-apply-overall',outputId:output.outputId,resultRevision:version});
    setReview({undo,diff});
  }

  async function confirm(){
    if(!review?.diff.canConfirm||unresolved.length)return;
    const {undo,diff}=review;
    setReview(undefined);
    const applied=await runOperation<Applied>(scope,undo?{op:'undo-overall',applyReceiptId:receipt?.receiptId,previewDigest:diff.previewDigest}:
      {op:'apply-overall',outputId:output.outputId,resultRevision:version,previewDigest:diff.previewDigest});
    if(undo){setReceipt(undefined);setLastUndo(applied.receiptId);}
    else{setReceipt(applied);setLastUndo('');}
    setMessage(undo?'已撤销此次正文采用。':'已按回执写入画面配方。');
    onDraftChanged();
  }

  async function query(id:string,knownKind?:string){
    const found=await categoryRequest<Saved|Applied|null>({op:'query-operation',operationId:id});
    if(!found){setMessage('暂未查到原操作，仍待核对。');return;}
    const kind=knownKind??operationKind(id);
    if(kind)rememberReceipt(scope,id,kind);
    clearPending(id);
    if('text' in found)rememberCopy(found);
    else{
      if(kind==='apply-overall'){setReceipt(found);setLastUndo('');}
      if(kind==='undo-overall'){setReceipt(undefined);setLastUndo(found.receiptId);}
      setMessage('已读回原配方操作回执。');
      onDraftChanged();
    }
  }

  async function copy(){
    const current=await categoryRequest<Output>({op:'output-read',outputId:output.outputId,outputRevision:output.outputRevision,sourceAssetId,purpose:'copy'});
    const picked=version===1?current.text:current.editedCopies?.find(item=>item.revision===version)?.text;
    if(picked===undefined)throw Error('当前正文无法复制。');
    await navigator.clipboard.writeText(picked);
    setMessage('已复制所选正文。');
  }

  return <div className="category-reverse-overall">
    <p className="muted">冻结来源 {output.sourceName||'未记录'}{output.sourceId&&<> · 编号 <code>{output.sourceId}</code></>}</p>
    <p className="muted">原反推配方 {output.recipe?<>{output.recipe.name} · v{output.recipe.revision} · 编号 <code>{output.recipe.id}</code></>:'未记录'}</p>
    <Field label="正文版本"><select value={version} onChange={event=>{setVersion(Number(event.target.value));setScratch(undefined);}}>
      <option value={1}>完整原文</option>
      {copies.map(copy=><option key={copy.revision} value={copy.revision}>编辑副本 v{copy.revision}</option>)}
    </select></Field>
    <pre className="prompt-record">{text}</pre>
    <div className="category-reverse-modes">
      <button type="button" className="button small" onClick={()=>setReadLarge(true)}>放大阅读</button>
      <button type="button" className="button small" disabled={pending} onClick={()=>void execute(copy)}>复制正文</button>
      <button type="button" className="button small" disabled={pending} onClick={()=>setScratch(text)}>编辑副本</button>
      <button type="button" className="button small" disabled={pending||unresolved.length>0}
        onClick={()=>void execute(()=>preview(false))}>预览采用正文</button>
    </div>
    {scratch!==undefined&&<>
      <Field label="编辑整体提示词副本"><textarea value={scratch} maxLength={48000} rows={6} onChange={event=>setScratch(event.target.value)}/></Field>
      <div className="category-reverse-modes">
        <button type="button" className="button small" onClick={()=>setScratch(undefined)}>取消编辑</button>
        <button type="button" className="button small" disabled={pending||!scratch.trim()||unresolved.length>0}
          onClick={()=>void execute(save)}>保存为副本</button>
      </div>
    </>}
    {receipt&&<p>采用回执 {receipt.receiptId}</p>}
    {receipt&&receipt.changed!==false&&<button type="button" className="button small" disabled={pending||unresolved.length>0}
      onClick={()=>void execute(()=>preview(true))}>预览撤销本次正文采用</button>}
    {lastUndo&&<p>撤销回执 {lastUndo}</p>}
    {unresolved.map(id=><button key={id} type="button" className="button small" disabled={pending}
      onClick={()=>void execute(()=>query(id))}>核对原正文操作 {id.slice(0,8)}</button>)}
    {receiptOperations(scope).some(item=>item.op!=='save-overall')&&<details>
      <summary>历史正文操作</summary>
      {receiptOperations(scope).filter(item=>item.op!=='save-overall').map(item=><button key={item.operationId} type="button" className="text-button" disabled={pending}
        onClick={()=>void execute(()=>query(item.operationId,item.op))}>{item.op==='undo-overall'?'查看撤销回执':'查看采用回执'} {item.operationId.slice(0,8)}</button>)}
    </details>}
    {message&&<p role="status">{message}</p>}
    {readLarge&&<Modal title="阅读整体提示词" wide onClose={()=>setReadLarge(false)}><pre className="prompt-record">{text}</pre></Modal>}
    {review&&<Modal title={review.undo?'确认撤销整体正文':'确认采用整体正文'} wide onClose={()=>setReview(undefined)}>
      <h4>当前正文</h4><pre className="prompt-record">{review.diff.before||'（空）'}</pre>
      <h4>{review.undo?'恢复后正文':'拟采用正文'}</h4><pre className="prompt-record">{review.diff.after||'（空）'}</pre>
      <button type="button" className="primary" disabled={pending||!review.diff.canConfirm}
        onClick={()=>void execute(confirm)}>{review.undo?'确认撤销整体正文':'确认采用整体正文'}</button>
    </Modal>}
  </div>;
}
