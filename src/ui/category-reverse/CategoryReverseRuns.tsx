import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CategoryHistory,LegacyReverseHistory} from '../../shared/category-reverse-host';
import {CATEGORY_GROUPS} from '../../shared/category-reverse-preview';
import {Modal} from '../common';
import {StructurePanel} from '../VisualAnalysis';
import {CategoryOverallResult} from './CategoryOverallResult';
import {CategoryOutputTrace} from './CategoryTraceView';
import {categoryRequest,clearPending,newPreviewIntent,pendingOperations,runOperation,type Attempt,type AttemptTarget,type Batch,type Output,type RunPreview,type RunReceipt} from './client';

export const categoryLabels=new Map<string,string>([
  ...CATEGORY_GROUPS.flatMap(group=>group.items.map(item=>[item.id,item.name] as const)),
  ['overall','整体提示词反推'],
]);
const trackLabel={text:'文字',image:'图片'} as const;
const statusLabel={queued:'排队',running:'执行中',failed:'失败',succeeded:'成功',cancelled:'已取消',pendingCheck:'结果待核对'} as const;
export function RunPrice({preview}:{preview:RunPreview}){
  return <p>本次计量 {preview.totalCost===null?'未知':preview.totalCost+' '+(preview.unit??'单位未知')}</p>;
}

function measurement(attempt:Attempt){
  if(Number.isFinite(attempt.charged)&&attempt.charged!>=0)return `已记 ${attempt.charged} ${attempt.unit??'单位未记录'}`;
  if(attempt.measurement==='pending'||attempt.charged===null&&attempt.measurement!=='missing')return '计量待核对（待结算）';
  return '计量待核对（用量未记录）';
}

type RetryReview={target:AttemptTarget;preview:RunPreview};

function latestAttempts(attempts:Attempt[]){
  return Array.from(new Map((Array.isArray(attempts)?attempts:[]).filter(Boolean).map(attempt=>[attempt.track,attempt])).values());
}

