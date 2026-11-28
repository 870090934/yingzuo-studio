import { prepareS5 } from './s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,worker}=runtime;
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  const draft=await s.create('S5 同通道改版后原号');
  await s.byIntent(draft,{action:'insert',text:'S5 原始确认与交接独立凭证 V05'});
  const completedTicket=await s.preview(await s.describe(draft));
  const committed=await s.submit(completedTicket);
  assert.equal(committed.ok,true,committed.error);
  const [completed]=await s.terminal(committed.data.jobIds);
  assert.equal(completed.status,'done',completed.error);
  assert.deepEqual(await s.original(completedTicket.intent.operationId,draft),{state:'recorded',receipt:committed.data});
  const stillPending=await s.preview(await s.describe(draft));
  assert.equal(stillPending.pre.dispatchable,true);
  const before=await s.checkpoint();
  await worker.evaluate(()=>globalThis.p06S5Test.changeAuthority());
  const afterRevision=await s.original(completedTicket.intent.operationId,draft);
  const history=await s.history(completed.id,completed.nativeId,['jobIdentity','sentText','sentImages']);
  const stale=await s.submit(stillPending);
  assert.equal(stale.ok,false);
  assert.match(stale.error,/STALE_PREFLIGHT|DENIED/);
  const result=report.cases['ED-13-20-authority-revision-revokes-old-ticket-not-permitted-receipt']={
    passed:false,firstRevision:completedTicket.pre.basis.authorityRevision,
    staleUncommitted:stale.error,originalAfterRevision:afterRevision.state,
    historyIdentity:history.fields.jobIdentity.state,sentText:history.fields.sentText.state,
    sentImages:history.fields.sentImages.state,jobId:completed.id,
  };
  assert.equal(history.fields.jobIdentity.value,completed.id);
  assert.equal(history.fields.sentText.state,'known');
  assert.equal(history.fields.sentImages.state,'known');
  assert.deepEqual(await s.checkpoint(),before);
  assert.equal((await s.observed()).captures.length,1);
  assert.deepEqual(afterRevision,{state:'recorded',receipt:committed.data});
  const sameConfirmation=await s.submit(completedTicket);
  assert.deepEqual(sameConfirmation,{ok:true,data:committed.data});
  assert.deepEqual(await s.checkpoint(),before);
  await s.updateSwitch('hideHistoryIdentity',true);
  try {
    const invisible=await s.original(completedTicket.intent.operationId,draft);
    assert.deepEqual(invisible,{state:'unknown'});
    const restricted=await s.history(completed.id,completed.nativeId,['jobIdentity']);
    assert.deepEqual(restricted.fields.jobIdentity,{state:'denied'});
    const refusedReplay=await s.submit(completedTicket);
    assert.equal(refusedReplay.ok,false);
    assert.match(refusedReplay.error,/STALE_PREFLIGHT|DENIED/);
    assert.deepEqual(await s.checkpoint(),before);
    result.revokedIdentity='unknown-with-zero-writes';
  } finally {
    await s.updateSwitch('hideHistoryIdentity',false);
  }
  const currentTicket=await s.preview(await s.describe(draft));
  assert.ok(currentTicket.pre.basis.authorityRevision>completedTicket.pre.basis.authorityRevision);
  result.currentRevision=currentTicket.pre.basis.authorityRevision;
  result.actualSubmissions=(await s.observed()).captures.length;
  assert.equal(result.actualSubmissions,1);
  result.passed=true;
}
