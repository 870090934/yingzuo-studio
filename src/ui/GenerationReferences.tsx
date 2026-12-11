import {useMemo,useState,type ReactNode} from 'react';
import type {AppState,AssetMeta,GenerationInputs,ModificationReference,PreparationKind} from '../shared/types';
import {AssetImage,Icon,ImageButton} from './common';
import {useImagePreview} from './ImagePreview';
import {identitySnapshot} from '../shared/domain';
import {preparationReferences} from './preparationReferences';
import {dateLabel,rpc} from './api';
import {referenceAssetLibraries} from '../shared/preparation';
import type {DirectorReferenceTarget} from '../shared/director-image';
import {isClassifiedAsset} from '../shared/category-reverse-actions';

type Props={characterSelect?:ReactNode;state:AppState;value:GenerationInputs;onChange:(patch:Partial<GenerationInputs>)=>void;onSource:()=>void;onReference:(kind:'decompose'|'white'|'sketch'|'depth')=>void;onCharacters:()=>void;onRemoveSource:()=>void;onCategoryReverse:()=>void;disabled?:boolean;unifiedHistory?:boolean;
 modificationReferences?:readonly ModificationReference[];onOpenModificationReferences?:()=>void;
 expanded?:boolean;sourceTools?:ReactNode;onColor?:()=>void;onStructure?:()=>void;onSaveNotice?:(text:string,error?:boolean)=>void};
type ReferenceGroupId='all'|'identity'|'sample'|'preparation'|'other';
const categories=[
 {id:'all',label:'全部'},{id:'identity',label:'人物卡'},{id:'sample',label:'样片'},
 {id:'preparation',label:'加工'},{id:'other',label:'其他'},
] as const;
const preparationSlots=[
 {kind:'white',label:'白模',reference:'白模参考'},
 {kind:'sketch',label:'线稿',reference:'线稿参考'},
 {kind:'decompose',label:'拆解图',reference:'拆解参考'},
] as const;

function Participation({label,checked,disabled,onChange}:{
 label:string;checked:boolean;disabled?:boolean;onChange(checked:boolean):void;
}){
 return <label className="g1-reference-switch">
  <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)}/>
  <span>参与生图</span>
 </label>;
}
function ReferenceGroup({title,count,hidden,switchControl,children}:{
 title:string;count?:number;hidden:boolean;switchControl?:ReactNode;children:ReactNode;
}){
 return <section className="g1-reference-group" hidden={hidden}>
  <details open>
   <summary>{title}{count!==undefined&&<small>（{count}）</small>}</summary>
   <div className="g1-reference-group-content">{children}</div>
  </details>
  {switchControl}
 </section>;
}

