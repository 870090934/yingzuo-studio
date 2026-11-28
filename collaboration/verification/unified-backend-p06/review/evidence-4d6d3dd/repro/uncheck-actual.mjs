import {prepareS5} from './s6-current-helper.mjs';

export async function verify(runtime){
 const {assert,page,report,worker,records}=runtime;
 const s=await prepareS5(runtime);
 const draft=await s.create('集成候选加工输出复选框实际点击');
 await s.byIntent(draft,{action:'insert',text:'独审合成的输出勾选状态 U06'});
 const region=await s.draftRegion(draft);
 await region.getByText('草稿执行与历史',{exact:true}).click();
 const button=name=>region.getByRole('button',{name,exact:true});
 const reverse=region.getByRole('checkbox',{name:'反推',exact:true});
 const white=region.getByRole('checkbox',{name:'白模',exact:true});
 const review=region.getByRole('region',{name:'执行预检'});
 assert.equal(await reverse.isChecked(),true);
 assert.equal(await white.isChecked(),false);
 const before=await records([{table:'jobs'}]);
 await button('预检确认输出').click();
 await review.waitFor();
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.independentUncheck={calls:[],release:null};
  chrome.runtime.sendMessage=async(msg,...args)=>{
   const result=await original(msg,...args);
   if(msg.op==='cancelExecutionPreview'&&result.ok){
    globalThis.independentUncheck.calls.push({op:msg.op,operationId:msg.operationId,ok:result.ok});
    await new Promise(resolve=>{globalThis.independentUncheck.release=resolve;});
   }
   return result;
  };
 });
 await reverse.click();
 await page.waitForFunction(()=>typeof globalThis.independentUncheck.release==='function');
 const beforeAck=await reverse.isChecked();
 await page.evaluate(()=>globalThis.independentUncheck.release());
 await s.wait(async()=>!await reverse.isChecked(),'等待真实取消回包后的反推选择');
 await review.waitFor({state:'hidden'});
 assert.equal(await button('预检确认输出').isDisabled(),true);
 assert.equal(await button('预检一键生成').isDisabled(),true);
 assert.deepEqual(await records([{table:'jobs'}]),before);
 assert.equal((await s.observed()).captures.length,0);
 assert.equal((await page.evaluate(()=>globalThis.independentUncheck.calls)).length,1);
 await white.click();
 await s.wait(()=>white.isChecked(),'白模复选框状态');
 assert.equal(await reverse.isChecked(),false);
 await button('预检确认输出').click();await review.waitFor();
 assert.ok((await review.innerText()).includes('white'));
 assert.ok(!(await review.innerText()).includes('reverse'));
 await button('确认执行本次预检').click();
 const [job]=await s.wait(async()=>{const rows=await s.jobs();return rows.length===1&&rows[0].status==='done'?rows:undefined;},'仅白模正常确认的 Job');
 assert.equal(job.kind,'white');assert.equal((await s.observed()).captures.length,1);
 report.cases['ED-16-checkbox-state-follows-host-cancel-ack']={
   passed:true,transientOldCheckedWhileAckHeld:beforeAck,eventualActualMouseStateUnchecked:true,oldPreviewCancelledAndNoJobs:true,
   newChoiceOnlyWhite:true,actualIsolatedDispatches:1
 };
}
