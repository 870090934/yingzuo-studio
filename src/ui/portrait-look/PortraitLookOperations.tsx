import {useId, useLayoutEffect, useRef, type RefObject} from 'react';
import type {Difference, Receipt} from '../../shared/portrait-look';
import {changeLabels, modeLabels, ownerLabels} from './operation-display';

function ChangeList({rows}: {rows: readonly Difference[]}) {
  return <ul className="pl-op-changes" aria-label="变更清单">{rows.map(row=><li key={row.id}>
    <div><strong>{changeLabels[row.kind]} · {ownerLabels[row.owner]} / {row.name}</strong>
      {row.source==='derived'&&<span className="pl-op-derived">随主项确认</span>}</div>
    <dl>
      <div><dt>原值</dt><dd>{row.before?.display??'未设置'}</dd></div>
      <div><dt>{row.kind==='remove'?'操作':'新值'}</dt><dd>{row.kind==='remove'?'移除该项':row.after?.display??'未设置'}</dd></div>
    </dl>
  </li>)}</ul>;
}

export function LookConfirmationDialog({action, description, rows, blockedReason, onClose, onSubmit, fallback}: {
  action:'apply'|'undo';
  description:string;
  rows:readonly Difference[];
  blockedReason?:string;
  onClose:()=>void;
  onSubmit:()=>void;
  fallback:RefObject<HTMLElement|null>;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const heading=useId(), body=useId();
  const submitted=useRef(false);
  const title=action==='apply'?'确认采用人像风格':'确认撤销这份回执';
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const opener=dialog.ownerDocument.activeElement;
    dialog.showModal();
    cancel.current?.focus();
    return ()=>{
      dialog.close();
      if(!submitted.current&&opener instanceof HTMLElement&&opener.isConnected&&!opener.matches(':disabled,[aria-disabled="true"]')){
        opener.focus({preventScroll:true});
        if(dialog.ownerDocument.activeElement===opener)return;
      }
      fallback.current?.focus({preventScroll:true});
    };
  },[fallback]);
  return <dialog className="pl pl-op-dialog" ref={ref} aria-labelledby={heading} aria-describedby={body} onCancel={event=>{
    if(event.currentTarget!==event.target)return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }}>
    <h3 id={heading}>{title}</h3>
    <p id={body}>{description}</p>
    <ChangeList rows={rows}/>
    {blockedReason&&<p role="status" className="pl-warning">{blockedReason}</p>}
    <div className="pl-actions">
      <button type="button" ref={cancel} onClick={onClose}>返回检查</button>
      <button type="button" className="pl-op-submit" disabled={!!blockedReason||!rows.length} onClick={()=>{
        if(submitted.current||blockedReason||!rows.length)return;
        submitted.current=true;
        onSubmit();
      }}>{action==='apply'?'确认采用':'撤销指定回执'}</button>
    </div>
  </dialog>;
}

export function LookReceiptHistory({receipts, pending, onUndo}: {
  receipts:readonly Receipt[];
  pending?:boolean;
  onUndo?:(receipt:Receipt)=>void;
}) {
  return <section className="pl-op-history" aria-label="当前创作的操作回执">
    <div className="pl-section-title"><h4>操作回执</h4><span>{receipts.length} 份</span></div>
    {receipts.length?<ol>{receipts.map(receipt=><li className="pl-op-receipt" key={receipt.id}>
      <details>
        <summary><span>{receipt.action==='apply'?'采用':'撤销'} · {receipt.lookTitle}</span>
          <small>{receipt.writes.filter(row=>row.difference.source==='selection')
            .map(({difference})=>ownerLabels[difference.owner]+' / '+difference.name).join('、')}</small>
        </summary>
        <p>回执 {receipt.id}</p>
        <p>{receipt.subject} · {modeLabels[receipt.mode]}正文</p>
        {receipt.reverses&&<p>撤销回执 {receipt.reverses}</p>}
        <ChangeList rows={receipt.writes.map(({difference})=>difference)}/>
      </details>
      {receipt.action==='apply'&&receipt.canUndo&&onUndo&&<button type="button" className="pl-op-undo" disabled={pending}
        onClick={()=>onUndo(receipt)} aria-label={'撤销回执 '+receipt.id}>撤销此回执</button>}
      {receipt.action==='apply'&&!receipt.canUndo&&<p className="pl-hint">{receipt.undoReason?.message??'此回执当前不可撤销。'}</p>}
    </li>)}</ol>:<p className="pl-empty">当前创作暂无回执。</p>}
  </section>;
}

export type NoticeState = 'submitting'|'checking'|'unknown'|'applied'|'undone'|'blocked'|'expired'|'not-received';
export type LookNotice = {
  action:'apply'|'undo';
  state:NoticeState;
  requestId:string;
  message:string;
  creationLabel?:string;
  lookTitle?:string;
  receiptId?:string;
};
const noticeHeadings:Record<NoticeState,string>={
  submitting:'正在等待回执', checking:'正在核对原操作', unknown:'结果待核对',
  applied:'已采用', undone:'已撤销', blocked:'操作未完成', expired:'确认已过期', 'not-received':'原请求已结束',
};

export function LookOperationNotice({notice,onCheck,onEndMissing,onRefresh}: {
  notice:LookNotice;
  onCheck?:()=>void;
  onEndMissing?:()=>void;
  onRefresh?:()=>void;
}) {
  const problem=notice.state==='unknown'||notice.state==='blocked'||notice.state==='expired'||notice.state==='not-received';
  return <section className={'pl-op-notice'+(problem?' pl-op-problem':'')} aria-label="操作状态">
    <div role="status">
      <strong>{noticeHeadings[notice.state]}</strong>
      {notice.message&&<p>{notice.message}</p>}
    </div>
    <p className="pl-op-identifiers">
      {[(notice.action==='apply'?'采用':'撤销')+' · 原请求 '+notice.requestId,notice.creationLabel,notice.lookTitle,
        notice.receiptId&&'回执 '+notice.receiptId].filter(Boolean).join(' · ')}
    </p>
    {notice.state==='unknown'&&onCheck&&<button type="button" onClick={onCheck}>核对原操作</button>}
    {notice.state==='unknown'&&onEndMissing&&<>
      <p>后台未查到登记记录。结束原请求后，迟到的提交也不会执行。</p>
      <button type="button" onClick={onEndMissing}>结束未提交请求</button>
    </>}
    {(notice.state==='expired'||notice.state==='not-received')&&onRefresh&&<button type="button" onClick={onRefresh}>重新预览</button>}
  </section>;
}
