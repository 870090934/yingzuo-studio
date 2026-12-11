import {useEffect, useId, useRef, useState, type RefObject} from 'react';
import type {Context, Difference, Inspection, LookSummary, Mode, Origin, Owner, Reason, Receipt, Slot} from '../../shared/portrait-look';
import {groupDifferencesByOwner, type LookReadService} from './read-only';
import {useReadOnlyLook} from './use-read-only-look';
import {LookConfirmationDialog,LookOperationNotice,LookReceiptHistory} from './PortraitLookOperations';
import {changeLabels,confirmationRows,modeLabels,ownerLabels,referenceRoles} from './operation-display';
import {requestKey} from './operation-requests';
import {useLookHistory} from './use-look-history';
import {useLookOperations} from './use-look-operations';
import type {LookWrites} from './write-client';
import type {WriteDirectory} from '../../shared/portrait-look-b';
import {catalogAvailability,catalogCategory,catalogFamilies,catalogIllustrationSource,filterCatalog,isReferenceLook,type CatalogLook} from './catalog-display';

const stateNames: Record<Difference['state'],string> = {
  available:'可预览', locked:'已锁定', conflict:'有冲突', permission:'需授权', unsupported:'不可用', adopted:'已在草稿中',
};
const bodyLabels: Record<Inspection['bodyState'],string> = {
  current:'当前正文', candidate:'候选正文', fallback:'受阻 · 回退至当前有效正文', unavailable:'正文不可展示',
};

function StyleCatalog({catalog, chosen, onChoose, heading}: {
  catalog: readonly CatalogLook[]; chosen?: string; onChoose:(id:string)=>void; heading:RefObject<HTMLHeadingElement|null>;
}) {
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const [family,setFamily] = useState('');
  const [starsOnly,setStarsOnly] = useState(false);
  const [stars,setStars] = useState<string[]>([]);
  const titleId=useId(), searchId=useId();
  const categories=[...new Set(catalog.map(catalogCategory))];
  const families=catalogFamilies(catalog);
  const filter=categories.includes(category)?category:'';
  const selectedFamily=families.includes(family)?family:'';
  const items=filterCatalog(catalog,{query,category:filter,family:selectedFamily,favorites:starsOnly?stars:undefined});
  function favorite(id:string) {
    setStars(previous=>previous.includes(id)?previous.filter(value=>value!==id):[...previous,id]);
  }
  return <aside className="pl-panel pl-catalog" aria-labelledby={titleId}>
    <div className="pl-panel-title"><h3 id={titleId} ref={heading} tabIndex={-1}>风格目录</h3><span>{items.length} 项</span></div>
    {catalog.length>0&&<>
      <label className="pl-visually-hidden" htmlFor={searchId}>搜索风格</label>
      <input id={searchId} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="搜索风格、说明或编号"/>
      <div className="pl-filters">
        <select aria-label="风格分类" value={filter} onChange={event=>setCategory(event.target.value)}>
          <option value="">全部分类</option>{categories.map(name=><option key={name}>{name}</option>)}
        </select>
        <button type="button" aria-pressed={starsOnly} onClick={()=>setStarsOnly(!starsOnly)}>仅看收藏</button>
        {!!families.length&&<select className="pl-family-filter" aria-label="风格家族" value={selectedFamily} onChange={event=>setFamily(event.target.value)}>
          <option value="">全部家族</option>{families.map(name=><option key={name}>{name}</option>)}
        </select>}
      </div>
    </>}
    {items.length>0?<ul className="pl-styles">{items.map(card=><li key={card.id} className={chosen===card.id?'current':''}>
      <button className="pl-style" type="button" aria-current={chosen===card.id} onClick={()=>onChoose(card.id)}>
        <span><strong>{card.title}</strong><small>{[catalogCategory(card),catalogAvailability(card)].filter(Boolean).join(' · ')}</small></span>
      </button>
      <button type="button" className="pl-star" aria-label={'本次窗口收藏 '+card.title} aria-pressed={stars.includes(card.id)}
        onClick={()=>favorite(card.id)}>{stars.includes(card.id)?'★':'☆'}</button>
    </li>)}</ul>:<p className="pl-empty">{catalog.length?'没有匹配的风格。可清除搜索或筛选。':'暂无可查看的风格。'}</p>}
  </aside>;
}

