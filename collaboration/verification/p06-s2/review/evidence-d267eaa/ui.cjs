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
const reports={revision:'d267eaa4d3e1d894e6c1c1f019e1839cdf5e6001',baseline:'70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6',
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
 const pg2=await context.newPage();
 pg2.on('pageerror',err=>reports.errors.push(err.message));
 await pg2.goto(pg.url());
 const enter=async(page)=>{
   await page.getByRole('button',{name:'创作草稿',exact:true}).click();
   const modal=page.getByRole('region',{name:'草稿与作用域'});
   await modal.getByLabel('草稿名称').waitFor();
   return modal;
 };
 const one=await enter(pg),two=await enter(pg2);
 const label='独审段落缓冲甲稿';
 await one.getByLabel('草稿名称').fill(label);
 await one.getByRole('button',{name:'新建草稿',exact:true}).click();
 await one.getByText(label+' · 单张 · 修订 0',{exact:true}).waitFor();
 const draftId=await one.getByLabel('打开草稿').inputValue();
 const sections=modal=>modal.getByRole('region',{name:'段落与参与'});
 const expand=async modal=>{
   const button=sections(modal).getByRole('button',{name:'查看段落',exact:true});
   if(await button.isVisible())await button.click();
   await sections(modal).getByRole('button',{name:'收起段落',exact:true}).waitFor();
 };
 const confirm=async modal=>{
   const button=modal.getByRole('button',{name:'确认修改',exact:true});
   await button.click();
   await button.waitFor({state:'hidden'});
   await modal.getByRole('status').getByText(/已核对原操作/).waitFor();
 };
 const row=modal=>sections(modal).getByRole('group',{name:/段落 1/});
 await expand(one);
 await sections(one).getByRole('textbox',{name:'新增段落正文',exact:true}).fill('双窗共同的段落原文');
 await sections(one).getByRole('button',{name:'核对新增段落',exact:true}).click();
 await confirm(one);
 await pg2.reload();
 const loser=await enter(pg2);
 await loser.getByLabel('打开草稿').selectOption(draftId);
 await loser.getByText(label+' · 单张 · 修订 1',{exact:true}).waitFor();
 await expand(loser);await expand(one);
 const local='独审乙窗尚未保存的逐段手稿 🌗';
 const winner='独审甲窗提交后的新持久段落';
 await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).fill(local);
 await row(one).getByRole('textbox',{name:'段落正文',exact:true}).fill(winner);
 await row(one).getByRole('button',{name:'核对手改此段',exact:true}).click();
 await confirm(one);
 await row(loser).getByRole('button',{name:'核对手改此段',exact:true}).click();
 await loser.getByRole('status').getByText(/草稿已被其他窗口修改|段落已更新/).waitFor();
 const bufferBefore=await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).inputValue();
 assert.equal(bufferBefore,local);
 await loser.getByRole('button',{name:'刷新草稿',exact:true}).click();
 await loser.getByText(label+' · 单张 · 修订 2',{exact:true}).waitFor();
 await expand(loser);
 const after=await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).inputValue();
 const committed=await rpcOK('draft.target',{request:{op:'read',target:{draftId,scope:{kind:'single'}}}});
 assert.equal(committed.editor.paragraphs[0].currentText,winner);
 reports.steps.paragraphConflict={rejectedStale:true,bufferBefore,afterRefresh:after,winnerStillStored:committed.editor.paragraphs[0].currentText,paragraphBufferLost:after!==local};


 assert.equal(after,local);
 const conflicts=() => row(loser).getByRole('region',{name:'段落版本冲突'});
 await conflicts().getByText('当前已保存：'+winner,{exact:true}).waitFor();
 assert.equal(await row(loser).getByRole('button',{name:'核对手改此段',exact:true}).isDisabled(),true);
 await conflicts().getByRole('button',{name:'以当前修订核对保留的段落手稿',exact:true}).click();
 const preview=loser.getByRole('region',{name:'确认差异'});
 assert.match(await preview.innerText(),new RegExp(local));
 await preview.getByRole('button',{name:'取消修改',exact:true}).click();
 assert.equal(await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).inputValue(),local);
 await pg2.reload();await enter(pg2);
 await loser.getByText(label+' · 单张 · 修订 2',{exact:true}).waitFor();
 await expand(loser);
 assert.equal(await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).inputValue(),local);
 const newName='独审隔离乙稿';
 await loser.getByLabel('草稿名称').fill(newName);
 await loser.getByRole('button',{name:'新建草稿',exact:true}).click();
 await loser.getByText(newName+' · 单张 · 修订 0',{exact:true}).waitFor();
 await loser.getByLabel('打开草稿').selectOption(draftId);
 await loser.getByText(label+' · 单张 · 修订 2',{exact:true}).waitFor();
 await expand(loser);
 assert.equal(await row(loser).getByRole('textbox',{name:'段落正文',exact:true}).inputValue(),local);
 await conflicts().getByRole('button',{name:'以当前修订核对保留的段落手稿',exact:true}).click();
 await confirm(loser);
 await loser.getByText(label+' · 单张 · 修订 3',{exact:true}).waitFor();
 const chosen=await rpcOK('draft.target',{request:{op:'read',target:{draftId,scope:{kind:'single'}}}});
 assert.equal(chosen.editor.paragraphs[0].currentText,local);
 assert.equal(chosen.editor.paragraphs[0].paragraphId,committed.editor.paragraphs[0].paragraphId);
 reports.steps.paragraphConflict.sameStableIdConfirmedAfterExplicitRebase=true;
 reports.steps.paragraphConflict.reloadAndSwitchKeptBuffer=true;
 // Observe a shown output as participation changes, without triggering a second calculation.
 const localPreview=sections(loser).getByLabel('本地有效正文');
 async function addSecond(text){
  await expand(loser);
  await sections(loser).getByRole('textbox',{name:'新增段落正文',exact:true}).fill(text);
  await sections(loser).getByRole('button',{name:'核对新增段落',exact:true}).click();
  await confirm(loser);
 }
 await addSecond('另一段独占，有效正文 KEEP-ED08');
 await expand(loser);
 await sections(loser).getByRole('button',{name:'查看本地有效正文',exact:true}).click();
 await localPreview.getByText(/KEEP-ED08/).waitFor();
 const oldOutput=await localPreview.textContent();
 assert.ok(oldOutput.includes(local));
 await row(loser).getByRole('button',{name:'排除此段',exact:true}).click();
 await confirm(loser);
 await loser.getByText(label+' · 单张 · 修订 5',{exact:true}).waitFor();
 const staleOutput=await localPreview.textContent();
 await sections(loser).getByRole('button',{name:'查看本地有效正文',exact:true}).click();
 await pg2.waitForFunction(text=>{
   const value=document.querySelector('pre[aria-label="本地有效正文"]')?.textContent;
   return value?.includes('KEEP-ED08')&&!value.includes(text);
 },local);
 const refreshedOutput=await localPreview.textContent();
 reports.steps.outputRefresh={priorResultIncludedNowExcluded:true,oldTextStillShownUnderEffectiveLabel:staleOutput.includes(local),oldOutputUnchanged:staleOutput===oldOutput,newResultCorrectlyExcludes:!refreshedOutput.includes(local),keptOtherParagraph:refreshedOutput.includes('KEEP-ED08')};


 assert.equal(staleOutput,'');
 assert.equal(refreshedOutput.includes(local),false);
 await addSecond('第三段独占 KEEP-THIRD');
 await expand(loser);
 const bodyForRead=loser.getByRole('textbox',{name:'草稿正文',exact:true});
 assert.match(await bodyForRead.inputValue(),/KEEP-THIRD/);
 await pg2.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.s2ProbeNotifications=0;
  chrome.runtime.onMessage.addListener(event=>{if(event?.event==='draft-target-changed')globalThis.s2ProbeNotifications++;});
  let once=true;
  chrome.runtime.sendMessage=async function(message,...rest){
   const result=await original(message,...rest);
   if(once&&message.op==='draft.target'&&message.request?.op==='output'){
    once=false;globalThis.s2ProbeHeldOutput=result;
    await new Promise(resolve=>{globalThis.releaseS2Output=resolve;});
    globalThis.s2ProbeReleased=true;
   }
   return result;
  };
 });
 await sections(loser).getByRole('button',{name:'查看本地有效正文',exact:true}).click();
 await pg2.waitForFunction(()=>!!globalThis.s2ProbeHeldOutput);
 const held=await pg2.evaluate(()=>s2ProbeHeldOutput);
 assert.equal(held.ok,true,held.error);
 assert.match(held.data.compiled,/KEEP-ED08/);
 assert.match(held.data.compiled,/KEEP-THIRD/);
 const scope={kind:'single'};
 const view=await rpcOK('draft.target',{request:{op:'read',target:{draftId,scope}}});
 const bind={draftId,scope,draftRevision:view.draftRevision};
 const changed=view.editor.paragraphs.find(p=>p.currentText.includes('KEEP-ED08'));
 const block=await rpcOK('draft.target',{request:{op:'preview',target:bind,change:{kind:'paragraph',intent:{action:'participate',paragraphId:changed.paragraphId,expectedRevision:changed.paragraphRevision,value:false}}}});
 await rpcOK('draft.save',{target:bind,previewId:block.previewId,previewDigest:block.previewDigest,operationId:'audit-output-invalidate-cross-window'});
 await pg2.waitForFunction(()=>globalThis.s2ProbeNotifications>0);
 await pg2.evaluate(()=>releaseS2Output());
 await pg2.waitForFunction(()=>globalThis.s2ProbeReleased);
 // Flush the delivered Promise and React commit in the normal browser event loop.
 await pg2.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await localPreview.textContent(),'');
 await loser.getByRole('button',{name:'刷新草稿',exact:true}).click();
 await loser.getByText(new RegExp(label+' · 单张 · 修订 '+(view.draftRevision+1))).waitFor();
 await expand(loser);
 await sections(loser).getByRole('button',{name:'查看本地有效正文',exact:true}).click();
 await pg2.waitForFunction(()=>{
  const text=document.querySelector('pre[aria-label="本地有效正文"]')?.textContent;
  return text?.includes('KEEP-THIRD')&&!text.includes('KEEP-ED08');
 });
 reports.steps.staleAsyncOutput={crossTabCommitObserved:true,deliveredOldOutputDiscarded:true,freshOutputKeepsOnlyParticipatingParagraphs:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
