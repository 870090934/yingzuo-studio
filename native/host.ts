import {readFile, writeFile, link, unlink, mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {FrameDecoder, encodeFrame, validateRequest, nativeRequestScheduler} from './protocol.ts';
import {LocalStore} from './storage.ts';
import {JobManager} from './jobs.ts';
import {CodexRunner} from './codex.ts';
import {NativeService} from './service.ts';
import {publicError, PublicError} from './types.ts';
import {EvolinkCli,EvolinkService} from './evolink.ts';
import {GeminiCliRunner} from './gemini.ts';

// The data directory is deliberately fixed. No Native Messaging request can override it.
const root=path.join(os.homedir(),'.portrait-studio');
const dataRoot=path.join(root,'data');
let shuttingDown=false;let manager:JobManager|undefined;let evo:EvolinkService|undefined;let service:NativeService|undefined;let ownsLock=false;
const lock=path.join(dataRoot,'host.lock');
function send(value:unknown):void {if(!shuttingDown&&!process.stdout.destroyed)process.stdout.write(encodeFrame(value));}
async function lockHost():Promise<void>{
  await mkdir(dataRoot,{recursive:true});
  for(let attempt=0;attempt<2;attempt++){
    const pending=lock+'.'+randomUUID()+'.tmp';await writeFile(pending,JSON.stringify({pid:process.pid,at:Date.now()}),{mode:0o600});
    try{await link(pending,lock);ownsLock=true;return;}
    catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;let alive=false;let valid=false;try{const previous=JSON.parse(await readFile(lock,'utf8'));if(Number.isInteger(previous.pid)&&previous.pid>0){valid=true;try{process.kill(previous.pid,0);alive=true;}catch(e){if((e as NodeJS.ErrnoException).code==='EPERM')alive=true;}}}catch{/* An unverified lock must never be stolen. */}if(alive||!valid||process.env.PORTRAIT_STUDIO_MUTEX_HELD!=='1')throw new PublicError('另一个连接器正在运行或锁状态待核对，请关闭工作台后通过已安装启动器重新连接。');await unlink(lock);}
    finally{await unlink(pending).catch(()=>{});}
  }
  throw new PublicError('无法取得连接器锁。');
}
async function shutdown(code=0):Promise<void>{if(shuttingDown)return;shuttingDown=true;process.stdin.pause();service?.stopConsultation();await Promise.allSettled([manager?.shutdown(),evo?.shutdown()]);if(ownsLock)await unlink(lock).catch(()=>{});process.exitCode=code;process.stdin.destroy();}
async function main():Promise<void>{
  await lockHost();
  let preferred:string|undefined,evoPath:string|undefined,geminiPath:string|undefined;
  try{const config=JSON.parse(await readFile(path.join(root,'bridge','config.json'),'utf8'));if(typeof config.codexPath==='string'&&path.isAbsolute(config.codexPath))preferred=config.codexPath;if(typeof config.evolinkCliPath==='string'&&path.isAbsolute(config.evolinkCliPath))evoPath=config.evolinkCliPath;if(typeof config.geminiCliPath==='string'&&path.isAbsolute(config.geminiCliPath))geminiPath=config.geminiCliPath;}catch{/* Binary discovery remains available. */}
  const store=new LocalStore(dataRoot);manager=new JobManager(store,new CodexRunner(store,preferred));manager.onJob=job=>send({event:'job',job});manager.onFatal=()=>{void shutdown(1);};await manager.initialize();const cli=new EvolinkCli(evoPath);evo=new EvolinkService(store,cli);await evo.initialize();service=new NativeService(store,manager,preferred,evo,cli,new GeminiCliRunner(geminiPath));
  const decoder=new FrameDecoder(),schedule=nativeRequestScheduler(()=>{void shutdown(1);});
  process.stdin.on('data',(chunk:Buffer)=>{
    let messages:unknown[];try{messages=decoder.push(chunk);}catch(error){send({id:'protocol',ok:false,error:publicError(error)});void shutdown(1);return;}
    for(const message of messages){
      const dispatch=async()=>{
        if(shuttingDown)return;
        let id='invalid';
        try{
          const request=validateRequest(message);id=request.id;
          const data=await service!.handle(request,delta=>send({id,event:'text-delta',delta}),
            call=>send({id,event:'director-tool',call}),call=>send({id,event:'director-context',call}));send({id,ok:true,data});
        }catch(error){
          const raw=(message as {id?:unknown}|null)?.id;
          if(typeof raw==='string'&&/^[\w.-]{1,128}$/.test(raw))id=raw;
          send({id,ok:false,error:publicError(error)});
        }
      };
      schedule((message as {op?:unknown}|null)?.op,dispatch);
    }
  });
  process.stdin.on('end',()=>{try{decoder.end();}catch{/* Incomplete requests are never dispatched. */}void shutdown();});
  process.stdin.on('error',()=>{void shutdown(1);});process.stdout.on('error',()=>{void shutdown(1);});
  process.on('SIGINT',()=>{void shutdown();});process.on('SIGTERM',()=>{void shutdown();});
}
void main().catch(async(error)=>{process.stderr.write(publicError(error)+'\n');await shutdown(1);});
