import {MAX_VISUAL_INPUTS,LOCAL_IMAGE_BYTES} from '../src/shared/types.ts';
export const VERSION = '0.1.15';
export const PROTOCOL_VERSION = 1;
export const MAX_FRAME = 1024 * 1024;
export const CHUNK_BYTES = 192 * 1024;
export const MAX_IMAGE_BYTES = LOCAL_IMAGE_BYTES;
export const MAX_IMAGES = MAX_VISUAL_INPUTS;
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type ImageRef = {key: string; role: 'source' | 'identity'};
export type OutputImage = {key: string; mime: ImageMime; size: number};
export type JobKind = 'reverse' | 'generate';
export type NativeJob = {
  serviceUrl?:string;
  evolinkReceipt?:import('../src/shared/evolink.ts').EvolinkReceipt;
  id: string; kind: JobKind;
  state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';
  stage: string; createdAt: number; finishedAt?: number; text?: string;
  outputs?: OutputImage[]; error?: string; inputRoles?: ImageRef[];
};
export type JobInput = {jobId: string; kind: JobKind; prompt: string; images: ImageRef[]; ratio: string};
export type StoredJob = {protocol: 1; job: NativeJob; input: JobInput};
export type CapabilityCheck = {at: number; status: 'passed' | 'failed'; error?: string};
export type CapabilityChecks = {reverse?: CapabilityCheck; generate?: CapabilityCheck; reference?: CapabilityCheck};
export type NativeStatus = {protocol: 1; version: string; codexVersion: string | null; loggedIn: boolean; checks: CapabilityChecks};
export type UploadRequest = {key: string; offset: number; total: number; mime: ImageMime; data: string};
export type NativeRequest = {id: string; op: 'status' | 'diagnostics' | 'evolink.status' | 'gemini.status'}
 | {id:string;op:'gemini.visionName';key:string;model?:string}
 | {id:string;op:'codex.consult';text:string}
 | {id:string;op:'director.config.next';profile:string}
 | {id:string;op:'director.config.ack';profile:string;ticket:string;result:import('../src/shared/director-import.ts').DirectorImportResult}
 | {id:string;op:'director.probe';model:import('../src/shared/director-models.ts').DirectorReasoningModel}
 | {id:string;op:'director.advice';model:import('../src/shared/director-models.ts').DirectorReasoningModel;text:string;workflow:import('../src/shared/global-agent-professional/professional-contract.ts').DirectorWorkflow}
 | {id:string;op:'director.ask';model:import('../src/shared/director-models.ts').DirectorReasoningModel;text:string}
 | {id:string;op:'director.chat';turnId:string;text:string;settings:import('../src/shared/director-chat.ts').DirectorChatSettings;images:string[];memories?:string;context?:boolean;businessTools?:boolean;promptTransfer?:boolean}
 | {id:string;op:'director.chat.contextResult';turnId:string;callId:string;text:string;images:string[]}
 | {id:string;op:'director.chat.stop';turnId:string}
 | {id:string;op:'director.chat.toolResult';turnId:string;callId:string;text:string}
 | ({id:string;op:'evolink.submit'} & import('./evolink.ts').EvolinkJobInput)
 | {id:string;op:'evolink.query';jobId:string;recover?:boolean}
 | {id:string;op:'evolink.cancel';jobId:string}
 | ({id: string; op: 'upload'} & UploadRequest)
 | ({id: string; op: 'submit'} & JobInput)
 | {id: string; op: 'query' | 'cancel'; jobId: string}
 | {id: string; op: 'download'; key: string; offset: number; length?: number};

export class PublicError extends Error {
  constructor(message: string) { super(message); this.name = 'PublicError'; }
}
export function providerError(error:unknown,fallback:string):PublicError {
  const record=error&&typeof error==='object'?error as {message?:unknown;code?:unknown}:undefined;
  const raw=typeof error==='string'?error:typeof record?.message==='string'?record.message:'';
  const code=typeof record?.code==='number'&&Number.isFinite(record.code)?String(record.code):typeof record?.code==='string'&&/^[\w.-]{1,60}$/.test(record.code)?record.code:'';
  if(!raw.trim())return new PublicError(fallback+(code?`（上游代码 ${code}）`:''));
  return new PublicError(`Codex 返回错误${code?`（${code}）`:''}：${safeProviderText(raw)}`);
}
/** Bounded display text only; never store raw tool events or credentials. */
export function safeProviderText(raw:string):string {
  return raw.slice(0,8192)
    .replace(/data:image\/[^;,\s]+;base64,[A-Za-z0-9+/=]+/gi,'[图片数据已隐藏]')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi,'[凭据已隐藏]')
    .replace(/\bsk-[A-Za-z0-9_-]+/g,'[凭据已隐藏]')
    .replace(/(["']?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|secret|authorization)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,'$1[凭据已隐藏]')
    .replace(/\b(?:set-cookie|cookie)\s*:[^\r\n]*/gi,'Cookie: [凭据已隐藏]')
    .replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,600);
}
export class UncertainResultError extends PublicError {constructor(message:string){super(message);this.name='UncertainResultError';}}
export function publicError(error: unknown): string {
  return error instanceof PublicError ? error.message : '本机操作失败，请重试或查看连接诊断。';
}
export function isKey(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
export function isJobId(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value); }
export function isMime(value: unknown): value is ImageMime { return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp'; }
