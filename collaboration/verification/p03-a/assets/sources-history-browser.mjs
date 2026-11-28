import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';

const [extensionArg,labArg,commit]=process.argv.slice(2);
assert.match(commit??'',/^[a-f0-9]{40}$/u);
const extension=resolve(extensionArg),lab=resolve(labArg);
assert.match(extension,/^D:\\YingzuoStudio\\verification\\p03-a-/iu);
assert.match(lab,/^D:\\YingzuoStudio\\verification\\p03-a-/iu);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
const worker=await readFile(join(extension,manifest.background.service_worker));
assert.match(worker.toString(),/scripts\/fixtures\/category-reverse-adapter\.ts/u);
assert.match(worker.toString(),/id: "offline-synthetic"/u);
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
await mkdir(lab,{recursive:true});
const directory=await mkdtemp(join(lab,'assets-browser-'));
const context=await chromium.launchPersistentContext(join(directory,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,viewport:{width:1440,height:960},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+extension,'--load-extension='+extension],
});
context.setDefaultTimeout(8000);
const report={commit,version:manifest.version,chrome:context.browser().version(),adapter:'offline-synthetic',
 bundles:{worker:sha(worker),ui:sha(await readFile(join(extension,'ui.js')))},external:[],errors:[],cases:{}};
async function evaluateIDB(page,command){
 return page.evaluate(async cmd=>{
  const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const db=await req(indexedDB.open('portrait-studio-v1'));
  const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  try{
   if(cmd.read){
    const names=Array.from(db.objectStoreNames),tx=db.transaction(names,'readonly');
    const records=Object.fromEntries(await Promise.all(names.map(async name=>[name,await req(tx.objectStore(name).getAll())])));
    records.images=await Promise.all(records.images.map(async x=>({id:x.id,blob:await hash(x.blob),thumb:await hash(x.thumb)})));
    records.meta=await Promise.all(records.meta.map(async row=>{
     if(row.value?.image instanceof Blob)row.value.image=await hash(row.value.image);
     return row;
    }));
    return {records,settings:await chrome.storage.local.get(null)};
   }
   const tx=db.transaction([...new Set(cmd.rows.map(row=>row.table))],'readwrite');
   await new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    for(const row of cmd.rows){
     const store=tx.objectStore(row.table);
     if(row.remove){store.delete(row.id);continue;}
     if(row.patch){
      const read=store.get(row.id);
      read.onsuccess=()=>{const record=read.result;Object.assign(record.value??record,row.patch);store.put(record);};
     }else if(row.strip){
      const read=store.get(row.id);
      read.onsuccess=()=>{const record=read.result;const item=row.path.reduce((x,key)=>x[key],record);
       for(const field of row.strip)delete item[field];store.put(record);};
     }else store.put(row.value);
    }
   });
  }finally{db.close();}
 },command);
}
async function waitForRecord(page,name,index){
 await page.waitForFunction(({name,index})=>window.p03Calls.filter(x=>x.op===name).length>index,{name,index});
 return (await page.evaluate(name=>window.p03Calls.filter(x=>x.op===name),name))[index];
}
async function check(name,method){
 try{report.cases[name]={passed:true,...await method()};}
 catch(error){report.cases[name]={passed:false,message:error.message.split('\n').slice(0,7).join('\n')};}
}

