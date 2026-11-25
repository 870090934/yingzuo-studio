/* No extension, signed-in profile, or remote resources. */
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

const root=path.resolve(__dirname,'..');
const output=path.resolve(process.argv[2]||path.join(os.tmpdir(),'yingzuo-fe03-evidence'));
const evidence={browser:'',checks:[],layouts:[],pageErrors:[],externalRequests:[]};
const mode='正文模式';

async function run(){
  await fs.mkdir(output,{recursive:true});
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe03-test-'));
  let browser;
  try{
    execFileSync(process.execPath,[path.join(root,'build.mjs'),temp],{stdio:'pipe'});
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
    evidence.browser=browser.version();
    const context=await browser.newContext({offline:true,viewport:{width:1440,height:1020},reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror',err=>evidence.pageErrors.push(err.message));
    page.on('request',req=>{if(/^https?:/i.test(req.url()))evidence.externalRequests.push(req.url());});
    const button=(name,where=page)=>where.getByRole('button',{name,exact:true});
    const pick=(name)=>page.getByRole('checkbox',{name,exact:true});
    const style=(name)=>page.locator('.pl-style').filter({hasText:name});
    const body=page.getByRole('region',{name:'正文预览'});
    const history=page.getByRole('region',{name:'当前创作的操作回执'});
    const receipts=history.locator('.pl-receipt');
    const notice=page.getByRole('region',{name:'当前操作'});
    const awaitNote=message=>notice.getByText(message).waitFor();
    const narrow=page.getByRole('navigation',{name:'窄窗区域导航'});
    const review=button('检查并确认');
    const dialog=page.getByRole('dialog',{name:'确认采用'});
    const chooseCreation=key=>page.getByLabel('创作',{exact:true}).selectOption(key);
    const nextReply=key=>page.getByLabel('下次模拟回执',{exact:true}).selectOption(key);
    const focused=locator=>locator.evaluate(element=>document.activeElement===element);
    const shot=(name,fullPage=false)=>page.screenshot({path:path.join(output,name+'.png'),fullPage,animations:'disabled'});
    const mark=key=>evidence.checks.push(key);

    async function confirm(){
      await review.click();
      await button('确认应用',dialog).click();
      await dialog.waitFor({state:'hidden'});
    }
    async function look(name){
      await style(name).click();
      await page.getByRole('heading',{name,exact:true}).waitFor();
      await body.locator('p').nth(1).waitFor();
    }
    async function waitReceipts(count){
      await page.waitForFunction(count=>document.querySelectorAll('.pl-receipt').length===count,count);
    }

    await page.goto(pathToFileURL(path.join(temp,'index.html')).href);
    await pick('光影 光源').waitFor();
    assert.equal(await page.locator('.pl-style').count(),4);
    await page.getByRole('img',{name:'近轴直闪 · 合成光色示意'}).waitFor();
    await page.getByText('街角样片 · 只取构图',{exact:true}).waitFor();
    await page.getByRole('combobox',{name:'风格分类'}).selectOption('局部技法');
    assert.equal(await page.locator('.pl-style').count(),1);
    await button('收藏 古典油画肖像').click();
    await page.getByRole('combobox',{name:'风格分类'}).selectOption('');
    await button('仅看收藏').click();
    await look('古典油画肖像');
    assert(await pick('局部技法 薄层罩染').isDisabled());
    assert.equal(await page.locator('.pl-style').count(),1);
    await button('仅看收藏').click();
    const search=page.getByRole('searchbox',{name:'搜索风格'});
    await search.fill('ps13');
    await look('千禧相册贴纸肖像');
    assert(await pick('相册输出 贴片层级').isDisabled());
    await search.fill('无匹配内容');
    await page.getByText('没有匹配的风格。可清除搜索或筛选。').waitFor();
    await search.clear();
    await look('夜间直闪 CCD');
    mark('B01');

    for(const key of ['摄影色彩 背景色调','画质 直闪过曝备选','参考用途 仅参考抬腕']){
      assert(await pick(key).isDisabled(),key);
    }
    for(const key of ['光影 光源','画质 高光响应','局部技法 旧背景网点','参考用途 样片用途']){
      await pick(key).check();
    }
    const picked=page.locator('.pl-commit .pl-changes li strong');
    assert.deepEqual((await picked.allTextContents()).map(label=>label.split(' · ')[0]),['新增','替换','移除','重新确认']);
    assert.match(await body.innerText(),/前景人物明亮/);
    await button('精简',page.getByRole('group',{name:mode})).click();
    assert.match(await body.innerText(),/数码高光轻截断/);
    assert.doesNotMatch(await body.innerText(),/旧背景网点/);
    await waitReceipts(0);
    await button('完整',page.getByRole('group',{name:mode})).click();
    await shot('desktop-review',true);
    mark('B02');

    await review.press('Enter');
    await dialog.waitFor();
    assert.equal(await dialog.locator('li').count(),4);
    assert.match(await dialog.innerText(),/夜间街角.*夜间直闪 CCD.*完整正文/);
    await shot('confirmation');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert(await focused(review));
    await waitReceipts(0);
    await review.click();
    // Dispatch two click events before React renders the next view.
    await button('确认应用',dialog).evaluate(element=>{element.click();element.click();});
    await awaitNote('模拟采用完成，回执已记录。');
    await waitReceipts(1);
    assert.match(await body.innerText(),/前景人物明亮/);
    mark('B03');

    await look('指定妆服 Cosplay');
    assert.match(await page.locator('.pl-difference').filter({has:pick('光影 光源')}).innerText(),/近轴相机直闪/);
    await pick('镜头 焦距').check();
    await button('精简',page.getByRole('group',{name:mode})).click();
    await confirm();
    await awaitNote('模拟采用完成，回执已记录。');
    await waitReceipts(2);
    assert.deepEqual(await receipts.locator('summary span').allTextContents(),['采用 · 指定妆服 Cosplay','采用 · 夜间直闪 CCD']);
    await receipts.nth(0).locator('summary').click();
    await receipts.nth(1).locator('summary').click();
    assert.match(await receipts.nth(0).innerText(),/精简正文/);
    assert.match(await receipts.nth(1).innerText(),/完整正文/);
    await shot('receipt-history',true);
    mark('B04');

    await button('撤销 回执 001',history).click();
    const undo=page.getByRole('dialog',{name:'确认撤销'});
    assert.match(await undo.innerText(),/回执 001.*夜间直闪 CCD/);
    await button('撤销这份回执',undo).click();
    await awaitNote('模拟撤销完成，已生成独立回执。');
    await waitReceipts(3);
    assert.match(await body.innerText(),/85 mm/);
    assert.match(await body.innerText(),/旧背景网点/);
    assert.doesNotMatch(await body.innerText(),/近轴直闪/);
    assert.match(await receipts.first().innerText(),/撤销 · 夜间直闪 CCD/);
    mark('B05');

    await look('古典油画肖像');
    await pick('光影 光源').check();
    await nextReply('lost-applied');
    await confirm();
    await awaitNote('未收到原操作的最终响应。请核对原操作。');
    const originalRef=await notice.locator('small').textContent();
    await look('夜间直闪 CCD');
    assert.equal(await notice.locator('small').textContent(),originalRef);
    assert(await review.isDisabled());
    await waitReceipts(4);
    await history.getByText('已读到关联回执，原操作待核对。',{exact:true}).waitFor();
    await shot('unknown-result',true);
    await button('核对原操作',notice).click();
    await awaitNote('原操作尚无确定结果，可继续核对。');
    assert.equal(await notice.locator('small').textContent(),originalRef);
    await button('核对原操作',notice).click();
    await awaitNote('模拟采用完成，回执已记录。');
    await waitReceipts(4);
    assert.equal(await receipts.first().locator('summary span').innerText(),'采用 · 古典油画肖像');
    assert.equal(await history.getByText('已读到关联回执，原操作待核对。',{exact:true}).count(),0);
    mark('B06');

    await chooseCreation('costume');
    await page.getByText('仅使用抬腕',{exact:false}).first().waitFor();
    await look('指定妆服 Cosplay');
    await waitReceipts(0);
    for(const label of ['完整','精简']){
      await button(label,page.getByRole('group',{name:mode})).click();
      assert.match(await body.innerText(),/双层袖口.*左襟圆胸针.*折叠扇/);
    }
    await pick('光影 光源').check();
    await confirm();
    await awaitNote('正在等待采用回执…');
    await chooseCreation('street');
    await waitReceipts(4);
    assert.doesNotMatch(await notice.innerText(),/指定妆服 Cosplay/);
    await chooseCreation('costume');
    await waitReceipts(1);
    await awaitNote('模拟采用完成，回执已记录。');
    assert.match(await notice.innerText(),/指定妆服 · 指定妆服 Cosplay/);
    mark('B07');

    await pick('镜头 焦距').check();
    await nextReply('expired');
    await confirm();
    await awaitNote('预览已过期，请刷新后重新确认。');
    assert(await review.isDisabled());
    await waitReceipts(1);
    await button('刷新预览').click();
    assert(await pick('镜头 焦距').isChecked());
    await nextReply('lost-rejected');
    await confirm();
    await awaitNote('未收到原操作的最终响应。请核对原操作。');
    await button('核对原操作',notice).click();
    await awaitNote('原操作尚无确定结果，可继续核对。');
    await button('核对原操作',notice).click();
    await awaitNote('模拟服务拒绝了这次操作');
    await waitReceipts(1);
    assert(await pick('镜头 焦距').isChecked());
    mark('B08');

    for(const [width,height] of [[375,820],[570,860],[970,850],[1024,900],[1440,1020]]){
      await page.setViewportSize({width,height});
      const cols=await page.locator('.pl-layout').evaluate(element=>getComputedStyle(element).gridTemplateColumns.split(' ').length);
      assert.equal(cols,width<=970?1:3);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.equal(await narrow.isVisible(),width<=970);
      if(width<=970){
        for(const [nav,target] of [['参数差异','风格与参数差异'],['风格目录','风格目录'],['正文与回执','正文与回执']]){
          await button(nav,narrow).press(nav==='正文与回执'?'Space':'Enter');
          const heading=page.getByRole('heading',{name:target,exact:true});
          assert(await focused(heading),target);
          assert((await heading.boundingBox()).y>=45,target+' hidden by navigation');
        }
        assert(await pick('镜头 焦距').isChecked());
        if(width===375)await shot('narrow-preview');
      }
      evidence.layouts.push({width,height,columns:cols,horizontalOverflow:false});
    }
    mark('B09');
    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.externalRequests,[]);
    evidence.status='passed';
  }finally{
    await browser?.close();
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith('yingzuo-fe03-test-'));
    await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:150});
    await fs.writeFile(path.join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  }
  console.log(JSON.stringify(evidence,null,2));
}
run().catch(error=>{console.error(error);process.exitCode=1;});
