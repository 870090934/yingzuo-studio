import {useEffect,useRef,useState} from 'react';
import type {DraftView} from '../shared/draft-target';
import type {ExecutionAction,ExecutionKey,ExecutionSelection} from '../shared/p06-execution';
import type {PreparationKind} from '../shared/types';
import {rpc} from './api';

interface Basis {key:ExecutionKey;selection:ExecutionSelection;expiresAtMs:number;stages:{stageId:string;model:string;fee:{kind:string}}[]}
interface Receipt {operationId:string;jobIds:string[]}
const outputs:PreparationKind[]=['reverse','decompose','white','sketch'];
const names={prepare:'确认输出',generate:'生成',pipeline:'一键生成',reverse:'反推',decompose:'拆解',white:'白模',sketch:'线稿'};
export function DraftExecutionPanel({view,dirty}:{view:DraftView;dirty:boolean}){
 const target={draftId:view.draftId,scope:view.scope,draftRevision:view.draftRevision};
 const key='p06.execution.'+JSON.stringify([view.draftId,view.scope]);
 const [selected,setSelected]=useState<PreparationKind[]>(['reverse']);
 const [shots,setShots]=useState(view.scope.kind==='seriesShot'?[view.scope.shotId]:view.shots);
 const [review,setReview]=useState<{id:string;action:ExecutionAction;basis:Basis}>();
 const [pending,setPending]=useState(()=>sessionStorage.getItem(key)),[receipt,setReceipt]=useState<Receipt>();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[history,setHistory]=useState('');
 const epoch=useRef(0),working=useRef(false);
 const held=useRef(review);held.current=review;
 async function cancel(){
  const r=held.current;
  if(r)await rpc('cancelExecutionPreview',{operationId:r.id,executionBinding:r.basis.key});
  if(held.current===r){held.current=undefined;setReview(undefined);}
 }
 useEffect(()=>()=>{++epoch.current;},[]);
 useEffect(()=>{++epoch.current;void cancel().catch(e=>setMessage(String(e)));},[dirty,view.draftRevision]);
 function choice(action:ExecutionAction){return {action,outputs:action==='generate'?[]:selected,shotIds:shots};}
 function args(id:string,action:ExecutionAction,selection:ExecutionSelection){
  return {operationId:id,draftId:view.draftId,expectedRevision:view.draftRevision,scope:view.scope,action,selection};
 }
 async function run(f:(valid:()=>boolean)=>Promise<void>){
  if(working.current)return;working.current=true;setBusy(true);setMessage('');
  const n=epoch.current,valid=()=>n===epoch.current;
  try{await f(valid);}catch(e){if(valid())setMessage(e instanceof Error?e.message:String(e));}
  finally{working.current=false;setBusy(false);}
 }
 async function preview(action:ExecutionAction,valid:()=>boolean){
  await cancel();const id=crypto.randomUUID();
  const selection=await rpc<ExecutionSelection>('describeExecution',{target,choice:choice(action)});
  if(!valid())return;
  const reply=await rpc<{dispatchable:boolean;basis?:Basis;reason?:string}>('previewExecution',args(id,action,selection));
  if(!valid()){
   if(reply.basis)await rpc('cancelExecutionPreview',{operationId:id,executionBinding:reply.basis.key});
   return;
  }
  if(reply.dispatchable&&reply.basis)setReview({id,action,basis:reply.basis});else setMessage(reply.reason??'此操作当前无法派发。');
 }
 function record(result:Receipt){
  if(sessionStorage.getItem(key)===result.operationId)sessionStorage.removeItem(key);
  setPending(null);setReceipt(result);setReview(undefined);
 }
 async function confirm(valid:()=>boolean){
  if(!review)return;
  const {id,action,basis}=review;
  const selection=await rpc<ExecutionSelection>('describeExecution',{target,choice:choice(action)});
  if(!valid())return;
  sessionStorage.setItem(key,id);setPending(id);
  try{
   const result=await rpc<Receipt>(action==='generate'?'job.create':'job.prepare',{...args(id,action,selection),executionBinding:basis.key,...(action==='generate'?{}:{generateAfter:action==='pipeline'})});
   if(valid())record(result);
  }catch(e){
   if(e instanceof Error&&['STALE_PREFLIGHT','STALE_DRAFT','SOURCE_STALE','SCOPE_MISMATCH','DENIED','DRAFT_TRANSACTION_ROLLED_BACK'].includes(e.message)&&sessionStorage.getItem(key)===id){
    sessionStorage.removeItem(key);if(valid()){setPending(null);setReview(undefined);}
   }throw e;
  }
 }
 return <details><summary>草稿执行与历史</summary><fieldset disabled={busy||!!pending||dirty}>
 {view.scope.kind==='single'&&outputs.map(k=><label key={k}><input type="checkbox" checked={selected.includes(k)} onChange={e=>{const checked=e.target.checked;void run(async()=>{await cancel();setSelected(outputs.filter(o=>o===k?checked:selected.includes(o)));});}}/>{names[k]}</label>)}
 {view.scope.kind==='seriesGlobal'&&view.shots.map(id=><label key={id}><input type="checkbox" checked={shots.includes(id)} onChange={e=>{const checked=e.target.checked;void run(async()=>{await cancel();setShots(view.shots.filter(s=>s===id?checked:shots.includes(s)));});}}/>{id}</label>)}
 {(['prepare','generate','pipeline'] as const).map(action=><button key={action} disabled={action!=='generate'&&(view.scope.kind!=='single'||!selected.length)} onClick={()=>void run(valid=>preview(action,valid))}>预检{names[action]}</button>)}
 {review&&<section aria-label="执行预检"><p>草稿修订 {target.draftRevision} · {review.basis.selection.count} 张</p>
 {review.basis.stages.map(s=><p key={s.stageId}>{s.stageId} · {s.model} · 已核本地免费</p>)}
 <p>参与项 {Object.entries(review.basis.selection.masks).filter(([,on])=>on).map(([k])=>k).join('、')||'无'}</p>
 {review.basis.selection.orderedAssets.map(i=><p key={i.ordinal}>附件 {i.ordinal} · {i.role} · {i.assetId}</p>)}
 <button onClick={()=>void run(confirm)}>确认执行本次预检</button><button onClick={()=>void run(cancel)}>取消执行</button></section>}
 </fieldset>{dirty&&<p>请先保存当前手稿，再核对执行内容。</p>}
 {pending&&<button disabled={busy} onClick={()=>void run(async valid=>{const r=await rpc<{state:string;receipt?:Receipt}>('checkExecution',{target,operationId:pending});
 if(valid()){if(r.receipt)record(r.receipt);else setMessage('原号结果待核对 '+pending);}})}>核对原执行号</button>}
 {[...new Set([...(receipt?.jobIds??[]),...view.history.map(j=>j.jobId)])].map(id=><button key={id} onClick={()=>void run(async valid=>{
 const result=await rpc('readEvidence',{request:{jobId:id,fields:['jobIdentity','attemptIdentity','frozenText','frozenImages','sentText','sentImages']}});
 if(valid())setHistory(JSON.stringify(result,null,2));})}>查看执行记录 {id}</button>)}
 {history&&<pre>{history}</pre>}<p role="status">{message}</p></details>;
}
