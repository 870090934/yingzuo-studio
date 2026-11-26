/* Run after npm run build. PLAYWRIGHT_CORE and CHROMIUM_PATH select local test tools. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const effectId = 'visual_effects';
const button = (root, name) => root.getByRole('button', {name, exact:true});
const field = (root, name) => root.getByRole('combobox', {name, exact:true});
const input = (root, name) => root.getByRole('textbox', {name, exact:true});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function installLocalCapture() {
  chrome.runtime.connectNative = () => {
    let reply;
    async function respond(message) {
      const local = chrome.storage.local;
      if (message.op === 'status') return {connected:true};
      if (message.op === 'upload') return {complete:true, received:message.total};
      if (message.op === 'submit') {
        await local.set({['capture:'+message.jobId]:message});
        return {state:'running'};
      }
      const {fixtureImage} = await local.get('fixtureImage');
      if (message.op === 'query') return {state:'done', outputs:[fixtureImage.meta]};
      if (message.op === 'download') return {
        data:fixtureImage.data, total:fixtureImage.meta.size, nextOffset:fixtureImage.meta.size,
      };
      throw Error('Unexpected local fixture operation '+message.op);
    }
    return {
      onMessage:{addListener:fn=>reply=fn},
      onDisconnect:{addListener:()=>{}},
      postMessage:message=>respond(message).then(
        data=>reply({id:message.id,ok:true,data}), error=>reply({id:message.id,ok:false,error:error.message}),
      ),
    };
  };
}

async function waitFor(read) {
  for (let tries=0; tries<150; tries++) {
    const value = await read();
    if (value) return value;
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw Error('Timed out waiting for local state');
}

async function run() {
  const parent = await fs.realpath(os.tmpdir());
  const lease = await fs.mkdtemp(path.join(parent,'yingzuo-vfx-'));
  const extension = path.join(lease,'extension');
  const out = process.argv[2] && path.resolve(process.argv[2]);
  const receipt = {cases:[]};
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
      executablePath:process.env.CHROMIUM_PATH, headless:true, viewport:{width:1440,height:1000},
      args:['--disable-sync','--disable-background-networking','--no-first-run',
        '--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension],
    });
    await context.route(/^https?:/,route=>route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    receipt.chromium = context.browser().version();
    const id = (await fs.readFile(path.join(root,'dist/extension-id.txt'),'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    const launch = button(page,'视觉特效');
    const modal = page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
    const apply = button(modal,'应用到本次生图');
    const pick = (code,scope=modal) => field(scope,'快捷组合预设').selectOption(code);
    const preview = (scope=modal) => input(scope,'参数提示词预览').inputValue();
    const rpc = (op,args={}) => page.evaluate(async request=>{
      const result = await chrome.runtime.sendMessage({portraitStudio:1,...request});
      if (!result?.ok) throw Error(result?.error || 'RPC failed');
      return result.data;
    },{op,...args});
    const state = () => rpc('state');
    const savedConfig = async () => (await rpc('parameters.list')).find(row=>row.id===effectId);
    const active = draft => draft.inputs?.parameters?.find(block=>block.id===effectId);
    const screenshot = async (loc,name) => {
      if (out) await loc.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
    };

    await launch.waitFor();
    const images = await page.evaluate(()=>['#aa8a97','#7f7865','#4c566a'].map(color=>{
      const canvas = document.createElement('canvas');
      canvas.width=32; canvas.height=24;
      const ctx=canvas.getContext('2d'); ctx.fillStyle=color; ctx.fillRect(0,0,32,24);
      return canvas.toDataURL();
    }));
    const bytes=data=>Buffer.from(data.split(',')[1],'base64');
    const [source,omitted] = await Promise.all(images.slice(0,2).map((dataUrl,i)=>
      rpc('asset.add',{dataUrl,name:['合成粉房样片','未勾选白模'][i],setDraft:false})));
    const output = bytes(images[2]);
    const outputHash = sha(output);
    await page.evaluate(fixtureImage=>chrome.storage.local.set({fixtureImage}),{
      data:output.toString('base64'),meta:{key:outputHash,size:output.length,mime:'image/png'},
    });

    const manual='合成手写配方：原坐姿、深蓝外衣与粉房';
    const other = [
      {id:'camera_variation',name:'镜头',text:'验收原镜头 50mm',ratio:'3:4'},
      {id:'lighting',name:'光影',text:'验收原窗光'},
      {id:'image_quality',name:'画质',text:'验收原成像'},
      {id:'photographic_color',name:'摄影色彩',text:'验收既有粉色配色'},
    ];
    await rpc('prefs.save',{prefs:{quick:{provider:'codex',mode:'reference',ratio:'1:1',count:1,batch:'variants'}}});
    await rpc('draft.save',{sourceId:source.id,prompt:manual,inputs:{
      recipe:true,source:true,identity:false,white:false,whiteId:omitted.id,decompose:false,parameters:other,
    }});
    await page.reload();
    await launch.click();
    await apply.waitFor();
    assert(await apply.isDisabled());
    await pick('VFX01');
    assert(await apply.isDisabled());
    await modal.getByText('请写明现有对象或本次获准部位',{exact:true}).waitFor();
    await input(modal,'已有对象或获准部位').fill('透视图中原 W01 窗内');
    assert.match(await preview(), /W01.*\n.*后景/s);
    await field(modal,'可见强度').selectOption('medium_strength');
    await button(modal,'锁定可见强度').click();
    await button(modal,'锁定已有对象或获准部位').click();
    await pick('VFX18');
    await modal.getByText('切换到另一效果或作用区前，请解锁并重新确认对象',{exact:true}).waitFor();
    assert.equal(await field(modal,'快捷组合预设').inputValue(),'VFX01');
    await button(modal,'锁定已有对象或获准部位').click();
    await pick('VFX18');
    assert.equal(await field(modal,'可见强度').inputValue(),'medium_strength');
    assert(await field(modal,'可见强度').isDisabled());
    assert.equal(await input(modal,'已有对象或获准部位').inputValue(),'');
    assert(await apply.isDisabled());
    await pick('VFX01');
    await input(modal,'已有对象或获准部位').fill('透视图中原 W01 窗内');
    const full = await preview();
    await button(modal,'精简').click();
    const short = await preview();
    assert.match(short,/W01.*\n.*后景/s);
    assert(short.length<full.length);
    await modal.getByText('查看同角色静态对照',{exact:true}).click();
    const diagram = modal.getByRole('img',{name:'空间介质与粒子对照效果参考',exact:true});
    await diagram.scrollIntoViewIfNeeded();
    await waitFor(()=>diagram.evaluate(img=>img.complete&&img.naturalWidth===1078));
    assert.deepEqual((await state()).draft.inputs.parameters,other);
    assert.equal((await state()).jobs.length,0);

    await button(modal,'保存组合').click();
    await input(modal,'组合名称').fill('窗口薄雾试拍');
    await button(modal,'保存到收藏').click();
    await button(modal,'收藏 窗口薄雾试拍').waitFor();
    assert.equal((await savedConfig()).config.choice.custom_values.target,'透视图中原 W01 窗内');
    await button(modal,'关闭').click();
    await page.reload();
    await launch.click();
    assert.equal(await preview(),short);
    assert(await field(modal,'可见强度').isDisabled());
    await page.setViewportSize({width:680,height:900});
    await button(modal,'正文预览').click();
    assert(await modal.getByRole('heading',{name:'提示词预览',exact:true}).evaluate(element=>element===document.activeElement));
    await screenshot(modal,'visual-effects-narrow');
    await page.setViewportSize({width:1440,height:1000});
    await screenshot(modal,'visual-effects-configurator');
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const adopted = (await state()).draft;
    assert.equal(adopted.prompt,manual);
    assert.deepEqual(adopted.inputs.parameters.slice(0,other.length),other);
    assert.equal(adopted.inputs.white,false);
    assert.equal(active(adopted).text,short);
    assert.equal(active(adopted).lookChoice.custom_values.target,'透视图中原 W01 窗内');
    receipt.cases.push('Missing object, locked strength, independent preview, display-only image, favorite persistence and narrow layout');

    async function waitJob(id){
      const job=await waitFor(async()=>{
        const row=(await state()).jobs.find(item=>item.id===id);
        if(row?.status==='failed') throw Error(row.error);
        return row?.status==='done'&&row;
      });
      const capture=await page.evaluate(async key=>(await chrome.storage.local.get(key))[key],'capture:'+job.nativeId);
      return {job,capture};
    }
    async function generate(action) {
      const previous = new Set((await state()).jobs.map(job=>job.id));
      await (typeof action==='function'?action():button(page,action).click());
      const job = await waitFor(async()=>{
        const next = (await state()).jobs.find(job=>!previous.has(job.id));
        if (next?.status==='failed') throw Error(next.error);
        return next?.status==='done' && next;
      });
      const capture = await page.evaluate(async key=>(await chrome.storage.local.get(key))[key],'capture:'+job.nativeId);
      const work = (await state()).creations.find(row=>row.jobId===job.id);
      return {job,capture,work};
    }
    const normal = await generate('生成');
    assert(normal.capture.prompt.includes(manual));
    assert.equal(normal.capture.prompt.split(short).length,2);
    assert.deepEqual(normal.capture.images,[{key:sha(bytes(images[0])),role:'source'}]);
    assert.equal(normal.capture.ratio,'3:4');
    assert.deepEqual(active({inputs:normal.work.snapshot.inputs}),active(adopted));
    assert.deepEqual(normal.work.actualReferenceIds,[source.id]);

    const resultName = (await state()).assets.find(asset=>asset.id===normal.work.assetId).name;
    await button(page,'查看作品：'+resultName).click();
    await button(page,'修改这张').click();
    const settings = await savedConfig();
    await button(page,'选择局部视觉特效').click();
    const local = page.getByRole('region',{name:'局部视觉特效配置',exact:true});
    const use = button(local,'用于这次局部修改');
    assert.equal(await preview(local),'');
    await pick('VFX22',local);
    assert(await use.isDisabled());
    await input(local,'已有对象或获准部位').fill('前作北窗内侧的原玻璃');
    await use.click();
    await button(page,'移除局部视觉特效').click();
    assert.equal(await input(page,'局部特效正文').count(),0);
    await button(page,'生成局部修改版本').click();
    await page.getByText('请写下本次想修改的内容，或添加带用途的修改参考图',{exact:true}).waitFor();
    assert.equal((await state()).jobs.length,1);
    await button(page,'选择局部视觉特效').click();
    await pick('VFX23',local);
    await input(local,'已有对象或获准部位').fill('前作北窗内侧的原玻璃');
    const editText=await preview(local);
    await use.click();
    const edited=await generate('生成局部修改版本');
    assert(edited.capture.prompt.includes(editText));
    assert.doesNotMatch(edited.capture.prompt,/空间雾|合成手写配方|一次轻微横向偏移/);
    assert.deepEqual(edited.capture.images,[{key:outputHash,role:'source'}]);
    assert.deepEqual(edited.work.actualReferenceIds,[normal.work.assetId]);
    assert.deepEqual((await state()).draft.inputs.parameters,adopted.inputs.parameters);
    assert.deepEqual(await savedConfig(),settings);
    receipt.cases.push('Actual native request for workbench generation and local edit, no example or unchecked input attachments');

    await button(page,'关闭').click();
    await button(page,'移除视觉特效').click();
    await waitFor(async()=>!active((await state()).draft));
    const plain = await generate('生成');
    assert.doesNotMatch(plain.capture.prompt,/视觉特效|W01|空间雾|原玻璃/);
    assert.deepEqual(plain.job.snapshot.inputs.parameters,other);
    assert.deepEqual(active({inputs:(await state()).creations.find(row=>row.id===normal.work.id).snapshot.inputs}),active(adopted));

    const archived = await rpc('backup.export',{scope:{type:'all'}});
    const incoming = await rpc('backup.uploadBegin',{size:archived.total});
    try {
      for (let offset=0; offset<archived.total;) {
        const chunk = await rpc('backup.downloadChunk',{token:archived.token,offset});
        await rpc('backup.uploadChunk',{token:incoming.token,offset,data:chunk.data});
        offset = chunk.nextOffset;
      }
      assert.equal((await rpc('backup.inspect',{token:incoming.token})).jobs,3);
      await rpc('backup.import',{token:incoming.token,policy:'copy'});
      const copy = (await state()).creations.find(row=>row.id!==normal.work.id&&active({inputs:row.snapshot.inputs}));
      assert(copy);
      assert.deepEqual(active({inputs:copy.snapshot.inputs}),active(adopted));
      assert.notEqual(copy.actualReferenceIds[0],source.id);
      assert((await savedConfig()).config.library.presets.some(item=>item.name==='窗口薄雾试拍'));
      const copyConfig = (await rpc('parameters.list')).find(row=>row.config.library?.source_library_id===effectId);
      assert(copyConfig);
      await launch.click();
      await field(modal,'参数库').selectOption(copyConfig.id);
      await pick('VFX18');
      assert(await apply.isDisabled());
      assert.equal(await preview(),'');
    } finally {
      await rpc('backup.release',{token:archived.token});
      await rpc('backup.release',{token:incoming.token});
    }
    await button(modal,'关闭').click();
    const scene = draft=>draft.inputs?.parameters?.find(block=>block.id==='scene_styling');
    async function adoptScene(preset) {
      await button(page,'场景布景与道具').click();
      await pick(preset);
      await apply.click();
      await modal.waitFor({state:'hidden'});
    }
    async function adoptBinding(effect,anchor,scope,compact) {
      await launch.click();
      await pick(effect);
      await field(modal,'特效目标方式').selectOption('scene');
      await field(modal,'已采用场景物件').selectOption(anchor);
      await input(modal,'物件内作用范围').fill(scope);
      await button(modal,compact?'精简':'完整').click();
      const text = await preview();
      assert.match(text,/已绑定物件入镜且可见/);
      await apply.click();
      await modal.waitFor({state:'hidden'});
      return text;
    }
    await adoptScene('SCP_PINK');
    const windowText = await adoptBinding('VFX01','W01','窗框内侧下半部',false);
    const windowDraft = (await state()).draft;
    const windowBinding = active(windowDraft).effectSceneBinding;
    assert.equal(windowBinding.instanceId,scene(windowDraft).scene.hostInstances.find(host=>host.anchorId==='W01').instanceId);
    assert(!active(windowDraft).lookChoice.custom_values.target);
    const windowWork = await generate('生成');
    assert(windowWork.capture.prompt.includes(windowText));
    assert.match(windowWork.capture.prompt,/窗框内侧下半部[\s\S]*脸、手/);
    assert.deepEqual(windowWork.capture.images,[{key:sha(bytes(images[0])),role:'source'}]);
    assert.deepEqual(windowWork.work.snapshot.inputs.parameters.find(block=>block.id===effectId).effectSceneBinding,windowBinding);

    const shot = (id,camera,omitAdoptedEffect) => ({id,purpose:'合成验证',camera,performance:'原坐姿',focus:'脸',
      continuity:'同一画幅',omit:[],exceptions:{},...(omitAdoptedEffect?{omitAdoptedEffect:true}:{})});
    const pipelineRequest={kind:'generate',provider:'codex',mode:'reference',batch:'variants',count:1,sourceId:source.id,prompt:manual,inputs:windowDraft.inputs};
    const piped=await rpc('job.prepare',{request:pipelineRequest,outputs:['white'],generateAfter:true});
    const prepared=await Promise.all(piped.map(job=>waitJob(job.id)));
    assert.equal(prepared.length,2);
    assert.doesNotMatch(prepared.find(row=>row.job.kind==='white').capture.prompt,/窗框内侧下半部|已绑定物件/);
    assert.match(prepared.find(row=>row.job.kind==='generate').capture.prompt,/窗框内侧下半部/);

    const planning = {schema:1,id:'visual-binding-plan',revision:1,
      brief:{name:'两镜效果对照',theme:'原粉房与人物',facts:{effect:{text:'共享薄雾',locked:false}},ratioLocked:false},
      shots:[shot('visible','窗区入镜',false),shot('omitted','不显示窗区特效',true)]};
    const request = {kind:'generate',provider:'codex',mode:'reference',batch:'series',sourceId:source.id,prompt:manual,
      storyboard:planning,inputs:windowDraft.inputs};
    const visible = await rpc('storyboard.preview',{request});
    assert(visible[0].full.includes(windowText));
    assert.doesNotMatch(visible[1].full,/窗框内侧下半部|已绑定物件/);
    await adoptScene('SCP_FITTING');
    const invalid = (await state()).draft;
    const count = (await state()).jobs.length;
    assert.equal(scene(invalid).scene.hostInstances.some(host=>host.anchorId==='W01'),false);
    assert(await button(page,'生成').isDisabled());
    await assert.rejects(()=>rpc('job.create',{request:{...request,inputs:invalid.inputs}}),/第 1 镜.*重新选择物件/);
    const invalidPipeline={...pipelineRequest,inputs:invalid.inputs};
    await assert.rejects(()=>rpc('job.prepare',{request:invalidPipeline,outputs:['white'],generateAfter:true}),/重新选择物件/);
    assert.equal((await state()).jobs.length,count);
    const pure=await rpc('job.prepare',{request:invalidPipeline,outputs:['white'],generateAfter:false});
    assert.equal(pure.length,1);
    assert.doesNotMatch((await waitJob(pure[0].id)).capture.prompt,/窗框内侧下半部|已绑定物件/);
    const omittedShot = await rpc('storyboard.preview',{request:{...request,inputs:invalid.inputs,storyboardShotIds:['omitted']}});
    assert.equal(omittedShot[0].shotId,'omitted');
    assert.doesNotMatch(omittedShot[0].full,/窗框内侧下半部|已绑定物件/);
    const omittedWork = await generate(()=>rpc('job.create',{request:{...request,inputs:invalid.inputs,storyboardShotIds:['omitted']}}));
    assert.equal(omittedWork.job.snapshot.storyboard.shot.id,'omitted');
    assert.doesNotMatch(omittedWork.capture.prompt,/窗框内侧下半部|已绑定物件/);

    const mirrorText = await adoptBinding('VFX25','M01','穿衣镜内右下角',true);
    const mirror = await generate('生成');
    assert(mirror.capture.prompt.includes(mirrorText));
    assert.match(mirror.capture.prompt,/穿衣镜内右下角[\s\S]*脸手/);
    assert.deepEqual(mirror.capture.images,windowWork.capture.images);
    await button(page,'场景布景与道具').click();
    await button(modal,'移除本次场景布景与道具').click();
    await modal.waitFor({state:'hidden'});
    assert(await button(page,'生成').isDisabled());
    await launch.click();
    await field(modal,'特效目标方式').selectOption('text');
    await input(modal,'已有对象或获准部位').fill('M01 原镜面，作为自由文字');
    await apply.click();
    await modal.waitFor({state:'hidden'});
    const legacyMirror = await generate('生成');
    assert.match(legacyMirror.capture.prompt,/M01 原镜面，作为自由文字/);
    assert.equal(active((await state()).draft).effectSceneBinding,undefined);
    const frozenWindow = (await state()).creations.find(row=>row.id===windowWork.work.id);
    assert.deepEqual(active({inputs:frozenWindow.snapshot.inputs}).effectSceneBinding,windowBinding);
    await button(page,'打开完整资产库').click();
    const assetLibrary=page.getByRole('dialog',{name:'资产库',exact:true});
    await assetLibrary.locator('article[data-asset-id="'+frozenWindow.assetId+'"] button.image-button').click();
    const artwork=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
    await button(artwork,'继续创作').click();
    const continuation=page.getByRole('dialog',{name:'继续创作',exact:true});
    await button(continuation,'从这张作品拍一套').click();
    await continuation.getByRole('button',{name:/剪裁与垂坠/}).click();
    const optIn=continuation.getByRole('checkbox',{name:'沿用原作场景及特效绑定'});
    assert.equal(await optIn.isChecked(),false);
    const continued=continuation.getByRole('region',{name:'有效预览'});
    await button(continuation,'预览本镜').click();
    await continued.waitFor();
    await button(continued,'完整发送正文').click();
    assert.doesNotMatch(await continued.locator('pre').innerText(),/窗框内侧下半部/);
    await optIn.check();
    await button(continuation,'预览本镜').click();
    await continued.waitFor();
    await button(continued,'完整发送正文').click();
    assert.match(await continued.locator('pre').innerText(),/窗框内侧下半部/);
    assert.deepEqual(errors,[]);
    receipt.cases.push('Removal from next request, frozen album record preserved and verified in backup copy');
    receipt.cases.push('Explicit W01/M01 via picker, scene removal, stale preview and queue rejection, per-shot omission, text recovery and explicit continuation');
    receipt.cases.push('One-click local preparation and final delivery, stale binding blocks before enqueuing, pure preparation unaffected');
    const describe = (result,effectText) => ({
      ratio:result.capture.ratio, images:result.capture.images, effectText,
    });
    receipt.requests={
      normal:describe(normal,short),
      edit:describe(edited,editText),
      cleared:describe(plain,''),
      boundWindow:describe(windowWork,windowText),
      boundMirror:describe(mirror,mirrorText),
      unboundMirror:describe(legacyMirror,active((await state()).draft).text),
    };
    if (out) await fs.writeFile(path.join(out,'capture.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log(JSON.stringify(receipt,null,2));
  } finally {
    await context?.close();
    if (path.dirname(lease)!==parent || !path.basename(lease).startsWith('yingzuo-vfx-')) throw Error('Unexpected fixture directory');
    await fs.rm(lease,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
