import {randomUUID} from 'node:crypto';
import {prepareS5} from './s6-current-helper.mjs';

export async function verify(runtime){
 const {assert,report,worker,openWorkbench,records}=runtime;
 const s=await prepareS5(runtime);
 const draft=await s.create('S6 两窗口独立确认正交完成');
 await s.byIntent(draft,{action:'insert',text:'合法的两笔独立操作 S6-JOIN'});
 const other=await openWorkbench();
 try {
  const ours=await s.preview(await s.describe(draft,{...s.initialChoice,controls:{ratio:'4:3',count:1}}));
  const theirs=await s.preview(await s.describe(draft,s.initialChoice,other),randomUUID(),other);
  assert.equal(ours.pre.dispatchable,true);assert.equal(theirs.pre.dispatchable,true);
  assert.notEqual(ours.intent.operationId,theirs.intent.operationId);
  await s.updateSwitch('holdQueries',true);
  const first=await s.submit(theirs,{},other);
  assert.equal(first.ok,true,first.error);
  await s.wait(async()=>(await s.observed()).captures.length===1,'另一窗口真实隔离交接');
  const before=await records([{table:'creations'},{table:'meta',key:'p06:execution:'+ours.intent.operationId}]);
  await worker.evaluate(()=>{
   const original=crypto.subtle.digest.bind(crypto.subtle);
   let release;
   const wait=new Promise(r=>{release=r;});
   globalThis.s6ConfirmWatch={reached:false,release,restore:()=>{crypto.subtle.digest=original;}};
   crypto.subtle.digest=async (algorithm,input)=>{
    const content=new TextDecoder().decode(input);
    if(content.startsWith('effective-v1\0')&&content.includes('4:3')&&!globalThis.s6ConfirmWatch.reached){
     globalThis.s6ConfirmWatch.reached=true;await wait;
    }
    return original(algorithm,input);
   };
  });
  const pending=s.submit(ours);
  let during;
  try{
   await s.wait(()=>worker.evaluate(()=>globalThis.s6ConfirmWatch.reached),'有效输入摘要计算前的合法确认');
   await s.updateSwitch('holdQueries',false);
   const [completed]=await s.terminal(first.data.jobIds);
   assert.equal(completed.status,'done');
   during=await records([{table:'creations'},{table:'meta',key:'p06:execution:'+ours.intent.operationId}]);
   assert.equal(during[0].length,before[0].length+1);
   assert.equal(during[1],undefined);
   assert.equal((await s.observed()).captures.length,1);
  } finally {
   await worker.evaluate(()=>{globalThis.s6ConfirmWatch.release();globalThis.s6ConfirmWatch.restore();});
  }
  const result=await pending;
  const after=await s.describe(draft,{...s.initialChoice,controls:{ratio:'4:3',count:1}});
  assert.deepEqual(after.selection,ours.intent.selection);
  const recv=await s.original(ours.intent.operationId,draft);
  if(result.ok){
   assert.equal(recv.state,'recorded');
   const [joint]=await s.terminal(result.data.jobIds);assert.equal(joint.status,'done');
   assert.deepEqual((await s.observed()).captures.map(r=>r.ratio),['1:1','4:3']);
   report.cases['ED-16-20-two-valid-confirms-while-a-separate-creation-completes']={passed:true,unrelatedCreationCompleted:true,hostAcceptedBoth:true,distinctRatios:true,secondSelectionUnchanged:true};
  } else {
   const jobsBeforeRecovery=await s.jobs();
   assert.equal(recv.state,'unknown');
   const again=await s.submit(ours);
   assert.equal(again.ok,true,again.error);
   const [done]=await s.terminal(again.data.jobIds);assert.equal(done.status,'done');
   assert.deepEqual((await s.observed()).captures.map(r=>r.ratio),['1:1','4:3']);
   report.cases['ED-16-20-two-valid-confirms-while-a-separate-creation-completes']={
    passed:false,unrelatedCreationCompleted:true,affectedSelectionUnchanged:true,secondRejected:result.error,
    jobsBeforeManualRetry:jobsBeforeRecovery.length,receiptBeforeManualRetry:recv.state,manualSameTicketSucceeded:true,onlyOneSecondHandoff:true
   };
  }
 } finally {await other.close();}
}
