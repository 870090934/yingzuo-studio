import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('.',import.meta.url));
const out=process.env.YINGZUO_UNIFIED_OUTPUT||join(root,'evidence','统一修正');
const native=process.argv.includes('--native');
const source=process.env.YINGZUO_COMPLETE_SHA||execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||
  'D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  headless:!native,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const errors=[],external=[],runs=[];
const cases=native?[[2560,1440]]:[[2560,1440],[1920,1080]];
const exact=(root,role,name)=>root.getByRole(role,{name,exact:true});
const button=(root,name)=>exact(root,'button',name);
const field=(root,name)=>exact(root,'textbox',name);
const check=(root,name)=>exact(root,'checkbox',name);
const combo=(root,name)=>exact(root,'combobox',name);
const route=(page,id)=>page.locator('[data-page="'+id+'"]').waitFor();
const main=page=>page.locator('main.workbench:not([hidden])');

const typeItems={
  brand:'.top .brand',navigation:'.top-nav .ui-button',column:'.column-head h1',
  group:'.group-head .group-toggle',card:'.character-row strong',conversation:'.message.user',
  prompt:'.paragraph p',paragraph:'.paragraph h2',parameter:'.light-controls .ui-meter',
  action:'.new-combo',tab:'.panel-tabs button',badge:'.mock-tag',
  explanation:'.speaker',time:'.saved',execution:'.dock-summary',primary:'.run-primary strong',
  tree:'.choice-list .ui-button',
};
const dimensions={
  top:'.top',toolbar:'.subbar',column:'.column-head',dock:'.dock',button:'.new-combo',
  primary:'.run-primary',input:'.compose-line input',select:'.density-select',tab:'.panel-tabs button',
  tree:'.choice-list .ui-button',parameter:'.light-controls .ui-meter',control:'.tools .ui-button',
  badge:'.mock-tag',icon:'.brand svg',checkbox:'.character-row .pick',switch:'.switch',slider:'.light-controls input[type=range]',
};
async function readings(page){
  return page.evaluate(({typeItems,dimensions})=>{
    const visible=sel=>Array.from(document.querySelectorAll(sel)).find(node=>node.getClientRects().length);
    const element=(sel)=>{const node=visible(sel);if(!node)return null;
      const b=node.getBoundingClientRect(),c=getComputedStyle(node);
      return {height:+b.height.toFixed(2),width:+b.width.toFixed(2),font:c.fontSize,weight:c.fontWeight,line:c.lineHeight};};
    const collect=items=>Object.fromEntries(Object.entries(items).map(([key,sel])=>[key,element(sel)]));
    const root=getComputedStyle(document.documentElement);
    return {
      type:collect(typeItems),controls:collect(dimensions),fontFamily:root.fontFamily,font:root.fontSize,
      screen:[screen.width,screen.height],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
      visualViewportScale:visualViewport.scale,document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
      tokens:Object.fromEntries(['--gutter','--gap','--group-gap','--h-tab','--radius-control','--size-thumb'].map(key=>[key,root.getPropertyValue(key).trim()])),
    };
  },{typeItems,dimensions});
}
async function audit(page,size){
  const rows=[],series={},scales={};
  const nav=page.locator('.top');
  const workbench=()=>button(nav,'工作台').click();
  const mode=exact(page,'navigation','创作模式');
  const director=main(page).locator('.zone-director');
  const prompt=field(director,'导演消息');
  const geometry=()=>page.evaluate(()=>['.top','.zone-director','.dock'].map(selector=>{
    const r=document.querySelector(selector).getBoundingClientRect();
    return [r.x,r.y,r.width,r.height].map(n=>+n.toFixed(2));
  }));
  const additionalType={};
  async function reached(n,id,from,via,check){
    await route(page,id);
    await check?.();
    const result=await readings(page);
    assert.deepEqual(result.viewport,result.document,id+' root overflow');
    if(id==='references'){
      additionalType.tree=result.type.tree;
      assert.equal(additionalType.tree.font,'12px');
      assert.equal(additionalType.tree.height,27);
    }
    if(id==='library'||id==='preflight'){
      const css=await page.locator(id==='library'?'.local-page-title h1':'.extra-title h1').filter({visible:true}).first()
        .evaluate(node=>{const style=getComputedStyle(node);return [style.fontSize,style.fontWeight,style.lineHeight];});
      additionalType[id]=css;
      assert.deepEqual(css,id==='library'?['20px','600','28px']:['15px','600','22px']);
    }
    rows.push({n,id,from,via,arrived:page.url().split('#').at(-1),passed:true});
  }
  async function openHome(id,name){await workbench();await route(page,'workbench');await button(main(page),'展开'+name).click();await route(page,id);}
  async function back(id,title){await button(page,'返回 '+title).click();await route(page,id);}
  const directorRectKey=main(page).locator('.zone-director .director-compose');
  await page.goto(pathToFileURL(join(root,'index.html')).href+'#assets');
  if(native){
    const cdp=await page.context().newCDPSession(page);
    const {windowId}=await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'fullscreen'}});
    await page.waitForFunction(()=>innerWidth===2560&&innerHeight===1440);
  }
  await workbench();
  await reached('UI-01','workbench','我的资产','顶栏工作台',async()=>{
    assert.equal(await main(page).locator(':scope > .column:visible').count(),5);
    await field(director,'导演消息').fill('联验已发送的导演消息');
    await button(director,'发送').click();
    await prompt.fill('联验尚未发送的导演输入');
  });
  scales.标准=await readings(page);
  const expectType=(key,font,weight,line)=>assert.deepEqual(
    Object.values(scales.标准.type[key]).slice(2),[font+'px',String(weight),line+'px'],key);
  for(const values of [['brand',15,600,22],['navigation',14,500,20],['column',14,600,22],['group',13,500,20],
    ['card',13,500,20],['conversation',13,400,21],['prompt',13,400,22],['paragraph',13,500,22],['parameter',12,400,18],
    ['action',12,500,18],['tab',13,500,20],['badge',11,400,16],['explanation',11,400,17],['time',11,400,16],['execution',12,400,18],['primary',13,600,20]])expectType(...values);
  for(const [key,value] of Object.entries({top:38,toolbar:34,column:38,dock:54,tab:30,select:29,badge:19,checkbox:14,switch:16,slider:4}))
    assert.equal(scales.标准.controls[key].height,value,key);

  const density=combo(page.locator('.subbar'),'界面密度');
  for(const label of ['紧凑','宽松']){
    await density.selectOption(label);
    scales[label]=await readings(page);
  }
  assert.ok(scales.紧凑.controls.button.height<scales.标准.controls.button.height);
  assert.ok(scales.宽松.controls.button.height>scales.标准.controls.button.height);
  assert.equal(scales.宽松.type.conversation.font,'14px');
  await density.selectOption('宽松');
  await page.reload();
  await route(page,'workbench');
  assert.equal(await density.inputValue(),'宽松');
  await density.selectOption('标准');

  let operationMarkers={};
  const preserve=exact(main(page).locator('.zone-editor'),'group','明确保留');
  await check(preserve,'主体姿态').check();
  assert.equal(await check(preserve,'主体姿态').isChecked(),true);
  const editorColumn=main(page).locator('.zone-editor');
  const promptBox=await editorColumn.locator('.editor-box').boundingBox();
  const preserveBox=await preserve.boundingBox();
  assert.ok(promptBox.height<=401);
  assert.ok(preserveBox.y>=promptBox.y+promptBox.height);
  assert.ok(preserveBox.y+preserveBox.height<=(await editorColumn.boundingBox()).y+(await editorColumn.boundingBox()).height);
  const sourceToggle=check(main(page).locator('.zone-references'),'样片参考参与生图');
  await sourceToggle.uncheck();
  assert.ok(await check(preserve,'主体姿态').isDisabled());
  assert.ok(await check(preserve,'主体姿态').isChecked());
  assert.ok(await check(preserve,'人物身份').isEnabled());
  await sourceToggle.check();
  assert.ok(await check(preserve,'主体姿态').isEnabled());
  assert.equal(await main(page).locator('.zone-references').getByRole('button',{name:'明确保留项',exact:true}).count(),0);
  operationMarkers.preserve={promptHeight:promptBox.height,preserveTop:preserveBox.y,
    sourceDisabledWhileExcluded:true,selectionSurvivesSourceToggle:true};
  const region=await editorColumn.boundingBox(), footer=await editorColumn.locator('.editor-foot').boundingBox();
  await page.screenshot({path:join(out,'创作编辑-'+size[0]+(native?'-实屏':'')+'.png'),
    clip:{x:region.x,y:region.y,width:region.width,height:Math.min(region.height,footer.y+footer.height-region.y)}});

  const preview=main(page).locator('.zone-works');
  const image=preview.locator('.preview-art').first();
  await image.evaluate(img=>img.decode());
  const fitted=await image.evaluate(img=>({width:img.width,height:img.height,natural:[img.naturalWidth,img.naturalHeight],fit:getComputedStyle(img).objectFit}));
  assert.equal(fitted.fit,'contain');
  assert.ok(Math.min(fitted.width/fitted.natural[0],fitted.height/fitted.natural[1])>1);
  await button(preview,'实际尺寸').click();
  assert.deepEqual(await image.evaluate(img=>[img.width,img.height]),fitted.natural);
  await button(preview,'适应窗口').click();

  const separator=page.getByRole('separator',{name:'调整导演与参考素材栏宽'});
  const widthBefore=await separator.getAttribute('aria-valuenow');
  await separator.focus();
  await page.keyboard.press('ArrowRight');
  const widthAfter=await separator.getAttribute('aria-valuenow');
  assert.notEqual(widthBefore,widthAfter);
  await prompt.fill('联验尚未发送的导演输入');
  await button(director,'发送').click();
  await prompt.fill('需要跨空间保存的未发内容');
  const directorNode=await director.elementHandle();
  const directorGeometry=await geometry();
  const composer=await directorRectKey.boundingBox();

  for(const [n,id,title] of [['UI-02','references','参考素材'],['UI-03','professional','专业配置'],['UI-04','editor','创作编辑'],['UI-05','works','作品与任务']]){
    await openHome(id,title);
    await reached(n,id,'五栏工作台','展开'+title,async()=>{
      assert.deepEqual(await geometry(),directorGeometry);
      assert.equal(await prompt.inputValue(),'需要跨空间保存的未发内容');
      assert.ok(await directorNode.evaluate(node=>node.isSameNode(document.querySelector('.zone-director'))));
      assert.deepEqual(await directorRectKey.boundingBox(),composer);
      if(id==='editor'){
        assert.ok(await check(exact(page,'group','明确保留'),'主体姿态').isChecked());
        await field(page,'当前镜头正文').fill('单张独立正文');
      }
      if(id==='professional')await button(page,'参数设置').waitFor();
      if(id==='works'){
        const imageFrame=page.locator('.work-art-frame').filter({visible:true}).first();
        const width=(await imageFrame.boundingBox()).width;
        await exact(page,'slider','作品缩放').fill('135');
        await page.waitForFunction(previous=>document.querySelector('.work-art-frame').offsetWidth>previous,width);
        await button(page,'适应窗口').click();
        assert.equal((await imageFrame.boundingBox()).width,width);
        assert.equal(await imageFrame.locator('img').evaluate(node=>getComputedStyle(node).objectFit),'contain');
      }
    });
    await button(page,'‹ 五栏工作台').click();
    await route(page,'workbench');
    assert.equal(await separator.getAttribute('aria-valuenow'),widthAfter);
    assert.equal(await prompt.inputValue(),'需要跨空间保存的未发内容');
  }
  await openHome('references','参考素材');
  const spaceNav=exact(page,'navigation','工作台展开视图');
  const search=field(page,'搜索素材关键词');
  await search.fill('雨夜');
  for(const [title,id] of [['专业配置','professional'],['创作编辑','editor'],['作品与任务','works'],['参考素材','references']]){
    await button(spaceNav,title).click();
    await route(page,id);
    assert.deepEqual(await geometry(),directorGeometry);
    assert.ok(await directorNode.evaluate(node=>node.isSameNode(document.querySelector('.zone-director'))));
  }
  assert.equal(await search.inputValue(),'雨夜');
  await search.fill('');
  operationMarkers.director={directSpaceTransitions:4,sameReferenceQuery:true,rect:directorGeometry[1],compose:composer,sameNode:true,unsentPreserved:true,width:[widthBefore,widthAfter]};
  await button(nav,'专业库').click();
  await reached('UI-06','library','五栏工作台','顶栏专业库',async()=>await exact(page,'heading','专业库').waitFor());
  await button(page,'配方管理').click();
  await reached('UI-10','recipes','专业库','配方管理',async()=>{
    await button(page,'历史版本').click();
    await button(page,'编辑').click();
  });
  await back('library','专业库');
  await button(nav,'人物卡').click();
  await reached('UI-07','people','专业库','顶栏人物卡',async()=>await exact(page,'heading','人物卡').waitFor());
  await button(page,'人物卡制作 ＋').click();
  await reached('UI-15','person-builder','人物卡','人物卡制作',async()=>await button(page,'选择人物原照').waitFor());
  await back('people','人物卡');
  await button(nav,'我的资产').click();
  await reached('UI-08','assets','人物卡','顶栏我的资产',async()=>{
    await button(page,'上传资源 ⌄').click();
    await exact(page,'dialog','上传本地图片').waitFor();
    await page.keyboard.press('Escape');
    await exact(page,'dialog','上传本地图片').waitFor({state:'hidden'});
  });
  await button(nav,'设置').click();
  await reached('UI-11','settings','我的资产','顶栏设置',async()=>{
    await button(page,'外观与布局').click();
    assert.equal(await combo(page,'界面密度').inputValue(),'标准');
  });
  await button(page,'Agent 配置').click();
  await button(page,'打开 Agent 岗位管理').click();
  await reached('UI-16','roles','全局设置','Agent 配置 → 打开 Agent 岗位管理',async()=>await button(page,'工具权限').waitFor());
  await back('settings','全局设置中心');

  for(const [n,id,label] of [['UI-12','category-reverse','分类反推'],['UI-13','color-studio','色彩工作室'],['UI-14','structure','画面结构分析']]){
    await openHome('references','参考素材');
    await exact(page,'region','参考分类').getByRole('button',{name:'专业工具',exact:true}).click();
    await button(exact(page,'region','素材浏览'),label).click();
    await reached(n,id,'参考素材','专业工具 → '+label,async()=>await exact(page,'heading',id==='category-reverse'?'分类反推工作台':label).waitFor());
    await back('references','参考素材');
  }

  await openHome('professional','专业配置');
  await button(page,'方案混合').click();
  await button(page,'打开方案混合').click();
  await reached('UI-17','schemes','专业配置','方案混合 → 打开方案混合',async()=>await combo(page,'主方案').waitFor());
  await button(page,'核对采用').click();
  await reached('UI-19','conflicts','方案保存与混合','核对采用',async()=>await exact(page,'table','逐项差异').waitFor());
  await button(page,'返回方案混合').click();
  await route(page,'schemes');
  await openHome('works','作品与任务');
  await button(page,'修改这张').click();
  await reached('UI-20','retouch','作品与任务','修改这张',async()=>await exact(page,'region','修改来源').waitFor());
  await back('works','作品与任务');
  await workbench();
  await page.locator('.dock-summary button').click();
  await button(page.locator('.dock-details'),'模型与快速配方').click();
  await combo(page,'本次画幅').selectOption('4:3');
  await button(page,'应用本次设置').click();
  await button(page.locator('.dock-details'),'执行预检').click();
  await reached('UI-18','preflight','底部统一执行栏','详情 → 执行预检',async()=>{
    await exact(page,'region','最终执行输入').getByText(/明确保留.*主体姿态/).waitFor();
    assert.ok(await button(page,'提交生成（未授权）').isDisabled());
  });
  await button(page,'返回当前配置').click();
  await route(page,'editor');
  await workbench();
  await route(page,'workbench');

  await button(mode,'系列').click();
  const track=exact(page,'region','横向分镜轨道');
  await reached('UI-09','series','五栏工作台','创作模式 → 系列',async()=>{
    assert.equal(await main(page).locator(':scope > .column:visible').count(),5);
    const t=await track.boundingBox(),d=await director.boundingBox(),b=await page.locator('.dock').boundingBox();
    assert.ok(Math.abs(t.x-(d.x+d.width))<=1);
    assert.ok(t.y===d.y&&t.y+t.height<b.y);
    assert.deepEqual(await geometry(),directorGeometry);
    assert.equal(await prompt.inputValue(),'需要跨空间保存的未发内容');
    series.geometry={track:t,director:d,dock:b};
  });
  const collapse=button(page,'分镜');
  await collapse.click();await track.waitFor({state:'hidden'});
  assert.deepEqual(await geometry(),directorGeometry);
  await collapse.click();await track.waitFor();
  await button(track,'整套照片').click();
  await field(page,'整套说明').fill('全局固定窗边视觉');
  await button(page,'暂存当前范围').click();
  await check(page,'跨镜保持色彩与光影').uncheck();
  await button(page,'视觉锚点').click();
  await button(page,'选择视觉锚点').click();
  const picker=exact(page,'dialog','选择视觉锚点');
  await button(picker,'雨夜玻璃').click();
  await button(picker,'选用 1 张').click();
  await button(page,'范围与配置').click();
  await button(page,'新增镜头').click();
  await track.getByRole('button',{name:/新镜头$/}).click();
  assert.equal(await field(page,'单镜覆盖说明').inputValue(),'全局固定窗边视觉');
  await check(page,'继承整套配置').uncheck();
  await field(page,'单镜覆盖说明').fill('新镜独立视觉补充');
  await button(page,'暂存当前范围').click();
  await button(page,'前移镜头').click();
  assert.equal(await field(page,'单镜覆盖说明').inputValue(),'新镜独立视觉补充');
  await check(page,'锁定当前配置').check();
  assert.ok(await button(page,'移除镜头').isDisabled());
  assert.equal(await field(page,'单镜覆盖说明').getAttribute('readonly'),'');
  await button(main(page),'展开创作编辑').click();await route(page,'editor');
  assert.equal(await field(page,'当前镜头正文').getAttribute('readonly'),'');
  await button(page,'‹ 五栏工作台').click();await route(page,'series');

  await check(page,'锁定当前配置').uncheck();
  await button(page,'复制镜头').click();
  await track.getByRole('button',{name:/新镜头 副本/}).click();
  assert.equal(await field(page,'单镜覆盖说明').inputValue(),'新镜独立视觉补充');
  await button(page,'移除镜头').click();
  await button(page,'确认模拟操作').click();
  assert.equal(await track.getByRole('button',{name:/新镜头 副本/}).count(),0);
  await track.getByRole('button',{name:/新镜头$/}).click();
  const scope=combo(page,'系列执行范围');
  for(const [name,want] of [['单镜',1],['选中分镜',2],['全部分镜',7]]){
    await scope.selectOption(name);
    await button(page,'预检静态照片').click();await route(page,'preflight');
    await button(page,'视觉输入').click();
    const rowsInPreview=page.locator('details.studio-group').filter({hasText:'本次分镜'}).locator('li');
    assert.equal(await rowsInPreview.count(),want,name);
    series[name]=want;
    await button(page,'返回当前配置').click();await route(page,'series');
  }
  await button(page,'候选与选片').click();
  await button(page,'作为本镜正式片').click();
  await button(page,'确认模拟操作').click();
  await page.getByText('本地已选的示例正式片',{exact:true}).waitFor();
  await button(mode,'单张').click();
  await route(page,'workbench');
  await openHome('editor','创作编辑');
  assert.equal(await field(page,'当前镜头正文').inputValue(),'单张独立正文');
  await workbench();
  await button(mode,'系列').click();await route(page,'series');
  await button(page,'范围与配置').click();
  assert.equal(await field(page,'单镜覆盖说明').inputValue(),'新镜独立视觉补充');
  assert.equal(await scope.inputValue(),'全部分镜');
  await page.screenshot({path:join(out,'系列操作-'+size[0]+(native?'-实屏':'')+'.png')});
  const finalBox=await readings(page);
  assert.equal(rows.length,20);
  assert.deepEqual(rows.map(row=>row.n).sort(),Array.from({length:20},(_,i)=>'UI-'+String(i+1).padStart(2,'0')));
  return {size,entryMatrix:rows.sort((a,b)=>a.n.localeCompare(b.n)),scales,additionalType,series,workPreview:fitted,operationMarkers,finalBox};
}
try{
  await mkdir(out,{recursive:true});
  for(const [width,height] of cases){
    const opts=native?{viewport:null,offline:true,locale:'zh-CN'}:{viewport:{width,height},deviceScaleFactor:1,offline:true,locale:'zh-CN'};
    const context=await browser.newContext(opts);
    await context.route(/^https?:\/\//,route=>{external.push(route.request().url());return route.abort();});
    const page=await context.newPage();page.setDefaultTimeout(4500);page.on('pageerror',error=>errors.push(error.message));
    runs.push(await audit(page,[width,height]));
    await context.close();
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  const windows=JSON.parse(await readFile(join(root,'evidence','Windows显示环境.json'),'utf8'));
  await writeFile(join(out,native?'实际入口与字体-实屏.json':'实际入口与字体.json'),JSON.stringify({source,chromium:browser.version(),native,zoom:'100%',windows,runs,errors,external},null,2)+'\n');
  console.log(JSON.stringify({source,native,modes:runs.length,realEntrances:runs.reduce((sum,row)=>sum+row.entryMatrix.length,0),external,errors}));
}finally{await browser.close();}
