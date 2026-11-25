import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jobProgress} from '../src/shared/progress';
import type {Job} from '../src/shared/types';
const job:Job={id:'job',groupId:'group',kind:'quick',status:'generating',stage:'生成中',snapshot:{mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'photo',variables:{},preserve:[]},index:0,createdAt:1000,updatedAt:2000,startedAt:1000,phaseStartedAt:2000,progressPhase:'generating',resultIds:[]};
test('estimated progress rises with elapsed stage time but never reaches completion before a saved result',()=>{
 const start=jobProgress(job,2000),later=jobProgress(job,152000),long=jobProgress(job,999999999);assert.ok(later.value>start.value);assert.ok(long.value<=94);assert.equal(long.estimated,true);assert.match(later.label,/估算/);assert.ok(jobProgress({...job,progressPhase:'saving'},999999999).value<100);assert.deepEqual(jobProgress({...job,status:'done',resultIds:['output'],finishedAt:302000},999999999),{value:100,estimated:false,label:'100%',phase:'已完成',elapsedMs:301000});
});
test('queued and service-waiting work does not pretend the model is advancing',()=>{
 assert.equal(jobProgress({...job,status:'queued'},999999999).value,0);const waiting={...job,waitingForService:true};assert.equal(jobProgress(waiting,10000).value,jobProgress(waiting,999999999).value);assert.equal(jobProgress(waiting).phase,'服务端等待');
});
test('failed cancelled and interrupted estimates and elapsed duration stop advancing',()=>{
 for(const status of ['failed','cancelled','interrupted'] as const){const stopped={...job,status,finishedAt:152000,updatedAt:252000};assert.deepEqual(jobProgress(stopped,302000),jobProgress(stopped,999999999));}
 const neverStarted={...job,status:'failed' as const,stage:'同组反推失败',startedAt:undefined,phaseStartedAt:undefined,progressPhase:undefined};assert.equal(jobProgress(neverStarted,999999999).value,0);assert.equal(jobProgress(neverStarted,999999999).estimated,false);
});
