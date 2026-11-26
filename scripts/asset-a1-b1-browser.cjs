// Normal extension UI, temporary profile, and an isolated synthetic Native peer only.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {unzipSync,strFromU8}=require('fflate');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

const root=path.resolve(__dirname,'..');
const base='ae75cd5295efbb5026c73818cf752d88d3ff720c:collaboration/specifications/asset-extension-body-views/2026-11-27/v1/fixtures/';
const fixture=name=>execFileSync('git',['show',base+name],{cwd:root});
const pkg=JSON.parse(fixture('content-package.synthetic.json'));
const images=Object.fromEntries(['front','side','back'].map(slot=>[slot,fixture('body-'+slot+'.png')]));
const sha=payload=>createHash('sha256').update(payload).digest('hex');
const dataUrl=payload=>'data:image/png;base64,'+payload.toString('base64');

function installBridge(result){
 chrome.runtime.connectNative=()=>{
  let reply;
  const respond=async m=>{
   if(m.op==='status')return {connected:true};
   if(m.op==='upload')return {complete:true,received:m.total};
   if(m.op==='submit'){
    await chrome.storage.local.set({['asset-capture:'+m.jobId]:m});
    return {state:'running'};
   }
   if(m.op==='query')return {state:'done',outputs:[result.meta]};
   if(m.op==='download')return {data:result.data,total:result.meta.size,nextOffset:result.meta.size};
   throw Error('Unexpected isolated peer request '+m.op);
  };
  return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>{respond(m).then(data=>reply({id:m.id,ok:true,data}),error=>reply({id:m.id,ok:false,error:error.message}));}};
 };
}
function installUiCapture(){
 const rpc=chrome.runtime.sendMessage.bind(chrome.runtime);
 const create=URL.createObjectURL.bind(URL),release=URL.revokeObjectURL.bind(URL);
 const audit=window.assetBatchAudit={ops:[],urls:[],released:[],hold:false,releaseSave:null};
 chrome.runtime.sendMessage=async(...args)=>{
  const message=args[0];
  audit.ops.push({op:message.op,version:message.version,readBack:message.readBack});
  if(audit.hold&&message.op==='parameters.save'&&!message.readBack){
   audit.hold=false;
   await new Promise(resolve=>{audit.releaseSave=resolve;});
  }
  return rpc(...args);
 };
 URL.createObjectURL=blob=>{const value=create(blob);audit.urls.push(value);return value;};
 URL.revokeObjectURL=value=>{audit.released.push(value);release(value);};
}

