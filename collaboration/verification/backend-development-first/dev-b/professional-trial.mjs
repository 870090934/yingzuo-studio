import {createHash} from 'node:crypto';

export async function verify({assert,page,okay,records,report}) {
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  const main=page.getByRole('navigation',{name:'主导航',exact:true});
  const snapshot=async()=>({
    tables:await records(['assets','images','cards','templates','jobs','creations','meta'].map(table=>({table}))),
    local:await page.evaluate(()=>chrome.storage.local.get(['draft','prefs'])),
  });
  const before=await snapshot();
  await button('专业库',main).click();
  await page.getByRole('searchbox',{name:'搜索专业库'}).fill('camera_variation');
  const detail=page.getByRole('region',{name:'专业库详情'});
  const field=detail.getByLabel(/返回工作台时定位/);
  await field.selectOption('field:aspect_ratio');
  const entry=button('返回工作台预览试拍',detail);
  await entry.click();
  const trial=page.getByRole('region',{name:'试拍预览'});
  await trial.getByText('定位内容',{exact:true}).waitFor();
  const shown=await trial.locator('dd').allTextContents();
  assert.ok(shown[1].includes('配置修订'));
  assert.match(shown[2],/画幅|比例/);
  assert.deepEqual(await snapshot(),before);
  await button('取消试拍并返回专业库',trial).click();
  await entry.waitFor();
  assert.equal(await field.inputValue(),'field:aspect_ratio');
  assert.equal(await entry.evaluate(node=>node===document.activeElement),true);
  assert.deepEqual(await snapshot(),before);
  report.cases.professionalTrial={field:'aspect_ratio',shown,originFocus:true,localAndSevenTablesUnchanged:true,
    snapshotSha256:createHash('sha256').update(JSON.stringify(before)).digest('hex')};
}
