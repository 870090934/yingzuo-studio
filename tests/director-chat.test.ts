import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {Store} from '../src/background/store';
import {captureDirectorContext,compareDirectorContext} from '../src/background/director-context-state';
import {readDirectorChatContext} from '../src/background/director-chat-context';
import {compileOwner} from '../src/background/look-owners';
import {blank} from '../src/shared/configurator';
import {workspaceParameterLibraries as libs} from '../src/shared/parameter-catalog';
import {buildDirectorChatInput,createDirectorChat} from '../src/background/director-chat';
import {directorWorkspaceRequest} from '../src/background/director-workspace';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {DirectorActionCard,DirectorToolCall,DirectorChatBinding,DirectorChatRead,DirectorChatSettings,DirectorChatStart,DirectorContextCall} from '../src/shared/director-chat';
import type {DirectorWorkspaceView} from '../src/shared/director-workspace';
import {createDirectorBusiness} from '../src/background/director-business';
import {directorPromptTransferIntent} from '../src/shared/director-chat';
import {DraftStore} from '../src/background/draft';
import type {WorkbenchDraft} from '../src/shared/types';
import type {NativeClient} from '../src/background/native';

const config:DirectorChatSettings={model:'gpt-6.2-sol',effort:'low',budget:8000,includeWorkbench:true,instructions:'适度讲解'};
const base=():DirectorChatStart=>({op:'send',operationId:crypto.randomUUID(),text:'如何拍摄窗边静物？',references:[],images:[],sendImages:false});
type Call={op:string;data:Record<string,any>;delta?:(text:string)=>void;context?:(call:DirectorContextCall)=>void;tool?:(call:DirectorToolCall)=>void;resolve:(value:unknown)=>void;reject:(e:Error)=>void};

async function fixture(){
 const db=new Store('director-chat-'+crypto.randomUUID()),calls:Call[]=[],uploads:Blob[]=[],observations:{text:string;images:string[]}[]=[];
 const adapter={
  upload:async(blob:Blob)=>{uploads.push(blob);return 'a'.repeat(64);},
  request<T>(op:string,data:Record<string,any>,_timeout:number,delta?:(value:string)=>void,tool?:(call:DirectorToolCall)=>void,context?:(call:DirectorContextCall)=>void):Promise<T>{
   if(op==='director.chat.toolResult'){
    calls.push({op,data,resolve:()=>{},reject:()=>{}});
    return Promise.resolve(true as T);
   }
   if(op==='director.chat.contextResult'){
    observations.push({text:data.text,images:data.images});
    return Promise.resolve(true as T);
   }
   if(op==='director.chat.stop'){
    const underway=calls.find(item=>item.data.turnId===data.turnId);
    underway?.reject(Error('终止'));
    return Promise.resolve(!!underway as T);
   }
   return new Promise((resolve,reject)=>calls.push({op,data,delta,context,tool,resolve:value=>resolve(value as T),reject}));
  },
 } as Pick<NativeClient,'upload'|'request'>;
 const image:DirectorChatBinding={id:'source-image',kind:'asset',revision:'1'};
 await db.put('assets',{id:image.id,kind:'source',name:'窗边样片',width:1,height:1,mime:'image/png',size:1,
  createdAt:1,tags:[],collection:'样片参考',favorite:false});
 const blob=new Blob(['mock'],{type:'image/png'});
 await db.put('images',{id:image.id,blob,thumb:blob});
 let light='CR02';
 const local=async()=>({prefs:DEFAULT_PREFS,draft:{sourceId:image.id,prompt:'冷色窗光',
  inputs:{source:true,identity:false,recipe:true,white:false,decompose:false,parameters:[compileOwner({lib:libs.lighting,locks:[]},{...blank(),selections:{CR:[light]}},false).block]}}});
 const handle=createDirectorChat(db,local,adapter);
 await handle({op:'save-settings',settings:config});
 const read=(conversationId:string)=>handle({op:'read',conversationId,projectId:null}) as Promise<DirectorChatRead>;
 async function settled(conversationId:string){
  for(let i=0;i<20;i++){
   const view=await read(conversationId);
   if(!view.active)return view;
   await new Promise(resolve=>setImmediate(resolve));
  }
  throw Error('unfinished fixture');
 }
 async function request(input:DirectorChatStart){return handle(input) as Promise<DirectorChatRead>;}
 return {db,adapter,local,handle,request,read,settled,image,calls,uploads,observations,changeLight:(value:string)=>{light=value;}};
}

