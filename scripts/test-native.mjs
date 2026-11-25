// Default: no model calls. --smoke verifies the compiled transport. --integration IMAGE
// explicitly performs exactly one reverse and one reference generation with that image.
import {spawn} from 'node:child_process';import {readFile,readdir,mkdir,writeFile,copyFile,cp} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {randomUUID,createHash} from 'node:crypto';
import {FrameDecoder,encodeFrame} from '../native/protocol.ts';import {CHUNK_BYTES} from '../native/types.ts';import {stopOwnedProcess} from '../native/app-server.ts';import {detectImageMime} from '../native/storage.ts';
const project=path.resolve(import.meta.dirname,'..');const cli=process.argv.slice(2);const integration=cli.includes('--integration');const smoke=cli.includes('--smoke')||integration;
if(!smoke){const files=(await readdir(path.join(project,'tests'))).filter(x=>/^native.*\.test\.ts$/.test(x)).map(x=>path.join(project,'tests',x));const p=spawn(process.execPath,['--test',...files],{stdio:'inherit',windowsHide:true});process.exitCode=await new Promise(resolve=>p.on('close',resolve));}
else {
 const stamp=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8);const evidence=path.join(os.homedir(),'.portrait-studio','probe','native-'+stamp);const profile=path.join(evidence,'profile');await mkdir(profile,{recursive:true});
 const hostIndex=cli.indexOf('--host');const host=hostIndex>=0?path.resolve(cli[hostIndex+1]):path.join(project,'dist','native','host.cjs');
 let executable=process.execPath;let args=[host];const launcherIndex=cli.indexOf('--launcher');
 if(launcherIndex>=0){const bridge=path.join(evidence,'launcher');await mkdir(bridge);await copyFile(path.resolve(cli[launcherIndex+1]),path.join(bridge,'PortraitStudioHost.exe'));await copyFile(host,path.join(bridge,'host.cjs'));await cp(path.join(path.dirname(host),'node_modules'),path.join(bridge,'node_modules'),{recursive:true});await writeFile(path.join(bridge,'node-path.txt'),process.execPath);const extensionId='a'.repeat(32);await writeFile(path.join(bridge,'extension-id.txt'),extensionId);executable=path.join(bridge,'PortraitStudioHost.exe');args=[`chrome-extension://${extensionId}/`];}
 const childEnv={...process.env,USERPROFILE:profile,HOME:profile,CODEX_HOME:process.env.CODEX_HOME||path.join(os.homedir(),'.codex')};
 const child=spawn(executable,args,{windowsHide:true,stdio:['pipe','pipe','pipe'],env:childEnv});
 const pending=new Map();const decoder=new FrameDecoder();const updates=new Map();let counter=0;let childError='';
 child.stderr.on('data',()=>{childError='连接器写入了错误诊断。';});
 child.on('error',()=>{for(const p of pending.values())p.reject(Error('连接器启动失败'));});
 child.on('close',()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(childError||'连接器提前退出'));}pending.clear();});
 child.stdout.on('data',chunk=>{for(const message of decoder.push(chunk)){if(message.event==='job'){updates.set(message.job.id,message.job);continue;}const p=pending.get(message.id);if(p){pending.delete(message.id);clearTimeout(p.timer);message.ok?p.resolve(message.data):p.reject(Error(message.error));}}});
 const rpc=(op,fields={})=>new Promise((resolve,reject)=>{const id='test-'+(++counter);const timer=setTimeout(()=>{pending.delete(id);reject(Error('Native RPC timeout '+op));},45000);pending.set(id,{resolve,reject,timer});const frame=encodeFrame({id,op,...fields});child.stdin.write(frame.subarray(0,3));child.stdin.write(frame.subarray(3));});
 const waitJob=async id=>{const until=Date.now()+660000;while(Date.now()<until){const job=await rpc('query',{jobId:id});if(['done','failed','cancelled','interrupted'].includes(job.state))return job;await new Promise(resolve=>setTimeout(resolve,1000));}throw Error('Task timeout');};
 const sha=b=>createHash('sha256').update(b).digest('hex');
 try {
  const status=await rpc('status');if(status.protocol!==1)throw Error('Wrong protocol version');
  const {version}=JSON.parse(await readFile(path.join(project,'package.json'),'utf8'));
  if(status.version!==version)throw Error(`Native bridge version ${status.version} does not match release version ${version}`);
  const diagnostics=await rpc('diagnostics');console.log(JSON.stringify({phase:'smoke',status,limits:diagnostics.limits,evidence},null,2));
  if(cli.includes('--lock-check')){if(launcherIndex<0)throw Error('Lock check requires --launcher');const second=spawn(executable,args,{windowsHide:true,stdio:['pipe','pipe','pipe'],env:childEnv});second.stderr.resume();second.stdout.resume();const code=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{second.kill();reject(Error('Duplicate launcher did not stop'));},5000);second.once('close',value=>{clearTimeout(timer);resolve(value);});});if(code!==5)throw Error('Duplicate launcher did not respect Windows mutex: '+code);console.log(JSON.stringify({phase:'mutex',secondExitCode:code,firstHostResponsive:(await rpc('status')).protocol===1}));}
  if(integration){
   const imageIndex=cli.indexOf('--integration');const source=path.resolve(cli[imageIndex+1]);const bytes=await readFile(source);const key=sha(bytes);const mime=detectImageMime(bytes);if(!mime)throw Error('Integration source must be a valid PNG/JPEG/WebP');
   for(let offset=0;offset<bytes.length;offset+=CHUNK_BYTES)await rpc('upload',{key,offset,total:bytes.length,mime,data:bytes.subarray(offset,offset+CHUNK_BYTES).toString('base64')});
   const reverse={jobId:randomUUID(),kind:'reverse',prompt:'请用一句中文描述图片里的物体、颜色和背景，不要生成图片。',ratio:'1:1',images:[{key,role:'source'}]};await rpc('submit',reverse);const reverseJob=await waitJob(reverse.jobId);if(reverseJob.state!=='done')throw Error('Reverse: '+reverseJob.error);console.log(JSON.stringify({phase:'reverse',job:reverseJob},null,2));
   const reference={jobId:randomUUID(),kind:'generate',prompt:'Edit the attached reference image using the image generation tool. Keep the exact ceramic sphere, shape, size, texture, composition, lighting and white studio background. Change only the sphere color from coral red to deep blue. Return one actual generated image, not a description.',ratio:'1:1',images:[{key,role:'source'}]};await rpc('submit',reference);const job=await waitJob(reference.jobId);if(job.state!=='done'||!job.outputs?.length)throw Error('Reference: '+job.error);
   const saved=[];
   for(const output of job.outputs){let offset=0;const chunks=[];do{const chunk=await rpc('download',{key:output.key,offset});chunks.push(Buffer.from(chunk.data,'base64'));offset=chunk.nextOffset;if(offset===chunk.total)break;}while(true);const image=Buffer.concat(chunks);if(image.length!==output.size||sha(image)!==output.key||detectImageMime(image)!==output.mime)throw Error('Downloaded image hash/signature mismatch');const file=path.join(evidence,'生成蓝色球.'+(output.mime==='image/png'?'png':output.mime==='image/jpeg'?'jpg':'webp'));await writeFile(file,image);saved.push(file);}
   const duplicate=await rpc('submit',reference);if(duplicate.id!==job.id||duplicate.state!=='done')throw Error('Idempotent submit failed');const finalStatus=await rpc('status');const result={sourceKey:key,reverse:reverseJob,reference:job,saved,status:finalStatus};await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({phase:'reference',...result},null,2));
  }
 }catch(error){console.error(String(error.message));process.exitCode=1;}
 finally{child.stdin.end();await Promise.race([new Promise(resolve=>child.once('close',resolve)),new Promise(resolve=>{const timer=setTimeout(resolve,12000);timer.unref();})]);await stopOwnedProcess(child);}
}
