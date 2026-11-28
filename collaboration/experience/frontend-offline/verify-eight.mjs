import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {defaultColumns,routes} from './studio-data.js';

const directory=fileURLToPath(new URL('.',import.meta.url));
const dep=process.env.PLAYWRIGHT_CORE||'D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core';
const native=process.env.CHROMIUM_PATH||'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe';
const {chromium}=createRequire(import.meta.url)(dep);
const url=pathToFileURL(join(directory,'index.html')).href;
const output=process.env.YINGZUO_VERIFY_EIGHT_OUTPUT||join(directory,'evidence','统一修正','前八页回归');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceSha=process.env.YINGZUO_COMPLETE_SHA||process.env.YINGZUO_SAMPLE_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',cwd:directory}).trim();
const browser=await chromium.launch({executablePath:native,headless:true,
  args:['--disable-background-networking','--disable-lcd-text','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND']});
const context=await browser.newContext({viewport:{width:2560,height:1440},deviceScaleFactor:1,locale:'zh-CN',offline:true});
const requests=[];
await context.route(/^https?:\/\//,route=>{requests.push(route.request().url());return route.abort();});
const page=await context.newPage();
page.setDefaultTimeout(5000);
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
const named=(name)=>page.getByRole('region',{name,exact:true});
const dimensions=buffer=>[buffer.readUInt32BE(16),buffer.readUInt32BE(20)];
const coordinate=async(locator)=>locator.boundingBox();
const expectText=(locator,text)=>locator.getByText(text,{exact:true}).waitFor();
const open=async(route)=>{await page.goto(url+'#'+route);await page.locator('[data-page="'+route+'"]').waitFor();};
async function assertRoute(route){await page.locator('[data-page="'+route+'"]').waitFor();assert.equal(new URL(page.url()).hash.split('?')[0],'#'+route);}
async function openExpanded(title,route){
  await button('展开'+title,named(title)).click();
  await assertRoute(route);
}

async function viewportEvidence(){
  const references=[];
  const captures=[];
  const viewportRuns=[];
  await mkdir(output,{recursive:true});
  for(const [index,[route,title]] of routes.entries()){
    const name='UI-0'+(index+1)+'.png';
    const original=await readFile(join(directory,'reference',name));
    references.push({route,title,name,size:dimensions(original),sha256:digest(original)});
    await open(route);
    await page.evaluate(async(index)=>{
      const preview=new Image();
      preview.src=index===0?'reference/image(20261127-210012).png':'reference/UI-0'+(index+1)+'.png';
      await Promise.all([preview.decode(),document.fonts.ready]);
    },index);
    const image=await page.screenshot({path:join(output,name)});
    assert.deepEqual(dimensions(image),[2560,1440]);
    captures.push({route,title,name,size:dimensions(image),sha256:digest(image)});
  }
  for(const [width,height] of [[2560,1440],[1920,1080],[1672,941],[1440,900],[1280,720],[1024,768],[390,820]]){
    await page.setViewportSize({width,height});
    const pages=[];
    for(const [route] of routes){
      await open(route);
      const sizing=await page.evaluate(()=>{
        const rect=selector=>{
          const node=document.querySelector(selector);
          if(!node)return null;
          const {x,y,width,height}=node.getBoundingClientRect();
          return [x,y,width,height].map(value=>+value.toFixed(2));
        };
        const visible=node=>node.getBoundingClientRect().width>0;
        const root=document.documentElement;
        const panes=[...document.querySelectorAll('main:not([hidden]) .column,main:not([hidden]) .studio-pane')].filter(visible);
        const publicControls=['.top .brand','.top-nav','.top-search','.task-link','.top-end button:nth-last-of-type(2)','.top-end button:last-of-type'].map(rect);
        return {rootSize:[root.scrollWidth,root.scrollHeight],dpr:devicePixelRatio,visualScale:visualViewport.scale,
          rootTransform:getComputedStyle(root).transform,appTransform:getComputedStyle(document.querySelector('.app')).transform,
          appZoom:getComputedStyle(document.querySelector('.app')).zoom,font:getComputedStyle(root).fontSize,
          top:rect('.top'),publicControls,main:rect('main:not([hidden])'),directorVisible:document.querySelector('.zone-director')&&visible(document.querySelector('.zone-director')),
          director:rect('.zone-director'),dock:rect('.dock'),panes:panes.length,
          horizontalPanes:panes.filter(node=>node.scrollWidth>node.clientWidth+1).map(node=>node.getAttribute('aria-label')||node.dataset.zone)};
      });
      assert.deepEqual(sizing.rootSize,[width,height],route+' at '+width+' root overflow');
      assert.equal(sizing.main[2],width,route+' main width');
      assert.equal(sizing.dpr,1);
      assert.equal(sizing.visualScale,1);
      assert.equal(sizing.rootTransform,'none');
      assert.equal(sizing.appTransform,'none');
      assert.equal(sizing.appZoom,'1');
      assert.equal(sizing.top[1],0);
      assert.deepEqual(sizing.horizontalPanes,[],route+' horizontal pane overflow at '+width);
      if(route==='workbench'||['references','professional','editor','works'].includes(route)){
        assert.equal(Math.round(sizing.dock[1]+sizing.dock[3]),height);
                assert.equal(sizing.directorVisible,true,route+' persistent director at '+width);
        if(width>1170)assert.ok(Math.abs(sizing.director[2]-width*defaultColumns[0]/100)<1);
      }else assert.equal(sizing.dock,null);
      if(route==='workbench')assert.equal(sizing.panes,width>1170?5:2);
      pages.push({route,...sizing});
    }
    const home=pages[0];
    for(const layout of pages){
      assert.deepEqual(layout.top,home.top,layout.route+' header geometry at '+width);
      assert.deepEqual(layout.publicControls,home.publicControls,layout.route+' top controls drift at '+width);
      if(layout.dock){
        assert.deepEqual(layout.dock,home.dock,layout.route+' dock geometry at '+width);
        assert.deepEqual(layout.director,home.director,layout.route+' director geometry at '+width);
      }
    }
    viewportRuns.push({width,height,pages});
  }
  return {references,captures,viewportRuns};
}

async function workbenchPaths(){
  await page.setViewportSize({width:2560,height:1440});
  await open('workbench');
  const before=await coordinate(named('导演'));
  const first=page.getByRole('separator',{name:'调整导演与参考素材栏宽'});
  const second=page.getByRole('separator',{name:'调整参考素材与专业配置栏宽'});
  assert.equal(await page.getByRole('separator').count(),4);
  const from=await coordinate(first);
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
  await page.mouse.down();
  await page.mouse.move(from.x+from.width/2+96,from.y+from.height/2,{steps:12});
  await page.mouse.up();
  const changed=await coordinate(named('导演'));
  assert.ok(Math.abs(changed.width-before.width-96)<2,'Pointer drag must update grid track instead of scaling.');
  const afterPointer=await second.getAttribute('aria-valuenow');
  await second.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(Number(await second.getAttribute('aria-valuenow')),Number(afterPointer)+1);
  await openExpanded('参考素材','references');
  assert.ok(Math.abs((await coordinate(named('导演'))).width-changed.width)<1,'Expanded director width must follow the mother layout.');
  await page.keyboard.press('Escape');
  await assertRoute('workbench');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'展开参考素材');
  await button('恢复栏宽').click();
  assert.ok(Math.abs((await coordinate(named('导演'))).width-before.width)<1);

  const director=named('导演');
  await director.getByRole('button',{name:'预设差异',exact:true}).first().click();
  const diff=page.getByRole('dialog',{name:/预设差异/});
  await diff.getByText(/模拟建议/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'预设差异');
  await director.getByRole('textbox',{name:'导演消息'}).fill('跨页保留的导演消息');
  await button('发送',director).click();
  await openExpanded('参考素材','references');
  await expectText(director,'跨页保留的导演消息');
  const input=director.getByRole('textbox',{name:'导演消息'});
  await input.fill('这段尚未发送');
  await button('拍摄单 · 查看详情').click();
  await page.locator('.dock-details').waitFor();
  const subnav=page.getByRole('navigation',{name:'工作台展开视图'});
  for(const [id,title] of routes.slice(2,5)){
    await button(title,subnav).click();
    await assertRoute(id);
    assert.equal(await input.inputValue(),'这段尚未发送');
    await page.locator('.dock-details').waitFor();
    await expectText(director,'跨页保留的导演消息');
  }
  await button('参考素材',subnav).click();
  await assertRoute('references');
  await button('拍摄单 · 收起').click();
  return {before:before.width,afterPointer:changed.width,delta:changed.width-before.width,keyboardStep:1,sharedDirectorMessage:true,unsentDirectorInputPreserved:true,dockDetailsPreserved:true};
}
async function referencePath(){
  const browse=named('素材浏览');
  await browse.getByRole('textbox',{name:'搜索素材关键词'}).fill('卧室');
  assert.equal(await browse.locator('.studio-card').count(),1);
  await button('卧室窗边_01.jpg',browse).click();
  const detail=named('详情与选用');
  await expectText(detail,'卧室窗边_01.jpg');
  await button('✓ 选用素材',detail).click();
  await button('✓ 已选用素材',detail).waitFor();
  await page.locator('.dock').getByText(/参考 4/).waitFor();
  await button('列表视图',browse).click();
  assert.ok(await browse.locator('.as-list').count());
  const choices=named('参考分类').getByLabel('参考素材固定分组');
  assert.deepEqual(await choices.getByRole('button').allTextContents(),['全部','人物卡','样片','加工参考','其他参考','专业工具']);
  await choices.getByRole('button',{name:/专业工具/}).click();
  await button('色彩工作室',browse).click();
  await assertRoute('color-studio');
  await button('返回 参考素材').click();
  await assertRoute('references');
  assert.ok(await button('✓ 选用素材',detail).isDisabled());
  await choices.getByRole('button',{name:/^全部$/}).click();
  await button('‹ 五栏工作台').click();
  await assertRoute('workbench');
  await page.locator('.linked-summary').getByText(/当前采用 3 组参考/).waitFor();
  return '素材检索／详情／选用后跨页回读';
}
async function professionalPath(){
  await openExpanded('专业配置','professional');
  const browse=named('专业方案库');
  await browse.getByRole('textbox',{name:'搜索方案（名称、标签、风格）'}).fill('柔光寝室');
  await button('柔光寝室 v3',browse).click();
  const inspector=named('参数与方案');
  const ratio=inspector.getByRole('slider',{name:/光比/}).first();
  const sliderLayout=await ratio.evaluate(input=>{
    const row=input.closest('.ui-meter'),text=row.querySelector('span'),output=row.querySelector('output,input[type=number]');
    const bounds=input.getBoundingClientRect();
    return {display:getComputedStyle(row).display,inputWidth:bounds.width,textRight:text.getBoundingClientRect().right,
      inputLeft:bounds.left,inputRight:bounds.right,numberLeft:output.getBoundingClientRect().left};
  });
  assert.equal(sliderLayout.display,'grid');
  assert.ok(sliderLayout.inputWidth>100&&sliderLayout.textRight<sliderLayout.inputLeft&&sliderLayout.inputRight<sliderLayout.numberLeft);
  await ratio.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await ratio.inputValue(),'1.15');
  await button('✓ 应用到当前创作',inspector).click();
  await button('‹ 五栏工作台').click();
  await assertRoute('workbench');
  assert.equal(await named('专业配置').getByRole('combobox',{name:'光影预设'}).inputValue(),'柔光寝室 v3');
  assert.equal(await named('专业配置').getByRole('slider',{name:'光比',exact:true}).inputValue(),'1.15');
  return '方案表筛选、键盘调参、采用快照回到母版';
}
async function editorPath(){
  await openExpanded('创作编辑','editor');
  const pane=named('提示词正文');
  const draft=pane.getByRole('textbox',{name:'当前镜头正文'});
  const source='本地验收镜头正文，仅在当前样机留存。';
  await draft.fill(source);
  await pane.getByRole('combobox',{name:'提示词版本'}).selectOption('v2');
  assert.equal(await draft.getAttribute('readonly'),'');
  assert.notEqual(await draft.inputValue(),source);
  await pane.getByRole('combobox',{name:'提示词版本'}).selectOption('v3');
  assert.equal(await draft.inputValue(),source);
  await button('修改要求',pane).click();
  await pane.getByRole('textbox',{name:'镜头修改要求'}).fill('保留窗外倒影');
  await button('执行预览',pane).click();
  await expectText(pane,source);
  await expectText(pane,'保留窗外倒影');
  const settings=named('执行预览与差异');
  await settings.getByRole('combobox',{name:'镜头画幅'}).selectOption('4:3');
  const model=settings.getByRole('combobox',{name:'镜头模型'});
  const resolution=settings.getByRole('combobox',{name:'模型分辨率'});
  assert.deepEqual(await resolution.locator('option').allTextContents(),['1K','1.5K','2K']);
  assert.equal(await settings.getByRole('combobox',{name:'模型质量'}).count(),0);
  await model.selectOption('GPT Image 2');
  await resolution.selectOption('4K');
  await settings.getByRole('combobox',{name:'模型质量'}).waitFor();
  await model.selectOption('Seedream 5.5');
  assert.equal(await resolution.inputValue(),'2K');
  assert.equal(await settings.getByText(/采样步数|提示词强度/).count(),0);
  assert.match(await page.locator('.dock-extra').innerText(),/参考 4 \/ 正文已选 \/ Seedream 5\.5 · 2K · 4:3 · 1 张/);
  await button('‹ 五栏工作台').click();
  await assertRoute('workbench');
  assert.equal(await named('创作编辑').getByRole('textbox',{name:'已同步镜头正文'}).inputValue(),source);
  await named('创作编辑').getByRole('checkbox',{name:'参与生成'}).click();
  await openExpanded('创作编辑','editor');
  assert.equal(await pane.getByRole('checkbox',{name:'参与生成'}).isChecked(),false);
  await button('执行预览',pane).click();
  await expectText(pane,'当前镜头的提示词未参与生成。');
  await button('生成 用已选配置').click();
  await expectText(page.getByRole('dialog',{name:'生成'}),'当前正文未参与。');
  await page.keyboard.press('Escape');
  return '逐镜编辑与旧版本、要求和画幅跨页回读，关闭正文参与后预览排除';
}
async function worksPath(){
  await page.getByRole('navigation',{name:'工作台展开视图'}).getByRole('button',{name:'作品与任务'}).click();
  await assertRoute('works');
  await button('作品缩略图 5').click();
  const inspector=named('作品详情');
  await expectText(inspector,'雨夜窗边_005.jpg');
  await inspector.getByRole('textbox',{name:'作品备注'}).fill('作品五的独立备注');
  await button('▣ 冻结配置',inspector).click();
  await expectText(inspector,'已冻结（样机）');
  await button('设为对比组',inspector).click();
  assert.equal(await page.locator('.two-works .preview-art').count(),2);
  await page.getByRole('button',{name:/进行中/}).first().click();
  await button('查看模拟任务').click();
  await page.getByRole('dialog',{name:'模拟任务详情'}).getByText(/进行中/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await inspector.count(),0);
  await button('全部作品',named('作品及任务导航')).click();
  await expectText(inspector,'雨夜窗边_005.jpg');
  assert.equal(await inspector.getByRole('textbox',{name:'作品备注'}).inputValue(),'作品五的独立备注');
  await button('▷ 再创作',inspector).click();
  await assertRoute('editor');
  await named('提示词正文').getByText(/来自作品 5/).waitFor();
  await button('‹ 五栏工作台').click();
  await named('作品与任务').getByRole('button',{name:'查看第 5 张作品'}).waitFor();
  return '作品选择、独立备注、冻结、对比和从原作返回编辑';
}
async function cataloguePath(){
  const main=page.getByRole('navigation',{name:'主导航'});
  await button('专业库',main).click();
  await assertRoute('library');
  await button('元素库').click();
  await button('梦核空间 v4',named('元素库')).waitFor();
  await button('方案库',page.getByRole('navigation',{name:'专业库分类'})).click();
  const browse=named('全部方案库');
  await button('梦核空间 v4',browse).click();
  const details=named('方案详情');
  await button('加入方案组 ＋',details).click();
  await button('应用到创作',details).click();
  await button('✓ 已应用到创作',details).waitFor();

  await button('人物卡',main).click();
  await assertRoute('people');
  await button('沈知意',named('人物卡列表')).click();
  const profile=named('角色编辑');
  await profile.getByRole('textbox',{name:'人物简要设定'}).fill('沈知意的独立本地设定');
  const retention=named('生成保留与联动配置');
  await retention.getByRole('checkbox',{name:/面部结构/}).uncheck();
  await button('人脸与五官',profile).click();
  assert.equal(await profile.getByRole('checkbox',{name:'锁定示例面部结构'}).isChecked(),false);
  await button('▷ 应用到创作',retention).click();
  await button('工作台',main).click();
  assert.match(await page.locator('.dock-extra').innerText(),/^沈知意 \/ 参考/);

  await button('我的资产',main).click();
  await assertRoute('assets');
  const assetGrid=named('资产浏览');
  await assetGrid.getByRole('textbox',{name:'搜索资产名称、描述或标签'}).fill('蕾丝');
  await button('蕾丝_材质_01.jpg',assetGrid).click();
  await button('▷ 应用到创作',named('资产详情')).click();
  await button('最近使用').click();
  await button('蕾丝_材质_01.jpg',assetGrid).waitFor();
  await button('移入回收站',assetGrid).click();
  await button('回收站').click();
  await button('蕾丝_材质_01.jpg',assetGrid).waitFor();
  await button('恢复选中项',assetGrid).click();
  await expectText(assetGrid,'当前范围没有可显示的资产。');
  await button('全部资产',page.getByRole('navigation',{name:'资产范围'})).click();
  await button('蕾丝_材质_01.jpg',assetGrid).click();
  await button('▷ 应用到创作',named('资产详情')).click();
  await button('批量管理').click();
  assert.ok(await button('移入回收站',assetGrid).isDisabled());
  await assetGrid.getByRole('checkbox',{name:'选择 蕾丝_材质_01.jpg'}).check();
  assert.equal(await button('移入回收站',assetGrid).isDisabled(),false);
  await assetGrid.getByRole('textbox',{name:'搜索资产名称、描述或标签'}).fill('城市夜景');
  assert.ok(await button('移入回收站',assetGrid).isDisabled());
  await button('工作台',main).click();
  await page.locator('.linked-summary').getByText(/1 项资产/).waitFor();
  return ['专业库分类、组合、单项采用','人物编辑、身份锁联动、采用后母版回读','资产检索、应用、回收与恢复，批量操作保护隐藏项，同一工作台回读'];
}
async function seriesPath(){
  await page.getByRole('navigation',{name:'创作模式'}).getByRole('button',{name:'系列',exact:true}).click();
  await assertRoute('series');
  await openExpanded('创作编辑','editor');
  const editor=named('提示词正文');
  assert.equal(await button('执行预览',editor).getAttribute('aria-pressed'),'true');
  await button('提示词正文',editor).click();
  const current=editor.getByRole('textbox',{name:'当前镜头正文'});
  await current.fill('镜头 02 原有手改段');
  const track=named('横向分镜轨道');
  await track.getByText(/当前执行/).waitFor();
  const dock=await coordinate(page.locator('.dock'));
  await button('整套照片',track).click();
  await editor.getByText(/^整套照片 · 系列说明/).waitFor();
  assert.equal(await page.locator('.shot-list .current').count(),0);
  await current.fill('整套照片在此写全局说明');
  await page.locator('.toast').waitFor({state:'hidden'});
  await page.screenshot({path:join(output,'UI-04-分镜轨道.png')});
  await button('分镜 03 回望',track).click();
  assert.notEqual(await current.inputValue(),'整套照片在此写全局说明');
  await button('分镜 02 转身与窗',track).click();
  assert.equal(await current.inputValue(),'镜头 02 原有手改段');
  assert.deepEqual(await coordinate(page.locator('.dock')),dock);
  await button('整套照片',track).click();
  assert.equal(await current.inputValue(),'整套照片在此写全局说明');
  await button('分镜 02 转身与窗',track).click();
  await button('分镜').click();
  await page.getByRole('navigation',{name:'创作模式'}).getByRole('button',{name:'单张',exact:true}).click();
  await assertRoute('workbench');
  return '静态照片系列在横向轨道切换全局与单镜，各自保留正文，执行栏不位移';
}
async function scrollEvidence(){
  await page.setViewportSize({width:1280,height:720});
  await open('workbench');
  const result=await page.evaluate(()=>{
    const ref=document.querySelector('.references-scroll'),work=document.querySelector('.works-scroll');
    ref.scrollTop=112;
    const workBefore=work.scrollTop;
    work.scrollTop=83;
    return {reference:ref.scrollTop,work:work.scrollTop,workBefore,dock:document.querySelector('.dock').getBoundingClientRect().bottom,
      document:document.scrollingElement.scrollTop};
  });
  assert.ok(result.reference>0&&result.work>0);
  assert.equal(result.workBefore,0);
  assert.equal(result.dock,720);
  assert.equal(result.document,0);
  await openExpanded('参考素材','references');
  await button('‹ 五栏工作台').click();
  const after=await page.evaluate(()=>({reference:document.querySelector('.references-scroll').scrollTop,
    work:document.querySelector('.works-scroll').scrollTop}));
  assert.deepEqual(after,{reference:result.reference,work:result.work});
  return {...result,after};
}

