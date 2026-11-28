import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('.',import.meta.url));
const out=process.env.YINGZUO_SHOOTING_OUTPUT||join(root,'evidence','拍摄单');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||
  'D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const context=await browser.newContext({viewport:{width:2560,height:1440},deviceScaleFactor:1,offline:true,locale:'zh-CN'});
const errors=[],external=[],layouts=[];
await context.route(/^https?:\/\//,route=>{external.push(route.request().url());return route.abort();});
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));
page.setDefaultTimeout(4500);
const url=pathToFileURL(join(root,'index.html')).href;
const by=(root,role,name)=>root.getByRole(role,{name,exact:true});
const button=(root,name)=>by(root,'button',name);
const open=()=>button(page,'拍摄单 · 查看详情').click();
const sheet=by(page,'region','拍摄单 · 本次拟发送内容');
const check=(label,root=sheet)=>by(root,'checkbox',label);
const inSheet=label=>check(label+'参与生图（拍摄单）');
const wait=(root,pattern)=>root.getByText(pattern).first().waitFor();
const route=id=>page.locator('[data-page="'+id+'"]').waitFor();
const source=page.locator('main.workbench:not([hidden]) .zone-references');
const editor=page.locator('main.workbench:not([hidden]) .zone-editor');
const finalInput=by(page,'region','最终执行输入');

try{
  await mkdir(out,{recursive:true});
  await page.goto(url+'#workbench');
  await button(page,'拍摄单 · 查看详情').focus();
  await page.keyboard.press('Enter');
  await sheet.waitFor();
  await wait(sheet,/视觉输入 4 \/ 10 张/);
  await wait(sheet,/2:1 · CR02/);
  await page.locator('footer.dock').evaluate(node=>node.dataset.original='true');

  await inSheet('样片参考').uncheck();
  assert.equal(await check('样片参考参与生图',source).isChecked(),false);
  await wait(sheet,/视觉输入 3 \/ 10 张/);
  await wait(sheet,'人物身份');
  assert.equal(await sheet.getByText('构图与空间',{exact:false}).count(),0);
  await check('样片参考参与生图',source).check();
  assert.equal(await inSheet('样片参考').isChecked(),true);
  await inSheet('人物卡').uncheck();
  assert.equal(await check('人物卡参与生图',source).isChecked(),false);
  await inSheet('加工参考').uncheck();
  assert.equal(await check('加工参考参与生图',source).isChecked(),false);
  await wait(sheet,/视觉输入 2 \/ 10 张/);

  await sheet.locator('summary').click();
  await inSheet('雨夜玻璃_01.jpg').uncheck();
  await wait(sheet,/视觉输入 1 \/ 10 张/);
  await inSheet('雨夜玻璃_01.jpg').check();
  await wait(sheet,/视觉输入 2 \/ 10 张/);
  await sheet.locator('summary').click();

  await inSheet('提示词').uncheck();
  assert.equal(await check('参与生成',editor).isChecked(),false);
  await button(page,'生成 用已选配置').click();
  await wait(by(page,'dialog','生成'),'当前正文未参与。');
  await page.keyboard.press('Escape');
  await button(sheet,'执行预检').click();
  await route('preflight');
  await wait(finalInput,/明确保留.*构图与空间/);
  assert.equal(await finalInput.getByText('白模参考',{exact:true}).count(),0);
  await button(finalInput,'提示词正文').click();
  await wait(finalInput,'本范围没有正文。');
  await open();
  await inSheet('提示词').check();
  const expected=await finalInput.locator('pre').innerText();
  assert.match(expected,/^【场景与氛围】/);
  await wait(sheet,new RegExp([...expected].length+' 字'));
  await button(page,'创作编辑').click();
  await route('editor');
  await sheet.waitFor();
  assert.equal(await by(page,'textbox','当前镜头正文').inputValue(),expected);
  assert.equal(await page.locator('footer.dock').getAttribute('data-original'),'true');
  await inSheet('提示词').focus();
  await page.keyboard.press('Escape');
  assert.equal(await sheet.count(),0);
  assert.equal(await button(page,'拍摄单 · 查看详情').evaluate(node=>node===document.activeElement),true);
  assert.equal(await page.locator('[data-page]').getAttribute('data-page'),'editor');

  await button(page,'‹ 五栏工作台').click();
  await route('workbench');
  await open();
  await inSheet('人物卡').check();
  await inSheet('加工参考').check();
  await button(page,'系列').click();
  await route('series');
  await wait(sheet,/系列本轮 \d+ 镜正文/);
  await button(sheet,'执行预检').click();
  await route('preflight');
  assert.match(page.url(),/scope=series/);
  await page.goto(url+'#retouch');
  await route('retouch');
  await open();
  await wait(sheet,'唯一底图');
  assert.equal(await inSheet('人物卡').count(),0);
  await button(sheet,'执行预检').click();
  await route('preflight');
  assert.match(page.url(),/scope=retouch/);

  for(const [width,height] of [[2560,1440],[1920,1080],[390,720]]){
    await page.setViewportSize({width,height});
    await page.goto(url+'#workbench');
    await route('workbench');
    if(!await sheet.isVisible())await open();
    const box=await sheet.boundingBox();
    const dock=await page.locator('footer.dock').boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<dock.y);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    const viewport=await page.evaluate(()=>({css:[innerWidth,innerHeight],dpr:devicePixelRatio}));
    layouts.push({width,height,box,dock,viewport});
    await page.screenshot({path:join(out,'拍摄单-'+width+'.png')});
  }
  await sheet.screenshot({path:join(out,'拍摄单-窄窗局部.png')});
  await page.setViewportSize({width:1200,height:800});
  await sheet.screenshot({path:join(out,'拍摄单-深色局部.png')});
  await button(page,'设置').click();
  await route('settings');
  await button(page,'外观与布局').click();
  await by(page,'combobox','界面主题').selectOption({label:'浅色'});
  await button(page,'保存设置').click();
  await button(page,'工作台').click();
  await route('workbench');
  if(!await sheet.isVisible())await open();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await sheet.screenshot({path:join(out,'拍摄单-浅色局部.png')});
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await writeFile(join(out,'结果.json'),JSON.stringify({chromium:browser.version(),layouts,
    checks:['拍摄单与原栏双向勾选','来源保留随实际输入过滤','其他参考排除与原地恢复','拍摄单、当前编辑及预检共用正文',
      '展开视图沿用原底栏与状态','Escape 还焦','系列及局改读取各自预检','深浅色和三档视口'],
    errors,external},null,2)+'\n');
}finally{await browser.close();}