test('real dialogue path streams, persists, and composes multi-turn state without sending default image bytes',async()=>{
 const f=await fixture();
 try{
  const initial=base();
  const first=await f.request(initial);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].op,'director.chat');
  assert.match(f.calls[0].data.text,/窗边样片|光影照明/);
  assert.deepEqual(f.calls[0].data.images,[]);
  assert.equal(f.uploads.length,0);
  assert.equal(f.calls[0].data.settings.model,config.model);
  f.calls[0].delta?.('先看');
  assert.equal((await f.read(first.conversation.id)).active?.text,'先看');
  const replay=await f.request(initial);
  assert.equal(replay.conversation.id,first.conversation.id);
  assert.equal(f.calls.length,1);
  f.calls[0].resolve({text:'用侧窗光。',usage:{inputTokens:40,outputTokens:15}});
  const finished=await f.settled(first.conversation.id);
  assert.equal(finished.messages[1].budget?.providerUsage?.outputTokens,15);
  const followup=await f.request({...base(),text:'再补充色温。',references:[f.image],images:[f.image],sendImages:true,
   target:{projectId:null,conversationId:finished.conversation.id,expectedRevision:finished.conversation.revision}});
  assert.equal(followup.conversation.id,first.conversation.id);
  for(let i=0;i<20&&f.calls.length<2;i++)await new Promise(resolve=>setImmediate(resolve));
  const request=JSON.parse(f.calls[1].data.text);
  assert.deepEqual(request.近期对话.map((item:{text:string})=>item.text),[initial.text,'用侧窗光。']);
  assert.equal(f.uploads.length,1);
  assert.equal(request.附图数量,1);
  f.calls[1].delta?.('色温');
  await f.handle({op:'stop',projectId:null,conversationId:first.conversation.id,turnId:followup.active!.id});
  const stopped=await f.settled(first.conversation.id);
  assert.equal(stopped.messages.at(-1)?.outcome,'stopped');
  assert.equal(stopped.messages.at(-1)?.text,'色温');
  const reboot=createDirectorChat(f.db,f.local,f.adapter);
  assert.equal((await reboot({op:'read',projectId:null,conversationId:first.conversation.id}) as DirectorChatRead).messages.length,4);
  assert.equal(f.calls.length,2);
 }finally{await f.db.close();}
});

