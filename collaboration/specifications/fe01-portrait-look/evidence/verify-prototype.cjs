/* Local Chromium acceptance. No extension, account, or external network is used. */
const assert = require('node:assert/strict');
const {mkdir, writeFile} = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const output = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'yingzuo-fe01-prototype'));
const entry = pathToFileURL(path.join(__dirname, '../prototype/index.html')).href;
const evidence = {browser: '', cases: [], pageErrors: [], externalRequests: []};

async function verify() {
  await mkdir(output, {recursive:true});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, headless:true});
  evidence.browser = browser.version();
  try {
    const context = await browser.newContext({offline:true, viewport:{width:1440,height:1000}, reducedMotion:'reduce'});
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => evidence.pageErrors.push(error.message));
    page.on('request', request => {
      if (/^https?:/i.test(request.url())) evidence.externalRequests.push(request.url());
    });
    const byButton = name => page.getByRole('button', {name, exact:true});
    const pick = name => page.getByRole('checkbox', {name, exact:true});
    const status = text => page.locator('#hint').getByText(text, {exact:true}).waitFor();
    const image = (name, fullPage = false) => page.screenshot({path:path.join(output,name),fullPage,animations:'disabled'});
    const mark = id => evidence.cases.push(id);
    const scene = async key => {
      await page.locator('.simulation summary').click();
      await page.getByLabel('验收场景').selectOption(key);
    };
    const openConfirm = () => byButton('检查并确认').click();
    const confirm = () => byButton('确认应用').click();
    const summary = () => page.locator('#preview-summary').innerText();
    const setNight = () => page.locator('[data-look="PS18"]').click();

    await page.goto(entry);
    await page.getByRole('heading', {name:'夜间直闪 CCD', exact:true}).waitFor();
    assert.equal(await page.locator('.layout').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length),3);
    assert.equal(await page.locator('.catalog-item').count(),4);
    await page.getByRole('searchbox', {name:'搜索风格'}).fill('PS43');
    assert.equal(await page.locator('.catalog-item').count(),1);
    await byButton('收藏 古典油画肖像').click();
    await page.getByRole('searchbox').clear();
    await byButton('☆ 仅看收藏').click();
    assert.equal(await page.locator('.catalog-item').count(),1);
    await byButton('☆ 仅看收藏').click();
    await page.getByRole('searchbox').fill('不存在的风格');
    await page.getByText('没有匹配的风格。可清除搜索或收藏筛选。').waitFor();
    await page.getByRole('searchbox').clear();
    mark('P01');

    for (const label of ['摄影色彩 背景色调','画质 高光备选','局部技法 脸颊石墨排线','参考用途 姿态图约束']) {
      assert(await pick(label).isDisabled(), label);
    }
    await pick('光影 光源').check();
    await pick('画质 高光响应').check();
    await pick('镜头 焦距').check();
    await pick('镜头 焦距').uncheck();
    assert.equal(await summary(),'已选 2 项 · 已采用 0 项');
    assert(!(await page.locator('#body').innerText()).includes('35 mm'));
    await image('portraitlook-desktop.png',true);
    await byButton('精简').click();
    assert.match(await page.locator('#body').innerText(), /数码高光轻截断/);
    assert.match(await page.locator('#body').innerText(), /锁定背景灰蓝/);
    mark('P02');

    await openConfirm();
    assert.equal(await page.locator('#confirm-list li').count(),2);
    assert.match(await page.locator('#confirm-detail').innerText(), /精简/);
    await image('portraitlook-confirm.png');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.id==='review');
    assert.equal(await summary(),'已选 2 项 · 已采用 0 项');
    await openConfirm();
    await byButton('返回检查').click();
    assert.equal(await summary(),'已选 2 项 · 已采用 0 项');
    mark('P03');

    await openConfirm();
    await page.locator('#apply').evaluate(button => { button.click(); button.click(); });
    await status('正在等待模拟应用回执…');
    assert(await byButton('检查并确认').isDisabled());
    await status('应用成功。可从回执撤销本次采用。');
    assert.equal(await summary(),'已选 0 项 · 已采用 2 项');
    assert.equal(await page.locator('#receipt section').count(),1);
    await image('portraitlook-receipt.png');
    mark('P04');
    await byButton('撤销本次采用').click();
    assert.equal(await summary(),'已选 0 项 · 已采用 0 项');
    assert.doesNotMatch(await page.locator('#body').innerText(), /近轴直闪/);
    await page.getByRole('heading', {name:'已撤销本次采用'}).waitFor();
    mark('P05');

    for (const [key, id, message] of [
      ['empty','P06','暂无创作上下文。请先恢复演示草稿。'],
      ['loading','P07','正在读取模拟创作条件…'],
      ['error','P08','创作条件读取失败。重新预览可重试。']
    ]) {
      await scene(key);
      await page.getByText(message, {exact:true}).waitFor();
      assert(await byButton('检查并确认').isDisabled());
      await byButton('重新预览').click();
      await pick('光影 光源').waitFor();
      mark(id);
    }
    await scene('expired');
    await pick('光影 光源').check();
    assert(await byButton('检查并确认').isDisabled());
    await byButton('重新预览').click();
    assert.equal(await summary(),'已选 1 项 · 已采用 0 项');
    assert(await byButton('检查并确认').isEnabled());
    mark('P09');

    await scene('revoked');
    await byButton('模拟确认此处许可').click();
    assert.equal(await summary(),'已选 0 项 · 已采用 0 项');
    await pick('光影 光源').check();
    await pick('局部技法 脸颊石墨排线').check();
    await openConfirm();
    await confirm();
    await status('许可在确认时已撤回。整组未应用，请重新预览。');
    assert.equal(await summary(),'已选 1 项 · 已采用 0 项');
    assert(await pick('局部技法 脸颊石墨排线').isDisabled());
    assert.doesNotMatch(await page.locator('#body').innerText(), /石墨短排线/);
    assert(await byButton('检查并确认').isDisabled());
    await byButton('重新预览').click();
    await openConfirm();
    await confirm();
    await status('应用成功。可从回执撤销本次采用。');
    assert.equal(await summary(),'已选 0 项 · 已采用 1 项');
    mark('P10');

    await scene('conflict');
    await pick('光影 光源').check();
    await openConfirm();
    await confirm();
    await status('草稿版本已变化。整组未应用，请重新预览。');
    assert.equal(await summary(),'已选 1 项 · 已采用 0 项');
    await image('portraitlook-expired.png');
    await byButton('重新预览').click();
    assert(await byButton('检查并确认').isEnabled());
    mark('P11');

    await scene('late');
    await pick('光影 光源').check();
    await openConfirm();
    await confirm();
    await status('正在等待模拟应用回执…');
    await page.locator('[data-look="ST-COSPLAY"]').click();
    await status('已切换模拟草稿。上一份草稿的回执不会写到此处。');
    await page.waitForTimeout(1650);
    assert.equal(await summary(),'已选 0 项 · 已采用 0 项');
    assert.equal(await page.locator('#receipt section').count(),0);
    mark('P12');

    for (const mode of ['完整','精简']) {
      await byButton(mode).click();
      const body = await page.locator('#body').innerText();
      for (const anchor of ['原眼妆','头饰原位','燕尾外套原廓形','双层袖口','单枚圆胸针','胸针在左襟原位','折叠扇原形','A 右手持握']) {
        assert(body.includes(anchor), anchor);
      }
    }
    assert(await pick('妆服保护 袖口').isDisabled());
    await page.locator('[data-look="PS13"]').click();
    assert(await pick('相册输出 相册版式').isDisabled());
    mark('P13');

    await setNight();
    await scene('undo');
    await pick('光影 光源').check();
    await openConfirm();
    await confirm();
    await status('应用成功。可从回执撤销本次采用。');
    await byButton('撤销本次采用').click();
    await status('撤销触及新冲突，当前模拟草稿没有变化。');
    assert.equal(await summary(),'已选 0 项 · 已采用 1 项');
    mark('P14');

    await scene('normal');
    await pick('光影 光源').check();
    await page.setViewportSize({width:390,height:844});
    assert(await page.getByRole('navigation', {name:'窄窗区域跳转'}).isVisible());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.equal(await page.locator('.layout').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length),1);
    await page.getByRole('link', {name:'逐项建议', exact:true}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'review-heading');
    await image('portraitlook-narrow.png');
    await page.getByRole('link', {name:'正文与确认', exact:true}).click();
    assert.equal(await summary(),'已选 1 项 · 已采用 0 项');
    await openConfirm();
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.id==='review');
    await image('portraitlook-narrow-preview.png');
    evidence.viewports = ['1440×1000','390×844'];
    mark('P15');

    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.externalRequests,[]);
  } finally {
    await browser.close();
    await writeFile(path.join(output,'prototype-results.json'), JSON.stringify(evidence,null,2)+'\n');
  }
  console.log(JSON.stringify(evidence,null,2));
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
