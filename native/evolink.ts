import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,readdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {atomicJson,LocalStore} from './storage.ts';
import {validateRequest} from './protocol.ts';
import {PublicError,safeProviderText,isJobId} from './types.ts';
import type {JobInput,NativeJob} from './types.ts';
import {EVOLINK_DASHBOARD,EVOLINK_MODELS,evolinkInput,evolinkOptions,evolinkPrompt,providerPromptTooLong} from '../src/shared/evolink.ts';
import type {EvolinkOptions,EvolinkReceipt,EvolinkStatus} from '../src/shared/evolink.ts';

export type EvolinkJobInput=JobInput&{options:EvolinkOptions};
export interface EvolinkCommand {run(args:string[]):Promise<any>;stop?():void}
type RecordState={version:1;input:EvolinkJobInput;job:NativeJob;directSeedream?:boolean;phase:'preparing'|'submitting'|'submitted'|'settled';checkedAt?:number};
class SubmissionRejected extends PublicError {}
type GeminiReply={text:string;finish:string};
async function readGeminiReply(response:Response):Promise<GeminiReply>{
 let text='',finish='';
 function append(data:any){
  if(data?.error)throw new PublicError('Gemini 反推响应包含服务端错误。'+reverseReadback);
  const candidate=data?.candidates?.[0],parts=candidate?.content?.parts;
  if(Array.isArray(parts))for(const part of parts){if(!part?.thought&&typeof part?.text==='string')text+=part.text;}
  if(text.length>48000)throw new PublicError('反推正文超过提示词框的 48000 字上限。');
  finish=candidate?.finishReason||data?.promptFeedback?.blockReason||finish;
 }
 if(!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')){
  append(await response.json());
  return {text:text.trim(),finish};
 }
 if(!response.body)throw new PublicError(reverseReadback);
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
 let buffer='',lines:string[]=[];let eventLength=0;
 function event(){
  if(!lines.length)return;
  const payload=lines.join('\n');lines=[];eventLength=0;
  if(payload.trim()!=='[DONE]')append(JSON.parse(payload));
 }
 try{
  while(!finish){
   const {done,value}=await reader.read();
   if(done){if(buffer.startsWith('data:'))lines.push(buffer.slice(5).trimStart());event();break;}
   buffer+=value;
   let end:number;
   while(!finish&&(end=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,end).replace(/\r$/,'');buffer=buffer.slice(end+1);
    if(!line)event();else if(line.startsWith('data:')){lines.push(line.slice(5).trimStart());eventLength+=line.length;}
   }
   if(buffer.length+eventLength>4*1024*1024)throw new PublicError('Gemini 响应片段过大。'+reverseReadback);
  }
  if(!finish)throw new PublicError('Gemini 响应流在完成标记前结束。'+reverseReadback);
  return {text:text.trim(),finish};
 }finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
}
const execute=promisify(execFile);
const reverseReadback='本机没有收到完整反推结果，也没有可查询的远端任务号。请到 EvoLink 控制台按提交时间核对请求和扣费。';
function reverseTransportFailure(error:unknown,reading:boolean):PublicError {
 const cause=error instanceof Error?error.cause:undefined;
 const code=cause&&typeof cause==='object'&&'code' in cause?cause.code:undefined;
 const known=['ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'];
 const reason=error instanceof Error&&error.name==='TimeoutError'?'响应超时':reading&&error instanceof SyntaxError?'响应不是完整 JSON':reading?'读取响应中断':'请求连接中断';
 return new PublicError(`Gemini 4 Neon ${reason}${typeof code==='string'&&known.includes(code)?'（'+code+'）':''}。${reverseReadback}`);
}
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][\w.:-]{0,199}$/.test(v);
const amount=(v:unknown):number|undefined=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:undefined;
function errorText(result:any):string {
 const code=identifier(result?.error?.code)?result.error.code:'';
 const message=safeProviderText(String(result?.error?.message??'响应无效')).replace(/https?:\/\/\S+/g,'[链接]');
 return `EvoLink${code?`（${code}）`:''}：${providerPromptTooLong(code+' '+message)?'提示词长度超限。':''}${message}`;
}
function receipt(result:any,previous:EvolinkReceipt={}):EvolinkReceipt {
 const data=result?.error?.details??result??{},out={...previous};
 if(identifier(data.task_id))out.taskId=data.task_id;
 if(identifier(data.quote_id))out.quoteId=data.quote_id;
 const reserved=amount(data.reserved_credits??data.billing?.reserved_credits),charged=amount(data.charged_credits??data.billing?.charged_credits),usd=amount(data.charged_usd);
 if(reserved!==undefined)out.reservedCredits=reserved;if(charged!==undefined)out.chargedCredits=charged;if(usd!==undefined)out.chargedUsd=usd;
 return out;
}

