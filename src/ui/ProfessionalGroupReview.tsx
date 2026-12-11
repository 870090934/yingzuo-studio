import {useLayoutEffect,useRef,useState} from 'react';
import type {ProfessionalMixRow,ProfessionalMixSource} from '../shared/professional-mix';
import type {GroupReceipt,GroupTicket} from '../shared/professional-group';
import type {Template} from '../shared/types';
import {rpc} from './api';

type Visit={visitId:string;creationKey:string;draftRevision:number;rows:ProfessionalMixRow[];currentOutputRatio:string;outputRatios:Record<string,string|null>};
type Pointer={operationId:string;intentDigest:string;creationKey:string;sources:ProfessionalMixSource[]};
const call=<T,>(request:object)=>rpc<T>('professionalMix.group',{request});
function journal(key:string):Pointer[]{
 try{return JSON.parse(sessionStorage.getItem(key)??'[]');}catch{return [];}
}

export function ProfessionalGroupReview({recipe,templates}:{recipe:Template;templates:readonly Template[]}){
 const [aux,setAux]=useState('');
 const [visit,setVisit]=useState<Visit>(),[choice,setChoice]=useState<Record<string,string>>({});
 const [winners,setWinners]=useState<Record<string,string>>({});
 const [ticket,setTicket]=useState<GroupTicket>(),[receipt,setReceipt]=useState<GroupReceipt>();
 const [withdraw,setWithdraw]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const active=useRef<Visit|undefined>(undefined),epoch=useRef(0);
 const key='yz:professional-group:'+recipe.id+':'+recipe.version;
 const [history,setHistory]=useState(()=>journal(key));
 const options=templates.filter(t=>!t.deletedAt&&t.id!==recipe.id&&t.kind==='generation'&&t.photography);
 const other=options.find(t=>t.id===aux);
 const sources:ProfessionalMixSource[]=[{id:recipe.id,version:recipe.version,role:'main'},
  ...(other?[{id:other.id,version:other.version,role:'auxiliary' as const}]:[])];
 const scopeKey=JSON.stringify(sources);
 useLayoutEffect(()=>{
  ++epoch.current;setVisit(undefined);setChoice({});setWinners({});setTicket(undefined);setReceipt(undefined);setWithdraw([]);setBusy(false);
  return ()=>{++epoch.current;const id=active.current?.visitId;active.current=undefined;if(id)void call({op:'close',visitId:id}).catch(()=>{});};
 },[scopeKey]);
 async function run(work:(live:()=>boolean)=>Promise<void>){
  const current=++epoch.current,live=()=>current===epoch.current;
  setBusy(true);setMessage('');
  try{await work(live);}catch(e){if(live())setMessage(e instanceof Error?e.message:'组合操作失败');}
  finally{if(live())setBusy(false);}
 }
 async function open(live:()=>boolean){
  const v=await call<Visit>({op:'open',sources});
  if(!live()){void call({op:'close',visitId:v.visitId}).catch(()=>{});throw Error('选择已变化');}
  active.current=v;setVisit(v);setChoice({});setWinners({});setTicket(undefined);setReceipt(undefined);setWithdraw([]);return v;
 }
 function remember(list:Pointer[]){sessionStorage.setItem(key,JSON.stringify(list));setHistory(list);}
 const selected=Object.values(choice).filter(Boolean);
 const selectedRows=visit?.rows.filter(row=>selected.includes(row.key))??[];
 const conflicts=selectedRows.filter(row=>row.status==='conflict');
 const ratioRow=selectedRows.find(row=>row.target.owner==='camera_variation'&&row.target.field==='aspect_ratio');
 const ratioOption=ratioRow&&(ratioRow.selectedOption??winners[ratioRow.key]);
 const mappedRatio=ratioOption&&visit?.outputRatios[ratioOption];
 const ready=(!ratioOption||!!mappedRatio)&&selectedRows.length===2&&conflicts.every(row=>row.options.some(option=>option.id===winners[row.key]));
 async function preview(live:()=>boolean){
  if(!visit||!ready)return;
  const resolutions=Object.fromEntries(conflicts.map(row=>[row.key,winners[row.key]]));
  const participating=sources.flatMap(s=>{
   const targets=selectedRows.filter(r=>r.options.some(o=>o.sources.some(x=>x.id===s.id))).map(r=>r.target);
   return targets.length?[{...s,targets}]:[];
  });
  const t=await call<GroupTicket>({op:'preview',visitId:visit.visitId,request:{scope:'single',creationKey:visit.creationKey,
   draftRevision:visit.draftRevision,sources:participating,selected,resolutions}});
  if(live())setTicket(t);
 }
 async function confirm(live:()=>boolean){
  if(!visit||!ticket)return;
  const operationId=crypto.randomUUID(),intentDigest=ticket.intentDigest;
  const pointer={operationId,intentDigest,creationKey:visit.creationKey,sources};
  remember([...journal(key),pointer]);setTicket(undefined);
  const result=await call<{state:'recorded';receipt:GroupReceipt}|{state:'rejected';reason:string}>({op:'confirm',visitId:visit.visitId,
   confirmation:{action:ticket.action,operationId,intentDigest,token:ticket.token}});
  if(result.state==='rejected'){remember(journal(key).filter(p=>p.operationId!==operationId));throw Error(result.reason);}
  if(live()){setReceipt(result.receipt);setWithdraw([]);setMessage('组合事务已保存');}
 }
 return <section aria-label="镜头与光影组合">
  <h4>镜头与光影组合</h4>
  <label>辅助方案<select value={aux} disabled={busy||!!ticket} onChange={e=>setAux(e.target.value)}>
   <option value="">仅使用当前方案</option>{options.map(t=><option key={t.id} value={t.id}>{t.name} · v{t.version}</option>)}</select></label>
  <button type="button" disabled={busy||!!ticket} onClick={()=>void run(openAndShow)}>读取可组合字段</button>
  {visit&&!receipt&&!ticket&&<>{(['camera_variation','lighting'] as const).map(owner=><label key={owner}>{owner==='lighting'?'光影字段':'镜头字段'}
   <select value={choice[owner]??''} disabled={busy} onChange={e=>{setChoice({...choice,[owner]:e.target.value});setWinners(previous=>({...previous,[choice[owner]]:''}));}}><option value="">请选择</option>
   {visit.rows.filter(r=>r.target.owner===owner).map(r=><option key={r.key} disabled={r.status!=='available'&&r.status!=='conflict'} value={r.key}>{r.label} · {r.status==='conflict'?'需选择来源':r.selectedOption??r.status}</option>)}</select></label>)}
   {conflicts.map(row=><label key={row.key}>{row.label}采用值
    <select value={winners[row.key]??''} disabled={busy} onChange={e=>setWinners({...winners,[row.key]:e.target.value})}>
     <option value="">请选择本次采用的值</option>
     {row.options.map(option=><option key={option.id} value={option.id}>{option.label} · {option.sources.map(s=>s.name+' v'+s.version).join('、')}</option>)}
    </select></label>)}
   {ratioOption&&<p>{mappedRatio?'输出画幅 '+visit.currentOutputRatio+' → '+mappedRatio:
    (ratioRow?.options.find(option=>option.id===ratioOption)?.label??ratioOption)+' 仅登记为镜头描述，当前输出画幅 '+visit.currentOutputRatio+'。请选择可用于输出的画幅。'}</p>}
   <button type="button" disabled={busy||!ready} onClick={()=>void run(preview)}>核对两项差异</button></>}
  {ticket&&<><ul>{ticket.changes.map(c=><li key={c.effectId}>{c.owner} / {c.field} · {c.before.join('、')||'空'} → {c.after.join('、')||'空'}{c.ratio&&(' · 输出画幅 '+c.ratio.before+' → '+c.ratio.after)} · {c.afterSources.map(s=>s.id+' v'+s.version).join('、')}</li>)}</ul>
   <button type="button" disabled={busy} onClick={()=>void run(confirm)}>{ticket.action==='apply'?'确认采用组合':'确认撤销所选来源'}</button>
   <button type="button" disabled={busy} onClick={()=>void run(async live=>{await call({op:'cancel',visitId:visit!.visitId});if(live())setTicket(undefined);})}>取消核对</button></>}
  {history.filter(p=>JSON.stringify(p.sources)===scopeKey).map(p=><button type="button" key={p.operationId} disabled={busy||!!ticket}
   onClick={()=>void run(async live=>{const v=await open(live);if(v.creationKey!==p.creationKey)throw Error('原操作属于其他草稿');
    const r=await call<GroupReceipt|null>({op:'check',visitId:v.visitId,operationId:p.operationId,intentDigest:p.intentDigest});
    if(live()){setReceipt(r??undefined);setMessage(r?'已查回原操作':'尚未查到该操作');}})}>核对原操作 {p.operationId}</button>)}
  {receipt?.action==='apply'&&!ticket&&visit&&<>{receipt.effects.flatMap(e=>e.sources.map(s=>{
   const id=JSON.stringify([e.id,s.id]);return <label key={id}><input type="checkbox" checked={withdraw.includes(id)} disabled={busy}
    onChange={v=>setWithdraw(v.target.checked?[...withdraw,id]:withdraw.filter(k=>k!==id))}/>{e.field} · {s.id} v{s.version}</label>;
  }))}<button type="button" disabled={busy||!withdraw.length} onClick={()=>void run(async live=>{
   const selection=receipt.effects.flatMap(e=>{const sourceIds=e.sources.filter(s=>withdraw.includes(JSON.stringify([e.id,s.id]))).map(s=>s.id);return sourceIds.length?[{effectId:e.id,sourceIds}]:[];});
   const t=await call<GroupTicket>({op:'undo',visitId:visit.visitId,operationId:receipt.operationId,intentDigest:receipt.intentDigest,selection});if(live())setTicket(t);
  })}>核对撤销所选来源</button></>}
  {message&&<p role="status">{message}</p>}
 </section>;
 async function openAndShow(live:()=>boolean){await open(live);}
}
