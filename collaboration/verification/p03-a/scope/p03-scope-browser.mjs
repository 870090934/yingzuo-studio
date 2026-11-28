import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [proofPath,lab,mode]=process.argv.slice(2);
assert.ok(mode===undefined||['--late-request-only','--stock-readonly'].includes(mode));
const stock=mode==='--stock-readonly';
assert.ok(proofPath&&lab&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
const sha=data=>createHash('sha256').update(data).digest('hex');
const proof=JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/u,''));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
assert.equal(proof.adapter,'offline-synthetic');
const root=resolve(lab);
assert.match(root,/^D:\\/iu);
await mkdir(root,{recursive:true});
const run=await mkdtemp(join(root,'scope-'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const here=dirname(fileURLToPath(import.meta.url));
const formalZip=await readFile(resolve(here,'../../p11-l2/scope/evidence-7d69266/valid-v3.zip'));
const expectedWorker=stock?proof.productWorker:proof.worker;
const report={commit:proof.commit,productVersion:proof.version,mode:stock?'stock':'offline-fixture',
 adapter:stock?null:proof.adapter,sessions:[],checks:{}};
const contexts=[];
const label=(page,name)=>page.getByRole('button',{name,exact:true});
async function open(context,origin){
 const page=await context.newPage();
 await page.goto(origin+'index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});
 return page;
}
async function launch(stage,priorProfile){
 const mount=join(run,stage+'-extension');
 await cp(stock?proof.productExtension:proof.extension,mount,{recursive:true});
 const manifest=JSON.parse(await readFile(join(mount,'manifest.json'),'utf8'));
 const worker=manifest.background.service_worker;
 assert.equal(manifest.version,proof.version);
 assert.equal(sha(await readFile(join(mount,worker))),expectedWorker);
 assert.equal(sha(await readFile(join(mount,'ui.js'))),proof.ui);
 const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
 manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
 manifest.host_permissions=[];
 manifest.content_scripts=[];
 await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
 const profile=join(run,stage+'-profile');
 if(priorProfile)await cp(priorProfile,profile,{recursive:true});
 const context=await chromium.launchPersistentContext(profile,{headless:true,offline:true,
  executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:920},args:['--disable-background-networking',
   '--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
 contexts.push(context);
 context.setDefaultTimeout(8000);
 const session={stage,chromium:context.browser().version(),worker:expectedWorker,ui:proof.ui,external:[],errors:[]};
 report.sessions.push(session);
 context.on('request',req=>{if(/^https?:/u.test(req.url()))session.external.push(new URL(req.url()).origin);});
 context.on('page',p=>{p.on('pageerror',error=>session.errors.push(error.message));p.on('websocket',socket=>session.external.push(new URL(socket.url()).origin));});
 await context.route(/^https?:/u,route=>route.abort());
 const origin='chrome-extension://'+id+'/';
 const page=await open(context,origin);
 const actual=await page.evaluate(async paths=>Promise.all(paths.map(async path=>{
  const bytes=await (await fetch(chrome.runtime.getURL(path),{cache:'no-store'})).arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 })),[worker,'ui.js']);
 assert.deepEqual(actual,[expectedWorker,proof.ui]);
 return {context,origin,page};
}
const send=(page,op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage(msg),{portraitStudio:1,op,...args});
async function ok(page,op,args){
 const reply=await send(page,op,args);
 assert.equal(reply.ok,true,op+' '+reply.error);
 return reply.data;
}
async function idb(page){
 return page.evaluate(async()=>{
  const req=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await req(indexedDB.open('portrait-studio-v1'));
  try {
   const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
   const result=Object.fromEntries(await Promise.all(names.map(async name=>[name,await req(tx.objectStore(name).getAll())])));
   async function hash(blob){
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
   }
   result.images=await Promise.all(result.images.map(async image=>({id:image.id,blob:await hash(image.blob),thumb:await hash(image.thumb)})));
   return result;
  }finally{db.close();}
 });
}
async function importZip(page,zip,policy){
 const {token}=await ok(page,'backup.uploadBegin',{size:zip.length});
 try{
  for(let offset=0;offset<zip.length;offset+=32768){
   const data=zip.subarray(offset,offset+32768);
   await ok(page,'backup.uploadChunk',{token,offset,data:data.toString('base64')});
  }
  const preview=await ok(page,'backup.inspect',{token});
  const result=await ok(page,'backup.import',{token,policy,restorePreferences:false});
  return {preview,result};
 }finally{await ok(page,'backup.release',{token});}
}


const find=(rows,id)=>rows.find(item=>item.id===id);
const state=page=>ok(page,'state');
const host=(page,request)=>ok(page,'categoryReverse.request',{request});
const raw=(page,request)=>send(page,'categoryReverse.request',{request});
const categoryList=[['white','白模'],['sketch','线稿'],['wardrobe','服装'],['hair','发型'],['makeup','妆容'],
 ['pose','姿态'],['scene','场景'],['prop','道具'],['lighting','光影'],['composition','构图']];
const categoryIds=categoryList.map(([id])=>id);
const targetPrefix='p06:s1:';
const batchPrefix='categoryReverse:v1:batch:';
const attachmentPrefix='categoryReverse:v1:output:';
async function checkpoint(page){
 return {rows:await idb(page),settings:await page.evaluate(()=>chrome.storage.local.get(['draft','prefs','referenceDraftRevision','colorRevision']))};
}
async function verify(name,body){
 console.log(name+' running');
 try{report.checks[name]={passed:true,...await body()};console.log(name+' passed');}
 catch(error){report.checks[name]={passed:false,error:error.stack??String(error)};console.error(name+' '+error.message);}
}
async function until(fn,description){
 for(let i=0;i<100;i++){
  const result=await fn();if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 throw Error('等待实际受信操作超时 '+description);
}
async function png(page,color){
 return Buffer.from(await page.evaluate(tint=>{
  const cv=document.createElement('canvas');cv.width=52;cv.height=36;
  const ctx=cv.getContext('2d');ctx.fillStyle=tint;ctx.fillRect(0,0,52,36);
  ctx.fillStyle='#f9db8d';ctx.fillRect(9,3,19,14);return cv.toDataURL('image/png').split(',')[1];
 },color),'base64');
}
async function add(page,name,color,setDraft=false){
 const bytes=await png(page,color);
 return {...await ok(page,'asset.add',{dataUrl:'data:image/png;base64,'+bytes.toString('base64'),name,setDraft}),name,bytes};
}
async function testPatch(page,kind,payload){
 return page.evaluate(async({kind,payload})=>{
  const get=q=>new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
  const db=await get(indexedDB.open('portrait-studio-v1'));
  try{
   const names=kind==='classification-fixture'?['meta','assets']:kind==='old-jobs'?['jobs']:['meta'];
   const tx=db.transaction(names,'readwrite');
   const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   if(kind==='old-jobs')for(const row of payload)tx.objectStore('jobs').put(row);
   if(kind==='classification-fixture'){
    const assets=tx.objectStore('assets'),meta=tx.objectStore('meta');
    const asset=await get(assets.get(payload.assetId));
    asset.categoryReverseMaterial={key:payload.materialKey,referenceOnly:false};
    assets.put(asset);
    meta.put({id:payload.materialKey,value:payload.material});
    meta.put({id:payload.grantKey,value:payload.grant});
   }
   if(kind==='grant-revoke'){
    const meta=tx.objectStore('meta');
    const row=await get(meta.get(payload.grantKey));
    row.value={...row.value,grantRevision:row.value.grantRevision+1,scopes:['localPreview']};
    meta.put(row);
   }
   if(kind==='old-output'){
    const meta=tx.objectStore('meta'),row=await get(meta.get(payload.outputKey));
    delete row.value.trace;meta.put(row);
   }
   if(kind==='unexecuted-history'){
    const meta=tx.objectStore('meta'),row=await get(meta.get(payload.batchKey));
    row.value.batch.children.push({categoryId:'hair',childId:'p03-legacy-unexecuted',outputSetId:'p03-legacy-empty-set',attempts:[]});
    meta.put(row);
   }
   if(kind==='old-batch'){
    const meta=tx.objectStore('meta'),batch=await get(meta.get(payload.batchKey));
    const attempt=batch.value.batch.children[0].attempts[0];
    for(const key of ['quoted','charged','unit'])delete attempt[key];
    meta.put(batch);
   }
   await done;
  }finally{db.close();}
 },{kind,payload});
}
async function instrument(page){
 // The real RPC executes normally. A selected response can be held before its UI delivery.
 await page.evaluate(()=>{
  const runtime=chrome.runtime,original=runtime.sendMessage.bind(runtime);
  const state={entries:[],hold:null};
  window.p03Scope=state;
  runtime.sendMessage=async(message,...rest)=>{
   const key=message?.op==='categoryReverse.request'?message.request.op:message?.op;
   const watched=message?.op==='categoryReverse.request'||key==='asset.add';
   const current=state.hold?.key===key?state.hold:null;
   if(current)state.hold=null;
   if(current?.before){
    state.held={key,request:message.request};
    await new Promise(resolve=>{state.unblock=resolve;});
   }
   const reply=await original(message,...rest);
   if(watched)state.entries.push({key,request:key==='asset.add'?{name:message.name,setDraft:message.setDraft}:message.request,reply});
   if(current&&!current.before){
    state.held={key,reply,request:message.request};
    await new Promise(resolve=>{state.unblock=resolve;});
   }
   return reply;
  };
 });
}
const log=page=>page.evaluate(()=>window.p03Scope.entries);
const hold=(page,key)=>page.evaluate(key=>{window.p03Scope.held=null;window.p03Scope.hold={key};},key);
const held=(page,key)=>page.waitForFunction(key=>window.p03Scope?.held?.key===key,key).then(()=>page.evaluate(()=>window.p03Scope.held));
const release=page=>page.evaluate(()=>window.p03Scope.unblock());
const uiPreview=panel=>label(panel,'预检调用及费用');
function routes(page){
 const entry=label(page,'分类反推').first();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 const shown=panel.locator('.category-reverse-source figcaption');
 const current=()=>label(panel,'使用当前样片').click();
 const preview=()=>uiPreview(panel).click();
 async function open(){await entry.click();await panel.waitFor();}
 async function close(){
  if(await page.getByRole('dialog',{name:'确认运行离线任务',exact:true}).isVisible())await page.keyboard.press('Escape');
  if(await panel.isVisible())await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
 }
 async function library(id){
  await label(panel,'从资产库选择').click();
  const picker=page.getByRole('dialog',{name:'选择分类反推来源',exact:true});
  await picker.locator('[data-source-id="'+id+'"]').click();
  await picker.waitFor({state:'detached'});
 }
 async function ensureSource(name){
  await shown.getByText(name,{exact:true}).waitFor();
 }
 function preflight(){return label(panel,'核对离线任务');}
 return {panel,open,close,library,current,preview,preflight,ensureSource};
}
async function observedPreview(page,panel){
 const before=(await log(page)).length;
 await uiPreview(panel).click();
 const result=await until(async()=>(await log(page)).slice(before).find(item=>item.key==='preview'),'面板真实预检');
 await until(()=>uiPreview(panel).isEnabled(),'预检界面处理完毕');
 return result;
}
function oldJobs(a,b,template){
 const old=(id,which,text,n,recipe)=>({id,groupId:'p03-a-legacy-'+id,kind:'reverse',status:'done',stage:'旧档',
  index:0,createdAt:n,updatedAt:n,resultIds:[],reversePrompt:text,
  snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'',variables:{},preserve:[],sourceId:which,
   ...(recipe?{reverseTemplate:recipe}:{})}});
 const historical={id:template.id,name:'旧档冻结配方',version:template.version};
 return [old('legacy-a-unknown',a,'既有甲任务原文 · 配方未记录',100),old('legacy-a-recorded',a,'同图另一原任务正文',200,historical),
  old('legacy-b',b,'乙图既有独立任务正文',300,historical)];
}
const previewInput=(sourceAssetId,recipe)=>({op:'preview',sourceAssetId,categories:[],overrides:{},
 globalMode:'image',includeOverallPrompt:true,selectedRecipe:recipe?{recipeId:recipe.id,revision:recipe.version,variables:{}}:null});
const confirmWith=(page,preview,operationId=crypto.randomUUID())=>raw(page,{op:'start',previewId:preview.previewId,
 previewDigest:preview.previewDigest,operationId});
async function localWhole(page,r){
 const since=(await log(page)).length;
 await r.preview();
 await r.preflight().waitFor();
 const checked=(await log(page)).slice(since).find(row=>row.key==='preview');
 assert.deepEqual(checked.request.categories,[]);assert.deepEqual(checked.request.overrides,{});
 assert.deepEqual(checked.reply.data.rows.map(row=>[row.id,row.mode]),[['overall','text']]);
 await r.preflight().click();
 const confirm=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await label(confirm,'确认运行离线任务').click();
 const actual=await until(async()=>(await log(page)).slice(since).find(row=>row.key==='start'),'已完成整体现成离线调用');
 assert.equal(actual.reply.ok,true,actual.reply.error);
 const batch=actual.reply.data;
 assert.deepEqual(batch.children.map(c=>c.categoryId),['overall']);
 assert.equal(batch.children[0].attempts.length,1);
 assert.equal(batch.children[0].attempts[0].state,'succeeded');
 return {batch,preview:checked,start:actual.request};
}
async function createP06(peer,name){
 await label(peer,'创作草稿').first().click();
 const dialog=peer.getByRole('dialog',{name:'创作草稿',exact:true});
 await dialog.getByLabel('草稿名称').fill(name);
 await label(dialog,'新建草稿').click();
 const id=await until(async()=>{
  const selected=await dialog.getByLabel('打开草稿').inputValue();
  const choices=await ok(peer,'draft.target',{request:{op:'list'}});
  return choices.find(item=>item.draftId===selected&&item.name===name)?.draftId;
 },'P06 同图独立稿');
 await peer.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 return id;
}
try{
 const lab=await launch('p03'),{page,context,origin}=lab;
 const a=await add(page,'P03 A 当前主样片','#3c7dc1',true);
 const b=await add(page,'P03 A 资产库来源','#b94592');
 const c=await add(page,'P03 A 权利样片','#8276bb');
 const peer=await open(context,origin);
 await importZip(peer,formalZip,'keep');
 const pref=(await state(peer)).prefs.quick;
 const recipe=(await state(peer)).templates.find(row=>row.id===pref.reverseTemplateId&&row.kind==='reverse');
 assert.ok(recipe);
 const ids=[await createP06(peer,'P03 独立甲稿'),await createP06(peer,'P03 同图乙稿')];
 assert.notEqual(ids[0],ids[1]);
 await testPatch(peer,'old-jobs',oldJobs(a.id,b.id,recipe));
 const fixture=await checkpoint(peer);
 const recent=fixture.rows.assets.find(row=>row.kind==='result'&&!row.deletedAt&&fixture.rows.creations.some(work=>work.assetId===row.id));
 assert.ok(recent);
 await page.reload();
 await instrument(page);
 const r=routes(page),p=r.panel;
 if(stock){
  await verify('P03-A-stock-no-dispatch-and-readonly-history',async()=>{
   await r.open();
   try{
    const before=await checkpoint(peer);
    await r.current();await r.ensureSource(a.name);
    await p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
    const checked=await observedPreview(page,p);
    assert.deepEqual(checked.request.categories,[]);
    assert.deepEqual(checked.request.overrides,{});
    assert.deepEqual(checked.reply.data.rows.map(row=>[row.id,row.mode]),[['overall','text']]);
    assert.equal(checked.reply.data.canDispatch,false);
    assert.equal(checked.reply.data.totalCost,null);
    assert.equal(checked.reply.data.unit,null);
    await p.getByText('当前不可派发',{exact:true}).waitFor();
    await p.getByText('本次计量 未知',{exact:true}).waitFor();
    assert.equal(await r.preflight().count(),0);
    await label(p,'提示词结果').click();
    const selection=p.getByRole('combobox',{name:'已有反推记录',exact:true});
    await selection.selectOption('legacy-a-unknown');
    await p.getByText('既有甲任务原文 · 配方未记录',{exact:true}).waitFor();
    await p.getByText('原配方未记录',{exact:true}).waitFor();
    assert.equal((await log(page)).some(row=>row.key==='start'),false);
    assert.deepEqual(await checkpoint(peer),before);
    return {requested:checked.request,reply:checked.reply.data,originalHistoryJob:'legacy-a-unknown',
     hostStartCalls:0,persistentWrites:0};
   }finally{await r.close();}
  });
 }else if(mode==='--late-request-only'){
 await verify('P03-A-delayed-preview-ingress-preserves-newer-confirmed-source',async()=>{
  await r.open();
  try{
   const before=await checkpoint(peer);
   await r.current();await r.ensureSource(a.name);
   await p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
   await page.evaluate(()=>{window.p03Scope.hold={key:'preview',before:true};});
   await r.preview();
   const original=await held(page,'preview');
   assert.equal(original.request.sourceAssetId,a.id);
   assert.ok(original.request.intentId);
   await r.library(b.id);await r.ensureSource(b.name);
   const newer=await observedPreview(page,p);
   assert.equal(newer.request.sourceAssetId,b.id);
   assert.notEqual(newer.request.intentId,original.request.intentId);
   assert.equal(newer.reply.data.canDispatch,true);
   await r.preflight().waitFor();
   await until(async()=>(await log(page)).find(row=>row.key==='invalidate-preview'&&row.request.intentId===original.request.intentId),'甲稿原意图已失效');
   await release(page);
   const late=await until(async()=>(await log(page)).find(row=>row.key==='preview'&&row.request.intentId===original.request.intentId),'晚到原请求实际回执');
   await r.ensureSource(b.name);
   await r.preflight().click();
   const confirm=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
   await label(confirm,'确认运行离线任务').click();
   const start=await until(async()=>(await log(page)).find(row=>row.key==='start'),'乙稿正常批准实际回执');
   report.delayedIngress={oldIntent:original.request.intentId,newIntent:newer.request.intentId,sourceA:a.id,sourceB:b.id,
    late:late.reply,start};
   assert.equal(start.request.previewId,newer.reply.data.previewId);
   const after=await checkpoint(peer);
   assert.deepEqual(after.rows.jobs,before.rows.jobs);
   assert.deepEqual(after.rows.meta.filter(row=>row.id.startsWith(targetPrefix)),before.rows.meta.filter(row=>row.id.startsWith(targetPrefix)));
   assert.deepEqual(after.settings,before.settings);
   const oldList=await host(peer,{op:'list',sourceAssetId:a.id}),newList=await host(peer,{op:'list',sourceAssetId:b.id});
   report.delayedIngress={...report.delayedIngress,oldBatchCount:oldList.length,newBatchCount:newList.length};
   assert.equal(late.reply.ok,false);
   assert.match(late.reply.error,/选项已变化|预检|失效/);
   assert.equal(start.reply.ok,true,start.reply.error);
   assert.deepEqual(start.reply.data.children.map(row=>row.categoryId),['overall']);
   assert.equal(oldList.length,0);
   assert.equal(newList.length,1);
   return {...report.delayedIngress,p06Writes:0};
  }finally{await r.close();}
 });
 }else{

 await verify('P03-A-01-four-entry-and-late-local-upload',async()=>{
  await r.open();
  const before=await checkpoint(peer);
  await r.current();await r.ensureSource(a.name);
  await p.getByRole('combobox',{name:'最近成片',exact:true}).selectOption(recent.id);
  await r.ensureSource(recent.name);
  await r.library(b.id);await r.ensureSource(b.name);
  await r.current();await r.ensureSource(a.name);
  const staged=await png(page,'#7480ec'),name='P03 A 只在面板的本地图.png';
  await p.locator('input[type=file]').setInputFiles({name,mimeType:'image/png',buffer:staged});
  await r.ensureSource(name);
  assert.deepEqual(await checkpoint(peer),before);
  await p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  const previous=(await log(page)).filter(row=>row.key==='preview').length;
  await r.preview();
  await p.getByText('临时本地图没有持久来源编号，仅供预览。').waitFor();
  assert.equal((await log(page)).filter(row=>row.key==='preview').length,previous);
  await hold(page,'asset.add');
  await label(p,'保存为样片并用作本次来源').click();
  try{
   const upload=await held(page,'asset.add');
   assert.equal(upload.reply.ok,true,upload.reply.error);
   await r.library(b.id);await r.ensureSource(b.name);
   await release(page);
   await p.locator('input[type=file]').setInputFiles({name:'P03 A 明确保存并预检.png',mimeType:'image/png',buffer:await png(page,'#c3ad56')});
   await p.getByText('P03 A 明确保存并预检.png',{exact:true}).waitFor();
   await label(p,'保存为样片并用作本次来源').click();
   await label(p,'保存为样片并用作本次来源').waitFor({state:'detached'});
   const checked=await observedPreview(page,p);
   assert.equal(checked.reply.ok,true,checked.reply.error);
   const after=await checkpoint(peer);
   assert.notEqual(checked.request.sourceAssetId,b.id);
   assert.equal(find(after.rows.assets,checked.request.sourceAssetId).name,'P03 A 明确保存并预检.png');
   assert.ok(find(after.rows.assets,upload.reply.data.id));
   assert.deepEqual(after.rows.jobs,before.rows.jobs);
   const uploadIds=[upload.reply.data.id,checked.request.sourceAssetId];
   const newIndex=after.rows.meta.filter(row=>row.id.startsWith('source-v2:')&&uploadIds.includes(row.value));
   assert.deepEqual(newIndex.map(row=>row.value).sort(),uploadIds.sort());
   assert.deepEqual(after.rows.meta.filter(row=>!newIndex.includes(row)),before.rows.meta);
   assert.deepEqual(after.settings,before.settings);
   assert.equal((await state(peer)).draft.sourceId,a.id);
   return {sourceIds:[a.id,b.id,recent.id,checked.request.sourceAssetId],lateLocalId:upload.reply.data.id,
    temporaryHostPreview:0,existingP06Drafts:ids,jobDelta:0};
  }finally{await r.close();}
 });

 await verify('P03-A-03-04-ten-classes-explicit-equivalent-and-session-only',async()=>{
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   const before=await checkpoint(peer);
   for(const [,name] of categoryList)await p.getByRole('checkbox',{name,exact:true}).check();
   await label(p,'高级选项').click();
   const hair=p.getByRole('combobox',{name:'发型输出方式',exact:true});
   await hair.selectOption('image');
   const initial=await observedPreview(page,p);
   assert.deepEqual(initial.request.categories,categoryIds);
   assert.equal(initial.request.globalMode,'image');
   assert.deepEqual(initial.request.overrides,{hair:'image'});
   assert.deepEqual(initial.reply.data.rows.map(row=>[row.id,row.mode,row.explicit]),categoryIds.map(id=>[id,'image',id==='hair']));
   await label(p,'收起高级选项').click();
   await p.getByRole('radio',{name:'图文输出',exact:true}).check();
   const changed=await observedPreview(page,p);
   assert.deepEqual(changed.reply.data.rows.map(row=>[row.id,row.mode]),categoryIds.map(id=>[id,id==='hair'?'image':'both']));
   await p.getByRole('checkbox',{name:'发型',exact:true}).uncheck();
   const unselected=await observedPreview(page,p);
   assert.deepEqual(unselected.request.overrides,{});
   assert.ok(!unselected.request.categories.includes('hair'));
   await p.getByRole('checkbox',{name:'发型',exact:true}).check();
   await label(p,'高级选项').click();
   assert.equal(await hair.inputValue(),'image');
   await label(p,'恢复全局').click();
   await p.getByRole('radio',{name:'仅提示词',exact:true}).check();
   const reset=await observedPreview(page,p);
   assert.deepEqual(reset.request.overrides,{});
   assert.deepEqual(reset.reply.data.rows.map(row=>[row.id,row.mode]),categoryIds.map(id=>[id,'text']));
   assert.deepEqual(await checkpoint(peer),before);
   await r.close();await r.open();
   assert.equal(await p.getByRole('checkbox',{name:'发型',exact:true}).isChecked(),false);
   assert.equal(await p.getByRole('radio',{name:'仅图片',exact:true}).isChecked(),true);
   assert.deepEqual(await checkpoint(peer),before);
   return {initial,changed,unselected,reset,workbenchWrites:0,closedSessionRestoredDefaults:true};
  }finally{await r.close();}
 });

 await verify('P03-A-06-preflight-source-away-and-back-ignores-old-reply',async()=>{
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
   const before=await checkpoint(peer);
   await hold(page,'preview');await r.preview();
   const receipt=await held(page,'preview');
   assert.equal(receipt.reply.data.canDispatch,true);
   await r.library(b.id);await r.ensureSource(b.name);
   await r.current();await r.ensureSource(a.name);
   await release(page);
   await until(()=>uiPreview(p).isEnabled(),'预检异步返回完毕');
   const revived=await r.preflight().isVisible();
   report.previewRace={sourceA:a.id,sourceB:b.id,request:receipt.request,oldPreviewId:receipt.reply.data.previewId,revived};
   assert.deepEqual(await checkpoint(peer),before);
   assert.equal(revived,false,'原预检回执不应在切源再切回后复活');
   const rejected=await confirmWith(page,receipt.reply.data);
   assert.equal(rejected.ok,false,'宿主不得接受失效的原预检凭证');
   assert.deepEqual(await checkpoint(peer),before);
   report.previewRace.rejected=rejected;
   await r.preview();await r.preflight().waitFor();
   return {...report.previewRace,replacementReady:true};
  }finally{await r.close();}
 });

 await verify('P03-A-05-06-host-missing-expired-revoked-and-stale-recipe',async()=>{
  const wrongSource=await host(peer,previewInput('p03-missing-synthetic-image',recipe));
  const noRecipe=await host(peer,previewInput(a.id));
  assert.equal(wrongSource.canDispatch,false);assert.equal(noRecipe.canDispatch,false);
  assert.equal(wrongSource.totalCost,null);assert.equal(noRecipe.totalCost,null);
  const valid=await host(peer,previewInput(b.id,recipe));
  assert.equal(valid.canDispatch,true);
  const worker=context.serviceWorkers().find(worker=>worker.url().endsWith('/background.js'))??await context.waitForEvent('serviceworker');
  let expired;
  const beforeExpiry=await checkpoint(peer);
  await worker.evaluate(()=>{self.p03OriginalClock=Date.now;Date.now=()=>self.p03OriginalClock()+6*60_000;});
  try{expired=await confirmWith(peer,valid);}
  finally{await worker.evaluate(()=>{Date.now=self.p03OriginalClock;delete self.p03OriginalClock;});}
  assert.equal(expired.ok,false);assert.match(expired.error,/过期|预检无效|已失效/);
  assert.deepEqual(await checkpoint(peer),beforeExpiry);
  const toRecycle=await host(peer,previewInput(b.id,recipe));
  const beforeBatches=fixture.rows.meta.filter(row=>row.id.startsWith(batchPrefix));
  await ok(peer,'asset.update',{ids:[b.id],patch:{deletedAt:3}});
  let removed;
  try{
   const retired=await checkpoint(peer);
   removed=await confirmWith(peer,toRecycle);
   assert.equal(removed.ok,false);
   assert.deepEqual(await checkpoint(peer),retired);
  }finally{await ok(peer,'asset.update',{ids:[b.id],patch:{deletedAt:null}});}
  const localRecipe=await ok(peer,'template.save',{template:{...recipe,id:undefined,name:'P03 预检合成版本'}});
  const beforeVersion=await host(peer,previewInput(a.id,localRecipe));
  assert.equal(beforeVersion.canDispatch,true);
  await ok(peer,'template.save',{template:{...localRecipe,instruction:localRecipe.instruction+'\nP03 第二版'}});
  const mutated=await checkpoint(peer);
  const staleRecipe=await confirmWith(peer,beforeVersion);assert.equal(staleRecipe.ok,false);
  assert.deepEqual(await checkpoint(peer),mutated);
  const out='p03-a-local-permission-fixture',grantKey='category-reverse:grant:'+out,materialKey='category-reverse:material:'+out+':1';
  const source=(await state(peer)).assets.find(row=>row.id===a.id);
  const grant={outputId:out,outputRevision:1,sourceId:a.id,sourceRevision:source.createdAt,grantRevision:1,scopes:['localPreview','modelSend']};
  await testPatch(peer,'classification-fixture',{assetId:c.id,materialKey,grantKey,grant,
   material:{...grant,track:'image',assetId:c.id,listed:true,outputSetId:'p03-licensed-set',categoryId:'white',callId:'p03-fixture-call',
    attemptId:'p03-fixture-attempt',digest:find((await idb(peer)).images,c.id).blob,revision:1}});
  const beforeRevoke=await host(peer,previewInput(c.id,recipe));assert.equal(beforeRevoke.canDispatch,true);
  await testPatch(peer,'grant-revoke',{grantKey});
  const noLonger=await checkpoint(peer);
  const revoked=await confirmWith(peer,beforeRevoke);assert.equal(revoked.ok,false);
  const next=await host(peer,previewInput(c.id,recipe));
  assert.equal(next.canDispatch,false);assert.equal(next.totalCost,null);
  assert.deepEqual(await checkpoint(peer),noLonger);
  assert.deepEqual(noLonger.rows.meta.filter(row=>row.id.startsWith(batchPrefix)),beforeBatches);
  return {wrongSource,noRecipe,expired,removed,staleRecipe,revoked,afterRevocation:next,noBatchOrJobCreated:true};
 });

 let first,second;
 await verify('P03-A-05-overall-zero-categories-and-p06-isolation',async()=>{
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
   const before=await checkpoint(peer);
   first=await localWhole(page,r);
   second=await localWhole(page,r);
   assert.notEqual(first.batch.batchId,second.batch.batchId);
   const after=await checkpoint(peer);
   assert.deepEqual(after.rows.meta.filter(row=>row.id.startsWith(targetPrefix)),before.rows.meta.filter(row=>row.id.startsWith(targetPrefix)));
   assert.deepEqual(after.rows.jobs,before.rows.jobs);assert.deepEqual(after.rows.assets,before.rows.assets);assert.deepEqual(after.settings,before.settings);
   assert.equal(after.rows.meta.filter(row=>row.id.startsWith(batchPrefix)).length,before.rows.meta.filter(row=>row.id.startsWith(batchPrefix)).length+2);
   for(const entry of [first,second]){
    const original=await host(peer,{op:'query-operation',operationId:entry.start.operationId});
    assert.equal(original.batchId,entry.batch.batchId);
   }
   return {activeLegacySource:(await state(peer)).draft.sourceId,independentP06Ids:ids,first,second,ordinaryJobDelta:0,p06Writes:0};
  }finally{await r.close();}
 });

 await verify('P03-A-history-same-asset-two-original-jobs-no-write',async()=>{
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await label(p,'提示词结果').click();
   const selection=p.getByRole('combobox',{name:'已有反推记录'});
   await selection.waitFor();
   const before=await checkpoint(peer);
   const discovered=await selection.locator('option').evaluateAll(items=>items.map(item=>item.value));
   assert.deepEqual(discovered,['legacy-a-recorded','legacy-a-unknown']);
   await selection.selectOption('legacy-a-unknown');
   await p.getByText('原配方未记录',{exact:true}).waitFor();
   await p.getByText('既有甲任务原文 · 配方未记录',{exact:true}).waitFor();
   await selection.selectOption('legacy-a-recorded');
   await p.getByText('同图另一原任务正文',{exact:true}).waitFor();
   await r.library(b.id);await r.ensureSource(b.name);
   await p.getByText('乙图既有独立任务正文',{exact:true}).waitFor();
   assert.deepEqual(await selection.locator('option').evaluateAll(items=>items.map(item=>item.value)),['legacy-b']);
   assert.equal(await p.getByText('同图另一原任务正文',{exact:true}).count(),0);
   assert.deepEqual(await checkpoint(peer),before);
   return {aJobIds:discovered,bJobIds:['legacy-b'],missingRecipe:'原配方未记录',persistentWrites:0};
  }finally{await r.close();}
 });

 await verify('P03-A-history-late-output-does-not-cross-batch',async()=>{
  assert.ok(first&&second,'two confirmed synthetic history records prerequisite');
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await label(p,'提示词结果').click();
   const select=p.getByRole('combobox',{name:'离线批次',exact:true});
   await select.waitFor();
   const before=await checkpoint(peer);
   await select.selectOption(first.batch.batchId);
   await hold(page,'output-read');
   await label(p,'查看文字结果').click();
   const resolved=await held(page,'output-read');
   const expected=first.batch.children[0].attempts[0].outputId;
   assert.equal(resolved.reply.data.outputId,expected);
   await select.selectOption(second.batch.batchId);
   await release(page);
   await until(()=>label(p,'查看文字结果').isEnabled(),'历史读取结束');
   const leaked=await p.locator('[data-output-id="'+expected+'"]').isVisible();
   report.batchRace={oldBatch:first.batch.batchId,newBatch:second.batch.batchId,oldOutput:expected,visibleOnWrongBatch:leaked};
   assert.deepEqual(await checkpoint(peer),before);
   assert.equal(leaked,false,'旧批次迟到结果不能显示于同图的新批次');
   await label(p,'查看文字结果').click();
   await p.locator('[data-output-id="'+second.batch.children[0].attempts[0].outputId+'"]').waitFor();
   return {...report.batchRace,secondResultOpens:true,persistentWrites:0};
  }finally{await r.close();}
 });

 await verify('P03-A-history-legacy-batch-omitted-measurement-unknown',async()=>{
  assert.ok(first);
  await testPatch(peer,'old-batch',{batchKey:batchPrefix+first.batch.batchId});
  const before=await checkpoint(peer);
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await label(p,'提示词结果').click();
   const select=p.getByRole('combobox',{name:'离线批次',exact:true});
   await select.selectOption(first.batch.batchId);
   const attempt=p.locator('.category-reverse-runs [data-category=overall] [data-track=text]');
   await attempt.waitFor();
   const visible=await attempt.innerText();
   report.missingMeasurement={batchId:first.batch.batchId,visible};
   assert.deepEqual(await checkpoint(peer),before);
   assert.doesNotMatch(visible,/undefined|NaN|(?:报价|已记)\s+0(?:\D|$)/);
   assert.match(visible,/未知|未记录|待核对/);
   return {...report.missingMeasurement,persistentWrites:0};
  }finally{await r.close();}
 });

 await verify('P03-A-history-old-output-without-trace-keeps-known-text',async()=>{
  assert.ok(second);
  const chosen=second.batch.children[0].attempts[0].outputId;
  const outputKey=attachmentPrefix+chosen;
  const original=find((await checkpoint(peer)).rows.meta,outputKey).value;
  await testPatch(peer,'old-output',{outputKey});
  const before=await checkpoint(peer);
  const answer=await raw(peer,{op:'output-read',sourceAssetId:a.id,outputId:chosen,outputRevision:1});
  report.missingTrace={outputId:chosen,reply:answer};
  assert.deepEqual(await checkpoint(peer),before);
  assert.equal(answer.ok,true,answer.error);
  assert.equal(answer.data.text,original.text);
  assert.deepEqual(answer.data.trace.map(row=>row.status),['legacy-missing','legacy-missing','legacy-missing']);
  assert.ok(answer.data.trace.every(row=>row.text===undefined));
  return {...report.missingTrace,persistentWrites:0};
 });

 await verify('P03-A-history-empty-attempt-not-executed',async()=>{
  assert.ok(first);
  await testPatch(peer,'unexecuted-history',{batchKey:batchPrefix+first.batch.batchId});
  const before=await checkpoint(peer);
  await r.open();
  try{
   await r.current();await r.ensureSource(a.name);
   await label(p,'分类素材').click();
   const panel=p.locator('.category-reverse-runs [data-category=hair]');
   await panel.waitFor();
   const visible=await panel.innerText();
   report.unexecuted={batchId:first.batch.batchId,visible};
   assert.deepEqual(await checkpoint(peer),before);
   assert.match(visible,/未执行/);
   assert.doesNotMatch(visible,/成功|已记|结果待核对/);
   assert.equal(await panel.getByRole('button',{name:/查看.*结果/}).count(),0);
   return {...report.unexecuted,persistentWrites:0};
  }finally{await r.close();}
 });
 }
 await peer.close();
 assert.ok(report.sessions.every(item=>!item.external.length&&!item.errors.length));
 if(Object.values(report.checks).some(item=>!item.passed))process.exitCode=1;
}catch(error){report.failure=error.stack??String(error);process.exitCode=1;}
finally{
 for(const context of contexts.reverse())await context.close();
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
 if(report.failure)console.error(report.failure);
}