export function GenerationReferences({characterSelect,state,value,onChange,onSource,onReference,onCharacters,onRemoveSource,onCategoryReverse,
 disabled=false,unifiedHistory=false,modificationReferences=[],onOpenModificationReferences,expanded=false,sourceTools,onColor,onStructure,onSaveNotice}:Props){
 const [category,setCategory]=useState<ReferenceGroupId>('all');
 const [saving,setSaving]=useState(false);
 const draftAssets=state.draftReferenceAssets??[];
 const referenceAssets=[...state.assets,...draftAssets];
 function saveButton(asset:AssetMeta|undefined,target:DirectorReferenceTarget){
  const library=target.slot==='other'?target.group:referenceAssetLibraries[target.slot];
  if(!asset||!asset.directorDraftImage&&(!asset.directorReferenceCollections||asset.directorReferenceCollections.includes(library)))return null;
  return <button type="button" className="text-button" disabled={disabled||saving} onClick={()=>{
   setSaving(true);
   void rpc<string>('asset.saveDirectorReference',{id:asset.id,target}).then(text=>onSaveNotice?.(text))
    .catch(error=>onSaveNotice?.(error instanceof Error?error.message:'未能保存这张图',true)).finally(()=>setSaving(false));
  }}>保存到资产库</button>;
 }
 const references=useMemo(()=>unifiedHistory?[]:preparationReferences(state),[state.assets,state.creations,state.jobs,unifiedHistory]);
 const preview=useImagePreview();const card=state.cards.find(c=>c.id===state.prefs.quick.characterId&&!c.deletedAt);let identityIds:string[]=[];try{if(card)identityIds=identitySnapshot(card).referenceIds;}catch{/* Card editor reports missing references. */}
 const referenceId=(id:string|undefined)=>!unifiedHistory||state.assets.some(asset=>asset.id===id&&asset.deletedAt===undefined)?id:undefined;
 const slots=[{key:'source' as const,label:'样片参考',id:referenceId(state.draft.sourceId),choose:onSource},{key:'decompose' as const,label:'拆解参考',id:referenceId(value.decomposeId),choose:()=>onReference('decompose')},{key:'white' as const,label:'白模参考',id:referenceId(value.whiteId),choose:()=>onReference('white')},{key:'sketch' as const,label:'线稿参考',id:referenceId(value.sketchId),choose:()=>onReference('sketch')},{key:'depth' as const,label:'深度图参考',id:referenceId(value.depthId),choose:()=>onReference('depth')},{key:'identity' as const,label:'人物卡',id:identityIds.find(id=>referenceId(id)),choose:onCharacters}];
 function renderSlot(slot:typeof slots[number]){
  const derived=slot.key==='decompose'||slot.key==='white'||slot.key==='sketch';const kind=slot.key as PreparationKind;
  const jobs=derived?state.jobs.filter(j=>j.kind===kind&&j.snapshot.sourceId===state.draft.sourceId).sort((a,b)=>b.createdAt-a.createdAt):[];
  const completed=derived?references.filter(item=>item.kind===kind):[];
  const choices=completed.map(item=>({id:item.asset.id,name:`${item.asset.name} · ${dateLabel(item.asset.createdAt)}`,sourceId:item.sourceId}));
  if(derived&&slot.id&&!choices.some(item=>item.id===slot.id))choices.unshift({id:slot.id,name:state.assets.find(asset=>asset.id===slot.id)?.name||'图片已不可用',sourceId:undefined});
  const current=choices.filter(item=>!!state.draft.sourceId&&item.sourceId===state.draft.sourceId),history=choices.filter(item=>!current.includes(item));
  const options=(items:typeof choices)=>items.map(item=><option key={item.id} value={item.id}>{item.name}</option>);
  const active=jobs.find(j=>['queued','loading','generating','interrupted'].includes(j.status));
  return <div className={`generation-reference slot-${slot.key} ${value[slot.key]?'selected':''}`} key={slot.key}>
   {slot.key==='identity'?<button type="button" className="generation-reference-preview" aria-label="预览人物卡" title={slot.id?'点击放大；下方单独勾选是否使用':'点击选择人物卡'} onClick={event=>slot.id?preview?.({id:slot.id,alt:slot.label,opener:event.currentTarget}):slot.choose()}><AssetImage id={slot.id} alt={slot.label}/>{!slot.id&&<Icon name="person" size={20}/>}</button>:<ImageButton className="generation-reference-preview" aria-label={`添加${slot.label}`} title="点击添加或更换 · 支持上传、拖入和粘贴 · 双击放大" disabled={disabled} onClick={slot.choose}><AssetImage id={slot.id} alt={slot.label}/>{!slot.id&&<Icon name="plus" size={20}/>}</ImageButton>}
   {slot.key!=='identity'&&slot.id&&<button type="button" className="slot-preview" aria-label={`预览${slot.label}`} title="放大参考图" onClick={event=>preview?.({id:slot.id!,alt:slot.label,opener:event.currentTarget})}><Icon name="external" size={11}/></button>}
   <label><input type="checkbox" aria-label={`使用${slot.label}`} checked={value[slot.key] === true} disabled={disabled||derived&&!value[slot.key]&&!state.assets.some(asset=>asset.id===slot.id&&!asset.deletedAt)} onChange={e=>onChange({[slot.key]:e.target.checked})}/>{slot.label}</label>
   {slot.key==='identity'&&characterSelect?characterSelect:derived&&unifiedHistory?<><button type="button" className="text-button"
    disabled={disabled} onClick={slot.choose}>{slot.id?'更换 / 添加':'选择参考图'}</button>
    {active&&<small role="status">{active.status==='interrupted'?'待核对':'制作中…'}</small>}</>:derived?<><select aria-label={`选择${slot.label}`} value={slot.id??''} disabled={disabled} onChange={e=>{const id=e.target.value;if(slot.key==='decompose'||slot.key==='white'){
    const extras=slot.key==='white'?'extraWhiteIds':'extraDecomposeIds';onChange({[`${slot.key}Id`]:id||undefined,[extras]:id?(value[extras]??[]).filter(v=>v!==id):[]});
   }else onChange({sketchId:id||undefined});}}><option value="">{active?active.status==='interrupted'?'待核对':'制作中…':choices.length?'选择参考图':'尚未添加'}</option>{current.length>0&&<optgroup label="当前样片">{options(current)}</optgroup>}{history.length>0&&<optgroup label="历史结果">{options(history)}</optgroup>}</select><button type="button" className="text-button" disabled={disabled} onClick={slot.choose}>{slot.id?(slot.key==='sketch'?'更换 / 粘贴':'追加 / 粘贴'):'添加 / 粘贴'}</button></>:<button type="button" className="text-button" disabled={disabled} onClick={slot.choose}>{slot.key==='identity'?card?.name||'选择人物':slot.key==='depth'?(slot.id?'更换 / 粘贴':'添加 / 粘贴'):`追加 / 粘贴${slot.id?' · '+(1+(value.extraSourceIds?.length??0))+' 张':''}`}</button>}
   {slot.key==='source'&&slot.id&&<button type="button" className="slot-remove" aria-label="移除本次样片" title="移除本次样片" disabled={disabled} onClick={onRemoveSource}>×</button>}
  </div>;
 }
 const categoryReverse=<button type="button" className="button small" aria-haspopup="dialog" disabled={disabled} onClick={onCategoryReverse}>分类反推</button>;
 const sourceAssets=<>
 {state.draft.sourceId&&<small className="sample-role-hint">反推、拆解、白模与线稿使用第 1 张主样片。勾选样片参考后，成片使用整组样片。</small>}
 {!!value.extraSourceIds?.length&&<div className="additional-sources" aria-label="附加样片">{value.extraSourceIds.map((id,i)=><div key={id}><button type="button" title="放大样片" onClick={event=>preview?.({id,alt:'附加样片',opener:event.currentTarget})}><AssetImage id={id} alt={'样片 '+(i+2)}/></button><small>样片 {i+2}</small><button type="button" disabled={disabled} aria-label={'移除样片 '+(i+2)} onClick={()=>onChange({extraSourceIds:value.extraSourceIds?.filter(item=>item!==id)})}>×</button></div>)}</div>}
 </>;
 const processedAssets=<>
 {(['decompose','white'] as const).map(kind=>{
  const main=kind==='white'?'whiteId':'decomposeId',extras=kind==='white'?'extraWhiteIds':'extraDecomposeIds';
  const ids=[...new Set([...(value[main]?[value[main]!]:[]),...value[extras]??[]])];
  if(!ids.length)return null;
  return <details className="multi-reference-list" key={kind}><summary>{kind==='white'?'白模':'拆解'}参考 · {ids.length} 张</summary>
  <div className="additional-sources">{ids.map((id,i)=><div key={id}><button type="button" title="查看参考图" onClick={e=>preview?.({id,alt:kind==='white'?'白模':'拆解',opener:e.currentTarget})}><AssetImage id={id}/></button><small>{i+1}</small>
  {saveButton(referenceAssets.find(asset=>asset.id===id),{slot:kind})}
  <button type="button" disabled={disabled} aria-label={'移除'+(kind==='white'?'白模':'拆解')+'参考 '+(i+1)} onClick={()=>{const [first,...rest]=ids.filter(v=>v!==id);onChange({[main]:first,[extras]:rest,[kind]:!!first&&value[kind]});}}>×</button></div>)}</div></details>;
 })}
 </>;
 const people=<details className="multi-reference-list"><summary>同框人物卡 · {value.identity&&card?1+(value.additionalCardIds??[]).filter(id=>id!==card.id).length:0} 人</summary>
 {card?<><p>主角为「{card.name}」，勾选其他人物即可同框。</p>{state.cards.filter(c=>!c.deletedAt&&c.id!==card.id).map(extra=><label className="check" key={extra.id}><input type="checkbox" aria-label={'同框人物：'+extra.name} disabled={disabled} checked={!!value.additionalCardIds?.includes(extra.id)} onChange={e=>{const ids=value.additionalCardIds??[];onChange({identity:true,additionalCardIds:e.target.checked?[...ids,extra.id]:ids.filter(id=>id!==extra.id)});}}/>{extra.name}</label>)}</>:<button className="text-button" onClick={onCharacters}>选择主人物卡</button>}
 </details>;
 if(!unifiedHistory)return <><div className="generation-references" aria-label="参与生成的图片">{slots.map(renderSlot)}</div>
  <div className="actions">{categoryReverse}</div>{sourceAssets}{processedAssets}{people}</>;
 const live=new Map(referenceAssets.filter(asset=>asset.deletedAt===undefined).map(asset=>[asset.id,asset]));
 const refs=(ids:(string|undefined)[])=>[...new Set(ids)].flatMap(id=>id?[live.get(id)].filter((asset):asset is AssetMeta=>!!asset):[]);
 const visible=(id:ReferenceGroupId)=>category==='all'||category===id;
 const identityPhotos=refs(identityIds);
 const sourceIds=[state.draft.sourceId,...value.extraSourceIds??[]].filter((id):id is string=>!!id);
 const processed=preparationSlots.map(slot=>({...slot,assets:refs([value[`${slot.kind}Id`],
  ...(slot.kind==='white'?value.extraWhiteIds??[]:slot.kind==='decompose'?value.extraDecomposeIds??[]:[])])}));
 const liveSourceCount=sourceIds.filter(id=>live.has(id)).length;
 const readyProcessed=processed.filter(item=>item.assets.length>0);
 const checkedProcessed=readyProcessed.some(item=>value[item.kind]);
 const tools=<div className="g1-reference-tools" aria-label="素材工具">
  <button type="button" disabled={disabled} onClick={onCategoryReverse}><Icon name="crop" size={16}/>分类反推</button>
  {onColor&&<button type="button" onClick={onColor}><Icon name="image" size={16}/>色彩工作室</button>}
  {onStructure&&<button type="button" onClick={onStructure}><Icon name="grid" size={16}/>画面结构分析</button>}
 </div>;
 function inspect(asset:AssetMeta,label:string,opener=document.activeElement){
  preview?.({id:asset.id,alt:label,opener:opener instanceof HTMLElement?opener:undefined});
 }
 return <section className="g1-references" aria-label="参考素材">
  <div hidden={expanded}>
   <div className="g1-reference-filters" role="group" aria-label="参考素材分类">
    {categories.map(item=><button type="button" className="text-button" key={item.id} aria-pressed={category===item.id}
     onClick={()=>setCategory(item.id)}>{item.label}</button>)}
   </div>
   <div className="g1-reference-groups">
    <ReferenceGroup hidden={!visible('identity')} title="人物卡" count={card?1:0}
     switchControl={<Participation label="使用人物卡" checked={value.identity===true} disabled={disabled}
      onChange={identity=>onChange({identity})}/>}>
     <div className="g1-reference-person">
      <ImageButton className="g1-reference-photo" aria-label="预览人物卡" onClick={()=>{
       if(identityPhotos[0])inspect(identityPhotos[0],'人物卡');else onCharacters();
      }}>
       {identityPhotos[0]?<AssetImage id={identityPhotos[0].id} alt={card?.name??'人物卡'}/>:<Icon name="person" size={20}/>}
      </ImageButton>
      <div className="g1-reference-person-copy">
       {card&&<strong>{card.name}</strong>}
       {card&&<div className="g1-reference-chips">
        {card.sourceIds.length>0&&<span>主原照</span>}
        {card.versions.some(version=>version.confirmed)&&<span>三视图</span>}
        <span>{identityPhotos.length} 张参创图</span>
       </div>}
       {characterSelect??<button type="button" className="text-button" onClick={onCharacters}>选择人物</button>}
      </div>
     </div>
     {people}
    </ReferenceGroup>
    <ReferenceGroup hidden={!visible('sample')} title="样片参考" count={liveSourceCount}
     switchControl={<Participation label="使用样片参考" checked={value.source===true} disabled={disabled}
      onChange={source=>onChange({source})}/>}>
     <div className="g1-reference-strip" aria-label="本次样片">
      {sourceIds.map((id,index)=>{
       const asset=live.get(id),label=index===0?'主样片':`样片 ${index+1}`;
       return <div className="g1-reference-tile" key={id}>
        <ImageButton className="g1-reference-photo" data-selected={value.source&&!!asset} aria-label={'预览'+label}
         disabled={!asset} onClick={()=>{if(asset)inspect(asset,label);}}>
         {asset?<AssetImage id={id} alt={asset.name}/>:<span>图片不可用</span>}
        </ImageButton>
        <button className="g1-photo-remove" type="button" disabled={disabled} aria-label={index===0?'移除本次样片':`移除样片 ${index+1}`}
         onClick={index===0?onRemoveSource:()=>onChange({extraSourceIds:value.extraSourceIds?.filter(item=>item!==id)})}>
         <Icon name="close" size={12}/>
        </button>
        <small>{label}</small>
        {saveButton(asset,{slot:'source'})}
       </div>;
      })}
      <button type="button" className="g1-reference-photo g1-photo-add" aria-label="添加样片参考"
       disabled={disabled} onClick={onSource}><Icon name="plus" size={16}/>{!liveSourceCount&&'添加样片'}</button>
     </div>
     {sourceTools&&<div className="g1-reference-source-tools">{sourceTools}</div>}
    </ReferenceGroup>
    <ReferenceGroup hidden={!visible('preparation')} title="加工参考"
     count={processed.reduce((count,item)=>count+item.assets.length,0)}
     switchControl={<Participation label="加工参考参与生图" checked={checkedProcessed} disabled={disabled||!readyProcessed.length}
      onChange={active=>onChange(Object.fromEntries(readyProcessed.map(item=>[item.kind,active])))}/>}>
     <div className="g1-reference-strip g1-prepared-strip">
      {processed.map(({kind,label,reference,assets})=><div key={kind} className="g1-reference-tile">
       <ImageButton className="g1-reference-photo" data-selected={value[kind]&&assets.length>0}
        aria-label={'添加'+reference} disabled={disabled} onClick={()=>onReference(kind)}>
        {assets[0]?<AssetImage id={assets[0].id} alt={assets[0].name}/>:<Icon name="plus" size={16}/>}
       </ImageButton>
       <label className="g1-reference-use-label">
        <input type="checkbox" aria-label={'使用'+reference} checked={value[kind]===true}
         disabled={disabled||!value[kind]&&!assets.length} onChange={event=>onChange({[kind]:event.target.checked})}/>
        {label}
       </label>
       {assets[0]&&<button type="button" className="g1-photo-preview" aria-label={'预览'+reference}
        onClick={event=>inspect(assets[0],reference,event.currentTarget)}><Icon name="external" size={11}/></button>}
       {assets.length>1&&<small>{assets.length} 张</small>}
       {saveButton(assets[0],{slot:kind})}
      </div>)}
     </div>
     {processed.some(item=>item.assets.length>1)&&processedAssets}
    </ReferenceGroup>
    <ReferenceGroup hidden={!visible('other')} title="其他参考">
     {(value.otherReferences??[]).filter(group=>group.assetIds.length).map(group=><div key={group.name}>
      <small>{group.name}</small>
      <div className="g1-reference-strip">{refs(group.assetIds).map(asset=><div key={asset.id}>
       <ImageButton className="g1-reference-photo" aria-label={'预览'+group.name+'参考'} onClick={()=>inspect(asset,group.name)}>
        <AssetImage id={asset.id} alt={asset.name}/></ImageButton>
       {saveButton(asset,{slot:'other',group:group.name})}
      </div>)}</div>
     </div>)}
     {modificationReferences.length>0&&<ul className="g1-reference-purpose">{modificationReferences.map((item,index)=>{
      const asset=live.get(item.assetId);
      return <li key={item.assetId}>
       {asset?<ImageButton className="g1-reference-photo" aria-label={`预览修改参考 ${index+1}`}
        onClick={()=>inspect(asset,`修改参考 ${index+1}`)}><AssetImage id={asset.id} alt={asset.name}/></ImageButton>:
        <span>图片不可用</span>}
       <span>{item.instruction||'用途待填写'}</span>
      </li>;
     })}</ul>}
     {onOpenModificationReferences&&<button type="button" className="g1-reference-inline-action" onClick={onOpenModificationReferences}>
      <Icon name="plus" size={13}/>编辑修改参考
     </button>}
    </ReferenceGroup>
    <ReferenceGroup hidden={category!=='all'} title="专业工具">{tools}</ReferenceGroup>
   </div>
  </div>
  {expanded&&<ReferenceCatalogue category={category} onCategory={setCategory}
   assets={state.assets} groups={{identity:identityPhotos,sample:refs(sourceIds),preparation:processed.flatMap(item=>item.assets),
    other:refs(modificationReferences.map(item=>item.assetId))}}
   onSource={onSource} onCharacters={onCharacters} onChangeOther={onOpenModificationReferences}
   onReference={onReference} processed={processed} tools={tools} sourceTools={sourceTools}/>}
 </section>;
}

