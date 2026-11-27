import {buildDirectorAdvisoryInstructions,directorProfessionalContract,type DirectorWorkflow} from '../src/shared/global-agent-professional/professional-contract.ts';
import type {DirectorReasoningModel} from '../src/shared/director-models.ts';
import rolePackage from '../src/shared/global-agent-professional/role-package.json' with {type:'json'};
import {mkdir,mkdtemp,rm,stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {findCodex,isolatedAppServer,type AppServerClient} from './app-server.ts';
import {PublicError} from './types.ts';

type ConsultClient=Pick<AppServerClient,'rpc'|'close'|'onFailure'|'onEvent'>;
type Connect=(workdir:string,signal:AbortSignal)=>Promise<ConsultClient>;
type Event=Parameters<ConsultClient['onEvent']>[0];

const timeoutMessage='文字咨询已超时，未自动重发。';
const instructions='You are the text-only creative photography consultant for 映作. Answer the provided text in Chinese unless the user asks otherwise. You cannot inspect a project, use tools, execute actions, or attach images. Reply with the advice only.';

async function chatAccount(client:ConsultClient):Promise<void>{
  const result=await client.rpc('account/read',{refreshToken:false});
  if(result?.account?.type!=='chatgpt')throw new PublicError('文字咨询需要 Codex 已登录 ChatGPT 帐户。');
}

// The desktop connector already has a stable per-user root. Only the official CLI reads its auth store.
async function connectConsult(cwd:string,signal:AbortSignal,preferred?:string):Promise<ConsultClient>{
  const home=path.join(os.homedir(),'.portrait-studio','codex-consult-home');
  const exists=await stat(home).then(info=>info.isDirectory()).catch((e:NodeJS.ErrnoException)=>{
    if(e.code==='ENOENT')return false;
    throw new PublicError('无法检查映作专用 Codex 登录目录。');
  });
  return isolatedAppServer(await findCodex(preferred),cwd,signal,'consult',exists?home:undefined);
}

/** One isolated temporary thread and one user turn. No durable jobs, images or retries. */
export async function consultText(text:string|null,preferred?:string,signal=AbortSignal.timeout(110_000),
  connect:Connect=(cwd,s)=>connectConsult(cwd,s,preferred), boundModel?:DirectorReasoningModel,workflow?:DirectorWorkflow
):Promise<{text:string}>{
  if(text===null?!boundModel:typeof text!=='string'||text.length>4000||!text.trim())throw new PublicError('文字咨询请输入 1–4000 个字符。');
  const root=await mkdtemp(path.join(os.tmpdir(),'yingzuo-consult-'));
  const workdir=path.join(root,'empty');
  let client:ConsultClient|undefined;
  let resolve!:(text:string)=>void,reject!:(error:Error)=>void;
  const finished=new Promise<string>((res,rej)=>{resolve=res;reject=rej;});
  // Failure can arrive while waiting for a JSON-RPC response.
  void finished.catch(()=>{});
  let closing:Promise<void>|undefined;
  const close=()=>client?(closing??=client.close()):Promise.resolve();
  const halt=(error:Error)=>{reject(error);void close();};
  const aborted=()=>halt(new PublicError(timeoutMessage));
  signal.addEventListener('abort',aborted,{once:true});
  try{
    if(signal.aborted)throw new PublicError(timeoutMessage);
    await Promise.all([mkdir(workdir),mkdir(path.join(root,'runtime'))]);
    client=await connect(workdir,signal);
    if(signal.aborted)throw new PublicError(timeoutMessage);
    client.onFailure=()=>halt(new PublicError('Codex 连接中断，未自动重发。'));
    await chatAccount(client);
    const thread=await client.rpc('thread/start',{
      ...(boundModel?{model:boundModel}:{}),modelProvider:'openai',allowProviderModelFallback:false,cwd:workdir,runtimeWorkspaceRoots:[],
      ephemeral:true,approvalPolicy:'never',sandbox:'read-only',environments:[],dynamicTools:[],selectedCapabilityRoots:[],
      baseInstructions:workflow?buildDirectorAdvisoryInstructions(workflow):rolePackage.roles[0].systemPrompt,developerInstructions:instructions,
    });
    if(!Array.isArray(thread?.instructionSources)||thread.instructionSources.length){
      throw new PublicError('Codex 会附带个人指令文件，问题尚未发送。请在映作专用 Codex 目录登录 ChatGPT 后再咨询。');
    }
    const threadId=thread?.thread?.id;
    if(typeof threadId!=='string'||!threadId||thread.thread.ephemeral!==true||thread.thread.path!=null||
       thread.modelProvider!=='openai'||thread.approvalPolicy!=='never'||thread.sandbox?.type!=='readOnly'||
       thread.sandbox.networkAccess!==false||!Array.isArray(thread.runtimeWorkspaceRoots)||thread.runtimeWorkspaceRoots.length||
       typeof thread.cwd!=='string'||path.relative(path.toNamespacedPath(workdir),path.toNamespacedPath(thread.cwd))!==''){
      throw new PublicError('Codex 未确认临时只读咨询或 ChatGPT 通道，问题尚未提交。');
    }

    if(boundModel&&thread.model!==boundModel)throw new PublicError('可用推理模型与岗位选择不一致。');
    // The probe stops after isolation, account and exact model validation. It never starts a user turn.
    if(text===null)return {text:''};
    let turnId:string|undefined;
    let final:string|undefined,legacy:string|undefined;
    const early:Event[]=[];
    const handle=(event:Event)=>{
      const p=event.params;
      if(event.method==='account/updated'&&p?.authMode!=='chatgpt'){
        halt(new PublicError('Codex 登录方式已变化，咨询已停止。'));return;
      }
      if(p?.threadId!==threadId)return;
      if(!['item/started','item/completed','turn/completed','error'].includes(event.method??''))return;
      if(!turnId){
        if(early.length>=128)halt(new PublicError('咨询事件超出范围。'));
        else early.push(event);
        return;
      }
      if((event.method==='turn/completed'?p.turn?.id:p.turnId)!==turnId)return;
      if(event.method==='error'){
        halt(new PublicError('Codex 未完成文字咨询，未自动重发。'));return;
      }
      if(event.method==='turn/completed'){
        const answer=final??legacy;
        if(p.turn?.status!=='completed'||!answer?.trim()||answer.length>32000){
          halt(new PublicError('Codex 未返回完整的文字答复。'));return;
        }
        resolve(answer);return;
      }
      const item=p.item;
      if(!['agentMessage','userMessage','reasoning'].includes(item?.type)){
        halt(new PublicError('本次文字咨询出现工具或非文字操作，已停止。'));return;
      }
      if(event.method==='item/completed'&&item.type==='agentMessage'&&typeof item.text==='string'&&!item.delivery){
        if(item.phase==='final_answer')final=item.text;
        else if(item.phase==null)legacy=item.text;
      }
    };
    client.onEvent=handle;
    await chatAccount(client);
    const turn=await client.rpc('turn/start',{threadId,...(workflow?{outputSchema:directorProfessionalContract.roleOutputSchema}:{}),effort:'low',environments:[],
      input:[{type:'text',text}],approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false}});
    turnId=turn?.turn?.id;
    if(!turnId||typeof turnId!=='string')throw new PublicError('Codex 未确认本次咨询编号，未自动重发。');
    for(const event of early)handle(event);
    return {text:await finished};
  }finally{
    signal.removeEventListener('abort',aborted);
    try{await close();}finally{
      if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('yingzuo-consult-')){
        await rm(root,{recursive:true,force:true});
      }
    }
  }
}
