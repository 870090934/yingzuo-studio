import assert from 'node:assert/strict';
import {createHash,randomBytes,randomInt} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,writeFile,readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const [mode,extensionPath,source,requestedHostHash]=process.argv.slice(2);
assert(process.platform==='win32'&&['--status-only','--preflight','--send-once'].includes(mode),'Expected Windows and --status-only, --preflight or --send-once');
assert.match(source??'',/^[a-f0-9]{40}$/);
const runRoot='D:/YingzuoStudio/verification/workbench-native-consultation';
const installedBridge=await realpath('D:/YingzuoStudio/runtime/portrait-studio/bridge');
const extension=await realpath(extensionPath);
assert.match(extension,/^D:\\YingzuoStudio\\(?:worktrees|candidates|packages)\\/i,'Only explicit developer or candidate builds');
const hash=b=>createHash('sha256').update(b).digest('hex');
const extensionId='njiggaadepdfngcneidcciogcaiacpnc';
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
assert.equal(hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]),extensionId);
assert(manifest.permissions.includes('nativeMessaging'),'Offline package has no Native Messaging capability');
const hostHash=hash(await readFile(path.join(installedBridge,'host.cjs')));
if(mode==='--send-once'||requestedHostHash)assert.equal(hostHash,requestedHostHash,'Installed host does not match the audited candidate');
const runtimeFiles={};
for(const name of ['manifest.json',manifest.background.service_worker,'ui.js','index.html'])runtimeFiles[name]=hash(await readFile(path.join(extension,name)));
const signature=hash(JSON.stringify({extensionId,runtimeFiles,hostHash,source}));
await mkdir(runRoot,{recursive:true});
assert.equal((await realpath(runRoot)).toLowerCase(),path.resolve(runRoot).toLowerCase());
const root=await mkdtemp(path.join(runRoot,'run-'));
const home=path.join(root,'home'),profile=path.join(root,'chromium');
const local=path.join(home,'AppData','Local'),roaming=path.join(home,'AppData','Roaming'),tmp=path.join(root,'tmp');
await Promise.all([home,profile,local,roaming,tmp].map(dir=>mkdir(dir,{recursive:true})));
const originalCodex=mode==='--status-only'?(process.env.CODEX_HOME||path.join(os.homedir(),'.codex')):
 await realpath(path.join(os.homedir(),'.portrait-studio','codex-consult-home'));
assert(path.isAbsolute(originalCodex));
const env={};
for(const name of ['SystemRoot','WINDIR','SystemDrive','ComSpec','Path','PATHEXT','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','USERNAME','USERDOMAIN','COMPUTERNAME','ProgramFiles','ProgramFiles(x86)','ProgramData','CommonProgramFiles','CommonProgramFiles(x86)'])if(process.env[name])env[name]=process.env[name];
Object.assign(env,{USERPROFILE:home,HOME:home,APPDATA:roaming,LOCALAPPDATA:local,TEMP:tmp,TMP:tmp,CODEX_HOME:originalCodex,
 // Old launchers look up a persisted EvoLink API key when this is empty. This non-credential prevents that lookup.
 EVOLINK_API_KEY:'ISOLATED_TEST_DISABLED_NOT_AN_API_KEY'});
