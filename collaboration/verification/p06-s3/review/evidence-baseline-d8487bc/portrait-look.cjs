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
const reports={revision:'d8487bc3ddabfc16bf5e515fb8e590b2a9ce8065',baseline:'70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6',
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


 const card=await rpcOK('card.save',{card:{name:'离线合成账户测试人物',sourceIds:[source.id],mainSourceId:source.id}});
 await rpcOK('prefs.save',{prefs:{quick:{characterId:card.id,mode:'prompt',ratio:'1:1',count:1,batch:'variants'}}});
 const known=(await rpcOK('state')).draft;
 const oldSave=await rpcOK('draft.save',{...known,prompt:'合成人像用途基线',promptEdited:true,promptSourceId:source.id,inputs:{...known.inputs,identity:true,source:true,recipe:true,white:false,decompose:false,
  parameters:[{id:'lighting',name:'隔离合成光影',text:'持续不变的光影 SOURCE-CONTROL'}]},expectedDraft:known});
 assert.equal(oldSave.saved,true); reports.steps.portraitFixture={draftPrompt:oldSave.draft.prompt,draftSource:oldSave.draft.sourceId,promptSource:oldSave.draft.promptSourceId,inputs:oldSave.draft.inputs};
 const active=await create('独立光影正文','s2-normal-portrait-control');
 const activeView=(await save(active,paragraph({action:'sync'}),'s2-normal-portrait-sync')).view;
 const beforeOutput=await normal('output',{target:binding(activeView)});
 assert.equal(beforeOutput.ok,true,beforeOutput.error);
 assert.match(beforeOutput.data.compiled,/SOURCE-CONTROL/);
 const undoDraft=await create('独立光影原撤销','s2-normal-portrait-undo-new');
 const undoView=(await save(undoDraft,paragraph({action:'sync'}),'s2-normal-portrait-undo-sync')).view;
 const deletion=await save(undoDraft,paragraph({action:'remove',...ref(find(undoView,'lighting'))}),'s2-normal-portrait-undo-removal');
 const beforeUndo=await preview(deletion.view,{kind:'undo',originalOperationId:deletion.receipt.operationId});
 assert.equal(beforeUndo.ok,true,beforeUndo.error);
 const originalLedger=await ledger();
 const directory=await rpcOK('portraitLook.open',{schema:2});
 const owners=directory.context.owners;
 const look={id:'integration-camera-color',revision:['1',...['camera_variation','photographic_color'].map(owner=>owners.find(x=>x.owner===owner).libraryDigest)].join('.')};
 const request={creationKey:directory.creationKey,look,picked:[],mode:'full'};
 const browsed=await rpcOK('portraitLook.inspect',{schema:2,choice:request});
 const color=browsed.differences.find(row=>row.owner==='photographic_color'&&row.source==='selection');
 assert.ok(color,JSON.stringify(browsed.stopReason??browsed.differences));
 const fresh=await rpcOK('portraitLook.inspect',{schema:2,choice:{...request,picked:[color.id]}});
 assert.ok(fresh.approval,JSON.stringify(fresh.stopReason));
 const receipt=await rpcOK('portraitLook.dispatch',{schema:2,operation:{action:'apply',approval:fresh.approval,requestId:'s2-actual-unrelated-portrait-look',creationKey:directory.creationKey}});
 assert.equal(receipt.state,'applied',JSON.stringify(receipt.reason));
 const afterLedger=await ledger();
 assert.equal(afterLedger.creationKey,originalLedger.creationKey);
 assert.ok(afterLedger.revision>originalLedger.revision);
 const lights=row=>row.draft.inputs.parameters.find(p=>p.id==='lighting');
 assert.deepEqual(lights(afterLedger),lights(originalLedger));
 assert.notDeepEqual(afterLedger.draft.inputs.parameters,originalLedger.draft.inputs.parameters);
 const ownersWritten=[...new Set(afterLedger.journal.at(-1).patches.map(patch=>patch.owner))];
 assert.deepEqual(ownersWritten,['photographic_color']);
 const assertLightOutput=async()=>{
  const live=await read(active);
  assert.deepEqual(live.editor,activeView.editor);
  const output=await normal('output',{target:binding(live)});
  assert.equal(output.ok,true,output.error);
  assert.match(output.data.compiled,/SOURCE-CONTROL/);
  return output;
 };
 const canUndo=async(change,originalIssue,operationId)=>{
  const view=await read(undoDraft), proposal=await preview(view,{kind:'undo',originalOperationId:change.receipt.operationId});
  assert.equal(proposal.ok,true,proposal.error);
  const undoResult=await confirm(view,proposal.data,operationId);
  assert.equal(undoResult.ok,true,undoResult.error);
  const row=find(await read(undoDraft),'lighting');
  assert.equal(row.state,'active');
  assert.equal(row.paragraphId,originalIssue.paragraphId);
  assert.equal(row.source.generation,originalIssue.source.generation);
  assert.equal(row.currentText,originalIssue.currentText);
  return row;
 };
 const originalLight=find(undoView,'lighting');
 assert.equal(afterLedger.paragraphSourceWrites.revision,afterLedger.revision);
 assert.equal(afterLedger.paragraphSourceWrites.lighting,originalLedger.paragraphSourceWrites.lighting);
 assert.equal(afterLedger.paragraphSourceWrites.camera_variation,originalLedger.paragraphSourceWrites.camera_variation);
 await assertLightOutput();
 const restoredViaApply=await canUndo(deletion,originalLight,'s2-light-undo-after-color-apply');
 const nextDeletion=await save(undoDraft,paragraph({action:'remove',...ref(restoredViaApply)}),'s2-light-remove-before-color-undo');
 const colorUndo=await rpcOK('portraitLook.dispatch',{schema:2,operation:{action:'undo',receiptId:receipt.receiptId,requestId:'s2-undo-unrelated-portrait-look',creationKey:directory.creationKey}});
 assert.equal(colorUndo.state,'undone',JSON.stringify(colorUndo.reason));
 const afterColorUndo=await ledger();
 assert.deepEqual(lights(afterColorUndo),lights(originalLedger));
 assert.deepEqual(afterColorUndo.draft.inputs.parameters,originalLedger.draft.inputs.parameters);
 assert.equal(afterColorUndo.paragraphSourceWrites.revision,afterColorUndo.revision);
 assert.equal(afterColorUndo.paragraphSourceWrites.lighting,originalLedger.paragraphSourceWrites.lighting);
 assert.equal(afterColorUndo.paragraphSourceWrites.camera_variation,originalLedger.paragraphSourceWrites.camera_variation);
 await assertLightOutput();
 await canUndo(nextDeletion,originalLight,'s2-light-undo-after-color-undo');
 reports.steps.actualUnrelatedPortraitLook={
  ledgerRevision:[originalLedger.revision,afterLedger.revision,afterColorUndo.revision],
  sourceWatermark:[originalLedger.paragraphSourceWrites,afterLedger.paragraphSourceWrites,afterColorUndo.paragraphSourceWrites],
  ownersWritten,officialWriterApplied:receipt.state,officialUndo:colorUndo.state,
  unchangedLightCompiledBeforeAndAfterBoth:true,lightingParagraphStableIdAndSource:true,
  freshParagraphUndoOfSameLightAfterApplyAndUndo:true,preChangeUndoPreviewAvailable:beforeUndo.ok
 };

 const applyCamera=async(requestId)=>{
  const view=await rpcOK('portraitLook.open',{schema:2});
  const requestNow={...request,creationKey:view.creationKey};
  const options=await rpcOK('portraitLook.inspect',{schema:2,choice:requestNow});
  const candidate=options.differences.find(row=>row.owner==='camera_variation'&&row.source==='selection');
  assert.ok(candidate,JSON.stringify(options.stopReason??options.differences));
  const planned=await rpcOK('portraitLook.inspect',{schema:2,choice:{...requestNow,picked:[candidate.id]}});
  assert.ok(planned.approval,JSON.stringify(planned.stopReason));
  const receipt=await rpcOK('portraitLook.dispatch',{schema:2,operation:{action:'apply',approval:planned.approval,requestId,creationKey:view.creationKey}});
  assert.equal(receipt.state,'applied',JSON.stringify(receipt.reason));
  return receipt;
 };
 const cameraFirst=await applyCamera('s2-official-camera-initial');
 const cameraLedger=await ledger();
 const getCamera=state=>state.draft.inputs.parameters.find(block=>block.id==='camera_variation');
 const camera=await create('官方相机同值再采用','s2-official-camera-draft');
 const cameraView=(await save(camera,paragraph({action:'sync'}),'s2-official-camera-sync')).view;
 const cameraRow=find(cameraView,'camera_variation');
 assert.ok(cameraRow);
 assert.equal(cameraRow.source.generation,cameraLedger.paragraphSourceWrites.camera_variation);
 const cameraRemoved=await save(cameraView,paragraph({action:'remove',...ref(cameraRow)}),'s2-official-camera-segment-remove');
 const cameraUndoIntent={kind:'undo',originalOperationId:cameraRemoved.receipt.operationId};
 const cameraPreview=await preview(cameraRemoved.view,cameraUndoIntent);
 assert.equal(cameraPreview.ok,true,cameraPreview.error);
 const cameraWithdrawal=await rpcOK('portraitLook.dispatch',{schema:2,operation:{action:'undo',receiptId:cameraFirst.receiptId,requestId:'s2-official-camera-withdrawal',creationKey:directory.creationKey}});
 assert.equal(cameraWithdrawal.state,'undone',JSON.stringify(cameraWithdrawal.reason));
 const withdrawnLedger=await ledger();
 assert.equal(getCamera(withdrawnLedger),undefined);
 assert.ok(withdrawnLedger.paragraphSourceWrites.camera_variation>cameraRow.source.generation);
 const refusedWhileAbsent=await preview(await read(camera),cameraUndoIntent);
 assert.equal(refusedWhileAbsent.error,'SOURCE_STALE');
 await applyCamera('s2-official-camera-same-value-return');
 const readopted=await ledger();
 assert.deepEqual(getCamera(readopted),getCamera(cameraLedger));
 assert.ok(readopted.paragraphSourceWrites.camera_variation>withdrawnLedger.paragraphSourceWrites.camera_variation);
 for(const next of [cameraLedger,withdrawnLedger,readopted]){
  assert.equal(next.paragraphSourceWrites.revision,next.revision);
  assert.equal(next.paragraphSourceWrites.lighting,originalLedger.paragraphSourceWrites.lighting);
  assert.deepEqual(lights(next),lights(originalLedger));
 }
 const stale=await confirm(cameraRemoved.view,cameraPreview.data,'s2-official-old-camera-undo');
 assert.equal(stale.ok,false);
 assert.ok(['SOURCE_STALE','STALE_PREVIEW'].includes(stale.error),stale.error);
 assert.equal((await ok('check',{target:target(camera),operationId:'s2-official-old-camera-undo'})).state,'unknown');
 const currentCamera=await read(camera);
 assert.deepEqual(currentCamera.editor,cameraRemoved.view.editor);
 const nowCamera=find(currentCamera,'camera_variation');
 const explicit=await save(currentCamera,paragraph({action:'restore',...ref(nowCamera)}),'s2-official-camera-deliberate-new-generation');
 const restoredCamera=find(explicit.view,'camera_variation');
 assert.equal(restoredCamera.paragraphId,cameraRow.paragraphId);
 assert.equal(restoredCamera.source.generation,readopted.paragraphSourceWrites.camera_variation);
 assert.equal(restoredCamera.state,'active');
 await assertLightOutput();
 reports.steps.actualTouchingPortraitLook={sameCameraBlockAfterLegitimateReadoption:true,withdrawalRemovedWholeCameraBlock:true,
  cameraGeneration:[cameraRow.source.generation,withdrawnLedger.paragraphSourceWrites.camera_variation,readopted.paragraphSourceWrites.camera_variation],
  withdrawalRejectsFreshUndo:refusedWhileAbsent.error,priorConfirmationRejected:stale.error,zeroTargetOrReceiptWrites:true,
  explicitReadoptKeptStableIdAndNewGeneration:true,lightUnaffectedThroughout:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