function StyleDetails({look}: {look: CatalogLook}) {
  const illustrations=(look.illustrations??[]).flatMap(image=>{
    const source=catalogIllustrationSource(image.src);
    return source?[{...image,source}]:[];
  });
  const hasIllustrations=illustrations.length>0;
  return <div className={hasIllustrations?'pl-feature':'pl-feature without-reference'}>
    <div className="pl-feature-description">
      <span className="pl-category">{[catalogCategory(look),look.family,catalogAvailability(look)].filter(Boolean).join(' · ')}</span>
      <h4>{look.title}</h4><p>{look.description}</p>
      {look.researchCoordinate&&<p className="pl-hint">研究编号 {look.researchCoordinate}</p>}
      {!!look.scenarios?.length&&<p className="pl-scenarios"><strong>适用场景</strong> {look.scenarios.join('、')}</p>}
      {look.brief&&<details className="pl-hint"><summary>拍摄简报 · 手动参考</summary><p>{look.brief.full}</p><p>{look.brief.short}</p></details>}
      {look.limitation&&<p className="pl-hint">{look.limitation}</p>}
      {look.catalogKind&&!hasIllustrations&&<p className="pl-hint">图例待补</p>}
    </div>
    {hasIllustrations&&<div className="pl-illustrations">
      <div>风格图例 · 仅供浏览</div>
      {illustrations.map(image=><figure className="pl-art" key={image.src}>
        <a href={image.src} target="_blank" rel="noreferrer" aria-label={'查看大图：'+image.alt}>
          <img src={image.src} alt={image.alt} loading="lazy" decoding="async"/>
        </a>
        <figcaption>{image.source}{image.caption&&<> · {image.caption}</>}</figcaption>
      </figure>)}
    </div>}
  </div>;
}

function ReferenceList({slots, assetNames}: {slots: readonly Slot[]; assetNames: ReadonlyMap<string,string>}) {
  if (!slots.length) return <p className="pl-empty">无参考附件</p>;
  return <ol className="pl-references">
    {slots.map(slot=><li key={slot.index}>
      <strong>{referenceRoles[slot.role]}{assetNames.has(slot.asset.id)?' · '+assetNames.get(slot.asset.id):''}</strong>
      <span>{[...slot.purposes, !slot.available&&'当前不可用'].filter(Boolean).join(' · ')}</span>
    </li>)}
  </ol>;
}

function CreationDetails({context, assetNames}: {context:Context; assetNames:ReadonlyMap<string,string>}) {
  return <section className="pl-context" aria-label="当前创作">
    <div className="pl-context-title"><h4>当前创作</h4><span>{context.name}</span></div>
    <dl>
      <div><dt>人物</dt><dd>{context.person?.displayName??'未选择人物'}</dd></div>
      <div><dt>镜头</dt><dd>当前镜头</dd></div>
      {context.person&&<div><dt>身份范围</dt><dd>面部结构</dd></div>}
      {context.authority==='sync-pending'&&<div><dt>同步</dt><dd>创作条件待同步</dd></div>}
    </dl>
    <ReferenceList slots={context.references} assetNames={assetNames}/>
  </section>;
}

const originLabel=(origin:Origin|null, catalog:readonly LookSummary[], receipts:readonly Receipt[])=>{
  if (!origin) return null;
  if (origin.kind==='draft') return '当前草稿';
  const source=receipts.find(receipt=>receipt.id===origin.receiptId)?.lookTitle??
    catalog.find(look=>look.id===origin.look.id&&look.revision===origin.look.revision)?.title??origin.look.id;
  const revision=origin.look.revision;
  const displayRevision=revision.length>14?revision.slice(0,12)+'…':revision;
  return source+' · '+displayRevision+(origin.receiptId?' · 回执 '+origin.receiptId.slice(0,8)+'…':'');
};
const valueLabel=(value:Difference['before'])=>value?.display??'未设置';
const targetLabels: Record<string,string> = {frame:'当前画面', subject:'当前人物'};

