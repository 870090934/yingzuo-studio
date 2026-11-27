import type {NativeClient} from './native';

export function createCodexConsult(client:Pick<NativeClient,'request'>) {
  let pending=false;
  return async function consult(message:Record<string,unknown>):Promise<{text:string}> {
    if(Object.keys(message).some(key=>!['portraitStudio','op','text'].includes(key)) ||
       typeof message.text!=='string' || !message.text.trim() || message.text.length>4000) {
      throw Error('本次咨询仅接受 1 至 4000 个字符的文字。');
    }
    if(pending)throw Error('已有一次 Codex 咨询正在等待回答。');
    pending=true;
    try {
      const answer=await client.request<{text?:unknown}>('codex.consult',{text:message.text.trim()},150000);
      if(typeof answer?.text!=='string'||!answer.text.trim()||answer.text.length>32000) {
        throw Error('Codex 未返回可展示的文字。');
      }
      return {text:answer.text};
    } finally {
      pending=false;
    }
  };
}
