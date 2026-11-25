/* Run after building PR #26's fixed SHA. Uses a disposable extension copy and profile. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const base = '409e7c39e34d990653bb12a5e8b753d386678f45';
const root = path.resolve(process.argv[2] || process.cwd());
const output = path.resolve(process.argv[3] || path.join(os.tmpdir(), 'yingzuo-fe01-baseline-browser'));
const evidence = {base, browser:'', modules:[], layouts:[], dialogs:[], pageErrors:[]};

async function verify() {
  assert.equal(execFileSync('git',['rev-parse','HEAD'], {cwd:root,encoding:'utf8'}).trim(),base);
  assert.equal(execFileSync('git',['status','--porcelain','--','src'], {cwd:root,encoding:'utf8'}).trim(),'');
  await fs.mkdir(output,{recursive:true});
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe01-'));
  let context;
  try {
    const extension = path.join(temp,'extension');
    await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
    const manifestPath = path.join(extension,'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath,'utf8'));
    manifest.permissions = manifest.permissions.filter(value => value !== 'nativeMessaging');
    manifest.host_permissions = [];
    manifest.content_scripts = [];
    manifest.content_security_policy.extension_pages += "; connect-src 'self'";
    await fs.writeFile(manifestPath,JSON.stringify(manifest));
    const id = (await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
    evidence.uiBundleSha256 = createHash('sha256').update(await fs.readFile(path.join(extension,'ui.js'))).digest('hex');
    context = await chromium.launchPersistentContext(path.join(temp,'profile'),{
      executablePath:process.env.CHROMIUM_PATH, headless:true, viewport:{width:1440,height:1000},
      args:['--disable-background-networking','--disable-sync','--no-first-run',
        '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>',
        '--disable-extensions-except='+extension,'--load-extension='+extension]
    });
    evidence.browser = context.browser().version();
    await context.route(/^https?:/i, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => evidence.pageErrors.push(error.message));
    await page.goto('chrome-extension://'+id+'/index.html');
    const dialog = page.locator('dialog.modal[open]');
    const byButton = name => page.getByRole('button',{name,exact:true});
    const shot = name => page.screenshot({path:path.join(output,name),animations:'disabled'});
    await page.getByLabel('创作提示词',{exact:true}).waitFor();
    await shot('baseline-workbench.png');
    for (const [name, heading] of [['人物卡','人物卡'],['资产','资产库'],['方案库','方案库'],['添加样片参考','添加样片参考'],['任务中心','任务中心']]) {
      if (name === '任务中心') await byButton('展开或收起任务队列').click();
      const button = byButton(name);
      assert.equal(await button.count(), 1, name);
      await button.click();
      await dialog.getByRole('heading',{name:heading,exact:true}).waitFor();
      const snapshot = await dialog.ariaSnapshot();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      evidence.dialogs.push({name, opened:true, focusAfterEsc:await page.evaluate(()=>document.activeElement.tagName), accessibleDialog: snapshot.split('\n')[0], openerRefocused:await button.evaluate(element => element === document.activeElement)});
    }

    await byButton('摄影色彩').click();
    const options = dialog.getByLabel('参数库',{exact:true});
    await options.waitFor();
    const libraries = await options.locator('option').evaluateAll(rows => rows.map(row => ({id:row.value, name:row.textContent})));
    assert.equal(libraries.length,6);
    for (const library of libraries) {
      await options.selectOption(library.id);
      const field = dialog.getByLabel('参数提示词预览');
      const full = dialog.getByRole('button',{name:'完整',exact:true});
      const short = dialog.getByRole('button',{name:'精简',exact:true});
      await full.click();
      const fullLength = (await field.inputValue()).length;
      await short.click();
      const shortLength = (await field.inputValue()).length;
      assert(fullLength > 0 && shortLength > 0, library.id);
      assert.equal(await short.getAttribute('aria-pressed'),'true');
      const locks = dialog.locator('.vc-lock');
      assert(await locks.count() > 0, library.id);
      const firstLock = locks.first();
      const beforeLock = await firstLock.getAttribute('aria-pressed');
      await firstLock.click();
      assert.notEqual(await firstLock.getAttribute('aria-pressed'),beforeLock);
      await firstLock.click();
      const search = dialog.getByLabel('搜索预设');
      const favorites = dialog.getByRole('button',{name:/^收藏 /});
      const presetCount = await favorites.count();
      const presetId = await dialog.locator('.pc-preset-pick small').first().innerText();
      await search.fill(presetId);
      assert.equal(await favorites.count(), 1, library.id);
      const star = favorites.first();
      const originalStar = await star.getAttribute('aria-pressed');
      await star.click();
      assert.notEqual(await star.getAttribute('aria-pressed'),originalStar);
      await star.click();
      await search.clear();
      evidence.modules.push({...library,fullLength,shortLength,locks:await locks.count(),
        presetCount, searchById:true, favoriteToggle:true,
        groupCount:await dialog.locator('.vc-variable-group').count()});
    }
    await options.selectOption(libraries.at(-1).id);
    for (const [width,height] of [[1440,1000],[1024,720],[970,720],[570,820],[375,800]]) {
      await page.setViewportSize({width,height});
      const measurement = await page.evaluate(() => {
        const body = document.querySelector('.modal-body');
        body.scrollTop = 0;
        const preview = document.querySelector('textarea[aria-label="参数提示词预览"]');
        const columns = document.querySelector('.vc-columns');
        const bounding = preview.getBoundingClientRect();
        const outer = body.getBoundingClientRect();
        return {
          pageWidth:document.documentElement.scrollWidth,
          columnWidths:getComputedStyle(columns).gridTemplateColumns,
          modalBodyWidth:body.clientWidth,
          modalScrollWidth:body.scrollWidth,
          modalBodyHeight:body.clientHeight,
          modalScrollHeight:body.scrollHeight,
          previewVisibleOnOpen:bounding.top < outer.bottom && bounding.bottom > outer.top
        };
      });
      evidence.layouts.push({width,height,...measurement});
      if (width === 1024 || width === 570) await shot('baseline-configurator-'+width+'.png');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(evidence.pageErrors,[]);
  } finally {
    await context?.close();
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith('yingzuo-fe01-'));
    await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:150});
    await fs.writeFile(path.join(output,'baseline-browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  }
  console.log(JSON.stringify(evidence,null,2));
}

verify().catch(error=>{console.error(error);process.exitCode=1;});
