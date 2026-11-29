import {useLayoutEffect,useRef,useState} from 'react';
import type {AppState,Job,Provider} from '../shared/types';
import {ACTIVE_STATUSES} from '../shared/domain';
import {compareQueueJobs,unfinishedJob} from '../shared/queue';
import {AssetImage,Empty,Icon,ImageButton} from './common';
import {dateLabel,rpc} from './api';
import {JobProgress} from './JobProgress';
import {providerName} from './ProviderSwitch';
import {jobDisplayName,jobPictures,jobStatusNames as statusNames} from './jobDetails';

type SwitchSelection={id:string;expectedAttempt:string|null;provider:Provider};
const pendingKey='yingzuo.queue.pending-switch';
function switchKey(selection:SwitchSelection){return JSON.stringify([selection.id,selection.expectedAttempt,selection.provider]);}
function pendingSwitches():SwitchSelection[]{
 try{
  const saved=JSON.parse(sessionStorage.getItem(pendingKey)??'[]');
  const rows=Array.isArray(saved)?saved:[saved];
  return rows.filter(s=>s&&typeof s.id==='string'&&['codex','chatgpt','evolink'].includes(s.provider)&&
   (s.expectedAttempt===null||typeof s.expectedAttempt==='string'));
 }catch{return [];}
}
type Props={state:AppState;notify:(text:string,error?:boolean)=>void;onAsset:(id:string)=>void;onPrompt:(job:Job)=>void;onJob:(id:string)=>void;all?:boolean;initialFilter?:'all'|'attention'};
export function Queue({state,notify,onAsset,onPrompt,onJob,all=false,initialFilter='all'}:Props){
 const [filter,setFilter]=useState<string>(initialFilter);const [pending,setPending]=useState<string[]>([]);const list=useRef<HTMLDivElement>(null);
 const [switches,setSwitches]=useState<SwitchSelection[]>(pendingSwitches);
 function rememberSwitch(selection:SwitchSelection,add:boolean){
  const key=switchKey(selection);
  const next=pendingSwitches().filter(row=>switchKey(row)!==key);
  if(add)next.push(selection);
  if(next.length)sessionStorage.setItem(pendingKey,JSON.stringify(next));else sessionStorage.removeItem(pendingKey);
  setSwitches(next);
 }
 async function checkSwitch(selection:SwitchSelection){
  try{
   const receipt=await rpc<{state:string;jobId?:string}>('job.checkSwitch',selection);
   if(!receipt.jobId){notify('尚未查到这次换通道的回执');return;}
   rememberSwitch(selection,false);onJob(receipt.jobId);
  }catch(e){notify((e as Error).message,true);}
 }
 const activeTokens=state.jobs.filter(j=>ACTIVE_STATUSES.has(j.status)).map(j=>`${j.id}:${j.queuedAt??j.createdAt}`),previousActive=useRef(new Set<string>());
 useLayoutEffect(()=>{const next=new Set(activeTokens);if(activeTokens.some(token=>!previousActive.current.has(token))){const scroller=list.current?.closest<HTMLElement>('.queue-scroll, .modal-body');if(scroller)scroller.scrollTop=0;}previousActive.current=next;},[JSON.stringify(activeTokens)]);
 function showFilter(value:string){setFilter(value);const scroller=list.current?.closest<HTMLElement>('.queue-scroll, .modal-body');if(scroller)scroller.scrollTop=0;}
 const hiddenActive=state.jobs.filter(j=>j.hidden&&ACTIVE_STATUSES.has(j.status)).length,hiddenInterrupted=state.jobs.filter(j=>j.hidden&&j.status==='interrupted').length;
 const attention=state.jobs.filter(j=>j.status==='failed'||j.status==='interrupted');
 const recentFailure=attention.filter(j=>j.status==='failed'&&!j.hidden).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
 const jobs=state.jobs.filter(j=>(all||!j.hidden||filter==='active'||filter==='attention')&&(filter==='all'||filter==='active'&&ACTIVE_STATUSES.has(j.status)||filter==='attention'&&['failed','interrupted'].includes(j.status)||filter==='done'&&j.status==='done')).sort(compareQueueJobs);
 async function action(op:string,job:Job,provider?:Provider){const selection=op==='job.switchProvider'&&provider?{id:job.id,expectedAttempt:job.nativeId??job.nativeReverseId??null,provider}:undefined;
  setPending(p=>[...p,job.id]);try{if(selection)rememberSwitch(selection,true);await rpc(op,{id:job.id,...(op==='job.switchProvider'?{expectedAttempt:job.nativeId??job.nativeReverseId??null}:{expectedAttempt:job.nativeId??job.nativeReverseId}),...op==='job.switchProvider'?{provider:provider??(job.snapshot.provider==='chatgpt'?'codex':'chatgpt')}:{}});if(selection)rememberSwitch(selection,false);if(op==='job.retry'||op==='job.switchProvider'){setFilter('all');const scroller=list.current?.closest<HTMLElement>('.queue-scroll, .modal-body');if(scroller)scroller.scrollTop=0;}if(op==='job.hide')notify(job.hidden?'已恢复到任务队列':'已从队列隐藏，可在任务中心查看');}catch(e){if(selection&&(e as {code?:string})?.code==='SWITCH_NOT_COMMITTED')rememberSwitch(selection,false);notify((e as Error).message,true);}finally{setPending(p=>p.filter(id=>id!==job.id));}}
 return <>{switches.map(s=><button type="button" key={switchKey(s)} onClick={()=>void checkSwitch(s)}>按原任务号核对换通道结果 · {s.id} · {providerName(s.provider)}</button>)}{all&&<div className="toolbar"><div className="segmented"><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>全部 {state.jobs.length}</button><button className={filter==='active'?'active':''} onClick={()=>setFilter('active')}>进行中</button><button className={filter==='attention'?'active':''} onClick={()=>setFilter('attention')}>需处理 {attention.length}</button><button className={filter==='done'?'active':''} onClick={()=>setFilter('done')}>已完成</button></div><span className="muted">包含已隐藏任务</span></div>}
 {!all&&<div className="queue-filters segmented" aria-label="任务队列筛选"><button className={filter==='all'?'active':''} onClick={()=>showFilter('all')}>全部</button><button className={`queue-filter-active ${filter==='active'?'active':''}`} onClick={()=>showFilter('active')}>进行中 {activeTokens.length}</button><button className={filter==='attention'?'active':''} onClick={()=>showFilter('attention')}>需处理 {attention.length}</button></div>}
 {!all&&(hiddenActive>0||hiddenInterrupted>0)&&<div className="queue-hidden-notice" role="status"><span>已隐藏：{[hiddenActive?`${hiddenActive} 个进行中`:'',hiddenInterrupted?`${hiddenInterrupted} 个待核对`:''].filter(Boolean).join('、')}。隐藏不会停止任务。</span><div className="actions">{hiddenActive>0&&<button className="text-button" aria-label="查看已隐藏的进行中任务" onClick={()=>showFilter('active')}>查看进行中</button>}{hiddenInterrupted>0&&<button className="text-button" aria-label="查看已隐藏的待核对任务" onClick={()=>showFilter('attention')}>查看待核对</button>}</div></div>}
 {recentFailure&&filter!=='done'&&<div className="queue-hidden-notice" role="status"><span>历史失败 · {dateLabel(recentFailure.createdAt)} · {jobDisplayName(recentFailure)} · {recentFailure.error||recentFailure.stage}</span><button className="text-button" onClick={()=>onJob(recentFailure.id)}>查看失败详情</button></div>}
 <div className="queue-execution-note"><span><Icon name="queue" size={13}/>{state.prefs.chatgptConversationUrl?'GPT 固定对话 · 依次执行':'并行执行 · GPT 多对话'}</span><small>{state.prefs.chatgptConversationUrl?'GPT 在已选对话内排队复用。':'GPT 复用空闲专用对话。'}百分比为估算。</small></div><div ref={list} className={`job-list ${all?'expanded':''}`}>{jobs.map(job=>{const active=ACTIVE_STATUSES.has(job.status),busy=pending.includes(job.id);const source=state.assets.find(a=>a.id===job.snapshot.sourceId);const blocker=job.waitingForTaskId&&state.jobs.find(j=>j.snapshot.provider==='chatgpt'&&(j.nativeId===job.waitingForTaskId||j.nativeReverseId===job.waitingForTaskId));return <article className={`job-card ${job.status}`} key={job.id}>
  <div className="job-top"><ImageButton className="job-thumbnail-button" onClick={()=>onJob(job.id)} aria-label={`查看任务详情：${job.snapshot.identity?.name||source?.name||jobDisplayName(job)}`} title="查看任务详情；双击放大图片"><AssetImage id={jobPictures(job)[0]?.id} className="job-thumb" alt={jobDisplayName(job)}/></ImageButton><div className="job-title"><strong>{job.snapshot.identity?.name||source?.name||jobDisplayName(job)}</strong><span>{jobDisplayName(job)}{job.kind!=='reverse'&&job.snapshot.count>1?` · ${job.index+1}/${job.snapshot.count}`:''}</span></div><button className="icon-button compact" title={job.hidden?'恢复显示':'隐藏此任务（不会取消）'} aria-label={job.hidden?'恢复显示':'隐藏此任务（不会取消）'} aria-busy={busy} disabled={busy} onClick={()=>void action('job.hide',job)}><Icon name={job.hidden?'plus':'close'} size={13}/></button></div>
  {job.hidden&&!all&&<span className="tag">已隐藏 · 当前筛选中显示</span>}
  <div className={`job-stage ${job.status}`}><span className={active?'status-pulse':'status-dot'}/><span>{job.stage||statusNames[job.status]}</span></div>
  <div className="job-provider">{providerName(job.kind==='reverse'&&job.snapshot.provider==='evolink'&&!job.snapshot.reverseModel?'codex':job.snapshot.provider)}{job.snapshot.provider==='evolink'&&job.kind!=='reverse'&&job.snapshot.evolink?` · ${job.snapshot.evolink.model}`:''}{job.kind==='reverse'&&job.snapshot.reverseModel?' · Gemini 4 Neon':''}{job.retryOf?' · 换通道重试':''}</div><JobProgress job={job}/>
  {blocker&&unfinishedJob(job)&&<button className="text-button job-blocker-link" onClick={()=>onJob(blocker.id)}>查看占用任务 · {statusNames[blocker.status]}</button>}
  {job.snapshot.provider==='chatgpt'&&(job.nativeId||job.nativeReverseId)&&<button className="text-button" disabled={busy} onClick={()=>void action('job.openWeb',job)}>查看任务网页</button>}{job.error&&<p className="job-error">{job.error}</p>}
  {job.snapshot.reverseModel==='gemini-4-neon'&&job.nativeReverseId&&!job.nativeId&&job.status==='interrupted'&&!job.evolinkReceipt&&<div className="job-api-receipt">任务创建于 {dateLabel(job.createdAt)} · <a href="https://evolink.ai/dashboard" target="_blank" rel="noreferrer">到 EvoLink 核对记录</a></div>}
  {job.evolinkReceipt&&<div className="job-api-receipt">{job.evolinkReceipt.chargedCredits!==undefined?`已结算 ${job.evolinkReceipt.chargedCredits} 积分`:job.evolinkReceipt.reservedCredits!==undefined?`预留 ${job.evolinkReceipt.reservedCredits} 积分，待结算`:'费用以 EvoLink 结算为准'} <a href="https://evolink.ai/dashboard" target="_blank" rel="noreferrer">查看记录</a></div>}
  {all&&<div className="job-meta"><span>{dateLabel(job.createdAt)}</span><span>{job.snapshot.ratio} · {job.snapshot.batch==='series'?'拍一套':'多个版本'}</span>{job.hidden&&<span className="tag">已隐藏</span>}</div>}
  <div className="job-actions"><button className="text-button job-detail-link" onClick={()=>onJob(job.id)}>查看详情</button>{job.reversePrompt&&<button className="text-button" onClick={()=>onPrompt(job)}>载入提示词</button>}{job.resultIds.map((id,i)=><button className="button small" key={id} onClick={()=>onAsset(id)}>打开{job.resultIds.length>1?` ${i+1}`:'结果'}</button>)}{(active||job.status==='interrupted')&&<button className="text-button danger-text" disabled={busy} onClick={()=>void action('job.cancel',job)}>取消</button>}{['failed','cancelled'].includes(job.status)&&<button className="button small" disabled={busy} onClick={()=>void action('job.retry',job)}><Icon name="refresh" size={13}/>重试</button>}{job.status==='failed'&&(['codex','chatgpt','evolink'] as Provider[]).filter(p=>p!==(job.snapshot.provider??'codex')).map(p=><button key={p} className="button small switch-provider-retry" disabled={busy} onClick={()=>void action('job.switchProvider',job,p)}>换用{p==='chatgpt'?'GPT网页':providerName(p)}重试</button>)}{job.status==='interrupted'&&<button className="button small" disabled={busy} onClick={()=>void action('job.reconcile',job)}><Icon name="refresh" size={13}/>核对原任务</button>}{active&&job.waitingForService&&job.snapshot.provider==='chatgpt'&&<button className="button small" disabled={busy} onClick={()=>void action('job.reconcile',job)}><Icon name="refresh" size={13}/>核对前一任务</button>}</div>
 </article>;})}</div>{!jobs.length&&<Empty icon="queue" title={filter==='all'?'队列很安静':'暂无匹配任务'}>{filter==='all'?'每次反推和创作都会在这里留下进度。收起工作台后，任务继续运行。':'切换筛选查看其他任务。'}</Empty>}</>;
}
