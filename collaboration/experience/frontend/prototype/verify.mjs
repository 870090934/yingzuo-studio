import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
assert.ok(process.argv[2], '请指定专用原型证据目录');
const out = resolve(process.argv[2]);
await mkdir(out,{recursive:true});
const files = new Map([
  ['/', ['index.html','text/html']],
  ['/theme.css',['theme.css','text/css']],
  ['/desk.css',['desk.css','text/css']],
  ['/desk.mjs',['desk.mjs','text/javascript']],
]);
const server = createServer(async (req,res)=>{
  if (req.url === '/favicon.ico') {res.writeHead(204).end();return;}
  const entry = files.get(req.url);
  if (!entry) {res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; object-src 'none'; frame-ancestors 'none'"});
  res.end(await readFile(new URL(entry[0],import.meta.url)));
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const url = 'http://127.0.0.1:'+server.address().port+'/';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
const context = await browser.newContext({colorScheme:'dark',reducedMotion:'reduce'});
const requests=[],refused=[],errors=[];
try {
  await context.route('**/*',route=>{
    const href = route.request().url();
    if (!href.startsWith(url)) {refused.push(new URL(href).origin);return route.abort();}
    requests.push(new URL(href).pathname);
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text());});
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);
  await page.locator('#panel-works').waitFor();
  assert.deepEqual(await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('button').allTextContents(),['工作台','专业库','人物卡','我的资产']);
  assert.equal(await page.locator('#desk > .panel:visible').count(),5);
  await page.screenshot({path:join(out,'工作台-深色-1440.png')});

  const resize = page.getByRole('separator',{name:'调整导演与下一栏宽度'});
  const director = page.locator('#panel-director');
  const widthOf = async locator => (await locator.boundingBox()).width;
  const firstWidth = await widthOf(director);
  await resize.focus();
  await page.keyboard.press('ArrowRight');
  assert.ok((await widthOf(director)) > firstWidth);
  const box = await resize.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+16);
  const beforeDrag = await widthOf(director);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+23,box.y+16,{steps:4});
  await page.mouse.up();
  const dragWidth = await widthOf(director);
  assert.ok(dragWidth > beforeDrag);
  await page.getByLabel('创作意图').fill('导演便笺，不触发任务');
  await page.getByLabel('当前正文').fill('新增一行，待用户保存');
  await page.getByLabel('搜索参考素材').fill('样片 A');
  await page.getByRole('button',{name:'样片 A',exact:true}).click();
  await page.getByRole('button',{name:'折叠参考素材',exact:true}).click();
  assert.equal(await page.locator('#panel-references').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'恢复参考素材');
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('button',{name:'样片 A',exact:true}).getAttribute('aria-pressed'),'true');
  const openEditor = page.getByRole('button',{name:'最大化创作编辑',exact:true});
  await openEditor.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#desk').getAttribute('data-layout'),'professional');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'heading-editor');
  const spaceNav = page.getByRole('navigation',{name:'专业空间'});
  for (const [name,id] of [['导演','director'],['参考素材','references'],['专业配置','config'],['创作编辑','editor'],['作品与任务','works']]) {
    await spaceNav.getByRole('button',{name,exact:true}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'heading-'+id);
    assert.equal(await page.locator('#desk > .panel:visible').count(),1);
  }
  await page.getByRole('navigation',{name:'专业空间'}).getByRole('button',{name:'作品与任务',exact:true}).click();
  await page.getByRole('button',{name:'左侧栏',exact:true}).click();
  await page.getByRole('button',{name:'右侧栏',exact:true}).click();
  assert.equal(await page.locator('#panel-works .context:visible').count(),0);
  await page.getByRole('navigation',{name:'专业空间'}).getByRole('button',{name:'创作编辑',exact:true}).click();
  assert.equal(await page.locator('#panel-editor .context:visible').count(),2);
  assert.equal(await page.getByLabel('当前正文').inputValue(),'新增一行，待用户保存');
  await page.getByLabel('主题',{exact:true}).selectOption('light');
  assert.equal(await page.locator('.experience').getAttribute('data-theme'),'light');
  await page.screenshot({path:join(out,'专业创作编辑-浅色-1440.png')});
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.maximize),'editor');
  assert.ok(Math.abs(await widthOf(director)-dragWidth) < 2);

  const sizes=[];
  for (const width of [375,570,760,970,1024,1180,1440,1600]) {
    await page.setViewportSize({width,height:900});
    const fit = await page.evaluate(()=>{
      const widths = [document.documentElement.scrollWidth,document.body.scrollWidth];
      const computed = getComputedStyle(document.querySelector('#desk')).gridTemplateColumns;
      return {scrollWidth:Math.max(...widths),columns:computed.split(' ').length};
    });
    assert.ok(fit.scrollWidth<=width,JSON.stringify({width,...fit}));
    assert.equal(await page.locator('#desk > .panel:visible').count(),5);
    sizes.push({width,...fit});
  }
  await page.setViewportSize({width:375,height:850});
  await page.screenshot({path:join(out,'工作台-浅色-375.png'),fullPage:true});
  await page.getByRole('button',{name:'最大化创作编辑',exact:true}).click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.keyboard.press('Escape');

  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('radio',{name:'系列',exact:true}).check();
  await page.getByRole('button',{name:'镜头 2',exact:true}).click();
  assert.equal(await page.locator('#shot-info').textContent(),'侧转中景');
  await page.getByLabel('布局预设').selectOption('balanced');
  const seriesWidth = await widthOf(director);
  assert.ok(Math.abs(seriesWidth-dragWidth) > 3);
  const dock = page.getByRole('region',{name:'全局生成控制栏'});
  await page.getByRole('button',{name:'反推加工',exact:true}).click();
  const reverse = page.getByRole('dialog',{name:'分类反推'});
  await reverse.getByRole('checkbox',{name:'整体提示词反推'}).check();
  await page.keyboard.press('Escape');
  await reverse.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'reverse-open');
  assert.equal(await page.getByRole('button',{name:'镜头 2',exact:true}).getAttribute('aria-pressed'),'true');
  for (const action of ['确认输出','一键生成','生成']) assert.equal(await page.getByRole('button',{name:action,exact:true}).isEnabled(),false);

  const main = page.getByRole('navigation',{name:'主导航',exact:true});
  for (const [item,query] of [['专业库','摄影'],['人物卡','练习'],['我的资产','样片 A']]) {
    await main.getByRole('button',{name:item,exact:true}).click();
    assert.equal(await page.getByRole('heading',{level:1,name:item}).isVisible(),true);
    assert.equal(await dock.isVisible(),false);
    await page.getByRole('searchbox',{name:'搜索'}).fill(query);
    assert.ok((await page.locator('#page-list li').count())>0);
    await main.getByRole('button',{name:'工作台',exact:true}).click();
  }
  await main.getByRole('button',{name:'我的资产',exact:true}).click();
  assert.equal(await page.getByRole('searchbox',{name:'搜索'}).inputValue(),'样片 A');
  await page.getByRole('button',{name:'搜索',exact:true}).click();
  const searchPage = page.getByRole('dialog',{name:'全局搜索'});
  await searchPage.getByRole('searchbox').fill('镜头方案');
  await searchPage.getByRole('button',{name:'专业库 · 镜头方案'}).click();
  assert.equal(await page.getByRole('heading',{name:'专业库',level:1}).isVisible(),true);
  await page.getByRole('button',{name:'通知',exact:true}).click();
  const notifications = page.getByRole('dialog',{name:'通知'});
  await notifications.getByText('暂无隔离通知。').waitFor();
  await page.keyboard.press('Escape');
  await notifications.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'notifications');
  await main.getByRole('button',{name:'工作台',exact:true}).click();
  await page.getByRole('radio',{name:'单张',exact:true}).check();
  assert.ok(Math.abs(await widthOf(director)-dragWidth) < 2);
  assert.equal(await page.getByLabel('当前正文').inputValue(),'新增一行，待用户保存');
  await page.reload();
  assert.ok(Math.abs(await widthOf(director)-dragWidth) < 2);
  const configOpener = page.getByRole('button',{name:'最大化专业配置',exact:true});
  await configOpener.click();
  await page.locator('#panel-config [data-maximize]').evaluate(control=>control.remove());
  await page.getByRole('button',{name:'返回常规',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'heading-config');
  await page.reload();

  const contrast = {};
  for (const theme of ['dark','light']) {
    await page.getByLabel('主题',{exact:true}).selectOption(theme);
    contrast[theme] = await page.evaluate(()=>{
      const tokens = getComputedStyle(document.body);
      function luminance(token) {
        return tokens.getPropertyValue(token).trim().slice(1).match(/../g).map(value=>parseInt(value,16)/255)
          .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
          .reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
      }
      return Object.fromEntries([
        ['--ink','--panel'],['--muted','--panel'],['--accent-text','--accent'],
        ['--accent','--selection'],['--focus','--raised'],['--control-edge','--raised'],
        ['--warning','--panel'],['--danger','--panel'],['--success','--panel'],
      ].map(pair=>{
        const [a,b] = pair.map(luminance).sort((a,b)=>b-a);
        return [pair.join(' / '),Number(((a+.05)/(b+.05)).toFixed(2))];
      }));
    });
    for(const [pair,value] of Object.entries(contrast[theme])) assert.ok(value >= (/(focus|control-edge)/.test(pair)?3:4.5),JSON.stringify({theme,pair,value}));
  }
  await page.getByLabel('主题',{exact:true}).selectOption('system');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.body.dataset.theme==='light');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.theme==='dark');
  await page.emulateMedia({forcedColors:'active'});
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches && document.activeElement !== document.body));
  assert.deepEqual(refused,[]);
  assert.deepEqual(errors,[]);
  const proof = {scope:'程序化 HTML/CSS 原型，合成资料，无扩展后台',chromium:browser.version(),sizes,contrast,
    flows:{fourPages:true,fivePanels:true,allFiveProfessionalSpaces:true,perSpaceRails:true,focusReturns:true,detachedTriggerFallback:true,forcedColorKeyboard:true,keyboardAndPointerDivider:true,
      collapsedPanelState:true,seriesLayoutIndependent:true,viewportThemeSwitch:true,editorAndFilterPreserved:true,layoutSessionReadback:true,reverseOnlyOpens:true,executionDisabled:true,scopedSearchAndNotice:true},
    requests:[...new Set(requests)],externalRequests:refused.length,browserErrors:errors};
  await writeFile(join(out,'result.json'),JSON.stringify(proof,null,2)+'\n');
  console.log(JSON.stringify(proof,null,2));
}finally{
  await context.close();
  await browser.close();
  await new Promise(done=>server.close(done));
}
