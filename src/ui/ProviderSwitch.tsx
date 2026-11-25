import type {Provider} from '../shared/types';
import {EvolinkOptionsFields} from './EvolinkSettings';
import type {EvolinkOptions} from '../shared/evolink';
export const providerName=(provider?:Provider)=>provider==='chatgpt'?'ChatGPT 网页':provider==='evolink'?'EvoLink API':'Codex';
export function ProviderSwitch({value,onChange,disabled=false,evolink,onEvolinkChange}:{value:Provider;onChange:(value:Provider)=>void;disabled?:boolean;evolink?:EvolinkOptions;onEvolinkChange?:(value:EvolinkOptions)=>void}){
 return <div className="provider-choice"><div className="provider-switch" role="group" aria-label="生成通道">
  {(['codex','chatgpt','evolink'] as const).map(provider=><button type="button" key={provider} aria-pressed={value===provider} disabled={disabled} onClick={()=>onChange(provider)}>{providerName(provider)}{provider==='chatgpt'&&<small> 试用</small>}</button>)}
 </div>{value==='chatgpt'&&<small className="provider-note">多个专用对话并行生成，完成后自动回到相册。请保持 Chrome 和任务网页打开；无需停留在该标签页。</small>}
 {value==='evolink'&&<><small className="provider-note">复用已登录 EvoLink，直接提交并按实际用量计费。生图完成后自动回到相册。</small>{onEvolinkChange&&<EvolinkOptionsFields value={evolink} disabled={disabled} onChange={onEvolinkChange}/>}</>}
 </div>;
}
