import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {makeSnapshot,jobFingerprint} from '../src/shared/domain';
import {cleanPrefs} from '../src/background/backup';
const tick=()=>new Promise(r=>setTimeout(r,40));
test('provider is validated, defaults to Codex and is frozen independently of future preferences',()=>{
 const p=structuredClone(DEFAULT_PREFS);const request={kind:'generate' as const,mode:'prompt' as const,prompt:'蓝色陶瓷球'};
 const a=makeSnapshot(request,[],[],p,[]);assert.equal(a.provider,'codex');p.quick.provider='chatgpt';const b=makeSnapshot(request,[],[],p,[]);assert.equal(b.provider,'chatgpt');assert.equal(a.provider,'codex');assert.notEqual(jobFingerprint('generate',a),jobFingerprint('generate',b));
 assert.equal(cleanPrefs(p).quick.provider,'chatgpt');assert.throws(()=>makeSnapshot({...request,provider:'other' as any},[],[],p,[]),/通道/);
});
test('failed provider switch keeps the frozen recipe and picture order, creates only one child and never reuses changed global settings',async()=>{
 const db=new Store('provider-'+crypto.randomUUID());const calls:{provider:string;prompt:string}[]=[];let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const bridge=(provider:string):JobBridge=>({upload:async()=>'',download:async()=>new Blob(),submit:async(id,kind,prompt)=>{calls.push({provider,prompt});if(provider==='chatgpt')await gate;return {id,kind,state:'failed',stage:'failed',createdAt:1,error:'known failure'};},query:async(id)=>({id,kind:'generate',state:'failed',stage:'failed',createdAt:1,error:'known failure'}),cancel:async(id)=>({id,kind:'generate',state:'cancelled',stage:'cancelled',createdAt:1})});
 const p=structuredClone(DEFAULT_PREFS),manager=new JobManager(db,bridge('codex'),async()=>p,bridge('chatgpt'));
 try{const [original]=await manager.create({kind:'generate',mode:'prompt',prompt:'蓝色陶瓷球',preserveFrom:{identity:[],reference:[]}});await tick();p.quick.provider='chatgpt';p.quick.modifications='不要带入新的全局内容';
 const [a,b]=await Promise.all([manager.switchProvider(original.id,'chatgpt'),manager.switchProvider(original.id,'chatgpt')]);assert.equal(a[0].id,b[0].id);
 const originalAttempt=(await db.get('jobs',original.id))!.nativeId!;
 assert.deepEqual(await manager.checkSwitch(original.id,originalAttempt,'chatgpt'),{state:'recorded',jobId:a[0].id});
 assert.deepEqual(await manager.checkSwitch(original.id,'different','chatgpt'),{state:'unknown'});
 await tick();assert.deepEqual(calls.map(c=>c.provider),['codex','chatgpt']);assert.match(calls[1].prompt,/蓝色陶瓷球/);assert.doesNotMatch(calls[1].prompt,/不要带入/);assert.equal((await db.get('jobs',original.id))?.status,'failed');assert.equal(a[0].retryOf,original.id);assert.equal(a[0].snapshot.provider,'chatgpt');
 }finally{release();await tick();await db.close();}
});
test('switching a task with an uncertain remote outcome cannot submit it again',async()=>{
 const db=new Store('provider-'+crypto.randomUUID());const bridge={query:async()=>({state:'running'})} as unknown as JobBridge;const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS,bridge);
 await db.put('jobs',{id:'old',kind:'generate',groupId:'g',status:'failed',stage:'failed',createdAt:1,updatedAt:1,index:0,resultIds:[],nativeId:'remote',snapshot:{provider:'codex',mode:'prompt',ratio:'1:1',count:1,batch:'variants',prompt:'ball',variables:{},preserve:[]}});
 await assert.rejects(()=>manager.switchProvider('old','chatgpt'),/核对/);assert.equal((await db.all('jobs')).length,1);await db.close();
});

test('switch recovers an already completed original reverse without starting a new channel',async()=>{
 const db=new Store('switch-reverse-'+crypto.randomUUID());
 try{
  let queries=0;
  const bridge={query:async(id:string)=>{queries++;return {id,state:'done',text:'原尝试的构图'};}} as unknown as JobBridge;
  const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS,bridge);
  await db.put('jobs',{id:'reverse',kind:'reverse',groupId:'g',status:'failed',stage:'failed',createdAt:1,updatedAt:1,index:0,resultIds:[],nativeReverseId:'old-attempt',snapshot:{provider:'codex',mode:'reference',ratio:'1:1',count:1,batch:'variants',prompt:'',variables:{},preserve:[]}});
  await assert.rejects(manager.switchProvider('reverse','chatgpt','other-attempt'),/尝试号/);
  const [result]=await manager.switchProvider('reverse','chatgpt','old-attempt');
  assert.equal(result.reversePrompt,'原尝试的构图');assert.equal(result.status,'done');
  assert.equal((await manager.checkSwitch('reverse','old-attempt','chatgpt')).state,'original-completed');
  assert.equal((await db.all('jobs')).length,1);assert.equal(queries,1);
 }finally{await db.close();}
});
