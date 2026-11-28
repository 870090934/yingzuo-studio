// Run with unpacked old and candidate builds. Each invocation creates a disposable profile.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const [old,current,output]=process.argv.slice(2);
assert.ok(old&&current&&output,'Usage: node browser.mjs OLD_EXTENSION CANDIDATE_EXTENSION OUTPUT_DIRECTORY');
await mkdir(output,{recursive:true});
const run=await mkdtemp(join(resolve(output),'chromium-')), profile=join(run,'profile');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const hash=b=>createHash('sha256').update(b).digest('hex');
const fixtures=JSON.parse(await readFile(new URL('../../experience/packages/p06-draft/合成旧档金样.json',import.meta.url)));
const vectors=JSON.parse(await readFile(new URL('../../experience/packages/p06-draft/host/legacy-examples.json',import.meta.url)));
const report={launches:[],registrationStarts:[],cases:[],external:[],pageErrors:[]};
const key='p06:legacy-copy:v1';
let context,page,worker;
async function open(folder,phase){
 const mount=join(run,phase);
 await cp(folder,mount,{recursive:true,force:true});
 const manifest=JSON.parse(await readFile(join(mount,'manifest.json')));
 const sourceVersion=manifest.version;manifest.version='0.1.67.'+(100+report.launches.length);
 const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
 const program=await readFile(join(mount,manifest.background.service_worker));
 const workerName='worker-'+hash(program).slice(0,20)+'.js';
 await writeFile(join(mount,workerName),program);manifest.background.service_worker=workerName;
 manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
 await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
 const launch=async()=>{const browserContext=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROMIUM_PATH,headless:true,
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
  browserContext.on('request',r=>{if(/^https?:/.test(r.url()))report.external.push(new URL(r.url()).origin);});
  browserContext.on('page',p=>{p.on('websocket',s=>report.external.push(new URL(s.url()).origin));p.on('pageerror',e=>report.pageErrors.push(e.message));});
  await browserContext.route(/^https?:/,r=>r.abort());return browserContext;
 };
 // Settle Chrome's unpacked MV3 registration before exercising the workbench.
 // A package change may invalidate an existing message port on the first process.
 if(report.launches.length){
  const bootstrap=await launch();
  try{const manager=await bootstrap.newPage();await manager.goto('chrome://extensions/');
   await manager.waitForFunction(async id=>(await chrome.developerPrivate.getExtensionsInfo()).some(i=>i.id===id&&i.state==='ENABLED'),id);
   const warm=await bootstrap.newPage();await warm.goto('chrome-extension://'+id+'/index.html?standalone=1');
   const registered=bootstrap.serviceWorkers().find(w=>w.url().endsWith('/'+workerName))??await bootstrap.waitForEvent('serviceworker',{predicate:w=>w.url().endsWith('/'+workerName)});
   assert.equal(await registered.evaluate(()=>chrome.runtime.getManifest().version),manifest.version);report.registrationStarts.push(phase);
  }finally{await bootstrap.close();}
 }
 context=await launch();
 try{
  page=await context.newPage();
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const manager=await context.newPage();await manager.goto('chrome://extensions/');
  const info=await manager.evaluate(async id=>(await chrome.developerPrivate.getExtensionsInfo()).find(i=>i.id===id),id);
  assert.equal(resolve(info.path),resolve(mount));assert.equal(info.version,manifest.version);await manager.close();
  worker=context.serviceWorkers().find(w=>w.url().endsWith('/'+workerName))??await context.waitForEvent('serviceworker',{predicate:w=>w.url().endsWith('/'+workerName),timeout:15000});
  const state=await page.evaluate(()=>Promise.race([chrome.runtime.sendMessage({portraitStudio:1,op:'state'}),
   new Promise((_,reject)=>setTimeout(()=>reject(Error('state RPC timed out')),6000))]));
  assert.equal(state.ok,true,state.error);
  await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({state:'attached',timeout:15000});
  assert.ok(worker.url().endsWith('/'+workerName));
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),manifest.version);
  const loaded=await page.evaluate(async names=>{const sums=[];for(const name of names){
   const resource=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});const bytes=await resource.arrayBuffer();
   sums.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join(''));
  }return sums;},[workerName,'ui.js']);
  assert.deepEqual(loaded,[hash(program),hash(await readFile(join(mount,'ui.js')))]);
  await worker.evaluate(async()=>{
   const db=await new Promise((ok,fail)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);});
   globalThis.fixtureDb=(table,method,arg)=>new Promise((ok,fail)=>{
    const tx=db.transaction(table,method==='get'?'readonly':'readwrite'),req=tx.objectStore(table)[method](arg);
    tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error);
   });
   globalThis.fixtureWrites=0;
   for(const method of ['put','add','delete','clear']){
    const original=IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method]=function(...args){
     globalThis.fixtureWrites++;
     const req=original.apply(this,args);
     if(globalThis.fixtureAbort&&this.name==='meta'&&args[0]?.id==='p06:legacy-copy:v1'){
      globalThis.fixtureAbort=false;req.addEventListener('success',()=>this.transaction.abort());
     }
     return req;
    };
   }
   globalThis.localDraftWrites=0;
   chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,'draft'))globalThis.localDraftWrites++;});
  });
  report.launches.push({phase,sourceVersion,testManifestVersion:manifest.version,id,chromium:context.browser().version(),workerSha256:hash(await readFile(join(mount,manifest.background.service_worker))),uiSha256:hash(await readFile(join(mount,'ui.js')))});
 }catch(e){report.failure={phase,error:e.message,body:(await page.locator('body').innerText().catch(()=>'' )).slice(0,500)};await context.close();context=undefined;throw e;}
}
const rpc=(op,args={})=>page.evaluate(([op,args])=>chrome.runtime.sendMessage({portraitStudio:1,op,...args}),[op,args]);
const ok=async(op,args)=>{const r=await rpc(op,args);assert.equal(r.ok,true,r.error);return r.data;};
const db=(table,method,arg)=>worker.evaluate(([t,m,a])=>globalThis.fixtureDb(t,m,a),[table,method,arg]);
const readDraft=()=>worker.evaluate(async()=>(await chrome.storage.local.get('draft')).draft);
const seedDraft=raw=>worker.evaluate(value=>chrome.storage.local.set({draft:value}),raw);
const counts=()=>worker.evaluate(()=>[globalThis.fixtureWrites,globalThis.localDraftWrites]);
async function reload(){await page.reload();await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({state:'attached'});}
async function shut(){await context.close();context=undefined;}
const inspect=()=>ok('draft.legacy.inspect');
const copy=(v,patch={})=>rpc('draft.legacy.saveCopy',{expectedDigest:v.digest,expectedRevision:v.revision,...patch});
const original=fixtures[0].old;

