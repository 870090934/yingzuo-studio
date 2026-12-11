import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {ACTIVE_STATUSES} from '../../shared/domain';
import type {AssetMeta,Creation,Job,WorkbenchDraft} from '../../shared/types';
import {AssetImage,Icon,ImageButton} from '../common';
import {useImagePreview} from '../ImagePreview';
import {dateLabel} from '../api';
import {HistoryMedia} from '../HistoryMedia';
import {historyIdentity,type HistoryMediaSlot} from '../../shared/history-media';
import {FrozenPlanReview} from '../FrozenPlanReview';
import {jobStatusNames} from '../jobDetails';
import {compareQueueJobs} from '../../shared/queue';
import {jobProgress} from '../../shared/progress';
import {EVOLINK_MODELS} from '../../shared/evolink';
import {providerName} from '../ProviderSwitch';
import {ExperienceTabs} from './ExperienceTabs';
import {SeriesFinalPanel} from './SeriesFinalPanel';

type WorksTab='recent'|'tasks'|'batch'|'compare';
type ViewMode='single'|'pair'|'grid';
type Comparison={id:string;role:string;slot:HistoryMediaSlot};

export function ExperienceWorks({
  expanded,assets,gallery,creations,jobs,draft,favorites,onFavorites,onOpenAsset,onOpenAssets,onOpenJob,onOpenQueue,onAttention,onReviewOwner,onModify,onContinue,queue,
  formalSelection=false,
}:{
  expanded:boolean;
  assets:AssetMeta[];
  gallery:AssetMeta[];
  creations:Creation[];
  jobs:Job[];
  draft:WorkbenchDraft;
  favorites:boolean;
  onFavorites:()=>void;
  onOpenAsset:(id:string)=>void;
  onOpenAssets:()=>void;
  onOpenJob:(id:string)=>void;
  onOpenQueue:()=>void;
  onAttention?:()=>void;
  onReviewOwner:(id:string)=>void;
  onModify?:(creation:Creation)=>void;
  onContinue?:(creation:Creation)=>void;
  queue:ReactNode;
  formalSelection?:boolean;
}) {
  const [tab,setTab]=useState<WorksTab>('recent');
  const [selectedId,setSelectedId]=useState<string>();
  const [showGallery,setShowGallery]=useState(true);
  const [showRecord,setShowRecord]=useState(true);
  const [query,setQuery]=useState('');
  const [fit,setFit]=useState<'fit'|'native'>('fit');
  const comparison=tab==='compare';
  const term=query.trim().toLocaleLowerCase();
  const browse=gallery.filter(asset=>asset.deletedAt===undefined&&(!expanded||!term||
   [asset.name,...asset.tags].some(text=>text.toLocaleLowerCase().includes(term))));
  const selected=browse.find(asset=>asset.id===selectedId)??browse[0];
  const creation=selected&&creations.find(item=>item.assetId===selected.id&&item.id===selected.creationId);
  const selectedJob=creation&&jobs.find(item=>item.id===creation.jobId&&item.resultIds.includes(creation.assetId));
  const batches=useMemo(()=>{
    const byCreation=new Map(creations.map(creation=>[creation.id,creation]));
    const byJob=new Map(jobs.map(job=>[job.id,job]));
    const groups=new Map<string,{job:Job;results:AssetMeta[]}>();
    for(const asset of gallery){
      const creation=asset.creationId?byCreation.get(asset.creationId):undefined;
      if(creation?.assetId!==asset.id||asset.deletedAt!==undefined)continue;
      const job=byJob.get(creation.jobId);
      if(!job?.groupId||!job.resultIds.includes(asset.id))continue;
      const group=groups.get(job.groupId);
      if(group)group.results.push(asset);
      else groups.set(job.groupId,{job,results:[asset]});
    }
    return [...groups.values()];
  },[creations,gallery,jobs]);
  const active=jobs.filter(job=>ACTIVE_STATUSES.has(job.status)).length;
  const pending=jobs.filter(job=>job.status==='interrupted').length;
  const inspect=selected&&(expanded||comparison)&&<WorkInspector key={selected.id} selected={selected} assets={assets} creations={creations}
   jobs={jobs} draft={draft} onReviewOwner={onReviewOwner} showRecord={showRecord} onOpenAsset={onOpenAsset} onOpenJob={onOpenJob}
   formalSelection={formalSelection} compare={comparison} onModify={onModify} onContinue={onContinue}/>;
  const strip=<WorkStrip gallery={browse} selected={selected?.id} onSelect={setSelectedId} onOpenAssets={onOpenAssets}/>;
  const recent=expanded?<div className="g1-works-expanded" data-gallery={showGallery}>
    {showGallery&&<aside className="g1-work-navigation" aria-label="作品及任务导航">
     <h3>作品及任务导航</h3>
     <button type="button" aria-pressed={!favorites} onClick={()=>{if(favorites)onFavorites();}}>全部作品</button>
     <button type="button" aria-pressed={favorites} onClick={()=>{if(!favorites)onFavorites();}}>收藏作品</button>
     <button type="button" onClick={()=>setTab('tasks')}>任务队列{active>0?`（${active}）`:''}</button>
     <input type="search" aria-label="搜索作品" placeholder="搜索作品" value={query} onChange={event=>setQuery(event.target.value)}/>
    </aside>}
    <div className="g1-works-expanded-main">
     <div className="yz-x-view-tools g1-expanded-work-tools" role="group" aria-label="作品区域">
      <button type="button" aria-pressed={showGallery} onClick={()=>setShowGallery(value=>!value)}>作品列表</button>
      <button type="button" aria-pressed={showRecord} onClick={()=>setShowRecord(value=>!value)}>冻结记录</button>
     </div>
     {inspect??<p className="g1-reference-empty" role="status">没有可检视的作品。</p>}
     {strip}
    </div>
  </div>:<>
    {comparison?inspect??<p className="g1-reference-empty" role="status">没有可对比的作品。</p>:
     <CompactWork asset={selected} job={selectedJob} fit={fit} onFit={setFit} onOpen={onOpenAsset}/>}
    {strip}
    {!comparison&&<WorkTaskPreview jobs={jobs} onOpen={onOpenJob} onQueue={onOpenQueue}
      onAttention={()=>{setTab('tasks');onAttention?.();}}/>}
  </>;
  return <div className="yz-x-works g1-works" data-expanded={expanded?'true':undefined}>
    <ExperienceTabs<WorksTab> label="作品与任务" value={tab} onChange={setTab} tabs={[
      {id:'recent',label:'作品',content:tab==='recent'?recent:null},
      {id:'tasks',label:'任务',content:<>
        <p className="yz-x-task-count">进行中 {active} · 待核对 {pending}</p>
        {queue}
      </>},
      {id:'batch',label:'批量',content:tab==='batch'?<section className="g1-work-batches" aria-label="按原任务批次">
        {batches.length?batches.map(({job,results})=><details key={job.groupId} className="g1-reference-group">
          <summary>{dateLabel(job.createdAt)} · {results.length} 张作品</summary>
          <div className="g1-work-batch-items">{results.map(asset=><button type="button" key={asset.id}
           className="image-button" onClick={()=>onOpenAsset(asset.id)} aria-label={'查看批次作品 '+asset.name}>
           <AssetImage id={asset.id} alt={asset.name}/><span>{asset.name}</span>
          </button>)}</div>
          <button type="button" className="text-button" onClick={()=>onOpenJob(job.id)}>查看原任务</button>
        </details>):<p className="muted">当前没有带原任务批次的作品。</p>}
        <button type="button" className="text-button" onClick={onOpenAssets}>在资产库管理</button>
      </section>:null},
      {id:'compare',label:'对比',content:comparison?recent:null},
    ]}/>
    {(expanded||tab!=='recent')&&<button type="button" className="g1-work-queue-link" onClick={onOpenQueue}>查看全部任务</button>}
  </div>;
}

