export async function verify(h){
 const {assert,page,read,okay,records,worker,report}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL);
 const f=await makeFixtures(h);
 await okay('portraitLook.open',{schema:2});
 const {draft}=await okay('state');
 assert.equal((await okay('draft.save',{...draft,expectedDraft:draft,sourceId:f.source,inputs:{...draft.inputs,source:true,identity:false,recipe:true,includePanelPrompt:true}})).saved,true);
 const target=await f.create('S5 在途预检和手稿');
 await f.byIntent(target,{action:'insert',text:'保存中的合成原稿 S5-FROZEN-SCOPE'});
 const region=await f.draftRegion(target);
 const bindingBefore=await read(target);
 await region.getByText('草稿执行与历史',{exact:true}).click();
 await page.evaluate(()=>{
  const real=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.s5late={log:[],release:null};
  chrome.runtime.sendMessage=async(msg,...args)=>{
   const res=await real(msg,...args);
   if(msg.op==='previewExecution'||msg.op==='cancelExecutionPreview')globalThis.s5late.log.push({op:msg.op,id:msg.operationId,issued:!!res?.data?.basis?.key,ok:res.ok});
   if(msg.op==='previewExecution'&&res.ok&&res.data?.dispatchable)await new Promise(r=>{globalThis.s5late.release=r;});
   return res;
  };
 });
 const before=await records([{table:'jobs'}]);
 await region.getByRole('button',{name:'预检生成',exact:true}).click();
 await page.waitForFunction(()=>typeof globalThis.s5late.release==='function');
 await page.keyboard.press('Escape');
 await region.waitFor({state:'hidden'});
 await f.draftRegion(target);
 await page.evaluate(()=>globalThis.s5late.release());
 await page.waitForFunction(()=>globalThis.s5late.log.some(v=>v.op==='cancelExecutionPreview'&&v.ok));
 const [preview,cancel]=await page.evaluate(()=>globalThis.s5late.log);
 assert.equal(preview.issued,true);assert.equal(cancel.id,preview.id);
 assert.equal(await region.getByRole('region',{name:'执行预检'}).count(),0);
 assert.equal((await read(target)).text,bindingBefore.text);
 assert.deepEqual(await records([{table:'jobs'}]),before);
 assert.deepEqual(await worker.evaluate(()=>globalThis.independentS5.trace),[]);
 report.cases['ED-20-late-preflight-revoked-after-close-and-reopen']={passed:true,issuedPreviewBeforeLateReply:true,canceledBySameOriginalId:true,durableDraftPreserved:true,zeroJobsAndHandoffs:true};
}
