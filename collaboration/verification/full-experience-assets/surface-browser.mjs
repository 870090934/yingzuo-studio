import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdtemp,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';

const evidence=process.argv[2];
const hosted=process.argv.includes('--hosted');
const verifyIntake=process.argv.includes('--intake');
const verifyRights=process.argv.includes('--rights');
const verifyCardRights=process.argv.includes('--card-rights');
const verifySeriesZip=process.argv.includes('--series-zip');
const captureOrigin='http://127.0.0.1:8787';
assert(hosted||!verifyIntake&&!verifyRights&&!verifySeriesZip,'正式入口验证需使用 --hosted');
assert(!verifyCardRights||verifyRights,'--card-rights 需要同时验证资产权限');
assert(!verifySeriesZip||!verifyIntake&&!verifyRights,'正式片 ZIP 使用独立的合成数据集');
assert(evidence,'提供隔离验收目录');
await mkdir(evidence,{recursive:true});
const root=await realpath(evidence);
assert.match(root,/^[A-Z]:\\YingzuoStudio\\verification\\full-experience-assets[\\-]/i);
const run=await mkdtemp(join(root,'surface-'));
const extension=join(run,'extension');
await cp(resolve('dist/extension'),extension,{recursive:true});
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
if(verifyIntake){
 manifest.host_permissions=['http://127.0.0.1/*'];
 manifest.content_scripts=[{matches:['http://127.0.0.1/*'],js:['offline-intake-fixture.js']}];
 await writeFile(join(extension,'offline-intake-fixture.js'),`
  window.addEventListener('message',async event=>{
   if(event.source!==window||event.data?.kind!=='fixture-collect')return;
   const outcome=await chrome.runtime.sendMessage({portraitStudio:1,op:'content.capture',action:'collect',
    url:location.origin+'/test-image.png',name:'合成网页采集',dataUrl:event.data.png});
   window.postMessage({kind:'fixture-outcome',outcome},location.origin);
  });
 `);
}
await writeFile(manifestPath,JSON.stringify(manifest));
const workerSha256=createHash('sha256').update(await readFile(join(extension,manifest.background.service_worker))).digest('hex');
const extensionId=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
 .replace(/./g,value=>'abcdefghijklmnop'[Number.parseInt(value,16)]);
