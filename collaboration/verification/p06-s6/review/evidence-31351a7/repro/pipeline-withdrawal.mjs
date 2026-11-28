import {randomUUID} from 'node:crypto';
export async function verify(h){
 const {assert,worker,okay,rpc,read,binding,records,report}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL);
 const f=await makeFixtures(h);await okay('portraitLook.open',{schema:2});
 const {draft}=await okay('state');
 assert.equal((await okay('draft.save',{...draft,expectedDraft:draft,sourceId:f.source,inputs:{...draft.inputs,source:true,identity:false,recipe:true,includePanelPrompt:true}})).saved,true);
 const model=await f.create('S5 一键中途撤权');
 const v=(await f.byIntent(model,{action:'insert',text:'允许开始准备，后续阶段在原权限之下'})).current;
 const target=binding(v), choice={action:'pipeline',outputs:['reverse'],shotIds:[]};
 const selection=await okay('describeExecution',{target,choice});
 const i={draftId:v.draftId,scope:v.scope,expectedRevision:v.draftRevision,operationId:randomUUID(),action:'pipeline',selection};
 const ticket=await okay('previewExecution',i);
 assert.equal(ticket.dispatchable,true,ticket.reason);
 await worker.evaluate(()=>globalThis.independentS5.mode='hold');
 const receipt=await okay('job.prepare',{...i,generateAfter:true,executionBinding:ticket.basis.key});
 assert.equal(receipt.jobIds.length,2);
 async function awaitValue(fn){
  for(let n=0;n<60;n++){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,125));}
  assert.fail('waiting for real isolated channel/job did not settle');
 }
 const calls=()=>worker.evaluate(()=>globalThis.independentS5.trace.filter(x=>x.call==='submit'));
 const first=await awaitValue(async()=>{const rows=await calls();return rows[0];});
 assert.equal(first.kind,'reverse');
 await worker.evaluate(()=>{globalThis.independentS5.denyStages=['generate'];globalThis.independentS5.mode='complete';});
 const settled=await awaitValue(async()=>{
 const rows=(await records([{table:'jobs'}]))[0].filter(row=>receipt.jobIds.includes(row.id));
 return rows.every(x=>['done','failed'].includes(x.status))?rows:undefined;
 });
 const upstream=settled.find(row=>row.kind==='reverse'),downstream=settled.find(row=>row.kind==='generate');
 assert.equal(upstream.status,'done');assert.equal(upstream.nativeReverseId,first.id);
 assert.equal(upstream.execution.plannedAttemptId,first.id);
 assert.deepEqual(downstream.execution.expectedDependencies,[{kind:'reverse',jobId:upstream.id,attemptId:first.id}]);
 assert.equal(downstream.status,'failed');assert.equal(downstream.error,'DENIED');
 assert.equal(downstream.nativeId,undefined);assert.equal(!!downstream.dependenciesResolved,false);
 assert.equal((await calls()).length,1);
 const history=await okay('readEvidence',{request:{jobId:upstream.id,attemptId:first.id,fields:['attemptIdentity','sentText']}});
 assert.equal(history.fields.attemptIdentity.value.attemptId,first.id);assert.equal(history.fields.sentText.state,'known');
 report.cases['ED-16-mid-pipeline-revocation-keeps-only-accepted-attempt']={
  passed:true,actualIsolatedReverseAttempts:1,actualIsolatedGenerateAttempts:0,
  exactDependency:{jobId:upstream.id,attemptId:first.id},
  unreleasedJob:{id:downstream.id,status:downstream.status,stage:downstream.stage,error:downstream.error},upstreamHistoryPreserved:true
 };
}
