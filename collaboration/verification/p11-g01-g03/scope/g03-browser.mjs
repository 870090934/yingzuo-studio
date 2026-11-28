import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [proofPath,lab,mode,oldFixture]=process.argv.slice(2);
assert.ok(mode===undefined||['--s0-only','--old-copy-read'].includes(mode));
if(mode==='--old-copy-read')assert.ok(oldFixture);
assert.ok(proofPath&&lab&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
const sha=data=>createHash('sha256').update(data).digest('hex');
const proof=JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/u,''));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
const root=resolve(lab);
assert.match(root,/^D:\\/iu);
await mkdir(root,{recursive:true});
const run=await mkdtemp(join(root,'scope-'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const {unzipSync,strFromU8}=createRequire(join(proof.source,'package.json'))('fflate');
const here=dirname(fileURLToPath(import.meta.url));
const formalZip=await readFile(resolve(here,'../../p11-l2/scope/evidence-7d69266/valid-v3.zip'));
const report={commit:proof.commit,productVersion:proof.version,sessions:[],checks:{}};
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
 await cp(proof.extension,mount,{recursive:true});
 const manifest=JSON.parse(await readFile(join(mount,'manifest.json'),'utf8'));
 const worker=manifest.background.service_worker;
 assert.equal(manifest.version,proof.version);
 assert.equal(sha(await readFile(join(mount,worker))),proof.worker);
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
 const session={stage,chromium:context.browser().version(),worker:proof.worker,ui:proof.ui,external:[],errors:[]};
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
 assert.deepEqual(actual,[proof.worker,proof.ui]);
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
async function downloadZip(page){
 const descriptor=await ok(page,'backup.export',{scope:{type:'all'}});
 try{
  const chunks=[];
  for(let offset=0;offset<descriptor.total;){
   const chunk=await ok(page,'backup.downloadChunk',{token:descriptor.token,offset});
   const bytes=Buffer.from(chunk.data,'base64');
   assert.equal(chunk.nextOffset,offset+bytes.length);
   chunks.push(bytes);offset=chunk.nextOffset;
  }
  return Buffer.concat(chunks,descriptor.total);
 }finally{await ok(page,'backup.release',{token:descriptor.token});}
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

const find=(rows,id)=>rows.find(row=>row.id===id);
const rowId=draft=>'p06:s1:draft:'+draft.draftId;
const address=({draftId,scope})=>({draftId,scope});
const target=({draftId,draftRevision,scope})=>({draftId,draftRevision,scope});
const draftReq=(page,op,args={})=>ok(page,'draft.target',{request:{op,...args}});
const readDraft=(page,draft)=>draftReq(page,'read',{target:address(draft)});
const getDraft=(page,operationId,draft)=>draftReq(page,'check',{operationId,...(draft?{target:address(draft)}:{})});
const preview=(page,draft,text)=>draftReq(page,'preview',{target:target(draft),change:{kind:'text',text}});
const confirm=(page,draft,diff,operationId)=>send(page,'draft.save',{target:target(draft),previewId:diff.previewId,previewDigest:diff.previewDigest,operationId});
const state=page=>ok(page,'state');
const canonical=value=>JSON.parse(JSON.stringify(value));
function zipManifest(bytes){return JSON.parse(strFromU8(unzipSync(bytes)['manifest.json']));}

async function wait(fn,description){
 for(let n=0;n<120;n++){
  const value=await fn();if(value)return value;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('等待实际工作台状态超时 '+description);
}
async function checkpoint(page){
 const rows=await idb(page);
 return {rows,legacy:await page.evaluate(()=>chrome.storage.local.get(['draft','prefs','colorRevision','referenceDraftRevision']))};
}
async function runCase(name,verify,keepGoing=false){
 try{report.checks[name]={passed:true,...await verify()};console.log(name+' passed');}
 catch(error){report.checks[name]={passed:false,error:error.stack??String(error)};if(!keepGoing)throw error;}
}
async function addImage(page,name,color){
 const png=await page.evaluate(color=>{
  const c=document.createElement('canvas');c.width=54;c.height=39;
  const ctx=c.getContext('2d');
  ctx.fillStyle=color;ctx.fillRect(0,0,54,39);ctx.fillStyle='#f4ddb2';ctx.fillRect(4,8,27,13);
  return c.toDataURL('image/png');
 },color);
 return {...await ok(page,'asset.add',{dataUrl:png,name,setDraft:false}),png};
}
async function changeHostDraft(page,delta){
 const old=(await state(page)).draft;
 const result=await ok(page,'draft.save',{...old,...delta,expectedDraft:old});
 assert.equal(result.saved,true);
 return result.draft;
}
async function createUi(page,dialog,name){
 await dialog.getByLabel('草稿名称').fill(name);
 await label(dialog,'新建草稿').click();
 const entry=await wait(async()=>{
  const id=await dialog.getByLabel('打开草稿').inputValue();
  return id&&(await draftReq(page,'list')).find(item=>item.draftId===id&&item.name===name);
 },name);
 return {...entry,view:await readDraft(page,entry)};
}
async function installOfflineBridge(ctx,png,release=false){
 const sw=ctx.serviceWorkers().find(worker=>worker.url().endsWith('/background.js'))??await ctx.waitForEvent('serviceworker');
 const bytes=png?Buffer.from(png.split(',')[1],'base64'):undefined;
 const image=bytes?{data:bytes.toString('base64'),key:sha(bytes),size:bytes.length,mime:'image/png'}:null;
 await sw.evaluate(({image,release})=>{
  const bridge={release,submitted:[],uploads:[],queries:0};
  self.g03Bridge=bridge;
  chrome.runtime.connectNative=()=>{
   let listener;
   return {onMessage:{addListener:fn=>listener=fn},onDisconnect:{addListener:()=>{}},postMessage:message=>{
    let data;
    if(message.op==='status')data={connected:true,codexFound:true};
    else if(message.op==='upload'){
     const offset=message.offset+atob(message.data).length;
     bridge.uploads.push({key:message.key,mime:message.mime,total:message.total});
     data={received:offset,complete:offset===message.total};
    }else if(message.op==='submit'){
     bridge.submitted.push({id:message.jobId,kind:message.kind,images:message.images});
     data={id:message.jobId,kind:message.kind,state:'running',stage:'G03 合成通道',createdAt:1};
    }else if(message.op==='query'){
     bridge.queries++;
     const submitted=bridge.submitted.find(item=>item.id===message.jobId);
     const output=submitted?.kind==='generate'&&image?{outputs:[{key:image.key,mime:image.mime,size:image.size}]}:{text:'G03 原稿合成反推历史'};
     data={id:message.jobId,kind:submitted?.kind??'reverse',state:bridge.release?'done':'running',stage:'G03 合成通道',
      createdAt:1,...(bridge.release?output:{})};
    }else if(message.op==='download'&&image){
     data={data:image.data,total:image.size,nextOffset:image.size,mime:image.mime};
    }else{
     queueMicrotask(()=>listener({id:message.id,ok:false,error:'G03 synthetic bridge blocked operation'}));return;
    }
    queueMicrotask(()=>listener({id:message.id,ok:true,data}));
   }};
  };
 },{image,release});
 return sw;
}
async function offlineReverse(source,ctx,page,dialog){
 const sw=await installOfflineBridge(ctx);
 await label(dialog,'对本稿样片发起反推').click();
 const submission=await wait(()=>sw.evaluate(()=>self.g03Bridge.submitted[0]),'合成通道收到原任务');
 assert.equal(submission.kind,'reverse');
 const local=await wait(async()=>(await state(page)).jobs.find(job=>job.nativeReverseId===submission.id),'读取原本地任务');
 assert.equal(local.draftTarget.draftId,source.draftId);
 return {local,submission,release:()=>sw.evaluate(()=>{self.g03Bridge.release=true;}),
  status:()=>sw.evaluate(()=>self.g03Bridge)};
}

async function p06Scopes(){
 const lab=await launch('source'),{page,context,origin}=lab;
 const assets={};
 for(const [key,name,color] of [['main','G03 原两稿主样片','#c84a71'],['current','G03 工作台另一张','#385ca9'],
   ['extra','G03 仅工作台附图','#379c66'],['free','G03 无引用对照','#aebb38'],['race','G03 删除竞争图','#ab6b33']]){
  assets[key]=await addImage(page,name,color);
 }
 const initial=await changeHostDraft(page,{sourceId:assets.main.id,prompt:'G03 工作台原稿',
  inputs:{source:true,extraSourceIds:[assets.extra.id],recipe:false,identity:false,decompose:false,white:false,sketch:false}});
 assert.equal(initial.sourceId,assets.main.id);
 assert.deepEqual(initial.inputs.extraSourceIds,[assets.extra.id]);
 await page.reload();
 await label(page,'创作草稿').first().click();
 const dialog=page.getByRole('dialog',{name:'创作草稿',exact:true});
 await dialog.waitFor();
 const a=await createUi(page,dialog,'G03 持续甲稿'), b=await createUi(page,dialog,'G03 同图乙稿');
 assert.notEqual(a.draftId,b.draftId);
 assert.equal(a.view.sourceId,assets.main.id);
 assert.equal(b.view.sourceId,assets.main.id);
 const peer=await open(context,origin);
 let receipt,winningId,secondBefore,history;
 await runCase('G-03-normal-draft-source-and-unmapped-fields',async()=>{
  const before=await checkpoint(page);
  for(const t of [a,b]){
   const row=find(before.rows.meta,rowId(t)).value;
   assert.equal(row.sourceId,assets.main.id);
   assert.equal(row.sourceVersion,find(before.rows.assets,assets.main.id).createdAt);
   assert.deepEqual(Object.keys(row).sort(),['cells','id','name','revision','scope','sourceId','sourceVersion']);
  }
  const active=await readDraft(page,a);
  const projection=await draftReq(page,'output',{target:target(active)});
  const ordered=projection.outputs[0].budget.orderedImages.map(item=>item.assetId);
  assert.deepEqual(ordered,[assets.main.id,assets.extra.id]);
  const malformed=await send(page,'draft.target',{request:{op:'preview',target:target(active),change:{kind:'reference',inputs:{extraSourceIds:[assets.free.id]}}}});
  assert.equal(malformed.error,'INVALID_CHANGE');
  const wrong=await send(page,'draft.save',{target:target(active),inputs:{extraSourceIds:[assets.free.id]},operationId:crypto.randomUUID()});
  assert.equal(wrong.error,'INVALID_REQUEST');
  assert.deepEqual(await checkpoint(page),before);
  return {normalDraftRows:[find(before.rows.meta,rowId(a)),find(before.rows.meta,rowId(b))],orderedCurrentProjection:ordered,
   noP06SlotWriter:[malformed,wrong]};
 });
 await runCase('G-03-cross-window-winner-and-old-visit',async()=>{
  const first=await readDraft(page,a), other=await readDraft(peer,a);
  const stale=await preview(page,first,'G03 第一窗口旧草稿');
  const winning=await preview(peer,other,'G03 另一窗口胜出正文');
  winningId=crypto.randomUUID();
  const saved=await confirm(peer,other,winning,winningId);
  assert.equal(saved.ok,true,saved.error);
  receipt=saved.data;
  assert.equal(receipt.draftRevision,1);
  const before=await checkpoint(peer);
  const staleId=crypto.randomUUID();
  const staleReply=await confirm(page,first,stale,staleId);
  assert.equal(staleReply.error,'STALE_DRAFT');
  assert.deepEqual(await getDraft(page,staleId,a),{state:'unknown'});
  assert.deepEqual(await checkpoint(peer),before);
  const current=await readDraft(page,a);
  const late=await preview(page,current,'G03 换出再回的旧票');
  await readDraft(page,b);
  await readDraft(page,a);
  const lateId=crypto.randomUUID();
  const outdated=await confirm(page,current,late,lateId);
  assert.equal(outdated.ok,false);
  assert.match(outdated.error,/SCOPE_MISMATCH|STALE_PREVIEW/);
  assert.deepEqual(await getDraft(page,lateId,a),{state:'unknown'});
  assert.deepEqual(await getDraft(page,winningId,b),{state:'unknown'});
  assert.deepEqual(await getDraft(page,winningId,a),{state:'recorded',receipt});
  assert.deepEqual(await checkpoint(peer),before);
  secondBefore=find(before.rows.meta,rowId(b));
  return {winner:receipt,stale:staleReply,late:outdated,otherUnchanged:secondBefore};
 });
 await runCase('G-03-detach-workbench-recycle-restore-persistent-source',async()=>{
  const unrelated=await changeHostDraft(peer,{sourceId:assets.current.id,prompt:'G03 工作台改到另一图',
   inputs:{source:true,recipe:false,identity:false,decompose:false,white:false,sketch:false}});
  assert.equal(unrelated.sourceId,assets.current.id);
  const active=await readDraft(page,a);
  const detached=await draftReq(page,'output',{target:target(active)});
  assert.deepEqual(detached.outputs[0].budget.orderedImages,[]);
  const before=await checkpoint(page);
  for(const id of [assets.main.id,assets.extra.id,assets.free.id])await ok(peer,'asset.update',{ids:[id],patch:{deletedAt:7}});
  const recycled=await checkpoint(page);
  const hidden=await draftReq(page,'list');
  assert.equal(hidden.some(row=>[a.draftId,b.draftId].includes(row.draftId)),false);
  const denied=await send(page,'draft.target',{request:{op:'read',target:address(a)}});
  assert.equal(denied.error,'DENIED');
  const refused=await send(peer,'asset.purge',{id:assets.main.id});
  assert.equal(refused.ok,false);assert.match(refused.error,/仍被.*引用/);
  assert.deepEqual(await checkpoint(page),recycled);
  for(const id of [assets.extra.id,assets.free.id])await ok(peer,'asset.purge',{id});
  await ok(peer,'asset.update',{ids:[assets.main.id],patch:{deletedAt:null}});
  const restored=await checkpoint(page);
  assert.deepEqual(canonical(restored.rows.assets),canonical(before.rows.assets.filter(row=>![assets.extra.id,assets.free.id].includes(row.id))));
  assert.deepEqual(restored.rows.images,before.rows.images.filter(row=>![assets.extra.id,assets.free.id].includes(row.id)));
  for(const table of Object.keys(before.rows).filter(x=>x!=='assets'&&x!=='images'))assert.deepEqual(restored.rows[table],before.rows[table],table);
  assert.equal((await readDraft(page,a)).draftRevision,receipt.draftRevision);
  assert.deepEqual(await getDraft(page,winningId,a),{state:'recorded',receipt});
  assert.deepEqual(find(restored.rows.meta,rowId(b)),secondBefore);
  return {activeWorkbenchSource:unrelated.sourceId,protectedSource:assets.main.id,sourceImage:find(restored.rows.images,assets.main.id),
   removable:[assets.extra.id,assets.free.id],denied,refused,restoredReceipt:receipt};
 });
 await runCase('G-03-purge-wins-against-delayed-original-create',async()=>{
  const operationId=crypto.randomUUID();
  await page.evaluate(({operationId,sourceId})=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   const request={portraitStudio:1,op:'draft.target',request:{op:'create',scope:{kind:'single'},
    operationId,name:'G03 竞争落空',sourceId}};
   window.g03Create={};
   window.g03Create.reply=new Promise(resolve=>{window.g03Create.release=()=>resolve(original(request));});
  },{operationId,sourceId:assets.race.id});
  await ok(peer,'asset.update',{ids:[assets.race.id],patch:{deletedAt:9}});
  await ok(peer,'asset.purge',{id:assets.race.id});
  const gone=await checkpoint(peer);
  assert.equal(find(gone.rows.assets,assets.race.id),undefined);
  assert.equal(find(gone.rows.images,assets.race.id),undefined);
  const rejected=await page.evaluate(async()=>{window.g03Create.release();return window.g03Create.reply;});
  assert.equal(rejected.error,'DENIED');
  assert.deepEqual(await getDraft(page,operationId),{state:'unknown'});
  assert.deepEqual(await checkpoint(peer),gone);
  return {operationId,purgedId:assets.race.id,rejected,originalReceipt:'unknown',zeroAdditionalWrites:true};
 });
 await runCase('G-03-original-job-late-freeze-and-history',async()=>{
  await dialog.getByLabel('打开草稿').selectOption(b.draftId);
  await wait(async()=>await dialog.getByText(/G03 同图乙稿 · 单张 · 修订 0/).count(),'真实切至乙');
  await dialog.getByLabel('打开草稿').selectOption(a.draftId);
  await wait(async()=>await dialog.getByText(/G03 持续甲稿 · 单张 · 修订 1/).count(),'真实切回甲');
  const draftsBefore=(await idb(page)).meta.filter(row=>row.id.startsWith('p06:s1:draft:'));
  const offline=await offlineReverse(a,context,page,dialog);
  try{
   await dialog.getByLabel('打开草稿').selectOption(b.draftId);
   await wait(async()=>await dialog.getByText(/G03 同图乙稿 · 单张 · 修订 0/).count(),'合成通道迟到前切稿');
  }finally{await offline.release();}
  history=await wait(async()=>(await state(page)).jobs.find(j=>j.id===offline.local.id&&j.status==='done'),'真实原 Job 完成');
  assert.equal(history.snapshot.sourceId,assets.main.id);
  assert.equal(history.nativeReverseId,offline.submission.id);
  assert.equal(history.draftTarget.draftId,a.draftId);
  assert.equal(history.draftTarget.draftRevision,receipt.draftRevision);
  assert.equal(history.reversePrompt,'G03 原稿合成反推历史');
  assert.equal((await readDraft(page,b)).history.some(job=>job.jobId===history.id),false);
  const wrong=await send(page,'draft.target',{request:{op:'preview',target:target(await readDraft(page,b)),change:{kind:'adopt',jobId:history.id}}});
  assert.equal(wrong.ok,false);
  assert.deepEqual((await idb(page)).meta.filter(row=>row.id.startsWith('p06:s1:draft:')),draftsBefore);
  const original=await getDraft(page,history.draftOperationId,a);
  assert.equal(original.state,'recorded');assert.equal(original.receipt.jobId,history.id);
  const bridge=await offline.status();
  assert.equal(bridge.submitted.length,1);
  assert.equal(bridge.submitted[0].images.length,1);
  assert.equal(bridge.submitted[0].images[0].key,bridge.uploads[0].key);
  return {draftTarget:history.draftTarget,jobId:history.id,nativeReverseId:history.nativeReverseId,originalReceipt:original,wrongDraft:wrong,
   sentLocallyToStub:bridge.submitted[0].images,liveWorkbenchSource:(await state(peer)).draft.sourceId};
 });
 await runCase('G-03-v1-v3-kept-history-and-independent-draft-export-boundary',async()=>{
  const before=(await idb(page)).meta.filter(row=>row.id.startsWith('p06:s1:'));
  const v1=await downloadZip(page),m1=zipManifest(v1);
  assert.equal(m1.schema,1);
  assert.equal(find(m1.jobs,history.id).nativeReverseId,history.nativeReverseId);
  assert.deepEqual(find(m1.jobs,history.id).draftTarget,history.draftTarget);
  assert.ok(find(m1.assets,assets.main.id));
  const hasIndependentRecord=bytes=>Buffer.from(unzipSync(bytes)['manifest.json']).includes(Buffer.from('G03 持续甲稿'));
  assert.equal(hasIndependentRecord(v1),false);
  await importZip(page,formalZip,'keep');
  const v3=await downloadZip(page),m3=zipManifest(v3);
  assert.equal(m3.schema,3);
  assert.equal(hasIndependentRecord(v3),false);
  assert.deepEqual(find(m3.jobs,history.id).draftTarget,history.draftTarget);
  assert.deepEqual((await idb(page)).meta.filter(row=>row.id.startsWith('p06:s1:')),before);
  const {page:copy}=await launch('backup');
  await importZip(copy,v3,'keep');
  const kept=await idb(copy);
  assert.deepEqual(canonical(find(kept.jobs,history.id)),canonical(history));
  assert.deepEqual(await draftReq(copy,'list'),[]);
  const unavailable=await send(copy,'draft.target',{request:{op:'read',target:address(a)}});
  assert.equal(unavailable.error,'DENIED');
  await importZip(copy,v3,'copy');
  const copied=await idb(copy);
  const second=copied.jobs.find(j=>j.id!==history.id&&j.nativeReverseId===history.nativeReverseId);
  assert.ok(second);
  assert.notEqual(second.snapshot.sourceId,history.snapshot.sourceId);
  assert.equal(find(copied.images,second.snapshot.sourceId).blob,find(kept.images,history.snapshot.sourceId).blob);
  assert.deepEqual(canonical(find(copied.jobs,history.id)),canonical(history));
  assert.deepEqual(await draftReq(copy,'list'),[]);
  const preservedFormal=copied.meta.filter(row=>row.id.startsWith('seriesFinal:v1:receipt:'));
  assert.ok(preservedFormal.length>=4);
  await writeFile(join(run,'g03-v1.zip'),v1);
  await writeFile(join(run,'g03-v3.zip'),v3);
  return {v1:{sha256:sha(v1),schema:m1.schema},v3:{sha256:sha(v3),schema:m3.schema},oldFormalSource:sha(formalZip),
   keptOriginalJob:history.id,oldAttempt:history.nativeReverseId,copiedLocalJob:second.id,copySource:second.snapshot.sourceId,
   originalActiveDraftRowsUnchanged:true,independentDraftRestore:false,independentRead:unavailable,formalReceipts:preservedFormal.length};
 });
 await peer.close();
}
async function compatibilityCase(authority){
 const lab=await launch('s0-'+authority),{page,origin,context}=lab;
 const entries={};
 const fixture=[
  ['main','#a81ca2'],['extraSource','#d19526'],['decompose','#2368a9'],['extraDecompose','#92c720'],
  ['white','#2c8d83'],['extraWhite','#d14d54'],['sketch','#464a83'],['current','#c0f792'],
  ['free','#6f727b'],['output','#6a75eb'],
 ];
 for(const [key,color] of fixture)entries[key]=await addImage(page,'G03 S0 '+key,color);
 let live=await changeHostDraft(page,{sourceId:entries.main.id,prompt:'G03 S0 正常工作台原稿'});
 const input={source:true,extraSourceIds:[entries.extraSource.id],recipe:true,identity:false,
  decompose:false,decomposeId:entries.decompose.id,extraDecomposeIds:[entries.extraDecompose.id],
  white:false,whiteId:entries.white.id,extraWhiteIds:[entries.extraWhite.id],sketch:false,sketchId:entries.sketch.id};
 live=await changeHostDraft(page,{inputs:input});
 let prepared,worker;
 if(authority==='ledger'){
  await ok(page,'portraitLook.open',{schema:2});
  worker=await installOfflineBridge(context,entries.output.png);
  const preparedTasks=await ok(page,'job.prepare',{request:{kind:'generate',sourceId:entries.main.id,provider:'codex',mode:'reference',
   inputs:{source:true,recipe:false,identity:false,decompose:false,white:false}},outputs:['white'],generateAfter:false});
  assert.equal(preparedTasks.length,1);
  prepared=preparedTasks[0];
  await wait(()=>worker.evaluate(()=>self.g03Bridge.submitted[0]),'实际白模本地合成交接');
  live=(await state(page)).draft;
  assert.equal(live.preparationJobs.white,prepared.id);
 }
 await page.reload();
 const details=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 await details.locator('summary').click();
 await label(details,'另存兼容副本').click();
 await details.getByText('兼容副本已保存，原稿保留。',{exact:true}).waitFor();
 const saved=await checkpoint(page);
 const copy=find(saved.rows.meta,'p06:legacy-copy:v1');
 assert.equal(copy.value.base.authority,authority);
 assert.deepEqual(canonical(copy.value.base.draft),canonical(live));
 assert.deepEqual(canonical(copy.value.draft),canonical(live));
 const peer=await open(context,origin);
 const detached=await changeHostDraft(peer,{sourceId:entries.current.id,prompt:'G03 S0 独立工作台新稿',
  inputs:{source:true,identity:false,recipe:true,decompose:false,white:false,sketch:false}});
 assert.equal(detached.sourceId,entries.current.id);
 assert.equal(detached.preparationJobs,undefined);
 if(prepared){
  await worker.evaluate(()=>{self.g03Bridge.release=true;});
  const jobId=prepared.id;
  prepared=await wait(async()=>(await state(peer)).jobs.find(job=>job.id===jobId&&job.status==='done'),'原白模生成结果');
  assert.equal(prepared.resultIds.length,1);
  assert.equal((await state(peer)).draft.sourceId,entries.current.id);
  assert.equal((await state(peer)).draft.inputs?.whiteId,undefined);
 }
 const notes=await ok(peer,'draft.legacy.inspect');
 assert.equal(notes.diverged,true);
 const ids=Object.fromEntries(Object.entries(entries).filter(([k])=>!['output','current','free'].includes(k)).map(([k,a])=>[k,a.id]));
 if(prepared)ids.boundOutput=prepared.resultIds[0];
 await ok(peer,'asset.update',{ids:[...Object.values(ids),entries.free.id],patch:{deletedAt:12}});
 const concurrent=await checkpoint(peer);
 const attempts={};
 for(const [slot,id] of Object.entries(ids))attempts[slot]=await send(peer,'asset.purge',{id});
 const held=await checkpoint(peer);
 await ok(peer,'asset.purge',{id:entries.free.id});
 const after=await checkpoint(peer);
 const evidence={authority,savedCopy:copy,activeSource:detached.sourceId,attempts,
  visibility:notes.diverged,originalHashes:Object.fromEntries(Object.entries(ids).map(([slot,id])=>[slot,find(concurrent.rows.images,id).blob])),
  deletedImageSlots:Object.entries(ids).filter(([,id])=>!find(held.rows.images,id)).map(([slot])=>slot),
  tableDelta:Object.keys(held.rows).filter(name=>JSON.stringify(held.rows[name])!==JSON.stringify(concurrent.rows[name])),
  originalPreparation:prepared?{jobId:prepared.id,attempt:prepared.nativeId,resultId:prepared.resultIds[0]}:null,
  freeAlsoPurged:!find(after.rows.assets,entries.free.id)&&!find(after.rows.images,entries.free.id)};
 report.compatibility??={};report.compatibility[authority]=evidence;
 await peer.close();
 assert.deepEqual(find(held.rows.meta,'p06:legacy-copy:v1'),copy);
 assert.ok(evidence.freeAlsoPurged);
 assert.deepEqual(evidence.deletedImageSlots,[]);
 assert.deepEqual(evidence.tableDelta,[]);
 for(const rejected of Object.values(attempts)){assert.equal(rejected.ok,false);assert.match(rejected.error,/仍被.*引用/);}
 assert.deepEqual(after.rows.images,concurrent.rows.images.filter(row=>row.id!==entries.free.id));
 return evidence;
}

async function compatibilityRace(authority){
 const {page,context,origin}=await launch('s0-late-'+authority);
 const old=await addImage(page,'G03 S0 旧预览源 '+authority,'#ad3186');
 const next=await addImage(page,'G03 S0 新工作台 '+authority,'#387bac');
 await changeHostDraft(page,{sourceId:old.id,prompt:'G03 待另存的正常稿'});
 if(authority==='ledger')await ok(page,'portraitLook.open',{schema:2});
 await page.reload();
 const peer=await open(context,origin);
 const details=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 await details.locator('summary').click();
 const opened=await ok(peer,'draft.legacy.inspect');
 assert.equal(opened.authority,authority);
 assert.equal(opened.canCopy,true);
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime),gate={entered:false};
  window.g03Copy=gate;
  chrome.runtime.sendMessage=(m,...args)=>{
   if(m?.op!=='draft.legacy.saveCopy')return original(m,...args);
   gate.entered=true;gate.expectedDigest=m.expectedDigest;gate.expectedRevision=m.expectedRevision;
   return new Promise(resolve=>{gate.release=async()=>{
    gate.response=await original(m,...args);resolve(gate.response);return gate.response;
   };});
  };
 });
 await label(details,'另存兼容副本').click();
 await page.waitForFunction(()=>window.g03Copy?.entered);
 const other=await changeHostDraft(peer,{sourceId:next.id,prompt:'G03 另一窗先保存'});
 assert.equal(other.sourceId,next.id);
 await ok(peer,'asset.update',{ids:[old.id],patch:{deletedAt:8}});
 await ok(peer,'asset.purge',{id:old.id});
 const committed=await checkpoint(peer);
 assert.equal(find(committed.rows.assets,old.id),undefined);
 assert.equal(find(committed.rows.images,old.id),undefined);
 assert.equal(find(committed.rows.meta,'p06:legacy-copy:v1'),undefined);
 const captured=await page.evaluate(()=>({expectedDigest:window.g03Copy.expectedDigest,expectedRevision:window.g03Copy.expectedRevision}));
 assert.deepEqual(captured,{expectedDigest:opened.digest,expectedRevision:opened.revision});
 const rejected=await page.evaluate(()=>window.g03Copy.release());
 assert.equal(rejected.ok,false);
 assert.match(rejected.error,/旧稿已变化|权威草稿已切换/);
 const after=await checkpoint(peer);
 assert.deepEqual(after,committed);
 const final=await ok(peer,'draft.legacy.inspect');
 assert.equal(final.revision,0);
 assert.equal(final.copy,null);
 assert.equal((await state(peer)).draft.sourceId,next.id);
 await peer.close();
 return {authority,oldSource:old.id,winningDraft:other,oldRequest:captured,reply:rejected,storedCopy:null,zeroAdditionalWrites:true};
}

