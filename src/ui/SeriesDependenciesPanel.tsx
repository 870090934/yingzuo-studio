import {useEffect,useRef,useState} from 'react';
import {
 seriesDependencyOperation,type SeriesDependencyRequest,type SeriesDependencyView,type SeriesDependencyCandidate,
 type SeriesDependencyChoice,type SeriesDependencyPreview,type SeriesDependencyReceipt,type SeriesDependency,
} from '../shared/series-dependencies';
import type {StoryboardPlan} from '../shared/storyboard';
import {rpc} from './api';

const request=<T,>(payload:SeriesDependencyRequest)=>rpc<T>(seriesDependencyOperation,{request:payload});
const notices={
 'anchor-required':'等待明确选择候选',
 'source-removed':'来源镜已从当前计划移除',
 'target-removed':'目标镜已从当前计划移除',
 'candidate-unavailable':'原候选或图片已失效',
 'upstream-waiting':'上游依赖仍待处理',
} as const;
type Confirm=Extract<SeriesDependencyRequest,{op:'confirm'}>;
function stored(key:string):Confirm|undefined {
 try {
  const item=JSON.parse(sessionStorage.getItem(key)??'null') as Confirm|null;
  return item?.op==='confirm'&&typeof item.operationId==='string'?item:undefined;
 } catch {return;}
}

