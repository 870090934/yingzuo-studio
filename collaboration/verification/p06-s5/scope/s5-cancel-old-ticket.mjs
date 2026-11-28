import { prepareS5 } from './s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,page,rpc}=runtime;
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  page.setDefaultTimeout(12000);
  const draft=await s.create('S5 已取消预检的迟到提交');
  await s.byIntent(draft,{action:'insert',text:'S5 取消后不得入队 C29'});
  const region=await s.draftRegion(draft);
  const details=region.locator('details').filter({has:page.getByText('草稿执行与历史',{exact:true})});
  await details.getByText('草稿执行与历史',{exact:true}).click();
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.s5CanceledPreview=[];
    chrome.runtime.sendMessage=async (...args)=>{
      const response=await send(...args);
      const request=args[0];
      if(['previewExecution','cancelExecutionPreview','cancelExecution','job.create','job.prepare'].includes(request?.op)&&
        (request.op!=='job.create'||request.executionBinding)){
        window.s5CanceledPreview.push({request,response});
      }
      return response;
    };
  });
  const checkpoint=await s.checkpoint();
  await details.getByRole('button',{name:'预检生成',exact:true}).click();
  const preflight=details.getByRole('region',{name:'执行预检'});
  await preflight.getByText(/已核本地免费/).waitFor();
  await preflight.getByRole('button',{name:'取消执行',exact:true}).click();
  await preflight.waitFor({state:'hidden'});
  assert.deepEqual(await s.checkpoint(),checkpoint);
  const cancelFor=(rows,id)=>rows.find(row=>['cancelExecutionPreview','cancelExecution'].includes(row.request.op)&&
    row.request.operationId===id);
  const logs=await page.evaluate(()=>window.s5CanceledPreview);
  const pending=logs.find(row=>row.request.op==='previewExecution');
  assert.equal(pending.response.ok,true);
  const {op,portraitStudio,controls,...intent}=pending.request;
  const late=await rpc('job.create',{...intent,executionBinding:pending.response.data.basis.key});
  if(late.ok) await s.terminal(late.data.jobIds);
  const captured=await s.observed();
  const cancel=cancelFor(await page.evaluate(()=>window.s5CanceledPreview),intent.operationId);
  const result=report.cases['ED-16-canceled-review-cannot-dispatch-late-confirmation']={
    passed:false,normalUiCanceled:true,noDispatchOnClickCancel:true,
    revokedInHost:cancel?.response.ok===true,
    delayedOldSubmit:late.ok?'ACCEPTED_AFTER_CANCEL':late.error,actualSubmissions:captured.captures.length,
  };
  assert.equal(late.ok,false,'A canceled preview must not authorize a delayed copy of its submission');
  assert.match(late.error,/STALE_PREFLIGHT|DENIED|CANCELED|EXPIRED/);
  assert.equal(cancel?.response.ok,true,'The normal cancel action reached the scoped background');
  assert.deepEqual(await s.checkpoint(),checkpoint);
  assert.equal(captured.captures.length,0);
  result.passed=true;

  await details.getByRole('button',{name:'预检确认输出',exact:true}).click();
  await preflight.getByText(/已核本地免费/).waitFor();
  const oldOutput=(await page.evaluate(()=>window.s5CanceledPreview)).filter(row=>row.request.op==='previewExecution').at(-1);
  await details.getByRole('checkbox',{name:'反推',exact:true}).uncheck();
  await preflight.waitFor({state:'hidden'});
  await details.getByRole('checkbox',{name:'白模',exact:true}).check();
  await details.getByRole('button',{name:'预检确认输出',exact:true}).click();
  await preflight.getByText(/已核本地免费/).waitFor();
  const outputLogs=await page.evaluate(()=>window.s5CanceledPreview);
  const newOutput=outputLogs.filter(row=>row.request.op==='previewExecution').at(-1);
  assert.equal(cancelFor(outputLogs,oldOutput.request.operationId)?.response.ok,true);
  assert.deepEqual(oldOutput.request.selection.outputs,['reverse']);
  assert.deepEqual(newOutput.request.selection.outputs,['white']);
  assert.deepEqual(newOutput.response.data.basis.stages.map(item=>item.stageId),['white']);
  assert.notEqual(oldOutput.request.operationId,newOutput.request.operationId);
  const {op:oldOp,portraitStudio:marker,controls:oldControls,...oldIntent}=oldOutput.request;
  const oldConfirm=await rpc('job.prepare',{...oldIntent,executionBinding:oldOutput.response.data.basis.key,generateAfter:false});
  if(oldConfirm.ok) await s.terminal(oldConfirm.data.jobIds);
  const changed=report.cases['ED-16-changed-output-replaces-old-review-and-keeps-original-receipt']={
    passed:false,oldOperation:oldIntent.operationId,newOperation:newOutput.request.operationId,
    oldConfirmation:oldConfirm.ok?'ACCEPTED_AFTER_CHANGE':oldConfirm.error,
  };
  assert.equal(oldConfirm.ok,false);
  assert.match(oldConfirm.error,/STALE_PREFLIGHT|DENIED|CANCELED|EXPIRED/);
  assert.deepEqual(await s.checkpoint(),checkpoint);
  await preflight.getByRole('button',{name:'确认执行本次预检',exact:true}).click();
  const newConfirmation=await s.wait(async()=>{
    const calls=await page.evaluate(()=>window.s5CanceledPreview);
    return calls.find(row=>row.request.op==='job.prepare'&&row.request.operationId===newOutput.request.operationId);
  },'变更后的实际确认回包');
  assert.equal(newConfirmation.response.ok,true,newConfirmation.response.error);
  const receipt=newConfirmation.response.data;
  const jobs=await s.terminal(receipt.jobIds);
  assert.deepEqual(jobs.map(row=>[row.kind,row.status]),[['white','done']]);
  const original=await s.original(receipt.operationId,draft);
  assert.deepEqual(original,{state:'recorded',receipt});
  const observed=await s.observed();
  assert.deepEqual(observed.captures.map(row=>[row.id,row.kind]),[[jobs[0].nativeId,'generate']]);
  changed.passed=true;
  changed.jobId=receipt.jobIds[0];
  changed.actualSubmissions=observed.captures.length;
}
