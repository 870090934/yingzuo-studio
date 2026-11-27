import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,stat} from 'node:fs/promises';
import {appServerArgs,CONSULT_DISABLED_FEATURES,type AppServerClient} from '../native/app-server';
import {nativeRequestScheduler,validateRequest} from '../native/protocol';
import {consultText} from '../native/consult';

type Message=Parameters<AppServerClient['onEvent']>[0];
const event=(type:string,phase:string|null,text:string,turnId='current'):Message=>({
  method:'item/completed',params:{threadId:'private',turnId,item:{id:'item',type,phase,text}}
});
const end=(id='current',status='completed'):Message=>({method:'turn/completed',params:{threadId:'private',turn:{id,status}}});
type Overrides={model?:string;auth?:string[];sources?:string[];network?:boolean;ephemeral?:boolean;provider?:string;early?:boolean;timeout?:number};
function fixture(messages:Message[],o:Overrides={}){
  const calls:{method:string;params:any}[]=[];
  let directory='',closed=0,wasEmpty=false;
  const auth=[...(o.auth??['chatgpt','chatgpt'])];
  const connect=async(cwd:string)=>{
    directory=cwd;wasEmpty=(await readdir(cwd)).length===0;
    const client={
      onEvent:(_m:Message)=>{},onFailure:(_e:Error)=>{},
      async close(){closed++;},
      async rpc(method:string,params:any){
        calls.push({method,params});
        if(method==='account/read')return {account:{type:auth.shift()}};
        if(method==='thread/start')return {thread:{id:'private',ephemeral:o.ephemeral??true,path:null},cwd,
          model:o.model,modelProvider:o.provider??'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:o.network??false},runtimeWorkspaceRoots:[],instructionSources:o.sources??[]};
        if(method==='turn/start'){
          const emit=()=>messages.forEach(m=>client.onEvent(m));
          if(o.early)emit();else setImmediate(emit);
          return {turn:{id:'current'}};
        }
        throw Error('unexpected operation');
      },
    };return client;
  };
  return {calls,bound:(text:string|null,workflow?:'series')=>consultText(text,undefined,AbortSignal.timeout(2000),connect,'gpt-6.2-sol',workflow),run:()=>consultText('  建议怎么布光？  ',undefined,AbortSignal.timeout(o.timeout??1000),connect),
    cleaned:async()=>wasEmpty&&closed>0&&!(await stat(directory).catch(()=>undefined))};
}

test('consult frame accepts one bounded string and rejects attachments, unknown options and oversized input',()=>{
  const req={op:'codex.consult',id:'id',text:'问'.repeat(4000)};
  assert.deepEqual(validateRequest(req),req);
  for(const value of [{...req,text:req.text+' '},{...req,text:' '},{...req,text:[]},{...req,images:[]},{...req,model:'other'}])
    assert.throws(()=>validateRequest(value));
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
