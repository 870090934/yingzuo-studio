import {useState,type ReactNode} from 'react';
import {ACTIVE_STATUSES} from '../../shared/domain';
import type {AssetMeta,Creation,Job,WorkbenchDraft} from '../../shared/types';
import {AssetImage} from '../common';
import {HistoryMedia} from '../HistoryMedia';
import {historyIdentity,type HistoryMediaSlot} from '../../shared/history-media';
import {FrozenPlanReview} from '../FrozenPlanReview';
import {jobStatusNames} from '../jobDetails';
import {RecentWorks,TaskSummary} from '../StudioRail';
import {ExperienceTabs} from './ExperienceTabs';
import {SeriesFinalPanel} from './SeriesFinalPanel';

type WorksTab='recent'|'tasks';
type ViewMode='single'|'pair'|'grid';
type Comparison={id:string;role:string;slot:HistoryMediaSlot};

export function ExperienceWorks({
  expanded,assets,gallery,creations,jobs,draft,favorites,onFavorites,onOpenAsset,onOpenAssets,onOpenJob,onOpenQueue,onAttention,onReviewOwner,queue,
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
  queue:ReactNode;
  formalSelection?:boolean;
}) {
  const [tab,setTab]=useState<WorksTab>('recent');
  const [selectedId,setSelectedId]=useState<string>();
  const [showGallery,setShowGallery]=useState(true);
  const [showRecord,setShowRecord]=useState(true);
  const selected=assets.find(asset=>asset.id===selectedId&&!asset.deletedAt);
  const active=jobs.filter(job=>ACTIVE_STATUSES.has(job.status)).length;
  const pending=jobs.filter(job=>job.status==='interrupted').length;
  const recent=<>
    {expanded&&<div className="yz-x-view-tools" role="group" aria-label="作品区域">
      <button type="button" aria-pressed={showGallery} onClick={()=>setShowGallery(value=>!value)}>作品列表</button>
      <button type="button" aria-pressed={showRecord} onClick={()=>setShowRecord(value=>!value)}>冻结记录</button>
    </div>}
    <div className={expanded?'yz-x-works-expanded':undefined} data-gallery={showGallery}>
      <div hidden={expanded&&!showGallery}>
        <RecentWorks assets={gallery} favorites={favorites} onFavorites={onFavorites}
          onAssets={onOpenAssets} onOpen={id=>expanded?setSelectedId(id):onOpenAsset(id)}/>
      </div>
      {expanded&&<div className="yz-x-works-selection">
        {selected?<WorkInspector key={selected.id} selected={selected} assets={assets} creations={creations}
          jobs={jobs} draft={draft} onReviewOwner={onReviewOwner} showRecord={showRecord} onOpenAsset={onOpenAsset} onOpenJob={onOpenJob}
          formalSelection={formalSelection}/>
          :<p role="status">{selectedId?'所选图片已不可用。':'从最近创作选择一张图片查看。'}</p>}
      </div>}
    </div>
  </>;
  return <div className="yz-x-works">
    <TaskSummary jobs={jobs} expanded={tab==='tasks'} onToggle={()=>setTab(tab==='tasks'?'recent':'tasks')}
      onAttention={()=>{setTab('tasks');onAttention?.();}}/>
    <ExperienceTabs<WorksTab> label="作品与任务" value={tab} onChange={setTab} tabs={[
      {id:'recent',label:'最近作品',content:recent},
      {id:'tasks',label:'任务',content:<>
        <p className="yz-x-task-count">进行中 {active} · 待核对 {pending}</p>
        {queue}
      </>},
    ]}/>
    <button type="button" onClick={onOpenQueue}>查看全部任务</button>
  </div>;
}

function WorkInspector({selected,assets,creations,jobs,draft,onOpenAsset,onOpenJob,onReviewOwner,showRecord,formalSelection}:{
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
}) {
  const [mode,setMode]=useState<ViewMode>('single');
  const [target,setTarget]=useState('');
  const [zoom,setZoom]=useState(100);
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
        <button type="button" onClick={()=>onOpenAsset(selected.id)}>查看作品详情</button>
      </header>
      <div className="yz-x-view-tools" role="group" aria-label="作品检视">
        <button type="button" aria-pressed={mode==='single'} onClick={()=>setMode('single')}>单图</button>
        <button type="button" aria-pressed={mode==='pair'} disabled={!comparisons.length} onClick={()=>setMode('pair')}>双图</button>
        <button type="button" aria-pressed={mode==='grid'} disabled={!comparisons.length} onClick={()=>setMode('grid')}>网格</button>
        {mode==='single'&&<label>缩放 <select value={zoom} onChange={event=>setZoom(Number(event.target.value))}>
          <option value={100}>适应区域</option><option value={150}>150%</option><option value={200}>200%</option>
        </select></label>}
        {mode==='pair'&&pair&&<label>对照来源 <select value={pair.id} onChange={event=>setTarget(event.target.value)}>
          {comparisons.map(item=><option key={item.id} value={item.id}>{item.role}</option>)}
        </select></label>}
      </div>
      <div className="yz-x-work-images" data-view={mode}>
        <figure>
          <div className="yz-x-work-image-scroll"><div style={{inlineSize:mode==='single'?zoom+'%':undefined}}>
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
