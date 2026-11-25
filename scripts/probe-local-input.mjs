// Explicit integration probe: makes one real reverse call using a synthetic colour square.
// Not part of npm test/build/install. Never reads user images or credentials.
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import {LocalStore} from '../native/storage.ts';
import {CodexRunner} from '../native/codex.ts';
const root=path.resolve(import.meta.dirname,'..','release','local-input-probe');
await mkdir(root,{recursive:true});
const store=new LocalStore(path.join(root,'data'));await store.init();
const bytes=await sharp({create:{width:96,height:96,channels:3,background:{r:20,g:115,b:220}}}).png().toBuffer();
const image=await store.putImage(bytes),id=randomUUID();
const input={jobId:id,kind:'reverse',prompt:'这是一次附件读取测试。只用一句中文描述图片的主要颜色与形状，不要生成图片。',ratio:'1:1',images:[{key:image.key,role:'source'}]};
const job={id,kind:'reverse',state:'running',stage:'输入读取验证',createdAt:Date.now(),inputRoles:input.images};
const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
try{
 const result=await new CodexRunner(store).run(job,input,controller.signal,async()=>{});
 const passed=Boolean(result.text&&/蓝|blue/i.test(result.text));
 const evidence={at:new Date().toISOString(),passed,kind:'synthetic-local-image-reverse',inputs:1,sourceBytes:bytes.length,text:result.text};
 await writeFile(path.join(root,'result.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
 if(!passed)process.exitCode=1;
}finally{clearTimeout(timer);}
