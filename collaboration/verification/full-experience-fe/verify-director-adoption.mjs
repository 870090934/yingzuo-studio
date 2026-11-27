import assert from 'node:assert/strict';
import {join} from 'node:path';

export async function verifyDirectorAdoption({page,send,sourceId,out,undo=false}){
  const body='第一段手改：保留原人物的站姿。\n\n第二段手改：仅在背景添加窗光。';
  await send('prefs.save',{prefs:{quick:{ratio:'1:1'}}});
  const prior=await send('state');
  const draft={...prior.draft,sourceId,prompt:body,promptEdited:true,inputs:{
    source:true,identity:false,recipe:true,white:false,decompose:false,
  }};
  await send('draft.save',{...draft,expectedDraft:prior.draft});
  await send('portraitLook.open',{schema:2});
  const libraries=await send('parameters.list');
  const modules=[['camera_variation','aspect_ratio','R02'],['lighting','CR','CR03']].map(([id,field,option])=>{
    const version=libraries.find(library=>library.id===id)?.config.library?.version;
    assert.ok(version);
    return {id,libraryVersion:version,preset:'',choice:{selections:{[field]:[option]},custom_values:{}},text:'合成组合 '+option};
  });
  const template=await send('template.save',{template:{
    id:'',kind:'generation',name:'P05 同源合成摄影组合',category:'摄影组合',description:'',
    instruction:'创作参考。',preserve:[],change:[],variables:[],mode:'reference',count:1,ratio:'3:4',
    identityStrategy:'none',version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0,
    photography:{schema:1,modules},
  }});
  await page.reload();
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
  const action=(name,where=panel)=>where.getByRole('button',{name,exact:true});
  await panel.getByLabel('摄影组合').selectOption(template.id);
  await action('连接本地助手').click();
  await panel.getByText(/当前方案 P05 同源合成摄影组合/).waitFor();
  const suggestion=panel.getByRole('region',{name:'导演建议',exact:true});
  await action('查看当前方案的采用差异',suggestion).click();
  await page.waitForFunction(()=>document.activeElement?.textContent==='整套配置');
  await panel.getByLabel(/光影.*CR03/).uncheck();
  await action('预检所选差异').click();
  await panel.getByText('预检差异（1 项）',{exact:true}).waitFor();
  const before=await send('state');
  const view=panel.locator('.creative-agent-tx-diff');
  const suggestionDiff=await view.innerText();
  assert.match(suggestionDiff,/关联画幅 1:1 → 3:4/);
  await action('查看并确认整套').click();
  const confirm=page.getByRole('dialog',{name:'确认应用整套差异',exact:true});
  await confirm.waitFor();
  await page.screenshot({path:join(out,'导演建议-同源采用确认.png')});
  await page.keyboard.press('Escape');
  await confirm.waitFor({state:'hidden'});
  const cancelled=await send('state');
  assert.deepEqual(cancelled.draft,before.draft);
  assert.deepEqual(cancelled.prefs,before.prefs);
  assert.deepEqual(cancelled.jobs,before.jobs);

  await action('更新本地会话').click();
  await panel.getByRole('heading',{name:'整套配置',exact:true}).waitFor({state:'hidden'});
  await panel.getByRole('textbox',{name:'创作消息',exact:true}).fill('帮我配置好');
  await action('发送').click();
  await panel.getByRole('heading',{name:'整套配置',exact:true}).waitFor();
  await panel.getByLabel(/光影.*CR03/).uncheck();
  await action('预检所选差异').click();
  await panel.getByText('预检差异（1 项）',{exact:true}).waitFor();
  assert.equal(await view.innerText(),suggestionDiff);
  assert.equal(await panel.getByRole('heading',{name:'整套配置',exact:true}).count(),1);
  await action('查看并确认整套').click();
  if(undo){
    await page.evaluate(()=>{
      const original=chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage=async message=>{
        const reply=await original(message);
        if(message.op==='agent.confirm'&&reply?.data?.ok){
          await new Promise(resolve=>{window.releaseDirectorReceipt=resolve;});
        }
        return reply;
      };
    });
  }
  await action('确认应用所选项',confirm).click();
  if(undo){
    await panel.getByText('工作台内容或所选范围已变化。继续对话前请重新连接。',{exact:true}).waitFor();
    await page.waitForFunction(()=>typeof window.releaseDirectorReceipt==='function');
    await page.evaluate(()=>window.releaseDirectorReceipt());
  }
  const receipt=panel.getByRole('region',{name:'事务回执',exact:true});
  await receipt.getByText(/原操作号/).waitFor();
  const applied=await send('state');
  assert.equal(applied.draft.prompt,body);
  assert.equal(applied.prefs.quick.ratio,'3:4');
  assert.ok(applied.draft.inputs.parameters.some(item=>item.id==='camera_variation'));
  assert.ok(!applied.draft.inputs.parameters.some(item=>item.id==='lighting'));
  assert.deepEqual(applied.jobs,before.jobs);
  const originalOperation=await receipt.getByText(/原操作号/).textContent();
  await page.screenshot({path:join(out,'导演对话-已采用回执.png')});
  const undoResult=undo?await verifyUndo({page,send,panel,receipt,originalOperation,applied,before,template,out}):undefined;
  return {name:'P05',samePlan:template.id,revision:template.version,sameDiff:true,cancelledWithoutWrite:true,
    manualParagraphsRetained:true,receipt:originalOperation,undo:undoResult,jobsAdded:0};
}

