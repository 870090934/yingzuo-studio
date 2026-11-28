import { randomUUID } from 'node:crypto';
import { prepareS5 } from './s6-current-helper.mjs';

export async function verify(runtime) {
  const {assert,report,worker,rpc,openWorkbench}=runtime;
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  const draft=await s.create('S5 新预检淘汰在途旧票');
  await s.byIntent(draft,{action:'insert',text:'S5 同窗新旧意图及他窗 H32'});
  const other=await openWorkbench();
  const initial=await s.describe(draft);
  const current=await s.describe(draft,{...s.initialChoice,controls:{ratio:'4:3',count:1}});
  const independent=await s.preview(await s.describe(draft,s.initialChoice,other),randomUUID(),other);
  assert.equal(independent.pre.dispatchable,true);
  const before=await s.checkpoint();
  const operationId=randomUUID();
  const intent={draftId:initial.view.draftId,expectedRevision:initial.view.draftRevision,
    scope:initial.view.scope,operationId,action:'generate',selection:initial.selection};
  await worker.evaluate(id=>{
    const original=crypto.subtle.digest.bind(crypto.subtle);
    let release;
    const blocked=new Promise(resolve=>{release=resolve;});
    globalThis.s5PendingBinding={reached:false,release,restore:()=>{crypto.subtle.digest=original;}};
    crypto.subtle.digest=async (algorithm,input)=>{
      const content=new TextDecoder().decode(input);
      if(content.startsWith('binding-v1\0')&&content.includes(id)){
        globalThis.s5PendingBinding.reached=true;
        await blocked;
      }
      return original(algorithm,input);
    };
  },operationId);
  const pending=rpc('previewExecution',{...intent,controls:initial.choice.controls});
  let newest;
  try {
    await s.wait(()=>worker.evaluate(()=>globalThis.s5PendingBinding.reached),'旧预检停在受信签发前');
    newest=await s.preview(current);
    assert.equal(newest.pre.dispatchable,true);
  } finally {
    await worker.evaluate(()=>{
      globalThis.s5PendingBinding.release();
      globalThis.s5PendingBinding.restore();
    });
  }
  const late=await pending;
  const result=report.cases['ED-16-20-new-preflight-invalidates-in-flight-key-and-keeps-other-window']={
    passed:false,latePreview:late.ok?'SIGNED_AFTER_SUPERSESSION':late.error,
    latestOperation:newest.intent.operationId,otherWindowOperation:independent.intent.operationId,
  };
  assert.equal(late.ok,false);
  assert.match(late.error,/STALE_PREFLIGHT|STALE_DRAFT|DENIED/);
  assert.deepEqual(await s.checkpoint(),before);
  assert.deepEqual((await s.observed()).captures,[]);
  await s.updateSwitch('holdQueries',true);
  let theirs,ours;
  try {
    theirs=await s.submit(independent,{},other);
    result.otherWindowConfirm=theirs.ok?'recorded':theirs.error;assert.equal(theirs.ok,true,theirs.error);
    ours=await s.submit(newest);
    result.latestConfirm=ours.ok?'recorded':ours.error;assert.equal(ours.ok,true,ours.error);
  } finally {
    await s.updateSwitch('holdQueries',false);
  }
  const all=await s.terminal([...theirs.data.jobIds,...ours.data.jobIds]);
  assert.deepEqual(all.map(job=>job.status),['done','done']);
  const captures=(await s.observed()).captures;
  assert.equal(captures.length,2);
  assert.equal(captures.find(item=>item.id===all[0].nativeId).ratio,'1:1');
  assert.equal(captures.find(item=>item.id===all[1].nativeId).ratio,'4:3');
  assert.deepEqual(await s.original(operationId,draft),{state:'unknown'});
  assert.deepEqual(await s.original(newest.intent.operationId,draft),{state:'recorded',receipt:ours.data});
  result.passed=true;
  result.actualSubmissions=captures.length;
}
