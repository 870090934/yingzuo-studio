const assert=require('node:assert/strict'), fs=require('node:fs/promises'), path=require('node:path'), os=require('node:os'), {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE);
const [oldRoot,newRoot,out]=process.argv.slice(2);
const fixtureDir='collaboration/experience/packages/p06-draft';
const copyKey='p06:legacy-copy:v1',ledgerKey='portraitLook:workbench:v2';
const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=x=>sha(JSON.stringify(x));
const bytesFixture=async id=>{
 const rows=JSON.parse(await fs.readFile(path.join(newRoot,fixtureDir,'host/legacy-examples.json'),'utf8'));
 const row=rows.find(x=>x.id===id), raw=Buffer.from(row.preservedUtf8,'base64');
 assert.equal(sha(raw),row.sha256); return JSON.parse(raw);
};
const rootPromise=fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-s0-browser-'));
(async()=>{
const root=await rootPromise,mount=path.join(root,'extension'),referenceA=path.join(root,'reference-A');let profile=referenceA;
const known={
  old:await fs.readFile(path.join(oldRoot,'dist/extension/background.js')),
  new:await fs.readFile(path.join(newRoot,'dist/extension/background.js'))
};
assert.notEqual(sha(known.old),sha(known.new));
const extid=(await fs.readFile(path.join(newRoot,'extension-id.txt'),'utf8')).trim();
const historical={
  id:'audit-old-job',groupId:'audit-old-group',kind:'generate',status:'done',stage:'audit frozen',
  createdAt:1,updatedAt:1,finishedAt:2,index:0,resultIds:[],
  snapshot:{provider:'codex',mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'历史固定正文甲\r\n不补默认',sourceId:'old-unselected-source',variables:{},preserve:[]},
  effectivePrompt:'外发状态未知，仅有本机有效正文'
};
const creation={id:'audit-old-creation',assetId:'audit-old-result',jobId:historical.id,createdAt:3,updatedAt:3,snapshot:structuredClone(historical.snapshot),prompt:historical.snapshot.prompt,actualReferenceIds:[]};
const raw=await bytesFixture('opaque'), clear=await bytesFixture('empty');
const reports={revision:'2d8e3fc808d1b75c508b9f20ed8f7e06bae057d4',baseline:'05decb897db999839a080b9d74c151b0b2b22ef6',
 browser:'',workers:{old:sha(known.old),new:sha(known.new)},steps:{},outbound:[],errors:[]};
const saveReport=()=>fs.writeFile(out,JSON.stringify(reports,null,2)+'\n');
let launches=0,context,pg,w;
async function switchTo(label){
 await context?.close();
 const src=path.join(label==='old'?oldRoot:newRoot,'dist/extension');
 await fs.mkdir(mount,{recursive:true});
 await fs.cp(src,mount,{recursive:true,force:true});
 const config=path.join(mount,'manifest.json'), m=JSON.parse(await fs.readFile(config,'utf8'));
 m.permissions=m.permissions.filter(p=>p!=='nativeMessaging');m.host_permissions=[];m.content_scripts=[];
 m.content_security_policy.extension_pages+="; connect-src 'self' data: blob:";
 await fs.writeFile(config,JSON.stringify(m));
 if(launches){
   const old=path.join(profile,'Default','Service Worker');
   try {await fs.rename(old,path.join(root,'sw-cache-'+launches));}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 launches++;
 context=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
  args:['--disable-sync','--disable-background-networking','--disable-component-update','--no-first-run','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--host-resolver-rules=MAP * ~NOTFOUND','--load-extension='+mount,'--disable-extensions-except='+mount]});
 reports.browser=context.browser().version();
 await context.route(/^https?:/i,r=>{reports.outbound.push(new URL(r.request().url()).hostname);return r.abort()});
 pg=await context.newPage();
 pg.on('pageerror',e=>reports.errors.push(e.message));
 const url='chrome-extension://'+extid+'/index.html?standalone=1';
 for(let i=0;;i++){
  try{await pg.goto(url);break}catch(e){if(i>=9)throw e;await new Promise(r=>setTimeout(r,180));}
 }
 w=context.serviceWorkers().find(x=>x.url().endsWith('/background.js'))||await context.waitForEvent('serviceworker',{timeout:15000});
 await rpcOK('state');
 const browserSha=await pg.evaluate(async()=> {
  const res=await fetch(chrome.runtime.getURL('background.js'),{cache:'no-store'});
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await res.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 });
 assert.equal(browserSha,sha(known[label]));

 const uiBundleSha=await pg.evaluate(async()=>{
  const script=Array.from(document.scripts).find(item=>item.src.endsWith('/ui.js'));
  if(!script)throw Error('Workbench UI bundle is not loaded');
  const response=await fetch(script.src,{cache:'no-store'});
  if(!response.ok)throw Error('Workbench UI bundle read failed');
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 });
 assert.equal(uiBundleSha,sha(await fs.readFile(path.join(src,'ui.js'))));
 reports.uiBundles??={};
 reports.uiBundles[label]=uiBundleSha;

 return browserSha;
}
function rpc(op,detail={}){
 return pg.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...detail});
}
async function rpcOK(op,detail={}){
 const r=await rpc(op,detail);
 assert.equal(r?.ok,true,op+' '+r?.error);
 return r.data;
}
async function put(table,id,value){
 return pg.evaluate(({table,id,value})=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction(table,'readwrite'),s=tx.objectStore(table);
   value===null?s.delete(id):s.put(value);
   tx.oncomplete=()=>{db.close();resolve(true)};tx.onabort=()=>reject(tx.error);
  };
 }),{table,id,value});
}
async function runtimeSnapshot(){
 return pg.evaluate(async keys=>{
  const local=await chrome.storage.local.get(['draft','colorRevision']);
  const values=await new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const db=open.result, tx=db.transaction(['meta','jobs','creations','assets','templates']);
    const queries=[...keys.map(k=>tx.objectStore('meta').get(k)),...['jobs','creations','assets','templates'].map(t=>tx.objectStore(t).getAll())];
    tx.oncomplete=()=>{db.close();resolve(queries.map(q=>q.result??null))};
    tx.onabort=()=>reject(tx.error);
   };
  });
  return {local,ledger:values[0],sidecar:values[1],jobs:values[2],creations:values[3],assets:values[4],templates:values[5]};
 },[ledgerKey,copyKey]);
}
async function seedLocal(value){
 await pg.evaluate(async value=>{if(value===null)await chrome.storage.local.remove('draft');else await chrome.storage.local.set({draft:value});},value);
}
async function checkFrozen(){
 const s=await rpcOK('state');
 assert.deepEqual(s.jobs.find(j=>j.id===historical.id),historical);
 assert.deepEqual(s.creations.find(j=>j.id===creation.id),creation);
 assert.ok(!Object.hasOwn(s.jobs.find(j=>j.id===historical.id).snapshot,'inputs'));
 return [digest(historical),digest(creation)];
}
try{

 await switchTo('old');
 await seedLocal(raw);
 await put('jobs',historical.id,historical);
 await put('creations',creation.id,creation);
 assert.deepEqual((await rpcOK('state')).draft,raw);
 const savedOld=await runtimeSnapshot();
 reports.steps.oldSeed={rawSha:digest(raw),frozen:await checkFrozen()};
 await context.close();context=undefined;
 const candidateB=path.join(root,'candidate-B');
 await fs.cp(referenceA,candidateB,{recursive:true});
 profile=candidateB;
 await switchTo('new');
 const pre=await runtimeSnapshot();
 const editor=()=>pg.getByLabel('创作提示词',{exact:true});
 const panel=()=>pg.locator('details').filter({has:pg.getByText('旧稿与兼容副本',{exact:true})});
 const openPanel=async()=>{await panel().locator('summary').click();await panel().locator('pre').first().waitFor({timeout:5000});};
 const saveButton=()=>panel().getByRole('button',{name:'另存兼容副本',exact:true});
 const oldText=raw.prompt.replace(/\r\n/g,'\n');
 await editor().waitFor({timeout:10000});
 assert.equal(await editor().inputValue(),oldText);
 assert.deepEqual(await runtimeSnapshot(),pre);
 const typed='独审改写 · 可读中断后原样重试\n第二行 📷';
 await editor().fill(typed);await editor().press('Tab');
 await pg.locator('.draft-save-state').filter({hasText:'仅可另存兼容副本'}).waitFor({timeout:10000});
 await openPanel();
 assert.deepEqual(await runtimeSnapshot(),pre);
 await w.evaluate(key=>{
  const prototype=IDBObjectStore.prototype,put=prototype.put;
  globalThis.auditSeenAbort=false;
  prototype.put=function(value,...args){
   const request=put.call(this,value,...args);
   if(this.name==='meta'&&value?.id===key){
    prototype.put=put;
    globalThis.auditSeenAbort=true;
    this.transaction.abort();
   }
   return request;
  };
 },copyKey);
 await pg.evaluate(()=>{
  if(globalThis.auditRpc)return;
  globalThis.auditRpc=[];
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage=async function(message,...args){
   const result=await send(message,...args);
   if(message.op.startsWith('draft.'))globalThis.auditRpc.push({op:message.op,text:message.text??null,ok:result?.ok,error:result?.error,revision:result?.data?.revision});
   return result;
  };
 });
 await saveButton().click();
 const error=panel().getByText('副本保存事务已中断，请重新读取旧稿和副本后重试',{exact:true});
 await error.waitFor({timeout:10000});
 assert.equal(await w.evaluate(()=>globalThis.auditSeenAbort),true);
 assert.equal(await editor().inputValue(),typed);
 assert.deepEqual(await runtimeSnapshot(),pre);
 reports.steps.uiAbort={message:await error.textContent(),bufferPreserved:true,afterNativePut:true,writesPersisted:false,frozen:await checkFrozen()};
 await panel().getByRole('button',{name:'重新读取旧稿和副本',exact:true}).click();
 await saveButton().waitFor({timeout:10000});
 assert.equal(await editor().inputValue(),typed);
 assert.deepEqual(await runtimeSnapshot(),pre);
 await pg.evaluate(()=>{
  if(globalThis.auditRpc)return;
  globalThis.auditRpc=[];
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage=async function(message,...args){
   const result=await send(message,...args);
   if(message.op.startsWith('draft.'))globalThis.auditRpc.push({op:message.op,text:message.text??null,ok:result?.ok,error:result?.error,revision:result?.data?.revision});
   return result;
  };
 });
 await saveButton().click();
 await panel().getByText('兼容副本已保存，原稿保留。',{exact:true}).waitFor({timeout:10000});
 const first=await runtimeSnapshot();
 const changedRaw={...raw,prompt:typed,promptEdited:true};delete changedRaw.promptSourceId;
 assert.deepEqual(first.local.draft,raw);
 assert.deepEqual(first.sidecar.value.base.draft,raw);
 assert.deepEqual(first.sidecar.value.draft,changedRaw);
 assert.equal(first.sidecar.value.revision,1);
 assert.deepEqual(first.jobs,pre.jobs);assert.deepEqual(first.creations,pre.creations);
 reports.steps.uiRetry={originalDigest:digest(first.local.draft),copyDigest:digest(first.sidecar.value.draft),revision:1,explicitControl:true};
 await switchTo('new');
 await editor().waitFor({timeout:10000});
 assert.equal(await editor().inputValue(),oldText);
 await openPanel();
 await panel().locator('pre').nth(1).waitFor({timeout:10000});
 assert.deepEqual(await panel().locator('pre').allTextContents(),[raw.prompt,typed]);
 assert.deepEqual(await runtimeSnapshot(),first);
 reports.steps.uiReopen={showedOriginalAndCopy:true,editorRemainsOriginal:true,zeroWrite:true};

 const newRows=()=>pg.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta'),q=tx.objectStore('meta').getAll();
   tx.oncomplete=()=>{db.close();resolve(q.result.filter(row=>row.id.startsWith('p06:s1:')));};tx.onabort=()=>reject(tx.error);};
 }));
 const targetRpc=(op,args={})=>rpcOK('draft.target',{request:{op,...args}});
 const scope={kind:'single'};
 const newDraft=await targetRpc('create',{scope,name:'独审回退并存的 S1 稿',operationId:'audit-s1-coexisting-create'});
 const target={draftId:newDraft.draftId,scope};
 const view=await targetRpc('read',{target});
 const binding={...target,draftRevision:view.draftRevision};
 const pv=await targetRpc('preview',{target:binding,change:{kind:'text',text:'与旧版原稿并存的 S1 正文'}});
 const receipt=await rpcOK('draft.save',{target:binding,previewId:pv.previewId,previewDigest:pv.previewDigest,operationId:'audit-s1-coexisting-write'});
 assert.equal(receipt.draftRevision,1);
 const candidateRows=await newRows();
 assert.equal(candidateRows.filter(row=>row.id.startsWith('p06:s1:op:')).length,2);

 await switchTo('old');
 await editor().waitFor({timeout:10000});
 assert.equal(await editor().inputValue(),oldText);
 const oldEdited='旧程序手写修订 · 独立保留';
 await editor().fill(oldEdited);await editor().press('Tab');
 await pg.locator('.draft-save-state').filter({hasText:'草稿已保存'}).waitFor({timeout:10000});
 assert.deepEqual(await newRows(),candidateRows);
 const oldAfter=await runtimeSnapshot();
 assert.equal(oldAfter.local.draft.prompt,oldEdited);
 assert.deepEqual(oldAfter.sidecar,first.sidecar);
 await checkFrozen();
 await switchTo('new');
 await openPanel();
 const forkView=panel().getByText('原稿与副本已分叉，请分别查看两份正文。',{exact:true});
 await forkView.waitFor({timeout:10000});
 assert.deepEqual(await panel().locator('pre').allTextContents(),[oldEdited,raw.prompt,typed]);
 assert.equal(await panel().getByRole('button',{name:/另存兼容副本|将当前正文保存到副本/}).count(),0);
 assert.deepEqual(await newRows(),candidateRows);
 assert.equal((await targetRpc('read',{target})).text,'与旧版原稿并存的 S1 正文');
 assert.deepEqual((await targetRpc('check',{target,operationId:'audit-s1-coexisting-write'})).receipt,receipt);
 reports.steps.newRecordsSurviveOldRoundtrip={drafts:1,originalOperationReceipts:2,scopeAndTextRetained:true};
 const forkBefore=await runtimeSnapshot();
 const fork=await rpcOK('draft.legacy.inspect');
 const refused=await rpc('draft.legacy.saveCopy',{expectedDigest:fork.digest,expectedRevision:1,text:'不可覆盖分叉'});
 assert.equal(refused.ok,false);assert.match(refused.error,/分叉/);
 assert.deepEqual(await runtimeSnapshot(),forkBefore);
 reports.steps.uiFork={message:await forkView.textContent(),threeBodies:true,saveControlAvailable:false,backgroundRejected:refused.error,frozen:await checkFrozen()};

 await put('meta',copyKey,null);
 await seedLocal(null);
 const absent=await rpcOK('draft.legacy.inspect');assert.equal(absent.original.present,false);assert.equal(absent.canCopy,false);
 const rejectMissing=await rpc('draft.legacy.saveCopy',{expectedDigest:absent.digest,expectedRevision:0});
 assert.equal(rejectMissing.ok,false);assert.equal((await runtimeSnapshot()).sidecar,null);
 await seedLocal({});
 const empty=await rpcOK('draft.legacy.inspect');assert.equal(empty.original.present,true);assert.equal(empty.original.hasPrompt,false);assert.notEqual(empty.digest,absent.digest);
 await seedLocal(clear);
 const exact=await rpcOK('draft.legacy.inspect');assert.equal(exact.original.explicitlyCleared,true);assert.equal(exact.original.text,'');
 reports.steps.absentAndCleared={absent:absent.original,empty:empty.original,cleared:exact.original};
 const prefs=(await rpcOK('state')).prefs;
 await put('meta',ledgerKey,{id:ledgerKey,value:{schema:2,creationKey:'s0-audit-ledger',revision:7,epoch:'audit-epoch',prefs,draft:clear,colorRevision:'audit-color',journal:[],pending:[],results:[],keys:{}}});
 await seedLocal(raw);
 const ledger=await rpcOK('draft.legacy.inspect');
 assert.equal(ledger.authority,'ledger');assert.equal(ledger.original.text,'');assert.equal(ledger.original.explicitlyCleared,true);
 const copyLedger=await rpcOK('draft.legacy.saveCopy',{expectedDigest:ledger.digest,expectedRevision:0,text:'已存在账本的独立副本'});
 const p=await runtimeSnapshot();
 assert.equal(copyLedger.authority,'ledger');assert.equal(p.ledger.value.revision,7);assert.deepEqual(p.ledger.value.draft,clear);
 assert.deepEqual(p.local.draft,raw);assert.deepEqual(p.sidecar.value.base.draft,clear);
 reports.steps.existingLedger={authority:ledger.authority,sourceRevision:p.ledger.value.revision,copyRevision:p.sidecar.value.revision,legacySlotUnaffected:true};
 await put('meta',ledgerKey,null);await put('meta',copyKey,null);
 const sparse={sourceId:'old-a',prompt:'保留条件',inputs:{recipe:true,includePanelPrompt:false,extraSourceIds:[],futureBit:{style:'s0'}}};
 await seedLocal(sparse);
 const n=await rpc('draft.save',{...sparse,prompt:'手改不重写掩码',expectedDraft:sparse});
 reports.steps.normalSparse={ok:n.ok,response:n.error??null,actual:(await runtimeSnapshot()).local.draft};
 if(n.ok)assert.deepEqual((await runtimeSnapshot()).local.draft.inputs,sparse.inputs);
 const unsupported={sourceId:'old-a',prompt:'安全阅读',inputs:[]};
 await seedLocal(unsupported);const bad=await rpcOK('draft.legacy.inspect');assert.equal(bad.canCopy,false);
 assert.equal((await rpc('draft.legacy.saveCopy',{expectedDigest:bad.digest,expectedRevision:0})).ok,false);
 reports.steps.unsupported={canCopy:bad.canCopy};
 await checkFrozen();
 profile=referenceA;
 await switchTo('old');
 assert.deepEqual(await runtimeSnapshot(),savedOld);
 reports.steps.referenceProfileA={untouched:true,noSidecar:true,frozen:await checkFrozen()};
 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
