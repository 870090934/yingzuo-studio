import {useId,useLayoutEffect,useRef,type ReactNode,type RefObject} from 'react';
import './creative-task.css';

export type TaskField = {label:string;value:string};
export type TaskReviewView = {
  title:string;
  fields:readonly TaskField[];
  notes?:readonly string[];
};
export type ShotReadback = {
  id:string;
  jobId:string;
  label:string;
  fields:readonly TaskField[];
  evidence?:readonly string[];
  actions?:ReactNode;
};
export type TaskReadbackView = {
  id:string;
  status:string;
  fields:readonly TaskField[];
  shots:readonly ShotReadback[];
  notes?:readonly string[];
};

export function TaskLimits({fields}:{fields:readonly TaskField[]}){
  return <dl className="creative-task-limits">{fields.map(field=><div key={field.label}>
    <dt>{field.label}</dt><dd>{field.value}</dd>
  </div>)}</dl>;
}

export function TaskGrantDialog({review,onClose,onConfirm,fallback}:{
  review:TaskReviewView;onClose:()=>void;onConfirm:()=>void;fallback:RefObject<HTMLElement|null>;
}){
  const dialog=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null);
  const title=useId();
  useLayoutEffect(()=>{
    const element=dialog.current!,opener=element.ownerDocument.activeElement;
    element.showModal();
    cancel.current?.focus();
    return()=>{
      element.close();
      if(opener instanceof HTMLElement&&opener.isConnected&&!opener.matches(':disabled')&&!opener.closest('[hidden]')){
        opener.focus({preventScroll:true});
        if(element.ownerDocument.activeElement===opener)return;
      }
      fallback.current?.focus({preventScroll:true});
    };
  },[fallback]);
  return <dialog ref={dialog} className="creative-agent-tx-dialog creative-task-dialog" aria-labelledby={title} onCancel={event=>{
    event.preventDefault();event.stopPropagation();onClose();
  }}>
    <h3 id={title}>确认本地任务授权</h3>
    <p>{review.title}</p>
    <TaskLimits fields={review.fields}/>
    {review.notes?.map(note=><p key={note}>{note}</p>)}
    <div className="creative-agent-actions">
      <button type="button" className="button" ref={cancel} onClick={onClose}>取消授权</button>
      <button type="button" className="button" onClick={onConfirm}>确认并启动本地任务</button>
    </div>
  </dialog>;
}

export function TaskReadback({task}:{task:TaskReadbackView}){
  return <section className="creative-task" aria-label="宿主任务读回">
    <p role="status">{task.status}</p>
    <p>原任务号 {task.id}</p>
    <TaskLimits fields={task.fields}/>
    {task.notes?.map(note=><p key={note}>{note}</p>)}
    {task.shots.length>0&&<details>
      <summary>查看逐镜状态（{task.shots.length} 镜）</summary>
      <ol className="creative-task-shots" aria-label="逐镜状态">{task.shots.map(shot=><li key={shot.jobId}>
        <details>
          <summary>{shot.id} · {shot.label}</summary>
          <TaskLimits fields={shot.fields}/>
          {!!shot.evidence?.length&&<ul className="creative-task-evidence">{shot.evidence.map(note=><li key={note}>{note}</li>)}</ul>}
          {shot.actions}
        </details>
      </li>)}</ol>
    </details>}
  </section>;
}
