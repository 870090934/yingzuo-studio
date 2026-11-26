// Chromium runs the built UI and service worker. Only the Native Messaging peer is a fixture.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

function installCapture(){
 chrome.runtime.connectNative=()=>{
  let respond;
  async function receive(message){
   const local=chrome.storage.local;
   if(message.op==='status')return {connected:true};
   if(message.op==='upload')return {complete:true,received:message.total};
   if(message.op==='submit'){
    const key='submit:'+message.jobId;
    const previous=(await local.get(key))[key];
    await local.set({[key]:{...message,count:(previous?.count??0)+1}});
    return {state:'running'};
   }
   if(message.op==='cancel'){
    await local.set({['cancel:'+message.jobId]:true});
    return {state:'cancelled'};
   }
   if(message.op==='query'){
    const reply=await local.get(['cancel:'+message.jobId,'reply:'+message.jobId]);
    if(reply['cancel:'+message.jobId])return {state:'cancelled'};
    const text=reply['reply:'+message.jobId];
    return text?{state:'done',text}:{state:'running',stage:'本地捕获已收到反推请求'};
   }
   throw Error('unexpected fixture operation '+message.op);
  }
  return {
   onMessage:{addListener:fn=>respond=fn},
   onDisconnect:{addListener:()=>{}},
   postMessage:message=>{receive(message).then(data=>respond({id:message.id,ok:true,data}),
    error=>respond({id:message.id,ok:false,error:error.message}));},
  };
 };
}

const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const dialog=(page,name)=>page.getByRole('dialog',{name,exact:true});
async function poll(get){
 for(let i=0;i<250;i++){
  const result=await get();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,80));
 }
 throw Error('未收到预期的本地任务状态');
}

