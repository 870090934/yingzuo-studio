import type {DirectorContextCall,DirectorToolCall} from '../shared/director-chat';
import type {Connection,NativeImage,NativeJob} from '../shared/types';
import {base64ToBytes,bytesToBase64,sha256} from './images';
import {normalizeImage} from './image-format';
const HOST='com.portrait_studio.codex';
export class NativeClient {
 private port?:chrome.runtime.Port;
 private pending=new Map<string,{resolve:(value:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>;onDelta?:(text:string)=>void;onContext?:(call:DirectorContextCall)=>void;onTool?:(call:DirectorToolCall)=>void}>();
 private uploaded=new Set<string>();
 private uploading=new Map<string,Promise<string>>();
 connection:Connection={connected:false};
 onChange:()=>void=()=>{};
 private connect(){
  if(this.port)return;this.port=chrome.runtime.connectNative(HOST);
  this.port.onMessage.addListener((m:any)=>{
   if(typeof m?.id!=='string')return;
   const p=this.pending.get(m.id);if(!p)return;
   if(m.event==='text-delta'){if(typeof m.delta==='string')p.onDelta?.(m.delta);return;}
   if(m.event==='director-tool'){if(m.call&&typeof m.call.callId==='string'&&typeof m.call.tool==='string')p.onTool?.(m.call);return;}
   if(m.event==='director-context'){if(typeof m.call?.callId==='string')p.onContext?.(m.call);return;}
   clearTimeout(p.timer);this.pending.delete(m.id);m.ok?p.resolve(m.data):p.reject(new Error(m.error||'连接器请求失败'));
  });
  this.port.onDisconnect.addListener(()=>{const error=chrome.runtime.lastError?.message||'本机连接已断开';this.port=undefined;this.uploaded.clear();this.connection={connected:false,error:error.includes('not found')?'尚未安装本机连接器，请运行安装脚本':error};for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(error));}this.pending.clear();this.onChange();});
 }
 request<T=any>(op:string,args:Record<string,unknown>={},timeout=30000,onDelta?:(text:string)=>void,onTool?:(call:DirectorToolCall)=>void,onContext?:(call:DirectorContextCall)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{try{this.connect();const id=crypto.randomUUID();const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('连接器响应超时，任务状态需核对'));},timeout);this.pending.set(id,{resolve,reject,timer,onDelta,onContext,onTool});this.port!.postMessage({id,op,...args});}catch(e){reject(e);}});
 }
 async status():Promise<Connection>{try{const data=await this.request<any>('status',{},20000);this.connection={connected:true,...data};}catch(e){this.connection={connected:false,error:(e as Error).message};}this.onChange();return this.connection;}
 readonly prepareUpload=normalizeImage;
 async upload(blob:Blob):Promise<string>{
  blob=await normalizeImage(blob);
  const bytes=new Uint8Array(await blob.arrayBuffer()),key=await sha256(bytes);if(this.uploaded.has(key))return key;
  const existing=this.uploading.get(key);if(existing)return existing;
  const work=this.uploadBytes(bytes,key,blob.type).finally(()=>this.uploading.delete(key));this.uploading.set(key,work);return work;
 }
 private async uploadBytes(bytes:Uint8Array,key:string,mime:string):Promise<string>{
  for(let offset=0;offset<bytes.length;offset+=192*1024){const part=bytes.subarray(offset,offset+192*1024);const r=await this.request<{received:number;complete:boolean}>('upload',{key,offset,total:bytes.length,mime,data:bytesToBase64(part)});if(r.complete){if(r.received!==bytes.length)throw new Error('上传完成长度不一致');break;}if(r.received!==offset+part.length)throw new Error('上传分块顺序不一致');}
  this.uploaded.add(key);return key;
 }
 async download(output:{key:string;mime:string;size:number}):Promise<Blob>{
  const chunks:Uint8Array[]=[];let offset=0;while(offset<output.size){const r=await this.request<{data:string;total:number;mime:string;nextOffset:number}>('download',{key:output.key,offset,length:192*1024});const bytes=base64ToBytes(r.data);if(r.total!==output.size||!bytes.length||r.nextOffset!==offset+bytes.length||r.nextOffset>output.size)throw new Error('图片分块响应无效');chunks.push(bytes);offset=r.nextOffset;}
  const blob=new Blob(chunks as BlobPart[],{type:output.mime});if(await sha256(new Uint8Array(await blob.arrayBuffer()))!==output.key)throw new Error('返回图片校验失败');return blob;
 }
 submit(id:string,kind:'reverse'|'generate',prompt:string,images:NativeImage[],ratio:string,_options?:import('../shared/evolink').EvolinkOptions):Promise<NativeJob>{return this.request('submit',{jobId:id,kind,prompt,images,ratio});}
 query(id:string):Promise<NativeJob>{return this.request('query',{jobId:id});}
 cancel(id:string):Promise<NativeJob>{return this.request('cancel',{jobId:id});}
}
export const native=new NativeClient();
