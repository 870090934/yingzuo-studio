import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const run=promisify(execFile);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};

export async function openCandidate(chromium,root,variant){
 const instrument=fileURLToPath(new URL('./instrument-launcher.ps1',import.meta.url));
 const env={...process.env};
 // Node may inherit a PowerShell 7 module path. Launch the packaged Windows PowerShell 5.1 script with its own defaults.
 for(const key of Object.keys(env)) if(key.toLowerCase()==='psmodulepath')delete env[key];
 const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',instrument,root,variant],{windowsHide:true,env,timeout:30000});
 const pid=Number(stdout.trim().split(/\r?\n/).at(-1));
 assert.ok(Number.isSafeInteger(pid)&&pid>0,'Launcher did not report the isolated browser PID');
 const profile=join(root,'profile');
 const until=Date.now()+15000;
 let browser;
 let why;
 while(Date.now()<until&&alive(pid)){
  try{
   const portfile=await readFile(join(profile,'DevToolsActivePort'),'utf8');
   const [port,endpoint]=portfile.trim().split(/\r?\n/);
   assert.match(port,/^\d{1,5}$/);assert.match(endpoint,/^\/devtools\/browser\/[a-f0-9-]+$/i);
   browser=await chromium.connectOverCDP('ws://127.0.0.1:'+port+endpoint,{timeout:750});
   break;
  }catch(e){why=e;await pause(100);}
 }
 assert.ok(browser,'Could not attach to candidate process '+pid+': '+String(why));
 const cd=await browser.newBrowserCDPSession();
 const info=(await cd.send('SystemInfo.getProcessInfo')).processInfo.find(p=>p.type==='browser');
 assert.equal(info?.id,pid,'Connected to unexpected browser process');
 const args=(await cd.send('Browser.getBrowserCommandLine')).arguments;
 assert.ok(args.includes('--user-data-dir='+profile));
 const context=browser.contexts()[0];
 const close=async()=>{
  try{await cd.send('Browser.close');}catch(error){if(browser.isConnected())throw error;}
  const limit=Date.now()+10000;while(alive(pid)&&Date.now()<limit)await pause(70);
  assert.equal(alive(pid),false,'Isolated Chromium is still running');
 };
 return {context,browser,pid,close};
}
