import {useEffect,useState} from 'react';
import type {DirectorActionCard,DirectorToolActivity} from '../../shared/director-chat';
import {AssetImage} from '../common';

type Task={id:string;kind:string;status:string;stage?:string;error?:string;resultIds?:string[];relatedSourceId?:string};
const activityLabels={running:'读取中',completed:'已返回',failed:'未完成'};
const taskStatus:Record<string,string>={queued:'排队中',loading:'准备中',reversing:'反推中',generating:'生成中',
 done:'已完成',failed:'失败',cancelled:'已取消',interrupted:'待核对'};
const cardStatus={preview:'待采用',applying:'正在执行',recorded:'已记录',undone:'已撤销',rejected:'入队失败',unknown:'需核对'};
export function DirectorToolLog({tools}:{tools:DirectorToolActivity[]}){
 if(!tools.length)return null;
 return <details className="director-tool-log"><summary>工具记录 · {tools.length} 项
  {tools.some(tool=>tool.status==='running')?' · 处理中':''}</summary>
  <ul>{tools.map(tool=><li key={tool.id}>{tool.label} · {activityLabels[tool.status]}</li>)}</ul>
 </details>;
}

export function DirectorBusinessCard({card,disabled,onApply,onApplyLatestPrompt,onUndo,onTasks,onTaskControl,onOpenAsset,onReviewAsset,onRelations}:{
 card:DirectorActionCard;disabled:boolean;
 onApply:(selection:string[],maxCost?:number)=>Promise<void>;
 onApplyLatestPrompt?:(promptText:string)=>Promise<void>;
 onUndo:()=>Promise<void>;
 onTasks:()=>Promise<unknown>;onTaskControl:(id:string,operation:'cancel'|'reconcile')=>Promise<unknown>;
 onOpenAsset?:(id:string)=>void;onReviewAsset?:(id:string)=>Promise<void>;onRelations?:(id:string)=>void;
}){
 const [selected,choose]=useState(()=>new Set(card.changes.map(row=>row.id)));
 const [checkedCost,checkCost]=useState(false),[tasks,setTasks]=useState<Task[]>([]),[notice,setNotice]=useState('');
 const [working,setWorking]=useState(false);
 const [copiedPrompt,setCopiedPrompt]=useState(false);
 const allow=card.status==='preview'&&!card.blocked&&!disabled&&!working&&card.expiresAt>Date.now();
 const promptChange=card.changes.find(row=>row.id==='prompt'||row.label==='创作提示词');
 const canRecoverPrompt=Boolean(promptChange?.after?.trim()&&(card.status==='unknown'||card.status==='rejected'||card.blocked||card.expiresAt<=Date.now()));
 const taskReceipt=card.status==='recorded'&&!!card.receipt&&card.level===4;
 const refresh=async(promise:Promise<unknown>)=>{
  const data=await promise;
  if(Array.isArray(data))setTasks(data.filter(item=>item&&typeof item.id==='string'));
 };
 const perform=(work:()=>Promise<unknown>)=>{
  setWorking(true);setNotice('');
  void work().catch(error=>setNotice(error instanceof Error?error.message:'操作未完成')).finally(()=>setWorking(false));
 };
 useEffect(()=>{
  if(!taskReceipt)return;
  let live=true;
  async function poll(){
   try{
    const data=await onTasks();
    if(live&&Array.isArray(data))setTasks(data.filter(item=>item&&typeof item.id==='string'));
   }catch{/* The user can refresh or inspect the original queue. */}
  }
  void poll();
  const timer=window.setInterval(()=>void poll(),4500);
  return()=>{live=false;window.clearInterval(timer);};
 },[card.id,taskReceipt]);
 return <section className="director-business-card" aria-label={card.title}>
  <div className="director-business-heading"><strong>{card.title}</strong><small>L{card.level} · {cardStatus[card.status]}</small></div>
  {card.status==='preview'&&card.changes.map(row=><div className="director-business-row" key={row.id}>
   <label className="director-chat-check"><input type="checkbox" disabled={!allow} checked={selected.has(row.id)} onChange={event=>{
    const value=event.target.checked;choose(previous=>{const next=new Set(previous);if(value)next.add(row.id);else next.delete(row.id);return next;});
   }}/>{row.label}</label>
   <details><summary>{card.level===4?'执行配置':'查看差异'}</summary>
    {row.before!==undefined&&row.before!=='null'&&<><small>当前</small><pre>{row.before}</pre></>}
    <small>{card.level===4?'预检内容':'拟采用'}</small><pre>{row.after}</pre>
   </details>
  </div>)}
  {card.blocked&&<p className="director-chat-error">{card.blocked}</p>}
  {canRecoverPrompt&&promptChange&&<div className="flex flex-wrap items-center gap-1.5 pt-1">
   {onApplyLatestPrompt&&<button type="button" className="director-send" disabled={working||disabled}
    onClick={()=>perform(()=>onApplyLatestPrompt(promptChange.after))}>按最新草稿填入</button>}
   <button type="button" disabled={working} onClick={()=>{
    void navigator.clipboard.writeText(promptChange.after).then(()=>{
     setCopiedPrompt(true);window.setTimeout(()=>setCopiedPrompt(false),1600);
    }).catch(()=>setNotice('复制失败'));
   }}>{copiedPrompt?'已复制正文':'复制拟采用正文'}</button>
  </div>}
  {allow&&card.level===4&&card.quote&&<label className="director-chat-check"><input type="checkbox" checked={checkedCost}
   onChange={event=>checkCost(event.target.checked)}/>确认使用上述附件与通道，费用上限 {card.quote.amount} {card.quote.unit}</label>}
  {card.status==='preview'&&<button type="button" className="director-send" disabled={!allow||!selected.size||(card.level===4&&!checkedCost)}
   onClick={()=>perform(()=>onApply([...selected],card.level===4?card.quote?.amount:undefined))}>
   {card.level===4?'确认并提交任务':'确认采用'}</button>}
  {card.receipt&&<small>{card.receipt.label} · {card.receipt.id}</small>}
  {card.status==='recorded'&&card.canUndo&&<button type="button" disabled={working||disabled}
   onClick={()=>perform(onUndo)}>撤销这次变更</button>}
  {(taskReceipt||card.status==='unknown'&&card.taskKey)&&<button type="button" disabled={working} onClick={()=>perform(()=>refresh(onTasks()))}>
   {taskReceipt?'刷新任务状态':'核对原提交'}</button>}
  {tasks.map(task=><div className="director-business-row" key={task.id}>
   <strong>{task.stage??task.kind}</strong> <small>{taskStatus[task.status]??task.status}</small>
   {task.error&&<p className="director-chat-error">{task.error}</p>}
   {task.relatedSourceId&&onRelations&&<button type="button" onClick={()=>onRelations(task.relatedSourceId!)}>查看反推结果</button>}
   {task.resultIds?.slice(0,12).map((id,index)=><div className="director-business-result" key={id}>
    <button type="button" aria-label={'打开任务结果 '+(index+1)} onClick={()=>onOpenAsset?.(id)}><AssetImage id={id} alt="任务结果"/></button>
    {onRelations&&<button type="button" onClick={()=>onRelations(id)}>关联素材</button>}
    {onReviewAsset&&<button type="button" disabled={disabled||working} onClick={()=>perform(()=>onReviewAsset(id))}>验收这张</button>}
   </div>)}
   {['queued','loading','reversing','generating'].includes(task.status)&&<button type="button" disabled={working}
    onClick={()=>perform(()=>refresh(onTaskControl(task.id,'cancel')))}>取消此任务</button>}
   {task.status==='interrupted'&&<button type="button" disabled={working}
    onClick={()=>perform(()=>refresh(onTaskControl(task.id,'reconcile')))}>核对原任务</button>}
  </div>)}
  {notice&&<p role="status" className="director-chat-error">{notice}</p>}
 </section>;
}
