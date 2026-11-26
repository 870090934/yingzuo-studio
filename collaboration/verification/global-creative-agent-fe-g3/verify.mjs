import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {buildDemo} from './build.mjs';

const output=resolve(process.argv[2]??fileURLToPath(new URL('./evidence',import.meta.url)));
const cases=JSON.parse(await readFile(new URL('../global-agent-g1/professional/shots.json',import.meta.url),'utf8'));
const nine=cases.find(item=>item.caseId==='AR02');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temporary=await mkdtemp(join(tmpdir(),'yingzuo-ga-g3-'));
let browser;
try{
  await mkdir(output,{recursive:true});
  const entry=pathToFileURL(await buildDemo(temporary));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
  const context=await browser.newContext({viewport:{width:1280,height:960},offline:true,serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  const errors=[],external=[],websockets=[],results={},viewport=[];
  context.on('request',request=>{if(/^https?:/.test(request.url()))external.push(request.url());});
  page.on('websocket',socket=>websockets.push(socket.url()));
  page.on('pageerror',error=>errors.push(error.message));
  const panel=page.locator('.creative-agent-panel');
  const task=page.getByRole('region',{name:'本地分镜任务',exact:true});
  const readback=page.getByRole('region',{name:'宿主任务读回',exact:true});
  const modal=page.getByRole('dialog',{name:'确认本地任务授权',exact:true});
  const button=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
  const metrics=page.locator('#fixture-starts');
  const starts=async n=>assert.equal(await metrics.innerText(),'可信确认调用 '+n);
  async function fixture(){
    const current=page.locator('#fixture-data');
    const change=current.evaluate(node=>new Promise(resolve=>{
      new MutationObserver((_,observer)=>{observer.disconnect();resolve(true);})
        .observe(node,{childList:true,characterData:true,subtree:true});
      setTimeout(()=>resolve(false),250);
    }));
    await button('读回隔离夹具').click();
    await change;
    return JSON.parse(await current.textContent());
  }
  async function send(text,wait){
    await panel.getByLabel('创作消息',{exact:true}).fill(text);
    await button('发送',panel).click();
    if(wait)await panel.getByText(wait).waitFor();
  }
  async function start(scenario){
    const target=new URL(entry);target.searchParams.set('case',scenario);
    await page.goto(target.href);
    await button('展开创作助手').click();
    await send('这个不错',/已识别为咨询/);
    assert.equal(await task.count(),0);
    await send('按刚才方案直接出九张，最多额外重做两张，费用不超过我确认的预算',/尚未提交作业/);
    await task.waitFor();
    await starts(0);
  }
  async function prepare(){
    await button('读取本地任务授权范围',task).click();
    await button('核对并授权本地任务',task).waitFor();
  }
  async function openAuthorization(){
    await button('核对并授权本地任务',task).click();
    await modal.waitFor();
  }
  async function confirm(){await button('确认并启动本地任务',modal).click();}
  async function launch(){
    await prepare();
    await openAuthorization();
    await confirm();
  }
  async function openShots(){
    await readback.waitFor();
    const details=readback.locator('details').first();
    if(!await details.evaluate(node=>node.open))await readback.getByText(/查看逐镜状态/).click();
    return readback.getByRole('list',{name:'逐镜状态',exact:true});
  }
  async function openShot(label){
    const shots=await openShots();
    const row=shots.getByRole('listitem').filter({hasText:label});
    if(!await row.locator('details').evaluate(node=>node.open))await row.locator('summary').click();
    return row;
  }
  async function readUntil(marker){
    const waitForButton=button('读取原任务状态',task);
    for(let i=0;i<65;i++){
      if(await marker.isVisible())return;
      await waitForButton.click();
      await page.waitForTimeout(80);
    }
    await marker.waitFor();
  }

  await start('nine');
  const initial=await fixture();
  assert.deepEqual(initial.jobs,[]);
  await prepare();
  await task.getByText('9 镜 / 9 张',{exact:true}).waitFor();
  await task.getByText('27 合成单位',{exact:true}).waitFor();
  await task.getByText(/fixture-identity-photo @ [a-f0-9]{64}/).waitFor();
  await openAuthorization();
  assert.equal(await button('取消授权',modal).evaluate(node=>node.ownerDocument.activeElement===node),true);
  for(const width of [375,570,900,1280]){
    await page.setViewportSize({width,height:960});
    const values=await modal.evaluate(dialog=>({width:innerWidth,
      scrollWidth:document.documentElement.scrollWidth,dialogFits:dialog.scrollWidth<=dialog.clientWidth}));
    assert.ok(values.scrollWidth<=width&&values.dialogFits,'horizontal overflow '+width);
    viewport.push(values);
  }
  await page.screenshot({path:join(output,'桌面-九镜任务授权.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  assert.equal(await button('核对并授权本地任务',task).evaluate(node=>node.ownerDocument.activeElement===node),true);
  assert.deepEqual((await fixture()).jobs,[]);
  await starts(0);
  await openAuthorization();
  await button('确认并启动本地任务',modal).evaluate(node=>{node.click();node.click();});
  await readUntil(readback.getByText('全部分镜已完成',{exact:true}));
  await starts(1);
  const nineDone=await fixture();
  assert.equal(nineDone.jobs.length,9);
  assert.equal(nineDone.submits.length,9);
  assert.equal(new Set(nineDone.jobs.map(job=>job.id)).size,9);
  assert.equal(new Set(nineDone.submits.map(submit=>submit.nativeId)).size,9);
  assert.equal(nineDone.creations.length,9);
  assert.equal(new Set(nineDone.creations.map(creation=>creation.assetId)).size,9);
  for(const [i,shot] of nine.shots.entries()){
    const actualId='shot-'+String(i+1).padStart(2,'0');
    const job=nineDone.jobs.find(item=>item.shotId===actualId),submit=nineDone.submits.find(item=>item.shotId===actualId);
    assert.equal(job.focus,shot.criterion);
    assert.equal(job.originalIdentityRevision,initial.cardVersion);
    assert.equal(job.count,nine.shots.length);assert.equal(job.ratio,'3:4');assert.equal(job.resultIds.length,1);
    assert.equal(submit.refCount,1);assert.equal(submit.role,'identity');assert.equal(submit.ratio,'3:4');
  }
  results.GA27='HOST_OFFLINE: nine independent JobManager freezes, native IDs and decoded results; #95 per-shot criteria and assigned identity';
  await readback.getByText('27 合成单位 / 27 合成单位',{exact:true}).waitFor();
  assert.equal(await button('手动返工此镜',task).count(),0);
  assert.deepEqual(nineDone.originalBytes,initial.originalBytes);
  assert.deepEqual(nineDone.cardSources,initial.cardSources);
  assert.deepEqual(nineDone.cardReferences,initial.cardReferences);
  assert.equal(nineDone.cardVersion,initial.cardVersion);
  results.GA38='PARTIAL: real synthetic local creations remained separate and original identity bytes/refs/revision were preserved; generic new-asset action not implemented';
  const first=await openShot('shot-01 · 已完成');
  await button('读取评片证据',first).click();
  await first.getByText(/3 × 4 · 中心像素 RGB 58 \/ 105 \/ 171/).waitFor();
  await first.getByText(new RegExp(nine.shots[0].criterion)).waitFor();
  await first.getByText('结论 待人工复核',{exact:true}).waitFor();
  const ninth=await openShot('shot-09 · 已完成');
  await button('读取评片证据',ninth).click();
  await ninth.getByText(/3 × 4 · 中心像素 RGB 202 \/ 145 \/ 99/).waitFor();
  await ninth.getByText(new RegExp(nine.shots[8].criterion)).waitFor();
  await ninth.getByText(/人物身份、造型与画面审美需查看实际成片/).scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'桌面-逐镜评片证据.png'),animations:'disabled'});
  results.GA33='HOST_OFFLINE: distinct decodable 3x4 synthetic images, separate shot evidence and criteria from #95; professional aesthetic review pending';

  await start('budget');
  await prepare();
  await task.getByText('2 合成单位',{exact:true}).waitFor();
  await openAuthorization();
  await confirm();
  await task.getByText(/达到授权数量或合成预算上限/).waitFor();
  const limited=await fixture();
  assert.deepEqual(limited.jobs,[]);
  assert.deepEqual(limited.submits,[]);
  await start('no-quote');
  await button('读取本地任务授权范围',task).click();
  await task.getByText(/尚无这项能力的可用映射/).waitFor();
  assert.equal(await button('核对并授权本地任务',task).count(),0);
  assert.deepEqual((await fixture()).jobs,[]);
  results.GA28='HOST_OFFLINE: spent exactly 27/27 for nine outputs; cap below one quote and unknown quote stop before enqueue';

  await start('failed');
  await launch();
  await openShots();
  await readUntil(readback.getByText('shot-01 · 失败 · 尝试 1',{exact:true}));
  const failed=await openShot('shot-01 · 失败');
  assert.equal(await button('手动返工此镜',failed).count(),0);
  await failed.getByText('回收图片',{exact:true}).waitFor();
  assert.equal((await fixture()).submits.length,1);
  await button('读取评片证据',failed).click();
  await failed.getByText(/尚无可评片的有效图片/).waitFor();
  assert.equal(await failed.getByText(/中心像素/).count(),0);
  results.GA29='HOST_OFFLINE: missing maxExtraOutputs displays zero, no automatic or exposed retry; exactly one failed submission';
  results.GA32='HOST_OFFLINE: failed original with no image returns NO_IMAGE and no visual observation';

  await start('retry');
  await launch();
  await openShots();
  await readUntil(readback.getByText('shot-01 · 失败 · 尝试 1',{exact:true}));
  await button('设定后续合成输出').click();
  const allowed=await openShot('shot-01 · 失败');
  await button('手动返工此镜',allowed).click();
  await readUntil(readback.getByText('shot-01 · 已完成 · 尝试 2',{exact:true}));
  const retried=await fixture();
  assert.equal(retried.submits.length,2);
  assert.deepEqual(retried.submits.map(event=>event.shotId),['shot-01','shot-01']);
  assert.equal(await button('手动返工此镜',task).count(),0);
  results.GA29+='; explicit one-extra grant uploads one manual known-failed redo only';

  await start('lost-start');
  await launch();
  const unknown=task.getByText(/任务结果待核对 · 原任务号/);
  await unknown.waitFor();
  const originalTask=(await unknown.innerText()).split('原任务号 ')[1];
  assert.ok(originalTask);
  assert.equal(await button('核对并授权本地任务',task).count(),0);
  await page.setViewportSize({width:375,height:900});
  await unknown.scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'窄屏-原任务待核对.png'),animations:'disabled'});
  await button('断开合成会话').click();
  assert.equal(await button('读取原任务状态',task).isDisabled(),true);
  await button('重连合成会话').click();
  assert.equal(await button('请求停止任务',task).count(),0);
  await starts(1);
  await readUntil(readback.getByText(/原任务号/));
  assert.match(await readback.getByText(/原任务号/).innerText(),new RegExp(originalTask));
  await openShots();
  await readUntil(readback.getByText('shot-01 · 待核对 · 尝试 1',{exact:true}));
  const interrupted=await openShot('shot-01 · 待核对');
  const original=(await fixture()).submits[0].nativeId;
  assert.ok(original);
  await interrupted.getByText(original,{exact:true}).waitFor();
  assert.equal(await button('手动返工此镜',interrupted).count(),0);
  await button('原通道确认第一镜完成').click();
  await button('核对原作业',interrupted).click();
  await readback.getByText('shot-01 · 已完成 · 尝试 1',{exact:true}).waitFor();
  const recovered=await fixture();
  assert.equal(recovered.submits.length,1);
  assert.deepEqual(recovered.queries,[original]);
  results.GA30='HOST_OFFLINE: lost start reply and unknown submission keep original task and job IDs; explicit original native query only; no new submit';
  results.GA34='HOST_OFFLINE: disconnect and reconnect did not auto-submit, fallback or change the synthetic channel';

  await page.setViewportSize({width:1280,height:960});
  await start('cancel');
  await launch();
  await openShots();
  await readUntil(readback.getByText('shot-02 · 生成中 · 尝试 1',{exact:true}));
  const beforeStop=await fixture();
  assert.equal(beforeStop.submits.length,2);
  await button('请求停止任务',task).click();
  await readback.getByText(/已请求停止，请查看各镜原回执/).waitFor();
  await readback.getByText('shot-01 · 已取消 · 尝试 1',{exact:true}).waitFor();
  const cancelUnknown=await openShot('shot-02 · 待核对');
  await cancelUnknown.getByText(/取消结果未知/).waitFor();
  await page.screenshot({path:join(output,'桌面-停止与逐镜回执.png'),animations:'disabled'});
  await button('原通道确认第二镜取消').click();
  await button('核对原作业',cancelUnknown).click();
  await readback.getByText('shot-02 · 已取消 · 尝试 1',{exact:true}).waitFor();
  const stopped=await fixture();
  assert.equal(stopped.submits.length,2);
  assert.equal(stopped.cancels.length,2);
  assert.deepEqual(stopped.queries,[beforeStop.submits.find(item=>item.shotId==='shot-02').nativeId]);
  results.GA31='PARTIAL: actual local JobManager shows separately confirmed and unknown cancellation receipts, then reconciles original simulated provider; real remote not run';

  await start('web');
  await task.getByText(/网页能力夹具仅支持文本建议/).waitFor();
  assert.equal(await button('读取本地任务授权范围',task).count(),0);
  assert.deepEqual((await fixture()).submits,[]);
  results.GA35='SIMULATED only: injected unsupported web capability displays text-only and exposes no task actions; actual web not connected';

  await start('scope');
  await launch();
  await readback.waitFor();
  await button('撤销合成范围').click();
  await panel.getByText(/授权范围已变化/).waitFor();
  assert.equal(await readback.count(),0);
  assert.equal(await task.count(),0);
  results.GA37='PARTIAL: revoked local scope hides old task; actual MCP transport and credentials not run';
  results.GA36='NOT_RUN: real Codex director transport not mounted; isolated build checked for no production providers';


  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  assert.deepEqual(websockets,[]);
  const evidence={kind:'G3_ISOLATED_NATIVE_INDEXEDDB_JOB_MANAGER_SYNTHETIC_BRIDGE',browser:browser.version(),
    results:Object.fromEntries(Object.entries(results).sort()),viewport,pageErrors:errors.length,
    externalHttpRequests:external.length,externalWebSockets:websockets.length,frontendBrowserRestart:'NOT_RUN'};
  await writeFile(join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  await browser?.close();
  assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith('yingzuo-ga-g3-'));
  await rm(temporary,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
