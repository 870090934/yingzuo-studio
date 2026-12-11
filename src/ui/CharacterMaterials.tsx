import {useEffect,useState} from 'react';
import {characterMediaKinds,type CharacterMediaKind,type CharacterMediaMutation,type CharacterMediaReceipt,type CharacterMediaView} from '../shared/character-media';
import type {AssetMeta,CharacterCard} from '../shared/types';
import {dateLabel,rpc} from './api';
import {localMediaChoices} from './localAssetWorkbench';

const labels:Record<CharacterMediaKind,string>={'face':'面部','whole-body':'全身三面','headless-body':'无头身体','expression':'表情'};
const views=['正面','侧面','背面'];
const send=<T,>(request:object)=>rpc<T>('assetWorkbench.request',{request});
type Command=CharacterMediaMutation extends infer T? T extends CharacterMediaMutation? Omit<T,'cardId'|'cardUpdatedAt'|'revision'|'operationId'>:never:never;
type Sheet={id:string;revision:number;images:(string|null)[]};

export function CharacterMaterials({card,assets}:{card:CharacterCard;assets:readonly AssetMeta[]}) {
 const [open,setOpen]=useState(false),[view,setView]=useState<CharacterMediaView>();
 const [kind,setKind]=useState<CharacterMediaKind>('face'),[ids,setIds]=useState<string[]>([]);
 const [sheet,setSheet]=useState<Sheet>(),[reviewed,setReviewed]=useState(false);
 const [face,setFace]=useState(''),[body,setBody]=useState(''),[pairChecked,setPairChecked]=useState(false);
 const [operation,setOperation]=useState<string>(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const {id:cardId,updatedAt:cardUpdatedAt}=card;
 const slots=kind==='whole-body'?views:[labels[kind]];
 const choices=localMediaChoices(assets);
 const versions=view?.versions??[];
 const attention=versions.find(item=>item.id===sheet?.id);
 const faces=versions.filter(item=>item.kind==='face'&&item.available&&item.confirmed);
 const bodies=versions.filter(item=>item.kind==='headless-body'&&item.available&&item.confirmed);

 useEffect(()=>{
  if(!open)return;
  let active=true;
  const refresh=()=>{
   setSheet(undefined);setReviewed(false);setPairChecked(false);
   void send<CharacterMediaView>({op:'person.read',cardId}).then(value=>{
    if(active)setView(value);
   },error=>{if(active){setView(undefined);setMessage(error.message);}});
  };
  refresh();
  window.addEventListener('focus',refresh);
  return ()=>{active=false;window.removeEventListener('focus',refresh);};
 },[open,cardId,cardUpdatedAt]);

 async function perform(action:()=>Promise<void>){
  setBusy(true);setMessage('');
  try{await action();}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}
 }
 async function reload(){
  setSheet(undefined);setReviewed(false);setPairChecked(false);
  setView(await send<CharacterMediaView>({op:'person.read',cardId}));
 }
 async function inspect(version:CharacterMediaView['versions'][number],revision:number){
  setReviewed(false);setSheet(undefined);
  const images=await Promise.all(Array.from({length:version.imageCount},(_,index)=>
   send<string|null>({op:'person.image',cardId,versionId:version.id,index})));
  setSheet({id:version.id,revision,images});
 }
 async function finish(receipt:CharacterMediaReceipt,command?:Command){
  setOperation(undefined);setIds([]);
  await reload();
  setMessage(command?.kind==='stage'?'已登记候选。请核对图片并确认部件版本。':
   command?.kind==='combine'?'已保存面身部件组合':command?.kind==='confirm'?'已确认部件版本':'已读取原操作成功回执');
  if(command?.kind==='stage'){
   const fresh=await send<CharacterMediaView>({op:'person.read',cardId});
   const candidate=fresh.versions.find(item=>item.id===receipt.id);
   setView(fresh);
   if(candidate)await inspect(candidate,fresh.revision);
  }
 }
 async function mutate(command:Command,revision=view?.revision){
  if(revision===undefined)return;
  const operationId=crypto.randomUUID();
  setOperation(operationId);
  try{
   await finish(await send<CharacterMediaReceipt>({op:'person.mutate',mutation:{...command,cardId,cardUpdatedAt,revision,operationId}}),command);
  }catch(error){
   const receipt=await send<CharacterMediaReceipt|null>({op:'person.receipt',cardId,operationId}).catch(()=>undefined);
   if(receipt){await finish(receipt,command);return;}
   if(error instanceof Error&&'code' in error){setOperation(undefined);await reload().catch(()=>undefined);}
   throw error;
  }
 }

 return <details open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>人物部件版本</summary>
  <p className="muted">登记本地素材并逐版检查。参与创作的人物原照和三视图仍由上方粉框选择。</p>
  <fieldset disabled={!view||busy||!!operation}>
   <legend>登记部件候选</legend>
   <label>部件类型 <select value={kind} onChange={event=>{setKind(event.target.value as CharacterMediaKind);setIds([]);}}>
    {characterMediaKinds.map(value=><option key={value} value={value}>{labels[value]}</option>)}
   </select></label>
   {slots.map((label,index)=><label key={label}>{label}素材 <select value={ids[index]??''} onChange={event=>{
    const value=event.target.value;setIds(previous=>Array.from({length:slots.length},(_,slot)=>slot===index?value:previous[slot]??''));
   }}><option value="">请选择已有本地图</option>
    {choices.map(asset=><option key={asset.id} value={asset.id}>{asset.name} · {asset.id.slice(0,8)}</option>)}
   </select></label>)}
   <button type="button" className="button small" disabled={ids.length!==slots.length||ids.some(id=>!id)||new Set(ids).size!==slots.length}
    onClick={()=>void perform(()=>mutate({kind:'stage',mediaKind:kind,assetIds:ids}))}>登记候选</button>
  </fieldset>
  <h4>部件版本</h4>
  {view&&versions.length===0&&<p className="muted">暂无部件版本。</p>}
  <ul>{versions.map(item=><li key={item.id}>{labels[item.kind]} · {dateLabel(item.createdAt)} · {item.id.slice(0,8)} · {item.confirmed?'已确认':'待确认'}{' · '}
   <button type="button" className="text-button" disabled={busy||!!operation||!item.available} onClick={()=>void perform(()=>inspect(item,view!.revision))}>
    {item.available?'查看部件图片':'图片不可用'}
   </button></li>)}</ul>
  {sheet&&attention&&<div aria-label="部件图片核对">
   <div className="source-grid">{sheet.images.map((url,index)=><figure key={index}>
    {url?<img src={url} alt={attention.kind==='whole-body'?views[index]:labels[attention.kind]} width={144}/>:<span>图片不可用</span>}
    {attention.kind==='whole-body'&&<figcaption>{views[index]}</figcaption>}
   </figure>)}</div>
   {!attention.confirmed&&<><label className="check"><input type="checkbox" checked={reviewed} disabled={sheet.images.some(url=>!url)} onChange={event=>setReviewed(event.target.checked)}/>已核对人物归属、部件类型和视角</label>
    <button type="button" className="primary small" disabled={busy||!!operation||!reviewed||sheet.revision!==view?.revision} onClick={()=>void perform(()=>mutate({kind:'confirm',versionId:attention.id,reviewed:true},sheet.revision))}>确认部件版本</button></>}
  </div>}
  <fieldset disabled={!view||busy||!!operation}>
   <legend>面身部件组合</legend>
   <label>已确认面部版本 <select value={face} onChange={event=>{setFace(event.target.value);setPairChecked(false);}}>
    <option value="">请选择面部</option>{faces.map(item=><option key={item.id} value={item.id}>{dateLabel(item.createdAt)} · {item.id.slice(0,8)}</option>)}
   </select></label>
   <label>已确认无头身体版本 <select value={body} onChange={event=>{setBody(event.target.value);setPairChecked(false);}}>
    <option value="">请选择无头身体</option>{bodies.map(item=><option key={item.id} value={item.id}>{dateLabel(item.createdAt)} · {item.id.slice(0,8)}</option>)}
   </select></label>
   <label className="check"><input type="checkbox" checked={pairChecked} onChange={event=>setPairChecked(event.target.checked)}/>已核对这两个部件版本</label>
   <button type="button" className="button small" disabled={!pairChecked||!faces.some(item=>item.id===face)||!bodies.some(item=>item.id===body)}
    onClick={()=>void perform(()=>mutate({kind:'combine',faceVersionId:face,bodyVersionId:body,reviewed:true}))}>保存部件组合</button>
  </fieldset>
  {!!view?.compositions.length&&<ul>{view.compositions.map(item=><li key={item.id}>面部 {item.faceVersionId.slice(0,8)} · 身体 {item.bodyVersionId.slice(0,8)} · {item.available?'部件齐全':'部件不可用'}</li>)}</ul>}
  {operation&&<button type="button" className="text-button" disabled={busy} onClick={()=>void perform(async()=>{
   const receipt=await send<CharacterMediaReceipt|null>({op:'person.receipt',cardId,operationId:operation});
   if(receipt)await finish(receipt);else setMessage('尚无原操作的成功回执，请继续核对。');
  })}>核对原部件操作</button>}
  {message&&<p role="status">{message}</p>}
 </details>;
}
