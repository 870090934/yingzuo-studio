import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const outputKey=id=>'categoryReverse:v1:output:'+id;
const grantKey=id=>'category-reverse:grant:'+id;
const materialKey=(id,rev=1)=>'category-reverse:material:'+id+':'+rev;
const actionSelections=(saveAsset=false,referenceImage=false,adoptParameters=false)=>({saveAsset,referenceImage,adoptParameters});
const tables=['assets','images','cards','templates','jobs','creations','meta'];

export async function verify({assert,report,page,worker,openWorkbench,rpc,okay,records}){
 const mode=process.env.P03_C_MODE,archive=process.env.P03_C_ZIP;
 const strict=process.env.P03_C_STRICT==='1';
 assert.ok(['stock','offline','restore'].includes(mode));
 report.mode=mode;page.setDefaultTimeout(8500);
 const call=(request,tab=page)=>rpc('categoryReverse.request',{request},tab);
 const host=(request,tab=page)=>okay('categoryReverse.request',{request},tab);
 const get=async(table,key)=>(await records([{table,key}]))[0];
 function row(item,selections,extra={}){
  const {outputSetId,outputId,outputRevision,track,sourceId,sourceRevision,callId,attemptId}=item;
  return {outputSetId,outputId,outputRevision,track,sourceId,sourceRevision,callId,attemptId,selections,...extra};
 }
 async function idb(command){
  return worker.evaluate(async ({command,tables})=>{
   const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await req(indexedDB.open('portrait-studio-v1'));
   try{
    if(command.read){
     const tx=db.transaction(tables,'readonly');
     const rows=Object.fromEntries(await Promise.all(tables.map(async n=>[n,await req(tx.objectStore(n).getAll())])));
     const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
     rows.images=await Promise.all(rows.images.map(async item=>({id:item.id,blob:await hash(item.blob),thumb:await hash(item.thumb),size:item.blob.size})));
     for(const item of rows.meta)if(item.value?.image instanceof Blob)item.value.image=await hash(item.value.image);
     return {rows,preferences:await chrome.storage.local.get(null)};
    }
    const tx=db.transaction([...new Set(command.rows.map(r=>r.table))],'readwrite');
    await new Promise((resolve,reject)=>{
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     for(const {table,id,patch,at=[],value,deleteRow,copy} of command.rows){
      const store=tx.objectStore(table);
      if(deleteRow){store.delete(id);continue;}
      if(value!==undefined){store.put(value);continue;}
      if(copy){const other=store.get(copy);other.onsuccess=()=>store.put({...other.result,id});continue;}
      const r=store.get(id);
      r.onsuccess=()=>{
       const existing=r.result;
       Object.assign(at.reduce((value,key)=>value[key],existing),patch);
       store.put(existing);
      };
     }
    });
   }finally{db.close();}
  },{command,tables});
 }
 const snapshot=()=>idb({read:true});
 const put=(...rows)=>idb({rows});
 async function check(name,fn){
  try{report.cases[name]={passed:true,...await fn()};}
  catch(error){report.cases[name]={passed:false,error:error.message.split('\n').slice(0,6).join('\n')};}
 }
 const finish=()=>assert.ok(Object.values(report.cases).every(c=>c.passed),'查看记录中的失败项');
 const materials=async()=>(await get('meta')).filter(x=>x.id.startsWith('category-reverse:material:'));
 const opKey=id=>'category-reverse:operation:'+id;
 const preview=(rows,tab)=>host({op:'preview-actions',rows},tab);
 const confirm=(proposal,operationId=randomUUID(),tab=page)=>call({op:'confirm-actions',previewId:proposal.previewId,
  previewDigest:proposal.previewDigest,operationId},tab);
 const undoPreview=(receipt,actionIds)=>host({op:'preview-undo-actions',receiptId:receipt.receiptId,actionIds});
 const undo=(proposal,receipt,operationId=randomUUID())=>host({op:'undo-actions',previewId:proposal.previewId,
  previewDigest:proposal.previewDigest,receiptId:receipt.receiptId,operationId});
 const assetImage=(id,tab)=>rpc('asset.get',{id,thumbnail:true},tab);

 async function exportZip(){
  const {token,total}=await okay('backup.export',{scope:{type:'all'}});
  try{
   const chunks=[];
   for(let offset=0;offset<total;){
    const item=await okay('backup.downloadChunk',{token,offset,length:32768});
    chunks.push(Buffer.from(item.data,'base64'));offset=item.nextOffset;
   }
   return Buffer.concat(chunks,total);
  }finally{await okay('backup.release',{token});}
 }
 async function uploadZip(bytes,policy,raw=false){
  bytes=Buffer.from(bytes);
  const {token}=await okay('backup.uploadBegin',{size:bytes.length});
  try{
   for(let offset=0;offset<bytes.length;offset+=32768){
    await okay('backup.uploadChunk',{token,offset,data:bytes.subarray(offset,offset+32768).toString('base64')});
   }
   const inspected=await rpc('backup.inspect',{token});
   if(!raw)assert.equal(inspected.ok,true,inspected.error);
   const imported=await rpc('backup.import',{token,policy,restorePreferences:false});
   if(!raw)assert.equal(imported.ok,true,imported.error);
   return {inspected,imported};
  }finally{await okay('backup.release',{token});}
 }
 function zipTools(){
  return createRequire(process.env.P03_C_REPO+'/package.json')('fflate');
 }
 function manifest(bytes){
  const {unzipSync,strFromU8}=zipTools();
  return JSON.parse(strFromU8(unzipSync(bytes)['manifest.json']));
 }
 if(mode==='restore'){
  const spec=JSON.parse(await readFile(archive+'.json','utf8'));
  const bytes=await readFile(archive+'.zip');
  assert.equal(sha(bytes),spec.archiveDigest);
  assert.equal(manifest(bytes).schema,2);
  await check('keepAndCopyKeepBytesClosureAndStripGrants',async()=>{
   await uploadZip(bytes,'keep');
   const keep=await snapshot();
   const lookup=outputId=>keep.rows.meta.find(x=>x.id===materialKey(outputId)).value;
   for(const expected of spec.materials){
    const row=lookup(expected.outputId);
    assert.equal(row.track,expected.track);assert.equal(row.outputSetId,expected.outputSetId);
    assert.deepEqual(row.archiveOrigin,{sourceId:row.sourceId,outputId:row.outputId,...(row.assetId?{assetId:row.assetId}:{})});
    assert.deepEqual(row.trace,expected.trace);
    if(row.assetId){
     assert.equal(keep.rows.images.find(x=>x.id===row.assetId).blob,expected.savedSha);
     assert.equal((await assetImage(row.assetId)).ok,false);
    }else assert.equal(row.originalText,expected.originalText);
    assert.equal(await get('meta',grantKey(row.outputId)),undefined);
   }
   assert.equal(await host({op:'query-operation',operationId:spec.operationId,sourceAssetId:spec.sourceId}),null);
   assert.equal((await call({op:'discover-actions',outputId:spec.materials[0].outputId,outputRevision:1})).ok,false);
   assert.equal((await call({op:'confirm-actions',operationId:'old-ticket-after-import',previewId:spec.previewId,previewDigest:spec.previewDigest})).ok,false);
   await uploadZip(bytes,'copy');
   const copied=await snapshot();
   for(const expected of spec.materials){
    const that=copied.rows.meta.find(x=>x.id.startsWith('category-reverse:material:')&&
     x.value.outputId!==expected.outputId&&x.value.archiveOrigin?.outputId===expected.outputId)?.value;
    assert.ok(that);
    assert.notEqual(that.sourceId,spec.sourceId);
    assert.ok(copied.rows.assets.some(x=>x.id===that.sourceId));
    assert.deepEqual(that.trace,expected.trace);
    if(expected.savedSha){
     assert.notEqual(that.assetId,expected.assetId);
     assert.equal(copied.rows.images.find(x=>x.id===that.assetId).blob,expected.savedSha);
     assert.equal(copied.rows.assets.find(x=>x.id===that.assetId).categoryReverseMaterial.key,materialKey(that.outputId));
    }
   }
   assert.equal(copied.rows.meta.filter(x=>/^categoryReverse:v1:|^category-reverse:(grant|approval|receipt|operation):/u.test(x.id)).length,0);
   return {schema:2,materialCount:spec.materials.length,keepAndCopy:true,archiveDigest:spec.archiveDigest,oldTicketDenied:true,noRuntimeOrRightsRestored:true};
  });
  await check('missingSourceImportAbortsWholeZip',async()=>{
   const {unzipSync,strFromU8,strToU8,zipSync}=zipTools();
   const files=unzipSync(bytes);
   const m=JSON.parse(strFromU8(files['manifest.json']));
   m.assets=m.assets.filter(a=>a.id!==spec.sourceId);
   files['manifest.json']=strToU8(JSON.stringify(m));
   const before=await snapshot();
   const result=await uploadZip(zipSync(files),'copy',true);
   assert.equal(result.inspected.ok,false);assert.equal(result.imported.ok,false);
   assert.deepEqual(await snapshot(),before);
   return {missingSourceRejected:true,sevenTablesAndPreferencesUnchanged:true};
  });
  await check('archiveSourceRetainedWithoutDraftOrRuntimeAuthority',async()=>{
   const material=spec.materials.find(x=>x.assetId);
   assert.ok(material);
   const stored=(await get('meta',materialKey(material.outputId))).value;
   assert.equal(stored.sourceId,spec.sourceId);
   const state=await okay('state');
   assert.notEqual(state.draft.sourceId,stored.sourceId);
   assert.ok(!Object.values(state.draft.inputs??{}).flat().includes(stored.sourceId));
   assert.deepEqual(state.jobs,[]);assert.deepEqual(state.creations,[]);
   const archived=await get('assets',stored.sourceId);
   await okay('asset.update',{ids:[archived.id],patch:{deletedAt:true}});
   try{
    const baseline=await snapshot();
    assert.ok(baseline.rows.assets.find(x=>x.id===archived.id).deletedAt);
    const purged=await rpc('asset.purge',{id:archived.id});
    assert.equal(purged.ok,false);
    assert.match(purged.error,/引用|保留/u);
    assert.deepEqual(await snapshot(),baseline);
    return {sourceRetainedByArchivedMaterialOnly:true,noActiveDraftOrOrdinaryJobReferences:true,sevenTablesAndPreferencesUnchanged:true};
   }finally{await okay('asset.update',{ids:[archived.id],patch:{deletedAt:null}});}
  });
  await check('changedArchiveImageBytesAbortWholeZip',async()=>{
   const {unzipSync,zipSync}=zipTools(),unpacked=unzipSync(bytes);
   const saved=spec.materials.find(x=>x.assetId);
   const entry=manifest(bytes).images.find(x=>x.id===saved.assetId);
   assert.ok(entry?.path&&unpacked[entry.path]);
   const changed=unpacked[entry.path].slice();changed[changed.length-1]^=1;
   unpacked[entry.path]=changed;
   const before=await snapshot();
   const result=await uploadZip(zipSync(unpacked),'copy',true);
   assert.equal(result.inspected.ok,false);assert.equal(result.imported.ok,false);
   assert.deepEqual(await snapshot(),before);
   return {imageHashMismatchRejected:true,sevenTablesAndPreferencesUnchanged:true};
  });
  finish();return;
 }

 const imageData=color=>page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=8;canvas.height=9;
  const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,8,9);
  return canvas.toDataURL('image/png');
 },color);
 const add=async(name,color,setDraft=false)=>(await okay('asset.add',{dataUrl:await imageData(color),name,setDraft})).id;
 const source=await add('P03 C 主合成源','#356ca2',true),other=await add('P03 C 另一合成源','#b57c3e');
 await okay('portraitLook.open',{schema:2});
 const sourceRevisions=new Map((await snapshot()).rows.images.map(x=>[x.id,x.blob]));
 await page.reload();
 const opener=page.getByRole('button',{name:'分类反推',exact:true}).first();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 async function instrument(){
  await page.evaluate(()=>{
   const request=chrome.runtime.sendMessage.bind(chrome.runtime);
   window.p03cJournal=[];
   chrome.runtime.sendMessage=async (...args)=>{
    const reply=await request(...args);
    if(args[0]?.op==='categoryReverse.request')window.p03cJournal.push({request:structuredClone(args[0].request),reply});
    return reply;
   };
  });
 }
 const capture=op=>page.evaluate(op=>window.p03cJournal.filter(r=>r.request.op===op).at(-1),op);
 async function open(){
  await opener.click();
  await panel.getByRole('button',{name:'使用当前样片',exact:true}).click();
 }
 const category=(key,track,state='succeeded')=>panel.locator('[data-category="'+key+'"] [data-track="'+track+'"][data-status="'+state+'"]');
 const checkbox=(surface,name)=>surface.getByRole('checkbox',{name,exact:true});
 const button=(surface,name)=>surface.getByRole('button',{name,exact:true});
 const configure=async()=>{
  await checkbox(panel,'妆容').check();await checkbox(panel,'白模').check();
  await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
  await button(panel,'高级选项').click();
  const white=panel.locator('.category-reverse-override').filter({hasText:'白模输出方式'});
  await white.locator('select').selectOption('image');
  await button(panel,'预检调用及费用').click();
 };
 await instrument();await open();await configure();
 if(mode==='stock'){
  await check('stockDoesNotCreateNewResults',async()=>{
   const baseline=await snapshot();
   await panel.getByText('当前不可派发',{exact:true}).waitFor();
   const request=await capture('preview');
   assert.equal(request.reply.data.canDispatch,false);
   assert.equal(request.reply.data.totalCost,null);
   assert.equal(await button(panel,'核对离线任务').count(),0);
   assert.deepEqual(await materials(),[]);
   assert.deepEqual(await snapshot(),baseline);
   return {workerHasNoRegisteredChannel:true,newMaterials:0,zeroWrites:true};
  });
  finish();return;
 }
 async function startFromPanel(){
  await panel.getByText('离线预检通过',{exact:true}).waitFor();
  await button(panel,'核对离线任务').click();
  const d=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
  await button(d,'确认运行离线任务').click();
  await category('makeup','text').waitFor();await category('makeup','image').waitFor();await category('white','image').waitFor();
  const result=await capture('start');assert.equal(result.reply.ok,true);
  return result.reply.data;
 }
 function track(batch,categoryId,t){
  const c=batch.children.find(x=>x.categoryId===categoryId),a=c.attempts.find(x=>x.track===t);
  assert.equal(a.state,'succeeded');
  return {...a,outputRevision:1,outputSetId:c.outputSetId,categoryId,sourceId:batch.sourceAssetId,
   sourceRevision:sourceRevisions.get(batch.sourceAssetId)};
 }
 async function startViaHost(sourceAssetId,categories=['makeup'],globalMode='both'){
  const approved=await host({op:'preview',sourceAssetId,categories,globalMode,overrides:{},includeOverallPrompt:false});
  assert.equal(approved.canDispatch,true);
  return host({op:'start',previewId:approved.previewId,previewDigest:approved.previewDigest,operationId:randomUUID()});
 }
 async function grant(item,patch){
  return put({table:'meta',id:grantKey(item.outputId),at:['value'],patch});
 }
 const batch=await startFromPanel();
 const makeupText=track(batch,'makeup','text'),makeupImage=track(batch,'makeup','image'),white=track(batch,'white','image');
 assert.equal(makeupText.outputSetId,makeupImage.outputSetId);
 assert.notEqual(makeupText.outputId,makeupImage.outputId);
 await grant(makeupText,{traceRights:{originalInstruction:['view','save-with-asset'],submittedPrompt:['view','copy'],
  returnedDescription:['save-with-asset']}});
 await grant(makeupImage,{traceRights:{originalInstruction:['view'],submittedPrompt:['view','save-with-asset'],
  returnedDescription:['save-with-asset']}});
 const actual=async item=>(await snapshot()).rows.meta.find(x=>x.id===outputKey(item.outputId)).value;
 const actionRegion=panel.getByRole('region',{name:'分类结果处置'});
 async function select(item){
  const name=item.track==='text'?'文字':'图片';
  await button(category(item.categoryId,item.track),'查看'+name+'结果').click();
  await button(panel,'选择处置此结果').click();
  return actionRegion.getByRole('group',{name:(item.categoryId==='white'?'白模':'妆容')+' · '+name,exact:true});
 }
 async function confirmPanel(){
  await button(actionRegion,'预览所选处置差异').click();
  const review=page.getByRole('dialog',{name:'确认所选处置',exact:true});
  await review.waitFor();
  const proposal=await capture('preview-actions');
  const index=await page.evaluate(()=>window.p03cJournal.filter(x=>x.request.op==='confirm-actions').length);
  assert.equal(proposal.reply.data.canConfirm,true);
  await button(review,'确认处置').click();
  await actionRegion.getByRole('region',{name:'处置回执'}).waitFor();
  await page.waitForFunction(index=>window.p03cJournal.filter(x=>x.request.op==='confirm-actions').length>index,index);
  const confirmed=await capture('confirm-actions');
  assert.equal(confirmed.reply.ok,true);
  return {proposal:proposal.reply.data,request:confirmed.request,receipt:confirmed.reply.data};
 }
 let imageSave;
 await check('sameGroupImageAndTextSaveIndependentlyWithExactIdentity',async()=>{
  const before=await snapshot();
  const textRow=await select(makeupText);
  assert.equal(await checkbox(textRow,'资产保存').isChecked(),true);
  assert.equal(await checkbox(textRow,'参考引用').isEnabled(),false);
  const textSave=await confirmPanel();
  assert.deepEqual(textSave.receipt.rows.map(x=>[x.action,x.outputId]),[['saveAsset',makeupText.outputId]]);
  const text=(await get('meta',materialKey(makeupText.outputId))).value;
  assert.equal(text.assetId,undefined);assert.equal(text.outputSetId,makeupImage.outputSetId);
  assert.equal(text.attemptId,makeupText.attemptId);assert.equal(text.callId,makeupText.callId);
  assert.equal(text.originalText,(await actual(makeupText)).text);
  assert.deepEqual(Object.keys(text.trace).sort(),['originalInstruction','returnedDescription']);
  let after=await snapshot();
  assert.deepEqual(after.rows.images,before.rows.images);
  assert.deepEqual(after.rows.assets,before.rows.assets);
  assert.equal(await get('meta',materialKey(makeupImage.outputId)),undefined);
  await button(textRow,'取消选择此结果').click();
  const imageRow=await select(makeupImage);
  assert.equal(await checkbox(imageRow,'专业配置采用').isEnabled(),false);
  imageSave=await confirmPanel();
  assert.deepEqual(imageSave.receipt.rows.map(x=>[x.action,x.outputId]),[['saveAsset',makeupImage.outputId]]);
  const image=(await get('meta',materialKey(makeupImage.outputId))).value;
  assert.equal(image.originalText,undefined);
  assert.equal(image.outputSetId,text.outputSetId);assert.notEqual(image.attemptId,text.attemptId);
  assert.deepEqual(Object.keys(image.trace),['submittedPrompt']);
  assert.equal(image.digest,(await actual(makeupImage)).image);
  after=await snapshot();
  assert.equal(after.rows.images.find(x=>x.id===image.assetId).blob,image.digest);
  assert.equal(after.rows.assets.length,before.rows.assets.length+1);
  assert.equal(after.rows.images.length,before.rows.images.length+1);
  assert.deepEqual(after.rows.jobs,before.rows.jobs);
  assert.deepEqual(await rpc('categoryReverse.request',{request:imageSave.request}),{ok:true,data:imageSave.receipt});
  return {sameOutputSetId:text.outputSetId,textOutputId:text.outputId,imageOutputId:image.outputId,assetId:image.assetId,
   photoSha256:image.digest,textStoredWithoutImage:true,imageStoredWithoutText:true,traceByPurpose:true};
 });
 if(!report.cases.sameGroupImageAndTextSaveIndependentlyWithExactIdentity.passed){finish();return;}

 await check('confirmAndSaveDeduplicateAcrossTwoWorkbenches',async()=>{
  const peer=await openWorkbench();
  try{
   const before=await snapshot();
   const replay=await call(imageSave.request,peer);
   assert.equal(replay.ok,true);assert.equal(replay.data.receiptId,imageSave.receipt.receiptId);
   const reused=await confirm(imageSave.proposal,randomUUID(),peer);
   assert.equal(reused.ok,false);
   assert.deepEqual(await snapshot(),before);
   const p=await preview([row(makeupImage,actionSelections(true))],peer);
   assert.equal(p.canConfirm,true);
   assert.equal(p.rows[0].status,'already-present');
   const material=await get('meta',materialKey(makeupImage.outputId));
   const settled=await confirm(p,randomUUID(),peer);
   assert.equal(settled.ok,true);assert.equal(settled.data.rows[0].status,'already-present');
   assert.deepEqual(await get('meta',material.id),material);
   const after=await snapshot();
   assert.deepEqual(after.rows.images,before.rows.images);
   assert.deepEqual(after.rows.assets,before.rows.assets);
   return {sameOperationSameReceipt:true,spentTicketNewOperationRejected:true,repeatedOutputNoNewAsset:true,originalMaterialUnchanged:true};
  }finally{await peer.close();}
 });

 await check('sameProfessionalWriteNeedsAllContributionsToUndo',async()=>{
  const again=track(await startViaHost(source,['makeup'],'text'),'makeup','text');
  const find=async output=>{
   const d=await host({op:'discover-actions',outputId:output.outputId,outputRevision:1});
   const target=d.parameterTargets.find(x=>x.targetId==='makeup_styling');
   const knob=target.keys.find(k=>!k.locked);
   assert.ok(knob);
   return {targetId:target.targetId,targetRevision:target.targetRevision,keys:[knob.key]};
  };
  const [a,b]=await Promise.all([find(makeupText),find(again)]);
  assert.deepEqual(a,b);
  const common=[makeupText,again].map(item=>row(item,actionSelections(false,false,true),{parameterTarget:a}));
  const prior=(await okay('state')).draft;
  const p=await preview(common);assert.equal(p.canConfirm,true);assert.equal(new Set(p.rows.map(x=>x.mutationGroupId)).size,1);
  assert.ok(p.rows.every(x=>x.contributingActionIds.length===2));
  const confirmed=await confirm(p);assert.equal(confirmed.ok,true);
  const effects=confirmed.data.rows.map(r=>r.actionId);
  const one=await undoPreview(confirmed.data,[effects[0]]);assert.equal(one.canConfirm,false);
  const now=(await okay('state')).draft;
  assert.notDeepEqual(now.inputs?.parameters,prior.inputs?.parameters);
  const all=await undoPreview(confirmed.data,effects);assert.equal(all.canConfirm,true);
  const result=await undo(all,confirmed.data);
  assert.equal(result.kind,'undo');
  const restored=(await okay('state')).draft;
  if(JSON.stringify(restored)!==JSON.stringify(prior)){
   report.sharedUndoShape={beforeInputs:prior.inputs??null,afterInputs:restored.inputs??null};
  }
  assert.deepEqual(restored,prior);
  const replay=await undoPreview(confirmed.data,effects);assert.equal(replay.canConfirm,false);
  return {sharedPhysicalEffect:true,oneContributorRefused:true,allContributorsReverted:true,repeatedUndoRefused:true};
 });

 let whiteApproval,whiteResult;
 await check('saveAndReferenceWithoutSendingAndRespectP11Closure',async()=>{
  const discovered=await host({op:'discover-actions',outputId:white.outputId,outputRevision:1});
  const target=discovered.referenceTargets.find(x=>x.targetId==='white');assert.ok(target);
  const referenceTarget={targetId:target.targetId,targetRevision:target.targetRevision};
  const only=await preview([row(white,actionSelections(false,true),{referenceTarget})]);assert.equal(only.canConfirm,false);
  whiteApproval=await preview([row(white,actionSelections(true,true),{referenceTarget})]);
  assert.equal(whiteApproval.canConfirm,true);
  whiteResult=await confirm(whiteApproval);assert.equal(whiteResult.ok,true);
  const saved=(await get('meta',materialKey(white.outputId))).value;
  const state=await okay('state');assert.equal(state.draft.inputs.whiteId,saved.assetId);assert.equal(!!state.draft.inputs.white,false);
  assert.equal((await rpc('asset.download',{id:saved.assetId})).ok,false);
  assert.equal((await rpc('asset.colorSource',{id:saved.assetId})).ok,false);
  for(const id of [saved.assetId,source]){
   const original=await get('assets',id);
   await put({table:'assets',value:{...original,deletedAt:Date.now()}});
   const baseline=await snapshot();
   const purged=await rpc('asset.purge',{id});
   assert.equal(purged.ok,false);assert.deepEqual(await snapshot(),baseline);
   await put({table:'assets',value:original});
  }
  return {referenceOnlyUnsavedRefused:true,combinedSaveAndReference:true,modelSendStillOff:true,originalDownloadAndColorDenied:true,
   assetId:saved.assetId,purgeRefusedForMaterialAndSource:true};
 });

 await check('assetTraceViewAndCopyAreCurrentAndSeparate',async()=>{
  const item=(await get('meta',materialKey(makeupImage.outputId))).value;
  const before=await snapshot();
  const view=await host({op:'asset-trace',assetId:item.assetId,purpose:'view'});
  const copy=await host({op:'asset-trace',assetId:item.assetId,purpose:'copy'});
  assert.deepEqual(view.trace.filter(x=>x.text).map(x=>x.key),['submittedPrompt']);
  assert.deepEqual(copy.trace.filter(x=>x.text),[]);
  assert.deepEqual(await snapshot(),before);
  const grantRecord=await get('meta',grantKey(makeupImage.outputId));
  await grant(makeupImage,{traceRights:{},grantRevision:2});
  const changed=await snapshot();
  const denied=await host({op:'asset-trace',assetId:item.assetId,purpose:'view'});
  assert.deepEqual(denied.trace.filter(x=>x.text),[]);
  assert.deepEqual(await snapshot(),changed);
  await put({table:'meta',value:grantRecord});
  return {savedSegmentCanBeViewedOnlyWithCurrentGrant:true,copyScopeSeparate:true,revocationZeroWrites:true};
 });

 if(process.env.P03_C_TRACE_MATCH==='1')await check('savedTraceRequiresCurrentExactAttemptAndText',async()=>{
  const saved=(await get('meta',materialKey(makeupImage.outputId))).value;
  const output=await actual(makeupImage);
  const path=['value','trace','parts','submittedPrompt','disclosed'];
  const trace=()=>host({op:'asset-trace',assetId:saved.assetId,purpose:'view'});
  const expected=(await trace()).trace.find(x=>x.key==='submittedPrompt');
  assert.equal(expected.text,saved.trace.submittedPrompt);
  const compare=async()=>{
   const before=await snapshot();
   const current=(await trace()).trace.find(x=>x.key==='submittedPrompt');
   assert.deepEqual(await snapshot(),before);
   assert.equal(current.text,undefined,'保存旧段与当前产物已不一致，仍有披露');
   assert.equal(current.status,'restricted');
  };
  try{
   await put({table:'meta',id:outputKey(makeupImage.outputId),at:['value'],patch:{attemptId:'c-trace-attempt-changed'}});
   await compare();
  }finally{
   await put({table:'meta',id:outputKey(makeupImage.outputId),at:['value'],patch:{attemptId:output.attemptId}});
  }
  try{
   await put({table:'meta',id:outputKey(makeupImage.outputId),at:path,patch:{view:'合成输出的新送达正文'}});
   await compare();
  }finally{
   await put({table:'meta',id:outputKey(makeupImage.outputId),at:path,patch:{view:output.trace.parts.submittedPrompt.disclosed.view}});
  }
  assert.deepEqual((await trace()).trace.find(x=>x.key==='submittedPrompt'),expected);
  return {attemptMismatchRedacted:true,currentTextMismatchRedacted:true,matchedSourceCanStillRead:true,zeroWrites:true};
 });

 if(process.env.P03_C_TRACE_MATCH==='1')await check('assetUiDropsLateCachedReturnedDescriptionAfterRevocation',async()=>{
  const output=track(await startViaHost(source,['makeup'],'image'),'makeup','image');
  const marker='合成图片可选返回描述的独立披露';
  const part={attemptId:output.attemptId,status:'available',disclosed:{view:marker,'save-with-asset':marker}};
  // Model-result fixture for an image track that actually supplied an optional description.
  await put({table:'meta',id:outputKey(output.outputId),at:['value','trace','parts'],patch:{returnedDescription:part}});
  const grantRecord=await get('meta',grantKey(output.outputId));
  await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:['view','save-with-asset']}});
  const p=await preview([row(output,actionSelections(true))]);
  assert.equal(p.canConfirm,true);assert.equal((await confirm(p)).ok,true);
  const item=(await get('meta',materialKey(output.outputId))).value;
  assert.equal(item.trace.returnedDescription,marker);
  const saved=await get('assets',item.assetId);
  const tab=await openWorkbench();
  tab.setDefaultTimeout(8500);
  try{
   await tab.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'我的资产',exact:true}).click();
   const surface=tab.getByRole('main').filter({has:tab.getByRole('heading',{name:'我的资产',exact:true})});
   const tiles=surface.locator('.asset-tile[data-asset-id="'+item.assetId+'"]');
   await tiles.getByRole('button',{name:saved.name,exact:true}).click();
   const itemDetails=surface.locator('details').filter({has:tab.getByText('提示词查看',{exact:true})});
   const summary=itemDetails.getByText('提示词查看',{exact:true});
   const holdNextMatchingRead=()=>tab.evaluate(({assetId,marker})=>{
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.p03cOldTraceReleased=false;delete window.p03cReleaseOldTrace;
    let once=true;
    chrome.runtime.sendMessage=async (...args)=>{
     const reply=await original(...args);
     const action=args[0]?.request;
     if(once&&args[0]?.op==='categoryReverse.request'&&action?.op==='asset-trace'&&action.assetId===assetId&&
        action.purpose==='view'&&reply.data?.trace.some(x=>x.text===marker)){
      once=false;await new Promise(resolve=>{window.p03cReleaseOldTrace=resolve;});window.p03cOldTraceReleased=true;
     }
     return reply;
    };
   },{assetId:item.assetId,marker});
   const releaseClient=async()=>{
    await tab.evaluate(()=>window.p03cReleaseOldTrace());
    await tab.waitForFunction(()=>window.p03cOldTraceReleased===true);
    await tab.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   };
   await summary.click();
   await itemDetails.getByText(marker,{exact:true}).waitFor();
   await summary.click();
   await holdNextMatchingRead();
   await summary.click();
   await tab.waitForFunction(()=>typeof window.p03cReleaseOldTrace==='function');
   await summary.click();
   await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:[]},grantRevision:2});
   const denied=(await host({op:'asset-trace',assetId:item.assetId,purpose:'view'})).trace.find(x=>x.key==='returnedDescription');
   assert.equal(denied.text,undefined);assert.equal(denied.status,'restricted');
   const afterRevocation=await snapshot();
   await summary.click();
   const returnedRow=itemDetails.locator('dl > div').filter({hasText:'模型返回的分类描述'});
   await returnedRow.getByText('受限',{exact:true}).waitFor();
   await releaseClient();
   await returnedRow.getByText('受限',{exact:true}).waitFor();
   assert.equal(await itemDetails.getByText(marker,{exact:true}).count(),0);
   assert.deepEqual(await snapshot(),afterRevocation);
   const live=process.env.P03_C_LIVE_TRACE==='1';
   let activeRevocationMs;
   if(live){
    const isExpanded=()=>itemDetails.evaluate(e=>e.open);
    const sibling=itemDetails.locator('dl > div').filter({hasText:'实际发送的模型提示词'}).locator('.category-reverse-trace-text');
    const siblingText=await sibling.innerText();
    assert.equal(siblingText,item.trace.submittedPrompt);
    assert.equal(await isExpanded(),true);
    await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:['view','save-with-asset']},grantRevision:3});
    await returnedRow.getByText(marker,{exact:true}).waitFor();
    assert.equal(await isExpanded(),true);
    await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:[]},grantRevision:4});
    const revokedAt=Date.now();
    const afterLiveRevocation=await snapshot();
    await returnedRow.getByText('受限',{exact:true}).waitFor();
    activeRevocationMs=Date.now()-revokedAt;
    assert.equal(await isExpanded(),true);
    assert.equal(await itemDetails.getByText(marker,{exact:true}).count(),0);
    assert.equal(await sibling.innerText(),siblingText);
    assert.deepEqual(await snapshot(),afterLiveRevocation);
   }
   const ordered=process.env.P03_C_TRACE_ORDER==='1';
   if(ordered){
    await summary.click();
    assert.equal(await itemDetails.evaluate(e=>e.open),false);
    await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:['view','save-with-asset']},grantRevision:5});
    await holdNextMatchingRead();
    await summary.click();
    await tab.waitForFunction(()=>typeof window.p03cReleaseOldTrace==='function');
    await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:[]},grantRevision:6});
    const afterOrderedRevocation=await snapshot();
    await returnedRow.getByText('受限',{exact:true}).waitFor();
    assert.equal(await itemDetails.evaluate(e=>e.open),true);
    await releaseClient();
    assert.equal(await itemDetails.getByText(marker,{exact:true}).count(),0);
    assert.equal(await itemDetails.evaluate(e=>e.open),true);
    assert.deepEqual(await snapshot(),afterOrderedRevocation);
   }
   return {actualAssetDetailReadBeforeRevocation:true,returnedDescriptionUnavailableOnReopen:true,lateAuthorizedReplyDiscarded:true,
    ...(live?{continuouslyExpanded:true,activeRevocationMs,otherPermittedSegmentUnchanged:true}:{}),
    ...(ordered?{olderAuthorizedReadCannotOverwriteLaterRevocationWhileExpanded:true}:{}),zeroWrites:true};
  }finally{
   await tab.evaluate(()=>window.p03cReleaseOldTrace?.()).catch(()=>{});
   await tab.close();
   await grant(output,{traceRights:{...grantRecord.value.traceRights,returnedDescription:['view','save-with-asset']},
    grantRevision:process.env.P03_C_TRACE_ORDER==='1'?7:process.env.P03_C_LIVE_TRACE==='1'?5:2});
  }
 });

 if(strict)await check('classificationTextRightsAndEightIdentitiesAreIndependent',async()=>{
  const output=track(await startViaHost(source,['makeup'],'text'),'makeup','text');
  const {selections,...identity}=row(output,actionSelections(true));
  const before=await snapshot();
  const permitted=await host({op:'body-read',purpose:'copy',identity});
  assert.equal(permitted.text,(await actual(output)).text);
  const identityChanges={sourceId:other,sourceRevision:'0'.repeat(64),outputId:'wrong-output',
   outputSetId:'wrong-set',outputRevision:2,track:'image',callId:'wrong-call',attemptId:'wrong-attempt'};
  for(const [key,value] of Object.entries(identityChanges)){
   assert.equal((await call({op:'body-read',purpose:'copy',identity:{...identity,[key]:value}})).ok,false);
   assert.equal((await call({op:'preview-actions',rows:[{...identity,selections,[key]:value}]})).ok,false);
  }
  assert.deepEqual(await snapshot(),before);
  const rights=await get('meta',grantKey(output.outputId));
  assert.ok(rights.value.bodyRights);
  await grant(output,{bodyRights:{...rights.value.bodyRights,purposes:['view']}});
  const limited=await snapshot();
  assert.equal((await call({op:'body-read',purpose:'copy',identity})).ok,false);
  const restricted=await preview([row(output,actionSelections(true))]);
  assert.equal(restricted.canConfirm,false);
  assert.deepEqual(await snapshot(),limited);
  await put({table:'meta',value:rights});
  return {exactEightFieldsChecked:true,classificationTextCopyUsesOwnPurpose:true,viewOnlyCannotSaveOrCopy:true,zeroWrites:true};
 });

 if(archive)await check('actualZipContainsOnlyArchiveAuthorizedPartsAndSourceClosure',async()=>{
  const saved=await materials();
  const images=(await snapshot()).rows.images;
  const imgGrant=await get('meta',grantKey(makeupImage.outputId));
  await grant(makeupImage,{scopes:['localPreview','catalogSave']});
  const limited=await snapshot();
  assert.equal((await rpc('backup.export',{scope:{type:'all'}})).ok,false);
  assert.deepEqual(await snapshot(),limited);
  await put({table:'meta',value:imgGrant});
  const before=await snapshot();
  const bytes=await exportZip(),m=manifest(bytes);
  assert.equal(m.schema,2);
  assert.deepEqual(m.categoryMaterials.materials.map(x=>x.outputId).sort(),saved.map(x=>x.value.outputId).sort());
  assert.ok(m.assets.some(x=>x.id===source)&&m.images.some(x=>x.id===source));
  assert.ok(!JSON.stringify(m).includes(imageSave.receipt.operationId));
  const projected=m.categoryMaterials.materials.map(item=>{
   const savedRow=saved.find(x=>x.value.outputId===item.outputId).value;
   assert.deepEqual(item.trace,savedRow.trace);
   const savedSha=item.assetId?images.find(x=>x.id===item.assetId).blob:undefined;
   if(savedSha)assert.equal(m.images.find(x=>x.id===item.assetId).hash,savedSha);
   return {...item,savedSha};
  });
  assert.deepEqual(await snapshot(),before);
  await writeFile(archive+'.zip',bytes);
  await writeFile(archive+'.json',JSON.stringify({archiveDigest:sha(bytes),sourceId:source,materials:projected,
   operationId:imageSave.receipt.operationId,previewId:imageSave.proposal.previewId,previewDigest:imageSave.proposal.previewDigest},null,2)+'\n');
  return {schema:2,materials:projected.map(x=>({outputId:x.outputId,track:x.track,savedSha:x.savedSha,traceKeys:Object.keys(x.trace??{})})),archiveDigest:sha(bytes),
   sourceClosed:true,blockedWithoutArchivePermission:true,noRuntimeApprovalInArchive:true};
 });

 if(strict)await check('archiveCannotDiscloseTraceThroughPreviouslySavedBody',async()=>{
  const original=await get('meta',grantKey(makeupText.outputId));
  const stored=(await get('meta',materialKey(makeupText.outputId))).value;
  const overlap=stored.trace.returnedDescription;
  assert.ok(overlap&&stored.originalText.includes(overlap));
  await grant(makeupText,{traceRights:{...original.value.traceRights,returnedDescription:[]}});
  try{
   const before=await snapshot();
   const exportResult=await rpc('backup.export',{scope:{type:'all'}});
   if(exportResult.ok)await okay('backup.release',{token:exportResult.data.token});
   assert.equal(exportResult.ok,false,'已保存正文含当前无权随材的三段内容，仍可导出 ZIP');
   assert.deepEqual(await snapshot(),before);
   await put({table:'meta',value:original});
   await grant(makeupText,{bodyRights:{...original.value.bodyRights,purposes:['view']}});
   const {selections,...identity}=row(makeupText,actionSelections(true));
   const viewOnly=await snapshot();
   assert.equal((await call({op:'body-read',purpose:'copy',identity})).ok,false);
   const next=await rpc('backup.export',{scope:{type:'all'}});
   if(next.ok)await okay('backup.release',{token:next.data.token});
   assert.equal(next.ok,false);
   assert.deepEqual(await snapshot(),viewOnly);
   return {bodyOverlapConfirmed:true,revokedTraceCannotLeakThroughArchive:true,savedBodyViewOnlyCannotCopyOrArchive:true,zeroWrites:true};
  }finally{await put({table:'meta',value:original});}
 });

 await check('outputRevisionAndGrantInvalidationAfterPreview',async()=>{
  const image=track(await startViaHost(source,['makeup'],'image'),'makeup','image');
  const saved=(await get('meta',grantKey(image.outputId)));
  const p=await preview([row(image,actionSelections(true))]);assert.equal(p.canConfirm,true);
  await grant(image,{scopes:['localPreview'],grantRevision:2});
  const baseline=await snapshot();
  const op=randomUUID();
  assert.equal((await confirm(p,op)).ok,false);
  assert.equal(await get('meta',opKey(op)),undefined);
  assert.deepEqual(await snapshot(),baseline);
  await put({table:'meta',value:saved});
  const p2=await preview([row(image,actionSelections(true))]);assert.equal(p2.canConfirm,true);
  await put({table:'meta',id:outputKey(image.outputId),at:['value'],patch:{outputRevision:2}});
  await grant(image,{outputRevision:2,grantRevision:2});
  const changed=await snapshot();
  assert.equal((await confirm(p2)).ok,false);
  assert.equal((await call({op:'discover-actions',outputId:image.outputId,outputRevision:1})).ok,false);
  assert.deepEqual(await snapshot(),changed);
  return {saveScopeChangeAndOutputRevisionBothRefused:true,noPartialWrites:true};
 });

 async function armDigest(target){
  await worker.evaluate(target=>{
   const prototype=SubtleCrypto.prototype,original=prototype.digest;
   globalThis.p03cDigestReached=false;
   prototype.digest=async function(algorithm,data){
    const answer=await original.call(this,algorithm,data);
    const text=new TextDecoder().decode(data);
    if(text.startsWith('["confirm",')&&text.includes(target)){
     prototype.digest=original;
     globalThis.p03cDigestReached=true;
     await new Promise(resolve=>{globalThis.p03cDigestResume=resolve;});
    }
    return answer;
   };
   globalThis.p03cRestoreDigest=()=>{prototype.digest=original;globalThis.p03cDigestResume?.();};
  },target);
 }
 async function awaitDigest(){
  for(let i=0;i<150;i++){
   if(await worker.evaluate(()=>globalThis.p03cDigestReached))return;
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error('未观测到真实确认摘要');
 }
 for(const kind of ['sourceBytes','outputRevision'])await check('lateChangeRefused_'+kind,async()=>{
  const item=track(await startViaHost(source,['makeup'],'image'),'makeup','image');
  const p=await preview([row(item,actionSelections(true))]);assert.equal(p.canConfirm,true);
  await armDigest(item.outputId);
  const operationId=randomUUID();
  const inFlight=confirm(p,operationId);
  try{
   await awaitDigest();
   if(kind==='sourceBytes'){
    await put({table:'images',id:'p03c-old-original',copy:source},{table:'images',id:source,copy:other});
   }else{
    // Change only the authoritative output row. A grant stamp by itself cannot detect this.
    await put({table:'meta',id:outputKey(item.outputId),at:['value'],patch:{outputRevision:2}});
   }
   const changed=await snapshot();
   await worker.evaluate(()=>globalThis.p03cDigestResume());
   const reply=await inFlight;
   const after=await snapshot();
   assert.equal(reply.ok,false,'确认计划重算后换'+kind+'仍提交了处置');
   assert.deepEqual(after,changed);
   assert.equal(await get('meta',opKey(operationId)),undefined);
   return {realCommitDigestPaused:true,transactionRejectsChange:true,zeroWrites:true};
  }finally{
   await worker.evaluate(()=>globalThis.p03cRestoreDigest());
   await inFlight.catch(()=>{});
   if(kind==='sourceBytes'&&await get('images','p03c-old-original')){
    await put({table:'images',id:source,copy:'p03c-old-original'});
    await put({table:'images',id:'p03c-old-original',deleteRow:true});
   }
  }
 });
 report.unrelated={jobs:(await get('jobs')).length,creations:(await get('creations')).length};
 assert.deepEqual(report.unrelated,{jobs:0,creations:0});
 finish();
}
