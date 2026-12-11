import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager} from '../src/background/jobs';
import {NativeClient} from '../src/background/native';
import {DEFAULT_PREFS} from '../src/shared/defaults';
const tick=()=>new Promise(r=>setTimeout(r,30));
const make=async()=>{const db=new Store('jobs-'+crypto.randomUUID());await db.seed();await db.saveAsset({id:'s',kind:'source',name:'sample',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x'],{type:'image/png'}),thumb:new Blob(['x'],{type:'image/webp'})});return db;};
test('rapid duplicate submissions reuse one group and snapshots stay stable',async()=>{
 const db=await make();let release!:()=>void;const blocked=new Promise<void>(r=>release=r);
 const bridge={upload:async()=>{await blocked;return 'hash'},submit:async()=>({}),query:async()=>({state:'failed',error:'test'})} as unknown as NativeClient;
 const p=structuredClone(DEFAULT_PREFS);p.quick.mode='prompt';const manager=new JobManager(db,bridge,async()=>p);
 const [a,b]=await Promise.all([manager.create({kind:'reverse',sourceId:'s'}),manager.create({kind:'reverse',sourceId:'s'})]);assert.equal(a[0].id,b[0].id);p.quick.mode='reference';assert.equal((await db.get('jobs',a[0].id))!.snapshot.mode,'prompt');release();await tick();await db.close();
});
test('disconnect does not submit the generation again and startup marks uncertainty',{timeout:10000},async t=>{
 const db=await make();
 t.after(()=>db.close());
 let submitted=0;
 let releaseDisconnect!:()=>void;
 // Hold the simulated disconnect until the observer knows the original job ID.
 const disconnect=new Promise<void>(resolve=>releaseDisconnect=resolve);
 const bridge={
  upload:async()=>'',
  submit:async()=>{submitted++;await disconnect;throw new Error('port disconnected');},
  query:async()=>{throw new Error('disconnected');},
 } as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const [j]=await manager.create({kind:'generate',sourceId:'s',prompt:'photo'});
 await new Promise<void>((resolve,reject)=>{
  manager.onChange=()=>{
   void db.get('jobs',j.id).then(current=>{
    if(current?.status==='interrupted')resolve();
   },reject);
  };
  releaseDisconnect();
 });
 manager.onChange=()=>{};
 assert.equal(submitted,1);
 assert.equal((await db.get('jobs',j.id))!.status,'interrupted');
 await assert.rejects(()=>manager.retry(j.id),/核对/);
 assert.equal(submitted,1);
 await db.put('jobs',{...j,id:'stale',status:'generating'});
 await manager.recover();
 assert.equal((await db.get('jobs','stale'))!.status,'interrupted');
 assert.equal(submitted,1);
});
test('cancel one preparing child preserves its parallel siblings and never submits the cancelled child',async()=>{
 const db=await make();let release!:()=>void,submitted=0;const wait=new Promise<void>(r=>release=r);
 const bridge={upload:async()=>{await wait;return 'hash'},submit:async()=>{submitted++;return{};},query:async()=>({state:'failed',error:'known failure'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const list=await manager.create({kind:'generate',sourceId:'s',prompt:'photo',count:3});await tick();await manager.cancel(list[1].id);assert.equal((await db.get('jobs',list[1].id))!.status,'cancelled');assert.equal((await db.get('jobs',list[2].id))!.status,'loading');release();await new Promise(r=>setTimeout(r,80));assert.equal((await db.all('jobs')).length,3);assert.equal(submitted,2);await db.close();
});
test('an unconfirmed cancel remains interrupted after the running loop unwinds',async()=>{
 const db=await make();let submitted=0;const bridge={upload:async()=>'',submit:async()=>{submitted++;return{}},query:async()=>({state:'running',stage:'working'}),cancel:async()=>{throw new Error('port disconnected')}} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [j]=await manager.create({kind:'generate',sourceId:'s',prompt:'photo'});await tick();await manager.cancel(j.id);await new Promise(r=>setTimeout(r,1300));assert.equal((await db.get('jobs',j.id))!.status,'interrupted');await assert.rejects(()=>manager.retry(j.id),/核对/);assert.equal(submitted,1);await db.close();
});
