// Isolated Chromium. Only the temporary extension copy has a synthetic Native Messaging peer.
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
async function verify() {
 const root=path.resolve(__dirname,'..');
 const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-artstyle-'));
 const extension=path.join(temporary,'extension');
 const evidence={browser:'',realNetwork:false,cases:[]};
 let browser;
 try {
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
  manifest.host_permissions=[];
  manifest.content_scripts=[];
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  const worker=path.join(extension,manifest.background.service_worker);
  await fs.writeFile(worker,'('+installCapture.toString()+')();\n'+await fs.readFile(worker,'utf8'));
  browser=await chromium.launchPersistentContext(path.join(temporary,'profile'),{
   headless:true,executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:980},
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
    '--load-extension='+extension,'--disable-extensions-except='+extension],
  });
  await browser.route(/^https?:/,route=>route.abort());
  evidence.browser=browser.browser().version();
  const page=await browser.newPage();
  const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const rpc=(op,args={})=>page.evaluate(async input=>{
   const result=await chrome.runtime.sendMessage({portraitStudio:1,...input});
   if(!result.ok)throw Error(result.error);
   return result.data;
  },{op,...args});
  const state=()=>rpc('state');
  const get=key=>page.evaluate(async key=>(await chrome.storage.local.get(key))[key],key);
  async function wait(read) {
   for(let attempt=0;attempt<180;attempt++){
    const result=await read();
    if(result)return result;
    await new Promise(resolve=>setTimeout(resolve,80));
   }
   throw Error('未收到预期的本地操作或任务回执');
  }
  async function latestJob(previous) {
   return wait(async()=>{
    const job=(await state()).jobs.find(item=>!previous.has(item.id));
    if(job?.status==='failed')throw Error(job.error);
    if(job?.status==='done')return job;
   });
  }
  const editor=async()=>{
   await button(page,'艺术表现').click();
   return page.getByRole('dialog',{name:'艺术表现',exact:true});
  };
  const [original,head,generated,editReference]=await page.evaluate(()=>['#345667','#c3a884','#e89d65','#243d21'].map(color=>{
   const canvas=document.createElement('canvas');canvas.width=48;canvas.height=36;
   const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,48,36);
   return canvas.toDataURL();
  }));
  const [source,face,reference]=await Promise.all([original,head,editReference].map((dataUrl,index)=>
   rpc('asset.add',{dataUrl,name:['合成场景','合成人物','未选艺术参考'][index],setDraft:false})));
  const bytes=Buffer.from(generated.split(',')[1],'base64');
  await page.evaluate(output=>chrome.storage.local.set({release:true,output}),{data:bytes.toString('base64'),
   meta:{key:sha(bytes),size:bytes.length,mime:'image/png'}});
  const card=await rpc('card.save',{card:{name:'合成人物',description:'本标记仅属于人物卡',sourceIds:[face.id],
   mainSourceId:face.id,referenceAssetIds:[face.id]}});
  await rpc('prefs.save',{prefs:{quick:{characterId:card.id,ratio:'3:4',provider:'codex',mode:'reference',count:1,batch:'variants'}}});
  await rpc('draft.save',{sourceId:source.id,prompt:'合成摄影棚拍，背景保持青灰',inputs:{
   source:true,identity:true,recipe:true,white:false,decompose:false}});
  await page.reload();
  let panel=await editor();
  await panel.getByLabel('印版痕迹').selectOption('fineDots');
  await panel.getByLabel('正文长度').selectOption('compact');
  if(process.argv[3])await page.screenshot({path:process.argv[3],animations:'disabled'});
  assert.equal((await state()).jobs.length,0);
  await button(panel,'采用艺术表现').click();
  await panel.waitFor({state:'hidden'});
  let adopted=(await state()).draft.inputs.parameters.find(block=>block.id==='art_style');
  assert.match(adopted.text,/细小规则网点/);
  await page.reload();
  panel=await editor();
  assert.equal(await panel.getByLabel('印版痕迹').inputValue(),'fineDots');
  await button(panel,'关闭').click();
  await button(page,'生成').click();
  const first=await latestJob(new Set());
  let capture=await get('capture:'+first.nativeId);
  assert.match(capture.prompt,/平整丝印墨层.*细小规则网点/);
  assert.match(capture.prompt,/背景保持青灰/);
  assert.deepEqual(capture.images.map(item=>item.role),['source','identity']);
  let album=(await state()).creations.find(item=>item.jobId===first.id);
  assert.deepEqual(album.actualReferenceIds,[source.id,face.id]);
  assert.ok(!album.actualReferenceIds.includes(reference.id));
  assert.deepEqual(album.snapshot.inputs.parameters.find(block=>block.id==='art_style'),adopted);
  evidence.cases.push({case:'工作台背景丝印采用、重载、Native 捕获与相册回收',attachmentRoles:['source','identity'],
   unselectedReferenceExcluded:true,artMode:adopted.artStyle.choice.mode,textDigest:sha(capture.prompt)});

  panel=await editor();
  await panel.getByRole('button',{name:/局部透明水彩/}).click();
  await panel.getByLabel('应用模式').selectOption('overlay');
  await panel.getByLabel('辅助技法一',{exact:true}).selectOption('nouveau');
  await panel.getByLabel('辅助技法一作用范围').selectOption({label:'图面独立装饰层'});
  await button(panel,'采用艺术表现').click();
  await panel.waitFor({state:'hidden'});
  await button(page,'生成').click();
  const overlay=await latestJob(new Set([first.id]));
  capture=await get('capture:'+overlay.nativeId);
  assert.match(capture.prompt,/背景表面.*透明水彩叠洗/);
  assert.match(capture.prompt,/图面独立装饰层.*植物卷线/);
  evidence.cases.push({case:'艺术技法叠加，背景水彩和图面装饰独立落区',
   attachmentCount:capture.images.length,textDigest:sha(capture.prompt)});

  panel=await editor();
  await panel.getByLabel('辅助技法一',{exact:true}).selectOption('');
  await panel.getByRole('button',{name:/薄层罩染转译/}).click();
  await panel.getByLabel('应用模式').selectOption('full');
  await button(panel,'采用艺术表现').click();
  await panel.waitFor({state:'hidden'});
  await button(page,'生成').click();
  let consent=page.getByRole('dialog',{name:'确认本次艺术转译',exact:true});
  await consent.getByText('整幅图面',{exact:true}).waitFor();
  assert.equal((await state()).jobs.length,2);
  await button(consent,'返回').click();
  assert.equal((await state()).jobs.length,2);
  await button(page,'生成').click();
  consent=page.getByRole('dialog',{name:'确认本次艺术转译',exact:true});
  await button(consent,'确认转译并继续').click();
  const second=await latestJob(new Set([first.id,overlay.id]));
  capture=await get('capture:'+second.nativeId);
  assert.match(capture.prompt,/整幅图面.*薄层罩染/);
  evidence.cases.push({case:'完整艺术转译取消不排队、确认后才送出',attachmentCount:capture.images.length,
   textDigest:sha(capture.prompt)});

  // Use the real album action and current result as the edit source.
  await rpc('draft.save',{...(await state()).draft,inputs:{...(await state()).draft.inputs,parameters:[]}});
  await page.reload();
  await page.getByRole('button',{name:/^查看作品：/}).first().click();
  const artwork=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
  await artwork.getByText('艺术表现记录 · 完整艺术转译',{exact:true}).waitFor();
  await button(page,'修改这张').click();
  await button(page,'选择艺术表现').click();
  await page.getByRole('button',{name:/东方工笔分染/}).click();
  await page.getByLabel('应用模式').selectOption('local');
  await page.getByLabel('底图上已有的非人物区域').fill('右边原有墙面');
  await button(page,'绑定已确认区域').click();
  await button(page,'采用艺术表现').click();
  await page.getByRole('checkbox',{name:/确认本次转译/}).check();
  const before=new Set((await state()).jobs.map(item=>item.id));
  await button(page,'生成局部修改版本').click();
  const third=await latestJob(before);
  capture=await get('capture:'+third.nativeId);
  album=(await state()).creations.find(item=>item.jobId===third.id);
  assert.equal(third.snapshot.operation,'edit');
  assert.equal(capture.images.length,1);
  assert.deepEqual(album.actualReferenceIds,[third.snapshot.sourceId]);
  assert.match(capture.prompt,/唯一编辑底图/);
  assert.match(capture.prompt,/右边原有墙面.*工笔/);
  assert.doesNotMatch(capture.prompt,/本标记仅属于人物卡|合成摄影棚拍/);
  evidence.cases.push({case:'作品局部工笔转译，唯一底图、无历史配方或旧人物卡',attachmentCount:1,textDigest:sha(capture.prompt)});
  if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(evidence,null,2)+'\n','utf8');
  console.log(JSON.stringify(evidence,null,2));
 } finally {
  await browser?.close();
 }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