function WorkStrip({gallery,selected,onSelect,onOpenAssets}:{
 gallery:readonly AssetMeta[];selected?:string;onSelect(id:string):void;onOpenAssets():void;
}){
 const [limit,setLimit]=useState(12);
 return <div className="g1-work-strip" aria-label="最近作品缩略图">
  {gallery.slice(0,limit).map(asset=><ImageButton className="g1-work-thumb" key={asset.id} aria-pressed={asset.id===selected}
   aria-label={'查看作品：'+asset.name} onClick={()=>onSelect(asset.id)}><AssetImage id={asset.id} alt={asset.name}/></ImageButton>)}
  {gallery.length>limit&&<button type="button" className="g1-work-thumb" onClick={()=>setLimit(limit+12)}>更多</button>}
  <button type="button" className="g1-work-thumb g1-work-collection" aria-label="打开完整资产库" onClick={onOpenAssets}>
   <Icon name="plus" size={16}/>{!gallery.length&&'打开资产库'}
  </button>
 </div>;
}

function workModel(job:Job|undefined){
 if(!job?.snapshot.provider)return;
 const snapshot=job.snapshot;
 return snapshot.provider==='evolink'
 ?EVOLINK_MODELS.find(model=>model.id===snapshot.evolink?.model)?.label??snapshot.evolink?.model
 :providerName(snapshot.provider);
}

