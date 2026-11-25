// Exercise the production extension. Pass an evidence directory and optionally --baseline.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const sharp = require('sharp');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function main(){
 const output = path.resolve(process.argv[2]);
 const baseline = process.argv.includes('--baseline');
 const ext = path.resolve('dist/extension');
 const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'yingzuo-fit-'));
 const ctx = await chromium.launchPersistentContext(profile, {executablePath:process.env.CHROMIUM_PATH,
  headless:true, args:['--disable-extensions-except='+ext,'--load-extension='+ext],viewport:{width:1201,height:839}});
 try {
  await fs.mkdir(output,{recursive:true});
  const page = await ctx.newPage(), id = (await fs.readFile('extension-id.txt','utf8')).trim();
  await page.goto('chrome-extension://'+id+'/index.html');
  await page.getByRole('button',{name:'色彩工作室',exact:true}).click();
  const studio = page.locator('.cs-studio');
  const tab = name => studio.locator('nav').getByRole('button',{name,exact:true}).click();
  await tab('图片分析');
  const photo = await sharp(process.env.STUDIO_TEST_IMAGE || Buffer.from(require('../src/ui/web-check-images.json').blue.split(',')[1],'base64')).resize(864,1152,{fit:'cover',position:'centre'}).png().toBuffer();
  const landscape = await sharp(photo).resize(1200,500,{fit:'cover'}).png().toBuffer();
  const file = buffer => studio.getByLabel('打开本地图片').setInputFiles({name:'验收样片.png',mimeType:'image/png',buffer});
  await file(photo);
  async function measure(){
   return studio.locator('.cs-image').evaluate(node=>{
    const img=node.querySelector('img'),rect=el=>el.getBoundingClientRect();
    const i=rect(img),b=rect(node),cols=node.closest('.cs-cols');
    const s=rect(cols),panel=rect(node.closest('section'));
    const visible=i.top>=Math.max(s.top,panel.top)-1 && i.bottom<=Math.min(s.bottom,panel.bottom)+1 && i.left>=panel.left-1 && i.right<=panel.right+1;
    return {visible,width:i.width,height:i.height,top:i.top,bottom:i.bottom,available:[s.top,s.bottom],hitDelta:Math.max(Math.abs(i.width-b.width),Math.abs(i.height-b.height)),natural:[img.naturalWidth,img.naturalHeight]};
   });
  }
  const ready = ()=>page.waitForFunction(()=>document.querySelector('.cs-cols [role=status]')?.textContent.match(/采样|像素处理/)&&document.querySelector('.cs-image img')?.naturalWidth);
  const readings=[];
  async function check(name,narrow=false){
   await ready();
   await studio.locator('.cs-image').evaluate(n=>{
    n.closest('section').scrollTop=10000;
    const details=n.closest('section').querySelector('.cs-photo-readout');
    if(details)details.scrollTop=10000;
   });
   const m=await measure();readings.push({name,...m});
   if(!baseline){
    assert(m.visible,JSON.stringify(m));assert(m.width>8&&m.height>8);assert(m.hitDelta<=1);
    assert(Math.abs(m.width/m.height-m.natural[0]/m.natural[1])<.015);
    if(!narrow)assert(m.height>100);
   }
  }
  await check('分析竖图');await page.screenshot({path:path.join(output,baseline?'修复前.png':'图片分析-竖图.png')});
  if(!baseline){
   const box=await studio.locator('.cs-image').boundingBox();
   await page.mouse.move(box.x+box.width*.22,box.y+box.height*.19);
   await page.mouse.down();await page.mouse.move(box.x+box.width*.81,box.y+box.height*.74);await page.mouse.up();
   const mark=await studio.locator('.cs-image span').boundingBox();
   assert(Math.abs(mark.x-box.x-box.width*.22)<2 && Math.abs(mark.height-box.height*.55)<3);
   await ready();
   await studio.getByLabel('图片操作').selectOption('吸管');
   await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);
   await studio.getByRole('button',{name:/采用 #[A-Fa-f0-9]{6}/}).waitFor();
   await tab('摄影调色');await ready();await studio.getByLabel('对照视图').selectOption('左右对照');await check('调色竖图');
   const split=await studio.getByAltText('左侧原图').boundingBox(),graded=await studio.locator('.cs-image img').first().boundingBox();
   assert(Math.abs(split.x-graded.x)<1&&Math.abs(split.height-graded.height)<1);
   await page.screenshot({path:path.join(output,'摄影调色-竖图.png')});
   await page.setViewportSize({width:1000,height:620});await check('矮窗口调色');
   await page.setViewportSize({width:620,height:790});await check('窄窗口调色',true);
   await tab('图片分析');await check('窄窗口分析',true);await file(landscape);
   await page.waitForFunction(()=>document.querySelector('.cs-image img')?.naturalWidth===1200);
   await check('横图分析',true);
   await page.setViewportSize({width:1201,height:839});
   await tab('配色设计');
   const pres=studio.getByRole('button',{name:'暗夜浪漫',exact:true});
   const hex=studio.getByLabel('HEX',{exact:true}),band=studio.getByRole('group',{name:'选择要编辑的色块'});
   await pres.click();assert.equal(await hex.inputValue(),'#211B25');
   assert.equal(await pres.getAttribute('aria-pressed'),'true');
   await band.getByRole('button').nth(2).click();assert.equal(await hex.inputValue(),'#84283E');
   await studio.getByRole('slider',{name:'饱和度与明度'}).click({position:{x:30,y:40}});
   const edited=await hex.inputValue();assert.notEqual(edited,'#84283E');
   await band.getByRole('button').first().click();assert.equal(await hex.inputValue(),'#211B25');
   await band.getByRole('button').nth(2).click();assert.equal(await hex.inputValue(),edited);
   await studio.getByLabel('锁定色块').check();assert(await hex.isDisabled());
   await studio.getByLabel('锁定色块').uncheck();await hex.fill('#204060');await hex.press('Enter');
   await studio.getByRole('button',{name:'糖霜腐梦',exact:true}).click();assert.equal(await hex.inputValue(),'#F4CADF');
   await studio.getByRole('button',{name:'撤销配色'}).click();await band.getByRole('button').nth(2).click();assert.equal(await hex.inputValue(),'#204060');
   const order=()=>band.getByRole('button').evaluateAll(nodes=>nodes.map(n=>n.dataset.bandColor));
   const oldOrder=await order(),oldWidths=await band.getByRole('button').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().width));
   const inserted=[oldOrder[1],oldOrder[2],oldOrder[0],...oldOrder.slice(3)];
   for(const longPress of [false,true]){
    const tile=await band.getByRole('button').first().boundingBox(),dest=await band.getByRole('button').nth(2).boundingBox();
    await page.mouse.move(tile.x+tile.width/2,tile.y+12);await page.mouse.down();
    if(longPress)await band.locator('[data-moving]').waitFor();
    await page.mouse.move(dest.x+dest.width/2,dest.y+12,{steps:5});await page.mouse.up();
    assert.deepEqual(await order(),inserted,'顶部移动到第三位后，中间色块应保持相对顺序');
    assert(Math.abs((await band.getByRole('button').nth(2).boundingBox()).width-oldWidths[0])<1);
    await studio.getByRole('button',{name:'撤销配色'}).click();assert.deepEqual(await order(),oldOrder);
   }
   await studio.getByRole('button',{name:'管理色板',exact:true}).click();
   const managed=studio.locator('.cs-swatches button');
   await managed.first().dragTo(managed.nth(2));
   assert.deepEqual(await order(),inserted);
   await studio.getByRole('button',{name:'撤销配色'}).click();assert.deepEqual(await order(),oldOrder);
   await studio.getByRole('button',{name:'编辑色块',exact:true}).click();
   const divider=studio.getByRole('slider',{name:'色块 1 与 2 的分界',exact:true});
   const shown=()=>band.getByRole('button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().width));
   const before=await shown(), grip=await divider.boundingBox();
   await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
   await page.mouse.down();await page.mouse.move(grip.x+grip.width/2+40,grip.y+grip.height/2,{steps:8});await page.mouse.up();
   const after=await shown();assert(Math.abs(after[0]-before[0]-40)<1);assert(Math.abs(after[1]-before[1]+40)<1);assert.equal(after[2],before[2]);
   await studio.getByRole('button',{name:'撤销配色'}).click();assert.deepEqual(await shown(),before);
   await divider.focus();await divider.press('ArrowRight');assert((await shown())[0]>before[0]);
   await band.getByRole('button').first().click();await studio.getByLabel('锁定色块').check();assert(await divider.isDisabled());
   await studio.getByLabel('锁定色块').uncheck();
   async function layout(w,h){
    await page.setViewportSize({width:w,height:h});
    const sizes=await studio.locator('.cs-design-layout > *').evaluateAll(els=>els.filter(e=>e.clientHeight).map(e=>({height:e.clientHeight,overflow:Math.max(0,e.scrollHeight-e.clientHeight)})));
    console.log('设计页各栏溢出像素',w,h,sizes);return sizes;
   }
   for(const [w,h] of [[1920,1080],[1366,768],[1201,839],[1000,620]]){const sizes=await layout(w,h);assert(sizes.every(s=>s.overflow<2),'默认界面超高 '+JSON.stringify(sizes));}
   await page.setViewportSize({width:1201,height:839});
   await page.screenshot({path:path.join(output,'配色设计-切换与选色.png')});
   const sample=await sharp({create:{width:100,height:48,channels:3,background:'#EC473A'}}).composite([
    {input:{create:{width:30,height:48,channels:3,background:'#669966'}},left:50,top:0},
    {input:{create:{width:20,height:48,channels:3,background:'#3377AA'}},left:80,top:0},
   ]).png().toBuffer();
   const paste=async()=>page.evaluate(async encoded=>{
    const b=await (await fetch('data:image/png;base64,'+encoded)).blob();
    const dt=new DataTransfer();dt.items.add(new File([b],'取色测试.png',{type:'image/png'}));
    document.activeElement.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
   },sample.toString('base64'));
   const prevHex=await hex.inputValue();await paste();
   const use=studio.getByRole('button',{name:'采用图片配色'});await use.waitFor();assert.equal(await hex.inputValue(),prevHex);
   await page.screenshot({path:path.join(output,'粘贴图片-候选色.png')});await use.click();assert.equal(await hex.inputValue(),'#EC473A');
   for(const [index,expectedRole] of ['主色','辅色','点缀色'].entries()){
    await band.getByRole('button').nth(index).click();
    assert.equal(await studio.getByLabel('用途',{exact:true}).inputValue(),expectedRole);
    assert.equal(Number(await studio.getByLabel('设计权重',{exact:true}).inputValue()),[50,30,20][index]);
   }
   // Reorder this extracted palette in reverse direction and verify its metadata follows the color.
   const sampledOrder=await order();
   const last=band.getByRole('button').last(),first=band.getByRole('button').first();
   await last.dragTo(first);assert.deepEqual(await order(),[sampledOrder[2],sampledOrder[0],sampledOrder[1]]);
   assert.equal(await studio.getByLabel('用途',{exact:true}).inputValue(),'点缀色');
   assert.equal(Number(await studio.getByLabel('设计权重',{exact:true}).inputValue()),20);
   await studio.getByRole('button',{name:'撤销配色'}).click();assert.deepEqual(await order(),sampledOrder);
   await studio.getByRole('button',{name:'撤销配色'}).click();assert.equal(await hex.inputValue(),prevHex);
   await tab('图片分析');
   const testAssets=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
    const ctx=canvas.getContext('2d'),ids=[];
    for(let i=1;i<=26;i++){ctx.fillStyle='rgb('+i+',100,255)';ctx.fillRect(0,0,32,24);
     const res=await chrome.runtime.sendMessage({portraitStudio:1,op:'asset.add',name:'验证样片-'+i,setDraft:false,dataUrl:canvas.toDataURL()});
     if(!res.ok)throw Error(JSON.stringify(res));ids.push(res.data.id);}
    return ids;
   });
   await studio.locator('.cs-assets > button').click();
   const lib=page.locator('dialog[open]').last();await lib.getByLabel('搜索资产').fill('验证样片-');
   assert.equal(await lib.locator('[data-source-id]').count(),26);
   assert.equal(await lib.getByRole('button',{name:'显示更多'}).count(),0);
   await lib.locator('[data-source-id] img').first().waitFor();
   await page.screenshot({path:path.join(output,'直接从资产库选择样片.png')});
   await lib.getByLabel('搜索资产').fill('验证样片-26');
   await lib.locator('[data-source-id="'+testAssets[25]+'"]').click();
   await page.waitForFunction(()=>document.querySelector('.cs-image img')?.naturalWidth===32);
   assert((await studio.locator('.cs-assets > button').innerText()).includes('验证样片-26'));
   await tab('摄影调色');await studio.locator('.cs-assets > button').click();await lib.getByLabel('搜索资产').waitFor();
   assert.equal(await lib.locator('[aria-pressed=true][data-source-id]').getAttribute('data-source-id'),testAssets[25]);
   await lib.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await studio.getByLabel('调色模块').count(),1);
  }
  console.log(JSON.stringify(readings,null,2));
 } finally {await ctx.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
