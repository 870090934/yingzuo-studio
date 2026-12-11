import {codexStatus} from './app-server.ts';
import path from 'node:path';
import {DirectorConfigInbox} from './director-config-inbox.ts';
import {matchesDirectorSchema} from '../src/shared/director-schema.ts';
import {directorProfessionalContract} from '../src/shared/global-agent-professional/professional-contract.ts';
import {consultText} from './consult.ts';
import {GeminiCliRunner} from './gemini.ts';
import {isGeminiReasoningModel} from '../src/shared/director-models.ts';
import type {JobManager} from './jobs.ts';
import type {LocalStore} from './storage.ts';
import {PROTOCOL_VERSION, VERSION, MAX_IMAGES} from './types.ts';
import type {NativeRequest, NativeStatus} from './types.ts';
import type {EvolinkService,EvolinkCli} from './evolink.ts';
import {PublicError} from './types.ts';
import {unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {directorChatImageLimit,directorImageScopes,type DirectorContextCall,type DirectorImageScope,type DirectorToolCall} from '../src/shared/director-chat.ts';

type ContextReply={text:string;images:string[]};
type Usage=import('../src/shared/director-chat.ts').DirectorChatBudget['providerUsage'];
function readContextPlan(text:string):{answer:string;read:string[];images:string[];changes:boolean;imageScope:DirectorImageScope;business:boolean}{
  let result;
  try{result=JSON.parse(text);}catch{throw new PublicError('模型未返回可核对的工作台读取计划。');}
  const valid=(items:unknown,max:number)=>Array.isArray(items)&&items.length<=max&&
    items.every(item=>typeof item==='string'&&item.length<=250);
  if(typeof result?.answer!=='string'||typeof result.changes!=='boolean'||typeof result.business!=='boolean'||!directorImageScopes.includes(result.imageScope)||!valid(result.read,80)||!valid(result.images,directorChatImageLimit))
    throw new PublicError('模型返回的工作台读取计划无效。');
  return result;
}
function sumUsage(first:Usage,last:Usage):Usage{
  if(!first||!last)return undefined;
  return {inputTokens:first.inputTokens+last.inputTokens,outputTokens:first.outputTokens+last.outputTokens,
    ...(first.cachedInputTokens!==undefined&&last.cachedInputTokens!==undefined?{cachedInputTokens:first.cachedInputTokens+last.cachedInputTokens}:{})};
}
function planResult(text:string,usage:Usage){return {text,...(usage?{usage}:{})};}
const WORKBENCH_TRIGGER_RE =
  /工作台|草稿|提示词|配方|方案|样片|人物卡|参考图|拆解|白模|线稿|深度图|专业配置|专业库|作品|成片|光影|构图|服装|姿态|镜头|分镜|画风|色彩|生图|出图|反推|复盘|评片|这张图|这套图|拍一套|怎么拍|看图|prompt|draft|recipe|workbench/i;

const WORKBENCH_IMAGE_TRIGGER_RE =
  /图片|样片|参考图|人物卡|拆解|白模|线稿|深度图|作品|成片|这张图|这套图|评片|复盘|构图|光影|服装|姿态|画风|色彩|怎么拍|看图|原图|工作台/i;

const WORKBENCH_DRAFT_TRIGGER_RE =
  /草稿|提示词|配方|工作台|prompt|draft|recipe/i;

export function needsWorkbenchContext(requestText: string, imageCount: number): boolean {
  if (imageCount > 0) return true;
  let currentMsg = requestText;
  try {
    const parsed = JSON.parse(requestText) as {当前消息?: unknown; 用户指定引用?: unknown[]};
    if (Array.isArray(parsed?.用户指定引用) && parsed.用户指定引用.length > 0) return true;
    if (typeof parsed?.当前消息 === 'string') currentMsg = parsed.当前消息;
  } catch {
    // Plain text message.
  }
  return WORKBENCH_TRIGGER_RE.test(currentMsg);
}

export function needsWorkbenchImages(requestText: string): boolean {
  let currentMsg = requestText;
  try {
    const parsed = JSON.parse(requestText) as {当前消息?: unknown};
    if (typeof parsed?.当前消息 === 'string') currentMsg = parsed.当前消息;
  } catch {
    // Plain text.
  }
  return WORKBENCH_IMAGE_TRIGGER_RE.test(currentMsg);
}

export function pickCheckedWorkbenchImageIds(rawJson: string, limit: number): string[] {
  if (limit <= 0) return [];
  try {
    const data = JSON.parse(rawJson) as {
      图片?: Array<{id?: string; 生成勾选?: boolean; 已附图?: boolean}>;
    };
    if (!Array.isArray(data.图片)) return [];
    // Strictly ONLY images explicitly checked for generation (never unchecked even if currently viewed).
    return data.图片
      .filter(p => typeof p?.id === 'string' && !p.已附图 && p.生成勾选 === true)
      .slice(0, limit)
      .map(p => p.id!);
  } catch {
    return [];
  }
}

export function compactWorkbenchInventory(rawJson: string): string {
  try {
    const data = JSON.parse(rawJson) as {
      资料?: Array<{模块?: string; 名称?: string}>;
      图片?: Array<{名称?: string; 用途?: string[]; 生成勾选?: boolean; 当前查看?: boolean; 已附图?: boolean}>;
    };
    const lines: string[] = [];
    if (Array.isArray(data.资料) && data.资料.length > 0) {
      const grouped = new Map<string, string[]>();
      for (const item of data.资料) {
        const mod = item?.模块?.trim();
        const name = item?.名称?.trim();
        if (!mod || !name) continue;
        // Skip raw 参考素材 (which includes unchecked slots; checked images are listed accurately from data.图片)
        // and skip generic 14-library 采用状态 rows so only actually adopted configs appear.
        if (mod === '参考素材') continue;
        if (mod === '专业配置' && name.includes('采用状态')) continue;
        const list = grouped.get(mod) ?? [];
        if (list.length < 6 && !list.includes(name)) list.push(name);
        grouped.set(mod, list);
      }
      for (const [mod, names] of grouped) {
        lines.push(`- ${mod}：${names.join('、')}`);
      }
    }
    if (Array.isArray(data.图片) && data.图片.length > 0) {
      // Strictly include ONLY checked / explicitly-attached images (never unchecked ones even if currently viewed).
      const picked = data.图片
        .filter(p => p?.生成勾选 === true || p?.已附图 === true)
        .slice(0, 8)
        .map(p => {
          const role = Array.isArray(p.用途) && p.用途.length ? `(${p.用途.slice(0, 2).join('/')})` : '';
          return `${p.名称 ?? '图片'}${role}`;
        });
      if (picked.length) lines.push(`- 已勾选参与生成的参考图片：${picked.join('、')}`);
    }
    const text = lines.join('\n').trim();
    return text.length > 600 ? `${text.slice(0, 600)}…` : text;
  } catch {
    return rawJson.trim().slice(0, 400);
  }
}

export class NativeService {
  private store:LocalStore;private jobs:JobManager;private preferred?:string;
  private get directorInbox(){return new DirectorConfigInbox(path.join(this.store.root,'director-config-inbox'));}
  private cachedStatus?:{at:number;value:Awaited<ReturnType<typeof codexStatus>>};
  constructor(store:LocalStore,jobs:JobManager,preferred?:string,private evolink?:EvolinkService,private evoCli?:EvolinkCli,private gemini:GeminiCliRunner=new GeminiCliRunner()){this.store=store;this.jobs=jobs;this.preferred=preferred;}
  async status():Promise<NativeStatus>{if(!this.cachedStatus||Date.now()-this.cachedStatus.at>15000)this.cachedStatus={at:Date.now(),value:await codexStatus(this.preferred)};return {protocol:PROTOCOL_VERSION,version:VERSION,...this.cachedStatus.value,checks:structuredClone(this.jobs.checks)};}
  private consultation?:AbortController;
  private readonly dialogue=new Map<string,AbortController>();
  private readonly toolCalls=new Map<string,{turnId:string;resolve:(text:string)=>void}>();
  private askTool(turnId:string,tool:string,args:unknown,signal:AbortSignal,emit:(call:DirectorToolCall)=>void){
    return new Promise<string>((resolve,reject)=>{
      signal.throwIfAborted();
      const callId=randomUUID(),cancel=()=>finish(new PublicError('工具已停止。'));
      const timer=setTimeout(()=>finish(new PublicError('工作台工具响应超时。')),15000);
      const finish=(error?:Error,text?:string)=>{
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        this.toolCalls.delete(callId);
        if(error)reject(error);
        else resolve(text!);
      };
      this.toolCalls.set(callId,{turnId,resolve:text=>finish(undefined,text)});
      signal.addEventListener('abort',cancel,{once:true});
      emit({callId,tool,args});
    });
  }
  private readonly contextReplies=new Map<string,{turnId:string;resolve:(reply:ContextReply)=>void}>();
  stopConsultation(){this.consultation?.abort();for(const turn of this.dialogue.values())turn.abort();this.gemini.shutdown();}
  async handle(request:NativeRequest,delta:(text:string)=>void=()=>{},emitTool?:(call:DirectorToolCall)=>void,context?:(call:DirectorContextCall)=>void):Promise<unknown>{
    switch(request.op){
      case 'director.config.next':return this.directorInbox.next(request.profile);
      case 'director.config.ack':return this.directorInbox.acknowledge(request.ticket,request.profile,request.result);
      case 'director.chat.toolResult':{
        const call=this.toolCalls.get(request.callId);
        if(!call||call.turnId!==request.turnId)return false;
        call.resolve(request.text);
        return true;
      }
      case 'director.chat.contextResult':{
        const pending=this.contextReplies.get(request.callId);
        if(!pending||pending.turnId!==request.turnId)throw new PublicError('上下文请求已结束。');
        this.contextReplies.delete(request.callId);
        pending.resolve({text:request.text,images:request.images});
        return true;
      }
      case 'director.chat':{
        if(this.dialogue.has(request.turnId))throw new PublicError('同一轮对话已经开始。');
        const controller=new AbortController();
        this.dialogue.set(request.turnId,controller);
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(150_000)]);
        const photos:string[]=[];
        let imageCount=request.images.length;
        const readContext=async(args:{mode:string;ids:string[];imageScope?:DirectorImageScope}):Promise<ContextReply>=>{
          const imageRequest=args.mode==='images';
          if(imageRequest&&request.settings.autoImages===false)
            return {text:'自动图片读取已关闭，或当前模型的视觉输入能力未验证。没有读取图片。',images:[]};
          signal.throwIfAborted();
          const callId=randomUUID();
          const response=await new Promise<ContextReply>((resolve,reject)=>{
            const dispose=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);this.contextReplies.delete(callId);};
            const cancel=()=>{dispose();reject(new PublicError('上下文读取已结束。'));};
            const timer=setTimeout(cancel,40000);
            signal.addEventListener('abort',cancel,{once:true});
            this.contextReplies.set(callId,{turnId:request.turnId,resolve:reply=>{dispose();resolve(reply);}});
            context!({callId,arguments:args});
          });
          signal.throwIfAborted();
          if(response.images.length&&(!imageRequest||imageCount+response.images.length>directorChatImageLimit))
            throw new PublicError('导演自动附件数量超限。');
          imageCount+=response.images.length;
          const images:string[]=[];
          for(const key of response.images){
            const photo=await this.store.stageInput(key,request.turnId);
            photos.push(photo);
            signal.throwIfAborted();
            images.push(photo);
          }
          return {text:response.text,images};
        };
        try{
          for(const key of request.images){
            signal.throwIfAborted();
            photos.push(await this.store.stageInput(key,request.turnId));
          }
          const model=request.settings.model??undefined;
          const activePersona=request.settings.modelPersonas?.[model??'default']?.trim();
          const overrideBase=request.settings.personaOverridesBase===true;
          const basePrompt=request.settings.systemPrompt?.trim();
          const memoriesBlock=request.memories?.trim()
            ?`【跨对话长期记忆（你与用户过往对话中记住的重要信息，请自然承接，不必机械复述）】\n${request.memories.trim()}`
            :'';
          const mergedSystemPrompt=[
            activePersona
              ?(overrideBase
                ?activePersona
                :[
                  activePersona,
                  basePrompt
                    ?`【兼任映作工作台视觉创作导演】\n在始终保持上述人设身份、称呼方式、性格与说话口吻的前提下，你同时兼任用户的映作（Yingzuo Studio）视觉创作导演，协助处理工作台草稿、样片分析、提示词编写、评片与返工。以下为你的专业工作准则（如与上方人设的身份或语气冲突，一律以上方人设为准）：\n${basePrompt}`
                    :'',
                ].filter(Boolean).join('\n\n'))
              :basePrompt||'',
            memoriesBlock,
          ].filter(Boolean).join('\n\n')||undefined;
          const prompt={effort:request.settings.effort,instructions:request.settings.instructions,systemPrompt:mergedSystemPrompt,personaOverride:Boolean(activePersona&&overrideBase),images:[...photos],delta};
          const alwaysReadWorkbench=request.settings.workbenchContextMode==='always';
          if(isGeminiReasoningModel(model)){
            let inputText=request.text;
            if(request.context&&context&&(alwaysReadWorkbench||needsWorkbenchContext(request.text,prompt.images.length))){
              const inventory=await readContext({mode:'list',ids:[]});
              const summary=inventory.text.trim()?compactWorkbenchInventory(inventory.text):'';
              const extraParts:string[]=[];
              if(summary)extraParts.push(`【当前工作台精简摘要（仅含已勾选参与生成的项目）】\n${summary}`);
              if(alwaysReadWorkbench||WORKBENCH_DRAFT_TRIGGER_RE.test(request.text)){
                try{
                  const parsedInv=JSON.parse(inventory.text) as {资料?:Array<{id?:string;模块?:string;名称?:string}>};
                  const draftIds=(parsedInv.资料??[])
                    .filter(r=>typeof r?.id==='string'&&(r.模块?.includes('草稿')||r.名称?.includes('草稿')||r.名称?.includes('提示词')))
                    .slice(0,2)
                    .map(r=>r.id!);
                  if(draftIds.length){
                    const draftRead=await readContext({mode:'read',ids:draftIds});
                    const draftJson=JSON.parse(draftRead.text) as {资料?:Array<{名称?:string;值?:string}>};
                    const draftTexts=(draftJson.资料??[])
                      .filter(r=>r?.值?.trim())
                      .map(r=>`${r.名称??'当前草稿'}：${r.值!.trim().slice(0,1200)}`);
                    if(draftTexts.length)extraParts.push(`【当前工作台草稿正文】\n${draftTexts.join('\n')}`);
                  }
                }catch{/* Best-effort draft text read */}
              }
              if(request.settings.autoImages!==false&&prompt.images.length<directorChatImageLimit&&needsWorkbenchImages(request.text)){
                const checkedIds=pickCheckedWorkbenchImageIds(inventory.text,directorChatImageLimit-prompt.images.length);
                if(checkedIds.length){
                  try{
                    const imgRes=await readContext({mode:'images',ids:checkedIds,imageScope:'specified'});
                    if(imgRes.images.length){
                      prompt.images.push(...imgRes.images);
                      extraParts.push(`【已实际附带 ${imgRes.images.length} 张已勾选的工作台图片，请直接看图回答】`);
                    }else if(imgRes.text?.trim()){
                      extraParts.push(`【工作台图片读取状态】${imgRes.text.trim().slice(0,160)}`);
                    }
                  }catch{/* Best-effort workbench image attach */}
                }
              }
              if(extraParts.length)inputText=`${request.text}\n\n${extraParts.join('\n\n')}`;
            }
            const toolRunner=request.businessTools===true&&emitTool
              ?(name:string,args:unknown)=>this.askTool(request.turnId,name,args,signal,emitTool)
              :undefined;
            return await this.gemini.consult(inputText,{
              model,
              effort:prompt.effort,
              instructions:prompt.instructions,
              systemPrompt:prompt.systemPrompt,
              images:prompt.images,
              signal,
              delta,
              promptTransfer:request.promptTransfer,
              tool:toolRunner,
            });
          }
          const ask=(text:string,business:boolean)=>consultText(text,this.preferred,signal,undefined,model,undefined,
            {...prompt,promptTransfer:request.promptTransfer,
             ...(business&&request.businessTools===true&&emitTool?{tool:(name:string,args:unknown)=>this.askTool(request.turnId,name,args,signal,emitTool)}:{})});
          if(!request.context||!context||(!alwaysReadWorkbench&&request.promptTransfer!==true&&!needsWorkbenchContext(request.text,prompt.images.length)))
            return await ask(request.text,true);
          const inventory=await readContext({mode:'list',ids:[]});
          const plan=await consultText(request.text+'\n工作台可读目录 '+inventory.text,this.preferred,signal,undefined,model,undefined,
            {...prompt,images:[],contextPlan:true,delta:()=>{}});
          const choice=readContextPlan(plan.text);
          const results:ContextReply[]=[];
          if(choice.read.length)results.push(await readContext({mode:'read',ids:choice.read}));
          if(choice.changes)results.push(await readContext({mode:'changes',ids:[]}));
          if(choice.images.length&&choice.imageScope!=='none'&&request.settings.autoImages!==false)
            results.push(await readContext({mode:'images',ids:choice.images,imageScope:choice.imageScope}));
          const business=choice.business||request.promptTransfer===true;
          if(!results.length&&!prompt.images.length&&!business&&choice.answer.trim()){
            delta(choice.answer);
            return planResult(choice.answer,plan.usage);
          }
          prompt.images.push(...results.flatMap(result=>result.images));
          const details=results.map(result=>JSON.parse(result.text));
          if(choice.images.length&&request.settings.autoImages===false)details.push({状态:'自动图片发送已关闭，未发送工作台图片'});
          let original:{近期对话?:unknown[];当前消息?:string};
          try{original=JSON.parse(request.text);}catch{original={当前消息:request.text};}
          // Use the existing bound on the final message. Selected evidence has priority over the older transcript.
          while(JSON.stringify({...original,工作台读取结果:details}).length>31000&&original.近期对话?.length)
            original.近期对话.shift();
          const compose=()=>JSON.stringify({...original,附图数量:prompt.images.length,工作台读取结果:details});
          while(compose().length>31000){
            const largest=details.flatMap(node=>['资料','变更'].flatMap(key=>Array.isArray(node?.[key])&&node[key].length>1?
              [{node,key,size:JSON.stringify(node[key]).length}]:[])).sort((a,b)=>b.size-a.size)[0];
            if(!largest)break;
            largest.node[largest.key].pop();
            largest.node.未显示=(largest.node.未显示??0)+1;
          }
          const answer=await ask(compose(),business);
          return {...answer,usage:sumUsage(plan.usage,answer.usage)};
        }finally{
          await Promise.allSettled(photos.map(photo=>unlink(photo)));
          controller.abort();
          this.dialogue.delete(request.turnId);
        }
      }
      case 'director.chat.stop':{
        const running=this.dialogue.get(request.turnId);
        running?.abort();
        return !!running;
      }
      case 'director.probe':case 'director.ask':case 'director.advice':case 'codex.consult':{
        if(request.op==='director.ask'&&isGeminiReasoningModel(request.model)){
          return this.gemini.consult(request.text,{model:request.model,effort:'low'});
        }
        if(this.consultation)throw new PublicError('已有文字咨询在处理，请等答复后再发。');
        this.consultation=new AbortController();
        try{
          const result=await consultText(request.op==='director.probe'?null:request.text,this.preferred,
            AbortSignal.any([this.consultation.signal,AbortSignal.timeout(110_000)]),undefined,
            request.op==='codex.consult'?undefined:request.model,request.op==='director.advice'?request.workflow:undefined);
          if(request.op==='director.advice'){
            let advice:unknown;
            try{advice=JSON.parse(result.text);}catch{/* Rejected below; never retry as free text. */}
            return {advice:advice&&matchesDirectorSchema(advice,directorProfessionalContract.roleOutputSchema)?advice:null};
          }
          return request.op==='director.probe'?{model:request.model,isolatedText:true}:result;
        }
        finally{this.consultation=undefined;}
      }
      case 'gemini.status':return this.gemini.status();
      case 'gemini.visionName':{
        const staged=await this.store.stageInput(request.key,`vision-${randomUUID()}`);
        try{return await this.gemini.visionName(staged,request.model);}
        finally{await unlink(staged).catch(()=>{});}
      }
      case 'evolink.status':if(!this.evoCli)throw new PublicError('EvoLink 尚未配置');return this.evoCli.status();
      case 'evolink.submit':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.submit({jobId:request.jobId,kind:request.kind,prompt:request.prompt,images:request.images,ratio:request.ratio,options:request.options});
      case 'evolink.query':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.query(request.jobId,request.recover);
      case 'evolink.cancel':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.cancel(request.jobId);
      case 'status':return this.status();
      case 'diagnostics':return {...await this.status(),jobs:this.jobs.counts(),limits:{imageBytes:20*1024*1024,chunkBytes:192*1024,maxImages:MAX_IMAGES,generateMaxImages:MAX_IMAGES,generateConcurrency:'unlimited',reverseConcurrency:'unlimited'},transport:'chrome-native-messaging',adapter:'codex-app-server',credentials:'由 Codex 管理；连接器不读取认证文件',logs:'仅任务状态与已验证能力；不保存原始事件、环境变量或凭证'};
      case 'upload':return this.store.upload(request);
      case 'download':return this.store.download(request.key,request.offset,request.length);
      case 'submit':return this.jobs.submit({jobId:request.jobId,kind:request.kind,prompt:request.prompt,images:request.images,ratio:request.ratio});
      case 'query':return this.jobs.query(request.jobId);
      case 'cancel':return this.jobs.cancel(request.jobId);
    }
  }
}
