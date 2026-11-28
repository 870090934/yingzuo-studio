import { prepareS5 } from './s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,page,okay,read}=runtime;
  page.setDefaultTimeout(12000);
  const s=await prepareS5(runtime);
  const draft=await s.create('S5 隔离界面确认及原号');
  await s.byIntent(draft,{action:'insert',text:'S5 界面提交唯一一次'});
  const region=await s.draftRegion(draft);
  const details=region.locator('details').filter({has:page.getByText('草稿执行与历史',{exact:true})});
  await details.getByText('草稿执行与历史',{exact:true}).click();
  const button=(owner,name)=>owner.getByRole('button',{name,exact:true});
  for(const item of ['预检确认输出','预检生成','预检一键生成']) await button(details,item).waitFor();
  const before=await s.checkpoint();
  await button(details,'预检生成').click();
  if(!s.fixtureBridge){
    await details.getByText(/缺少可核验的免费通道|无法派发/).waitFor();
    assert.equal(await details.getByRole('button',{name:'确认执行本次预检'}).count(),0);
    assert.deepEqual(await s.checkpoint(),before);
    report.cases['ED-16-ui-fail-closed-production-build']={passed:true,actionsVisible:true,
      noProductionRoute:true,nonDispatchableNoConfirm:true,zeroWrites:true};
    return;
  }

  const review=details.getByRole('region',{name:'执行预检'});
  await review.getByText(/已核本地免费/).waitFor();
  await button(review,'取消执行').click();
  await review.waitFor({state:'hidden'});
  assert.deepEqual(await s.checkpoint(),before);
  assert.deepEqual((await s.observed()).captures,[]);
  await button(details,'预检生成').click();
  await review.getByText(/已核本地免费/).waitFor();

  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.s5Loss={trace:[],lost:false};
    chrome.runtime.sendMessage=async (...args)=>{
      const m=args[0];
      const r=await send(...args);
      if(['job.create','checkExecution','describeExecution','previewExecution','readEvidence'].includes(m?.op))
        window.s5Loss.trace.push({op:m.op,operationId:m.operationId,ok:r.ok,data:r.data});
      if(m?.op==='job.create'&&m.executionBinding&&r.ok&&!window.s5Loss.lost){
        window.s5Loss.lost=true;throw Error('S5 合成确认回包中断');
      }
      return r;
    };
  });
  await button(review,'确认执行本次预检').click();
  await button(details,'核对原执行号').waitFor();
  await page.waitForFunction(()=>window.s5Loss.lost===true);
  const first=(await page.evaluate(()=>window.s5Loss.trace)).find(item=>item.op==='job.create');
  assert.ok(first?.ok);
  assert.equal(first.operationId,first.data.operationId);

  const modal=page.getByRole('dialog').filter({has:region});
  await modal.press('Escape');
  await region.waitFor({state:'hidden'});
  const reopened=await s.draftRegion(draft);
  const next=reopened.locator('details').filter({has:page.getByText('草稿执行与历史',{exact:true})});
  await next.getByText('草稿执行与历史',{exact:true}).click();
  await button(next,'核对原执行号').click();
  const jobId=first.data.jobIds[0];
  await button(next,'查看执行记录 '+jobId).waitFor();
  const [completed]=await s.terminal([jobId]);
  assert.equal(completed.status,'done',completed.error);
  await button(next,'查看执行记录 '+jobId).click();
  await next.locator('pre').filter({hasText:'historyOnly'}).waitFor();
  const logs=await page.evaluate(()=>window.s5Loss.trace);
  assert.equal(logs.filter(item=>item.op==='job.create').length,1);
  const check=logs.find(item=>item.op==='checkExecution');
  assert.equal(check.operationId,first.operationId);
  assert.deepEqual(check.data,{state:'recorded',receipt:first.data});
  const evidence=logs.find(item=>item.op==='readEvidence').data;
  assert.equal(evidence.fields.frozenText.state,'known');
  assert.equal(evidence.fields.sentText.state,'known');
  assert.equal((await s.observed()).captures.length,1);
  assert.equal((await read(draft)).draftRevision,first.data.frozenDraftRevision);
  report.cases['ED-13-16-ui-cancel-confirm-reopen-and-check-original']={passed:true,
    normalUi:true,previewZeroWrites:true,cancelZeroWrites:true,confirmedOnce:true,
    reloadedModalAndUsedOriginalReceipt:true,actualHistorySeparate:true,offlineSubmissions:1};
}