async function verifyCopyActivation(method){
 await seedDraft(original);await reload();
 const panel=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 const save=panel.getByRole('button',{name:'另存兼容副本',exact:true});
 const editor=page.getByRole('textbox',{name:'创作提示词',exact:true}).first();
 await panel.locator('summary').click();await save.waitFor();
 const text='编辑框直接另存 · '+method;
 await editor.fill(text);
 await page.locator('.draft-save-state').filter({hasText:'仅可另存兼容副本'}).first().waitFor();
 assert.ok(await editor.evaluate(el=>el===document.activeElement));
 const previous=await inspect();
 await page.evaluate(()=>{
  globalThis.activationEvents=[];
  for(const event of ['pointerdown','pointerup','click','keydown'])
   document.addEventListener(event,e=>{
    if(e.target instanceof HTMLButtonElement&&e.target.hasAttribute('data-save-legacy-copy'))
     globalThis.activationEvents.push([event,e.isTrusted,e.type==='keydown'?e.key:null]);
   },true);
 });
 if(method==='mouse'){
  await save.click();
 }else{
  for(let i=0;i<16&&!await save.evaluate(el=>el===document.activeElement);i++)await page.keyboard.press('Tab');
  assert.ok(await save.evaluate(el=>el===document.activeElement),'Tab reaches the native save button');
  assert.equal(await db('meta','get',key),undefined,'Tab alone does not activate save');
  await page.keyboard.press(method);
 }
 await panel.getByText('兼容副本已保存，原稿保留。',{exact:true}).waitFor();
 const events=await page.evaluate(()=>globalThis.activationEvents);
 assert.ok(events.every(e=>e[1]));assert.equal(events.filter(e=>e[0]==='click').length,1);
 assert.deepEqual(events.map(e=>e[0]),method==='mouse'?['pointerdown','pointerup','click']:['keydown','click']);
 const stored=(await db('meta','get',key)).value;
 assert.equal(stored.revision,1);assert.equal(stored.draft.prompt,text);assert.deepEqual(stored.base.draft,original);
 assert.deepEqual(await readDraft(),original);
 const stale=await copy(previous,{text:'旧修订再次写入'});assert.equal(stale.ok,false);assert.match(stale.error,/副本已变化/);
 assert.deepEqual((await db('meta','get',key)).value,stored);await db('meta','delete',key);
 return {method,events,revision:stored.revision,originalPreserved:true,staleRevisionRejected:true};
}
try{
 await open(old,'old-baseline');await seedDraft(original);
 const base=await ok('state');assert.deepEqual(base.draft,original);
 await ok('draft.save',{...original,prompt:'修前反例',expectedDraft:original});
 const loss=await readDraft();assert.ok(!Object.hasOwn(loss,'futureProperty'));report.baseline={unknownDropped:true,inputsExpanded:Object.hasOwn(loss.inputs,'decompose')};
 const snapshot={...fixtures[2].old,provider:'codex',ratio:'1:1',count:1,batch:'variants',variables:{},preserve:[],initialSourceId:fixtures[2].old.sourceId};
 const job={id:'historical-job',kind:'generate',groupId:'g',index:0,status:'done',stage:'完成',snapshot,resultIds:['historical-image'],createdAt:1,updatedAt:1};
 const creation={id:'historical-creation',assetId:'historical-image',jobId:job.id,createdAt:1,snapshot,prompt:snapshot.prompt,actualReferenceIds:[]};
 await db('jobs','put',job);await db('creations','put',creation);await seedDraft(original);await shut();
 await open(current,'candidate');assert.deepEqual((await ok('state')).draft,original);
 for(const row of vectors){
  const raw=JSON.parse(Buffer.from(row.preservedUtf8,'base64'));assert.deepEqual(raw,row.expectedRoundTrip);
  await seedDraft(raw);await readDraft();const count=await counts();await reload();
  const info=await inspect();assert.equal(info.original.source,'unknown');assert.equal(info.original.hasPrompt,Object.hasOwn(raw,'prompt'));
  await ok('state');assert.deepEqual(await counts(),count);
  const details=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
  await details.locator('summary').click();await details.getByRole('button',{name:'另存兼容副本'}).click();
  await details.getByText('兼容副本已保存，原稿保留。').waitFor();
  const item=(await db('meta','get',key)).value;
  assert.deepEqual(item.base.draft,raw);assert.deepEqual(item.draft,raw);assert.deepEqual(await readDraft(),raw);
  report.cases.push({fixture:row.id,jsonBytesSha256:row.sha256,readsWrote:0,sourceAndCopyExact:true});
  await db('meta','delete',key);
 }
 // Two independent trusted documents inspect the same revision before either writes.
 await seedDraft(original);await reload();
 const peer=await context.newPage();
 try{
  await peer.goto(page.url());
  const peerInspect=await peer.evaluate(()=>chrome.runtime.sendMessage({portraitStudio:1,op:'draft.legacy.inspect'}));
  const local=await inspect();assert.equal(peerInspect.ok,true);assert.equal(peerInspect.data.digest,local.digest);
  assert.equal(peerInspect.data.revision,0);assert.equal(local.revision,0);
  const receipts=await Promise.all([copy(local,{text:'标签甲'}),peer.evaluate(v=>chrome.runtime.sendMessage({portraitStudio:1,
   op:'draft.legacy.saveCopy',expectedDigest:v.digest,expectedRevision:v.revision,text:'标签乙'}),peerInspect.data)]);
  assert.equal(receipts.filter(r=>r.ok).length,1);assert.match(receipts.find(r=>!r.ok).error,/副本已变化/);
  const winner=(await db('meta','get',key)).value;assert.equal(winner.revision,1);
  assert.equal(winner.draft.prompt,receipts[0].ok?'标签甲':'标签乙');assert.deepEqual(await readDraft(),original);
  report.concurrent={documents:2,expectedRevision:0,successes:1,staleRejected:1,finalRevision:1};
  await db('meta','delete',key);
 }finally{await peer.close();}
 report.activation=[];
 for(const method of ['mouse','Enter','Space'])report.activation.push(await verifyCopyActivation(method));
 await seedDraft(fixtures[1].old);await reload();
 const late={...job,id:'late-reverse',kind:'reverse',reversePrompt:'同图旧反推',resultIds:[]};
 await db('jobs','put',late);await reload();assert.deepEqual(await readDraft(),fixtures[1].old);
 await seedDraft(original);await reload();let v=await inspect();
 const blocked=await rpc('draft.save',{...original,prompt:'破坏性覆盖',expectedDraft:original});
 assert.equal(blocked.ok,false);assert.deepEqual(await readDraft(),original);
 await worker.evaluate(()=>{globalThis.fixtureAbort=true;});
 const aborted=await copy(v,{text:'中断'});assert.equal(aborted.ok,false);
 assert.equal(await db('meta','get',key),undefined);assert.deepEqual(await readDraft(),original);
 const editor=page.getByRole('textbox',{name:'创作提示词',exact:true}).first();
 await editor.fill('候选副本正文');await editor.press('Tab');
 await page.getByText(/原草稿含当前版本无法无损编辑的字段/).first().waitFor();
 const details=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 await details.locator('summary').click();await worker.evaluate(()=>{globalThis.fixtureAbort=true;});
 await details.getByRole('button',{name:'另存兼容副本'}).click();
 await details.getByText(/事务已中断/).waitFor();assert.equal(await editor.inputValue(),'候选副本正文');
 assert.deepEqual(await readDraft(),original);assert.equal(await db('meta','get',key),undefined);
 await details.getByRole('button',{name:'重新读取旧稿和副本'}).click();
 await details.getByRole('button',{name:'另存兼容副本'}).click();
 await details.getByText('兼容副本已保存，原稿保留。').waitFor();
 assert.equal((await inspect()).revision,1);assert.equal((await inspect()).copy.text,'候选副本正文');assert.deepEqual(await readDraft(),original);
 await page.screenshot({path:join(run,'另存旧稿副本.png')});
 await reload();await details.locator('summary').click();await details.locator('pre').filter({hasText:'候选副本正文'}).first().waitFor();
 report.workbench={regularSaveBlocked:true,editSurvivedAbort:true,explicitSaveRevision:1,copyReadAfterReload:true,donorUntouched:true};
 const required={...creation,id:'required-source',snapshot:{...snapshot,mode:'reference'}};
 await db('creations','put',required);const priorJobs=(await ok('state')).jobs.map(j=>j.id).sort();
 const missing=await rpc('job.regenerate',{creationId:required.id});assert.equal(missing.ok,false);
 assert.deepEqual((await ok('state')).jobs.map(j=>j.id).sort(),priorJobs);
 const regenerated=await ok('job.regenerate',{creationId:creation.id});
 assert.equal(regenerated.length,1);assert.equal(regenerated[0].snapshot.prompt,snapshot.prompt);
 assert.equal(Object.hasOwn(regenerated[0].snapshot,'inputs'),false);
 assert.deepEqual(await db('jobs','get',job.id),job);assert.deepEqual(await db('creations','get',creation.id),creation);
 report.history={originalJob:job.id,originalCreation:creation.id,explicitOfflineRegeneration:regenerated[0].id,inputsAbsent:true,missingSourceExcludedInPromptMode:true,referenceModeMissingAssetRejected:true};
 report.abort={afterPut:true,copyAbsent:true,originalExact:true,error:aborted.error};
 await shut();await open(old,'old-rollback');
 assert.deepEqual((await ok('state')).draft,original);assert.deepEqual(await db('jobs','get',job.id),job);
 const oldText=fixtures[3].old.prompt;await ok('draft.save',{...fixtures[3].old,expectedDraft:original});
 const oldBranch=await readDraft();assert.equal(oldBranch.prompt,oldText);assert.equal(oldBranch.sourceId,original.sourceId);
 await shut();await open(current,'candidate-return');const fork=await inspect();
 await page.getByText('旧稿与兼容副本',{exact:true}).first().click();
 await page.getByText('原稿与副本已分叉，请分别查看两份正文。').first().waitFor();
 assert.equal(fork.diverged,true);assert.equal(fork.base.text,original.prompt);assert.equal(fork.copy.text,'候选副本正文');assert.equal(fork.original.text,oldText);
 assert.equal((await copy(fork,{text:'覆盖'})).ok,false);assert.deepEqual(await readDraft(),oldBranch);
 assert.deepEqual((await db('meta','get',key)).value.base.draft,original);assert.deepEqual(await db('creations','get',creation.id),creation);
 await page.screenshot({path:join(run,'回退后原稿与副本分叉.png')});
 report.fork={sameSourceId:true,diverged:true,oldText,liveDigest:fork.digest,copyRevision:fork.revision,overwriteRejected:true};
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
 console.log(join(run,'result.json'));
}finally{if(context)await shut();await writeFile(join(run,'result.json'),JSON.stringify(report,null,2)+'\n');}
