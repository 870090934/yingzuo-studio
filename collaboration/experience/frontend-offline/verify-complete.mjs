import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {routes as original} from './studio-data.js';
import {extraById,extraRoutes} from './studio-workflows.js';

const directory=fileURLToPath(new URL('.',import.meta.url));
const chromiumPath=process.env.CHROMIUM_PATH||'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe';
const playwrightPath=process.env.PLAYWRIGHT_CORE||'D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core';
const {chromium}=createRequire(import.meta.url)(playwrightPath);
const native=process.argv.includes('--native');
const layoutOnly=process.argv.includes('--layout-only');
const out=join(directory,'evidence','统一修正',native?'实屏2K':'隔离 Chromium');
const source=process.env.YINGZUO_COMPLETE_SHA||execFileSync('git',['rev-parse','HEAD'],{cwd:directory,encoding:'utf8'}).trim();
const address=pathToFileURL(join(directory,'index.html')).href;
const routes=[...original,...extraRoutes];
const hashes=buffer=>createHash('sha256').update(buffer).digest('hex');
const cases=[[2560,1440,1],[1920,1080,1],[2048,1152,1.25],[1707,960,1.5],[1536,864,1.25],[1280,720,1.5],[1024,768,1],[390,820,1]];
const browser=await chromium.launch({headless:!native,executablePath:chromiumPath,args:[
  '--disable-background-networking','--disable-lcd-text','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
]});
const external=[],pageErrors=[];
const results={source,chromium:browser.version(),browserZoom:'100%',native,cases:[],screenshots:[],interactions:[]};
await mkdir(out,{recursive:true});

async function newPage(viewport,dpr){
  const context=await browser.newContext({viewport,deviceScaleFactor:dpr,locale:'zh-CN',offline:true});
  await context.route(/^https?:\/\//,route=>{external.push(route.request().url());return route.abort();});
  const page=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',error=>pageErrors.push(error.message));
  return {context,page};
}
async function open(page,id){
  await page.goto(address+'#'+id);
  await page.locator('[data-page="'+id+'"]').waitFor();
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img=>img.getClientRects().length).map(img=>img.decode()));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
}
async function geometry(page){
  return page.evaluate(()=>{
    const box=selector=>{
      const node=document.querySelector(selector);
      if(!node||!node.getClientRects().length)return null;
      const rect=node.getBoundingClientRect();
      return [rect.x,rect.y,rect.width,rect.height].map(n=>+n.toFixed(2));
    };
    const top='.top';
    return {
      screen:[screen.width,screen.height],view:[innerWidth,innerHeight],dpr:devicePixelRatio,scale:visualViewport.scale,
      document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
      appTransform:getComputedStyle(document.querySelector('.app')).transform,appZoom:getComputedStyle(document.querySelector('.app')).zoom,
      top:box(top),tools:['.brand','.top-nav','.top-search','.task-link','.top-end button:nth-last-of-type(2)','.top-end button:last-of-type'].map(sel=>box(sel)),
      main:box('main:not([hidden])'),director:box('main:not([hidden]) .zone-director'),dock:box('.dock'),
      extraHorizontal:[...document.querySelectorAll('main:not([hidden]) .extra-page .studio-pane')].filter(node=>node.getClientRects().length&&node.scrollWidth>node.clientWidth+2)
        .map(node=>node.getAttribute('aria-label')),
    };
  });
}
async function shot(page,id){
  const file=id+'.png';
  const buffer=await page.screenshot({path:join(out,file),animations:'disabled'});
  results.screenshots.push({file,width:buffer.readUInt32BE(16),height:buffer.readUInt32BE(20),sha256:hashes(buffer)});
}
async function sweep(page,w,h,dpr,{capture=false,prefix='UI'}={}){
  let first;
  await open(page,'workbench');
  const run={size:[w,h],dpr,theme:await page.locator('html').getAttribute('data-theme'),views:[]};
  for(const [index,[id,title]] of routes.entries()){
    await open(page,id);
    const view=await geometry(page);
    const workbench=id==='workbench'||['references','professional','editor','works'].includes(id)||extraById[id]?.root==='workbench';
    assert.deepEqual(view.view,[w,h],id+' viewport');
    assert.deepEqual(view.document,[w,h],id+' document overflow');
    assert.equal(view.dpr,dpr);assert.equal(view.scale,1);assert.equal(view.appTransform,'none');assert.equal(view.appZoom,'1');
    assert.equal(view.main[2],w);
    if(index===0)first=view;
    assert.deepEqual(view.top,first.top,id+' top stability');
    assert.deepEqual(view.tools,first.tools,id+' common actions');
    if(workbench){
      assert.deepEqual(view.dock,first.dock,id+' common footer stability');
      assert.deepEqual(view.director,first.director,id+' director stability');
    }else{assert.equal(view.dock,null,id+' footer');assert.equal(view.director,null,id+' director');}
    assert.deepEqual(view.extraHorizontal,[],id+' pane overflow');
    if(capture)await shot(page,prefix+'-'+String(index+1).padStart(2,'0'));
    run.views.push({id,title,...view});
  }
  results.cases.push(run);
}

