import {base64ToBytes,bytesToBase64} from './images';
const LIMIT=256*1024*1024,CHUNK=512*1024;
interface Transfer {bytes:Uint8Array;offset:number;accessed:number;upload:boolean}
export class Transfers {
 private items=new Map<string,Transfer>();
 private cleanup(){for(const [id,t] of this.items)if(Date.now()-t.accessed>120000)this.items.delete(id);}
 begin(size:number,data?:Uint8Array){this.cleanup();if(!Number.isInteger(size)||size<=0||size>LIMIT)throw new Error('备份大小须在256MB以内');if(this.items.size>=2)throw new Error('请完成或取消当前备份传输后重试');const token=crypto.randomUUID();this.items.set(token,{bytes:data??new Uint8Array(size),offset:data?size:0,accessed:Date.now(),upload:!data});return {token,total:size};}
 private get(token:string){this.cleanup();const t=this.items.get(token);if(!t)throw new Error('备份传输已过期，请重新开始');t.accessed=Date.now();return t;}
 upload(token:string,offset:number,data:string){const t=this.get(token);if(!t.upload||offset!==t.offset||data.length>Math.ceil(CHUNK/3)*4+4)throw new Error('备份分块顺序或大小无效');const bytes=base64ToBytes(data);if(!bytes.length||bytes.length>CHUNK||offset+bytes.length>t.bytes.length)throw new Error('备份分块越界');t.bytes.set(bytes,offset);t.offset+=bytes.length;return {received:t.offset,complete:t.offset===t.bytes.length};}
 download(token:string,offset:number){const t=this.get(token);if(t.upload||!Number.isInteger(offset)||offset<0||offset>=t.bytes.length)throw new Error('下载位置无效');const end=Math.min(t.bytes.length,offset+CHUNK);return {data:bytesToBase64(t.bytes.subarray(offset,end)),nextOffset:end,total:t.bytes.length};}
 completed(token:string){const t=this.get(token);if(t.offset!==t.bytes.length)throw new Error('备份尚未上传完成');return t.bytes;}
 release(token:string){this.items.delete(token);}
}
export const transfers=new Transfers();
