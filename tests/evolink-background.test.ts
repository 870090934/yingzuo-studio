import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {Store} from '../src/background/store';
import {JobManager} from '../src/background/jobs';
import {EvolinkBridge} from '../src/background/evolink';
import type {NativeClient} from '../src/background/native';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {DEFAULT_EVOLINK} from '../src/shared/evolink';
import {LocalStore} from '../native/storage';
import {EvolinkService} from '../native/evolink';
import {readFile} from 'node:fs/promises';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close(){}});
(globalThis as any).OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<800;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('Expected state not reached');};

test('API cancellation keeps the remote limitation and receipt visible instead of claiming cancellation',async t=>{
 const db=new Store('evolink-cancel-'+crypto.randomUUID());await db.seed();t.after(()=>db.close());
 const id=crypto.randomUUID(),receipt={taskId:'remote-task',reservedCredits:2};
 await db.put('jobs',{id,groupId:id,kind:'generate',status:'generating',stage:'EvoLink 生成中',snapshot:{provider:'evolink',mode:'prompt',prompt:'静物',ratio:'1:1',count:1,batch:'variants',preserve:[],variables:{}},nativeId:crypto.randomUUID(),index:0,resultIds:[],createdAt:1,updatedAt:1});
 const reads:boolean[]=[];const evo={cancel:async()=>({state:'interrupted',error:'EvoLink 没有远端取消指令；可能继续计费，请核对原任务',evolinkReceipt:receipt}),
  query:async(_id:string,recover=false)=>{reads.push(recover);return recover?{state:'running',stage:'核对原任务',evolinkReceipt:receipt}:{state:'done',outputs:[{key:'result',mime:'image/png',size:png.length}],evolinkReceipt:{...receipt,chargedCredits:1.3}};},
  download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,{} as NativeClient,async()=>DEFAULT_PREFS,undefined,evo);await manager.cancel(id);
 const job=(await db.get('jobs',id))!;assert.equal(job.status,'interrupted');assert.match(job.error!,/可能继续计费/);assert.deepEqual(job.evolinkReceipt,receipt);
 await manager.reconcile(id);await until(async()=>(await db.get('jobs',id))?.status==='done');assert.deepEqual(reads,[true,false]);assert.equal((await db.all('creations')).length,1);
});

test('queue routes main-sample reverse to Gemini and selected two-image generation through EvoLink, then stores album, creation and receipt',async t=>{
 const db=new Store('evolink-flow-'+crypto.randomUUID());await db.seed();t.after(()=>db.close());
 for(const id of ['source','face'])await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:png.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([png]),thumb:new Blob(['thumb'])});
 await db.put('cards',{id:'person',name:'test',description:'',tags:[],sourceIds:['face'],mainSourceId:'face',versions:[],createdAt:1,updatedAt:1});
 const root=await mkdtemp(path.join(os.tmpdir(),'evolink-flow-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();
 const originalKey=process.env.EVOLINK_API_KEY;process.env.EVOLINK_API_KEY='offline-test-fixture';
 t.after(()=>{if(originalKey===undefined)delete process.env.EVOLINK_API_KEY;else process.env.EVOLINK_API_KEY=originalKey;});
 let geminiCalls=0;
 const commands:string[][]=[],codexCalls:any[]=[],requests:any[]=[];
 const service=new EvolinkService(store,{run:async(args:string[])=>{commands.push(args);
  if(args[0]==='upload')return {ok:true,state:'done',file_url:'https://example.test/ref.png'};
  if(args[0]==='generate')return {ok:true,task_id:'task-flow',quote_id:'quote-flow',reserved_credits:2};
  if(args[0]==='tasks')return {ok:true,task_id:'task-flow',status:'completed',results:[{kind:'image'}],charged_credits:1.3};
  if(args[0]==='download'){await writeFile(args[args.indexOf('--output')+1],png);return {ok:true,task_id:'task-flow'};}throw Error('unexpected');
 }},async(url,init)=>{
  geminiCalls++;assert.equal(url,'https://direct.evolink.ai/v1beta/models/gemini-4-neon:streamGenerateContent?alt=sse');
  const parts=JSON.parse(String(init?.body)).contents[0].parts;assert.equal(parts.length,2);assert.equal(parts[1].inlineData.data,png.toString('base64'));assert.equal(parts[1].inlineData.mimeType,'image/png');
  const frames=[{candidates:[{content:{parts:[{thought:true,text:'内部分析'},{text:'淡灰背景'}]}}]},
   {candidates:[{finishReason:'STOP',content:{parts:[{text:'的静物摄影'}]}}]}];
  const bytes=new TextEncoder().encode(frames.map(f=>'data: '+JSON.stringify(f)+'\r\n\r\n').join(''));
  const stream=new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=7)controller.enqueue(bytes.slice(i,i+7));}});
  return new Response(stream,{headers:{'Content-Type':'text/event-stream'}});
 });await service.initialize();t.after(()=>service.shutdown());
 const native={upload:async(blob:Blob)=>(await store.putImage(Buffer.from(await blob.arrayBuffer()))).key,
  download:async(output:any)=>new Blob([await readFile(store.assetPath(output.key))],{type:output.mime}),
  submit:async(...args:any[])=>{codexCalls.push(args)},query:async()=>({state:'done',text:'淡灰背景的静物摄影'}),
  request:async(op:string,fields:any)=>{requests.push({op,...fields});if(op==='evolink.submit')return service.submit(fields);if(op==='evolink.query')return service.query(fields.jobId,fields.recover);throw Error(op);}
 } as unknown as NativeClient;
 const prefs={...structuredClone(DEFAULT_PREFS),evolink:{...DEFAULT_EVOLINK}};
 const manager=new JobManager(db,native,async()=>prefs,undefined,new EvolinkBridge(native));
 const [job]=await manager.create({kind:'quick',provider:'evolink',sourceId:'source',characterId:'person',mode:'reference',reverseTemplateId:DEFAULT_PREFS.quick.reverseTemplateId});
 prefs.evolink.quality='high';
 await until(async()=>(await db.get('jobs',job.id))?.status==='done');
 assert.equal(codexCalls.length,0);assert.equal(geminiCalls,1);
 const submission=requests.find(r=>r.op==='evolink.submit'&&r.kind==='generate');assert.equal(submission.options.quality,'medium');assert.deepEqual(submission.images.map((i:any)=>i.role),['source','identity']);
 assert.equal(commands.filter(a=>a[0]==='generate').length,1);assert.equal(commands.filter(a=>a[0]==='upload').length,2);
 const finished=(await db.get('jobs',job.id))!;assert.equal(finished.evolinkReceipt?.chargedCredits,1.3);assert.equal(finished.resultIds.length,1);assert.equal(finished.reversePrompt,'淡灰背景的静物摄影');
 const creation=(await db.all('creations'))[0];assert.equal(creation.assetId,finished.resultIds[0]);assert.deepEqual(creation.actualReferenceIds,['source','face']);assert.equal(creation.snapshot.provider,'evolink');
 assert.ok(await db.get('images',creation.assetId));assert.equal((await db.get('assets',creation.assetId))?.kind,'result');
 await manager.reconcile(job.id);assert.equal(commands.filter(a=>a[0]==='generate').length,1);assert.equal((await db.all('creations')).length,1);
});
