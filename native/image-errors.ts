import {PublicError,providerError,safeProviderText} from './types.ts';

/** Only call with a provider failure or a tool result, never a prompt or agent claim. */
export function imageFailure(error:unknown,fallback:string):PublicError {
 const record=error&&typeof error==='object'?error as Record<string,any>:undefined;
 if(record?.type==='usageLimitExceeded'){
  const reset=typeof record.resetsAt==='number'&&Number.isFinite(record.resetsAt)?new Date(record.resetsAt*1000):undefined;
  const when=reset&&Number.isFinite(reset.getTime())?`；服务给出的恢复时间：${reset.toLocaleString('zh-CN',{hour12:false})}`:'；请等待服务额度恢复';
  return new PublicError(`Codex 生图额度已用尽${when}。`);
 }
 // Some releases put only status=failed on the image item and put the error in exec's text output.
 const raw=typeof error==='string'?error.slice(0,32768):typeof record?.message==='string'?record.message.slice(0,32768):'';
 const readable=raw.replace(/\\"/g,'"').replace(/\\n/g,' ');
 if(record?.code==='moderation_blocked'||/\bmoderation_blocked\b/.test(readable)){
  const details=record?.moderation_details;
  const stage=details?.moderation_stage??readable.match(/"moderation_stage"\s*:\s*"(input|output)"/)?.[1];
  const supplied=Array.isArray(details?.categories)?details.categories:readable.match(/safety_violations=\[([^\]]{0,160})\]/)?.[1]?.split(',')??readable.match(/"categories"\s*:\s*\[([^\]]{0,160})\]/)?.[1]?.replace(/"/g,'').split(',')??[];
  const categories=supplied.filter((x:unknown):x is string=>typeof x==='string').map((x:string)=>x.trim()).filter((x:string)=>/^[a-z_/-]{1,40}$/.test(x)).slice(0,5);
  const requestId=readable.match(/request[ _-]?id[\s:"=]*([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/i)?.[1];
  return new PublicError(`图像服务在${stage==='output'?'输出审核':stage==='input'?'输入审核':'安全审核'}阶段拦截了本次生成（moderation_blocked${categories.length?`；分类：${categories.join('、')}`:''}），没有返回可保存的图片。${requestId?`请求 ID：${requestId}`:''}`);
 }
 return providerError(error,fallback);
}

/** Inspect text output only; image/audio/encrypted content and tool arguments are ignored. */
export function imageToolFailure(output:unknown):PublicError|undefined {
 const parts=typeof output==='string'?[output]:Array.isArray(output)?output.slice(0,16).flatMap(value=>value?.type==='input_text'&&typeof value.text==='string'?[value.text]:[]):[];
 const text=parts.map(value=>value.slice(0,8192)).join('\n').slice(0,32768);
 const index=text.search(/image generation failed|image_generation_user_error/i);
 if(index<0)return;
 // Return only the bounded, redacted reason. The raw text is not retained.
 return imageFailure(text.slice(Math.max(0,index-100)), '图像服务未完成本次生成。');
}

export function missingImageError(status:string|undefined,explanation:string,reason?:PublicError):PublicError {
 if(reason)return reason;
 const label=status&&/^[a-zA-Z_-]{1,40}$/.test(status)?`（状态：${status}）`:'';
 const text=safeProviderText(explanation);
 return new PublicError(`Codex 没有返回可保存的真实图片${label}。${text?`Codex 说明：${text}`:'服务未提供具体原因。'}`);
}