function CompactWork({asset,job,fit,onFit,onOpen}:{
 asset?:AssetMeta;job?:Job;fit:'fit'|'native';onFit(fit:'fit'|'native'):void;onOpen(id:string):void;
}){
 const openPreview=useImagePreview();
 if(!asset)return <p className="g1-reference-empty">生成的作品会出现在这里。</p>;
 const model=workModel(job),dimensions=asset.width>0&&asset.height>0;
 return <>
  <div className="g1-work-size" role="group" aria-label="作品显示尺寸">
   <button type="button" aria-pressed={fit==='fit'} onClick={()=>onFit('fit')}>适应窗口</button>
   <button type="button" aria-pressed={fit==='native'} disabled={!dimensions} onClick={()=>onFit('native')}>实际尺寸</button>
   <button type="button" aria-label="放大作品" onClick={event=>{
    if(openPreview)openPreview({id:asset.id,alt:asset.name,opener:event.currentTarget});
    else onOpen(asset.id);
   }}><Icon name="external" size={14}/></button>
  </div>
  <div className="g1-compact-stage" data-size={fit}>
   <ImageButton className="g1-primary-photo" aria-label="查看作品详情" onClick={()=>onOpen(asset.id)}
    style={dimensions?(fit==='native'?{inlineSize:asset.width}:{aspectRatio:`${asset.width} / ${asset.height}`}):undefined}>
    <AssetImage id={asset.id} full alt={asset.name}/>
   </ImageButton>
  </div>
  <div className="g1-work-caption">
   <strong>{asset.name}</strong>
   {dimensions&&<span>{asset.width} × {asset.height}</span>}
   {model&&<span>{model}</span>}
  </div>
  {asset.tags.length>0&&<div className="g1-reference-chips">{asset.tags.map(tag=><span key={tag}>{tag}</span>)}</div>}
 </>;
}

