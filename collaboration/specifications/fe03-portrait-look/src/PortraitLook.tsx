import {useEffect, useId, useLayoutEffect, useRef, useState, type RefObject} from 'react';
import {usePortraitLook, type OperationNotice} from './usePortraitLook';
import {changeNames, stateNames, type BodyMode, type Difference, type Inspection, type LookCard, type PortraitLookAdapter, type Receipt} from './view';

export interface PortraitLookProps {
  adapter:PortraitLookAdapter;
  catalog:readonly LookCard[];
  creationKey:string;
  previewLabel?:string;
}
const modes:Record<BodyMode,string>={full:'完整',short:'精简'};
const valueLabel=(value:string|null)=>value??'未设置';

function StyleCatalog({catalog,chosen,onChoose,heading}:{catalog:readonly LookCard[];chosen:string;onChoose:(id:string)=>void;heading:RefObject<HTMLHeadingElement|null>}){
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [starsOnly,setStarsOnly]=useState(false);
  const [stars,setStars]=useState<string[]>([]);
  const titleId=useId(),searchId=useId();
  const categories=[...new Set(catalog.map(card=>card.category))];
  const items=catalog.filter(card=>(!category||card.category===category)&&(!starsOnly||stars.includes(card.id))&&
    [card.id,card.title,card.category].some(text=>text.toLowerCase().includes(query.trim().toLowerCase())));
  function favorite(id:string){
    setStars(previous=>previous.includes(id)?previous.filter(value=>value!==id):[...previous,id]);
  }
  return <aside className="pl-panel pl-catalog" aria-labelledby={titleId}>
    <div className="pl-panel-title"><h2 id={titleId} ref={heading} tabIndex={-1}>风格目录</h2><span>{items.length} 项</span></div>
    <label className="pl-visually-hidden" htmlFor={searchId}>搜索风格</label>
    <input id={searchId} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="搜索名称或编号"/>
    <div className="pl-filters">
      <select aria-label="风格分类" value={category} onChange={event=>setCategory(event.target.value)}>
        <option value="">全部分类</option>{categories.map(name=><option key={name}>{name}</option>)}
      </select>
      <button type="button" aria-pressed={starsOnly} onClick={()=>setStarsOnly(!starsOnly)}>仅看收藏</button>
    </div>
    {items.length?<ul className="pl-styles">{items.map(card=><li key={card.id} className={chosen===card.id?'current':''}>
      <button className="pl-style" type="button" aria-current={chosen===card.id} onClick={()=>onChoose(card.id)}>
        <span className={`pl-swatch ${card.visual??''}`} aria-hidden="true"/>
        <span><small>{card.id}</small><strong>{card.title}</strong><small>{card.category}</small></span>
      </button>
      <button type="button" className="pl-star" aria-label={'收藏 '+card.title} aria-pressed={stars.includes(card.id)} onClick={()=>favorite(card.id)}>
        {stars.includes(card.id)?'★':'☆'}
      </button>
    </li>)}</ul>:<p className="pl-empty">没有匹配的风格。可清除搜索或筛选。</p>}
  </aside>;
}

function StyleDetails({look,context}:{look:LookCard;context?:Inspection['context']}){
  const showReference=!!(look.reference||look.visual);
  return <>
    <div className={`pl-feature ${showReference?'':'without-reference'}`}>
      {showReference&&<figure className={`pl-art ${look.visual??''}`}>
        {look.reference?<img src={look.reference.url} alt={look.reference.alt}/>:
          <div className="pl-illustration" role="img" aria-label={look.referenceCaption}><i/><i/><i/></div>}
        <figcaption>{look.referenceCaption}</figcaption>
      </figure>}
      <div className="pl-feature-description">
        <span className="pl-category">{look.category} · {look.id}</span>
        <h3>{look.title}</h3><p>{look.description}</p>
        <ul>{look.referenceNotes.map(note=><li key={note}>{note}</li>)}</ul>
      </div>
    </div>
    {context&&<section className="pl-context" aria-label="当前创作">
      <div className="pl-context-title"><h3>当前创作</h3><span>{context.name}</span></div>
      <dl>
        <div><dt>人物</dt><dd>{context.person}</dd></div>
        <div><dt>镜头</dt><dd>{context.shot}</dd></div>
        <div><dt>身份范围</dt><dd>{context.identityScope}</dd></div>
        <div><dt>参考用途</dt><dd>{context.references.map(item=><span key={item.name}>{item.name} · {item.use}</span>)}</dd></div>
      </dl>
    </section>}
  </>;
}

function DifferenceLine({row,checked,paused,pick}:{row:Difference;checked:boolean;paused:boolean;pick:(checked:boolean)=>void}){
  const id=useId();
  return <li className={`pl-difference ${checked?'selected':''}`}>
    <div className="pl-difference-title">
      <label><input type="checkbox" checked={checked} disabled={paused||(row.state!=='available'&&!checked)} aria-describedby={id}
        onChange={event=>pick(event.target.checked)}/><span>{row.owner}</span><strong>{row.name}</strong></label>
      <span className="pl-kind">{changeNames[row.kind]}</span>
      <span className={`pl-state ${row.state}`}>{stateNames[row.state]}</span>
    </div>
    <dl className="pl-comparison">
      <div><dt>原值</dt><dd>{valueLabel(row.before)}</dd></div>
      <div><dt>建议</dt><dd>{row.kind==='remove'?'移除该项':valueLabel(row.after)}</dd></div>
    </dl>
    <p className="pl-reason" id={id}>{row.target} · {row.reason}</p>
  </li>;
}

