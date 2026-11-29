export async function verify({assert,page,okay,read,report,records}) {
  const button=(tab,name)=>tab.getByRole('button',{name,exact:true});
  const dataUrl=await page.evaluate(()=>Object.assign(document.createElement('canvas'),{width:8,height:8}).toDataURL('image/png'));
  const {id:sourceId}=await okay('asset.add',{dataUrl,name:'合成工作台样片',setDraft:true});
  const before=(await okay('state')).draft;
  assert.equal(before.sourceId,sourceId);
  await button(page,'创作草稿').click();
  const startup=page.getByLabel(/打开工作台时的草稿/);
  await startup.selectOption('blank');
  await page.reload();
  const editor=page.getByRole('dialog',{name:'创作草稿'});
  await editor.waitFor();
  assert.equal(await editor.getByLabel(/草稿名称/).inputValue(),'未命名草稿');
  assert.equal(await editor.getByLabel(/新稿从空白开始/).isChecked(),true);
  assert.equal((await okay('draft.target',{request:{op:'list'}})).length,0);
  assert.deepEqual((await okay('state')).draft,before);

  await editor.getByLabel(/草稿名称/).fill('联验独立空白稿');
  await button(page,'新建草稿').click();
  await editor.getByText(/已核对原操作 .*草稿修订 0/).waitFor();
  const current=await editor.getByLabel(/打开草稿/).inputValue();
  const entry=await read({draftId:current,scope:{kind:'single'}});
  assert.equal(entry.sourceId,undefined);
  assert.equal(entry.text,'');
  await startup.selectOption('choose');
  await page.reload();
  await editor.waitFor();
  assert.equal(await editor.getByLabel(/打开草稿/).inputValue(),'');
  await editor.getByLabel(/打开草稿/).selectOption(current);
  await editor.getByLabel('草稿正文',{exact:true}).waitFor();
  await startup.selectOption('restore');
  await page.reload();
  await button(page,'创作草稿').click();
  await editor.getByLabel('草稿正文',{exact:true}).waitFor();
  assert.equal(await editor.getByLabel(/打开草稿/).inputValue(),current);
  assert.deepEqual((await okay('state')).draft,before);
  assert.deepEqual(await records([{table:'jobs'}]),[[]]);
  report.cases.draftStartup={draftId:current,opensBlankForm:true,blankFormWritesNothing:true,
    noInheritedSample:true,chooseWaitsForSelection:true,restoreSelectedOriginal:true,oldDraftUnchanged:true,jobs:0};
}
