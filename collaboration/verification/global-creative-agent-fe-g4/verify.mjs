import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {buildDemo} from '../global-creative-agent-fe-g3/build.mjs';

const output=resolve(process.argv[2]??fileURLToPath(new URL('./evidence',import.meta.url)));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temporary=await mkdtemp(join(tmpdir(),'yingzuo-ga40-'));
let browser;
try{
  await mkdir(output,{recursive:true});
  const entry=pathToFileURL(await buildDemo(temporary));
  entry.searchParams.set('case','lost-start');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
  const context=await browser.newContext({viewport:{width:375,height:800},offline:true,serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  const errors=[],requests=[],sockets=[],narrow=[];
  let keys=0;
  context.on('request',request=>{if(/^https?:/.test(request.url()))requests.push(request.url());});
  page.on('websocket',socket=>sockets.push(socket.url()));
  page.on('pageerror',error=>errors.push(error.message));
  const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
  const compose=page.getByLabel('创作消息',{exact:true});
  const task=page.getByRole('region',{name:'本地分镜任务',exact:true});
  const readback=page.getByRole('region',{name:'宿主任务读回',exact:true});
  const dialog=page.getByRole('dialog',{name:'确认本地任务授权',exact:true});
  const button=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
  const opened=button('收起创作助手');
  const heading=panel.getByRole('heading',{name:'创作助手',exact:true});
  const taskHeading=task.getByRole('heading',{name:'本地分镜任务',exact:true});
  const openGrant=button('核对并授权本地任务',task);
  const read=button('读取原任务状态',task);
  const offer=panel.getByText(/尚未提交作业/);
  const uncertain=task.getByText(/任务结果待核对 · 原任务号/);
  const scenarioLost='按刚才方案直接出九张，最多额外重做两张，费用不超过我确认的预算';
  async function key(value){keys++;await page.keyboard.press(value);}
  async function focused(locator){return locator.evaluateAll(items=>items.some(node=>node.ownerDocument.activeElement===node));}
  async function assertFocus(locator,label){
    assert.ok(await focused(locator),label+'; focus='+await page.evaluate(()=>document.activeElement?.tagName+' '+document.activeElement?.textContent?.slice(0,70)));
  }
  async function tabTo(locator){
    for(let i=0;i<25;i++){
      if(await focused(locator))return;
      await key('Tab');
    }
    await assertFocus(locator,'keyboard route missing');
  }
  async function choose(locator){await tabTo(locator);await key('Enter');}
  async function send(message){
    await tabTo(compose);
    await page.keyboard.insertText(message);
    await key('Control+Enter');
  }
  async function record(){
    await choose(button('读回隔离夹具'));
    const data=page.locator('#fixture-data');
    await page.waitForFunction(()=>JSON.parse(document.querySelector('#fixture-data').textContent).submits.length>0);
    return JSON.parse(await data.textContent());
  }
  async function goesVisible(locator){
    return locator.evaluate(node=>{
      const rect=node.getBoundingClientRect();
      const clip=node.closest('dialog,.creative-agent-history')?.getBoundingClientRect();
      const center=rect.top+rect.height/2;
      return center>=0&&center<innerHeight&&(!clip||center>=clip.top&&center<clip.bottom);
    });
  }

  await page.goto(entry.href);
  await choose(button('展开创作助手'));
  await assertFocus(heading,'opening by keyboard moves focus to the assistant');
  await tabTo(compose);
  await page.keyboard.insertText('这个不错');
  await key('Enter');
  assert.equal(await compose.inputValue(),'这个不错\n');
  await key('Control+Enter');
  await panel.getByText(/已识别为咨询/).waitFor();
  await assertFocus(compose,'sending preserves composer focus');
  await send(scenarioLost);
  await offer.waitFor();
  await task.waitFor();
  assert.equal(await page.locator('#fixture-starts').innerText(),'可信确认调用 0');

  await choose(button('读取本地任务授权范围',task));
  await openGrant.waitFor();
  await assertFocus(button('读取本地任务授权范围',task),'reading a preview preserves keyboard focus');
  await choose(openGrant);
  for(const width of [320,375,570]){
    await page.setViewportSize({width,height:800});
    const values=await dialog.evaluate(node=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
      dialogWidth:node.clientWidth,dialogScrollWidth:node.scrollWidth}));
    assert.ok(values.scrollWidth<=width&&values.dialogScrollWidth<=values.dialogWidth);
    narrow.push(values);
  }
  await page.setViewportSize({width:375,height:800});
  const cancel=button('取消授权',dialog),confirm=button('确认并启动本地任务',dialog);
  await assertFocus(cancel,'authorization opens on cancel');
  await key('Tab');
  await assertFocus(confirm,'Tab reaches the explicit confirmation');
  await key('Shift+Tab');
  await assertFocus(cancel,'Shift+Tab returns to cancel');
  await page.screenshot({path:join(output,'375px-键盘授权.png'),animations:'disabled'});
  await key('Escape');
  await dialog.waitFor({state:'hidden'});
  await assertFocus(openGrant,'Escape restores the dialog opener');
  await choose(openGrant);
  await key('Tab');
  await assertFocus(confirm,'confirmation remains keyboard reachable');
  await key('Enter');
  await uncertain.waitFor();
  await assertFocus(taskHeading,'disappearing grant controls move focus to the task heading');
  assert.ok(await goesVisible(taskHeading),'focused task heading is clipped by the scroll area');
  const taskId=(await uncertain.textContent()).split('原任务号 ')[1];
  assert.ok(taskId);
  assert.equal(await page.locator('#fixture-starts').innerText(),'可信确认调用 1');

  await key('Escape');
  await panel.waitFor({state:'hidden'});
  await assertFocus(button('展开创作助手'),'collapsing the side bar returns focus to its launcher');
  await choose(button('展开创作助手'));
  await assertFocus(heading,'reopening moves focus back inside the assistant');
  assert.ok((await uncertain.textContent()).includes(taskId));

  await choose(button('断开合成会话'));
  assert.equal(await read.isDisabled(),true);
  assert.ok((await uncertain.textContent()).includes(taskId));
  await choose(button('重连合成会话'));
  await choose(read);
  await readback.waitFor();
  await assertFocus(read,'reading original task keeps keyboard focus');
  assert.match(await readback.getByText(/原任务号/).textContent(),new RegExp(taskId));
  await choose(readback.getByText(/查看逐镜状态/));
  const waiting=readback.getByText('shot-01 · 待核对 · 尝试 1',{exact:true});
  await choose(waiting);
  const reconcile=button('核对原作业',readback);
  await tabTo(reconcile);
  assert.ok(await goesVisible(reconcile),'focused reconciliation is clipped');
  await page.screenshot({path:join(output,'375px-原作业核对焦点.png'),animations:'disabled'});
  await choose(button('原通道确认第一镜完成'));
  await choose(reconcile);
  const complete=readback.getByText('shot-01 · 已完成 · 尝试 1',{exact:true});
  await complete.waitFor();
  await assertFocus(complete,'terminal readback returns focus to its own shot summary');
  assert.ok(await goesVisible(complete),'focused completed shot summary is clipped');
  await page.screenshot({path:join(output,'375px-原回执焦点.png'),animations:'disabled'});

  const data=await record();
  assert.equal(data.jobs.length,1);
  assert.equal(data.submits.length,1);
  assert.deepEqual(data.queries,[data.submits[0].nativeId]);
  assert.equal(await page.locator('#fixture-starts').innerText(),'可信确认调用 1');

  entry.searchParams.set('case','cancel');
  await page.goto(entry.href);
  await choose(button('展开创作助手'));
  await send(scenarioLost);
  await offer.waitFor();
  await choose(button('读取本地任务授权范围',task));
  await choose(openGrant);
  await choose(confirm);
  await readback.waitFor();
  const stop=button('请求停止任务',task);
  await choose(stop);
  await readback.getByText(/已请求停止，请查看各镜原回执/).waitFor();
  await assertFocus(read,'after requesting stop, the original task readback retains focus');
  assert.equal(await stop.count(),0);

  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  assert.deepEqual(sockets,[]);
  const evidence={caseId:'GA40',scope:'isolated',browser:browser.version(),viewport:narrow,keyboardPresses:keys,
    keyboardChecked:['launcher and sidebar focus','Enter newline and Control+Enter send','authorization tab and Escape',
      'task focus after authorization','collapse/reopen while pending','disconnect/reconnect and original task only',
      'per-shot reconciliation and focus after terminal result','focus returns to original task after requesting stop'],
    counts:{starts:1,jobs:data.jobs.length,submits:data.submits.length,explicitOriginalQueries:data.queries.length},
    pageErrors:errors.length,externalHttpRequests:requests.length,externalWebSockets:sockets.length,
    productionWorkbench:'NOT_MOUNTED'};
  await writeFile(join(output,'browser-results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  await browser?.close();
  assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith('yingzuo-ga40-'));
  await rm(temporary,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
