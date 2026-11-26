import {useEffect,useId,useRef,useState} from 'react';
import {workspaceParameterLibraries} from '../../shared/parameter-catalog';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {normalizeRuntimeError} from '../api';
import {Modal} from '../common';
import {professionalReverseApply,professionalReversePreview,type ProfessionalResult,type ReverseObservation,type ReverseRow} from './client';

const groups:Record<string,string>={
 image_type:'图像类型',composition_camera:'镜头与构图',lighting:'光影',skin:'肤质',body:'身材',
 image_quality:'画质',color:'摄影色彩',makeup:'妆容',hair:'发型',wardrobe:'服装',pose:'姿态与表演',
 scene:'场景',effects:'特效',art_style:'艺术表现',face_shape:'面部形态',text_layout:'图面排版',other:'其他',
};
const certainty={observed:'可见',inferred:'推测',unknown:'无法判断'};
const statuses={ready:'已匹配 · 可选',blocked:'受保护或冲突',manual:'需人工确认',observation:'仅观察'};
type Review={kind:'parameters';selected:string[];token:string;rows:ReverseRow[]}|{kind:'text';before:string};
type Props={
 jobId:string;
 result:ProfessionalResult;
 currentSource:boolean;
 currentPrompt:string;
 prepareDraft:()=>Promise<void>;
 onApplied:()=>Promise<void>;
 onUsePrompt:(before:string)=>Promise<void>;
 onOpenOwner:(id:string)=>void;
 notify:(message:string,error?:boolean)=>void;
};

function fieldName(row:ReverseRow|undefined,observation:ReverseObservation){
 const libraryId=row?.libraryId??observation.candidate?.libraryId;
 const variableId=row?.variableId??observation.candidate?.variableId;
 if(row?.libraryName)return [row.libraryName,row.variableName].filter(Boolean).join(' · ');
 const library=libraryId&&Object.hasOwn(workspaceParameterLibraries,libraryId)?workspaceParameterLibraries[libraryId]:undefined;
 if(!library)return groups[observation.group]??observation.group;
 return [library.name,library.variables.find(variable=>variable.id===variableId)?.name].filter(Boolean).join(' · ');
}

