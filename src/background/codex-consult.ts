import type {NativeClient} from './native';

type ConsultBinding={roleKey:string|null;revision:number;model:import('../shared/director-models').DirectorReasoningModel|null};
export function createCodexConsult(client:Pick<NativeClient,'request'>,readBinding?:()=>Promise<ConsultBinding>) {
  let pending=false;
  return async function consult(message:Record<string,unknown>):Promise<{text:string}> {
    if(Object.keys(message).some(key=>!['portraitStudio','op','text'].includes(key)) ||
       typeof message.text!=='string' || !message.text.trim() || message.text.length>4000) {
      throw Error('本次咨询仅接受 1 至 4000 个字符的文字。');
    }
    if(pending)throw Error('已有一次 Codex 咨询正在等待回答。');
    pending=true;
    try {
      const binding=await readBinding?.();
      if(binding&&!binding.roleKey)throw Error('当前导演已停用。');
      const text=message.text.trim();
      const answer=binding?.model
        ?await client.request<{text?:unknown}>('director.ask',{model:binding.model,text},150000)
        :await client.request<{text?:unknown}>('codex.consult',{text},150000);
      if(binding&&readBinding){
        const current=await readBinding();
        if(current.roleKey!==binding.roleKey||current.revision!==binding.revision)throw Error('岗位已变更，答复已丢弃。');
      }
      if(typeof answer?.text!=='string'||!answer.text.trim()||answer.text.length>32000) {
        throw Error('Codex 未返回可展示的文字。');
      }
      return {text:answer.text};
    } finally {
      pending=false;
    }
  };
}