async function run(){
 const parent=path.resolve(os.tmpdir());
 const temp=await fs.mkdtemp(path.join(parent,'yingzuo-asset-a1-b1-'));
 const dir=path.join(temp,'extension');
 const report={};
 let browser;
 try{
  await fs.cp(path.join(root,'dist/extension'),dir,{recursive:true});
  const mf=path.join(dir,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(mf));
  manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
  manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(mf,JSON.stringify(manifest));
  const worker=path.join(dir,manifest.background.service_worker);
  const result={data:images.back.toString('base64'),meta:{key:sha(images.back),mime:'image/png',size:images.back.length}};
  await fs.writeFile(worker,'('+installBridge.toString()+')('+JSON.stringify(result)+');\n'+await fs.readFile(worker,'utf8'));
  browser=await chromium.launchPersistentContext(path.join(temp,'profile'),{headless:true,
   executablePath:process.env.CHROMIUM_PATH,viewport:{width:1360,height:920},
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
    '--load-extension='+dir,'--disable-extensions-except='+dir]});
  let attemptedExternal=0;
  await browser.route(/^https?:/,route=>{attemptedExternal++;return route.abort();});
  await browser.addInitScript(installUiCapture);
  const page=await browser.newPage();
  const extensionId=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
  const button=name=>page.getByRole('button',{name,exact:true});
  const rpc=(op,args={})=>page.evaluate(async m=>{
   const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});
   if(!r?.ok)throw Error(r?.error||'Missing local response');
   return r.data;
  },{op,...args});
  const readRecord=id=>page.evaluate(id=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,request=db.transaction('meta','readonly').objectStore('meta').get('parameter-library:'+id);
    request.onsuccess=()=>{db.close();resolve(request.result?.value);};
    request.onerror=()=>{db.close();reject(request.error);};
   };
  }),id);
  const operations=()=>page.evaluate(()=>window.assetBatchAudit.ops);
  const state=()=>rpc('state');
  const jsonInput=page.getByLabel('选择内容包 JSON',{exact:true});
  const entries=page.getByLabel('内容包条目',{exact:true});
  const confirm=button('确认载入到当前配置器');
  async function openPackage(data=pkg){
   await button('检查内容包').click();
   await jsonInput.setInputFiles({name:'固定合成内容包.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
   await entries.or(page.locator('.extension-review [role=alert]')).waitFor();
   assert.equal(await entries.isVisible(),true,await page.locator('.extension-review').innerText());
  }
  async function back(){
   await button('返回配置器').click();
   await button('检查内容包').waitFor();
  }

  await button('镜头方案').waitFor();
  const rows=await rpc('parameters.list');
  const oldCamera=rows.find(row=>row.id==='camera_variation');
  const original={...oldCamera.config,preset:'',lockedVariables:['focal_length'],
   choice:{selections:{focal_length:['F10'],shot_size:['S08'],height:['H05'],direction:['A01']},custom_values:{}}};
  await rpc('parameters.save',{id:oldCamera.id,version:oldCamera.version,config:original});
  await button('镜头方案').click();
  await button('检查内容包').waitFor();
  const before=await readRecord('camera_variation'),draft=(await state()).draft;
  const preflightStart=(await operations()).length;
  await openPackage();
  await entries.selectOption('fixture-camera');
  await confirm.waitFor();
  assert.match(await page.getByLabel('完整正文').inputValue(),/头部与肩部入镜/);
  assert.match(await page.getByLabel('精简正文').inputValue(),/头肩近景/);
  assert.match(await page.locator('.extension-review-differences').innerText(),/F10 → 候选 F13 → 实际 F10/);
  assert.deepEqual((await operations()).slice(preflightStart),[]);
  assert.deepEqual(await readRecord('camera_variation'),before);
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  const after=await readRecord('camera_variation');
  assert.equal(after.version,before.version+1);
  assert.deepEqual(after.config.choice.selections,{focal_length:['F10'],shot_size:['S11'],height:['H07'],direction:['A01']});
  assert.deepEqual((await state()).draft,draft);
  const explicit=(await operations()).slice(preflightStart).filter(x=>x.op.startsWith('parameters.'));
  assert.deepEqual(explicit,[{op:'parameters.save',version:before.version,readBack:true}]);
  report.A1_confirmed={before:before.version,after:after.version,selected:after.config.choice.selections,operations:explicit,draftUnchanged:true};

  // Hold the existing editor's earlier save after it has made its optimistic local edit.
  await back();
  await page.evaluate(()=>{window.assetBatchAudit.hold=true;});
  await page.getByRole('combobox',{name:'拍摄景别',exact:true}).selectOption('S08');
  await page.waitForFunction(()=>!!window.assetBatchAudit.releaseSave);
  await openPackage();
  await entries.selectOption('fixture-camera');
  await confirm.waitFor();
  const raceStart=(await operations()).length;
  await confirm.click();
  await page.getByText('正在载入…',{exact:true}).waitFor();
  await page.evaluate(()=>window.assetBatchAudit.releaseSave());
  await page.getByRole('alert').filter({hasText:'重新预检'}).waitFor();
  assert.deepEqual((await operations()).slice(raceStart).filter(x=>x.op==='parameters.save'),[]);
  assert.deepEqual((await readRecord('camera_variation')).config.choice.selections.shot_size,['S08']);
  await button('重新预检条目').click();
  await confirm.waitFor();
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  report.A1_race={staleWrites:0,refreshSuccessful:true,version:(await readRecord('camera_variation')).version};
  await back();
  await page.getByRole('combobox',{name:'拍摄景别',exact:true}).selectOption('S08');
  const raceVersion=report.A1_race.version;
  for(let attempt=0;attempt<100&&(await readRecord('camera_variation')).version===raceVersion;attempt++)
   await new Promise(resolve=>setTimeout(resolve,30));
  const competingBase=await readRecord('camera_variation');
  assert.equal(competingBase.version,raceVersion+1);
  const other=await browser.newPage();
  await other.goto(page.url());
  await other.getByRole('button',{name:'镜头方案',exact:true}).click();
  await other.getByRole('button',{name:'检查内容包',exact:true}).click();
  await other.getByLabel('选择内容包 JSON',{exact:true})
   .setInputFiles({name:'same-owner.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
  await other.getByLabel('内容包条目',{exact:true}).selectOption('fixture-camera');
  const otherConfirm=other.getByRole('button',{name:'确认载入到当前配置器',exact:true});
  await otherConfirm.waitFor();
  await openPackage();
  await entries.selectOption('fixture-camera');
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  const competingWinner=await readRecord('camera_variation');
  const otherStart=await other.evaluate(()=>window.assetBatchAudit.ops.length);
  await otherConfirm.click();
  await other.getByRole('alert').filter({hasText:'此参数库已在其他窗口修改'}).waitFor();
  assert.deepEqual(await other.evaluate(start=>window.assetBatchAudit.ops.slice(start).filter(row=>row.op==='parameters.save'),otherStart),
   [{op:'parameters.save',version:competingBase.version,readBack:true}]);
  assert.deepEqual(await readRecord('camera_variation'),competingWinner);
  await other.close();
  report.A1_twoWindows={capturedVersion:competingBase.version,storedVersion:competingWinner.version,staleCommitted:false};
  const photography={schema:1,modules:[{id:'camera_variation',libraryVersion:'1.0.0',preset:'',choice:competingWinner.config.choice}]};
  const template=await rpc('template.save',{template:{kind:'generation',name:'仅精确修订的合成摄影组合',category:'验证',
   description:'隔离合成',instruction:'隔离合成摄影正文',preserve:[],change:[],variables:[],mode:'prompt',count:1,ratio:'1:1',
   identityStrategy:'none',photography}});
  const canonical=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?
   Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
  const exactRef={schemeId:template.id,revision:template.version,digest:sha(canonical(template.photography))};
  const compositionCases=structuredClone(pkg);
  for(const [entryId,schemeRef] of [['composition-exact',exactRef],['composition-old',{...exactRef,revision:template.version+1}],
   ['composition-digest',{...exactRef,digest:'a'.repeat(64)}]])compositionCases.entries.push({
    kind:'composition-ref',entryId,title:entryId,schemeRef,requestedOwners:['camera_variation']
   });
  await back();
  const compositionStart=(await operations()).length;
  await openPackage(compositionCases);
  await entries.selectOption('composition-exact');
  await page.getByText(/当前精确方案：仅精确修订的合成摄影组合/).waitFor();
  for(const entryId of ['composition-old','composition-digest']){
   await entries.selectOption(entryId);
   await page.getByText('当前没有匹配的方案修订或摘要。',{exact:true}).waitFor();
  }
  assert.equal(await confirm.count(),0);
  assert.deepEqual((await operations()).slice(compositionStart),[]);
  const noteStart=(await operations()).length;
  await entries.selectOption('fixture-note');
  await page.getByText('这条说明仅供展示，不追加到生成正文。',{exact:true}).waitFor();
  assert.equal(await confirm.count(),0);
  assert.deepEqual((await operations()).slice(noteStart),[]);
  const duplicateStart=(await operations()).length;
  await jsonInput.setInputFiles({name:'duplicate.json',mimeType:'application/json',
   buffer:Buffer.from('{"title":"重复",'+JSON.stringify(pkg).slice(1))});
  await page.getByRole('alert').filter({hasText:'重复键'}).waitFor();
  assert.equal(await confirm.count(),0);
  assert.deepEqual((await operations()).slice(duplicateStart),[]);
  report.A1_readOnly={referenceNote:true,exactComposition:true,missingOrWrongCompositionBlocked:true,duplicateKeyRejected:true,writes:0};
  await button('关闭').click();

  const makeupRow=(await rpc('parameters.list')).find(row=>row.id==='makeup_styling');
  const makeupConfig={...makeupRow.config,preset:'',lockedVariables:['hair_color'],
   choice:{selections:{hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK']},custom_values:{}}};
  await rpc('parameters.save',{id:makeupRow.id,version:makeupRow.version,config:makeupConfig});
  await button('妆造方案').click();
  await page.getByLabel('预设载入范围',{exact:true}).selectOption('makeup');
  await openPackage();
  await entries.selectOption('fixture-makeup');
  await confirm.waitFor();
  assert.match(await page.locator('.extension-review-differences').innerText(),/本次范围外/);
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  const makeupNarrow=await readRecord('makeup_styling');
  assert.deepEqual(makeupNarrow.config.choice.selections,
   {hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK'],eyeliner:['MU_LINER_SOFT']});
  await back();
  await page.getByLabel('预设载入范围',{exact:true}).selectOption('all');
  await openPackage();
  await entries.selectOption('fixture-makeup');
  await confirm.waitFor();
  assert.match(await page.locator('.extension-review-differences').innerText(),/HA_COLOR_DARK → 候选 HA_COLOR_WINE → 实际 HA_COLOR_DARK/);
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  const makeupFull=await readRecord('makeup_styling');
  assert.deepEqual(makeupFull.config.choice.selections,
   {hair_part:['HA_PART_DEEP'],hair_color:['HA_COLOR_DARK'],eyeliner:['MU_LINER_SOFT']});
  assert.deepEqual((await state()).draft,draft);
  report.A1_makeup={makeupOnly:makeupNarrow.config.choice.selections,full:makeupFull.config.choice.selections};
  await button('关闭').click();

  await button('姿态与表演').click();
  await openPackage();
  await entries.selectOption('fixture-pose');
  await page.getByRole('alert').filter({hasText:'画面配方'}).waitFor();
  assert.equal(await confirm.count(),0);
  await button('关闭').click();
  await page.getByLabel('创作提示词',{exact:true}).fill('隔离合成摄影，画面内有明确凳面。');
  await button('姿态与表演').click();
  const noContact=structuredClone(pkg);
  noContact.entries.find(item=>item.entryId==='fixture-pose').choices.pop();
  await openPackage(noContact);
  await entries.selectOption('fixture-pose');
  await page.getByRole('alert').filter({hasText:'支撑'}).waitFor();
  assert.equal(await confirm.count(),0);
  await jsonInput.setInputFiles({name:'pose.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
  await entries.waitFor();
  await entries.selectOption('fixture-pose');
  await confirm.waitFor();
  assert.match(await page.getByLabel('完整正文').inputValue(),/合成配方的凳面/);
  await confirm.click();
  await page.getByText(/已读回配置器 v/).waitFor();
  const pose=await readRecord('pose_expression');
  assert.equal(pose.config.choice.custom_values.support_target,'已明确纳入本次合成配方的凳面');
  assert.deepEqual(pose.config.choice.selections.base,['PE_BASE_SIT']);
  report.A1_pose={recipeMissingBlocked:true,contactMissingBlocked:true,stored:pose.config.choice};
  await button('关闭').click();
  assert.ok(!(await state()).draft.inputs?.parameters?.some(block=>block.id==='camera_variation'));
  await button('镜头方案').click();
  await button('应用到本次生图').click();
  await button('关闭').waitFor({state:'hidden'});
  let cameraBlock;
  for(let attempt=0;attempt<100;attempt++){
   cameraBlock=(await state()).draft.inputs?.parameters?.find(block=>block.id==='camera_variation');
   if(cameraBlock)break;
   await new Promise(resolve=>setTimeout(resolve,30));
  }
  assert.match(cameraBlock?.text??'',/头部与肩部入镜/);
  report.A1_confirmed.originalApplicationRequired=true;

  const faceBase64=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');
   canvas.width=canvas.height=32;
   const context=canvas.getContext('2d');
   context.fillStyle='#727b98';
   context.fillRect(0,0,32,32);
   return canvas.toDataURL('image/png').split(',')[1];
  });
  const face=Buffer.from(faceBase64,'base64');
  assert.ok(Object.values(images).every(image=>sha(image)!==sha(face)));
  const reference=await rpc('asset.add',{dataUrl:dataUrl(face),name:'仅人物原照测试',setDraft:false});
  const card=await rpc('card.save',{card:{name:'合成人物卡',description:'保留原卡文字',sourceIds:[reference.id],mainSourceId:reference.id}});
  await page.getByRole('navigation',{name:'工作台导航'}).getByRole('button',{name:'人物卡',exact:true}).click();
  await button('编辑 / 版本').click();
  await button('全身参考预审').click();
  const panel=page.getByRole('region',{name:'全身参考预审'});
  await panel.waitFor();
  await page.setViewportSize({width:320,height:780});
  assert.ok(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth));
  await page.setViewportSize({width:1180,height:900});
  const labels={front:'正面',side:'侧面',back:'背面'};
  const group=slot=>panel.getByRole('group',{name:labels[slot],exact:true});
  async function view(slot,payload=images[slot],captureId='cap-'+slot,review=true){
   const label=labels[slot],area=group(slot);
   await area.locator('input[type=file]').setInputFiles({name:slot+'.png',mimeType:'image/png',buffer:payload});
   await area.getByLabel(label+'来源',{exact:true}).selectOption('independent');
   await area.getByLabel(label+'取样标记',{exact:true}).fill(captureId);
   if(slot==='side')await area.getByLabel('人物自身侧别',{exact:true}).selectOption('right');
   if(review)await button('确认'+label+'本地审阅').click();
  }
  const b1Start=(await operations()).length;
  await group('front').dispatchEvent('drop',{dataTransfer:await page.evaluateHandle(()=>{
   const data=new DataTransfer();
   for(const name of ['first.png','second.png'])data.items.add(new File(['test'],name,{type:'image/png'}));
   return data;
  })});
  await group('front').getByRole('alert').filter({hasText:'一次请选择一张图片'}).waitFor();
  await group('front').locator('input[type=file]').setInputFiles({name:'damaged.png',mimeType:'image/png',buffer:Buffer.from('broken')});
  await group('front').getByRole('alert').filter({hasText:'仅支持 PNG、JPEG 或 WebP'}).waitFor();
  await panel.getByLabel('体型与衣装基准',{exact:true}).fill('合成站姿及衣装');
  await view('front');await view('side',images.side,'cap-side',false);
  await group('side').getByLabel('人物自身侧别',{exact:true}).selectOption('');
  assert.equal(await button('确认侧面本地审阅').isDisabled(),true);
  await group('side').getByLabel('人物自身侧别',{exact:true}).selectOption('right');
  await button('确认侧面本地审阅').click();
  assert.match(await panel.getByRole('status').last().innerText(),/未齐备/);
  await view('back',images.front,'duplicate-bytes',false);
  await group('back').getByText(/重复图片/).waitFor();
  assert.equal(await button('确认背面本地审阅').isDisabled(),true);
  await view('back',images.back,'cap-front',false);
  assert.equal(await button('确认背面本地审阅').isDisabled(),true);
  await group('back').getByLabel('背面取样标记',{exact:true}).fill('cap-back');
  await group('back').getByLabel('背面来源',{exact:true}).selectOption('collage');
  assert.equal(await button('确认背面本地审阅').isDisabled(),true);
  await group('back').getByLabel('背面来源',{exact:true}).selectOption('unknown');
  assert.equal(await button('确认背面本地审阅').isDisabled(),true);
  await group('back').getByLabel('背面来源',{exact:true}).selectOption('independent');
  await button('确认背面本地审阅').click();
  await panel.getByText(/临时预审齐备/).waitFor();
  await view('side',images.side,'cap-side-renewed',false);
  assert.equal(await panel.getByText('已通过本地审阅',{exact:true}).count(),2);
  await button('确认侧面本地审阅').click();
  await panel.getByText(/临时预审齐备/).waitFor();
  const openUrls=await panel.locator('img').evaluateAll(list=>list.map(x=>x.src));
  assert.equal(openUrls.length,3);
  await panel.getByLabel('体型与衣装基准',{exact:true}).fill('基准改变');
  assert.equal(await panel.getByText('已通过本地审阅',{exact:true}).count(),0);
  assert.deepEqual((await operations()).slice(b1Start),[]);
  await button('返回人物卡编辑').click();
  await button('保存人物卡').waitFor();
  await page.waitForFunction(urls=>urls.every(url=>window.assetBatchAudit.released.includes(url)),openUrls);
  await button('全身参考预审').click();
  assert.equal(await panel.locator('img').count(),0);
  await page.evaluate(()=>{
   const original=window.createImageBitmap.bind(window);
   window.createImageBitmap=blob=>new Promise((resolve,reject)=>{
    window.assetBatchAudit.releaseBitmap=()=>{
     window.createImageBitmap=original;
     return original(blob).then(resolve,reject);
    };
   });
  });
  const allocated=await page.evaluate(()=>window.assetBatchAudit.urls.length);
  await group('front').locator('input[type=file]').setInputFiles({name:'late.png',mimeType:'image/png',buffer:images.front});
  await page.waitForFunction(()=>typeof window.assetBatchAudit.releaseBitmap==='function');
  await button('返回人物卡编辑').click();
  await page.evaluate(async()=>{await window.assetBatchAudit.releaseBitmap();});
  await button('全身参考预审').click();
  assert.equal(await panel.locator('img').count(),0);
  assert.equal(await page.evaluate(()=>window.assetBatchAudit.urls.length),allocated);
  await button('返回人物卡编辑').click();
  await button('保存人物卡').click();
  await page.getByText('人物卡已保存',{exact:true}).waitFor();
  const afterBody=await state();
  const saved=afterBody.cards.find(x=>x.id===card.id);
  assert.deepEqual(saved.sourceIds,[reference.id]);
  assert.equal(saved.referenceAssetIds,undefined);
  assert.equal(saved.versions.length,0);
  assert.deepEqual(afterBody.assets.map(x=>x.id),[reference.id]);
  assert.equal(afterBody.jobs.length,0);
  assert.ok(!Object.keys(saved).some(key=>/body/i.test(key)));
  report.B1={threeIndependentFiles:true,temporaryUrlsRevoked:3,emptyOnReopen:true,assetsUnchanged:true,faceRefs:saved.sourceIds};
  await button('关闭').click();

  const zip=await page.evaluate(async()=>{
   const call=async m=>(await chrome.runtime.sendMessage({portraitStudio:1,...m})).data;
   const {token,total}=await call({op:'backup.export',scope:{type:'all'}});
   const chunks=[];
   try{
    for(let offset=0;offset<total;){
     const part=await call({op:'backup.downloadChunk',token,offset});
     chunks.push(part.data);offset=part.nextOffset;
    }
   }finally{await call({op:'backup.release',token});}
   return chunks;
  });
  const files=unzipSync(Buffer.concat(zip.map(chunk=>Buffer.from(chunk,'base64'))));
  const backup=JSON.parse(strFromU8(files['manifest.json']));
  assert.deepEqual(backup.assets.map(x=>x.id),[reference.id]);
  assert.deepEqual(backup.cards.map(x=>x.sourceIds),[[reference.id]]);
  const backupImages=Object.entries(files).filter(([key])=>key.startsWith('images/'));
  assert.equal(backupImages.length,1);
  assert.equal(sha(backupImages[0][1]),sha(face));
  assert.ok(!Object.hasOwn(backup,'bodyViewSets'));
  const [job]=await rpc('job.create',{request:{kind:'generate',forceNew:true,mode:'prompt',provider:'codex',count:1,
   prompt:'本地合成照',characterId:card.id,inputs:{source:false,recipe:true,identity:true,decompose:false,white:false}}});
  let finished;
  for(let attempt=0;attempt<150;attempt++){
   const found=(await state()).jobs.find(j=>j.id===job.id);
   if(found?.status==='done'){
    finished=found;
    break;
   }
   if(['failed','interrupted','cancelled'].includes(found?.status))
    throw Error(found.error||('Local job '+found.status));
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(finished?.nativeId,'Local job did not finish');
  const captured=await page.evaluate(async id=>(await chrome.storage.local.get(id))[id],'asset-capture:'+finished.nativeId);
  assert.ok(captured,'Missing native request '+finished.nativeId);
  assert.deepEqual(captured.images,[{key:sha(face),role:'identity'}]);
  assert.doesNotMatch(captured.prompt,/临时预审|基准改变|cap-side|这条说明仅供展示/);
  report.B1_routes={backupImageCount:backup.images.length,attachmentRoles:captured.images,finalPrompt:captured.prompt,actualResult:true};
  await page.getByRole('navigation',{name:'工作台导航'}).getByRole('button',{name:'人物卡',exact:true}).click();
  await button('编辑 / 版本').click();
  await button('保存并制作三视图').click();
  await page.getByRole('button',{name:'预览三视图 1',exact:true}).click();
  await button('确认并仅使用此版本').click();
  await page.getByText('已确认，创作参考只使用这张三视图',{exact:true}).waitFor();
  const confirmedCard=(await state()).cards.find(x=>x.id===card.id);
  assert.equal(confirmedCard.versions.length,1);
  assert.deepEqual(confirmedCard.referenceAssetIds,[confirmedCard.versions[0].assetId]);
  await button('全身参考预审').click();
  await panel.getByText(/已选确认版/).waitFor();
  assert.equal(await panel.locator('img').count(),0);
  await button('返回人物卡编辑').click();
  assert.equal(await page.getByRole('button',{name:'参与创作：三视图 1',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'参与创作：三视图 1',exact:true}).click();
  await page.getByRole('button',{name:'参与创作：三视图 1',exact:true,pressed:false}).waitFor();
  await button('保存人物卡').click();
  await button('保存人物卡').waitFor();
  await page.getByText('人物卡已保存',{exact:true}).waitFor();
  await button('全身参考预审').click();
  await panel.getByText(/没有有效已选身份参考/).waitFor();
  assert.deepEqual((await state()).cards.find(x=>x.id===card.id).referenceAssetIds,[]);
  await group('front').locator('input[type=file]').setInputFiles({name:'front.png',mimeType:'image/png',buffer:images.front});
  await group('front').getByLabel('正面来源',{exact:true}).selectOption('independent');
  await group('front').getByLabel('正面取样标记',{exact:true}).fill('separate-front');
  assert.equal(await button('确认正面本地审阅').isDisabled(),true);
  report.B1_legacy={confirmedTriptych:true,explicitEmptyKept:true,lateBitmapDiscarded:true};
  assert.equal(attemptedExternal,0);
  report.browser=browser.browser().version();
  report.externalAttempts=attemptedExternal;
  if(process.env.ASSET_BATCH_EVIDENCE)await fs.writeFile(process.env.ASSET_BATCH_EVIDENCE,JSON.stringify(report,null,2));
  console.log(JSON.stringify({browser:report.browser,passed:Object.keys(report).filter(key=>/^A1|^B1/.test(key)),externalAttempts:0},null,2));
 }finally{
  await browser?.close();
  if(path.dirname(path.resolve(temp))!==parent||!path.basename(temp).startsWith('yingzuo-asset-a1-b1-'))
   throw Error('Unexpected verification profile path');
  await fs.rm(temp,{recursive:true,force:true,maxRetries:6,retryDelay:250});
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
