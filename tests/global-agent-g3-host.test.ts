import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createG3Fixture} from '../src/background/global-agent-g3-fixture';
import {createLocalQueue} from '../src/background/global-agent-g3-queue';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {Store} from '../src/background/store';
import type {TaskResult,TaskGrant} from '../src/shared/global-agent-g3';
import type {Snapshot} from '../src/shared/types';
const unwrap=<T>(v:TaskResult<T>)=>{assert(v.ok,JSON.stringify(v));return v.value};
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function setup(){
 const f=await createG3Fixture({count:1,unitCost:3}),p=unwrap(await f.host.prepare());
 const g:TaskGrant={taskId:f.taskId,plan:p.plan,scope:p.scope,channel:p.channel,assets:p.assetRefs,maxOutputs:1,maxAttempts:1,unit:p.unit,costCeiling:3,expiresAt:Date.now()+60000,actions:['generate','review']};
 return {f,g};
}
test('ledger and assigned IDs roll back together on failed verification',async()=>{
 const db=new Store('global-agent-g3-fixture-'+crypto.randomUUID());
 const fail=async()=>{assert.fail('bridge must not run')};
 const queue=createLocalQueue(db,async()=>DEFAULT_PREFS,{submit:fail,upload:fail,download:fail,query:fail,cancel:fail});
 const s:Snapshot={mode:'prompt',count:1,batch:'variants',ratio:'3:4',prompt:'synthetic',variables:{},preserve:[]};
 await assert.rejects(queue.enqueue([s,s],jobs=>{
  assert.equal(new Set(jobs.map(j=>j.id)).size,2);
  return [{table:'meta',value:{id:'test-ledger',value:jobs.map(j=>j.id)}},{table:'meta',id:'guard',update:()=>{throw Error('rolled back')}}];
 }),/rolled back/);
 assert.deepEqual(await db.all('jobs'),[]);assert.deepEqual(await db.all('meta'),[]);await db.close();
});
test('only the exact confirmed scope and asset versions can enqueue; duplicate start reads the original',async()=>{
 const {f,g}=await setup();f.setOutcome('shot-01','unknown');
 for(const grant of [null,{...g,assets:[]},{...g,costCeiling:2},{...g,scope:{...g.scope,revision:2}}]){
  if(grant)f.approve(grant);else f.revoke();
  assert.equal((await f.host.start(f.taskId)).ok,false);assert.equal((await f.db.all('jobs')).length,0);
 }
 f.approve(g);
 const [a,b]=await Promise.all([f.host.start(f.taskId),f.host.start(f.taskId)]);
 const id=unwrap(a).attempts[0].jobId;assert.equal(unwrap(b).attempts[0].jobId,id);
 for(let i=0;i<150&&unwrap(await f.host.read(f.taskId)).attempts[0].status!=='interrupted';i++)await delay(20);
 const v=unwrap(await f.host.read(f.taskId));
 assert.equal(v.attempts[0].status,'interrupted');assert.equal(v.submittedUnits,3);
 assert.equal((await f.host.retry(f.taskId,id)).ok,false);
 assert.equal(f.events.filter(e=>e.kind==='submit').length,1);
 f.setScope({...g.scope,sessionId:'other'});
 assert.equal((await f.host.read(f.taskId)).ok,false);
 assert.equal((await f.host.reconcile(f.taskId,id)).ok,false);
 f.setScope(g.scope);assert.equal(unwrap(await f.host.read(f.taskId)).attempts[0].jobId,id);
 await f.db.close();
});
test('revocation after durable enqueue prevents local handoff and spends no units',async()=>{
 const {f,g}=await setup();
 f.approve(g);
 // Pause the second authoritative plan read (immediately before submit), after the first prepared enqueue.
 const originalGet=f.db.get.bind(f.db);
 let arrived!:()=>void,release!:()=>void;
 const atBoundary=new Promise<void>(r=>{arrived=r}),gate=new Promise<void>(r=>{release=r});
 f.db.get=async <K extends Parameters<typeof originalGet>[0]>(table:K,id:string)=>{
  if(table==='images'&&(await f.db.all('jobs')).some(j=>j.nativeId)){
   arrived();await gate;
  }
  return originalGet(table,id);
 };
 await f.host.start(f.taskId);await atBoundary;
 f.revoke();release();
 let view=unwrap(await f.host.read(f.taskId));
 for(let i=0;i<100&&view.attempts[0].status!=='failed';i++){
  await delay(10);view=unwrap(await f.host.read(f.taskId));
 }
 assert.equal(view.attempts[0].status,'failed');assert.equal(view.submittedUnits,0);
 assert.equal(f.events.filter(e=>e.kind==='submit').length,0);await f.db.close();
});
test('missing synthetic quote and edited identity bytes require a new preview',async()=>{
 const f=await createG3Fixture({count:1,unitCost:null});
 assert.deepEqual(await f.host.prepare(),{ok:false,reason:'BLOCKED_MAPPING'});await f.db.close();
 const {f:other,g}=await setup();other.approve(g);
 const image=await other.db.get('images',other.inputAssetId);assert(image);
 await other.db.put('images',{...image,blob:new Blob(['changed'])});
 assert.deepEqual(await other.host.start(other.taskId),{ok:false,reason:'STALE'});
 assert.equal((await other.db.all('jobs')).length,0);await other.db.close();
});
