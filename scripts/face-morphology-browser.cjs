// After npm run build. Runs the extension in an isolated Chromium profile with a synthetic native peer.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

function installCapture(){
 const jobOutputs=new Map();
 chrome.runtime.connectNative=()=>{
  let reply;
  async function receive(m){
   const local=chrome.storage.local;
   if(m.op==='status')return {connected:true};
   if(m.op==='upload')return {complete:true,received:m.total};
   if(m.op==='submit'){
    if(m.kind==='reverse'){
     jobOutputs.set(m.jobId,null);
     await local.set({['capture:'+m.jobId]:m});
     return {state:'running'};
    }
    const {outputs}=await local.get('outputs');
    const output=outputs[jobOutputs.size];
    if(!output)throw Error('test fixture has no output left');
    jobOutputs.set(m.jobId,output.meta);
    await local.set({['capture:'+m.jobId]:{...m,outputKey:output.meta.key}});
    return {state:'running'};
   }
   if(m.op==='query'&&m.jobId==='legacy-synthetic-attempt'){
    await local.set({'legacy-attempt-checked':true});
    return {state:'failed',error:'旧合成尝试已确认失败'};
   }
   if(m.op==='query')return jobOutputs.get(m.jobId)===null?{state:'done',text:'隔离反推合成配方'}:{state:'done',outputs:[jobOutputs.get(m.jobId)]};
   if(m.op==='download'){
    const {outputs}=await local.get('outputs');
    const output=outputs.find(item=>item.meta.key===m.key);
    return {data:output.data,total:output.meta.size,nextOffset:output.meta.size};
   }
   throw Error('unexpected test operation '+m.op);
  }
  return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>{receive(m).then(data=>reply({id:m.id,ok:true,data}),e=>reply({id:m.id,ok:false,error:e.message}));}};
 };
}

