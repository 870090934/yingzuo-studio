import type {FrozenLook} from '../../shared/portrait-look';
import {providerName} from '../ProviderSwitch';
import {modeLabels,ownerLabels,referenceRoles} from './operation-display';

export function LookFreezeDetails({frozen,expanded=false}:{frozen?:FrozenLook;expanded?:boolean}){
 if(!frozen)return null;
 const bodyMode=frozen.mode==='mixed'?'按各参数采用时的模式':modeLabels[frozen.mode]+'正文';
 return <details open={expanded} className="detail-section">
  <summary>{expanded?'本次实际生成设置':'人像风格生成记录'} · {frozen.person.displayName} · {frozen.ratio}</summary>
  <dl className="metadata">
   <dt>生成通道</dt><dd>{providerName(frozen.provider)}</dd>
   <dt>正文模式</dt><dd>{bodyMode}</dd>
   <dt>实际画幅</dt><dd>{frozen.ratio}</dd>
  </dl>
  <h4>实际创作正文</h4><pre className="prompt-record">{frozen.selectedText}</pre>
  <h4>采用参数与来源</h4>
  <dl className="metadata">
   {frozen.adopted.map(row=><div className="job-modification-purpose" key={row.effectiveKey}>
    <dt>{ownerLabels[row.owner.owner]}</dt>
    <dd><strong>{row.parameterName}</strong> · {row.value?.display??'已移除'}
     <small>{row.lookTitle} · {modeLabels[row.mode]}正文 · 回执 {row.receiptId}</small>
     <small>风格修订 {row.sourceLook.revision}</small>
    </dd>
   </div>)}
  </dl>
  <h4>参考图用途</h4>
  {frozen.attachments.length?<dl className="metadata">
   {frozen.attachments.map(slot=><div className="job-modification-purpose" key={slot.index}>
    <dt>{slot.index}. {referenceRoles[slot.role]}</dt><dd>{slot.purposes.join(' · ')||'未记录用途'}</dd>
   </div>)}
  </dl>:<p className="muted">本次无参考图。</p>}
  {frozen.mode!=='full'&&<details><summary>完整正文</summary><pre className="prompt-record">{frozen.full}</pre></details>}
  {frozen.mode!=='short'&&<details><summary>精简正文</summary><pre className="prompt-record">{frozen.short}</pre></details>}
  <details><summary>{frozen.provider==='chatgpt'?'通道文本（提交前）':'通道提交文本'}</summary><pre className="prompt-record">{frozen.channelText}</pre></details>
 </details>;
}