function DifferenceLine({row, checked, formatOrigin, pick}:{
  row:Difference; checked:boolean; formatOrigin:(origin:Origin|null)=>string|null; pick:(checked:boolean)=>void;
}) {
  const id=useId();
  const name=<><span>{ownerLabels[row.owner]}</span><strong>{row.name}</strong></>;
  const before=formatOrigin(row.beforeOrigin);
  const after=formatOrigin(row.afterOrigin);
  return <li className={'pl-difference'+(checked?' selected':'')+(row.source==='derived'?' pl-derived':'')}>
    <div className="pl-difference-title">
      {row.source==='selection'?<label>
        <input type="checkbox" checked={checked} disabled={row.state==='unsupported'&&!checked}
          aria-describedby={id} onChange={event=>pick(event.target.checked)}/>{name}
      </label>:<div className="pl-derived-label">{name}<span>随主项预览</span></div>}
      <span className="pl-kind">{changeLabels[row.kind]}</span>
      <span className={'pl-state '+row.state}>{stateNames[row.state]}</span>
    </div>
    <dl className="pl-comparison">
      <div><dt>原值</dt><dd>{valueLabel(row.before)}{before&&<small title={row.beforeOrigin?.kind==='look'?row.beforeOrigin.receiptId:undefined}>{before}</small>}</dd></div>
      <div><dt>建议</dt><dd>{row.kind==='remove'?'移除该项':valueLabel(row.after)}{after&&<small>{after}</small>}</dd></div>
    </dl>
    <p className="pl-reason" id={id}>{[targetLabels[row.target]??row.target,row.reason?.message].filter(Boolean).join(' · ')}</p>
  </li>;
}

function ReasonFeedback({reason}: {reason?:Reason}) {
  if (!reason) return null;
  return <p className={reason.code==='READ_ONLY'||reason.code==='EMPTY_CATALOG'?'pl-hint':'pl-warning'} role="status">
    {reason.code==='PERMISSION_REQUIRED'&&'需授权 · '}{reason.message}
  </p>;
}

const recoveryCodes = new Set<Reason['code']>(['LOCKED','CONFLICT','PERMISSION_REQUIRED','REBUILD_OWNER']);
const emptyNames: ReadonlyMap<string,string> = new Map();

type Reviewed =
  | {action:'apply'; view:Inspection; rows:readonly Difference[]}
  | {action:'undo'; directory:WriteDirectory; receipt:Receipt; rows:readonly Difference[]};