async function verifyUndo({page,send,panel,receipt,originalOperation,applied,before,template,out}){
  const section=receipt.getByRole('region',{name:'本次采用的撤销',exact:true});
  const prepare=section.getByRole('button',{name:'预检撤销本次采用',exact:true});
  const dialog=page.getByRole('dialog',{name:'确认撤销本次采用',exact:true});
  const approve=dialog.getByRole('button',{name:'确认撤销本次采用',exact:true});
  await prepare.click();
  await dialog.getByText('关联画幅 3:4 → 1:1',{exact:true}).waitFor();
  await dialog.getByText(originalOperation,{exact:false}).waitFor();
  assert.equal(await dialog.getByRole('region',{name:'光影',exact:true}).count(),0);
  assert.equal(await dialog.getByRole('region',{name:'镜头',exact:true}).count(),1);
  await page.screenshot({path:join(out,'导演采用-撤销差异.png')});
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.textContent==='预检撤销本次采用');
  const cancelled=await send('state');
  assert.deepEqual(cancelled.draft,applied.draft);
  assert.deepEqual(cancelled.prefs,applied.prefs);
  assert.deepEqual(cancelled.jobs,applied.jobs);

  await page.evaluate(()=>{
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.undoAttempts=[];
    window.undoChecks=[];
    chrome.runtime.sendMessage=async message=>{
      const result=await original(message);
      if(message.op==='agent.undoConfirm'){
        window.undoAttempts.push({operationId:message.operationId,originalOperationId:message.originalOperationId});
        if(result.data?.ok)throw new Error('合成验收：真实宿主回执送达前断开');
      }else if(message.op==='agent.undoCheck')window.undoChecks.push(message.operationId);
      return result;
    };
  });
  await prepare.click();
  await approve.click();
  await section.getByText(/撤销结果待核对/).waitFor();
  await page.screenshot({path:join(out,'导演撤销-回执待核对.png')});
  const attempts=await page.evaluate(()=>window.undoAttempts);
  assert.equal(attempts.length,1);
  assert.ok(originalOperation.endsWith(attempts[0].originalOperationId));
  await section.getByRole('button',{name:'核对原撤销操作',exact:true}).click();
  await section.getByText(/已撤销本次采用/).waitFor();
  await section.getByText('撤销操作号 '+attempts[0].operationId,{exact:true}).waitFor();
  await receipt.getByText(originalOperation,{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>({checks:window.undoChecks,attempts:window.undoAttempts})),
    {checks:[attempts[0].operationId],attempts});
  const reverted=await send('state');
  assert.equal(reverted.prefs.quick.ratio,before.prefs.quick.ratio);
  assert.equal(reverted.draft.prompt,before.draft.prompt);
  assert.deepEqual(reverted.draft.inputs.parameters??[],before.draft.inputs.parameters??[]);
  assert.deepEqual(reverted.jobs,applied.jobs);
  await page.screenshot({path:join(out,'导演撤销-原号回执.png')});

  await page.reload();
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  await panel.getByLabel('摄影组合').selectOption(template.id);
  await panel.getByRole('button',{name:'连接本地助手',exact:true}).click();
  await panel.getByRole('button',{name:'查看当前方案的采用差异',exact:true}).click();
  await panel.getByLabel(/光影.*CR03/).uncheck();
  await panel.getByRole('button',{name:'预检所选差异',exact:true}).click();
  await panel.getByRole('button',{name:'查看并确认整套',exact:true}).click();
  await page.getByRole('button',{name:'确认应用所选项',exact:true}).click();
  await prepare.click();
  await dialog.waitFor();
  const revised=await send('state');
  const anotherWindow=await page.context().newPage();
  try{
    await anotherWindow.goto(page.url());
    const reply=await anotherWindow.evaluate(draft=>chrome.runtime.sendMessage({
      portraitStudio:1,op:'draft.save',...draft,expectedDraft:draft,prompt:draft.prompt+'\n\n采用后另一窗口加入的正文。',
    }),revised.draft);
    assert.equal(reply?.ok,true,reply?.error);
  }finally{await anotherWindow.close();}
  const changed=await send('state');
  assert.notEqual(changed.draft.prompt,revised.draft.prompt);
  await approve.click();
  await section.getByText('草稿或配置器版本已变化。请查看当前状态。',{exact:true}).waitFor();
  const rejected=await send('state');
  assert.deepEqual(rejected.draft,changed.draft);
  assert.deepEqual(rejected.prefs,changed.prefs);
  assert.deepEqual(rejected.jobs,changed.jobs);
  await page.screenshot({path:join(out,'导演撤销-版本已过期.png')});
  await page.reload();
  const editor=page.getByRole('textbox',{name:'创作提示词',exact:true});
  await editor.waitFor();
  assert.equal(await editor.inputValue(),changed.draft.prompt);
  return {inverseRatios:['3:4','1:1'],cancelledWithoutWrite:true,focusRestored:true,
    restoredOnlyAccepted:true,staleRejectedWithoutWrite:true,applyReceiptAfterScopeChange:true,operation:attempts[0],sameIdChecks:1};
}
