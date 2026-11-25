const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {build} = require('esbuild');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function run() {
  const staging = await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe04-browser-'));
  const output = path.resolve(process.argv[2] || path.join(os.tmpdir(),'yingzuo-fe04-evidence'));
  await fs.mkdir(output,{recursive:true});
  await build({entryPoints:[path.join(__dirname,'fixture.tsx')],outfile:path.join(staging,'fixture.js'),bundle:true,jsx:'automatic'});
  await fs.writeFile(path.join(staging,'index.html'),
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script></html>');
  const evidence = {scope:'chromium · synthetic RPC fixture · no service worker or model call', checks:[], layouts:[],pageErrors:[],externalRequests:[]};
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  try {
    evidence.browser=browser.version();
    const context=await browser.newContext({offline:true,viewport:{width:1440,height:960},reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>evidence.pageErrors.push(error.message));
    page.on('request',request=>{if(/^https?:/.test(request.url()))evidence.externalRequests.push(request.url());});
    const mark = label => evidence.checks.push(label);
    const fix = (fn,arg) => page.evaluate(fn,arg);
    const shot = name => page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
    const dlg=page.getByRole('dialog',{name:'人像风格预览'});
    const btn=name=>dlg.getByRole('button',{name,exact:true});
    const opener=page.getByRole('button',{name:'人像风格预览',exact:true});
    const person=name=>dlg.getByRole('region',{name:'当前创作'}).getByText(name,{exact:true});
    const raw=dlg.getByRole('region',{name:'正文原文'}).locator('pre');
    const status=label=>dlg.locator('.pl-body-state').getByText(label,{exact:true});
    const camera=dlg.getByRole('checkbox',{name:'相机变化 R02 取景',exact:true});
    const color=dlg.getByRole('checkbox',{name:'摄影色彩 摄影色相',exact:true});
    const clipboard=()=>fix(()=>window.fe04.clipboard.at(-1));
    const pending=count=>page.waitForFunction(count=>window.fe04.pending.length===count,count);

    await page.goto(pathToFileURL(path.join(staging,'index.html')).href);
    await opener.click();
    await status('当前正文').waitFor();
    await person('测试人物 A').waitFor();
    assert.equal(await dlg.getByRole('checkbox').count(),2);
    assert.equal(await dlg.getByRole('checkbox',{name:/画幅/}).count(),0);
    assert.equal(await dlg.getByText('任务画幅',{exact:true}).count(),1);
    assert.equal(await dlg.getByRole('region',{name:'当前创作'}).getByText('面部结构 · 当前不可用').count(),1);
    assert.equal(await dlg.getByRole('button',{name:/采用|应用|撤销|核对原操作/}).count(),0);
    assert.equal(await dlg.getByText('操作回执',{exact:true}).count(),0);
    mark('A01 · 真实组件入口、当前稿、人物/参考与只读控制');

    const original='  当前正文  \r\n\r\n\t保留原描述  \n  ';
    assert.equal(await raw.textContent(),original);
    await btn('复制正文').click();
    assert.equal(await clipboard(),original);
    await camera.check();
    await status('候选正文').waitFor();
    assert.equal(await dlg.getByText('画幅 3:4',{exact:true}).count(),1);
    assert.equal(await dlg.locator('.pl-derived.selected').count(),1);
    const candidate='  候选 R02  \r\n\r\n\t相机侧向移动  \n  ';
    assert.equal(await raw.textContent(),candidate);
    await btn('复制正文').click();
    assert.equal(await clipboard(),candidate);
    await btn('精简').click();
    await page.waitForFunction(()=>document.querySelector('.pl-body pre')?.textContent==='  精简 R02  \n');
    await btn('复制正文').click();
    assert.equal(await clipboard(),'  精简 R02  \n');
    await btn('完整').click();
    await status('候选正文').waitFor();
    await shot('desktop-candidate-fixture');
    mark('A02 · 主项/R02 派生 3:4、长短原文与剪贴板同值');

    await color.check();
    await status('受阻 · 回退至当前有效正文').waitFor();
    assert.equal(await raw.textContent(),original);
    assert.equal(await dlg.getByText('画幅 1:1',{exact:true}).count(),1);
    assert(await btn('复制正文').isEnabled());
    await shot('desktop-fallback-fixture');
    await color.uncheck();
    await status('候选正文').waitFor();
    await fix(()=>window.fe04.setUnavailable(true));
    await btn('刷新预览').click();
    await status('正文不可展示').waitFor();
    assert(await btn('复制正文').isDisabled());
    assert.equal(await dlg.getByRole('region',{name:'正文使用条件'}).count(),0);
    await fix(()=>window.fe04.setUnavailable(false));
    await fix(()=>window.fe04.setCopyFailure(true));
    await btn('刷新预览').click();
    await status('候选正文').waitFor();
    await btn('复制正文').click();
    await dlg.getByText('无法访问剪贴板，请在正文中手动复制。').waitFor();
    await fix(()=>window.fe04.setCopyFailure(false));
    mark('A03 · 锁定回退、取消选择、不可展示与剪贴板错误');

    await fix(()=>window.fe04.setDeferred(true));
    await btn('精简').click();
    await pending(1);
    await btn('完整').click();
    await pending(2);
    assert(await btn('复制正文').isDisabled());
    await fix(()=>window.fe04.pending.pop()());
    await status('候选正文').waitFor();
    await fix(()=>window.fe04.pending.shift()());
    assert.equal(await raw.textContent(),candidate);
    await fix(()=>window.fe04.setDeferred(false));
    await fix(()=>window.fe04.mutate({revision:'2',notify:false}));
    await btn('精简').click();
    await status('预览已过期').waitFor();
    assert(await btn('复制正文').isDisabled());
    await btn('刷新预览').click();
    await status('当前正文').waitFor();
    assert(!(await camera.isChecked()));
    await fix(()=>window.fe04.mutate({creation:'B',revision:'3'}));
    await person('测试人物 B').waitFor();
    await status('当前正文').waitFor();
    mark('A04 · 乱序丢弃、版本过期、主动刷新、宿主切换');

    for(const width of [375,570,970,1024,1440]) {
      await page.setViewportSize({width,height:920});
      const layout=await dlg.locator('.pl-layout').evaluate(node=>({
        columns:getComputedStyle(node).gridTemplateColumns.split(' ').length,
        overflow:node.scrollWidth>node.clientWidth+1||node.closest('.modal-body').scrollWidth>node.closest('.modal-body').clientWidth+1,
      }));
      evidence.layouts.push({width,...layout});
      assert.equal(layout.columns,width<=970?1:3);
      assert.equal(layout.overflow,false);
      if(width===375) {
        await dlg.getByRole('navigation',{name:'窄窗区域导航'}).getByRole('button',{name:'正文预览'}).press('Enter');
        assert(await dlg.getByRole('heading',{name:'正文预览'}).evaluate(node=>node===document.activeElement));
        await shot('narrow-preview-fixture');
      }
    }
    mark('A05 · 五档宽度与按键区域聚焦');

    await fix(()=>window.fe04.mutate({creation:'Empty',empty:true}));
    await person('未选择人物').waitFor();
    await dlg.getByText('当前无可用的风格目录。').waitFor();
    assert.equal(await dlg.getByRole('checkbox').count(),0);
    await fix(()=>window.fe04.setError('测试读取失败，稍后可重试。'));
    await btn('刷新预览').click();
    await dlg.getByRole('alert').waitFor();
    await fix(()=>{window.fe04.setError();window.fe04.mutate({creation:'A',notify:false});});
    await btn('刷新预览').click();
    await person('测试人物 A').waitFor();
    await page.keyboard.press('Escape');
    await dlg.waitFor({state:'hidden'});
    assert(await opener.evaluate(node=>node===document.activeElement));
    mark('A06 · 空目录可读上下文、读取失败和重试、Esc 回焦');

    const messages=await fix(()=>window.fe04.readLog);
    assert(messages.every(item=>['portraitLook.open','portraitLook.inspect'].includes(item.kind)));
    assert(messages.every(item=>item.args.schema===1));
    assert(messages.every(item=>!item.args.choice?.picked.includes('ratio')));
    assert(messages.some(item=>item.args.choice?.look.revision==='2'));
    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.externalRequests,[]);
    evidence.readCount=messages.length;
    evidence.operations=[...new Set(messages.map(item=>item.kind))];
    await fs.writeFile(path.join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  } catch (error) {
    console.error(JSON.stringify(evidence,null,2));
    throw error;
  } finally {
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
