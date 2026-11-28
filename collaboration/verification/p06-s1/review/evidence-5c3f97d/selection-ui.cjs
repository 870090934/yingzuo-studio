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
 const sample=await fs.readFile(path.join(os.tmpdir(),'yingzuo-p06-s1-independent-prep-bc47f53','合成共享样片.png'));
 const source=await rpcOK('asset.add',{dataUrl:'data:image/png;base64,'+sample.toString('base64'),name:'ED-02 合成样片',setDraft:true});
 await pg.reload();
 await w.evaluate(()=>{
   const listeners=[];
   globalThis.auditNative={submitted:[],queries:0,released:false};
   chrome.runtime.connectNative=host=>{
    if(host!=='com.portrait_studio.codex')throw Error('Unexpected local native destination');
    return {onMessage:{addListener(fn){listeners.push(fn);}},onDisconnect:{addListener(){}},postMessage(request){
     let data;
     if(request.op==='status'){data={configured:true};}
     else if(request.op==='upload'){data={received:request.total,complete:true};}
     else if(request.op==='submit'||request.op==='query'){
      if(request.op==='submit'){
       if(request.kind!=='reverse')throw Error('Unexpected non-reverse request');
       auditNative.submitted.push(request.jobId);
      }else auditNative.queries++;
      data={id:request.jobId,kind:'reverse',state:auditNative.released?'done':'running',stage:auditNative.released?'完成':'合成等待',createdAt:1,...(auditNative.released?{text:'隔离迟到反推正文，仅属于原稿'}:{})};
     }else throw Error('No stub for '+request.op);
     queueMicrotask(()=>listeners.forEach(fn=>fn({id:request.id,ok:true,data})));
    }};
   };
 });
 await pg.getByRole('button',{name:'创作草稿',exact:true}).click();
 const editor=pg.locator('section[aria-label="草稿与作用域"]'),body=editor.getByLabel('草稿正文'),selector=editor.getByLabel('打开草稿');
 const create=async name=>{
   await editor.getByLabel('草稿名称').fill(name);
   await editor.getByRole('button',{name:'新建草稿',exact:true}).click();
   await editor.getByText(name+' · 单张 · 修订 0',{exact:true}).waitFor();
   return selector.inputValue();
 };
 const a=await create('迟到结果原稿'),b=await create('迟到结果同图稿');

 const r=(op,args={})=>rpc('draft.target',{request:{op,...args}});
 const ok=(op,args={})=>rpcOK('draft.target',{request:{op,...args}});
 const scope={kind:'single'};
 const read=draftId=>ok('read',{target:{draftId,scope}});
 const pageA=async()=>{const v=await read(a);return {draftId:a,scope,draftRevision:v.draftRevision};};
 const state=()=>rpcOK('state');
 const meta=()=>pg.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta'),q=tx.objectStore('meta').getAll();tx.oncomplete=()=>{db.close();resolve(q.result.filter(row=>row.id.startsWith('p06:s1:')));};tx.onabort=()=>reject(tx.error);};
 }));
 // Delay only the promise callback. The actual IndexedDB request still runs and completes.
 async function gateRead(key){
  await w.evaluate(key=>{
   const proto=IDBObjectStore.prototype,get=proto.get;
   const handler=Object.getOwnPropertyDescriptor(IDBRequest.prototype,'onsuccess');
   globalThis.s1Gate={key,hasReached:false};
   proto.get=function(query){
    const request=get.call(this,query);
    if(this.name==='meta'&&(query===key||key==='*'&&typeof query==='string'&&query.startsWith('p06:s1:op:'))){
     proto.get=get;
     Object.defineProperty(request,'onsuccess',{configurable:true,set(callback){
      handler.set.call(request,function(event){
       s1Gate.hasReached=true;
       s1Gate.release=()=>callback.call(this,event);
      });
     }});
    }
    return request;
   };
  },key);
 }
 async function paused(){
  for(let i=0;i<100;i++){
   if(await w.evaluate(()=>s1Gate.hasReached))return;
   await pg.waitForTimeout(30);
  }
  throw Error('Original request did not reach the expected IDB read');
 }
 const release=()=>w.evaluate(()=>{s1Gate.release();});
 const capture=async doIt=>{const value=await doIt;return value;};
 const preview=(binding,text)=>r('preview',{target:binding,change:{kind:'text',text}});
 const confirm=(binding,p,operationId)=>rpc('draft.save',{target:binding,previewId:p.previewId,previewDigest:p.previewDigest,operationId});
 const reverse=(binding,operationId)=>rpc('job.create',{target:binding,operationId,request:{kind:'reverse'}});
 const snapshots={drafts:await meta(),jobs:(await state()).jobs};
 let target=await pageA();
 // This request is held after preview captures the active selection.
 await gateRead('p06:s1:draft:'+a);
 let flow=capture(preview(target,'跨目标慢预览不可复活'));
 await paused();
 await read(b);await pageA();
 await release();
 const tooLate=await flow;
 assert.deepEqual(tooLate,{ok:false,error:'SCOPE_MISMATCH'});
 assert.deepEqual(await meta(),snapshots.drafts);
 // A repeated read of the same A must not invalidate a live preview.
 await gateRead('p06:s1:draft:'+a);
 flow=capture(preview(target,'同目标反复读仍可确认'));
 await paused();
 await pageA();await pageA();
 await release();
 const samePreview=await flow;
 assert.equal(samePreview.ok,true,samePreview.error);
 const first=await confirm(target,samePreview.data,'audit-live-same-target');
 assert.equal(first.ok,true,first.error);
 assert.equal(first.data.draftRevision,1);
 // Park a confirmation after it has passed the initial preview lookup, then change A -> B -> A.
 target=await pageA();
 const pv=await preview(target,'旧确认不可复活');
 assert.equal(pv.ok,true,pv.error);
 const beforeConfirm=await meta();
 await gateRead('p06:s1:draft:'+a);
 flow=capture(confirm(target,pv.data,'audit-stale-confirm'));
 await paused();
 await read(b);await pageA();
 await release();
 const stale=await flow;
 assert.deepEqual(stale,{ok:false,error:'STALE_PREVIEW'});
 assert.deepEqual(await meta(),beforeConfirm);
 reports.steps.selection={slowPreviewRejected:tooLate.error,sameTargetRepeatReadAccepted:true,confirmedRevision:first.data.draftRevision,lateConfirmRejected:stale.error,lateConfirmZeroWrites:true};
 // This slot is after the original operation lookup and after reverse captures the active selection.
 const anchor=await pageA();
 const beforeReverse=await meta();
 await gateRead('p06:s1:draft:'+a);
 flow=capture(reverse(anchor,'audit-reverse-late-gate'));
 await paused();
 await read(b);await pageA();
 await release();
 const afterCapture=await flow;
 assert.deepEqual(afterCapture,{ok:false,error:'SCOPE_MISMATCH'});
 assert.deepEqual(await meta(),beforeReverse);
 assert.deepEqual((await state()).jobs,snapshots.jobs);
 // Test the earlier async window separately. A fresh op reaches its lookup before the selection is captured.
 await w.evaluate(()=>{auditNative.released=true;});
 await gateRead('p06:s1:op:audit-reverse-early-gate');
 flow=capture(reverse(anchor,'audit-reverse-early-gate'));
 await paused();
 await read(b);await pageA();
 await release();
 const beforeCapture=await flow;
 const origin=await r('check',{target:{draftId:a,scope},operationId:'audit-reverse-early-gate'});
 const jobsAfter=(await state()).jobs;
 const workerState=await w.evaluate(()=>auditNative);
 if(beforeCapture.ok){
   assert.equal(origin.data.state,'recorded');
   assert.equal(origin.data.receipt.jobId,beforeCapture.data.jobId);
   assert.ok(jobsAfter.some(j=>j.id===origin.data.receipt.jobId));
 }else{
   assert.deepEqual(origin.data,{state:'unknown'});
   assert.deepEqual(jobsAfter,snapshots.jobs);
 }
 reports.steps.reverseSelection={lateGateRejected:afterCapture.error,lateGateZeroWrites:true,earlyGateAccepted:beforeCapture.ok,earlyGateReceipt:origin.data.state,earlyGateJobId:beforeCapture.data?.jobId??null,earlyGateJobCountDelta:jobsAfter.length-snapshots.jobs.length,localBridgeSubmissions:workerState.submitted.length};



 const same=await pageA();
 const countBeforeSame=(await state()).jobs.length;
 await gateRead('p06:s1:draft:'+a);
 flow=capture(reverse(same,'audit-reverse-same-target'));
 await paused();
 await pageA();await pageA();
 await release();
 const sameReverse=await flow;
 assert.equal(sameReverse.ok,true,sameReverse.error);
 assert.equal((await state()).jobs.length-countBeforeSame,1);
 assert.equal((await r('check',{target:{draftId:a,scope},operationId:'audit-reverse-same-target'})).data.receipt.jobId,sameReverse.data.jobId);
 reports.steps.sameReverse={sameTargetRepeatedReads:2,jobCountDelta:1,receiptMatched:true};

 // Normal UI variant. The outer dialog remains closable while the mutation request is pending.
 await selector.selectOption(a);
 await editor.getByText('迟到结果原稿 · 单张 · 修订 1',{exact:true}).waitFor();
 const uiBefore=(await state()).jobs.length;
 await gateRead('*');
 await editor.getByRole('button',{name:'对本稿样片发起反推',exact:true}).click();
 await paused();
 const operationId=await pg.evaluate(()=>JSON.parse(sessionStorage.getItem('p06.s1.pending')).operationId);
 assert.ok(operationId);
 await pg.keyboard.press('Escape');
 assert.equal(await editor.count(),0);
 await pg.getByRole('button',{name:'创作草稿',exact:true}).click();
 await editor.getByText('迟到结果原稿 · 单张 · 修订 1',{exact:true}).waitFor();
 await release();
 let observed={state:'unknown'};
 for(let i=0;i<50;i++){
  const check=await r('check',{target:{draftId:a,scope},operationId});
  observed=check.data;
  if(observed?.state==='recorded')break;
  await pg.waitForTimeout(100);
 }
 const uiAfter=(await state()).jobs.length;
 if(observed?.state==='recorded')assert.equal(uiAfter-uiBefore,1);
 else assert.equal(uiAfter,uiBefore);
 reports.steps.normalUIReopen={closedWhilePending:true,reopenedOriginalDraft:true,originalOperationId:operationId,recordedAfterReopen:observed?.state==='recorded',jobCountDelta:uiAfter-uiBefore};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
