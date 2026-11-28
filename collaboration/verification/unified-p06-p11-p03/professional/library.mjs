import {createHash} from 'node:crypto';
import {workspaceParameterLibraries,builtinLibraries,photographyLibraries} from '../../../../src/shared/parameter-catalog.ts';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function verify({page,okay,assert,report,records}) {
  page.setDefaultTimeout(10000);
  const top=page.getByRole('navigation',{name:'主导航',exact:true});
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true}).first();
  const recipeRows=async()=>(await records([{table:'templates'}]))[0];
  const before=await recipeRows();
  const initial=await okay('state');
  await button('专业库',top).click();
  const directory=page.getByRole('region',{name:'专业库目录'});
  assert.equal(await directory.getByRole('button').count(),14);
  const search=page.getByRole('searchbox',{name:'搜索专业库'});
  const entries=[];
  for(const [id,lib] of Object.entries(workspaceParameterLibraries)) {
    await search.fill(id);
    const view=page.getByRole('region',{name:'专业库详情'});
    await view.getByRole('heading',{name:lib.name,exact:true}).waitFor();
    assert.ok((await view.innerText()).includes('内置库版本 '+lib.version+' · '+lib.presets.length+' 个预设'));
    entries.push({id,name:lib.name,revision:lib.version,presets:lib.presets.length,variables:lib.variables.length});
  }
  await search.fill('无此独立合成方案');
  await page.getByText('没有符合条件的专业库。',{exact:true}).waitFor();
  await search.fill('camera_variation');
  const dialog=page.getByRole('dialog',{name:'提示词参数配置器'});
  async function editor(entry){
    await button(entry).click();
    await dialog.waitFor();
    await dialog.getByText('正在读取参数库…',{exact:true}).waitFor({state:'hidden'});
    const body=await dialog.locator('.modal-body').innerText();
    assert.match(body,/镜头/);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    return body.trim();
  }
  const a=await editor('打开原配置器');
  await button('打开方案库').click();
  const scheme=page.getByRole('dialog').last();
  await scheme.waitFor();
  const schemeTitle=await scheme.getAttribute('aria-label')||await scheme.getByRole('heading').first().innerText();
  await page.keyboard.press('Escape');
  await scheme.waitFor({state:'hidden'});
  await button('返回工作台').click();
  const b=await editor('镜头方案');
  assert.equal(a,b);
  await button('人物卡',top).click();
  await button('新建人物卡').click();
  await page.getByText('标准人物卡 · 横向三视图',{exact:true}).waitFor();
  assert.equal(await button('保存人物卡').count(),1);
  assert.equal(await button('保存并制作三视图').count(),1);
  await page.getByText(/尚未选中创作参考。可以保存/).waitFor();
  const guide=await page.getByText(/“主原照”用于制作人物三视图/).innerText();
  const end=await okay('state');
  assert.deepEqual(end.draft,initial.draft);
  assert.deepEqual(end.jobs,initial.jobs);
  assert.deepEqual(end.cards,initial.cards);
  assert.deepEqual(await recipeRows(),before);
  report.cases.catalog={entries,builtin:Object.keys(builtinLibraries),look:Object.keys(photographyLibraries),special:['art_style','portrait-look'],cameraEditorSha256:digest(a),schemeTitle};
  report.cases.card={guide,emptySelection:true,separateSaveAndMake:true,newJobs:0,newCards:0};
  report.cases.preservation={templateRows:before.length,templateHash:digest(before),sameDraft:true};
}
