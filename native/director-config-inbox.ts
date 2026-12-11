import {link,mkdir,readFile,readdir,stat,unlink,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {directorImportLimit,readDirectorImport,readDirectorImportResult,validDirectorImportId,
 type DirectorImportResult,type DirectorImportTicket} from '../src/shared/director-import.ts';
import {PublicError} from './types.ts';

const missing=(error:unknown)=>(error as NodeJS.ErrnoException).code==='ENOENT';
export async function readDirectorPackageFile(file:string):Promise<unknown>{
 const info=await stat(file);
 if(!info.isFile()||info.size>directorImportLimit)throw new PublicError('配置文件须为不超过 512 KiB 的 JSON 文件');
 const bytes=await readFile(file);
 if(bytes.length>directorImportLimit)throw new PublicError('导演配置文件超过 512 KiB');
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch{throw new PublicError('导演配置文件必须是有效的 UTF-8 JSON');}
}

export class DirectorConfigInbox{
 private readonly directory:string;
 constructor(directory:string){this.directory=path.resolve(directory);}
 private location(id:string,suffix:string){
  if(!validDirectorImportId(id))throw new PublicError('导演导入编号无效');
  return path.join(this.directory,id+'.'+suffix+'.json');
 }
 private async read(id:string,suffix:string){
  try{return await readDirectorPackageFile(this.location(id,suffix));}
  catch(error){if(missing(error))return undefined;throw error;}
 }
 private async publish(id:string,suffix:string,value:unknown){
  const output=this.location(id,suffix),temporary=this.location(randomUUID(),'tmp');
  const json=JSON.stringify(value);
  if(Buffer.byteLength(json)>directorImportLimit)throw new PublicError('导演导入数据超过 512 KiB');
  await mkdir(this.directory,{recursive:true,mode:0o700});
  try{
   await writeFile(temporary,json,{encoding:'utf8',flag:'wx',mode:0o600});
   await link(temporary,output);
   return true;
  }catch(error){
   if((error as NodeJS.ErrnoException).code==='EEXIST')return false;
   throw error;
  }finally{await unlink(temporary).catch(()=>{});}
 }
 async stage(value:unknown){
  const pack=readDirectorImport(value),id=randomUUID(),submittedAt=Date.now();
  if(!await this.publish(id,'pending',{id,submittedAt,pack}))throw new PublicError('提交编号已存在，请重新导入');
  return {id,submittedAt,state:'pending' as const,modules:pack.modules.length};
 }
 async status(id:string){
  const ticket=await this.ticket(id);
  if(!ticket)throw new PublicError('找不到该后台导入');
  const receipt=await this.read(id,'receipt');
  if(receipt)return {id,submittedAt:ticket.submittedAt,...readDirectorImportResult(receipt)};
  return {id,submittedAt:ticket.submittedAt,state:'pending' as const,claimed:!!await this.read(id,'claim'),modules:ticket.pack.modules.length};
 }
 private async ticket(id:string):Promise<DirectorImportTicket|undefined>{
  const value=await this.read(id,'pending') as DirectorImportTicket|undefined;
  if(!value)return;
  if(value.id!==id||typeof value.submittedAt!=='number'||!Number.isSafeInteger(value.submittedAt))
   throw new PublicError('后台导入文件标记无效');
  return {id,submittedAt:value.submittedAt,pack:readDirectorImport(value.pack)};
 }
 async next(profile:string){
  if(!validDirectorImportId(profile))throw new PublicError('导演导入资料编号无效');
  let names:string[];
  try{names=await readdir(this.directory);}
  catch(error){if(missing(error))return null;throw error;}
  const entries=new Set(names);
  const ids=names.filter(name=>name.endsWith('.pending.json')).map(name=>name.slice(0,-13))
   .filter(id=>validDirectorImportId(id)&&!entries.has(id+'.receipt.json'));
  const tickets=(await Promise.all(ids.map(id=>this.ticket(id)))).filter(item=>item!==undefined);
  tickets.sort((a,b)=>a.submittedAt-b.submittedAt||a.id.localeCompare(b.id));
  for(const ticket of tickets){
   const claim=await this.read(ticket.id,'claim');
   if(claim===profile||claim===undefined&&await this.publish(ticket.id,'claim',profile))return ticket;
  }
  return null;
 }
 async acknowledge(id:string,profile:string,result:DirectorImportResult){
  if(!validDirectorImportId(profile)||await this.read(id,'claim')!==profile)
   throw new PublicError('导入未绑定到当前浏览器资料');
  const next=readDirectorImportResult(result);
  if(!await this.publish(id,'receipt',next)){
   const previous=await this.read(id,'receipt');
   if(JSON.stringify(previous)!==JSON.stringify(next))throw new PublicError('同一导入已保存不同回执');
  }
  return true;
 }
}
