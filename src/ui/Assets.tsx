import {FrozenPlanReview} from './FrozenPlanReview';
import {HistoryMedia} from './HistoryMedia';
import {historyIdentity} from '../shared/history-media';
import {canOpenLocalAssetWorkbench} from './localAssetWorkbench';
import {isSeriesSource} from './SeriesFromAsset';
import {ArtStyleRecord} from './ArtStyleRecord';
import {StoryboardRecord} from './Storyboard';
import {StoryboardCandidates} from './StoryboardCandidates';
import {LookFreezeDetails} from './portrait-look/LookFreezeDetails';
import {CategoryAssetTrace} from './category-reverse/CategoryTraceView';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {AppState,AssetMeta,Creation} from '../shared/types';
import {AssetImage,ImageButton,Empty,Field,Icon,ImagePicker,splitList} from './common';
import {dateLabel,downloadAsset,rpc,upload} from './api';
import {modeLabel} from './Controls';
import {preparationNames,referenceAssetLibraries} from '../shared/preparation';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {legacyPreserveSelection,normalizePreserveSelection} from '../shared/requirements';
import {preparationReferences,type ImagePreparationKind} from './preparationReferences';
import {imageRatio,useImageMasonry} from './useImageMasonry';

type ColorEntry=(id:string,page:'图片分析'|'摄影调色',extract?:boolean)=>void;
function ColorEntries({id,open,className="actions"}:{id:string;open:ColorEntry;className?:string}){return <div className={className}><button className="button small" onClick={()=>open(id,'图片分析',true)}>提取配色</button><button className="button small" onClick={()=>open(id,'图片分析')}>色彩分析</button><button className="button small" onClick={()=>open(id,'摄影调色')}>摄影调色</button></div>;}
type SharedProps={onColor?:ColorEntry;state:AppState;notify:(text:string,error?:boolean)=>void;onContinue:(creation:Creation,modify?:boolean)=>void;onStartSeries?:(id:string,creation?:Creation)=>void;onReviewOwner?:(owner:string)=>void;onRelations?:(assetId:string)=>void;onUseSource:(id:string)=>void;onUseReference:(id:string,kind:ImagePreparationKind)=>Promise<void>};
const kindNames:Record<AssetMeta['kind'],string>={source:'素材',result:'作品',portrait:'人物三视图'};
export function AssetDetail({onColor,state,assetId,notify,onContinue,onStartSeries,onReviewOwner,onRelations,onUseSource,onUseReference,onSelect,onExpand}:{assetId:string;onSelect:(id:string)=>void;onExpand?:()=>void}&SharedProps){
 const asset=state.assets.find(a=>a.id===assetId);const archived=asset&&state.creations.find(c=>c.id===asset.creationId&&c.assetId===asset.id);const creation=archived?.snapshot?archived:undefined;const [busy,setBusy]=useState(false);const [editing,setEditing]=useState(false);const [collection,setCollection]=useState(asset?.collection||'');const [tags,setTags]=useState((asset?.tags||[]).join('，'));
 async function perform(fn:()=>Promise<unknown>,message?:string){setBusy(true);try{await fn();if(message)notify?.(message);}catch(e){notify?.((e as Error).message,true);}finally{setBusy(false);}}
 if(!asset)return <Empty title="这张图片已不在资料库中">关闭预览，选择另一张图片。</Empty>;
 const classified=isClassifiedAsset(asset);
 const exactHistory=canOpenLocalAssetWorkbench();
 const identity=creation&&historyIdentity(creation.snapshot);
 const parent=state.creations.find(c=>c.id===creation?.parentId);const children=creation?state.creations.filter(c=>c.parentId===creation.id):[];
 const reference=preparationReferences(state).find(item=>item.asset.id===asset.id);const referenceLabel=reference?.kind==='sketch'?'用作线稿参考':reference?.kind==='white'?'用作白模参考':'用作拆解参考';
 const preserve=creation?normalizePreserveSelection(creation.snapshot.preserveFrom??legacyPreserveSelection(creation.snapshot.preserve)):undefined;const effectivePrompt=creation?.effectivePrompt??creation?.prompt??'';
 const detailTools=!asset.deletedAt&&(onRelations||onColor&&!classified)&&
  <div className="asset-detail-tools" role="group" aria-label="关联素材和色彩工具">
   {onRelations&&<button className="button small" type="button" onClick={()=>onRelations(asset.id)}><Icon name="layers" size={15}/>关联素材</button>}
   {onColor&&!classified&&<ColorEntries id={asset.id} open={onColor} className="asset-detail-colors"/>}
  </div>;
 const referenceRole=(id:string)=>{const labels:string[]=[];const inputs=creation?.snapshot.inputs;
 if(inputs?.source&&inputs.extraSourceIds?.includes(id))labels.push('附加样片');
 if(inputs?.decompose&&inputs.extraDecomposeIds?.includes(id))labels.push('拆解');
 if(inputs?.white&&inputs.extraWhiteIds?.includes(id))labels.push('白模');
 if(creation?.snapshot.operation!=='edit')for(const card of creation?.snapshot.additionalIdentities??[]){if(card.referenceIds.includes(id))labels.push('人物 · '+card.name);}
 if(id===creation?.snapshot.inputs?.decomposeId&&creation.snapshot.inputs.decompose)labels.push('拆解');if(id===creation?.snapshot.inputs?.whiteId&&creation.snapshot.inputs.white)labels.push('白模');if(id===creation?.snapshot.inputs?.sketchId&&creation.snapshot.inputs.sketch)labels.push('线稿');if(id===creation?.snapshot.inputs?.depthId&&creation.snapshot.inputs.depth)labels.push('深度图');if(id===creation?.snapshot.sourceId&&(creation.snapshot.preparation||creation.snapshot.inputs?.source||!creation.snapshot.inputs&&creation.snapshot.mode==='reference'))labels.push(creation.snapshot.operation==='edit'?'底图':'画面');if(creation?.snapshot.operation!=='edit'&&creation?.snapshot.identity?.referenceIds.includes(id))labels.push('人物');if(creation?.snapshot.modificationReferences?.some(item=>item.assetId===id))labels.push('修改');return labels.join(' · ')||'参考';};
 return <div className="asset-detail"><div className="detail-image-wrap">{onExpand?<ImageButton className="inline-work-expand" aria-label="查看完整大图" onClick={onExpand}><AssetImage id={asset.id} full className="detail-image" alt={asset.name}/></ImageButton>:<AssetImage id={asset.id} full className="detail-image" alt={asset.name}/>}<div className="image-measure">{asset.width} × {asset.height} <span>·</span> {(asset.size/1024/1024).toFixed(1)} MB</div></div><div className="detail-copy"><div className="detail-title"><div><span className="eyebrow">{creation?.snapshot.preparation?preparationNames[creation.snapshot.preparation.kind]:kindNames[asset.kind]} / {dateLabel(asset.createdAt)}</span><h3>{asset.name}</h3></div><button className={`icon-button favorite ${asset.favorite?'is-favorite':''}`} title={asset.favorite?'取消收藏':'收藏'} disabled={busy} onClick={()=>void perform(()=>rpc('asset.update',{ids:[asset.id],patch:{favorite:!asset.favorite}}))}><Icon name="heart"/></button></div><div className="actions">{reference&&<button className="primary" aria-label={referenceLabel} disabled={busy} onClick={()=>void perform(()=>onUseReference(asset.id,reference.kind))}><Icon name="check"/>{referenceLabel}</button>}{!classified&&<button className="button" disabled={busy} onClick={()=>void perform(()=>downloadAsset(asset.id,asset.name+'.'+(asset.mime.split('/')[1]||'png')))}><Icon name="download"/>下载原图</button>}{!asset.deletedAt&&!classified&&<button className="button" disabled={busy} onClick={()=>onUseSource(asset.id)}>用作样片</button>}
  {onStartSeries&&!asset.deletedAt&&!classified&&!reference&&(creation?!creation.snapshot.preparation:isSeriesSource(asset)&&!archived)
   &&<button type="button" className="button" disabled={busy} onClick={()=>onStartSeries(asset.id,creation)}>用这张图拍一套</button>}
  {!creation&&detailTools}
 </div>
 {creation&&!asset.deletedAt&&<div className="creation-actions asset-detail-action-row"><>{!creation.snapshot.preparation&&<button className="primary" onClick={()=>onContinue(creation)}><Icon name="spark"/>继续创作</button>}</><button className="button" onClick={()=>onContinue(creation,true)}>修改这张</button><button className="text-button" disabled={busy} onClick={()=>void perform(()=>rpc('job.regenerate',{creationId:creation.id}),'已按原作品记录创建新的生成任务')}><Icon name="refresh" size={15}/>再生成</button>{detailTools}</div>}
 <div className="detail-section"><div className="section-heading"><h4>整理这张图片</h4><button className="text-button" onClick={()=>{setCollection(asset.collection);setTags(asset.tags.join('，'));setEditing(v=>!v);}}>{editing?'收起':'编辑'}</button></div>{editing?<><Field label="集合"><input list="detail-collections" value={collection} onChange={e=>setCollection(e.target.value)} placeholder="例如：秋日写真"/><datalist id="detail-collections">{[...new Set(state.assets.map(a=>a.collection).filter(Boolean))].map(c=><option key={c} value={c}/>)}</datalist></Field><Field label="关键词"><input value={tags} onChange={e=>setTags(e.target.value)} placeholder="用逗号分隔"/></Field><button className="button small" disabled={busy} onClick={()=>void perform(async()=>{await rpc('asset.update',{ids:[asset.id],patch:{collection:collection.trim(),tags:splitList(tags)}});setEditing(false);},'图片资料已保存')}>保存资料</button></>:<div className="tags">{asset.collection&&<span className="tag pink">{asset.collection}</span>}{asset.tags.map(t=><span className="tag" key={t}>{t}</span>)}{!asset.collection&&!asset.tags.length&&<span className="muted">添加集合与关键词，让好作品更容易找到。</span>}</div>}</div>
 {creation?<><LookFreezeDetails frozen={creation.snapshot.frozenLook}/><ArtStyleRecord snapshot={creation.snapshot}/><StoryboardRecord snapshot={creation.snapshot} jobId={creation.jobId} groupId={state.jobs.find(j=>j.id===creation.jobId)?.groupId}/><div className="detail-section"><h4>创作记录</h4><dl className="metadata">{creation.snapshot.bodyTemplate&&<><dt>身材模板</dt><dd>{creation.snapshot.bodyTemplate.name} · v{creation.snapshot.bodyTemplate.version}</dd></>}{creation.snapshot.generationRecipe&&<><dt>生图配方</dt><dd>{creation.snapshot.generationRecipe.name} · v{creation.snapshot.generationRecipe.version}</dd></>}<dt>创作操作</dt><dd>{creation.snapshot.preparation?preparationNames[creation.snapshot.preparation.kind]:creation.snapshot.operation==='edit'?'局部修改':creation.parentId?'继续创作':'生成作品'}</dd><dt>实际模式</dt><dd>{creation.snapshot.preparation?'仅加工当前样片':creation.snapshot.inputs?'按勾选参考':modeLabel(creation.snapshot.mode)}</dd><dt>画幅与方式</dt><dd>{creation.snapshot.ratio} · {creation.snapshot.batch==='series'?'拍一套':'多个版本'}</dd><dt>人物</dt><dd>{identity?.label}{identity?.retained&&<small>{identity.count} 张归档选图{identity.versionId?` · 三视图版本 ${identity.versionId.slice(0,8)}`:''}</small>}</dd><dt>反推方案</dt><dd>{creation.snapshot.reverseTemplate?`${creation.snapshot.reverseTemplate.name} · v${creation.snapshot.reverseTemplate.version}`:'未指定'}</dd><dt>继续方案</dt><dd>{creation.snapshot.template?`${creation.snapshot.template.name} · v${creation.snapshot.template.version}`:'未使用模板'}</dd><dt>保留人物卡</dt><dd>{preserve?.identity.join('、')||'无额外指定'}</dd><dt>保留参考图</dt><dd>{preserve?.reference.join('、')||'无额外指定'}{!creation.snapshot.inputs&&creation.snapshot.mode==='prompt'&&<small>来自反推描述，样片原图未传入生图</small>}</dd>{creation.snapshot.modifications&&<><dt>希望修改</dt><dd className="modification-record">{creation.snapshot.modifications}</dd></>}</dl><h4>作品归档参考图 <span className="muted">{creation.actualReferenceIds?.length??'未知'}</span></h4><p className="muted">这里显示作品归档选图。旧记录的逐张送达状态待核实。</p>{creation.actualReferenceIds?.length?<div className="reference-strip">{creation.actualReferenceIds.map((id,index)=>exactHistory?<HistoryMedia key={index} creationId={creation.id} workAssetId={asset.id} slot={{kind:"archived",index}} role={`归档参考 ${index+1}`} thumbnail onOpen={onSelect}/>:state.assets.some(item=>item.id===id&&item.deletedAt===undefined)&&<ImageButton className="image-button" key={index} onClick={()=>onSelect(id)} title={`${referenceRole(id)}参考`}><AssetImage id={id} alt={`${referenceRole(id)}参考`}/><span>{referenceRole(id)}</span></ImageButton>)}</div>:<p className="muted">{creation.actualReferenceIds?'此作品没有归档参考图。':'旧作品缺少归档选图记录。'}</p>}</div>{!!creation.snapshot.modificationReferences?.length&&<div className="detail-section"><h4>修改参考图与用途</h4><div className="modification-record-references">{creation.snapshot.modificationReferences.map((reference,index)=><div key={reference.assetId}>{exactHistory?<HistoryMedia creationId={creation.id} workAssetId={asset.id} slot={{kind:"modification",index}} role={`修改参考图 ${index+1}`} thumbnail onOpen={onSelect}/>:<ImageButton className="image-button" onClick={()=>onSelect(reference.assetId)} title={`查看修改参考图 ${index+1}`}><AssetImage id={reference.assetId} alt={`修改参考图 ${index+1}`}/></ImageButton>}<p><strong>修改参考图 {index+1}</strong><span>{reference.instruction||'旧记录未填写用途'}</span></p></div>)}</div></div>}<div className="detail-section"><div className="section-heading"><h4>{creation.effectivePrompt===undefined?'原归档提示词':'本机记录的有效提示词'}</h4><button className="text-button" onClick={()=>void perform(()=>navigator.clipboard.writeText(effectivePrompt),'提示词已复制')}><Icon name="copy" size={14}/>复制</button></div><pre className="prompt-record">{effectivePrompt}</pre></div>{(parent||children.length>0)&&<div className="detail-section"><h4>创作链</h4>{parent&&(exactHistory?<HistoryMedia creationId={creation.id} workAssetId={asset.id} slot={{kind:"parent"}} role="父作品" thumbnail onOpen={onSelect}/>:<ImageButton className="lineage-link" onClick={()=>onSelect(parent.assetId)}><AssetImage id={parent.assetId}/><span><small>来自这张作品</small>查看父作品</span><Icon name="arrow" size={16}/></ImageButton>)}{children.map(c=><ImageButton className="lineage-link" key={c.id} onClick={()=>onSelect(c.assetId)}><AssetImage id={c.assetId}/><span><small>{dateLabel(c.createdAt)}</small>查看后续创作</span><Icon name="arrow" size={16}/></ImageButton>)}</div>}</>:<div className="detail-section"><h4>图片来源</h4><p className="muted">{asset.pageUrl?'从网页采集':asset.sourceUrl?'网页图片':'本地上传 / 粘贴 / 截图'}</p>{asset.pageUrl&&/^https?:\/\//.test(asset.pageUrl)&&<a className="source-link" href={asset.pageUrl} target="_blank" rel="noreferrer">{asset.pageUrl}<Icon name="external" size={14}/></a>}</div>}
 {archived&&!asset.deletedAt&&<FrozenPlanReview key={archived.id} creation={archived} draft={state.draft} assets={state.assets} onReviewOwner={onReviewOwner}/>}
 {creation&&!asset.deletedAt&&<StoryboardCandidates state={state} creation={creation} onOpen={onSelect}/>}
 {(classified||reference?.kind==='white'||reference?.kind==='sketch')&&
  <div className="detail-section"><CategoryAssetTrace key={asset.id} assetId={asset.id} hasRecord={classified}/></div>}
 {asset.deletedAt&&<div className="notice"><Icon name="trash"/><span>此图片在回收站中</span><button className="text-button" onClick={()=>void perform(()=>rpc('asset.update',{ids:[asset.id],patch:{deletedAt:null}}),'图片已恢复')}>恢复</button></div>}
 </div></div>;
}

export interface AssetSurfaceContext {
 readonly scope?:string;
 getScrollHost():HTMLElement|null;
}
type BrowseAssets=SharedProps&{selectionMode?:boolean;view?:string;onView:(id?:string)=>void;pick?:never;activeId?:never};
type PickAsset={state:AppState;pick:(id:string)=>void;activeId?:string};
export type AssetsProps=(BrowseAssets|PickAsset)&{surface?:AssetSurfaceContext;currentReferenceIds?:readonly string[]};
function assetScrollHost(element:HTMLElement,surface?:AssetSurfaceContext){
 const modal=element.closest<HTMLElement>('.modal-body');
 const host=surface?.getScrollHost();
 return host?.contains(element)&&(!modal||modal.contains(host))?host:modal;
}
function LibraryPreview({asset,surface}:{asset:AssetMeta;surface?:AssetSurfaceContext}){
 const anchor=useRef<HTMLSpanElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{
  const element=anchor.current;
  if(!element||visible)return;
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
  },{root:assetScrollHost(element,surface),rootMargin:'220px'});
  observer.observe(element);
  return ()=>observer.disconnect();
 },[surface,visible]);
 return <span ref={anchor} className="image-button">{visible&&<AssetImage id={asset.id} alt={asset.name}/>}</span>;
}
const assetFacets={
 all:'全部资料', works:'作品', series:'系列', references:'参考', imports:'本地导入',
 web:'网页采集', favorites:'收藏', current:'当前稿引用', trash:'回收站'
} as const;
type AssetFacet=keyof typeof assetFacets;
type AssetLayout='grid'|'flow'|'list';
type AssetFilters={sort:string;query:string;kind:string;origin:string;character:string;collection:string;layout:AssetLayout;limit:number};
const assetPageSize=36;
const initialFilters:AssetFilters={
 sort:'最新',query:'',kind:'all',origin:'all',character:'all',collection:'all',layout:'grid',limit:assetPageSize
};
const localSource=(asset:AssetMeta)=>asset.kind==='source'&&!asset.sourceUrl&&!asset.pageUrl;
function matchesFacet(facet:AssetFacet,asset:AssetMeta,creation:Creation|undefined,
 preparation:ImagePreparationKind|undefined,currentReferences:ReadonlySet<string>){
 switch(facet){
  case 'works':return !!creation&&!creation.snapshot.preparation;
  case 'series':return !!creation&&!creation.snapshot.preparation&&
   (creation.snapshot.batch==='series'||!!creation.snapshot.storyboard);
  case 'references':return asset.kind==='portrait'||!!preparation||
   isClassifiedAsset(asset);
  case 'imports':return localSource(asset);
  case 'web':return !!(asset.sourceUrl||asset.pageUrl);
  case 'favorites':return asset.favorite;
  case 'current':return currentReferences.has(asset.id);
  default:return true;
 }
}