async function run(){
 const root=path.resolve(__dirname,'..'),tmp=path.resolve(os.tmpdir());
 const temp=await fs.mkdtemp(path.join(tmp,'yingzuo-face-test-')),dir=path.join(temp,'extension');
 const captures={};
 let context,page;
 const button=name=>page.getByRole('button',{name,exact:true});
 const select=(label,value)=>page.getByRole('combobox',{name:label,exact:true}).selectOption(value);
 const value=label=>page.getByRole('combobox',{name:label,exact:true}).inputValue();
 const preview=()=>page.getByRole('textbox',{name:'参数提示词预览',exact:true}).inputValue();
 const rpc=(op,args={})=>page.evaluate(async m=>{
  const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});
  if(!r?.ok)throw Error(r?.error||'missing browser reply');
  return r.data;
 },{op,...args});
 const state=()=>rpc('state');
 async function wait(fn){
  for(let i=0;i<150;i++){
   const value=await fn();
   if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('timed out waiting for saved browser state');
 }
 async function generate(buttonName,label,count=1){
  const known=new Set((await state()).jobs.map(job=>job.id));
  if(typeof buttonName==='function')await buttonName();
  else await button(buttonName).click();
  const {jobs,creations}=await wait(async()=>{
   const current=await state();
   const jobs=current.jobs.filter(j=>!known.has(j.id));
   const failed=jobs.find(j=>['failed','interrupted','cancelled'].includes(j.status));
   if(failed)throw Error(failed.error||failed.stage);
   return jobs.length===count&&jobs.every(j=>j.status==='done')&&{jobs,creations:current.creations};
  });
  const rows=[];
  for(const job of jobs){
   const captured=await page.evaluate(async id=>(await chrome.storage.local.get(id))[id],'capture:'+job.nativeId);
   const creation=creations.find(c=>c.jobId===job.id);
   assert.ok(captured&&creation);
   rows.push({job,creation,captured});
  }
  captures[label]=rows;
  return rows;
 }
 function png(dataUrl){
  const data=dataUrl.split(',')[1],bytes=Buffer.from(data,'base64');
  return {data,meta:{key:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,mime:'image/png'}};
 }
 async function openCandidates(){
  await page.getByRole('navigation',{name:'工作台导航'}).getByRole('button',{name:'人物卡',exact:true}).click();
  await button('设计新面孔').click();
 }
 async function openWork(c){
  const item=(await state()).assets.find(a=>a.id===c.assetId);
  const image=page.getByRole('button',{name:'查看作品：'+item.name,exact:true}).first();
  await image.click();
 }
 async function setHair(option){
  await button('发型').click();await select('分缝与刘海',option);await button('采用发型').click();
 }
 async function setMakeup(option){
  await button('妆容').click();await select('眼线',option);await button('采用妆容').click();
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
  await button('面部形态').waitFor();
  const images=await page.evaluate(()=>Array.from({length:22},(_,index)=>{
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
   const g=canvas.getContext('2d');g.fillStyle='hsl('+index*21+' 75% 48%)';g.fillRect(0,0,32,24);
   return canvas.toDataURL();
  }));
  const old=await rpc('asset.add',{dataUrl:images[0],name:'既有人物原照',setDraft:false});
  const oldDescription='肤色必须深铜色；肤质：细干纹；重度磨皮；发型必须高马尾；发色：银灰';
  const existing=await rpc('card.save',{card:{name:'既有卡',description:oldDescription,sourceIds:[old.id],mainSourceId:old.id}});
  await page.evaluate(outputs=>chrome.storage.local.set({outputs}),images.slice(2).map(png));
  await rpc('prefs.save',{prefs:{quick:{characterId:existing.id,provider:'codex',mode:'prompt',count:1,batch:'variants'}}});
  await rpc('draft.save',{prompt:'时尚编辑写真工作台历史配方',inputs:{source:false,identity:true,recipe:true,decompose:false,white:false}});
  await page.reload();
  await openCandidates();
  assert.equal(await button('用选中的作品新建人物卡').isDisabled(),true);
  await page.getByText('搭配建议',{exact:true}).click();
  await select('造型搭配方向','FACE_DEFINED');
  await page.getByText('本次候选采用范围',{exact:true}).click();
  const empty=await page.getByLabel('候选实际提示词').textContent();
  assert.doesNotMatch(empty,/短上扬眼尾|疏薄刘海|上睑褶皱：/);
  await button('载入妆容建议').click();await select('眼线','MU_LINER_TIGHT');
  await button('锁定眼线').click();await button('采用妆容').click();
  await page.getByText('搭配建议',{exact:true}).click();
  await button('载入妆容建议').click();
  assert.equal(await value('眼线'),'MU_LINER_TIGHT');await button('锁定眼线').click();
  await button('采用妆容').click();
  await button('面部结构与五官').click();
  await select('快捷组合预设','FACE_DEFINED');
  await select('鼻尖轮廓','FM_TIP_ROUND');
  await select('眼裂横向长度','FM_EYE_LONG');
  await button('采用面部结构与五官').click();
  await button('锁定面部结构与五官').click();
  await setHair('HA_PART_CENTER');
  const [base]=await generate('生成候选原照','candidate');
  assert.equal(base.job.snapshot.identity,undefined);
  assert.deepEqual(base.captured.images,[]);
  assert.equal(base.captured.ratio,'3:4');
  assert.match(base.captured.prompt,/成年虚构人物/);
  assert.match(base.captured.prompt,/鼻尖.*圆/);
  assert.deepEqual((await state()).cards,[existing]);
  await setHair('HA_PART_WISPY');
  const [hair]=await generate('生成候选原照','hair-only');
  const faceText=row=>row.job.snapshot.inputs.parameters.find(b=>b.id==='face_morphology').text;
  const makeupLines=row=>row.job.snapshot.inputs.parameters.find(b=>b.id==='makeup_styling').text.split('\n');
  assert.equal(faceText(hair),faceText(base));
  assert.deepEqual(makeupLines(hair).filter(s=>!s.startsWith('分缝与刘海：')),makeupLines(base).filter(s=>!s.startsWith('分缝与刘海：')));
  assert.notDeepEqual(makeupLines(hair),makeupLines(base));
  const without=(row,prefix)=>row.captured.prompt.split('\n').filter(line=>!line.startsWith(prefix)).join('\n');
  assert.equal(without(hair,'分缝与刘海：'),without(base,'分缝与刘海：'));
  await setMakeup('MU_LINER_UP');
  const [liner]=await generate('生成候选原照','liner-only');
  assert.equal(faceText(liner),faceText(hair));
  assert.deepEqual(makeupLines(liner).filter(s=>!s.startsWith('眼线：')),makeupLines(hair).filter(s=>!s.startsWith('眼线：')));
  assert.notDeepEqual(makeupLines(liner),makeupLines(hair));
  assert.equal(without(liner,'眼线：'),without(hair,'眼线：'));
  await button('清除妆容').click();
  await select('候选数量','2');
  const pair=await generate('生成候选原照','two-standalone-candidates',2);
  assert.equal(new Set(pair.map(row=>row.captured.outputKey)).size,2);
  assert.ok(pair.every(row=>!row.captured.images.length&&!row.captured.prompt.includes('眼线：')));
  await select('候选数量','1');
  const attachment=png(images[1]);
  await page.getByRole('region',{name:'候选文字与参考图片'}).locator('input[type=file]').setInputFiles({name:'合成参考.png',mimeType:'image/png',buffer:Buffer.from(attachment.data,'base64')});
  assert.equal(await button('生成候选原照').isDisabled(),true);
  await page.getByRole('textbox',{name:'修改参考图 1 用途',exact:true}).fill('只借用镜架颜色');
  const [withRef]=await generate('生成候选原照','candidate-purpose-reference');
  assert.deepEqual(withRef.captured.images,[{key:attachment.meta.key,role:'source'}]);
  assert.match(withRef.captured.prompt,/只借用镜架颜色/);
  assert.equal(withRef.job.snapshot.identity,undefined);
  const available=page.getByRole('button',{name:/^选择候选 /});
  await available.first().click();
  await button('用选中的作品新建人物卡').click();
  assert.deepEqual((await state()).cards,[existing]);
  await button('全部人物卡').click();
  assert.deepEqual((await state()).cards,[existing]);
  await button('设计新面孔').click();
  const ordered=(await state()).creations.filter(c=>c.snapshot.inputs?.parameters?.some(b=>b.id==='face_candidate')).sort((a,b)=>b.createdAt-a.createdAt);
  const chosen=ordered.find(c=>pair.some(row=>row.creation.id===c.id));
  assert.ok(chosen);
  await available.nth(ordered.indexOf(chosen)).click();
  await button('用选中的作品新建人物卡').click();
  assert.equal((await state()).cards.length,1);
  await page.getByRole('textbox',{name:'人物名称',exact:true}).fill('已选候选新卡');
  const [views]=await generate('保存并制作三视图','triptych');
  const expectedSource=pair.find(row=>row.creation.id===chosen.id);
  assert.deepEqual(views.captured.images,[{key:expectedSource.captured.outputKey,role:'identity'}]);
  assert.equal(views.captured.ratio,'16:9');
  assert.match(views.captured.prompt,/白衬衫/);
  const stored=(await state()).cards.find(c=>c.name==='已选候选新卡');
  assert.deepEqual(stored.sourceIds,[chosen.assetId]);
  assert.equal(stored.faceDesign.assetId,chosen.assetId);
  assert.equal(stored.faceDesign.creationId,chosen.id);
  assert.deepEqual(stored.referenceAssetIds,[chosen.assetId]);
  assert.equal(stored.versions[0].confirmed,false);
  assert.equal(await button('参与创作：三视图 1').isDisabled(),true);
  await button('预览三视图 1').click();await button('确认并仅使用此版本').click();
  const confirmed=await wait(async()=>{
   const card=(await state()).cards.find(c=>c.id===stored.id);return card?.versions[0]?.confirmed&&card;
  });
  assert.deepEqual(confirmed.referenceAssetIds,[views.creation.assetId]);
  assert.deepEqual((await state()).cards.find(c=>c.id===existing.id),existing);
  captures.cards={existing,stored,confirmed};

  await button('关闭').click();
  await select('当前人物卡','');
  await button('面部形态').click();
  await select('快捷组合预设','FACE_DEFINED');
  await button('应用到本次生图').click();
  const [noCard]=await generate('生成','workbench-no-card');
  assert.deepEqual(noCard.captured.images,[]);
  assert.match(noCard.captured.prompt,/上睑褶皱：/);
  await select('当前人物卡',confirmed.id);
  await button('面部形态').click();
  await page.getByText(/当前已勾选人物卡/).waitFor();
  assert.match(await preview(),/保留基础脸型/);
  assert.equal(await button('应用到本次生图').isDisabled(),true);
  assert.equal(await page.getByRole('combobox',{name:'快捷组合预设',exact:true}).isDisabled(),true);
  await button('关闭').click();
  await button('妆造方案').click();
  await select('眼线','MU_LINER_TIGHT');
  await select('分缝与刘海','HA_PART_WISPY');
  const ordinaryMakeup=await preview();
  await button('应用到本次生图').click();
  const [ordinary]=await generate('生成','workbench-existing-card');
  assert.deepEqual(ordinary.captured.images,[{key:views.captured.outputKey,role:'identity'}]);
  assert.doesNotMatch(ordinary.captured.prompt,/上睑褶皱：/);
  assert.match(ordinary.captured.prompt,/脸型、五官几何和稳定识别细节/);
  assert.deepEqual(ordinary.creation.actualReferenceIds,[views.creation.assetId]);
  assert.ok(ordinary.captured.prompt.includes(ordinaryMakeup));
  await select('当前人物卡',existing.id);
  await openWork(ordinary.creation);
  await button('修改这张').click();
  await page.getByText('调整脸型与五官',{exact:true}).click();
  await select('面部调整部位','alar_width');
  assert.equal(await button('加入部位').isDisabled(),true);
  await select('变化方向','less');await select('变化幅度','light');
  await button('加入部位').click();await button('用于这次面部调整').click();
  await button('选择局部妆造').click();
  await select('眼线','MU_LINER_UP');
  await button('用于这次局部修改').click();
  const [localized]=await generate('生成局部修改版本','local-single-base');
  assert.deepEqual(localized.captured.images,[{key:ordinary.captured.outputKey,role:'source'}]);
  assert.deepEqual(localized.creation.actualReferenceIds,[ordinary.creation.assetId]);
  assert.deepEqual(localized.creation.snapshot.identity,ordinary.creation.snapshot.identity);
  assert.match(localized.captured.prompt,/轻微收窄鼻翼外缘/);
  assert.match(localized.captured.prompt,/眼线：/);
  assert.doesNotMatch(localized.captured.prompt,/时尚编辑写真工作台历史配方|已确认人物三视图|上睑褶皱：/);
  assert.deepEqual((await state()).cards.find(c=>c.id===confirmed.id),confirmed);

  await button('关闭').click();
  const draft=(await state()).draft;
  const skin={id:'skin_surface',name:'肤质',text:'原生纹理 TX03'};
  await rpc('draft.save',{...draft,inputs:{...draft.inputs,identity:true,parameters:[...draft.inputs.parameters??[],skin]}});
  await rpc('prefs.save',{prefs:{quick:{characterId:existing.id,preserveFrom:{identity:['人物'],reference:[]}}}});
  await page.reload();
  const [identityOnly]=await generate('生成','a03-identity-only');
  assert.deepEqual(identityOnly.captured.images,[{key:png(images[0]).meta.key,role:'identity'}]);
  assert.match(identityOnly.captured.prompt,/原生纹理 TX03/);
  assert.doesNotMatch(identityOnly.captured.prompt,/深铜色|细干纹|重度磨皮|高马尾|银灰/);
  assert.equal(identityOnly.creation.snapshot.identity.description,oldDescription);
  await button('人物卡保留：发型').click();
  await button('编辑标签').click();
  await page.getByLabel('新增人物卡保留标签',{exact:true}).fill('肤色');
  await button('添加人物卡保留标签').click();
  await button('完成编辑').click();
  const [explicit]=await generate('生成','n2-19-explicit-purpose');
  assert.deepEqual(explicit.captured.images,identityOnly.captured.images);
  assert.match(explicit.captured.prompt,/保留人物卡：人物、发型、肤色/);
  assert.match(explicit.captured.prompt,/严格取自第1张人物参考/);
  assert.doesNotMatch(explicit.captured.prompt,/深铜色|细干纹|重度磨皮|高马尾|银灰/);

  const secondPhoto=await rpc('asset.add',{dataUrl:images[1],name:'附加人物合成原照',setDraft:false});
  const second=await rpc('card.save',{card:{name:'附加合成卡',description:'肤色必须青绿；发型：利落短发',
   sourceIds:[secondPhoto.id],mainSourceId:secondPhoto.id,referenceAssetIds:[secondPhoto.id]}});
  const scopedRequest={kind:'generate',mode:'prompt',provider:'codex',forceNew:true,characterId:existing.id,
   prompt:'合成摄影检验',inputs:{identity:true,source:false,recipe:true,decompose:false,white:false,parameters:[skin]},
   preserveFrom:{identity:['人物','发型','肤色'],reference:[]}};
  const [multiple]=await generate(()=>rpc('job.create',{request:{...scopedRequest,
   inputs:{...scopedRequest.inputs,additionalCardIds:[second.id]}}}),'a03-additional-card');
  assert.deepEqual(multiple.captured.images,[...identityOnly.captured.images,{key:png(images[1]).meta.key,role:'identity'}]);
  assert.match(multiple.captured.prompt,/第2至2张图专属于人物2「附加合成卡」/);
  assert.match(multiple.captured.prompt,/原生纹理 TX03/);
  assert.doesNotMatch(multiple.captured.prompt,/深铜色|高马尾|重度磨皮|青绿|利落短发/);
  assert.equal(multiple.creation.snapshot.additionalIdentities[0].description,second.description);

  const emptyCard=await rpc('card.save',{card:{name:'明确空选合成卡',description:'不应进入请求',
   sourceIds:[secondPhoto.id],mainSourceId:secondPhoto.id,referenceAssetIds:[]}});
  const knownJobs=(await state()).jobs.map(job=>job.id).sort();
  await assert.rejects(()=>rpc('job.create',{request:{...scopedRequest,characterId:emptyCard.id}}),/至少选择一张/);
  assert.deepEqual((await state()).jobs.map(job=>job.id).sort(),knownJobs);
  captures['a03-explicit-empty']={enqueued:false,cardId:emptyCard.id};

  const [continued]=await generate(()=>rpc('job.create',{request:{...scopedRequest,characterId:second.id,
   parentCreationId:identityOnly.creation.id}}),'a03-frozen-parent');
  assert.equal(continued.creation.snapshot.identity.cardId,existing.id);
  assert.deepEqual(continued.captured.images,identityOnly.captured.images);
  assert.doesNotMatch(continued.captured.prompt,/深铜色|高马尾|重度磨皮|青绿|利落短发/);

  const oldSnapshot=structuredClone(identityOnly.creation.snapshot);
  delete oldSnapshot.omitCardDescription;
  const oldPrompt=identityOnly.captured.prompt.replace('画面配方：','人物描述（辅助）：'+oldDescription+'\n画面配方：');
  const legacyJob={...identityOnly.job,id:'legacy-synthetic-job',groupId:'legacy-synthetic-group',
   nativeId:'legacy-synthetic-attempt',status:'failed',resultIds:[],snapshot:oldSnapshot,effectivePrompt:oldPrompt};
  await page.evaluate(job=>new Promise((resolve,reject)=>{
   const request=indexedDB.open('portrait-studio-v1');
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const database=request.result;
    const tx=database.transaction('jobs','readwrite');
    tx.objectStore('jobs').put(job);
    tx.oncomplete=()=>{database.close();resolve();};
    tx.onerror=()=>{database.close();reject(tx.error);};
   };
  }),legacyJob);
  await rpc('job.retry',{id:legacyJob.id});
  const retried=await wait(async()=>{
   const job=(await state()).jobs.find(item=>item.id===legacyJob.id);
   if(job&&(job.status==='failed'||job.status==='interrupted')&&job.nativeId!==legacyJob.nativeId)throw Error(job.error);
   return job?.status==='done'&&job;
  });
  const retryCapture=await page.evaluate(async id=>(await chrome.storage.local.get(id))[id],'capture:'+retried.nativeId);
  assert.equal(retryCapture.prompt,oldPrompt);
  assert.deepEqual(retryCapture.images,identityOnly.captured.images);
  assert.deepEqual(retried.snapshot,oldSnapshot);
  assert.equal(await page.evaluate(async()=>(await chrome.storage.local.get('legacy-attempt-checked'))['legacy-attempt-checked']),true);
  captures['a03-old-retry']={oldAttempt:legacyJob.nativeId,oldAttemptChecked:true,job:retried,captured:retryCapture};

  await select('当前人物卡','');
  const [unselected]=await generate('生成','n2-19-no-card');
  assert.deepEqual(unselected.captured.images,[]);
  assert.doesNotMatch(unselected.captured.prompt,/深铜色|细干纹|重度磨皮|高马尾|银灰/);
  const added=await rpc('asset.add',{dataUrl:images[1],name:'反推合成样片',setDraft:false});
  const [reverse]=await rpc('job.create',{request:{kind:'reverse',sourceId:added.id,mode:'reference',characterId:existing.id,provider:'codex',forceNew:true,
   preserveFrom:{identity:['人物','发型'],reference:[]},inputs:{identity:true,source:true,recipe:true,decompose:false,white:false}}});
  const finishedReverse=await wait(async()=>{
   const job=(await state()).jobs.find(j=>j.id===reverse.id);
   if(job?.status==='failed')throw Error(job.error);
   return job?.status==='done'&&job;
  });
  const reverseRequest=await page.evaluate(async id=>(await chrome.storage.local.get(id))[id],'capture:'+finishedReverse.nativeReverseId);
  assert.deepEqual(reverseRequest.images,[{key:png(images[1]).meta.key,role:'source'}]);
  assert.match(reverseRequest.prompt,/保留人物卡：人物、发型/);
  assert.doesNotMatch(reverseRequest.prompt,/深铜色|细干纹|重度磨皮|高马尾|银灰/);
  assert.equal(finishedReverse.reversePrompt,'隔离反推合成配方');
  assert.deepEqual((await state()).cards.find(c=>c.id===existing.id),existing);
  captures['legacy-reverse']={job:finishedReverse,captured:reverseRequest};

  if(process.env.FACE_NARROW_SCREENSHOT){
   await page.setViewportSize({width:520,height:830});
   await openCandidates();
   await page.screenshot({path:process.env.FACE_NARROW_SCREENSHOT});
  }
  if(process.env.FACE_CAPTURE_JSON)await fs.writeFile(process.env.FACE_CAPTURE_JSON,JSON.stringify({browser:context.browser().version(),captures},null,2));
  console.log(JSON.stringify({browser:context.browser().version(),passed:Object.keys(captures)},null,2));
 }finally{
  await context?.close();
  if(path.dirname(path.resolve(temp))!==tmp||!path.basename(temp).startsWith('yingzuo-face-test-'))throw Error('Invalid test profile path');
  await fs.rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
