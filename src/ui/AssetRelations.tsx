import {useEffect,useRef,useState} from 'react';
import {assetRelationsOperation,type AssetRelation,type AssetRelationTask} from '../shared/asset-relations';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {AppState} from '../shared/types';
import {dateLabel,rpc} from './api';
import {Assets} from './Assets';
import {categoryRequest,type Output} from './category-reverse/client';
import {AssetImage,Icon,ImageButton,Modal} from './common';
import {imageRatio,useImageMasonry} from './useImageMasonry';
import './asset-relations.css';

const relationCardSize={min:120,max:320,step:10,initial:180,key:'yingzuo.relations.card-size'};
function readRelationCardSize(){
 try{
  const value=Number(localStorage.getItem(relationCardSize.key));
  if(value>=relationCardSize.min&&value<=relationCardSize.max)return value;
 }catch{}
 return relationCardSize.initial;
}
const directions={
 all:'全部关联',produced:'由此素材产出',used:'使用此素材',source:'此素材的来源',
} as const;
const tabs={asset:'图片',text:'文字',structure:'结构分析'} as const;
type Kind=keyof typeof tabs;
type Direction=keyof typeof directions;
type Props={
 state:AppState;assetId:string;onChange:(id:string)=>void;onClose:()=>void;
 onAsset:(id:string)=>void;onStructure:(id:string,sourceId:string)=>void;onTask:(task:AssetRelationTask)=>void;
 onQuickApply:(ids:string[])=>Promise<string>;
 onColor:(id:string,page:'图片分析'|'摄影调色',extract?:boolean)=>void;
 notify:(text:string,error?:boolean)=>void;
};
const typeOf=(row:AssetRelation):Kind=>row.related.kind==='asset'?'asset':row.related.kind==='structureAnalysis'?'structure':'text';
const directionOf=(row:AssetRelation):Exclude<Direction,'all'>=>row.direction==='input'?'source':
 row.relation==='generation'||row.relation==='continuation'?'used':'produced';
const keyOf=(row:AssetRelation)=>JSON.stringify([row.related.kind,row.related.id,row.direction,row.relation,row.purpose,row.detail]);
const measure=(row:AppState['assets'][number])=>row.mime.split('/')[1]?.toUpperCase()+' · '+row.width+' × '+row.height;

