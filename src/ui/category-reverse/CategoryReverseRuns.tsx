import {useEffect,useRef,useState} from 'react';
import {CATEGORY_GROUPS,projectCategoryTrace} from '../../shared/category-reverse-preview';
import {Modal} from '../common';
import {CategoryOverallResult} from './CategoryOverallResult';
import {categoryRequest,clearPending,pendingOperations,runOperation,type Attempt,type AttemptTarget,type Batch,type Output,type RunPreview,type RunReceipt} from './client';

export const categoryLabels=new Map<string,string>([
  ...CATEGORY_GROUPS.flatMap(group=>group.items.map(item=>[item.id,item.name] as const)),
  ['overall','整体提示词反推'],
]);
const trackLabel={text:'文字',image:'图片'} as const;
const statusLabel={queued:'排队',running:'执行中',failed:'失败',succeeded:'成功',cancelled:'已取消',pendingCheck:'结果待核对'} as const;
const traceStatus={available:'可查看','legacy-missing':'未记录','not-returned':'未返回',unverifiable:'不可核实',restricted:'受限'} as const;

export function CategoryOutputTrace({output,sourceAssetId}:{output:Output;sourceAssetId:string}){
  const [notice,setNotice]=useState('');
  async function copy(key:string){
    setNotice('');
    try{
      const current=await categoryRequest<Output>({op:'output-read',outputId:output.outputId,outputRevision:output.outputRevision,sourceAssetId,purpose:'copy'});
      const part=current.trace?.find(segment=>segment.key===key&&segment.status==='available');
      if(!part?.text){setNotice('当前无权复制此段。');return;}
      await navigator.clipboard.writeText(part.text);
      setNotice('已复制此段。');
    }catch(error){setNotice(error instanceof Error?error.message:'无法复制当前内容。');}
  }
  const segments=output.trace??projectCategoryTrace(null,output.outputId,output.outputRevision,'view');
  return <details>
    <summary>提示词查看</summary>
    <dl className="metadata category-reverse-trace">{segments.map(part=><div key={part.key}>
      <dt>{part.label}</dt><dd>{part.text??traceStatus[part.status]}
        {part.text&&<button type="button" className="text-button" onClick={()=>void copy(part.key)}>复制此段</button>}
      </dd>
    </div>)}</dl>
    {notice&&<p role="status">{notice}</p>}
  </details>;
}

export function RunPrice({preview}:{preview:RunPreview}){
  return <p>本次计量 {preview.totalCost===null?'未知':preview.totalCost+' '+(preview.unit??'单位未知')}</p>;
}

type RetryReview={target:AttemptTarget;preview:RunPreview};

function latestAttempts(attempts:Attempt[]){
  return Array.from(new Map(attempts.map(attempt=>[attempt.track,attempt])).values());
}

