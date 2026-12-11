import {directorProfessionalContract} from '../src/shared/global-agent-professional/professional-contract.ts';
import {directorReasoningModels} from '../src/shared/director-models.ts';
import {directorChatImageLimit,readDirectorChatSettings} from '../src/shared/director-chat.ts';
import {MAX_FRAME, CHUNK_BYTES, MAX_IMAGE_BYTES, MAX_IMAGES, PublicError, isKey, isJobId, isMime} from './types.ts';
import {MAX_PROMPT_LENGTH} from '../src/shared/types.ts';
import type {NativeRequest} from './types.ts';
import {evolinkOptions} from '../src/shared/evolink.ts';
import {readDirectorImportResult,validDirectorImportId} from '../src/shared/director-import.ts';

// Ordered uploads and mutations share a lane. The bounded, text-only operation owns none of that state.
export function nativeRequestScheduler(onFatal:()=>void){
  let ordered=Promise.resolve();
  return (op:unknown,dispatch:()=>Promise<void>)=>{
    if(op==='codex.consult'||op==='director.probe'||op==='director.ask'||op==='director.advice'||op==='director.chat'||op==='director.chat.stop'||op==='director.chat.toolResult'||op==='gemini.status'||op==='gemini.visionName')void dispatch().catch(onFatal);
    else ordered=ordered.then(dispatch).catch(onFatal);
  };
}