export function CategoryReverseRuns({prefs,sourceAssetId,view,refreshVersion,onChooseOutput,onDraftChanged}:{
  prefs:import('../../shared/types').Preferences;
  sourceAssetId?:string;
  view:'category'|'overall';
  refreshVersion:number;
  onDraftChanged:()=>void;
  onChooseOutput?:(selection:{output:Output;outputSetId:string;track:Attempt['track']})=>void;
}){
  const [batches,setBatches]=useState<Batch[]>([]);
  const [jobs,setJobs]=useState<LegacyReverseHistory[]>([]);
  const [jobId,setJobId]=useState('');
  const job=jobs.find(row=>row.jobId===jobId)??jobs[0];
  const detailVersion=useRef(0);
  const [activeBatch,setActiveBatch]=useState('');
  const [pending,setPending]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const [lookupVersion,setLookupVersion]=useState(0);
  const [problem,setProblem]=useState('');
  const [retry,setRetry]=useState<RetryReview>();
  const [opened,setOpened]=useState<{output:Output;outputSetId:string;track:Attempt['track']}>();
  const shown=opened&&((opened.output.categoryId==='overall')===(view==='overall'))?opened.output:undefined;

  const retryIntent=useRef<string|undefined>(undefined);
  function invalidateRetry(){
    const intentId=retryIntent.current;
    retryIntent.current=undefined;
    if(intentId)void categoryRequest({op:'invalidate-retry-preview',intentId}).catch(()=>{});
  }
  useLayoutEffect(()=>()=>{detailVersion.current++;invalidateRetry();},[sourceAssetId,view]);
  useEffect(()=>{
    if(!sourceAssetId)return;
    let stopped=false;
    let next:number|undefined;
    const lookup=async()=>{
      try{
        const {batches:list,jobs:legacy}=await categoryRequest<CategoryHistory>({op:'history',sourceAssetId});
        if(stopped)return;
        setBatches(list);setJobs(legacy);
        if(pendingOperations(sourceAssetId).length||list.some(batch=>(batch.children??[]).some(child=>latestAttempts(child.attempts).some(attempt=>attempt.state==='queued'||attempt.state==='running')))){
          next=window.setTimeout(()=>void lookup(),700);
        }else if(list.length||legacy.length){next=window.setTimeout(()=>void lookup(),3000);}
      }catch{
        if(!stopped){detailVersion.current++;setBatches([]);setJobs([]);setOpened(undefined);}
      }
    };
    setPending(pendingOperations(sourceAssetId));
    void lookup();
    return ()=>{stopped=true;window.clearTimeout(next);};
  },[sourceAssetId,refreshVersion,lookupVersion]);

  useEffect(()=>{
    if(!opened||!sourceAssetId)return;
    const token=detailVersion.current;
    let stopped=false;
    let timer:number;
    const refresh=async()=>{
      try{
        const output=await categoryRequest<Output>({op:'output-read',outputId:opened.output.outputId,outputRevision:opened.output.outputRevision,sourceAssetId});
        if(!stopped&&detailVersion.current===token){
          if(JSON.stringify(output)!==JSON.stringify(opened.output))setOpened({...opened,output});
          else timer=window.setTimeout(refresh,3000);
        }
      }catch{if(!stopped&&detailVersion.current===token)setOpened(undefined);}
    };
    timer=window.setTimeout(refresh,3000);
    return ()=>{stopped=true;window.clearTimeout(timer);};
  },[opened,sourceAssetId]);

  if(!sourceAssetId)return null;
  const id=sourceAssetId;
  const scope=(batch:Batch)=>(batch.children??[]).some(child=>view==='overall'?child.categoryId==='overall':child.categoryId!=='overall');
  const visible=batches.filter(scope);
  const selected=visible.find(batch=>batch.batchId===activeBatch)??visible[0];
  const children=selected?.children?.filter(child=>view==='overall'?child.categoryId==='overall':child.categoryId!=='overall')??[];

  async function withBusy(work:()=>Promise<void>){
    if(submitting.current)return;submitting.current=true;
    setBusy(true);setProblem('');
    try{await work();}
    catch(error){setProblem(error instanceof Error?error.message:'未能取得结果，请核对原操作。');}
    finally{submitting.current=false;setBusy(false);setPending(pendingOperations(id));}
  }

  function replaceBatch(batch:Batch,expectedView:number){
    if(detailVersion.current!==expectedView){setLookupVersion(value=>value+1);return;}
    setBatches(values=>[batch,...values.filter(value=>value.batchId!==batch.batchId)]);
    detailVersion.current++;setOpened(undefined);setActiveBatch(batch.batchId);
    setLookupVersion(value=>value+1);
  }

  async function show(child:{outputSetId:string;categoryId:string},attempt:Attempt){
    if(!attempt.outputId)return;
    const token=++detailVersion.current;
    const output=await categoryRequest<Output>({op:'output-read',outputId:attempt.outputId,outputRevision:1,sourceAssetId:id});
    if(token===detailVersion.current&&output.outputId===attempt.outputId&&output.categoryId===child.categoryId)
      setOpened({output,outputSetId:child.outputSetId,track:attempt.track});

  }

  async function previewRetry(childId:string,attempt:Attempt){
    if(!selected||pendingOperations(id).length)return;
    setActiveBatch(selected.batchId);
    invalidateRetry();
    const intentId=newPreviewIntent();retryIntent.current=intentId;
    const target={batchId:selected.batchId,childId,callId:attempt.callId,previousAttemptId:attempt.attemptId,track:attempt.track};
    const preview=await categoryRequest<RunPreview>({op:'preview-retry-one',...target,intentId});
    if(retryIntent.current===intentId)setRetry({target,preview});
  }

  async function confirmRetry(){
    if(!retry?.preview.canDispatch)return;
    if(!retryIntent.current)return;
    const token=detailVersion.current;
    setRetry(undefined);
    const batch=await runOperation<Batch>(id,{op:'retry-one',...retry.target,previewDigest:retry.preview.previewDigest});
    replaceBatch(batch,token);
  }

  async function actOnAttempt(op:'check'|'cancel',batchId:string,childId:string,attemptId:string){
    const token=detailVersion.current;
    const batch=await categoryRequest<Batch>({op,batchId,childId,attemptId});
    replaceBatch(batch,token);
  }

  async function query(operationId:string){
    const token=detailVersion.current;
    const receipt=await categoryRequest<RunReceipt|null>({op:'query-operation',operationId,sourceAssetId:id});
    if(!receipt){setProblem('暂未读取到原操作回执，仍待核对。');return;}
    clearPending(operationId);
    const list=await categoryRequest<Batch[]>({op:'list',sourceAssetId:id});
    if(detailVersion.current!==token)return;
    setBatches(list);
    detailVersion.current++;setOpened(undefined);setActiveBatch(receipt.batchId);
  }

  return <div className="category-reverse-runs">
    {view==='overall'&&(job?<section>
      <p>已有整体反推 · 来源编号 {job.sourceId}</p>
      <label className="field"><span className="field-label">已有反推记录</span>
        <select value={job.jobId} onChange={e=>setJobId(e.target.value)}>
          {jobs.map(row=><option key={row.jobId} value={row.jobId}>{row.recipe?.name??'配方未记录'} · {row.jobId}</option>)}
        </select>
      </label>
      <p>普通反推任务 {job.jobId} · <span>{job.recipe?.name??'原配方未记录'}</span> · {job.recipe?.revision===undefined?'版本未记录':'v'+job.recipe.revision} · 费用未记录</p>
      <pre className="prompt-record">{job.text??'正文未记录'}</pre>
      {job.sections.length>0&&<details><summary>原任务画面结构</summary>
        <StructurePanel analysis={{sections:job.sections,variant:job.variant}} prefs={prefs} notify={setProblem}/>
      </details>}
    </section>:<p>此来源暂无可读取的旧整体反推。</p>)}
    {view==='category'&&!visible.length&&<p>暂无分类结果。</p>}
    {pending.length>0&&<div aria-label="原操作待核对">
      <p>结果待核对</p>
      {pending.map(operationId=><button key={operationId} type="button" className="button small" disabled={busy}
        onClick={()=>void withBusy(()=>query(operationId))}>核对原操作 {operationId.slice(0,8)}</button>)}
    </div>}
    {visible.length>0&&<label className="field">
      <span className="field-label">离线批次</span>
      <select value={selected?.batchId??''} onChange={event=>{invalidateRetry();detailVersion.current++;setActiveBatch(event.target.value);setOpened(undefined);setRetry(undefined);}}>
        {visible.map(batch=><option key={batch.batchId} value={batch.batchId}>{Number.isFinite(batch.createdAt)?new Date(batch.createdAt).toLocaleString():'时间未记录'} · {batch.batchId??'编号未记录'}</option>)}
      </select>
    </label>}
    {children.map(child=><article className="category-reverse-run" key={child.childId} data-category={child.categoryId}>
      <h4>{categoryLabels.get(child.categoryId)??child.categoryId}</h4>
      {!Array.isArray(child.attempts)?<p>尝试未记录</p>:child.attempts.length===0&&<p>未执行</p>}
      {latestAttempts(child.attempts).map(attempt=><article key={attempt.track} className="category-reverse-attempt" data-track={attempt.track}
        data-status={attempt.state}>
        <p><strong>{trackLabel[attempt.track]??'轨道未记录'} · {statusLabel[attempt.state]??'状态未记录'}</strong></p>
        <p className="muted">调用 {attempt.callId??'未记录'} · 尝试 {attempt.attemptId??'未记录'}</p>
        <p>报价 {Number.isFinite(attempt.quoted)?attempt.quoted:'未记录'} {attempt.unit??''} · {measurement(attempt)}</p>
        {attempt.cancelRequested&&(attempt.state==='running'||attempt.state==='pendingCheck')&&<p>已请求取消，等待核对原尝试。</p>}
        {attempt.error&&<p>{attempt.error}</p>}
        {attempt.outputId&&attempt.state==='succeeded'&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(()=>show(child,attempt))}>查看{trackLabel[attempt.track]??'轨道未记录'}结果</button>}
        {child.childId&&attempt.callId&&attempt.attemptId&&(attempt.state==='failed'||attempt.state==='cancelled')&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(()=>previewRetry(child.childId,attempt))}>预检重试{trackLabel[attempt.track]??'轨道未记录'}</button>}
        {selected&&child.childId&&attempt.attemptId&&(attempt.state==='pendingCheck'||attempt.state==='running'||attempt.measurement==='pending'&&['failed','succeeded','cancelled'].includes(attempt.state))&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(()=>actOnAttempt('check',selected.batchId,child.childId,attempt.attemptId))}>核对原尝试</button>}
        {selected&&child.childId&&attempt.attemptId&&(attempt.state==='queued'||attempt.state==='running'||attempt.state==='pendingCheck')&&<button type="button" className="button small" disabled={busy||attempt.cancelRequested}
          onClick={()=>void withBusy(()=>actOnAttempt('cancel',selected.batchId,child.childId,attempt.attemptId))}>取消{trackLabel[attempt.track]??'轨道未记录'}</button>}
      </article>)}
      {child.attempts?.length>latestAttempts(child.attempts).length&&<details>
        <summary>原尝试及计量</summary>
        {child.attempts.map(attempt=><p key={attempt.attemptId}>{trackLabel[attempt.track]??'轨道未记录'} · {statusLabel[attempt.state]??'状态未记录'} · {attempt.attemptId??'未记录'} · {measurement(attempt)}</p>)}
      </details>}
    </article>)}
    {shown&&(<div className="category-reverse-shown" data-output-id={shown.outputId}>
      {shown.imageUrl&&/^data:image\/(?:jpeg|png|webp);base64,/i.test(shown.imageUrl)&&<img src={shown.imageUrl} alt="本次离线图片结果"/>}
      {shown.categoryId==='overall'?<CategoryOverallResult key={shown.outputId} output={shown} sourceAssetId={id} onDraftChanged={onDraftChanged}/>:
        shown.identity?.track==='text'&&<><pre className="prompt-record">{shown.text??'此版正文受限'}</pre>
          <button type="button" className="button small" disabled={busy} onClick={()=>void withBusy(async()=>{
            const token=detailVersion.current;
            const result=await categoryRequest<{text:string}>({op:'body-read',identity:shown.identity,purpose:'copy'});
            if(detailVersion.current!==token)throw Error('所选结果已变化');
            await navigator.clipboard.writeText(result.text);
          })}>复制分类正文</button></>}
      <CategoryOutputTrace key={'trace:'+shown.outputId} output={shown} sourceAssetId={id}/>
      {shown.categoryId!=='overall'&&opened&&onChooseOutput&&<button type="button" className="button small" disabled={busy}
        onClick={()=>onChooseOutput(opened)}>选择处置此结果</button>}
    </div>)}
    {problem&&<p role="alert">{problem}</p>}
    {retry&&<Modal title={'确认仅重试'+trackLabel[retry.target.track]} onClose={()=>{if(!busy){invalidateRetry();setRetry(undefined);}}}>
      <RunPrice preview={retry.preview}/>
      {retry.preview.issues.map(issue=><p key={issue}>{issue}</p>)}
      {problem&&<p role="alert">{problem}</p>}
      <button type="button" className="primary" disabled={busy||!retry.preview.canDispatch}
        onClick={()=>void withBusy(confirmRetry)}>确认仅重试{trackLabel[retry.target.track]}</button>
    </Modal>}
  </div>;
}