export function Assets(props:AssetsProps){
 const {state,surface}=props;
 const browse='onView' in props?props:undefined;
 const {view,onView,onColor,selectionMode,notify}=browse??{};
 const workspace=!!browse&&surface?.scope==='assets'&&!selectionMode;
 const [facet,setFacet]=useState<AssetFacet>('all');
 const [filters,setFilters]=useState<Partial<Record<AssetFacet,AssetFilters>>>({});
 const [favorites,setFavorites]=useState(false);
 const [legacyTrash,setTrash]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 const [dropActive,setDropActive]=useState(false);
 const importing=useRef(false);
 const [assignCollection,setAssignCollection]=useState('');
 const filterKey=workspace?facet:'all';
 const {sort,query,kind,origin,character,collection,layout,limit}=filters[filterKey]??initialFilters;
 const masonry=useImageMasonry(!workspace||layout==='grid');
 const trash=workspace?facet==='trash':legacyTrash;
 const updateFilters=(patch:Partial<AssetFilters>)=>setFilters(values=>({
  ...values,[filterKey]:{...values[filterKey]??initialFilters,...patch}
 }));
 const setFilter=(key:'sort'|'query'|'kind'|'origin'|'character'|'collection',value:string)=>
  updateFilters({[key]:value,limit:assetPageSize});
 const library=useRef<HTMLDivElement>(null);
 const search=useRef<HTMLInputElement>(null);
 const back=useRef<HTMLButtonElement>(null);
 const position=useRef<{id:string;scrollTop:number;offset:number}|undefined>(undefined);
 const facetScroll=useRef<Partial<Record<AssetFacet,number>>>({});
 function chooseFacet(next:AssetFacet){
  if(next===facet)return;
  const grid=library.current;
  const body=grid&&assetScrollHost(grid,surface);
  if(body)facetScroll.current[facet]=body.scrollTop;
  position.current=undefined;
  setFacet(next);
  setSelected([]);
  onView?.();
 }
 useLayoutEffect(()=>{
  if(!workspace||!library.current)return;
  const body=assetScrollHost(library.current,surface);
  if(body)body.scrollTop=facetScroll.current[facet]??0;
 },[facet,workspace]);
 function openFromList(id:string){
  const grid=library.current;
  const body=grid&&assetScrollHost(grid,surface);
  const tile=grid?.querySelector<HTMLElement>(`[data-asset-id="${CSS.escape(id)}"]`);
  if(body&&tile)position.current={id,scrollTop:body.scrollTop,offset:tile.getBoundingClientRect().top-body.getBoundingClientRect().top};
  onView?.(id);
 }
 useLayoutEffect(()=>{
  const grid=library.current;
  if(!grid)return;
  const body=assetScrollHost(grid,surface);
  if(view){
   if(workspace)back.current?.scrollIntoView({block:'nearest'});
   else if(body)body.scrollTop=0;
   back.current?.focus({preventScroll:true});
   return;
  }
  const saved=position.current;if(!saved)return;
  const tile=grid.querySelector<HTMLElement>(`[data-asset-id="${CSS.escape(saved.id)}"]`);
  if(body){
   if(tile){
    body.scrollTop=saved.scrollTop;
    body.scrollTop+=tile.getBoundingClientRect().top-body.getBoundingClientRect().top-saved.offset;
   }else body.scrollTop=0;
  }
  (tile?.querySelector<HTMLButtonElement>('.image-button')??search.current)?.focus({preventScroll:true});
  position.current=undefined;
 },[view]);
 const currentReferences=new Set(props.currentReferenceIds);
 const collections=[...new Set([...Object.values(referenceAssetLibraries),...state.prefs.referenceLibraries??[],...state.assets.filter(a=>!a.deletedAt).flatMap(a=>[a.collection,...a.directorReferenceCollections??[]]).filter(Boolean)])];
 const creations=useMemo(()=>new Map(state.creations.map(c=>[c.id,c])),[state.creations]);
 const preparations=useMemo(()=>new Map(preparationReferences(state).map(entry=>[entry.asset.id,entry.kind])),
  [state.assets,state.creations,state.jobs]);
 const creationFor=(asset:AssetMeta)=>{
  const creation=asset.creationId?creations.get(asset.creationId):undefined;
  return creation?.assetId===asset.id&&creation.snapshot?creation:undefined;
 };
 const term=query.trim().toLowerCase();
 const assets=state.assets.filter(asset=>{
  if(selectionMode&&isClassifiedAsset(asset))return false;
  const creation=creationFor(asset);
  const preparation=workspace?preparations.get(asset.id):undefined;
  if(!!asset.deletedAt!==trash||!(workspace?matchesFacet(facet,asset,creation,preparation,currentReferences):!favorites||asset.favorite))return false;
  if(kind!=='all'&&(preparation??creation?.snapshot.preparation?.kind??asset.kind)!==kind)return false;
  if(!(origin==='all'||origin==='web'&&!!(asset.sourceUrl||asset.pageUrl)||
       origin==='local'&&localSource(asset)||origin==='created'&&!!asset.creationId))return false;
  const identity=creation?.snapshot.identity;
  const additional=workspace?creation?.snapshot.additionalIdentities??[]:[];
  if(character!=='all'&&identity?.cardId!==character&&!additional.some(person=>person.cardId===character))return false;
  const prepared=preparations.get(asset.id);
  if(collection!=='all'&&(asset.collection||(prepared?referenceAssetLibraries[prepared]:''))!==collection&&
     !asset.directorReferenceCollections?.includes(collection))return false;
  const searchable=[asset.id,asset.name,...asset.tags,asset.collection,...asset.directorReferenceCollections??[],asset.sourceUrl,asset.pageUrl,
   creation?.prompt,identity?.name,...additional.map(person=>person.name)];
  return searchable.join(' ').toLowerCase().includes(term);
 }).sort((a,b)=>sort==='名称'?a.name.localeCompare(b.name,'zh-CN'):
  sort==='大小'?b.size-a.size||b.createdAt-a.createdAt:b.createdAt-a.createdAt);
 const displayed=workspace?assets.slice(0,limit):assets;
 const visibleSelection=selected.filter(id=>assets.some(a=>a.id===id));
 async function perform(fn:()=>Promise<unknown>,message?:string){setBusy(true);try{await fn();if(message)notify?.(message);}catch(e){notify?.((e as Error).message,true);}finally{setBusy(false);}}
 const updateSelected=(patch:Record<string,unknown>,message:string)=>perform(async()=>{if(!visibleSelection.length)throw new Error('请先选择图片');await rpc('asset.update',{ids:visibleSelection,patch});setSelected([]);},message);
 const toggle=(id:string)=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id]);
 async function importImages(files:File[]){
  if(!files.length||importing.current)return;
  importing.current=true;
  try{
   await perform(async()=>{
    for(const file of files)await upload(file,file.name,false);
   },'图片已加入资料库');
  }finally{importing.current=false;}
 }

 const order=<select aria-label="作品排序" value={sort} onChange={e=>setFilter('sort',e.target.value)}>
  <option>最新</option><option>名称</option>{workspace&&<option>大小</option>}
 </select>;
 const detail=browse&&view&&<>
  <button ref={back} className="text-button detail-back" onClick={()=>browse.onView()}>
   <Icon name="back"/>返回资产库
  </button>
  <AssetDetail onColor={onColor} key={view} state={state} assetId={view} notify={browse.notify}
   onContinue={browse.onContinue} onStartSeries={browse.onStartSeries} onReviewOwner={browse.onReviewOwner} onRelations={browse.onRelations}
   onUseSource={browse.onUseSource} onUseReference={browse.onUseReference}
   onSelect={browse.onView}/>
 </>;
 const legacyNavigation=<div className="segmented">
  <button className={!trash&&!favorites?'active':''} onClick={()=>{setTrash(false);setFavorites(false);setSelected([]);}}>全部资料</button>
  <button className={favorites&&!trash?'active':''} onClick={()=>{setTrash(false);setFavorites(true);setSelected([]);}}><Icon name="heart" size={14}/>收藏</button>
  {browse&&<button className={trash?'active':''} onClick={()=>{setTrash(true);setFavorites(false);setSelected([]);}}>回收站</button>}
 </div>;
 async function purgeSelected(){
  if(!confirm(`永久删除这 ${visibleSelection.length} 张图片？此操作无法撤销，有引用的图片会保留。`))return;
  await perform(async()=>{
   let deleted=0;
   const failures:string[]=[];
   for(const id of visibleSelection){
    try{await rpc('asset.purge',{id});deleted++;}
    catch(error){failures.push((error as Error).message);}
   }
   setSelected([]);
   const blocked=failures.length?`，${failures.length} 张保留。${[...new Set(failures)].join('。')}`:'';
   notify?.(`已永久删除 ${deleted} 张${blocked}`,failures.length>0);
  });
 }
 return <div className={workspace?'asset-workspace':undefined} data-detail={workspace&&view?'open':undefined}>
  {workspace?<nav className="asset-workspace-nav" aria-label="资产分类">
   {(Object.keys(assetFacets) as AssetFacet[]).filter(key=>key!=='current'||props.currentReferenceIds!==undefined).map(key=>
    <button type="button" key={key} aria-current={facet===key?'true':undefined}
     onClick={()=>chooseFacet(key)}>{assetFacets[key]}</button>
   )}
  </nav>:detail}
  <div ref={library} className="assets-library" hidden={!workspace&&!!view}>
   <div className="toolbar">
    {workspace?<div className="asset-workspace-display">{order}
     <select aria-label="资产视图" value={layout} onChange={e=>updateFilters({layout:e.target.value as AssetLayout})}>
      <option value="grid">网格</option><option value="flow">瀑布流</option><option value="list">列表</option>
     </select>
    </div>:legacyNavigation}
    {browse?(workspace?<div className="g1-asset-intake" data-active={dropActive?'true':undefined}
     onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDropActive(true);}}}
     onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDropActive(false);}}
     onDrop={event=>{event.preventDefault();event.stopPropagation();setDropActive(false);if(!busy)void importImages(Array.from(event.dataTransfer.files));}}
     onPaste={event=>{
      const files=Array.from(event.clipboardData.files).filter(file=>file.type.startsWith('image/'));
      if(!files.length)return;
      event.preventDefault();event.stopPropagation();
      if(!busy)void importImages(files);
     }}>
     <ImagePicker multiple disabled={busy} onFiles={files=>void importImages(files)}>导入图片</ImagePicker>
     <small>可拖入图片，或聚焦导入按钮后粘贴。</small>
    </div>:<ImagePicker multiple disabled={busy} onFiles={files=>void importImages(files)}>导入图片</ImagePicker>):order}
   </div>
   {selectionMode&&<div className="notice"><Icon name="image"/><span>点击图片下方“选作样片”，即可放入创作面板。</span></div>}
   <div className="asset-filters">
    <div className="search-input"><Icon name="search"/><input ref={search} aria-label="搜索资产" value={query}
     onChange={e=>setFilter('query',e.target.value)} placeholder="搜索名称、关键词、人物或提示词"/></div>
    <select aria-label="图片类型" value={kind} onChange={e=>setFilter('kind',e.target.value)}>
     <option value="all">全部类型</option><option value="source">素材</option><option value="result">创作结果</option>
     <option value="portrait">人物三视图</option><option value="decompose">拆解图</option><option value="white">白模图</option><option value="sketch">姿态线稿</option>
    </select>
    <select aria-label="图片来源" value={origin} onChange={e=>setFilter('origin',e.target.value)}>
     <option value="all">全部来源</option><option value="web">网页采集</option><option value="local">本地导入</option><option value="created">生成作品</option>
    </select>
    <select aria-label="人物筛选" value={character} onChange={e=>setFilter('character',e.target.value)}>
     <option value="all">全部人物</option>
     {state.cards.map(card=><option key={card.id} value={card.id}>{card.name}{card.deletedAt?'（已删除）':''}</option>)}
    </select>
    <select aria-label="集合筛选" value={collection} onChange={e=>setFilter('collection',e.target.value)}>
     <option value="all">全部集合</option>{collections.map(name=><option key={name} value={name}>{name}</option>)}
    </select>
   </div>
   <div className="library-count">
    {browse&&<label className="check"><input type="checkbox" checked={assets.length>0&&visibleSelection.length===assets.length}
     onChange={e=>setSelected(e.target.checked?assets.map(a=>a.id):[])}/>{workspace?'全选筛选结果':'全选'}</label>}
    <span>{assets.length} 张图片{visibleSelection.length?` · 已选 ${visibleSelection.length} 张`:''}</span>
   </div>
   {visibleSelection.length>0&&<div className="bulk-bar">
    {trash?<>
     <button className="button small" disabled={busy} onClick={()=>void updateSelected({deletedAt:null},'所选图片已恢复')}>恢复所选</button>
     <button className="button small danger-text" disabled={busy} onClick={()=>void purgeSelected()}>永久删除</button>
    </>:<>
     <input list="asset-collections" value={assignCollection} onChange={e=>setAssignCollection(e.target.value)} placeholder="集合名称（空白移出）" aria-label="批量集合名称"/>
     <datalist id="asset-collections">{collections.map(name=><option key={name} value={name}/>)}</datalist>
     <button className="button small" disabled={busy} onClick={()=>void updateSelected({collection:assignCollection.trim()},'集合已更新')}>设定集合</button>
     <button className="button small" disabled={busy} onClick={()=>void updateSelected({favorite:true},'已收藏所选图片')}>收藏</button>
     <button className="text-button" disabled={busy} onClick={()=>void updateSelected({favorite:false},'已取消收藏')}>取消收藏</button>
     <button className="text-button danger-text" disabled={busy} onClick={()=>void updateSelected({deletedAt:Date.now()},'已移入回收站')}>移入回收站</button>
    </>}
    <button className="icon-button" title="取消选择" onClick={()=>setSelected([])}><Icon name="close" size={15}/></button>
   </div>}
   <div ref={masonry} data-image-masonry={!workspace||layout==='grid'||undefined} className="asset-grid" data-layout={workspace?layout:undefined}>
    {displayed.map(asset=>{
     if(props.pick)return <button key={asset.id} type="button" style={imageRatio(asset)} className={'asset-tile cs-library-tile'+(asset.id===props.activeId?' selected':'')}
      aria-pressed={asset.id===props.activeId} data-source-id={asset.id} onClick={()=>props.pick(asset.id)}>
      <LibraryPreview asset={asset} surface={surface}/>
      <span className="asset-caption"><strong>{asset.name}</strong><small>{dateLabel(asset.createdAt)} · {asset.width}×{asset.height}</small></span>
     </button>;
     const preparation=(workspace?preparations.get(asset.id):undefined)??creationFor(asset)?.snapshot.preparation?.kind;
     const isSelected=visibleSelection.includes(asset.id);
     return <article style={imageRatio(asset)} className={`asset-tile ${isSelected?'selected':''}`} key={asset.id} data-asset-id={asset.id}>
      <ImageButton className="image-button" onClick={()=>openFromList(asset.id)} aria-label={asset.name}>
       <AssetImage id={asset.id} alt={asset.name}/>
      </ImageButton>
      <label className="asset-select" title="选择图片"><input type="checkbox" checked={isSelected} onChange={()=>toggle(asset.id)}/><span><Icon name="check" size={13}/></span></label>
      <button className={`asset-favorite ${asset.favorite?'is-favorite':''}`} title={asset.favorite?'取消收藏':'收藏'} disabled={busy}
       onClick={()=>void perform(()=>rpc('asset.update',{ids:[asset.id],patch:{favorite:!asset.favorite}}))}><Icon name="heart" size={16}/></button>
      <div className="asset-caption"><strong>{asset.name}</strong>
       <span>{preparation?preparationNames[preparation]:kindNames[asset.kind]} · {asset.width}×{asset.height}</span>
       {onColor&&!trash&&!selectionMode&&!isClassifiedAsset(asset)&&<details><summary>色彩工具</summary><ColorEntries id={asset.id} open={onColor}/></details>}
       {workspace&&!trash&&currentReferences.has(asset.id)&&<span className="tag pink">当前稿引用</span>}
       {selectionMode&&!trash&&<button className="button small" onClick={()=>browse?.onUseSource(asset.id)}>选作样片</button>}
      </div>
     </article>;
    })}
   </div>
   {workspace&&displayed.length<assets.length&&<button type="button" className="button asset-workspace-more"
    onClick={()=>updateFilters({limit:limit+assetPageSize})}>显示更多（{displayed.length}/{assets.length}）</button>}
   {!assets.length&&<Empty icon={trash?'trash':'image'} title={trash?'回收站是空的':
    workspace||query||kind!=='all'||character!=='all'?'没有找到匹配的图片':'把灵感放进你的资料库'}>
    {trash?'暂时删除的图片会留在这里，可以随时恢复。':
     workspace&&facet!=='all'?undefined:'上传图片、从网页采集，或完成你的第一张作品。'}
   </Empty>}
  </div>
  {workspace&&view&&<aside className="asset-workspace-detail" aria-label="资产详情">{detail}</aside>}
 </div>;
}
