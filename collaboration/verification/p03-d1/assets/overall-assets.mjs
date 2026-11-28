import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const tables=['assets','images','cards','templates','jobs','creations','meta'];
const outputKey=id=>'categoryReverse:v1:output:'+id;
const grantKey=id=>'category-reverse:grant:'+id;
const copiesKey=id=>'categoryReverse:overall:copies:'+id;
const operationKey=id=>'categoryReverse:overall:operation:'+id;
const hasOverallAuthority=row=>/^categoryReverse:overall:|^categoryReverse:v1:|^category-reverse:grant:/u.test(row.id);
const fixtures={
 1:'collaboration/verification/p03-b/review/evidence-b701bba/fixtures/legacy-v1.zip',
 2:'collaboration/verification/p03-c/review/evidence-a346f2b/fixtures/classification-v2.zip',
 3:'collaboration/verification/p03-c/review/evidence-a346f2b/fixtures/mixed-classification-v3.zip',
};

export async function verify({assert,report,page,worker,openWorkbench,rpc,okay,records}){
 const mode=process.env.P03_D1_MODE,strict=process.env.P03_D1_STRICT==='1';
 const repo=process.env.P03_D1_REPO,dependencyRoot=process.env.P03_D1_DEPS;
 assert.ok(['stock','offline','archive'].includes(mode)&&repo&&dependencyRoot);
 report.mode=mode;page.setDefaultTimeout(9000);
 const get=async(table,key)=>(await records([{table,key}]))[0];
 const call=(request,tab=page)=>rpc('categoryReverse.request',{request},tab);
 const host=(request,tab=page)=>okay('categoryReverse.request',{request},tab);
 async function readStore(command={read:true}){
  return worker.evaluate(async ({command,tables})=>{
   const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await req(indexedDB.open('portrait-studio-v1'));
   try{
    if(command.read){
     const tx=db.transaction(tables,'readonly');
     const rows=Object.fromEntries(await Promise.all(tables.map(async n=>[n,await req(tx.objectStore(n).getAll())])));
     const sha=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
     rows.images=await Promise.all(rows.images.map(async x=>({id:x.id,blob:await sha(x.blob),thumb:await sha(x.thumb)})));
     for(const x of rows.meta)if(x.value?.image instanceof Blob)x.value.image=await sha(x.value.image);
     return {rows,prefs:await chrome.storage.local.get(null)};
    }
    if(command.sourceImage){
     const {id,replacement,parking}=command.sourceImage;
     await new Promise((resolve,reject)=>{
      const tx=db.transaction('images','readwrite'),images=tx.objectStore('images');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      const incoming=images.get(replacement??parking);
      incoming.onsuccess=()=>{
       if(replacement){
        const original=images.get(id);
        original.onsuccess=()=>{images.put({...original.result,id:parking});images.put({...incoming.result,id});};
       }else{images.put({...incoming.result,id});images.delete(parking);}
      };
     });
     return;
    }
    await new Promise((resolve,reject)=>{
     const tx=db.transaction([...new Set(command.rows.map(x=>x.table))],'readwrite');
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     for(const {table,id,value,patch,at=[]} of command.rows){
      const store=tx.objectStore(table);
      if(value!==undefined){store.put(value);continue;}
      const r=store.get(id);
      r.onsuccess=()=>{const row=r.result;Object.assign(at.reduce((x,k)=>x[k],row),patch);store.put(row);};
     }
    });
   }finally{db.close();}
  },{command,tables});
 }
 const snapshot=()=>readStore();
 const put=(...rows)=>readStore({rows});
 const grant=(id,patch)=>put({table:'meta',id:grantKey(id),at:['value'],patch});
 async function check(name,fn){
  try{report.cases[name]={passed:true,...await fn()};}
  catch(error){report.cases[name]={passed:false,error:error.message.split('\n').slice(0,8).join('\n'),
   at:error.stack?.split('\n').find(line=>line.includes('/assets/overall-assets.mjs:'))};}
 }
 const finish=()=>assert.ok(Object.values(report.cases).every(c=>c.passed),'见逐项浏览器证据');
 const button=(surface,name)=>surface.getByRole('button',{name,exact:true});
 const chooser=(surface,name)=>surface.locator('label').filter({hasText:name}).locator('select');
 const tools=createRequire(join(dependencyRoot,'package.json'))('fflate');
 const openZip=bytes=>tools.unzipSync(bytes);
 const manifest=bytes=>JSON.parse(tools.strFromU8(openZip(bytes)['manifest.json']));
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
 async function uploadZip(bytes,policy){
  const {token}=await okay('backup.uploadBegin',{size:bytes.length});
  try{
   for(let offset=0;offset<bytes.length;offset+=32768){
    await okay('backup.uploadChunk',{token,offset,data:Buffer.from(bytes.subarray(offset,offset+32768)).toString('base64')});
   }
   const inspected=await okay('backup.inspect',{token});
   const imported=await okay('backup.import',{token,policy,restorePreferences:false});
   return {inspected,imported};
  }finally{await okay('backup.release',{token});}
 }
 if(mode==='archive'){
  const version=Number(process.env.P03_D1_ZIP_VERSION);
  assert.ok(fixtures[version]);
  await check('historicalZipRetainsIdentityAndBytesWithoutRestoringAuthority',async()=>{
   const bytes=await readFile(join(repo,fixtures[version]));
   const m=manifest(bytes);assert.equal(m.schema,version);
   await uploadZip(bytes,'keep');
   const kept=await snapshot();
   assert.equal(kept.rows.assets.length,m.assets.length);
   assert.equal(kept.rows.images.length,m.images.length);
   const imageProof=new Map(m.images.map(x=>[x.id,x]));
   for(const a of kept.rows.images){
    const original=imageProof.get(a.id);assert.equal(a.blob,original.hash);assert.equal(a.thumb,original.thumbHash);
   }
   for(const c of m.creations)assert.deepEqual(kept.rows.creations.find(x=>x.id===c.id)?.actualReferenceIds,c.actualReferenceIds);
   for(const job of m.jobs)assert.equal(kept.rows.jobs.find(x=>x.id===job.id)?.reversePrompt,job.reversePrompt);
   assert.equal(kept.rows.meta.filter(hasOverallAuthority).length,0);
   const archiveRows=kept.rows.meta.filter(x=>x.id.startsWith('category-reverse:material:'));
   assert.equal(archiveRows.length,m.categoryMaterials?.materials.length??0);
   for(const item of archiveRows){
    assert.equal(item.value.archiveOrigin.outputId,item.value.outputId);
    assert.ok(kept.rows.assets.some(a=>a.id===item.value.sourceId));
   }
   await uploadZip(bytes,'copy');
   const copied=await snapshot();
   assert.equal(copied.rows.images.length,kept.rows.images.length*2);
   for(const item of kept.rows.images)assert.deepEqual(copied.rows.images.find(x=>x.id===item.id),item);
   const keepIds=new Set(kept.rows.images.map(x=>x.id));
   assert.deepEqual(copied.rows.images.filter(x=>!keepIds.has(x.id)).map(x=>x.blob).sort(),
    kept.rows.images.map(x=>x.blob).sort());
   const originalKeys=new Set(archiveRows.map(x=>x.id));
   const copyRows=copied.rows.meta.filter(x=>x.id.startsWith('category-reverse:material:')&&!originalKeys.has(x.id));
   assert.equal(copyRows.length,archiveRows.length);
   for(const x of copyRows){
    const original=archiveRows.find(row=>row.value.outputId===x.value.archiveOrigin.outputId);
    assert.ok(original);assert.notEqual(x.value.sourceId,original.value.sourceId);assert.notEqual(x.value.outputId,original.value.outputId);
    if(original.value.assetId){
     assert.notEqual(x.value.assetId,original.value.assetId);
     assert.equal(copied.rows.images.find(y=>y.id===x.value.assetId).blob,kept.rows.images.find(y=>y.id===original.value.assetId).blob);
    }
   }
   assert.equal(copied.rows.meta.filter(hasOverallAuthority).length,0);
   assert.equal(await host({op:'query-operation',operationId:'d1-absent-old-operation'}),null);
   return {schema:version,zipSha256:hash(bytes),fixture:fixtures[version],originalImages:kept.rows.images.length,
    archivedMaterials:archiveRows.length,preservedOrdinaryJobs:kept.rows.jobs.length,preservedWorks:kept.rows.creations.length,
    keepAndCopyContents:true,originalAuthorityAbsent:true};
  });
  finish();return;
 }

 const pixels=color=>page.evaluate(color=>{
  const c=document.createElement('canvas');c.width=9;c.height=7;
  const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,9,7);
  return c.toDataURL('image/png');
 },color);
 const add=async(name,dataUrl,setDraft=false)=>(await okay('asset.add',{name,dataUrl,setDraft})).id;
 const current=await add('D1 同名合成源',await pixels('#455e93'),true);
 const library=await add('D1 同名合成源',await pixels('#a56d42'));
 const recent=await add('D1 合成最近成片',await pixels('#628362'));
 const recentAsset=await get('assets',recent);
 const work='d1-existing-work';
 const date=Date.now(),draftSnapshot={mode:'prompt',provider:'codex',ratio:'1:1',batch:'variants',prompt:'合成历史',variables:{},preserve:[]};
 await put({table:'assets',value:{...recentAsset,kind:'result',creationId:work}},
   {table:'creations',value:{id:work,assetId:recent,jobId:'d1-existing-generation',createdAt:date,snapshot:draftSnapshot,
    prompt:'合成历史',actualReferenceIds:[]}});
 await okay('portraitLook.open',{schema:2});
 const initial=await okay('state');
 const recipe=initial.templates.find(t=>t.id===initial.prefs.quick.reverseTemplateId&&t.kind==='reverse');
 assert.ok(recipe);
 await page.reload();
 const chooserEntry=page.getByRole('button',{name:'分类反推',exact:true}).first();
 await chooserEntry.waitFor();
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.d1Messages=[];window.d1Clipboard=[];
  chrome.runtime.sendMessage=async (...args)=>{
   const reply=await send(...args);
   if(args[0]?.op==='categoryReverse.request')window.d1Messages.push({request:structuredClone(args[0].request),reply});
   return reply;
  };
  Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.d1Clipboard.push(text);}});
 });
 const latest=op=>page.evaluate(op=>window.d1Messages.filter(row=>row.request.op===op).at(-1),op);
 const eventCount=op=>page.evaluate(op=>window.d1Messages.filter(row=>row.request.op===op).length,op);
 const afterEvent=(op,n)=>page.waitForFunction(({op,n})=>window.d1Messages.filter(row=>row.request.op===op).length>n,{op,n});
 await chooserEntry.click();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 const currentChoice=()=>button(panel,'使用当前样片').click();
 const recentChoice=()=>chooser(panel,'最近成片').selectOption(recent);
 const libraryChoice=async()=>{
  await button(panel,'从资产库选择').click();
  await page.getByRole('dialog',{name:'选择分类反推来源',exact:true}).locator('[data-source-id="'+library+'"]').click();
 };
 const prep=()=>button(panel,'预检调用及费用').click();
 const checkbox=panel.getByRole('checkbox',{name:'整体提示词反推',exact:true});
 await checkbox.check();await currentChoice();
 const checked=async()=>{
  const n=await eventCount('preview');await prep();await afterEvent('preview',n);
  return latest('preview');
 };
 if(mode==='stock'){
  await check('stockDoesNotAuthorizeOverallDispatch',async()=>{
   const before=await snapshot(),event=await checked();
   assert.equal(event.reply.data.canDispatch,false);assert.equal(event.reply.data.totalCost,null);
   assert.deepEqual(event.request.categories,[]);assert.deepEqual(event.request.overrides,{});
   assert.equal(await button(panel,'核对离线任务').count(),0);
   assert.deepEqual(await snapshot(),before);
   return {remoteDispatchDisabled:true,zeroWrites:true};
  });
  finish();return;
 }

 const surface=panel.locator('.category-reverse-overall');
 const body=()=>surface.locator('pre.prompt-record').first();
 const selectResult=()=>panel.locator('[data-category="overall"] [data-track="text"][data-status="succeeded"]');
 const outputRead=(sourceAssetId,outputId,fields={})=>call({op:'output-read',sourceAssetId,outputId,outputRevision:1,...fields});
 const ids=new Map();
 const currentWorkBefore=await snapshot();
 await check('eachOfFourActualSourcesHasItsOwnOverallAttempt',async()=>{
  const uploaded=Buffer.from((await pixels('#8758a6')).split(',')[1],'base64');
  const tempName='D1 独立本地图.png';
  for(const [kind,item,choose] of [
   ['current',current,currentChoice],['library',library,libraryChoice],['recent',recent,recentChoice],
   ['upload',null,async()=>{
    await panel.locator('input[type=file]').setInputFiles({name:tempName,mimeType:'image/png',buffer:uploaded});
    await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor();
    const staged=await snapshot();
    await prep();
    await panel.getByText('当前不可派发',{exact:true}).waitFor();
    assert.deepEqual(await snapshot(),staged);
    await button(panel,'保存为样片并用作本次来源').click();
    await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor({state:'hidden'});
    await panel.locator('figure figcaption').getByText(tempName,{exact:true}).waitFor();
   }],
  ]){
   await choose();
   const request=await checked();
   assert.deepEqual(request.request.categories,[]);assert.deepEqual(request.request.overrides,{});
   assert.equal(request.request.includeOverallPrompt,true);
   assert.equal(request.request.selectedRecipe.recipeId,recipe.id);
   assert.equal(request.request.selectedRecipe.revision,recipe.version);
   if(item)assert.equal(request.request.sourceAssetId,item);
   await panel.getByText('离线预检通过',{exact:true}).waitFor();
   const n=await eventCount('start');
   await button(panel,'核对离线任务').click();
   await button(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
   await afterEvent('start',n);
   const used=await latest('start');
   assert.ok(used.reply.ok);
   await selectResult().waitFor();
   const batch=used.reply.data;
   assert.equal(batch.sourceAssetId,request.request.sourceAssetId);
   assert.deepEqual(batch.children.map(c=>c.categoryId),['overall']);
   const [attempt]=batch.children[0].attempts;
   assert.equal(attempt.track,'text');
   const raw=await outputRead(batch.sourceAssetId,attempt.outputId);
   assert.equal(raw.ok,true);
   assert.equal(raw.data.identity.attemptId,attempt.attemptId);
   assert.equal(raw.data.identity.sourceId,batch.sourceAssetId);
   assert.equal(raw.data.recipe.id,recipe.id);
   await button(selectResult(),'查看文字结果').click();
   await surface.waitFor();
   assert.equal((await outputRead(batch.sourceAssetId===current?library:current,attempt.outputId)).ok,false);
   ids.set(kind,{sourceId:batch.sourceAssetId,outputId:attempt.outputId,batchId:batch.batchId,identity:raw.data.identity});
  }
  assert.equal(new Set([...ids.values()].map(x=>x.sourceId)).size,4);
  assert.equal(new Set([...ids.values()].map(x=>x.outputId)).size,4);
  const after=await snapshot();
  assert.deepEqual(after.rows.jobs,currentWorkBefore.rows.jobs);
  assert.deepEqual(after.rows.creations,currentWorkBefore.rows.creations);
  assert.deepEqual(after.rows.templates,currentWorkBefore.rows.templates);
  assert.deepEqual((await okay('state')).draft,initial.draft);
  return {results:Object.fromEntries(ids),ordinaryJobsAndWorksUnchanged:true,originalRecipeUnchanged:true};
 });
 if(!report.cases.eachOfFourActualSourcesHasItsOwnOverallAttempt.passed){finish();return;}

 const active=ids.get('current');
 await currentChoice();await selectResult().waitFor();
 await button(selectResult(),'查看文字结果').click();await surface.waitFor();
 const original=(await get('meta',outputKey(active.outputId))).value.text;
 const value2='D1 编辑副本二，合成资料',value3='D1 编辑副本三，独立合成内容';
 async function saveOwnCopy(text){
  await button(surface,'编辑副本').click();
  await surface.getByRole('textbox',{name:'编辑整体提示词副本',exact:true}).fill(text);
  const n=await eventCount('save-overall');
  await button(surface,'保存为副本').click();
  await afterEvent('save-overall',n);
  const item=await latest('save-overall');
  assert.equal(item.reply.ok,true,item.reply.error);
  await surface.getByText('已另存正文副本。',{exact:true}).waitFor();
  return item;
 }
 const copies=[];
 await check('twoSavedCopiesDoNotChangeOriginalOrDraft',async()=>{
  await page.waitForFunction(expected=>document.querySelector('.category-reverse-overall pre')?.textContent===expected,original);
  const before=await snapshot(),d=(await okay('state')).draft;
  await button(surface,'放大阅读').click();
  const zoom=page.getByRole('dialog',{name:'阅读整体提示词',exact:true});
  assert.equal(await zoom.locator('pre').innerText(),original);
  await button(zoom,'关闭').click();
  assert.deepEqual(await snapshot(),before);
  copies.push(await saveOwnCopy(value2),await saveOwnCopy(value3));
  assert.equal((await get('meta',outputKey(active.outputId))).value.text,original);
  assert.deepEqual((await get('meta',copiesKey(active.outputId))).value.map(c=>[c.revision,c.text]),[[2,value2],[3,value3]]);
  assert.deepEqual((await okay('state')).draft,d);
  assert.equal((await get('jobs')).length,0);
  return {originalResultId:active.outputId,savedRevisions:[2,3],copyOperations:copies.map(x=>x.request.operationId),
   magnificationZeroWrites:true,noOriginalOrDraftChange:true};
 });
 if(!report.cases.twoSavedCopiesDoNotChangeOriginalOrDraft.passed){finish();return;}

 if(!strict)await check('baselineNoPerRevisionScope',async()=>{
  const before=await snapshot();
  const visible=await outputRead(active.sourceId,active.outputId);
  assert.equal(visible.ok,true);
  const request=await call({op:'query-operation',operationId:copies[0].request.operationId,sourceAssetId:library});
  assert.equal(request.ok,true);
  assert.deepEqual(visible.data.editedCopies.map(copy=>copy.revision),[2,3]);
  assert.equal(request.data.text,value2);
  assert.equal(await button(surface,'复制正文').isEnabled(),false);
  assert.deepEqual(await page.evaluate(()=>window.d1Clipboard),[]);
  assert.deepEqual(await snapshot(),before);
  return {originalAndAllCopiesBundledInView:true,otherSourceReceiptLeaksSavedCopy:true,copyControlDisabled:true,readZeroWrites:true};
 });

 const readBody=(resultRevision,purpose='view',identity=active.identity)=>call({op:'read-overall',identity,resultRevision,purpose});
 const chooseVersion=async(resultRevision,visible)=>{
  await chooser(surface,'正文版本').selectOption(String(resultRevision));
  await page.waitForFunction(expected=>document.querySelector('.category-reverse-overall pre')?.textContent===expected,visible);
 };
 const reopenCurrent=async()=>{
  await button(panel,'分类素材').click();
  await surface.waitFor({state:'hidden'});
  await button(panel,'提示词结果').click();
  await selectResult().waitFor();
  await button(selectResult(),'查看文字结果').click();
  await surface.waitFor();
 };
 const receipt=(sourceAssetId,operationId,resultRevision,identity=active.identity)=>call({op:'query-operation',sourceAssetId,operationId,identity,resultRevision});
 let preClipboardGrant;
 if(strict)await check('savingDoesNotGrantCopyAndAnExplicitGrantIsRevisionSpecific',async()=>{
  preClipboardGrant=await get('meta',grantKey(active.outputId));
  const rights=preClipboardGrant.value.overallRights;
  assert.deepEqual(rights.map(x=>x.resultRevision),[1,2,3]);
  const initial=await snapshot();
  assert.ok(rights[0].purposes.includes('copy'));
  assert.deepEqual((await readBody(1,'copy')).data,{text:original});
  const unauthorized=rights.slice(1).map(x=>x.resultRevision);
  for(const revision of unauthorized)assert.equal((await readBody(revision,'copy')).ok,false,`另存 v${revision} 不得自动授权复制`);
  assert.deepEqual(await snapshot(),initial);
  return {originalCanCopy:true,savedCopiesRequireSeparateCopyGrant:unauthorized,noWrites:true};
 });
 if(strict){
  const onDisk=await get('meta',grantKey(active.outputId));
  await grant(active.outputId,{overallRights:onDisk.value.overallRights.map(x=>{
   if(x.resultRevision===2)return {...x,purposes:['view','copy']};
   if(x.resultRevision===3)return {...x,purposes:['view']};
   return x;
  })});
 }
 if(strict)await check('versionPurposeExactReceiptAndActualCopyButton',async()=>{
  const before=await snapshot();
  const metadata=await outputRead(active.sourceId,active.outputId);
  assert.equal(metadata.ok,true);assert.equal(metadata.data.text,undefined,'整体只读元数据不得包含原文');
  assert.equal((await outputRead(active.sourceId,active.outputId,{purpose:'view'})).data?.text,undefined,'兼容查看请求不得绕过逐版权限');
  assert.deepEqual(metadata.data.editedCopies,[{revision:2},{revision:3}]);
  for(const value of [value2,value3])assert.ok(!JSON.stringify(metadata.data).includes(value));
  const originalView=await readBody(1);
  assert.deepEqual(originalView.data,{text:original});
  assert.deepEqual((await readBody(2)).data,{text:value2});
  assert.deepEqual((await readBody(3)).data,{text:value3});
  assert.equal((await readBody(3,'copy')).ok,false);
  assert.equal((await readBody(4)).ok,false);
  assert.equal((await readBody(2,'copy',ids.get('library').identity)).data?.text===value2,false);
  assert.equal((await readBody(2,'copy',{...active.identity,attemptId:'different-attempt'})).ok,false);
  const firstOp=copies[0].request.operationId;
  const exact=await receipt(current,firstOp,2);
  assert.ok(exact.ok&&exact.data?.resultRevision===2);
  for(const key of ['text','body','editedText','before','after','trace','editedCopies'])assert.equal(exact.data[key],undefined);
  for(const invalid of [await receipt(library,firstOp,2),await receipt(current,firstOp,3),await receipt(current,firstOp,2,ids.get('library').identity)])
   assert.ok(!invalid.data);
  await reopenCurrent();await chooseVersion(2,value2);
  const count=await eventCount('read-overall');
  await button(surface,'复制正文').click();
  await afterEvent('read-overall',count);
  await page.waitForFunction(expected=>window.d1Clipboard.at(-1)===expected,value2);
  assert.deepEqual(await page.evaluate(()=>window.d1Clipboard),[value2]);
  await chooseVersion(3,value3);
  const previous=await page.evaluate(()=>window.d1Messages.filter(x=>x.request.op==='read-overall'&&x.request.purpose==='copy').length);
  await button(surface,'复制正文').click();
  await page.waitForFunction(n=>window.d1Messages.filter(x=>x.request.op==='read-overall'&&x.request.purpose==='copy').length>n,previous);
  assert.deepEqual(await page.evaluate(()=>window.d1Clipboard),[value2]);
  assert.deepEqual(await snapshot(),before);
  return {versions:[1,2,3],metadataHasNoBodies:true,exactReceiptHasNoBody:true,wrongSourceOrVersionRejected:true,
   clipboardOnlyAuthorizedRevision:2,deniedClipboardUnchanged:true,noWrites:true};
 });

 if(strict)await check('lateApprovedClipboardResultCannotTargetDifferentVersion',async()=>{
  await reopenCurrent();await chooseVersion(2,value2);
  await page.evaluate(()=>{
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);
   window.d1HeldCopy=undefined;
   chrome.runtime.sendMessage=async(...args)=>{
    const reply=await send(...args);
    const request=args[0]?.request;
    if(request?.op==='read-overall'&&request.purpose==='copy'&&request.resultRevision===2&&!window.d1HeldCopy){
     await new Promise(resolve=>{window.d1HeldCopy={reply,release:resolve};});
    }
    return reply;
   };
  });
  const before=await snapshot(),clipboard=await page.evaluate(()=>window.d1Clipboard);
  await button(surface,'复制正文').click();
  await page.waitForFunction(text=>window.d1HeldCopy?.reply?.data?.text===text,value2);
  await chooseVersion(3,value3);
  await page.evaluate(()=>window.d1HeldCopy.release());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(()=>window.d1Clipboard),clipboard);
  assert.deepEqual(await snapshot(),before);
  return {hostPreviouslyApprovedRevision:2,viewSwitchedToRevision:3,staleResponseNotCopied:true,noWrites:true};
 });
 if(preClipboardGrant)await put({table:'meta',value:preClipboardGrant});

 if(strict)await check('revokingOneViewCannotFallBackToMetadataOrAnotherVersion',async()=>{
  const row=await get('meta',grantKey(active.outputId));
  await grant(active.outputId,{overallRights:row.value.overallRights.map(r=>r.resultRevision===1?{...r,purposes:['copy']}:r)});
  try{
   const before=await snapshot();
   assert.equal((await readBody(1,'view')).ok,false);
   assert.equal((await readBody(2,'view')).data?.text,value2);
   for(const fields of [{},{purpose:'view'},{purpose:'view',identity:active.identity}]){
    const metadata=await outputRead(active.sourceId,active.outputId,fields);
    assert.equal(metadata.data?.text,undefined);
   }
   assert.deepEqual(await snapshot(),before);
  }finally{await put({table:'meta',value:row});}
  return {originalViewRevoked:true,otherVersionViewPreserved:true,noFallbackBody:true,noWrites:true};
 });

 if(strict)await check('frozenRecipeRevisionAndUsableVersionDigestAreBothEnforced',async()=>{
  const row=await get('meta',grantKey(active.outputId));
  const edits=await get('meta',copiesKey(active.outputId));
  assert.equal((await readBody(2)).data?.text,value2);
  try{
   await grant(active.outputId,{overallRights:row.value.overallRights.map(r=>r.resultRevision===2?{...r,recipeRevision:r.recipeRevision+1}:r)});
   const wrongRecipe=await snapshot();
   assert.equal((await readBody(2)).ok,false);
   assert.equal((await readBody(1)).data?.text,original);
   assert.deepEqual(await snapshot(),wrongRecipe);
   await put({table:'meta',value:row});
   await put({table:'meta',value:{...edits,value:edits.value.map(x=>x.revision===2?{...x,text:'用新文字替换同一旧修订号'}:x)}});
   const wrongBytes=await snapshot();
   assert.equal((await readBody(2)).ok,false);
   assert.equal((await readBody(3)).data?.text,value3);
   assert.deepEqual(await snapshot(),wrongBytes);
  }finally{await put({table:'meta',value:row},{table:'meta',value:edits});}
  return {incorrectFrozenRecipeRevisionDenied:true,sameRevisionDifferentBodyDenied:true,otherVersionsPreserved:true,noWrites:true};
 });

 if(strict)await check('matchingOutputAndGrantCannotOverrideFrozenRecipe',async()=>{
  const output=await get('meta',outputKey(active.outputId)),right=await get('meta',grantKey(active.outputId));
  const revision=output.value.recipe.revision+1;
  await put({table:'meta',value:{...output,value:{...output.value,recipe:{...output.value.recipe,revision}}}},
   {table:'meta',value:{...right,value:{...right.value,overallRights:right.value.overallRights.map(r=>({...r,recipeRevision:revision}))}}});
  try{
   const before=await snapshot();
   assert.equal((await readBody(1)).ok,false,'结果与授权同时换版仍须核原任务冻结配方');
   assert.equal((await readBody(2,'copy')).ok,false);
   assert.deepEqual(await snapshot(),before);
  }finally{await put({table:'meta',value:output},{table:'meta',value:right});}
  return {exactFrozenAttemptRecipeRequired:true,matchingMismatchedRecordsDenied:true,noWrites:true};
 });

 if(strict)await check('legacyWithNoBodyRightsRemainsViewOnly',async()=>{
  const older=ids.get('recent'),raw=await get('meta',outputKey(older.outputId)),onDisk=await get('meta',grantKey(older.outputId));
  const strip=(value,key)=>Object.fromEntries(Object.entries(value).filter(([field])=>field!==key));
  const oldCopies={id:copiesKey(older.outputId),value:[{revision:2,text:'D1 合成旧副本保留原话'}]};
  await put({table:'meta',value:{...raw,value:strip(raw.value,'overallVersioned')}},
   {table:'meta',value:{...onDisk,value:strip(onDisk.value,'overallRights')}},{table:'meta',value:oldCopies});
  const before=await snapshot();
  assert.equal((await readBody(1,'view',older.identity)).data?.text,raw.value.text);
  assert.equal((await readBody(2,'view',older.identity)).data?.text,oldCopies.value[0].text);
  for(const resultRevision of [1,2])assert.equal((await readBody(resultRevision,'copy',older.identity)).ok,false);
  const denied=await call({op:'save-overall',operationId:randomUUID(),identity:older.identity,resultRevision:2,baseResultRevision:2,editedText:'未经授权的合成副本'});
  assert.equal(denied.ok,false);assert.deepEqual(await snapshot(),before);
  return {legacyOriginalAndCopyReadable:true,noCopyOrSaveAuthorityRestored:true,noWrites:true};
 });

 await check('originalAndCopiesDeniedAfterSourceGrantExpiresOrByteIdentityChanges',async()=>{
  const grantRow=await get('meta',grantKey(active.outputId));
  const originalAsset=await get('assets',current),parking='d1-synthetic-image-parking';
  const transitions=[
   ['撤权',()=>grant(active.outputId,{revoked:true}),()=>put({table:'meta',value:grantRow})],
   ['过期',()=>grant(active.outputId,{expiresAt:1}),()=>put({table:'meta',value:grantRow})],
   ['相同 ID 字节更换',()=>readStore({sourceImage:{id:current,replacement:library,parking}}),()=>readStore({sourceImage:{id:current,parking}})],
   ['来源软删除',()=>put({table:'assets',id:current,patch:{deletedAt:Date.now()}}),()=>put({table:'assets',value:originalAsset})],
  ];
  for(const [,change,restore] of transitions){
   if(strict){await reopenCurrent();await chooseVersion(1,original);}
   await change();
   try{
   const before=await snapshot();
   const r=await outputRead(active.sourceId,active.outputId);
   assert.equal(r.ok,false);assert.equal(r.data,undefined);
   if(strict){
    for(const resultRevision of [1,2,3]){
     assert.equal((await readBody(resultRevision,'view')).ok,false);
     assert.equal((await readBody(resultRevision,'copy')).ok,false);
    }
    await surface.waitFor({state:'hidden'});
   }
   assert.deepEqual(await snapshot(),before);
   }finally{await restore();}
  }
  return {tested:transitions.map(([name])=>name),noReadSideEffects:true,cacheEvicted:strict};
 });

 await check('overallMetadataDoesNotEnterOrdinaryZip',async()=>{
  const before=await snapshot();
  const bytes=await exportZip(),m=manifest(bytes);
  assert.equal(m.schema,1);
  const raw=JSON.stringify(m);
  assert.ok(!raw.includes(value2)&&!raw.includes(value3));
  assert.ok(!raw.includes(active.outputId)&&!raw.includes(copies[0].request.operationId));
  assert.ok(!m.categoryMaterials);
  const p=await okay('state');
  assert.deepEqual(p.draft,initial.draft);
  assert.deepEqual(await snapshot(),before);
  return {schema:1,digest:hash(bytes),temporaryOverallAndCopiedRightsExcluded:true,noWrite:true};
 });

 if(strict)await check('threeTraceSegmentsAreIndependentOfEachOtherAndCategoryC',async()=>{
  const preview=await host({op:'preview',sourceAssetId:current,categories:['makeup'],globalMode:'both',overrides:{},includeOverallPrompt:false});
  assert.equal(preview.canDispatch,true);
  const batch=await host({op:'start',previewId:preview.previewId,previewDigest:preview.previewDigest,operationId:randomUUID()});
  const child=batch.children.find(x=>x.categoryId==='makeup');
  const textTrack=child.attempts.find(x=>x.track==='text'),imageTrack=child.attempts.find(x=>x.track==='image');
  assert.equal(textTrack.state,'succeeded');assert.equal(imageTrack.state,'succeeded');
  const naturallyRead=await outputRead(current,textTrack.outputId);
  assert.equal(naturallyRead.ok,true);
  const cIdentity=naturallyRead.data.identity;
  assert.notEqual(textTrack.outputId,imageTrack.outputId);
  const cRaw=(await get('meta',outputKey(textTrack.outputId))).value;
  const cImage=await outputRead(current,imageTrack.outputId);
  assert.equal(cImage.data.identity.outputSetId,cIdentity.outputSetId);
  assert.ok(cImage.data.imageUrl.startsWith('data:image/'));
  const traceKeys=['originalInstruction','submittedPrompt','returnedDescription'];
  for(const segment of traceKeys)assert.ok(cRaw.trace.parts[segment].disclosed.copy);
  const of=(outputId,identity,segment)=>outputRead(current,outputId,{identity,purpose:'copy',segment});
  const before=await snapshot();
  for(const segment of traceKeys){
   const read=await of(textTrack.outputId,cIdentity,segment);
   assert.deepEqual(read.data.trace.filter(x=>x.text).map(x=>[x.key,x.text]),[[segment,cRaw.trace.parts[segment].disclosed.copy]]);
   assert.equal(read.data.text,undefined);
  }
  assert.deepEqual(await host({op:'body-read',purpose:'copy',identity:cIdentity}),{text:cRaw.text});
  assert.equal((await call({op:'body-read',purpose:'copy',identity:active.identity})).ok,false);
  const dRaw=(await get('meta',outputKey(active.outputId))).value;
  for(const segment of traceKeys){
   const read=await of(active.outputId,active.identity,segment);
   const trusted=dRaw.trace.parts[segment]?.disclosed?.copy;
   assert.deepEqual(read.data.trace.filter(x=>x.text).map(x=>[x.key,x.text]),trusted?[[segment,trusted]]:[]);
   assert.equal(read.data.text,undefined);assert.equal(read.data.editedCopies,undefined);
  }
  assert.deepEqual(await snapshot(),before);
  const dGrant=await get('meta',grantKey(active.outputId));
  const selectedTrace='submittedPrompt';
  await grant(active.outputId,{traceRights:{...dGrant.value.traceRights,[selectedTrace]:['view']}});
  try{
   const limited=await of(active.outputId,active.identity,selectedTrace);
   assert.equal(limited.data.trace.find(x=>x.key===selectedTrace).text,undefined);
   assert.equal(await host({op:'body-read',identity:cIdentity,purpose:'copy'}).then(x=>x.text),cRaw.text);
  }finally{await put({table:'meta',value:dGrant});}
  return {chosenSegments:traceKeys,classificationTextAndImageRemainIndependent:true,
   dCopyExcludesSiblingsAndBodies:true,missingOverallReturnedDescription:dRaw.trace.parts.returnedDescription?.status,
   sectionRevocationDoesNotChangeClassification:true,readZeroWrites:true};
 });

 if(strict)await check('exactBodyCopyGrantCannotDiscloseAnEmbeddedRestrictedTrace',async()=>{
  const output=(await get('meta',outputKey(active.outputId))).value;
  const segment='submittedPrompt',bodyWithTrace='D1 合成副本中的原发送证据\n'+output.trace.parts[segment].disclosed['save-with-asset'];
  const op=randomUUID();
  const copy=await host({op:'save-overall',identity:active.identity,resultRevision:1,baseResultRevision:3,operationId:op,editedText:bodyWithTrace});
  assert.equal(copy.resultRevision,4);
  const row=await get('meta',grantKey(active.outputId));
  const restricted={...row.value.traceRights,[segment]:['view','save-with-asset']};
  await grant(active.outputId,{traceRights:restricted,overallRights:row.value.overallRights.map(r=>r.resultRevision===4?{...r,purposes:['view','copy']}:r)});
  const before=await snapshot();
  const copied=await readBody(4,'copy');
  assert.equal(copied.ok,false);assert.equal(copied.data,undefined);
  assert.equal((await readBody(4,'view')).data?.text,bodyWithTrace);
  assert.ok((await readBody(1,'copy')).ok);
  assert.deepEqual(await snapshot(),before);
  return {copyVersion:4,bodyGrantsIncludeCopy:true,bodyContainsExactViewOnlyTrace:true,copyRejected:true,originalCopyPreserved:true,noWrites:true};
 });

 report.clipboardWrites=await page.evaluate(()=>window.d1Clipboard.length);
 finish();
}