test('ordinary greetings skip the workspace entirely; real tool calls bind one turn and prepare only',async()=>{
 const f=await fixture();
 try{
  let localReads=0;
  let draft:WorkbenchDraft=(await f.local()).draft;
  const local=async()=>{localReads++;return {prefs:DEFAULT_PREFS,draft};};
  const drafts=new DraftStore({get:local,set:async patch=>{draft=patch.draft??draft;}} as ConstructorParameters<typeof DraftStore>[0]);
  const business=createDirectorBusiness(f.db,local,drafts,async()=>{});
  const chat=createDirectorChat(f.db,local,f.adapter,business);
  const rpc=async()=>{throw Error('unexpected business write');};
  const hello=await chat({...base(),text:'你好'},rpc) as DirectorChatRead;
  assert.equal(f.calls[0].data.text,'你好');
  assert.equal(f.calls[0].data.businessTools,undefined);
  assert.equal(localReads,0);
  f.calls[0].resolve({text:'你好。',usage:{inputTokens:15000,outputTokens:12,cachedInputTokens:1024}});
  const scope={projectId:null,conversationId:hello.conversation.id};
  let done=await chat({op:'read',...scope}) as DirectorChatRead;
  for(let index=0;index<100&&done.active;index++){
   await wait(10);
   done=await chat({op:'read',...scope}) as DirectorChatRead;
  }
  assert.equal(done.messages[1].budget?.providerUsage?.cachedInputTokens,1024);
  const creative=await chat({...base(),text:'帮我把当前提示词改成暖色侧光',
   target:{...scope,expectedRevision:done.conversation.revision}},rpc) as DirectorChatRead;
  const request=f.calls[1];
  assert.equal(request.data.businessTools,true);
  assert.doesNotMatch(request.data.text,/窗边样片|冷色窗光/);
  assert.equal(localReads,1);
  assert.ok(request.context);
  request.tool!({callId:crypto.randomUUID(),tool:'workbench',args:{query:'光影'}});
  for(let index=0;index<100&&f.calls.length<3;index++)await wait(10);
  assert.match(f.calls[2].data.text,/光影照明/);
  assert.doesNotMatch(f.calls[2].data.text,/柔和侧窗光|窗边样片/);
  request.tool!({callId:crypto.randomUUID(),tool:'prompt_change',args:{text:'暖色侧光'}});
  for(let index=0;index<100&&f.calls.length<4;index++)await wait(10);
  assert.match(f.calls[3].data.text,/需用户确认/);
  assert.equal(draft.prompt,'冷色窗光');
  const action=(await business.list(scope))[0] as DirectorActionCard;
  assert.equal(action.changes[0].before,'冷色窗光');
  await assert.rejects(business.confirm({...scope,conversationId:'other'},action.id,['prompt']),/失效/);
  request.resolve({text:'修改预览已准备。'});
  const committed=await business.confirm(scope,action.id,['prompt']);
  assert.equal(committed.status,'recorded');
  assert.equal(draft.prompt,'暖色侧光');
  assert.equal((await business.confirm(scope,action.id,[],undefined,true)).status,'undone');
  assert.equal(draft.prompt,'冷色窗光');
  assert.ok(creative.active);
 }finally{await f.db.close();}
});

test('explicit prompt transfer authorizes a single append or replacement, preserves other fields and exposes the exact undo',async()=>{
 const f=await fixture();
 try{
  const original=(await f.local()).draft;
  let draft:WorkbenchDraft=structuredClone(original),broadcasts=0;
  const local=async()=>({prefs:DEFAULT_PREFS,draft});
  const drafts=new DraftStore({get:local,set:async patch=>{draft=patch.draft??draft;}});
  const business=createDirectorBusiness(f.db,local,drafts,async()=>{broadcasts++;});
  const chat=createDirectorChat(f.db,local,f.adapter,business);
  const rpc=async()=>{throw Error('unexpected task submission');};
  async function start(text:string){
   const previous=f.calls.length;
   const view=await chat({...base(),text},rpc) as DirectorChatRead;
   const call=f.calls[previous];
   assert.equal(call.data.promptTransfer,true);
   assert.equal(call.data.context,true);
   const scope={projectId:null,conversationId:view.conversation.id};
   return {call,scope,finish:async()=>{
    call.resolve({text:'模型回复'});
    for(let i=0;i<100;i++){
     const read=await chat({op:'read',...scope}) as DirectorChatRead;
     if(!read.active)return read;
     await wait(5);
    }
    throw Error('chat did not settle');
   }};
  }
  async function invoke(call:Call,text:string,append:boolean){
   const id=crypto.randomUUID();
   call.tool!({callId:id,tool:'prompt_change',args:{text,append}});
   for(let i=0;i<100;i++){
    const reply=f.calls.find(item=>item.data.callId===id);
    if(reply)return JSON.parse(reply.data.text);
    await wait(5);
   }
   throw Error('no tool response');
  }
  for(const advice of ['能不能输出到提示词框','他让我把内容写入创作编辑','先别写入提示词框','帮我把提示词改成侧光'])
   assert.equal(directorPromptTransferIntent(advice),undefined,advice);
  assert.equal(directorPromptTransferIntent('帮我写一段提示词，并输出到提示词版面'),'append');
  const append=await start('把刚才那段提示词输出到提示词版面');
  assert.equal((await invoke(append.call,'暖色侧光',false)).state,'recorded');
  assert.match((await invoke(append.call,'多余内容',false)).error,/这轮已处理/);
  const appended=await append.finish();
  assert.equal(appended.messages.at(-1)?.text,'已追加到创作提示词。');
  assert.equal(draft.prompt,'冷色窗光\n\n暖色侧光');
  assert.equal(broadcasts,1);
  assert.deepEqual(draft.inputs,original.inputs);
  await business.confirm(append.scope,appended.actions![0].id,[],undefined,true);
  assert.deepEqual(draft,original);

  const replace=await start('把这段提示词覆盖到工作台的提示词框');
  assert.equal((await invoke(replace.call,'冷暖对比窗光',true)).state,'recorded');
  assert.equal((await replace.finish()).messages.at(-1)?.text,'已写入创作提示词。');
  assert.equal(draft.prompt,'冷暖对比窗光');
  const stale=await start('把这段提示词写入创作编辑');
  draft={...draft,prompt:'手动更新的文字'};
  assert.match((await invoke(stale.call,'旧回合的内容',true)).error,/工作台草稿已变化/);
  assert.equal((await stale.finish()).messages.at(-1)?.outcome,'failed');
  assert.equal(draft.prompt,'手动更新的文字');
  const missing=await start('把提示词写到提示词栏');
  assert.match((await missing.finish()).messages.at(-1)?.error??'',/没有收到.*写入回执/);
  assert.equal(draft.prompt,'手动更新的文字');
 }finally{await f.db.close();}
});

