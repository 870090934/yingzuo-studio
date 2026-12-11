import {defaultDirectorChatPrompt,directorChatImageLimit,directorChatResponseLimit,directorPromptTransferIntent,readDirectorChatSettings,
 type DirectorChatBinding,type DirectorChatBudget,type DirectorChatRead,type DirectorChatRequest,
 type DirectorChatSettings,type DirectorChatStart,type DirectorChatTarget,type DirectorContextCall,
 type DirectorContextReport,type DirectorContextSnapshot,type DirectorImageScope,type DirectorToolCall,type DirectorToolActivity} from '../shared/director-chat';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {DirectorMessage} from '../shared/director-workspace';
import type {Preferences,WorkbenchDraft} from '../shared/types';
import {safeProviderText} from '../../native/types';
import {beginDirectorChat,finishDirectorChat,finishDirectorImagePlacement,readDirectorChatRecord} from './director-workspace';
import {quickRecipeKinds,quickRecipeLabels} from '../shared/quick-recipes';
import {chatBindingKey,directorChatAsset,publicChatReference,readDirectorChatContext,readDirectorChatDetail} from './director-chat-context';
import {readDirectorConfigView,saveDirectorChatSettings} from './director-config';
import {formatAgentMemories} from '../shared/director-config';
import {distillConversationMemory} from './director-memory';
import {captureDirectorContext,compareDirectorContext} from './director-context-state';
import {readAssetImage} from './asset-access';
import type {NativeClient} from './native';
import type {Store} from './store';
import type {DirectorBusiness,PromptTransfer} from './director-business';
import {draftSignature} from '../shared/draft-comparison';
import type {DirectorImages} from './director-images';
import {directorImageIntent,directorReferenceIntent} from '../shared/director-image';

const tokenBytes=new TextEncoder();
const messageLimit=12_000;
const workingLimit=4;
type Target=Pick<DirectorChatTarget,'projectId'|'conversationId'>;
type Turn={
 target:Target;id:string;text:string;budget:DirectorChatBudget;stopping:boolean;submitted:boolean;context:DirectorContextReport;tools:DirectorToolActivity[];result?:DirectorMessage;
 promptTransfer?:PromptTransfer&{called?:boolean;receipt?:string;error?:string};
};
type ModelAnswer={text:string;usage?:DirectorChatBudget['providerUsage']};
type BusinessRpc=(message:Record<string,unknown>)=>Promise<any>;
const plainGreeting=/^(?:你们?好(?:呀|啊|哦)?|您好|嗨|哈喽|在吗|早上好|晚上好|谢谢(?:你|啦)?|感谢|hello|hi|hey|thanks|thank you)[\s!！?？.。~～，,]*$/i;

function boundedId(value:unknown):string {
 if(typeof value!=='string'||!/^[-\w.]{1,120}$/.test(value))throw Error('导演对话对象无效');
 return value;
}
function bindings(value:unknown,max:number):DirectorChatBinding[]{
 if(!Array.isArray(value)||value.length>max)throw Error('引用或图片数量超出本轮限制');
 const seen=new Set<string>();
 return value.map(item=>{
  if(!item||Array.isArray(item)||typeof item!=='object')throw Error('对话引用无效');
  const binding={kind:boundedId(item.kind),id:boundedId(item.id),revision:boundedId(item.revision)};
  const key=chatBindingKey(binding);
  if(seen.has(key))throw Error('本轮包含重复引用');
  seen.add(key);
  return binding;
 });
}
function question(value:unknown,hasImage:boolean){
 if(typeof value!=='string'||value.length>messageLimit)throw Error('请输入不超过 12,000 字的消息');
 const text=value.trim();
 if(!text&&!hasImage)throw Error('请输入创作消息或添加图片');
 return text||'请分析本轮附带的参考图片。';
}

