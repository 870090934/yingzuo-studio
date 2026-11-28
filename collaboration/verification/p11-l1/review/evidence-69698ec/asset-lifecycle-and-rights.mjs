import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8,unzipSync} from 'fflate';

const [source,target,revision,...flags]=process.argv.slice(2);
assert.match(revision,/^[0-9a-f]{40}$/);
const lab=path.resolve(target);
assert.match(lab,/^D:[\\/]YingzuoStudio[\\/]verification[\\/]p11-l1-assets-/i);
await mkdir(lab,{recursive:true});
const run=await mkdtemp(path.join(lab,'asset-'));
const ext=path.join(run,'extension');
await cp(path.join(source,'dist','extension'),ext,{recursive:true});
const manifestPath=path.join(ext,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
await writeFile(manifestPath,JSON.stringify(manifest));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const extensionId=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,d=>'abcdefghijklmnop'[parseInt(d,16)]);
const origin='chrome-extension://'+extensionId;
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context=await chromium.launchPersistentContext(path.join(run,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,viewport:{width:1440,height:900},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+ext,'--load-extension='+ext],
});
const report={revision,chromium:context.browser()?.version(),extensionId,worker:hash(await readFile(path.join(ext,'background.js'))),
 ui:hash(await readFile(path.join(ext,'ui.js'))),network:[],errors:[],checks:[]};
