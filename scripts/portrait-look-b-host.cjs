// Run after npm run build. PLAYWRIGHT_CORE and CHROMIUM_PATH may point to existing installations.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

async function run(){
 const root=path.resolve(__dirname,'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-look-b-'));
 const extension=path.join(temp,'extension');
 await fs.cp(path.join(root,'dist','extension'),extension,{recursive:true});
 const mf=path.join(extension,'manifest.json'),manifest=JSON.parse(await fs.readFile(mf));
 manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');manifest.host_permissions=[];manifest.content_scripts=[];
 await fs.writeFile(mf,JSON.stringify(manifest));
 const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
 const url='chrome-extension://'+id+'/index.html?standalone=1';
 let browser;
 async function launch(profile){
  browser=await chromium.launchPersistentContext(path.join(temp,profile),{headless:true,executablePath:process.env.CHROMIUM_PATH,
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension]});
  await browser.route(/^https?:/,r=>r.abort());
 }
 async function window(){
  const page=await browser.newPage();await page.goto(url);
  await page.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
  return async(op,args={})=>{
   const r=await page.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...args});
   if(!r.ok)throw Error(op+' '+r.error);return r.data;
  };
 }
 try{
  await launch('initial');const first=await window(),second=await window();
  const png=await browser.pages().at(-1).evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=24;
   const ctx=c.getContext('2d');ctx.fillStyle='#786d79';ctx.fillRect(0,0,24,24);return c.toDataURL();});
  const ref=await first('asset.add',{dataUrl:png,name:'合成参考',setDraft:false});
  const card=await first('card.save',{card:{name:'合成人物',description:'',sourceIds:[ref.id],mainSourceId:ref.id,referenceAssetIds:[ref.id]}});
  await first('prefs.save',{prefs:{quick:{characterId:card.id,ratio:'1:1',mode:'prompt',count:1}}});
  await first('draft.save',{prompt:'隔离验收',inputs:{source:false,identity:true,recipe:true,white:false,decompose:false}});
  const open=await first('portraitLook.open',{schema:2});assert.equal(open.stopReason,undefined);
  const key=open.creationKey,choice={creationKey:key,look:{id:'integration-camera-color',revision:['1',...open.context.owners.filter(r=>['camera_variation','photographic_color'].includes(r.owner)).map(r=>r.libraryDigest)].join('.')},picked:[],mode:'full'};
  const inspect=(call,chosen)=>call('portraitLook.inspect',{schema:2,choice:{...choice,picked:chosen}});
  const main=(await inspect(first,[])).differences.filter(r=>r.source==='selection');
  async function prepare(call,owner,requestId){
   const view=await inspect(call,[main.find(r=>r.owner===owner).id]);assert.ok(view.approval,JSON.stringify(view.stopReason));
   return {creationKey:key,action:'apply',approval:view.approval,requestId};
  }
  const dispatch=(call,operation)=>call('portraitLook.dispatch',{schema:2,operation});
  const cam=await prepare(first,'camera_variation','cam'),stale=await prepare(second,'photographic_color','old-color');
  const [ca,dup]=await Promise.all([dispatch(first,cam),dispatch(second,cam)]);
  assert.equal(ca.state,'applied');assert.deepEqual(dup,ca);
  assert.equal((await second('state')).prefs.quick.ratio,'3:4');
  assert.equal((await dispatch(second,stale)).state,'blocked');
  const colorRequest=await prepare(second,'photographic_color','color');
  await browser.pages().at(-1).evaluate(async operation=>{
   const reply=await chrome.runtime.sendMessage({portraitStudio:1,op:'portraitLook.dispatch',schema:2,operation});
   if(!reply.ok)throw Error(reply.error);
   // Drop the successful reply at the caller boundary. No second dispatch.
  },colorRequest);
  const color=await first('portraitLook.check',{schema:2,creationKey:key,requestId:colorRequest.requestId});
  assert.equal(color.state,'applied');
  const before=(await first('state')).draft;
  const text='新手写文字，撤销后保留';
  assert.equal((await first('draft.save',{...before,expectedDraft:before,prompt:text})).saved,true);
  const undo=await dispatch(second,{creationKey:key,requestId:'undo-color',action:'undo',receiptId:color.receiptId});
  assert.equal(undo.state,'undone');
  const state=await first('state');assert.equal(state.draft.prompt,text);assert.equal(state.prefs.quick.ratio,'3:4');
  assert.deepEqual(state.draft.inputs.parameters.map(p=>p.id),['camera_variation']);
  await assert.rejects(()=>first('job.create',{request:{kind:'generate'}}),/冻结/);
  assert.equal((await first('state')).jobs.length,0);
  const backup=await first('backup.export',{scope:{type:'all'}});const chunks=[];
  for(let offset=0;offset<backup.total;){const c=await first('backup.downloadChunk',{token:backup.token,offset});chunks.push({offset,data:c.data});offset=c.nextOffset;}
  await browser.close();await launch('initial');const reopen=await window();
  async function check(call){
   assert.equal((await call('portraitLook.open',{schema:2})).creationKey,key);
   const outcomes=[];for(const requestId of ['cam','old-color','color','undo-color'])outcomes.push((await call('portraitLook.check',{schema:2,creationKey:key,requestId})).state);
   assert.deepEqual(outcomes,['applied','blocked','applied','undone']);
   assert.deepEqual((await inspect(call,[])).receipts.map(r=>r.action),['apply','apply','undo']);
   return outcomes;
  }
  const results=await check(reopen);
  const missing={schema:2,creationKey:key,requestId:'not-delivered'};
  const query=await reopen('portraitLook.check',missing);
  assert.equal(query.state,'unknown');assert.equal(query.pending,false);
  const sealed=await reopen('portraitLook.check',{...missing,settleMissing:true});
  assert.equal(sealed.reason.code,'REQUEST_NOT_RECEIVED');
  assert.deepEqual(await dispatch(reopen,{...cam,requestId:missing.requestId}),sealed);
  assert.equal((await reopen('portraitLook.history',{schema:2,creationKey:key})).receipts.length,3);
  await browser.close();await launch('restore');const restored=await window();
  const upload=await restored('backup.uploadBegin',{size:backup.total});
  for(const c of chunks)await restored('backup.uploadChunk',{token:upload.token,...c});
  assert.equal((await restored('backup.inspect',{token:upload.token})).hasLookDraft,true);
  await restored('backup.import',{token:upload.token,policy:'keep',restoreLookDraft:true,restorePreferences:true});
  await check(restored);assert.equal((await restored('state')).draft.prompt,text);
  assert.deepEqual((await restored('state')).draft.inputs.parameters,state.draft.inputs.parameters);
  assert.equal((await inspect(restored,[])).receipts.some(r=>r.canUndo),false);
  // Only seed the prior artwork; all new jobs below use production RPCs and compiler.
  // Native messaging and outbound network are disabled for the entire profile.
  const [ordinary]=await restored('job.create',{request:{kind:'generate',prompt:'独立的普通拍摄',ratio:'1:1',provider:'codex'}});
  assert.equal(ordinary.snapshot.ratio,'1:1');assert.equal(ordinary.snapshot.inputs?.parameters,undefined);
  const parent={id:'prior-art',assetId:ref.id,jobId:ordinary.id,createdAt:1,prompt:'历史作品',actualReferenceIds:[ref.id],snapshot:ordinary.snapshot};
  await browser.pages().at(-1).evaluate(parent=>new Promise((resolve,reject)=>{
   const r=indexedDB.open('portrait-studio-v1');
   r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('creations','readwrite');
    tx.objectStore('creations').add(parent);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error);};
  }),parent);
  const continuation={kind:'generate',operation:'create',parentCreationId:parent.id,provider:'codex',prompt:'继续原画幅'};
  const variants=await restored('job.continueMany',{requests:[continuation,{...continuation,prompt:'横版',ratio:'16:9'}]});
  assert.deepEqual(variants.map(j=>j.snapshot.ratio),['1:1','16:9']);
  for(const job of variants){assert.equal(job.snapshot.parentCreationId,parent.id);
   assert.deepEqual(job.snapshot.identity,ordinary.snapshot.identity);assert.equal(job.snapshot.inputs?.parameters,undefined);}
  assert.equal((await restored('state')).prefs.quick.ratio,'3:4');
  console.log(JSON.stringify({browser:browser.browser().version(),windows:2,startingRatio:'1:1',finalRatio:state.prefs.quick.ratio,
   blocks:state.draft.inputs.parameters.map(p=>p.id),handwritten:state.draft.prompt,operationsAfterRestart:results,
   sealedOriginal:sealed.reason.code,ordinaryRatio:ordinary.snapshot.ratio,continuationRatios:variants.map(j=>j.snapshot.ratio),restoredFromFullBackup:true,receipts:[ca,color,undo].map(r=>({id:r.receiptId,revision:r.draftRevision})),lookJobs:state.jobs.length},null,2));
 }finally{
  await browser?.close();
  if(path.dirname(temp)!==os.tmpdir()||!path.basename(temp).startsWith('yingzuo-look-b-'))throw Error('临时目录异常');
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:250});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
