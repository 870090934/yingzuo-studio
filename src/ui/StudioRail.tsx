import {useEffect,useState} from 'react';
import type {AssetMeta,Job} from '../shared/types';
import {ACTIVE_STATUSES} from '../shared/domain';
import {jobProgress} from '../shared/progress';
import {compareQueueJobs} from '../shared/queue';
import {EVOLINK_MODELS} from '../shared/evolink';
import {AssetImage,Icon,ImageButton} from './common';
import {providerName} from './ProviderSwitch';
import {jobStatusNames} from './jobDetails';

function elapsed(start:number,now:number){
 const seconds=Math.max(0,Math.floor((now-start)/1000));
 return seconds<60?`${seconds}秒`:`${Math.floor(seconds/60)}分${seconds%60}秒`;
}
export function TaskSummary({jobs,expanded,onToggle,onAttention}:{jobs:Job[];expanded:boolean;onToggle:()=>void;onAttention:()=>void}){
 const active=jobs.filter(job=>ACTIVE_STATUSES.has(job.status)).sort(compareQueueJobs);
 const current=active.find(job=>job.status!=='queued'&&!job.waitingForService)??active[0];
 const attention=jobs.filter(job=>!job.hidden&&(job.status==='failed'||job.status==='interrupted')).length;
 const [now,setNow]=useState(Date.now);
 const currentId=current?.id;
 useEffect(()=>{
  if(!currentId)return;
  setNow(Date.now());
  const timer=window.setInterval(()=>setNow(Date.now()),1000);
  return ()=>window.clearInterval(timer);
 },[currentId]);
 const progress=current?jobProgress(current,now):undefined;
 const snapshot=current?.snapshot;
 const model=snapshot?.provider==='evolink'?(current?.kind==='reverse'?(snapshot.reverseModel?'Gemini 4 Neon':'Codex'):EVOLINK_MODELS.find(m=>m.id===snapshot.evolink?.model)?.label??'EvoLink API'):providerName(snapshot?.provider);
 return <div className="studio-task-summary">
  <button className="studio-task-toggle" aria-label="展开或收起任务队列" aria-expanded={expanded} onClick={onToggle}>
   <span className="studio-task-line"><strong><i className={current?'running':''}/>任务状态</strong><span>{active.length?`进行中 ${active.length}`:'空闲'} <Icon name="chevron" size={12}/></span></span>
   {current&&<span className="studio-task-sub"><span title={current.stage}>{current.stage||jobStatusNames[current.status]} · {model}</span><span title="本次任务耗时">{elapsed(current.startedAt??current.queuedAt??current.createdAt,now)}</span></span>}
  </button>
  {(progress||attention>0)&&<div className="studio-task-footer">
   {progress&&<div className="studio-task-progress">
    <progress aria-label="当前任务进度" aria-valuetext={progress.label} value={progress.value} max={100}/>
    <span>{progress.label}</span>
   </div>}
   {attention>0&&<button className="studio-task-attention" onClick={onAttention}>需处理 {attention}</button>}
  </div>}
 </div>;
}

export function RecentWorks({assets,favorites,onFavorites,onOpen,onAssets}:{assets:AssetMeta[];favorites:boolean;onFavorites:()=>void;onOpen:(id:string)=>void;onAssets:()=>void}){
 // Mount two thumbnail pages initially. The second provides scrollable content even when the first nine fill the viewport exactly.
 const [limit,setLimit]=useState(19);
 const recent=assets.slice(0,limit);
 const photo=(asset:AssetMeta)=><ImageButton key={asset.id} className="gallery-image rail-photo" aria-label={`查看作品：${asset.name}`} title={asset.name} onClick={()=>onOpen(asset.id)}><AssetImage id={asset.id} alt={asset.name}/></ImageButton>;
 return <section className="studio-recent"><div className="studio-recent-heading"><h2>{favorites?'我的收藏':'最近创作'}</h2><div className="actions">
  <button className={`icon-button ${favorites?'is-favorite':''}`} onClick={onFavorites} aria-label="只看收藏作品" aria-pressed={favorites} title="只看收藏作品"><Icon name="heart" size={16}/></button>
  <button className="icon-button" onClick={onAssets} aria-label="打开完整资产库" title="打开资产库"><Icon name="grid" size={16}/></button>
 </div></div>
 {recent.length?<div className="studio-recent-photos" tabIndex={0} role="region" aria-label={favorites?'收藏作品列表':'最近创作列表'} onScroll={event=>{
  const scroller=event.currentTarget;
  if(limit<assets.length&&scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<=scroller.clientHeight/2)
   setLimit(Math.min(assets.length,limit+18));
 }}>{photo(recent[0])}<div className="studio-recent-grid">{recent.slice(1).map(photo)}</div></div>:<p className="muted">{favorites?'还没有收藏作品':'生成的作品会出现在这里。'}</p>}
 </section>;
}
