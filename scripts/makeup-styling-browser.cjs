// Run after npm run build. Uses an isolated Chromium profile and a synthetic Native Messaging peer.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

function installCapture(){
 chrome.runtime.connectNative=()=>{
  let reply;
  async function receive(m){
   const local=chrome.storage.local;
   if(m.op==='status')return {connected:true};
   if(m.op==='upload')return {complete:true,received:m.total};
   if(m.op==='submit'){
    await local.set({['capture:'+m.jobId]:m});
    return {state:'running'};
   }
   const {output}=await local.get('output');
   if(m.op==='query')return {state:'done',outputs:[output.meta]};
   if(m.op==='download')return {data:output.data,total:output.meta.size,nextOffset:output.meta.size};
   throw Error('unexpected test operation '+m.op);
  }
  return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>{receive(m).then(data=>reply({id:m.id,ok:true,data}),e=>reply({id:m.id,ok:false,error:e.message}));}};
 };
}

async function run(){
 const root=path.resolve(__dirname,'..'),tmp=path.resolve(os.tmpdir());
 const temp=await fs.mkdtemp(path.join(tmp,'yingzuo-makeup-test-')),dir=path.join(temp,'extension');
 let context,page;
 const button=(name)=>page.getByRole('button',{name,exact:true});
 const select=(label,value)=>page.getByRole('combobox',{name:label,exact:true}).selectOption(value);
 const preview=()=>page.getByRole('textbox',{name:'参数提示词预览',exact:true}).inputValue();
 const rpc=(op,args={})=>page.evaluate(async m=>{
  const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});
  if(!r.ok)throw Error(r.error);
  return r.data;
 },{op,...args});
 const state=()=>rpc('state');
 async function wait(fn){
  for(let i=0;i<100;i++){
   const value=await fn();
   if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('timed out waiting for saved browser state');
 }
 async function generate(name){
  const known=new Set((await state()).jobs.map(j=>j.id));
  await button(name).click();
  const job=await wait(async()=>{
   const job=(await state()).jobs.find(j=>!known.has(j.id));
   if(job?.status==='failed')throw Error(job.error);
   return job?.status==='done'&&job;
  });
  const captured=await page.evaluate(async id=>(await chrome.storage.local.get(id))[id],'capture:'+job.nativeId);
  assert.ok(captured);
  return {job,captured};
 }
 try{
  await fs.cp(path.join(root,'dist/extension'),dir,{recursive:true});
  const file=path.join(dir,'manifest.json'),manifest=JSON.parse(await fs.readFile(file));
  manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
  manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(file,JSON.stringify(manifest));
  const worker=path.join(dir,manifest.background.service_worker);
  await fs.writeFile(worker,'('+installCapture.toString()+')();\n'+await fs.readFile(worker,'utf8'));
  context=await chromium.launchPersistentContext(path.join(temp,'profile'),{headless:true,
   executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:960},
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
    '--load-extension='+dir,'--disable-extensions-except='+dir]});
  await context.route(/^https?:/,route=>route.abort());
  page=await context.newPage();
  const extensionId=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
  await button('妆造方案').waitFor();
  const images=await page.evaluate(()=>['#148','#f70'].map(color=>{
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
   const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,32,24);
   return canvas.toDataURL();
  }));
  const source=await rpc('asset.add',{dataUrl:images[0],name:'合成样片',setDraft:false});
  const bytes=Buffer.from(images[1].split(',')[1],'base64');
  const output={data:bytes.toString('base64'),meta:{key:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,mime:'image/png'}};
  await page.evaluate(output=>chrome.storage.local.set({output}),output);
  await rpc('prefs.save',{prefs:{quick:{characterId:'',provider:'codex',mode:'reference',count:1,batch:'variants'}}});
  const skin={id:'skin_surface',name:'现用肤质',text:'底妆质感：自然缎面。\n原有自然肤色与毛孔。'};
  const lighting={id:'lighting',name:'现用光影',text:'一盏既定柔光。'};
  const blocks=[skin,lighting];
  const prompt='合成工作台留存正文。';
  await rpc('draft.save',{sourceId:source.id,prompt,inputs:{source:true,identity:false,recipe:true,white:false,decompose:false,parameters:blocks}});
  await page.reload();
  await button('妆造方案').click();
  assert.equal(await preview(),'');
  await page.getByText('本次底妆质感 · 自然缎面。',{exact:true}).waitFor();
  await select('快捷组合预设','MS_PASTEL');
  assert.match(await preview(),/发色：.*雾紫/);
  await button('锁定发色').click();
  await select('快捷组合预设','MS_VAMP');
  assert.equal(await page.getByRole('combobox',{name:'发色',exact:true}).inputValue(),'HA_COLOR_LILAC');
  await select('发型轮廓','HA_FORM_BRAID');
  await select('预设载入范围','makeup');
  await select('快捷组合预设','MS_RED');
  assert.equal(await page.getByRole('combobox',{name:'发型轮廓',exact:true}).inputValue(),'HA_FORM_BRAID');
  const beforeLip=await preview();
  await select('唇色','MU_LIPS_WINE');
  assert.deepEqual((await preview()).split('\n').filter(line=>!line.startsWith('唇色：')),
   beforeLip.split('\n').filter(line=>!line.startsWith('唇色：')));
  await select('眼影','');
  assert.doesNotMatch(await preview(),/眼影：/);
  await select('分缝与刘海','@original');
  await button('精简').click();
  const expected=await preview();
  assert.doesNotMatch(expected,/眼影：/);
  assert.match(expected,/分缝与刘海：沿用原设定/);
  assert.deepEqual((await state()).draft.inputs.parameters,blocks);
  assert.equal((await state()).jobs.length,0);
  await button('保存组合').click();
  await page.getByRole('textbox',{name:'组合名称',exact:true}).fill('妆造离线组合');
  await button('保存到收藏').click();
  const config=await wait(async()=>{
   const row=(await rpc('parameters.list')).find(row=>row.id==='makeup_styling');
   return row?.config.library.presets.some(p=>p.name==='妆造离线组合')&&row.config;
  });
  assert.ok(config.favorites.includes(config.preset));
  await button('应用到本次生图').click();
  const draft=await wait(async()=>{
   const draft=(await state()).draft;
   return draft.inputs.parameters?.some(b=>b.id==='makeup_styling')&&draft;
  });
  const makeup=draft.inputs.parameters.at(-1);
  assert.deepEqual(draft.inputs.parameters,[...blocks,makeup]);
  assert.equal(draft.prompt,prompt);
  assert.equal(draft.inputs.source,true);
  assert.equal(makeup.text,expected);
  assert.ok(makeup.optionIds.includes('HA_COLOR_LILAC'));
  assert.ok(makeup.optionIds.includes('MU_LIPS_WINE'));
  assert.equal(makeup.optionIds.some(id=>id.startsWith('MU_SHADOW_')),false);
  await page.reload();
  await button('妆造方案').click();
  assert.equal(await preview(),expected);
  assert.equal(await button('锁定发色').getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('combobox',{name:'快捷组合预设',exact:true}).inputValue(),config.preset);
  await button('关闭').click();

  const normal=await generate('生成');
  assert.equal(normal.captured.prompt.split(expected).length,2);
  assert.ok(normal.captured.prompt.includes(skin.text));
  assert.ok(normal.captured.prompt.includes(lighting.text));
  assert.ok(normal.captured.prompt.includes(prompt));
  assert.doesNotMatch(normal.captured.prompt,/眼影：/);
  const withWork=await state();
  const creation=withWork.creations.find(c=>c.jobId===normal.job.id);
  assert.deepEqual(creation.actualReferenceIds,[source.id]);
  assert.deepEqual(creation.snapshot.inputs.parameters,[...blocks,makeup]);
  assert.ok(creation.effectivePrompt.includes(expected));
  const result=withWork.assets.find(asset=>asset.id===creation.assetId);
  await button('查看作品：'+result.name).click();
  await button('修改这张').click();
  await button('选择局部妆造').click();
  assert.equal(await preview(),'');
  await select('唇色','MU_LIPS_RED');
  const localText=await preview();
  await button('用于这次局部修改').click();
  const modified=await generate('生成局部修改版本');
  const edited=(await state()).creations.find(c=>c.jobId===modified.job.id);
  assert.deepEqual(edited.actualReferenceIds,[creation.assetId]);
  assert.ok(edited.snapshot.modifications.includes(localText));
  assert.ok(modified.captured.prompt.includes(localText));
  assert.match(modified.captured.prompt,/修改范围之外保持底图不变.*保留人物五官/);
  assert.doesNotMatch(modified.captured.prompt,/雾紫|眼线：|既定柔光|合成工作台留存正文/);
  const configAfter=(await rpc('parameters.list')).find(row=>row.id==='makeup_styling').config;
  assert.deepEqual(configAfter,config);
  await button('关闭').click();
  await button('移除妆造方案').click();
  await wait(async()=>!(await state()).draft.inputs.parameters.some(b=>b.id==='makeup_styling'));
  const plain=await generate('生成');
  assert.doesNotMatch(plain.captured.prompt,/妆造方案|暗酒红|雾紫/);
  assert.deepEqual(plain.job.snapshot.inputs.parameters,blocks);

  await page.setViewportSize({width:500,height:900});
  await button('妆造方案').click();
  await button('正文预览').click();
  assert.equal(await page.locator(':focus').textContent(),'提示词预览');
  if(process.env.MAKEUP_NARROW_SCREENSHOT)await page.screenshot({path:process.env.MAKEUP_NARROW_SCREENSHOT});
  await page.setViewportSize({width:1440,height:960});
  await select('快捷组合预设','MS_VAMP');
  await page.getByText('M·A·C · 莓红与酒红妆面',{exact:true}).waitFor();
  if(process.env.MAKEUP_SCREENSHOT)await page.screenshot({path:process.env.MAKEUP_SCREENSHOT});

  console.log(JSON.stringify({browser:context.browser().version(),passed:[
   'preset scope, lock, switch, clear, original, compact, custom save and reopen',
   'adopted block preserved other inputs, delivered exactly once, and returned with the creation',
   'local lip edit directly used only the current image, with no global write',
   'removal restored the ordinary generation flow',
   'narrow navigation focused the prompt and the selected recipe showed its research source'
  ]},null,2));
 }finally{
  await context?.close();
  if(path.dirname(path.resolve(temp))!==tmp||!path.basename(temp).startsWith('yingzuo-makeup-test-'))throw Error('Invalid test profile path');
  await fs.rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
 }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