function ReferenceCatalogue({category,onCategory,assets,groups,onSource,onCharacters,onChangeOther,onReference,processed,tools,sourceTools}:{
 category:ReferenceGroupId;onCategory(category:ReferenceGroupId):void;
 assets:readonly AssetMeta[];groups:Record<Exclude<ReferenceGroupId,'all'>,readonly AssetMeta[]>;
 onSource():void;onCharacters():void;onChangeOther?:()=>void;onReference(kind:'white'|'sketch'|'decompose'):void;
 processed:readonly {kind:'white'|'sketch'|'decompose';assets:readonly AssetMeta[]}[];tools:ReactNode;sourceTools?:ReactNode;
}){
 const [query,setQuery]=useState('');
 const [selectedId,setSelectedId]=useState<string>();
 const [limit,setLimit]=useState(24);
 const [order,setOrder]=useState<'recent'|'name'>('recent');
 const library=category==='all'?assets:groups[category];
 const term=query.trim().toLocaleLowerCase();
 const results=library.filter(asset=>asset.deletedAt===undefined&&!isClassifiedAsset(asset)&&
  [asset.name,asset.collection,...asset.tags].some(text=>text.toLocaleLowerCase().includes(term)))
  .sort((left,right)=>order==='name'?left.name.localeCompare(right.name,'zh-CN'):right.createdAt-left.createdAt);
 const selected=results.find(asset=>asset.id===selectedId)??results[0];
 const stage=processed.find(item=>item.assets.some(asset=>asset.id===selected?.id));
 const next=category==='identity'?onCharacters:category==='other'?onChangeOther:category==='preparation'?stage&&(()=>onReference(stage.kind)):onSource;
 const action=category==='identity'?'打开人物卡':category==='other'?'编辑修改参考':category==='preparation'?'打开对应加工选择':'打开样片选择';
 return <div className="g1-reference-catalogue">
  <aside aria-label="参考分类">
   <h3>参考分类</h3>
   <div className="g1-reference-nav">{categories.map(item=><button type="button" key={item.id} aria-current={item.id===category?'true':undefined}
    onClick={()=>{onCategory(item.id);setLimit(24);}}><Icon name="image" size={14}/>{item.label}</button>)}</div>
   <h4>专业工具</h4>{tools}
  </aside>
  <section aria-label="素材浏览">
   <h3>素材浏览</h3>
   <div className="g1-reference-browser-tools">
    <input type="search" aria-label="搜索素材关键词" placeholder="搜索素材关键词" value={query}
     onChange={event=>{setQuery(event.target.value);setLimit(24);}}/>
    <select aria-label="素材排序" value={order} onChange={event=>setOrder(event.target.value==='name'?'name':'recent')}>
     <option value="recent">最近收录</option><option value="name">按名称</option>
    </select>
   </div>
   {results.length?<div className="g1-reference-browser-grid">{results.slice(0,limit).map(asset=><ImageButton key={asset.id}
    className="g1-reference-photo" aria-pressed={asset.id===selected?.id} aria-label={asset.name} onClick={()=>setSelectedId(asset.id)}>
    <AssetImage id={asset.id} alt={asset.name}/>
   </ImageButton>)}</div>:<p className="g1-reference-empty">没有匹配的本机图片。</p>}
   {results.length>limit&&<button type="button" className="button small" onClick={()=>setLimit(limit+24)}>显示更多</button>}
   {sourceTools&&<div className="g1-reference-source-tools">{sourceTools}</div>}
  </section>
  <aside aria-label="详情与选用">
   <h3>详情与选用</h3>
   {selected&&<><AssetImage key={selected.id} id={selected.id} full className="g1-reference-detail-image" alt={selected.name}/>
    <strong>{selected.name}</strong>
    <p className="muted">{selected.width} × {selected.height} · {dateLabel(selected.createdAt)}</p>
    {selected.tags.length>0&&<div className="g1-reference-chips">{selected.tags.map(tag=><span key={tag}>{tag}</span>)}</div>}
   </>}
   {next&&<button type="button" className="button small" onClick={next}>{action}</button>}
  </aside>
 </div>;
}
