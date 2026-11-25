import type {FrozenLook} from '../../shared/portrait-look';

export function LookFreezeDetails({frozen,expanded=false}:{frozen?:FrozenLook;expanded?:boolean}){
 if(!frozen)return null;
 return <details open={expanded} className="detail-section"><summary>人像风格生成记录 · {frozen.person.displayName} · {frozen.ratio}</summary>
  <p>{frozen.provider} · 草稿版本 {frozen.draftRevision} · {frozen.mode==='mixed'?'各模块采用的正文':frozen.mode==='short'?'精简正文':'完整正文'}</p>
  <ul>{frozen.adopted.map(a=><li key={a.effectiveKey}>{a.owner.owner==='camera_variation'?'镜头':'摄影色彩'} · {a.parameterName}：{a.value?.display} · {a.lookTitle}</li>)}</ul>
  <p>参考顺序：{frozen.attachments.map(a=>`${a.index}. ${a.purposes.join('、')}（${a.asset.id}）`).join(' → ')}</p>
  <details><summary>通道提交文本{frozen.provider==='chatgpt'?'（任务编号在提交时分配）':''}</summary><p style={{whiteSpace:'pre-wrap'}}>{frozen.channelText}</p></details>
  <strong>创作正文</strong><p style={{whiteSpace:'pre-wrap'}}>{frozen.selectedText}</p>
  {frozen.mode!=='full'&&<details><summary>完整正文</summary><p style={{whiteSpace:'pre-wrap'}}>{frozen.full}</p></details>}
  {frozen.mode!=='short'&&<details><summary>精简正文</summary><p style={{whiteSpace:'pre-wrap'}}>{frozen.short}</p></details>}
 </details>;
}