try{
 context.on('request',req=>{if(/^https?:/iu.test(req.url()))report.external.push(new URL(req.url()).origin);});
 context.on('page',page=>{page.on('pageerror',e=>report.errors.push(e.message));page.on('websocket',socket=>report.external.push(new URL(socket.url()).origin));});
 await context.route(/^https?:/iu,route=>route.abort());
 const page=await context.newPage();
 const url='chrome-extension://'+id+'/index.html?standalone=1';
 await page.goto(url);
 const entry=page.getByRole('button',{name:'分类反推',exact:true}).first();
 await entry.waitFor();
 const send=(op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...args});
 const call=async(op,args)=>{
  const result=await send(op,args);
  assert.equal(result.ok,true,result.error??op);return result.data;
 };
 const host=request=>call('categoryReverse.request',{request});
 const hostRaw=request=>send('categoryReverse.request',{request});
 const readStore=()=>evaluateIDB(page,{read:true});
 const write=rows=>evaluateIDB(page,{rows});
 const images=await page.evaluate(()=>['#617b95','#3b8150','#c47e59','#bb5fff'].map(color=>{
  const canvas=document.createElement('canvas');canvas.width=8;canvas.height=12;
  const c=canvas.getContext('2d');c.fillStyle=color;c.fillRect(0,0,8,12);c.fillStyle='#ec9e55';c.fillRect(1,2,3,6);
  return canvas.toDataURL('image/png');
 }));
 const pix=Buffer.from(images[3].split(',')[1],'base64');
 const putAsset=async (name,dataUrl,setDraft=false)=>(await call('asset.add',{name,dataUrl,setDraft})).id;
 const library=await putAsset('P03 同名来源',images[0]),current=await putAsset('P03 同名来源',images[1],true);
 const recent=await putAsset('P03 最近成片',images[2]);
 assert.equal(new Set([library,current,recent]).size,3);
 const initial=await readStore(),assets=initial.records.assets;
 const recentAsset=assets.find(x=>x.id===recent);
 const time=Date.now();
 const createSnapshot={kind:'generate',mode:'prompt',ratio:'1:1',batch:'single',prompt:'合成输入'};
 const makeOld=(id,sourceId,reversePrompt,status='done')=>({
  id,groupId:id,kind:'reverse',status,stage:'合成历史',createdAt:time,updatedAt:time,index:0,resultIds:[],reversePrompt,
  snapshot:{...createSnapshot,kind:'reverse',sourceId},
 });
 await write([
  {table:'assets',value:{...recentAsset,kind:'result',creationId:'p03-creation'}},
  {table:'creations',value:{id:'p03-creation',assetId:recent,jobId:'p03-existing-work',createdAt:time,snapshot:createSnapshot,prompt:'合成成片',actualReferenceIds:[]}},
  {table:'jobs',value:makeOld('p03-current-legacy',current,'P03 当前来源旧整体')},
  {table:'jobs',value:makeOld('p03-library-legacy',library,'P03 库来源旧整体')},
  {table:'jobs',value:makeOld('p03-legacy-failed',current,'P03 失败记录不可披露','failed')},
 ]);
 const seed=await call('state');
 const recipe=seed.templates.find(t=>t.kind==='reverse'&&t.id===seed.prefs.quick.reverseTemplateId);
 assert.ok(recipe);
 await page.reload();
 await entry.waitFor();
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);window.p03Calls=[];
  window.p03Replies=[];
  chrome.runtime.sendMessage=async (...args)=>{
   const request=args[0]?.op==='categoryReverse.request'?structuredClone(args[0].request):null;
   if(request)window.p03Calls.push(request);
   const reply=await original(...args);
   if(request)window.p03Replies.push({op:request.op,request,data:reply.data});
   return reply;
  };
 });
 await entry.click();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 await panel.waitFor();
 const selectCurrent=()=>panel.getByRole('button',{name:'使用当前样片',exact:true}).click();
 const selectRecent=()=>panel.locator('label.field').filter({hasText:'最近成片'}).first().locator('select').selectOption(recent);
 const chooseLibrary=async()=>{
  await panel.getByRole('button',{name:'从资产库选择',exact:true}).click();
  await page.getByRole('dialog',{name:'选择分类反推来源',exact:true}).locator('[data-source-id="'+library+'"]').click();
 };
 const prep=()=>panel.getByRole('button',{name:'预检调用及费用',exact:true}).click();
 const whole=panel.getByRole('checkbox',{name:'整体提示词反推',exact:true});
 const overallView=()=>panel.getByRole('button',{name:'提示词结果',exact:true}).click();
 const sourceCaption=()=>panel.locator('.category-reverse-source figcaption').innerText();
 const runButton=panel.getByRole('button',{name:'核对离线任务',exact:true});
 const original=await readStore();
 await check('untrustedEmbeddedPage',async()=>{
  const frame=await page.evaluateHandle(url=>{
   const iframe=document.createElement('iframe');iframe.hidden=true;iframe.src=url;document.body.append(iframe);
   return iframe;
  },url);
  try{
   const embedded=await frame.asElement().contentFrame();
   await embedded.waitForLoadState('domcontentloaded');
   const reply=await embedded.evaluate(async sourceAssetId=>chrome.runtime.sendMessage({portraitStudio:1,
    op:'categoryReverse.request',request:{op:'history',sourceAssetId}}),current);
   assert.equal(reply.ok,false);
   assert.match(reply.error,/独立工作台|来源无效/u);
   assert.equal(reply.data,undefined);
   assert.deepEqual(await readStore(),original);
   return {refusedBeforeReadingHistory:true,zeroWrites:true};
  }finally{await frame.evaluate(iframe=>iframe.remove());await frame.dispose();}
 });
 await selectCurrent();await overallView();
 await panel.getByText('P03 当前来源旧整体',{exact:true}).waitFor();
 assert.equal(await panel.getByText('P03 库来源旧整体',{exact:true}).count(),0);
 assert.equal(await panel.getByText('P03 失败记录不可披露',{exact:true}).count(),0);
 assert.ok(await panel.getByText('原配方未记录',{exact:false}).isVisible());
 await chooseLibrary();
 await panel.getByText('P03 库来源旧整体',{exact:true}).waitFor();
 assert.equal(await panel.getByText('P03 当前来源旧整体',{exact:true}).count(),0);
 await selectRecent();
 assert.equal(await sourceCaption(),'P03 最近成片');
 assert.equal(await panel.getByText('P03 库来源旧整体',{exact:true}).count(),0);
 assert.deepEqual(await readStore(),original);
 report.cases.readOnlyIdentity={passed:true,sameLabelDifferentIds:current!==library,readHistoryOnlyMatchingSource:true,
  rejectedFailedLegacy:true,explicitUnknownRecipe:true,emptyRecent:true,zeroWrites:true};

 await whole.check();
 await panel.locator('input[type="file"]').setInputFiles({name:'P03 临时本地图.png',mimeType:'image/png',buffer:pix});
 await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor();
 await prep();
 await panel.getByText('当前不可派发',{exact:true}).waitFor();
 const beforeSave=await readStore();
 assert.deepEqual(beforeSave,original);
 assert.equal(await runButton.count(),0);
 await panel.getByRole('button',{name:'保存为样片并用作本次来源',exact:true}).click();
 await panel.getByText('P03 临时本地图.png',{exact:true}).waitFor();
 await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor({state:'detached'});
 let saved;
 await page.waitForFunction(async ()=>{
  const state=(await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data;
  return state.assets.some(x=>x.name==='P03 临时本地图.png');
 });
 const savedState=await call('state');
 saved=savedState.assets.find(x=>x.name==='P03 临时本地图.png');
 assert.equal(savedState.draft.sourceId,current);
 const afterSave=await readStore();
 assert.equal(afterSave.records.assets.length,beforeSave.records.assets.length+1);
 assert.equal(afterSave.records.images.length,beforeSave.records.images.length+1);
 for(const table of ['jobs','creations','cards','templates'])assert.deepEqual(afterSave.records[table],beforeSave.records[table]);
 const dedup=afterSave.records.meta.filter(x=>x.id.startsWith('source-v2:')&&x.value===saved.id);
 assert.equal(dedup.length,1);
 assert.deepEqual(afterSave.records.meta.filter(x=>x.id!==dedup[0].id),beforeSave.records.meta);
 assert.deepEqual(afterSave.settings,beforeSave.settings);

 const matched=[];
 for(const [choose,expected] of [[null,saved.id],[selectCurrent,current],[chooseLibrary,library],[selectRecent,recent]]){
  if(choose)await choose();
  const index=await page.evaluate(()=>window.p03Calls.filter(x=>x.op==='preview').length);
  await prep();
  const request=await waitForRecord(page,'preview',index);
  assert.equal(request.sourceAssetId,expected);
  assert.deepEqual(request.categories,[]);
  assert.deepEqual(request.overrides,{});
  assert.equal(request.includeOverallPrompt,true);
  assert.equal(request.selectedRecipe.recipeId,recipe.id);
  assert.equal(request.selectedRecipe.revision,recipe.version);
  await panel.getByText('离线预检通过',{exact:true}).waitFor();
  matched.push(expected);
 }
 assert.deepEqual(await readStore(),afterSave);
 report.cases.fourSources={passed:true,matchedIds:matched,localStagingZeroWrites:true,explicitSavedOneAssetAndImage:true,dedupIndexOnly:true,
  draftUnchanged:true,eachOnlyOverall:true,previewZeroWrites:true};
 await selectCurrent();await prep();
 await panel.getByText('离线预检通过',{exact:true}).waitFor();
 await runButton.click();
 const confirm=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await confirm.getByRole('button',{name:'确认运行离线任务',exact:true}).click();
 await panel.locator('[data-category="overall"] [data-track="text"][data-status="succeeded"]').waitFor();
 const [batch]=await host({op:'list',sourceAssetId:current});
 assert.deepEqual(batch.children.map(x=>x.categoryId),['overall']);
 const [attempt]=batch.children[0].attempts;
 assert.equal(attempt.track,'text');
 assert.equal(attempt.state,'succeeded');
 const outputId=attempt.outputId;
 const outRequest={op:'output-read',sourceAssetId:current,outputId,outputRevision:1,purpose:'view'};
 const originalOut=await host(outRequest);
 assert.equal(originalOut.sourceId,current);
 assert.equal(originalOut.recipe.id,recipe.id);
 assert.equal(originalOut.recipe.revision,recipe.version);
 const done=await readStore();
 assert.deepEqual(done.records.jobs,afterSave.records.jobs);
 assert.deepEqual(done.records.creations,afterSave.records.creations);
 await panel.getByRole('button',{name:'查看文字结果',exact:true}).click();
 await panel.locator('.category-reverse-shown pre').waitFor();
 assert.equal(await panel.locator('.category-reverse-shown pre').textContent(),originalOut.text);
 await chooseLibrary();
 assert.equal(await panel.locator('.category-reverse-shown').count(),0);
 assert.deepEqual(await host({op:'list',sourceAssetId:library}),[]);
 assert.equal((await hostRaw({...outRequest,sourceAssetId:library})).ok,false);
 assert.equal((await hostRaw({...outRequest,outputRevision:2})).ok,false);
 assert.deepEqual(await readStore(),done);
 report.cases.confirmedReadOnly={passed:true,ordinaryJobDelta:0,creationDelta:0,children:['overall'],attempts:1,
  sourceAndRecipeExact:true,readWrongSourceAndRevisionDenied:true,historyDoesNotWrite:true};

 await check('revokeOrExpireOutput',async()=>{
  const grant='category-reverse:grant:'+outputId;
  for(const patch of [{revoked:true},{revoked:false,expiresAt:1},{expiresAt:undefined,scopes:['archiveExport']}]){
   await write([{table:'meta',id:grant,patch}]);
   const baseline=await readStore();
   const response=await hostRaw(outRequest);
   assert.equal(response.ok,false);
   assert.ok(!JSON.stringify(response).includes(originalOut.text));
   assert.deepEqual(await readStore(),baseline);
  }
  await write([{table:'meta',id:grant,patch:{revoked:false,expiresAt:undefined,scopes:['localPreview']}}]);
  assert.equal((await hostRaw(outRequest)).ok,true);
  return {revoked:true,expired:true,wrongPurpose:true,recoveredView:true,noPayload:true,zeroWrites:true};
 });

 await check('retiredPreviewCannotStartForPriorSource',async()=>{
  await selectCurrent();
  const index=await page.evaluate(()=>window.p03Calls.filter(x=>x.op==='preview').length);
  const captured=page.waitForFunction(index=>window.p03Replies?.filter(x=>x.op==='preview').length>index,index);
  await prep();
  await panel.getByText('离线预检通过',{exact:true}).waitFor();
  await captured;
  const preview=await page.evaluate(index=>window.p03Replies.filter(x=>x.op==='preview')[index],index);
  assert.ok(preview.data.previewId);
  await chooseLibrary();
  assert.equal(await runButton.count(),0);
  if(preview.request.intentId)await page.waitForFunction(id=>window.p03Replies.some(x=>
   x.op==='invalidate-preview'&&x.request.intentId===id),preview.request.intentId);
  const before=await readStore();
  const request={op:'start',previewId:preview.data.previewId,previewDigest:preview.data.previewDigest,
   operationId:'stale-preview-after-source-switch'};
  if(preview.request.intentId)request.intentId=preview.request.intentId;
  const response=await hostRaw(request);
  const after=await readStore();
  const diff=after.records.meta.filter(row=>!before.records.meta.some(old=>old.id===row.id)).map(row=>row.id.startsWith('category-reverse:grant:')?'category-reverse:grant':row.id.split(':').slice(0,3).join(':'));
  assert.equal(response.ok,false,'换源后旧预检仍能确认，新增持久记录类型 '+JSON.stringify(diff));
  assert.deepEqual(after,before);
  return {previousConfirmedHistoryPreserved:true,switchedPreviewRejected:true,zeroWrites:true};
 });

 await check('missingLegacySourceBytes',async()=>{
  await selectCurrent();await overallView();
  await panel.getByText('P03 当前来源旧整体',{exact:true}).waitFor();
  await write([{table:'images',id:current,remove:true}]);
  const baseline=await readStore();
  const reply=await hostRaw(outRequest);
  assert.equal(reply.ok,false);
  await chooseLibrary();await selectCurrent();await overallView();
  const legacy=panel.getByText('P03 当前来源旧整体',{exact:true});
  await legacy.waitFor({state:'hidden',timeout:2000}).catch(()=>{});
  assert.deepEqual(await readStore(),baseline);
  assert.equal(await legacy.isVisible(),false,'缺源图片只有资产元数据时，面板仍展示旧整体正文');
  return {newOutputDenied:true,oldBodyHidden:true,zeroWrites:true};
 });

 await page.evaluate(async ({current,png})=>{
  const blob=await (await fetch(png)).blob();
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('images','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('images').put({id:current,blob,thumb:blob});});}
  finally{db.close();}
 },{current,png:images[1]});

 await check('staleRecipeAndMissingSourceReject',async()=>{
  const request={op:'preview',sourceAssetId:current,categories:[],overrides:{},globalMode:'image',includeOverallPrompt:true,
   selectedRecipe:{recipeId:recipe.id,revision:recipe.version,variables:{}}};
  const badRev=await host({...request,selectedRecipe:{...request.selectedRecipe,revision:recipe.version+1}});
  assert.equal(badRev.canDispatch,false);
  const missing=await host({...request,sourceAssetId:'p03-missing'});
  assert.equal(missing.canDispatch,false);
  await write([{table:'templates',value:{...recipe,deletedAt:time}}]);
  const baseline=await readStore();
  const deleted=await host(request);
  assert.equal(deleted.canDispatch,false);
  assert.deepEqual(await readStore(),baseline);
  await write([{table:'templates',value:recipe}]);
  return {staleRevision:true,missingSource:true,deletedRecipe:true,zeroWrites:true};
 });

 await check('revokedClassifiedSourceDoesNotDiscloseHistory',async()=>{
  const marker={key:'category-reverse:material:p03-source-right:1',referenceOnly:false};
  const grant='category-reverse:grant:p03-source-right';
  const libraryMeta=assets.find(x=>x.id===library);
  const sourceRevision=libraryMeta.createdAt;
  await write([
   {table:'assets',id:current,patch:{categoryReverseMaterial:marker}},
   {table:'meta',value:{id:marker.key,value:{outputId:'p03-source-right',outputRevision:1,assetId:current,
    listed:true,revision:1,grantRevision:1,track:'image',sourceId:library,sourceRevision}}},
   {table:'meta',value:{id:grant,value:{outputId:'p03-source-right',outputRevision:1,sourceId:library,
    sourceRevision,grantRevision:1,scopes:['localPreview']}}},
  ]);
  const record=()=>hostRaw({op:'history',sourceAssetId:current});
  try{
   await chooseLibrary();await selectCurrent();await overallView();
   await panel.getByText('P03 当前来源旧整体',{exact:true}).waitFor();
   const granted=await hostRaw(outRequest);
   assert.equal(granted.ok,true);
   await write([{table:'meta',id:grant,patch:{revoked:true}}]);
   const before=await readStore();
   await chooseLibrary();await selectCurrent();await overallView();
   const protectedBody=panel.getByText('P03 当前来源旧整体',{exact:true});
   await protectedBody.waitFor({state:'hidden',timeout:2000}).catch(()=>{});
   const response=await hostRaw(outRequest);
   assert.deepEqual(await readStore(),before);
   assert.equal(response.ok,false,'来源分类权限撤销而输出自身 grant 仍在时，新历史正文被返回');
   assert.equal((await record()).ok,false);
   assert.equal(await protectedBody.isVisible(),false);
   return {derivedSourcePreviewAllowed:true,sourceRevokedWhileOutputGrantActive:true,sourceAndOutputHistoryHidden:true,zeroWrites:true};
  }finally{
   await write([{table:'assets',id:current,path:[],strip:['categoryReverseMaterial']},
    {table:'meta',id:marker.key,remove:true},{table:'meta',id:grant,remove:true}]);
  }
 });

 await check('oldOutputWithoutTraceOrCost',async()=>{
  const outputKey='categoryReverse:v1:output:'+outputId,batchKey='categoryReverse:v1:batch:'+batch.batchId;
  await write([
   {table:'meta',id:outputKey,path:['value'],strip:['trace','recipe']},
   {table:'meta',id:batchKey,path:['value','batch','children',0,'attempts',0],strip:['quoted','charged','unit']},
  ]);
  const baseline=await readStore();
  const response=await hostRaw(outRequest);
  await chooseLibrary();await selectCurrent();await overallView();
   const batchOption='option[value="'+batch.batchId+'"]';
  const batchPicker=panel.locator('.category-reverse-runs select').filter({has:page.locator(batchOption)});
  await batchPicker.locator(batchOption).waitFor({state:'attached'});
  await batchPicker.selectOption(batch.batchId);
  const line=panel.locator('[data-category="overall"] [data-track="text"]');
  await line.waitFor();
  const feeText=await line.innerText();
  assert.deepEqual(await readStore(),baseline);
  report.cases.oldFeeDisplay={passed:/未知|待核对|未记录/u.test(feeText)&&!/undefined|已记\s*0\b/u.test(feeText),line:feeText};
  assert.equal(response.ok,true,'旧产物缺 trace 时读取失败：'+response.error);
  assert.equal(report.cases.oldFeeDisplay.passed,true);
  assert.equal(response.data.recipe,undefined);
  assert.equal(response.data.text,originalOut.text);
  assert.ok(Array.isArray(response.data.trace)&&response.data.trace.length===3);
  assert.ok(response.data.trace.every(segment=>segment.status==='legacy-missing'&&!segment.text));
  await panel.locator('.category-reverse-runs').getByText(/普通反推任务.*费用未记录/u).first().waitFor();
  await line.getByRole('button',{name:'查看文字结果',exact:true}).click();
  await panel.locator('.category-reverse-shown pre').waitFor();
  assert.equal(await panel.locator('.category-reverse-shown pre').textContent(),originalOut.text);
  assert.deepEqual(await readStore(),baseline);
  return {bodyPreserved:true,provenanceUnknown:true,feeUnknown:true,zeroWrites:true};
 });
 assert.deepEqual(report.external,[]);
 assert.deepEqual(report.errors,[]);
 assert.ok(Object.values(report.cases).every(test=>test.passed),'见证据中的具体反例');
}catch(error){report.failure=error.message;throw error;}
finally{
 await context.close();
 await writeFile(join(directory,'assets-browser.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(directory,'assets-browser.json'));
}
