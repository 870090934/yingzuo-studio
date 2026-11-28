import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofPath,lab,mode]=process.argv.slice(2);
assert.ok(proofPath&&lab&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
assert.ok(mode===undefined||mode==='--stock');
const stock=mode==='--stock';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const proof=JSON.parse(await readFile(proofPath,'utf8'));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
const expectedWorker=stock?proof.productWorker:proof.worker;
const root=resolve(lab);
assert.match(root,/^D:\\/iu);
await mkdir(root,{recursive:true});
const run=await mkdtemp(join(root,'scope-'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const report={commit:proof.commit,mode:stock?'stock':'offline-fixture',unit:stock?null:'本地合成单位',sessions:[],checks:{}};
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

const state=page=>ok(page,'state');
const request=(page,data)=>ok(page,'categoryReverse.request',{request:data});
const raw=(page,data)=>send(page,'categoryReverse.request',{request:data});
const list=(page,sourceAssetId)=>request(page,{op:'list',sourceAssetId});
const marker='categoryReverse:v1:';
const last=(child,track)=>child.attempts.filter(a=>a.track===track).at(-1);
const getBatch=async(page,sourceId,id)=>(await list(page,sourceId)).find(row=>row.batchId===id);
async function until(fn,name){
 for(let i=0;i<140;i++){
  const value=await fn();if(value)return value;
  await new Promise(resolve=>setTimeout(resolve,55));
 }
 throw Error('未等到实际状态 '+name);
}
async function verify(name,fn){
 console.log(name+' running');
 try{report.checks[name]={passed:true,...await fn()}; console.log(name+' passed');}
 catch(error){report.checks[name]={passed:false,error:error.stack??String(error)};console.error(name+' '+error.message);}
}
async function add(page,name,tint,setDraft=false){
 const dataUrl=await page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=39;canvas.height=44;
  const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,39,44);
  ctx.fillStyle='#e3c895';ctx.fillRect(7,5,13,25);return canvas.toDataURL('image/png');
 },tint);
 return {...await ok(page,'asset.add',{dataUrl,name,setDraft}),name};
}
async function snapshot(page){
 return {rows:await idb(page),prefs:await page.evaluate(()=>chrome.storage.local.get(['draft','prefs','colorRevision','referenceDraftRevision']))};
}
function unaffected(before,after){
 for(const name of Object.keys(before.rows).filter(name=>name!=='meta'))assert.deepEqual(after.rows[name],before.rows[name],name);
 assert.deepEqual(after.prefs,before.prefs);
 assert.deepEqual(after.rows.meta.filter(row=>!row.id.startsWith(marker)&&!row.id.startsWith('category-reverse:grant:')),
  before.rows.meta.filter(row=>!row.id.startsWith(marker)&&!row.id.startsWith('category-reverse:grant:')));
}
async function instrument(page){
 await page.evaluate(()=>{
  const runtime=chrome.runtime,original=runtime.sendMessage.bind(runtime);
  const taps={rows:[],held:null,rule:null};
  window.p03b=taps;
  runtime.sendMessage=async(message,...rest)=>{
   if(message?.op!=='categoryReverse.request')return original(message,...rest);
   const request=message.request,rule=taps.rule?.op===request.op?taps.rule:null;
   if(rule)taps.rule=null;
   const reply=await original(message,...rest);
   taps.rows.push({request,reply});
   if(rule?.kind==='drop')throw Error('P03-B 本地测试夹具丢弃真实回包');
   if(rule?.kind==='hold'){
    taps.held={request,reply};
    await new Promise(resolve=>{taps.release=resolve;});
   }
   return reply;
  };
 });
}
const events=page=>page.evaluate(()=>window.p03b.rows);
const arm=(page,op,kind)=>page.evaluate(({op,kind})=>{window.p03b.held=null;window.p03b.rule={op,kind};},{op,kind});
const held=page=>page.waitForFunction(()=>!!window.p03b.held).then(()=>page.evaluate(()=>window.p03b.held));
const release=page=>page.evaluate(()=>window.p03b.release());
const journal=(page,id)=>page.evaluate(id=>localStorage.getItem('yingzuo.category-reverse-operation.'+id),id);
async function observed(page,op,at=0){
 return until(async()=>(await events(page)).slice(at).find(row=>row.request.op===op),op);
}
async function secondWindow(ctx,url){
 const signal=ctx.context.waitForEvent('page');
 await ctx.page.evaluate(url=>chrome.windows.create({url,type:'normal',focused:false}),url);
 const peer=await signal;
 await peer.waitForURL(url);
 await label(peer,'分类反推').first().waitFor();
 return peer;
}
function ui(page){
 const p=page.getByRole('dialog',{name:'分类反推',exact:true});
 const runs=p.locator('.category-reverse-runs');
 const batch=runs.getByRole('combobox',{name:'离线批次',exact:true});
 const retry=text=>page.getByRole('dialog',{name:'确认仅重试'+text,exact:true});
 const track=(category,kind)=>runs.locator('[data-category="'+category+'"] [data-track="'+kind+'"]');
 async function open(){
  await label(page,'分类反推').first().click();
  await label(p,'使用当前样片').click();
  await p.locator('.category-reverse-source figcaption').waitFor();
 }
 async function close(){
  for(const dialog of [retry('文字'),retry('图片'),page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),p]){
   if(await dialog.isVisible()){await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});}
  }
 }
 async function select(id){await batch.selectOption(id);assert.equal(await batch.inputValue(),id);}
 async function previewCategory(name,modeLabel){
  await p.getByRole('checkbox',{name,exact:true}).check();
  await p.getByRole('radio',{name:modeLabel,exact:true}).check();
  const index=(await events(page)).length;
  await label(p,'预检调用及费用').click();
  return observed(page,'preview',index);
 }
 async function launchCategory(name,modeLabel){
  const checked=await previewCategory(name,modeLabel);
  assert.equal(checked.reply.data.canDispatch,true,checked.reply.error);
  const index=(await events(page)).length;
  await label(p,'核对离线任务').click();
  await label(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
  return {checked,index};
 }
 return {p,runs,batch,retry,track,open,close,select,previewCategory,launchCategory};
}
function identity(batch,child,attempt){
 return {batchId:batch.batchId,childId:child.childId,previousAttemptId:attempt.attemptId,callId:attempt.callId,track:attempt.track};
}
async function displayedBytes(ui,category,id){
 await label(ui.track(category,'image'),'查看图片结果').click();
 const image=ui.runs.locator('[data-output-id="'+id+'"] img');
 await image.waitFor();
 const decoded=await image.evaluate(async img=>{await img.decode();return {width:img.naturalWidth,height:img.naturalHeight,url:img.src};});
 assert.ok(decoded.width&&decoded.height);
 return {width:decoded.width,height:decoded.height,digest:sha(Buffer.from(decoded.url.split(',')[1],'base64'))};
}
async function storedOutput(page,outputId){
 return await page.evaluate(async id=>{
  const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const db=await get(indexedDB.open('portrait-studio-v1'));
  try{
   const row=await get(db.transaction('meta').objectStore('meta').get('categoryReverse:v1:output:'+id));
   if(!row?.value?.image)return undefined;
   const bytes=await row.value.image.arrayBuffer();
   const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
   const decoded=await createImageBitmap(row.value.image);
   try{return {digest,width:decoded.width,height:decoded.height};}finally{decoded.close();}
  }finally{db.close();}
 },outputId);
}
async function oldMissingCharge(page,batchId){
 return page.evaluate(async batchId=>{
  const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const db=await get(indexedDB.open('portrait-studio-v1'));
  try{
   const tx=db.transaction('meta','readwrite'),done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const store=tx.objectStore('meta'),row=await get(store.get('categoryReverse:v1:batch:'+batchId));
   const attempt=row.value.batch.children[0].attempts.find(a=>a.track==='text');
   delete attempt.charged;delete attempt.quoted;delete attempt.unit;
   store.put(row);await done;
  }finally{db.close();}
 },batchId);
}
async function seedOldFailed(page,sourceId){
 return page.evaluate(async sourceId=>{
  const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const db=await get(indexedDB.open('portrait-studio-v1'));
  try{
   const tx=db.transaction('meta','readwrite'),done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const store=tx.objectStore('meta');
   const child={childId:'stock-old-child',outputSetId:'stock-old-set',categoryId:'wardrobe',
    attempts:[{track:'text',attemptId:'stock-old-attempt',callId:'stock-old-call',state:'failed',quoted:1,unit:'本地合成单位'}]};
   const batch={batchId:'stock-old-batch',sourceAssetId:sourceId,createdAt:1,children:[child]};
   store.put({id:'categoryReverse:v1:batch:'+batch.batchId,value:{batch,frozen:{selection:{sourceAssetId:sourceId},adapterId:'offline-synthetic',
    calls:[{categoryId:'wardrobe',track:'text',instruction:'既有记录',revision:1}],quotes:[1]}}});
   store.put({id:'categoryReverse:v1:child:'+child.childId,value:batch.batchId});
   await done;
  }finally{db.close();}
 },sourceId);
}
async function originalP06(page,sourceId){
 const r=await ok(page,'draft.target',{request:{op:'create',operationId:crypto.randomUUID(),name:'P03 B 合成稿边界',scope:{kind:'single'},sourceId}});
 assert.ok(r.draftId);
 return r.draftId;
}

