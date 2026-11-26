// Run with existing playwright-core and Chromium. The prototype is loaded from file only.
const assert = require('node:assert/strict');
const {mkdir, writeFile} = require('node:fs/promises');
const {join, resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function run() {
  const output = resolve(process.argv[2] || join(__dirname, 'evidence'));
  await mkdir(output, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ['--disable-background-networking']});
  const context = await browser.newContext({viewport: {width: 1280, height: 980}, offline: true, serviceWorkers: 'block'});
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  const outbound = [];
  const checks = [];
  const viewports = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^(https?|wss?):/.test(request.url())) outbound.push(request.url());
  });
  const button = (name, parent = page) => parent.getByRole('button', {name, exact: true});
  const label = name => page.getByLabel(name, {exact: true});
  const check = name => page.getByRole('checkbox', {name, exact: true});
  const status = page.locator('#status');
  const modal = page.getByRole('dialog', {name: '确认所选差异（模拟宿主）'});
  const open = button('展开导演侧栏');
  const review = button('打开所选模块确认');
  const selectCase = id => label('研究案例').selectOption(id);
  const selectShot = id => label('当前镜头').selectOption(id);
  const waitStatus = text => status.filter({hasText: text}).waitFor();
  const focused = selector => page.waitForFunction(value => document.activeElement === document.querySelector(value), selector);
  const snapshot = async () => ({
    text: await label('当前草稿').inputValue(),
    draft: await page.locator('#draft-version').innerText(),
    adopted: await page.locator('#adopted').innerText(),
    job: await page.locator('#job').innerText()
  });
  async function ask() {
    await button('查看合成建议').click();
    await waitStatus('合成回复已读取');
  }

  try {
    await page.goto(pathToFileURL(join(__dirname, 'index.html')).href);
    await open.focus();
    await page.keyboard.press('Enter');
    await focused('#director-title');
    await page.keyboard.press('Tab');
    await focused('#collapse');
    await page.keyboard.press('Escape');
    await focused('#open-director');
    assert.equal(await open.getAttribute('aria-expanded'), 'false');
    await label('当前草稿').fill('手写内容必须保留');
    await open.click();
    await focused('#director-title');
    assert.equal(await button('查看合成建议').isDisabled(), true);
    await button('工作台生成入口（示意）').click();
    assert.match(await page.locator('#host-status').innerText(), /当前研究页不创建任务/);
    assert.match(await page.locator('#job').innerText(), /J-01 · 处理中/);
    checks.push('AR22/23/25 + Keyboard: disconnected workbench, panel focus return, independent entry');

    await button('连接合成通道').click();
    await page.getByText('本轮可用信息', {exact: true}).click();
    await page.getByText('本轮未选参考图，附件 0', {exact: true}).waitFor();
    await label('创作意图（可选）').fill('<b>测试文字</b>仅作数据');
    await ask();
    assert.match(await status.innerText(), /<b>测试文字<\/b>/);
    assert.equal(await status.locator('b').count(), 0);
    await label('创作意图（可选）').fill('雨夜便利店，保留人物与原衣，先核对焦距。');
    await ask();
    await check('雨夜镜头焦距').waitFor();
    assert.equal(await check('雨夜镜头焦距').isChecked(), false);
    assert.equal(await check('人物与造型').count(), 0);
    assert.equal(await check('确认闪光与柜灯').count(), 0);
    await check('雨夜镜头焦距').focus();
    await page.keyboard.press('Space');
    await check('高光处理').check();
    assert.equal(await review.isDisabled(), true);
    await check('高光处理').uncheck();
    await page.getByText('本轮可用信息', {exact: true}).click();
    await page.screenshot({path: join(output, '桌面-建议差异.png'), animations: 'disabled'});
    const before = await snapshot();
    await review.focus();
    await page.keyboard.press('Enter');
    await modal.waitFor();
    await focused('#cancel-apply');
    assert.match(await modal.innerText(), /35mm（F08）/);
    assert.doesNotMatch(await modal.innerText(), /HI05/);
    await page.screenshot({path: join(output, '桌面-逐项确认.png'), animations: 'disabled'});
    await page.keyboard.press('Escape');
    await modal.waitFor({state: 'hidden'});
    await focused('#review');
    assert.deepEqual(await snapshot(), before);
    await review.click();
    await button('取消采用', modal).click();
    await focused('#review');
    assert.deepEqual(await snapshot(), before);
    await review.click();
    await button('确认采用到示意草稿', modal).click();
    await waitStatus('示意回执');
    await focused('#ask');
    assert.match(await page.locator('#adopted').innerText(), /F08/);
    assert.doesNotMatch(await page.locator('#adopted').innerText(), /HI05/);
    assert.equal((await snapshot()).text, before.text);
    assert.equal((await snapshot()).job, before.job);
    checks.push('AR02/06/07/12/25/26: explicit scope, text is inert, allowlisted selection, one owner, cancel and confirm');

    await selectCase('AR02');
    assert.equal(await page.locator('#shot option').count(), 9);
    await selectShot('AR02-S05');
    await ask();
    await page.getByRole('article', {name: '沙发接触支撑'}).getByText('模拟宿主阻断').waitFor();
    assert.equal(await check('沙发接触支撑').count(), 0);
    await check('负空间构图').check();
    const original = await snapshot();
    await label('当前草稿').fill('更晚保存的用户草稿');
    await page.locator('#proposal-note').filter({hasText: '预览过期'}).waitFor();
    assert.equal(await review.isDisabled(), true);
    assert.deepEqual((await snapshot()).adopted, original.adopted);
    await ask();
    await check('负空间构图').check();
    await page.getByText('离线情境控制').click();
    await label('下次示意宿主确认').selectOption('stale');
    await review.click();
    await button('确认采用到示意草稿', modal).click();
    await waitStatus('模拟宿主已拒绝过期预览');
    assert.match((await snapshot()).text, /^更晚保存的用户草稿 另一个示意窗口已保存/);
    assert.deepEqual((await snapshot()).adopted, original.adopted);
    await ask();
    await check('负空间构图').check();
    await label('下次示意宿主确认').selectOption('error');
    const beforeError = await snapshot();
    await review.click();
    await button('确认采用到示意草稿', modal).click();
    await waitStatus('模拟宿主拒绝采用');
    assert.deepEqual(await snapshot(), beforeError);
    checks.push('AR03/11/14: nine shot IDs, stale locally and at confirm, explicit host refusal');

    await selectCase('AR03');
    assert.equal(await page.locator('#shot option').count(), 6);
    await selectShot('AR03-S03');
    await ask();
    await page.getByText('人物光比 2:1（CR02）', {exact: true}).waitFor();
    const rgb = page.getByRole('article', {name: '主灯 RGB 实值'});
    await rgb.getByText('依据与适用条件').click();
    await rgb.getByText(/synthetic-light-A/).waitFor();
    assert.equal(await check('主灯 RGB 实值').count(), 0);
    await check('同机位光比对照').check();
    await review.click();
    await button('确认采用到示意草稿', modal).click();
    await waitStatus('示意回执');
    await selectShot('AR03-S04');
    assert.doesNotMatch(await page.locator('#adopted').innerText(), /CR02/);
    await ask();
    await page.getByText('人物光比 4:1（CR03）', {exact: true}).waitFor();
    await selectShot('AR03-S03');
    assert.match(await page.locator('#adopted').innerText(), /CR02/);
    await selectCase('AR04');
    assert.equal(await page.locator('#shot option').count(), 3);
    await selectShot('AR04-S03');
    await ask();
    await page.getByRole('article', {name: '背部与徽章'}).getByText('信息未知').waitFor();
    assert.equal(await check('背部与徽章').count(), 0);
    assert.equal(await check('持物意见').count(), 0);
    assert.equal(await button('工作台生成入口（示意）').isEnabled(), true);
    checks.push('AR04/05/08/09/13: independent shot adoption, typed RGB, unknown backs, nonblocking text');

    await button('断开合成通道').click();
    assert.equal(await check('全身景别').isDisabled(), true);
    assert.match(await page.locator('#proposal-note').innerText(), /断开后仅供查看/);
    await button('连接合成通道').click();
    assert.equal(await check('全身景别').isDisabled(), true);
    await ask();
    assert.equal(await check('全身景别').isEnabled(), true);
    await label('下次合成回复').selectOption('slow');
    await button('查看合成建议').click();
    await waitStatus('正在读取合成回复');
    await button('收起侧栏').click();
    await focused('#open-director');
    await open.click();
    await waitStatus('合成回复已读取');
    assert.equal((await snapshot()).job, before.job);
    await label('下次合成回复').selectOption('slow');
    await button('查看合成建议').click();
    await button('断开合成通道').click();
    await button('连接合成通道').click();
    await page.waitForTimeout(1400);
    assert.equal(await page.locator('#proposal').isVisible(), false);
    await label('下次合成回复').selectOption('slow');
    await button('查看合成建议').click();
    await waitStatus('合成回复片段');
    await button('取消回复').click();
    await waitStatus('已取消合成回复');
    await page.waitForTimeout(1400);
    assert.equal(await page.locator('#proposal').isVisible(), false);
    await label('下次合成回复').selectOption('slow');
    await button('查看合成建议').click();
    await selectShot('AR04-S01');
    await page.waitForTimeout(1400);
    assert.equal(await page.locator('#proposal').isVisible(), false);
    await label('下次合成回复').selectOption('error');
    await button('查看合成建议').click();
    await waitStatus('合成读取失败');
    await ask();
    checks.push('AR21/22/23: disconnect, no auto retry, collapse during read, cancel, discard late other shot, manual retry');

    for (const width of [375, 570, 900, 1280]) {
      await page.setViewportSize({width, height: 900});
      const layout = await page.evaluate(() => ({
        width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
        stacked: document.querySelector('#director').getBoundingClientRect().top >
          document.querySelector('.workbench').getBoundingClientRect().bottom
      }));
      assert.equal(layout.width, width);
      assert.ok(layout.scrollWidth <= width, 'horizontal overflow at ' + width);
      assert.equal(layout.stacked, width < 900);
      viewports.push(layout);
    }
    await page.setViewportSize({width: 375, height: 900});
    await check('全身景别').check();
    await label('当前草稿').fill('窄屏中保留新正文');
    await page.locator('#proposal-title').evaluate(node => node.scrollIntoView({block: 'start'}));
    await page.screenshot({path: join(output, '窄屏-过期差异.png'), animations: 'disabled'});
    await button('返回工作台').click();
    await focused('#workbench-title');
    assert.deepEqual(errors, []);
    assert.deepEqual(outbound, []);
    const result = {browser: browser.version(), kind: 'OFFLINE_PROTOTYPE_ONLY', checks, viewports,
      httpOrWsRequests: outbound.length, pageErrors: errors.length};
    await writeFile(join(output, 'browser-results.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