const button=(page,text)=>page.getByRole('button',{name:text,exact:true});
const modal=(page,text)=>page.getByRole('dialog',{name:text,exact:true});
const field=(page,text)=>page.getByRole('textbox',{name:text,exact:true});
const combo=(page,text)=>page.getByRole('combobox',{name:text,exact:true});
const check=(page,text)=>page.getByRole('checkbox',{name:text,exact:true});
const report=(test)=>results.interactions.push(test);

async function workflows(page){
  await open(page,'series');
  const track=page.getByRole('region',{name:'横向分镜轨道',exact:true});
  await track.waitFor();
  await button(page,'整套照片').click();
  await field(page,'整套说明').fill('保留窗边光影与人物身份');
  await button(page,'暂存当前范围').click();
  await button(page,'新增镜头').click();
  await track.getByRole('button',{name:/新镜头/}).click();
  await check(page,'继承整套配置').uncheck();
  await field(page,'单镜覆盖说明').fill('这镜只修改背景');
  await button(page,'暂存当前范围').click();
  await button(page,'前移镜头').click();
  assert.equal(await field(page,'单镜覆盖说明').inputValue(),'这镜只修改背景');
  await button(page,'保存系列版本').click();
  await button(page,'整套照片').click();
  assert.equal(await field(page,'整套说明').inputValue(),'保留窗边光影与人物身份');
  await shot(page,'状态-系列全局与单镜');
  report('UI-09 静态系列增镜、稳定 ID 排序、全局和单镜覆盖及版本');

  await open(page,'recipes');
  await field(page,'配方名称').fill('画面结构摘要·验收');
  await button(page,'添加变量').click();
  await field(page,'变量名称 4').fill('构图标签');
  await button(page,'本地校验').click();
  await modal(page,'配方本地校验').getByText(/本地检查通过/).waitFor();
  await page.keyboard.press('Escape');
  await button(page,'保存新版本').click();
  await button(page,'历史版本').click();
  await button(page,'v3').click();
  await page.getByText('画面结构摘要',{exact:true}).waitFor();
  assert.equal(await button(page,'保存新版本').isDisabled(),true);
  report('UI-10 本地配方校验、保存新修订、历史只读');

  await open(page,'settings');
  await button(page,'检测连接').click();
  await page.getByText(/未读取凭据/).waitFor();
  await combo(page,'默认图片模型').selectOption('GPT Image 2');
  await combo(page,'默认模型分辨率').selectOption('4K');
  await button(page,'保存设置').click();
  await button(page,'外观与布局').click();
  await combo(page,'界面主题').selectOption('浅色');
  await button(page,'保存设置').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await shot(page,'状态-浅色设置');
  await combo(page,'界面主题').selectOption('深色');
  await button(page,'保存设置').click();
  report('UI-11 保存主题和模型绑定，连接检查零外联');

  await open(page,'category-reverse');
  await button(page,'选择反推图片').click();
  let picker=modal(page,'选择反推图片');
  await picker.locator('input[type=file]').setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('local test')});
  await picker.getByText(/请选择 1–5 张/).waitFor();
  await picker.locator('input[type=file]').setInputFiles({name:'local-test.png',mimeType:'image/png',
    buffer:await readFile(join(directory,'reference','r05','media','lamp.png'))});
  await picker.getByText(/文件已在本机读取/).waitFor();
  await picker.getByRole('button',{name:'选用 1 张',exact:true}).click();
  await check(page,'白模').uncheck();
  await check(page,'线稿').uncheck();
  await button(page,'预检所选任务').click();
  await button(page,'运行本地模拟').click();
  assert.equal(await page.locator('.flow-rows').getByRole('button').count(),1);
  await check(page,'场景').check();
  await button(page,'预检所选任务').click();
  await button(page,'运行本地模拟').click();
  await page.getByRole('button',{name:/场景 · 文字 模拟失败/}).click();
  await button(page,'只重试失败轨').click();
  await page.getByRole('button',{name:/场景 · 文字 模拟完成 · 第 2 次/}).waitFor();
  await page.getByRole('button',{name:/场景 · 图片 模拟完成 · 第 1 次/}).click();
  await check(page,'参考图片').check();
  await check(page,'保存为资产').check();
  await button(page,'预览所选处置').click();
  await button(page,'确认模拟操作').click();
  assert.equal(await check(page,'local-test.png 参与生图').isChecked(),false);
  await check(page,'local-test.png 参与生图').check();
  await page.getByRole('button',{name:/整体提示词 · 文字/}).click();
  await check(page,'收录整体正文').check();
  await button(page,'预览所选处置').click();
  await button(page,'确认模拟操作').click();
  await shot(page,'状态-反推历史单轨');
  report('UI-12 本地导入校验、仅整体零分类、失败轨单独重试和三段溯源、参考加入与参与分离');

  await open(page,'editor');
  await button(page,'核对候选正文').click();
  const draftReview=modal(page,'核对反推候选与手改正文');
  await draftReview.getByText('当前原文',{exact:true}).waitFor();
  await button(page,'追加并保留手改').click();
  assert.match(await field(page,'当前镜头正文').inputValue(),/雨夜窗边写实人像/);
  report('UI-04 反推候选与手改分离，经明确选择追加');

  await open(page,'color-studio');
  await field(page,'选中色块 HEX').fill('not-a-color');
  await button(page,'应用色块编辑').click();
  await page.getByText(/色值须为/).filter({visible:true}).waitFor();
  await field(page,'选中色块 HEX').fill('#775588');
  await button(page,'应用色块编辑').click();
  await button(page,'保存色板').click();
  await button(page,'预览配置差异').click();
  await button(page,'确认模拟操作').click();
  await page.getByText('已采用 · 当前镜头',{exact:true}).waitFor();
  report('UI-13 无效色值拒绝、色板保存、采用为语义参考');

  await open(page,'structure');
  await check(page,'三分网格').uncheck();
  assert.equal(await page.locator('.flow-guides:visible').count(),0);
  await button(page,'收录选段').click();
  await button(page,'收录选段').click();
  await page.getByText(/已经收录/).filter({visible:true}).waitFor();
  await button(page,'已收录').click();
  await page.getByText('来源 雨夜窗边_003',{exact:true}).waitFor();
  report('UI-14 图层辅助切换、分段证据溯源和去重');

  await open(page,'person-builder');
  await button(page,'校对制作输入').click();
  assert.equal(await button(page,'确认独立模拟版本').isDisabled(),true);
  await check(page,'已检查模拟候选和身份范围').check();
  await button(page,'确认独立模拟版本').click();
  await button(page,'版本记录').click();
  await page.getByText('本地独立版本',{exact:true}).waitFor();
  report('UI-15 原照约束、人工检视、独立版本及身份保持');

  await open(page,'roles');
  assert.ok(await field(page,'岗位指令').getAttribute('readonly')!==null);
  await button(page,'工具权限').click();
  await button(page,'查看结构化能力').click();
  await modal(page,'结构化能力清单').getByText(/"authority": "none"/).waitFor();
  await page.keyboard.press('Escape');
  await button(page,'从当前版本衍生').click();
  assert.equal(await check(page,'启用本地岗位').isChecked(),false);
  await field(page,'岗位名称').fill('本地验收岗位');
  await button(page,'保存岗位新版本').click();
  await button(page,'工具权限').click();
  await page.getByText(/本地示例读取范围/).waitFor();
  report('UI-16 内置岗位只读、衍生默认未启用、版本保存及不扩权');

  await open(page,'schemes');
  await button(page,'查看专业解释').click();
  await modal(page,'人物光比 CR').waitFor();await page.keyboard.press('Escape');
  await button(page,'另存为方案').click();
  await button(page,'核对采用').click();
  await button(page,'确认所选差异').click();
  await page.keyboard.press('Escape');
  assert.equal(await button(page,'按原操作号撤销').isDisabled(),true);
  await button(page,'确认所选差异').click();
  await button(page,'确认模拟操作').click();
  assert.equal(await button(page,'确认所选差异').isDisabled(),true);
  await button(page,'按原操作号撤销').click();await button(page,'确认模拟操作').click();
  assert.equal(await button(page,'按原操作号撤销').isDisabled(),true);
  await button(page,'返回方案混合').click();
  await check(page,'锁定人物光比 CR').check();await button(page,'核对采用').click();
  assert.equal(await button(page,'确认所选差异').isDisabled(),true);
  await shot(page,'状态-冲突锁定');
  report('UI-17/19 来源差异、另存零写、取消、原号确认撤销和锁阻断');

  await open(page,'retouch');
  const original=await page.getByRole('region',{name:'修改来源'}).innerText();
  await button(page,'添加修改参考').click();
  picker=modal(page,'添加修改参考');
  await picker.getByRole('button',{name:'雨夜玻璃',exact:true}).click();
  await button(page,'选用 1 张').click();
  await field(page,'本轮修改要求').fill('仅调整窗外环境光');
  await button(page,'准备模拟候选').click();
  await button(page,'另存候选').click();
  await button(page,'确认模拟操作').click();
  await page.getByRole('button',{name:/retouch-\d+/}).click();
  assert.match(await page.getByRole('region',{name:'修改来源'}).innerText(),/雨夜窗边_003/);
  assert.match(original,/雨夜窗边_003/);
  await button(page,'校对修改输入').click();
  await page.locator('[data-page=preflight]').waitFor();
  assert.equal(await button(page,'提交生成（未授权）').isDisabled(),true);
  await button(page,'保存本地预检快照').click();
  await button(page,'冻结清单').click();
  await page.getByText('未发起',{exact:true}).waitFor();
  await shot(page,'状态-局改冻结预检');
  report('UI-18/20 局改只含唯一底图和本次参考、历史只读、快照冻结、未知费用禁止执行');

  await open(page,'assets');
  await button(page,'场景 · 分类图').waitFor();
  await button(page,'上传资源 ⌄').click();
  const upload=modal(page,'上传本地图片');
  const portable=await readFile(join(directory,'reference','r05','media','lamp.png'));
  await upload.locator('input[type=file]').setInputFiles({name:'cancelled-local.png',mimeType:'image/png',buffer:portable});
  await upload.getByText(/文件已在本机读取/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await button(page,'cancelled-local.png').count(),0);
  await button(page,'上传资源 ⌄').click();
  const transfer=await page.evaluateHandle(bytes=>{
    const drag=new DataTransfer();
    drag.items.add(new File([Uint8Array.from(bytes)],'linked-local.png',{type:'image/png'}));
    return drag;
  },[...portable]);
  await upload.locator('.flow-drop').dispatchEvent('drop',{dataTransfer:transfer});
  await upload.getByText(/文件已在本机读取/).waitFor();
  await button(page,'导入 1 张').click();
  await button(page,'linked-local.png').click();
  await button(page,'▷ 应用到创作').click();
  await open(page,'workbench');
  const placed=check(page,'linked-local.png 参与生图');
  assert.equal(await placed.isChecked(),false);
  await placed.check();
  await open(page,'preflight');
  await button(page,'视觉输入').click();
  await page.getByText('本次参与项',{exact:true}).waitFor();
  await page.locator('.flow-main li').filter({hasText:'linked-local.png'}).waitFor();
  await open(page,'workbench');
  await placed.uncheck();
  await check(page,'样片参考参与生图').uncheck();
  await open(page,'preflight');
  assert.equal(await page.locator('.flow-main li').filter({hasText:'linked-local.png'}).count(),0);
  assert.equal(await page.locator('.flow-main li').filter({hasText:'REF_0004763.jpg'}).count(),0);
  report('UI-01/08/18 拖入与解码、取消零入库、选用不发送、单图及分组掩码同步到预检');

  await open(page,'assets');
  const asset=button(page,'雨夜窗边_003.jpg');
  await asset.click({button:'right'});
  const menu=page.getByRole('menu',{name:'媒体快捷操作'});
  await menu.getByRole('menuitem',{name:'查看详情'}).waitFor();
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'收藏');
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await page.keyboard.press('Control+k');
  await field(page,'搜索样机内容').fill('配方');
  await button(page,'配方管理中心').click();
  await page.locator('[data-page=recipes]').waitFor();
  report('公共组件 右键导航及 Esc、全局搜索进入对应空间');

  await open(page,'workbench');
  await page.getByRole('navigation',{name:'创作模式'}).getByRole('button',{name:'系列',exact:true}).click();
  const actions=page.locator('.dock .run-actions');
  await actions.getByRole('button',{name:/一键生成/}).click();
  assert.equal(await button(page,'保存本地任务草稿').isDisabled(),true);
  await modal(page,'一键生成').getByText(/系列请使用/).waitFor();
  await page.keyboard.press('Escape');
  await check(page,'样片参考参与生图').check();
  await actions.getByRole('button',{name:/确认输出/}).click();
  assert.equal(await button(page,'保存本地任务草稿').isDisabled(),true);
  await check(page,'白模').check();
  await button(page,'保存本地任务草稿').click();
  await open(page,'works');
  await page.getByRole('button',{name:/^本地演示/}).click();
  assert.equal(await page.getByRole('region',{name:'作品详情',exact:true}).count(),0);
  await page.getByRole('region',{name:'任务说明',exact:true}).waitFor();
  const task=page.locator('.flow-task-list details').first();
  await task.locator('summary').first().click();
  await task.getByText('REF_0004763.jpg',{exact:true}).waitFor();
  await task.getByRole('button',{name:'模拟断开'}).click();
  await task.getByRole('button',{name:'核对原任务'}).click();
  await task.getByText(/模拟待核对/).waitFor();
  assert.equal(await page.locator('.flow-task-list > details').count(),1);
  await shot(page,'状态-任务待核对');
  report('UI-01/05 三按钮分工、系列一键阻断、加工只绑定来源及原号待核对');

  await open(page,'professional');
  const ratio=page.getByRole('spinbutton',{name:'光比数值'});
  await ratio.fill('1.237');
  await ratio.press('Enter');
  assert.equal(await ratio.inputValue(),'1.25');
  await page.getByRole('checkbox',{name:'锁定光比'}).check();
  assert.equal(await ratio.isDisabled(),true);
  await button(page,'恢复默认').click();
  assert.equal(await ratio.inputValue(),'1.25');
  await page.getByRole('checkbox',{name:'锁定光比'}).uncheck();
  await ratio.fill('999');
  await ratio.press('Enter');
  assert.equal(await ratio.inputValue(),await ratio.getAttribute('max'));
  await button(page,'恢复默认').click();
  report('UI-03 数值限界取步长、锁定同时保护滑块及恢复默认');

  await open(page,'workbench');
  const separator=page.getByRole('separator',{name:'调整导演与参考素材栏宽'});
  await separator.focus();await page.keyboard.press('ArrowRight');
  const width=await separator.getAttribute('aria-valuenow');
  await page.reload();await page.locator('[data-page=workbench]').waitFor();
  assert.equal(await separator.getAttribute('aria-valuenow'),width);
  await separator.focus();await page.keyboard.press('Home');
  report('母版栏宽在同一隔离浏览器重载后恢复，并能重置');
}
try{
  if(native){
    const {context,page}=await newPage(null,undefined);
    await open(page,'workbench');
    const session=await context.newCDPSession(page);
    const {windowId}=await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'fullscreen'}});
    await page.waitForFunction(()=>innerWidth===2560&&innerHeight===1440,undefined,{timeout:10000});
    await sweep(page,2560,1440,1,{capture:true});
    results.windows=JSON.parse(await readFile(join(directory,'evidence','Windows显示环境.json'),'utf8'));
    await context.close();
  }else{
    for(const [w,h,dpr] of cases){
      const {context,page}=await newPage({width:w,height:h},dpr);
      await sweep(page,w,h,dpr,{capture:w===2560||w===1920,prefix:w===2560?'UI':'1080-UI'});
      if(w===2560&&!layoutOnly){
        await workflows(page);
        await page.goto(address+'#settings');
        await button(page,'外观与布局').click();
        await combo(page,'界面主题').selectOption('浅色');
        await button(page,'保存设置').click();
        assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
        await sweep(page,w,h,dpr);
      }
      await context.close();
    }
  }
  assert.deepEqual(external,[]);assert.deepEqual(pageErrors,[]);
  results.external=external;results.pageErrors=pageErrors;
  await writeFile(join(out,'完整20浏览器验证.json'),JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify({source,native,rendered:results.cases.reduce((sum,row)=>sum+row.views.length,0),screenshots:results.screenshots.length,
    interactions:results.interactions,external:external.length,pageErrors:pageErrors.length},null,2));
}finally{await browser.close();}
