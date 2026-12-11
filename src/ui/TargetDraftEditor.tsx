import {useEffect,useRef,useState} from 'react';
import type {AppState} from '../shared/types';
import type {DraftBinding,DraftChange,DraftPreview,DraftReceipt,DraftScope,DraftTarget,DraftView} from '../shared/draft-target';
import {isSeries} from '../shared/draft-target';
import {draftAtWorkbenchScope} from '../shared/draft-workbench-scope';
import {draftSignature} from '../shared/draft-comparison';
import {rpc} from './api';
import {DraftExecutionPanel} from './DraftExecutionPanel';
import {DraftAdvisoryPanel} from './DraftAdvisory';
import {ParagraphControls,paragraphBufferKey,acknowledgeParagraph} from './ParagraphControls';
import {draftStartupPreference,lastDraftSelection,rememberDraftSelection,storeDraftStartup,storedDraftTarget,type DraftStartupPreference} from './draft-startup';

type Choice=DraftTarget&{name:string};
type Pending={operationId:string;target?:DraftTarget;textEdit?:boolean;paragraphEdit?:{key:string;id:string;text:string}};
const pendingKey='p06.s1.pending';
const currentKey='p06.s1.current';
const rejectionEvent='p06-draft-target-rejected';
type BufferEntry={base:DraftBinding;before:string;text:string};
function bufferKey(t:DraftTarget){
 const s=t.scope;
 return 'p06.s1.buffer.'+JSON.stringify([t.draftId,s.kind,isSeries(s)?s.planId:undefined,s.kind==='seriesShot'?s.shotId:undefined,s.kind==='localEdit'?s.creationId:undefined]);
}
function cached<T>(key:string):T|undefined{
 try{return JSON.parse(sessionStorage.getItem(key)??'null')??undefined;}catch{return undefined;}
}
const request=<T,>(op:string,args:Record<string,unknown>={})=>rpc<T>('draft.target',{request:{op,...args}});
const binding=(v:DraftBinding):DraftBinding=>({draftId:v.draftId,scope:v.scope,draftRevision:v.draftRevision});
const address=(v:DraftTarget):DraftTarget=>({draftId:v.draftId,scope:v.scope});
const scopeNames={single:'单张',seriesGlobal:'系列全局',seriesShot:'系列单镜',localEdit:'局部修改'};
const messages:Record<string,string>={STALE_PARAGRAPH:'段落已更新，请重新核对。',SOURCE_UNMAPPED:'当前范围尚无可核对的已采用来源。',EDITOR_CONFLICT:'请先核对自由全文或清空意图，再恢复结构编辑。',UNMAPPED_FULL_TEXT:'自由全文无法隔离受保护内容，请排除全文或核对恢复结构。',PARAGRAPH_REMOVED:'该段已删除，请先明确恢复。',DRAFT_TRANSACTION_ROLLED_BACK:'后台已确认事务回滚，修改未保存。手稿已保留，请重新核对。',STALE_DRAFT:'草稿已被其他窗口修改，请先刷新核对。',SCOPE_MISMATCH:'目标已切换或失效，请重新选择。',SOURCE_STALE:'来源或计划版本已变化，请重新核对。',DENIED:'当前资料或权限已失效。',LOCKED:'正文已锁定。',SUCCESSOR:'字段已有后续修改，无法撤销。',UNDO_UNAVAILABLE:'这次操作没有可撤销的修改。',STALE_PREVIEW:'预览已失效，请重新核对。'};
export function TargetDraftEditor({state,advice,scopeHint,onTargetChange}:{state:AppState;advice?:{sessionId:string;entry:string};
 scopeHint?:DraftScope;onTargetChange?:(view:DraftView|undefined)=>void}){
 const [startup,setStartup]=useState(draftStartupPreference);
 const [emptySource,setEmptySource]=useState(()=>draftStartupPreference()==='blank');
 const [choices,setChoices]=useState<Choice[]>([]),[selectedView,setView]=useState<DraftView>(),[name,setName]=useState(()=>draftStartupPreference()==='blank'?'未命名草稿':'');
 const [kind,setKind]=useState<'single'|'seriesGlobal'|'localEdit'>(()=>scopeHint?.kind==='seriesShot'?'seriesGlobal':scopeHint?.kind??'single');
 const [parent,setParent]=useState(()=>scopeHint?.kind==='localEdit'?scopeHint.creationId:'');
 const [buffer,setBuffer]=useState<BufferEntry>();
 const [text,setText]=useState(''),[preview,setPreview]=useState<DraftPreview>(),[last,setLast]=useState<DraftReceipt>();
 const [pending,setPending]=useState(()=>cached<Pending>(pendingKey)),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [switchingScope,setSwitchingScope]=useState(false);
 const epoch=useRef(0),running=useRef(false),mounted=useRef(true);
 const scopeRef=useRef(scopeHint);scopeRef.current=scopeHint;
 const notifyTarget=useRef(onTargetChange);notifyTarget.current=onTargetChange;
 const hintKey=draftSignature(scopeHint??null),lastHint=useRef(hintKey);
 const scopedView=selectedView&&draftAtWorkbenchScope(selectedView,scopeHint);
 const view=selectedView&&scopedView&&draftSignature(scopedView.scope)===draftSignature(selectedView.scope)?selectedView:undefined;
 function clearPending(operationId:string){
  if(cached<Pending>(pendingKey)?.operationId!==operationId)return false;
  sessionStorage.removeItem(pendingKey);if(mounted.current)setPending(undefined);return true;
 }
 async function select(t:DraftTarget){
  const target=draftAtWorkbenchScope(t,scopeRef.current);
  if(!target)throw Error('SCOPE_MISMATCH');
  if(!mounted.current)return;const sequence=++epoch.current;setPreview(undefined);setLast(undefined);
  const next=await request<DraftView>('read',{target:address(target)});
  if(sequence!==epoch.current)return;
  const retained=cached<BufferEntry>(bufferKey(next));setView(next);setLast(next.lastChange);setBuffer(retained);setText(retained?.text??next.text);sessionStorage.setItem(currentKey,JSON.stringify(address(next)));
  rememberDraftSelection(address(next));
  notifyTarget.current?.(next);
 }
 useEffect(()=>{
  let live=true;mounted.current=true;
  // An earlier mount can receive a definitive rejection after this editor reopens in the same document.
  const rejected=(event:Event)=>{
   const {operationId,reason}=(event as CustomEvent<{operationId:string;reason:string}>).detail;
   if(cached<Pending>(pendingKey))return;
   setPending(current=>current?.operationId===operationId?undefined:current);
   setPreview(undefined);setMessage(messages[reason]??reason);
  };
  window.addEventListener(rejectionEvent,rejected);setPending(cached<Pending>(pendingKey));
  void request<Choice[]>('list').then(async list=>{
   if(!live)return;setChoices(list);
   const mode=draftStartupPreference();
   if(mode!=='restore')return;
   const t=storedDraftTarget(cached<unknown>(currentKey))??lastDraftSelection();
   const choice=t&&list.find(c=>c.draftId===t.draftId);
   if(t&&choice){
    const scoped=scopeRef.current?draftAtWorkbenchScope(choice,scopeRef.current):t;
    if(scoped)await select(scoped);
   }
  }).catch(e=>{if(live)setMessage(messages[e.message]??e.message);});
  return ()=>{window.removeEventListener(rejectionEvent,rejected);live=false;mounted.current=false;++epoch.current;notifyTarget.current?.(undefined);void request('close').catch(()=>{});};
 },[]);
 useEffect(()=>{
  if(lastHint.current===hintKey)return;
  lastHint.current=hintKey;
  const prior=selectedView;
  const sequence=++epoch.current;
  setSwitchingScope(true);
  setView(undefined);setPreview(undefined);setLast(undefined);setBuffer(undefined);setText('');
  notifyTarget.current?.(undefined);
  void (async()=>{
   await request('close');
   const latest=await request<Choice[]>('list');
   if(!mounted.current||sequence!==epoch.current)return;
   setChoices(latest);
   const choice=prior&&latest.find(item=>item.draftId===prior.draftId);
   const next=choice&&draftAtWorkbenchScope(choice,scopeRef.current);
   if(next&&!cached<Pending>(pendingKey))await select(next);
  })().catch(error=>{if(mounted.current&&sequence===epoch.current)setMessage(messages[error.message]??error.message);})
   .finally(()=>{if(mounted.current&&lastHint.current===hintKey)setSwitchingScope(false);});
 },[hintKey]);
 async function run(fn:()=>Promise<void>){
  if(running.current)return;running.current=true;setBusy(true);setMessage('');
  try{await fn();}catch(e){const reason=e instanceof Error?e.message:String(e);setMessage(messages[reason]??reason);}
  finally{running.current=false;setBusy(false);}
 }
 async function complete(receipt:DraftReceipt){
  if(!mounted.current||cached<Pending>(pendingKey)?.operationId!==receipt.operationId)return;
  if(receipt.kind==='confirm'&&cached<Pending>(pendingKey)?.textEdit)sessionStorage.removeItem(bufferKey(receipt));
  const edit=cached<Pending>(pendingKey)?.paragraphEdit;
  if(receipt.kind==='confirm'&&edit)acknowledgeParagraph(edit.key,edit.id,edit.text);
  clearPending(receipt.operationId);setChoices(await request<Choice[]>('list'));
  const relocated=draftAtWorkbenchScope(receipt,scopeRef.current);
  if(relocated){await select(relocated);if(receipt.changed&&receipt.kind==='confirm')setLast(receipt);}
  setMessage('已核对原操作 '+receipt.operationId+'，草稿修订 '+receipt.draftRevision);
 }
 async function write(t:DraftTarget|undefined,send:(id:string)=>Promise<DraftReceipt>){
  if(cached<Pending>(pendingKey))return;
  const a=preview?.change.kind==='paragraph'?preview.change.intent:undefined;
  const paragraphEdit=t&&a&&(a.action==='edit'||a.action==='insert')?{key:paragraphBufferKey(bufferKey(t)),id:a.action==='insert'?'new':a.paragraphId,text:a.text}:undefined;
  const p={target:t&&address(t),operationId:crypto.randomUUID(),textEdit:preview?.change.kind==='text',paragraphEdit};
  sessionStorage.setItem(pendingKey,JSON.stringify(p));setPending(p);
  let receipt:DraftReceipt;
  try{receipt=await send(p.operationId);}catch(e){
   const reason=e instanceof Error?e.message:'';
   if(Object.hasOwn(messages,reason)||['INVALID_REQUEST','INVALID_CREATE','INVALID_ID','SOURCE_REQUIRED','OPERATION_MISMATCH','INVALID_CHANGE'].includes(reason)){
    if(clearPending(p.operationId))window.dispatchEvent(new CustomEvent(rejectionEvent,{detail:{operationId:p.operationId,reason}}));
   }
   throw e;
  }
  await complete(receipt);
 }
 async function prepare(change:DraftChange){
  if(!view)return;
  const sequence=epoch.current;
  const result=await request<DraftPreview>('preview',{target:binding(view),change});
  if(sequence===epoch.current)setPreview(result);
 }
 const conflict=!!buffer&&!!view&&(buffer.base.draftRevision!==view.draftRevision||isSeries(buffer.base.scope)&&isSeries(view.scope)&&buffer.base.scope.planRevision!==view.scope.planRevision);
 function editBuffer(value:string){
  if(!view)return;
  const entry=buffer??{base:binding(view),before:view.text,text:value};
  const next={...entry,text:value};
  if(value===view.text&&!conflict){sessionStorage.removeItem(bufferKey(view));setBuffer(undefined);}
  else{sessionStorage.setItem(bufferKey(view),JSON.stringify(next));setBuffer(next);}
  setText(value);setPreview(undefined);
 }
 const plan=state.draft.storyboard;
 const c=state.creations.find(c=>c.id===parent);
 const actualKind=scopeHint?.kind==='seriesShot'?'seriesGlobal':scopeHint?.kind??kind;
 const parentCreation=scopeHint?.kind==='localEdit'?state.creations.find(item=>item.id===scopeHint.creationId&&item.assetId===scopeHint.baseAssetId):c;
 const initial:DraftScope|undefined=actualKind==='single'?{kind:'single'}:actualKind==='seriesGlobal'&&plan&&
   (!scopeHint||isSeries(scopeHint)&&scopeHint.planId===plan.id&&scopeHint.planRevision===plan.revision)
   ?{kind:'seriesGlobal',planId:plan.id,planRevision:plan.revision}:actualKind==='localEdit'&&parentCreation?
   {kind:'localEdit',creationId:parentCreation.id,baseAssetId:parentCreation.assetId}:undefined;
 const visibleChoices=scopeHint?choices.filter(choice=>!!draftAtWorkbenchScope(choice,scopeHint)):choices;
 return <section aria-label="草稿与作用域"><fieldset disabled={busy||!!pending||switchingScope}>
  <label>打开工作台时的草稿<select value={startup} onChange={e=>{
   const mode=e.target.value as DraftStartupPreference;setStartup(mode);storeDraftStartup(mode);
  }}><option value="restore">恢复上次打开的草稿</option><option value="blank">准备空白草稿</option><option value="choose">先选择草稿</option></select></label>
  <label>草稿名称<input value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
  {!scopeHint&&<label>新稿用途<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="single">单张</option><option value="seriesGlobal" disabled={!plan}>当前系列</option><option value="localEdit" disabled={!state.creations.length}>局部修改</option></select></label>}
  {!scopeHint&&kind==='localEdit'&&<label>原作品<select value={parent} onChange={e=>setParent(e.target.value)}><option value="">选择作品</option>{state.creations.map(c=><option key={c.id} value={c.id}>{c.id}</option>)}</select></label>}
  {actualKind==='single'&&<label><input type="checkbox" checked={emptySource} onChange={event=>setEmptySource(event.target.checked)}/> 新稿从空白开始</label>}
  <button disabled={!initial||!name.trim()} onClick={()=>void run(()=>write(undefined,operationId=>request('create',{operationId,name,scope:initial,sourceId:initial?.kind==='localEdit'?initial.baseAssetId:initial?.kind==='single'&&emptySource?undefined:state.draft.sourceId})))}>新建草稿</button>
  <label>打开草稿<select value={view?.draftId??''} onChange={e=>{const t=visibleChoices.find(c=>c.draftId===e.target.value);if(t)void run(()=>select(t));}}><option value="">选择草稿</option>{visibleChoices.map(c=><option key={c.draftId} value={c.draftId}>{c.name} · {scopeNames[c.scope.kind]}</option>)}</select></label>
  {view&&<><p>{view.name} · {scopeNames[view.scope.kind]} · 修订 {view.draftRevision}{view.locked?' · 已锁定自动覆盖':''}</p>
   {!scopeHint&&isSeries(view.scope)&&<label>编辑范围<select value={view.scope.kind==='seriesShot'?view.scope.shotId:''} onChange={e=>{if(!isSeries(view.scope))return;const {planId,planRevision}=view.scope,shotId=e.target.value;void run(()=>select({draftId:view.draftId,scope:shotId?{kind:'seriesShot',planId,planRevision,shotId}:{kind:'seriesGlobal',planId,planRevision}}));}}><option value="">全系列</option>{view.shots.map(id=><option key={id}>{id}</option>)}</select></label>}
   <label>草稿正文<textarea aria-label="草稿正文" value={text} onChange={e=>editBuffer(e.target.value)}/></label>
   {conflict&&buffer&&<section aria-label="草稿版本冲突"><p>原修订 {buffer.base.draftRevision} 的正文：{buffer.before}</p><p>当前修订 {view.draftRevision} 的正文：{view.text}</p>
    <button onClick={()=>void run(()=>prepare({kind:'text',text}))}>以当前修订核对保留的手稿</button>
    <button onClick={()=>{sessionStorage.removeItem(bufferKey(view));setBuffer(undefined);setText(view.text);setPreview(undefined);}}>舍弃本窗手稿并读取当前正文</button></section>}
   <button disabled={conflict} onClick={()=>void run(()=>prepare({kind:'text',text}))}>核对正文修改</button>
   <button onClick={()=>void run(()=>prepare({kind:'lock',locked:!view.locked}))}>{view.locked?'核对解锁':'核对锁定'}</button>
   <button onClick={()=>void run(async()=>{const list=await request<Choice[]>('list');setChoices(list);const latest=list.find(x=>x.draftId===view.draftId);if(!latest)throw Error('DENIED');const scope=view.scope.kind==='seriesShot'&&isSeries(latest.scope)?{...view.scope,planRevision:latest.scope.planRevision}:latest.scope;await select({...latest,scope});})}>刷新草稿</button>
   <button disabled={!view.sourceId} onClick={()=>void run(()=>write(view,operationId=>rpc('job.create',{target:binding(view),operationId,request:{kind:'reverse'}})))}>对本稿样片发起反推</button>
   <DraftExecutionPanel key={'exec-'+bufferKey(view)} view={view} dirty={!!buffer}/>
   <DraftAdvisoryPanel key={'advice-'+bufferKey(view)} view={view} director={advice} review={setPreview}/>
   <ParagraphControls key={bufferKey(view)} storageKey={paragraphBufferKey(bufferKey(view))} view={view} prepare={intent=>run(()=>prepare({kind:'paragraph',intent}))} readOutput={async()=>{const r=await request<{text:string;compiled?:string;reason?:string}>('output',{target:binding(view)});return r.compiled??r.reason??r.text;}}/>
   {view.history.filter(j=>j.status==='done'&&j.draftRevision!==view.draftRevision).map(j=><button key={'re-adopt-'+j.jobId} onClick={()=>void run(()=>prepare({kind:'paragraph',intent:{action:'adoptReverse',jobId:j.jobId}}))}>重新核对原反推 {j.jobId}</button>)}
   {view.history.map(j=><p key={j.jobId}>{j.jobId} · {j.status} · 修订 {j.draftRevision} <button disabled={j.status!=='done'||j.draftRevision!==view.draftRevision} onClick={()=>void run(()=>prepare({kind:'adopt',jobId:j.jobId}))}>核对采用反推</button></p>)}
   {last?.changed&&last.kind==='confirm'&&<button onClick={()=>void run(()=>prepare({kind:'undo',originalOperationId:last.operationId}))}>核对撤销本次修改</button>}
   {preview&&<section aria-label="确认差异">{preview.change.kind==='paragraph'&&<><p>段落操作 · {preview.change.intent.action}</p>{preview.editorAfter?.paragraphs.map(row=>{
    const before=view.editor?.paragraphs.find(old=>old.paragraphId===row.paragraphId)?.source;
    if(before?.kind!=='professional'||row.source.kind!=='professional'||before.generation===row.source.generation)return null;
    return <p key={row.paragraphId}>重新采用当前来源 · {row.source.contributionKey} · 来源代次 {before.generation??'未记录'} → {row.source.generation}</p>;
   })}{preview.editorAfter?.paragraphs.filter(p=>JSON.stringify(p)!==JSON.stringify(view.editor?.paragraphs.find(old=>old.paragraphId===p.paragraphId))).map(p=><p key={p.paragraphId}>{p.currentText} · {p.state} · {p.participates?'参与':'排除'}{p.locked?' · 锁定':''}{p.latestText!==undefined&&p.latestText!==p.currentText?' · 来源差异 '+p.latestText:''}</p>)}</>}{preview.editorAfter?.paragraphs.flatMap(p=>p.mapping?.fields.filter(f=>f.decision==='choose'||f.decision==='blocked').map(f=><p key={JSON.stringify([p.paragraphId,f.key,f.instanceId])}>{f.key} 存在冲突。{f.contributors.map(c=>c.owner+' '+c.value).join('、')}。请回原配置器取舍并重新预览。</p>)??[])}<p>原值 {String(preview.before)}</p><p>拟改为 {String(preview.after)}</p><button onClick={()=>void run(()=>write(view,operationId=>rpc('draft.save',{target:binding(preview),previewId:preview.previewId,previewDigest:preview.previewDigest,operationId})))}>确认修改</button><button onClick={()=>{setPreview(undefined);void request('cancelPreview',{previewId:preview.previewId}).catch(()=>{});}}>取消修改</button></section>}
  </>}</fieldset>
  {pending&&<button disabled={busy} onClick={()=>void run(async()=>{const r=await request<{state:string;receipt?:DraftReceipt}>('check',pending);if(r.receipt)await complete(r.receipt);else setMessage('结果待核对。原操作 '+pending.operationId+' 尚无回执。');})}>核对原操作</button>}
  <p role="status">{message}</p>
 </section>;
}
