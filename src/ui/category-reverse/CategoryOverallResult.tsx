import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {DraftBinding,DraftTarget,DraftView} from '../../shared/draft-target';
import {isSeries} from '../../shared/draft-target';
import {rpc} from '../api';
import {Field,Modal} from '../common';
import {categoryRequest,clearPending,newPreviewIntent,operationKind,pendingOverallVersion,pendingOperations,receiptOperations,rememberReceipt,runOperation,type Output} from './client';

type NamedTarget=DraftTarget&{name:string};
type Diff={target:DraftBinding;previewDigest:string;before:string;after:string;canConfirm:boolean};
type Receipt={op:string;receiptId:string;operationId:string;resultRevision:number;target?:DraftBinding;changed?:boolean};
const draftRequest=<T,>(op:string,fields:Record<string,unknown>={})=>rpc<T>('draft.target',{request:{op,...fields}});
function binding(v:DraftView):DraftBinding{return {draftId:v.draftId,scope:v.scope,draftRevision:v.draftRevision};}
function describe(t:DraftBinding){return t.draftId+' · '+(t.scope.kind==='seriesShot'?t.scope.shotId:t.scope.kind)+' · r'+t.draftRevision;}

export function CategoryOverallResult({output,sourceAssetId,onDraftChanged}:{output:Output;sourceAssetId:string;onDraftChanged:()=>void}){
 const [version,setVersion]=useState(1),[latest,setLatest]=useState(1);
 const [text,setText]=useState<string>(),[scratch,setScratch]=useState<string>(),[large,setLarge]=useState(false);
 const [targets,setTargets]=useState<NamedTarget[]>([]),[target,setTarget]=useState<DraftBinding>(),[shots,setShots]=useState<string[]>([]);
 const [review,setReview]=useState<{diff:Diff;undo:boolean}>(),[receipt,setReceipt]=useState<Receipt>();
 const [editBase,setEditBase]=useState(1);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const scratchRevision=useRef(0);
 const visit=useRef(0),readSequence=useRef(0),intent=useRef<string|undefined>(undefined),working=useRef(false);
 const identity=output.identity, id=output.outputId, scope=sourceAssetId+'|overall|'+id;
 const revs=Array.from(new Set([1,...(output.editedCopies??[]).map(c=>c.revision),latest,version])).sort((a,b)=>a-b);
 function invalidate(){
  visit.current++;working.current=false;setBusy(false);setReview(undefined);
  const old=intent.current;intent.current=undefined;
  if(old)void categoryRequest({op:'invalidate-overall',intentId:old}).catch(()=>{});
 }
 useLayoutEffect(()=>()=>{visit.current++;readSequence.current++;const old=intent.current;intent.current=undefined;
  if(old)void categoryRequest({op:'invalidate-overall',intentId:old}).catch(()=>{});
 },[id]);
 useEffect(()=>{
  let stopped=false;
  const list=()=>draftRequest<NamedTarget[]>('list').then(v=>{if(!stopped)setTargets(v);}).catch(()=>{if(!stopped)setTargets([]);});
  void list();return ()=>{stopped=true;};
 },[id]);
 useLayoutEffect(()=>{
  let stopped=false;
  const refresh=async()=>{
   const seq=++readSequence.current;
   try{const v=await categoryRequest<{text:string}>({op:'read-overall',identity,resultRevision:version,purpose:'view'});
    if(!stopped&&seq===readSequence.current)setText(v.text);
   }catch{if(!stopped&&seq===readSequence.current){setText(undefined);setScratch(undefined);setLarge(false);invalidate();}}
  };
  void refresh();const timer=window.setInterval(()=>void refresh(),2000);
  return ()=>{stopped=true;window.clearInterval(timer);};
 },[id,version]);
 function chooseVersion(v:number){invalidate();readSequence.current++;setText(undefined);setReview(undefined);setReceipt(undefined);setScratch(undefined);setLarge(false);setVersion(v);setMessage('');}
 async function select(t?:DraftTarget){
  invalidate();setTarget(undefined);setShots([]);setReceipt(undefined);setMessage('');
  if(!t)return;const token=visit.current;
  try{const v=await draftRequest<DraftView>('read',{target:{draftId:t.draftId,scope:t.scope}});
   if(token!==visit.current)return;
   if(v.sourceId!==sourceAssetId)throw Error('所选草稿的样片与结果来源不同');
   setTarget(binding(v));setShots(v.shots);
  }catch(e){if(token===visit.current)setMessage((e as Error).message);}
 }
 async function act(fn:(token:number)=>Promise<void>){
  if(working.current)return;
  const token=visit.current;working.current=true;setBusy(true);setMessage('');
  try{await fn(token);}catch(e){if(token===visit.current)setMessage((e as Error).message);}
  finally{if(token===visit.current){working.current=false;setBusy(false);}}
 }
 const request={identity,resultRevision:version};
 async function prepare(undo:boolean,token:number){
  const intentId=newPreviewIntent();intent.current=intentId;
  const diff=await categoryRequest<Diff>({...request,target,intentId,op:undo?'preview-undo-overall':'preview-apply-overall',applyReceiptId:undo?receipt?.receiptId:undefined});
  if(token===visit.current&&intent.current===intentId)setReview({diff,undo});
 }
 function applyReceipt(r:Receipt){
  if(r.op==='save-overall'){setLatest(r.resultRevision);chooseVersion(r.resultRevision);setMessage('已另存正文副本。');return;}
  if(version!==r.resultRevision)chooseVersion(r.resultRevision);
  setReceipt(r.op==='apply-overall'?r:undefined);setTarget(r.target);setMessage(r.op==='apply-overall'?'已按原号采用到所选草稿。':'已撤销本次采用。');onDraftChanged();
 }
 async function confirm(token:number){
  if(!review||!intent.current)return;
  const undo=review.undo;setReview(undefined);
  const r=await runOperation<Receipt>(scope,{...request,op:undo?'undo-overall':'apply-overall',target,intentId:intent.current,
   previewDigest:review.diff.previewDigest,applyReceiptId:undo?receipt?.receiptId:undefined});
  if(token===visit.current)applyReceipt(r);
 }
 async function query(operationId:string,token:number,receiptRevision?:number){
  const r=await categoryRequest<Receipt|null>({...request,resultRevision:receiptRevision??pendingOverallVersion(operationId)??version,op:'query-operation',operationId,target,sourceAssetId});
  if(token!==visit.current)return;
  if(!r){setMessage('当前版本和目标下未查到原操作。');return;}
  rememberReceipt(scope,operationId,operationKind(operationId)??r.op,r.resultRevision);clearPending(operationId);applyReceipt(r);
 }
 return <section className="category-reverse-overall">
  <p>冻结来源 {output.sourceName??'未记录'} · {sourceAssetId}</p>
  <p>原反推配方 {output.recipe?output.recipe.name+' · v'+output.recipe.revision+' · '+output.recipe.id:'未记录'}</p>
  <Field label="正文版本"><select value={version} onChange={e=>chooseVersion(Number(e.target.value))}>{revs.map(r=><option key={r} value={r}>{r===1?'完整原文':'编辑副本 v'+r}</option>)}</select></Field>
  <pre className="prompt-record">{text??'此版正文受限或尚未读取'}</pre>
  <button type="button" disabled={text===undefined} onClick={()=>setLarge(true)}>放大阅读</button>
  <button type="button" disabled={busy||scratch!==undefined} onClick={()=>void act(async token=>{
   const seq=readSequence.current;
   const v=await categoryRequest<{text:string}>({...request,op:'read-overall',purpose:'copy'});
   if(token===visit.current&&seq===readSequence.current)await navigator.clipboard.writeText(v.text);
  })}>复制正文</button>
  <button type="button" disabled={text===undefined||busy} onClick={()=>{invalidate();setEditBase(Math.max(...revs));setScratch(text);}}>编辑副本</button>
  {scratch!==undefined&&<><Field label="编辑整体提示词副本"><textarea rows={6} maxLength={48000} value={scratch} onChange={e=>{scratchRevision.current++;setScratch(e.target.value);}}/></Field>
   <button type="button" onClick={()=>{invalidate();setScratch(undefined);}}>取消编辑</button>
   {editBase<Math.max(...revs)&&<button type="button" onClick={()=>{setEditBase(Math.max(...revs));setMessage('已保留手写内容，将另存新版。');}}>保留手写并以最新修订另存</button>}
   <button type="button" disabled={busy||!scratch.trim()||!!pendingOperations(scope).length} onClick={()=>void act(async token=>{
    const submitted=scratchRevision.current;
    const r=await runOperation<Receipt>(scope,{...request,op:'save-overall',baseResultRevision:editBase,editedText:scratch});
    if(token!==visit.current)return;
    if(submitted!==scratchRevision.current){setLatest(r.resultRevision);setEditBase(r.resultRevision);setMessage('上一笔已保存，后续手写仍在编辑框中。');}
    else applyReceipt(r);
   })}>保存为副本</button></>}
  <Field label="采用目标草稿"><select value={target?.draftId??''} onChange={e=>void select(targets.find(t=>t.draftId===e.target.value))}>
   <option value="">选择目标草稿</option>{targets.map(t=><option value={t.draftId} key={t.draftId}>{t.name} · {t.draftId}</option>)}
  </select></Field>
  {target&&isSeries(target.scope)&&<Field label="采用目标范围"><select value={target.scope.kind==='seriesShot'?target.scope.shotId:''} onChange={e=>{
   if(!isSeries(target.scope))return;const {planId,planRevision}=target.scope,shotId=e.target.value;
   void select({draftId:target.draftId,scope:shotId?{kind:'seriesShot',planId,planRevision,shotId}:{kind:'seriesGlobal',planId,planRevision}});
  }}><option value="">全系列</option>{shots.map(s=><option key={s}>{s}</option>)}</select></Field>}
  {target&&<p>当前目标 {describe(target)} <button type="button" onClick={()=>void select(target)}>重新读取目标</button></p>}
  <button type="button" disabled={busy||!target||text===undefined||scratch!==undefined||!!pendingOperations(scope).length} onClick={()=>void act(t=>prepare(false,t))}>预览采用正文</button>
  {receipt?.changed&&<button type="button" disabled={busy} onClick={()=>void act(t=>prepare(true,t))}>预览撤销本次正文采用</button>}
  {pendingOperations(scope).map(op=><button type="button" key={op} onClick={()=>void act(t=>query(op,t))}>核对原正文操作 {op.slice(0,8)}</button>)}
  {receiptOperations(scope).filter(r=>r.op!=='save-overall').map(r=><button type="button" key={r.operationId} onClick={()=>void act(t=>query(r.operationId,t,r.resultRevision))}>查看正文回执 {r.operationId.slice(0,8)}</button>)}
  {receipt&&<p>采用回执 {receipt.receiptId}</p>}{message&&<p role="status">{message}</p>}
  {large&&text!==undefined&&<Modal title="阅读整体提示词" wide onClose={()=>setLarge(false)}><pre>{text}</pre></Modal>}
  {review&&<Modal title={review.undo?'确认撤销整体正文':'确认采用整体正文'} wide onClose={()=>invalidate()}>
   <p>目标 {describe(review.diff.target)}</p><h4>当前正文</h4><pre>{review.diff.before||'（空）'}</pre>
   <h4>{review.undo?'恢复后正文':'拟采用正文'}</h4><pre>{review.diff.after}</pre>
   <button type="button" disabled={busy} onClick={()=>void act(confirm)}>{review.undo?'确认撤销整体正文':'确认采用整体正文'}</button>
  </Modal>}
 </section>;
}