assert.equal(execFileSync(process.execPath,['-e','process.stdout.write(require("node:os").homedir())'],{env,encoding:'utf8',windowsHide:true}),home);
const chromiumPath=process.env.CHROMIUM_PATH||path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium-1223','chrome-win64','chrome.exe');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const report={mode,source,extensionId,extension,extensionVersion:manifest.version,runtimeFiles,hostHash,signature,root,modelButtonClicks:0};
const verified=path.join(runRoot,source+'-ready.json');
const reserved=path.join(runRoot,'single-model-request.json');
let context,attempted=false;
async function save(){await writeFile(path.join(root,'result.json'),JSON.stringify(report,null,2)+'\n');}
async function rpc(page,op){
 const reply=await page.evaluate(async op=>{let timeout;try{return await Promise.race([chrome.runtime.sendMessage({portraitStudio:1,op}),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('RPC timed out')),25000);})]);}finally{clearTimeout(timeout);}},op);
 assert.equal(reply?.ok,true,'Workbench RPC failed: '+op);return reply.data;
}
async function noPrivateInputs(page){
 const state=await rpc(page,'state');
 const n={};for(const k of ['jobs','cards','creations','assets'])n[k]=state[k].length;
 assert.deepEqual(n,{jobs:0,cards:0,creations:0,assets:0});
 return n;
}
async function checkIsolatedNative(){
 const lock=JSON.parse(await readFile(path.join(home,'.portrait-studio','data','host.lock'),'utf8'));
 assert(Number.isSafeInteger(lock.pid)&&lock.pid>0);
 const script='$ErrorActionPreference="Stop"; $n=Get-CimInstance Win32_Process -Filter "ProcessId='+lock.pid+'"; $p=Get-CimInstance Win32_Process -Filter ("ProcessId="+$n.ParentProcessId); [PSCustomObject]@{node=$n.Name; hostPath=$p.ExecutablePath} | ConvertTo-Json -Compress';
 const proc=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true}));
 assert.equal(proc.node.toLowerCase(),'node.exe');
 assert.equal((await realpath(proc.hostPath)).toLowerCase(),path.join(installedBridge,'PortraitStudioHost.exe').toLowerCase());
 return {isolatedLock:true,registeredLauncherConfirmed:true,nodePid:lock.pid};
}
try{
 if(mode==='--send-once'){
   const before=JSON.parse(await readFile(verified,'utf8'));assert.equal(before.signature,signature,'Run --preflight for these exact files first');assert.equal(before.ready,true);
 }
 context=await chromium.launchPersistentContext(profile,{headless:true,offline:true,env,executablePath:chromiumPath,viewport:{width:1280,height:820},
   args:['--disable-sync','--no-first-run','--disable-background-networking','--disable-extensions-except='+extension,'--load-extension='+extension,'--proxy-bypass-list=<-loopback>','--proxy-server=http://127.0.0.1:9','--host-resolver-rules=MAP * ~NOTFOUND']});
 await context.route(/^https?:/i,r=>r.abort());
 const page=await context.newPage();
 await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
 await page.getByRole('navigation',{name:'工作台导航'}).waitFor();
 report.chromium=context.browser().version();
 report.actualVersion=await page.evaluate(()=>chrome.runtime.getManifest().version);assert.equal(report.actualVersion,manifest.version);
 report.before=await noPrivateInputs(page);
 const status=await rpc(page,'status');
 assert.equal(status.connected,true,'Real native transport is unavailable');
 report.native=await checkIsolatedNative();
 report.native.codexVersion=status.codexVersion;report.native.loggedIn=status.loggedIn;report.native.bridgeVersion=status.version;
 assert.equal(status.loggedIn,true,'Codex CLI login is unavailable in the isolated process');assert.equal(typeof status.codexVersion,'string');
 if(mode!=='--status-only'){
   await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
   await page.getByRole('button',{name:'Codex 文字咨询',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Codex 文字咨询',exact:true});
   const input=dialog.getByRole('textbox',{name:'咨询问题',exact:true});
   const submit=dialog.getByRole('button',{name:'发送给 Codex',exact:true});
   await input.waitFor();await submit.waitFor();
   report.realDialog=true;
   if(mode==='--send-once'){
     const a=randomBytes(5).toString('hex').toUpperCase(),b=randomBytes(5).toString('hex').toUpperCase(),x=randomInt(101,499),y=randomInt(501,899);
     const question='这是合成文字联通测试。第一段 '+a+'，第二段 '+b+'，整数 '+x+' 和 '+y+'。请回复两行。第一行只写第二段、第一段、两数之和，依次用英文短横线连接。第二行用一句中文回答：拍单人半身照时，怎样用北窗自然光减轻眼窝阴影？';
     const expected=b+'-'+a+'-'+(x+y);
     assert(!question.includes(expected));await input.fill(question);
     // Keep a single durable dispatch boundary across process restarts and even a newly rebuilt package.
     await writeFile(reserved,JSON.stringify({source,signature,root,question,expected,state:'reserved-before-click'})+'\n',{flag:'wx'});
     attempted=true;report.modelButtonClicks=1;report.dispatch='attempted-unknown';
     await submit.click();
     const heading=dialog.getByRole('heading',{name:'Codex 回复',exact:true});
     const outcome=await Promise.race([
       heading.waitFor({timeout:180000}).then(()=>'reply'),
       dialog.getByRole('alert').waitFor({timeout:180000}).then(()=>'reported-error')
     ]);
     if(outcome==='reported-error')report.workbenchError=await dialog.getByRole('alert').innerText();
     assert.equal(outcome,'reply','The real UI reported a consultation error; the operation remains reserved');
     const texts=await dialog.locator('section[role="status"] .creative-agent-consultation-text').allTextContents();
     assert.equal(texts.length,2);assert.equal(texts[0],question);
     report.question=question;report.answer=texts[1].trim();
     const [marker,...advice]=report.answer.split(/\r?\n/);
     assert.equal(marker.trim(),expected);assert.match(advice.join(' '),/[窗光脸面阴影眼补反射]/u);
     await dialog.screenshot({path:path.join(root,'工作台实际回答.png')});
     report.dispatch='verified-answer';
   }
 }
 report.after=await noPrivateInputs(page);
 report.ready=mode!=='--status-only';report.passed=true;
 if(mode==='--preflight')await writeFile(verified,JSON.stringify({signature,ready:true,report:root})+'\n');
}catch(error){report.passed=false;report.error=String(error).slice(0,1100);if(attempted)report.dispatch='outcome-unverified-do-not-resend';process.exitCode=1;}
finally{try{await context?.close();}finally{await save();}}
console.log(JSON.stringify({root,passed:report.passed,mode,modelButtonClicks:report.modelButtonClicks,native:report.native,error:report.error}));
