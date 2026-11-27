import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

assert.ok(process.argv[2],'传入已有验证根目录下独占的证据路径');
const out=resolve(process.argv[2]);
await mkdir(out,{recursive:true});
const built=await build({
  entryPoints:[fileURLToPath(new URL('./shell-fixture.tsx',import.meta.url))],
  bundle:true,format:'esm',write:false,outdir:out,jsx:'automatic',
});
const site=new Map(built.outputFiles.map(file=>['/'+file.path.split(/[/\\]/).at(-1),file.contents]));
site.set('/',Buffer.from('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>映作独立壳测试</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/shell-fixture.css"><style>body{margin:0}h1,p{margin:0}</style><div id="app"></div><script type="module" src="/shell-fixture.js"></script></html>'));
const server=createServer((req,res)=>{
  if(req.url==='/favicon.ico'){res.writeHead(204).end();return;}
  const item=site.get(req.url);
  if(!item){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':req.url==='/'?'text/html; charset=utf-8':req.url.endsWith('.css')?'text/css':'text/javascript'});
  res.end(item);
});
await new Promise((done,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',done);});
const base='http://127.0.0.1:'+server.address().port+'/';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
const context=await browser.newContext({viewport:{width:1440,height:900}});
const external=[],errors=[];
try{
  await context.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(base)){external.push(new URL(url).origin);return route.abort();}
    return route.continue();
  });
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text());});
  await page.goto(base);
  const shell=page.locator('.yz-experience');
  await page.getByRole('heading',{name:'创作工作台'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceWidth==='wide');
  const editor=page.getByRole('textbox',{name:'现有正文'});
  const filter=page.getByRole('textbox',{name:'参考筛选'});
  await editor.fill('保留这段手稿');
  await filter.fill('某参考');
  const controller=page.getByRole('separator',{name:'调整导演与下一栏宽度'});
  const geometry=()=>page.locator('[data-yz-region=director]').boundingBox();
  const initial=(await geometry()).width;
  await controller.focus();
  await page.keyboard.press('ArrowRight');
  const keyboardWidth=(await geometry()).width;
  assert.ok(keyboardWidth>initial);
  const handle=await controller.boundingBox();
  await page.mouse.move(handle.x+handle.width/2,handle.y+16);
  await page.mouse.down();
  await page.mouse.move(handle.x+handle.width/2+24,handle.y+16,{steps:4});
  await page.mouse.up();
  const widened=(await geometry()).width;
  assert.ok(widened>keyboardWidth);
  await page.getByRole('button',{name:'折叠参考素材'}).click();
  await page.waitForFunction(()=>document.activeElement?.textContent==='恢复参考素材');
  await page.keyboard.press('Enter');
  assert.equal(await filter.inputValue(),'某参考');

  const openEditor=page.getByRole('button',{name:'最大化创作编辑'});
  await openEditor.click();
  await page.waitForFunction(()=>document.activeElement?.dataset.yzHeading==='editor');
  const nav=page.getByRole('navigation',{name:'专业空间',exact:true});
  for(const [section,id] of [['导演','director'],['参考素材','references'],['专业配置','config'],['作品与任务','works'],['创作编辑','editor']]){
    await nav.getByRole('button',{name:section,exact:true}).click();
    await page.waitForFunction(id=>document.activeElement?.dataset.yzHeading===id,id);
    assert.equal(await page.locator('[data-yz-region]:visible').count(),1);
  }
  assert.equal(await editor.inputValue(),'保留这段手稿');
  await page.getByRole('button',{name:'左侧栏',exact:true}).click();
  assert.equal(await page.locator('[data-yz-region=editor] .yz-x-left').isVisible(),false);
  await page.getByLabel('界面主题').selectOption('light');
  assert.equal(await shell.getAttribute('data-experience-theme'),'light');
  await page.screenshot({path:join(out,'工程壳-浅色专业编辑.png')});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='最大化创作编辑');

  const mainNav=page.getByRole('navigation',{name:'主导航'});
  for(const name of ['专业库','人物卡','我的资产']){
    await mainNav.getByRole('button',{name,exact:true}).click();
    assert.equal(await page.getByRole('heading',{level:1,name,exact:true}).isVisible(),true);
    assert.equal(await page.getByRole('region',{name:'全局生成控制栏'}).isVisible(),false);
    const host=page.locator('main:not([hidden]) [data-scroll-host]');
    assert.equal(await host.getAttribute('data-scroll-host'),'yz-x-page-scroll');
  }
  await mainNav.getByRole('button',{name:'工作台',exact:true}).click();
  assert.equal(await editor.inputValue(),'保留这段手稿');
  await page.evaluate(()=>window.experienceProof.bindAssets());
  await page.getByText('原资产选择 · pickForWorkbench · 可见').waitFor();
  await page.getByRole('button',{name:'返回创作',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.dataset.yzPageHeading==='workbench');
  await page.getByRole('button',{name:'选择原素材',exact:true}).click();
  await page.getByText('原资产选择 · pickForWorkbench · 可见').waitFor();
  await page.getByRole('button',{name:'返回创作',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.textContent==='选择原素材');

  const widths=[];
  for(const width of [375,570,760,970,1024,1180,1440,1600]){
    await page.setViewportSize({width,height:900});
    const expected=width>=1180?'wide':width>=760?'medium':width>=576?'compact':'narrow';
    await page.waitForFunction(expected=>document.querySelector('.yz-experience').dataset.experienceWidth===expected,expected);
    const measurement=await page.evaluate(()=>document.documentElement.scrollWidth);
    assert.ok(measurement<=width,JSON.stringify({width,measurement}));
    assert.equal(await page.locator('[data-yz-region]:visible').count(),5);
    widths.push({width,scrollWidth:measurement});
  }
  await page.evaluate(()=>window.experienceProof.changeWidth(480));
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceWidth==='narrow');
  await page.evaluate(()=>window.experienceProof.changeWidth(1600));
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceWidth==='wide');
  assert.deepEqual(await page.evaluate(()=>window.experienceProof.calls),[]);
  await page.getByRole('radio',{name:'系列',exact:true}).check();
  await page.getByLabel('原分镜轨道').waitFor();
  assert.equal(await page.getByRole('button',{name:'一键生成',exact:true}).isEnabled(),false);
  await page.getByText('一键生成 · 分镜先完成加工').waitFor();
  await page.getByRole('button',{name:'反推加工',exact:true}).click();
  await page.getByRole('dialog',{name:'分类反推原入口'}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'分类反推原入口'}).waitFor({state:'hidden'});
  await page.getByRole('button',{name:'确认输出',exact:true}).click();
  await page.getByRole('button',{name:'拍一套',exact:true}).click();
  await page.getByRole('radio',{name:'单张',exact:true}).check();
  await page.getByRole('button',{name:'一键生成',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.experienceProof.calls),['reverse.open','prepare','generate','pipeline']);
  const scopeWrites=await page.evaluate(()=>window.experienceProof.scopeWrites);
  assert.ok(scopeWrites.includes('standard')&&scopeWrites.includes('editor')&&!scopeWrites.includes('series'));
  await page.setViewportSize({width:375,height:900});
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceWidth==='narrow');
  await page.screenshot({path:join(out,'工程壳-窄窗.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:900});
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceWidth==='wide');
  assert.ok(Math.abs((await geometry()).width-widened)<4);
  await page.getByLabel('界面主题').selectOption('system');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceTheme==='light');
  assert.equal(await shell.evaluate(root=>getComputedStyle(root).colorScheme),'light');
  await page.emulateMedia({colorScheme:'dark',forcedColors:'active'});
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceTheme==='dark');
  await page.getByRole('button',{name:'映作，返回工作台'}).focus();
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches&&document.activeElement!==document.body));
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  const report={scope:'真实 React 外壳、isolated props 夹具，无扩展后台',chromium:browser.version(),widths,
    technical:{fiveSpaces:true,scrollHost:true,entryIntent:true,originalFocus:true,returnToWorkbench:true,persistentLayout:true,
      containerWidth:true,keyboardAndPointerDivider:true,systemAndForcedColors:true,originalCommandCallbacks:true,noExecutionDuringNavigation:true},
    externalRequests:external.length,errors};
  await writeFile(join(out,'shell-browser.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{
  await context.close();
  await browser.close();
  await new Promise(done=>server.close(done));
}