export function AssetRelations({state,assetId,onChange,onClose,onAsset,onStructure,onTask,onQuickApply,onColor,notify}:Props){
 const [read,setRead]=useState<{assetId:string;rows:AssetRelation[];error?:string}>();
 const [picker,setPicker]=useState(false);
 const [type,setType]=useState<Kind>();
 const [direction,setDirection]=useState<Direction>('all');
 const [search,setSearch]=useState('');
 const [purpose,setPurpose]=useState('');
 const [selected,setSelected]=useState('');
 const [version,setVersion]=useState(0);
 const [staged,setStaged]=useState<string[]>([]);
 const [applying,setApplying]=useState(false);
 const [applyMessage,setApplyMessage]=useState('');
 const applyingRef=useRef(false);
 const [initialCardSize]=useState(readRelationCardSize);
 const cardSize=useRef(initialCardSize);
 const results=useRef<HTMLElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const subject=state.assets.find(asset=>asset.id===assetId&&!asset.deletedAt);
 const current=read?.assetId===assetId?read:undefined;
 const rows=current?.rows??[];
 const counts={asset:0,text:0,structure:0};
 for(const row of rows)counts[typeOf(row)]++;
 const tab=type??(counts.asset?'asset':counts.text?'text':counts.structure?'structure':'asset');
 const masonry=useImageMasonry(tab==='asset');
 const scoped=rows.filter(row=>typeOf(row)===tab&&(direction==='all'||directionOf(row)===direction));
 const purposes=[...new Set(scoped.map(row=>row.purpose))].sort((a,b)=>a.localeCompare(b,'zh'));
 const needle=search.trim().toLocaleLowerCase();
 const matches=scoped.filter(row=>(!purpose||row.purpose===purpose)&&
  [row.related.title,row.purpose,row.detail,row.task?.title].some(text=>text?.toLocaleLowerCase().includes(needle)));
 const row=matches.find(item=>keyOf(item)===selected)??matches[0];
 const relatedImage=row?.related.kind==='asset'?state.assets.find(asset=>asset.id===row.related.id&&!asset.deletedAt):undefined;
 const currentIds=new Set(rows.filter(item=>item.related.kind==='asset').map(item=>item.related.id));
 const usable=staged.filter(id=>currentIds.has(id));
 const canApply=(asset:AppState['assets'][number])=>!isClassifiedAsset(asset)||!!asset.classifiedReferenceCollection;
 const applyIds=usable.length?usable:relatedImage&&canApply(relatedImage)?[relatedImage.id]:[];
 const colorImage=(relatedImage&&!isClassifiedAsset(relatedImage)?relatedImage:undefined)??(subject&&!isClassifiedAsset(subject)?subject:undefined);

 useEffect(()=>{heading.current?.focus();},[]);
 useEffect(()=>{
  let active=true,sequence=0,timer:number|undefined;
  const load=async()=>{
   const token=++sequence;
   try{
    const value=await rpc<AssetRelation[]>(assetRelationsOperation,{id:assetId});
    if(active&&token===sequence){setRead({assetId,rows:value});setVersion(value=>value+1);}
   }catch(error){if(active&&token===sequence)setRead({assetId,rows:[],error:(error as Error).message});}
  };
  function changed(message:{portraitStudio?:number;event?:string}){
   if(message?.portraitStudio!==1||message.event!=='changed')return;
   window.clearTimeout(timer);
   timer=window.setTimeout(()=>void load(),80);
  }
  chrome.runtime.onMessage.addListener(changed);
  void load();
  return ()=>{active=false;window.clearTimeout(timer);chrome.runtime.onMessage.removeListener(changed);};
 },[assetId]);
 function change(id:string){
  onChange(id);setType(undefined);setDirection('all');setSearch('');setPurpose('');setSelected('');setPicker(false);
 }
 async function toggleFavorite(id:string,favorite:boolean){
  try{await rpc('asset.update',{ids:[id],patch:{favorite:!favorite}});}
  catch(error){notify((error as Error).message,true);}
 }
 async function quickApply(){
  if(!applyIds.length||applyingRef.current)return;
  applyingRef.current=true;setApplying(true);setApplyMessage('');
  try{setApplyMessage(await onQuickApply(applyIds));setStaged([]);}
  catch(error){setApplyMessage(error instanceof Error?error.message:'参考图暂未应用');}
  finally{applyingRef.current=false;setApplying(false);}
 }

 return <main className="related-page" aria-label="关联素材" onKeyDown={event=>{
  if(event.key==='Escape'&&!event.defaultPrevented&&!picker){event.preventDefault();onClose();}
 }}>
  <header className="related-title">
   <button className="related-back" type="button" onClick={onClose}><Icon name="back" size={15}/>返回</button>
   <span>我的资产 / 关联素材</span><h1 ref={heading} tabIndex={-1}>关联素材</h1>
  </header>
  <div className="related-layout">
   <aside className="related-pane" aria-label="当前素材">
    <h2>当前素材</h2>
    <div className="related-scroll">
     {subject?<><AssetImage id={subject.id} full alt={subject.name} className="related-source-image"/>
      <h3>{subject.name}</h3><p className="related-muted">{measure(subject)}</p></>:<p className="related-muted">当前素材不可读取。</p>}
     <button type="button" className="related-control related-change" onClick={()=>setPicker(true)}>更换素材</button>
     <h3 className="related-direction-heading">关联方向</h3>
     <nav aria-label="关联方向">{Object.entries(directions).map(([id,title])=><button type="button" key={id} className="related-direction"
      aria-pressed={direction===id} onClick={()=>{setDirection(id as Direction);setPurpose('');}}>
      <span>{title}</span><Icon name="arrow" size={14}/>
     </button>)}</nav>
    </div>
   </aside>
   <section className="related-pane related-results" aria-label="关联列表" ref={results}
    style={{'--related-card-size':cardSize.current+'px'} as React.CSSProperties}>
    <div className="related-results-head">
     <nav className="related-tabs" aria-label="关联类型">{Object.entries(tabs).map(([id,title])=><button type="button" key={id}
      aria-pressed={tab===id} onClick={()=>{setType(id as Kind);setPurpose('');}}>
      {title} <span>{counts[id as Kind]}</span>
     </button>)}</nav>
     {tab==='asset'&&<input type="range" className="related-card-size" aria-label="关联图片布局缩放" title="调整关联图片卡片布局"
      min={relationCardSize.min} max={relationCardSize.max} step={relationCardSize.step} defaultValue={cardSize.current}
      onChange={event=>{
       cardSize.current=event.currentTarget.valueAsNumber;
       results.current?.style.setProperty('--related-card-size',cardSize.current+'px');
       try{localStorage.setItem(relationCardSize.key,String(cardSize.current));}catch{}
      }}/>}
    </div>
    <div className="related-filters">
     <input type="search" aria-label="搜索关联内容" placeholder="搜索名称、用途或来源任务" value={search} onChange={event=>setSearch(event.target.value)}/>
     <select aria-label="筛选用途" value={purpose} onChange={event=>setPurpose(event.target.value)}>
      <option value="">全部用途</option>
      {purposes.map(value=><option key={value}>{value}</option>)}
     </select>
    </div>
    <div className="related-scroll">
     {!current?<p role="status">正在读取关联素材…</p>:current.error?<p role="alert">{current.error}</p>:
      !matches.length?<p role="status">{rows.length?'当前筛选没有结果。':'这张图暂无关联素材。'}</p>:
      <div ref={tab==='asset'?masonry:undefined} className={tab==='asset'?'related-image-grid':'related-list'}>
       {matches.map(item=>{
        const related=item.related,active=keyOf(item)===keyOf(row!);
        const asset=related.kind==='asset'?state.assets.find(entry=>entry.id===related.id&&!entry.deletedAt):undefined;
        return <article className="related-tile" key={keyOf(item)} style={asset?imageRatio(asset):undefined}>
         <ImageButton className="related-item" aria-pressed={active} onClick={()=>setSelected(keyOf(item))}>
          {asset&&<AssetImage id={asset.id} alt="" className="related-card-image" />}
          {!asset&&<Icon name="copy" size={23}/>}
          <span><strong>{related.title}</strong><small>{item.purpose}</small></span>
         </ImageButton>
         {asset&&<button type="button" aria-pressed={asset.favorite} className="related-favorite"
          aria-label={(asset.favorite?'取消收藏 ':'收藏 ')+asset.name} onClick={()=>void toggleFavorite(asset.id,asset.favorite)}><Icon name="heart" size={16}/></button>}
         {asset&&<button type="button" className="related-add" aria-pressed={staged.includes(asset.id)}
          disabled={applying||!canApply(asset)}
          title={!canApply(asset)?'请从来源任务核对可用处置':'加入快速应用'}
          aria-label={(staged.includes(asset.id)?'移出快速应用 ':'加入快速应用 ')+asset.name} onClick={()=>{
           setStaged(ids=>ids.includes(asset.id)?ids.filter(id=>id!==asset.id):ids.length<99?[...ids,asset.id]:ids);
           setApplyMessage('');
          }}><Icon name={staged.includes(asset.id)?'check':'plus'} size={16}/></button>}
        </article>;
       })}
      </div>}
    </div>
    <footer className="related-count">
     <span>共 {matches.length} {tab==='asset'?'张图片':tab==='structure'?'条结构分析':'条文字'}</span>
     {tab==='asset'&&<><span role="status" className="related-apply-status">{applyMessage||
      (usable.length?`待应用 ${usable.length} 张`:relatedImage&&!canApply(relatedImage)?'受限素材可从来源任务核对权限':'')}</span>
      <button type="button" className="related-control related-primary" disabled={applying||!applyIds.length}
       onClick={()=>void quickApply()}>{applying?'应用中…':'快速应用'}</button></>}
    </footer>
   </section>
   <section className="related-pane" aria-label="关联详情">
    <h2>关联详情</h2>
    <div className="related-scroll">
     {row?<RelatedDetail key={assetId+keyOf(row)} state={state} row={row} subject={subject} version={version} onAsset={onAsset}
      onStructure={onStructure} onTask={onTask} notify={notify}/>:<p className="related-muted">选择关联项查看详情。</p>}
    </div>
    {colorImage&&<footer className="related-tools" role="group" aria-label={'色彩工具 · '+colorImage.name}>
     <button type="button" className="related-control" onClick={()=>onColor(colorImage.id,'图片分析',true)}>提取配色</button>
     <button type="button" className="related-control" onClick={()=>onColor(colorImage.id,'图片分析')}>色彩分析</button>
     <button type="button" className="related-control" onClick={()=>onColor(colorImage.id,'摄影调色')}>摄影调色</button>
    </footer>}
   </section>
  </div>
  {picker&&<Modal title="更换关联素材" wide onClose={()=>setPicker(false)}>
   <Assets state={state} activeId={assetId} pick={change}/>
  </Modal>}
 </main>;
}