function WorkTaskPreview({jobs,onOpen,onQueue,onAttention}:{
 jobs:readonly Job[];onOpen(id:string):void;onQueue():void;onAttention():void;
}){
 const [filter,setFilter]=useState('all');
 const [now,setNow]=useState(Date.now);
 const visible=jobs.filter(job=>!job.hidden);
 const live=visible.some(job=>ACTIVE_STATUSES.has(job.status));
 useEffect(()=>{
  if(!live)return;
  setNow(Date.now());
  const timer=window.setInterval(()=>setNow(Date.now()),1000);
  return ()=>window.clearInterval(timer);
 },[live]);
 const entries=visible.filter(job=>filter==='all'||filter==='active'&&ACTIVE_STATUSES.has(job.status)||job.status===filter)
  .sort(compareQueueJobs).slice(0,4);
 return <section className="g1-work-tasks" aria-label="生成任务">
  <header><h3>生成任务{visible.length>0?`（${visible.length}）`:''}</h3>
   {visible.length>0&&<select aria-label="任务筛选" value={filter} onChange={event=>setFilter(event.target.value)}>
    <option value="all">全部</option><option value="active">进行中</option><option value="done">已完成</option><option value="interrupted">待核对</option>
   </select>}
  </header>
  {entries.length>0?<div className="g1-job-rows">{entries.map(job=>{
   const progress=ACTIVE_STATUSES.has(job.status)&&jobProgress(job,now);
   return <button type="button" key={job.id} className="g1-job-row" data-status={job.status}
    onClick={()=>onOpen(job.id)}>
    <span className="g1-job-line">
     <Icon name={job.status==='done'?'check':'queue'} size={14}/>
     <span>{job.snapshot.storyboard?.shot.purpose||job.stage||jobStatusNames[job.status]}</span>
     <small>{jobStatusNames[job.status]}</small>
     <small>{progress?progress.label:job.resultIds.length>0?`${job.resultIds.length} 张`:''} ›</small>
    </span>
    {progress&&<progress aria-label="任务估算进度" max={100} value={progress.value} aria-valuetext={progress.label}/>}
   </button>;
  })}</div>:<p className="muted">{visible.length?'没有匹配的任务。':'暂无任务。'}</p>}
  {visible.some(job=>job.status==='failed'||job.status==='interrupted')&&<button type="button" className="text-button" onClick={onAttention}>查看需处理任务</button>}
  <button type="button" className="g1-work-queue-link" onClick={onQueue}>查看全部任务</button>
 </section>;
}

