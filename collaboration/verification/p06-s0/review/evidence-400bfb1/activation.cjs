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
const reports={revision:'400bfb1eadd90234e695c94fe3cf270e16c01f8a',baseline:'05decb897db999839a080b9d74c151b0b2b22ef6',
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



 async function runActivation(method){
  profile=path.join(root,'profile-'+method);
  await switchTo('new');
  await seedLocal(raw);
  await pg.reload();
  const panel=pg.locator('details').filter({has:pg.getByText('旧稿与兼容副本',{exact:true})});
  const editor=pg.getByLabel('创作提示词',{exact:true});
  const save=panel.getByRole('button',{name:'另存兼容副本',exact:true});
  await editor.waitFor();
  await panel.locator('summary').click();
  await panel.locator('pre').first().waitFor();
  const original=await runtimeSnapshot();
  const typed='独立交付复核 '+method+'，保持输入原样。';
  await editor.fill(typed);
  await pg.locator('.draft-save-state').filter({hasText:'仅可另存兼容副本'}).waitFor();
  assert.equal(await editor.evaluate(el=>document.activeElement===el),true);
  await w.evaluate(key=>{
   const proto=IDBObjectStore.prototype,put=proto.put;
   globalThis.auditWrites={attempted:0,committed:0};
   proto.put=function(value,...args){
    const request=put.call(this,value,...args);
    if(this.name==='meta'&&value?.id===key){
     globalThis.auditWrites.attempted++;
     this.transaction.addEventListener('complete',()=>globalThis.auditWrites.committed++,{once:true});
    }
    return request;
   };
  },copyKey);
  await pg.evaluate(()=>{
   globalThis.auditEvents=[];
   globalThis.auditRPC=[];
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async function(message,...args){
    const result=await send(message,...args);
    if(message.op==='draft.save'||message.op==='draft.legacy.saveCopy'){
     globalThis.auditRPC.push({op:message.op,ok:!!result?.ok});
    }
    return result;
   };
   for(const name of ['pointerdown','focusout','pointerup','click','keydown']){
    document.addEventListener(name,event=>{
     const el=event.target;
     if(el instanceof HTMLElement)globalThis.auditEvents.push([name,el.tagName,el.hasAttribute('data-save-legacy-copy'),event.key??null]);
    },true);
   }
  });
  let tabs=0;
  if(method==='mouse'){
   await save.click();
  }else{
   while(tabs<12&&!await save.evaluate(el=>document.activeElement===el)){
    await pg.keyboard.press('Tab');
    tabs++;
   }
   assert.ok(tabs>0&&tabs<12,'legacy copy is reachable with Tab');
   assert.equal(await save.evaluate(el=>document.activeElement===el),true);
   assert.equal((await runtimeSnapshot()).sidecar,null);
   assert.deepEqual(await w.evaluate(()=>auditWrites),{attempted:0,committed:0});
   await pg.keyboard.press(method==='enter'?'Enter':'Space');
  }
  await panel.getByText('兼容副本已保存，原稿保留。',{exact:true}).waitFor({timeout:8000});
  // Also allow any normal delayed save to run before positive and zero-write assertions.
  await pg.waitForTimeout(420);
  const persisted=await runtimeSnapshot();
  assert.deepEqual(persisted.local,original.local);
  assert.deepEqual(persisted.sidecar.value.base.draft,raw);
  assert.equal(persisted.sidecar.value.revision,1);
  const expected={...raw,prompt:typed,promptEdited:true};delete expected.promptSourceId;
  assert.deepEqual(persisted.sidecar.value.draft,expected);
  assert.equal(await editor.inputValue(),typed);
  const counters=await w.evaluate(()=>auditWrites);
  assert.deepEqual(counters,{attempted:1,committed:1});
  const ops=await pg.evaluate(()=>auditRPC.slice());
  assert.deepEqual(ops.filter(item=>item.op==='draft.legacy.saveCopy'),[{op:'draft.legacy.saveCopy',ok:true}]);
  assert.equal(ops.some(item=>item.op==='draft.save'&&item.ok),false);
  const events=await pg.evaluate(()=>auditEvents.slice());
  assert.equal(events.filter(([name,_tag,realButton])=>name==='click'&&realButton).length,1);
  if(method==='mouse'){
   assert.deepEqual(events.filter(([name])=>['pointerdown','focusout','pointerup','click'].includes(name)).slice(0,4),
    [['pointerdown','BUTTON',true,null],['focusout','TEXTAREA',false,null],['pointerup','BUTTON',true,null],['click','BUTTON',true,null]]);
  }
  return {oneUserActivation:true,tabs,copyRevision:1,physicalWrites:counters,operations:ops,events,originalUnchanged:true,bufferUnchanged:true};
 }
 for(const method of ['mouse','enter','space'])reports.steps[method]=await runActivation(method);

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