try{
  const rendering=await viewportEvidence();
  const layout=await workbenchPaths();
  const checks=[
    '母版指针拖动、键盘调宽、展开沿用导演宽度、恢复初始比例与 Esc 回焦',
    await referencePath(),await professionalPath(),await editorPath(),await worksPath(),...await cataloguePath(),await seriesPath(),
  ];
  const scroll=await scrollEvidence();
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  const trackScreenshot=await readFile(join(output,'UI-04-分镜轨道.png'));
  rendering.captures.push({route:'editor',title:'横向分镜轨道',name:'UI-04-分镜轨道.png',size:dimensions(trackScreenshot),sha256:digest(trackScreenshot)});
  const sourceFiles=Object.fromEntries(await Promise.all(
    ['index.html','workbench.jsx','workbench.css','workbench.js','studio-data.js','studio-pages.jsx','studio-editor.jsx','studio-pages.css','studio-ui.jsx','studio-ui.css','studio-density.css','studio-flow-management.jsx','studio-workflows.js'].map(async file=>
      [file,digest(await readFile(join(directory,file)))])));
  await writeFile(join(output,'八页交互验证.json'),JSON.stringify({
    sourceSha,browser:browser.version(),capture:'Chromium headless · DPR 1 · 2560×1440',
    ...rendering,layout,scroll,checks,sourceFiles,externalRequests:requests,pageErrors:errors,
  },null,2)+'\n');
  console.log(JSON.stringify({sourceSha,checks:checks.length,screenCases:rendering.viewportRuns.length*routes.length,layout,scroll},null,2));
}finally{await browser.close();}
