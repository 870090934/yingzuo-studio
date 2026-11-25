import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {LocalStore} from '../native/storage.ts';
import {validateRequest} from '../native/protocol.ts';
import {DEFAULT_EVOLINK} from '../src/shared/evolink';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
const input=()=>({jobId:randomUUID(),kind:'generate' as const,prompt:'蓝色立方体和橙色球体',images:[],ratio:'4:3',options:{...DEFAULT_EVOLINK}});
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<250;i++){if(await check())return;await new Promise(r=>setTimeout(r,5));}throw Error('state not reached');};
test('native EvoLink operations accept bounded model data but reject commands, credentials, URLs and reverse',()=>{
 assert.equal(validateRequest({id:'test',op:'evolink.submit',...input()}).op,'evolink.submit');
 for(const extra of [{path:'C:/arbitrary'},{apiKey:'secret'},{baseUrl:'http://localhost'},{kind:'reverse'},{options:{...DEFAULT_EVOLINK,command:'evil'}}])assert.throws(()=>validateRequest({id:'test',op:'evolink.submit',...input(),...extra}));
});
test('EvoLink uploads all selected references, submits once without approval and stores verified original image',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();
 t.after(()=>rm(root,{recursive:true,force:true}));
 const asset=await store.putImage(png),calls:string[][]=[];let submittedInput:any;
 const cli={run:async(args:string[])=>{calls.push(args);
  if(args[0]==='upload')return {ok:true,state:'done',file_url:`https://example.test/ref-${calls.length}.png`};
  if(args[0]==='generate'){submittedInput=JSON.parse(await readFile(args[args.indexOf('--input-file')+1],'utf8'));return {ok:true,task_id:'task-test-1',quote_id:'quote-test-1',status:'processing',reserved_credits:1};}
  if(args[0]==='tasks')return {ok:true,task_id:'task-test-1',status:'completed',results:[{kind:'image',url:'https://example.test/result.png'}],charged_credits:0.8,charged_usd:0.01};
  if(args[0]==='download'){await writeFile(args[args.indexOf('--output')+1],png);return {ok:true,task_id:'task-test-1'};}
  throw Error('unexpected command');
 }};
 const service=new EvolinkService(store,cli);await service.initialize();t.after(()=>service.shutdown());
 const request={...input(),images:[{key:asset.key,role:'source' as const},{key:asset.key,role:'identity' as const}]};
 await Promise.all([service.submit(request),service.submit(request)]);
 await until(async()=>{await service.query(request.jobId);return (await service.query(request.jobId)).state==='done';});
 assert.equal(calls.filter(c=>c[0]==='generate').length,1);assert.equal(calls.filter(c=>c[0]==='upload').length,2);
 assert.equal(submittedInput.image_urls.length,2);assert.match(submittedInput.prompt,/第1张：画面[\s\S]*第2张：人物身份/);
 const generate=calls.find(c=>c[0]==='generate')!;assert.equal(generate[generate.indexOf('--model')+1],'doubao-seedream-5.5');
 assert.equal(submittedInput.quality,'2K');assert.equal(submittedInput.n,undefined);assert.equal(submittedInput.resolution,undefined);
 assert.ok(calls.find(c=>c[0]==='generate')!.includes('--skip-estimate'));assert.ok(!calls.some(c=>c[0]==='estimate'));
 const job=await service.query(request.jobId);assert.equal(job.outputs?.[0].key,asset.key);assert.equal(job.evolinkReceipt?.chargedCredits,0.8);
 await service.submit(request);assert.equal(calls.filter(c=>c[0]==='generate').length,1);
});
test('ambiguous submission keeps original quote and explicit recovery never calls initial generate again',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();t.after(()=>rm(root,{recursive:true,force:true}));
 const calls:string[][]=[],request=input();const cli={run:async(args:string[])=>{calls.push(args);return args[0]==='generate'?{ok:false,error:{code:'outcome_unknown',message:'receipt lost',details:{quote_id:'original-quote',submission_state:'outcome_unknown'}}}:{ok:true,task_id:'original-task',quote_id:'original-quote',status:'processing'};}};
 const service=new EvolinkService(store,cli);await service.initialize();await service.submit(request);
 await until(async()=>(await service.query(request.jobId)).state==='interrupted');await service.shutdown();
 const restored=new EvolinkService(store,cli);await restored.initialize();t.after(()=>restored.shutdown());
 await restored.submit(request);assert.equal(calls.length,1);
 await restored.query(request.jobId,true);await until(async()=>(await restored.query(request.jobId)).evolinkReceipt?.taskId==='original-task');
 assert.deepEqual(calls[1],['tasks','resume','--quote','original-quote','--json']);assert.equal(calls.filter(c=>c[0]==='generate').length,1);
 const cancelled=await restored.cancel(request.jobId);assert.equal(cancelled.state,'interrupted');assert.match(cancelled.error!,/远端.*取消|取消.*远端/);
});

