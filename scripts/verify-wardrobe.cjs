// Isolated Chromium. Only a temporary extension copy receives the synthetic Native Messaging peer.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const sha=data=>createHash('sha256').update(data).digest('hex');
const button=(within,name)=>within.getByRole('button',{name,exact:true});

function installCapture(){
 chrome.runtime.connectNative=()=>{
  let reply;
  async function receive(m){
   const local=chrome.storage.local;
   if(m.op==='status')return {connected:true};
   if(m.op==='upload')return {complete:true,received:m.total};
   if(m.op==='submit'||m.op==='evolink.submit'){
    await local.set({['capture:'+m.jobId]:m});return {state:'running'};
   }
   if(m.op==='cancel'){await local.set({['cancel:'+m.jobId]:true});return {state:'cancelled'};}
   if(m.op==='query'||m.op==='evolink.query'){
    if((await local.get('cancel:'+m.jobId))['cancel:'+m.jobId])return {state:'cancelled'};
    const {release,output}=await local.get(['release','output']);
    return release?{state:'done',outputs:[output.meta]}:{state:'running',stage:'本地捕获已收到请求'};
   }
   if(m.op==='download'){const {output}=await local.get('output');return {data:output.data,total:output.meta.size,nextOffset:output.meta.size};}
   throw Error('unexpected test operation '+m.op);
  }
  return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>{receive(m).then(data=>reply({id:m.id,ok:true,data}),e=>reply({id:m.id,ok:false,error:e.message}));}};
 };
}
async function run(){
 const root=path.resolve(__dirname,'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-wardrobe-')),dir=path.join(temp,'extension');
 const outputDir=process.argv[2];if(outputDir)await fs.mkdir(outputDir,{recursive:true});
 const evidence={browser:'',cases:[]};let context,page;
 const screenshot=async(locator,name)=>{if(outputDir)await locator.screenshot({path:path.join(outputDir,name+'.png'),animations:'disabled'});};
 async function launch(profile='profile'){
  context=await chromium.launchPersistentContext(path.join(temp,profile),{headless:true,executablePath:process.env.CHROMIUM_PATH,
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--load-extension='+dir,'--disable-extensions-except='+dir]});
  await context.route(/^https?:/,route=>route.abort());
  page=await context.newPage();await page.goto('chrome-extension://'+(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim()+'/index.html?standalone=1');
  await page.getByRole('button',{name:'服装与配饰',exact:true}).waitFor();
  evidence.browser=context.browser().version();
 }
 const rpc=(op,args={})=>page.evaluate(async m=>{const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});if(!r.ok)throw Error(r.error);return r.data;},{op,...args});
 const set=data=>page.evaluate(data=>chrome.storage.local.set(data),data);
 const get=k=>page.evaluate(async k=>(await chrome.storage.local.get(k))[k],k);
 async function wait(fn){for(let i=0;i<150;i++){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,80));}throw Error('timed out waiting for local job');}
 const state=()=>rpc('state');
 try{
  await fs.cp(path.join(root,'dist/extension'),dir,{recursive:true});
  const mf=path.join(dir,'manifest.json'),manifest=JSON.parse(await fs.readFile(mf));manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(mf,JSON.stringify(manifest));const bg=path.join(dir,manifest.background.service_worker);
  const background=await fs.readFile(bg,'utf8');
  evidence.extensionVersion=manifest.version;
  evidence.backgroundSha256=sha(background);
  await fs.writeFile(bg,'('+installCapture.toString()+')();\n'+background);
  await launch();
  const [sample,identity,decompose,white,result]=await page.evaluate(()=>['#148','#d50','#578','#eee','#f70'].map(color=>{
   const canvas=document.createElement('canvas');
   canvas.width=32;canvas.height=24;
   const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,32,24);
   return canvas.toDataURL();
  }));
  const [source,face,outfit,unused]=await Promise.all([sample,identity,decompose,white].map((dataUrl,i)=>rpc('asset.add',{
   dataUrl,name:['合成样片','合成脸参考','合成拆解','未勾选白模'][i],setDraft:false,
  })));
  const png=Buffer.from(result.split(',')[1],'base64');
  await set({release:true,output:{data:png.toString('base64'),meta:{key:sha(png),size:png.length,mime:'image/png'}}});
  const card=await rpc('card.save',{card:{name:'合成角色',description:'',sourceIds:[face.id],mainSourceId:face.id,referenceAssetIds:[face.id]}});
  await rpc('prefs.save',{prefs:{quick:{characterId:card.id,ratio:'3:4',provider:'codex',mode:'reference',count:1,batch:'variants'}}});
  const preserve={id:'image_quality',name:'画质',text:'保留细微颗粒'};
  const scene='一位成年人站在旧书店，保留画面配方原文。';
  await rpc('draft.save',{sourceId:source.id,prompt:scene});
  const initial=await rpc('draft.save',{sourceId:source.id,prompt:scene,inputs:{
   source:false,identity:true,recipe:true,white:false,whiteId:unused.id,decompose:true,decomposeId:outfit.id,parameters:[preserve],
  }});
  assert(initial.saved);
  await page.reload();
  const panel=page.getByRole('dialog',{name:'提示词参数配置器'});
  const select=(label,id)=>panel.getByRole('combobox',{name:label,exact:true}).selectOption(id);
  const preview=()=>panel.getByRole('textbox',{name:'参数提示词预览'}).inputValue();
  const current=async()=> (await state()).draft.inputs.parameters.find(b=>b.id==='wardrobe_styling');
  const open=async()=>{await button(page,'服装与配饰').click();await panel.waitFor();};
  const apply=async()=>{await button(panel,'应用到本次生图').click();await panel.waitFor({state:'hidden'});};
  await open();
  assert.equal(await preview(),'');
  await select('快捷组合预设','WA_P_SATIN');
  assert.match(await preview(),/方领.*自然腰/);
  assert.match(await preview(),/双层白珍珠项链/);
  const wardrobePreview=await preview();
  await select('参数库','makeup_styling');
  assert.equal(await preview(),'');
  await select('快捷组合预设','MS_RED');
  const makeupPreview=await preview();
  assert.match(makeupPreview,/唇色：/);
  await select('参数库','wardrobe_styling');
  assert.equal(await preview(),wardrobePreview);
  const lock=button(panel,'锁定连体衣装固有色');
  await lock.click();
  await select('快捷组合预设','WA_P_BIAS');
  assert.match(await preview(),/墨绿色/);
  assert.doesNotMatch(await preview(),/深酒红/);
  await select('快捷组合预设','WA_P_SATIN');
  await select('外搭款式','WA_OUTER_SHAWL');
  await select('外搭面料','WA_OUTER_FABRIC_PILE');
  await select('外搭固有色','WA_OUTER_COLOR_WHITE');
  assert.match(await preview(),/长绒束/);
  assert.match(await preview(),/连体衣装固有色：.*墨绿色/);
  assert.match(await preview(),/外搭固有色：.*中性白/);
  await screenshot(panel,'wardrobe-workbench');
  await button(panel,'精简').click();
  const short=await preview();
  assert.match(short,/长毛仿皮草/);
  assert.equal(await current(),undefined);
  assert.equal((await state()).jobs.length,0);
  await button(panel,'保存组合').click();
  await panel.getByRole('textbox',{name:'组合名称'}).fill('离线验证 · 白披肩与绿裙');
  await button(panel,'保存到收藏').click();
  await panel.getByRole('button',{name:/离线验证 · 白披肩与绿裙/}).first().waitFor();
  assert.equal(await current(),undefined);
  await apply();
  const first=await current();
  assert.equal(first.text,short);
  assert.deepEqual(first.wardrobe.locks,['wa_dress_color']);
  assert.equal((await state()).jobs.length,0);
  await page.reload();
  await open();
  assert.equal(await preview(),short);
  assert.equal(await lock.getAttribute('aria-pressed'),'true');
  await select('外搭款式','WA_OUTER_NONE');
  await select('颈饰','WA_NECK_NONE');
  assert.doesNotMatch(await preview(),/皮草|珍珠|中性白/);
  await button(panel,'恢复本次已应用设定').click();
  assert.equal(await preview(),short);
  await select('外搭款式','WA_OUTER_NONE');
  await select('颈饰','WA_NECK_NONE');
  await apply();
  const active=await current();
  await button(page,'妆造方案').click();
  await panel.waitFor();
  assert.equal(await preview(),makeupPreview);
  await apply();
  const makeup=await wait(async()=> (await state()).draft.inputs.parameters.find(b=>b.id==='makeup_styling'));
  assert.equal(makeup.text,makeupPreview);
  await button(page,'姿态与表演').click();
  await panel.waitFor();
  await select('快捷组合预设','PEP_GAZE_LENS');
  const gazeText=await preview();
  assert.match(gazeText,/视线/);
  await apply();
  const pose=await wait(async()=> (await state()).draft.inputs.parameters.find(b=>b.id==='pose_expression'));
  assert.equal(pose.text,gazeText);
  const now=await state();
  assert.deepEqual(await current(),active);
  assert.equal(now.draft.prompt,scene);
  assert.deepEqual(now.draft.inputs.parameters.find(b=>b.id===preserve.id),preserve);
  await button(page,'生成').click();
  const final=await wait(async()=> (await state()).jobs.find(j=>j.status==='done'));
  const capture=await get('capture:'+final.nativeId);
  assert.equal(capture.prompt.split(active.text).length,2);
  assert.equal(capture.prompt.split(makeup.text).length,2);
  assert.equal(capture.prompt.split(pose.text).length,2);
  assert.match(capture.prompt,/拆解图.*不采用其人物身份/);
  assert.match(capture.prompt,/人物原照.*核心面部特征/);
  assert.doesNotMatch(capture.prompt,/皮草|珍珠|双肩半披肩/);
  const key=data=>sha(Buffer.from(data.split(',')[1],'base64'));
  assert.deepEqual(capture.images,[{key:key(decompose),role:'source'},{key:key(identity),role:'identity'}]);
  const work=(await state()).creations.find(item=>item.jobId===final.id);
  assert.deepEqual(work.actualReferenceIds,[outfit.id,face.id]);
  assert.deepEqual(work.snapshot.inputs.parameters.find(b=>b.id===active.id),active);
  assert.deepEqual(work.snapshot.inputs.parameters.find(b=>b.id===pose.id),pose);
  assert.ok(work.effectivePrompt.endsWith(capture.prompt));

  const name=(await state()).assets.find(asset=>asset.id===work.assetId).name;
  const makeupRecord=async()=> (await rpc('parameters.list')).find(record=>record.id==='makeup_styling');
  const beforeLocalMakeup=await makeupRecord();
  await button(page,'查看作品：'+name).click();
  await button(page,'修改这张').click();
  await button(page,'选择局部妆造').click();
  const localEdit=page.getByRole('region',{name:'局部妆造配置'});
  const localPreview=localEdit.getByRole('textbox',{name:'参数提示词预览'});
  assert.equal(await localPreview.inputValue(),'');
  assert.ok(await localEdit.getByRole('combobox',{name:'参数库',exact:true}).isDisabled());
  await localEdit.getByRole('combobox',{name:'唇色',exact:true}).selectOption('MU_LIPS_WINE');
  const localMakeup=await localPreview.inputValue();
  await button(localEdit,'用于这次局部修改').click();
  await button(page,'生成局部修改版本').click();
  const editedJob=await wait(async()=> (await state()).jobs.find(job=>job.id!==final.id&&job.status==='done'));
  const edited=await get('capture:'+editedJob.nativeId);
  assert.ok(edited.prompt.includes(localMakeup));
  assert.ok(!edited.prompt.includes(gazeText));
  assert.doesNotMatch(edited.prompt,/旧书店|墨绿色|连体衣装款式|工作台/);
  assert.deepEqual(edited.images,[{key:key(result),role:'source'}]);
  assert.deepEqual((await state()).draft.inputs.parameters,now.draft.inputs.parameters);
  assert.deepEqual(await makeupRecord(),beforeLocalMakeup);
  await button(page,'关闭').click();

  await button(page,'移除服装与配饰').click();
  await wait(async()=> !(await current()));
  assert.deepEqual((await state()).draft.inputs.parameters.find(b=>b.id===makeup.id),makeup);
  assert.deepEqual((await state()).creations.find(item=>item.jobId===final.id).snapshot.inputs.parameters.find(b=>b.id===active.id),active);
  await open();
  assert.equal(await preview(),'');
  await select('快捷组合预设',first.wardrobe.preset);

  assert.match(await preview(),/长绒束/);
  await page.setViewportSize({width:820,height:800});
  const nav=panel.getByRole('navigation',{name:'配置器区域导航'});
  for(const [name,heading] of [['参数配置','参数配置'],['正文预览','提示词预览']]){
   await button(nav,name).click();
   assert.equal(await page.evaluate(()=>document.activeElement?.textContent),heading);
  }
  evidence.cases.push('妆造、服装与视线独立采用，在同一生成请求中各出现一次并保留在作品记录',
   '有妆造和服装的作品局部改唇色时仅使用其底图，工作台和全局妆造设置不变',
   '窄窗区域导航能定位参数和正文',
   '长短预览、逐件编辑、锁色换预设、收藏持久化、采用重开、保留手写配方与画质块',
   '真实扩展后台经本地 Native Messaging 捕获最终正文、附件顺序及作品快照，外搭、颈饰和整块均可移除');
  if(outputDir)await fs.writeFile(path.join(outputDir,'wardrobe-receipt.json'),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify(evidence,null,2));
 }finally{
  await context?.close();
  if(path.dirname(temp)!==os.tmpdir()||!path.basename(temp).startsWith('yingzuo-wardrobe-'))throw Error('测试资料路径异常');
  await fs.rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
