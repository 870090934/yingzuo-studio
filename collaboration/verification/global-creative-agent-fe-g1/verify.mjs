import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {buildDemo} from './build.mjs';

const output=resolve(process.argv[2]??fileURLToPath(new URL('./evidence',import.meta.url)));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temporary=await mkdtemp(join(tmpdir(),'yingzuo-ga-g1-'));
let browser;
try{
  await mkdir(output,{recursive:true});
  const index=await buildDemo(temporary);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
  const context=await browser.newContext({viewport:{width:1280,height:940},offline:true,serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  const external=[],errors=[],checks=[],viewports=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^(https?|wss?):/.test(request.url()))external.push(request.url());});
  const button=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
  const panel=page.locator('.creative-agent-panel');
  const heading=panel.getByRole('heading',{name:'创作助手',exact:true});
  const input=panel.getByLabel('创作消息',{exact:true});
  const feedback=panel.getByRole('status');
  const turns=panel.locator('[data-role="agent"]');
  const metrics=page.locator('#fixture-metrics');
  const query=panel.getByRole('searchbox',{name:'名称、类型或标签'});
  const assets=panel.getByRole('list',{name:'资产结果'});
  const plans=panel.getByRole('article',{name:'整套方案'});
  const compareFocus=locator=>locator.evaluate(node=>document.activeElement===node);
  const delay=()=>button('延迟下次结果').click();
  const inactive=()=>button('发送',panel).isDisabled();
  async function send(text,expected){
    await input.fill(text);
    await button('发送',panel).click();
    if(expected)await turns.last().getByText(expected).waitFor();
  }
  async function search(text){
    await query.fill(text);
    await button('搜索资产',panel).click();
  }
  async function start(){
    await page.goto(pathToFileURL(index).href);
    const opener=button('展开创作助手');
    await opener.focus();
    await page.keyboard.press('Enter');
    assert.equal(await compareFocus(heading),true);
    await page.keyboard.press('Escape');
    assert.equal(await compareFocus(opener),true);
    await page.getByLabel('原草稿',{exact:true}).fill('保留我自己的编辑。');
    await opener.click();
    await page.getByText('离线夹具控制',{exact:true}).click();
    await input.fill('断开时保留尚未发送的输入');
    assert.equal(await inactive(),true);
    await button('连接合成会话').click();
    assert.equal(await input.inputValue(),'断开时保留尚未发送的输入');
  }
  await start();

  await send('解释一下 <b>镜头</b>，请先讨论。',/已识别为咨询/);
  assert.equal(await panel.locator('b').count(),0);
  assert.match(await metrics.innerText(),/只读事务 0 · 写事务 0/);
  await send('这个不错',/已识别为咨询/);
  assert.equal(await plans.count(),0);
  await send('帮我把另外一套配置好',/先明确要配置的方案/);
  await send('帮我配置好',/关联 AR01-S01 · 修订 1/);
  const comparison=plans.last();
  const diffSummary=comparison.getByText('查看整套差异（3 项 · 3 个模块）',{exact:true});
  await diffSummary.click();
  for(const name of ['镜头','画质','光影'])await comparison.getByRole('region',{name,exact:true}).waitFor();
  assert.equal(await comparison.getByRole('button').count(),0);
  await comparison.getByRole('region',{name:'画质',exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'桌面-统一会话.png'),animations:'disabled'});
  await send('按刚才方案直接出九张，最多额外重做两张，费用不超过我确认的预算',/需要任务授权/);
  assert.match(await turns.last().innerText(),/待任务授权/);
  assert.match(await metrics.innerText(),/只读事务 0 · 写事务 0 · 对话 5/);
  assert.equal(await page.getByLabel('原草稿',{exact:true}).inputValue(),'保留我自己的编辑。');
  checks.push('GA01–04: same non-writing conversation, ambiguity, scoped plan reference, dataset whole-plan details, bounded generation phrase');

  await panel.getByText('当前范围与能力',{exact:true}).click();
  await button('读取能力',panel).click();
  await panel.getByText(/艺术表现技法目录/).waitFor();
  await panel.getByText(/摄影风格卡专用宿主.*缺少映射/).waitFor();
  await panel.getByText(/帮助与设置管理 · 缺少映射/).waitFor();
  await panel.getByText('查询授权资产',{exact:true}).click();
  await search('棚拍');
  await assets.getByText('参考资产 · asset-a',{exact:true}).waitFor();
  assert.equal(await assets.getByRole('listitem').count(),1);
  await button('授权目录元数据').click();
  await feedback.getByText(/范围已变化/).waitFor();
  assert.equal(await assets.count(),0);
  await search('棚拍');
  await assets.getByText('作品 · asset-b',{exact:true}).waitFor();
  assert.equal(await assets.getByRole('listitem').count(),2);
  assert.doesNotMatch(await assets.innerText(),/回收站/);
  assert.match(await page.getByText(/原参考仍为 1 项/).innerText(),/1 项/);
  await panel.getByLabel('资产类型',{exact:true}).selectOption('cards');
  await search('棚拍');
  await assets.getByText('人物卡 · card-b · 当前版本 card-b-v2',{exact:true}).waitFor();
  assert.equal(await assets.getByRole('listitem').count(),2);
  assert.doesNotMatch(await assets.innerText(),/未授权/);
  checks.push('GA05/07/08: actual registry and missing mappings, same-name image/card results, no added references');

  await panel.getByLabel('资产类型',{exact:true}).selectOption('images');
  await delay();
  await search('棚拍');
  await feedback.getByText(/正在读取/).waitFor();
  await button('撤销目录权限').click();
  await feedback.getByText(/范围已变化/).waitFor();
  await page.waitForTimeout(1020);
  assert.equal(await assets.count(),0);
  await search('棚拍');
  await assets.getByText('参考资产 · asset-a',{exact:true}).waitFor();
  assert.equal(await assets.getByRole('listitem').count(),1);
  checks.push('GA09: revoked scope discards a delayed ready result; explicit re-read honors the new scope');

  await panel.getByText('当前范围与能力',{exact:true}).click();
  await panel.getByText('查询授权资产',{exact:true}).click();
  await delay();
  await send('讨论工作台的拍摄条件');
  await feedback.getByText(/正在等待/).waitFor();
  await heading.focus();
  await page.keyboard.press('Escape');
  assert.equal(await compareFocus(button('展开创作助手')),true);
  await button('展开创作助手').click();
  await turns.last().getByText(/已识别为咨询/).waitFor();
  const readCount=await turns.count();
  await delay();
  await send('这个回复将被用户取消');
  await button('停止等待',panel).click();
  await feedback.getByText(/迟到的结果将丢弃/).waitFor();
  await page.waitForTimeout(1020);
  assert.equal(await turns.count(),readCount);
  await delay();
  await send('这个回复将遇到断线');
  await button('断开合成会话').click();
  await feedback.getByText(/已断开/).waitFor();
  await button('连接合成会话').click();
  await page.waitForTimeout(1020);
  assert.equal(await turns.count(),readCount);
  await send('帮我配置好',/可展开合成差异/);
  checks.push('GA14 / UI: workbench independent, no mode selector, focus restoration, collapse preserves reading, stop, disconnect and explicit recovery');

  for(const width of [375,570,900,1280]){
    await page.setViewportSize({width,height:900});
    const result=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    assert.equal(result.width,width);
    assert.ok(result.scrollWidth<=width,'horizontal overflow at '+width);
    viewports.push(result);
  }
  await page.setViewportSize({width:375,height:900});
  const narrowPlan=plans.last();
  await narrowPlan.getByText('查看整套差异（3 项 · 3 个模块）',{exact:true}).click();
  await panel.scrollIntoViewIfNeeded();
  await narrowPlan.getByText('35mm 人文镜头（F08）',{exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'窄屏-整套预览.png'),animations:'disabled'});

  await button('切到无差异映射的修订').click();
  await send('帮我配置好',/修订 2.*BLOCKED_MAPPING/);
  assert.equal(await plans.count(),0);
  assert.match(await metrics.innerText(),/写事务 0/);
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  checks.push('GA12/13 and GA40 subset: no markup interpretation, readonly transactions, no external transport, unknown plan mapping and responsive shell');
  const evidence={browser:browser.version(),checks,viewports,transactionMetrics:await metrics.innerText(),
    pageErrors:errors.length,httpOrWsRequests:external.length,kind:'G1_OFFLINE_INTERFACE_WITH_REAL_HOST_ADAPTER'};
  await writeFile(join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  await browser?.close();
  assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith('yingzuo-ga-g1-'));
  await rm(temporary,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