function WorkInspector({selected,assets,creations,jobs,draft,onOpenAsset,onOpenJob,onReviewOwner,showRecord,formalSelection,compare,onModify,onContinue}:{
  selected:AssetMeta;
  assets:AssetMeta[];
  creations:Creation[];
  jobs:Job[];
  draft:WorkbenchDraft;
  onOpenAsset:(id:string)=>void;
  onOpenJob:(id:string)=>void;
  showRecord:boolean;
  onReviewOwner:(id:string)=>void;
  formalSelection:boolean;
  compare:boolean;
  onModify?:(creation:Creation)=>void;
  onContinue?:(creation:Creation)=>void;
}) {
  const [view,setView]=useState<{tab:boolean;mode:ViewMode}>({tab:compare,mode:compare?'pair':'single'});
  const mode=view.tab===compare?view.mode:compare?'pair':'single';
  const setMode=(mode:ViewMode)=>setView({tab:compare,mode});
  const [target,setTarget]=useState('');
  const [zoom,setZoom]=useState<number|'native'>(100);
  const creation=creations.find(item=>item.assetId===selected.id&&(!selected.creationId||item.id===selected.creationId));
  const job=creation?jobs.find(item=>item.id===creation.jobId):undefined;
  const references:Comparison[]=creation?.actualReferenceIds?.map((_,index)=>({
    id:'reference-'+index,role:'归档参考 '+(index+1),slot:{kind:'archived',index},
  }))??[];
  const modifications:Comparison[]=Array.isArray(creation?.snapshot?.modificationReferences)
    ?creation.snapshot.modificationReferences.map((_,index)=>({
      id:'modification-'+index,role:'修改参考 '+(index+1),slot:{kind:'modification',index},
    })):[];
  const comparisons:Comparison[]=[
    ...(creation?.parentId?[{id:'parent',role:'父作品',slot:{kind:'parent'} as const}]:[]),
    ...references,...modifications,
  ];
  const pair=comparisons.find(item=>item.id===target)??comparisons[0];
  return <div className="yz-x-work-inspection" data-record={showRecord}>
    <div className="yz-x-work-canvas">
      <header className="yz-x-inspector-heading">
        <h3>{selected.name}</h3>
        <span className="muted">{selected.width>0&&selected.height>0?`${selected.width} × ${selected.height}`:'尺寸未记录'}</span>
        <button type="button" onClick={()=>onOpenAsset(selected.id)}>查看作品详情</button>
        {onContinue&&creation?.snapshot&&!creation.snapshot.preparation&&
         <button type="button" onClick={()=>onContinue(creation)}>继续创作</button>}
        {onModify&&creation?.snapshot&&!creation.snapshot.preparation&&
         <button type="button" onClick={()=>onModify(creation)}>修改这张</button>}
      </header>
      <div className="yz-x-view-tools" role="group" aria-label="作品检视">
        <button type="button" aria-pressed={mode==='single'} onClick={()=>setMode('single')}>单图</button>
        <button type="button" aria-pressed={mode==='pair'} disabled={!comparisons.length} onClick={()=>setMode('pair')}>双图</button>
        <button type="button" aria-pressed={mode==='grid'} disabled={!comparisons.length} onClick={()=>setMode('grid')}>网格</button>
        {mode==='single'&&<label>缩放 <select value={zoom} onChange={event=>setZoom(event.target.value==='native'?'native':Number(event.target.value))}>
          <option value={100}>适应区域</option><option value="native">实际尺寸</option><option value={150}>150%</option><option value={200}>200%</option>
        </select></label>}
        {mode==='pair'&&pair&&<label>对照来源 <select value={pair.id} onChange={event=>setTarget(event.target.value)}>
          {comparisons.map(item=><option key={item.id} value={item.id}>{item.role}</option>)}
        </select></label>}
      </div>
      <div className="yz-x-work-images" data-view={mode}>
        <figure>
          <div className="yz-x-work-image-scroll" data-fit={mode==='single'&&zoom===100||undefined}><div style={{inlineSize:mode==='single'?(zoom==='native'?selected.width:zoom+'%'):undefined}}>
            {creation?<HistoryMedia creationId={creation.id} workAssetId={selected.id} slot={{kind:"work"}} role="当前作品"/>:
              <AssetImage id={selected.id} full alt={selected.name}/>}
          </div></div>
          <figcaption>当前作品</figcaption>
        </figure>
        {(mode==='grid'?comparisons:mode==='pair'&&pair?[pair]:[]).map(item=><figure key={item.id}>
          {creation&&<HistoryMedia creationId={creation.id} workAssetId={selected.id} slot={item.slot} role={item.role} thumbnail={mode==='grid'}/>}
          <figcaption>{item.role}</figcaption>
        </figure>)}
      </div>
    </div>
    <aside hidden={!showRecord} className="yz-x-inspector" aria-label="作品冻结记录">
      <h4>作品冻结记录</h4>
      {creation?<dl>
        <dt>画幅</dt><dd>{creation.snapshot?.ratio??'未知'}</dd>
        <dt>生图配方</dt><dd>{creation.snapshot?.generationRecipe
          ?creation.snapshot.generationRecipe.name+' · v'+creation.snapshot.generationRecipe.version:'未记录所存配方'}</dd>
        <dt>作品归档参考</dt><dd>{creation.actualReferenceIds?references.length+' 张':'未知'}</dd>
        <dt>人物</dt><dd>{historyIdentity(creation.snapshot).label}</dd>
        <dt>通道逐图送达</dt><dd>未知</dd>
      </dl>:<p>没有可用的创作记录。</p>}
      {!comparisons.length&&<p>该记录没有可对照的父作品或参考图。</p>}
      {job&&<button type="button" onClick={()=>onOpenJob(job.id)}>查看原任务 · {jobStatusNames[job.status]}</button>}
      {formalSelection&&creation?.snapshot.storyboard&&<SeriesFinalPanel creation={creation} assets={assets}/>}
      {creation&&<FrozenPlanReview creation={creation} draft={draft} assets={assets} onReviewOwner={onReviewOwner}/>}
    </aside>
  </div>;
}
