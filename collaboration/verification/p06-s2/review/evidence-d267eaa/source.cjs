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
 const assetBytes=await fs.readFile(path.join(process.env.P06_S1_FIXTURES||path.join(os.tmpdir(),'yingzuo-p06-s1-independent-prep-bc47f53'),'合成共享样片.png'));
 const source=await rpcOK('asset.add',{dataUrl:'data:image/png;base64,'+assetBytes.toString('base64'),name:'S2 独审来源样片',setDraft:true});
 await rpcOK('portraitLook.open',{schema:2});
 const setBlocks=async(entries)=>{
   const draft=(await rpcOK('state')).draft;
   const parameters=entries.map(([id,text])=>({id,name:id==='lighting'?'隔离合成光影':'隔离合成镜头',text}));
   const data=await rpcOK('draft.save',{...draft,inputs:{...draft.inputs,parameters,recipe:true},expectedDraft:draft});
   assert.equal(data.saved,true);
 };
 const target=d=>({draftId:d.draftId,scope:d.scope});
 const binding=d=>({...target(d),draftRevision:d.draftRevision});
 const normal=(op,args)=>rpc('draft.target',{request:{op,...args}});
 const ok=(op,args)=>rpcOK('draft.target',{request:{op,...args}});
 const read=d=>ok('read',{target:target(d)});
 const preview=(d,change)=>normal('preview',{target:binding(d),change});
 const confirm=(d,p,operationId)=>rpc('draft.save',{target:binding(d),previewId:p.previewId,previewDigest:p.previewDigest,operationId});
 const paragraph=intent=>({kind:'paragraph',intent});
 const find=(d,key)=>d.editor.paragraphs.find(p=>p.source.contributionKey===key);
 const ref=p=>({paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision});
 const create=(name,operationId)=>ok('create',{name,operationId,sourceId:source.id,scope:{kind:'single'}});
 async function save(d,change,name){
  const v=await read(d),p=await preview(v,change);
  assert.equal(p.ok,true,p.error);
  const result=await confirm(v,p.data,name);
  assert.equal(result.ok,true,result.error);
  return {view:await read(d),receipt:result.data};
 }
 const readExternal=()=>rpcOK('state');
 const scopedMeta=()=>pg.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('portrait-studio-v1');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('meta'),all=tx.objectStore('meta').getAll();
   tx.oncomplete=()=>{db.close();resolve(all.result.filter(row=>row.id.startsWith('p06:s1:')));};
   tx.onabort=()=>reject(tx.error);
  };
 }));
 // Positive control: same strings represent two independent sources. A same-text edit remains manual.
 await setBlocks([['lighting','柔光同句'],['camera_variation','柔光同句']]);
 const draft=await create('独立来源正向','s2-review-control');
 const synced=(await save(draft,paragraph({action:'sync'}),'s2-sync-r1')).view;
 const l1=find(synced,'lighting'),c1=find(synced,'camera_variation');
 assert.notEqual(l1.paragraphId,c1.paragraphId);
 await save(draft,paragraph({action:'edit',...ref(l1),text:l1.currentText}),'s2-explicit-same-text');
 await setBlocks([['lighting','换版光影 ONLY-LIGHT-R2'],['camera_variation','换版镜头 ONLY-CAMERA-R2']]);
 const after=(await save(draft,paragraph({action:'sync'}),'s2-sync-r2')).view;
 const l2=find(after,'lighting'),c2=find(after,'camera_variation');
 assert.equal(l2.manuallyEdited,true);
 assert.equal(l2.currentText,l1.currentText);
 assert.equal(l2.source.version,l1.source.version);
 assert.equal(l2.latestText,'换版光影 ONLY-LIGHT-R2');
 assert.equal(c2.currentText,'换版镜头 ONLY-CAMERA-R2');
 const locked=(await save(draft,paragraph({action:'lock',...ref(c2),value:true}),'s2-lock-camera')).view;
 await save(draft,paragraph({action:'edit',...ref(find(locked,'camera_variation')),text:'锁内明确输入'}),'s2-manual-on-lock');
 await setBlocks([['camera_variation','镜头仍有当前宿主来源']]);
 const retired=(await save(draft,paragraph({action:'sync'}),'s2-withdraw-l0')).view;
 assert.equal(find(retired,'lighting').state,'detached');
 assert.equal(find(retired,'lighting').currentText,l1.currentText);
 assert.equal(find(retired,'camera_variation').locked,true);
 assert.equal(find(retired,'camera_variation').currentText,'锁内明确输入');
 const lockedAuto=await preview(retired,paragraph({action:'restoreAuto',...ref(find(retired,'camera_variation'))}));
 assert.deepEqual(lockedAuto,{ok:false,error:'LOCKED'});
 reports.steps.professional={sameTextIndependent:true,sameTextRemainsManual:true,latestSourceProposalKeptSeparate:true,untouchedSiblingUpdated:true,explicitManualKeepsLock:true,lockedAutoRestoreRejected:lockedAuto.error,ownerWithdrawalKeepsHandText:true,syntheticCoarseSourceOnly:true};
 // Separate draft: retire a source under the real legacy host, without refreshing the S2 projection.
 await setBlocks([['lighting','撤回后不可伪装的光影 ONLY-REVOKED']]);
 const undoTarget=await create('复核来源过期撤销','s2-undo-create');
 const undoInit=(await save(undoTarget,paragraph({action:'sync'}),'s2-undo-sync')).view;
 const undoRemoved=await save(undoTarget,paragraph({action:'remove',...ref(find(undoInit,'lighting'))}),'s2-paragraph-remove-before-withdrawal');
 assert.equal(find(undoRemoved.view,'lighting').state,'removed');
 const restoreTarget=await create('复核来源过期恢复','s2-restore-create');
 const restoreInit=(await save(restoreTarget,paragraph({action:'sync'}),'s2-restore-sync')).view;
 const removed=(await save(restoreTarget,paragraph({action:'remove',...ref(find(restoreInit,'lighting'))}),'s2-other-remove')).view;
 await setBlocks([]);
 assert.deepEqual((await readExternal()).draft.inputs.parameters??[],[]);
 const runRestore=async(d,change,op)=>{
  const view=await read(d);
  const frozen=await scopedMeta();
  const p=await preview(view,change);
  assert.deepEqual(await scopedMeta(),frozen);
  if(!p.ok)return {previewAccepted:false,previewError:p.error};
  const result=await confirm(view,p.data,op);
  if(!result.ok)return {previewAccepted:true,confirmAccepted:false,confirmError:result.error};
  const written=await read(d),row=find(written,'lighting');
  const out=await normal('output',{target:binding(written)});
  return {previewAccepted:true,confirmAccepted:true,storedState:row.state,sourcePresent:row.sourcePresent,text:row.currentText,originalParagraphIdRetained:row.paragraphId===find(view,'lighting').paragraphId,operationRecorded:(await ok('check',{target:target(d),operationId:op})).state,output:out.ok?out.data.compiled:out.error};
 };
 const recovered=await runRestore(undoTarget,{kind:'undo',originalOperationId:undoRemoved.receipt.operationId},'s2-undo-after-withdraw');
 const restored=await runRestore(restoreTarget,paragraph({action:'restore',...ref(find(removed,'lighting'))}),'s2-restore-after-withdraw');
 reports.steps.sourceRevocation={authoritativeLightingCount:0,undo:recovered,explicitRestore:restored,invalidActiveSourceOnEither:[recovered,restored].some(v=>v.confirmAccepted&&v.storedState==='active'&&v.sourcePresent===true)};


 assert.equal(recovered.previewAccepted,false);
 assert.equal(recovered.previewError,'SOURCE_STALE');
 assert.equal(restored.previewAccepted,false);
 assert.equal(restored.previewError,'SOURCE_STALE');
 const baseBlock=[['lighting','撤回后不可伪装的光影 ONLY-REVOKED']];
 const ledger=()=>pg.evaluate(async()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta'),q=tx.objectStore('meta').get('portraitLook:workbench:v2');
    tx.oncomplete=()=>{db.close();resolve(q.result.value);};
    tx.onabort=()=>reject(tx.error);
   };
 }));

 const lighting='光影唯一回归 LIGHT-IDENTITY',camera0='镜头初版 CAM-V0',camera1='镜头新版 CAM-V1';
 const entries=camera=>[['lighting',lighting],['camera_variation',camera]];
 await setBlocks(entries(camera0));
 const a=await create('独审原旧撤销','source-aba-draft-a');
 const b=await create('独审原旧恢复','source-aba-draft-b');
 async function removeLight(target,tag){
  const seeded=(await save(target,paragraph({action:'sync'}),tag+'-sync')).view;
  const selected=find(seeded,'lighting');
  assert.equal(Number.isSafeInteger(selected.source.generation),true);
  return save(target,paragraph({action:'remove',...ref(selected)}),tag+'-remove');
 }
 const removedA=await removeLight(a,'p06-source-a');
 const removedB=await removeLight(b,'p06-source-b');
 const before=await ledger();
 const c=await context.newPage();c.on('pageerror',e=>reports.errors.push(e.message));await c.goto(pg.url());
 const rpcOther=m=>c.evaluate(message=>chrome.runtime.sendMessage(message),{portraitStudio:1,...m});
 const otherCmd=async(op,args)=>{const z=await rpcOther({op:'draft.target',request:{op,...args}});assert.equal(z.ok,true,z.error);return z.data;};
 const otherConfirm=(v,p,id)=>rpcOther({op:'draft.save',target:binding(v),previewId:p.previewId,previewDigest:p.previewDigest,operationId:id});
 const u=await read(a),v=await otherCmd('read',{target:target(b)});
 const undoChange={kind:'undo',originalOperationId:removedA.receipt.operationId};
 const restoreChange=paragraph({action:'restore',...ref(find(v,'lighting'))});
 const qu=await preview(u,undoChange);
 const pr=await otherCmd('preview',{target:binding(v),change:restoreChange});
 assert.equal(qu.ok,true,qu.error);
 const originalSource=find(v,'lighting').source;
 const preserved=await scopedMeta();
 await setBlocks([['camera_variation',camera0]]);
 const withdrawn=await ledger();
 assert.equal(withdrawn.draft.inputs.parameters.some(p=>p.id==='lighting'),false);
 assert.deepEqual(await confirm(u,qu.data,'s2-remove-undo-withdrawn'),{ok:false,error:'SOURCE_STALE'});
 assert.deepEqual(await otherConfirm(v,pr,'s2-restore-withdrawn'),{ok:false,error:'SOURCE_STALE'});
 assert.deepEqual(await scopedMeta(),preserved);
 await setBlocks(entries(camera0));
 const reapplied=await ledger();
 assert.ok(before.revision<withdrawn.revision&&withdrawn.revision<reapplied.revision);
 assert.deepEqual(reapplied.draft.inputs.parameters,before.draft.inputs.parameters);
 assert.ok(reapplied.paragraphSourceWrites.lighting>before.paragraphSourceWrites.lighting);
 assert.equal(reapplied.paragraphSourceWrites.camera_variation,before.paragraphSourceWrites.camera_variation);
 const first=await confirm(u,qu.data,'s2-same-light-old-undo');
 const second=await otherConfirm(v,pr,'s2-same-light-old-restore');
 assert.equal(first.ok,false);
 assert.match(first.error,/SOURCE_STALE|STALE_PREVIEW/);
 assert.equal(second.ok,false);
 assert.match(second.error,/SOURCE_STALE|STALE_PREVIEW/);
 assert.deepEqual(await ok('check',{target:target(a),operationId:'s2-same-light-old-undo'}),{state:'unknown'});
 assert.deepEqual(await otherCmd('check',{target:target(b),operationId:'s2-same-light-old-restore'}),{state:'unknown'});
 assert.deepEqual(await scopedMeta(),preserved);
 assert.deepEqual(await preview(await read(a),undoChange),{ok:false,error:'SOURCE_STALE'});
 // Genuine positive in the product UI explicitly adopts the new generation.
 await pg.getByRole('button',{name:'创作草稿',exact:true}).click();
 const area=pg.getByRole('region',{name:'草稿与作用域'});
 await area.getByLabel('打开草稿').selectOption(b.draftId);
 await area.getByText('独审原旧恢复 · 单张 · 修订 2',{exact:true}).waitFor();
 const section=area.getByRole('region',{name:'段落与参与'});
 await section.getByRole('button',{name:'查看段落',exact:true}).click();
 await section.getByRole('group',{name:/段落 1/}).getByRole('button',{name:'核对恢复段落',exact:true}).click();
 const previewed=area.getByRole('region',{name:'确认差异'});
 await previewed.getByText(/重新采用当前来源.*来源代次/).waitFor();
 const uiHint=(await previewed.getByText(/重新采用当前来源.*来源代次/).textContent()).trim();
 assert.match(uiHint,new RegExp(originalSource.generation+' → '+reapplied.paragraphSourceWrites.lighting));
 await previewed.getByRole('button',{name:'确认修改',exact:true}).click();
 await area.getByText('独审原旧恢复 · 单张 · 修订 3',{exact:true}).waitFor();
 const fresh=find(await read(b),'lighting');
 assert.equal(fresh.state,'active');assert.equal(fresh.source.generation,reapplied.paragraphSourceWrites.lighting);
 assert.equal(fresh.paragraphId,find(v,'lighting').paragraphId);
 reports.steps.sourceABA={authorityRevisions:[before.revision,withdrawn.revision,reapplied.revision],lightingGenerations:[before.paragraphSourceWrites.lighting,withdrawn.paragraphSourceWrites.lighting,reapplied.paragraphSourceWrites.lighting],cameraGenerationUnchanged:true,oldUndoRefused:first.error,oldRestoreRefused:second.error,noSuccessReceiptsOrWrites:true,freshUndoOfOldGenerationStillRefused:true,explicitNewGenerationViaUI:uiHint,stableIdRetained:true};
 await pg.keyboard.press('Escape');
 // Unrelated paragraph written after the delete and then an unrelated camera-source edit.
 const unrel=await create('独立修改互不牵连','s2-unrelated-draft');
 const unrelRemoved=await removeLight(unrel,'s2-unrelated');
 const changedCam=(await save(unrel,paragraph({action:'edit',...ref(find(unrelRemoved.view,'camera_variation')),text:'只改兄弟段 USER-CAM-EDIT'}),'s2-later-camera-paragraph')).view;
 const sibling=structuredClone(find(changedCam,'camera_variation'));
 const proposal=await preview(changedCam,{kind:'undo',originalOperationId:unrelRemoved.receipt.operationId});
 assert.equal(proposal.ok,true,proposal.error);
 const beforeUnrel=await ledger();
 await setBlocks(entries(camera1));
 const afterUnrel=await ledger();
 assert.ok(afterUnrel.revision>beforeUnrel.revision);
 assert.equal(afterUnrel.paragraphSourceWrites.lighting,beforeUnrel.paragraphSourceWrites.lighting);
 assert.ok(afterUnrel.paragraphSourceWrites.camera_variation>beforeUnrel.paragraphSourceWrites.camera_variation);
 const oldSide=await confirm(changedCam,proposal.data,'s2-unrelated-host-stale-preview');
 assert.deepEqual(oldSide,{ok:false,error:'STALE_PREVIEW'});
 assert.deepEqual(await ok('check',{target:target(unrel),operationId:'s2-unrelated-host-stale-preview'}),{state:'unknown'});
 const finished=await save(unrel,{kind:'undo',originalOperationId:unrelRemoved.receipt.operationId},'s2-unrelated-host-fresh-undo');
 assert.deepEqual(find(finished.view,'camera_variation'),sibling);
 assert.equal(find(finished.view,'lighting').state,'active');
 assert.equal(find(finished.view,'lighting').source.generation,beforeUnrel.paragraphSourceWrites.lighting);
 reports.steps.unrelated={lightingGenerationUnchanged:true,cameraGenerationAdvanced:true,oldPreviewRequiresFreshRead:oldSide.error,freshUndoOfOriginalLightSucceeded:true,laterSiblingEditKeptVerbatim:true,siblingRevisionAndSourceStayedUnchanged:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
