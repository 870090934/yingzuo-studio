import {useEffect,useState} from 'react';
import type {Job} from '../shared/types';
import {ACTIVE_STATUSES} from '../shared/domain';
import {jobProgress} from '../shared/progress';

function elapsedLabel(milliseconds:number){const seconds=Math.floor(milliseconds/1000);return seconds<60?`${seconds}秒`:`${Math.floor(seconds/60)}分${seconds%60}秒`;}

export function JobProgress({job}:{job:Job}){
 const [now,setNow]=useState(()=>Date.now());const active=ACTIVE_STATUSES.has(job.status);
 useEffect(()=>{setNow(Date.now());if(!active)return;const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[active,job.id]);
 const progress=jobProgress(job,now);
 const stopped=job.status==='failed'?'已停止':job.status==='cancelled'?'已取消':job.status==='interrupted'?'待核对':'';
 return <div className={`job-progress ${job.status}`}><div className="job-progress-summary"><strong>{progress.label}</strong>{progress.elapsedMs>0&&<span title="任务累计耗时">{elapsedLabel(progress.elapsedMs)}</span>}</div><div className="job-progress-track" role="progressbar" aria-label={`第 ${job.index+1} 张任务进度`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.value} aria-valuetext={`${progress.label} · ${stopped||progress.phase}`}><span style={{width:`${progress.value}%`}}/></div><div className="job-progress-phase">{progress.phase}{stopped&&<span> · {stopped}</span>}</div></div>;
}
