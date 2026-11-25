
/* Run npm run build first. PLAYWRIGHT_CORE and CHROMIUM_PATH select local test tools. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const button = (within, name) => within.getByRole('button', {name, exact:true});
const field = (within, name) => within.getByRole('combobox', {name, exact:true});
const hash = data => createHash('sha256').update(data).digest('hex');
const poseId = 'pose_expression';

function installLocalCapture() {
  chrome.runtime.connectNative = () => {
    let reply;
    async function receive(message) {
      const local = chrome.storage.local;
      if (message.op === 'status') return {connected:true};
      if (message.op === 'upload') return {complete:true, received:message.total};
      if (message.op === 'submit') {
        await local.set({['capture:'+message.jobId]:message});
        return {state:'running'};
      }
      const {fixtureOutput} = await local.get('fixtureOutput');
      if (message.op === 'query') return {state:'done',outputs:[fixtureOutput.meta]};
      if (message.op === 'download') return {
        data:fixtureOutput.data, total:fixtureOutput.meta.size, nextOffset:fixtureOutput.meta.size,
      };
      throw Error('Unexpected local fixture operation '+message.op);
    }
    return {
      onMessage:{addListener:fn=>reply=fn}, onDisconnect:{addListener:()=>{}},
      postMessage:message=>receive(message).then(
        data=>reply({id:message.id,ok:true,data}), error=>reply({id:message.id,ok:false,error:error.message}),
      ),
    };
  };
}

async function wait(fn) {
  for (let i=0; i<150; i++) {
    const value = await fn();
    if (value) return value;
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw Error('Timed out waiting for persisted state');
}

async function run() {
  const parent = await fs.realpath(os.tmpdir());
  const lease = await fs.mkdtemp(path.join(parent,'yingzuo-pose-'));
  const extension = path.join(lease,'extension');
  const out = process.argv[2] && path.resolve(process.argv[2]);
  const evidence = {cases:[]};
  let context;
  try {
    if (out) await fs.mkdir(out,{recursive:true});
    await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
    const manifestPath = path.join(extension,'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath,'utf8'));
    manifest.permissions = manifest.permissions.filter(permission=>permission!=='nativeMessaging');
    manifest.content_scripts = [];
    manifest.host_permissions = [];
    await fs.writeFile(manifestPath,JSON.stringify(manifest));
    const serviceWorker = path.join(extension,manifest.background.service_worker);
    await fs.writeFile(serviceWorker,'('+installLocalCapture.toString()+')();\n'+await fs.readFile(serviceWorker,'utf8'));

    context = await chromium.launchPersistentContext(path.join(lease,'profile'),{
      executablePath:process.env.CHROMIUM_PATH, headless:true, viewport:{width:1360,height:960},
      args:['--disable-sync','--disable-background-networking','--no-first-run',
        '--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension],
    });
    await context.route(/^https?:/,route=>route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    evidence.browser = context.browser().version();
    const id = (await fs.readFile(path.join(root,'dist/extension-id.txt'),'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    const launch = button(page,'姿态与表演');
    await launch.waitFor();
    const modal = page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
    const apply = button(modal,'应用到本次生图');
    const preview = () => modal.getByRole('textbox',{name:'参数提示词预览'}).inputValue();
    const pick = code => field(modal,'快捷组合预设').selectOption('PEP_'+code);
    const screenshot = async name => {
      if (out) await modal.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
    };
    const rpc = (op,args={}) => page.evaluate(async request=>{
      const result = await chrome.runtime.sendMessage({portraitStudio:1,...request});
      if (!result?.ok) throw Error(result?.error || 'RPC failed');
      return result.data;
    },{op,...args});
    const state = () => rpc('state');
    const poseBlock = draft => draft.inputs?.parameters?.find(block=>block.id===poseId);
    const setLocal = data => page.evaluate(data=>chrome.storage.local.set(data),data);
    const getLocal = key => page.evaluate(async key=>(await chrome.storage.local.get(key))[key],key);
    const waitJob = id => wait(async()=>{
      const job = (await state()).jobs.find(item=>item.id===id);
      if (job?.status==='failed') throw Error(job.error);
      if (job?.status==='done') return job;
    });
    const rgba = await page.evaluate(()=>['#768793','#a97061','#d7d1ca','#61747f'].map(color=>{
      const canvas = document.createElement('canvas');
      canvas.width=32; canvas.height=24;
      const ctx=canvas.getContext('2d'); ctx.fillStyle=color; ctx.fillRect(0,0,32,24);
      return canvas.toDataURL();
    }));
    const [source,face] = await Promise.all(rgba.slice(0,2).map((dataUrl,i)=>
      rpc('asset.add',{dataUrl,name:['合成样片','合成人物参考'][i],setDraft:false})));
    async function output(index) {
      const bytes = Buffer.from(rgba[index].split(',')[1],'base64');
      const key = hash(bytes);
      await setLocal({fixtureOutput:{data:bytes.toString('base64'),meta:{key,size:bytes.length,mime:'image/png'}}});
      return key;
    }
    const whiteHash = await output(2);
    const baseInputs={source:false,identity:false,recipe:false,white:false,decompose:false};
    await rpc('draft.save',{sourceId:source.id,inputs:baseInputs});
    const [prepare] = await rpc('job.prepare',{request:{kind:'generate',sourceId:source.id,inputs:baseInputs,provider:'codex'},outputs:['white'],generateAfter:false});
    const whiteId = (await waitJob(prepare.id)).resultIds[0];
    const card = await rpc('card.save',{card:{name:'合成人物',sourceIds:[face.id],mainSourceId:face.id,referenceAssetIds:[face.id]}});
    await rpc('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',mode:'prompt',ratio:'1:1',count:1,batch:'variants'}}});
    const untouched=[
      {id:'camera_variation',name:'镜头方案',text:'验收镜头：85mm',ratio:'3:4'},
      {id:'female_body',name:'身材参数',text:'验收身材：当前固定比例'},
      {id:'wardrobe_styling',name:'服装与配饰',text:'验收穿搭：原深色外套'},
      {id:'makeup_styling',name:'妆容与发型',text:'验收妆造：原眉形与发型'},
    ];
    const manual='合成配方：既有红椅坐姿和深色外套';
    await rpc('draft.save',{sourceId:source.id,prompt:manual,inputs:{...baseInputs,identity:true,recipe:true,white:true,whiteId,parameters:untouched}});
    assert.equal((await state()).draft.inputs.whiteId,whiteId);
    await page.reload();
    await launch.click();
    await apply.waitFor();
    assert(await apply.isDisabled());
    await modal.getByRole('textbox',{name:'搜索预设'}).fill('椅上端坐');
    await button(modal,'收藏 椅上端坐').click();
    await pick('SIT_UP');
    assert(await apply.isDisabled());
    await modal.getByText('请填写已确认支撑物',{exact:true}).waitFor();
    await modal.getByRole('textbox',{name:'已确认支撑物',exact:true}).fill('原红椅坐面');
    assert.match(await preview(),/原红椅坐面/);
    await button(modal,'精简').click();
    assert.match(await preview(),/原红椅坐面/);
    await pick('STAND_LEFT');
    assert.doesNotMatch(await preview(),/红椅坐面/);
    const thumb=modal.getByRole('img',{name:'左脚轻承重效果参考',exact:true});
    await thumb.scrollIntoViewIfNeeded();
    await wait(()=>thumb.evaluate(img=>img.complete && img.naturalWidth===280));
    await button(modal,'锁定左腿与膝').click();
    await pick('HAIR_R');
    assert.equal(await field(modal,'左腿与膝').inputValue(),'PE_L_LEG_SUPPORT');
    assert(await field(modal,'左腿与膝').isDisabled());
    assert.match(await preview(),/右手指腹轻触原发丝/);
    await pick('GRIP_R');
    await modal.getByText('请填写已确认右手接触物',{exact:true}).waitFor();
    assert(await apply.isDisabled());
    await modal.getByRole('textbox',{name:'已确认右手接触物',exact:true}).fill('原折扇扇骨根部');
    assert.match(await preview(),/原折扇扇骨根部/);
    await field(modal,'右手手势').selectOption('');
    assert.doesNotMatch(await preview(),/折扇|道具握点/);
    assert.deepEqual((await state()).draft.inputs.parameters,untouched);
    await screenshot('stance-desktop');
    evidence.cases.push('stand, seat, lock, gesture, contact gating, thumbnail, no adoption on browse');
    await button(modal,'全部重置').click();
    await field(modal,'身体姿态来源').selectOption('PE_SOURCE_WHITE');
    await pick('GAZE_LENS');
    const compact = await preview();
    assert.match(compact,/以主白模为姿态基线/);
    assert.match(compact,/眼睛直视镜头/);
    assert.doesNotMatch(compact,/^(姿态基型|左腿与膝|右手手势|嘴唇与嘴角)：/m);
    await button(modal,'完整').click();
    const full = await preview();
    assert.match(full,/双眼自然对准拍摄镜头/);
    await button(modal,'保存组合').click();
    await modal.getByRole('textbox',{name:'组合名称',exact:true}).fill('白模只改眼神');
    await button(modal,'保存到收藏').click();
    await button(modal,'收藏 白模只改眼神').waitFor();
    await button(modal,'关闭').click();
    await page.reload();
    await launch.click();
    assert.equal(await preview(),full);
    assert.match(await field(modal,'快捷组合预设').inputValue(),/^P-/);
    assert.equal((await state()).jobs.length,1);
    await page.setViewportSize({width:680,height:950});
    await button(modal,'正文预览').click();
    assert.equal(await modal.getByRole('heading',{name:'提示词预览',exact:true}).evaluate(el=>el===document.activeElement),true);
    await screenshot('gaze-narrow');
    await page.setViewportSize({width:1360,height:960});
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const adopted = (await state()).draft;
    assert.equal(adopted.prompt,manual);
    assert.deepEqual(adopted.inputs.parameters.slice(0,untouched.length),untouched);
    assert.equal(adopted.inputs.whiteId,whiteId);
    const {lookChoice,...appliedPose} = poseBlock(adopted);
    assert.deepEqual(appliedPose,{id:poseId,name:'姿态与表演',text:full,optionIds:['PE_SOURCE_WHITE','PE_GAZE_LENS']});
    assert.deepEqual(lookChoice.selections.gaze,['PE_GAZE_LENS']);
    assert.deepEqual(lookChoice.selections.pose_source,['PE_SOURCE_WHITE']);
    await page.reload();
    const whiteCheck=page.getByRole('checkbox',{name:'使用白模参考',exact:true});
    const generate=button(page,'生成');
    await whiteCheck.uncheck();
    await wait(()=>generate.isDisabled());
    assert.equal((await state()).jobs.filter(job=>job.kind==='generate').length,0);
    await whiteCheck.check();
    await wait(async()=>!await generate.isDisabled());

    const resultHash = await output(3);
    await button(page,'生成').click();
    const posed = await wait(async()=> (await state()).jobs.find(job=>job.kind==='generate' && job.snapshot.inputs?.parameters?.some(block=>block.id===poseId)));
    const done = await waitJob(posed.id);
    const captured = await getLocal('capture:'+done.nativeId);
    const faces = hash(Buffer.from(rgba[1].split(',')[1],'base64'));
    assert.deepEqual(captured.images.map(img=>img.key),[whiteHash,faces]);
    assert.equal(captured.ratio,'3:4');
    for (const chunk of [full,manual,...untouched.map(block=>block.text)]) assert.ok(captured.prompt.includes(chunk),chunk);
    assert.doesNotMatch(captured.prompt,/原折扇|自然站立|^姿态基型：|合成样片/m);
    const album = (await state()).creations.find(row=>row.jobId===done.id);
    assert.deepEqual(album.actualReferenceIds,[whiteId,face.id]);
    assert.deepEqual(poseBlock({inputs:album.snapshot.inputs}),poseBlock(adopted));
    assert.ok(album.effectivePrompt.includes(full));
    assert.ok((await rpc('asset.get',{id:album.assetId})).url);
    evidence.cases.push('custom favorite reload, narrow navigation, white-only pose baseline, recheck after deselection, actual prompt and reference capture, album recovery');
    evidence.capture={ratio:captured.ratio,optionIds:poseBlock(adopted).optionIds,imageHashes:[whiteHash,faces],outputHash:resultHash,
      effectivePose:full, referenceCount:album.actualReferenceIds.length};

    await launch.click();
    await modal.getByText('已采用到工作台',{exact:true}).click();
    await button(modal,'移除本次姿态与表演').click();
    await wait(async()=>!poseBlock((await state()).draft));
    await button(modal,'关闭').click();
    await button(page,'生成').click();
    const plain=await wait(async()=> (await state()).jobs.find(job=>job.kind==='generate' && job.id!==done.id));
    const ordinary=await waitJob(plain.id);
    const ordinaryCapture=await getLocal('capture:'+ordinary.nativeId);
    assert.doesNotMatch(ordinaryCapture.prompt,/姿态与表演|双眼自然对准/);
    assert.ok(ordinaryCapture.prompt.includes(manual));
    assert.deepEqual(ordinary.snapshot.inputs.parameters,untouched);
    assert.deepEqual(errors,[]);
    evidence.cases.push('remove pose, keep manual recipe and other owners, ordinary generation unchanged');

    const exported=await rpc('backup.export',{scope:{type:'all'}});
    const imported=await rpc('backup.uploadBegin',{size:exported.total});
    try {
      for (let offset=0; offset<exported.total;) {
        const chunk=await rpc('backup.downloadChunk',{token:exported.token,offset});
        await rpc('backup.uploadChunk',{token:imported.token,offset,data:chunk.data});
        offset=chunk.nextOffset;
      }
      assert.equal((await rpc('backup.inspect',{token:imported.token})).jobs,3);
      await rpc('backup.import',{token:imported.token,policy:'copy'});
      const copied=(await state()).creations.find(row=>row.id!==album.id &&
        row.snapshot.inputs?.parameters?.some(block=>block.id===poseId));
      assert.ok(copied);
      assert.deepEqual(poseBlock({inputs:copied.snapshot.inputs}),poseBlock(adopted));
      assert.equal(copied.actualReferenceIds.length,2);
      assert.notEqual(copied.snapshot.inputs.whiteId,whiteId);
      const saved=(await rpc('parameters.list')).find(row=>row.id===poseId);
      assert.ok(saved.config.library.presets.some(item=>item.custom && item.name==='白模只改眼神'));
      evidence.cases.push('backup export and copy restore retain the frozen pose and saved custom preset');
    } finally {
      await rpc('backup.release',{token:exported.token});
      await rpc('backup.release',{token:imported.token});
    }
    if(out) await fs.writeFile(path.join(out,'capture.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  } finally {
    await context?.close();
    if(path.dirname(lease)!==parent || !path.basename(lease).startsWith('yingzuo-pose-')) throw Error('Unexpected fixture directory');
    await fs.rm(lease,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