export function CategoryReverseRuns({sourceAssetId,view,refreshVersion,onChooseOutput,onDraftChanged}:{
  sourceAssetId?:string;
  view:'category'|'overall';
  refreshVersion:number;
  onDraftChanged:()=>void;
  onChooseOutput?:(selection:{output:Output;outputSetId:string;track:Attempt['track']})=>void;
}){
  const [batches,setBatches]=useState<Batch[]>([]);
  const [activeBatch,setActiveBatch]=useState('');
  const [pending,setPending]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const [lookupVersion,setLookupVersion]=useState(0);
  const [problem,setProblem]=useState('');
  const [retry,setRetry]=useState<RetryReview>();
  const [opened,setOpened]=useState<{output:Output;outputSetId:string;track:Attempt['track']}>();
  const shown=opened&&((opened.output.categoryId==='overall')===(view==='overall'))?opened.output:undefined;

  useEffect(()=>{
    if(!sourceAssetId)return;
    let stopped=false;
    let next:number|undefined;
    const lookup=async()=>{
      try{
        const list=await categoryRequest<Batch[]>({op:'list',sourceAssetId});
        if(stopped)return;
        setBatches(list);
        if(list.some(batch=>batch.children.some(child=>latestAttempts(child.attempts).some(attempt=>attempt.state==='queued'||attempt.state==='running')))){
          next=window.setTimeout(()=>void lookup(),700);
        }
      }catch{/* Read-only deployments may not register the runtime. */}
    };
    setPending(pendingOperations(sourceAssetId));
    void lookup();
    return ()=>{stopped=true;window.clearTimeout(next);};
  },[sourceAssetId,refreshVersion,lookupVersion]);

  if(!sourceAssetId)return null;
  const id=sourceAssetId;
  const scope=(batch:Batch)=>batch.children.some(child=>view==='overall'?child.categoryId==='overall':child.categoryId!=='overall');
  const visible=batches.filter(scope);
  const selected=visible.find(batch=>batch.batchId===activeBatch)??visible[0];
  const children=selected?.children.filter(child=>view==='overall'?child.categoryId==='overall':child.categoryId!=='overall')??[];

  async function withBusy(work:()=>Promise<void>){
    if(submitting.current)return;submitting.current=true;
    setBusy(true);setProblem('');
    try{await work();}
    catch(error){setProblem(error instanceof Error?error.message:'未能取得结果，请核对原操作。');}
    finally{submitting.current=false;setBusy(false);setPending(pendingOperations(id));}
  }

  function replaceBatch(batch:Batch){
    setBatches(values=>[batch,...values.filter(value=>value.batchId!==batch.batchId)]);
    setActiveBatch(batch.batchId);
    setLookupVersion(value=>value+1);
  }

  async function show(child:{outputSetId:string;categoryId:string},attempt:Attempt){
    if(!attempt.outputId)return;
    const output=await categoryRequest<Output>({op:'output-read',outputId:attempt.outputId,outputRevision:1,sourceAssetId:id});
    setOpened({output,outputSetId:child.outputSetId,track:attempt.track});

  }

  async function previewRetry(childId:string,attempt:Attempt){
    const target={childId,callId:attempt.callId,previousAttemptId:attempt.attemptId,track:attempt.track};
    const preview=await categoryRequest<RunPreview>({op:'preview-retry-one',...target});
    setRetry({target,preview});
  }

  async function confirmRetry(){
    if(!retry?.preview.canDispatch)return;
    const {childId,callId,previousAttemptId}=retry.target;
    setRetry(undefined);
    const batch=await runOperation<Batch>(id,{op:'retry-one',childId,callId,previousAttemptId,previewDigest:retry.preview.previewDigest});
    replaceBatch(batch);
  }

  async function query(operationId:string){
    const receipt=await categoryRequest<RunReceipt|null>({op:'query-operation',operationId});
    if(!receipt){setProblem('暂未读取到原操作回执，仍待核对。');return;}
    clearPending(operationId);
    const list=await categoryRequest<Batch[]>({op:'list',sourceAssetId:id});
    setBatches(list);
    setActiveBatch(receipt.batchId);
  }

  return <div className="category-reverse-runs">
    {pending.length>0&&<div aria-label="原操作待核对">
      <p>结果待核对</p>
      {pending.map(operationId=><button key={operationId} type="button" className="button small" disabled={busy}
        onClick={()=>void withBusy(()=>query(operationId))}>核对原操作 {operationId.slice(0,8)}</button>)}
    </div>}
    {visible.length>0&&<label className="field">
      <span className="field-label">离线批次</span>
      <select value={selected?.batchId??''} onChange={event=>{setActiveBatch(event.target.value);setOpened(undefined);}}>
        {visible.map(batch=><option key={batch.batchId} value={batch.batchId}>{new Date(batch.createdAt).toLocaleString()} · {batch.batchId.slice(0,8)}</option>)}
      </select>
    </label>}
    {children.map(child=><article className="category-reverse-run" key={child.childId} data-category={child.categoryId}>
      <h4>{categoryLabels.get(child.categoryId)??child.categoryId}</h4>
      {latestAttempts(child.attempts).map(attempt=><article key={attempt.track} className="category-reverse-attempt" data-track={attempt.track}
        data-status={attempt.state}>
        <p><strong>{trackLabel[attempt.track]} · {statusLabel[attempt.state]}</strong></p>
        <p className="muted">调用 {attempt.callId.slice(0,8)} · 尝试 {attempt.attemptId.slice(0,8)}</p>
        <p>报价 {attempt.quoted} {attempt.unit} · {attempt.charged===null?'计量待核对':`已记 ${attempt.charged} ${attempt.unit}`}</p>
        {attempt.error&&<p>{attempt.error}</p>}
        {attempt.outputId&&attempt.state==='succeeded'&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(()=>show(child,attempt))}>查看{trackLabel[attempt.track]}结果</button>}
        {(attempt.state==='failed'||attempt.state==='cancelled')&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(()=>previewRetry(child.childId,attempt))}>预检重试{trackLabel[attempt.track]}</button>}
        {selected&&attempt.state==='pendingCheck'&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(async()=>replaceBatch(await categoryRequest<Batch>({op:'check',batchId:selected.batchId,childId:child.childId,attemptId:attempt.attemptId})))}>核对原尝试</button>}
        {selected&&(attempt.state==='queued'||attempt.state==='running')&&<button type="button" className="button small" disabled={busy}
          onClick={()=>void withBusy(async()=>replaceBatch(await categoryRequest<Batch>({op:'cancel',batchId:selected.batchId,childId:child.childId,attemptId:attempt.attemptId})))}>取消{trackLabel[attempt.track]}</button>}
      </article>)}
      {child.attempts.length>latestAttempts(child.attempts).length&&<details>
        <summary>原尝试及计量</summary>
        {child.attempts.map(attempt=><p key={attempt.attemptId}>{trackLabel[attempt.track]} · {statusLabel[attempt.state]} · {attempt.attemptId.slice(0,8)} · {attempt.charged===null?'计量待核对':`已记 ${attempt.charged} ${attempt.unit}`}</p>)}
      </details>}
    </article>)}
    {shown&&(<div className="category-reverse-shown" data-output-id={shown.outputId}>
      {shown.imageUrl&&/^data:image\/(?:jpeg|png|webp);base64,/i.test(shown.imageUrl)&&<img src={shown.imageUrl} alt="本次离线图片结果"/>}
      {shown.categoryId==='overall'?<CategoryOverallResult key={shown.outputId} output={shown} sourceAssetId={id} onDraftChanged={onDraftChanged}/>:
        shown.text!==undefined&&<pre className="prompt-record">{shown.text}</pre>}
      {shown.categoryId!=='overall'&&<CategoryOutputTrace key={shown.outputId} output={shown} sourceAssetId={id}/>}
      {shown.categoryId!=='overall'&&opened&&onChooseOutput&&<button type="button" className="button small" disabled={busy}
        onClick={()=>onChooseOutput(opened)}>选择处置此结果</button>}
    </div>)}
    {problem&&<p role="alert">{problem}</p>}
    {retry&&<Modal title={'确认仅重试'+trackLabel[retry.target.track]} onClose={()=>{if(!busy)setRetry(undefined);}}>
      <RunPrice preview={retry.preview}/>
      {retry.preview.issues.map(issue=><p key={issue}>{issue}</p>)}
      {problem&&<p role="alert">{problem}</p>}
      <button type="button" className="primary" disabled={busy||!retry.preview.canDispatch}
        onClick={()=>void withBusy(confirmRetry)}>确认仅重试{trackLabel[retry.target.track]}</button>
    </Modal>}
  </div>;
}
