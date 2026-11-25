import {test} from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
import {LocalStore} from '../native/storage';
import {importImageItem} from '../native/codex';
import type {CodexRunner} from '../native/codex';
import {PublicError} from '../native/types';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
const requestId='0846652f-d0fd-40d8-9924-211620cd9b5e';
// The observed provider error shape; no reference images, prompts or credentials.
const blocked={message:`Your request was rejected by the safety system. Request ID ${requestId}. safety_violations=[sexual].`,type:'image_generation_user_error',code:'moderation_blocked',moderation_details:{moderation_stage:'output',categories:['sexual']}};
type Event={method:string;params:any};
const item=(value:any,turnId='turn',threadId='thread'):Event=>({method:'item/completed',params:{threadId,turnId,item:value}});
const failed=item({type:'imageGeneration',id:'image',status:'failed',failure:null,result:''});
const success=item({type:'imageGeneration',id:'success',status:'completed',failure:null,result:png.toString('base64')});

async function fixture(t:TestContext,events:Event[]){
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-image-errors-'));
 t.after(async()=>{assert(root.startsWith(path.resolve(os.tmpdir())+path.sep));await rm(root,{recursive:true,force:true});});
 const store=new LocalStore(root);await store.init();const calls:{method:string;params:any}[]=[];
 const client={onEvent:(_event:Event)=>{},onFailure:(_error:Error)=>{},close:async()=>{},rpc:async(method:string,params:any)=>{
  calls.push({method,params});if(method==='thread/start')return {thread:{id:'thread'}};
  if(method==='turn/start'){setTimeout(()=>{for(const event of events)client.onEvent(event);client.onEvent({method:'turn/completed',params:{threadId:'thread',turnId:'turn',turn:{id:'turn',status:'completed'}}});},0);return {turn:{id:'turn'}};}throw Error('Unexpected RPC');
 }};
 const key='imageErrorClient_'+randomUUID();(globalThis as any)[key]=client;t.after(()=>{delete (globalThis as any)[key];});
 const bundle=await build({entryPoints:['native/codex.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',plugins:[{name:'external-transport-only',setup(builder){builder.onLoad({filter:/[\\/]app-server\.ts$/},()=>({loader:'ts',contents:`export const findCodex=async()=>"mock";export const isolatedAppServer=async()=>globalThis[${JSON.stringify(key)}];`}));}}]});
 const mod={exports:{}};new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(new URL('../package.json',import.meta.url)),mod,mod.exports);
 const Runner=(mod.exports as {CodexRunner:typeof CodexRunner}).CodexRunner,id=randomUUID();
 const run=()=>new Runner(store).run({id,kind:'generate',state:'running',stage:'生成',createdAt:1},{jobId:id,kind:'generate',prompt:'private prompt not for errors',images:[],ratio:'1:1'},new AbortController().signal,async()=>{});
 return {run,calls,store};
}

test('structured output moderation explains the stage and code without changing the failure into success',async()=>{
 await assert.rejects(()=>importImageItem({type:'imageGeneration',status:'failed',failure:blocked},'unused',{} as LocalStore),(error:Error)=>{
  assert(error instanceof PublicError);assert.match(error.message,/输出审核/);assert.match(error.message,/moderation_blocked/);assert.match(error.message,/sexual/);assert.match(error.message,new RegExp(requestId));return true;
 });
});

test('real runner carries the image tool error across a failed image event and submits only once',async t=>{
 const errorText='Error: image generation failed: http 400 Bad Request: '+JSON.stringify({error:blocked});
 const {run,calls}=await fixture(t,[failed,item({type:'functionCallOutput',id:'tool',name:'exec',namespace:'functions',output:[{type:'input_text',text:errorText}]})]);
 await assert.rejects(run,/输出审核.*moderation_blocked/);
 assert.equal(calls.filter(x=>x.method==='turn/start').length,1);
 assert.match(calls.find(x=>x.method==='thread/start')!.params.developerInstructions,/do not retry/i);
});

test('when only an agent explanation is available it is attributed, bounded and redacted',async t=>{
 const {run}=await fixture(t,[failed,item({type:'agentMessage',id:'message',text:'图片服务没有提供图片。Authorization: Bearer mock-secret; api_key="sk-private" '+'.'.repeat(1800)})]);
 await assert.rejects(run,(error:Error)=>{assert.match(error.message,/Codex 说明：图片服务没有提供图片/);assert.doesNotMatch(error.message,/mock-secret|sk-private|private prompt/);assert(error.message.length<1100);return true;});
});

test('official usage-limit failure does not collapse to a generic missing-image error',async()=>{
 await assert.rejects(()=>importImageItem({type:'imageGeneration',status:'failed',failure:{type:'usageLimitExceeded',limitId:'image-generation',resetsAt:1893456000}},'unused',{} as LocalStore),/生图额度.*恢复/);
});

test('unknown image failure preserves status without guessing a moderation reason',async t=>{
 const {run}=await fixture(t,[failed]);await assert.rejects(run,(error:Error)=>{assert.match(error.message,/failed/);assert.doesNotMatch(error.message,/moderation|审核|sexual/);return true;});
});

test('tool errors from other turns and untrusted user items never explain this generation failure',async t=>{
 const text='image generation failed: '+JSON.stringify({error:blocked});
 const {run}=await fixture(t,[item({type:'functionCallOutput',id:'foreign',name:'exec',output:text},'other-turn'),item({type:'userMessage',id:'user',text,output:text}),failed]);
 await assert.rejects(run,(error:Error)=>{assert.match(error.message,/failed/);assert.doesNotMatch(error.message,/moderation_blocked|sexual/);return true;});
});

test('successful generation still requires decoded image bytes even if a tool emitted an earlier error',async t=>{
 const {run,store}=await fixture(t,[item({type:'functionCallOutput',id:'other-tool',name:'exec',output:'image generation failed: transient service failure'}),success]);
 const result=await run();assert.equal(result.outputs?.length,1);assert.equal((await store.inspect(result.outputs![0].key)).size,png.length);
});

test('a text-only generation response is a failure with the available explanation',async t=>{
 const {run}=await fixture(t,[item({type:'agentMessage',id:'text',text:'图像工具当前不可用。'})]);await assert.rejects(run,/Codex 说明：图像工具当前不可用/);
});
