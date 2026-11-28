import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [proofPath,lab,mode]=process.argv.slice(2);
assert.ok(mode===undefined||['--toolbar-only','--recycle-race'].includes(mode));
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
const l2=resolve(dirname(fileURLToPath(import.meta.url)),'../../p11-l2/scope/evidence-7d69266/valid-v3.zip');
const archived=JSON.parse(strFromU8(unzipSync(await readFile(l2))['manifest.json']));
const shot=archived.creations.find(row=>row.snapshot.storyboard).snapshot.storyboard;
const coords={planId:shot.planId,shotId:shot.shot.id};
const bridge='series.finalSelection';
const report={commit:proof.commit,oldFixture:{sha256:sha(await readFile(l2)),...coords},sessions:[],checks:{}};
const contexts=[];
const label=(page,name)=>page.getByRole('button',{name,exact:true});
const nav=(page,name)=>label(page.getByRole('navigation',{name:'主导航'}),name);
async function open(context,origin){
 const page=await context.newPage();
 await page.goto(origin+'index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});
 return page;
}
async function launch(stage){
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
 const context=await chromium.launchPersistentContext(join(run,stage+'-profile'),{headless:true,offline:true,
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
async function idb(page,rows,mode='snapshot'){
 return page.evaluate(async ({rows,mode})=>{
  const req=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await req(indexedDB.open('portrait-studio-v1'));
  try {
   if(mode==='seed'){
    const images=[];
    for(const [n,asset] of rows.assets.entries()){
     const canvas=document.createElement('canvas');canvas.width=canvas.height=12;
     const ctx=canvas.getContext('2d');ctx.fillStyle='hsl('+n*31+' 72% 45%)';ctx.fillRect(0,0,12,12);
     ctx.fillStyle='#ddd';ctx.fillRect(n%8,n%4,3,4);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     const thumb=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp'));
     asset.size=blob.size;images.push({id:asset.id,blob,thumb});
    }
    const data={...rows,images},tx=db.transaction(Object.keys(data),'readwrite');
    const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    for(const [table,items] of Object.entries(data))for(const row of items)tx.objectStore(table).put(row);
    return await done;
   }
   const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
   const result=Object.fromEntries(await Promise.all(names.map(async name=>[name,await req(tx.objectStore(name).getAll())])));
   async function hash(blob){
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
   }
   result.images=await Promise.all(result.images.map(async image=>({id:image.id,blob:await hash(image.blob),thumb:await hash(image.thumb)})));
   return result;
  }finally{db.close();}
 },{rows,mode});
}
function fixture(){
 const makeAsset=(id,kind='source',creationId)=>({id,name:id,kind,creationId,mime:'image/png',width:12,height:12,size:1,
  createdAt:20,favorite:false,tags:[],collection:'L1合成'});
 const base={mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'L1 冻结时正文',variables:{},preserve:[]};
 const bare=(id,snapshot,resultIds,n=0)=>({id,groupId:'l1-'+id,kind:'generate',status:'done',stage:'完成 '+id,index:0,
  createdAt:n+1,updatedAt:n+10,resultIds,snapshot,nativeId:'l1-attempt-'+id,hidden:true});
 const recorded=(id,assetId,snapshot,actualReferenceIds,n)=>({id,assetId,jobId:id+'-job',createdAt:n,snapshot,
  prompt:snapshot.prompt,actualReferenceIds});
 const story={...base,mode:'reference',count:shot.total,batch:'series',storyboard:shot,sourceId:'frozen-source',
  inputs:{source:true,identity:false,recipe:false,decompose:false,white:false}};
 const old=recorded('formal-old','formal-old-image',story,['frozen-source'],30);
 const current=recorded('formal-now','formal-now-image',story,['frozen-source'],31);
 const order={...base,mode:'reference',sourceId:'frozen-source',inputs:{source:true,extraSourceIds:['frozen-extra'],
  identity:false,recipe:false,decompose:false,white:false}};
 const ordinary=recorded('ordered-work','ordered-image',order,['frozen-source','frozen-extra'],32);
 const jobs=[
  bare(old.jobId,old.snapshot,[old.assetId],30),bare(current.jobId,current.snapshot,[current.assetId],31),
  bare(ordinary.jobId,ordinary.snapshot,[ordinary.assetId],32),
  bare('job-reference-only',{...base,sourceId:'job-only'},[]),
  bare('orphan-result-job',base,['free-job-result']),
 ];
 jobs[0].index=jobs[1].index=shot.position-1;
 const card={id:'mixed-card',name:'合成人物',description:'',tags:[],sourceIds:['card-source'],mainSourceId:'card-source',
  referenceAssetIds:['card-source'],versions:[{id:'card-old-version',assetId:'card-old-image',confirmed:true,createdAt:4}],
  createdAt:3,updatedAt:5};
 return {assets:[...['free-alone','draft-decompose','frozen-source','frozen-extra','job-only','card-source','window-one','window-two',
  'white-existing','sketch-existing'].map(id=>makeAsset(id)),makeAsset('free-job-result','result'),makeAsset('card-old-image','portrait'),
  ...[old,current,ordinary].map(c=>makeAsset(c.assetId,'result',c.id))],jobs,cards:[card],creations:[old,current,ordinary]};
}
async function selectFormal(page,creationId,requestId){
 const read=await ok(page,bridge,{request:{op:'read',...coords,creationId}});
 const request={op:'select',...coords,creationId,requestId,creationVersion:read.candidate.creationVersion,
  expectedReviewRevision:read.reviewRevision};
 return {request,receipt:await ok(page,bridge,{request})};
}
async function gate(page,op){
 await page.evaluate(operation=>{
  const runtime=chrome.runtime,original=runtime.sendMessage.bind(runtime);
  const state={hit:false,completed:false,released:false,saves:[]};
  const blocked=new Promise(resolve=>{state.release=()=>{state.released=true;resolve();};});
  window.l1Gate=state;
  runtime.sendMessage=async(message,...args)=>{
   if(message?.op!==operation||state.hit){
    const reply=await original(message,...args);
    if(message?.op==='state'&&reply.ok)state.lastObservedDraft=reply.data.draft;
    if(message?.op==='draft.save')state.saves.push({sourceId:message.sourceId,expectedSourceId:message.expectedDraft?.sourceId,
     whiteId:message.inputs?.whiteId,reply});
    return reply;
   }
   state.hit=true;
   if(operation==='asset.add'){
    const result=await original(message,...args);state.reply=result;state.completed=true;
    await blocked;return result;
   }
   state.message=message;await blocked;
   const result=await original(message,...args);state.reply=result;state.completed=true;return result;
  };
 },op);
}
function gateState(page){
 return page.evaluate(()=>{const {release,...values}=window.l1Gate;return values;});
}
async function uploadPng(page,color){
 return Buffer.from(await page.evaluate(tint=>{
  const image=document.createElement('canvas');image.width=48;image.height=36;
  const ctx=image.getContext('2d');
  ctx.fillStyle=tint;ctx.fillRect(0,0,48,36);
  ctx.fillStyle='#dfaa28';ctx.fillRect(11,4,21,20);
  return image.toDataURL('image/png').split(',')[1];
 },color),'base64');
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
async function check(name,body,continueOnFailure=false){
 try{report.checks[name]={passed:true,...await body()};console.log(name+' passed');}
 catch(error){report.checks[name]={passed:false,error:error.stack??String(error)};if(!continueOnFailure)throw error;}
}
const only=(array,id)=>array.find(row=>row.id===id);
const wire=value=>JSON.parse(JSON.stringify(value));

async function checkRecycleRace(source){
 const {page}=source;
 await check('AR-P11-04-selected-image-recycled-before-commit',async()=>{
  const peer=await open(source.context,source.origin);
  const selected='window-two';
  await page.reload();
  const original=await ok(peer,'state');
  await gate(page,'draft.save');
  await label(page,'添加白模参考').click();
  const picker=page.getByRole('dialog',{name:'添加白模参考',exact:true});
  await label(picker,'本机资产').click();
  await label(picker,'选作白模参考：'+selected).click();
  await page.waitForFunction(()=>window.l1Gate.hit);
  const attempted=(await gateState(page)).message;
  assert.ok(attempted.inputs.extraWhiteIds.includes(selected));
  assert.equal(attempted.expectedDraft.sourceId,original.draft.sourceId);
  await ok(peer,'asset.update',{ids:[selected],patch:{deletedAt:8}});
  const competingState=await ok(peer,'state');
  const committed=await idb(peer);
  const recycled=only(committed.assets,selected);
  assert.ok(recycled.deletedAt);
  assert.ok(only(committed.images,selected)?.blob);
  assert.deepEqual(competingState.draft,original.draft);
  await page.evaluate(()=>window.l1Gate.release());
  await page.waitForFunction(()=>window.l1Gate.completed);
  await page.waitForFunction(()=>{
   const current=document.querySelector('.reference-picker');
   return !current||current.getAttribute('aria-busy')==='false';
  });
  const reply=(await gateState(page)).reply;
  const observed=await ok(peer,'state');
  const after=await idb(peer);
  report.recycleRace={selected,attemptedInputs:attempted.inputs,expectedDraft:attempted.expectedDraft,
   reply,competingDraft:competingState.draft,observedDraft:observed.draft,expectedRevision:competingState.referenceDraftVersion,
   observedRevision:observed.referenceDraftVersion,recycledAt:recycled.deletedAt,
   retainedHash:only(after.images,selected)?.blob,changedTables:Object.keys(after).filter(name=>JSON.stringify(after[name])!==JSON.stringify(committed[name]))};
  await peer.close();
  assert.ok(!reply.ok||reply.data?.saved===false,'submit accepted an image already in the recycle bin');
  assert.deepEqual(after,committed);
  assert.deepEqual(observed.draft,competingState.draft);
  assert.equal(observed.referenceDraftVersion,competingState.referenceDraftVersion);
  if(!reply.ok)assert.match(reply.error,/图片|参考/);
  return report.recycleRace;
 },true);
}

async function checkToolbar(source){
 const {page}=source;
 for(const ingress of ['file','paste','drop']){
  await check('AR-P11-05-toolbar-'+ingress,async()=>{
   await page.reload();
   await nav(page,'工作台').click();
   const peer=await open(source.context,source.origin);
   const original=(await ok(peer,'state')).draft;
   const beforeUpload=await idb(peer);
   await gate(page,'asset.add');
   const input=page.locator('.source-toolbar input[type=file]');
   const png=await uploadPng(page,({file:'#a9c723',paste:'#a61660',drop:'#017c56'})[ingress]);
   const name='L1 工具栏 '+ingress+'.png';
   if(ingress==='file'){
    await input.setInputFiles({name,mimeType:'image/png',buffer:png});
   }else{
    await page.evaluate(({name,bytes,ingress})=>{
     const data=new DataTransfer();
     data.items.add(new File([new Uint8Array(bytes)],name,{type:'image/png'}));
     if(ingress==='paste'){
      window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
     }else{
      const target=document.querySelector('.experience-references,.creator-panel');
      if(!target)throw Error('workbench sample drop area not found');
      target.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
     }
    },{name,bytes:Array.from(png),ingress});
   }
   await page.waitForFunction(()=>window.l1Gate.completed);
   const upload=(await gateState(page)).reply;
   assert.equal(upload.ok,true,upload.error);
   const sourceId=original.sourceId==='window-one'?'window-two':'window-one';
   const winner=await ok(peer,'draft.save',{...original,sourceId,expectedDraft:original});
   assert.equal(winner.saved,true);
   await page.waitForFunction(id=>document.querySelector('.slot-source img')?.getAttribute('data-preview-asset')===id,sourceId);
   const committed=await idb(peer);
   const storage=await peer.evaluate(()=>chrome.storage.local.get(['draft','colorRevision','referenceDraftRevision']));
   await page.evaluate(()=>window.l1Gate.release());
   await page.waitForFunction(()=>!document.querySelector('.source-toolbar input[type=file]')?.disabled);
   const observed=(await ok(peer,'state')).draft;
   const after=await idb(peer);
   const postStorage=await peer.evaluate(()=>chrome.storage.local.get(['draft','colorRevision','referenceDraftRevision']));
   const attempt=(await gateState(page)).saves;
   const evidence={ingress,originalSource:original.sourceId,winningSource:sourceId,winner:winner.draft,observed,
    uploadId:upload.data.id,imageHash:only(committed.images,upload.data.id)?.blob,attempts:attempt,
    samePersistence:JSON.stringify(storage)===JSON.stringify(postStorage),
    changedTables:Object.keys(after).filter(name=>JSON.stringify(after[name])!==JSON.stringify(committed[name]))};
   report.toolbarEvidence??={};report.toolbarEvidence[ingress]=evidence;
   await peer.close();
   assert.ok(evidence.imageHash);
   assert.deepEqual(after.jobs,beforeUpload.jobs);
   assert.deepEqual(observed,winner.draft);
   assert.deepEqual(after,committed);assert.deepEqual(postStorage,storage);
   assert.ok(attempt.every(step=>step.reply.data?.saved===false),'late toolbar upload may not save');
   return evidence;
  },true);
 }
}

async function checkMixedScope(source){
 const {page}=source;
 const first=await selectFormal(page,'formal-old','l1-first');
 const last=await selectFormal(page,'formal-now','l1-replace');
 assert.equal(last.receipt.previousSelection.assetId,first.receipt.selection.assetId);
 const ids=['free-alone','free-job-result','draft-decompose','frozen-extra','job-only','card-old-image','formal-old-image','formal-now-image'];
 await ok(page,'asset.update',{ids,patch:{deletedAt:9}});
 assert.equal((await ok(page,'state')).draft.inputs.decomposeId,'draft-decompose');
 const before=await idb(page);
 await check('AR-P11-07-mixed-batch-real-workbench',async()=>{
  await nav(page,'我的资产').click();
  await label(page,'回收站').click();
  for(const id of ids)await page.locator('[data-asset-id="'+id+'"] input[type=checkbox]').check();
  await page.evaluate(()=>{
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);
   window.l1Purge=[];
   chrome.runtime.sendMessage=async(message,...args)=>{
    const result=await send(message,...args);
    if(message?.op==='asset.purge')window.l1Purge.push({id:message.id,result});
    return result;
   };
  });
  page.once('dialog',dialog=>dialog.accept());
  await label(page,'永久删除').click();
  await page.waitForFunction(expected=>window.l1Purge.length===expected,ids.length);
  const purgeReplies=await page.evaluate(()=>window.l1Purge);
  report.purgeReplies=purgeReplies;
  assert.deepEqual(purgeReplies.filter(item=>item.result.ok).map(item=>item.id).sort(),ids.slice(0,2).sort());
  const message=await page.getByText(/已永久删除 [0-9]+ 张/).first().innerText({timeout:5000});
  assert.match(message,/已永久删除 2 张，6 张保留/);
  const after=await idb(page);
  assert.deepEqual(after.assets,before.assets.filter(row=>!ids.slice(0,2).includes(row.id)));
  assert.deepEqual(after.images,before.images.filter(row=>!ids.slice(0,2).includes(row.id)));
  assert.deepEqual(after.jobs,before.jobs.map(job=>job.id==='orphan-result-job'?{...job,resultIds:[]}:job));
  for(const name of Object.keys(before).filter(name=>!['assets','images','jobs'].includes(name)))assert.deepEqual(after[name],before[name],name);
  const returned=await ok(page,bridge,{request:{op:'check',...coords,requestId:first.request.requestId}});
  assert.deepEqual(returned,first.receipt);
  assert.deepEqual((await ok(page,bridge,{request:{op:'read',...coords}})).selection,last.receipt.selection);
  return {message,deleted:ids.slice(0,2),retained:ids.slice(2),sourceJobs:after.jobs.map(({id,nativeId,resultIds})=>({id,nativeId,resultIds})),
   preservedImageHashes:after.images.filter(row=>ids.slice(2).includes(row.id)),firstReceipt:returned};
 });
 await check('AR-P11-05-closed-late-upload-other-window',async()=>{
  const peer=await open(source.context,source.origin);
  await nav(page,'工作台').click();
  await gate(page,'asset.add');
  await label(page,'添加白模参考').click();
  const picker=page.getByRole('dialog',{name:'添加白模参考',exact:true});
  const png=await uploadPng(page,'#586db0');
  await picker.locator('input[type=file]').setInputFiles({name:'L1 迟到合成上传.png',mimeType:'image/png',buffer:png});
  await page.waitForFunction(()=>window.l1Gate.completed);
  const imported=(await gateState(page)).reply;
  assert.equal(imported.ok,true,imported.error);
  await page.keyboard.press('Escape');
  await picker.waitFor({state:'detached'});
  const draft=(await ok(peer,'state')).draft;
  const next=await ok(peer,'draft.save',{...draft,sourceId:'window-two',prompt:'L1 另一窗先保存',expectedDraft:draft});
  assert.equal(next.saved,true);
  const committed=await idb(peer);
  await page.evaluate(()=>window.l1Gate.release());
  await page.waitForTimeout(250);
  assert.deepEqual((await ok(peer,'state')).draft,next.draft);
  assert.deepEqual(await idb(peer),committed);
  assert.ok(only(committed.images,imported.data.id));
  await peer.close();
  return {draft:next.draft,locallyImportedId:imported.data.id,assetImageHash:only(committed.images,imported.data.id).blob};
 });
 await check('AR-P11-04-real-reference-CAS-cross-window',async()=>{
  await page.reload();
  const peer=await open(source.context,source.origin);
  await gate(page,'draft.save');
  await label(page,'添加线稿参考').click();
  const picker=page.getByRole('dialog',{name:'添加线稿参考',exact:true});
  await label(picker,'本机资产').click();
  await label(picker,'选作线稿参考：window-one').click();
  await page.waitForFunction(()=>window.l1Gate.hit);
  const stale=(await gateState(page)).message;
  assert.equal(stale.inputs.sketchId,'window-one');
  const old=(await ok(peer,'state')).draft;
  const winner=await ok(peer,'draft.save',{...old,prompt:'L1 跨窗 CAS 胜者',expectedDraft:old});
  assert.equal(winner.saved,true);
  const committed=await idb(peer);
  await page.evaluate(()=>window.l1Gate.release());
  await page.waitForFunction(()=>window.l1Gate.completed);
  const reply=(await gateState(page)).reply;
  if(reply.ok)assert.equal(reply.data.saved,false);
  else assert.match(reply.error,/参考选择所属草稿已变化/);
  assert.deepEqual((await ok(peer,'state')).draft,winner.draft);
  assert.deepEqual(await idb(peer),committed);
  await page.keyboard.press('Escape');
  await picker.waitFor({state:'detached'});
  const useLatest=label(page,'载入最新草稿');
  if(await useLatest.isVisible())await useLatest.click();
  await peer.close();
  return {attemptedSketch:stale.inputs.sketchId,authoritativeDraft:winner.draft,receipt:reply};
 });
 await check('AR-P11-03-frozen-work-versus-current-draft',async()=>{
  await page.reload();
  await nav(page,'我的资产').click();
  await label(page.locator('[data-asset-id="ordered-image"]'),'ordered-image').click();
  const detail=page.getByRole('complementary',{name:'资产详情'});
  const before=await idb(page);
  await detail.getByText('查看作品冻结方案与差异',{exact:true}).click();
  const rows=await detail.getByRole('list',{name:'冻结选图及通道证据'}).getByRole('listitem').allTextContents();
  assert.deepEqual(rows,['frozen-source · 上传状态未知 · 通道用途未知','当前不可查看 · 上传状态未知 · 通道用途未知']);
  assert.deepEqual(await idb(page),before);
  const work=only(before.creations,'ordered-work'),j=only(before.jobs,work.jobId);
  assert.deepEqual(work.actualReferenceIds,['frozen-source','frozen-extra']);
  assert.equal(j.nativeId,'l1-attempt-ordered-work-job');
  assert.deepEqual(work.snapshot,j.snapshot);
  return {rows,jobId:j.id,originalAttempt:j.nativeId,frozenIds:work.actualReferenceIds,
   currentSource:(await ok(page,'state')).draft.sourceId,draftReadOnly:true};
 });
 await check('AR-P11-08-mixed-zip-keep-and-copy-original-attempt',async()=>{
  const original=await idb(page);
  const zip=await downloadZip(page);
  const info=JSON.parse(strFromU8(unzipSync(zip)['manifest.json']));
  assert.equal(info.schema,3);
  const importedTarget=await launch('zip');
  const target=importedTarget.page;
  const kept=await importZip(target,zip,'keep');
  const state=await idb(target);
  const sameJob=only(original.jobs,'ordered-work-job');
  assert.deepEqual(wire(only(state.jobs,sameJob.id)),wire(sameJob));
  assert.deepEqual(wire(only(state.creations,'ordered-work')),wire(only(original.creations,'ordered-work')));
  assert.deepEqual(await ok(target,bridge,{request:{op:'check',...coords,requestId:first.request.requestId}}),first.receipt);
  assert.deepEqual(await ok(target,bridge,{request:first.request}),first.receipt);
  assert.deepEqual(await idb(target),state);
  const copied=await importZip(target,zip,'copy');
  const after=await idb(target);
  const alternate=after.creations.find(c=>c.id!=='ordered-work'&&c.prompt===sameJob.snapshot.prompt&&!c.snapshot.storyboard);
  assert.ok(alternate);
  const copyJob=only(after.jobs,alternate.jobId);
  assert.ok(copyJob);
  assert.notEqual(copyJob.id,sameJob.id);
  assert.deepEqual(copyJob.resultIds,[alternate.assetId]);
  assert.deepEqual(wire(only(after.jobs,sameJob.id)),wire(sameJob));
  assert.equal(copyJob.nativeId,sameJob.nativeId);
  assert.deepEqual(alternate.snapshot,copyJob.snapshot);
  assert.deepEqual(alternate.actualReferenceIds,[copyJob.snapshot.sourceId,...copyJob.snapshot.inputs.extraSourceIds]);
  assert.notDeepEqual(alternate.actualReferenceIds,only(original.creations,'ordered-work').actualReferenceIds);
  assert.deepEqual(alternate.actualReferenceIds.map(id=>only(after.images,id).blob),only(original.creations,'ordered-work').actualReferenceIds.map(id=>only(original.images,id).blob));
  const nextFormal=after.creations.find(c=>c.snapshot.storyboard&&c.snapshot.storyboard.planId!==coords.planId);
  const nextCoords={planId:nextFormal.snapshot.storyboard.planId,shotId:nextFormal.snapshot.storyboard.shot.id};
  assert.equal(nextCoords.shotId,coords.shotId);
  assert.equal(await ok(target,bridge,{request:{op:'check',...nextCoords,requestId:first.request.requestId}}),null);
  const formalMeta=after.meta.filter(row=>row.id.startsWith('seriesFinal:v1:receipt:'+nextCoords.planId+':'));
  assert.equal(formalMeta.length,2);
  await writeFile(join(run,'mixed-post-purge-v3.zip'),zip);
  return {sha256:sha(zip),kept:kept.preview,copied:copied.preview,keptOriginalAttempt:sameJob.nativeId,localCopyJob:copyJob.id,
   localCopyAttempt:copyJob.nativeId??null,originalArchivedInZip:only(info.jobs,sameJob.id).nativeId,copyPlan:nextCoords.planId,
   copyReceiptIds:formalMeta.map(row=>row.value.receipt.requestId),oldRequestUnavailableInCopy:true,
   archivedReferencesBefore:only(original.creations,'ordered-work').actualReferenceIds,archivedReferencesCopy:alternate.actualReferenceIds};
 });
 await check('AR-P11-04-same-target-upload',async()=>{
  await page.reload();
  await nav(page,'工作台').click();
  const old=(await ok(page,'state')).draft;
  const before=await idb(page);
  await label(page,'添加线稿参考').click();
  const picker=page.getByRole('dialog',{name:'添加线稿参考',exact:true});
  const png=await uploadPng(page,'#1f875d');
  await picker.locator('input[type=file]').setInputFiles({name:'L1 同稿合成线稿.png',mimeType:'image/png',buffer:png});
  await picker.waitFor({state:'detached'});
  const draft=(await ok(page,'state')).draft,after=await idb(page);
  const asset=after.assets.find(row=>row.name==='L1 同稿合成线稿.png');
  assert.ok(asset);
  assert.equal(draft.inputs.sketchId,asset.id);
  assert.equal(draft.inputs.sketch,true);
  assert.deepEqual(draft,{...old,inputs:{...old.inputs,sketch:true,sketchId:asset.id}});
  assert.deepEqual(after.jobs,before.jobs);
  assert.deepEqual(after.creations,before.creations);
  return {sourceId:draft.sourceId,selectedId:asset.id,selectedSha256:only(after.images,asset.id).blob};
 });
 for(const variant of ['changed-source','changed-slot','source-roundtrip']){
  await check('AR-P11-05-open-late-upload-'+variant,async()=>{
   const peer=await open(source.context,source.origin);
   const prior=(await ok(peer,'state')).draft;
   const stillSelected={...prior.inputs};delete stillSelected.whiteId;delete stillSelected.extraWhiteIds;
   const reset=await ok(peer,'draft.save',{...prior,inputs:{...stillSelected,white:false},expectedDraft:prior});
   assert.equal(reset.saved,true);
   const target=reset.draft;
   const targeted=(await ok(peer,'state')).referenceDraftVersion;
   await page.reload();
   await nav(page,'工作台').click();
   await gate(page,'asset.add');
   await label(page,'添加白模参考').click();
   const picker=page.getByRole('dialog',{name:'添加白模参考',exact:true});
   const png=await uploadPng(page,variant==='changed-source'?'#b02d51':'#287e78');
   await picker.locator('input[type=file]').setInputFiles({name:'L1 开窗迟到 '+variant+'.png',mimeType:'image/png',buffer:png});
   await page.waitForFunction(()=>window.l1Gate.completed);
   const upload=(await gateState(page)).reply;
   assert.equal(upload.ok,true,upload.error);
   const next=variant!=='changed-slot'?{...target,sourceId:target.sourceId==='window-two'?'window-one':'window-two'}:
    {...target,inputs:{...target.inputs,white:true,whiteId:'white-existing'}};
   let winner=await ok(peer,'draft.save',{...next,expectedDraft:target});
   assert.equal(winner.saved,true);
   if(variant!=='changed-slot'){
    await page.waitForFunction(id=>document.querySelector('.slot-source img')?.getAttribute('data-preview-asset')===id,winner.draft.sourceId);
   }else{
    await page.waitForFunction(()=>window.l1Gate.lastObservedDraft?.inputs?.whiteId==='white-existing');
   }
   if(variant==='source-roundtrip'){
    const reverted=await ok(peer,'draft.save',{...target,expectedDraft:winner.draft});
    assert.equal(reverted.saved,true);
    const restored=await ok(peer,'draft.save',{...target,expectedDraft:reverted.draft});
    assert.equal(restored.saved,true);
    assert.deepEqual(restored.draft,target);
    await page.waitForFunction(id=>document.querySelector('.slot-source img')?.getAttribute('data-preview-asset')===id,target.sourceId);
    winner=restored;
   }
   const committed=await idb(peer);
   const winningVersion=(await ok(peer,'state')).referenceDraftVersion;
   if(targeted!==undefined){assert.ok(winningVersion);assert.notEqual(winningVersion,targeted);}
   const storedBefore=await peer.evaluate(()=>chrome.storage.local.get(['draft','colorRevision','referenceDraftRevision']));
   await page.evaluate(()=>window.l1Gate.release());
   await page.waitForFunction(()=>{
    const current=document.querySelector('.reference-picker');
    return !current||current.getAttribute('aria-busy')==='false';
   });
   const finalState=await ok(peer,'state');
   const observed=finalState.draft,after=await idb(peer);
   const attempt=(await gateState(page)).saves;
   const evidence={variant,originalDraft:target,authoritativeDraft:winner.draft,observedDraft:observed,
    versions:{targeted,winning:winningVersion,observed:finalState.referenceDraftVersion},
    uploadId:upload.data.id,imageHash:only(after.images,upload.data.id)?.blob,attempts:attempt,
    changedTables:Object.keys(after).filter(name=>JSON.stringify(after[name])!==JSON.stringify(committed[name])),storedBefore,
    storedAfter:await peer.evaluate(()=>chrome.storage.local.get(['draft','colorRevision','referenceDraftRevision']))};
   await peer.close();
   report.lateEvidence??={};report.lateEvidence[variant]=evidence;
   assert.deepEqual(observed,winner.draft,'late upload must preserve the draft committed by the other window');
   assert.deepEqual(evidence.changedTables,[]);
   assert.equal(finalState.referenceDraftVersion,winningVersion);
   assert.deepEqual(evidence.storedAfter,evidence.storedBefore);
   assert.ok(attempt.every(step=>step.reply.data?.saved===false),'late operation may not save');
   return evidence;
  },true);
 }
}

try{
 const source=await launch('source'),{page}=source;
 const fixtureRows=fixture();
 await idb(page,fixtureRows,'seed');
 await page.reload();
 const stateBefore=await ok(page,'state');
 const initial={...stateBefore.draft,sourceId:'window-one',prompt:'L1 当前稿起点',inputs:{source:true,identity:false,recipe:false,
  decompose:true,decomposeId:'draft-decompose',white:false,whiteId:'white-existing',sketch:false,sketchId:'sketch-existing'}};
 const firstDraft=await ok(page,'draft.save',{...initial,expectedDraft:stateBefore.draft});
 assert.equal(firstDraft.saved,true);
 // The ordinary source-change rule clears old derived slots. Set the fixture slots after choosing the source.
 const withSlots=await ok(page,'draft.save',{...firstDraft.draft,inputs:initial.inputs,expectedDraft:firstDraft.draft});
 assert.equal(withSlots.saved,true);
 assert.equal((await ok(page,'state')).draft.inputs.decomposeId,'draft-decompose');
 if(mode==='--toolbar-only')await checkToolbar(source);
 else if(mode==='--recycle-race')await checkRecycleRace(source);
 else await checkMixedScope(source);
 if(Object.values(report.checks).some(result=>!result.passed))process.exitCode=1;
 assert.ok(report.sessions.every(item=>!item.external.length&&!item.errors.length));

}catch(error){report.failure=error.stack??String(error);process.exitCode=1;}
finally{
 for(const context of contexts.reverse())await context.close();
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
 if(report.failure)console.error(report.failure);
}