type ContextPart={name:string;description:string;detail?:string};
export function buildDirectorChatInput(settings:DirectorChatSettings,current:string,
 history:readonly DirectorMessage[],context:readonly ContextPart[],explicit:readonly ContextPart[],imageCount:number){
 const sentContext:ContextPart[]=[],prior:{role:DirectorMessage['role'];text:string}[]=[];
 const serialize=()=>!prior.length&&!sentContext.length&&!explicit.length&&!imageCount?current:
  JSON.stringify({...(prior.length?{近期对话:prior}:{}),...(sentContext.length?{相关工作台资料:sentContext}:{}),
   ...(explicit.length?{用户指定引用:explicit}:{}),当前消息:current,...(imageCount?{附图数量:imageCount}:{})});
 // UTF-8 byte estimate is deliberately conservative for text. Image allowance is provisional.
 const activePersona=settings.modelPersonas?.[settings.model??'default']??'';
 const measure=()=>tokenBytes.encode(serialize()+defaultDirectorChatPrompt+settings.instructions+(settings.systemPrompt??'')+activePersona).length+192+imageCount*1024;
 if(measure()>settings.budget)throw Error('当前消息、引用或图片超过本轮 Token 预算，请缩短正文、减少引用或提高预算');
 const contextCeiling=measure()+Math.floor((settings.budget-measure())*.4);
 for(const item of context){
  sentContext.push(item);
  if(measure()>contextCeiling)sentContext.pop();
  if(sentContext.length>=24)break;
 }
 const eligible=history.filter(message=>message.role==='user'||!message.outcome||message.outcome==='completed');
 for(const message of [...eligible].reverse()){
  prior.unshift({role:message.role,text:message.text});
  if(measure()>settings.budget){prior.shift();break;}
  if(prior.length>=32)break;
 }
 return {text:serialize(),budget:{estimatedInput:measure(),limit:settings.budget,includedMessages:prior.length,
  omittedMessages:eligible.length-prior.length,imageCount} satisfies DirectorChatBudget};
}

