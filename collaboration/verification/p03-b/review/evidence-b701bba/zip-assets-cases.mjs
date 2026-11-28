import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';

const tables=['assets','images','cards','templates','jobs','creations','meta'];
const runKey=(kind,id)=>'categoryReverse:v1:'+kind+':'+id;
const grantKey=id=>'category-reverse:grant:'+id;
const materialKey=id=>'category-reverse:material:'+id+':1';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const errorSummary=error=>error.message.split('\n').slice(0,7).join('\n');

export async function verify({assert,report,page,worker,openWorkbench,rpc,okay,records}){
 const mode=process.env.P03_B_MODE,zipPath=process.env.P03_B_ZIP;
 const strict=process.env.P03_B_STRICT==='1';
 const scenario=process.env.P03_B_SCENARIO??'default';
 const pending=scenario==='pending-cancel',retryFails=scenario==='retry-fails';
 assert.ok(['default','pending-cancel','retry-fails'].includes(scenario));
 assert.ok(['stock','offline','restore'].includes(mode));
 report.mode=mode;report.scenario=scenario;
 const instance=async(tab=page)=>{
  await tab.evaluate(()=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   window.p03bJournal=[];window.p03bDrop='';
   chrome.runtime.sendMessage=async (...args)=>{
    const request=args[0]?.op==='categoryReverse.request'?structuredClone(args[0].request):null;
    const reply=await original(...args);
    if(request){
     window.p03bJournal.push({request,reply});
     if(window.p03bDrop===request.op){window.p03bDrop='';throw Error('合成夹具只丢弃工作台回执，后台已完成');}
    }
    return reply;
   };
  });
 };
 const sent=(op,tab=page)=>tab.evaluate(op=>window.p03bJournal.filter(row=>row.request.op===op),op);
 const raw=(request,tab=page)=>rpc('categoryReverse.request',{request},tab);
 const host=(request,tab=page)=>okay('categoryReverse.request',{request},tab);
 const get=async(table,key)=>(await records([{table,key}]))[0];
 const count=(table,predicate)=>get(table).then(rows=>rows.filter(predicate).length);
 async function digestRows(){
  return worker.evaluate(async names=>{
   const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await request(indexedDB.open('portrait-studio-v1'));
   try{
    const tx=db.transaction(names,'readonly');
    const result=Object.fromEntries(await Promise.all(names.map(async n=>[n,await request(tx.objectStore(n).getAll())])));
    const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    result.images=await Promise.all(result.images.map(async x=>({id:x.id,blob:await hash(x.blob),thumb:await hash(x.thumb)})));
    result.meta=await Promise.all(result.meta.map(async row=>{
     if(row.value?.image instanceof Blob)row.value.image=await hash(row.value.image);
     return row;
    }));
    return {rows:result,preferences:await chrome.storage.local.get(null)};
   }finally{db.close();}
  },tables);
 }
 async function patchRows(changes){
  await worker.evaluate(async changes=>{
   const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await request(indexedDB.open('portrait-studio-v1'));
   try{
    await new Promise((resolve,reject)=>{
     const tx=db.transaction([...new Set(changes.map(c=>c.table))],'readwrite');
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     for(const {table,id,path=[],patch,blobFrom,drop=false,value} of changes){
      const store=tx.objectStore(table);
      if(drop){store.delete(id);continue;}
      if(value!==undefined){store.put(value);continue;}
      const read=store.get(id);
      read.onsuccess=()=>{
       const row=read.result;
       if(blobFrom){
        const incoming=store.get(blobFrom);
        incoming.onsuccess=()=>store.put({...incoming.result,id});
       }else{Object.assign(path.reduce((current,key)=>current[key],row),patch);store.put(row);}
      };
     }
    });
   }finally{db.close();}
  },changes);
 }
 const record=async(name,method)=>{
  try{report.cases[name]={passed:true,...await method()};}
  catch(error){report.cases[name]={passed:false,error:errorSummary(error)};}
 };
 const finish=()=>assert.ok(Object.values(report.cases).every(c=>c.passed),'详见回执中失败的具名用例');
 const jobCount=()=>count('jobs',()=>true);
 const artifact=async(outputId)=>{
  const all=await digestRows();
  const output=all.rows.meta.find(row=>row.id===runKey('output',outputId))?.value;
  const grant=all.rows.meta.find(row=>row.id===grantKey(outputId))?.value;
  assert.ok(output?.image&&grant);
  return {output,grant};
 };
 const out=(sourceAssetId,outputId,outputRevision=1)=>raw({op:'output-read',sourceAssetId,outputId,outputRevision,purpose:'view'});
 const startKey='start',retryKey='retry-one';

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
 async function importZip(bytes,policy){
  const {token}=await okay('backup.uploadBegin',{size:bytes.length});
  try{
   for(let offset=0;offset<bytes.length;offset+=32768){
    await okay('backup.uploadChunk',{token,offset,data:bytes.subarray(offset,offset+32768).toString('base64')});
   }
   const info=await okay('backup.inspect',{token});
   const imported=await okay('backup.import',{token,policy,restorePreferences:false});
   return {info,imported};
  }finally{await okay('backup.release',{token});}
 }
 function manifest(bytes){
  if(!process.env.P03_B_REPO)throw Error('需要已安装 fflate 的本地仓库路径');
  const {unzipSync,strFromU8}=createRequire(process.env.P03_B_REPO+'/package.json')('fflate');
  return JSON.parse(strFromU8(unzipSync(bytes)['manifest.json']));
 }
 if(mode==='restore'){
  const pair=JSON.parse(await readFile(zipPath+'.json','utf8'));
  assert.equal(await jobCount(),0);
  const stock=await readFile(zipPath+'-v1.zip'),legacy=await readFile(zipPath+'-v2.zip');
  assert.equal(sha(stock),pair.v1.digest);assert.equal(sha(legacy),pair.v2.digest);
  await record('legacyZipKeepAndCopyOnlyArchives',async()=>{
   assert.equal(manifest(stock).schema,1);assert.equal(manifest(legacy).schema,2);
   await importZip(stock,'keep');
   await importZip(legacy,'keep');
   const keep=await digestRows();
   const saved=keep.rows.meta.find(x=>x.id===materialKey(pair.outputId));
   assert.deepEqual(saved.value.archiveOrigin,{sourceId:pair.sourceId,assetId:pair.assetId,outputId:pair.outputId});
   assert.equal(keep.rows.images.find(x=>x.id===pair.assetId).blob,pair.imageDigest);
   assert.equal((await out(pair.sourceId,pair.outputId)).ok,false);
   assert.equal((await okay('asset.get',{id:pair.assetId,thumbnail:true}).catch(()=>null)),null);
   assert.equal(await host({op:'query-operation',operationId:pair.operationId}),null);
   assert.deepEqual(await host({op:'list',sourceAssetId:pair.sourceId}),[]);
   await importZip(legacy,'copy');
   const copy=await digestRows();
   const remap=copy.rows.meta.find(x=>x.id!==saved.id&&x.value?.archiveOrigin?.outputId===pair.outputId);
   assert.ok(remap);
   assert.notEqual(remap.value.sourceId,pair.sourceId);assert.notEqual(remap.value.assetId,pair.assetId);
   assert.notEqual(remap.value.outputId,pair.outputId);
   assert.equal(copy.rows.images.find(x=>x.id===remap.value.assetId).blob,pair.imageDigest);
   assert.deepEqual(remap.value.archiveOrigin,saved.value.archiveOrigin);
   assert.equal(copy.rows.meta.filter(x=>x.id.startsWith('categoryReverse:v1:')||x.id.startsWith('category-reverse:grant:')).length,0);
   assert.deepEqual(copy.rows.jobs,[]);
   return {originalV1:pair.v1,originalV2:pair.v2,preservedImageSha256:pair.imageDigest,
    keepSourceId:pair.sourceId,copySourceId:remap.value.sourceId,copyAssetId:remap.value.assetId,
    batches:0,restoredGrants:0,restoredOperationReceipts:0};
  });
  finish();return;
 }

 const makePixel=color=>page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=3;
  const g=canvas.getContext('2d');g.fillStyle=color;g.fillRect(0,0,3,3);
  return canvas.toDataURL('image/png');
 },color);
 const add=async(name,color,setDraft=false)=>(await okay('asset.add',{dataUrl:await makePixel(color),name,setDraft})).id;
 const source=await add('P03 B 当前合成图','#315c88',true),other=await add('P03 B 另一合成图','#b57929');
 const open=async(tab=page,reload=false)=>{
  tab.setDefaultTimeout(8000);
  if(reload)await tab.reload();
  await instance(tab);
  await tab.getByRole('button',{name:'分类反推',exact:true}).first().click();
  const panel=tab.getByRole('dialog',{name:'分类反推',exact:true});
  await panel.getByRole('button',{name:'使用当前样片',exact:true}).click();
  return panel;
 };
 const chooseOther=async(panel,tab=page,id=other)=>{
  await panel.getByRole('button',{name:'从资产库选择',exact:true}).click();
  await tab.getByRole('dialog',{name:'选择分类反推来源',exact:true}).locator('[data-source-id="'+id+'"]').click();
 };
 let panel=await open(page,true);
 const configure=async()=>{
  await panel.getByRole('checkbox',{name:'服装',exact:true}).check();
  await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
  await panel.getByRole('button',{name:'预检调用及费用',exact:true}).click();
 };
 const line=(track,state)=>panel.locator('[data-category="wardrobe"] [data-track="'+track+'"][data-status="'+state+'"]');
 const startButton=()=>panel.getByRole('button',{name:'核对离线任务',exact:true});
 const before=await digestRows();
 await configure();
 if(mode==='stock'){
  await record('stockNeverDispatches',async()=>{
   await panel.getByText('当前不可派发',{exact:true}).waitFor();
   const [{request,reply}]=await sent('preview');
   assert.ok(reply.ok);
   assert.equal(request.sourceAssetId,source);
   assert.deepEqual(request.categories,['wardrobe']);
   assert.equal(reply.data.canDispatch,false);assert.equal(reply.data.totalCost,null);assert.equal(reply.data.unit,null);
   assert.equal(await startButton().count(),0);
   assert.deepEqual(await digestRows(),before);
   return {registeredChannel:false,canDispatch:false,plannedCost:null,sourceId:source,zeroWrites:true};
  });
  finish();return;
 }
 const start=async()=>{
  await panel.getByText('离线预检通过',{exact:true}).waitFor();
  await startButton().click();
  await page.getByRole('dialog',{name:'确认运行离线任务',exact:true})
   .getByRole('button',{name:'确认运行离线任务',exact:true}).click();
  await line('image','succeeded').waitFor();await line('text',pending?'pendingCheck':'failed').waitFor();
  const events=await sent(startKey);
  const event=events.at(-1);
  assert.ok(event?.reply.ok);
  return {id:event.request.operationId,batch:event.reply.data};
 };
 const first=await start(),child=first.batch.children[0];
 assert.equal(child.categoryId,'wardrobe');
 const [image]=child.attempts.filter(a=>a.track==='image');
 let [failed]=child.attempts.filter(a=>a.track==='text');
 assert.equal(image.state,'succeeded');assert.equal(failed.state,pending?'pendingCheck':'failed');
 assert.equal(image.charged,1);assert.equal(failed.charged,pending?null:1);
 const originalImage=await artifact(image.outputId);
 assert.equal(originalImage.output.attemptId,image.attemptId);assert.equal(originalImage.output.callId,image.callId);
 assert.equal(originalImage.output.outputSetId,child.outputSetId);assert.equal(originalImage.output.sourceId,source);
 assert.equal(originalImage.output.outputRevision,1);
 assert.equal(originalImage.output.attemptSource,'offline-synthetic');
 assert.equal(originalImage.grant.sourceRevision,originalImage.output.sourceRevision);
 const firstResult=await out(source,image.outputId);
 assert.equal(firstResult.ok,true);
 assert.equal(sha(Buffer.from(firstResult.data.imageUrl.split(',')[1],'base64')),originalImage.output.image);
 if(pending){
  await record('pendingCancellationChecksOriginalAndKeepsImage',async()=>{
   const row=line('text','pendingCheck');
   const target={batchId:first.batch.batchId,childId:child.childId,attemptId:failed.attemptId};
   await row.getByText('计量待核对',{exact:false}).waitFor();
   assert.equal(await row.getByRole('button',{name:'预检重试文字',exact:true}).count(),0);
   await row.getByRole('button',{name:'取消文字',exact:true}).click();
   await row.getByText('已请求取消，等待核对原尝试。',{exact:true}).waitFor();
   const action=(await sent('cancel')).at(-1);
   assert.deepEqual(action.request,{op:'cancel',...target});
   assert.equal(action.reply.ok,true);
   const cancelled=action.reply.data.children[0].attempts.find(a=>a.attemptId===failed.attemptId);
   assert.equal(cancelled.state,'pendingCheck');assert.equal(cancelled.cancelRequested,true);assert.equal(cancelled.charged,null);
   assert.deepEqual(await artifact(image.outputId),originalImage);
   await row.getByRole('button',{name:'核对原尝试',exact:true}).click();
   await line('text','cancelled').waitFor();
   const resolved=(await sent('check')).at(-1);
   assert.deepEqual(resolved.request,{op:'check',...target});
   const exact=resolved.reply.data.children[0].attempts.find(a=>a.attemptId===failed.attemptId);
   assert.equal(exact.state,'cancelled');assert.equal(exact.charged,1);
   assert.equal(exact.callId,failed.callId);assert.equal(exact.attemptId,failed.attemptId);
   assert.equal(resolved.reply.data.children[0].attempts.length,2);
   assert.deepEqual(await artifact(image.outputId),originalImage);
   failed=exact;
   return {sameCallAndAttempt:true,cancelWasOnlyIntent:true,authoritativeLaterState:'cancelled',
    pendingCharge:null,confirmedLocalCharge:1,originalImageBytesAndGrantUnchanged:true};
  });
  if(!report.cases.pendingCancellationChecksOriginalAndKeepsImage.passed){finish();return;}
 }
 const reserved=await digestRows();
 assert.deepEqual(reserved.rows.jobs,before.rows.jobs);assert.deepEqual(reserved.rows.assets,before.rows.assets);
 assert.deepEqual(reserved.rows.templates,before.rows.templates);assert.deepEqual(reserved.rows.creations,before.rows.creations);

 await record('onlyFailedTrackAfterReloadAndLostReply',async()=>{
  panel=await open(page,true);
  await line('image','succeeded').waitFor();await line('text',pending?'cancelled':'failed').waitFor();
  assert.deepEqual(await digestRows(),reserved);
  await line('image','succeeded').getByRole('button',{name:'查看图片结果',exact:true}).click();
  await panel.locator('.category-reverse-shown img').waitFor();
  await page.waitForFunction(()=>document.querySelector('.category-reverse-shown img')?.naturalWidth>0);
  await line('text',pending?'cancelled':'failed').getByRole('button',{name:'预检重试文字',exact:true}).click();
  const review=page.getByRole('dialog',{name:'确认仅重试文字',exact:true});
  await review.waitFor();assert.match(await review.innerText(),/本次计量\s*1.*本地/u);
  await page.evaluate(()=>{window.p03bDrop='retry-one';});
  await review.getByRole('button',{name:'确认仅重试文字',exact:true}).click();
  await panel.getByRole('button',{name:/核对原操作/u}).first().waitFor();
  const request=(await sent(retryKey)).at(-1).request;
  assert.notEqual(request.operationId,first.id);
  assert.equal(request.childId,child.childId);assert.equal(request.previousAttemptId,failed.attemptId);
  assert.equal(request.callId,failed.callId);assert.match(request.previewDigest,/^[a-f0-9]{64}$/u);
  if(strict||request.batchId!==undefined)assert.equal(request.batchId,first.batch.batchId);
  if(strict||request.track!==undefined)assert.equal(request.track,'text');
  const afterStart=await digestRows();
  assert.deepEqual(await host({op:'query-operation',operationId:request.operationId}),{operationId:request.operationId,batchId:first.batch.batchId});
  assert.deepEqual(await host({op:'query-operation',operationId:first.id,sourceAssetId:source}),{operationId:first.id,batchId:first.batch.batchId});
  if(strict)assert.equal(await host({op:'query-operation',operationId:request.operationId,sourceAssetId:other}),null);
  assert.deepEqual(await digestRows(),afterStart);
  panel=await open(page,true);
  await panel.getByRole('button',{name:/核对原操作/u}).first().click();
  await line('text',retryFails?'failed':'succeeded').waitFor();
  const [batch]=await host({op:'list',sourceAssetId:source});
  assert.equal(batch.batchId,first.batch.batchId);
  const attempts=batch.children[0].attempts;
  assert.equal(attempts.length,3);
  const [added]=attempts.filter(a=>a.track==='text'&&a.attemptId!==failed.attemptId);
  assert.equal(added.state,retryFails?'failed':'succeeded');assert.notEqual(added.callId,failed.callId);assert.notEqual(added.attemptId,failed.attemptId);
  assert.deepEqual(attempts.filter(a=>a.track==='image'),[image]);assert.ok(attempts.some(a=>JSON.stringify(a)===JSON.stringify(failed)));
  assert.deepEqual(await artifact(image.outputId),originalImage);
  if(retryFails)assert.equal(added.outputId,undefined);
  else assert.ok(added.outputId);
  assert.equal(attempts.reduce((sum,a)=>sum+a.charged,0),3);
  assert.equal(attempts.every(a=>a.unit===image.unit),true);assert.match(image.unit,/本地/u);
  assert.equal((await sent(retryKey)).length,0);
  assert.deepEqual(await digestRows(),afterStart);
  return {sourceId:source,batchId:batch.batchId,childId:child.childId,outputSetId:child.outputSetId,
   image:{id:image.outputId,attemptId:image.attemptId,callId:image.callId,sha256:originalImage.output.image,revision:1,charged:image.charged},
   previousText:{attemptId:failed.attemptId,callId:failed.callId,state:failed.state,charged:failed.charged},
   retried:{attemptId:added.attemptId,callId:added.callId,state:added.state,outputId:added.outputId??null,charged:added.charged},
   binding:{batchIdOnWire:request.batchId??null,trackOnWire:request.track??null,operationId:request.operationId,previewDigest:request.previewDigest},
   priorBytesIdentityGrantAndChargeUnchanged:true,usedOriginalReceiptWithoutNewDispatch:true,unit:image.unit,total:3};
 });

 await record('imageReadRespectsOwnGrantAndSource',async()=>{
  assert.equal((await out(other,image.outputId)).ok,false);
  assert.equal((await out(source,image.outputId,2)).ok,false);
  const initial=await digestRows();
  for(const patch of [{revoked:true},{revoked:false,expiresAt:1},{expiresAt:undefined,scopes:['archiveExport']}]){
   await patchRows([{table:'meta',id:grantKey(image.outputId),path:['value'],patch}]);
   const baseline=await digestRows();
   const reply=await out(source,image.outputId);
   assert.equal(reply.ok,false);assert.equal(reply.data,undefined);
   assert.deepEqual(await digestRows(),baseline);
  }
  await patchRows([{table:'meta',value:{id:grantKey(image.outputId),value:originalImage.grant}}]);
  assert.deepEqual(await digestRows(),initial);
  assert.deepEqual(await artifact(image.outputId),originalImage);
  return {wrongSourceDenied:true,wrongRevisionDenied:true,revokedExpiredAndArchiveOnlyDenied:true,restoredExactImageAndGrant:true};
 });

 if(scenario!=='default'){
  report.final={ordinaryJobs:await jobCount(),creations:await count('creations',()=>true)};
  assert.deepEqual(report.final,{ordinaryJobs:0,creations:0});
  finish();return;
 }

 if(zipPath)await record('legacyZipExportArchiveWithoutRun',async()=>{
  const v1=await exportZip();assert.equal(manifest(v1).schema,1);
  const assetId='p03-b-legacy-classified-image';
  const sourceMeta=await get('assets',source);
  const material={outputId:image.outputId,outputRevision:1,outputSetId:child.outputSetId,track:'image',categoryId:'wardrobe',
   sourceId:source,sourceRevision:originalImage.output.sourceRevision,callId:image.callId,attemptId:image.attemptId,
   digest:originalImage.output.image,assetId,listed:true,revision:1,grantRevision:originalImage.grant.grantRevision};
  await patchRows([
   {table:'assets',value:{...sourceMeta,id:assetId,name:'既有旧归档夹具',kind:'result',width:2,height:2,
    size:Buffer.from(firstResult.data.imageUrl.split(',')[1],'base64').length,
    categoryReverseMaterial:{key:materialKey(image.outputId),referenceOnly:false}}},
   {table:'meta',value:{id:materialKey(image.outputId),value:material}},
  ]);
  await worker.evaluate(async ({outputKey,assetId})=>{
   const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await req(indexedDB.open('portrait-studio-v1'));
   try{
    const loaded=await req(db.transaction('meta').objectStore('meta').get(outputKey));
    const tx=db.transaction('images','readwrite');
    await new Promise((resolve,reject)=>{
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     tx.objectStore('images').put({id:assetId,blob:loaded.value.image,thumb:loaded.value.image});
    });
   }finally{db.close();}
  },{outputKey:runKey('output',image.outputId),assetId});
  const preExport=await digestRows();
  const v2=await exportZip(),m=manifest(v2);
  assert.equal(m.schema,2);assert.equal(m.categoryMaterials.materials.length,1);
  assert.equal(m.categoryMaterials.materials[0].assetId,assetId);
  assert.equal(m.categoryMaterials.materials[0].attemptId,image.attemptId);
  assert.equal(m.categoryMaterials.materials[0].callId,image.callId);
  assert.equal(m.images.find(x=>x.id===assetId).hash,originalImage.output.image);
  assert.ok(!JSON.stringify(m).includes(first.id));
  assert.ok(!Object.keys(m).some(key=>/batch|operations|grant/i.test(key)));
  assert.deepEqual(await digestRows(),preExport);
  const pair={assetId,sourceId:source,outputId:image.outputId,operationId:first.id,imageDigest:originalImage.output.image,
   v1:{schema:1,digest:sha(v1)},v2:{schema:2,digest:sha(v2)}};
  await writeFile(zipPath+'-v1.zip',v1);await writeFile(zipPath+'-v2.zip',v2);
  await writeFile(zipPath+'.json',JSON.stringify(pair,null,2)+'\n');
  return {v1:pair.v1,v2:pair.v2,sourceAndBytesMatched:true,existingArchiveFixture:true,exportZeroWrites:true};
 });

 // Independent failed batch so hostile confirmation checks cannot interfere with the preserved success check.
 panel=await open(page,true);
 await configure();
 // Select the new batch after confirming even if an older completed batch is already in the panel.
 await panel.getByText('离线预检通过',{exact:true}).waitFor();
 await startButton().click();
 await page.getByRole('dialog',{name:'确认运行离线任务',exact:true})
  .getByRole('button',{name:'确认运行离线任务',exact:true}).click();
 await page.waitForFunction(()=>window.p03bJournal.some(x=>x.request.op==='start'&&x.reply.ok));
 const second=(await sent(startKey)).at(-1).reply.data;
 const rejected=second.children[0].attempts.find(a=>a.track==='text');
 assert.equal(rejected.state,'failed');
 const p=second.children[0];
 const batchOption='option[value="'+second.batchId+'"]';
 await panel.locator('.category-reverse-runs select').filter({has:page.locator(batchOption)}).selectOption(second.batchId);
 const captureV=async()=>{
  await line('text','failed').getByRole('button',{name:'预检重试文字',exact:true}).click();
  const review=page.getByRole('dialog',{name:'确认仅重试文字',exact:true});
  await review.waitFor();
  return {review,event:(await sent('preview-retry-one')).at(-1)};
 };
 const originalTarget={batchId:second.batchId,childId:p.childId,callId:rejected.callId,previousAttemptId:rejected.attemptId,track:'text'};
 const retryRequest=(event,changes={})=>{
  const {op,...coordinate}=event.request;
  return {op:retryKey,...originalTarget,...coordinate,previewDigest:event.reply.data.previewDigest,
   operationId:randomUUID(),...changes};
 };

 await record('changedSourceBytesRefusesRetryBeforeWrites',async()=>{
  const {review,event}=await captureV();
  const request=retryRequest(event);
  await worker.evaluate(async ({source,other})=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });
   try{
    await new Promise((resolve,reject)=>{
     const tx=db.transaction('images','readwrite'),store=tx.objectStore('images');
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     const r=store.get(source);
     r.onsuccess=()=>{store.put({...r.result,id:'p03-b-source-snapshot'});const copy=store.get(other);
      copy.onsuccess=()=>store.put({...copy.result,id:source});};
    });
   }finally{db.close();}
  },{source,other});
  try{
   const baseline=await digestRows();
   const reply=await raw(request);
   assert.equal(reply.ok,false);
   assert.equal(await host({op:'query-operation',operationId:request.operationId}),null);
   assert.deepEqual(await digestRows(),baseline);
   return {differentSourceBytesUnderSameIdRefused:true,operationReceiptAbsent:true,zeroWrites:true};
  }finally{
   await patchRows([{table:'images',id:source,blobFrom:'p03-b-source-snapshot'}]);
   await patchRows([{table:'images',id:'p03-b-source-snapshot',drop:true}]);
   await review.getByRole('button',{name:'关闭',exact:true}).click().catch(()=>page.keyboard.press('Escape'));
  }
 });

 await record('wrongTrackOrBatchRefused',async()=>{
  const {review,event}=await captureV();
  const before=await digestRows();
  const wrongBatch=await raw(retryRequest(event,{batchId:first.batch.batchId}));
  const wrongTrack=await raw(retryRequest(event,{track:'image'}));
  assert.equal(wrongBatch.ok,false,'后台接受了其他批次编号');
  assert.equal(wrongTrack.ok,false,'后台接受了与原文字轨不符的编号');
  assert.deepEqual(await digestRows(),before);
  await review.getByRole('button',{name:'关闭',exact:true}).click().catch(()=>page.keyboard.press('Escape'));
  return {batchRefused:true,trackRefused:true,zeroWrites:true};
 });
 // The wrong-coordinate negative can succeed on the known baseline. Create a fresh failed batch to test switch isolation separately.
 panel=await open(page,true);await configure();
 await panel.getByText('离线预检通过',{exact:true}).waitFor();
 await startButton().click();
 await page.getByRole('dialog',{name:'确认运行离线任务',exact:true}).getByRole('button',{name:'确认运行离线任务',exact:true}).click();
 await page.waitForFunction(()=>window.p03bJournal.some(x=>x.request.op==='start'&&x.reply.ok));
 const fresh=(await sent(startKey)).at(-1).reply.data;
 const freshChild=fresh.children[0],freshFailed=freshChild.attempts.find(a=>a.track==='text');
 const freshOption='option[value="'+fresh.batchId+'"]';
 await panel.locator('.category-reverse-runs select').filter({has:page.locator(freshOption)}).selectOption(fresh.batchId);
 await record('switchedSourceDisarmsOldRetry',async()=>{
  const {review,event}=await captureV();
  // Close only the review and change source through the normal picker.
  await review.getByRole('button',{name:'关闭',exact:true}).click().catch(()=>page.keyboard.press('Escape'));
  await chooseOther(panel);
  if(strict&&event.request.intentId)await page.waitForFunction(id=>window.p03bJournal.some(x=>
    x.request.op==='invalidate-retry-preview'&&x.request.intentId===id&&x.reply.ok),event.request.intentId);
  const before=await digestRows();
  const request=retryRequest(event,{batchId:fresh.batchId,childId:freshChild.childId,callId:freshFailed.callId,
   previousAttemptId:freshFailed.attemptId,track:'text'});
  const reply=await raw(request);
  assert.equal(reply.ok,false,'换源后原文字重试预检仍能开新尝试');
  assert.equal(await host({op:'query-operation',operationId:request.operationId}),null);
  assert.deepEqual(await digestRows(),before);
  return {switchInvalidatesApproval:true,zeroWrites:true};
 });
 await record('sourceSendRevokedSeparatelyFromExistingImageView',async()=>{
  const classified=await add('P03 B 只撤发送的合成源','#5956ba');
  const sourceMeta=await get('assets',classified),parent=await get('assets',other);
  const grantId='p03-b-source-send';
  const marker={key:materialKey(grantId),referenceOnly:false};
  const coordinates={outputId:grantId,outputRevision:1,sourceId:other,sourceRevision:parent.createdAt,grantRevision:1};
  await patchRows([
   {table:'assets',value:{...sourceMeta,categoryReverseMaterial:marker}},
   {table:'meta',value:{id:marker.key,value:{...coordinates,assetId:classified,track:'image',listed:true}}},
   {table:'meta',value:{id:grantKey(grantId),value:{...coordinates,scopes:['localPreview','modelSend']}}},
  ]);
  panel=await open(page,true);
  await chooseOther(panel,page,classified);
  await configure();
  const bound=await start();
  const [c]=bound.batch.children;
  const original=c.attempts.find(a=>a.track==='image');
  const unsuccessful=c.attempts.find(a=>a.track==='text');
  const firstArtifact=await artifact(original.outputId);
  const {event}=await captureV();
  const requested=retryRequest(event,{batchId:bound.batch.batchId,childId:c.childId,callId:unsuccessful.callId,
   previousAttemptId:unsuccessful.attemptId,track:'text'});
  await patchRows([{table:'meta',id:grantKey(grantId),path:['value'],patch:{scopes:['localPreview'],grantRevision:2}}]);
  const baseline=await digestRows();
  const ret=await raw(requested);
  assert.equal(ret.ok,false);
  assert.equal(await host({op:'query-operation',sourceAssetId:classified,operationId:requested.operationId}),null);
  assert.deepEqual(await artifact(original.outputId),firstArtifact);
  assert.equal((await out(classified,original.outputId)).ok,true);
  assert.deepEqual(await digestRows(),baseline);
  return {preflightGranted:true,modelSendWithdrawn:true,localPreviewRetained:true,originalImageBytesGrantAndAttemptUnchanged:true,
   retryRefused:true,receiptAbsent:true,zeroWrites:true};
 });

 if(strict)await record('legacyUsageStaysMissingWithoutChangingConfirmedImage',async()=>{
  const record=await get('meta',runKey('batch',first.batch.batchId));
  const oldId='p03-b-usage-legacy';
  await patchRows([{table:'meta',value:{id:runKey('batch',oldId),value:{
   frozen:record.value.frozen,batch:{batchId:oldId,sourceAssetId:source,createdAt:1,
    children:[{categoryId:'wardrobe',childId:'p03-b-usage-child',outputSetId:'p03-b-usage-set',
     attempts:[{track:'text',state:'failed',callId:'p03-b-usage-call',attemptId:'p03-b-usage-attempt',quoted:1,unit:image.unit}]}]}
  }}}]);
  const baseline=await digestRows();
  panel=await open(page,true);
  const option='option[value="'+oldId+'"]';
  await panel.locator('.category-reverse-runs select').filter({has:page.locator(option)}).selectOption(oldId);
  const missing=await line('text','failed').innerText();
  assert.match(missing,/用量未记录/u);assert.doesNotMatch(missing,/已记|undefined|退款/u);
  const original='option[value="'+first.batch.batchId+'"]';
  await panel.locator('.category-reverse-runs select').filter({has:page.locator(original)}).selectOption(first.batch.batchId);
  assert.match(await line('image','succeeded').innerText(),/已记\s*1\s*本地合成单位/u);
  assert.deepEqual(await artifact(image.outputId),originalImage);
  assert.deepEqual(await digestRows(),baseline);
  return {missingRemainsMissing:true,confirmedOriginalCharge:1,unit:image.unit,zeroWrites:true};
 });

 report.final={ordinaryJobs:await jobCount(),creations:await count('creations',()=>true)};
 assert.deepEqual(report.final,{ordinaryJobs:0,creations:0});
 finish();
}