async function verify(){
 const root=path.resolve(__dirname,'..');
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe-reverse-'));
 const extension=path.join(temp,'extension');
 const output=process.argv[2];
 const result=JSON.parse(await fs.readFile(path.join(root,'tests/fixtures/professional-reverse-response.json'),'utf8'));
 result.observations.push({id:'o7',group:'lighting',target:'人物左侧',
  evidence:'人物左侧有较亮的受光面',interpretation:'左前侧光候选',certainty:'inferred',
  candidate:{libraryId:'lighting',variableId:'LA',value:'左前侧光'}});
 let context;
 try{
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  manifest.permissions=manifest.permissions.filter(item=>item!=='nativeMessaging');
  manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  const worker=path.join(extension,manifest.background.service_worker);
  await fs.writeFile(worker,'('+installCapture.toString()+')();\n'+await fs.readFile(worker,'utf8'));
  context=await chromium.launchPersistentContext(path.join(temp,'profile'),{
   headless:true,executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:980},
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
    '--load-extension='+extension,'--disable-extensions-except='+extension],
  });
  await context.route(/^https?:/,route=>route.abort());
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const rpc=(op,fields={})=>page.evaluate(async m=>{
   const reply=await chrome.runtime.sendMessage({portraitStudio:1,...m});
   if(!reply.ok)throw Error(reply.error);
   return reply.data;
  },{op,...fields});
  const state=()=>rpc('state');
  const storage=()=>page.evaluate(()=>chrome.storage.local.get(null));
  const submissions=async()=>Object.values(await storage()).filter(item=>item?.op==='submit');
  const set=data=>page.evaluate(input=>chrome.storage.local.set(input),data);
  const screenshots=async(name)=>{if(output){await fs.mkdir(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});}};
  const mode=page.getByLabel('反推方式',{exact:true});
  await mode.waitFor();
  assert.equal(await mode.inputValue(),'legacy');
  assert.equal(await button(page,'反推主样片…').count(),0);
  const initial=await state();
  const colors=await page.evaluate(()=>['#394a66','#ba8139','#e2a5ab'].map(color=>{
   const canvas=document.createElement('canvas');canvas.width=48;canvas.height=36;
   const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,48,36);
   return canvas.toDataURL();
  }));
  const [source,extra,face]=await Promise.all(colors.map((dataUrl,index)=>rpc('asset.add',{
   dataUrl,name:['合成主样片','合成次样片','合成人物参考'][index],setDraft:false,
  })));
  const card=await rpc('card.save',{card:{name:'合成人物',description:'保留卡片身份',sourceIds:[face.id],
   mainSourceId:face.id,referenceAssetIds:[face.id]}});
  const quick={...initial.prefs.quick,characterId:card.id,reverseProvider:'codex',preserveFrom:{identity:['发型'],reference:[]}};
  await rpc('prefs.save',{prefs:{quick}});
  await rpc('draft.save',{sourceId:source.id,prompt:'原有工作台正文',outputs:['reverse'],
   inputs:{source:true,identity:true,recipe:true,decompose:false,white:false,extraSourceIds:[extra.id]}});
  await page.reload();
  await mode.selectOption('professional');
  assert.deepEqual((await state()).prefs.quick,quick);
  await page.reload();
  await poll(async()=>await mode.inputValue()==='professional');

  const start=dialog(page,'专业参数反推');
  await button(page,'反推主样片…').click();
  await start.getByRole('img',{name:'本次反推的主样片'}).waitFor();
  assert.equal(await start.getByRole('img').count(),1);
  await screenshots('专业反推-单张样片');
  await page.keyboard.press('Escape');
  await start.waitFor({state:'hidden'});
  assert(await button(page,'反推主样片…').evaluate(element=>element===document.activeElement));
  assert.equal((await state()).jobs.length,0);

  async function openRequest(){
   await button(page,'反推主样片…').click();
   await button(start,'开始反推').click();
   const detail=dialog(page,'任务详情');
   await detail.getByText(/^专业参数反推 \/ /).waitFor();
   const job=await poll(async()=>{
    const candidate=(await state()).jobs.find(item=>item.snapshot.reverseMode==='professional'&&item.status==='reversing');
    if(candidate?.nativeReverseId&&(await storage())['submit:'+candidate.nativeReverseId])return candidate;
   });
   return {job,detail};
  }
  let {job,detail}=await openRequest();
  await button(detail,'取消此任务').click();
  await detail.getByText('已取消',{exact:true}).first().waitFor();
  assert.equal((await storage())['cancel:'+job.nativeReverseId],true);
  await button(detail,'关闭').click();

  ({job,detail}=await openRequest());
  const capture=(await storage())['submit:'+job.nativeReverseId];
  assert.equal(capture.count,1);
  assert.equal(capture.kind,'reverse');
  assert.deepEqual(capture.images.map(image=>image.role),['source']);
  assert.match(capture.prompt,/schemaVersion/);
  await set({['reply:'+job.nativeReverseId]:JSON.stringify(result)});
  const panel=detail.getByRole('region',{name:'专业参数反推结果'});
  await panel.getByText('仅描述样片面部轮廓',{exact:true}).waitFor();
  await panel.getByText(/已设置保留项.*发型/).waitFor();
  await panel.getByText('主体从头至上半身，占画面中央',{exact:true}).waitFor();
  assert.equal(await panel.getByRole('checkbox',{checked:true}).count(),0);
  assert.equal(await panel.locator('[data-status="blocked"] input').count(),0);
  assert.equal((await state()).draft.prompt,'原有工作台正文');
  assert.equal((await state()).creations.length,0);
  await panel.getByText(/已设置保留项.*发型/).scrollIntoViewIfNeeded();
  await screenshots('专业反推-证据与保护');

  const shot=panel.getByRole('checkbox',{name:/中近景/});
  await shot.check();
  await panel.getByRole('button',{name:/核对所选差异/}).click();
  const review=dialog(page,'确认采用专业参数');
  await review.getByText('中近景',{exact:true}).waitFor();
  assert.equal((await state()).draft.inputs.parameters?.length??0,0);
  await screenshots('专业反推-逐项确认');
  let before=(await state()).draft;
  await rpc('draft.save',{...before,prompt:'另一个窗口刚保存的正文',expectedDraft:before});
  await button(review,'确认采用').click();
  await review.waitFor({state:'hidden'});
  await panel.getByText(/预览已变化/).waitFor();
  assert.equal((await state()).draft.inputs.parameters?.length??0,0);

  await panel.getByRole('button',{name:/核对所选差异/}).click();
  await button(review,'确认采用').click();
  await panel.getByText('已采用 1 项参数',{exact:true}).waitFor();
  let saved=(await state()).draft;
  assert.equal(saved.prompt,'另一个窗口刚保存的正文');
  assert.deepEqual(saved.inputs.parameters.map(block=>[block.id,block.optionIds]),[['camera_variation',['S10']]]);
  assert.deepEqual(saved.inputs.extraSourceIds,[extra.id]);
  const secondShot=panel.getByRole('checkbox',{name:/浅景深/});
  await secondShot.check();
  await panel.getByRole('button',{name:/核对所选差异/}).click();
  await button(review,'取消').click();
  assert.deepEqual((await state()).draft,saved);
  await button(panel,'打开配置器核对').click();
  await button(dialog(page,'提示词参数配置器'),'关闭').click();
  await panel.getByText('左前侧光候选',{exact:true}).waitFor();
  assert.deepEqual((await state()).draft,saved);

  await button(panel,'载入完整提示词…').click();
  const textReview=dialog(page,'确认载入完整提示词');
  await textReview.getByText(result.prompt,{exact:true}).waitFor();
  assert.deepEqual((await state()).draft,saved);
  await button(textReview,'确认载入').click();
  await panel.getByText('完整提示词已载入当前草稿',{exact:true}).waitFor();
  assert.deepEqual((await state()).draft,{...saved,prompt:result.prompt,promptSourceId:source.id});

  await page.reload();
  await button(page,'查看本图专业反推任务').click();
  await panel.getByText('仅描述样片面部轮廓',{exact:true}).waitFor();
  await page.setViewportSize({width:375,height:800});
  await button(detail,'定位专业反推结果').click();
  assert(await panel.evaluate(element=>document.activeElement===element));
  await panel.getByText('主体从头至上半身，占画面中央',{exact:true}).waitFor();
  assert(await review.count()===0);
  assert(await detail.evaluate(element=>{
   const body=element.querySelector('.modal-body');
   return element.getBoundingClientRect().width<=window.innerWidth&&body.scrollWidth<=body.clientWidth+1;
  }));
  await screenshots('专业反推-375窄窗');
  await button(detail,'关闭').click();
  await page.setViewportSize({width:1440,height:980});
  assert.equal((await submissions()).length,2);

  await button(page,'确认输出').click();
  const legacy=await poll(async()=>{
   const item=(await state()).jobs.find(j=>j.kind==='reverse'&&!j.snapshot.reverseMode);
   if(item?.nativeReverseId&&(await storage())['submit:'+item.nativeReverseId])return item;
  });
  const original=(await storage())['submit:'+legacy.nativeReverseId];
  assert.equal(original.count,1);
  assert.deepEqual(original.images.map(image=>image.role),['source']);
  assert.equal(legacy.snapshot.reverseTemplate.id,quick.reverseTemplateId);
  assert.deepEqual(legacy.snapshot.variables,quick.variables);
  assert.doesNotMatch(original.prompt,/schemaVersion\s*=\s*2/);
  await set({['reply:'+legacy.nativeReverseId]:'原版反推本地回执'});
  await poll(async()=>(await state()).jobs.some(item=>item.id===legacy.id&&item.reversePrompt==='原版反推本地回执'));
  assert.equal((await submissions()).length,3);
  assert.equal((await state()).creations.length,0);
  before=(await state()).draft;
  await rpc('draft.save',{...before,sourceId:extra.id,prompt:'已切换样片',promptSourceId:undefined,expectedDraft:before,
   inputs:{...before.inputs,extraSourceIds:[]}});
  await page.reload();
  const visibleHistory=page.getByRole('button',{name:'任务中心',exact:true});
  if(await visibleHistory.count()===0)await button(page,'展开或收起任务队列').click();
  await visibleHistory.click();
  const center=dialog(page,'任务中心');
  const history=center.locator('article.done').filter({hasText:'专业参数反推'});
  await button(history,'查看详情').click();
  await panel.getByText(/当前主样片已切换/).waitFor();
  assert.equal(await button(panel,'载入完整提示词…').count(),0);
  assert(await panel.getByRole('button',{name:/核对所选差异/}).isDisabled());
  assert.equal(await button(panel,'复制完整提示词').count(),1);
  console.log(JSON.stringify({browser:context.browser().version(),modePersisted:true,oneImageOneSubmit:true,
   cancelledOriginalRequest:true,protectedHairAndFaceObservation:true,explicitFieldAdoption:true,staleRejected:true,
   textRequiresConfirmation:true,historyAndNarrowViewport:true,historyWithDifferentSource:true,legacyCapture:true,remoteNetwork:false},null,2));
 }finally{
  await context?.close();
  assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
  assert(path.basename(temp).startsWith('yingzuo-fe-reverse-'));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
 }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
