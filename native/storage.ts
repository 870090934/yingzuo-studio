import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile, rename, unlink, open, lstat, realpath, readdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {CHUNK_BYTES, MAX_IMAGE_BYTES, PublicError, isKey, isJobId, isMime} from './types.ts';
import type {ImageMime, UploadRequest, OutputImage, StoredJob, CapabilityChecks} from './types.ts';
export const hashBytes = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export function detectImageMime(bytes: Uint8Array): ImageMime | null {
  const b = Buffer.from(bytes);
  if (b.length >= 33 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && b.toString('ascii',12,16) === 'IHDR' && b.readUInt32BE(16) > 0 && b.readUInt32BE(20) > 0 && b.subarray(-8,-4).toString('ascii') === 'IEND') return 'image/png';
  if (b.length >= 4 && b[0] === 255 && b[1] === 216 && b[2] === 255 && b.at(-2) === 255 && b.at(-1) === 217) return 'image/jpeg';
  if (b.length >= 20 && b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP' && b.readUInt32LE(4) + 8 === b.length && ['VP8 ', 'VP8L', 'VP8X'].includes(b.toString('ascii',12,16))) return 'image/webp';
  return null;
}
export async function validateImage(bytes:Buffer,expectedMime?:ImageMime):Promise<ImageMime>{
  const mime=detectImageMime(bytes);if(!mime||expectedMime&&mime!==expectedMime)throw new PublicError('图片文件签名与格式不符。');
  try{const decoder=sharp(bytes,{failOn:'warning',limitInputPixels:64000000});const metadata=await decoder.metadata();if((metadata.pages??1)!==1)throw Error('animated');await decoder.stats();}catch{throw new PublicError('图片无法完整解码、包含动画或像素超过限制，请重新导出 PNG、JPEG 或 WebP。');}return mime;
}
export async function atomicJson(file: string, value: unknown): Promise<void> {
  const temporary = file + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, JSON.stringify(value), {encoding:'utf8', mode:0o600});
  try { await rename(temporary, file); } catch (e) { await unlink(temporary).catch(()=>{}); throw e; }
}
async function childDirectory(parent:string,name:string,create=false):Promise<string>{
  const directory=path.join(parent,name);
  if(create)try{await mkdir(directory);}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  const info=await lstat(directory);if(!info.isDirectory()||info.isSymbolicLink())throw new PublicError('图片目录不能使用链接或非目录文件。');
  const resolved=await realpath(directory);if(path.relative(parent,resolved)!==name)throw new PublicError('图片目录超出本机工作目录。');return resolved;
}
export class LocalStore {
  readonly root: string;
  private uploads = new Map<string, {total:number; received:number; mime:ImageMime}>();
  private validated = new Set<string>();
  constructor(root: string) { this.root = path.resolve(root); }
  async init(): Promise<void> { await Promise.all(['assets','uploads','jobs','work'].map(d=>mkdir(path.join(this.root,d),{recursive:true}))); }
  assetPath(key: string): string { if(!isKey(key)) throw new PublicError('图片键无效。'); return path.join(this.root,'assets',key); }
  jobPath(id: string): string { if(!isJobId(id)) throw new PublicError('任务 ID 无效。'); return path.join(this.root,'jobs',id.toLowerCase()+'.json'); }
  workPath(id: string): string { if(!isJobId(id)) throw new PublicError('任务 ID 无效。'); return path.join(this.root,'work',id.toLowerCase()); }
  private async checkedRoot():Promise<string>{const info=await lstat(this.root);if(!info.isDirectory()||info.isSymbolicLink())throw new PublicError('本机图片根目录不能使用链接。');return realpath(this.root);}
  async prepareWork(id:string):Promise<string>{this.workPath(id);return childDirectory(await childDirectory(await this.checkedRoot(),'work',true),id.toLowerCase(),true);}
  private async verifiedImage(key:string):Promise<{bytes:Buffer;image:OutputImage}>{
    this.assetPath(key);let bytes:Buffer;
    try {
      const file=path.join(await childDirectory(await this.checkedRoot(),'assets'),key),before=await lstat(file);
      if(before.isSymbolicLink()||!before.isFile())throw new PublicError('图片文件不能使用链接。');
      const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
      try{
        const info=await handle.stat(),after=await lstat(file);
        if(!info.isFile()||info.size<1||info.size>MAX_IMAGE_BYTES||after.isSymbolicLink()||before.ino!==info.ino||before.dev!==info.dev||after.ino!==info.ino||after.dev!==info.dev)throw new PublicError('图片文件校验失败或超过 20 MiB。');
        bytes=Buffer.alloc(info.size);let offset=0;
        while(offset<bytes.length){const read=await handle.read(bytes,offset,bytes.length-offset,offset);if(!read.bytesRead)break;offset+=read.bytesRead;}
        const extra=await handle.read(Buffer.alloc(1),0,1,offset);
        if(offset!==bytes.length||extra.bytesRead)throw new PublicError('图片读取期间发生变化，请重新导入。');
      }finally{await handle.close();}
    }catch(error){if(error instanceof PublicError)throw error;throw new PublicError('图片尚未上传完成或已丢失，请重新导入。');}
    const mime = detectImageMime(bytes);
    if (!mime || hashBytes(bytes) !== key) throw new PublicError('图片内容校验失败，请重新导入。');
    if(!this.validated.has(key)){await validateImage(bytes,mime);this.validated.add(key);}
    return {bytes,image:{key,mime,size:bytes.length}};
  }
  async inspect(key:string):Promise<OutputImage>{return (await this.verifiedImage(key)).image;}
  async stageInput(key:string,jobId:string):Promise<string>{
    const {bytes,image}=await this.verifiedImage(key);const directory=await childDirectory(await this.prepareWork(jobId),'inputs',true);
    const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[image.mime];const file=path.join(directory,`${key}-${randomUUID()}.${extension}`);
    const handle=await open(file,'wx',0o600);try{try{await handle.writeFile(bytes);}finally{await handle.close();}}catch(error){await unlink(file).catch(()=>{});throw error;}return file;
  }
  async putImage(bytes: Buffer, expectedMime?: ImageMime): Promise<OutputImage> {
    if(bytes.length===0||bytes.length>MAX_IMAGE_BYTES)throw new PublicError('图片为空或超过 20 MiB。');
    const mime=await validateImage(bytes,expectedMime);
    const key=hashBytes(bytes); const dest=this.assetPath(key); const temporary=path.join(this.root,'uploads',key+'.'+randomUUID()+'.ready');
    await writeFile(temporary,bytes,{mode:0o600}); await rename(temporary,dest);this.validated.add(key);return {key,mime,size:bytes.length};
  }
  async upload(r: UploadRequest): Promise<{received:number;complete:boolean}> {
    if(!isKey(r.key)||!isMime(r.mime)||!Number.isSafeInteger(r.total)||r.total<1||r.total>MAX_IMAGE_BYTES)throw new PublicError('图片上传参数无效。');
    const bytes=Buffer.from(r.data,'base64');
    if(bytes.length<1||bytes.length>CHUNK_BYTES||bytes.toString('base64')!==r.data||!Number.isSafeInteger(r.offset)||r.offset<0||r.offset+bytes.length>r.total)throw new PublicError('图片分块无效。');
    const file=path.join(this.root,'uploads',r.key+'.part');
    let upload=this.uploads.get(r.key);
    if(r.offset===0){
      try {const existing=await this.inspect(r.key);if(existing.size!==r.total||existing.mime!==r.mime)throw new PublicError('已存在图片与上传参数不符。');return {received:r.total,complete:true};}catch(e){if(e instanceof PublicError&&e.message==='已存在图片与上传参数不符。')throw e;}
      upload={total:r.total,received:0,mime:r.mime};this.uploads.set(r.key,upload);await writeFile(file,Buffer.alloc(0),{mode:0o600});
    }
    if(!upload||upload.received!==r.offset||upload.total!==r.total||upload.mime!==r.mime)throw new PublicError('上传分块必须按顺序发送；重连后请从 offset 0 开始。');
    const handle=await open(file,'a');try{await handle.writeFile(bytes);}finally{await handle.close();}
    upload.received+=bytes.length;
    if(upload.received!==r.total)return {received:upload.received,complete:false};
    try {
      const complete=await readFile(file);
      if(hashBytes(complete)!==r.key)throw new PublicError('图片 SHA-256 校验失败。');
      await validateImage(complete,r.mime);
      await rename(file,this.assetPath(r.key));this.validated.add(r.key);return {received:r.total,complete:true};
    } finally {this.uploads.delete(r.key);await unlink(file).catch(()=>{});}
  }
  async download(key:string,offset:number,length=CHUNK_BYTES):Promise<{data:string;total:number;mime:ImageMime;nextOffset:number}> {
    const item=await this.inspect(key);
    if(!Number.isSafeInteger(offset)||offset<0||offset>item.size||!Number.isSafeInteger(length)||length<1||length>CHUNK_BYTES)throw new PublicError('下载范围无效。');
    const bytes=Buffer.alloc(Math.min(length,item.size-offset));const handle=await open(this.assetPath(key),'r');
    try{await handle.read(bytes,0,bytes.length,offset);}finally{await handle.close();}
    return {data:bytes.toString('base64'),total:item.size,mime:item.mime,nextOffset:offset+bytes.length};
  }
  async saveJob(record:StoredJob):Promise<void>{await atomicJson(this.jobPath(record.job.id),record);}
  async loadJobs():Promise<StoredJob[]>{
    const records:StoredJob[]=[];
    for(const name of await readdir(path.join(this.root,'jobs'))){if(!name.endsWith('.json')||!isJobId(name.slice(0,-5)))continue;try{const item=JSON.parse(await readFile(path.join(this.root,'jobs',name),'utf8')) as StoredJob;if(item.protocol===1&&item.job?.id.toLowerCase()===name.slice(0,-5)&&item.input?.jobId===item.job.id)records.push(item);}catch{/* Leave damaged records untouched for local recovery. */}}
    return records;
  }
  async loadChecks():Promise<CapabilityChecks>{try{return JSON.parse(await readFile(path.join(this.root,'checks.json'),'utf8')) as CapabilityChecks;}catch{return {};}}
  async saveChecks(checks:CapabilityChecks):Promise<void>{await atomicJson(path.join(this.root,'checks.json'),checks);}
}