export function ProfessionalReverseResult({jobId,result,currentSource,currentPrompt,prepareDraft,onApplied,onUsePrompt,onOpenOwner,notify}:Props){
 const [rows,setRows]=useState<ReverseRow[]>([]);
 const [selected,setSelected]=useState<string[]>([]);
 const [error,setError]=useState('');
 const [receipt,setReceipt]=useState('');
 const [busy,setBusy]=useState(true);
 const [review,setReview]=useState<Review>();
 const writing=useRef(false),selectionTitle=useId();

 useEffect(()=>{
  let active=true;
  void professionalReversePreview(jobId,[]).then(preview=>{
   if(active)setRows(preview.rows);
  }).catch(reason=>{
   if(active)setError(normalizeRuntimeError(reason).message);
  }).finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[jobId]);

 const byId=new Map(rows.map(row=>[row.id,row]));
 const confirmed=selected.filter(id=>byId.get(id)?.status==='ready');
 const sections=new Map<string,ReverseObservation[]>();
 for(const observation of result.observations){
  const section=sections.get(observation.group);
  if(section)section.push(observation);
  else sections.set(observation.group,[observation]);
 }

 async function refreshSelection(next:string[],confirm=false){
  if(writing.current)return;
  writing.current=true;setBusy(true);setError('');setReceipt('');
  try{
   if(confirm)await prepareDraft();
   const preview=await professionalReversePreview(jobId,next);
   setRows(preview.rows);
   if(!confirm)return;
   const chosen=preview.rows.filter(row=>next.includes(row.id)&&row.status==='ready');
   if(!preview.token||chosen.length!==next.length){
    setSelected(chosen.map(row=>row.id));
    throw Error('参数状态已变化，请查看标记后重新确认。');
   }
   setReview({kind:'parameters',selected:next,token:preview.token,rows:chosen});
  }catch(reason){setError(normalizeRuntimeError(reason).message);}
  finally{writing.current=false;setBusy(false);}
 }

 async function adopt(){
  if(!review||writing.current)return;
  writing.current=true;setBusy(true);setError('');setReceipt('');
  try{
   if(review.kind==='text'){
    await onUsePrompt(review.before);
    setReceipt('完整提示词已载入当前草稿');
   }else{
    await prepareDraft();
    const response=await professionalReverseApply(jobId,review.selected,review.token);
    if(!response.saved)throw Error('未收到采用回执，请先核对当前草稿。');
    setSelected([]);
    setReceipt(`已采用 ${review.selected.length} 项参数`);
    await onApplied();
    setRows((await professionalReversePreview(jobId,[])).rows);
   }
  }catch(reason){setError(normalizeRuntimeError(reason).message);}
  finally{setReview(undefined);writing.current=false;setBusy(false);}
 }

 async function copy(){
  try{await navigator.clipboard.writeText(result.prompt);notify('完整提示词已复制');}
  catch(reason){notify(normalizeRuntimeError(reason).message,true);}
 }

 return <section className="detail-section professional-reverse-result" aria-label="专业参数反推结果" tabIndex={-1}>
  <h4>专业参数反推结果</h4>
  <p className="muted">{result.imageType} · {result.observations.length} 项视觉观察</p>
  <details open>
   <summary>完整提示词</summary>
   <pre className="prompt-record">{result.prompt}</pre>
   <div className="actions"><button className="button small" onClick={()=>void copy()}>复制完整提示词</button>
    {currentSource&&<button className="button small" disabled={busy} onClick={()=>{setError('');setReview({kind:'text',before:currentPrompt});}}>载入完整提示词…</button>}
   </div>
  </details>
  <h5 id={selectionTitle}>视觉证据与参数建议</h5>
  {!currentSource&&<p role="status">当前主样片已切换。切回本任务的主样片后可核对采用条件。</p>}
  {busy&&!review&&<p role="status">正在核对参数与草稿…</p>}
  <div aria-labelledby={selectionTitle} className="professional-reverse-observations">
   {[...sections].map(([group,observations])=><section key={group}>
    <h6>{groups[group]??group}</h6>
    {observations.map(observation=>{
     const row=byId.get(observation.id);
     const owner=row?.libraryId??observation.candidate?.libraryId;
     const canOpenOwner=owner&&row?.status==='manual'&&currentSource&&
      (owner===ART_STYLE_ID||owner!=='face_morphology'&&Object.hasOwn(workspaceParameterLibraries,owner));
     return <article key={observation.id} className="professional-reverse-observation" data-status={row?.status}>
      <div className="section-heading">
       <strong>{observation.interpretation}</strong>
       <span className="tag">{row?statuses[row.status]:'待核对'} · {certainty[observation.certainty]}</span>
      </div>
      <dl className="metadata">
       <dt>对象</dt><dd>{observation.target}</dd>
       <dt>画面证据</dt><dd>{observation.evidence}</dd>
       {observation.candidate&&<><dt>模型候选</dt><dd>{fieldName(row,observation)} · {observation.candidate.value}</dd></>}
       {row?.optionId&&row.after&&<><dt>匹配建议</dt><dd>{row.after}</dd></>}
       {row?.reason&&<><dt>原因</dt><dd>{row.reason}</dd></>}
      </dl>
      {row?.status==='ready'&&<label className="professional-reverse-choice"><input type="checkbox"
       checked={confirmed.includes(observation.id)} disabled={!currentSource||busy}
       onChange={event=>setSelected(ids=>event.target.checked?[...new Set([...ids,observation.id])]:ids.filter(id=>id!==observation.id))}/>
       选择采用 {fieldName(row,observation)} · {row.after}
      </label>}
      {canOpenOwner&&<button className="text-button" disabled={busy} onClick={()=>onOpenOwner(owner)}>
       打开配置器核对
      </button>}
     </article>;
    })}
   </section>)}
  </div>
  {error&&<p className="job-detail-error" role="alert">{error}</p>}
  {receipt&&<p role="status">{receipt}</p>}
  <div className="actions">
   <button className="button small" disabled={busy} onClick={()=>void refreshSelection([])}>重新核对参数</button>
   <button className="primary" disabled={!currentSource||busy||!confirmed.length} onClick={()=>void refreshSelection(confirmed,true)}>核对所选差异{confirmed.length?`（${confirmed.length}）`:''}</button>
  </div>
  {review&&<Modal title={review.kind==='text'?'确认载入完整提示词':'确认采用专业参数'} onClose={()=>{if(!writing.current)setReview(undefined);}}>
   {review.kind==='text'?<>
    <h4>当前正文</h4><pre className="prompt-record">{review.before||'（空）'}</pre>
    <h4>将载入的正文</h4><pre className="prompt-record">{result.prompt}</pre>
   </>:<ul className="professional-reverse-changes">{review.rows.map(row=><li key={row.id}>
    <strong>{fieldName(row,result.observations.find(item=>item.id===row.id)!)}</strong>
    <dl className="metadata"><dt>当前值</dt><dd>{row.before||'未设置'}</dd><dt>建议值</dt><dd>{row.after}</dd></dl>
   </li>)}</ul>}
   <div className="actions">
    <button className="button" disabled={busy} onClick={()=>setReview(undefined)}>取消</button>
    <button className="primary" disabled={busy||!currentSource} onClick={()=>void adopt()}>{busy?'正在保存…':review.kind==='text'?'确认载入':'确认采用'}</button>
   </div>
  </Modal>}
 </section>;
}
