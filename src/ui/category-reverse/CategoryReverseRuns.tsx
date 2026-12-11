import {useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react';
import type {CategoryBatchChange,CategoryHistory,LegacyReverseHistory} from '../../shared/category-reverse-host';
import {CATEGORY_GROUPS} from '../../shared/category-reverse-preview';
import {Modal} from '../common';
import {useImagePreview} from '../ImagePreview';
import {StructurePanel} from '../VisualAnalysis';
import {CategoryOverallResult} from './CategoryOverallResult';
import {CategoryOutputTrace} from './CategoryTraceView';
import {CategoryReverseActions} from './CategoryReverseActions';
import {categoryRequest,clearPending,isDispatchOperation,newPreviewIntent,pendingOperations,reconcileDispatch,runOperation,type Attempt,type AttemptTarget,type Batch,type Output,type RunPreview,type RunReceipt} from './client';

export const categoryLabels=new Map<string,string>([
  ...CATEGORY_GROUPS.flatMap(group=>group.items.map(item=>[item.id,item.name] as const)),
  ['overall','整体提示词反推'],
  ['decompose','元素拆解'],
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
type ResultSelection={output:Output;outputSetId:string;track:Attempt['track']};

function latestAttempts(attempts:Attempt[]){
  return Array.from(new Map((Array.isArray(attempts)?attempts:[]).filter(Boolean).map(attempt=>[attempt.track,attempt])).values());
}
const batchRunning=(batch:Batch)=>(batch.children??[]).some(child=>latestAttempts(child.attempts).some(attempt=>
  attempt.state==='queued'||attempt.state==='running'));
const sameBatch=(left:Batch|undefined,right:Batch)=>!!left&&left.batchId===right.batchId&&
  (left.revision!==undefined&&right.revision!==undefined?left.revision===right.revision:JSON.stringify(left)===JSON.stringify(right));

function CategoryImageResult({sourceAssetId,outputId,outputSetId,label,revision,busy,onChooseOutput}:{
  sourceAssetId:string;outputId:string;outputSetId:string;label:string;revision:number;busy:boolean;
  onChooseOutput?:(selection:ResultSelection)=>void;
}){
  const container=useRef<HTMLDivElement>(null);
  const openImage=useImagePreview();
  const [visible,setVisible]=useState(false);
  const [output,setOutput]=useState<Output>();
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(visible)return;
    if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
    });
    if(container.current)observer.observe(container.current);
    return ()=>observer.disconnect();
  },[visible]);
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    let expiryTimer:number|undefined;
    const expireAt=(time:number)=>{
      const remaining=time-Date.now();
      if(remaining<=0){setOutput(undefined);setError('图片预览权限已到期');return;}
      expiryTimer=window.setTimeout(()=>expireAt(time),Math.min(remaining,2_147_483_647));
    };
    setError('');
    void categoryRequest<Output>({op:'output-read',outputId,outputRevision:1,sourceAssetId,image:'thumbnail'}).then(result=>{
      if(!active)return;
      if(result.outputId!==outputId||result.sourceId!==sourceAssetId||!result.imageUrl||
        !/^data:image\/(?:jpeg|png|webp);base64,/i.test(result.imageUrl))throw Error('图片预览不可用');
      setOutput(result);
      if(result.previewExpiresAt!==undefined)expireAt(result.previewExpiresAt);
    }).catch(reason=>{
      if(active){setOutput(undefined);setError(reason instanceof Error?reason.message:'图片预览暂不可读取');}
    });
    return ()=>{active=false;window.clearTimeout(expiryTimer);};
  },[visible,outputId,sourceAssetId,revision,retry]);
  return <div className="category-reverse-shown" ref={container} data-output-id={outputId}>
    {output?.imageUrl?<button type="button" className="category-reverse-image-button" title="点击放大原图"
      aria-label={'放大查看'+label} disabled={!openImage} onClick={event=>openImage?.({
        kind:'category-result',id:outputId,sourceAssetId,outputRevision:output.outputRevision,alt:label,opener:event.currentTarget,
      })}>
      <img src={output.imageUrl} alt={label} decoding="async"/>
    </button>:<div className="category-reverse-image-placeholder">
      <span role={error?'alert':'status'}>{error||'正在加载图片…'}</span>
      {error&&<button type="button" className="button small" onClick={()=>setRetry(value=>value+1)}>重读预览</button>}
    </div>}
    {output&&<div className="category-reverse-result-tools">
      <CategoryOutputTrace output={output} sourceAssetId={sourceAssetId}/>
      {onChooseOutput&&<button type="button" className="button small" disabled={busy}
        onClick={()=>onChooseOutput({output,outputSetId,track:'image'})}>处置结果</button>}
    </div>}
  </div>;
}

