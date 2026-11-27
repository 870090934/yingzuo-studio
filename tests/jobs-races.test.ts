import 'fake-indexeddb/auto';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {Store} from '../src/background/store';import {JobManager} from '../src/background/jobs';import type {NativeClient} from '../src/background/native';import {DEFAULT_PREFS} from '../src/shared/defaults';
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close:()=>{}});(globalThis as any).OffscreenCanvas=class{getContext(){return {drawImage:()=>{}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
const deferred=<T>()=>{let resolve!:(x:T)=>void,reject!:(e:Error)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<100;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('state timeout');};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
for(const lateError of [true,false])test(lateError?'late cancel failure cannot overwrite a completed result':'simultaneous completion paths persist exactly one creation',async()=>{
 const db=new Store('race-'+crypto.randomUUID());await db.seed();const poll=deferred<any>(),cancel=deferred<any>();let downloads=0,queries=0;
 const done={state:'done',outputs:[{key:'image-key',mime:'image/png',size:1}]};
 const bridge={submit:async()=>({}),query:async()=>{queries++;return poll.promise},cancel:async()=>cancel.promise,download:async()=>{downloads++;await new Promise(r=>setTimeout(r,30));return new Blob([PNG],{type:'image/png'});}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [j]=await manager.create({kind:'generate',mode:'prompt',prompt:'photo'});await until(async()=>queries>0);const cancelling=manager.cancel(j.id);poll.resolve(done);
 if(lateError){await until(async()=>(await db.get('jobs',j.id))?.status==='done');cancel.reject(Error('port disconnected'));}else cancel.resolve(done);
 await cancelling;await until(async()=>(await db.get('jobs',j.id))?.status==='done');const result=await db.get('jobs',j.id);assert.equal(result!.resultIds.length,1);assert.equal((await db.all('assets')).length,1);assert.equal((await db.all('creations')).length,1);assert.equal(downloads,1);await db.close();
});
test('retry waits for the cancelled execution to exit before requeueing',async()=>{
 const db=new Store('retry-race-'+crypto.randomUUID());await db.seed();const poll=deferred<any>();let submitted=0,queries=0;
 const bridge={submit:async()=>{submitted++;return{}},query:async()=>{queries++;if(queries===1)return poll.promise;return {state:submitted===1?'cancelled':'done',text:'新的反推结果'};},cancel:async()=>({state:'cancelled'}),upload:async()=>''} as unknown as NativeClient;
 await db.saveAsset({id:'s',kind:'source',name:'s',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['x'])});
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [j]=await manager.create({kind:'reverse',sourceId:'s'});await until(async()=>queries===1);await manager.cancel(j.id);const retry=manager.retry(j.id);await new Promise(r=>setTimeout(r,10));assert.equal(submitted,1);poll.resolve({state:'cancelled'});await retry;await until(async()=>(await db.get('jobs',j.id))?.status==='done');assert.equal(submitted,2);await db.close();
});
test('execution status updates preserve a task hidden by the user',async()=>{
 const db=new Store('hidden-'+crypto.randomUUID());await db.seed();const poll=deferred<any>();let queries=0;const bridge={submit:async()=>({}),query:async()=>{queries++;return poll.promise;}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [j]=await manager.create({kind:'generate',mode:'prompt',prompt:'photo'});await until(async()=>queries>0);await db.mutate('jobs',j.id,x=>({...x!,hidden:true}));poll.resolve({state:'failed',error:'fixture'});await until(async()=>(await db.get('jobs',j.id))?.status==='failed');assert.equal((await db.get('jobs',j.id))?.hidden,true);await db.close();
});

for(const uncertain of [false,true])test(uncertain?'a late running poll cannot reactivate a job after an unconfirmed cancel':'a late running poll cannot reactivate a confirmed cancelled job',async()=>{
 const db=new Store('cancel-progress-'+crypto.randomUUID());await db.seed();const poll=deferred<any>();let queries=0;
 const bridge={submit:async()=>({}),query:async()=>{queries++;return poll.promise;},cancel:async()=>{if(uncertain)throw Error('port disconnected');return {state:'cancelled'};}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [job]=await manager.create({kind:'generate',mode:'prompt',prompt:'cancellation state test'});
 try{
  await until(async()=>queries===1);await manager.cancel(job.id);
  const stopped=(await db.get('jobs',job.id))!;assert.equal(stopped.status,uncertain?'interrupted':'cancelled');
  poll.resolve({state:'running',stage:'late provider progress',serviceUrl:'https://chatgpt.com/c/test'});
  await new Promise(r=>setTimeout(r,40));const after=(await db.get('jobs',job.id))!;
  assert.equal(after.status,stopped.status);assert.equal(after.stage,stopped.stage);assert.equal(after.finishedAt,stopped.finishedAt);
 }finally{poll.resolve({state:'cancelled'});await new Promise(r=>setTimeout(r,1250));await db.close();}
});

test('a provider-confirmed cancellation is not displayed as failure',async()=>{
 const db=new Store('provider-cancel-'+crypto.randomUUID());await db.seed();
 const bridge={submit:async()=>({}),query:async()=>({state:'cancelled',stage:'已取消'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [job]=await manager.create({kind:'generate',mode:'prompt',prompt:'provider cancellation'});
 try{await until(async()=>['failed','cancelled'].includes((await db.get('jobs',job.id))?.status??''));assert.equal((await db.get('jobs',job.id))?.status,'cancelled');}finally{await db.close();}
});

test('cancel waits for provider acknowledgement before claiming the task is cancelled',async()=>{
 const db=new Store('cancel-ack-'+crypto.randomUUID());await db.seed();const poll=deferred<any>(),ack=deferred<any>();let queries=0,cancelCalls=0;
 const bridge={submit:async()=>({}),query:async()=>{queries++;return poll.promise;},cancel:async()=>{cancelCalls++;return ack.promise;}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [job]=await manager.create({kind:'generate',mode:'prompt',prompt:'await cancel acknowledgement'});
 let cancellation:Promise<void>|undefined;
 try{
  await until(async()=>queries===1);cancellation=manager.cancel(job.id);await until(async()=>cancelCalls===1);
  poll.resolve({state:'running',stage:'old progress'});await new Promise(r=>setTimeout(r,1250));
  const pending=(await db.get('jobs',job.id))!;assert.equal(pending.status,'generating');assert.match(pending.stage,/正在取消/);
  ack.reject(Error('port disconnected'));await cancellation;await until(async()=>(await db.get('jobs',job.id))?.status==='interrupted');
 }finally{ack.resolve({state:'cancelled'});poll.resolve({state:'cancelled'});await cancellation;await new Promise(r=>setTimeout(r,40));await db.close();}
});

test('reconciling a waiting web job requests predecessor readback without waiting for its blocked execution to finish',async()=>{
 const db=new Store('reconcile-waiting-'+crypto.randomUUID());await db.seed();const checks:boolean[]=[];let stopped=false;
 const web={submit:async()=>({}),query:async(_id:string,recover=false)=>{checks.push(recover);return {state:stopped?'cancelled':'queued',stage:'等待此专用对话的上一任务完成',waitingForTaskId:stopped?undefined:'previous-remote'};},cancel:async()=>{stopped=true;return {state:'cancelled'};}} as unknown as NativeClient;
 const manager=new JobManager(db,{} as NativeClient,async()=>DEFAULT_PREFS,web);const [job]=await manager.create({kind:'generate',provider:'chatgpt',mode:'prompt',prompt:'queued readback'});
 try{
  await until(async()=>!!(await db.get('jobs',job.id))?.waitingForService);
  assert.equal((await db.get('jobs',job.id) as any)?.waitingForTaskId,'previous-remote','the UI must be able to locate the actual blocking task');
  void manager.reconcile(job.id);await until(async()=>checks.includes(true));
  assert.equal((await db.get('jobs',job.id))?.status,'generating');
 }finally{await manager.cancel(job.id);await new Promise(r=>setTimeout(r,1300));await db.close();}
});

test('a delayed reconciliation cannot put a task back in progress after cancellation was confirmed',async()=>{
 const db=new Store('cancel-reconcile-'+crypto.randomUUID());await db.seed();const poll=deferred<any>();let queries=0,cancelled=false;const states:string[]=[];
 const bridge={submit:async()=>({}),query:async()=>{queries++;return cancelled?{state:'cancelled'}:poll.promise;},cancel:async()=>{cancelled=true;return {state:'cancelled'};}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 await db.put('jobs',{id:'reconcile-cancel',groupId:'g',kind:'generate',status:'interrupted',stage:'待核对',snapshot:{provider:'codex'} as any,index:0,createdAt:1,updatedAt:1,nativeId:'old-remote',resultIds:[]});
 let readback:Promise<void>|undefined;const reads:Promise<void>[]=[];
 try{
  readback=manager.reconcile('reconcile-cancel');await until(async()=>queries===1);await manager.cancel('reconcile-cancel');
  manager.onChange=()=>{reads.push(db.get('jobs','reconcile-cancel').then(j=>{if(j)states.push(j.status);}));};
  poll.resolve({state:'queued',stage:'old queued response'});await readback;await new Promise(r=>setTimeout(r,30));await Promise.all(reads);
  assert.ok(states.every(state=>state==='cancelled'),'a cancelled task must never emit an active state: '+states.join(','));
  assert.equal((await db.get('jobs','reconcile-cancel'))?.status,'cancelled');
 }finally{poll.resolve({state:'cancelled'});await readback;await new Promise(r=>setTimeout(r,50));await db.close();}
});

test('explicit reconciliation can confirm an earlier uncertain cancellation',async()=>{
 const db=new Store('cancel-confirm-'+crypto.randomUUID());await db.seed();
 const bridge={cancel:async()=>{throw Error('网页未确认停止，取消结果待核对');},query:async()=>({state:'cancelled',stage:'已确认停止'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 await db.put('jobs',{id:'uncertain-cancel',groupId:'g',kind:'generate',status:'interrupted',stage:'待核对',snapshot:{provider:'codex'} as any,index:0,createdAt:1,updatedAt:1,nativeId:'old-remote',resultIds:[]});
 try{await manager.cancel('uncertain-cancel');assert.equal((await db.get('jobs','uncertain-cancel'))?.status,'interrupted');await manager.reconcile('uncertain-cancel');assert.equal((await db.get('jobs','uncertain-cancel'))?.status,'cancelled');}finally{await db.close();}
});

test('continuation batches validate atomically and enqueue independent image groups',async()=>{
 const db=new Store('continuation-'+crypto.randomUUID());await db.seed();
 try{
  const manager=new JobManager(db,{} as NativeClient,async()=>DEFAULT_PREFS);
  Object.defineProperty(manager,'pump',{value:async()=>{}});
  await db.write([{table:'images',value:{id:'photo',blob:new Blob([PNG])}},{table:'creations',value:{id:'parent',assetId:'photo',snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'original',variables:{},preserve:[]}}}]);
  const first={kind:'generate',operation:'create',parentCreationId:'parent',mode:'reference',prompt:'晨光',count:2} as const;
  const second={...first,prompt:'夜景',count:3,batch:'series' as const};
  await assert.rejects(manager.continueMany([first,{...second,templateId:'missing'}]));
  assert.equal((await db.all('jobs')).length,0);
  const jobs=await manager.continueMany([first,second]);
  assert.equal(jobs.length,5);
  assert.deepEqual(jobs.map(j=>j.index),[0,1,0,1,2]);
  assert.equal(new Set(jobs.map(j=>j.groupId)).size,2);
  assert.deepEqual(jobs.map(j=>j.snapshot.count),[2,2,3,3,3]);
  assert.match(jobs[0].snapshot.prompt,/晨光/);assert.match(jobs[2].snapshot.prompt,/夜景/);
  assert.equal(jobs[2].snapshot.batch,'series');
  assert.deepEqual((await manager.continueMany([first,second])).map(j=>j.id),jobs.map(j=>j.id));
 }finally{await db.close();}
});

test('standalone reverse keeps a completed response on original-attempt cancellation; mismatched readback never contacts the bridge',async()=>{
 const db=new Store('cancel-origin-'+crypto.randomUUID());await db.seed();
 const observed:string[]=[];
 const bridge={cancel:async(id:string)=>{observed.push(id);return {state:'done',text:'保留原反推结果'};},
  query:async(id:string)=>{observed.push(id);return {state:'done',text:'原号核对完成'};}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const snapshot={mode:'reference' as const,ratio:'auto' as const,count:1,batch:'variants' as const,prompt:'',variables:{},preserve:[]};
 const record={id:'reverse-job',groupId:'group',kind:'reverse' as const,status:'interrupted' as const,stage:'待核对',snapshot,index:0,
  nativeReverseId:'first-attempt',createdAt:1,updatedAt:1,resultIds:[]};
 try{
  await db.put('jobs',record);
  await assert.rejects(manager.cancel(record.id,'other-attempt'),/尝试号/);
  await assert.rejects(manager.reconcile(record.id,'other-attempt'),/尝试号/);
  assert.deepEqual(observed,[]);
  await manager.cancel(record.id,record.nativeReverseId);
  assert.equal((await db.get('jobs',record.id))?.status,'done');
  assert.equal((await db.get('jobs',record.id))?.reversePrompt,'保留原反推结果');
  await db.put('jobs',{...record,id:'next-job',nativeReverseId:'second-attempt'});
  await manager.reconcile('next-job','second-attempt');
  assert.equal((await db.get('jobs','next-job'))?.status,'done');
  assert.deepEqual(observed,['first-attempt','second-attempt']);
 }finally{await db.close();}
});
