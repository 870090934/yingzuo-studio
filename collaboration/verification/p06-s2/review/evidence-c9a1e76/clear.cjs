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
const reports={revision:'c9a1e7630d5fd03ea4f7bb0f6fcd7ab1a1252d0e',baseline:'70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6',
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

 await selector.selectOption(a);
 await editor.getByText('迟到结果原稿 · 单张 · 修订 0',{exact:true}).waitFor();
 const paragraphPanel=editor.getByRole('region',{name:'段落与参与'});
 const expand=async()=>{
  const open=paragraphPanel.getByRole('button',{name:'查看段落',exact:true});
  if(await open.isVisible())await open.click();
  await paragraphPanel.getByRole('button',{name:'收起段落',exact:true}).waitFor();
 };
 const accept=async()=>{
  const button=editor.getByRole('button',{name:'确认修改',exact:true});
  await button.click();
  await button.waitFor({state:'hidden'});
  await editor.getByRole('status').getByText(/已核对原操作/).waitFor();
 };
 await expand();
 await paragraphPanel.getByRole('textbox',{name:'新增段落正文',exact:true}).fill('合成清空前正文 CLEAR-PREV 🌗');
 await paragraphPanel.getByRole('button',{name:'核对新增段落',exact:true}).click();
 await accept();
 await editor.getByRole('button',{name:'对本稿样片发起反推',exact:true}).click();
 await editor.getByRole('status').getByText(/已核对原操作/).waitFor();
 const state=()=>rpcOK('state');
 const cmd=(op,args={})=>rpcOK('draft.target',{request:{op,...args}});
 const raw=(op,args={})=>rpc('draft.target',{request:{op,...args}});
 const scope={kind:'single'};
 const read=id=>cmd('read',{target:{draftId:id,scope}});
 const bnd=v=>({draftId:v.draftId,scope:v.scope,draftRevision:v.draftRevision});
 const tracked=(await state()).jobs.find(j=>j.draftTarget?.draftId===a);
 assert.ok(tracked?.draftOperationId);
 assert.equal(tracked.snapshot.sourceId,source.id);
 assert.equal(tracked.draftTarget.draftRevision,1);
 await expand();
 await paragraphPanel.getByRole('button',{name:'核对清空整稿',exact:true}).click();
 await accept();
 const emptied=await read(a);
 assert.equal(emptied.editor.clearIntent,true);
 assert.equal(emptied.text,'');
 assert.equal(emptied.editor.paragraphs[0].originalText,'合成清空前正文 CLEAR-PREV 🌗');
 await pg.reload();
 await pg.getByRole('button',{name:'创作草稿',exact:true}).click();
 await editor.getByText('迟到结果原稿 · 单张 · 修订 2',{exact:true}).waitFor();
 assert.equal(await body.inputValue(),'');
 await w.evaluate(()=>{auditNative.released=true;});
 let finished;
 for(let i=0;i<120;i++){
  finished=(await state()).jobs.find(j=>j.id===tracked.id);
  if(finished?.status==='done')break;
  await pg.waitForTimeout(100);
 }
 assert.equal(finished?.status,'done',finished?.error);
 assert.match(finished.reversePrompt,/隔离迟到反推正文/);
 const stable=await read(a);
 assert.equal(stable.draftRevision,emptied.draftRevision);
 assert.equal(stable.editor.clearIntent,true);
 assert.equal(stable.text,'');
 assert.equal(stable.history.find(j=>j.jobId===tracked.id).status,'done');
 const frozen=await raw('output',{target:bnd(stable)});
 assert.equal(frozen.data?.text??'', '');
 const disallowed=await raw('preview',{target:bnd(stable),change:{kind:'adopt',jobId:tracked.id}});
 assert.deepEqual(disallowed,{ok:false,error:'SOURCE_STALE'});
 let viewB=await read(b);
 assert.deepEqual([viewB.text,viewB.history.length],['',0]);
 await read(a);
 await expand();
 await paragraphPanel.getByRole('button',{name:'核对恢复结构基线',exact:true}).click();
 await accept();
 await editor.getByRole('button',{name:new RegExp('重新核对原反推 '+tracked.id)}).click();
 await accept();
 const adopted=await read(a);
 assert.equal(adopted.editor.clearIntent,false);
 assert.match(adopted.text,/隔离迟到反推正文/);
 viewB=await read(b);
 assert.deepEqual([viewB.text,viewB.history.length],['',0]);
 assert.equal((await w.evaluate(()=>auditNative)).submitted.length,1);
 reports.steps.clearAndLate={originJobId:tracked.id,originOperation:tracked.draftOperationId,clearedRevision:emptied.draftRevision,lateDidNotWrite:true,emptyAfterReload:true,originalJobHistoryVisible:true,ordinaryLateAdoptionRejected:disallowed.error,localOutput: frozen.ok?(frozen.data.reason??'compiled'):frozen.error,explicitRestoreAndSeparateAdopt:true,neighbourUntouched:true,syntheticTransportOnly:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
