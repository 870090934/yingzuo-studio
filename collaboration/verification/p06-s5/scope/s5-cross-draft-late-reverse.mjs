import {prepareS5} from './s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,page,read}=runtime;
  page.setDefaultTimeout(12000);
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  const first=await s.create('S5 迟到反推原稿 A');
  const second=await s.create('S5 迟到反推当前稿 B');
  await s.byIntent(first,{action:'insert',text:'A 的手稿'});
  await s.byIntent(second,{action:'insert',text:'B 的手稿'});
  const firstBefore=await s.modelRecord(first);
  const secondBefore=await s.modelRecord(second);
  assert.equal(firstBefore.sourceId,secondBefore.sourceId);
  assert.notEqual(first.draftId,second.draftId);
  const region=await s.draftRegion(first);
  const details=region.locator('details').filter({has:page.getByText('草稿执行与历史',{exact:true})});
  await details.getByText('草稿执行与历史',{exact:true}).click();
  await details.getByRole('button',{name:'预检确认输出',exact:true}).click();
  const review=details.getByRole('region',{name:'执行预检'});
  await review.getByText(/已核本地免费/).waitFor();
  await s.updateSwitch('holdQueries',true);
  let originalJobId;
  try {
    await review.getByRole('button',{name:'确认执行本次预检',exact:true}).click();
    const dispatched=await s.wait(async()=>{
      const state=await s.observed();
      return state.captures.find(item=>item.kind==='reverse');
    },'原稿反推已交接');
    const matching=await s.wait(async()=> (await s.jobs()).find(item=>item.nativeReverseId===dispatched.id),'原 Job 已登记');
    originalJobId=matching.id;
    assert.equal(matching.draftTarget.draftId,first.draftId);
    assert.notEqual(matching.status,'done');
    await s.draftRegion(second);
  } finally {
    await s.updateSwitch('holdQueries',false);
  }
  const [completed]=await s.terminal([originalJobId]);
  assert.equal(completed.status,'done',completed.error);
  assert.deepEqual(await s.modelRecord(first),firstBefore);
  assert.deepEqual(await s.modelRecord(second),secondBefore);
  assert.equal(await region.getByRole('textbox',{name:'草稿正文'}).inputValue(),'B 的手稿');
  assert.equal((await read(second)).history.some(item=>item.jobId===originalJobId),false);
  const cross=await s.rawPreview(await read(second),{kind:'adopt',jobId:originalJobId});
  assert.equal(cross.ok,false);
  assert.match(cross.error,/SOURCE_STALE|SCOPE_MISMATCH|DENIED/);

  await s.draftRegion(first);
  assert.equal(await region.getByRole('textbox',{name:'草稿正文'}).inputValue(),'A 的手稿');
  const inOriginal=(await read(first)).history.find(item=>item.jobId===originalJobId);
  assert.equal(inOriginal?.status,'done');
  const originalPreview=await s.rawPreview(await read(first),{kind:'adopt',jobId:originalJobId});
  if(originalPreview.ok){
    await s.updateSwitch('hideHistoryIdentity',true);
    try {
      const denied=await s.rawPreview(await read(first),{kind:'adopt',jobId:originalJobId});
      assert.deepEqual(denied,{ok:false,error:'DENIED'});
      assert.deepEqual(await s.modelRecord(first),firstBefore);
    } finally {
      await s.updateSwitch('hideHistoryIdentity',false);
    }
  }
  const originalReceipt=await s.original(completed.draftOperationId,first);
  assert.equal(originalReceipt.state,'recorded');
  const outcome=report.cases['ED-02-same-source-late-reverse-remains-in-original-draft-until-adopted']={
    passed:false,sameSource:true,activeOtherDraftUnchanged:true,wrongDraft:cross.error,
    autoWrites:0,originalJobId,originalReceipt:originalReceipt.state,
    originalAdoptionPreview:originalPreview.ok?'ready':originalPreview.error,actualSubmissions:1,
  };
  await region.getByRole('button',{name:'刷新草稿',exact:true}).click();
  const jobRow=region.locator('p').filter({hasText:originalJobId}).filter({
    has:page.getByRole('button',{name:'核对采用反推',exact:true}),
  });
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.s6ReverseAdoption=[];
    chrome.runtime.sendMessage=async (...args)=>{
      const response=await send(...args);
      const request=args[0]?.request;
      if(request?.op==='preview'&&request.change?.kind==='adopt'){
        window.s6ReverseAdoption.push({jobId:request.change.jobId,response});
      }
      return response;
    };
  });
  await jobRow.getByRole('button',{name:'核对采用反推',exact:true}).click();
  const actualUi=await s.wait(()=>page.evaluate(id=>window.s6ReverseAdoption.find(row=>row.jobId===id),originalJobId),'采用入口的宿主回包');
  assert.equal(actualUi.response.ok,originalPreview.ok);
  outcome.originalUiAdoption=actualUi.response.ok?'ready':actualUi.response.error;
  assert.deepEqual(await s.modelRecord(first),firstBefore);
  assert.equal(originalPreview.ok,true,originalPreview.error);
  const diff=region.getByRole('region',{name:'确认差异'});
  await diff.getByText(completed.reversePrompt,{exact:false}).first().waitFor();
  assert.deepEqual(await s.modelRecord(first),firstBefore);
  await diff.getByRole('button',{name:'确认修改',exact:true}).click();
  await s.wait(async()=> (await s.modelRecord(first)).revision>firstBefore.revision,'明确确认后原稿保存');
  const adopted=await read(first);
  assert.ok(adopted.text.includes(completed.reversePrompt));
  assert.equal(adopted.draftRevision,firstBefore.revision+1);
  assert.deepEqual(await s.modelRecord(second),secondBefore);
  assert.equal((await s.observed()).captures.length,1);
  outcome.adoptedOnlyAfterConfirmation=true;
  outcome.currentHistoryPermissionChecked=true;
  outcome.passed=true;
}
