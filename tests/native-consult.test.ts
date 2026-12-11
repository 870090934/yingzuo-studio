import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,stat} from 'node:fs/promises';
import {appServerArgs,CONSULT_DISABLED_FEATURES,type AppServerClient} from '../native/app-server';
import {nativeRequestScheduler,validateRequest} from '../native/protocol';
import {consultText,type ConsultChat} from '../native/consult';

type Message=Parameters<AppServerClient['onEvent']>[0];
const event=(type:string,phase:string|null,text:string,turnId='current'):Message=>({
  method:'item/completed',params:{threadId:'private',turnId,item:{id:'item',type,phase,text}}
});
const end=(id='current',status='completed'):Message=>({method:'turn/completed',params:{threadId:'private',turn:{id,status}}});
type Overrides={model?:string;modalities?:string[];auth?:string[];sources?:string[];network?:boolean;ephemeral?:boolean;provider?:string;early?:boolean;timeout?:number;onTurn?:()=>void;
 onTool?:(call:NonNullable<AppServerClient['onToolCall']>)=>Promise<void>};
function fixture(messages:Message[],o:Overrides={}){
  const calls:{method:string;params:any}[]=[];
  let directory='',closed=0,wasEmpty=false;
  const auth=[...(o.auth??['chatgpt','chatgpt'])];
  const connect=async(cwd:string)=>{
    directory=cwd;wasEmpty=(await readdir(cwd)).length===0;
    const client={
      onEvent:(_m:Message)=>{},onFailure:(_e:Error)=>{},
      onToolCall:undefined as AppServerClient['onToolCall'],
      async close(){closed++;},
      async rpc(method:string,params:any){
        calls.push({method,params});
        if(method==='account/read')return {account:{type:auth.shift()}};
        if(method==='thread/start')return {thread:{id:'private',ephemeral:o.ephemeral??true,path:null},cwd,
          model:o.model??'test-model',modelProvider:o.provider??'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:o.network??false},runtimeWorkspaceRoots:[],instructionSources:o.sources??[]};
        if(method==='model/list')return {data:[{id:o.model??'test-model',inputModalities:o.modalities??['text','image']}]};
        if(method==='turn/start'){
          const emit=()=>messages.forEach(m=>client.onEvent(m));
          if(o.onTool){
           const use=o.onTool;
           void use(client.onToolCall!).then(emit,error=>client.onFailure(error));
          }else if(o.early)emit();else setImmediate(emit);
          if(o.onTurn)setImmediate(o.onTurn);
          return {turn:{id:'current'}};
        }
        if(method==='turn/interrupt')return {};
        throw Error('unexpected operation');
      },
    };return client;
  };
  return {calls,bound:(text:string|null,workflow?:'series')=>consultText(text,undefined,AbortSignal.timeout(2000),connect,'gpt-6.2-sol',workflow),run:()=>consultText('  建议怎么布光？  ',undefined,AbortSignal.timeout(o.timeout??1000),connect),
    chat:(options:ConsultChat,signal=AbortSignal.timeout(2000))=>consultText('用户提供的工作台数据',undefined,signal,connect,undefined,undefined,options),
    cleaned:async()=>wasEmpty&&closed>0&&!(await stat(directory).catch(()=>undefined))};
}

test('consult frame accepts one bounded string and rejects attachments, unknown options and oversized input',()=>{
  const req={op:'codex.consult',id:'id',text:'问'.repeat(4000)};
  assert.deepEqual(validateRequest(req),req);
  for(const value of [{...req,text:req.text+' '},{...req,text:' '},{...req,text:[]},{...req,images:[]},{...req,model:'other'}])
    assert.throws(()=>validateRequest(value));
});

test('dynamic director tool has one schema and rejects foreign thread, turn and name',async()=>{
 const request={threadId:'private',turnId:'current',namespace:null,tool:'yingzuo',callId:'one',arguments:{tool:'discover',args:{query:'照明'}}};
 const seen:unknown[]=[];
 const f=fixture([event('agentMessage','final_answer','照明目录已读取'),end()],{async onTool(call){
  for(const invalid of [{...request,threadId:'other'},{...request,turnId:'other'},{...request,tool:'shell'}])
   assert.equal((await call(invalid) as {success:boolean}).success,false);
  assert.deepEqual(await call(request),{success:true,contentItems:[{type:'inputText',text:'已登记的目录'}]});
 }});
 const reply=await f.chat({effort:'low',instructions:'',images:[],delta(){},async tool(name,args){
  seen.push({name,args});return '已登记的目录';
 }});
 assert.equal(reply.text,'照明目录已读取');
 assert.deepEqual(seen,[{name:'discover',args:{query:'照明'}}]);
 assert.deepEqual(f.calls.find(row=>row.method==='thread/start')?.params.dynamicTools.map((tool:{name:string})=>tool.name),['yingzuo']);
});

test('chat forwards final-message deltas from one exact turn, attaches local images, and records token usage',async()=>{
 const started=(id:string,phase:string):Message=>({method:'item/started',params:{threadId:'private',turnId:'current',item:{id,type:'agentMessage',phase}}});
 const delta=(itemId:string,delta:string,turnId='current'):Message=>({method:'item/agentMessage/delta',params:{threadId:'private',turnId,itemId,delta}});
 const events=[started('not-answer','commentary'),delta('not-answer','不该显示'),started('item','final_answer'),
  delta('item','他轮内容','wrong'),delta('item','冷色'),delta('item','窗光'),event('agentMessage','final_answer','冷色窗光'),
  {method:'thread/tokenUsage/updated',params:{threadId:'private',turnId:'current',tokenUsage:{total:{inputTokens:412,outputTokens:99}}}},end()];
 const f=fixture(events,{early:true}),chunks:string[]=[];
 const answer=await f.chat({effort:'medium',images:['/verified/asset.png'],instructions:'用表格回答',delta:chunk=>chunks.push(chunk)});
 assert.deepEqual(chunks,['冷色','窗光']);
 assert.deepEqual(answer,{text:'冷色窗光',usage:{inputTokens:412,outputTokens:99}});
 assert.equal(f.calls.at(-1)?.params.effort,'medium');
 assert.deepEqual(f.calls.at(-1)?.params.input,[{type:'text',text:'用户提供的工作台数据'},{type:'localImage',path:'/verified/asset.png'}]);
 assert.match(f.calls.find(call=>call.method==='thread/start')?.params.developerInstructions,/用表格回答/);
 assert.ok(await f.cleaned());
});

test('chat stop interrupts exactly the tracked external turn and cleans up',async()=>{
 const controller=new AbortController(),f=fixture([],{onTurn:()=>controller.abort()});
 await assert.rejects(f.chat({effort:'low',images:[],instructions:'',delta:()=>{}},controller.signal),/停止/);
 assert.deepEqual(f.calls.find(call=>call.method==='turn/interrupt')?.params,{threadId:'private',turnId:'current'});
 assert.equal(f.calls.filter(call=>call.method==='turn/start').length,1);
 assert.ok(await f.cleaned());
 const req={id:'one',op:'director.chat',turnId:crypto.randomUUID(),text:'test',images:['a'.repeat(64)],
  settings:{model:null,effort:'high',budget:16000,includeWorkbench:true,instructions:''}};
 assert.deepEqual(validateRequest(req),req);
 for(const candidate of [{...req,images:['file://example']},{...req,images:Array(7).fill('a'.repeat(64))},{...req,settings:{...req.settings,model:'unknown'}}])
  assert.throws(()=>validateRequest(candidate));
});
test('a pending consultation permits ordered bridge requests before its reply',async()=>{
  const done:string[]=[],schedule=nativeRequestScheduler(()=>assert.fail('dispatch failed'));
  let release!:()=>void;const waiting=new Promise<void>(r=>{release=r;});
  schedule('codex.consult',async()=>{await waiting;done.push('consult');});
  schedule('upload',async()=>{await Promise.resolve();done.push('upload');});
  schedule('query',async()=>{done.push('query');});
  await new Promise(r=>setImmediate(r));assert.deepEqual(done,['upload','query']);
  release();await new Promise(r=>setImmediate(r));assert.deepEqual(done,['upload','query','consult']);
});
test('consult settings isolate image/code/tools and select built-in OpenAI with ephemeral history',()=>{
  const args=appServerArgs('consult');
  for(const feature of CONSULT_DISABLED_FEATURES){
    assert.equal(args[args.indexOf(feature)-1],'--disable',feature);
  }
  assert.ok(args.includes('history.persistence="none"'));
  assert.ok(args.includes('model_provider="openai"'));
  assert.equal(appServerArgs('visual')[appServerArgs('visual').indexOf('image_generation')-1],'--enable');
});
test('only exact thread + turn completed final answer is returned, including events preceding turn ack',async()=>{
  for(const early of [true,false]){
    const wrong=event('agentMessage','final_answer','wrong thread');wrong.params.threadId='other';
    const f=fixture([wrong,event('agentMessage','commentary','comment'),event('agentMessage','final_answer','wrong turn','other'),
      end('other'),event('agentMessage','final_answer',' 回答 '),end()],{early});
    assert.deepEqual(await f.run(),{text:' 回答 '});
    assert.deepEqual(f.calls.map(x=>x.method),['account/read','thread/start','account/read','turn/start']);
    const p=f.calls.at(-1)!.params;
    assert.deepEqual(p.input,[{type:'text',text:'  建议怎么布光？  '}]);assert.deepEqual(p.environments,[]);
    assert.deepEqual(p.sandboxPolicy,{type:'readOnly',networkAccess:false});assert.ok(await f.cleaned());
  }
});
test('unconfirmed login, inherited instructions, providers, writable or persistent policies reject before turn',async()=>{
  for(const o of [{auth:['apiKey']},{auth:['chatgpt','apiKey']},{sources:['synthetic/AGENTS.md']},{ephemeral:false},{network:true},{provider:'localfixture'}]){
    const f=fixture([],o);await assert.rejects(f.run);assert.ok(!f.calls.some(x=>x.method==='turn/start'));assert.ok(await f.cleaned());
  }
});
test('tool attempt, failure, blocked output, missing answer and too-long answer fail without retry',async()=>{
  for(const messages of [[event('commandExecution',null,'run'),end()],[event('imageGeneration',null,'pic'),end()],
    [event('agentMessage','commentary','not the answer'),end()],[event('agentMessage','final_answer','x'.repeat(32001)),end()],
    [end('current','failed')],[{method:'error',params:{threadId:'private',turnId:'current',willRetry:true}}],
    [{method:'account/updated',params:{authMode:'apikey'}}]]){
    const f=fixture(messages);await assert.rejects(f.run);
    assert.equal(f.calls.filter(x=>x.method==='turn/start').length,1);
    assert.ok(await f.cleaned());
  }
});
test('deadline closes an unanswered request once',async()=>{
  const keepAlive=setInterval(()=>{},20);
  try{const f=fixture([],{timeout:120});await assert.rejects(f.run,/超时/);assert.equal(f.calls.filter(x=>x.method==='turn/start').length,1);assert.ok(await f.cleaned());}
  finally{clearInterval(keepAlive);}
});

test('bound director probe confirms exact reasoning model and isolation without sending text; mismatch never starts a turn',async()=>{
 const ok=fixture([],{model:'gpt-6.2-sol'});
 await ok.bound(null);
 assert.equal(ok.calls.find(c=>c.method==='thread/start')?.params.model,'gpt-6.2-sol');
 assert.equal(ok.calls.some(c=>c.method==='turn/start'),false);
 const switched=fixture([],{model:'gpt-6.2-astra'});
 await assert.rejects(switched.bound('合成问题'),/模型/);
 assert.equal(switched.calls.some(c=>c.method==='turn/start'),false);
 const chat=fixture([event('agentMessage','final_answer','合成回答'),end()],{model:'gpt-6.2-sol'});
 assert.deepEqual(await chat.bound('合成问题'),{text:'合成回答'});
 assert.deepEqual(chat.calls.at(-1)?.params.input,[{type:'text',text:'合成问题'}]);
 const advice=fixture([event('agentMessage','final_answer','示例'),end()],{model:'gpt-6.2-sol'});
 await advice.bound('本轮问题','series');
 assert.match(advice.calls.find(c=>c.method==='thread/start')!.params.baseInstructions,/稳定镜号/);
 assert.deepEqual(advice.calls.at(-1)?.params.outputSchema.required,['status','advice','observations','suggestions','unknowns']);
 assert.deepEqual(advice.calls.at(-1)?.params.input,[{type:'text',text:'本轮问题'}]);
 for(const msg of [{op:'director.advice',model:'gpt-6.2-sol',workflow:'constructor',text:'问'},{op:'director.probe',model:'gpt-6.2-sol',text:'不能带问题'},{op:'director.ask',model:'gpt-image-2',text:'非法模型'},
  {op:'director.ask',model:'gpt-6.2-sol',text:'问',images:[]},{op:'director.ask',model:'gpt-6.2-sol',text:''}])
  assert.throws(()=>validateRequest({id:'model-test',...msg}));
});


test('a model without registered vision cannot start a turn with image bytes',async()=>{
 const f=fixture([],{modalities:['text']});
 await assert.rejects(f.chat({effort:'low',images:['/verified/test.png'],instructions:'',delta:()=>{}}),/未确认支持视觉输入/);
 assert.equal(f.calls.some(call=>call.method==='turn/start'),false);
 assert.ok(await f.cleaned());
});


test('semantic context planning preserves supplemental reply preferences',async()=>{
 const answer='{"answer":"你好","read":[],"images":[],"changes":false,"imageScope":"none","business":false}';
 const f=fixture([event('agentMessage','final_answer',answer),end()]);
 await f.chat({effort:'low',images:[],instructions:'回答采用要点格式',systemPrompt:'使用测试导演系统提示词',contextPlan:true,delta:()=>{}});
 assert.match(f.calls.find(call=>call.method==='thread/start')?.params.developerInstructions,/回答采用要点格式/);
 assert.match(f.calls.find(call=>call.method==='thread/start')?.params.baseInstructions,/使用测试导演系统提示词/);
 assert.equal(f.calls.find(call=>call.method==='turn/start')?.params.outputSchema.type,'object');
});
