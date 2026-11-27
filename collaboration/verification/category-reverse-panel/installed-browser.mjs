import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [extensionArg,outArg]=process.argv.slice(2);
assert.ok(extensionArg&&outArg,'传入已构建隔离扩展目录以及证据目录');
const extension=await realpath(extensionArg);
assert.match(extension,/^[A-Z]:\\YingzuoStudio\\verification\\category-reverse-panel\\/i,'只允许专用隔离路径');
const output=resolve(outArg);
await mkdir(output,{recursive:true});
const profile=await mkdtemp(join(output,'isolated-chromium-'));
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
const worker=await readFile(join(extension,manifest.background.service_worker),'utf8');
assert.ok(worker.includes('scripts/fixtures/category-reverse-adapter.ts')&&worker.includes('id: "offline-synthetic"'),'非离线 fixture worker');
assert.ok(!manifest.permissions.includes('nativeMessaging'),'须在独立测试副本移除 nativeMessaging 权限');
const extensionId=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
  .replace(/./g,value=>'abcdefghijklmnop'[Number.parseInt(value,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const context=await chromium.launchPersistentContext(profile,{
  headless:true,executablePath:process.env.CHROMIUM_PATH,offline:true,
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+extension,'--load-extension='+extension],
  viewport:{width:1440,height:960},
});
const errors=[],remote=[];
await context.route(/^https?:/i,route=>{remote.push(new URL(route.request().url()).origin);return route.abort();});
try{
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const workbench='chrome-extension://'+extensionId+'/index.html?standalone=1';
  await page.goto(workbench);
  const entry=page.getByRole('button',{name:'分类反推',exact:true});
  await entry.waitFor();
  const send=async (op,args={})=>{
    const reply=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...args});
    assert.equal(reply?.ok,true,reply?.error??op);
    return reply.data;
  };
  const host=request=>send('categoryReverse.request',{request});
  const source=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=32;canvas.height=48;
    const g=canvas.getContext('2d');
    g.fillStyle='#49666b';g.fillRect(0,0,32,48);
    g.fillStyle='#e0ac8a';g.fillRect(8,5,16,14);
    g.fillStyle='#8562a9';g.fillRect(3,23,26,23);
    return canvas.toDataURL('image/png');
  });
  const {id}=await send('asset.add',{dataUrl:source,name:'合成隔离样片'});
  await send('portraitLook.open',{schema:2});
  const initial=await send('state');
  assert.equal(initial.draft.sourceId,id);
  assert.equal(initial.assets.length,1);
  assert.equal(initial.jobs.length,0);
  assert.deepEqual(await host({op:'list',sourceAssetId:id}),[]);
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  async function open(){
    await entry.click();
    await panel.getByRole('button',{name:'使用当前样片'}).click();
    await panel.getByText('合成隔离样片',{exact:true}).waitFor();
  }
  async function start(){
    await panel.getByRole('button',{name:'预检调用及费用'}).click();
    await panel.getByText('离线预检通过',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'核对离线任务'}).click();
    const confirmation=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
    await confirmation.getByRole('button',{name:'确认运行离线任务',exact:true}).click();
  }
  async function complete(category,track){
    await panel.locator('[data-category="'+category+'"] [data-track="'+track+'"][data-status="succeeded"]').waitFor();
  }

  await page.getByRole('button',{name:'镜头方案',exact:true}).click();
  const configurator=page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
  const openFromOwner=configurator.getByRole('button',{name:'按此配置反推',exact:true});
  await openFromOwner.click();
  await panel.waitFor();
  assert.equal(await panel.getByRole('checkbox',{name:'构图',exact:true}).isChecked(),true);
  assert.equal(await panel.getByRole('checkbox',{name:'服装',exact:true}).isChecked(),false);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  assert.equal(await openFromOwner.evaluate(button=>document.activeElement===button),true);
  await page.keyboard.press('Escape');
  await configurator.waitFor({state:'detached'});

  await open();
  await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await start();
  await complete('overall','text');
  const only=await host({op:'list',sourceAssetId:id});
  assert.equal(only.length,1);
  assert.deepEqual(only[0].children.map(child=>child.categoryId),['overall']);
  assert.deepEqual(only[0].children[0].attempts.map(attempt=>[attempt.track,attempt.state,attempt.charged]),[['text','succeeded',1]]);
  await panel.getByRole('button',{name:'查看文字结果',exact:true}).click();
  await panel.locator('.category-reverse-shown pre').waitFor();
  await page.screenshot({path:join(output,'whole-only.png')});
  const wholeOutput=await host({op:'output-read',sourceAssetId:id,outputId:only[0].children[0].attempts[0].outputId,outputRevision:1});
  assert.equal(await panel.locator('.category-reverse-shown pre').textContent(),wholeOutput.text);
  const edited='合成验证的正文副本。';
  await panel.getByRole('button',{name:'编辑副本',exact:true}).click();
  await panel.getByRole('textbox',{name:'编辑整体提示词副本'}).fill(edited);
  await panel.getByRole('button',{name:'保存为副本',exact:true}).click();
  await panel.getByText('已另存正文副本。',{exact:true}).waitFor();
  assert.deepEqual((await send('state')).draft,initial.draft);
  await panel.getByRole('button',{name:'预览采用正文',exact:true}).click();
  const adopt=page.getByRole('dialog',{name:'确认采用整体正文',exact:true});
  assert.match(await adopt.textContent(),/合成验证的正文副本/);
  await adopt.getByRole('button',{name:'确认采用整体正文',exact:true}).click();
  await panel.getByText('已按回执写入画面配方。',{exact:true}).waitFor();
  assert.equal((await send('state')).draft.prompt,edited);
  await panel.getByRole('button',{name:'预览撤销本次正文采用',exact:true}).click();
  const undo=page.getByRole('dialog',{name:'确认撤销整体正文',exact:true});
  await undo.getByRole('button',{name:'确认撤销整体正文',exact:true}).click();
  await panel.getByText('已撤销此次正文采用。',{exact:true}).waitFor();
  assert.deepEqual((await send('state')).draft,initial.draft);
  const originals=await host({op:'output-read',sourceAssetId:id,outputId:wholeOutput.outputId,outputRevision:1});
  assert.equal(originals.text,wholeOutput.text);
  assert.deepEqual(originals.editedCopies,[{revision:2,text:edited}]);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});

  await open();
  await panel.getByRole('checkbox',{name:'服装',exact:true}).check();
  await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
  await start();
  await complete('wardrobe','image');
  await panel.locator('[data-category=wardrobe] [data-track=text][data-status=failed]').waitFor();
  const before=(await host({op:'list',sourceAssetId:id})).find(batch=>batch.children.some(child=>child.categoryId==='wardrobe'));
  assert.equal(before.children.length,1);
  assert.equal(before.children[0].attempts.length,2);
  const failed=before.children[0].attempts.find(attempt=>attempt.track==='text');
  const originalImage=before.children[0].attempts.find(attempt=>attempt.track==='image');
  assert.equal(failed.state,'failed');
  assert.equal(originalImage.state,'succeeded');
  assert.equal(originalImage.charged,1);
  const imageBefore=await host({op:'output-read',outputId:originalImage.outputId,outputRevision:1,sourceAssetId:id});
  assert.match(imageBefore.imageUrl,/^data:image\/(?:png|webp|jpeg);base64,/);
  await page.screenshot({path:join(output,'partial-before-refresh.png')});

  await page.reload();
  await open();
  await complete('wardrobe','image');
  await panel.locator('[data-category=wardrobe] [data-track=text][data-status=failed]').waitFor();
  const refreshed=(await host({op:'list',sourceAssetId:id})).find(batch=>batch.batchId===before.batchId);
  assert.deepEqual(refreshed,before);
  await panel.getByRole('button',{name:'预检重试文字',exact:true}).click();
  const retry=page.getByRole('dialog',{name:'确认仅重试文字',exact:true});
  assert.match(await retry.textContent(),/本次计量 1/);
  await retry.getByRole('button',{name:'确认仅重试文字',exact:true}).click();
  await complete('wardrobe','text');
  const final=(await host({op:'list',sourceAssetId:id})).find(batch=>batch.batchId===before.batchId);
  const attempts=final.children[0].attempts;
  assert.equal(attempts.length,3);
  assert.deepEqual(attempts.filter(attempt=>attempt.track==='image'),[originalImage]);
  assert.deepEqual(attempts.filter(attempt=>attempt.track==='text').map(attempt=>attempt.state),['failed','succeeded']);
  assert.ok(attempts.every(attempt=>attempt.charged===1));
  assert.equal(new Set(attempts.map(attempt=>attempt.callId)).size,3);
  const imageAfter=await host({op:'output-read',outputId:originalImage.outputId,outputRevision:1,sourceAssetId:id});
  assert.equal(imageAfter.imageUrl,imageBefore.imageUrl);
  await panel.getByRole('button',{name:'查看图片结果',exact:true}).click();
  await panel.getByRole('img',{name:'本次离线图片结果'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.category-reverse-shown img')?.naturalWidth>0);
  await panel.getByText('原尝试及计量',{exact:true}).click();
  await page.screenshot({path:join(output,'partial-retry-after.png')});
  const state=await send('state');
  assert.deepEqual(state.draft,initial.draft);
  assert.deepEqual(state.prefs,initial.prefs);
  assert.deepEqual(state.assets,initial.assets);
  assert.deepEqual(state.jobs,initial.jobs);
  assert.deepEqual(errors,[]);
  assert.deepEqual(remote,[]);
  const result={browser:context.browser().version(),scope:'真实独立扩展宿主 + 合成图及免费捕获通道',
    wholeOnly:{batchId:only[0].batchId,categoryChildren:0,attempts:only[0].children[0].attempts.length},
    partial:{batchId:before.batchId,refreshSameBatch:true,originalImagePreserved:true,totalAttempts:attempts.length,
      imageAttempts:attempts.filter(attempt=>attempt.track==='image').length,textStates:attempts.filter(attempt=>attempt.track==='text').map(attempt=>attempt.state),
      originalCharged:originalImage.charged,totalMetered:attempts.reduce((sum,attempt)=>sum+attempt.charged,0),unit:originalImage.unit},
    ownerPreselectionAndFocus:true,imageDecoded:true,wholeOriginalRevisionPreserved:true,wholeSaveApplyUndo:true,draftAndLegacySettingsUnchanged:true,nativeMessaging:false,remoteRequests:remote.length,errors};
  await writeFile(join(output,'installed-browser.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}finally{await context.close();}
