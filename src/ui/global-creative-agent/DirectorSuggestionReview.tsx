import {useLayoutEffect,useRef,useState} from 'react';
import type {DirectorWorkflow} from '../../shared/global-agent-professional/professional-contract';
import type {DirectorAdvice} from '../../shared/installed-agent';
import {PlanTransactionReview,type ActivePlanTransaction} from './PlanTransactionReview';
import {draftSignature} from '../../shared/draft-comparison';
import type {DraftPreview,DraftBinding} from '../../shared/draft-target';
import {describeDirectorSuggestionArea} from '../../shared/global-agent-professional/suggestion-areas';
import type {reviewDirectorSuggestion} from '../../shared/global-agent-professional/suggestion-preview';
import {rpc} from '../api';

interface Source {
 candidate:{candidateId:string;revision:number;rows:DirectorAdvice['suggestions']}|null;
 fields:{id:string;field:string;optionId:string}[];
 draft:{binding:DraftBinding;paragraphs:{paragraphId:string;paragraphRevision:number}[]}|null;
}
type Review=ReturnType<typeof reviewDirectorSuggestion>;

export function DirectorSuggestionReview({sessionId,transaction,scopeRevision=0,onDraft,workbench=false}:{sessionId:string;transaction?:ActivePlanTransaction;scopeRevision?:number;onDraft?:(preview:DraftPreview)=>void;workbench?:boolean}){
 const [source,setSource]=useState<Source>();
 const [index,setIndex]=useState(0);
 const [collapsed,setCollapsed]=useState(false);
 const [visibleReview,setVisibleReview]=useState(false);
 const [ignored,setIgnored]=useState<number[]>([]);
 const [field,setField]=useState('');
 const [paragraph,setParagraph]=useState('');
 const [review,setReview]=useState<Review>();
 const [error,setError]=useState('');
 const [question,setQuestion]=useState('');
 const [workflow,setWorkflow]=useState<DirectorWorkflow>('portrait');
 const [ticket,setTicket]=useState<{token:string;model:string;text:string}>();
 const [busy,setBusy]=useState(false);
 const generation=useRef(0);
 function clear(){generation.current++;setReview(undefined);setError('');}
 function reset(){clear();setTicket(undefined);setBusy(false);setSource(undefined);setIndex(0);setField('');setParagraph('');setVisibleReview(false);setIgnored([]);}
 async function refresh(fromPlan=false){
  reset();const visit=generation.current;
  try{
   if(fromPlan){
    const reply=await rpc<{ok:boolean}>('agent.suggestions',{sessionId,request:{op:'fromPlan'}});
    if(visit!==generation.current)return;
    if(!reply.ok)throw Error('当前摄影方案无法提供建议。');
   }
   const list=await rpc<Source & {ok:boolean}>('agent.suggestions',{sessionId,request:{op:'list'}});
   if(visit!==generation.current)return;
   if(!list.ok)throw Error('建议来源已变化，请重新连接导演。');
   setSource(list);
  }catch(e){if(visit===generation.current)setError(e instanceof Error?e.message:'读取建议失败。');}
 }
 async function consult(submit=false){
  if(busy||!question.trim())return;
  const visit=generation.current;
  setBusy(true);setError('');
  try{
   if(submit&&ticket){
    setTicket(undefined);
    const result=await rpc<{ok:boolean}>('agent.models.confirmQuestion',{sessionId,token:ticket.token});
    if(visit!==generation.current)return;
    if(!result.ok)throw Error('本次咨询未返回可核对的建议。');
    await refresh();return;
   }
   const probe=await rpc<{ok:boolean;status:string}>('agent.models.probe',{sessionId,lane:'reasoning'});
   if(visit!==generation.current)return;
   if(!probe.ok||probe.status!=='isolated-thread')throw Error('当前导演未绑定可用的文字推理模型。');
   const result=await rpc<{ok:boolean;token:string;model:string;text:string}>('agent.models.previewQuestion',{sessionId,text:question,workflow});
   if(visit!==generation.current)return;
   if(!result.ok)throw Error('当前岗位无法受理此类咨询。');
   setTicket(result);
  }catch(e){if(visit===generation.current)setError(e instanceof Error?e.message:'咨询状态未知，请核对原问题。');}
  finally{if(visit===generation.current)setBusy(false);}
 }
 const candidate=source?.candidate;
 const row=candidate?.rows[index];
 const professional=row?.target==='profession'||row?.target==='plan';
 const editor=row?.target==='editor'||row?.target==='local_edit';
 useLayoutEffect(()=>()=>{++generation.current;},[sessionId]);
 async function compare(prepareDraft=false){
  if(!candidate||!row)return;
  clear();const visit=generation.current;
  try{
   const reply=await rpc<{ok:boolean;review:Review;prepared?:DraftPreview}>('agent.suggestions',{sessionId,request:{op:prepareDraft?'prepareDraft':'review',candidateId:candidate.candidateId,
    revision:candidate.revision,suggestionIndex:index,...(professional&&field?{fieldId:field}:{}),
    ...(editor&&source?.draft&&paragraph?{draftSelection:{binding:source.draft.binding,paragraphId:paragraph==='new'?null:paragraph}}:{})}});
   if(visit!==generation.current)return;
   if(!reply.ok)throw Error('建议已失效，请重新读取。');
   setReview(reply.review);
   if(prepareDraft&&reply.prepared)onDraft?.(reply.prepared);
  }catch(e){if(visit===generation.current)setError(e instanceof Error?e.message:'核对建议失败。');}
 }
 const selectedReview=review?.state==='owner-preview'&&review.owner==='professional'?review:undefined;
 const plan=transaction?.plan;
 const picked=plan?.edits.filter(e=>selectedReview?.differences.some(row=>row.key===e.id))??[];
 const scoped:ActivePlanTransaction|undefined=selectedReview&&transaction&&plan&&picked.length===1?
  {...transaction,plan:{...plan,edits:picked},port:{...transaction.port,preview:async(_plan,excluded)=>{
   if(excluded?.includes(picked[0].id))return {ok:false,reason:'BLOCKED_MAPPING'};
   const result=await transaction.port.preview(plan,plan.edits.filter(e=>e.id!==picked[0].id).map(e=>e.id));
   if(result.ok){
    const a=result.value.rows[0],b=selectedReview.differences[0];
    if(result.value.planId!==selectedReview.source.id||result.value.planRevision!==selectedReview.source.revision||
      result.value.rows.length!==1||a.id!==b.key||draftSignature([a.before,a.after,a.editorBefore,a.ratio])!==draftSignature([b.before,b.after,b.editorBefore,b.ratio]))
     return {ok:false,reason:'STALE'};
   }
   return result;
  }}}:undefined;
 const consultation=!onDraft&&<><label>咨询方向<select value={workflow} disabled={busy} onChange={e=>{reset();setWorkflow(e.target.value as DirectorWorkflow);}}>
   <option value="portrait">人像</option><option value="regional">局部</option><option value="mix">专业混合</option><option value="series">组照</option><option value="review">评片</option>
  </select></label>
  <label>发给已绑定模型的问题<textarea maxLength={4000} disabled={busy} value={question} onChange={e=>{reset();setQuestion(e.target.value);}}/></label>
  {ticket?<button type="button" disabled={busy} onClick={()=>void consult(true)}>确认向 {ticket.model} 发送上述问题</button>:
   <button type="button" disabled={busy||!question.trim()} onClick={()=>void consult()}>检查连接并预览问题</button>};
 </>;
 const details=candidate&&row&&<>
   {!workbench&&<label>建议<select value={index} onChange={e=>{clear();setField('');setParagraph('');setIndex(Number(e.target.value));}}>
   {candidate.rows.map((s,i)=><option key={i} value={i}>{describeDirectorSuggestionArea(s.target)?.name??s.target} · {i+1}</option>)}</select></label>}
   {!workbench&&<><p>{row.change}</p><p>{row.criterion}</p></>}
   {professional&&<label>核对方案字段<select value={field} onChange={e=>{clear();setField(e.target.value);}}><option value="">保留原建议</option>
    {source?.fields.map(f=><option key={f.id} value={f.id}>{f.field} · {f.optionId}</option>)}</select></label>}
   {editor&&source?.draft&&<label>已授权正文<select value={paragraph} onChange={e=>{clear();setParagraph(e.target.value);}}><option value="">保留原建议</option>
    {source.draft.paragraphs.map(p=><option key={p.paragraphId} value={p.paragraphId}>{p.paragraphId} · r{p.paragraphRevision}</option>)}
    {!source.draft.paragraphs.length&&<option value="new">核对空稿正文</option>}</select></label>}
   <button type="button" onClick={()=>void compare()}>核对所选差异</button>
  {review?.state==='advice'&&<p role="status">{review.reason}</p>}
  {review?.state==='owner-preview'&&<ul>{review.differences.map(d=><li key={d.key}>{d.key} · {String(d.before)||'空'} → {String(d.after)}</li>)}</ul>}
  {scoped&&<PlanTransactionReview {...scoped} offered session={{sessionId,scopeRevision,connected:true,scopeLabel:'本次建议的单个专业字段'}}/>}
  {onDraft&&review?.state==='owner-preview'&&review.owner==='draft'&&<button type="button" onClick={()=>void compare(true)}>交给草稿核对本项采用</button>}
 </>;
 const issue=error&&<p role="status">{error}</p>;
 function pick(next:number){
  clear();setIndex(next);setField('');setParagraph('');setVisibleReview(true);
 }
 if(workbench){
  const rows=candidate?.rows.map((item,i)=>({item,i})).filter(({i})=>!ignored.includes(i))??[];
  return <section className="director-suggestions" aria-label="导演建议">
   <header className="director-suggestions-bar">
    <strong>{source?<><span className="director-suggestion-count">{rows.length}</span> 条建议待处理</>:'导演建议'}</strong>
    <button type="button" className="text-button" onClick={()=>void refresh()}>读取建议</button>
    {transaction&&<button type="button" className="text-button" onClick={()=>void refresh(true)}>从当前方案核对</button>}
    <button type="button" className="text-button" aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}>
     {collapsed?'展开':'收起'}
    </button>
   </header>
   {!collapsed&&<>
    {source&&!rows.length&&<p className="director-suggestion-empty">暂无待处理建议。</p>}
    {rows.map(({item,i})=><article className="director-suggestion" key={candidate!.candidateId+'/'+i}>
     <strong>{describeDirectorSuggestionArea(item.target)?.name??item.target}</strong>
     <p>{item.change}</p>
     <small>{item.criterion}</small>
     <div className="creative-agent-actions">
      <button type="button" className="text-button" onClick={()=>pick(i)}>预览差异</button>
      <button type="button" className="text-button" onClick={()=>{clear();setIgnored([...ignored,i]);if(index===i)setVisibleReview(false);}}>忽略</button>
     </div>
     {visibleReview&&index===i&&<div className="director-suggestion-review">{details}</div>}
    </article>)}
    {!onDraft&&<details className="director-suggestion-consult"><summary>已绑定模型咨询</summary>
     {consultation}
    </details>}
    {issue}
   </>}
  </section>;
 }
 return <details onToggle={e=>{if(!e.currentTarget.open)reset();}}>
  <summary>核对导演建议</summary>
  {consultation}
  <button type="button" onClick={()=>void refresh()}>读取本次建议</button>
  {transaction&&<button type="button" onClick={()=>void refresh(true)}>从当前摄影方案提出建议</button>}
  {source&&!candidate?.rows.length&&<p>本次会话暂无可核对的建议。</p>}
  {details}
  {issue}
 </details>;
}