function ChangeList({rows}:{rows:readonly Difference[]}){
  return <ul className="pl-changes">{rows.map(row=><li key={row.id}>
    <strong>{changeNames[row.kind]} · {row.owner} / {row.name}</strong>
    <span>{valueLabel(row.before)} → {row.kind==='remove'?'移除':valueLabel(row.after)}</span>
  </li>)}</ul>;
}

function ReceiptHistory({receipts,pending,unsettledRequest,onUndo}:{
  receipts:readonly Receipt[];pending:boolean;unsettledRequest?:string;onUndo:(receipt:Receipt)=>void;
}){
  return <section className="pl-history" aria-label="当前创作的操作回执">
    <div className="pl-section-title"><h3>操作回执</h3><span>{receipts.length} 份</span></div>
    {receipts.length?<ol>{receipts.map(receipt=><li className="pl-receipt" key={receipt.id}>
      <details>
        <summary><span>{receipt.action==='apply'?'采用':'撤销'} · {receipt.lookTitle}</span><small>{receipt.id}</small></summary>
        <p>{receipt.subject} · {modes[receipt.mode]}正文{receipt.reverses&&' · 撤销 '+receipt.reverses}</p>
        <ChangeList rows={receipt.changes}/>
      </details>
      {receipt.requestId===unsettledRequest&&<small className="pl-undo-hint">已读到关联回执，原操作待核对。</small>}
      {receipt.action==='apply'&&(receipt.canUndo?
        <button type="button" className="pl-text-button" disabled={pending} onClick={()=>onUndo(receipt)}>撤销 {receipt.id}</button>:
        <small className="pl-undo-hint">{receipt.undoHint}</small>)}
    </li>)}</ol>:<p className="pl-empty">当前创作暂无回执。</p>}
  </section>;
}

function Notice({operation,onCheck}:{operation:OperationNotice;onCheck:()=>void}){
  const problem=operation.phase==='unknown'||['blocked','expired'].includes(operation.outcome?.state??'');
  const appearance=problem?'problem':operation.phase==='done'?'':'working';
  return <section className={`pl-notice ${appearance}`} aria-label="当前操作">
    <p role="status">{operation.message}</p>
    <small>{operation.creationLabel} · {operation.lookTitle} · {operation.operation.requestId.slice(0,8)}</small>
    {operation.outcome?.receiptId&&<span>{operation.outcome.receiptId}</span>}
    {operation.phase==='unknown'&&<button type="button" onClick={onCheck}>核对原操作</button>}
  </section>;
}

