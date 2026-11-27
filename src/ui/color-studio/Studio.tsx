import {useEffect,useRef,useState} from 'react';
import {downloadBlob,rpc} from '../api';
import {type PaletteColor} from '../../shared/palette';
import {type Color,type Palette,weights,swatch,palette,colorName,uid} from '../../shared/color/color';
import {makeAsset,encodeAsset,decodeAsset,type StudioAsset} from '../../shared/color/assets';
import {checkImage} from '../../shared/color/image-bounds';
import {fullRegion} from '../../shared/color/analysis';
import {neutralRecipe,gradingText,type Recipe} from '../../shared/color/grading';
import {paletteText} from '../../shared/color/perceptual';
import {type Target} from '../../shared/color/mapping';
import {Designer,presets} from './Designer';
import {ParameterColor} from './ParameterColor';
import {LinkPanel} from './LinkPanel';
import {SourcePicker,type Source} from './SourcePicker';
import {CreationBar,type CreationHost} from './CreationBar';
import {Photo} from './Photo';

export type StudioResult={kind:'single';value:{hex:string;alpha:number;colorSpace:'srgb'};palette:Palette;id:string}|{kind:'palette';palette:Palette;picks:Record<string,string>}|{kind:'recipe';recipe:Recipe;text:string};
type Props={initialScheme?:string;extractOnLoad?:boolean;creation?:CreationHost;initialPage?:'配色设计'|'图片分析'|'摄影调色';sourceId?:string;targets?:Target[];focusTarget?:string;allowRecipe?:boolean;mainPalette?:boolean;initialPalette?:Palette;onApply?:(v:StudioResult)=>void;onClose:()=>void;startPhoto?:boolean;initialRecipe?:Recipe};
const tabs=['配色设计','图片分析','摄影调色','我的色库','色彩应用'] as const;
export function Studio({initialScheme,extractOnLoad,creation,initialPage,mainPalette,sourceId,targets=[],focusTarget,allowRecipe=false,initialPalette,initialRecipe,onApply,onClose,startPhoto}:Props){
 const [tab,setTab]=useState<typeof tabs[number]>(initialPage??(startPhoto?'图片分析':initialRecipe?'摄影调色':'配色设计')),[p,setP]=useState<Palette>(()=>structuredClone(initialPalette??presets[0])),[active,setActive]=useState(p.colors[0].id);
 const [r,setR]=useState<Recipe>(()=>structuredClone(initialRecipe??neutralRecipe())),past=useRef<Recipe[]>([]),future=useRef<Recipe[]>([]),gesture=useRef(false),captured=useRef(false);
 const [blob,setBlob]=useState<Blob>(),[name,setName]=useState(''),[source,setSource]=useState(sourceId),[sources,setSources]=useState<Source[]>([]),[legacy,setLegacy]=useState<PaletteColor[]>([]),[region,setRegion]=useState(fullRegion),[msg,note]=useState('');
 const [assets,setAssets]=useState<StudioAsset[]>([]),[record,setRecord]=useState<StudioAsset>(),[assetName,setAssetName]=useState('我的配色'),[tags,setTags]=useState(''),[filter,setFilter]=useState(''),[stars,setStars]=useState(false),[assetKind,setAssetKind]=useState<'palette'|'recipe'|'lut'>('palette');
 const [link,setLink]=useState<'配置器'|'摄影方案'|undefined>(initialScheme?'摄影方案':undefined);
 const [extracted,setExtracted]=useState<Palette>();
 const extractOnce=useRef(extractOnLoad);
 const [legacyCount,setLegacyCount]=useState(0),[compact,setCompact]=useState(false);
 const [importAssets,setImportAssets]=useState<StudioAsset[]>([]);
 const [picks,setPicks]=useState<Record<string,string>>(()=>focusTarget?{[focusTarget]:p.colors[0].id}:{}),[output,setOutput]=useState<'single'|'palette'|'recipe'>(allowRecipe&&initialRecipe?'recipe':focusTarget?'single':'palette');
 const previousPalettes=useRef<Palette[]>([]),nextPalettes=useRef<Palette[]>([]);
 const pending=useRef({palette:false,recipe:false});const dirty=useRef(false),focus=useRef<HTMLButtonElement>(null),sourceRequest=useRef(0);
 const load=async()=>{setAssets(await rpc<StudioAsset[]>('studio.colors.list'));setLegacyCount((await rpc<PaletteColor[][]>('studio.colors.originals')).length);};
 const error=(e:unknown)=>note(e instanceof Error?e.message:String(e));
 useEffect(()=>{void rpc<Source[]>('studio.colors.sources').then(setSources).catch(error);void load().catch(error);const prev=document.activeElement as HTMLElement;focus.current?.focus();return ()=>prev?.focus?.();},[]);
 useEffect(()=>{setLegacy([]);if(!source)return;setBlob(undefined);let live=true;const seq=++sourceRequest.current;
  void rpc<PaletteColor[]>('asset.palette',{id:source}).then(colors=>{if(live&&seq===sourceRequest.current)setLegacy(colors);}).catch(()=>{});
  rpc<{url:string}>('asset.colorSource',{id:source}).then(v=>fetch(v.url)).then(v=>v.blob()).then(async b=>{await checkImage(b);if(live&&seq===sourceRequest.current){setBlob(b);setName(sources.find(a=>a.id===source)?.name??'当前样片');}}).catch(e=>{if(live)error(e);});return ()=>{live=false;};
 },[source]);
 const activeSource=useRef(source);activeSource.current=source;
 useEffect(()=>{
  if(new URL(location.href).searchParams.get('tool')!=='color-studio')return;
  let live=true,lastRequest='';
  function incoming(value:unknown){
   if(!live||!value||typeof value!=='object'||!('request' in value)||typeof value.request!=='string'||lastRequest===value.request||!('sourceId' in value)||typeof value.sourceId!=='string')return;
   lastRequest=value.request;const next=value.sourceId;if(!next||next===activeSource.current)return;
   if(dirty.current&&!window.confirm('载入新样片并保留当前配色和调色编辑？'))return;
   activeSource.current=next;setSource(next);setRegion({...fullRegion});setTab('图片分析');
  }
  const listener=(changes:Record<string,chrome.storage.StorageChange>,area:string)=>{if(area==='session')incoming(changes.colorStudioIncoming?.newValue);};
  chrome.storage.onChanged.addListener(listener);
  void Promise.all([chrome.windows.getCurrent(),chrome.storage.session.get(['colorStudioWindow','colorStudioIncoming'])]).then(([w,v])=>{if(!lastRequest&&w.id===v.colorStudioWindow)incoming(v.colorStudioIncoming);}).catch(error);
  return ()=>{live=false;chrome.storage.onChanged.removeListener(listener);};
 },[]);
 const [leave,setLeave]=useState(false);
 const session=useRef(0),versions=useRef({palette:0,recipe:0}),writing=useRef(false);
 const close=()=>{if(dirty.current)setLeave(true);else onClose();};
 function history(kind:'palette'|'recipe',redo:boolean){
  const isPalette=kind==='palette',back=isPalette?previousPalettes.current:past.current,forward=isPalette?nextPalettes.current:future.current;
  if(!(redo?forward:back).length)return;
  if(isPalette){const pool=redo?nextPalettes:previousPalettes,opposite=redo?previousPalettes:nextPalettes;opposite.current.push(p);const next=pool.current.pop()!;setP(next);if(!next.colors.some(c=>c.id===active))setActive(next.colors[0].id);}
  else{const pool=redo?future:past,opposite=redo?past:future;opposite.current.push(r);setR(pool.current.pop()!);}
  versions.current[kind]++;pending.current[kind]=true;dirty.current=true;
 }
 useEffect(()=>{const end=()=>{gesture.current=false;captured.current=false;};const key=(e:KeyboardEvent)=>{
  if(e.isComposing||e.defaultPrevented)return;
  const dialogs=document.querySelectorAll('dialog[open]');if(dialogs.length&&!dialogs[dialogs.length-1].contains(focus.current))return;
  if(e.key==='Escape'&&document.querySelector('.cs-hero-palette [data-moving]'))return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(leave)setLeave(false);else if(link)setLink(undefined);else close();return;}
  const el=e.target as HTMLElement;if((el.isContentEditable||el.closest('textarea,input:not([type=range]):not([type=checkbox]),[contenteditable=true]'))||!e.ctrlKey||e.altKey||link||leave)return;
  const k=e.key.toLowerCase();if((tab==='配色设计'||tab==='摄影调色')&&(k==='z'||k==='y')){e.preventDefault();e.stopImmediatePropagation();history(tab==='配色设计'?'palette':'recipe',k==='y'||e.shiftKey);}
 };const unload=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue='';}};window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);window.addEventListener('keydown',key,true);window.addEventListener('beforeunload',unload);return ()=>{window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('keydown',key,true);window.removeEventListener('beforeunload',unload);};});
 function editPalette(v:Palette){versions.current.palette++;pending.current.palette=true;dirty.current=true;if(!gesture.current||!captured.current){previousPalettes.current=[...previousPalettes.current.slice(-29),p];captured.current=true;}nextPalettes.current=[];setP(v);}
 function editRecipe(next:Recipe){versions.current.recipe++;pending.current.recipe=true;dirty.current=true;if(!gesture.current||!captured.current){past.current=[...past.current.slice(-29),r];captured.current=true;}future.current=[];setR(next);}
 const color=p.colors.find(c=>c.id===active)??p.colors[0];
 function receive(a:StudioAsset){if(dirty.current&&!window.confirm('载入资产并替换当前编辑？'))return;session.current++;previousPalettes.current=[];nextPalettes.current=[];past.current=[];future.current=[];setRecord(a);setAssetName(a.name);setTags(a.tags.join('，'));setSource(a.sourceId);setAssetKind(a.data.kind);
  if(a.data.kind==='palette'){setP(structuredClone(a.data.palette));setActive(a.data.palette.colors[0].id);setTab('配色设计');}else{setR(a.data.kind==='lut'?{...r,lut:structuredClone(a.data.lut)}:structuredClone(a.data.recipe));past.current=[];future.current=[];setTab('摄影调色');}pending.current[a.data.kind==='palette'?'palette':'recipe']=false;dirty.current=pending.current.recipe||pending.current.palette;}
 async function save(asNew:boolean,kind=assetKind,explicitTitle=assetName){if(writing.current)return false;writing.current=true;const generation=session.current,key=kind==='palette'?'palette':'recipe',version=versions.current[key];try{const title=explicitTitle.trim();if(!title)throw Error('请填写资产名称');
  if(kind==='lut'&&!r.lut)throw Error('请先在摄影调色中打开 CUBE LUT');
  const data:StudioAsset['data']=kind==='lut'?{kind:'lut',lut:r.lut!}:kind==='palette'?{kind:'palette',palette:{...structuredClone(p),name:title}}:{kind:'recipe',recipe:r};
  if(data.kind==='palette'&&!weights(data.palette.colors))throw Error('全部权重为零');
  const next=makeAsset(title,data,tags.split(/[,，]/).map(s=>s.trim()).filter(Boolean),source);
  if(!asNew&&record&&record.data.kind===kind){next.id=record.id;next.revision=record.revision;next.favorite=record.favorite;}
  const saved=await rpc<StudioAsset>('studio.colors.save',{asset:next});await load();
  if(generation!==session.current)return false;setRecord(saved);
  const unchanged=versions.current[key]===version;if(unchanged&&kind!=='lut')pending.current[key]=false;
  dirty.current=pending.current.recipe||pending.current.palette;note(unchanged?'已保存「'+title+'」':'已保存提交时版本，后续编辑仍待保存');return unchanged;
 }catch(e){error(e);return false;}finally{writing.current=false;}}
 function changeTab(t:typeof tab){if(t==='我的色库'&&tab==='摄影调色')setAssetKind('recipe');if(t==='我的色库'&&tab==='配色设计')setAssetKind('palette');if(t==='色彩应用'&&allowRecipe&&tab==='摄影调色')setOutput('recipe');setTab(t);note('');}
 const choose=(result:StudioResult)=>{dirty.current=false;onApply?.(result);};
 const selectedPicks=Object.fromEntries(Object.entries(picks).filter(([id,c])=>targets.some(t=>t.target_id===id&&!t.locked)&&p.colors.some(x=>x.id===c)));
 return <main className="cs-studio" onPointerDownCapture={()=>{gesture.current=true;captured.current=false;}} onPointerUpCapture={()=>gesture.current=false} onPointerCancelCapture={()=>gesture.current=false}>
 <header className="cs-top"><div><strong>映作</strong><span>色彩工作室</span></div><nav aria-label="工作室页面">{tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>changeTab(t)}>{t}</button>)}</nav><button ref={focus} onClick={close}>关闭</button></header>
 {leave&&<div className="cs-review" role="alertdialog" aria-label="未保存的色彩编辑"><strong>关闭前保存当前编辑？</strong><button onClick={async()=>{if(pending.current.palette&&!await save(true,'palette',p.name))return;if(pending.current.recipe&&!await save(true,'recipe',assetName+' · 调色'))return;if(!dirty.current)onClose();}}>保存并关闭</button><button onClick={()=>{dirty.current=false;onClose();}}>放弃并关闭</button><button onClick={()=>setLeave(false)}>继续编辑</button></div>}
 {tab==='配色设计'&&<Designer saved={assets.flatMap(a=>a.data.kind==='palette'?[{...a.data.palette,id:a.id}]:[])} p={p} set={editPalette} active={active} select={setActive} notice={note}/>}
 {(tab==='图片分析'||tab==='摄影调色')&&<div className="cs-source-strip"><SourcePicker sources={sources} active={source} onPick={(id,asset)=>{if(asset)setSources(list=>list.some(a=>a.id===id)?list:[...list,asset]);if(dirty.current)note('已选择样片，当前配色和调色编辑已保留');setSource(id);setExtracted(undefined);setRegion({...fullRegion});return true;}}/>{legacy.length>0&&<button onClick={()=>{editPalette(palette(legacy.map(c=>({...swatch(c.hex),role:'',legacyRole:c.role,sourcePercent:c.percent})),name+' · 快速色卡'));changeTab('配色设计');}}>采用旧版快速色卡 · {legacy.length} 色</button>}</div>}
 {(tab==='图片分析'||tab==='摄影调色')&&<Photo onAnalysis={v=>{setExtracted(v);if(v&&extractOnce.current){extractOnce.current=false;editPalette(v);setActive(v.colors[0].id);changeTab('配色设计');}}} key={tab} grading={tab==='摄影调色'} region={region} setRegion={setRegion} blob={blob} name={name} setFile={async f=>{if(dirty.current&&!window.confirm('切换图源并保留当前配色和调色编辑？'))return;const seq=++sourceRequest.current;try{await checkImage(f);}catch(err){error(err);return;}if(seq!==sourceRequest.current)return;setSource(undefined);setRegion({...fullRegion});setBlob(f);setName(f.name);}} recipe={r} change={editRecipe} notice={note} onPalette={v=>{editPalette(v);setActive(v.colors[0].id);changeTab('配色设计');}} onPick={hex=>{if(color.locked){note('当前色块已锁定');return;}editPalette({...p,colors:p.colors.map(c=>c.id===color.id?{...c,hex}:c)});changeTab('配色设计');}} history={<div className="cs-actions"><button disabled={!past.current.length} onClick={()=>{history('recipe',false);}}>撤销调色</button><button disabled={!future.current.length} onClick={()=>{history('recipe',true);}}>重做</button></div>}/>}
 {tab==='我的色库'&&<div className="cs-library"><section><h2>保存当前编辑</h2><div className="cs-fields"><label>资产名称<input value={assetName} onChange={e=>setAssetName(e.target.value)}/></label><label>类型<select value={assetKind} onChange={e=>setAssetKind(e.target.value as typeof assetKind)}><option value="palette">设计配色</option><option value="recipe">摄影调色配方</option><option value="lut">3D LUT</option></select></label><label>标签<input value={tags} placeholder="以逗号分隔" onChange={e=>setTags(e.target.value)}/></label></div>
 <button onClick={()=>void save(true)}>另存新资产</button>{record&&record.data.kind===assetKind&&<button onClick={()=>void save(false)}>更新原资产 v{record.revision}</button>}</section>
 <section><h2>个人色彩资产</h2><div className="cs-actions"><input aria-label="搜索色库" placeholder="搜索名称、来源或标签" value={filter} onChange={e=>setFilter(e.target.value)}/><label><input type="checkbox" checked={stars} onChange={e=>setStars(e.target.checked)}/>仅收藏</label><button onClick={()=>void load().catch(error)}>刷新</button><button onClick={()=>downloadBlob(new Blob([JSON.stringify({schemaVersion:2,assets:assets.map(encodeAsset)})]),'映作色彩资产库.json')}>导出色库</button>
 {legacyCount>0&&<button onClick={async()=>{try{const favorites=await rpc('studio.colors.originals');downloadBlob(new Blob([JSON.stringify({favoritePalettes:favorites},null,2)]),'映作迁移前色卡收藏.json');}catch(e){error(e);}}}>导出迁移前收藏</button>}<label>导入色库<input type="file" accept=".json" onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>32*1024*1024)throw Error('文件太大');const v=JSON.parse(await f.text());if(v.schemaVersion!==2||!Array.isArray(v.assets)||v.assets.length>1000)throw Error('未知资产库格式');setImportAssets(v.assets.map(decodeAsset));}catch(err){error(err);}}}/></label></div>
 {importAssets.length>0&&<div className="cs-review">{importAssets.map(a=>a.name).join('、')}<button onClick={async()=>{try{await rpc('studio.colors.import',{assets:importAssets});setImportAssets([]);await load();note('已导入为独立副本');}catch(e){error(e);}}}>确认导入 {importAssets.length} 项</button><button onClick={()=>setImportAssets([])}>取消</button></div>}
 {assets.filter(a=>(!stars||a.favorite)&&[a.name,...a.tags,a.sourceId??''].join(' ').includes(filter)).map(a=><article key={a.id}><div><strong>{a.name}</strong><small>{a.sourceId&&!sources.some(x=>x.id===a.sourceId)?'来源图片不可用 · ':''}{a.data.kind==='lut'?'3D LUT':a.data.kind==='recipe'?'摄影配方':'配色'} · v{a.revision} · {a.tags.join(' / ')}</small></div>
 {a.data.kind==='palette'&&<div className="cs-band">{a.data.palette.colors.map(c=><i key={c.id} style={{background:c.hex,flex:1}}/>)}</div>}<div className="cs-actions"><button onClick={()=>receive(a)}>载入</button><button onClick={async()=>{try{await rpc('studio.colors.save',{asset:{...a,favorite:!a.favorite}});await load();}catch(e){error(e);}}}>{a.favorite?'取消收藏':'收藏'}</button>
 <button onClick={async()=>{if(!window.confirm('删除「'+a.name+'」？'))return;try{await rpc('studio.colors.delete',{id:a.id,revision:a.revision});await load();}catch(e){error(e);}}}>删除</button></div></article>)}</section></div>}
 {tab==='色彩应用'&&<section className="cs-apply"><h2>{onApply?'核对目标与修改':'提示词与色彩用途'}</h2>
 {onApply?<><select aria-label="应用方式" value={output} onChange={e=>setOutput(e.target.value as typeof output)}>{focusTarget&&<option value="single">单色 · 指定参数</option>}<option value="palette">配色 · 分区映射</option>{allowRecipe&&<option value="recipe">摄影调色配方</option>}</select>
 {mainPalette&&<p>将「{p.name}」的颜色、角色和相对主次加入本次生成，可在工作台移除。</p>}{output==='recipe'?<p>{gradingText(r)||(r.lut?'此 LUT 已用于本地像素预览，可另存调色图。仅含 LUT 的配方没有可追加的文字调色指令。':'当前为恒等配方')}</p>:targets.filter(t=>output==='palette'||t.target_id===focusTarget).map(t=><label key={t.target_id}>{t.label} · {t.before}{t.locked?' · 已锁定':''}{output==='single'?<strong> → {color.name||colorName(color.hex)} {color.hex}</strong>:<select disabled={t.locked} value={selectedPicks[t.target_id]??''} onChange={e=>setPicks({...picks,[t.target_id]:e.target.value})}><option value="">保留原设定</option>{p.colors.map(c=><option key={c.id} value={c.id}>{c.name||colorName(c.hex)} {c.hex}</option>)}</select>}</label>)}
 <button className="cs-primary" disabled={!weights(p.colors)&&output!=='recipe'||output==='single'&&!targets.some(t=>t.target_id===focusTarget&&!t.locked)||output==='palette'&&!mainPalette&&!Object.keys(selectedPicks).length||output==='recipe'&&(!gradingText(r)||targets.some(t=>t.locked))} onClick={()=>choose(output==='recipe'?{kind:'recipe',recipe:structuredClone(r),text:gradingText(r)}:output==='single'?{kind:'single',value:{hex:color.hex,colorSpace:'srgb',alpha:color.alpha??1},palette:p,id:color.id}:{kind:'palette',palette:p,picks:selectedPicks})}>{mainPalette?'使用这套配色生成':'确认应用到参数'}</button></>:
 <><p>在光影或画质配置器的颜色参数行打开工作室，可将结果应用到对应目标。</p><label>提示词格式<select value={compact?'compact':'full'} onChange={e=>setCompact(e.target.value==='compact')}><option value="full">完整提示词</option><option value="compact">精简提示词</option></select></label><textarea readOnly aria-label="配色提示词" value={weights(p.colors)?paletteText(p,compact):'权重总和为零'}/><button disabled={!weights(p.colors)} onClick={()=>void navigator.clipboard.writeText(paletteText(p,compact)).then(()=>note('已复制配色提示词')).catch(error)}>复制配色提示词</button>{gradingText(r)&&<p>{gradingText(r,compact)}</p>}</>}</section>}
 {link&&<LinkPanel initialScheme={initialScheme} key={link} kind={link} p={tab==='图片分析'&&extracted?extracted:p} r={r} onRecipe={v=>{editRecipe(v);changeTab('摄影调色');setLink(undefined);}} onPalette={v=>{editPalette(v);setActive(v.colors[0].id);changeTab('配色设计');setLink(undefined);}} onClose={()=>setLink(undefined)} notice={note}/>}
 {creation&&<CreationBar key={'apply-'+tab} host={creation} palette={tab==='图片分析'?(blob?extracted:undefined):p} recipe={tab==='摄影调色'||tab==='我的色库'&&assetKind!=='palette'?r:undefined} notice={note}><button onClick={()=>setLink('配置器')}>应用到配置器</button><button onClick={()=>setLink('摄影方案')}>保存方案</button></CreationBar>}
 <footer role="status">{tab==='配色设计'&&<div className="cs-actions"><button disabled={!previousPalettes.current.length} onClick={()=>{history('palette',false);}}>撤销配色</button><button disabled={!nextPalettes.current.length} onClick={()=>{history('palette',true);}}>重做配色</button></div>}{msg||p.name+' · '+p.colors.length+' 色'}{tab!=='色彩应用'&&onApply&&<button onClick={()=>changeTab('色彩应用')}>预览应用</button>}</footer></main>;
}
export function openStudioWindow(sourceId?:string){void rpc('studio.colors.open',{sourceId}).catch(e=>window.alert(e.message));}
export function StudioDialog(props:Props){const ref=useRef<HTMLDialogElement>(null);const [expanded,setExpanded]=useState<Palette>();const target=props.targets?.find(t=>t.target_id===props.focusTarget);const quick=!!target&&!expanded;useEffect(()=>{ref.current?.showModal();},[]);return <dialog className={'cs-dialog'+(quick?' cs-mini-dialog':'')} ref={ref} onCancel={e=>{e.preventDefault();e.stopPropagation();if(quick)props.onClose();}}>{quick&&target?<ParameterColor label={target.label} current={target.before} initial={props.initialPalette} onClose={props.onClose} onMore={setExpanded} onApply={(p,id)=>{const c=p.colors.find(v=>v.id===id)!;props.onApply?.({kind:'single',palette:p,id,value:{hex:c.hex,alpha:c.alpha??1,colorSpace:'srgb'}});}}/>:<Studio {...props} initialPalette={expanded??props.initialPalette}/>}</dialog>;}