export function createDirectorChat(db:Store,readLocal:()=>Promise<{draft?:WorkbenchDraft;prefs?:Preferences}>,
 native:Pick<NativeClient,'request'|'upload'>,business?:DirectorBusiness,media?:DirectorImages){
 const worker=crypto.randomUUID(),turns=new Map<string,Turn>(),distilledCounts=new Map<string,number>();
 async function settings(){
  return (await readDirectorConfigView(db)).config.settings;
 }
 const activity=(turn:Turn):NonNullable<DirectorChatRead['active']>=>({id:turn.id,text:turn.text,budget:turn.budget,
  stopping:turn.stopping,context:turn.context,tools:turn.tools});
 async function read(target:Target):Promise<DirectorChatRead>{
  let record=await readDirectorChatRecord(db,target);
  if(record.turn?.worker!==undefined&&record.turn.worker!==worker){
   const original=record.turn;
   const imageJobId=await media?.jobId(original.id);
   await finishDirectorChat(db,target,original.id,imageJobId?
    {id:original.id,role:'assistant',text:'聊天出图',imageJobId,outcome:'completed'}:
    {id:original.id,role:'assistant',text:'',outcome:'interrupted',
     error:'连接器或工作台已重新启动。原请求未自动重发。',budget:original.budget});
   record=await readDirectorChatRecord(db,target);
  }
  const turn=record.turn&&turns.get(record.turn.id);
  if(turn?.result){
   await finishDirectorChat(db,target,turn.id,turn.result);
   turns.delete(turn.id);
   record=await readDirectorChatRecord(db,target);
  }
  const imageJobs=media&&record.messages.some(row=>row.imageJobId)?await media.readJobs(record.messages):undefined;
  return {conversation:record.conversation,messages:record.messages,imageJobs,...(business?{actions:await business.list(target)}:{}),
   ...(turn&&!turn.result?{active:activity(turn)}:{})};
 }
 async function uploadPicture(ref:DirectorChatBinding){
  const valid=async()=>{
   const asset=await db.get('assets',ref.id);
   if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||String(asset.createdAt)!==ref.revision)
    throw Error('参考图片的版本或发送权限已变化，请重新选择');
  };
  await valid();
  const asset=await db.asset(ref.id);
  if(!asset?.blob?.size)throw Error('找不到选中的参考图片');
  const key=await native.upload(asset.blob);
  await valid();
  return key;
 }
 async function dispatch(turn:Turn,text:string,options:DirectorChatSettings,images:DirectorChatBinding[],
  snapshot:DirectorContextSnapshot|undefined,readContext?: (call:DirectorContextCall)=>Promise<void>,rpc?:BusinessRpc){
  let result:DirectorMessage;
  let toolBudget=Math.min(14000,Math.max(0,options.budget-turn.budget.estimatedInput));
  const toolCall=!business||!rpc?undefined:async(call:DirectorToolCall)=>{
   const check=()=>{
    if(turn.stopping||turn.result||turns.get(turn.id)!==turn)throw Error('本轮对话已结束');
   };
   if(turn.stopping||turn.tools.length>=10||turn.tools.some(item=>item.id===call.callId))return;
   const entry:DirectorToolActivity={id:call.callId,label:call.tool,status:'running'};
   turn.tools.push(entry);
   const transfer=call.tool==='prompt_change'?turn.promptTransfer:undefined;
   const alreadyCalled=!!transfer?.called;
   if(transfer)transfer.called=true;
   let text:string;
   try{
    if(alreadyCalled)throw Error('这轮已处理过提示词写入，请核对回执');
    if(toolBudget<=0&&!transfer)throw Error('已达到本轮工作台资料预算');
    const current=await settings();
    const allowWorkbench=options.includeWorkbench&&current.includeWorkbench;
    const value=await business.invoke(call.tool,call.args,{scope:turn.target,turnId:turn.id,allowWorkbench,
     autoSavePlans:!turn.promptTransfer&&options.autoSavePlans&&current.autoSavePlans,promptTransfer:transfer,rpc,check});
    if(transfer){
     const write=value as {state?:string;title?:string;blocked?:string}|undefined;
     if(write?.state!=='recorded'||!write.title)throw Error(write?.blocked??'工作台未返回提示词写入回执，请核对操作记录');
     transfer.receipt=write.title;
    }
    text=JSON.stringify(value??null);
    if(!transfer&&tokenBytes.encode(text).length>toolBudget)throw Error('结果超过本轮资料预算，请缩小查询范围');
    entry.status='completed';
   }catch(error){
    entry.status='failed';
    const message=safeProviderText(error instanceof Error?error.message:'业务读取失败');
    if(transfer&&!alreadyCalled)transfer.error=message;
    text=JSON.stringify({error:message});
   }
   toolBudget-=tokenBytes.encode(text).length;
   if(!turn.stopping)await native.request('director.chat.toolResult',{turnId:turn.id,callId:call.callId,text},5000).catch(()=>undefined);
  };
  try{
   const photoKeys:string[]=[];
   for(const photo of images){
    if(turn.stopping)break;
    photoKeys.push(await uploadPicture(photo));
   }
   if(turn.stopping)result={id:turn.id,role:'assistant',text:turn.text,outcome:'stopped',budget:turn.budget};
   else{
    for(const ref of images){
     const asset=await db.get('assets',ref.id);
     if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||String(asset.createdAt)!==ref.revision)
      throw Error('参考图片的版本或发送权限已变化，请重新选择');
    }
    if(turn.stopping)throw Error('本轮对话已停止');
    const latestConfig=(await readDirectorConfigView(db)).config;
    const memoriesText=formatAgentMemories(latestConfig.memories,options.model);
    turn.submitted=true;
    const answer=await native.request<ModelAnswer>('director.chat',{turnId:turn.id,text,settings:options,images:photoKeys,
     ...(memoriesText?{memories:memoriesText}:{}),
     ...(readContext?{context:true}:{}),...(toolCall?{businessTools:true}:{}),...(turn.promptTransfer?{promptTransfer:true}:{})},160000,delta=>{
     if(!turn.promptTransfer&&!turn.stopping&&turn.text.length+delta.length<=directorChatResponseLimit)turn.text+=delta;
    },toolCall?call=>{void toolCall(call);}:undefined,readContext?call=>{void readContext(call).catch(()=>{/* Native request owns the timeout. */});}:undefined);
    if(turn.promptTransfer&&!turn.promptTransfer.receipt&&!turn.stopping)
     throw Error(turn.promptTransfer.error??'本轮没有收到导演的写入回执，请重试明确的提示词写入指令');
    const reply=turn.promptTransfer?.receipt?'已'+turn.promptTransfer.receipt+'。':answer?.text;
    if(typeof reply!=='string'||!reply.trim()||reply.length>directorChatResponseLimit)throw Error('模型未返回可用的回复');
    result={id:turn.id,role:'assistant',model:options.model??'default',text:turn.stopping?turn.text:reply,
     outcome:turn.stopping?'stopped':'completed',...(snapshot&&!turn.stopping?{workbench:snapshot}:{}),context:turn.context,...(turn.tools.length?{tools:turn.tools}:{}),budget:{...turn.budget,...(answer.usage?{providerUsage:answer.usage}:{})}};
   }
  }catch(error){
   const receipt=turn.promptTransfer?.receipt;
   result={id:turn.id,role:'assistant',text:receipt?'已'+receipt+'。':turn.text,
    outcome:receipt?'completed':turn.stopping?'stopped':'failed',budget:turn.budget,
    ...(turn.tools.length?{tools:turn.tools}:{}),
    ...(!receipt&&!turn.stopping?{error:safeProviderText(error instanceof Error?error.message:'无法完成本轮对话')}:{} )};
  }
  turn.result=result;
  await finishDirectorChat(db,turn.target,turn.id,result);
  turns.delete(turn.id);
  if(result.outcome==='completed'&&options.autoMemory!==false){
   void readDirectorChatRecord(db,turn.target).then(rec=>{
    const total=rec.messages.filter(m=>m.role==='user'||!m.outcome||m.outcome==='completed').length;
    const prev=distilledCounts.get(turn.target.conversationId)??0;
    if(total>=4&&total-prev>=4){
     distilledCounts.set(turn.target.conversationId,total);
     return distillConversationMemory(db,native,turn.target,{force:false});
    }
   }).catch(()=>{/* Best-effort background memory distillation never interrupts chat */});
  }
 }
 async function start(request:DirectorChatStart,rpc?:BusinessRpc){
  if(typeof request.operationId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(request.operationId))
   throw Error('本轮发送编号无效');
  if(turns.size>=workingLimit&&!turns.has(request.operationId))throw Error('已有多轮对话在处理，请先结束其中一轮');
  if(request.op!=='send'&&!request.target)throw Error('请先打开要修改的对话');
  const selected=bindings(request.references,12),images=bindings(request.images,directorChatImageLimit);
  if(images.some(item=>item.kind!=='asset'))throw Error('只有可发送的图片资产可以作为附件');
  const record=request.target?await read(request.target):undefined;
  if(record&&record.conversation.revision!==request.target!.expectedRevision)throw Error('会话已更新，请重新选择消息');
  const messages=record?.messages??[];
  let previous:DirectorMessage|undefined,history=messages;
  if(request.op!=='send'){
   const index=messages.findIndex(item=>item.id===request.messageId);
   previous=messages[index];
   if(!previous||previous.role!=='user')throw Error('找不到要修改的原消息');
   history=messages.slice(0,index);
  }
  const text=question(request.op==='regenerate'?previous!.text:request.text,images.length>0);
  const config=(await readDirectorConfigView(db)).config,options=config.settings;
  const hasBindings=!!(selected.length||images.length);
  const transferMode=directorPromptTransferIntent(text);
  const imageIntent=media&&!transferMode?directorImageIntent(text):undefined;
  const placementIntent=media&&!transferMode?directorReferenceIntent(text):undefined;
  if(images.length&&!(placementIntent?.place&&request.op==='send')&&request.sendImages!==true)
   throw Error('请勾选同意在本轮发送已选图片');
  if(request.op!=='send'&&(placementIntent||transferMode))throw Error('请在新消息中下达工作台写入指令');
  if(transferMode&&(!business||!rpc||!options.includeWorkbench||config.deniedTools.includes('prompt_change')))
   throw Error('当前未启用导演写入创作提示词的权限');
  if(imageIntent&&config.deniedTools.includes('prepare_task'))throw Error('导演配置已停用图像任务执行');
  if(placementIntent&&config.deniedTools.includes('add_reference'))throw Error('导演配置已停用参考图修改');
  const localCommand=!!(imageIntent||placementIntent);
  const skipContext=!!business&&!hasBindings&&plainGreeting.test(text);
  const local=!localCommand&&!skipContext&&(options.includeWorkbench||hasBindings)?await readLocal():{};
  const view=request.view;
  if(view&&(typeof view!=='object'||Object.keys(view).some(key=>!['assetId','planId','shotIds'].includes(key))||
   view.assetId!==undefined&&boundedId(view.assetId)!==view.assetId||view.planId!==undefined&&boundedId(view.planId)!==view.planId||
   view.shotIds!==undefined&&(!Array.isArray(view.shotIds)||view.shotIds.length>100||view.shotIds.some(id=>boundedId(id)!==id))))
   throw Error('导演对话的工作台范围无效');
  const context=!skipContext&&(hasBindings||!localCommand&&options.includeWorkbench)?
   await readDirectorChatContext(db,local,undefined,{view:localCommand?undefined:view,selectedOnly:true,references:[...selected,...images]}):undefined;
  const exact=(ref:DirectorChatBinding)=>{
   const row=context?.directory.get(chatBindingKey(ref));
   if(!row||ref.revision!==row.revision)throw Error('引用对象已变化，请重新选择');
   return row;
  };
  const mentioned=selected.map(exact),pictures=images.map(exact);
  if(pictures.some(item=>!item.canAttach))throw Error('这张图片无权发送给模型');
  if(media&&localCommand){
   if(imageIntent&&request.op==='regenerate'){
    const position=messages.findIndex(item=>item.id===request.messageId);
    const prior=messages[position+1]?.imageJobId;
    const job=prior?record?.imageJobs?.[prior]:undefined;
    if(job&&['queued','loading','generating','interrupted'].includes(job.status))throw Error('请先核对原出图任务，避免重复提交');
   }
   const user:DirectorMessage={id:request.operationId+'-user',role:'user',text,images:pictures.map(publicChatReference),
    references:mentioned.map(publicChatReference)};
   const {receipt,reused}=await beginDirectorChat(db,request,{id:request.operationId,worker,
    budget:{estimatedInput:0,limit:options.budget,includedMessages:0,omittedMessages:0,imageCount:pictures.length}},user,history);
   const target={projectId:receipt.projectId,conversationId:receipt.entityId!};
   if(!reused){
    const reply:DirectorMessage={id:request.operationId,role:'assistant',text:'',outcome:'completed'};
    try{
     if(imageIntent){
      reply.imageJobId=await media.enqueue(request.operationId,text,imageIntent.ratio,pictures.map(publicChatReference));
      reply.text='聊天出图';
     }else if(placementIntent){
      if(!options.includeWorkbench)throw Error('工作台感知已关闭，请开启后再用对话修改参考图');
      if(placementIntent.place){
       const owned=await media.readJobs(messages);
       const historical=messages.flatMap(item=>item.images??[]);
       const cited=[...mentioned,...pictures].filter(item=>item.kind==='asset'&&item.canAttach);
       const candidates=[...new Set([...Object.values(owned).flatMap(row=>row.assetId?[row.assetId]:[]),...historical.map(item=>item.id)])];
       const choices=[...new Set([...cited.map(item=>item.id),...(request.mediaAssetId!==undefined?[boundedId(request.mediaAssetId)]:[])])];
       if(choices.length>1)throw Error('本轮指定了多张图片，请只点选、引用或附上一张');
       if(choices[0]&&!candidates.includes(choices[0])&&!cited.some(item=>item.id===choices[0]))
        throw Error('请点选本对话中的图片，或引用工作台中的图片');
       const id=choices[0]??(candidates.length===1?candidates[0]:undefined);
       if(!id)throw Error(candidates.length?'会话里有多张图片，请点选或引用要使用的那张':'请点选、引用或附上要采用的图片');
       const binding=[...cited,...historical].find(item=>item.id===id);
       if(binding&&String((await db.get('assets',id))?.createdAt)!==binding.revision)
        throw Error('图片版本已变化，请重新选择');
       const result=await media.place(id,placementIntent.target,placementIntent.save);
       reply.text=result.text;
       reply.imagePlacement=result.placement;
      }else reply.text=(await media.saveCurrent(placementIntent.target))+'。';
     }
    }catch(error){reply.outcome='failed';reply.error=safeProviderText(error instanceof Error?error.message:'操作失败');}
    await finishDirectorChat(db,target,request.operationId,reply);
   }
   return read(target);
  }
  const snapshot=options.includeWorkbench&&context?await captureDirectorContext({db,local,context,view:request.view}):undefined;
  const prior=[...history].reverse().find(item=>item.role==='assistant'&&item.outcome==='completed'&&item.workbench)?.workbench;
  const inContext=options.includeWorkbench&&!business&&context?context.adopted.filter(item=>item.canAttach!==false&&
   !selected.some(ref=>chatBindingKey(ref)===chatBindingKey(item))).map(item=>({name:item.name,description:item.description})):[];
  const explicit=await Promise.all(mentioned.map(async item=>{
   if(item.kind==='asset'&&item.canAttach===false)throw Error('此素材未获模型发送权限');
   const detail=await readDirectorChatDetail(db,item);
   return {name:item.name,description:item.description,...(detail?{detail:detail.slice(0,6000)}:{})};
  }));
  pictures.forEach((item,index)=>explicit.push({name:item.name,description:'附件 '+(index+1)+' · '+item.description}));
  const prepared=buildDirectorChatInput(options,text,history,inContext,explicit,images.length);
  const user={id:request.operationId+'-user',role:'user' as const,text,
   ...(mentioned.length?{references:mentioned.map(publicChatReference)}:{}),
   ...(pictures.length?{images:pictures.map(publicChatReference)}:{})};
  const {receipt,reused}=await beginDirectorChat(db,request,{id:request.operationId,worker,budget:prepared.budget},user,history);
  const target={projectId:receipt.projectId,conversationId:receipt.entityId!};
  if(!reused){
   const turn:Turn={target,id:request.operationId,text:'',budget:prepared.budget,stopping:false,submitted:false,
    ...(transferMode?{promptTransfer:{mode:transferMode,draft:draftSignature(local.draft),characterId:local.prefs?.quick?.characterId??''}}:{}),
    tools:[],context:{version:snapshot?.version,modules:[],images:pictures.map(publicChatReference),autoImages:options.includeWorkbench&&options.autoImages!==false}};
   turns.set(turn.id,turn);
   const candidates=new Map((context?.adopted??[]).filter(row=>row.kind==='asset'&&row.canAttach&&row.roles?.length)
    .map(row=>[chatBindingKey(row),row]));
   for(const row of mentioned)if(row.kind==='asset'&&row.canAttach&&!candidates.has(chatBindingKey(row)))candidates.set(chatBindingKey(row),row);
   const sent=new Set(images.map(chatBindingKey)),pending=new Set<string>();
   const readContext=snapshot?async(call:DirectorContextCall)=>{
    const reply=async(value:unknown,keys:string[]=[])=>
     native.request<boolean>('director.chat.contextResult',{turnId:turn.id,callId:call.callId,text:JSON.stringify(value),images:keys});
    const args=call.arguments as {mode?:unknown;ids?:unknown;imageScope?:DirectorImageScope}|null;
    if(turn.stopping||!(await settings()).includeWorkbench)
     return void await reply({状态:'工作台自动感知已关闭，或本轮已停止'});
    if(!args||Object.keys(args).some(key=>key!=='mode'&&key!=='ids'&&key!=='imageScope')||
       !Array.isArray(args.ids)||args.ids.length>80||args.ids.some(id=>typeof id!=='string'||id.length>250))
     return void await reply({状态:'工作台读取参数无效'});
    const ids=new Set<string>(args.ids);
    switch(args.mode){
     case 'list': {
      const modules=[...new Set(snapshot.rows.map(row=>row.module))];
      const describe=snapshot.rows.map(({id,module,name})=>({id,模块:module,名称:name}));
      const photos=[...candidates]
       .filter(([id,row])=>row.selected===true||selected.some(ref=>chatBindingKey(ref)===id))
       .map(([id,row])=>({id,名称:row.name,用途:row.roles??['用户明确引用'],生成勾选:row.selected,当前查看:row.focused,已附图:sent.has(id)}));
      return void await reply({当前状态:snapshot.version,可按模块或对象读取:modules,
       ...(business?{快速配置:{类别:quickRecipeKinds.map(kind=>quickRecipeLabels[kind]),目录:'含未采用配方。按名称和版本使用业务工具 quick_recipe，再使用 read_object 读正文。'}}:{}),
       自动图片读取:turn.context.autoImages,资料:describe.slice(0,65),图片:photos.slice(0,50),
       ...(describe.length>65?{提示:'可按模块读取其余字段'}:{})});
     }
     case 'read': {
      const rows=snapshot.rows.filter(row=>ids.has(row.id)||ids.has(row.module));
      const payload=rows.map(({id,module,name,revision,value})=>({id,模块:module,名称:name,版本:revision,
       值:value.length>12000?value.slice(0,12000)+'…（此字段较长，已截断）':value}));
      const included:typeof payload=[];
      for(const row of payload)if(JSON.stringify([...included,row]).length<=20000)included.push(row);
      if(await reply({当前状态:snapshot.version,资料:included,未显示:rows.length-included.length}))
       turn.context.modules=[...new Set([...turn.context.modules,...included.map(row=>row.模块)])];
      return;
     }
     case 'changes':{
      const comparison=compareDirectorContext(snapshot,prior);
      const changed=comparison.变更?.filter(row=>!ids.size||ids.has(row.id)||ids.has(row.模块!));
      const included:NonNullable<typeof changed>=[];
      for(const row of changed??[])if(JSON.stringify([...included,row]).length<=20000)included.push(row);
      if(await reply({...comparison,变更:changed?included:null,...(changed?{未显示:changed.length-included.length}:{})}))
       turn.context.modules=[...new Set([...turn.context.modules,...included.flatMap(row=>row.模块?[row.模块]:[])])];
      return;
     }
     case 'images':{
      if(options.autoImages===false||(await settings()).autoImages===false)
       return void await reply({状态:'自动图片发送已关闭，未发送'});
      const requested=[...ids].filter(id=>!sent.has(id)&&!pending.has(id));
      if(!requested.length||sent.size+pending.size+requested.length>directorChatImageLimit)
       return void await reply({状态:'请选择本轮相关图片，图片数量超出本轮上限'});
      const rows=requested.flatMap(id=>{
       const row=candidates.get(id);
       if(!row)return [];
       const explicitlyMentioned=selected.some(ref=>chatBindingKey(ref)===id);
       if(row.selected!==true&&!explicitlyMentioned)return [];
       const roles=row.roles??[],personOnly=roles.length>0&&roles.every(role=>role.startsWith('人物参考 · '));
       switch(args.imageScope){
        case 'primary':return roles.includes('主样片')?[row]:[];
        case 'references':return row.selected&&roles.length&&!personOnly&&roles.some(role=>!role.startsWith('人物参考 · ')&&role!=='当前查看')?[row]:[];
        case 'subject':return roles.some(role=>role.startsWith('人物参考 · '))?[row]:[];
        case 'focused':return row.focused?[row]:[];
        case 'specified':return [row];
        default:return [];
       }
      });
      if(!rows.length)return void await reply({状态:'本轮所选图片与请求用途不符，或无权发送'});
      for(const id of requested)pending.add(id);
      try{
       const verifyAllowed=async()=>{
        const current=await readDirectorChatContext(db,await readLocal(),undefined,{view,selectedOnly:true,references:[...selected,...images]});
        return !rows.some(row=>{
         const key=chatBindingKey(row!);
         const explicitlyMentioned=selected.some(ref=>chatBindingKey(ref)===key);
         const entry=current.directory.get(key);
         return !entry?.canAttach||(entry.selected!==true&&!explicitlyMentioned)||entry.revision!==row!.revision||
          entry.selected!==row!.selected||JSON.stringify(entry.roles)!==JSON.stringify(row!.roles);
        });
       };
       if(!(await verifyAllowed()))return void await reply({状态:'图片对象、勾选状态或发送权已变化，本次未发送'});
       const keys=await Promise.all(rows.map(row=>uploadPicture(row!)));
       const saved=await settings();
       if(turn.stopping||!saved.includeWorkbench||saved.autoImages===false)
        return void await reply({状态:'自动图片发送已关闭，未发送'});
       if(!(await verifyAllowed()))return void await reply({状态:'图片对象、勾选状态或发送权已变化，本次未发送'});
       if(await reply({图片:rows.map(row=>({名称:row!.name,用途:row!.roles,生成勾选:row!.selected,当前查看:row!.focused}))},keys)){
        rows.forEach(row=>sent.add(chatBindingKey(row!)));
        turn.context.images.push(...rows.map(row=>publicChatReference(row!)));
        turn.budget={...turn.budget,imageCount:sent.size};
       }
      }catch{return void await reply({状态:'当前图片不可读取，未发送'});}
      finally{for(const id of requested)pending.delete(id);}
      return;
     }
     default:return void await reply({状态:'此只读能力不存在'});
    }
   }:undefined;
   void dispatch(turn,prepared.text,options,images,snapshot,readContext,skipContext?undefined:rpc).catch(()=>{/* The next read retries only saving the final record. */});
  }
  return read(target);
 }
 return async(request:DirectorChatRequest,rpc?:BusinessRpc)=>{
  if(!request||typeof request!=='object')throw Error('导演对话操作无效');
  switch(request.op){
   case 'context':{
    if(request.query!==undefined&&(typeof request.query!=='string'||request.query.length>120))throw Error('引用搜索过长');
    const context=await readDirectorChatContext(db,await readLocal(),request.query);
    return {current:context.adopted.map(publicChatReference),matches:context.matches.map(publicChatReference)};
   }
   case 'asset':{
    const id=boundedId(request.id),asset=await db.get('assets',id);
    if(!asset||asset.deletedAt!==undefined)throw Error('附件已不可用');
    return {...await readAssetImage(db,id,'thumbnail'),reference:directorChatAsset(asset)};
   }
   case 'settings':return settings();
   case 'save-settings':{
    const value=readDirectorChatSettings(request.settings);
    return saveDirectorChatSettings(db,{...value,autoImages:request.settings.autoImages});
   }
   case 'distill-memory':{
    return distillConversationMemory(db,native,{projectId:request.projectId,conversationId:boundedId(request.conversationId)},{force:true});
   }
   case 'image-replace':{
    if(!media)throw Error('聊天出图功能尚未启用');
    if((await readDirectorConfigView(db)).config.deniedTools.includes('add_reference'))throw Error('导演配置已停用参考图修改');
    const message=(await readDirectorChatRecord(db,request)).messages.find(row=>row.id===boundedId(request.messageId)&&row.role==='assistant');
    const action=message?.imagePlacement;
    if(!action)throw Error('替换已处理或不存在，请刷新会话');
    const result=await media.place(action.assetId,action.target,action.save,action.currentId);
    await finishDirectorImagePlacement(db,request,message!.id,action,result.text);
    return read(request);
   }
   case 'image-control':{
    if(!media)throw Error('聊天出图功能尚未启用');
    await media.control((await readDirectorChatRecord(db,request)).messages,boundedId(request.messageId),request.operation);
    return read(request);
   }
   case 'read':return read(request);
   case 'poll':{
    const turn=turns.get(boundedId(request.turnId));
    return turn&&!turn.result&&turn.target.projectId===request.projectId&&turn.target.conversationId===request.conversationId?activity(turn):null;
   }
   case 'send':case 'edit':case 'regenerate':return start(request,rpc);
   case 'approve-action':case 'undo-action':{
    if(!business)throw Error('导演业务能力尚未启用');
    await readDirectorChatRecord(db,request);
    await business.confirm(request,request.actionId,request.op==='approve-action'?request.selection:[],
     request.op==='approve-action'?request.maxCost:undefined,request.op==='undo-action');
    return read(request);
   }
   case 'list-tasks':case 'task-control':{
    if(!business||!rpc)throw Error('导演业务能力尚未启用');
    await readDirectorChatRecord(db,request);
    return business.tasks(request,request.actionId,rpc,request.op==='task-control'?{id:request.taskId,operation:request.operation}:undefined);
   }
   case 'stop':{
    const record=await readDirectorChatRecord(db,request);
    const active=record.turn?.id===request.turnId&&turns.get(request.turnId);
    if(active&&!active.stopping){
     active.stopping=true;
     if(active.submitted)await native.request('director.chat.stop',{turnId:active.id},5000);
    }
    return read(request);
   }
   default:throw Error('导演对话操作未注册');
  }
 };
}
