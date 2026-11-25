import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {JobManager} from '../native/jobs.ts';import {LocalStore} from '../native/storage.ts';import type {JobRunner,RunnerResult} from '../native/codex.ts';import {UncertainResultError} from '../native/types.ts';import type {NativeJob,JobInput} from '../native/types.ts';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
class ControlledRunner implements JobRunner {
  calls:string[]=[];aborted:string[]=[];pending=new Map<string,{resolve:(value:RunnerResult)=>void;reject:(error:Error)=>void}>();
  run(job:NativeJob,_input:JobInput,signal:AbortSignal):Promise<RunnerResult>{this.calls.push(job.id);return new Promise((resolve,reject)=>{this.pending.set(job.id,{resolve,reject});const cancel=()=>{this.aborted.push(job.id);this.pending.delete(job.id);reject(Error('aborted'));};if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});});}
}
async function until(check:()=>boolean){const deadline=Date.now()+3000;while(Date.now()<deadline){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}throw Error('Expected state was not reached');}
test('native jobs run all queued images and reversals, isolate cancellation and remain idempotent',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-jobs-'));const store=new LocalStore(root);await store.init();const asset=await store.putImage(png);const runner=new ControlledRunner();const jobs=new JobManager(store,runner);await jobs.initialize();t.after(async()=>{await jobs.shutdown();await rm(root,{recursive:true,force:true});});
 const input=(kind:'generate'|'reverse'):JobInput=>({jobId:randomUUID(),kind,prompt:'测试',ratio:'1:1',images:[{key:asset.key,role:'source'}]});
 const [g1,g2,g3,g4]=Array.from({length:4},()=>input('generate'));const [r1,r2,r3]=Array.from({length:3},()=>input('reverse'));
 const batch=[g1,g2,g3,g4,r1,r2,r3];
 for(const value of batch)await jobs.submit(value);await until(()=>runner.calls.length===batch.length);
 assert.deepEqual(batch.map(value=>jobs.query(value.jobId).state),Array(7).fill('running'));assert.equal(runner.calls.length,7);
 assert.equal(JSON.parse(await readFile(store.jobPath(g1.jobId),'utf8')).job.state,'running');
 await jobs.submit(g1);await jobs.submit(g4);assert.equal(runner.calls.filter(x=>x===g1.jobId).length,1);assert.equal(runner.calls.filter(x=>x===g4.jobId).length,1);
 await jobs.cancel(g2.jobId);assert.equal(jobs.query(g2.jobId).state,'cancelled');assert.deepEqual(runner.aborted,[g2.jobId]);
 assert.deepEqual([g1,g3,g4,r1,r2,r3].map(value=>jobs.query(value.jobId).state),Array(6).fill('running'));
 await jobs.submit(g2);assert.equal(runner.calls.filter(x=>x===g2.jobId).length,1);
 runner.pending.get(g1.jobId)!.resolve({outputs:[asset]});await until(()=>jobs.query(g1.jobId).state==='done');
 assert.deepEqual([g3,g4].map(value=>jobs.query(value.jobId).state),Array(2).fill('running'));assert.deepEqual(runner.aborted,[g2.jobId]);
 await jobs.submit(g1);assert.equal(runner.calls.filter(x=>x===g1.jobId).length,1);
 await jobs.cancel(r3.jobId);assert.deepEqual(runner.aborted,[g2.jobId,r3.jobId]);assert.equal(jobs.query(r2.jobId).state,'running');
 runner.pending.get(g4.jobId)!.resolve({text:'I made an image'});await until(()=>jobs.query(g4.jobId).state==='failed');assert.match(jobs.query(g4.jobId).error!,/真实图片/);
 runner.pending.get(r1.jobId)!.resolve({text:'红色球体，白色背景'});await until(()=>jobs.query(r1.jobId).state==='done'&&jobs.checks.reverse?.status==='passed');assert.equal(jobs.checks.reverse?.status,'passed');
 await jobs.submit(r1);await jobs.submit(r3);assert.equal(runner.calls.filter(x=>x===r1.jobId).length,1);assert.equal(runner.calls.filter(x=>x===r3.jobId).length,1);assert.equal(jobs.query(r2.jobId).state,'running');
});
test('simultaneous submissions are not rejected by a waiting-task count cap',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-batch-'));const store=new LocalStore(root);const runner=new ControlledRunner();const jobs=new JobManager(store,runner);await jobs.initialize();t.after(async()=>{await jobs.shutdown();await rm(root,{recursive:true,force:true});});
 const inputs:JobInput[]=Array.from({length:101},()=>({jobId:randomUUID(),kind:'generate',prompt:'test',ratio:'1:1',images:[]}));
 const submissions=await Promise.allSettled(inputs.map(input=>jobs.submit(input)));assert.equal(submissions.filter(result=>result.status==='rejected').length,0);
 await until(()=>runner.calls.length===inputs.length);assert.equal(jobs.counts().running,inputs.length);assert.equal(new Set(runner.calls).size,inputs.length);
});
test('recovery interrupts all three running image jobs without replaying provider calls',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-recovery-'));const store=new LocalStore(root);await store.init();const inputs:JobInput[]=Array.from({length:3},()=>({jobId:randomUUID(),kind:'generate',prompt:'test',ratio:'1:1',images:[]}));
 for(const input of inputs)await store.saveJob({protocol:1,input,job:{id:input.jobId,kind:'generate',state:'running',stage:'生成中',createdAt:Date.now()}});
 const runner=new ControlledRunner();const jobs=new JobManager(store,runner);await jobs.initialize();t.after(async()=>{await jobs.shutdown();await rm(root,{recursive:true,force:true});});
 for(const input of inputs){assert.equal(jobs.query(input.jobId).state,'interrupted');await jobs.submit(input);assert.equal(JSON.parse(await readFile(store.jobPath(input.jobId),'utf8')).job.state,'interrupted');}assert.equal(runner.calls.length,0);
});
test('an unknown provider result remains interrupted and duplicate submit never replays it',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-unknown-'));const store=new LocalStore(root);const runner=new ControlledRunner();const jobs=new JobManager(store,runner);await jobs.initialize();t.after(async()=>{await jobs.shutdown();await rm(root,{recursive:true,force:true});});const input:JobInput={jobId:randomUUID(),kind:'generate',prompt:'photo',ratio:'1:1',images:[]};await jobs.submit(input);await until(()=>runner.calls.length===1);runner.pending.get(input.jobId)!.reject(new UncertainResultError('provider closed after submit'));await until(()=>jobs.query(input.jobId).state==='interrupted');await jobs.submit(input);assert.equal(runner.calls.length,1);assert.equal(jobs.query(input.jobId).state,'interrupted');
});