test('too many selected references fail clearly before any upload or paid generation',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();t.after(()=>rm(root,{recursive:true,force:true}));
 let calls=0;const service=new EvolinkService(store,{run:async()=>{calls++;throw Error('must not call');}});await service.initialize();t.after(()=>service.shutdown());
 const request={...input(),images:Array.from({length:15},()=>({key:'a'.repeat(64),role:'source' as const}))};await service.submit(request);
 await until(async()=>(await service.query(request.jobId)).state==='failed');
 assert.equal(calls,0);assert.match((await service.query(request.jobId)).error!,/10.*参考图/);
});

test('cancelling during an attachment upload never submits generation after that upload returns',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();t.after(()=>rm(root,{recursive:true,force:true}));
 const asset=await store.putImage(png),calls:string[][]=[];let complete!:(v:any)=>void;const upload=new Promise(resolve=>complete=resolve);
 const service=new EvolinkService(store,{run:async args=>{calls.push(args);return upload;}});await service.initialize();
 const request={...input(),images:[{key:asset.key,role:'source' as const}]};await service.submit(request);await until(async()=>calls.length===1);
 assert.equal((await service.cancel(request.jobId)).state,'cancelled');complete({ok:true,state:'done',file_url:'https://example.test/ref.png'});await service.shutdown();
 assert.equal(calls.length,1);assert.equal(calls[0][0],'upload');
});

test('Seedream low tiers submit exact requested size once and download the original without forwarding credentials',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const original=process.env.EVOLINK_API_KEY;process.env.EVOLINK_API_KEY='offline-test';
 t.after(()=>{if(original===undefined)delete process.env.EVOLINK_API_KEY;else process.env.EVOLINK_API_KEY=original;});
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();t.after(()=>rm(root,{recursive:true,force:true}));
 const sizes:string[]=[];
 const service=new EvolinkService(store,{run:async()=>{throw Error('unexpected CLI');}},async (url,init)=>{
  if(String(url)==='https://api.evolink.ai/v1/images/generations'){const body=JSON.parse(String(init?.body));sizes.push(body.quality);assert.equal(body.model,'doubao-seedream-5.5');return Response.json({id:'task-'+sizes.length});}
  if(String(url)==='https://api.evolink.ai/v1/tasks/task-'+sizes.length)return Response.json({id:'task-'+sizes.length,status:'completed',results:['https://cdn.example.test/image']});
  assert.equal(String(url),'https://cdn.example.test/image');assert.equal(new Headers(init?.headers).has('authorization'),false);return new Response(new Uint8Array(png));
 });
 await service.initialize();t.after(()=>service.shutdown());
 for(const resolution of ['1K','1.5K'] as const){
  const request=input();request.options.resolution=resolution;await service.submit(request);
  await until(async()=>(await service.query(request.jobId)).state==='done');await service.submit(request);assert.ok((await service.query(request.jobId)).outputs?.length);
 }
 assert.deepEqual(sizes,['1K','1.5K']);
});

test('unsupported CLI tier without direct key fails before uploading or billing',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const original=process.env.EVOLINK_API_KEY;delete process.env.EVOLINK_API_KEY;
 t.after(()=>{if(original!==undefined)process.env.EVOLINK_API_KEY=original;});
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-evolink-')),store=new LocalStore(root);await store.init();t.after(()=>rm(root,{recursive:true,force:true}));
 const calls:string[][]=[];
 const service=new EvolinkService(store,{run:async args=>{calls.push(args);return {ok:true,parameters:{quality:{enum:['2K','4K']}}};}});
 await service.initialize();t.after(()=>service.shutdown());
 const asset=await store.putImage(png),request={...input(),images:[{key:asset.key,role:'source' as const}]};request.options.resolution='1K';
 await service.submit(request);await until(async()=>(await service.query(request.jobId)).state==='failed');
 assert.deepEqual(calls.map(args=>args[0]),['models']);assert.match((await service.query(request.jobId)).error!,/1K.*EVOLINK_API_KEY/);
});

test('interrupted Gemini response keeps the transport diagnosis across restart and reconciliation never resubmits',async t=>{
 const {EvolinkService}=await import('../native/evolink.ts');
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-gemini-response-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const original=process.env.EVOLINK_API_KEY;process.env.EVOLINK_API_KEY='offline-fixture';
 t.after(()=>{if(original===undefined)delete process.env.EVOLINK_API_KEY;else process.env.EVOLINK_API_KEY=original;});
 const store=new LocalStore(root);await store.init();const asset=await store.putImage(png);
 const request={...input(),kind:'reverse' as const,images:[{key:asset.key,role:'source' as const}]};
 const cli={run:async()=>{throw Error('unexpected CLI call');}};
 let attempts=0;
 const transport=async()=>{attempts++;throw new TypeError('private diagnostic',{cause:{code:'ECONNRESET'}});};
 const first=new EvolinkService(store,cli,transport);await first.initialize();await first.submit(request);
 await until(async()=>(await first.query(request.jobId)).state==='interrupted');await first.shutdown();
 const restored=new EvolinkService(store,cli,transport);await restored.initialize();
 const result=await restored.query(request.jobId,true);await restored.shutdown();
 assert.equal(result.state,'interrupted');assert.match(result.error!,/ECONNRESET/);assert.match(result.error!,/没有可查询的远端任务号/);
 assert.doesNotMatch(result.error!,/private diagnostic/);assert.equal(attempts,1);
});