/** Four-byte unsigned little-endian length, followed by exactly that many UTF-8 bytes. */
export class FrameDecoder {
  private buffer = Buffer.alloc(0);
  push(chunk: Uint8Array): unknown[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const frames: unknown[] = [];
    while (this.buffer.length >= 4) {
      const length = this.buffer.readUInt32LE(0);
      if (length === 0 || length > MAX_FRAME) throw new PublicError('消息长度超出允许范围。');
      if (this.buffer.length < length + 4) break;
      const payload = this.buffer.subarray(4, 4 + length);
      this.buffer = this.buffer.subarray(4 + length);
      try { frames.push(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(payload))); }
      catch { throw new PublicError('消息不是有效的 UTF-8 JSON。'); }
    }
    return frames;
  }
  end(): void { if (this.buffer.length) throw new PublicError('连接结束时收到不完整消息。'); }
}
export function encodeFrame(value: unknown): Buffer {
  const payload = Buffer.from(JSON.stringify(value), 'utf8');
  if (payload.length >= MAX_FRAME) throw new PublicError('响应超过本机协议上限。');
  const frame = Buffer.allocUnsafe(payload.length + 4);
  frame.writeUInt32LE(payload.length, 0); payload.copy(frame, 4); return frame;
}
const operationKeys: Record<string, string[]> = {
  'codex.consult':['text'], 'director.probe':['model'], 'director.ask':['model','text'],'director.advice':['model','text','workflow'],
  'director.chat':['turnId','text','settings','images','memories','context','businessTools','promptTransfer'],'director.chat.contextResult':['turnId','callId','text','images'],'director.chat.stop':['turnId'],'director.chat.toolResult':['turnId','callId','text'],
  'director.config.next':['profile'],'director.config.ack':['profile','ticket','result'],
  'evolink.status': [], 'evolink.submit':['jobId','kind','prompt','images','ratio','options'],
  'evolink.query':['jobId','recover'], 'evolink.cancel':['jobId'],
  'gemini.status': [], 'gemini.visionName': ['key', 'model'],
  status: [], diagnostics: [], upload: ['key', 'offset', 'total', 'mime', 'data'],
  submit: ['jobId', 'kind', 'prompt', 'images', 'ratio'], query: ['jobId'], cancel: ['jobId'], download: ['key', 'offset', 'length'],
};
const ratios = new Set(['auto', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9', '9:21']);
function integer(value: unknown, min: number, max: number): boolean { return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max; }
export function validateRequest(value: unknown): NativeRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicError('请求必须是 JSON 对象。');
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || !/^[\w.-]{1,128}$/.test(r.id)) throw new PublicError('请求 id 无效。');
  if (typeof r.op !== 'string' || !Object.hasOwn(operationKeys, r.op)) throw new PublicError('不支持此本机操作。');
  const allowed = new Set(['id', 'op', ...operationKeys[r.op]!]);
  if (Object.keys(r).some(key => !allowed.has(key))) throw new PublicError('请求包含不支持的字段；本机接口不接受命令或文件路径。');
  if(r.op==='director.config.next'||r.op==='director.config.ack'){
    if(!validDirectorImportId(r.profile)||r.op==='director.config.ack'&&!validDirectorImportId(r.ticket))
      throw new PublicError('导演后台导入编号无效。');
    if(r.op==='director.config.ack')try{r.result=readDirectorImportResult(r.result);}
    catch(error){throw new PublicError((error as Error).message);}
  }
  if(r.op.startsWith('director.chat')&&!isJobId(r.turnId))throw new PublicError('导演轮次编号无效。');
  if(r.op==='director.chat.toolResult'&&(!isJobId(r.callId)||typeof r.text!=='string'||!r.text||r.text.length>16000))
    throw new PublicError('导演工具响应无效。');
  if(r.op==='director.chat.contextResult'){
    if(!isJobId(r.callId)||typeof r.text!=='string'||r.text.length>24000||!Array.isArray(r.images)||
       r.images.length>directorChatImageLimit||r.images.some(key=>!isKey(key)))throw new PublicError('导演上下文响应无效。');
  }
  if(r.op==='director.chat'){
    if(r.context!==undefined&&typeof r.context!=='boolean'||r.businessTools!==undefined&&typeof r.businessTools!=='boolean')throw new PublicError('导演上下文请求无效。');
    if(r.promptTransfer!==undefined&&(typeof r.promptTransfer!=='boolean'||r.promptTransfer&&!r.businessTools))
      throw new PublicError('导演提示词写入请求无效。');
    if(typeof r.text!=='string'||!r.text.trim()||r.text.length>32000||
       !Array.isArray(r.images)||r.images.length>directorChatImageLimit||r.images.some(key=>!isKey(key)))
      throw new PublicError('导演对话正文或图片附件无效。');
    if(r.memories!==undefined&&(typeof r.memories!=='string'||r.memories.length>2000))throw new PublicError('导演长期记忆参数无效。');
    try{r.settings=readDirectorChatSettings(r.settings);}catch(error){throw new PublicError((error as Error).message);}
  }
  if (['query','cancel','submit','evolink.query','evolink.cancel','evolink.submit'].includes(r.op)) if (!isJobId(r.jobId)) throw new PublicError('任务 ID 无效。');
  if(r.op==='director.advice'&&(typeof r.workflow!=='string'||!Object.hasOwn(directorProfessionalContract.workflow,r.workflow)))throw new PublicError('专业流程未登记。');
  if((r.op==='director.advice'||r.op==='director.ask'||r.op==='director.probe')&&!directorReasoningModels.some(model=>model===r.model))throw new PublicError('岗位推理模型未登记。');
  if((r.op==='director.advice'||r.op==='codex.consult'||r.op==='director.ask')&&(typeof r.text!=='string'||!r.text.trim()||r.text.length>4000))throw new PublicError('文字咨询请输入 1–4000 个字符。');
  if(r.op==='evolink.query'&&r.recover!==undefined&&typeof r.recover!=='boolean')throw new PublicError('核对参数无效');
  if(r.op==='evolink.submit'){
    if(r.kind==='reverse'&&(!Array.isArray(r.images)||r.images.length!==1||(r.images[0] as {role?:string})?.role!=='source'))throw new PublicError('Gemini 反推只接受一张主样片');
    try{evolinkOptions(r.options);}catch(e){throw new PublicError((e as Error).message);}
  }
  if (r.op === 'gemini.visionName') {
    if (!isKey(r.key)) throw new PublicError('图片键必须是 SHA-256，不接受文件路径。');
    const allowedVisionModels = new Set([
      'gemini-4-neon-low',
      'gemini-4-neon-medium',
      'gemini-4-neon-high',
      'gemini-4-carbon-medium',
      'gemini-4-hydrogen-medium',
      'claude-sonnet-5-5-medium',
      'claude-opus-5-5-medium',
      'grok-4.7',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ]);
    if (r.model !== undefined && (typeof r.model !== 'string' || !allowedVisionModels.has(r.model)))
      throw new PublicError('不支持的 Gemini 看图模型。');
  }
  if (r.op === 'upload' || r.op === 'download') if (!isKey(r.key)) throw new PublicError('图片键必须是 SHA-256，不接受文件路径。');
  if (r.op === 'upload') {
    if (!integer(r.total, 1, MAX_IMAGE_BYTES) || !integer(r.offset, 0, Number(r.total)) || !isMime(r.mime)) throw new PublicError('图片上传参数无效或图片超过 20 MiB。');
    if (typeof r.data !== 'string' || r.data.length > Math.ceil(CHUNK_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(r.data) || r.data.length === 0) throw new PublicError('图片分块不是有效 Base64，或超过 192 KiB。');
    const decoded = Buffer.from(r.data, 'base64');
    if (decoded.length > CHUNK_BYTES || decoded.toString('base64') !== r.data || Number(r.offset) + decoded.length > Number(r.total)) throw new PublicError('图片分块长度无效。');
  }
  if (r.op === 'download' && (!integer(r.offset, 0, MAX_IMAGE_BYTES) || (r.length !== undefined && !integer(r.length, 1, CHUNK_BYTES)))) throw new PublicError('下载分块参数无效。');
  if (r.op === 'submit'||r.op==='evolink.submit') {
    if (r.kind !== 'reverse' && r.kind !== 'generate') throw new PublicError('任务类型无效。');
    if (typeof r.prompt !== 'string' || !r.prompt.trim() || r.prompt.length > MAX_PROMPT_LENGTH) throw new PublicError('提示词必须为 1–32768 个字符。');
    if (typeof r.ratio !== 'string' || !ratios.has(r.ratio)) throw new PublicError('画面比例无效。');
    if (!Array.isArray(r.images) || r.images.length > MAX_IMAGES) throw new PublicError(`一次最多使用 ${MAX_IMAGES} 张参考图片。`);
    for (const image of r.images) {
      if (!image || typeof image !== 'object' || Array.isArray(image) || Object.keys(image).some(k => k !== 'key' && k !== 'role') || !isKey(image.key) || (image.role !== 'source' && image.role !== 'identity')) throw new PublicError('参考图片或角色无效。');
    }
    if (r.kind === 'reverse' && r.images.length === 0) throw new PublicError('反推至少需要一张图片。');
  }
  return r as NativeRequest;
}