async function stockRun(page,source){
 await seedOldFailed(page,source.id);
 const r=ui(page);
 await verify('stock-no-provider-no-retry-and-read-only-legacy',async()=>{
  const before=await snapshot(page);
  await r.open();
  try{
   await r.batch.waitFor();
   const text=r.track('wardrobe','text');
   await text.waitFor();
   const checked=await r.previewCategory('服装','图文输出');
   assert.equal(checked.reply.data.canDispatch,false);
   assert.equal(checked.reply.data.totalCost,null);
   assert.equal(await label(r.p,'核对离线任务').count(),0);
   const oldPreview=label(text,'预检重试文字');
   if(await oldPreview.isVisible()){
    await oldPreview.click();
    const actual=await observed(page,'preview-retry-one');
    assert.equal(actual.reply.ok,false);
   }
   assert.equal(await r.retry('文字').count(),0);
   const writes=(await events(page)).filter(row=>['start','retry-one'].includes(row.request.op));
   assert.deepEqual(writes,[]);
   assert.deepEqual(await snapshot(page),before);
   return {preflight:checked.reply,oldStatus:await text.innerText(),dispatches:0,historyWrites:0};
  }finally{await r.close();}
 });
}
async function offlineRun(lab,source){
 const {context,page,origin}=lab;
 const worker=context.serviceWorkers().find(w=>w.url().endsWith('/background.js'))??await context.waitForEvent('serviceworker');
 const channel=()=>worker.evaluate(()=>self.p03ScopeChannel.events);
 const nextMode=value=>worker.evaluate(mode=>{self.p03ScopeChannel.next=mode;},value);
 const p06id=await originalP06(page,source.id);
 const peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await instrument(peer);
 const r=ui(page),r2=ui(peer);
 let first,second,firstImage,originalImage;
 async function startOnce(r,page,category,mode){
  const {index}=await r.launchCategory(category,mode);
  const created=await observed(page,'start',index);
  assert.equal(created.reply.ok,true,created.reply.error);
  return created.reply.data;
 }

 await verify('B-01-paired-history-real-image-and-original-units',async()=>{
  const before=await snapshot(peer);
  await r.open();
  try{
   first=await startOnce(r,page,'服装','图文输出');
   await r.close();await r.open();
   second=await startOnce(r,page,'服装','图文输出');
   assert.notEqual(first.batchId,second.batchId);
   const child=first.children[0];
   firstImage=last(child,'image');
   assert.equal(firstImage.state,'succeeded');
   assert.equal(last(child,'text').state,'failed');
   assert.deepEqual(child.attempts.map(a=>a.unit),['本地合成单位','本地合成单位']);
   await r.select(first.batchId);
   originalImage=await displayedBytes(r,'wardrobe',firstImage.outputId);
   assert.deepEqual(await storedOutput(peer,firstImage.outputId),originalImage);
   const after=await snapshot(peer);unaffected(before,after);
   return {p06id,batch:first,comparisonBatch:second.batchId,image:originalImage,localUnits:2};
  }finally{await r.close();}
 });

 await verify('B-02-late-retry-preview-must-not-open-on-another-batch',async()=>{
  assert.ok(first&&second);
  await r.open();
  try{
   const before=await snapshot(peer);
   await r.select(first.batchId);
   await arm(page,'preview-retry-one','hold');
   await label(r.track('wardrobe','text'),'预检重试文字').click();
   const delayed=await held(page);
   assert.equal(delayed.reply.ok,true,delayed.reply.error);
   await r.select(second.batchId);
   await release(page);
   await until(()=>label(r.track('wardrobe','text'),'预检重试文字').isEnabled(),'预检迟到后完成');
   const shown=await r.retry('文字').isVisible();
   report.previewBatchRace={oldBatch:first.batchId,newBatch:second.batchId,late:delayed.request,dialogOnWrongBatch:shown};
   assert.deepEqual(await snapshot(peer),before);
   assert.equal(shown,false,'原批预检迟到时不能在新批打开确认');
   return {...report.previewBatchRace,zeroWrites:true};
  }finally{await r.close();}
 });

 let rejected;
 let pendingId;
 await verify('B-04-pending-check-cancel-intent-and-unknown-measurement',async()=>{
  await nextMode('pending');
  await r.open();
  try{
   const pending=await startOnce(r,page,'发型','仅提示词');
   pendingId=pending.batchId;
   const child=pending.children[0],a=last(child,'text');
   assert.equal(a.state,'pendingCheck');assert.equal(a.charged,null);
   await r.select(pending.batchId);
   const track=r.track('hair','text');
   await track.waitFor();
   assert.match(await track.innerText(),/结果待核对.*计量待核对/s);
   assert.equal(await label(track,'预检重试文字').count(),0);
   const at=(await events(page)).length;
   const prior=await channel();
   const cancel=label(track,'取消文字');
   assert.equal(await cancel.count(),1,'待核对原尝试应有取消意图入口');
   await cancel.click();
   const canceled=await observed(page,'cancel',at);
   assert.equal(canceled.reply.ok,true,canceled.reply.error);
   const after=last(canceled.reply.data.children[0],'text');
   assert.equal(after.cancelRequested,true);assert.equal(after.state,'pendingCheck');assert.equal(after.charged,null);
   const pendingText=await track.innerText();
   report.cancelIntent={request:canceled.request,attempt:after,rendered:pendingText};
   assert.doesNotMatch(pendingText,/退款|已取消/);
   const beforeCheck=await snapshot(peer);
   const index=(await events(page)).length;
   await label(track,'核对原尝试').click();
   const review=await observed(page,'check',index);
   assert.equal(review.request.attemptId,a.attemptId);
   assert.equal(last(review.reply.data.children[0],'text').state,'pendingCheck');
   assert.deepEqual(await snapshot(peer),beforeCheck);
   assert.deepEqual((await channel()).slice(prior.length),[{op:'lookup',attemptId:a.attemptId}]);
   assert.match(pendingText,/已请求取消|取消请求|取消意图|已登记取消/);
   return {...report.cancelIntent,check:review.request,lookupDidNotResend:true,pendingNull:true};
  }finally{await r.close();}
 });

 await verify('B-05-late-real-success-while-current-batch-keeps-selection',async()=>{
  assert.ok(pendingId&&second);
  const known=await getBatch(peer,source.id,pendingId),original=last(known.children[0],'text');
  assert.equal(original.state,'pendingCheck');
  const before=await snapshot(peer);
  const prior=await channel();
  await worker.evaluate(attemptId=>{self.p03ScopeChannel.ready.add(attemptId);},original.attemptId);
  await r.open();
  try{
   await r.select(pendingId);
   await arm(page,'check','hold');
   await label(r.track('hair','text'),'核对原尝试').click();
   const delayed=await held(page);
   assert.equal(delayed.reply.ok,true,delayed.reply.error);
   const final=last(delayed.reply.data.children[0],'text');
   assert.equal(final.attemptId,original.attemptId);assert.equal(final.state,'succeeded');
   assert.equal(final.charged,1);assert.equal(final.unit,'本地合成单位');
   await r.select(second.batchId);
   await release(page);
   await until(()=>r.runs.getByRole('button',{name:/^查看.+结果$/}).first().isEnabled(),'检查回执已处理');
   const active=await r.batch.inputValue();
   report.lateCheck={queried:delayed.request,stayedOn:active,desired:second.batchId,lateSuccess:final};
   assert.deepEqual((await channel()).slice(prior.length),[{op:'lookup',attemptId:original.attemptId}]);
   const after=await snapshot(peer);unaffected(before,after);
   assert.equal(active,second.batchId,'核对旧批次的迟到成功不应切回旧批');
   await r.select(pendingId);
   await r.track('hair','text').locator('strong').getByText('文字 · 成功',{exact:true}).waitFor();
   assert.match(await r.track('hair','text').innerText(),/已记 1 本地合成单位/);
   return {...report.lateCheck,originalOnly:true};
  }finally{await r.close();}
 });

 await verify('B-06-running-cancel-intent-late-success-same-attempt',async()=>{
  const before=await snapshot(peer),initial=(await channel()).length;
  await nextMode('held');
  await r.open();
  let original;
  try{
   const {index}=await r.launchCategory('姿态','仅提示词');
   original=await until(async()=>(await channel()).slice(initial).find(row=>row.op==='execute'&&row.categoryId==='pose'),'原尝试运行中');
   const active=await until(async()=>(await list(peer,source.id)).find(batch=>batch.children.some(c=>c.attempts.some(a=>a.attemptId===original.attemptId))),'运行任务真实入库');
   const child=active.children[0],a=last(child,'text');
   assert.equal(a.state,'running');assert.equal(a.charged,null);
   await r2.open();await r2.select(active.batchId);
   const beforeCancel=(await events(peer)).length;
   await label(r2.track('pose','text'),'取消文字').click();
   const response=await observed(peer,'cancel',beforeCancel);
   const intent=last(response.reply.data.children[0],'text');
   assert.equal(intent.state,'running');assert.equal(intent.cancelRequested,true);assert.equal(intent.charged,null);
   assert.doesNotMatch(await r2.track('pose','text').innerText(),/退款|已取消/);
   await worker.evaluate(id=>{self.p03ScopeChannel.release.get(id)?.();},a.attemptId);
   const returned=await observed(page,'start',index);
   const terminal=last(returned.reply.data.children[0],'text');
   assert.equal(terminal.attemptId,a.attemptId);
   assert.equal(terminal.state,'succeeded');
   assert.equal(terminal.charged,1);
   assert.deepEqual((await channel()).slice(initial).map(row=>row.attemptId),[a.attemptId]);
   const after=await snapshot(peer);unaffected(before,after);
   return {whileRunning:intent,lateAuthoritative:terminal,request:response.request,dispatches:1};
  }finally{
   if(original)await worker.evaluate(id=>self.p03ScopeChannel.release.get(id)?.(),original.attemptId);
   await r2.close();await r.close();
  }
 });

 await verify('B-07-legacy-missing-charge-does-not-look-pending-or-zero',async()=>{
  assert.ok(second);
  await oldMissingCharge(peer,second.batchId);
  const before=await snapshot(peer);
  await r.open();
  try{
   await r.select(second.batchId);
   const old=r.track('wardrobe','text');
   const displayed=await old.innerText();
   report.legacyLedger={batch:second.batchId,displayed};
   assert.deepEqual(await snapshot(peer),before);
   assert.doesNotMatch(displayed,/undefined|NaN|退款|已记 0|待结算/);
   assert.match(displayed,/计量未记录|用量未记录|费用未记录|结算未记录|计量未知/);
   return {...report.legacyLedger,persistentWrites:0};
  }finally{await r.close();}
 });
 await verify('B-03-cross-window-retry-lost-reply-query-original-no-resend',async()=>{
  assert.ok(first&&second&&originalImage);
  const child=first.children[0],failed=last(child,'text');
  const coordinates=identity(first,child,failed);
  const before=await snapshot(peer),at=(await channel()).length;
  await r.open();await r2.open();
  try{
   await r.select(first.batchId);await r2.select(first.batchId);
   const s1=(await events(page)).length,s2=(await events(peer)).length;
   await label(r.track('wardrobe','text'),'预检重试文字').click();
   await label(r2.track('wardrobe','text'),'预检重试文字').click();
   const [q1,q2]=await Promise.all([observed(page,'preview-retry-one',s1),observed(peer,'preview-retry-one',s2)]);
   assert.notEqual(q1.reply.data.previewDigest,q2.reply.data.previewDigest);
   await arm(page,'retry-one','drop');
   await label(r.retry('文字'),'确认仅重试文字').click();
   const dropped=await observed(page,'retry-one',s1);
   assert.equal(dropped.reply.ok,true,dropped.reply.error);
   const operationId=dropped.request.operationId;
   assert.match(operationId,/^[\da-f-]{36}$/u);
   for(const key of ['childId','callId','previousAttemptId'])assert.equal(dropped.request[key],coordinates[key]);
   assert.equal(dropped.request.previewDigest,q1.reply.data.previewDigest);
   const beforeCompetitor=await snapshot(peer);
   await r2.retry('文字').waitFor();
   await label(r2.retry('文字'),'确认仅重试文字').click();
   const competing=await observed(peer,'retry-one',s2);
   assert.equal(competing.reply.ok,false);
   await until(()=>label(r2.track('wardrobe','image'),'查看图片结果').isEnabled(),'竞争窗口已处理明确拒绝');
   rejected={request:competing.request,reply:competing.reply,pending:!!await journal(peer,competing.request.operationId),
    lostPending:!!await journal(page,operationId)};
   report.knownRejection=rejected;
   assert.deepEqual(await snapshot(peer),beforeCompetitor);
   report.retryIdentity={expected:coordinates,preview:q1.request,submit:dropped.request};
   const updated=await getBatch(peer,source.id,first.batchId);
   assert.equal(updated.children[0].attempts.length,3);
   assert.deepEqual(updated.children[0].attempts.filter(a=>a.track==='image'),[firstImage]);
   const retried=last(updated.children[0],'text');
   assert.equal(retried.state,'succeeded');
   assert.notEqual(retried.attemptId,failed.attemptId);
   assert.equal(updated.children[0].attempts.reduce((sum,a)=>sum+a.charged,0),3);
   await page.reload();await instrument(page);await r.open();
   const byId=label(r.runs,'核对原操作 '+operationId.slice(0,8));
   await byId.waitFor();
   const afterWrite=await snapshot(peer);
   await byId.click();
   const received=await observed(page,'query-operation');
   assert.equal(received.reply.data.operationId,operationId);
   assert.equal(received.reply.data.batchId,first.batchId);
   assert.equal(received.request.operationId,operationId);
   await byId.waitFor({state:'detached'});
   assert.equal(await journal(page,operationId),null);
   assert.equal(await r.batch.inputValue(),first.batchId);
   assert.deepEqual(await displayedBytes(r,'wardrobe',firstImage.outputId),originalImage);
   assert.deepEqual(await storedOutput(peer,firstImage.outputId),originalImage);
   assert.deepEqual(await snapshot(peer),afterWrite);
   const afterReload=await events(page);
   assert.deepEqual(afterReload.filter(row=>['start','retry-one'].includes(row.request.op)),[]);
   const newEvents=(await channel()).slice(at);
   assert.deepEqual(newEvents,[{op:'execute',attemptId:retried.attemptId,categoryId:'wardrobe',track:'text',ordinal:2}]);
   unaffected(before,afterWrite);
   return {coordinates,firstPreview:q1.request,retry:dropped.request,competing:competing.reply,originalQuery:received.request,
    execution:newEvents,originalImage,oldAttempt:failed,newAttempt:retried,totalLocalUnits:3,persistentQueryWrites:0};
  }finally{await r.close();await r2.close();}
 });

 await verify('B-08-known-denial-is-not-an-unknown-operation',async()=>{
  assert.ok(rejected,'竞争窗口必须有明确拒绝回包');
  assert.equal(rejected.pending,false,'已知拒绝不能留作状态未知');
  assert.equal(rejected.lostPending,true,'丢弃真实已确认回包仍须留原号');
  return rejected;
 });
 await verify('B-09-five-original-identities-on-normal-retry',async()=>{
  assert.ok(report.retryIdentity);
  const {expected,preview,submit}=report.retryIdentity;
  for(const [key,value] of Object.entries(expected)){
   assert.equal(preview[key],value,'预检 '+key);
   assert.equal(submit[key],value,'确认 '+key);
  }
  return report.retryIdentity;
 });
 await verify('B-10-overall-only-normal-entry-leaves-original-draft-jobs-untouched',async()=>{
  const before=await snapshot(peer),initial=(await channel()).length;
  await r.open();
  try{
   await r.p.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
   const recipe=r.p.getByRole('combobox',{name:'整体反推配方',exact:true});
   const recipeId=await recipe.locator('option').nth(1).getAttribute('value');
   assert.ok(recipeId);await recipe.selectOption(recipeId);
   const offset=(await events(page)).length;
   await label(r.p,'预检调用及费用').click();
   const preview=await observed(page,'preview',offset);
   assert.equal(preview.reply.ok,true,preview.reply.error);
   assert.deepEqual(preview.request.categories,[]);assert.deepEqual(preview.request.overrides,{});
   assert.equal(preview.request.includeOverallPrompt,true);
   assert.equal(preview.reply.data.canDispatch,true,JSON.stringify(preview.reply.data.issues));
   await label(r.p,'核对离线任务').click();
   await label(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
   const started=await observed(page,'start',offset);
   assert.equal(started.reply.ok,true,started.reply.error);
   const batch=started.reply.data;
   assert.deepEqual(batch.children.map(row=>row.categoryId),['overall']);
   const attempt=last(batch.children[0],'text');
   assert.equal(attempt.state,'succeeded');
   const run=(await channel()).slice(initial);
   assert.deepEqual(run,[{op:'execute',attemptId:attempt.attemptId,categoryId:'overall',track:'text',ordinal:1}]);
   await label(r.p,'提示词结果').click();await r.select(batch.batchId);
   await label(r.track('overall','text'),'查看文字结果').click();
   await r.runs.getByText('单图合成验收，人物面向窗边。',{exact:true}).waitFor();
   const after=await snapshot(peer);unaffected(before,after);
   return {recipeId,p06id,batchId:batch.batchId,attempt,run,ordinaryJobsAndDraftUnchanged:true};
  }finally{await r.close();}
 });

 await verify('B-11-authoritative-cancelled-track-allows-only-new-text-attempt',async()=>{
  const before=await snapshot(peer),initial=(await channel()).length;
  await nextMode('pending');await r.open();
  try{
   const batch=await startOnce(r,page,'场景','仅提示词');
   const child=batch.children[0],original=last(child,'text');
   await r.select(batch.batchId);
   const track=r.track('scene','text');
   let index=(await events(page)).length;
   await label(track,'取消文字').click();
   const intent=await observed(page,'cancel',index);
   const pending=last(intent.reply.data.children[0],'text');
   assert.equal(pending.cancelRequested,true);assert.equal(pending.state,'pendingCheck');assert.equal(pending.charged,null);
   assert.equal(await label(track,'预检重试文字').count(),0);
   await worker.evaluate(id=>{
    self.p03ScopeChannel.pending.set(id,{state:'cancelled',charged:0});
    self.p03ScopeChannel.ready.add(id);
   },original.attemptId);
   index=(await events(page)).length;
   await label(track,'核对原尝试').click();
   const checked=await observed(page,'check',index);
   const cancelled=last(checked.reply.data.children[0],'text');
   assert.equal(cancelled.attemptId,original.attemptId);assert.equal(cancelled.state,'cancelled');
   assert.equal(cancelled.charged,0);assert.equal(cancelled.unit,'本地合成单位');
   const review=label(track,'预检重试文字');
   await review.click();
   const preview=await observed(page,'preview-retry-one',index);
   assert.equal(preview.reply.ok,true,preview.reply.error);
   await label(r.retry('文字'),'确认仅重试文字').click();
   const sent=await observed(page,'retry-one',index);
   assert.equal(sent.reply.ok,true,sent.reply.error);
   const attempts=sent.reply.data.children[0].attempts;
   assert.equal(attempts.length,2);assert.deepEqual(attempts[0],cancelled);
   const fresh=attempts[1];
   assert.notEqual(fresh.attemptId,cancelled.attemptId);assert.equal(fresh.track,'text');assert.equal(fresh.state,'succeeded');
   assert.notDeepEqual(fresh.callId,cancelled.callId);
   const run=(await channel()).slice(initial);
   assert.deepEqual(run,[{op:'execute',attemptId:original.attemptId,categoryId:'scene',track:'text',ordinal:1},
    {op:'lookup',attemptId:original.attemptId},
    {op:'execute',attemptId:fresh.attemptId,categoryId:'scene',track:'text',ordinal:2}]);
   unaffected(before,await snapshot(peer));
   return {cancelIntent:pending,confirmed:cancelled,retry:sent.request,newAttempt:fresh,run};
  }finally{await r.close();}
 });
 await verify('B-12-late-original-receipt-while-another-batch-is-selected',async()=>{
  assert.ok(first&&second);
  await r.open();
  try{
   await arm(page,'start','drop');
   const {index}=await r.launchCategory('妆容','仅提示词');
   const start=await observed(page,'start',index);
   assert.equal(start.reply.ok,true,start.reply.error);
   const {operationId}=start.request,original=start.reply.data;
   assert.ok(await journal(page,operationId));
   await page.reload();await instrument(page);await r.open();
   await r.select(first.batchId);
   const journalButton=label(r.runs,'核对原操作 '+operationId.slice(0,8));
   await journalButton.waitFor();
   const before=await snapshot(peer),prior=await channel();
   await arm(page,'query-operation','hold');
   await journalButton.click();
   const pendingRead=await held(page);
   assert.equal(pendingRead.request.operationId,operationId);
   assert.equal(pendingRead.reply.data.batchId,original.batchId);
   assert.equal(pendingRead.reply.data.operationId,operationId);
   await r.select(second.batchId);
   await release(page);
   await journalButton.waitFor({state:'detached'});
   const selected=await r.batch.inputValue();
   report.lateOriginalReceipt={query:pendingRead.request,knownBatch:original.batchId,selected,expected:second.batchId};
   assert.equal(selected,second.batchId,'迟到原操作回执不能覆盖用户后选批次');
   assert.equal(await journal(page,operationId),null);
   await r.select(original.batchId);
   assert.match(await r.track('makeup','text').innerText(),/成功/);
   assert.deepEqual(await snapshot(peer),before);
   assert.deepEqual(await channel(),prior);
   const calls=(await events(page)).filter(row=>['start','retry-one','query-operation'].includes(row.request.op));
   assert.deepEqual(calls.map(row=>row.request),[pendingRead.request]);
   return {...report.lateOriginalReceipt,persistentWrites:0,channelWrites:0};
  }finally{await r.close();}
 });
 await peer.close();
}

try{
 const lab=await launch('p03-b'),{page}=lab;
 const source=await add(page,'P03 B 合成主样片','#385883',true);
 await page.reload();await instrument(page);
 if(stock)await stockRun(page,source);else await offlineRun(lab,source);
 assert.ok(report.sessions.every(item=>!item.external.length&&!item.errors.length));
 if(Object.values(report.checks).some(check=>!check.passed))process.exitCode=1;
}catch(error){report.failure=error.stack??String(error);process.exitCode=1;}
finally{
 for(const context of contexts.reverse())await context.close();
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
 if(report.failure)console.error(report.failure);
}
