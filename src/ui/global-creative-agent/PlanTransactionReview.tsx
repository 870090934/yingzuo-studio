import {useId,useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import type {AgentPlan,AgentTransactions,DiffRow,DirectorUndoPreview,DirectorUndoReceipt,DirectorUndoTransactions,Edit,PlanApproval,TransactionPreview,TransactionReceipt,TxReason} from '../../shared/global-agent-g2';
import {photographyLibraries} from '../../shared/parameter-catalog';
import type {AgentSessionView} from './view';

export type PlanTransactionPort = Pick<AgentTransactions,'preview'|'check'> & {
  // The host supplies the trusted UI approval binding and then calls apply.
  confirm:AgentTransactions['apply'];
};

export type ActivePlanTransaction = {plan:AgentPlan;port:PlanTransactionPort;canCheck?:boolean;undo?:DirectorUndoTransactions};
type Preview = {binding:string;value:TransactionPreview};
type Operation = {binding:string;sessionId:string;approval:PlanApproval;preview:TransactionPreview}
  & ({stage:'submitting'|'unknown'}|{stage:'applied';receipt:TransactionReceipt}|{stage:'refused';reason:TxReason});
type Action = 'preview'|'apply'|'check';

const reasons:Record<TxReason,string>={
  DENIED:'当前会话没有应用这套方案的权限。',
  STALE:'方案或工作台已变化。请按当前状态重新预检。',
  LOCKED:'所选项包含已锁定的字段。排除该项后可重新预检。',
  BLOCKED_MAPPING:'所选项缺少已核实的宿主映射。请检查范围。',
  CONFLICT:'事务检测到冲突。请重新预检当前状态。',
  INTERRUPTED:'事务中断，结果需按原操作号核对。',
};
function ownerLabel(owner:string){
  return owner==='camera_variation'?'镜头':owner==='lighting'?'光影':owner;
}
function variableFor(edit:Edit){
  return photographyLibraries[edit.owner]?.variables?.find(variable=>variable.id===edit.field);
}
function fieldLabel(edit:Edit){
  const field=variableFor(edit);
  return field?field.name+'（'+edit.field+'）':edit.field;
}
function readValue(values:readonly string[],row:DiffRow){
  const field=photographyLibraries[row.owner]?.version===row.libraryVersion?variableFor(row):undefined;
  return values.length?values.map(id=>{
    const label=field?.options.find(option=>option.id===id)?.name;
    return label?label+'（'+id+'）':id;
  }).join('、'):'未设置';
}
function matches(receipt:TransactionReceipt,operation:Operation){
  return receipt.operationId===operation.approval.operationId&&receipt.token===operation.approval.token
    &&receipt.planId===operation.preview.planId&&receipt.planRevision===operation.preview.planRevision;
}

function TransactionDiff({rows,inverse=false}:{rows:readonly DiffRow[];inverse?:boolean}){
  const groups=new Map<string,DiffRow[]>();
  for(const row of rows){
    const group=groups.get(row.owner);
    if(group)group.push(row);
    else groups.set(row.owner,[row]);
  }
  return <div className="creative-agent-tx-diff">{[...groups].map(([owner,items])=><section key={owner} aria-label={ownerLabel(owner)}>
    <h4>{ownerLabel(owner)}</h4>
    {items.map(row=><article className="creative-agent-difference" key={row.id}>
      <strong>{fieldLabel(row)}{row.instanceId?' · '+row.instanceId:''}</strong>
      <dl><div><dt>{inverse?'当前采用值':'草稿原值'}</dt><dd>{readValue(inverse?row.after:row.before,row)}</dd></div>
        <div><dt>{inverse?'草稿恢复值':'采用值'}</dt><dd>{readValue(inverse?row.before:row.after,row)}</dd></div></dl>
      <p>{inverse?'配置器恢复为':'配置器原值'} {readValue(row.editorBefore,row)}{!inverse&&` · 记录 r${row.ownerRevision} · 参数库 ${row.libraryVersion}`}</p>
      {row.ratio&&<p>关联画幅 {inverse?row.ratio.after:row.ratio.before} → {inverse?row.ratio.before:row.ratio.after}</p>}
      {row.editorPreset&&<p>关联配置器预设 {inverse?'自定义 → '+row.editorPreset.before:row.editorPreset.before+' → 自定义'}</p>}
    </article>)}
  </section>)}</div>;
}

function Confirmation({title,summary,confirmLabel,children,cancel,commit,fallback,returnFocus}:{
  title:string;summary:string;confirmLabel:string;children:ReactNode;cancel:()=>void;commit:()=>void;
  fallback:RefObject<HTMLElement|null>;returnFocus?:RefObject<HTMLButtonElement|null>;
}){
  const dialog=useRef<HTMLDialogElement>(null),cancelButton=useRef<HTMLButtonElement>(null);
  const heading=useId(),description=useId();
  useLayoutEffect(()=>{
    const element=dialog.current!,opener=returnFocus?.current??element.ownerDocument.activeElement;
    element.showModal();
    cancelButton.current?.focus();
    return ()=>{
      element.close();
      if(opener instanceof HTMLElement&&opener.isConnected&&!opener.matches(':disabled')){
        opener.focus({preventScroll:true});
        if(element.ownerDocument.activeElement===opener)return;
      }
      fallback.current?.focus({preventScroll:true});
    };
  },[fallback,returnFocus]);
  return <dialog className="creative-agent-tx-dialog" ref={dialog} aria-labelledby={heading} aria-describedby={description}
    onCancel={event=>{event.preventDefault();event.stopPropagation();cancel();}}>
    <h3 id={heading}>{title}</h3>
    <p id={description}>{summary}</p>
    {children}
    <div className="creative-agent-actions">
      <button type="button" className="button" ref={cancelButton} onClick={cancel}>取消确认</button>
      <button type="button" className="button" onClick={commit}>{confirmLabel}</button>
    </div>
  </dialog>;
}

function Receipt({receipt,children}:{receipt:TransactionReceipt;children?:ReactNode}){
  return <section className="creative-agent-tx-receipt" aria-label="事务回执">
    <p role="status">{receipt.excluded.length?'已应用全部所选项':'整套已应用'} · {receipt.rows.length} 项</p>
    <p>方案 {receipt.planId} · 修订 {receipt.planRevision} · 草稿 r{receipt.draftRevision} → r{receipt.committedDraftRevision}</p>
    <p>原操作号 {receipt.operationId}</p>
    {!!receipt.excluded.length&&<p>用户排除 {receipt.excluded.join('、')}</p>}
    <details><summary>查看宿主回执差异</summary><TransactionDiff rows={receipt.rows}/>
      {receipt.warnings.map((warning,index)=><p key={index}>{warning}</p>)}
      {Object.entries(receipt.ownerRevisions).map(([owner,version])=><p key={owner}>{ownerLabel(owner)} · 已保存 r{version}</p>)}
    </details>
    {children}
  </section>;
}

const undoReasons:Record<TxReason,string>={
  DENIED:'当前会话无法撤销这次采用。',
  STALE:'草稿或配置器版本已变化。请查看当前状态。',
  LOCKED:'原采用项现已锁定，无法撤销。',
  BLOCKED_MAPPING:'原采用项缺少可用的恢复路径。',
  CONFLICT:'已检测到冲突，工作台保留当前值。',
  INTERRUPTED:'撤销结果待核对。',
};
type UndoState = {approval:PlanApproval}&({stage:'submitting'|'unknown'}|{stage:'done';receipt:DirectorUndoReceipt});

function UndoReview({receipt,port,available,fallback}:{
  receipt:TransactionReceipt;port:DirectorUndoTransactions;available:boolean;fallback:RefObject<HTMLHeadingElement|null>;
}){
  const originalId=receipt.operationId;
  const previewButton=useRef<HTMLButtonElement>(null);
  const active=useRef<object|undefined>(undefined);
  const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<DirectorUndoPreview>();
  const [operation,setOperation]=useState<UndoState>();
  const [notice,setNotice]=useState('');
  useLayoutEffect(()=>()=>{active.current=undefined;},[]);
  useLayoutEffect(()=>{if(!available)setPreview(undefined);},[available]);

  async function run(work:(current:()=>boolean)=>Promise<void>){
    if(!available||active.current)return;
    const request={};
    active.current=request;
    setBusy(true);
    setNotice('');
    try{await work(()=>active.current===request);}
    finally{if(active.current===request){active.current=undefined;setBusy(false);}}
  }

  function prepare(){
    void run(async current=>{
      try{
        const result=await port.previewUndo(originalId);
        if(!current())return;
        if(!result.ok){setNotice(undoReasons[result.reason]);return;}
        const {value}=result;
        if(value.originalOperationId!==originalId||value.applied.operationId!==originalId||
          value.applied.planId!==receipt.planId||value.applied.planRevision!==receipt.planRevision){
          setNotice('撤销预检无法对应本次采用。');
          return;
        }
        setPreview(value);
      }catch{if(current())setNotice('读取撤销预检失败。请重新预检。');}
    });
  }

  function matchesUndo(value:DirectorUndoReceipt,approval:PlanApproval){
    return value.originalOperationId===originalId&&value.operationId===approval.operationId&&value.token===approval.token;
  }

  function commit(){
    if(!preview||!available||active.current||operation)return;
    const approval={token:preview.token,operationId:crypto.randomUUID()};
    setPreview(undefined);
    setOperation({approval,stage:'submitting'});
    void run(async current=>{
      try{
        const result=await port.undo(originalId,approval);
        if(!current())return;
        if(result.ok&&matchesUndo(result.value,approval)){
          setOperation({approval,stage:'done',receipt:result.value});
        }else if(!result.ok&&result.reason!=='INTERRUPTED'){
          setOperation(undefined);
          setNotice(undoReasons[result.reason]);
        }else setOperation({approval,stage:'unknown'});
      }catch{if(current())setOperation({approval,stage:'unknown'});}
    });
  }

  function check(){
    if(operation?.stage!=='unknown')return;
    const {approval}=operation;
    void run(async current=>{
      try{
        const result=await port.checkUndo(approval.operationId);
        if(!current())return;
        if(!result.ok){setNotice(undoReasons[result.reason]);return;}
        if(result.value&&matchesUndo(result.value,approval))setOperation({approval,stage:'done',receipt:result.value});
        else setNotice(result.value?'回执无法对应原撤销。':'尚未读到原撤销回执。');
      }catch{if(current())setNotice('本次查询失败。可再次核对同一个撤销号码。');}
    });
  }

  return <section aria-label="本次采用的撤销">
    {!operation&&<button type="button" className="button" ref={previewButton} disabled={!available||busy} onClick={prepare}>预检撤销本次采用</button>}
    {operation?.stage==='submitting'&&<p role="status">正在撤销 · 撤销操作号 {operation.approval.operationId}</p>}
    {operation?.stage==='unknown'&&<>
      <p role="status">撤销结果待核对 · 撤销操作号 {operation.approval.operationId}</p>
      <button type="button" className="button" disabled={!available||busy} onClick={check}>核对原撤销操作</button>
    </>}
    {operation?.stage==='done'&&<>
      <p role="status">已撤销本次采用 · 草稿 r{operation.receipt.draftRevision}</p>
      <p>撤销操作号 {operation.receipt.operationId}</p>
    </>}
    {notice&&<p role="status">{notice}</p>}
    {available&&preview&&<Confirmation title="确认撤销本次采用" confirmLabel="确认撤销本次采用" fallback={fallback} returnFocus={previewButton}
      summary={`原操作号 ${originalId} · 恢复本次采用的 ${preview.applied.rows.length} 项。`}
      cancel={()=>{setPreview(undefined);setNotice('已取消撤销预检。');}} commit={commit}>
      <TransactionDiff rows={preview.applied.rows} inverse/>
    </Confirmation>}
  </section>;
}

export function PlanTransactionReview({plan,port,canCheck,undo,offered,session}:ActivePlanTransaction&{offered:boolean;session:AgentSessionView}){
  const title=useId();
  const heading=useRef<HTMLHeadingElement>(null);
  const binding=JSON.stringify([session.sessionId,session.scopeRevision,plan.id,plan.revision]);
  const live=useRef({binding,connected:session.connected,offered});
  const active=useRef<{kind:Action}|undefined>(undefined);
  const [excluded,setExcluded]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview>();
  const [confirming,setConfirming]=useState(false);
  const [operation,setOperation]=useState<Operation>();
  const [action,setAction]=useState<Action>();
  const [notice,setNotice]=useState('');
  const canQuery=canCheck??session.connected;
  useLayoutEffect(()=>{
    const previous=live.current;
    live.current={binding,connected:session.connected,offered};
    const changed=previous.binding!==binding;
    if(!changed&&previous.connected===session.connected)return;
    setConfirming(false);
    setPreview(undefined);
    if(!changed&&session.stale&&canQuery){
      // A committed draft can invalidate the preview before its own receipt reaches the UI.
      if(active.current?.kind==='preview'){
        active.current=undefined;
        setAction(undefined);
      }
      setNotice('');
      return;
    }
    active.current=undefined;
    setAction(undefined);
    setOperation(old=>old?.stage==='submitting'?{...old,stage:'unknown'}:old);
    if(changed){setExcluded([]);setNotice('范围或方案已变化，请重新预检。');}
    else if(!session.connected)setNotice('已断开，预检失效。已提交的操作可在恢复连接后核对。');
  },[binding,session.connected,session.stale,offered,canQuery]);
  useLayoutEffect(()=>()=>{active.current=undefined;},[]);

  const shown=preview?.binding===binding?preview.value:undefined;
  const unresolved=operation?.stage==='submitting'||operation?.stage==='unknown';
  const otherSession=operation&&operation.sessionId!==session.sessionId;
  const showOperation=operation&&!otherSession&&(unresolved||operation.binding===binding);
  const canPreview=offered&&session.connected&&!action&&!unresolved&&excluded.length<plan.edits.length;
  if(!offered&&!showOperation)return null;

  async function work(kind:Action,run:(isCurrent:()=>boolean)=>Promise<void>){
    if(active.current)return;
    const token={kind};
    active.current=token;
    setAction(kind);
    setNotice('');
    try{await run(()=>active.current===token);}
    finally{if(active.current===token){active.current=undefined;setAction(undefined);}}
  }
  function prepare(){
    if(!canPreview)return;
    setPreview(undefined);
    void work('preview',async current=>{
      try{
        const result=await port.preview(plan,excluded);
        if(!current())return;
        if(!result.ok){setNotice(reasons[result.reason]);return;}
        if(result.value.planId!==plan.id||result.value.planRevision!==plan.revision){setNotice(reasons.STALE);return;}
        setPreview({binding,value:result.value});
      }catch{if(current())setNotice('未能读取预检。可主动再次预检。');}
    });
  }
  function commit(){
    if(active.current||!confirming||!shown||!live.current.connected||!live.current.offered||live.current.binding!==binding)return;
    const approval={operationId:crypto.randomUUID(),token:shown.token};
    const request:Operation={binding,sessionId:session.sessionId,approval,preview:shown,stage:'submitting'};
    setOperation(request);
    setConfirming(false);
    setPreview(undefined);
    void work('apply',async current=>{
      try{
        const result=await port.confirm(approval);
        if(!current())return;
        if(result.ok&&matches(result.value,request)){
          setOperation({...request,stage:'applied',receipt:result.value});
        }else if(!result.ok&&result.reason!=='INTERRUPTED'){
          setOperation({...request,stage:'refused',reason:result.reason});
        }else setOperation({...request,stage:'unknown'});
      }catch{if(current())setOperation({...request,stage:'unknown'});}
    });
  }
  function check(){
    if(!operation||operation.stage!=='unknown'||!canQuery||session.sessionId!==operation.sessionId)return;
    const request=operation;
    void work('check',async current=>{
      try{
        const result=await port.check(request.approval.operationId);
        if(!current())return;
        if(!result.ok){setNotice(reasons[result.reason]);return;}
        if(result.value&&matches(result.value,request)){
          setOperation({...request,binding,stage:'applied',receipt:result.value});
        }else if(result.value)setNotice('返回的回执无法对应原操作，仍需核对。');
        else setNotice('本次查询尚未读到原提交，结果仍待核对。');
      }catch{if(current())setNotice('本次未能核对原操作。可再次查询原号码。');}
    });
  }
  return <section className="creative-agent-tx" aria-labelledby={title}>
    <h3 id={title} ref={heading} tabIndex={-1}>整套配置</h3>
    {unresolved&&otherSession&&<p role="status">上一会话仍有待核对的操作。请回到原会话核对后继续。</p>}
    {offered&&<><p>方案 {plan.id} · 修订 {plan.revision}</p>
      <fieldset disabled={!session.connected||!!action||unresolved}>
        <legend>选择本次应用项</legend>
        {plan.edits.map(edit=><label key={edit.id}><input type="checkbox" checked={!excluded.includes(edit.id)} onChange={()=>{
          setExcluded(ids=>ids.includes(edit.id)?ids.filter(id=>id!==edit.id):[...ids,edit.id]);
          setPreview(undefined);
          setNotice('');
        }}/><span>{ownerLabel(edit.owner)} · {fieldLabel(edit)}{edit.instanceId?' · '+edit.instanceId:''} · {edit.optionId}</span></label>)}
      </fieldset>
      <div className="creative-agent-actions"><button type="button" className="button" onClick={prepare} disabled={!canPreview}>
        {action==='preview'?'正在预检…':'预检所选差异'}
      </button>
      {shown&&<button type="button" className="button" disabled={!canPreview||!shown.rows.length} onClick={()=>setConfirming(true)}>查看并确认整套</button>}
      </div>
      {shown&&<details open><summary>预检差异（{shown.rows.length} 项）</summary><TransactionDiff rows={shown.rows}/>
        {shown.warnings.map((warning,index)=><p key={index}>{warning}</p>)}
      </details>}
    </>}
    {showOperation&&operation.stage==='submitting'&&<p role="status">正在应用，请保留原操作号 {operation.approval.operationId}。</p>}
    {showOperation&&operation.stage==='unknown'&&<>
      <p role="status">结果待核对 · 原操作号 {operation.approval.operationId}</p>
      <button type="button" className="button" onClick={check} disabled={!canQuery||!!action||session.sessionId!==operation.sessionId}>
        {action==='check'?'正在核对…':'核对原操作'}
      </button>
    </>}
    {showOperation&&operation.stage==='applied'&&<Receipt receipt={operation.receipt}>
      {undo&&<UndoReview key={operation.receipt.operationId} receipt={operation.receipt} port={undo} available={canQuery} fallback={heading}/>}
    </Receipt>}
    {showOperation&&operation.stage==='refused'&&<p role="status">应用未通过。{reasons[operation.reason]}</p>}
    {notice&&<p role="status">{notice}</p>}
    {confirming&&shown&&<Confirmation title="确认应用整套差异" confirmLabel="确认应用所选项" fallback={heading}
      summary={`${shown.planId} · 草稿 r${shown.draftRevision} · 一次确认 ${shown.rows.length} 项。`}
      cancel={()=>{setConfirming(false);setNotice('已取消确认，未提交应用。');}} commit={commit}>
      {!!shown.excluded.length&&<p>已排除 {shown.excluded.join('、')}。</p>}
      <TransactionDiff rows={shown.rows}/>
      {!!shown.warnings.length&&<ul>{shown.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul>}
    </Confirmation>}
  </section>;
}
