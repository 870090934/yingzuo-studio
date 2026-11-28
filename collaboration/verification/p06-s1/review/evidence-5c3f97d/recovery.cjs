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
const reports={revision:'5c3f97dd047969aa9f9c1874d549ff9bc2d61d97',baseline:'400bfb1eadd90234e695c94fe3cf270e16c01f8a',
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





 await switchTo('new');
 const open=async()=>{
   await pg.getByRole('button',{name:'创作草稿',exact:true}).click();
   const area=pg.locator('section[aria-label="草稿与作用域"]');
   await area.getByLabel('草稿名称').waitFor();
   return area;
 };
 const meta=()=>pg.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta'),q=tx.objectStore('meta').getAll();tx.oncomplete=()=>{db.close();resolve(q.result.filter(r=>r.id.startsWith('p06:s1:')));};tx.onabort=()=>reject(tx.error);};
 }));
 const check=(operationId,draftId)=>rpcOK('draft.target',{request:{op:'check',operationId,target:{draftId,scope:{kind:'single'}}}});
 let area=await open();
 await area.getByLabel('草稿名称').fill('独审原号中断用稿');
 await area.getByRole('button',{name:'新建草稿',exact:true}).click();
 await area.getByText('独审原号中断用稿 · 单张 · 修订 0',{exact:true}).waitFor();
 const draftId=await area.getByLabel('打开草稿').inputValue();
 const prep=async text=>{
   await area.getByLabel('草稿正文').fill(text);
   await area.getByRole('button',{name:'核对正文修改',exact:true}).click();
   await area.getByRole('button',{name:'确认修改',exact:true}).waitFor();
 };
 await prep('已写入但前端回包丢失');
 await pg.evaluate(()=>{
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async function(msg,...args){
    const result=await send(msg,...args);
    if(msg.op==='draft.save'&&msg.target&&result.ok){globalThis.sentButLost={operationId:msg.operationId,receipt:result.data};throw Error('独立探针：本地模拟提交成功后回包丢失');}
    return result;
   };
 });
 await area.getByRole('button',{name:'确认修改',exact:true}).click();
 await area.getByRole('button',{name:'核对原操作',exact:true}).waitFor();
 await area.getByRole('status').getByText(/回包丢失/).waitFor();
 const dropped=await pg.evaluate(()=>sentButLost);
 const persisted=await meta();
 assert.equal(dropped.receipt.draftRevision,1);
 assert.equal(persisted.filter(r=>r.id==='p06:s1:op:'+dropped.operationId).length,1);
 await pg.reload();
 area=await open();
 await area.getByRole('button',{name:'核对原操作',exact:true}).click();
 await area.getByRole('status').getByText(new RegExp(dropped.operationId)).waitFor();
 assert.equal(await area.getByLabel('草稿正文').inputValue(),'已写入但前端回包丢失');
 assert.deepEqual(await meta(),persisted);
 reports.steps.lostReply={operationId:dropped.operationId,recoveredByOriginalId:true,confirmedRevision:1,noNewRows:true};
 await prep('原生事务中断后应保留这段正文');
 const beforeAbort=await meta();
 await w.evaluate(()=>{
   const proto=IDBObjectStore.prototype,put=proto.put;
   proto.put=function(value,...args){
    const request=put.call(this,value,...args);
    if(this.name==='meta'&&value?.id?.startsWith('p06:s1:op:')){
     proto.put=put;
     request.addEventListener('success',()=>{globalThis.abortOperation=value.id.split(':').at(-1);this.transaction.abort();},{once:true});
    }
    return request;
   };
 });
 await area.getByRole('button',{name:'确认修改',exact:true}).click();

 await area.getByRole('status').getByText('后台已确认事务回滚，修改未保存。手稿已保留，请重新核对。',{exact:true}).waitFor();
 const abortObserved=await area.getByRole('status').innerText();
 const operationId=await w.evaluate(()=>abortOperation);
 assert.ok(operationId);
 assert.deepEqual(await meta(),beforeAbort);
 assert.deepEqual(await check(operationId,draftId),{state:'unknown'});
 assert.equal(await area.getByLabel('草稿正文').inputValue(),'原生事务中断后应保留这段正文');
 assert.equal(await area.getByRole('button',{name:'核对原操作',exact:true}).count(),0);
 assert.equal(await area.getByRole('button',{name:'确认修改',exact:true}).count(),0);
 assert.equal(await area.getByRole('button',{name:'核对正文修改',exact:true}).isEnabled(),true);
 assert.equal(await pg.evaluate(()=>sessionStorage.getItem('p06.s1.pending')),null);
 await pg.reload();
 area=await open();
 const maintained=area.getByLabel('草稿正文');
 await maintained.waitFor();
 assert.equal(await maintained.inputValue(),'原生事务中断后应保留这段正文');
 await area.getByRole('button',{name:'核对正文修改',exact:true}).click();
 const panel=area.locator('section[aria-label="确认差异"]');
 assert.match(await panel.innerText(),/原值 已写入但前端回包丢失/);
 assert.match(await panel.innerText(),/拟改为 原生事务中断后应保留这段正文/);
 await area.getByRole('button',{name:'确认修改',exact:true}).click();
 await area.getByText('独审原号中断用稿 · 单张 · 修订 2',{exact:true}).waitFor();
 const saved=await rpcOK('draft.target',{request:{op:'read',target:{draftId,scope:{kind:'single'}}}});
 assert.equal(saved.text,'原生事务中断后应保留这段正文');
 assert.notEqual(saved.lastChange.operationId,operationId);
 assert.deepEqual((await check(saved.lastChange.operationId,draftId)).receipt,saved.lastChange);
 const back=await meta();
 await switchTo('new');
 assert.deepEqual(await check(operationId,draftId),{state:'unknown'});
 assert.deepEqual((await check(saved.lastChange.operationId,draftId)).receipt,saved.lastChange);
 assert.deepEqual(await meta(),back);
 reports.steps.confirmedRollback={operationId,initialMessage:abortObserved,confirmedAbortZeroWrites:true,noPendingAfterKnownRollback:true,retainedAfterSameTabReload:true,freshPreviewOnly:true,retryRevision:2,retryOperationId:saved.lastChange.operationId,reopenedOriginalUnknown:true,reopenedRetryRecorded:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
