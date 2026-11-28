export async function verify(h){
 const {assert,page,okay,worker,records,report}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL); const f=await makeFixtures(h);
 await okay('portraitLook.open',{schema:2});
 const {draft}=await okay('state');
 assert.equal((await okay('draft.save',{...draft,expectedDraft:draft,sourceId:f.source,inputs:{...draft.inputs,recipe:true,source:true,identity:false,includePanelPrompt:true}})).saved,true);
 const target=await f.create('S5 核对取消和勾选改变');
 await f.byIntent(target,{action:'insert',text:'取消票据正常路径合成例 S5-CXL'});
 const region=await f.draftRegion(target);
 await region.getByText('草稿执行与历史',{exact:true}).click();
 const button=name=>region.getByRole('button',{name,exact:true}), review=region.getByRole('region',{name:'执行预检'});
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.officialEvents=[];
  chrome.runtime.sendMessage=async(msg,...args)=>{const out=await send(msg,...args);globalThis.officialEvents.push({op:msg.op,operationId:msg.operationId,bindingIssued:!!out?.data?.basis?.key,ok:out?.ok});return out;};
 });
 const eventLog=()=>page.evaluate(()=>globalThis.officialEvents);
 const checkpoint=()=>records([{table:'jobs'},{table:'meta'}]);
 const snapshot=await checkpoint();
 await button('预检生成').click();await review.waitFor();
 const first=(await eventLog()).at(-1);
 assert.equal(first.op,'previewExecution');assert.equal(first.bindingIssued,true);
 await button('取消执行').click();await review.waitFor({state:'hidden'});
 const cancelled=(await eventLog()).slice();
 assert.deepEqual(cancelled.at(-1),{op:'cancelExecutionPreview',operationId:first.operationId,bindingIssued:false,ok:true});
 assert.deepEqual(await checkpoint(),snapshot);
 await button('预检确认输出').click();await review.waitFor();
 const second=(await eventLog()).at(-1);assert.equal(second.op,'previewExecution');
 await region.getByLabel('白模',{exact:true}).check();await review.waitFor({state:'hidden'});
 const changed=(await eventLog()).slice();
 assert.deepEqual(changed.at(-1),{op:'cancelExecutionPreview',operationId:second.operationId,bindingIssued:false,ok:true});
 await button('预检确认输出').click();await review.waitFor();
 const third=(await eventLog()).at(-1);
 assert.equal(third.op,'previewExecution');
 assert.notEqual(second.operationId,third.operationId);
 assert.deepEqual(await checkpoint(),snapshot);
 assert.deepEqual(await worker.evaluate(()=>globalThis.independentS5.trace),[]);
 report.cases['ED-16-20-cancel-and-selection-revoke-both-host-tickets']={
  passed:true,ordinaryCancelClosedReview:true,writesWhileCancelling:0,
  firstPreview:first,requestTraceThroughCancel:cancelled,
  beforeChange:second,requestTraceThroughSelectionChange:changed,afterChange:third,
  actualDispatches:0
 };
}
