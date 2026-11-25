const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {build} = require('esbuild');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function run() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe05-display-'));
  const output = path.resolve(process.argv[2] || path.join(os.tmpdir(),'yingzuo-fe05-evidence'));
  await fs.mkdir(output,{recursive:true});
  await build({entryPoints:[path.join(__dirname,'fixture.tsx')],outfile:path.join(temp,'fixture.js'),bundle:true,jsx:'automatic'});
  await fs.writeFile(path.join(temp,'index.html'),
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script></html>');
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  const evidence={scope:'presentation fixture; no service or simulated write',browser:browser.version(),cases:[],pageErrors:[],network:[]};
  try {
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:850},reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>evidence.pageErrors.push(error.message));
    page.on('request',request=>{if(/^https?:/.test(request.url()))evidence.network.push(request.url());});
    const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
    const focused=locator=>locator.evaluate(node=>node===document.activeElement);
    const signals=()=>page.evaluate(()=>window.fe05Signals);
    await page.goto(pathToFileURL(path.join(temp,'index.html')).href);
    const apply=page.getByRole('dialog',{name:'确认采用人像风格'});
    const opener=button('打开确认样本');
    await opener.click();
    assert(await focused(button('返回检查',apply)));
    assert.equal(await apply.getByRole('list',{name:'变更清单'}).getByRole('listitem').count(),2);
    await apply.getByText('随主项确认',{exact:true}).waitFor();
    await apply.getByText('3:4',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await apply.waitFor({state:'hidden'});
    assert(await focused(opener));
    assert.deepEqual(await signals(),[]);
    evidence.cases.push('modal includes derived row and returns focus using Escape');

    await page.setViewportSize({width:375,height:780});
    await opener.click();
    assert(await apply.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await page.screenshot({path:path.join(output,'confirmation-display.png'),animations:'disabled'});
    await button('确认采用',apply).evaluate(node=>{node.click();node.click();});
    await apply.waitFor({state:'hidden'});
    assert.deepEqual(await signals(),['apply']);
    await button('打开过期样本').click();
    assert(await button('确认采用',apply).isDisabled());
    await button('返回检查',apply).click();
    evidence.cases.push('narrow modal, expired confirmation and duplicate click protection');

    const history=page.getByRole('region',{name:'当前创作的操作回执'});
    assert.equal(await history.locator('details').count(),2);
    await history.getByText('下游操作已更新这一组参数。').waitFor();
    assert.equal(await history.getByRole('button',{name:'撤销回执 sample-2'}).count(),0);
    await button('切换操作互斥').click();
    assert(await button('撤销回执 sample-1',history).isDisabled());
    await button('切换操作互斥').click();
    await button('撤销回执 sample-1',history).click();
    const undo=page.getByRole('dialog',{name:'确认撤销这份回执'});
    await undo.getByText('演示人物 · 回执 sample-1',{exact:true}).waitFor();
    await button('撤销指定回执',undo).click();
    assert.deepEqual(await signals(),['apply','undo:sample-1']);
    evidence.cases.push('independent historical receipts and undo intent for the exact receipt');

    const status=page.getByRole('region',{name:'操作状态'});
    await status.getByText('结果待核对',{exact:true}).waitFor();
    await button('核对原操作',status).click();
    await button('显示过期反馈').click();
    assert.equal(await status.getByRole('button',{name:'核对原操作'}).count(),0);
    await button('重新预览',status).click();
    assert.deepEqual(await signals(),['apply','undo:sample-1','check:sample-request-4','refresh']);
    evidence.cases.push('unknown result exposes only original request check and expired state offers preview refresh');
    const controlled=new URL(page.url());
    controlled.searchParams.set('creation','original');
    await page.goto(controlled.href);
    const choose=()=>page.getByRole('checkbox',{name:'相机变化 画幅比例',exact:true}).check();
    await choose();
    await page.evaluate(()=>window.fe05Controlled.setUnsynced(true));
    await button('检查并确认').and(page.locator(':disabled')).waitFor();
    await page.evaluate(()=>window.fe05Controlled.setUnsynced(false));
    await button('检查并确认').click();
    await page.evaluate(()=>window.fe05Controlled.expire());
    await button('确认采用',apply).and(page.locator(':disabled')).waitFor();
    await button('返回检查',apply).click();
    assert.deepEqual(await page.evaluate(()=>window.fe05Controlled.calls),[]);
    await button('检查并确认').click();
    await button('确认采用',apply).click();
    const retryNotice=page.getByRole('region',{name:'操作状态'});
    await retryNotice.getByText('结果待核对',{exact:true}).waitFor();
    const original=(await page.evaluate(()=>window.fe05Controlled.calls))[0];
    assert.equal(original.op,'dispatch');
    assert.equal(original.key,'original');
    assert(await button('检查并确认').isDisabled());
    evidence.cases.push('production panel blocks unsaved and stale confirmation and preserves a lost-reply key');

    controlled.searchParams.set('creation','other');
    await page.goto(controlled.href);
    await retryNotice.getByText(/其他创作/).waitFor();
    await button('核对原操作',retryNotice).click();
    await retryNotice.getByText('仍待核对。',{exact:true}).waitFor();
    await button('核对原操作',retryNotice).click();
    await retryNotice.getByText('确认已过期',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.fe05Controlled.calls),[
      {...original,op:'check'},{...original,op:'check'},
    ]);
    await page.reload();
    await page.getByText('里程碑 B · 采用与回执',{exact:true}).waitFor();
    assert.equal(await retryNotice.count(),0);
    evidence.cases.push('restored original request is queried across creation only, and terminal recovery clears its key');
    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.network,[]);
    await fs.writeFile(path.join(output,'display-results.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  } catch(error) {
    console.error(JSON.stringify(evidence,null,2));
    throw error;
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
