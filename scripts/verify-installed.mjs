// Default: read-only status check through the installed manifest and actual Windows launcher.
// --reverse-probe explicitly submits one synthetic blue-square image for a text description.
import {spawn,execFileSync} from 'node:child_process';import {readFile,writeFile,mkdir} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {FrameDecoder,encodeFrame} from '../native/protocol.ts';import {stopOwnedProcess} from '../native/app-server.ts';
import {createHash,randomUUID} from 'node:crypto';
const expected=(await readFile(new URL('../extension-id.txt',import.meta.url),'utf8')).trim();
const manifestPath=execFileSync('powershell.exe',['-NoProfile','-Command',"(Get-Item -LiteralPath 'HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.portrait_studio.codex').GetValue('')"],{encoding:'utf8',windowsHide:true}).trim();
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
if(manifest.name!=='com.portrait_studio.codex'||manifest.type!=='stdio'||manifest.allowed_origins.length!==1||manifest.allowed_origins[0]!==`chrome-extension://${expected}/`)throw Error('Installed manifest does not match this extension.');
const child=spawn(manifest.path,[manifest.allowed_origins[0]],{windowsHide:true,stdio:['pipe','pipe','pipe']});const decoder=new FrameDecoder();const pending=new Map();let i=0;
child.stderr.resume();child.on('error',e=>{for(const p of pending.values())p.reject(e);});child.on('close',(code,signal)=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(code===5?'Installed native host is already in use (exit 5); independent status check cannot acquire its mutex':`Installed native host exited (code ${code}, signal ${signal??'none'})`));}pending.clear();});
child.stdout.on('data',bytes=>{for(const reply of decoder.push(bytes)){const p=pending.get(reply.id);if(p){clearTimeout(p.timer);pending.delete(reply.id);reply.ok?p.resolve(reply.data):p.reject(Error(reply.error));}}});
const rpc=(op,fields={})=>new Promise((resolve,reject)=>{const id='verify-'+(++i),timer=setTimeout(()=>{pending.delete(id);reject(Error('Native check timeout'));},op==='evolink.status'?150000:45000);pending.set(id,{resolve,reject,timer});child.stdin.write(encodeFrame({id,op,...fields}));});
try{
 const status=await rpc('status');if(status.protocol!==1||!status.loggedIn)throw Error('Installed host or login check failed.');
 const evidence={at:new Date().toISOString(),extensionId:expected,manifestPath,launcher:manifest.path,status};
 if(process.argv.includes('--evolink-status')){evidence.evolink=await rpc('evolink.status');if(!evidence.evolink.connected)throw Error(evidence.evolink.error||'Installed EvoLink connection failed');}
 const dir=path.join(os.homedir(),'.portrait-studio','probe');await mkdir(dir,{recursive:true});
 await writeFile(path.join(dir,'installed-status.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence,null,2));
 if(process.argv.includes('--reverse-probe')){
  const sharp=(await import('sharp')).default;
  const bytes=await sharp({create:{width:96,height:96,channels:3,background:{r:20,g:115,b:220}}}).png().toBuffer();
  const key=createHash('sha256').update(bytes).digest('hex'),jobId=randomUUID();
  const upload=await rpc('upload',{key,offset:0,total:bytes.length,mime:'image/png',data:bytes.toString('base64')});
  if(!upload.complete||upload.received!==bytes.length)throw Error('Synthetic image upload failed');
  await rpc('submit',{jobId,kind:'reverse',prompt:'这是一次附件读取测试。只用一句中文描述图片的主要颜色与形状，不要生成图片。',ratio:'1:1',images:[{key,role:'source'}]});
  const deadline=Date.now()+90000;let job;
  do{
   job=await rpc('query',{jobId});if(['done','failed','cancelled','interrupted'].includes(job.state))break;
   await new Promise(resolve=>setTimeout(resolve,1000));
  }while(Date.now()<deadline);
  if(!['done','failed','cancelled','interrupted'].includes(job.state)){await rpc('cancel',{jobId});throw Error('Synthetic reverse probe timed out');}
  const passed=job.state==='done'&&/蓝|blue/i.test(job.text??'');
  const result={at:new Date().toISOString(),passed,kind:'installed-native-synthetic-reverse',jobId,state:job.state,text:job.text,error:job.error,inputBytes:bytes.length};
  await writeFile(path.join(dir,'installed-reverse.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
  if(!passed)throw Error('Installed native reverse probe did not pass');
 }
}finally{
 // A host that already exited cannot emit close again. Keep the bounded cleanup
 // wait alive so it never hides the original status error behind exit code 13.
 if(child.exitCode===null&&child.signalCode===null){
  const closed=new Promise(resolve=>child.once('close',resolve));let timer;
  child.stdin.end();
  try{await Promise.race([closed,new Promise(resolve=>{timer=setTimeout(resolve,10000);})]);}finally{clearTimeout(timer);}
 }
 await stopOwnedProcess(child);
}
