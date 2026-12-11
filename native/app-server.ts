import {spawn, execFile} from 'node:child_process';
import type {ChildProcessWithoutNullStreams} from 'node:child_process';
import {promisify} from 'node:util';
import {readdir, stat} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {PublicError, UncertainResultError, VERSION, providerError} from './types.ts';
const execute = promisify(execFile);
export const DISABLED_FEATURES = ['shell_tool','unified_exec','apps','multi_agent','multi_agent_v2','plugins','hooks','memories','browser_use','computer_use','in_app_browser','skill_search','workspace_dependencies','view_image','sleep_tool','goals'];
export function cleanEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const result = {...source};
  for (const key of Object.keys(result)) if (/API[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|SECRET|PASSWORD|COOKIE|PRIVATE[_-]?KEY|^(CODEX_BASE_URL|OPENAI_BASE_URL|OPENAI_API_BASE)$/i.test(key)) delete result[key];
  return result;
}
type DiscoveryCommandOptions={env:NodeJS.ProcessEnv;windowsHide:boolean;timeout:number;maxBuffer:number};
type CodexDiscoveryOptions={
  platform?:NodeJS.Platform;env?:NodeJS.ProcessEnv;homeDir?:string;
  execute?:(file:string,args:string[],options:DiscoveryCommandOptions)=>Promise<{stdout:string}>;
};
export async function findCodex(preferred?: string, options:CodexDiscoveryOptions={}): Promise<string> {
  const platform=options.platform??process.platform,env=cleanEnvironment(options.env??process.env);
  const run=options.execute??((file,args,settings)=>execute(file,args,{...settings,encoding:'utf8'}));
  const commandOptions={env,windowsHide:true,timeout:5000,maxBuffer:8192};
  const usable=async(candidate:unknown):Promise<boolean>=>{
    if(typeof candidate!=='string'||!path.isAbsolute(candidate)||platform==='win32'&&!candidate.toLowerCase().endsWith('.exe'))return false;
    try{return (await stat(candidate)).isFile();}catch{return false;}
  };
  if(await usable(preferred))return preferred!;
  const candidates:string[]=[];
  const localBin = path.join(env.LOCALAPPDATA || path.join(options.homeDir??os.homedir(),'AppData','Local'), 'OpenAI','Codex','bin');
  try { const folders = await readdir(localBin, {withFileTypes:true}); const versions = await Promise.all(folders.filter(x=>x.isDirectory()).map(async x=>({file:path.join(localBin,x.name,'codex.exe'),modified:(await stat(path.join(localBin,x.name))).mtimeMs}))); versions.sort((a,b)=>b.modified-a.modified);candidates.push(...versions.map(x=>x.file)); } catch { /* Use PATH below. */ }
  for(const candidate of candidates)if(await usable(candidate))return candidate;
  try {
    const result=await run(platform==='win32'?'where.exe':'which',['codex'],commandOptions);
    for(const candidate of result.stdout.split(/\r?\n/).map(value=>value.trim()))if(await usable(candidate))return candidate;
  } catch { /* Chrome can retain a PATH from before a Codex installation or update. */ }
  if(platform==='win32'){
    try {
      // Query this user's registered app, not every WindowsApps folder or another user's installation.
      const powershell=path.join(env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
      const script="[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); @(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -ExpandProperty InstallLocation) | ConvertTo-Json -Compress";
      const result=await run(powershell,['-NoProfile','-NonInteractive','-Command',script],commandOptions);
      const parsed:unknown=JSON.parse(result.stdout.trim()),locations=Array.isArray(parsed)?parsed:[parsed];
      for(const location of locations){
        if(typeof location!=='string'||!path.isAbsolute(location))continue;
        const candidate=path.join(location,'app','resources','codex.exe');
        if(await usable(candidate))return candidate;
      }
    }catch{/* An unavailable app registry is not evidence that a binary is usable. */}
  }
  throw new PublicError('没有找到 Codex。请先安装并在 Codex 中登录，再重新连接。');
}
export async function codexStatus(preferred?:string):Promise<{codexVersion:string|null;loggedIn:boolean}> {
  try {
    const executable=await findCodex(preferred);
    const options={env:cleanEnvironment(),windowsHide:true,timeout:10000,maxBuffer:8192};
    const [version,login]=await Promise.allSettled([execute(executable,['--version'],options),execute(executable,['login','status'],options)]);
    return {codexVersion:version.status==='fulfilled'?(version.value.stdout.match(/codex-cli\s+([\w.+-]+)/)?.[1]||'unknown'):null,loggedIn:login.status==='fulfilled'&&/logged in/i.test(login.value.stdout+' '+login.value.stderr)};
  } catch { return {codexVersion:null,loggedIn:false}; }
}
/** Only a child object created by this host can be passed here; never accepts an RPC PID. */
export async function stopOwnedProcess(child: ChildProcessWithoutNullStreams): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const pid = child.pid;
  if (process.platform === 'win32' && pid) {
    const taskkill=path.join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe');
    await execute(taskkill,['/PID',String(pid),'/T','/F'],{windowsHide:true,timeout:5000,maxBuffer:1024}).catch(()=>{});
  }
  if(child.exitCode===null&&child.signalCode===null)child.kill();
}
type RpcMessage = {id?:number|string;method?:string;params?:any;result?:any;error?:{code?:number;message?:string}};
type Pending = {resolve:(value:any)=>void;reject:(error:Error)=>void;timer:NodeJS.Timeout};
export const CONSULT_DISABLED_FEATURES = [...DISABLED_FEATURES,'image_generation','code_mode','code_mode_host','enable_mcp_apps','tool_suggest','request_permissions_tool','standalone_web_search','agent_message_board','agent_message_board_mcp'];
export function appServerArgs(profile:'visual'|'consult'):string[] {
  const disabled=profile==='consult'?CONSULT_DISABLED_FEATURES:DISABLED_FEATURES;
  const args=['app-server','--listen','stdio://',...disabled.flatMap(f=>['--disable',f])];
  if(profile==='visual')args.push('--enable','image_generation','--enable','code_mode','--enable','code_mode_host');
  else args.push(...[
    'model_provider="openai"', 'history.persistence="none"', 'sandbox_mode="read-only"',
    'approval_policy="never"', 'include_environment_context=false', 'notify=[]',
    'analytics.enabled=false','otel.log_user_prompt=false','otel.exporter="none"','otel.trace_exporter="none"',
    'tools.update_plan.enabled=false','tools.experimental_request_user_input.enabled=false',
  ].flatMap(value=>['-c',value]));
  return [...args,'--enable','skip_host_skill_discovery','-c','web_search="disabled"','-c','project_doc_max_bytes=0','-c','model_reasoning_effort="low"'];
}
export class AppServerClient {
  private child: ChildProcessWithoutNullStreams;
  private sequence = 0;
  private pending = new Map<number,Pending>();
  private buffer = '';
  private closed = false;
  private failure: Error | undefined;
  onEvent: (message:RpcMessage)=>void = ()=>{};
  onToolCall?: (params:unknown)=>Promise<unknown>;
  onFailure: (error:Error)=>void = ()=>{};
  constructor(executable:string,cwd:string,mcpNames:string[]=[],profile:'visual'|'consult'='visual',consultHome?:string) {
    const args=appServerArgs(profile);
    if(profile==='consult'){
      const scratch=JSON.stringify(path.join(path.dirname(cwd),'runtime').replace(/\\/g,'/'));
      args.push('-c','sqlite_home='+scratch,'-c','log_dir='+scratch,'-c','rollout_trace.enabled=false');
    }
    for(const name of mcpNames){if(!/^[A-Za-z0-9_-]+$/.test(name))throw new PublicError('Codex 的 MCP 配置名称无法安全隔离。');args.push('-c',`mcp_servers.${name}.enabled=false`);}
    const env=cleanEnvironment();
    if(profile==='consult'&&consultHome)env.CODEX_HOME=consultHome;
    if(profile==='consult')for(const key of Object.keys(env)){
      if(/^(?:CODEX_.*(?:URL|ENDPOINT|HEADER|PROVIDER)|OPENAI_.*|OTEL_.*|RUST_LOG|RUST_BACKTRACE)$/i.test(key))delete env[key];
    }
    this.child=spawn(executable,args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data',(chunk:string)=>this.consume(chunk));
    this.child.stderr.resume(); // Deliberately never persist raw provider stderr/configuration.
    this.child.stdin.on('error',()=>this.fail(new UncertainResultError('Codex 连接已关闭，结果未知；请先核对原任务。')));
    this.child.on('error',()=>this.fail(new PublicError('无法启动 Codex，请检查本机安装。')));
    this.child.on('close',()=>{if(!this.closed)this.fail(new UncertainResultError('Codex 提前退出，任务结果未知；请先核对原任务。'));});
  }
  private fail(error:Error):void {
    if(this.failure)return;this.failure=error;
    for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();this.onFailure(error);
  }
  private consume(chunk:string):void {
    this.buffer+=chunk;
    if(this.buffer.length>32*1024*1024){this.fail(new UncertainResultError('Codex 返回的图片事件超过连接器上限，结果尚未确认。'));void this.close();return;}
    while(true){const index=this.buffer.indexOf('\n');if(index<0)break;const line=this.buffer.slice(0,index);this.buffer=this.buffer.slice(index+1);if(!line.trim())continue;
      let message:RpcMessage;try{message=JSON.parse(line) as RpcMessage;}catch{this.fail(new UncertainResultError('Codex 返回了无法识别的协议数据，结果尚未确认。'));void this.close();return;}
      if(message.id!==undefined&&message.method){
        const {id,method,params}=message;
        if(method==='item/tool/call'&&this.onToolCall){
          void this.onToolCall(params).then(result=>this.send({id,result}),
            ()=>this.send({id,error:{code:-32603,message:'映作工具请求未完成'}}));
        }else this.send({id,error:{code:-32601,message:'External actions and approvals are unavailable in Portrait Studio'}});
        continue;
      }
      const pending=typeof message.id==='number'?this.pending.get(message.id):undefined;
      if(pending){this.pending.delete(message.id as number);clearTimeout(pending.timer);message.error?pending.reject(providerError(message.error,'Codex 不支持所需接口或拒绝了请求，请检查版本与登录状态。')):pending.resolve(message.result);}
      else if(message.method){try{this.onEvent(message);}catch{this.fail(new PublicError('无法处理 Codex 返回的任务事件。'));}}
    }
  }
  private send(message:RpcMessage):void {if(!this.closed&&!this.child.stdin.destroyed)this.child.stdin.write(JSON.stringify(message)+'\n');}
  rpc(method:string,params:unknown,timeout=45000):Promise<any> {
    if(this.failure)return Promise.reject(this.failure);
    if(this.closed)return Promise.reject(new PublicError('Codex 连接已经关闭。'));
    return new Promise((resolve,reject)=>{const id=++this.sequence;const timer=setTimeout(()=>{this.pending.delete(id);reject(method==='turn/start'?new UncertainResultError('Codex 提交响应超时，结果未知；请先核对。'):new PublicError('Codex 接口响应超时。'));},timeout);this.pending.set(id,{resolve,reject,timer});this.send({id,method,params});});
  }
  async initialize():Promise<void>{await this.rpc('initialize',{clientInfo:{name:'portrait_studio',title:'人物卡创作工作台',version:VERSION},capabilities:{experimentalApi:true}});this.send({method:'initialized',params:{}});}
  async close():Promise<void>{if(this.closed)return;this.closed=true;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new PublicError('Codex 连接已结束。'));}this.pending.clear();this.child.stdin.end();await stopOwnedProcess(this.child);}
}
export async function isolatedAppServer(executable:string,cwd:string,signal:AbortSignal,profile:'visual'|'consult'='visual',consultHome?:string):Promise<AppServerClient> {
  if(signal.aborted)throw new PublicError('任务已取消。');
  const discovery=new AppServerClient(executable,cwd,[],profile,consultHome);const abortDiscovery=()=>{void discovery.close();};signal.addEventListener('abort',abortDiscovery,{once:true});
  let names:string[];
  try{await discovery.initialize();const result=await discovery.rpc('config/read',{includeLayers:false});names=Object.keys(result.config?.mcp_servers||{});}finally{signal.removeEventListener('abort',abortDiscovery);await discovery.close();}
  if(signal.aborted)throw new PublicError('任务已取消。');
  const client=new AppServerClient(executable,cwd,names,profile,consultHome);const abort=()=>{void client.close();};signal.addEventListener('abort',abort,{once:true});
  try {
    await client.initialize();const result=await client.rpc('config/read',{includeLayers:false});const config=result.config||{};
    if(Object.values(config.mcp_servers||{}).some((value:any)=>value.enabled!==false)||DISABLED_FEATURES.some(feature=>config.features?.[feature]===true))throw new PublicError('无法关闭继承的外部工具；已停止任务以保护本机。');
    if(profile==='consult'&&(CONSULT_DISABLED_FEATURES.some(f=>config.features?.[f]!==false)||
       config.model_provider!=='openai'||config.web_search!=='disabled'||config.openai_base_url||
       config.chatgpt_base_url&&!['https://chatgpt.com/backend-api','https://chatgpt.com/backend-api/'].includes(config.chatgpt_base_url)||
       config.model_providers?.openai||config.notify?.length||config.history?.persistence!=='none')){
      throw new PublicError('当前 Codex 配置无法提供隔离的 ChatGPT 文字咨询。');
    }
    return client;
  }catch(error){await client.close();throw error;}finally{signal.removeEventListener('abort',abort);}
}
