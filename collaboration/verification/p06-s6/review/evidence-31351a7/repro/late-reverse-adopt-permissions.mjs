import {prepareS5} from './s6-current-helper.mjs';
export async function verify(runtime){
 const {assert,page,rpc,read,records,report,worker,binding}=runtime;
 const s=await prepareS5(runtime);
 const a=await s.create('S6 原稿 A 反推历史'), b=await s.create('S6 同样片稿 B');
 const aa=(await s.byIntent(a,{action:'insert',text:'保证原稿 A 原文独立 S6-GA'})).current;
 const bb=(await s.byIntent(b,{action:'insert',text:'保证稿 B 原文独立 S6-GB'})).current;
 assert.equal(aa.sourceId,bb.sourceId);
 const region=await s.draftRegion(a);
 await region.getByText('草稿执行与历史',{exact:true}).click();
 const button=name=>region.getByRole('button',{name,exact:true});
 await s.updateSwitch('holdQueries',true);
 await button('预检确认输出').click();
 const review=region.getByRole('region',{name:'执行预检'});
 await review.waitFor();
 await button('确认执行本次预检').click();
 const current=await s.wait(async()=>{const job=(await s.jobs()).find(row=>row.kind==='reverse'&&row.draftTarget?.draftId===a.draftId);return job?.nativeReverseId?job:undefined;},'A 的原反推尝试');
 await region.getByLabel('打开草稿').selectOption(b.draftId);
 await region.getByText(/S6 同样片稿 B.*修订/).waitFor();
 await s.updateSwitch('holdQueries',false);
 const [done]=await s.terminal([current.id]);
 assert.equal(done.status,'done');
 const currentB=await read(b);assert.equal(currentB.text,bb.text);assert.equal(currentB.draftRevision,bb.draftRevision);
 assert.equal(currentB.history.length,0);
 assert.equal(await button('核对采用反推').count(),0);
 const wrongDraft=await rpc('draft.target',{request:{op:'preview',target:binding(currentB),change:{kind:'adopt',jobId:done.id}}});
 assert.deepEqual(wrongDraft,{ok:false,error:'SOURCE_STALE'});
 const currentA=await read(a);
 assert.equal(currentA.text,aa.text);assert.equal(currentA.draftRevision,aa.draftRevision);
 assert.ok(currentA.history.some(j=>j.jobId===done.id&&j.status==='done'));
 const original=await s.original(done.draftOperationId,a);
 assert.equal(original.state,'recorded');
 assert.deepEqual(original.receipt.jobIds,[done.id]);
 await s.draftRegion(a);
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.independentS6Adopt=[];
  chrome.runtime.sendMessage=async(msg,...args)=>{
   const r=await send(msg,...args);
   if(msg.op==='draft.target'&&msg.request?.op==='preview'&&msg.request?.change?.kind==='adopt')
    globalThis.independentS6Adopt.push({op:msg.request.change.kind,ok:r.ok,error:r.error});
   return r;
  };
 });
 await worker.evaluate(()=>{globalThis.independentS5.authorizedJobIds=[];});
 await button('核对采用反推').click();
 const refused=await s.wait(()=>page.evaluate(()=>globalThis.independentS6Adopt.at(-1)),'现时撤权的实际采用');
 assert.deepEqual(refused,{op:'adopt',ok:false,error:'DENIED'});
 assert.equal((await read(a)).text,aa.text);
 assert.equal(await region.getByRole('region',{name:'确认差异'}).count(),0);
 await worker.evaluate(()=>{globalThis.independentS5.authorizedJobIds=null;});
 await page.evaluate(()=>globalThis.independentS6Adopt.length=0);
 await button('核对采用反推').click();
 const reply=await s.wait(()=>page.evaluate(()=>globalThis.independentS6Adopt.at(-1)),'正常入口采用差异');
 const diff=region.getByRole('region',{name:'确认差异'});
 let adopted=false;
 if(reply.ok){
  await diff.waitFor();
  await button('确认修改').click();
  await s.wait(async()=>{const row=await read(a);return row.draftRevision===aa.draftRevision+1;},'确切采用版本');
  assert.ok((await read(a)).text.includes(done.reversePrompt));
  adopted=true;
 } else {
  assert.equal(reply.error,'SOURCE_STALE');
  assert.equal(await diff.count(),0);
  assert.equal((await read(a)).text,aa.text);
 }
 assert.equal((await read(b)).text,bb.text);
 assert.equal((await s.observed()).captures.length,1);
 report.cases['ED-02-16-late-preparation-reopens-only-in-origin-and-needs-explicit-adopt']={
  passed:adopted,sameImageDifferentDrafts:true,lateHistoryOnlyInA:true,jobId:done.id,attemptId:done.nativeReverseId,executionOperationId:done.draftOperationId,
  executionReceiptReadable:true,foreignDraftRefused:wrongDraft.error,revokeRefusesOriginalDraft:refused.error,bothDraftsHadZeroAutomaticChangesBeforeAction:true,otherDraftHasNoAdoptionAction:true,normalAdoptReply:reply,adoptedOriginalResult:adopted,
  actualIsolatedHandoffs:1
 };
}