await context.route(/^https?:/i,route=>{report.network.push({method:route.request().method(),url:route.request().url()});return route.abort();});
const page=await context.newPage();page.setDefaultTimeout(6500);
page.on('pageerror',error=>report.errors.push(error.message));
const send=(op,fields={},from=page)=>from.evaluate(message=>chrome.runtime.sendMessage(message),{portraitStudio:1,op,...fields});
async function ok(op,fields={},from=page){
 const result=await send(op,fields,from);assert.equal(result.ok,true,op+' '+result.error);return result.data;
}
async function eventually(fn){
 for(let i=0;i<45;i++){const found=await fn();if(found)return found;await new Promise(resolve=>setTimeout(resolve,100));}
 throw Error('等待资产状态超时');
}
const state=()=>ok('state');
const tile=id=>page.locator('[data-asset-id="'+id+'"]');
const nav=name=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true});
const facet=name=>page.getByRole('navigation',{name:'资产分类'}).getByRole('button',{name,exact:true});
const detail=()=>page.getByRole('complementary',{name:'资产详情'});
const assetIds=()=>page.locator('.asset-grid [data-asset-id]').evaluateAll(rows=>rows.map(row=>row.dataset.assetId));
async function openAsset(id){await tile(id).locator('.image-button').click();await detail().locator('.asset-detail').waitFor();}
async function back(){await detail().getByRole('button',{name:'返回资产库'}).click();}
const pngBytes=dataUrl=>Buffer.from(dataUrl.split(',')[1],'base64');
async function idb(action,args={}){
 return page.evaluate(async({action,args})=>{
  const open=indexedDB.open('portrait-studio-v1');
  const request=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const db=await request(open);
  const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const png=async color=>{
   const canvas=document.createElement('canvas');
   canvas.width=16;canvas.height=16;
   const g=canvas.getContext('2d');g.fillStyle=color;g.fillRect(0,0,16,16);
   return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  };
  try{
   if(action==='put'){
    const tx=db.transaction(args.table,'readwrite'),end=done(tx);
    tx.objectStore(args.table).put(args.row);await end;return;
   }
   if(action==='read'){
    const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
    const matrix=await Promise.all(names.map(name=>request(tx.objectStore(name).getAll())));
    for(const image of matrix[names.indexOf('images')]){
     image.blob=await digest(await image.blob.arrayBuffer());
     image.thumb=await digest(await image.thumb.arrayBuffer());
    }
    return Object.fromEntries(names.map((name,index)=>[name,matrix[index]]));
   }
   if(action==='seed'){
    const blob=await png('#3968cb'),thumb=await png('#11c85e'),classifiedThumb=await png('#b24493');
    const names=['assets','images','cards','jobs','creations','meta'];
    const tx=db.transaction(names,'readwrite'),end=done(tx);
    const put=(table,row)=>tx.objectStore(table).put(row);
    let number=0;
    const add=(id,name,patch={})=>{
     put('assets',{id,name,kind:'source',mime:'image/png',size:blob.size,width:16,height:16,createdAt:100+(++number),
      favorite:false,tags:[],collection:'',...patch});
     put('images',{id,blob,thumb});
    };
    const snap={mode:'prompt',ratio:'1:1',batch:'variants',count:1,prompt:'合成静物',variables:{},preserve:[]};
    const source='current-sample';
    add(source,'当前合成底图');
    add('asset-web','合成重复样片',{sourceUrl:'https://assets.invalid/fixture.png',pageUrl:'https://assets.invalid/source',collection:'样片集合'});
    add('asset-local','合成重复样片',{collection:'样片集合'});
    add('asset-recycled','合成重复样片',{deletedAt:8,collection:'样片集合'});
    add('card-one-source','合成角色一原照');
    add('card-two-source','合成角色二原照');
    add('card-version','旧三视图',{kind:'portrait',deletedAt:8});
    for(const n of ['one','two']){
     const cardId='card-'+n,cardSource=cardId+'-source';
     put('cards',{id:cardId,name:'合成同名角色',tags:[],description:'',sourceIds:[cardSource],mainSourceId:cardSource,createdAt:1,updatedAt:1,
      versions:n==='one'?[{id:'v-held',assetId:'card-version',createdAt:2,confirmed:true}]:[]});
     const assetId='work-'+n,creationId='creation-'+n,jobId='job-'+n;
     const identity={cardId,name:'合成同名角色',referenceIds:[cardSource],sourceAssetId:cardSource,description:''};
     const snapshot={...snap,identity,sourceId:source,inputs:{source:true,recipe:false,identity:true,decompose:false,white:false}};
     add(assetId,'合成作品同名',{kind:'result',creationId,collection:'成片集合'});
     put('creations',{id:creationId,assetId,jobId,snapshot,createdAt:1,prompt:snap.prompt,
      actualReferenceIds:[source,cardSource],...(n==='two'?{parentId:'creation-one'}:{})});
     put('jobs',{id:jobId,groupId:'test',kind:'generate',status:'done',stage:'done',index:0,createdAt:1,updatedAt:1,resultIds:[assetId],
      nativeId:'existing-'+n,snapshot});
    }
    // A bad legacy back link does not confer an archive identity or an active job.
    add('false-link','失配历史',{kind:'result',creationId:'creation-one'});
    for(const [kind,label] of [['white','白模'],['decompose','拆解'],['sketch','线稿']]){
     const assetId='ref-'+kind,jobId='prep-'+kind;
     add(assetId,'合成'+label,{kind:'result'});
     add(assetId+'-stale','失败'+label,{kind:'result'});
     const snapshot={...snap,mode:'reference',sourceId:source,preparation:{kind,instruction:label,version:1,referencePolicy:'source-only'}};
     put('jobs',{id:jobId,groupId:'prep',kind,status:'done',stage:'done',index:0,createdAt:1,updatedAt:1,resultIds:[assetId],snapshot});
     put('jobs',{id:jobId+'-failed',groupId:'prep',kind,status:'failed',stage:'failed',index:1,createdAt:1,updatedAt:1,resultIds:[assetId+'-stale'],snapshot});
    }
    add('classified-source','合成分类来源');
    const key='category-reverse:material:clip-output:1';
    add('classified-art','合成授权缩略图',{kind:'result',categoryReverseMaterial:{key,referenceOnly:false}});
    put('images',{id:'classified-art',blob,thumb:classifiedThumb});
    put('meta',{id:key,value:{assetId:'classified-art',outputId:'clip-output',outputRevision:1,outputSetId:'clip-set',track:'image',
     categoryId:'white',sourceId:'classified-source',sourceRevision:100+number-1,grantRevision:1,digest:'a'.repeat(64),listed:true,
     revision:1,callId:'clip-call',attemptId:'clip-attempt'}});
    put('meta',{id:'category-reverse:grant:clip-output',value:{outputId:'clip-output',outputRevision:1,sourceId:'classified-source',
     sourceRevision:100+number-1,grantRevision:1,scopes:['localPreview']}});
    const retired=id=>add(id,'混合回收 '+id,{deletedAt:8});
    for(const id of ['orphan','pending-category','active-snapshot','old-archived-ref','formal-receipt','current-draft'])retired(id);
    put('meta',{id:'categoryReverse:v1:batch:held',value:{batch:{sourceAssetId:'pending-category',children:[{attempts:[{state:'pendingCheck'}]}]}}});
    put('meta',{id:'seriesFinal:v1:receipt:synthetic:old',value:{receipt:{previousSelection:{assetId:'formal-receipt'}}}});
    put('jobs',{id:'held-job',groupId:'held',kind:'generate',status:'interrupted',stage:'等待核对',index:0,createdAt:1,updatedAt:1,resultIds:[],
     nativeId:'held-original-attempt',snapshot:{...snap,sourceId:'active-snapshot'}});
    put('creations',{id:'archived-footnote',assetId:'work-one',jobId:'job-one',createdAt:1,prompt:snap.prompt,snapshot:snap,
     actualReferenceIds:['old-archived-ref']});
    for(let n=0;n<42;n++)add('grid-'+n,'合成展示 '+n);
    await end;
   }
  }finally{db.close();}
 },{action,args});
}
async function verify(label,fn){const result=await fn();report.checks.push({label,...result});}
const sameJobs=async before=>assert.deepEqual((await idb('read')).jobs,before);