test('preauthorization is restricted to saved L2 plans; L4 budget rejects mismatched or repeated approval',async()=>{
 const f=await fixture();
 try{
  let submissions=0;
  const drafts=new DraftStore({get:f.local,set:async()=>{throw Error('unexpected draft change');}} as ConstructorParameters<typeof DraftStore>[0]);
  const business=createDirectorBusiness(f.db,f.local,drafts,async()=>{},[{
   id:'isolated_test_task',level:4,description:'仅离线测试授权联锁',input:'{}',
   prepare:async()=>({title:'test',level:4,changes:[{id:'go',label:'任务',after:'test'}],quote:{amount:2,unit:'测试'},
    async commit(){submissions++;return {id:'offline',label:'测试回执'};}}),
  }]);
  const scope={projectId:null,conversationId:'scope'};
  const context={scope,turnId:crypto.randomUUID(),allowWorkbench:true,autoSavePlans:true,check:()=>{},
   rpc:async()=>{throw Error('unexpected RPC');}};
  const plan=await business.invoke('plan',{title:'现场安排',text:'先拍广角'},context) as {state:string};
  assert.equal(plan.state,'recorded');
  const task=await business.invoke('isolated_test_task',{},context) as {actionId:string};
  assert.equal(submissions,0);
  await assert.rejects(business.confirm(scope,task.actionId,['go'],1),/预算/);
  await assert.rejects(business.confirm(scope,task.actionId,['go']),/预算/);
  assert.equal(submissions,0);
  assert.equal((await business.confirm(scope,task.actionId,['go'],2)).status,'recorded');
  await assert.rejects(business.confirm(scope,task.actionId,['go'],2),/无法执行/);
  assert.equal(submissions,1);
 }finally{await f.db.close();}
});

test('attachments require first-party consent, are version checked, and editing forks without overwriting history',async()=>{
 const f=await fixture();
 try{
  await assert.rejects(f.request({...base(),images:[f.image]}),/同意/);
  await assert.rejects(f.request({...base(),references:[{...f.image,revision:'stale'}]}),/对象已变化/);
  const first=await f.request(base());
  f.calls[0].resolve({text:'原回复'});
  const settled=await f.settled(first.conversation.id);
  const original={projectId:null,conversationId:first.conversation.id,expectedRevision:settled.conversation.revision};
  const edit=await f.request({...base(),op:'edit',messageId:settled.messages[0].id,text:'改成自然逆光',target:original});
  assert.notEqual(edit.conversation.id,original.conversationId);
  f.calls[1].resolve({text:'新回复'});
  await f.settled(edit.conversation.id);
  assert.equal((await f.read(original.conversationId)).messages.at(-1)?.text,'原回复');
  await directorWorkspaceRequest(f.db,{op:'rename',...original,title:'窗边实验',operationId:'name'});
  const matched=await directorWorkspaceRequest(f.db,{op:'list',projectId:null,query:'自然逆光'}) as DirectorWorkspaceView;
  assert.deepEqual(matched.conversations.map(row=>row.id),[edit.conversation.id]);
  assert.equal((await f.read(original.conversationId)).conversation.title,'窗边实验');
  assert.equal(f.uploads.length,0);
 }finally{await f.db.close();}
});

