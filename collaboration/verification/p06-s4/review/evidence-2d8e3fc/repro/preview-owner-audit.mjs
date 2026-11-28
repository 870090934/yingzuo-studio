export async function verify(runtime) {
 const {assert,page,openWorkbench,read,command,records,report}=runtime;
 const {makeFixtures}=await import(process.env.S4_FIXTURES_URL);
 const f=await makeFixtures(runtime);
 const snapshot=()=>records(['meta','assets','jobs','creations'].map(table=>({table})));
 const run=async(name,fn)=>{
  try{report.cases[name]={passed:true,...await fn()};}
  catch(e){report.cases[name]={passed:false,error:e.message,stack:e.stack.split('\n').slice(1,6)};}
 };
 const workbench=page.getByRole('region',{name:'草稿与作用域'});
 const panel=workbench.getByRole('region',{name:'导演草稿协作'});
 const diff=workbench.getByRole('region',{name:'确认差异'});
 const button=(label,which=workbench)=>which.getByRole('button',{name:label,exact:true});
 const draft=await f.create('S4独立导演和人工预览');
 const other=await f.create('S4独立另窗通知稿');
 await f.draftRegion(draft,page);
 const right=await openWorkbench();
 const senders=[];
 const changed=async(marker)=>{
  const n=await page.evaluate(()=>globalThis.independentPreviewBroadcasts);
  const r=await f.byIntent(other,{action:'insert',text:marker},right);
  assert.ok(r.current.text.includes(marker));
  await page.waitForFunction(previous=>globalThis.independentPreviewBroadcasts>previous,n);
  senders.push(r.current.draftRevision);
 };
 await page.evaluate(()=>{
  globalThis.independentPreviewBroadcasts=0;
  chrome.runtime.onMessage.addListener(m=>{
   if(m?.portraitStudio===1&&m.event==='draft-target-changed')++globalThis.independentPreviewBroadcasts;
  });
 });
 try{
  await run('ordinary-manual-preview-persists-after-another-draft-broadcast',async()=>{
   await workbench.getByLabel('草稿正文',{exact:true}).fill('独立保留的原人工正文');
   await button('核对正文修改').click();
   await diff.waitFor();
   await changed('别稿真实发布更新 A');
   await diff.waitFor({timeout:1500});
   assert.ok((await diff.innerText()).includes('独立保留的原人工正文'));
   const before=await snapshot();
   await button('取消修改',diff).click();
   await diff.waitFor({state:'hidden'});
   assert.deepEqual(await snapshot(),before);
   return {otherWriteWasReal:true,manualConfirmationRemained:true,cancelZeroWrites:true};
  });
  await run('director-owned-preview-is-invalidated-by-the-same-real-event',async()=>{
   await page.keyboard.press('Escape');
   await page.getByRole('dialog',{name:'创作草稿',exact:true}).waitFor({state:'hidden'});
   await page.getByRole('button',{name:'展开创作助手',exact:true}).first().click();
   await page.getByRole('button',{name:'与导演讨论创作草稿',exact:true}).click();
   await f.draftRegion(draft,page);
   await panel.getByLabel('允许读取所选段正文').check();
   await panel.getByLabel('允许建议和差异预览').check();
   await button('授权当前稿与范围',panel).click();
   await button('请导演分析本稿',panel).click();
   await button('选择此项并核对采用',panel).click();
   await diff.waitFor();
   await changed('别稿真实发布更新 B');
   await diff.waitFor({state:'hidden',timeout:2200});
   assert.equal((await read(draft)).draftRevision,0);
   return {otherWriteWasReal:true,staleDirectorConfirmationNoLongerShown:true,selectedDraftRevision:0};
  });
 }finally{await right.close();}
 assert.deepEqual(senders,[1,2]);assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);
}

