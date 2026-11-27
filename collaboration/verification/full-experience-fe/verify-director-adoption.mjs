import assert from 'node:assert/strict';
import {join} from 'node:path';

export async function verifyDirectorAdoption({page,send,sourceId,out}){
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
  await action('确认应用所选项',confirm).click();
  const receipt=panel.getByRole('region',{name:'事务回执',exact:true});
  await receipt.getByText(/原操作号/).waitFor();
  await receipt.getByText('当前工作台没有为这类导演操作提供整套撤销。',{exact:true}).waitFor();
  const applied=await send('state');
  assert.equal(applied.draft.prompt,body);
  assert.equal(applied.prefs.quick.ratio,'3:4');
  assert.ok(applied.draft.inputs.parameters.some(item=>item.id==='camera_variation'));
  assert.ok(!applied.draft.inputs.parameters.some(item=>item.id==='lighting'));
  assert.deepEqual(applied.jobs,before.jobs);
  const originalOperation=await receipt.getByText(/原操作号/).textContent();
  await page.screenshot({path:join(out,'导演对话-已采用回执.png')});
  return {name:'P05',samePlan:template.id,revision:template.version,sameDiff:true,cancelledWithoutWrite:true,
    manualParagraphsRetained:true,receipt:originalOperation,undo:'当前宿主无撤销',jobsAdded:0};
}
