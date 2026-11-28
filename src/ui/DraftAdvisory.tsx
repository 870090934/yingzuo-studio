import {useEffect,useRef,useState} from 'react';
import type {DraftBinding,DraftPreview,DraftView} from '../shared/draft-target';
import type {AdviceChange,AdviceDelta,AdviceSource} from '../shared/p06-advisory';
import {rpc} from './api';

type Row={paragraphId:string;paragraphRevision:number;source:AdviceSource;layer:string;included:boolean;syncLock:boolean};
type Guidance={instructions:string;tools:{op:string;description:string}[]};
type Reply={status:string;reason?:string;projection?:{paragraphs?:Row[];paragraph?:Row&{text:string}};deltas?:AdviceDelta[];outcome?:string};
export function DraftAdvisoryPanel({view,review,director}:{view:DraftView;director?:{sessionId:string;entry:string};review:(p:DraftPreview|undefined)=>void}){
 const t:DraftBinding={draftId:view.draftId,draftRevision:view.draftRevision,scope:view.scope};
 const [entry,setEntry]=useState(director?.entry??''),[session,setSession]=useState(''),[guidance,setGuidance]=useState<Guidance>();
 const [ids,setIds]=useState<string[]>([]),[body,setBody]=useState(false),[suggest,setSuggest]=useState(false);
 const [rows,setRows]=useState<Row[]>([]),[paragraph,setParagraph]=useState(''),[readText,setReadText]=useState('');
 const [text,setText]=useState(''),[changes,setChanges]=useState<AdviceChange[]>([]),[deltas,setDeltas]=useState<AdviceDelta[]>([]);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const currentSession=useRef(''),epoch=useRef(0),revision=useRef(view.draftRevision);
 revision.current=view.draftRevision;
 const human=<T,>(sessionId:string,request:object)=>rpc<T>('draft.advisory',{sessionId,request});
 const tool=(sessionId:string,op:string,args:object)=>rpc<Reply>('agent.p06',{sessionId,request:{...t,op,...args}});
 const close=()=>{++epoch.current;const s=currentSession.current;currentSession.current='';
  if(s)void human(s,{op:'revoke'}).catch(()=>{});};
 useEffect(()=>{
  const invalidate=(m:{portraitStudio?:number;event?:string})=>{
   if(m.portraitStudio!==1||!['changed','draft-target-changed'].includes(m.event??''))return;
   ++epoch.current;setBusy(false);setReadText('');setRows([]);setChanges([]);setDeltas([]);review(undefined);
  };
  chrome.runtime.onMessage.addListener(invalidate);
  return ()=>{chrome.runtime.onMessage.removeListener(invalidate);close();};
 },[]);
 useEffect(()=>{setReadText('');setChanges([]);setDeltas([]);setRows([]);setMessage('');},[view.draftRevision]);
 async function run(fn:(verify:()=>void)=>Promise<void>){
  if(busy)return;const seq=epoch.current;setBusy(true);setMessage('');
  const verify=()=>{if(seq!==epoch.current||revision.current!==t.draftRevision)throw Error('草稿已变化，请重新读取');};
  try{await fn(verify);}catch(e){if(seq===epoch.current)setMessage(e instanceof Error?e.message:'操作未完成');}
  finally{if(seq===epoch.current)setBusy(false);}
 }
 async function authorize(verify:()=>void){
  const s=director??await rpc<{sessionId:string}>('agent.open');verify();currentSession.current=s.sessionId;
  const allowed=await human<Guidance>(s.sessionId,{op:'grant',target:t,paragraphIds:ids,readText:body,suggest:body&&suggest});verify();
  setGuidance(allowed);setSession(s.sessionId);
 }
 async function read(verify:()=>void){
  const r=await tool(session,'p06.readDraft',{view:'outline'});verify();
  if(r.status!=='ready'){setRows([]);setReadText('');setDeltas([]);review(undefined);throw Error('草稿授权已失效');}
  setRows(r.projection?.paragraphs??[]);setReadText('');
 }
 async function propose(verify:()=>void){
  const row=rows.find(r=>r.paragraphId===paragraph);
  const next:AdviceChange[]=row?[{kind:'paragraphText',paragraphId:row.paragraphId,expectedParagraphRevision:row.paragraphRevision,source:row.source,text}]:
   [{kind:'freeText',source:{kind:'manual'},text}];
  const proposal=await tool(session,'p06.propose',{changes:next});verify();if(proposal.status!=='advisory')throw Error('建议已失效');
  const diff=await tool(session,'p06.preview',{expectedRevision:t.draftRevision,changes:next});verify();
  if(diff.status!=='preview')throw Error('建议已失效');setChanges(next);setDeltas(diff.deltas??[]);
 }
 return <section aria-label="导演草稿协作">
 <button type="button" onClick={()=>setEntry('对话')}>与导演讨论本稿</button>
 <button type="button" onClick={()=>setEntry('建议')}>查看本稿导演建议</button>
 {entry&&<fieldset disabled={busy}><legend>导演{entry}</legend>{!session?<>
 {(view.editor?.paragraphs??[]).map((p,i)=><label key={p.paragraphId}><input type="checkbox" checked={ids.includes(p.paragraphId)} onChange={e=>setIds(e.target.checked?[...ids,p.paragraphId]:ids.filter(id=>id!==p.paragraphId))}/>第 {i+1} 段</label>)}
 <label><input type="checkbox" checked={body} onChange={e=>setBody(e.target.checked)}/>允许读取所选段正文</label>
 <label><input type="checkbox" disabled={!body} checked={body&&suggest} onChange={e=>setSuggest(e.target.checked)}/>允许建议和差异预览</label>
 <button onClick={()=>void run(authorize)}>授权当前稿与范围</button></>:<>
 <button onClick={()=>{close();setSession('');setGuidance(undefined);setRows([]);setDeltas([]);setChanges([]);setReadText('');setParagraph('');review(undefined);}}>撤回本稿授权</button>
 <p>{guidance?.tools.map(x=>x.op).join('、')}</p>
 <button onClick={()=>void run(read)}>读取已授权段落</button>
 <label>建议目标<select value={paragraph} onChange={e=>{setParagraph(e.target.value);setReadText('');setDeltas([]);review(undefined);}}>
 <option value="">空稿正文</option>{rows.map(p=><option key={p.paragraphId} value={p.paragraphId}>{p.paragraphId} · {p.layer}</option>)}</select></label>
 {body&&paragraph&&<button onClick={()=>void run(async verify=>{const r=await tool(session,'p06.readDraft',{view:'paragraph',paragraphId:paragraph});verify();if(r.status!=='ready')throw Error('此段不可读取');setReadText(r.projection?.paragraph?.text??'');})}>读取这段正文</button>}
 {readText&&<pre>{readText}</pre>}{suggest&&body&&<>
 <label>本地建议正文<textarea value={text} onChange={e=>{setText(e.target.value);setDeltas([]);review(undefined);}}/></label>
 <button disabled={!text} onClick={()=>void run(propose)}>预览本稿建议差异</button>
 {deltas.map(d=><section key={d.changeId}><p>{d.previousValue} → {d.nextValue??text}</p>{d.reason&&<p>{d.reason}</p>}
 <button disabled={!d.selectable} onClick={()=>void run(async verify=>{const p=await human<DraftPreview>(session,{op:'prepare',target:t,changes,changeId:d.changeId});verify();review(p);})}>选择此项并核对采用</button></section>)}
 {view.lastChange&&<button onClick={()=>void run(async verify=>{const p=await human<DraftPreview>(session,{op:'prepare',target:t,undoOperationId:view.lastChange!.operationId});verify();review(p);})}>核对撤销本次导演采用</button>}
 </>}</>}{message&&<p role="status">{message}</p>}</fieldset>}
 </section>;
}