async function unknownCreateCase(){
 const {page}=await launch('unmapped');
 const asset=await addImage(page,'G03 原入口未登记字段对照','#707ad2');
 const before=await checkpoint(page),operationId=crypto.randomUUID();
 const reply=await send(page,'draft.target',{request:{op:'create',scope:{kind:'single'},operationId,name:'G03 未登记建稿字段',
  sourceId:asset.id,inputs:{extraSourceIds:[asset.id]}}});
 const after=await checkpoint(page);
 const original=await getDraft(page,operationId);
 report.unknownCreate={reply,original,changedTables:Object.keys(after.rows).filter(name=>JSON.stringify(after.rows[name])!==JSON.stringify(before.rows[name]))};
 assert.equal(reply.error,'INVALID_CREATE');
 assert.deepEqual(original,{state:'unknown'});
 assert.deepEqual(after,before);
 return report.unknownCreate;
}

async function oldBrokenCopy(){
 const baselineDir=resolve(oldFixture);
 assert.match(baselineDir,/^D:\\YingzuoStudio\\verification\\p11-g03-dev-b\\baseline-s0-race\\scope-[\w-]+$/iu);
 const oldReport=JSON.parse(await readFile(join(baselineDir,'report.json'),'utf8'));
 assert.equal(oldReport.commit,'69698ecc5ddbdd22a2c2707596b701cb616e07ab');
 const old=oldReport.compatibility.storage;
 assert.ok(old.deletedImageSlots.includes('main'));
 const {page}=await launch('old-broken',join(baselineDir,'s0-storage-profile'));
 const before=await checkpoint(page);
 assert.deepEqual(canonical(find(before.rows.meta,'p06:legacy-copy:v1')),old.savedCopy);
 assert.equal(find(before.rows.assets,old.savedCopy.value.draft.sourceId),undefined);
 assert.equal(find(before.rows.images,old.savedCopy.value.draft.sourceId),undefined);
 const details=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 await details.locator('summary').click();
 await details.getByText('原稿与副本已分叉，请分别查看两份正文。',{exact:true}).waitFor();
 assert.equal(await label(details,'另存兼容副本').count(),0);
 const observed=await ok(page,'draft.legacy.inspect');
 assert.equal(observed.canCopy,false);
 assert.equal(observed.copy.text,old.savedCopy.value.draft.prompt);
 assert.equal(observed.base.text,old.savedCopy.value.base.draft.prompt);
 assert.equal(observed.revision,old.savedCopy.value.revision);
 assert.deepEqual(await checkpoint(page),before);
 return {oldReport:sha(await readFile(join(baselineDir,'report.json'))),originalMissingSource:old.savedCopy.value.draft.sourceId,
  historicalDraftAndCopyTextReadOnly:true,preexistingMissingSlots:old.deletedImageSlots,observed,newWrites:0};
}


try {
 if(mode==='--old-copy-read')await runCase('G-03-historical-missing-input-remains-read-only',oldBrokenCopy);
 else if(mode==='--s0-only'){
  for(const authority of ['storage','ledger'])await runCase('G-03-S0-compatibility-copy-'+authority,()=>compatibilityCase(authority),true);
  for(const authority of ['storage','ledger'])await runCase('G-03-S0-purge-wins-against-copy-'+authority,()=>compatibilityRace(authority),true);
  await runCase('G-03-S1-new-draft-rejects-unmapped-fields',unknownCreateCase,true);
 }else await p06Scopes();
 if(Object.values(report.checks).some(check=>!check.passed))process.exitCode=1;
 assert.ok(report.sessions.every(item=>!item.external.length&&!item.errors.length));
}catch(error){report.failure=error.stack??String(error);process.exitCode=1;}
finally{
 for(const context of contexts.reverse())await context.close();
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
 if(report.failure)console.error(report.failure);
}