/** Executes only the installed CLI with fixed argv. Credentials stay in its OS keyring. */
export class EvolinkCli implements EvolinkCommand {
 private entry?:string;
 private controllers=new Set<AbortController>();
 constructor(private preferred?:string){}
 async locate():Promise<string>{
  if(this.entry)return this.entry;
  const folders=[...(process.env.PATH??'').split(path.delimiter),path.join(os.homedir(),'AppData','Roaming','npm')];
  const candidates=[this.preferred,...folders.map(p=>path.join(p,'node_modules','@evolinkai','cli','bin','evolink.mjs'))];
  for(const candidate of candidates){if(!candidate||!path.isAbsolute(candidate)||path.basename(candidate)!=='evolink.mjs')continue;try{if((await stat(candidate)).isFile())return this.entry=candidate;}catch{}}
  throw new PublicError('没有找到 EvoLink CLI，请先安装 @evolinkai/cli，再更新本机连接器。');
 }
 async run(args:string[]):Promise<any>{
  const entry=await this.locate(),controller=new AbortController();this.controllers.add(controller);let stdout='';
  try{stdout=(await execute(process.execPath,[entry,...args],{windowsHide:true,signal:controller.signal,timeout:args[0]==='download'?180000:120000,maxBuffer:4*1024*1024})).stdout;}
  catch(error){stdout=String((error as {stdout?:string}).stdout??'');if(!stdout.trim())throw new PublicError('EvoLink 命令响应中断或超时，请核对原任务；未自动重新提交。');}
  finally{this.controllers.delete(controller);}
  try{return JSON.parse(stdout.trim());}catch{throw new PublicError('EvoLink 返回格式无法识别，请核对原任务；未自动重新提交。');}
 }
 stop():void{for(const c of this.controllers)c.abort();}
 async status():Promise<EvolinkStatus>{
  try{const data=await this.run(['balance','--json']);if(data.ok!==true)throw new PublicError(errorText(data));
   const version=(await execute(process.execPath,[await this.locate(),'--version'],{windowsHide:true,timeout:10000,maxBuffer:8192})).stdout.trim();
   return {connected:true,reverseKeyConfigured:!!process.env.EVOLINK_API_KEY?.trim(),version:/^[\w.+-]{1,60}$/.test(version)?version:undefined,balanceCredits:amount(data.account_balance_credits),balanceUsd:amount(data.account_balance_usd)};
  }catch(error){return {connected:false,error:error instanceof PublicError?error.message:'EvoLink 连接检查失败，请使用 CLI 检查登录'};}
 }
}