if(!hosted){
 await build({entryPoints:[join(import.meta.dirname,'fixture.tsx')],outfile:join(extension,'surface-fixture.js'),
  bundle:true,platform:'browser',target:'chrome120',define:{'process.env.NODE_ENV':'"production"'}});
 await writeFile(join(extension,'index.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="ui.css"><div id="surface"></div><script src="surface-fixture.js" defer></script></html>');
}

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const context=await chromium.launchPersistentContext(join(run,'profile'),{
 headless:true,executablePath:process.env.CHROMIUM_PATH,offline:true,viewport:{width:hosted?1250:1000,height:790},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+extension,'--load-extension='+extension]
});
const requests=[],errors=[],coverage={};
await context.route(/^https?:/i,route=>{requests.push(route.request().method());return route.abort();});
if(verifyIntake)await context.route(captureOrigin+'/**',route=>route.fulfill({status:200,contentType:'text/html',
 body:'<!doctype html><title>隔离网页采集夹具</title>'}));
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));
const button=name=>page.getByRole('button',{name,exact:true});
const click=name=>button(name).click();
const nav=name=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true});
const request=(op,args={})=>page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...args});
async function send(op,args={}){
 const response=await request(op,args);
 assert.equal(response?.ok,true,response?.error??op);
 return response.data;
}
async function focus(locator){
 await locator.waitFor();
 await page.waitForFunction(element=>document.activeElement===element,await locator.elementHandle());
}
const snapshot=async()=>{const {assets,cards,draft,jobs,creations,prefs}=await send('state');return {assets,cards,draft,jobs,creations,prefs};};
async function backup(scope){
 const {token,total}=await send('backup.export',{scope});
 const buffer=Buffer.alloc(total);
 try{
  for(let offset=0;offset<total;){
   const result=await send('backup.downloadChunk',{token,offset});
   Buffer.from(result.data,'base64').copy(buffer,offset);
   assert(result.nextOffset>offset);
   offset=result.nextOffset;
  }
  const files=unzipSync(buffer);
  return {buffer,files:Object.keys(files).sort(),manifest:JSON.parse(strFromU8(files['manifest.json']))};
 }finally{await send('backup.release',{token});}
}
async function uploadBackup(bytes,policy,error){
 const {token}=await send('backup.uploadBegin',{size:bytes.length});
 try{
  for(let offset=0;offset<bytes.length;offset+=512*1024){
   const data=Buffer.from(bytes.subarray(offset,offset+512*1024)).toString('base64');
   await send('backup.uploadChunk',{token,offset,data});
  }
  if(error){
   const result=await request('backup.import',{token,policy});
   assert.equal(result.ok,false);assert.match(result.error,error);
  }else{
   await send('backup.inspect',{token});
   return await send('backup.import',{token,policy});
  }
 }finally{await send('backup.release',{token});}
}
async function verifyFormalBackup([sourceId,firstId,secondId]){
 const coords={planId:'isolated-zip-plan',shotId:'isolated-zip-shot'};
 const candidates=[{creationId:'isolated-first',assetId:firstId},{creationId:'isolated-second',assetId:secondId}];
 await page.evaluate(async({sourceId,coords,candidates})=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('portrait-studio-v1');
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  const snapshot={mode:'reference',ratio:'3:4',count:1,batch:'series',prompt:'隔离正式片',sourceId,variables:{},preserve:[],
   inputs:{source:true,recipe:false,identity:false,decompose:false,white:false},
   storyboard:{schema:1,planId:coords.planId,revision:1,position:1,total:1,
    brief:{name:'隔离系列',theme:'验证正式片备份',ratio:'3:4',ratioLocked:false,facts:{}},
    shot:{id:coords.shotId,purpose:'核对造型',camera:'中景',performance:'',focus:'',continuity:'',exceptions:{},omit:[]}}};
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['assets','jobs','creations'],'readwrite');
   for(const {assetId,creationId} of candidates){
    const assets=tx.objectStore('assets'),read=assets.get(assetId),jobId='job-'+creationId;
    read.onsuccess=()=>assets.put({...read.result,kind:'result',creationId});
    tx.objectStore('jobs').put({id:jobId,groupId:'isolated-zip-group',snapshot,kind:'generate',status:'done',stage:'已完成',
     index:0,createdAt:1,updatedAt:1,resultIds:[assetId],nativeId:'native-'+jobId});
    tx.objectStore('creations').put({id:creationId,jobId,assetId,createdAt:1,snapshot,prompt:snapshot.prompt,actualReferenceIds:[sourceId]});
   }
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });db.close();
 },{sourceId,coords,candidates});
 const formal=(request)=>send('series.finalSelection',{request});
 const legacy=await backup({type:'all'});
 assert.equal(legacy.manifest.schema,1);
 await uploadBackup(legacy.buffer,'keep');
 const receipts=[];
 for(const [index,{creationId}] of candidates.entries()){
  const view=await formal({op:'read',...coords,creationId});
  const receipt=await formal({op:'select',...coords,creationId,requestId:'isolated-confirm-'+index,
   creationVersion:view.candidate.creationVersion,expectedReviewRevision:view.reviewRevision});
  receipts.push(receipt);
 }
 await send('asset.update',{ids:[firstId],patch:{deletedAt:1}});
 const archive=await backup({type:'all'});
 assert.equal(archive.manifest.schema,3);
 assert.equal(archive.manifest.seriesFinal?.receipts.length,2);
 await writeFile(join(run,'合成正式片备份.zip'),archive.buffer);
 const before=await snapshot();
 await uploadBackup(archive.buffer,'keep');
 assert.deepEqual(await formal({op:'check',...coords,requestId:receipts[0].requestId}),receipts[0]);
 assert.deepEqual(await snapshot(),before);
 await uploadBackup(archive.buffer,'copy');
 const afterCopy=await snapshot();
 const copied=afterCopy.creations.find(item=>item.snapshot.storyboard?.planId!==coords.planId);
 assert(copied?.snapshot.storyboard);
 const copyCoords={planId:copied.snapshot.storyboard.planId,shotId:copied.snapshot.storyboard.shot.id};
 const current=(await formal({op:'read',...copyCoords})).selection;
 assert.notEqual(current.assetId,secondId);
 const copyArchive=await backup({type:'all'});
 const currentCopyReceipt=copyArchive.manifest.seriesFinal.receipts.find(item=>item.receipt.selection.assetId===current.assetId);
 assert.deepEqual(currentCopyReceipt.original.receipt,receipts[1]);
 assert.deepEqual(await formal({op:'check',...copyCoords,requestId:currentCopyReceipt.request.requestId}),currentCopyReceipt.receipt);
 assert.equal(await formal({op:'check',...copyCoords,requestId:receipts[1].requestId}),null);
 assert.deepEqual((await formal({op:'read',...coords})).selection,receipts[1].selection);
 const corrupt=unzipSync(archive.buffer);
 const corruptManifest=JSON.parse(strFromU8(corrupt['manifest.json']));
 corruptManifest.seriesFinal.receipts.shift();
 corrupt['manifest.json']=strToU8(JSON.stringify(corruptManifest));
 await uploadBackup(zipSync(corrupt),'copy',/正式片备份/);
 assert.deepEqual(await snapshot(),afterCopy);
 coverage.seriesZip={legacyVersion:legacy.manifest.schema,archiveVersion:archive.manifest.schema,
  keptOriginalReceipt:true,copyHasSeparatePlanAndReplay:true,invalidArchiveZeroWrite:true,oldSelectionInRecycleImportable:true};
}
async function verifyIntakeRoutes(png,localId){
 const before=await snapshot();
 const web=await context.newPage();
 try{
  const capture=()=>web.evaluate(png=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('本地采集夹具未响应')),8000);
   window.addEventListener('message',function receive(event){
    if(event.source!==window||event.data?.kind!=='fixture-outcome')return;
    window.removeEventListener('message',receive);
    clearTimeout(timer);
    resolve(event.data.outcome);
   });
   window.postMessage({kind:'fixture-collect',png},location.origin);
  }),png);
  await web.goto(captureOrigin+'/page-1');
  const first=await capture(),samePageAgain=await capture();
  await web.goto(captureOrigin+'/page-2');
  const second=await capture();
  for(const result of [first,samePageAgain,second])assert.equal(result?.ok,true,result?.error);
  assert.equal(first.data.sourceId,samePageAgain.data.sourceId);
  assert.equal(new Set([first.data.sourceId,second.data.sourceId,localId]).size,3);
  const local=await send('asset.add',{name:'同字节本机导入',dataUrl:png,setDraft:false});
  assert.equal(local.id,localId);
  const after=await snapshot();
  assert.equal(after.assets.length,before.assets.length+2);
  for(const [index,result] of [first,second].entries()){
   const asset=after.assets.find(asset=>asset.id===result.data.sourceId);
   assert.equal(asset?.sourceUrl,captureOrigin+'/test-image.png');
   assert.equal(asset?.pageUrl,captureOrigin+'/page-'+(index+1));
   assert.equal(asset?.favorite,true);
  }
  assert.deepEqual(after.draft,before.draft);
  assert.deepEqual(after.jobs,before.jobs);
  coverage.sourceIntake={sameSourceSameId:true,separateWebAndLocal:true,separateWebPages:true,noDraftOrJobWrite:true};
 }finally{await web.close();}
}
async function verifyRightsRoutes(sourceId,classifiedId){
 const grantKey='category-reverse:grant:isolated-rights';
 await page.evaluate(async({sourceId,classifiedId,grantKey})=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('portrait-studio-v1');
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['assets','meta'],'readwrite');
   const assets=tx.objectStore('assets'),meta=tx.objectStore('meta');
   const source=assets.get(sourceId),output=assets.get(classifiedId);
   output.onsuccess=()=>{
    const item={outputId:'isolated-rights',outputRevision:1,outputSetId:'isolated-rights-set',track:'image',
     categoryId:'white',sourceId,sourceRevision:source.result.createdAt,assetId:classifiedId,listed:true,
     callId:'isolated-call',attemptId:'isolated-attempt',digest:'1'.repeat(64),grantRevision:2,revision:1};
    const marker={key:'category-reverse:material:isolated-rights:1',referenceOnly:false};
    assets.put({...output.result,name:'权限夹具图片',categoryReverseMaterial:marker});
    meta.put({id:marker.key,value:item});
    meta.put({id:grantKey,value:{outputId:item.outputId,outputRevision:item.outputRevision,sourceId,
     sourceRevision:item.sourceRevision,grantRevision:2,scopes:['localPreview','currentReference','archiveExport']}});
   };
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
  db.close();
 },{sourceId,classifiedId,grantKey});
 await page.reload();
 const baseline=await snapshot();
 const full=(await send('asset.get',{id:sourceId,thumbnail:false})).url;
 const thumbnail=(await send('asset.get',{id:classifiedId,thumbnail:true})).url;
 assert.match(full,/^data:image\/png;base64,/);
 assert.match(thumbnail,/^data:image\/webp;base64,/);
 assert.equal((await send('asset.download',{id:sourceId})).url,full);
 assert.equal((await send('asset.colorSource',{id:sourceId})).url,full);
 assert.equal((await send('asset.get',{id:classifiedId,thumbnail:false})).url,thumbnail);
 for(const [operation,reason] of [['asset.download',/原图下载.*授权/],['asset.colorSource',/色彩处理授权/],['asset.palette',/色彩处理授权/]]){
  const result=await request(operation,{id:classifiedId});
  assert.equal(result.ok,false,operation);
  assert.match(result.error,reason);
 }
 if(verifyCardRights){
  const result=await request('card.save',{card:{name:'禁止的分类人像',tags:[],description:'',
   sourceIds:[classifiedId],mainSourceId:classifiedId,referenceAssetIds:[classifiedId]}});
  assert.equal(result.ok,false);
  assert.match(result.error,/未授权作为人物原照/);
  assert.deepEqual((await snapshot()).cards,baseline.cards);
  coverage.classifiedCardSourceDenied=true;
 }
 await nav('我的资产').click();
 const tile=page.locator('[data-asset-id="'+classifiedId+'"]');
 await tile.getByRole('button',{name:'权限夹具图片',exact:true}).click();
 const detail=page.getByRole('complementary',{name:'资产详情'});
 await detail.getByRole('heading',{name:'权限夹具图片',exact:true}).waitFor();
 for(const buttonName of ['下载原图','用作样片','摄影调色'])
  assert.equal(await detail.getByRole('button',{name:buttonName,exact:true}).count(),0);
 assert.deepEqual(await snapshot(),baseline);
 await send('asset.update',{ids:[classifiedId],patch:{deletedAt:1}});
 const denied=await request('asset.purge',{id:classifiedId});
 assert.equal(denied.ok,false);assert.match(denied.error,/来源与收据仍需保留/);
 assert((await snapshot()).assets.some(asset=>asset.id===classifiedId&&asset.deletedAt));
 await send('asset.update',{ids:[classifiedId],patch:{deletedAt:null}});
 await page.evaluate(async grantKey=>{
  const db=await new Promise((resolve,reject)=>{const open=indexedDB.open('portrait-studio-v1');
   open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('meta','readwrite'),meta=tx.objectStore('meta'),read=meta.get(grantKey);
   read.onsuccess=()=>meta.put({...read.result,value:{...read.result.value,grantRevision:3,revoked:true}});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });db.close();
 },grantKey);
 const revoked=await request('asset.get',{id:classifiedId,thumbnail:false});
 assert.equal(revoked.ok,false);assert.match(revoked.error,/不可读取/);
 assert(!(await snapshot()).assets.some(asset=>asset.id===classifiedId));
 coverage.assetRights={ordinaryOriginalAndDownload:true,classifiedOnlyThumbnail:true,derivativesBlocked:true,
  hiddenOrdinaryActions:true,receiptProtected:true,revocationBlocked:true};
}
async function verifyHosted({ids,pngs,card}){
 await page.evaluate(async({ids,card})=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('portrait-studio-v1');
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['assets','creations','jobs'],'readwrite');
   const assets=tx.objectStore('assets'),creations=tx.objectStore('creations');
   for(const [n,kind,label] of [[4,'result','系列合成作品'],[5,'result','合成白模'],[6,'source','合成网页图片'],
    [2,'portrait','合成三视图'],[7,'result','历史合成拆解']]){
    const read=assets.get(ids[n]);
    read.onsuccess=()=>assets.put({...read.result,kind,name:label,
     ...(n===4||n===5?{creationId:'host-work-'+n}:{}),
     ...(n===6?{pageUrl:'https://source.invalid/page',sourceUrl:'https://source.invalid/image'}:{})});
   }
   const snapshot={mode:'prompt',ratio:'auto',count:1,prompt:'合成',variables:{},preserve:[],
    batch:'series',additionalIdentities:[{cardId:card.id,name:card.name,referenceIds:[ids[0]],description:''}]};
   for(const n of [4,5])creations.put({id:'host-work-'+n,assetId:ids[n],jobId:'isolated-old-record',
    createdAt:1,snapshot:n===4?snapshot:{...snapshot,sourceId:ids[3],preparation:{kind:'white',version:1,
     instruction:'合成',referencePolicy:'source-only'}},prompt:'合成',actualReferenceIds:[ids[0]]});
   tx.objectStore('jobs').put({id:'legacy-decompose',groupId:'fixture',kind:'decompose',status:'done',stage:'已完成',
    index:0,createdAt:1,updatedAt:1,resultIds:[ids[7]],snapshot:{...snapshot,sourceId:ids[3],preparation:{
     kind:'decompose',version:1,instruction:'合成',referencePolicy:'source-only'}}});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
  db.close();
 },{ids,card});
 await page.reload();
 const category=name=>page.getByRole('navigation',{name:'资产分类'}).getByRole('button',{name,exact:true});
 const tile=id=>page.locator('[data-asset-id="'+id+'"]');
 const results=page.locator('.asset-workspace .asset-tile');
 const search=page.getByRole('textbox',{name:'搜索资产'});
 const view=page.getByRole('combobox',{name:'资产视图'});
 const before=await snapshot();
 await nav('我的资产').click();
 await results.first().waitFor();
 assert.equal(await results.count(),36);
 await button('显示更多（36/41）').click();
 assert.equal(await results.count(),41);
 await category('本地导入').click();
 await view.selectOption('list');
 await search.fill('合成素材 1');
 await category('系列').click();
 await tile(ids[4]).waitFor();
 assert.equal(await results.count(),1);
 await page.getByRole('combobox',{name:'人物筛选'}).selectOption(card.id);
 assert.equal(await results.count(),1,'已归档的附加人物可筛到');
 const work=tile(ids[4]).getByRole('button',{name:'系列合成作品',exact:true});
 await work.focus();
 await page.keyboard.press('Enter');
 const detail=page.getByRole('complementary',{name:'资产详情'});
 await detail.getByRole('heading',{name:/作品归档参考图/}).waitFor();
 await detail.getByText('这里显示作品归档选图。旧记录的逐张送达状态待核实。',{exact:true}).waitFor();
 await focus(button('返回资产库'));
 await detail.getByText('查看作品冻结方案与差异',{exact:true}).click();
 await detail.getByRole('list',{name:'冻结选图及通道证据'}).getByText(/上传状态未知 · 通道用途未知/).waitFor();
 assert.equal(await tile(ids[4]).isVisible(),true,'宽屏详情保留中间结果');
 await click('返回资产库');
 await focus(work);
 await category('参考').click();
 await tile(ids[5]).waitFor();
 assert.equal(await results.count(),3);
 await tile(ids[7]).waitFor();
 await category('网页采集').click();
 assert.equal(await results.count(),1);
 await tile(ids[6]).waitFor();
 await category('本地导入').click();
 assert.equal(await view.inputValue(),'list');
 assert.equal(await search.inputValue(),'合成素材 1');
 await category('全部资料').click();
 assert.equal(await results.count(),41);
 assert.deepEqual(await snapshot(),before,'分类、分页、详情和筛选只读');
 await search.scrollIntoViewIfNeeded();
 await page.screenshot({path:join(run,'资产分类.png')});
 const theme=page.getByRole('combobox',{name:'界面主题'});
 await theme.selectOption('dark');
 const navPanel=page.getByRole('navigation',{name:'资产分类'});
 const darkBackground=await navPanel.evaluate(element=>getComputedStyle(element).backgroundColor);
 await theme.selectOption('light');
 assert.notEqual(await navPanel.evaluate(element=>getComputedStyle(element).backgroundColor),darkBackground);
 await theme.selectOption('system');
 await page.setViewportSize({width:390,height:760});
 await category('系列').click();
 await tile(ids[4]).getByRole('button',{name:'系列合成作品',exact:true}).click();
 await detail.getByRole('heading',{name:/作品归档参考图/}).waitFor();
 assert.equal(await tile(ids[4]).isVisible(),false);
 assert.equal(await page.locator('.asset-workspace').evaluate(element=>element.scrollWidth>element.clientWidth),false);
 await page.screenshot({path:join(run,'窄屏资产详情.png')});
 await detail.getByRole('button',{name:'返回资产库'}).click();
 await focus(work);
 await page.setViewportSize({width:1250,height:790});

 await send('asset.update',{ids:[ids[0],ids.at(-1)],patch:{deletedAt:1}});
 await category('回收站').click();
 await tile(ids[0]).waitFor();
 await page.getByRole('checkbox',{name:'全选筛选结果'}).check();
 page.once('dialog',dialog=>dialog.accept());
 await click('永久删除');
 await page.getByText(/已永久删除 1 张，1 张保留/).waitFor();
 const afterPurge=await snapshot();
 assert(afterPurge.assets.some(asset=>asset.id===ids[0]&&asset.deletedAt));
 assert(!afterPurge.assets.some(asset=>asset.id===ids.at(-1)));
 assert.deepEqual(afterPurge.creations,before.creations);
 assert.deepEqual(afterPurge.jobs,before.jobs);
 coverage.p11={localFacets:true,pageSize:36,independentFilters:true,archivedReference:true,
  focusedOriginalTile:true,mobileDetail:true,themeTokens:true,readOnlyBrowse:true,protectedMixedPurge:true};

 await nav('人物卡').click();
 await click('编辑 / 版本');
 await click('全身参考预审');
 const files=page.locator('.body-view-review input[type=file]');
 const initial=await snapshot(),oldZip=await backup({type:'card',id:card.id});
 for(let i=0;i<3;i++)await files.nth(i).setInputFiles({name:'合成预审-'+i+'.png',mimeType:'image/png',
  buffer:Buffer.from(pngs[i+7].split(',')[1],'base64')});
 const bodyImages=page.locator('.body-view-review img[src^="blob:"]');
 await page.waitForFunction(()=>document.querySelectorAll('.body-view-review img[src^="blob:"]').length===3);
 const urls=await bodyImages.evaluateAll(images=>images.map(img=>img.src));
 assert.deepEqual(await snapshot(),initial);
 const duringZip=await backup({type:'card',id:card.id});
 assert.deepEqual(duringZip.files,oldZip.files);
 assert.deepEqual(duringZip.manifest.cards,oldZip.manifest.cards);
 await click('返回人物卡编辑');
 await focus(button('全身参考预审'));
 await page.waitForFunction(urls=>urls.every(url=>!window.fixtureObjectURLs.has(url)),urls);
 await send('card.save',{card:{...initial.cards.find(item=>item.id===card.id),referenceAssetIds:[]}});
 await page.locator('.source-grid .source-tile').nth(1).getByRole('button',{name:'设为主原照',exact:true}).click();
 await click('保存人物卡');
 await page.getByText('人物卡已保存',{exact:true}).waitFor();
 const saved=(await snapshot()).cards.find(item=>item.id===card.id);
 assert.equal(saved.mainSourceId,ids[1]);
 assert.deepEqual(saved.referenceAssetIds,[]);
 assert.equal(saved.versions[0].confirmed,false);
 await click('预览三视图 1');
 await click('确认并仅使用此版本');
 await page.getByText('已确认，创作参考只使用这张三视图',{exact:true}).waitFor();
 const confirmed=(await snapshot()).cards.find(item=>item.id===card.id);
 assert.deepEqual(confirmed.referenceAssetIds,[ids[2]]);
 assert.equal(confirmed.mainSourceId,ids[1]);
 assert.deepEqual((await snapshot()).jobs,before.jobs);
 coverage.p10={existingPreviewConfirmed:true,mainSourceKeptDistinct:true,explicitEmptyRetained:true,
  temporaryBodyUrlsReleased:3,unchangedCardZip:true,noNewJobs:true};

 await nav('工作台').click();
 const beforeReverse=await snapshot();
 await button('分类反推').first().click();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 await panel.getByRole('button',{name:'从资产库选择'}).click();
 const picker=page.getByRole('dialog',{name:'选择分类反推来源'});
 await picker.locator('[data-source-id="'+ids[2]+'"]').click();
 await panel.getByRole('checkbox',{name:'整体提示词反推'}).check();
 await page.keyboard.press('Escape');
 await panel.waitFor({state:'detached'});
 assert.deepEqual(await snapshot(),beforeReverse);
 coverage.p03={officialEntry:true,sourceSelectThenCloseZeroWrites:true};

 for(const name of ['拆解参考','线稿参考','白模参考']){
  const opener=button('添加'+name);
  await opener.click();
  const history=page.getByRole('dialog',{name:'添加'+name,exact:true});
  await history.getByRole('heading',{name:name+'历史',exact:true}).waitFor();
  assert.equal(await history.getByRole('button',{name:'选作'+name+'：合成白模',exact:true}).count(),name==='白模参考'?1:0);
  assert.equal(await history.getByRole('button',{name:'选作'+name+'：历史合成拆解',exact:true}).count(),name==='拆解参考'?1:0);
  if(name==='白模参考'){
   const source=history.getByRole('combobox',{name:'样片来源'});
   await source.selectOption('current');
   await history.getByText('暂无匹配的加工历史',{exact:true}).waitFor();
   await source.selectOption('other');
   await history.getByRole('button',{name:'选作白模参考：合成白模',exact:true}).waitFor();
  }
  await page.keyboard.press('Escape');
  await history.waitFor({state:'detached'});
  await focus(opener);
 }
 const sampleOpener=page.getByRole('button',{name:'从资产库选样片',exact:true});
 await sampleOpener.click();
 await button('返回工作台').click();
 await focus(sampleOpener);
 assert.deepEqual(await snapshot(),beforeReverse,'取消样片选择零写');

 await click('添加白模参考');
 await click('选作白模参考：合成白模');
 await page.getByRole('dialog',{name:'添加白模参考',exact:true}).waitFor({state:'detached'});
 await button('预览白模参考').waitFor();
 assert.equal(await page.getByRole('checkbox',{name:'使用白模参考',exact:true}).isChecked(),false);
 await page.waitForFunction(async id=>{
  const state=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
  return state.data?.draft?.inputs?.whiteId===id;
 },ids[5]);
 const beforeContinue=await snapshot();
 assert.equal(beforeContinue.draft.inputs.white,false);
 assert.deepEqual(beforeContinue.jobs,beforeReverse.jobs);

 await nav('我的资产').click();
 await category('系列').click();
 await tile(ids[4]).getByRole('button',{name:'系列合成作品',exact:true}).click();
 await detail.getByRole('button',{name:'继续创作',exact:true}).click();
 const continuation=page.getByRole('dialog',{name:'继续创作',exact:true});
 await continuation.waitFor();
 await continuation.locator('img').filter({visible:true}).first().waitFor();
 assert.equal(await continuation.getByText('系列合成作品',{exact:true}).count(),1,'使用真实父 Creation');
 await page.keyboard.press('Escape');
 const priorDetail=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
 if(await priorDetail.isVisible())await page.keyboard.press('Escape');
 await detail.getByRole('button',{name:'返回资产库'}).click();
 await category('全部资料').click();
 await tile(ids[3]).getByRole('button').first().click();
 await detail.getByRole('button',{name:'用作样片',exact:true}).waitFor();
 assert.equal(await detail.getByRole('button',{name:'继续创作',exact:true}).count(),0);
 await detail.getByRole('button',{name:'用这张图拍一套',exact:true}).click();
 const series=page.getByRole('dialog',{name:'拍一套 · 静态摄影分镜',exact:true});
 await series.getByText(/本套使用「合成素材 4」作为样片/).waitFor();
 await series.getByRole('button',{name:'返回素材',exact:true}).click();
 await series.waitFor({state:'detached'});
 coverage.retainedSeriesEntry=true;
 assert.deepEqual(await snapshot(),beforeContinue,'查看历史和继续创作取消零写');
 coverage.p13={realWhiteHistoryTypeOnly:true,sourceFilter:true,selectedWithoutEnablingSend:true,
  ordinaryAssetIsNotParent:true,continueUsesExistingParent:true,samplePickerCancelZeroWrites:true};
}
try{
 await page.addInitScript(()=>{
  const owned=new Set();
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=file=>{const url=create(file);owned.add(url);return url;};
  URL.revokeObjectURL=url=>{owned.delete(url);revoke(url);};
  window.fixtureObjectURLs=owned;
 });
 await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
 await (hosted?nav('人物卡'):button('独立人物页')).waitFor();
 const pngs=await page.evaluate(length=>Array.from({length},(_,index)=>{
  const canvas=document.createElement('canvas');canvas.width=60;canvas.height=72;
  const g=canvas.getContext('2d');g.fillStyle='#416572';g.fillRect(0,0,48,72);
  g.fillStyle='#c9b2db';g.fillRect(3+index,8+index,14,30);
  return canvas.toDataURL('image/png');
 }),hosted?41:16);
 const ids=[];
 for(let i=0;i<pngs.length;i++)ids.push((await send('asset.add',{dataUrl:pngs[i],name:'合成素材 '+(i+1),setDraft:false})).id);
 assert.equal(new Set(ids).size,pngs.length);
 const card=await send('card.save',{card:{name:'合成人物',tags:[],description:'合成角色',sourceIds:ids.slice(0,2),mainSourceId:ids[0]}});
 // Seed a synthetic existing preview. Confirmation below uses the real card.confirm route.
 await page.evaluate(async({id,versionId})=>{
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('cards','readwrite'),store=tx.objectStore('cards'),req=store.get(id);
   req.onsuccess=()=>store.put({...req.result,versions:[{id:'fixture-portrait',assetId:versionId,confirmed:false,createdAt:2}]});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
  db.close();
 },{id:card.id,versionId:ids[2]});
 if(hosted){
  if(verifySeriesZip)await verifyFormalBackup(ids.slice(8,11));
  else await verifyHosted({ids,pngs,card});
  if(verifyIntake)await verifyIntakeRoutes(pngs[8],ids[8]);
  if(verifyRights)await verifyRightsRoutes(ids[10],ids[11]);
 }else{
 await click('重读隔离资料');

 for(const host of ['旧素材弹窗','独立素材页']){
  await click(host);
  const inline=host==='独立素材页';
  const scrollHost=page.locator(inline?'[data-test-scroll]':'dialog[open] .modal-body');
  const search=page.getByRole('textbox',{name:'搜索资产'});
  await search.fill('合成素材');
  const tile=page.locator('[data-asset-id="'+ids[0]+'"] .image-button');
  await tile.scrollIntoViewIfNeeded();
  await tile.focus();
  const before=await scrollHost.evaluate(element=>element.scrollTop);
  assert(before>0,'覆盖实际滚动');
  await page.keyboard.press('Enter');
  const back=button('返回资产库');
  await focus(back);
  assert.equal(await scrollHost.evaluate(element=>element.scrollTop),0);
  await back.click();
  await focus(tile);
  assert.equal(await search.inputValue(),'合成素材');
  assert.ok(Math.abs(await scrollHost.evaluate(element=>element.scrollTop)-before)<=2);
  if(inline){
   await tile.focus();
   await page.keyboard.press('Enter');
   await focus(back);
   await send('asset.update',{ids:[ids[0]],patch:{deletedAt:1}});
   await page.getByText('此图片在回收站中',{exact:true}).waitFor();
   await back.click();
   await focus(search);
   await send('asset.update',{ids:[ids[0]],patch:{deletedAt:null}});
   await click('退出独立页');
  }else await page.keyboard.press('Escape');
 }
 coverage.p11={oldModalScrollAndFocus:true,inlineScrollAndFocus:true,deletedTileFallback:true,assets:ids.length};

 const beforeBrowse=await snapshot();
 await click('独立人物页');
 const edit=button('编辑 / 版本');
 await edit.click();
 await focus(button('全部人物卡'));
 await button('预览三视图 1').click();
 await focus(button('返回人物卡'));
 await click('返回人物卡');
 await focus(button('预览三视图 1'));
 await click('全身参考预审');
 await focus(page.getByRole('heading',{name:'全身参考预审'}));
 const beforeBody=await snapshot(),zipBefore=await backup({type:'card',id:card.id});
 const inputs=page.locator('.body-view-review input[type=file]');
 for(let i=0;i<3;i++){
  await inputs.nth(i).setInputFiles({name:'合成-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(pngs[i].split(',')[1],'base64')});
 }
 await page.waitForFunction(()=>document.querySelectorAll('.body-view-review img[src^="blob:"]').length===3);
 assert.equal(await page.evaluate(()=>window.fixtureObjectURLs.size),3);
 const zipDuring=await backup({type:'card',id:card.id});
 assert.deepEqual(zipDuring.files,zipBefore.files);
 assert.deepEqual(zipDuring.manifest.cards,zipBefore.manifest.cards);
 assert.deepEqual(await snapshot(),beforeBody);
 await click('返回人物卡编辑');
 await focus(button('全身参考预审'));
 await page.waitForFunction(()=>window.fixtureObjectURLs.size===0);
 await click('全部人物卡');
 await focus(edit);
 await click('退出独立页');
 assert.deepEqual(await snapshot(),beforeBrowse);
 await click('独立人物页');
 await click('用于创作');
 await page.waitForFunction(id=>document.querySelector('[data-picked]')?.textContent===id,card.id);
 assert.deepEqual(await snapshot(),beforeBrowse,'独立承载只回传真实人物 ID，选择写入交 App');

 await click('独立人物页');
 await edit.click();
 await click('全身参考预审');
 await page.getByRole('textbox',{name:'体型与衣装基准'}).fill('旧身份的临时依据');
 await page.locator('.body-view-review input[type=file]').first().setInputFiles({
  name:'合成正面.png',mimeType:'image/png',buffer:Buffer.from(pngs[0].split(',')[1],'base64')
 });
 await page.getByRole('img',{name:'正面全身照片'}).waitFor();
 await send('card.save',{card:{...beforeBrowse.cards.find(item=>item.id===card.id),referenceAssetIds:[]}});
 await page.getByText('已保存的人物依据：合成人物 · 当前没有有效已选身份参考',{exact:true}).waitFor();
 await page.waitForFunction(()=>window.fixtureObjectURLs.size===0);
 assert.equal(await page.getByRole('img',{name:'正面全身照片'}).count(),0);
 assert.equal(await page.getByRole('textbox',{name:'体型与衣装基准'}).inputValue(),'');
 await click('返回人物卡编辑');
 await click('全部人物卡');
 await edit.click();
 const sources=page.locator('.source-grid .source-tile');
 await sources.nth(1).getByRole('button',{name:'设为主原照',exact:true}).click();
 await click('保存人物卡');
 await page.getByText('人物卡已保存',{exact:true}).waitFor();
 const saved=(await send('state')).cards.find(item=>item.id===card.id);
 assert.equal(saved.mainSourceId,ids[1]);
 assert.deepEqual(saved.referenceAssetIds,[]);
 assert.equal(saved.versions[0].confirmed,false);
 await click('退出独立页');

 await click('旧人物弹窗');
 await edit.click();
 await click('预览三视图 1');
 await click('确认并仅使用此版本');
 await page.getByText('已确认，创作参考只使用这张三视图',{exact:true}).waitFor();
 const accepted=(await send('state')).cards.find(item=>item.id===card.id);
 assert.equal(accepted.activeVersionId,'fixture-portrait');
 assert.deepEqual(accepted.referenceAssetIds,[ids[2]]);
 await click('全部人物卡');
 await click('用于创作');
 assert.equal((await send('state')).prefs.quick.characterId,card.id);
 assert.equal((await send('state')).jobs.length,0);
 coverage.p10={inlineCancelZeroWrites:true,explicitCardIdReturned:card.id,bodyUrlsReleased:3,staleBodyBasisCleared:true,
  cardSaveKeptExplicitEmpty:true,bodyCardZipUnchanged:true,legacyCardConfirmAndPick:true};

 const beforeReverse=await snapshot();
 await click('分类反推面板');
 const panel=page.getByRole('dialog',{name:'分类反推'});
 await panel.getByRole('button',{name:'从资产库选择'}).click();
 const picker=page.getByRole('dialog',{name:'选择分类反推来源'});
 await picker.locator('[data-source-id="'+ids[2]+'"]').click();
 await panel.getByRole('checkbox',{name:'整体提示词反推'}).check();
 await page.keyboard.press('Escape');
 await panel.waitFor({state:'detached'});
 assert.deepEqual(await snapshot(),beforeReverse);
 coverage.p03={existingPanel:true,existingPicker:true,openPickCancelZeroWrites:true};
 }
 assert.deepEqual(requests,[]);
 assert.deepEqual(errors,[]);
 const result={version:manifest.version,extensionId,workerSha256,profile:run,chrome:context.browser()?.version(),
  scope:hosted?'unchanged product App and real Store in an isolated offline Chromium profile':
   'real extension Store and UI components in isolated legacy/inline hosts',
  externalRequests:requests.length,pageErrors:errors.length,coverage};
 await writeFile(join(run,'result.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{await context.close();}
