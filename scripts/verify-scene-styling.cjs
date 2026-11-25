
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
const sceneId = 'scene_styling';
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
  const lease = await fs.mkdtemp(path.join(parent,'yingzuo-scene-'));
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
    page.setDefaultTimeout(12000);
    page.on('pageerror',error=>errors.push(error.message));
    evidence.browser = context.browser().version();
    const id = (await fs.readFile(path.join(root,'dist/extension-id.txt'),'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    const launch = button(page,'场景布景与道具');
    const launchPose = button(page,'姿态与表演');
    await launch.waitFor();
    const modal = page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
    const apply = button(modal,'应用到本次生图');
    const preview = () => modal.getByRole('textbox',{name:'参数提示词预览'}).inputValue();
    const pick = code => field(modal,'快捷组合预设').selectOption('SCP_'+code);
    const screenshot = async name => {
      if (out) await modal.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
    };
    const rpc = (op,args={}) => page.evaluate(async request=>{
      const result = await chrome.runtime.sendMessage({portraitStudio:1,...request});
      if (!result?.ok) throw Error(result?.error || 'RPC failed');
      return result.data;
    },{op,...args});
    const state = () => rpc('state');
    const find = (value, id) => value.inputs?.parameters?.find(block=>block.id===id);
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
    const sourceHash = hash(Buffer.from(rgba[0].split(',')[1],'base64'));
    const faceHash = hash(Buffer.from(rgba[1].split(',')[1],'base64'));
    const baseInputs = {source:false, identity:false, recipe:false, white:false, decompose:false};
    await rpc('draft.save',{sourceId:source.id,inputs:baseInputs});
    const [prepare] = await rpc('job.prepare',{
      request:{kind:'generate',sourceId:source.id,inputs:baseInputs,provider:'codex'},outputs:['white'],generateAfter:false,
    });
    const whiteId = (await waitJob(prepare.id)).resultIds[0];
    const card = await rpc('card.save',{card:{
      name:'合成人物',sourceIds:[face.id],mainSourceId:face.id,referenceAssetIds:[face.id],
    }});
    await rpc('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',mode:'reference',ratio:'1:1',count:1,batch:'variants'}}});
    const camera = {id:'camera_variation',name:'镜头方案',text:'验收镜头：85mm',ratio:'3:4'};
    const wardrobe = {id:'wardrobe_styling',name:'服装与配饰',text:'验收服装：深色外套'};
    const manual = '合成配方：同一位人物，保留原手写服装和构图要求';
    await rpc('draft.save',{sourceId:source.id,prompt:manual,inputs:{
      ...baseInputs,source:true,white:true,whiteId,identity:true,recipe:true,parameters:[camera,wardrobe],
    }});
    await page.reload();
    await launch.click();
    await apply.waitFor();
    assert(await apply.isDisabled());
    assert.equal(await preview(),'');
    await pick('PINK');
    assert.match(await preview(),/北墙东段.*2\.5米/);
    assert.match(await preview(),/S01.*北墙西侧前方，朝南/);
    assert.match(await preview(),/R01.*短绒地毯/);
    assert.equal(find((await state()).draft,sceneId),undefined);
    await screenshot('dreamcore-wide');

    await button(modal,'锁定平面结构').click();
    await button(modal,'锁定建筑开口').click();
    await button(modal,'锁定主要陈设').click();
    await field(modal,'场景预设载入范围').selectOption('wall');
    await pick('WINDOW');
    assert.match(await preview(),/手抹石灰灰泥/);
    assert.match(await preview(),/S01.*奶油粉/);
    assert.match(await preview(),/W01.*超大白窗/);
    await button(modal,'精简').click();
    assert.match(await preview(),/窗外柔白天空/);
    assert.match(await preview(),/S01.*可坐或扶/);
    await button(modal,'完整').click();
    await button(modal,'保存组合').click();
    await modal.getByRole('textbox',{name:'组合名称',exact:true}).fill('保留粉色房间只换墙材');
    await button(modal,'保存到收藏').click();
    await button(modal,'收藏 保留粉色房间只换墙材').waitFor();
    const full = await preview();
    assert.equal(find((await state()).draft,sceneId),undefined);
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const sceneBefore = find((await state()).draft,sceneId);
    assert.equal(sceneBefore.text,full);
    assert.equal(sceneBefore.scene.locks.length,3);
    assert.equal((await state()).draft.prompt,manual);
    evidence.cases.push('blank start, preset does not adopt, dimension-only change, locks, short/full, save favorite');

    await page.reload();
    await launch.click();
    await apply.waitFor();
    assert.equal(await preview(),full);
    assert.match(await field(modal,'快捷组合预设').inputValue(),/^P-/);
    assert(await field(modal,'主要陈设').isDisabled());
    await field(modal,'地面材质').selectOption('SC_F_STONE');
    assert.doesNotMatch(await preview(),/R01|地毯/);
    assert.match(await preview(),/哑光粉灰石材/);
    await button(modal,'恢复本次已应用设定').click();
    assert.equal(await preview(),full);
    await button(modal,'关闭').click();

    await launchPose.click();
    await field(modal,'快捷组合预设').selectOption('PEP_SIT_UP');
    await field(modal,'身体支撑场景物件').selectOption('S01');
    assert.match(await preview(),/S01 奶油粉低背双人沙发/);
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const poseBefore = find((await state()).draft,poseId);
    assert.equal(poseBefore.poseSceneTargets.support_target.id,'S01');
    evidence.cases.push('reload restores active scene and locks, floor-only replacement and reset, stable pose binding');

    const generate = button(page,'生成');
    const resultHash = await output(3);
    async function generateAndCapture() {
      const before = new Set((await state()).jobs.map(job=>job.id));
      await generate.click();
      const job = await wait(async()=> (await state()).jobs.find(item=>item.kind==='generate'&&!before.has(item.id)));
      const done = await waitJob(job.id);
      return {done, payload:await getLocal('capture:'+done.nativeId)};
    }
    const {done, payload} = await generateAndCapture();
    assert.equal(payload.ratio,camera.ratio);
    assert.deepEqual(payload.images.map(image=>image.key),[sourceHash,whiteHash,faceHash]);
    for (const piece of [full,poseBefore.text,manual,wardrobe.text]) assert.ok(payload.prompt.includes(piece),piece);
    const album = (await state()).creations.find(item=>item.jobId===done.id);
    assert.deepEqual(album.actualReferenceIds,[source.id,whiteId,face.id]);
    assert.deepEqual(find(album.snapshot,sceneId),sceneBefore);
    assert.ok(album.effectivePrompt.includes(full));
    assert.ok((await rpc('asset.get',{id:album.assetId})).url);
    evidence.cases.push('real Jobs/native submission captured locally, fixture image decoded and added to album, exact attachments');

    const savedDraft = (await state()).draft;
    const newCamera = {...camera,text:'验收镜头：35mm 反向取景',ratio:'4:3'};
    await rpc('draft.save',{...savedDraft,expectedDraft:savedDraft,inputs:{
      ...savedDraft.inputs,parameters:savedDraft.inputs.parameters.map(item=>item.id===camera.id?newCamera:item),
    }});
    await page.reload();
    const reverse = await generateAndCapture();
    assert.equal(reverse.payload.ratio,'4:3');
    assert.ok(reverse.payload.prompt.includes(newCamera.text));
    assert.deepEqual(find(reverse.done.snapshot,sceneId),sceneBefore);
    evidence.cases.push('new camera and ratio retain scene block and anchors');

    await launch.click();
    await button(modal,'锁定主要陈设').click();
    await field(modal,'主要陈设').selectOption('');
    assert.doesNotMatch(await preview(),/S01|沙发/);
    await button(modal,'精简').click();
    assert.doesNotMatch(await preview(),/S01|沙发/);
    await modal.getByText(/身体支撑.*已不在当前场景/).waitFor();
    await apply.click();
    await modal.waitFor({state:'hidden'});
    await wait(()=>generate.isDisabled());
    assert.match(await generate.getAttribute('title'),/身体支撑.*奶油粉低背双人沙发.*已不在当前场景/);
    const draftWithoutSofa = (await state()).draft;
    await assert.rejects(()=>rpc('job.create',{request:{
      kind:'generate',mode:'reference',provider:'codex',sourceId:source.id,
      inputs:draftWithoutSofa.inputs,prompt:manual,variables:{},ratio:'4:3',count:1,batch:'variants',
    }}),/已不在当前场景/);
    await launchPose.click();
    await modal.getByText('已采用到工作台',{exact:true}).click();
    await button(modal,'移除本次姿态与表演').click();
    await wait(async()=>!find((await state()).draft,poseId));
    await button(modal,'关闭').click();
    const cleared = await generateAndCapture();
    assert.doesNotMatch(cleared.payload.prompt,/S01|沙发|已确认支撑物/);
    assert.ok(cleared.payload.prompt.includes('超大白窗'));
    evidence.cases.push('deleted object is absent in full/short and in provider capture, stale pose rejected in UI and RPC');

    await launch.click();
    await button(modal,'锁定建筑开口').click();
    await button(modal,'锁定平面结构').click();
    await pick('FITTING');
    assert.match(await preview(),/M01.*矩形穿衣镜/);
    assert.match(await preview(),/A01.*旧灰米软帘/);
    await screenshot('fitting-wide');
    await page.setViewportSize({width:680,height:950});
    await button(modal,'正文预览').click();
    assert.equal(await modal.getByRole('heading',{name:'提示词预览',exact:true}).evaluate(el=>el===document.activeElement),true);
    await screenshot('fitting-narrow');
    await page.setViewportSize({width:1360,height:960});
    await field(modal,'场景沿用来源').selectOption('SC_REF_WHITE');
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const whiteCheck = page.getByRole('checkbox',{name:'使用白模参考',exact:true});
    await whiteCheck.uncheck();
    await wait(()=>generate.isDisabled());
    assert.match(await generate.getAttribute('title'),/场景采用了主白模/);
    await whiteCheck.check();
    await wait(async()=>!await generate.isDisabled());
    const fitting = await generateAndCapture();
    assert.deepEqual(fitting.payload.images.map(image=>image.key),[sourceHash,whiteHash,faceHash]);
    assert.match(fitting.payload.prompt,/镜|已确认场景/);
    assert.match(fitting.payload.prompt,/沿用主白模/);
    assert.doesNotMatch(fitting.payload.prompt,/W01|S01|R01/);
    evidence.cases.push('fitting room, narrow navigation, white-reference lifecycle, mirror adds no attachment');

    await launch.click();
    await button(modal,'移除本次场景布景与道具').click();
    await modal.waitFor({state:'hidden'});
    const plain = await generateAndCapture();
    assert.doesNotMatch(plain.payload.prompt,/场景布景与道具|W01|S01|R01|M01/);
    assert.ok(plain.payload.prompt.includes(manual));
    assert.deepEqual(plain.done.snapshot.inputs.parameters,[newCamera,wardrobe]);
    evidence.cases.push('remove scene, ordinary generation and other owners preserved');

    const exported=await rpc('backup.export',{scope:{type:'all'}});
    const imported=await rpc('backup.uploadBegin',{size:exported.total});
    try {
      for(let offset=0; offset<exported.total;){
        const chunk=await rpc('backup.downloadChunk',{token:exported.token,offset});
        await rpc('backup.uploadChunk',{token:imported.token,offset,data:chunk.data});
        offset=chunk.nextOffset;
      }
      await rpc('backup.inspect',{token:imported.token});
      const oldIds = new Set((await state()).creations.map(item=>item.id));
      await rpc('backup.import',{token:imported.token,policy:'copy'});
      const copy = (await state()).creations.find(item=>!oldIds.has(item.id)&&find(item.snapshot,poseId));
      assert.ok(copy);
      assert.deepEqual(find(copy.snapshot,sceneId),sceneBefore);
      assert.deepEqual(find(copy.snapshot,poseId),poseBefore);
      assert.equal(copy.actualReferenceIds.length,3);
      assert.notEqual(copy.snapshot.inputs.whiteId,whiteId);
      const saved = (await rpc('parameters.list')).find(item=>item.id===sceneId);
      assert.ok(saved.config.library.presets.some(item=>item.custom&&item.name==='保留粉色房间只换墙材'));
    } finally {
      await rpc('backup.release',{token:exported.token});
      await rpc('backup.release',{token:imported.token});
    }
    assert.deepEqual(errors,[]);
    evidence.cases.push('backup round trip retains structured anchors, pose binding, locks and custom preset');
    evidence.capture={visuals:payload.images.map(image=>image.key),outputHash:resultHash,
      scene:sceneBefore.text,pose:poseBefore.text,resultCount:(await state()).creations.length};
    if(out) await fs.writeFile(path.join(out,'capture.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  } finally {
    await context?.close();
    if(path.dirname(lease)!==parent || !path.basename(lease).startsWith('yingzuo-scene-')) throw Error('Unexpected fixture directory');
    await fs.rm(lease,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