function ActionDialog({title,description,label,rows,onClose,onSubmit,fallback}:{
  title:string;description:string;label:string;rows?:readonly Difference[];
  onClose:()=>void;onSubmit:()=>void;fallback:RefObject<HTMLHeadingElement|null>;
}){
  const ref=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null);
  const heading=useId(),body=useId(),submitted=useRef(false);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const opener=document.activeElement;
    dialog.showModal();
    cancel.current?.focus();
    return ()=>{
      dialog.close();
      if(!submitted.current&&opener instanceof HTMLElement&&opener.isConnected&&!opener.matches(':disabled')){
        opener.focus({preventScroll:true});
      }else fallback.current?.focus({preventScroll:true});
    };
  },[fallback]);
  return <dialog ref={ref} className="pl-dialog" aria-labelledby={heading} aria-describedby={body}
    onCancel={event=>{event.preventDefault();onClose();}}>
    <h2 id={heading}>{title}</h2>
    <p id={body}>{description}</p>
    {rows&&<ChangeList rows={rows}/>}
    <div className="pl-actions">
      <button type="button" ref={cancel} onClick={onClose}>返回检查</button>
      <button type="button" className="pl-primary" onClick={()=>{
        if(submitted.current)return;
        submitted.current=true;
        onSubmit();
      }}>{label}</button>
    </div>
  </dialog>;
}
export function PortraitLook({adapter,catalog,creationKey,previewLabel}:PortraitLookProps){
  const [lookByCreation,setLookByCreation]=useState<Record<string,string>>({});
  const [mode,setMode]=useState<BodyMode>('full');
  const [confirmation,setConfirmation]=useState<Inspection>();
  const [undoing,setUndoing]=useState<Receipt>();
  useEffect(()=>{
    setConfirmation(undefined);
    setUndoing(undefined);
  },[creationKey]);
  const look=catalog.find(item=>item.id===lookByCreation[creationKey])??catalog[0];
  const selection=usePortraitLook(adapter,creationKey,look?.id??'',mode);
  const {view,chosen,loading,error,notice,pending,expired,canReview}=selection;
  const catalogHeading=useRef<HTMLHeadingElement>(null),diffHeading=useRef<HTMLHeadingElement>(null);
  const previewHeading=useRef<HTMLHeadingElement>(null);
  const diffId=useId(),previewId=useId(),layoutId=useId();
  const confirming=confirmation&&confirmation===view&&canReview?confirmation:undefined;
  const shownReceipts=view?.receipts.filter(receipt=>receipt.creationKey===creationKey)??[];
  const ownedUndo=undoing?.creationKey===creationKey?shownReceipts.find(receipt=>receipt.id===undoing?.id&&receipt.canUndo):undefined;

  function jump(heading:RefObject<HTMLHeadingElement|null>){
    heading.current?.scrollIntoView({block:'start'});
    heading.current?.focus({preventScroll:true});
  }

  if(!look)return <p className="pl-empty">暂无可查看的风格。</p>;
  const hint=expired?'请刷新预览，并重新确认所选变更。':error?'读取失败，刷新可重试。':
    view?.stopReason??(loading?'正在读取当前预览…':pending?'先核对或等待当前操作。':'勾选建议，核对正文后确认。');
  const previewState=expired?'已过期':loading?'读取中':error?'读取失败':view?.stopReason?'部分建议不可用':view?.picked.length?'含待确认建议':'当前创作';

  return <section className="pl" aria-labelledby={layoutId}>
    <div className="pl-intro">
      <div><h1 id={layoutId}>人像风格 <span>PortraitLook</span></h1><p>把风格建议逐项用于当前创作。</p></div>
    </div>
    <nav className="pl-jump" aria-label="窄窗区域导航">
      <button type="button" onClick={()=>jump(catalogHeading)}>风格目录</button>
      <button type="button" onClick={()=>jump(diffHeading)}>参数差异</button>
      <button type="button" onClick={()=>jump(previewHeading)}>正文与回执</button>
    </nav>
    <div className="pl-layout">
      <StyleCatalog catalog={catalog} chosen={look.id} onChoose={id=>setLookByCreation(all=>({...all,[creationKey]:id}))} heading={catalogHeading}/>
      <section className="pl-panel pl-review" aria-labelledby={diffId}>
        <div className="pl-panel-title"><h2 id={diffId} ref={diffHeading} tabIndex={-1}>风格与参数差异</h2><span>{view?.differences.length??0} 项建议</span></div>
        <StyleDetails look={look} context={view?.context}/>
        {error&&<p role="alert" className="pl-error">{error}</p>}
        {!view&&!error&&<p role="status" className="pl-empty">正在读取当前创作…</p>}
        {view&&<ul className="pl-differences" aria-label="参数差异">
          {view.differences.map(row=><DifferenceLine key={row.id} row={row} checked={chosen.includes(row.id)}
            paused={pending||!!error} pick={checked=>selection.pick(row.id,checked)}/>)}
        </ul>}
      </section>
      <aside className="pl-panel pl-preview" aria-labelledby={previewId}>
        <div className="pl-panel-title"><h2 id={previewId} ref={previewHeading} tabIndex={-1}>正文与回执</h2><span>{[previewLabel,previewState].filter(Boolean).join(" · ")}</span></div>
        <div className="pl-modes" role="group" aria-label="正文模式">
          {(Object.keys(modes) as BodyMode[]).map(key=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{modes[key]}</button>)}
        </div>
        <div className="pl-body" role="region" aria-label="正文预览" aria-busy={loading} tabIndex={0}>
          {view?.preview[mode].map((line,index)=><p key={index}>{line}</p>)??<p>等待创作条件。</p>}
        </div>
        <div className="pl-commit">
          <div className="pl-section-title"><h3>本次选择</h3><span>{chosen.length} 项</span></div>
          {!!view?.picked.length&&<ChangeList rows={view.picked}/>}
          <p className="pl-hint" role="status">{hint}</p>
          <div className="pl-actions">
            <button type="button" onClick={selection.refresh} disabled={pending}>刷新预览</button>
            <button type="button" className="pl-primary" disabled={!canReview} onClick={()=>setConfirmation(view)}>检查并确认</button>
          </div>
        </div>
        {notice&&<Notice operation={notice} onCheck={()=>void selection.check()}/>}
        <ReceiptHistory receipts={shownReceipts} pending={pending||loading||!!error}
          unsettledRequest={pending?notice?.operation.requestId:undefined} onUndo={setUndoing}/>
      </aside>
    </div>
    {confirming&&<ActionDialog title="确认采用" label="确认应用" rows={confirming.picked}
      description={[confirming.context.name,look.title,modes[mode]+'正文'].join(' · ')} fallback={previewHeading}
      onClose={()=>setConfirmation(undefined)} onSubmit={()=>{setConfirmation(undefined);selection.apply(confirming,look.title);}}/>}
    {ownedUndo&&<ActionDialog title="确认撤销" label="撤销这份回执" rows={ownedUndo.changes}
      description={[ownedUndo.id,ownedUndo.lookTitle,ownedUndo.subject].join(' · ')} fallback={previewHeading}
      onClose={()=>setUndoing(undefined)} onSubmit={()=>{setUndoing(undefined);selection.undo(ownedUndo);}}/>}
  </section>;
}
