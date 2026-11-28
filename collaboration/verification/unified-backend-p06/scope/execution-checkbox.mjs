import {prepareS5} from '../../p06-s5/scope/s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,page,report,rpc}=runtime;
  const demo=await prepareS5(runtime);
  assert.equal(demo.fixtureBridge,true);
  const draft=await demo.create('集成候选等回执后再更新加工选项');
  await demo.byIntent(draft,{action:'insert',text:'合成的加工变更原号证据'});
  const actual=await demo.draftRegion(draft);
  const panel=actual.locator('details').filter({has:page.getByText('草稿执行与历史',{exact:true})});
  await panel.getByText('草稿执行与历史',{exact:true}).click();
  const review=panel.getByRole('region',{name:'执行预检'});
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    const probe=window.integratedCheckbox={calls:[],mouseChanges:[],hold:false};
    for(const type of ['pointerdown','click','change']){
      document.addEventListener(type,event=>{
        if(event.target.matches('input[type=checkbox]')){
          probe.mouseChanges.push({type,tag:event.target.tagName,label:event.target.labels?.[0]?.textContent,
            checked:event.target.checked,trusted:event.isTrusted});
        }
      },true);
    }
    chrome.runtime.sendMessage=async (...args)=>{
      const request=args[0];
      const response=await send(...args);
      if(['previewExecution','cancelExecutionPreview','job.prepare','job.create'].includes(request?.op)){
        probe.calls.push({request,response});
      }
      if(request?.op==='cancelExecutionPreview'&&probe.hold){
        await new Promise(resolve=>{probe.release=resolve;});
      }
      return response;
    };
  });
  const trace=()=>page.evaluate(()=>window.integratedCheckbox.calls);
  const action=name=>panel.getByRole('button',{name,exact:true});
  const confirm=review.getByRole('button',{name:'确认执行本次预检',exact:true});
  const checkpoint=await demo.checkpoint();

  await action('预检生成').click();
  await review.getByText(/已核本地免费/).waitFor();
  const generation=(await trace()).filter(row=>row.request.op==='previewExecution').at(-1);
  await review.getByRole('button',{name:'取消执行',exact:true}).click();
  await review.waitFor({state:'hidden'});
  const {op:savedOp,portraitStudio:senderMark,...oldGeneration}=generation.request;
  const canceled=await rpc('job.create',{...oldGeneration,executionBinding:generation.response.data.basis.key});
  assert.deepEqual(canceled,{ok:false,error:'STALE_PREFLIGHT'});
  assert.deepEqual(await demo.checkpoint(),checkpoint);
  report.cases['ED-16-explicit-cancel-rejects-old-ticket']={passed:true,actualDispatches:0,oldConfirmation:canceled.error};

  await action('预检确认输出').click();
  await review.getByText(/已核本地免费/).waitFor();
  const previous=(await trace()).filter(row=>row.request.op==='previewExecution').at(-1);
  assert.deepEqual(previous.request.selection.outputs,['reverse']);
  const reverse=panel.getByRole('checkbox',{name:'反推',exact:true});
  await page.evaluate(()=>{window.integratedCheckbox.hold=true;});
  let checkedWhileWaiting;
  try {
    await reverse.click();
    await demo.wait(()=>page.evaluate(()=>Boolean(window.integratedCheckbox.release)),'后台撤票已返回，界面仍在等待响应');
    checkedWhileWaiting=await reverse.isChecked();
    assert.equal(await confirm.isDisabled(),true);
    assert.deepEqual(await demo.checkpoint(),checkpoint);
  } finally {
    await page.evaluate(()=>{
      window.integratedCheckbox.hold=false;
      window.integratedCheckbox.release?.();
    });
  }
  await review.waitFor({state:'hidden'});
  await demo.wait(async()=>!(await reverse.isChecked()),'接收撤票回包后反推取消勾选');
  const changed=await page.evaluate(()=>window.integratedCheckbox.mouseChanges);
  assert.ok(changed.some(item=>item.type==='click'&&item.trusted&&item.checked===false&&item.label==='反推'));
  const white=panel.getByRole('checkbox',{name:'白模',exact:true});
  await white.click();
  await demo.wait(()=>white.isChecked(),'白模勾选');
  await action('预检确认输出').click();
  await review.getByText(/已核本地免费/).waitFor();
  const current=(await trace()).filter(row=>row.request.op==='previewExecution').at(-1);
  assert.deepEqual(current.request.selection.outputs,['white']);
  const {op,portraitStudio,...oldPrepare}=previous.request;
  const stale=await rpc('job.prepare',{...oldPrepare,executionBinding:previous.response.data.basis.key,generateAfter:false});
  assert.deepEqual(stale,{ok:false,error:'STALE_PREFLIGHT'});
  assert.deepEqual(await demo.checkpoint(),checkpoint);
  await confirm.click();
  const sent=await demo.wait(async()=> (await trace()).find(item=>item.request.op==='job.prepare'&&
    item.request.operationId===current.request.operationId),'原工作台白模确认');
  assert.equal(sent.response.ok,true,sent.response.error);
  const [task]=await demo.terminal(sent.response.data.jobIds);
  assert.equal(task.kind,'white');
  assert.equal(task.status,'done');
  assert.deepEqual(await demo.original(current.request.operationId,draft),{state:'recorded',receipt:sent.response.data});
  const observations=await demo.observed();
  assert.equal(observations.captures.length,1);
  assert.equal(observations.captures[0].id,task.nativeId);
  report.cases['ED-16-change-output-waits-for-revocation-before-confirming']={
    passed:true,nativePointerChange:true,checkedWhileWaiting,confirmationDisabledWhileWaiting:true,
    changedAfterHostAck:true,oldConfirmation:stale.error,confirmedStage:task.kind,actualDispatches:1,
    originalSelection:previous.request.selection.outputs,currentSelection:current.request.selection.outputs,
    checkboxEvents:changed,
  };
}