export function CategoryReverseRuns({prefs,sourceAssetId,view,initialBatchId,initialBatch,initialOutputId,refreshVersion,onDraftChanged}:{
  prefs:import('../../shared/types').Preferences;
  sourceAssetId?:string;
  view:'category'|'overall'|'all';
  refreshVersion:number;
  initialBatchId?:string;
  initialBatch?:Batch;
  initialOutputId?:string;
  onDraftChanged:()=>void;
}){
  const [batches,setBatches]=useState<Batch[]>(()=>initialBatch?[initialBatch]:[]);
  const [jobs,setJobs]=useState<LegacyReverseHistory[]>([]);
  const [jobId,setJobId]=useState('');
  const job=jobs.find(row=>row.jobId===jobId)??jobs[0];
  const detailVersion=useRef(0);
  const [activeBatch,setActiveBatch]=useState(initialBatchId??initialBatch?.batchId??'');
  const [pending,setPending]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const [lookupVersion,setLookupVersion]=useState(0);
  const [batchReadVersion,setBatchReadVersion]=useState(0);
  const lastBatchReadVersion=useRef(0);
  const [previewRevision,setPreviewRevision]=useState(0);
  const [problem,setProblem]=useState('');
  const [retry,setRetry]=useState<RetryReview>();
  const [opened,setOpened]=useState<ResultSelection>();
  const [actionOutputs,setActionOutputs]=useState<ResultSelection[]>([]);
  const [actionsOpen,setActionsOpen]=useState(false);
  const [visitedActions,setVisitedActions]=useState(false);
  const linkedResult=useRef<HTMLElement>(null);
  const locatedResult=useRef('');
  function chooseOutput(item:ResultSelection){
    setActionOutputs(values=>[...values.filter(value=>value.output.outputId!==item.output.outputId),item]);
    setVisitedActions(true);
    setActionsOpen(true);
  }
  const inView=(categoryId:string)=>view==='all'||(categoryId==='overall')===(view==='overall');
  const visible=batches.filter(batch=>(batch.children??[]).some(child=>inView(child.categoryId)));
  const selected=activeBatch?visible.find(batch=>batch.batchId===activeBatch):visible[0];
  const selectedId=selected?.batchId;
  const selectedRunning=!!selected&&batchRunning(selected);
  const children=selected?.children?.filter(child=>inView(child.categoryId))??[];

  const retryIntent=useRef<string|undefined>(undefined);
  function invalidateRetry(){
    const intentId=retryIntent.current;
    retryIntent.current=undefined;
    if(intentId)void categoryRequest({op:'invalidate-retry-preview',intentId}).catch(()=>{});
  }
  useLayoutEffect(()=>()=>{detailVersion.current++;invalidateRetry();},[sourceAssetId,view]);
  useEffect(()=>{
    if(!sourceAssetId)return;
    let timer:number|undefined;
    let needsHistory=false;
    const refresh=(history:boolean)=>{
      needsHistory ||= history;
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>{
        if(document.visibilityState==='hidden')return;
        if(needsHistory)setLookupVersion(value=>value+1);
        else if(selectedId)setBatchReadVersion(value=>value+1);
        setPreviewRevision(value=>value+1);
        needsHistory=false;
      },140);
    };
    const changed=(message:{portraitStudio?:number;event?:string;scope?:string;batches?:CategoryBatchChange[]})=>{
      if(message?.portraitStudio!==1)return;
      if(message.event==='changed'&&message.scope!=='draft'){
        refresh(view==='overall');
      }else if(message.event==='category-batches-changed'&&Array.isArray(message.batches)){
        const updates=message.batches.filter(batch=>batch.sourceAssetId===sourceAssetId);
        if(updates.some(batch=>batch.created))refresh(true);
        else if(document.visibilityState!=='hidden'&&updates.some(batch=>batch.batchId===selectedId))
          setBatchReadVersion(value=>value+1);
      }
    };
    const onFocus=()=>refresh(true);
    const onVisibility=()=>{if(document.visibilityState==='visible')onFocus();};
    chrome.runtime.onMessage.addListener(changed);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('yingzuo:browser-focus',onFocus);
    return ()=>{
      window.clearTimeout(timer);
      chrome.runtime.onMessage.removeListener(changed);
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('yingzuo:browser-focus',onFocus);
    };
  },[sourceAssetId,view,selectedId]);
  useEffect(()=>{
    if(!sourceAssetId)return;
    let stopped=false;
    setPending(pendingOperations(sourceAssetId));
    void categoryRequest<CategoryHistory>({op:'history',sourceAssetId,includeLegacy:view==='overall'}).then(({batches:list,jobs:legacy})=>{
      if(stopped)return;
      setBatches(previous=>{
        const known=new Map(previous.map(row=>[row.batchId,row]));
        const next=list.map(row=>{
          const existing=known.get(row.batchId);
          return existing&&(existing.revision??0)>(row.revision??0)?existing:row;
        });
        return next.length===previous.length&&next.every((row,index)=>sameBatch(previous[index],row))?previous:next;
      });
      setJobs(legacy);
    }).catch(()=>{
      if(!stopped){detailVersion.current++;setBatches([]);setJobs([]);setOpened(undefined);}
    });
    return ()=>{stopped=true;};
  },[sourceAssetId,view,refreshVersion,lookupVersion]);

  useEffect(()=>{
    const signalled=batchReadVersion!==lastBatchReadVersion.current;
    if(!selectedId||!sourceAssetId||(!signalled&&!selectedRunning))return;
    let stopped=false,timer:number|undefined;
    const lookup=async()=>{
      if(document.visibilityState==='hidden')return;
      lastBatchReadVersion.current=batchReadVersion;
      try{
        const batch=await categoryRequest<Batch>({op:'batch-read',batchId:selectedId,sourceAssetId});
        if(stopped)return;
        setBatches(previous=>{
          const current=previous.find(row=>row.batchId===batch.batchId);
          if(!current||(current.revision??0)>(batch.revision??0)||sameBatch(current,batch))return previous;
          return previous.map(row=>row===current?batch:row);
        });
        if(batchRunning(batch))timer=window.setTimeout(lookup,2200);
      }catch{
        if(!stopped){setOpened(undefined);setLookupVersion(value=>value+1);}
      }
    };
    // Events trigger immediate readback. Fall back while active if the event has been missed.
    timer=window.setTimeout(lookup,signalled?0:2200);
    return ()=>{stopped=true;window.clearTimeout(timer);};
  },[selectedId,selectedRunning,sourceAssetId,batchReadVersion]);

  const revalidateOpened=useEffectEvent(async(sourceId:string,isCurrent:()=>boolean)=>{
    if(!opened)return;
    const token=detailVersion.current;
    try{
      const output=await categoryRequest<Output>({op:'output-read',outputId:opened.output.outputId,
        outputRevision:opened.output.outputRevision,sourceAssetId:sourceId,image:'omit'});
      if(isCurrent()&&detailVersion.current===token&&JSON.stringify(output)!==JSON.stringify(opened.output))setOpened({...opened,output});
    }catch{
      if(isCurrent()&&detailVersion.current===token)setOpened(undefined);
    }
  });
  useEffect(()=>{
    if(!sourceAssetId||!previewRevision)return;
    let active=true;
    void revalidateOpened(sourceAssetId,()=>active);
    return ()=>{active=false;};
  },[sourceAssetId,previewRevision]);
  useEffect(()=>{
    const expires=opened?.output.previewExpiresAt;
    if(expires===undefined)return;
    let timer:number;
    const check=()=>{
      const remaining=expires-Date.now();
      if(remaining<=0)setOpened(value=>value===opened?undefined:value);
      else timer=window.setTimeout(check,Math.min(remaining,2_147_483_647));
    };
    check();
    return ()=>window.clearTimeout(timer);
  },[opened]);
  useLayoutEffect(()=>{
    if(!initialOutputId||locatedResult.current===initialOutputId||!linkedResult.current)return;
    locatedResult.current=initialOutputId;
    linkedResult.current.scrollIntoView({block:'nearest'});
  },[initialOutputId,batches]);

  if(!sourceAssetId)return null;
  const id=sourceAssetId;

  async function withBusy(work:()=>Promise<void>){
    if(submitting.current)return;submitting.current=true;
    setBusy(true);setProblem('');
    try{await work();}
    catch(error){setProblem(error instanceof Error?error.message:'未能取得结果，请核对原操作。');}
    finally{submitting.current=false;setBusy(false);setPending(pendingOperations(id));}
  }

  function replaceBatch(batch:Batch,expectedView:number){
    if(detailVersion.current!==expectedView)return;
    setBatches(values=>{
      const current=values.find(value=>value.batchId===batch.batchId);
      if(!current)return [batch,...values].sort((a,b)=>b.createdAt-a.createdAt);
      if((current.revision??0)>(batch.revision??0)||sameBatch(current,batch))return values;
      return values.map(value=>value===current?batch:value);
    });
    detailVersion.current++;setOpened(undefined);setActiveBatch(batch.batchId);
  }

  async function show(child:{outputSetId:string;categoryId:string},attempt:Attempt){
    if(!attempt.outputId)return;
    const token=++detailVersion.current;
    if(opened?.output.outputId===attempt.outputId){setOpened(undefined);return;}
    setOpened(undefined);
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
    if(isDispatchOperation(operationId)){
      const result=await reconcileDispatch(id,operationId);
      if(result.state==='committed'){
        clearPending(operationId);
        replaceBatch(result.batch,token);
      }else if(result.state==='not-committed'){
        clearPending(operationId);
        setProblem('已核实上一次操作未创建任务，可以重新点击输出。');
      }else setProblem(result.state==='dispatching'?'原任务仍在提交，请稍候核对。':'无法确认原任务的回执，操作仍待核对。');
      return;
    }
    const receipt=await categoryRequest<RunReceipt|null>({op:'query-operation',operationId,sourceAssetId:id});
    if(!receipt){setProblem('暂未读取到原操作回执，仍待核对。');return;}
    clearPending(operationId);
    const list=await categoryRequest<Batch[]>({op:'list',sourceAssetId:id});
    if(detailVersion.current!==token)return;
    setBatches(list);
    detailVersion.current++;setOpened(undefined);setActiveBatch(receipt.batchId);
  }

  return <div className="category-reverse-runs" data-compact={view==='all'||undefined}>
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
    {view!=='overall'&&!visible.length&&<p className="muted">暂无分类任务记录。</p>}
    {pending.length>0&&<div aria-label="原操作待核对">
      <p>结果待核对</p>
      {pending.map(operationId=><button key={operationId} type="button" className="button small" disabled={busy}
        onClick={()=>void withBusy(()=>query(operationId))}>核对原操作 {operationId.slice(0,8)}</button>)}
    </div>}
    {visible.length>0&&<label className="field">
      <span className="field-label">任务批次</span>
      <select value={selected?.batchId??''} onChange={event=>{
        invalidateRetry();detailVersion.current++;setActiveBatch(event.target.value);
        setBatchReadVersion(value=>value+1);setOpened(undefined);setRetry(undefined);
      }}>
        {visible.map(batch=><option key={batch.batchId} value={batch.batchId}>{Number.isFinite(batch.createdAt)?new Date(batch.createdAt).toLocaleString():'时间未记录'} · {batch.batchId??'编号未记录'}</option>)}
      </select>
    </label>}
    {children.map(child=>{
      const category=categoryLabels.get(child.categoryId)??child.categoryId;
      const attempts=latestAttempts(child.attempts);
      return <article className="category-reverse-run" key={child.childId} data-category={child.categoryId}>
        {!attempts.length&&<h4>{category} · {Array.isArray(child.attempts)?'未执行':'尝试未记录'}</h4>}
        {attempts.map(attempt=>{
          const name=attempt.preset?.name??trackLabel[attempt.track]??'轨道未记录';
          const label=category+' · '+name;
          const state=attempt.state;
          const {outputId,attemptId}=attempt;
          const succeeded=state==='succeeded'&&!!outputId;
          const active=state==='queued'||state==='running'||state==='pendingCheck';
          const shown=opened?.output.outputId===outputId&&opened?.output.categoryId===child.categoryId?opened.output:undefined;
          const check=state==='running'||state==='pendingCheck'||(!active&&attempt.measurement==='pending');
          const checkButton=selected&&child.childId&&attemptId&&check&&<button type="button" className="button small" disabled={busy}
            onClick={()=>void withBusy(()=>actOnAttempt('check',selected.batchId,child.childId,attemptId))}>核对原尝试</button>;
          const linked=!!initialOutputId&&outputId===initialOutputId;
          return <section key={attemptId||attempt.track} ref={linked?linkedResult:undefined} className="category-reverse-attempt"
            data-track={attempt.track} data-status={state} data-linked={linked||undefined}>
            <h4 className="category-reverse-attempt-title">
              <span className="category-reverse-attempt-name" title={label}><span>{category}</span><span aria-hidden="true"> · </span><strong>{name}</strong></span>
              <span className="category-reverse-attempt-state">{statusLabel[state]??'状态未记录'}</span>
            </h4>
            {succeeded&&attempt.track==='image'&&<CategoryImageResult key={outputId} sourceAssetId={id} outputId={outputId}
              outputSetId={child.outputSetId} label={label} revision={previewRevision} busy={busy} onChooseOutput={chooseOutput}/>}
            {(attempt.error||attempt.cancelRequested&&active)&&<p className="category-reverse-attempt-notice">
              {attempt.error||'已请求取消，等待核对原尝试。'}</p>}
            <div className="category-reverse-result-tools">
              {succeeded&&attempt.track==='text'&&<button type="button" className="button small" disabled={busy}
                aria-expanded={!!shown} onClick={()=>void withBusy(()=>show(child,attempt))}>{shown?'收起文字':'查看文字'}</button>}
              {child.childId&&attempt.callId&&attemptId&&(state==='failed'||state==='cancelled')&&<button type="button"
                className="button small" disabled={busy} onClick={()=>void withBusy(()=>previewRetry(child.childId,attempt))}>预检重试{trackLabel[attempt.track]}</button>}
              {active&&checkButton}
              {selected&&child.childId&&attemptId&&active&&<button type="button" className="button small"
                disabled={busy||attempt.cancelRequested} onClick={()=>void withBusy(()=>actOnAttempt('cancel',selected.batchId,child.childId,attemptId))}>取消{trackLabel[attempt.track]}</button>}
              <details className="category-reverse-attempt-meta">
                <summary>任务详情</summary>
                <p className="muted">{trackLabel[attempt.track]} · 调用 {attempt.callId??'未记录'} · 尝试 {attemptId??'未记录'}</p>
                <p>报价 {Number.isFinite(attempt.quoted)?attempt.quoted:'未记录'} {attempt.unit??''} · {measurement(attempt)}</p>
                {!active&&checkButton}
              </details>
            </div>
            {shown&&opened&&<div className="category-reverse-shown" data-output-id={shown.outputId}>
              {shown.categoryId==='overall'?<CategoryOverallResult key={shown.outputId} output={shown} sourceAssetId={id} onDraftChanged={onDraftChanged}/>:
                shown.identity?.track==='text'&&<><pre className="prompt-record">{shown.text??'此版正文受限'}</pre>
                  <button type="button" className="button small" disabled={busy} onClick={()=>void withBusy(async()=>{
                    const token=detailVersion.current;
                    const result=await categoryRequest<{text:string}>({op:'body-read',identity:shown.identity,purpose:'copy'});
                    if(detailVersion.current!==token)throw Error('所选结果已变化');
                    await navigator.clipboard.writeText(result.text);
                  })}>复制分类正文</button></>}
              <CategoryOutputTrace key={'trace:'+shown.outputId} output={shown} sourceAssetId={id}/>
              {shown.categoryId!=='overall'&&<button type="button" className="button small" disabled={busy}
                onClick={()=>chooseOutput(opened)}>处置结果</button>}
            </div>}
          </section>;
        })}
        {child.attempts?.length>attempts.length&&<details className="category-reverse-attempt-meta">
          <summary>历史尝试</summary>
          {child.attempts.map(attempt=><p key={attempt.attemptId}>{trackLabel[attempt.track]??'轨道未记录'} · {statusLabel[attempt.state]??'状态未记录'} · {attempt.attemptId??'未记录'} · {measurement(attempt)}</p>)}
        </details>}
      </article>;
    })}
    {problem&&<p role="alert">{problem}</p>}
    {visitedActions&&<Modal title="分类结果处置" suspended={!actionsOpen} onClose={()=>setActionsOpen(false)}>
      {!actionOutputs.length&&<p className="muted">尚未选择结果。</p>}
      <CategoryReverseActions sourceAssetId={id} outputs={actionOutputs}
        removeOutput={outputId=>setActionOutputs(values=>values.filter(item=>item.output.outputId!==outputId))}
        onDraftChanged={onDraftChanged}/>
    </Modal>}
    {retry&&<Modal title={'确认仅重试'+trackLabel[retry.target.track]} onClose={()=>{if(!busy){invalidateRetry();setRetry(undefined);}}}>
      <RunPrice preview={retry.preview}/>
      {retry.preview.issues.map(issue=><p key={issue}>{issue}</p>)}
      {problem&&<p role="alert">{problem}</p>}
      <button type="button" className="primary" disabled={busy||!retry.preview.canDispatch}
        onClick={()=>void withBusy(confirmRetry)}>确认仅重试{trackLabel[retry.target.track]}</button>
    </Modal>}
  </div>;
}