export function PortraitLookReadOnly({initialLook, service, subscribe, writes, onDraftChanged, onOpenOwner, unsynced, adopted, generationBlocker, assetNames=emptyNames}: {
  initialLook?:{id:string;revision:string};
  service?:LookReadService;
  writes?:LookWrites;
  onDraftChanged?:()=>void;
  subscribe?:Parameters<typeof useReadOnlyLook>[1];
  onOpenOwner?:(owner:Owner)=>void;
  unsynced?:boolean;
  adopted?:boolean;
  generationBlocker?:string;
  assetNames?:ReadonlyMap<string,string>;
}) {
  const state=useReadOnlyLook(service,subscribe);
  const {catalog, directory, look, mode, response, rows}=state;
  const located=useRef<typeof initialLook>(undefined);
  useEffect(()=>{
    if(!initialLook||!catalog||located.current===initialLook)return;
    located.current=initialLook;
    if(catalog.some(row=>row.id===initialLook.id&&row.revision===initialLook.revision))state.setLookId(initialLook.id);
  },[initialLook,catalog,state.setLookId]);
  const referenceOnly=isReferenceLook(look);
  const catalogHeading=useRef<HTMLHeadingElement>(null), diffHeading=useRef<HTMLHeadingElement>(null);
  const previewHeading=useRef<HTMLHeadingElement>(null);
  const diffId=useId(), previewId=useId();
  const [copyNotice,setCopyNotice]=useState<{response:Inspection;text:string}>();
  const [reviewed,setReviewed]=useState<Reviewed>();
  const writeDirectory=writes&&directory?.schema===2?directory:undefined;
  const hasWriteSession=!!writes&&state.lastDirectory?.schema===2;
  const hasAdopted=adopted??response?.effective.some(item=>item.origin.kind==='look');
  const operations=useLookOperations({directory:writeDirectory,writes,refresh:state.refresh,onCommitted:onDraftChanged});
  const canUndo=!!writeDirectory&&!unsynced&&!operations.pending&&writeDirectory.context.authority==='current';
  const canApply=canUndo&&!referenceOnly&&response?.context.authority==='current';
  const confirmRows=response?.bodyState==='candidate'&&!response.stopReason&&response.approval?confirmationRows(response):undefined;
  const history=useLookHistory(writeDirectory,writes?.history,!look||referenceOnly);
  const receipts=writeDirectory?(response?.receipts??history.receipts??[]).filter(receipt=>receipt.creationKey===writeDirectory.creationKey):[];
  const formatOrigin=(origin:Origin|null)=>originLabel(origin,catalog??[],receipts);
  const visibleNotices=operations.statuses.filter(item=>['submitting','checking','unknown'].includes(item.state));
  const lastSettled=operations.statuses.filter(item=>!['submitting','checking','unknown'].includes(item.state)).at(-1);
  if(lastSettled)visibleNotices.push(lastSettled);
  const reviewedReceipt=reviewed?.action==='undo'?receipts.find(receipt=>receipt.id===reviewed.receipt.id):undefined;
  const validConfirmation=reviewed?.action==='apply'?canApply&&reviewed.view===response&&!!confirmRows:
    !!reviewed&&canUndo&&reviewed.directory===writeDirectory&&reviewedReceipt?.canUndo===true;
  const groups=groupDifferencesByOwner(rows??[]);
  const derivedSelection=new Set(response?.confirmationIds);
  const context=response?.context??directory?.context;
  const body=response && response.bodyState!=='unavailable'?response[mode]:undefined;
  const dismissed=response?.picked.length!==state.chosen.length && !!response && state.chosen.length>0;
  const recoveryOwners=new Set<Owner>();
  for (const row of rows??[]) {
    if ((row.reason&&recoveryCodes.has(row.reason.code))||
        (response?.stopReason&&recoveryCodes.has(response.stopReason.code)&&response.stopReason.keys.includes(row.effectiveKey))) {
      recoveryOwners.add(row.owner);
    }
  }

  function jump(heading: RefObject<HTMLHeadingElement|null>) {
    heading.current?.scrollIntoView({block:'start'});
    heading.current?.focus({preventScroll:true});
  }
  function reviewUndo(receipt:Receipt) {
    if (writeDirectory&&canUndo&&receipt.canUndo) {
      setReviewed({action:'undo',directory:writeDirectory,receipt,rows:receipt.writes.map(row=>row.difference)});
    }
  }
  function submitReviewed() {
    if (!reviewed||!validConfirmation||!writeDirectory) return;
    const labels={creationLabel:writeDirectory.context.person?.displayName??writeDirectory.context.name,lookTitle:reviewed.action==='undo'?reviewed.receipt.lookTitle:look?.title};
    const creationKey=writeDirectory.creationKey;
    if (reviewed.action==='apply'&&reviewed.view.approval) {
      void operations.submit(creationKey,{action:'apply',approval:reviewed.view.approval},labels,()=>state.clear(state.chosen));
    } else if (reviewed.action==='undo') {
      void operations.submit(creationKey,{action:'undo',receiptId:reviewed.receipt.id},labels);
    }
    setReviewed(undefined);
  }
  async function copyBody() {
    if (!response || body===undefined) return;
    try {
      await navigator.clipboard.writeText(body);
      setCopyNotice({response,text:'已复制'+modeLabels[mode]+'正文。'});
    } catch {
      setCopyNotice({response,text:'无法访问剪贴板，请在正文中手动复制。'});
    }
  }

  return <section className="pl" aria-label={hasWriteSession?'PortraitLook 采用与回执':'PortraitLook 只读预览'}>
    <div className="pl-intro">
      <strong>{hasWriteSession?'人像风格 · 采用与回执':'里程碑 A · 只读预览'}</strong>
      {hasWriteSession&&<p>{hasAdopted?
        (writeDirectory?.features.lookGeneration?'当前草稿已采用人像风格。使用工作台「生成」查看实际采用的正文与参考图。':'当前草稿已采用人像风格，带人像风格的生成将在后续阶段开放。'):
        (writeDirectory?.features.lookGeneration?'当前草稿尚未采用人像风格。普通创作沿用工作台原有流程。':'普通创作沿用工作台原有流程。带人像风格的生成将在后续阶段开放。')}</p>}
      {hasAdopted&&generationBlocker&&<p role="status">当前生成受限 · {generationBlocker}</p>}
      {look&&<p>当前浏览 · {look.title}。{referenceOnly?'查看其风格和版式说明。':'勾选参数可比较正文，确认后写入草稿。'}</p>}
      {unsynced&&<p role="status">工作台有未同步的编辑，预览以已保存内容为准。</p>}
    </div>
    <nav className="pl-jump" aria-label="窄窗区域导航">
      <button type="button" onClick={()=>jump(catalogHeading)}>风格目录</button>
      <button type="button" onClick={()=>jump(diffHeading)}>参数差异</button>
      <button type="button" onClick={()=>jump(previewHeading)}>正文预览</button>
    </nav>
    <div className="pl-layout">
      <StyleCatalog catalog={catalog??[]} chosen={look?.id} onChoose={state.setLookId} heading={catalogHeading}/>
      <section className="pl-panel pl-review" aria-labelledby={diffId} aria-busy={state.loading}>
        <div className="pl-panel-title"><h3 id={diffId} ref={diffHeading} tabIndex={-1}>风格与参数差异</h3>
          {!!rows?.length&&<span>{rows.length} 项差异</span>}
        </div>
        {look&&<StyleDetails look={look}/>}
        {context&&<CreationDetails context={context} assetNames={assetNames}/>}
        {directory?.stopReason?.code!==response?.stopReason?.code&&<ReasonFeedback reason={directory?.stopReason}/>}
        {state.error&&<p role="alert" className="pl-error">{state.error}</p>}
        {state.expired&&<p role="status" className="pl-warning">预览已过期。{state.expired}请刷新预览。</p>}
        {state.loading&&<p role="status" className="pl-hint">{directory?'正在读取差异…':'正在读取风格目录和创作条件…'}</p>}
        {groups.size>0&&look&&<div className="pl-differences" role="group" aria-label="参数差异">
          {[...groups].map(([owner, ownerGroups])=><section aria-label={ownerLabels[owner]} className="pl-owner-differences" key={owner}>
            <h4>{ownerLabels[owner]}</h4><ul>
              {[...ownerGroups].map(([id, group])=><li className="pl-group" key={id}><ul
                aria-label={group.primary.map(row=>row.name).join('、')||'关联差异'}>
                {[...group.primary,...group.derived].map(row=><DifferenceLine key={row.id} row={row} formatOrigin={formatOrigin}
                  checked={row.source==='selection'?state.chosen.includes(row.id):derivedSelection.has(row.id)}
                  pick={checked=>state.pick(row.id,checked)}/>)}
              </ul></li>)}
            </ul>
          </section>)}
        </div>}
        {referenceOnly&&<p className="pl-hint">此条目仅供参考，没有可采用的参数。</p>}
        {response&&rows?.length===0&&<p className="pl-empty">暂无可预览的参数差异。</p>}
        {!!state.effective?.length&&<details className="pl-effective">
          <summary>当前有效参数</summary>
          <ul>{state.effective.map(item=>{
            const receiptId=item.origin.kind==='look'?item.origin.receiptId:undefined;
            const receipt=receiptId?receipts.find(receipt=>receipt.id===receiptId):undefined;
            const parameter=rows?.find(row=>row.effectiveKey===item.effectiveKey)??
              receipt?.writes.find(write=>write.difference.effectiveKey===item.effectiveKey)?.difference;
            return <li key={item.effectiveKey}>
              {parameter?.name??'已保存参数'} · {item.value.display}
              <small title={receiptId}>{formatOrigin(item.origin)}</small>
            </li>;
          })}</ul>
        </details>}
        {onOpenOwner&&recoveryOwners.size>0&&<div className="pl-actions">
          {[...recoveryOwners].map(owner=><button type="button" key={owner} onClick={()=>onOpenOwner(owner)}>打开{ownerLabels[owner]}配置器</button>)}
        </div>}
      </section>
      <aside className="pl-panel pl-preview" aria-labelledby={previewId}>
        <div className="pl-panel-title"><h3 id={previewId} ref={previewHeading} tabIndex={-1}>正文预览</h3></div>
        <p className="pl-body-state" role="status">{referenceOnly?'仅供参考，无生成正文':response?bodyLabels[response.bodyState]:
          state.expired?'预览已过期':state.loading?'正在读取预览…':state.error?'读取失败':'暂无正文'}</p>
        {!referenceOnly&&<><div className="pl-modes" role="group" aria-label="正文模式">
          {(Object.keys(modeLabels) as Mode[]).map(key=><button type="button" key={key} aria-pressed={mode===key}
            onClick={()=>state.setMode(key)}>{modeLabels[key]}</button>)}
        </div>
        <div className="pl-body" role="region" aria-label="正文原文" aria-busy={state.loading} tabIndex={0}>
          {body!==undefined?<pre>{body}</pre>:<p>{state.loading?'等待本次读取。':'当前没有可复制的正文。'}</p>}
        </div></>}
        <ReasonFeedback reason={response?.stopReason}/>
        {response&&response.bodyState!=='unavailable'&&<section className="pl-commit" aria-label="正文使用条件">
          <div className="pl-section-title"><h4>正文使用条件</h4><span>画幅 {response.taskRatio??'未设置'}</span></div>
          <ReferenceList slots={response.attachments} assetNames={assetNames}/>
        </section>}
        {response&&response.picked.length>0&&<p className="pl-hint">已选 {response.picked.length} 个主项，成组差异 {response.confirmationIds.length} 项。</p>}
        {dismissed&&<p className="pl-hint" role="status">部分选择已失效。可清除选择后重新勾选。</p>}
        <div className="pl-actions">
          {state.chosen.length>0&&<button type="button" onClick={()=>state.clear()}>清除选择</button>}
          <button type="button" onClick={state.refresh}>刷新预览</button>
          {!referenceOnly&&<button type="button" disabled={body===undefined} onClick={()=>void copyBody()}>复制正文</button>}
          {hasWriteSession&&!referenceOnly&&<button type="button" className="pl-op-submit" disabled={!canApply||!confirmRows}
            onClick={()=>{if(response&&confirmRows&&canApply)setReviewed({action:'apply',view:response,rows:confirmRows});}}>检查并确认</button>}
        </div>
        {copyNotice&&copyNotice.response===response&&<p className="pl-hint" role="status">{copyNotice.text}</p>}
        {hasWriteSession&&<>
          {visibleNotices.map(item=>{
            const receipt=receipts.find(row=>row.creationKey===item.creationKey&&row.requestId===item.requestId);
            const creationLabel=receipt?.subject??item.creationLabel??
              (item.creationKey!==state.lastDirectory?.creationKey?'其他创作':undefined);
            return <LookOperationNotice key={requestKey(item)}
              notice={{...item,creationLabel,lookTitle:receipt?.lookTitle??item.lookTitle}}
              onCheck={writeDirectory?()=>void operations.check(item):undefined}
              onEndMissing={writeDirectory?.features.settleMissing&&item.mayEndMissing?()=>void operations.check(item,true):undefined}
              onRefresh={state.refresh}/>;
          })}
          {history.loading&&<p role="status" className="pl-hint">正在读取历史回执…</p>}
          {history.error&&<p role="alert" className="pl-error">{history.error}</p>}
          {(response||history.receipts)&&<LookReceiptHistory receipts={receipts} pending={!canUndo}
            onUndo={writeDirectory?reviewUndo:undefined}/>}
        </>}
      </aside>
    </div>
    {reviewed&&<LookConfirmationDialog action={reviewed.action} rows={reviewed.rows}
      description={reviewed.action==='apply'?
        [reviewed.view.context.name,reviewed.view.context.person?.displayName,look?.title,modeLabels[reviewed.view.mode]+'正文'].filter(Boolean).join(' · '):
        [reviewed.receipt.subject,reviewed.receipt.lookTitle,'回执 '+reviewed.receipt.id].join(' · ')}
      blockedReason={validConfirmation?undefined:'当前确认依据已失效，请返回检查后重新预览。'}
      fallback={previewHeading} onClose={()=>setReviewed(undefined)} onSubmit={submitReviewed}/>}
  </section>;
}
