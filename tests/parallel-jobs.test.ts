import 'fake-indexeddb/auto';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {Store} from '../src/background/store';import {JobManager} from '../src/background/jobs';import type {NativeClient} from '../src/background/native';import {DEFAULT_PREFS} from '../src/shared/defaults';
const deferred=()=>{let resolve!:(value:any)=>void;const promise=new Promise<any>(r=>{resolve=r;});return{promise,resolve};};
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<250;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('Expected state not reached');};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close(){}});(globalThis as any).OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
const done={state:'done',outputs:[{key:'out',mime:'image/png',size:png.length}]};
async function fixture(name='parallel-'+crypto.randomUUID()){const db=new Store(name);await db.seed();for(const id of ['source','face'])await db.saveAsset({id,name:id,kind:'source',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id]),thumb:new Blob(['thumb'])});await db.put('cards',{id:'card',name:'人物',tags:[],description:'',sourceIds:['face'],mainSourceId:'face',versions:[],createdAt:1,updatedAt:1});return db;}

test('all independent images start in parallel and cancelling one leaves others running',async()=>{
 const db=await fixture();const calls:any[]=[];const waits=new Map<string,ReturnType<typeof deferred>>();
 const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);waits.set(args[0],deferred());return{};},query:async(id:string)=>waits.get(id)!.promise,cancel:async(id:string)=>{waits.get(id)!.resolve({state:'cancelled'});return{state:'cancelled'};},download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const jobs=await manager.create({kind:'generate',mode:'prompt',prompt:'photo',count:4});
 try{await until(async()=>calls.length===4);assert.equal((await db.all('jobs')).filter(j=>j.status==='generating').length,4);await manager.cancel(jobs[0].id);await until(async()=>(await db.get('jobs',jobs[0].id))?.status==='cancelled');for(const j of jobs.slice(1))assert.equal((await db.get('jobs',j.id))?.status,'generating');for(const call of calls.slice(1))waits.get(call[0])!.resolve(done);await until(async()=>(await db.all('jobs')).filter(j=>j.status==='done').length===3);const stopped=await db.get('jobs',jobs[0].id);assert.ok(stopped?.finishedAt);assert.ok((await db.get('jobs',jobs[1].id))?.startedAt);}finally{for(const wait of waits.values())wait.resolve(done);await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('retry persists a new queue time while creation history and progress updates keep their original meaning',async()=>{
 const name='retry-persist-'+crypto.randomUUID(),db=await fixture(name);const first=deferred(),second=deferred();const submitted:string[]=[];
 const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(id:string)=>{submitted.push(id);},query:async(id:string)=>id===submitted[0]?first.promise:second.promise,download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [created]=await manager.create({kind:'generate',mode:'prompt',prompt:'queue timestamp test'});
 try{
  assert.equal(created.queuedAt,created.createdAt);await until(async()=>submitted.length===1);first.resolve({state:'failed',error:'test service failure'});await until(async()=>(await db.get('jobs',created.id))?.status==='failed');
  const stopped=await db.get('jobs',created.id);await manager.retry(created.id);await until(async()=>submitted.length===2);const running=(await db.get('jobs',created.id))!;
  assert.ok(running.queuedAt!>stopped!.queuedAt!);assert.equal(running.createdAt,created.createdAt);assert.equal(running.status,'generating');assert.equal(running.id,created.id);
  const queuedAt=running.queuedAt;second.resolve(done);await until(async()=>(await db.get('jobs',created.id))?.status==='done');assert.equal((await db.get('jobs',created.id))?.queuedAt,queuedAt);
  await db.close();const reopened=new Store(name);try{assert.equal((await reopened.get('jobs',created.id))?.queuedAt,queuedAt);}finally{await reopened.close();}
 }finally{first.resolve({state:'failed',error:'test closed'});second.resolve(done);await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('a quick batch shares one reverse and then starts every image concurrently',async()=>{
 const db=await fixture();const calls:any[]=[];const reverse=deferred();const generation=deferred();const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async(id:string)=>calls.find(call=>call[0]===id)?.[1]==='reverse'?reverse.promise:generation.promise,download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);await manager.create({kind:'quick',mode:'reference',sourceId:'source',characterId:'card',count:3});
 try{await until(async()=>calls.length>0);await new Promise(r=>setTimeout(r,30));assert.deepEqual(calls.map(c=>c[1]),['reverse']);assert.equal((await db.all('jobs')).filter(j=>j.status==='queued'&&/同组反推/.test(j.stage)).length,2);reverse.resolve({state:'done',text:'同一份新配方'});await until(async()=>calls.filter(c=>c[1]==='generate').length===3);assert.equal(calls.filter(c=>c[1]==='reverse').length,1);for(const call of calls.filter(c=>c[1]==='generate'))assert.match(call[2],/同一份新配方/);generation.resolve(done);await until(async()=>(await db.all('jobs')).every(j=>j.status==='done'));}finally{reverse.resolve({state:'done',text:'配方'});generation.resolve(done);await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('an uncertain shared reverse blocks only its batch until reconciliation, without another provider call',async()=>{
 const db=await fixture();const calls:any[]=[];let uncertain=true;const generation=deferred();const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async(id:string)=>{if(calls.find(call=>call[0]===id)?.[1]==='reverse'){if(uncertain)throw Error('port disconnected');return {state:'done',text:'核对恢复的配方'};}return generation.promise;},download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const jobs=await manager.create({kind:'quick',mode:'reference',sourceId:'source',characterId:'card',count:3});
 try{await until(async()=>(await db.get('jobs',jobs[0].id))?.status==='interrupted');await new Promise(r=>setTimeout(r,30));assert.equal(calls.length,1);assert.equal((await db.get('jobs',jobs[1].id))?.status,'queued');await manager.create({kind:'generate',mode:'prompt',prompt:'another scene'});await until(async()=>calls.filter(c=>c[1]==='generate').length===1);uncertain=false;await manager.reconcile(jobs[0].id);await until(async()=>calls.filter(c=>c[1]==='generate').length===3);assert.equal(calls.filter(c=>c[1]==='reverse').length,1);generation.resolve(done);await until(async()=>(await db.all('jobs')).filter(j=>j.status==='done').length===3);}finally{uncertain=false;generation.resolve(done);await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('a failed shared reverse fails the waiting siblings and only an explicit retry starts another reverse',async()=>{
 const db=await fixture();const calls:any[]=[];let failReverse=true;const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async(id:string)=>calls.find(call=>call[0]===id)?.[1]==='reverse'?(failReverse?{state:'failed',error:'service rejected'}:{state:'done',text:'重试后的共享配方'}):done,download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const jobs=await manager.create({kind:'quick',mode:'reference',sourceId:'source',characterId:'card',count:3});
 try{await until(async()=>(await db.all('jobs')).every(j=>j.status==='failed'));assert.equal(calls.length,1);assert.match((await db.get('jobs',jobs[1].id))!.stage,/同组反推失败/);failReverse=false;await manager.retry(jobs[1].id);await until(async()=>(await db.get('jobs',jobs[1].id))?.status==='done');assert.deepEqual(calls.map(c=>c[1]),['reverse','reverse','generate']);assert.equal((await db.get('jobs',jobs[2].id))?.status,'failed');await manager.retry(jobs[2].id);await until(async()=>(await db.get('jobs',jobs[2].id))?.status==='done');assert.equal(calls.filter(c=>c[1]==='reverse').length,2);}finally{await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('cancelling the shared reverse leader keeps a just-completed recipe when its old wait loop exits',async()=>{
 const db=await fixture();const calls:any[]=[];let closing=false;const generation=deferred();const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async(id:string)=>closing?{state:'failed',error:'fixture closed'}:calls.find(call=>call[0]===id)?.[1]==='reverse'?{state:'running',stage:'反推处理中'}:generation.promise,cancel:async()=>({state:'done',text:'已完成的共享配方'}),download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const jobs=await manager.create({kind:'quick',mode:'reference',sourceId:'source',characterId:'card',count:3});
 try{await until(async()=>(await db.get('jobs',jobs[0].id))?.stage==='反推处理中');await manager.cancel(jobs[0].id);assert.equal((await db.get('jobs',jobs[0].id))?.reversePrompt,'已完成的共享配方');await new Promise(r=>setTimeout(r,1300));assert.equal((await db.get('jobs',jobs[0].id))?.reversePrompt,'已完成的共享配方');await until(async()=>calls.filter(call=>call[1]==='generate').length===2);assert.equal(calls.filter(call=>call[1]==='reverse').length,1);generation.resolve(done);await until(async()=>(await db.all('jobs')).filter(j=>j.status==='done').length===2);assert.equal((await db.get('jobs',jobs[0].id))?.status,'cancelled');}finally{closing=true;generation.resolve(done);await new Promise(r=>setTimeout(r,1300));await db.close();}
});