type DetailProps=Pick<Props,'state'|'onAsset'|'onStructure'|'onTask'|'notify'>&{
 row:AssetRelation;subject:AppState['assets'][number]|undefined;version:number;
};
function RelatedDetail({row,state,subject,version,onAsset,onStructure,onTask,notify}:DetailProps){
 const related=row.related;
 const [remote,setRemote]=useState<{output:Output;text:string}>();
 const [error,setError]=useState('');
 const requestId=useRef(0);
 const job=typeOf(row)!=='asset'&&state.jobs.find(item=>item.id===related.id&&item.snapshot.sourceId===subject?.id);
 const asset=related.kind==='asset'?state.assets.find(item=>item.id===related.id&&!item.deletedAt):undefined;
 const sectionText=job&&job.analysis?.sections.map(item=>item.label+'：'+item.value).join('\n\n');
 const text=remote?.text??(job?(related.kind==='structureAnalysis'?sectionText||job.reversePrompt:job.reversePrompt):undefined);
 const textId=related.kind==='categoryText'?related.id:undefined;
 useEffect(()=>{
  if(related.kind!=='categoryText')return;
  let active=true;
  const token=++requestId.current;
  async function load(){
   if(related.kind!=='categoryText')return;
   try{
    const output=await categoryRequest<Output>({op:'output-read',outputId:related.id,outputRevision:related.revision,sourceAssetId:related.sourceId});
    const value=output.categoryId==='overall'&&output.identity?
     (await categoryRequest<{text:string}>({op:'read-overall',identity:output.identity,resultRevision:1,purpose:'view'})).text:output.text;
    if(active&&requestId.current===token){setRemote(value?{output,text:value}:undefined);setError(value?'':'当前结果没有可读取的正文。');}
   }catch(error){if(active&&requestId.current===token){setRemote(undefined);setError((error as Error).message);}}
  }
  void load();
  return ()=>{active=false;};
 },[textId,version]);
 async function copy(){
  if(!text)return;
  const token=requestId.current;
  try{
   let value=text;
   if(related.kind==='categoryText'){
    if(!remote?.output.identity)throw Error('当前无权复制该版正文');
    const identity=remote.output.identity;
    value=(await categoryRequest<{text:string}>(remote.output.categoryId==='overall'
     ?{op:'read-overall',identity,resultRevision:1,purpose:'copy'}:{op:'body-read',identity,purpose:'copy'})).text;
   }
   if(token!==requestId.current)return;
   await navigator.clipboard.writeText(value);
   notify('正文已复制');
  }catch(error){notify((error as Error).message,true);}
 }
 const direction=directionOf(row);
 const sourceTitle=direction==='source'?related.title:subject?.name;
 const targetTitle=direction==='source'?subject?.name:related.title;
 return <>
  {asset&&<AssetImage id={asset.id} full alt={asset.name} className="related-detail-image"/>}
  <h3>{related.title}</h3>
  <p className="related-muted">{asset?measure(asset):tabs[typeOf(row)]} · {dateLabel(row.occurredAt)}</p>
  {typeOf(row)!=='asset'&&<><h4>完整正文</h4>
   {error?<p role="alert">{error}</p>:text?<pre className="related-text">{text}</pre>:<p className="related-muted">正在读取正文…</p>}
  </>}
  <dl className="related-facts">
   <dt>关联方向</dt><dd>{directions[direction]}</dd>
   <dt>用途</dt><dd>{row.purpose}</dd>
   <dt>来源素材</dt><dd>{sourceTitle??'未记录'}</dd>
   <dt>来源任务</dt><dd>{row.task?.title??'未记录'}</dd>
   {row.detail&&<><dt>补充记录</dt><dd>{row.detail}</dd></>}
   {row.evidence==='archived'&&<><dt>记录依据</dt><dd>旧档配置，发送未核实</dd></>}
  </dl>
  <p className="related-chain"><span>{sourceTitle}</span><Icon name="arrow" size={16}/><span>{targetTitle}</span></p>
  <div className="related-details-actions">
   {asset&&<button type="button" className="related-control related-primary" onClick={()=>onAsset(asset.id)}>打开素材</button>}
   {text&&<button type="button" className="related-control related-primary" onClick={()=>void copy()}>复制正文</button>}
   {related.kind==='structureAnalysis'&&<button type="button" className="related-control" onClick={()=>onStructure(related.id,related.sourceId)}>打开结构分析</button>}
   {row.task&&<button type="button" className="related-control" onClick={()=>onTask(row.task!)}>查看来源任务</button>}
  </div>
 </>;
}