export function SeriesDependenciesPanel({plan,disabled}:{plan:StoryboardPlan;disabled?:boolean}) {
 const scope={planId:plan.id,planRevision:plan.revision};
 const key='yingzuo.series.dependencies.pending.'+plan.id;
 const [view,setView]=useState<SeriesDependencyView>();
 const [sourceShotId,setSource]=useState('');
 const [targetShotId,setTarget]=useState('');
 const [candidates,setCandidates]=useState<SeriesDependencyCandidate[]>([]);
 const [chosen,setChosen]=useState('');
 const [preview,setPreview]=useState<SeriesDependencyPreview>();
 const [pending,setPending]=useState(()=>stored(key));
 const [receipt,setReceipt]=useState<SeriesDependencyReceipt>();
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const active=useRef<object|undefined>(undefined);
 const issuedPreview=useRef<string|undefined>(undefined);
 useEffect(()=>()=>{active.current=undefined;void dropPreview();},[]);
 const shotName=(id:string)=>{
  const index=plan.shots.findIndex(item=>item.id===id);
  return index<0?'已移除镜 '+id:'第 '+(index+1)+' 镜 · '+plan.shots[index].purpose;
 };
 const anchorName=(edge:SeriesDependency|undefined)=>edge?.candidate?
  '作品 '+edge.candidate.creationId+' · '+edge.candidate.creationVersion.slice(0,12):edge?'等待选择版本':'无依赖';
 async function dropPreview() {
  const token=issuedPreview.current;
  issuedPreview.current=undefined;
  if(token)await request({op:'cancel',token}).catch(()=>{});
 }
 function resetPreview() {
  setPreview(undefined);
  void dropPreview();
 }
 async function run(operation:(current:()=>boolean)=>Promise<void>) {
  if(active.current)return;
  const marker={};
  active.current=marker;
  const current=()=>active.current===marker;
  setBusy(true);setMessage('');
  try {await operation(current);}
  catch(error){if(current())setMessage(error instanceof Error?error.message:'无法核对分镜依赖');}
  finally {if(current()){active.current=undefined;setBusy(false);}}
 }
 async function refresh(current:()=>boolean){
  const read=await request<SeriesDependencyView>({op:'read',...scope});
  if(current())setView(read);
 }
 function selectSource(id:string){
  resetPreview();
  setSource(id);setCandidates([]);setChosen('');
  if(id)void run(async current=>{
   const options=await request<SeriesDependencyCandidate[]>({op:'candidates',...scope,sourceShotId:id});
   if(current())setCandidates(options);
  });
 }
 function review(choice:SeriesDependencyChoice){
  if(!view||pending)return;
  resetPreview();
  void run(async current=>{
   const result=await request<SeriesDependencyPreview>({op:'preview',...scope,expectedRevision:view.revision,choice});
   if(!current()){void request({op:'cancel',token:result.token}).catch(()=>{});return;}
   issuedPreview.current=result.token;
   setPreview(result);
  });
 }
 function forget(original:Confirm){
  try {if(stored(key)?.operationId===original.operationId)sessionStorage.removeItem(key);}catch {/* Local state remains available. */}
  setPending(undefined);
 }
 async function applyReply(value:SeriesDependencyReceipt|null,original:Confirm,current:()=>boolean){
  if(!current())return;
  if(!value||value.operationId!==original.operationId||value.planId!==plan.id){
   setMessage('原号暂未查到回执，仍需核对。');
   return;
  }
  forget(original);
  setReceipt(value);
  await refresh(current);
 }
 const selected=candidates.find(candidate=>candidate.creationId===chosen);
 return <details className="detail-section" aria-label="系列锚点与依赖">
  <summary>系列锚点与依赖</summary>
  <button type="button" disabled={busy} onClick={()=>void run(refresh)}>{view?'刷新依赖状态':'读取依赖状态'}</button>
  {view&&<>
   <ul aria-label="分镜依赖状态">{view.shots.map(shot=><li key={shot.shotId}>
    {shotName(shot.shotId)} · {shot.state==='independent'?'独立镜':shot.state==='local-ready'?'本地锚点已核验，待执行槽位':'依赖暂停'}
   </li>)}</ul>
   <ul aria-label="已登记的锚点">{view.edges.map(({edge,reason})=><li key={edge.anchorId}>
    <p>{shotName(edge.sourceShotId)} → {shotName(edge.targetShotId)} · {reason?notices[reason]:'本地证据已核验'}</p>
    <p>{anchorName(edge)} · 锚点修订 {edge.revision}</p>
    {edge.candidate&&<details><summary>查看原候选版本</summary><dl>
     <dt>作品版本</dt><dd>{edge.candidate.creationVersion}</dd><dt>图片摘要</dt><dd>{edge.candidate.assetVersion}</dd>
     <dt>原任务</dt><dd>{edge.candidate.jobId}</dd><dt>原尝试</dt><dd>{edge.candidate.attemptId??'未知'}</dd>
    </dl></details>}
    <button type="button" disabled={busy||disabled||!!pending} onClick={()=>review({action:'remove',
     sourceShotId:edge.sourceShotId,targetShotId:edge.targetShotId})}>预览移除此依赖</button>
   </li>)}</ul>
   <fieldset disabled={busy||disabled||!!pending}>
    <label>依赖目标镜 <select value={targetShotId} onChange={event=>{resetPreview();setTarget(event.target.value);}}>
     <option value="">选择目标镜</option>{plan.shots.map(shot=><option key={shot.id} value={shot.id}>{shotName(shot.id)}</option>)}
    </select></label>
    <label>锚点来源镜 <select value={sourceShotId} onChange={event=>selectSource(event.target.value)}>
     <option value="">选择来源镜</option>{plan.shots.map(shot=><option key={shot.id} value={shot.id}>{shotName(shot.id)}</option>)}
    </select></label>
    <label>来源候选版本 <select value={chosen} disabled={!sourceShotId} onChange={event=>{resetPreview();setChosen(event.target.value);}}>
     <option value="">待选择，暂停后继镜</option>
     {candidates.map(item=><option value={item.creationId} key={item.creationId}>{item.name} · 原计划修订 {item.frozenRevision} · {item.creationVersion.slice(0,12)}</option>)}
    </select></label>
    <button type="button" disabled={!sourceShotId||!targetShotId||sourceShotId===targetShotId} onClick={()=>review({
     action:'bind',sourceShotId,targetShotId,...(selected?{candidate:{creationId:selected.creationId,creationVersion:selected.creationVersion}}:{})})}>预览锚点变更</button>
   </fieldset>
  </>}
  {preview&&<section aria-label="锚点变更差异">
   <p>{shotName(preview.choice.sourceShotId)} → {shotName(preview.choice.targetShotId)}</p>
   <p>原锚点 {anchorName(preview.before)}</p>
   <p>确认后 {anchorName(preview.after)}</p>
   <button type="button" disabled={busy||disabled||!!pending} onClick={()=>void run(async current=>{
    const original:Confirm={op:'confirm',...scope,token:preview.token,operationId:crypto.randomUUID()};
    try {sessionStorage.setItem(key,JSON.stringify(original));}catch {/* Keep it in the current document. */}
    setPending(original);setPreview(undefined);issuedPreview.current=undefined;
    try {await applyReply(await request<SeriesDependencyReceipt>(original),original,current);}
    catch(error){
     if(current()&&error instanceof Error&&(error.message==='DRAFT_TRANSACTION_ROLLED_BACK'||
      'code' in error&&/^SERIES_DEPENDENCY_/.test(String(error.code))))forget(original);
     throw error;
    }
   })}>确认锚点变更</button>
   <button type="button" onClick={resetPreview}>取消锚点变更</button>
  </section>}
  {pending&&<button type="button" disabled={busy} onClick={()=>void run(async current=>{
   const saved=await request<SeriesDependencyReceipt|null>({op:'check',planId:plan.id,operationId:pending.operationId});
   await applyReply(saved,pending,current);
  })}>核对锚点原号 {pending.operationId.slice(0,8)}</button>}
  {receipt&&<p role="status">已核对锚点原号 {receipt.operationId} · 依赖修订 {receipt.revision}</p>}
  {message&&<p role="status">{message}</p>}
 </details>;
}
