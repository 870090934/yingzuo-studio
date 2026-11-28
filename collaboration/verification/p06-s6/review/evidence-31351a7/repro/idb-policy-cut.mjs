import {randomUUID} from 'node:crypto';
export async function verify(h){
 const {assert,worker,okay,rpc,read,binding,records,report}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL);
 const f=await makeFixtures(h);await okay('portraitLook.open',{schema:2});
 const {draft}=await okay('state');
 assert.equal((await okay('draft.save',{...draft,expectedDraft:draft,sourceId:f.source,inputs:{...draft.inputs,source:true,identity:false,recipe:true,includePanelPrompt:true}})).saved,true);
 const model=await f.create('S5 权限变更与真实 IndexedDB 事务');
 const v=(await f.byIntent(model,{action:'insert',text:'冻结权限事务断言 S5-BEFORE-COMMIT'})).current;
 const target=binding(v),choice={action:'generate',outputs:[],shotIds:[]};
 async function preview(){
  const selection=await okay('describeExecution',{target,choice});
  const i={draftId:v.draftId,scope:v.scope,expectedRevision:v.draftRevision,operationId:randomUUID(),action:'generate',selection};
  const r=await okay('previewExecution',i);
  assert.equal(r.dispatchable,true,r.reason);return {intent:i,binding:r.basis.key,revision:r.basis.authorityRevision};
 }
 const current=await preview();assert.equal(current.revision,1);
 await worker.evaluate(assetId=>{
  const original=IDBObjectStore.prototype.count;
  globalThis.independentS5.cut={reached:false};
  IDBObjectStore.prototype.count=function(key){
   if(this.name==='images'&&key===assetId&&!globalThis.independentS5.cut.reached){
    globalThis.independentS5.cut.reached=true;
    queueMicrotask(()=>globalThis.independentS5.revision++);
   }
   return original.call(this,key);
  };
 },f.source);
 const reads=()=>records([{table:'jobs'},{table:'meta',key:'p06:execution:'+current.intent.operationId}]);
 const before=await reads();
 const rejected=await rpc('job.create',{...current.intent,executionBinding:current.binding});
 assert.equal(await worker.evaluate(()=>globalThis.independentS5.cut.reached),true);
 assert.equal(await worker.evaluate(()=>globalThis.independentS5.revision),2);
 assert.deepEqual(rejected,{ok:false,error:'STALE_PREFLIGHT'});
 assert.deepEqual(await reads(),before);
 assert.deepEqual(await worker.evaluate(()=>globalThis.independentS5.trace),[]);
 const next=await preview();assert.equal(next.revision,2);
 const committed=await okay('job.create',{...next.intent,executionBinding:next.binding});
 assert.equal(committed.jobIds.length,1);
 let calls=[];
 for(let i=0;i<80;i++){calls=await worker.evaluate(()=>globalThis.independentS5.trace.filter(x=>x.call==='submit'));if(calls.length)break;await new Promise(r=>setTimeout(r,80));}
 assert.equal(calls.length,1);
 report.cases['ED-10-13-20-policy-change-during-real-idb-verification-is-atomic']={passed:true,beforeCommitReached:true,originalNoWrites:true,rejected:rejected.error,nextRevision:next.revision,nextJobs:committed.jobIds.length,nextRealIsolatedHandoffs:calls.length};
}
