import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {buildDemo} from './build.mjs';

const output=resolve(process.argv[2]??fileURLToPath(new URL('./evidence',import.meta.url)));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temporary=await mkdtemp(join(tmpdir(),'yingzuo-ga-g2-'));
let browser;
try{
  await mkdir(output,{recursive:true});
  const url=pathToFileURL(await buildDemo(temporary));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
  const context=await browser.newContext({viewport:{width:1280,height:940},offline:true,serviceWorkers:'block'});
  const errors=[],external=[],results={};
  context.on('request',request=>{if(/^(https?|wss?):/.test(request.url()))external.push(request.url());});
  context.on('page',other=>other.on('pageerror',error=>errors.push(error.message)));
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  const button=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
  const panel=page.locator('.creative-agent-panel');
  const tx=page.getByRole('region',{name:'整套配置',exact:true});
  const modal=page.getByRole('dialog',{name:'确认应用整套差异',exact:true});
  const receipt=page.getByRole('region',{name:'事务回执',exact:true});
  const counts=page.locator('#fixture-counts');
  const state=async()=>JSON.parse(await page.locator('#fixture-snapshot').innerText());
  const waitCounts=regex=>counts.filter({hasText:regex}).waitFor();
  const message=text=>tx.getByText(text).waitFor();
  const preview=()=>button('预检所选差异',tx).click();
  const review=async()=>{await button('查看并确认整套',tx).click();await modal.waitFor();};
  const apply=()=>button('确认应用所选项',modal).click();
  async function start(scenario){
    const target=new URL(url);target.searchParams.set('case',scenario);
    await page.goto(target.href);
    await button('展开创作助手').click();
    const input=panel.getByLabel('创作消息',{exact:true});
    await input.fill('这个不错');
    await button('发送',panel).click();
    await panel.getByText(/已识别为咨询/).waitFor();
    assert.equal(await tx.count(),0);
    await input.fill('帮我配置好');
    await button('发送',panel).click();
    await tx.waitFor();
  }
  async function openPeer(){
    const db=await page.locator('#fixture-db').textContent();
    const current=await context.newCDPSession(page);
    const {targetInfo}=await current.send('Target.getTargetInfo');
    const opened=context.waitForEvent('page',{timeout:5000});
    await current.send('Target.createTarget',{url:'about:blank',newWindow:true,browserContextId:targetInfo.browserContextId});
    const peer=await opened;
    const other=await context.newCDPSession(peer);
    const [one,two]=await Promise.all([current.send('Browser.getWindowForTarget'),other.send('Browser.getWindowForTarget')]);
    assert.notEqual(one.windowId,two.windowId);
    const target=new URL(url);target.searchParams.set('peer',db);
    await peer.goto(target.href);
    return peer;
  }
  async function savePeer(peer,text){
    await peer.getByLabel('手写草稿',{exact:true}).fill(text);
    await button('保存另一窗口草稿',peer).click();
    await peer.getByRole('status').filter({hasText:'新草稿已保存'}).waitFor();
  }
  async function verifyReceipt(label){
    await receipt.getByText(label).waitFor();
    const line=await receipt.getByText(/原操作号/).innerText();
    return line.match(/原操作号 ([a-f0-9-]+)/i)?.[1];
  }

  await start('ordinary');
  const original=await state();
  await preview();
  await tx.getByText('预检差异（2 项）',{exact:true}).waitFor();
  assert.deepEqual(await state(),original);
  await review();
  assert.equal(await button('取消确认',modal).evaluate(node=>document.activeElement===node),true);
  await page.screenshot({path:join(output,'桌面-一次确认.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  assert.equal(await button('查看并确认整套',tx).evaluate(node=>document.activeElement===node),true);
  assert.deepEqual(await state(),original);
  await waitCounts(/确认调用 0/);
  await review();
  await button('确认应用所选项',modal).evaluate(node=>{node.click();node.click();});
  const originalOperation=await verifyReceipt(/整套已应用 · 2 项/);
  assert.ok(originalOperation);
  await receipt.getByText('查看宿主回执差异',{exact:true}).click();
  await receipt.getByText(/整套已应用/).evaluate(node=>node.scrollIntoView({block:'start'}));
  await page.screenshot({path:join(output,'桌面-事务回执.png'),animations:'disabled'});
  const applied=await state();
  assert.equal(applied.draftRevision,original.draftRevision+1);
  assert.equal(applied.ratio,'3:4');
  assert.deepEqual(applied.cameraRatio,['R02']);
  assert.deepEqual(applied.contrast,['CR03']);
  assert.deepEqual(applied.draftOwners,['camera_variation','lighting']);
  assert.equal(applied.cameraVersion,original.cameraVersion+1);
  assert.equal(applied.lightingVersion,original.lightingVersion+1);
  assert.equal(applied.prompt,original.prompt);
  assert.equal(applied.reverseText,original.reverseText);
  assert.equal(applied.reverseMode,original.reverseMode);
  assert.equal(applied.reverseDefault,original.reverseDefault);
  assert.equal(applied.jobs,0);
  await waitCounts(/确认调用 1/);
  await button('验证原号幂等（测试）').click();
  await waitCounts(/原号重复返回 是/);
  assert.deepEqual(await state(),applied);
  results.GA15='PREVIEW and Escape wrote nothing; two real owners and derived 3:4 read back after one approval';
  results.GA23='Double-click sent one; harness replay with the identical original envelope returned the receipt without another version increment';
  results.GA26='Legacy reverse mode, default selection, complete saved reverse text, and original draft prose preserved';

  await start('ordinary');
  const beforeSubset=await state();
  await tx.getByRole('checkbox',{name:/aspect_ratio/}).uncheck();
  await preview();
  await review();
  await modal.getByText(/已排除 frame/).waitFor();
  await apply();
  assert.ok(await verifyReceipt(/已应用全部所选项 · 1 项/));
  const subset=await state();
  assert.equal(subset.cameraVersion,beforeSubset.cameraVersion);
  assert.equal(subset.ratio,'1:1');
  assert.equal(subset.lightingVersion,beforeSubset.lightingVersion+1);
  assert.deepEqual(subset.draftOwners,['lighting']);
  results.GA16='Camera explicitly excluded; only Lighting persisted, with receipt listing excluded frame';

  await start('locked');
  const locked=await state();
  await preview();
  await message(/包含已锁定的字段/);
  assert.equal(await button('查看并确认整套',tx).count(),0);
  assert.deepEqual(await state(),locked);
  results.GA17='Host LOCKED blocks confirmation with an unchanged persisted snapshot';

  await start('light');
  const oldLight=await state();
  assert.deepEqual(oldLight.layers.map(layer=>layer.id),['lamp-A','lamp-B']);
  assert.deepEqual(oldLight.activeLayers.map(layer=>layer.id),['lamp-B','lamp-A']);
  await preview();
  await review();
  await modal.getByText('光线软硬（LH） · lamp-A',{exact:true}).waitFor();
  await apply();
  assert.ok(await verifyReceipt(/整套已应用/));
  const light=await state();
  for(const key of ['layers','activeLayers']){
    assert.deepEqual(light[key].map(layer=>layer.id),oldLight[key].map(layer=>layer.id));
    assert.deepEqual(light[key].find(layer=>layer.id==='lamp-B'),oldLight[key].find(layer=>layer.id==='lamp-B'));
    assert.deepEqual(light[key].find(layer=>layer.id==='lamp-A'),{id:'lamp-A',rgb:'#3162C4',target:'lamp-A',hardness:['LH05']});
  }
  results.GA18='Opposite layer ordering across draft and editor; lamp-A edited by ID, locked RGB value and target preserved in both';

  await start('ordinary');
  const beforeConflict=await state();
  await preview();
  await review();
  const peer=await openPeer();
  await savePeer(peer,'另一个浏览器窗口保存的手写文字。');
  await apply();
  await message(/应用未通过.*方案或工作台已变化/);
  const concurrent=await state();
  assert.equal(concurrent.prompt,'另一个浏览器窗口保存的手写文字。');
  assert.equal(concurrent.draftRevision,beforeConflict.draftRevision+1);
  assert.equal(concurrent.cameraVersion,beforeConflict.cameraVersion);
  assert.equal(concurrent.lightingVersion,beforeConflict.lightingVersion);
  assert.equal(await receipt.count(),0);
  await preview();
  await review();
  await apply();
  assert.ok(await verifyReceipt(/整套已应用/));
  assert.equal((await state()).prompt,concurrent.prompt);
  await peer.close();
  results.GA19='Independent Chromium window edited the same IndexedDB; original confirmation was refused; explicit re-preview preserved the new text';

  await start('missing');
  const beforeMissing=await state();
  await preview();
  await message(/缺少已核实的宿主映射/);
  assert.equal(await button('查看并确认整套',tx).count(),0);
  assert.deepEqual(await state(),beforeMissing);
  await tx.getByRole('checkbox',{name:/skin_surface/}).uncheck();
  await preview();
  await review();
  await modal.getByText(/已排除 skin/).waitFor();
  await apply();
  assert.ok(await verifyReceipt(/已应用全部所选项/));
  assert.deepEqual((await state()).draftOwners,['camera_variation','lighting']);
  results.GA20='Unsupported skin owner refused; only user-excluded mapping allowed the remaining owners to commit';

  await start('abort');
  const beforeAbort=await state();
  await preview();
  await review();
  await apply();
  await message(/结果待核对 · 原操作号/);
  await waitCounts(/事务中途回滚探针 已注入/);
  assert.deepEqual(await state(),beforeAbort);
  assert.equal(await receipt.count(),0);
  await button('核对原操作',tx).click();
  await message(/尚未读到原提交/);
  assert.equal(await button('预检所选差异',tx).isDisabled(),true);
  const later=await openPeer();
  await savePeer(later,'中断后由另一窗口保存。');
  await button('读回工作台').click();
  await page.locator('#fixture-snapshot').filter({hasText:'中断后由另一窗口保存。'}).waitFor();
  await button('核对原操作',tx).click();
  await waitCounts(/确认调用 1 · 查询原号 2/);
  assert.equal((await state()).prompt,'中断后由另一窗口保存。');
  assert.equal((await state()).cameraVersion,beforeAbort.cameraVersion);
  await later.close();
  results.GA21='Actual IndexedDB abort after first put succeeded; no draft, owner or receipt change';
  results.GA22='Atomic rollback path observed; read-only reconciliation preserved the later edit from a separate window. No compensation path exists here.';

  await start('lost');
  await preview();
  await review();
  await apply();
  const pending=tx.getByText(/结果待核对 · 原操作号/);
  await pending.waitFor();
  const lostId=(await pending.innerText()).match(/原操作号 ([a-f0-9-]+)/i)?.[1];
  assert.ok(lostId);
  assert.equal(await receipt.count(),0);
  assert.equal((await state()).cameraVersion,3);
  await page.setViewportSize({width:375,height:900});
  await pending.scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'窄屏-结果待核对.png'),animations:'disabled'});
  await button('断开合成会话').click();
  assert.equal(await button('核对原操作',tx).isDisabled(),true);
  await button('重连合成会话').click();
  await waitCounts(/确认调用 1 · 查询原号 0/);
  await button('核对原操作',tx).click();
  assert.equal(await verifyReceipt(/整套已应用/),lostId);
  await waitCounts(/确认调用 1 · 查询原号 1/);
  assert.equal((await state()).cameraVersion,3);
  results.GA24='Actual commit with discarded transport reply stays unknown until explicit original-operation lookup; null never triggered apply';

  await page.setViewportSize({width:1280,height:940});
  await start('semantics');
  await preview();
  const opticalWarning='超广角远距离与近景可能需要额外裁切。';
  await message(opticalWarning);
  await review();
  await modal.getByText(opticalWarning,{exact:true}).waitFor();
  await apply();
  assert.ok(await verifyReceipt(/整套已应用/));
  await receipt.getByText('查看宿主回执差异',{exact:true}).click();
  await receipt.getByText(opticalWarning,{exact:true}).waitFor();
  assert.equal((await state()).prompt,'右手持扇，同时双手插兜。');
  results.GA25='Host optical warning survives preview/review/receipt; free-text gesture conflict was not a write block and remained verbatim';

  const viewport=[];
  for(const width of [375,570,900,1280]){
    await page.setViewportSize({width,height:900});
    const values=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    assert.ok(values.scrollWidth<=width,'horizontal overflow at '+width);
    viewport.push(values);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  const evidence={kind:'G2_REAL_TRANSACTION_WITH_ISOLATED_CHROMIUM_INDEXEDDB',browser:browser.version(),
    results:Object.fromEntries(Object.entries(results).sort()),viewport,pageErrors:errors.length,httpOrWsRequests:external.length,plannedGatesUnchanged:true};
  await writeFile(join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  await browser?.close();
  assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith('yingzuo-ga-g2-'));
  await rm(temporary,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