/** A durable API journal, isolated from Codex jobs and without account secrets. */
export class EvolinkService {
 private records=new Map<string,RecordState>();
 private writes:Promise<unknown>=Promise.resolve();
 private submissions:Promise<unknown>=Promise.resolve();
 private active=new Map<string,Promise<void>>();
 private closed=false;
 constructor(private store:LocalStore,private cli:EvolinkCommand=new EvolinkCli(),private request:typeof fetch=fetch){}
 private get directory(){return path.join(this.store.root,'evolink-jobs');}
 async initialize():Promise<void>{
  await mkdir(this.directory,{recursive:true});
  for(const name of await readdir(this.directory)){
   if(!name.endsWith('.json')||!isJobId(name.slice(0,-5)))continue;
   try{const record=JSON.parse(await readFile(path.join(this.directory,name),'utf8')) as RecordState;
    if(record.version!==1||record.input.jobId!==name.slice(0,-5)||record.job.id!==record.input.jobId)continue;
    validateRequest({id:'restore',op:'evolink.submit',...record.input});
    if(!['preparing','submitting','submitted','settled'].includes(record.phase))continue;
    const saved=record.job.evolinkReceipt;
    if(saved&&(saved.taskId!==undefined&&!identifier(saved.taskId)||saved.quoteId!==undefined&&!identifier(saved.quoteId)))continue;
    if(record.phase!=='settled'){
     record.job.state=record.phase==='preparing'?'failed':'interrupted';
     record.job.stage=record.phase==='preparing'?'上传准备已中断，尚未提交':'原 API 任务待核对';
     if(record.phase==='preparing')record.job.error='可手动重试；未调用生成。';
     else if(record.input.kind==='reverse'&&record.phase==='submitting'){
      record.job.stage='Gemini 反推结果待核对';
      if(!record.job.error?.includes(reverseReadback))record.job.error=record.job.error?.startsWith('Gemini 4 Neon')?record.job.error+' '+reverseReadback:reverseReadback;
     }else record.job.error??='保留原任务标识，核对只读取或恢复原请求，不新建生成。';
     if(record.phase==='preparing')record.phase='settled';
    }
    this.records.set(record.job.id,record);await this.save(record);
   }catch{/* Preserve malformed files without executing them. */}
  }
 }
 private record(id:string):RecordState {const r=this.records.get(id.toLowerCase());if(!r)throw new PublicError('没有找到这条 EvoLink 任务');return r;}
 private save(record:RecordState):Promise<void>{
  const copy=structuredClone(record),file=path.join(this.directory,record.job.id+'.json');
  const work=this.writes.then(()=>atomicJson(file,copy));this.writes=work.catch(()=>{});return work;
 }
 private launch(record:RecordState,action:()=>Promise<void>):void{
  if(this.closed||this.active.has(record.job.id))return;
  const work=Promise.resolve().then(action).catch(async error=>{
   if(record.job.state==='cancelled')return;
   const unknown=record.phase!=='preparing'&&!(error instanceof SubmissionRejected);record.job.state=unknown?'interrupted':'failed';
   record.job.stage=unknown?'API 结果待核对':error instanceof SubmissionRejected?'API 拒绝提交':'API 提交准备失败';
   record.job.error=error instanceof PublicError?error.message:'EvoLink 本机处理失败，请核对原任务';
   if(!unknown)record.phase='settled';await this.save(record);
  }).finally(()=>this.active.delete(record.job.id));this.active.set(record.job.id,work);void work.catch(()=>{});
 }
 async submit(input:EvolinkJobInput):Promise<NativeJob>{
  const work=this.submissions.then(async()=>{
   if(this.closed)throw new PublicError('连接器正在关闭');
   validateRequest({id:'submit',op:'evolink.submit',...input});
   const copy=structuredClone(input);copy.jobId=copy.jobId.toLowerCase();copy.options=evolinkOptions(copy.options);
   const existing=this.records.get(copy.jobId);
   if(existing){if(JSON.stringify({...existing.input,options:evolinkOptions(existing.input.options)})!==JSON.stringify(copy))throw new PublicError('任务 ID 已用于不同输入，请新建任务');return structuredClone(existing.job);}
   const r:RecordState={version:1,input:copy,phase:'preparing',job:{id:copy.jobId,kind:copy.kind,state:'queued',stage:'准备 EvoLink 参考图',createdAt:Date.now(),inputRoles:copy.images,serviceUrl:EVOLINK_DASHBOARD}};
   await this.save(r);this.records.set(copy.jobId,r);this.launch(r,()=>this.prepare(r));return structuredClone(r.job);
  });this.submissions=work.catch(()=>{});return work;
 }
 private stopped(record:RecordState):boolean{return this.closed||record.job.state==='cancelled';}
 private async prepare(record:RecordState):Promise<void>{
  if(record.input.kind==='reverse'){await this.reverse(record);return;}
  const input=record.input,model=EVOLINK_MODELS.find(m=>m.id===input.options.model)!;
  const prompt=evolinkPrompt(input.prompt,input.images,input.ratio);
  // Validate every reference before uploading any, never truncate a selected set.
  try{evolinkInput(prompt,input.ratio,input.images.map(()=> 'https://example.invalid/reference.png'),input.options);}catch(error){throw new PublicError((error as Error).message);}
  for(const image of input.images){const asset=await this.store.inspect(image.key);if(asset.size>model.maxImageBytes)throw new PublicError(`${model.label} 的单张参考图超过 ${model.maxImageBytes/1024/1024} MiB，请先缩小图片`);}
  if(input.options.model==='doubao-seedream-5.5'&&input.options.resolution!=='2K'){
   if(process.env.EVOLINK_API_KEY?.trim())record.directSeedream=true;
   else {
    const catalog=await this.cli.run(['models','show',model.id,'--json']);
    const tiers=catalog?.parameters?.quality?.enum;
    if(catalog?.ok!==true||!Array.isArray(tiers)||!tiers.includes(input.options.resolution))
     throw new PublicError('当前 EvoLink CLI 无法确认支持 '+input.options.resolution+'。请为连接器配置 EVOLINK_API_KEY 以直连该档位，或手动选择 2K。此次尚未提交。');
   }
  }
  const urls:string[]=[];
  for(const [i,image] of input.images.entries()){
   if(this.stopped(record))return;
   record.job.stage=`上传参考图 ${i+1}/${input.images.length}`;await this.save(record);
   const file=await this.store.stageInput(image.key,input.jobId),upload=await this.cli.run(['upload',file,'--json']);
   if(upload.ok!==true||upload.state!=='done'||typeof upload.file_url!=='string')throw new PublicError(errorText(upload));
   const url=new URL(upload.file_url);if(url.protocol!=='https:'||url.username||url.password)throw new PublicError('EvoLink 上传未返回有效的 HTTPS 图片地址');urls.push(url.href);
  }
  if(this.stopped(record))return;
  const directory=await this.store.prepareWork(input.jobId),file=path.join(directory,'evolink-input.json');
  await writeFile(file,JSON.stringify(evolinkInput(prompt,input.ratio,urls,input.options)),{mode:0o600});
  if(this.stopped(record))return;
  record.phase='submitting';record.job.state='running';record.job.stage='向 EvoLink 提交生成';await this.save(record);
  if(this.closed)return;
  // User explicitly opted out of quote approval; CLI journals the original request.
  if(record.directSeedream){
   const result=await this.seedreamRequest('/v1/images/generations',{method:'POST',body:JSON.stringify({
    model:model.id,...evolinkInput(prompt,input.ratio,urls,input.options)})});
   if(!identifier(result.id))throw new PublicError('EvoLink 直连未返回可核对的任务号，未自动重发。');
   await this.accept(record,{ok:true,task_id:result.id});return;
  }
  const result=await this.cli.run(['generate','image','--model',input.options.model,'--input-file',file,'--skip-estimate','--json']);
  await this.accept(record,result);
 }
 private async seedreamRequest(endpoint:string,init:RequestInit={}){
  const key=process.env.EVOLINK_API_KEY?.trim();
  if(!key)throw new PublicError('请检查本机连接器的 EVOLINK_API_KEY。');
  const response=await this.request('https://api.evolink.ai'+endpoint,{...init,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(120000)});
  if(init.method==='POST'&&[400,401,403,404,413,422,429].includes(response.status)){
   const problem=await response.json().catch(()=>undefined);
   const detail=errorText(problem);
   throw new SubmissionRejected(providerPromptTooLong(detail)?detail:
    'EvoLink 拒绝提交（HTTP '+response.status+'），请检查模型参数、密钥或当前额度。');
  }
  if(!response.ok)throw new PublicError('EvoLink 直连返回 HTTP '+response.status+'。请核对请求和账户状态。');
  return response.json();
 }
 private async collectDirect(record:RecordState,id:string){
  const task=await this.seedreamRequest('/v1/tasks/'+encodeURIComponent(id));
  if(task.id!==id)throw new PublicError('EvoLink 返回的任务号与原任务不一致。');
  if(task.status==='failed'||task.status==='cancelled'){
   record.phase='settled';record.job.state=task.status;record.job.stage='EvoLink 原任务已结束';record.job.error=errorText(task);record.job.finishedAt=Date.now();await this.save(record);return;
  }
  if(task.status==='pending'||task.status==='processing')return;
  if(task.status!=='completed'||!Array.isArray(task.results)||task.results.length!==1||typeof task.results[0]!=='string')throw new PublicError('EvoLink 原任务尚无可验证的单张成图。');
  const url=new URL(task.results[0]);
  if(url.protocol!=='https:'||url.username||url.password)throw new PublicError('EvoLink 原图下载地址无效。');
  const response=await this.request(url,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok||!response.body)throw new PublicError('EvoLink 原图下载失败，可核对原任务。');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  while(true){
   const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
   if(total>20*1024*1024){await reader.cancel();throw new PublicError('EvoLink 原图超过 20 MiB，保留原任务待核对。');}chunks.push(value);
  }
  record.job.outputs=[await this.store.putImage(Buffer.concat(chunks))];
  record.job.state='done';record.job.stage='EvoLink 图片已验证';record.job.finishedAt=Date.now();delete record.job.error;record.phase='settled';await this.save(record);
 }
 private async reverse(record:RecordState):Promise<void>{
  const key=process.env.EVOLINK_API_KEY?.trim();
  if(!key)throw new PublicError('Gemini 4 Neon 需要本机连接器可读取的 EVOLINK_API_KEY。请设置环境变量后重启 Chrome；当前反推尚未提交。');
  const {input,job}=record;
  const image=await this.store.inspect(input.images[0].key);
  const file=await this.store.stageInput(image.key,input.jobId);
  const bytes=await readFile(file);
  const body=JSON.stringify({contents:[{role:'user',parts:[{text:input.prompt},{inlineData:{mimeType:image.mime,data:bytes.toString('base64')}}]}],
   generationConfig:{maxOutputTokens:8192,thinkingConfig:{thinkingLevel:'LOW'}}});
  if(this.stopped(record))return;
  record.phase='submitting';job.state='running';job.stage='Gemini 4 Neon 正在分析主样片';await this.save(record);
  if(this.closed)return;
  const response=await this.request('https://direct.evolink.ai/v1beta/models/gemini-4-neon:streamGenerateContent?alt=sse',{method:'POST',redirect:'error',
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(180000)}).catch(error=>{throw reverseTransportFailure(error,false);});
  if(!response.ok){
   if(response.status>=400&&response.status<500&&response.status!==408){
    job.error='Gemini 4 Neon 拒绝请求（HTTP '+response.status+'）'+([401,403].includes(response.status)?'，请检查 API 密钥和模型权限。':'，请检查参考图、模型参数或账户额度。');
   }else throw new PublicError('Gemini 4 Neon 请求结果未知（HTTP '+response.status+'）。'+reverseReadback);
  }else{
   const {text,finish}=await readGeminiReply(response).catch(error=>{if(error instanceof PublicError)throw error;throw reverseTransportFailure(error,true);});
   if(finish==='STOP'&&text){job.text=text;delete job.error;}
   else job.error='Gemini 4 Neon 未返回完整反推文本（'+safeProviderText(finish||'空响应')+'）。';
  }
  job.state=job.error?'failed':'done';job.stage=job.error?'Gemini 反推失败':'Gemini 反推完成';job.finishedAt=Date.now();record.phase='settled';await this.save(record);
 }
 private async accept(record:RecordState,result:any):Promise<void>{
  record.job.evolinkReceipt=receipt(result,record.job.evolinkReceipt);
  if(record.job.evolinkReceipt.taskId)record.phase='submitted';
  if(result.ok!==true){
   const details=result?.error?.details??{};
   const safe=!record.job.evolinkReceipt.taskId&&(details.charged==='no'||details.submission_state==='not_submitted');
   record.job.state=safe?'failed':'interrupted';record.job.stage=safe?'API 拒绝提交':'API 提交结果待核对';record.job.error=errorText(result);
   if(safe)record.phase='settled';await this.save(record);return;
  }
  if(!record.job.evolinkReceipt?.taskId)throw new PublicError('EvoLink 未返回可核对的任务 ID，未自动重发');
  record.phase='submitted';record.checkedAt=0;record.job.state='running';record.job.stage='EvoLink 已接收，生成中';delete record.job.error;await this.save(record);
 }
 async query(id:string,recover=false):Promise<NativeJob>{
  const r=this.record(id);if(r.phase==='settled'||this.active.has(r.job.id)||this.closed)return structuredClone(r.job);
  if(r.job.state==='interrupted'&&!recover)return structuredClone(r.job);
  if(r.phase==='submitting'){
   const quoteId=r.job.evolinkReceipt?.quoteId;
   if(recover&&quoteId){r.job.state='queued';r.job.stage='核对原 API 请求';delete r.job.error;await this.save(r);this.launch(r,async()=>this.accept(r,await this.cli.run(['tasks','resume','--quote',quoteId,'--json'])));}
   return structuredClone(r.job);
  }
  if(r.phase==='submitted'&&(recover||Date.now()-(r.checkedAt??0)>3500)){
   r.checkedAt=Date.now();r.job.state='running';r.job.stage='核对 EvoLink 原任务';delete r.job.error;await this.save(r);
   this.launch(r,()=>this.collect(r));
  }
  return structuredClone(r.job);
 }
 private async collect(record:RecordState):Promise<void>{
  const taskId=record.job.evolinkReceipt?.taskId;if(!taskId)throw new PublicError('缺少原 API 任务 ID，请到 EvoLink 控制台核对');
  if(record.directSeedream){await this.collectDirect(record,taskId);return;}
  const task=await this.cli.run(['tasks','get',taskId,'--json']);
  if(task.ok!==true)throw new PublicError(errorText(task));
  if(task.task_id!==taskId||task.status_check==='unverified')throw new PublicError('API 任务身份或最新状态未确认，请核对原任务');
  record.job.evolinkReceipt=receipt(task,record.job.evolinkReceipt);
  if(task.status==='failed'||task.status==='cancelled'){
   record.phase='settled';record.job.state=task.status;record.job.stage=task.status==='failed'?'EvoLink 生成失败':'EvoLink 已确认取消';record.job.finishedAt=Date.now();
   record.job.error=task.status==='failed'?errorText({error:typeof task.error==='object'?task.error:{message:task.error??'EvoLink 未成功生成图片'}}):undefined;await this.save(record);return;
  }
  if(task.status!=='completed'){
   if(!['pending','processing'].includes(task.status))throw new PublicError('EvoLink 任务状态未知，请继续核对原任务');
   record.job.stage='EvoLink 生成中';await this.save(record);return;
  }
  if(!Array.isArray(task.results)||!task.results.length||task.results.length>10||task.results.some((r:any)=>r.kind!=='image'))throw new PublicError('EvoLink 已结束但未返回有效图片，请核对原任务；不会重新生图');
  record.job.stage='下载并校验 EvoLink 图片';await this.save(record);
  const directory=await this.store.prepareWork(record.job.id),outputs=[];
  for(let i=0;i<task.results.length;i++){
   const file=path.join(directory,`evolink-result-${i+1}-${randomUUID()}.bin`);
   const downloaded=await this.cli.run(['download',taskId,'--index',String(i+1),'--output',file,'--json']);
   if(downloaded.ok!==true||downloaded.task_id!==taskId)throw new PublicError('EvoLink 原图下载失败，请核对并重新下载原任务');
   const info=await stat(file);if(info.size>20*1024*1024)throw new PublicError('EvoLink 原图超过本地 20 MiB 限制，保留远端结果待核对');
   outputs.push(await this.store.putImage(await readFile(file)));
  }
  record.job.outputs=outputs;record.job.state='done';record.job.stage='EvoLink 图片已验证';record.job.finishedAt=Date.now();delete record.job.error;record.phase='settled';await this.save(record);
 }
 async cancel(id:string):Promise<NativeJob>{
  const r=this.record(id);if(r.phase==='settled')return structuredClone(r.job);
  if(r.phase==='preparing'){r.phase='settled';r.job.state='cancelled';r.job.stage='已取消，未提交生成';r.job.finishedAt=Date.now();await this.save(r);return structuredClone(r.job);}
  // CLI has no remote cancellation operation. Do not claim stopping a local poll cancelled billing.
  r.job.state='interrupted';r.job.stage='远端任务保留，需核对';r.job.error='EvoLink 当前通道不支持远端取消；已提交生成可能继续计费，点击核对原任务回收结果。';await this.save(r);return structuredClone(r.job);
 }
 async shutdown():Promise<void>{this.closed=true;this.cli.stop?.();await Promise.allSettled([...this.active.values()]);await this.writes;}
}
