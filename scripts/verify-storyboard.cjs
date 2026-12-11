/* Run npm run build first. Use an isolated Chromium with an in-process Native fixture. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const root=path.resolve(__dirname,'..');
const button=(context,name)=>context.getByRole('button',{name,exact:true});

function installLocalCapture(){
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
   if(m.op==='query'){
    const key='capture:'+m.jobId;
    const values=await local.get([key,'fixturePhotos','known']);
    const record=values[key];
    if(!record)throw Error('Missing original task '+m.jobId);
    const seat=record.prompt.includes('主视觉停顿');
    if(seat&&values.known!==m.jobId)return {state:'interrupted',stage:'原任务待核对'};
    const image=values.fixturePhotos[seat?1:record.prompt.includes('梦境裂缝')?2:0];
    return {state:'done',outputs:[image.meta]};
   }
   if(m.op==='download'){
    const {fixturePhotos}=await local.get('fixturePhotos');
    const image=fixturePhotos.find(p=>p.meta.key===m.key);
    if(!image)throw Error('Unknown fixture photo '+m.key);
    return {data:image.data,total:image.meta.size,nextOffset:image.meta.size};
   }
   throw Error('Unexpected Native operation '+m.op);
  }
  return {
   onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>receive(m).then(data=>reply({id:m.id,ok:true,data}),e=>reply({id:m.id,ok:false,error:e.message})),
  };
 };
}
async function wait(check){
 for(let i=0;i<150;i++){
  const result=await check();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,90));
 }
 throw Error('Timed out waiting for Chromium fixture state');
}
function fixture(uri){
 const bytes=Buffer.from(uri.split(',')[1],'base64');
 return {data:bytes.toString('base64'),meta:{key:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,mime:'image/png'}};
}

async function run(){
 const parent=await fs.realpath(os.tmpdir());
 const lease=await fs.mkdtemp(path.join(parent,'yingzuo-storyboard-'));
 const extension=path.join(lease,'extension');
 const out=process.argv[2]&&path.resolve(process.argv[2]);
 let context;
 try{
  if(out)await fs.mkdir(out,{recursive:true});
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  const manifestFile=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestFile,'utf8'));
  manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
  manifest.content_scripts=[];manifest.host_permissions=[];
  await fs.writeFile(manifestFile,JSON.stringify(manifest));
  const worker=path.join(extension,manifest.background.service_worker);
  await fs.writeFile(worker,'('+installLocalCapture.toString()+')();\n'+await fs.readFile(worker,'utf8'));
  context=await chromium.launchPersistentContext(path.join(lease,'profile'),{
   executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1440,height:1000},
   args:['--disable-sync','--disable-background-networking','--no-first-run','--proxy-server=http://127.0.0.1:9',
    '--disable-extensions-except='+extension,'--load-extension='+extension],
  });
  await context.route(/^https?:/,route=>route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const id=(await fs.readFile(path.join(root,'dist/extension-id.txt'),'utf8')).trim();
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  await button(page,'拍一套 · 编辑分镜').waitFor();
  const rpc=(op,args={})=>page.evaluate(async request=>{
   const response=await chrome.runtime.sendMessage({portraitStudio:1,...request});
   if(!response?.ok)throw Error(response?.error||'RPC failed');
   return response.data;
  },{op,...args});
  const state=()=>rpc('state');
  const colors=await page.evaluate(()=>['#8f646e','#517b94','#bca583','#bbcc8a','#8334ac','#ab87ac','#7060b1'].map(c=>{
   const canvas=document.createElement('canvas');canvas.width=24;canvas.height=32;
   const ctx=canvas.getContext('2d');ctx.fillStyle=c;ctx.fillRect(0,0,24,32);return canvas.toDataURL();
  }));
  const [sample,face,wardrobe,excluded]=await Promise.all(colors.slice(0,4).map((dataUrl,i)=>
   rpc('asset.add',{dataUrl,name:['合成粉房样片','合成人物参考','合成服装拆解','未勾选白模'][i],setDraft:false})));
  const card=await rpc('card.save',{card:{name:'合成人物',sourceIds:[face.id],mainSourceId:face.id,referenceAssetIds:[face.id]}});
  await rpc('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',mode:'reference',ratio:'3:4',count:1,batch:'variants'}}});
  await rpc('draft.save',{sourceId:sample.id});
  await rpc('draft.save',{sourceId:sample.id,prompt:'不发送的旧配方标记',inputs:{recipe:false,identity:true,source:true,decompose:true,decomposeId:wardrobe.id,white:false,whiteId:excluded.id}});
  await page.evaluate(fixturePhotos=>chrome.storage.local.set({fixturePhotos}),colors.slice(4).map(fixture));
  await page.reload();
  const ownerPanel=page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
  const pickPreset=(id)=>ownerPanel.getByRole('combobox',{name:'快捷组合预设',exact:true}).selectOption(id);
  await button(page,'场景布景与道具').click();
  await pickPreset('SCP_PINK');
  await button(ownerPanel,'锁定平面结构').click();
  await button(ownerPanel,'应用到本次生图').click();
  await ownerPanel.waitFor({state:'hidden'});
  await button(page,'视觉特效').click();
  await pickPreset('VFX01');
  await ownerPanel.getByRole('textbox',{name:'已有对象或获准部位',exact:true}).fill('W01 窗内的局部空间雾');
  await button(ownerPanel,'应用到本次生图').click();
  await ownerPanel.waitFor({state:'hidden'});
  const blocks=(await state()).draft.inputs.parameters;
  const adoptedScene=blocks.find(b=>b.id==='scene_styling'),adoptedEffect=blocks.find(b=>b.id==='visual_effects');
  assert.ok(adoptedScene?.scene&&adoptedEffect?.lookChoice);
  await button(page,'拍一套 · 编辑分镜').click();
  const modal=page.getByRole('dialog',{name:'拍一套 · 静态摄影分镜'});
  await modal.getByRole('button',{name:/粉房间里的失序记忆/}).click();
  const nav=modal.getByRole('navigation',{name:'逐镜顺序'});
  assert.equal(await nav.locator('li').count(),9);
  for(const purpose of ['接近熟悉物','记忆细节','静默近景','空间反转','重新凝视','余韵']){
   await nav.getByRole('button',{name:new RegExp(purpose)}).click();
   await button(modal,'删除此镜').click();
  }
  assert.equal(await nav.locator('li').count(),3);
  const keepEffect=modal.getByRole('checkbox',{name:'本镜沿用已采用的视觉特效'});
  await nav.getByRole('button',{name:/建立世界/}).click();
  await keepEffect.uncheck();
  await nav.getByRole('button',{name:/主视觉停顿/}).click();
  await button(modal,'上移').click();
  assert.match(await nav.locator('li').first().innerText(),/主视觉停顿/);
  await button(modal,'下移').click();
  const performance=modal.getByRole('textbox',{name:'位置、姿态、视线与情绪',exact:true});
  await keepEffect.uncheck();
  await performance.fill('坐在沙发西段，双脚落地；独立扶手标记。');
  await modal.getByText('本镜参考选择',{exact:true}).click();
  await modal.getByRole('checkbox',{name:'继承样片',exact:true}).uncheck();
  await button(modal,'预览本镜').click();
  const preview=modal.getByRole('region',{name:'有效预览'});
  await preview.waitFor();
  assert.match(await preview.innerText(),/3:4 · 合成人物[\s\S]*实际附件\s*2 张/);
  const compact=await preview.locator('pre').innerText();
  assert.match(compact,/独立扶手标记/);
  await button(preview,'完整发送正文').click();
  const full=await preview.locator('pre').innerText();
  assert.doesNotMatch(full,/不发送的旧配方标记|本张镜头方案/);
  assert.match(full,/W01 巨窗位于北墙东段/);
  if(out)await page.screenshot({path:path.join(out,'分镜编辑与逐镜预览.png'),fullPage:true});
  const plan=await wait(async()=>{const d=(await state()).draft;return d.storyboard?.shots.length===3&&d.storyboard.shots[1].performance.includes('独立扶手标记')&&d.storyboard.shots[1].omit.includes('source')&&d.storyboard;});
  await page.reload();
  await button(page,'编辑分镜 · 3 镜').click();
  assert.equal(await nav.locator('li').count(),3);
  await button(modal,'拍一套 · 3 镜').click();
  const original=await wait(async()=>{
   const all=(await state()).jobs.filter(j=>j.snapshot.storyboard?.planId===plan.id);
   return all.length===3&&all.filter(j=>j.status==='done').length===2&&all.some(j=>j.status==='interrupted')&&all.sort((a,b)=>a.index-b.index);
  });
  assert.equal(new Set(original.map(j=>j.groupId)).size,1);
  assert.equal(new Set(original.map(j=>j.nativeId)).size,3);
  assert.deepEqual(original.map(j=>j.snapshot.storyboard.shot.id),plan.shots.map(s=>s.id));
  const captures=()=>page.evaluate(async()=>Object.fromEntries(Object.entries(await chrome.storage.local.get(null)).filter(([key])=>key.startsWith('capture:'))));
  const requests=await captures();
  const items=original.map(j=>requests['capture:'+j.nativeId]);
  assert.equal(items[1].prompt,full);
  items.forEach((item,index)=>{
   assert.ok(item.prompt.includes(adoptedScene.text));
   assert.equal(item.prompt.includes(adoptedEffect.text),index===2);
   assert.deepEqual(original[index].snapshot.inputs.parameters.find(b=>b.id==='scene_styling'),adoptedScene);
   assert.equal(original[index].snapshot.inputs.parameters.some(b=>b.id==='visual_effects'),index===2);
  });
  assert.deepEqual((await state()).draft.inputs.parameters,blocks);
  assert.deepEqual(items.map(m=>m.ratio),['3:4','3:4','3:4']);
  assert.deepEqual(items.map(m=>m.images.map(r=>r.role)),[['source','source','identity'],['source','identity'],['source','source','identity']]);
  assert.equal(items[0].images[0].key,fixture(colors[0]).meta.key);
  assert.equal(items[1].images[0].key,fixture(colors[2]).meta.key);
  assert.equal(items[1].images[1].key,fixture(colors[1]).meta.key);
  assert.doesNotMatch(items[0].prompt,/独立扶手标记|横向淡叠影/);
  assert.match(items[2].prompt,/窗玻璃内侧出现一次轻弱的横向淡叠影/);
  await nav.getByRole('button',{name:/主视觉停顿/}).click();
  await performance.fill('拍摄后改写，历史应保留原稿。');
  await button(modal,'查看上一版任务').click();
  const task=page.getByRole('dialog',{name:'任务详情',exact:true});
  await task.getByRole('region',{name:'冻结分镜'}).waitFor();
  const recorded=task.getByRole('region',{name:'冻结分镜'});
  assert.match(await recorded.innerText(),new RegExp(plan.shots[1].id));
  await page.evaluate(known=>chrome.storage.local.set({known}),original[1].nativeId);
  await button(task,'核对原任务').click();
  await wait(async()=>{const s=await state();return s.jobs.find(j=>j.id===original[1].id)?.status==='done'&&s.creations.length===3;});
  assert.equal(Object.keys(await captures()).length,3);
  const finished=await state();
  const creation=finished.creations.find(c=>c.jobId===original[1].id);
  assert.deepEqual(creation.actualReferenceIds,[wardrobe.id,face.id]);
  assert.match(creation.effectivePrompt,/独立扶手标记/);
  assert.doesNotMatch(creation.effectivePrompt,/拍摄后改写/);
  await button(task,'查看当前图片资料').click();
  const artwork=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
  await artwork.getByRole('region',{name:'冻结分镜'}).waitFor();
  if(out)await page.screenshot({path:path.join(out,'作品与冻结分镜.png'),fullPage:true});
  await button(artwork,'继续创作').click();
  const continuation=page.getByRole('dialog',{name:'继续创作',exact:true});
  await button(continuation,'从这张作品拍一套').click();
  await continuation.getByRole('button',{name:/剪裁与垂坠/}).click();
  assert.equal(await continuation.getByRole('navigation',{name:'逐镜顺序'}).locator('li').count(),6);
  await button(continuation,'预览本镜').click();
  const continued=continuation.getByRole('region',{name:'有效预览'});
  await continued.waitFor();
  assert.match(await continued.innerText(),/合成人物/);
  await button(continued,'完整发送正文').click();
  assert.doesNotMatch(await continued.locator('pre').innerText(),/独立扶手标记|本张镜头方案/);
  assert.deepEqual(errors,[]);
  const report={browser:context.browser().version(),previewed:[9,6],submitted:items.length,recovered:1,creations:finished.creations.length,
   sceneAndEffect:items.map((request,index)=>({position:index+1,scene:request.prompt.includes(adoptedScene.text),effect:request.prompt.includes(adoptedEffect.text),referenceRoles:request.images.map(image=>image.role)})),
   checks:['预设、删除、调序、独立改写、参考取消、保存与重载','每镜正文、画幅、真实附件顺序、独立入队与成片回收','结果未知只核对原任务','工作台之外从作品进入六镜与原身份预览']};
  if(out)await fs.writeFile(path.join(out,'offline-browser-report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{
  await context?.close();
  const resolved=await fs.realpath(lease);
  if(path.dirname(resolved)===parent&&path.basename(resolved).startsWith('yingzuo-storyboard-'))await fs.rm(resolved,{recursive:true,force:true});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