try{
 await page.goto(origin+'/index.html?standalone=1');
 await state();await idb('seed');await page.reload();
 await nav('我的资产').click();await page.getByRole('textbox',{name:'搜索资产'}).waitFor();
 await verify('AR-P11-01',async()=>{
  const search=page.getByRole('textbox',{name:'搜索资产'});
  await search.fill('合成重复样片');assert.deepEqual((await assetIds()).sort(),['asset-local','asset-web']);
  await page.getByRole('combobox',{name:'图片来源'}).selectOption('web');
  assert.deepEqual(await assetIds(),['asset-web']);
  await page.getByRole('combobox',{name:'集合筛选'}).selectOption('成片集合');
  assert.deepEqual(await assetIds(),[]);
  await facet('作品').click();
  assert.deepEqual((await assetIds()).sort(),['work-one','work-two']);
  await page.getByRole('combobox',{name:'人物筛选'}).selectOption('card-two');
  assert.deepEqual(await assetIds(),['work-two']);
  await facet('参考').click();
  await page.getByRole('combobox',{name:'图片类型'}).selectOption('white');
  assert.deepEqual(await assetIds(),['ref-white']);
  return {duplicateSourceIds:['asset-local','asset-web'],duplicateWorkIdentityChosen:'card-two',legacyWrongLinkExcluded:true,deletedAndFailedExcluded:true};
 });
 await verify('AR-P11-03',async()=>{
  const before=(await idb('read')).jobs;
  await facet('作品').click();await openAsset('work-two');
  await detail().getByRole('heading',{name:/作品归档参考图.*2/}).waitFor();
  assert(await detail().getByText('这里显示作品归档选图。旧记录的逐张送达状态待核实。').isVisible());
  await detail().getByRole('button',{name:/查看父作品/}).click();
  await detail().getByRole('heading',{name:'创作记录'}).waitFor();await back();
  await facet('全部资料').click();
  await page.getByRole('combobox',{name:'图片来源'}).selectOption('all');
  await page.getByRole('combobox',{name:'集合筛选'}).selectOption('all');
  await page.getByRole('textbox',{name:'搜索资产'}).fill('失配历史');await openAsset('false-link');
  assert.equal(await detail().getByRole('heading',{name:'创作记录'}).count(),0);
  assert.equal(await detail().getByRole('button',{name:'继续创作'}).count(),0);
  await back();await sameJobs(before);
  return {parent:'work-one',wrongLinkIsOrdinaryDetail:true,archivedDeliveryLabel:'旧记录的逐张送达状态待核实',jobDelta:0};
 });
 await verify('AR-P11-04',async()=>{
  const before=(await idb('read')).jobs;
  await nav('工作台').click();
  const current=(await state()).draft;
  const saved=await ok('draft.save',{...current,sourceId:'current-sample',expectedDraft:current});
  assert.equal(saved.saved,true);
  await page.reload();await nav('我的资产').click();
  await facet('参考').click();
  await page.getByRole('combobox',{name:'图片类型'}).selectOption('all');
  for(const [kind,label] of [['white','白模'],['decompose','拆解'],['sketch','线稿']]){
   await openAsset('ref-'+kind);
   await detail().getByRole('button',{name:'用作'+label+'参考',exact:true}).click();
   const adopted=await eventually(async()=>{const d=(await state()).draft;return d.inputs?.[kind+'Id']==='ref-'+kind&&d;});
   assert.equal(adopted.sourceId,'current-sample');
   assert.equal(adopted.inputs[kind],true);
   if(await detail().isVisible())await back();
   else await nav('我的资产').click();
  }
  const {draft}=await state();assert.equal(draft.inputs.sketchId,'ref-sketch');
  const cleared={...draft.inputs,white:false,decompose:false,sketch:false,whiteId:undefined,decomposeId:undefined,sketchId:undefined};
  assert.equal((await ok('draft.save',{...draft,inputs:cleared,expectedDraft:draft})).saved,true);
  await page.reload();await nav('工作台').waitFor();
  for(const [kind,label] of [['white','白模'],['decompose','拆解'],['sketch','线稿']]){
   await page.getByRole('button',{name:'添加'+label+'参考',exact:true}).click();
   const picker=page.getByRole('region',{name:'添加'+label+'参考窗口'});
   assert.equal(await picker.getByRole('button',{name:new RegExp('失败'+label)}).count(),0);
   await picker.getByRole('button',{name:'选作'+label+'参考：合成'+label,exact:true}).click();
   const picked=await eventually(async()=>{const d=(await state()).draft;return d.inputs?.[kind+'Id']==='ref-'+kind&&d;});
   assert.equal(picked.sourceId,'current-sample');
   assert.equal(picked.inputs[kind],false);
  }
  await sameJobs(before);
  return {source:draft.sourceId,ids:['decompose','white','sketch'].map(key=>draft.inputs[key+'Id']),historyPickerDoesNotSetSend:true,jobDelta:0};
 });
 await verify('AR-P11-06 ordinary lifecycle and negative permissions',async()=>{
  const rows=await idb('read');
  await nav('我的资产').click();await facet('全部资料').click();
  const search=page.getByRole('textbox',{name:'搜索资产'});await search.fill('asset-local');
  await openAsset('asset-local');
  await detail().getByRole('button',{name:'编辑',exact:true}).click();
  await detail().getByPlaceholder('例如：秋日写真').fill('合成新集合');
  await detail().getByPlaceholder('用逗号分隔').fill('甲，乙');
  await detail().getByRole('button',{name:'保存资料'}).click();
  await eventually(async()=>(await state()).assets.find(a=>a.id==='asset-local')?.collection==='合成新集合');
  await detail().getByTitle('收藏',{exact:true}).click();
  await eventually(async()=>(await state()).assets.find(a=>a.id==='asset-local')?.favorite);
  await back();await tile('asset-local').getByRole('checkbox').check();
  await page.getByRole('button',{name:'移入回收站',exact:true}).click();
  await eventually(async()=>(await state()).assets.find(a=>a.id==='asset-local')?.deletedAt);
  await facet('回收站').click();await openAsset('asset-local');
  await detail().getByRole('button',{name:'恢复',exact:true}).click();
  const restored=await eventually(async()=>{const item=(await state()).assets.find(a=>a.id==='asset-local');return item&&!item.deletedAt&&item;});
  const after=await idb('read');
  assert.equal(restored.id,'asset-local');assert.deepEqual(restored.tags,['甲','乙']);assert.equal(restored.favorite,true);
  assert.deepEqual(after.images.find(x=>x.id===restored.id),rows.images.find(x=>x.id===restored.id));
  const ordinary=await ok('asset.download',{id:restored.id});
  assert.equal(hash(pngBytes(ordinary.url)),rows.images.find(x=>x.id===restored.id).blob);
  const classified=await ok('asset.get',{id:'classified-art'});
  assert.equal(hash(pngBytes(classified.url)),rows.images.find(x=>x.id==='classified-art').thumb);
  for(const op of ['asset.download','asset.colorSource']){
   const denied=await send(op,{id:'classified-art'});assert.equal(denied.ok,false);assert.match(denied.error,/授权/);
  }
  // Browser asset.update can recycle/restore a source; arbitrary source mutation is not an asset edit.
  await ok('asset.update',{ids:['asset-local'],patch:{sourceUrl:'https://assets.invalid/rebound.png',pageUrl:'https://assets.invalid/other'}});
  const independent=(await state()).assets.find(a=>a.id==='asset-local');
  assert.equal(independent.sourceUrl,undefined);assert.equal(independent.pageUrl,undefined);
  await ok('asset.update',{ids:['classified-source'],patch:{deletedAt:1}});
  assert.equal((await send('asset.get',{id:'classified-art'})).ok,false);
  await ok('asset.update',{ids:['classified-source'],patch:{deletedAt:null}});
  assert.equal(hash(pngBytes((await ok('asset.get',{id:'classified-art'})).url)),rows.images.find(x=>x.id==='classified-art').thumb);
  const grant=rows.meta.find(row=>row.id==='category-reverse:grant:clip-output');
  assert(grant);
  const worker=context.serviceWorkers().find(w=>w.url().endsWith('/background.js'));
  assert(worker);
  await worker.evaluate(async expectedThumb=>{
   const read=Blob.prototype.arrayBuffer;
   let release;
   const settled=new Promise(resolve=>{release=resolve;});
   globalThis.classifiedReadGate={holding:false,release:()=>{Blob.prototype.arrayBuffer=read;release();}};
   Blob.prototype.arrayBuffer=async function(){
    const bytes=await read.call(this);
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(sha===expectedThumb){
     if(globalThis.classifiedReadGate)globalThis.classifiedReadGate.holding=true;
     await settled;
    }
    return bytes;
   };
  },rows.images.find(x=>x.id==='classified-art').thumb);
  const preview=send('asset.get',{id:'classified-art'});
  await eventually(()=>worker.evaluate(()=>!!globalThis.classifiedReadGate?.holding));
  // Revoke the synthetic grant while matching reads are in flight, including any UI refresh.
  await idb('put',{table:'meta',row:{...grant,value:{...grant.value,revoked:true}}});
  await worker.evaluate(()=>{globalThis.classifiedReadGate.release();delete globalThis.classifiedReadGate;});
  const refused=await preview;
  assert.equal(refused.ok,false);assert.equal(refused.data,undefined);assert.match(refused.error,/不可读取/);
  await idb('put',{table:'meta',row:grant});
  await sameJobs(rows.jobs);
  return {id:restored.id,collection:restored.collection,tags:restored.tags,originalAndThumbRolesVerified:true,
   noSourceRewriteThroughAssetUpdate:true,sourceRecycleHidesAndExactSourceRestoreReenablesThumbnail:true,
   inFlightApprovalRevoked:{request:'asset.get',reply:refused},jobDelta:0};
 });
 await verify('AR-P11-07 protected independent relations',async()=>{
  await ok('asset.update',{ids:['current-draft'],patch:{deletedAt:null}});
  const {draft}=await state();
  assert.equal((await ok('draft.save',{...draft,sourceId:'current-draft',expectedDraft:draft})).saved,true);
  await ok('asset.update',{ids:['current-draft'],patch:{deletedAt:8}});
  const before=await idb('read');
  const ids=['card-version','pending-category','active-snapshot','old-archived-ref','formal-receipt','current-draft'];
  const perId=[];
  for(const id of ids){
   const reply=await send('asset.purge',{id});assert.equal(reply.ok,false,id);assert.match(reply.error,/引用/);
   assert.deepEqual(await idb('read'),before);
   perId.push({request:{op:'asset.purge',id},reply,unchangedTables:Object.keys(before),retainedImageSha256:before.images.find(x=>x.id===id).blob});
  }
  assert.equal(await ok('asset.purge',{id:'orphan'}),true);
  const after=await idb('read');
  for(const table of Object.keys(before))assert.deepEqual(after[table],['assets','images'].includes(table)?before[table].filter(item=>item.id!=='orphan'):before[table]);
  assert.equal(after.jobs.find(job=>job.id==='held-job').nativeId,'held-original-attempt');
  const next=(await state()).draft;
  assert.equal((await ok('draft.save',{...next,sourceId:'asset-web',expectedDraft:next})).saved,true);
  const clearOld=await send('asset.purge',{id:'current-draft'});
  assert.equal(clearOld.ok,true);
  const switched=(await state()).draft;
  assert.equal(switched.sourceId,'asset-web');
  for(const kind of ['white','decompose','sketch'])assert.equal(switched.inputs?.[kind+'Id'],undefined);
  const switchedRows=await idb('read');
  assert.deepEqual(switchedRows.assets,after.assets.filter(row=>row.id!=='current-draft'));
  assert.deepEqual(switchedRows.images,after.images.filter(row=>row.id!=='current-draft'));
  assert.deepEqual(switchedRows.jobs,after.jobs);
  assert.deepEqual(switchedRows.creations,after.creations);
  return {perId,removed:{request:{op:'asset.purge',id:'orphan'},reply:{ok:true,data:true},unchangedTables:5},
   retainedOriginalAttempt:'held-original-attempt',exchangedDraftSource:{previous:'current-draft',current:switched.sourceId,
    previousNowRemovable:clearOld.ok,previousPreparationBindingsCleared:true,preparationImageRowsPreserved:true}};
 });
 await verify('AR-P11-08 partial archive and changed source permission',async()=>{
  const before=await idb('read');
  const denied=await send('backup.export',{scope:{type:'all'}});
  assert.equal(denied.ok,false);
  assert.match(denied.error,/缺少导出授权/);
  const transfer=await ok('backup.export',{scope:{type:'card',id:'card-one'}}),parts=[];
  try{
   for(let offset=0;offset<transfer.total;){
    const chunk=await ok('backup.downloadChunk',{token:transfer.token,offset});
    const part=Buffer.from(chunk.data,'base64');
    assert.equal(chunk.nextOffset,offset+part.length);
    assert(chunk.nextOffset>offset);
    parts.push(part);
    offset=chunk.nextOffset;
   }
  }finally{await ok('backup.release',{token:transfer.token});}
  const zip=Buffer.concat(parts),files=unzipSync(zip),manifest=JSON.parse(strFromU8(files['manifest.json']));
  assert.equal(manifest.schema,1);
  assert.deepEqual(manifest.cards.map(card=>card.id),['card-one']);
  assert.deepEqual(manifest.assets.map(asset=>asset.id).sort(),['card-one-source','card-version']);
  assert.deepEqual(manifest.creations,[]);assert.deepEqual(manifest.jobs,[]);
  for(const item of manifest.images)assert.equal(hash(files[item.path]),item.hash);
  assert.deepEqual(await idb('read'),before);
  return {fullArchiveDeniedWithoutExportScope:true,partialCard:manifest.cards[0].id,zipSha256:hash(zip),
   partialImageIds:manifest.images.map(item=>item.id),imageHashesVerified:true,noPersistentWrites:true};
 });
 if(typeof (await state()).referenceDraftVersion==='string')await verify('AR-P11-05 workbench uploads, paste and drop reject A→B→A',async()=>{
  const tables=(await idb('read'));
  const peer=await context.newPage();
  const go=()=>page.goto(origin+'/index.html?standalone=1');
  const beforeAfter=[];
  try{
   await peer.goto(origin+'/index.html?standalone=1');
   for(const [entry,color] of [['上传','#db1a8c'],['粘贴','#33af50'],['拖入','#1daff4']]){
    const prior=await ok('state',{},peer);
    const draft={...prior.draft,sourceId:'asset-web',prompt:'资产回归草稿 A '+entry};
    delete draft.promptEdited;
    assert.equal((await ok('draft.save',{...draft,expectedDraft:prior.draft},peer)).saved,true);
    const a=await ok('state',{},peer);
    await go();await page.getByRole('textbox',{name:'创作提示词'}).waitFor();
    const fixture=await page.evaluate(async color=>{
     const canvas=document.createElement('canvas');canvas.width=10;canvas.height=10;
     const c=canvas.getContext('2d');c.fillStyle=color;c.fillRect(0,0,10,10);
     return canvas.toDataURL('image/png').split(',')[1];
    },color);
    await page.evaluate(()=>{
     const send=chrome.runtime.sendMessage.bind(chrome.runtime);
     window.assetAddGate={};
     chrome.runtime.sendMessage=(msg,...args)=>{
      const request=send(msg,...args);
      if(msg.op!=='asset.add')return request;
      return request.then(reply=>new Promise(resolve=>{
       window.assetAddGate.reply=reply;
       window.assetAddGate.release=()=>{chrome.runtime.sendMessage=send;resolve(reply);};
      }));
     };
    });
    if(entry==='上传'){
     await page.locator('.source-toolbar input[type=file]').setInputFiles({name:'L1 上传 ABA.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
    }else if(entry==='粘贴'){
     await page.evaluate(fixture=>{
      const bytes=Uint8Array.from(atob(fixture),x=>x.charCodeAt(0));
      const blob=new Blob([bytes],{type:'image/png'});
      Object.defineProperty(navigator.clipboard,'read',{value:async()=>[{types:['image/png'],getType:async()=>blob}]});
     },fixture);
     await page.getByTitle('从剪贴板粘贴图片').click();
    }else{
     await page.locator('.experience-references').evaluate((element,fixture)=>{
      const bytes=Uint8Array.from(atob(fixture),x=>x.charCodeAt(0));
      const file=new File([bytes],'L1 拖入 ABA.png',{type:'image/png'});
      const transfer=new DataTransfer();transfer.items.add(file);
      element.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
     },fixture);
    }
    const added=await eventually(()=>page.evaluate(()=>window.assetAddGate.reply));assert.equal(added.ok,true);
    assert.equal(typeof added.data.id,'string');
    const b=await ok('draft.save',{...a.draft,sourceId:'current-sample',prompt:'并发草稿 B',expectedDraft:a.draft},peer);
    assert.equal(b.saved,true);
    const back=await ok('state',{},peer);
    assert.equal(back.draft.sourceId,'current-sample');
    const restore=await ok('draft.save',{...a.draft,expectedDraft:back.draft},peer);
    assert.equal(restore.saved,true);
    const a2=await ok('state',{},peer);
    assert.deepEqual(a2.draft,a.draft);
    assert.notEqual(a2.referenceDraftVersion,a.referenceDraftVersion);
    await page.evaluate(()=>window.assetAddGate.release());
    await page.getByText('参考选择所属草稿已变化，请重新打开选择窗口',{exact:true}).waitFor();
    const actual=await ok('state',{},peer);
    assert.deepEqual(actual.draft,a2.draft);
    assert.equal(actual.referenceDraftVersion,a2.referenceDraftVersion);
    const uploaded=(await idb('read')).images.find(row=>row.id===added.data.id);
    assert.equal(uploaded?.blob,hash(Buffer.from(fixture,'base64')));
    beforeAfter.push({entry,oldVersion:a.referenceDraftVersion,backToSameFieldsVersion:a2.referenceDraftVersion,
     appendedToDraft:false,uploadedSha256:uploaded.blob});
   }
   await sameJobs(tables.jobs);
   assert.deepEqual((await idb('read')).creations,tables.creations);
   return {entries:beforeAfter,jobDelta:0,creationDelta:0};
  }finally{await peer.close();}
 });
 if(flags.includes('--ordinary-only'))await verify('AR-P11-04 preview permission stays outside ordinary references',async()=>{
  await page.goto(origin+'/index.html?standalone=1');await nav('工作台').waitFor();
  const classified=await ok('asset.get',{id:'classified-art'});
  const rows=await idb('read');
  assert.equal(hash(pngBytes(classified.url)),rows.images.find(row=>row.id==='classified-art').thumb);
  await page.getByRole('button',{name:'添加白模参考',exact:true}).click();
  const picker=page.getByRole('region',{name:'添加白模参考窗口'});
  await picker.getByRole('button',{name:'本机资产',exact:true}).click();
  await picker.getByRole('searchbox',{name:'搜索参考图片'}).fill('合成授权缩略图');
  await picker.getByText('暂无匹配图片',{exact:true}).waitFor();
  assert.equal(await picker.getByRole('button',{name:/合成授权缩略图/}).count(),0);
  await page.getByRole('dialog',{name:'添加白模参考',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();await picker.waitFor({state:'hidden'});
  const before=await state();
  const attempted=await send('draft.save',{...before.draft,inputs:{...before.draft.inputs,white:true,whiteId:'classified-art'},
   expectedDraft:before.draft,expectedReferenceVersion:before.referenceDraftVersion,expectedCharacter:before.prefs.quick.characterId});
  assert.equal(attempted.ok,false);assert.match(attempted.error,/分类素材须通过已授权的分类结果采用/);
  assert.deepEqual(await idb('read'),rows);
  assert.deepEqual((await state()).draft,before.draft);
  return {classificationPreview:true,ordinaryPickerOffersAsset:false,directDraftSave:attempted,unchangedTables:Object.keys(rows)};
 });
 assert.deepEqual(report.network,[]);assert.deepEqual(report.errors,[]);
}catch(error){report.failure=error.message;await page.screenshot({path:path.join(run,'failure.png')}).catch(()=>{});throw error;
}finally{
 await context.close();
 await writeFile(path.join(run,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(path.join(run,'result.json'));
}


