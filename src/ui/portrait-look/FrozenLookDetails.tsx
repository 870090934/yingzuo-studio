import type {FrozenLook} from '../../shared/portrait-look';
import {modeLabels,ownerLabels,referenceRoles} from './operation-display';

export function FrozenLookDetails({look}: {look: FrozenLook}) {
  return <section className="detail-section" aria-label="人像风格生成记录">
    <h4>人像风格生成记录</h4>
    <p className="muted">来自入队时保存的创作快照。</p>
    <dl className="metadata">
      <dt>风格版本</dt><dd>{look.look.id}<small>{look.look.revision}</small></dd>
      <dt>人物</dt><dd>{look.person.displayName}</dd>
      <dt>实际正文</dt><dd>{modeLabels[look.mode]}正文</dd>
      <dt>实际画幅</dt><dd>{look.ratio}</dd>
      {look.receiptIds.map((id,index)=><div className="job-modification-purpose" key={id}>
        <dt>采用回执 {index+1}</dt><dd>{id}</dd>
      </div>)}
    </dl>
    <h4>已冻结参数</h4>
    <dl className="metadata">
      {look.adopted.map(row=><div className="job-modification-purpose" key={row.effectiveKey}>
        <dt>{ownerLabels[row.owner.owner]}</dt>
        <dd>{row.value?.display??'已移除'}<small>{row.effectiveKey}</small>
          <small>{row.sourceLook.id} · {row.sourceLook.revision} · 回执 {row.receiptId}</small>
        </dd>
      </div>)}
    </dl>
    <h4>参考图用途</h4>
    {look.attachments.length?<dl className="metadata">
      {look.attachments.map(slot=><div className="job-modification-purpose" key={slot.index}>
        <dt>{referenceRoles[slot.role]}</dt><dd>{slot.purposes.join(' · ')||'未记录用途'}</dd>
      </div>)}
    </dl>:<p className="muted">这次生成没有参考图。</p>}
  </section>;
}