test('budget preserves the recent eligible context and rejects oversized current requests',()=>{
 const options={...config,budget:4000 as const};
 const prior=[{id:'old',role:'user' as const,text:'过长'.repeat(1000)},
  {id:'new',role:'assistant' as const,text:'上一轮'}, {id:'stopped',role:'assistant' as const,text:'不纳入',outcome:'stopped' as const}];
 const result=buildDirectorChatInput(options,'继续',prior,[],[],0);
 assert.equal(result.budget.includedMessages,1);
 assert.equal(result.budget.omittedMessages,1);
 assert.match(result.text,/上一轮/);
 assert.doesNotMatch(result.text,/不纳入/);
 assert.throws(()=>buildDirectorChatInput(options,'长'.repeat(2200),[],[],[],0),/预算/);
});


test('read-only context verifies exact image data, honors an opt-out and rejects an unbound asset',async()=>{
 const f=await fixture();
 const issue=async(call:Call,mode:string,ids:string[])=>{
  const before=f.observations.length;
  assert.ok(call.context);
  call.context({callId:crypto.randomUUID(),arguments:{mode,ids,...(mode==='images'?{imageScope:'primary'}:{})}});
  for(let i=0;i<200&&f.observations.length===before;i++)await wait(10);
  assert.ok(f.observations.length>before,'本次上下文读取没有收到回执');
  return f.observations.at(-1);
 };
 try{
  const initial=await f.request({...base(),text:'这一张画面上有什么？'});
  const first=f.calls[0];
  assert.deepEqual(first.data.images,[]);
  const listed=JSON.parse((await issue(first,'list',[]))!.text);
  assert.equal(listed.自动图片读取,true);
  assert.deepEqual(listed.图片[0].用途,['主样片']);
  assert.deepEqual((await issue(first,'images',['bad-object']))?.images,[]);
  assert.equal(f.uploads.length,0);
  assert.equal((await issue(first,'images',[listed.图片[0].id]))?.images.length,1);
  assert.equal(f.uploads.length,1);
  first.resolve({text:'收到合成图片'});
  const settled=await f.settled(initial.conversation.id);
  assert.equal(settled.messages.at(-1)?.context?.images[0].id,f.image.id);
  await f.handle({op:'save-settings',settings:{...config,autoImages:false}});
  await f.handle({op:'save-settings',settings:config}); // Old workbench save preserves an explicit opt-out.
  const next=await f.request(base());
  const second=f.calls[1];
  assert.match((await issue(second,'images',[listed.图片[0].id]))?.text??'',/已关闭/);
  assert.equal(f.uploads.length,1);
  second.resolve({text:'未发送'});
  await f.settled(next.conversation.id);
 }finally{await f.db.close();}
});

test('真实光比按只读当前资料生成同会话差异，新模块通过相同注册接口加入',async()=>{
 const f=await fixture();
 try{
  async function capture(){
   const local=await f.local(),context=await readDirectorChatContext(f.db,local);
   return captureDirectorContext({db:f.db,local,context,view:undefined});
  }
  const before=await capture();
  assert.equal(compareDirectorContext(before,undefined).变更,null);
  const old=before.rows.find(row=>row.name.includes('人物光比'));
  assert.match(old?.value??'',/2:1/);
  f.changeLight('CR04');
  assert.equal(f.calls.length,0);
  const after=await capture();
  const row=compareDirectorContext(after,before).变更?.find(item=>item.id===old?.id);
  assert.match(row?.原值??'',/2:1/);
  assert.match(row?.当前值??'',/8:1/);
  const local=await f.local(),context=await readDirectorChatContext(f.db,local);
  const module={id:'extension-test',name:'测试扩展模块',read:()=>[{id:'actual',name:'新业务值',value:8}]};
  const extension=await captureDirectorContext({db:f.db,local,context,view:undefined},[module]);
  assert.deepEqual(extension.rows.map(({module,name,value})=>({module,name,value})),
    [{module:'测试扩展模块',name:'新业务值',value:'8'}]);
 }finally{await f.db.close();}
});
