import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8,unzipSync} from 'fflate';

const [source,target,revision]=process.argv.slice(2);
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


const mount=kind=>kind==='standalone'?page.getByRole('complementary',{name:'资产详情'}):page.getByRole('dialog',{name:'作品与创作记录',exact:true});
const position=button=>button.evaluate(el=>{
 let host=el.parentElement;
 while(host&&(host.scrollHeight<=host.clientHeight||!/(auto|scroll|overlay)/.test(getComputedStyle(host).overflowY)))host=host.parentElement;
 host??=document.scrollingElement;
 return {top:host.scrollTop,offset:el.getBoundingClientRect().top-host.getBoundingClientRect().top,focus:document.activeElement===el};
});
try{
 await page.goto(origin+'/index.html?standalone=1');
 await state();await idb('seed');
 for(const kind of ['standalone','legacy chooser']){
  const standalone=kind==='standalone';
  await page.goto(origin+'/index.html'+(standalone?'?standalone=1':''));
  if(standalone)await nav('我的资产').click();
  else await page.getByTitle('从资产库选样片',{exact:true}).click();
  const search=page.getByRole('textbox',{name:'搜索资产'});
  await search.fill('合成展示');
  const trigger=tile('grid-19').locator('.image-button');
  await trigger.scrollIntoViewIfNeeded();
  const before=await position(trigger);assert.ok(before.top>0);
  const stored=await idb('read');
  await trigger.click();
  const details=mount(kind).locator('.asset-detail');
  const actual=details.locator('img[data-preview-asset="grid-19"]');
  await actual.waitFor();
  const backButton=page.getByRole('button',{name:'返回资产库',exact:true});
  await backButton.click();
  const returned=await position(trigger);
  assert.equal(returned.focus,true);
  assert.equal(returned.top,before.top);
  assert.equal(returned.offset,before.offset);
  assert.equal(await search.inputValue(),'合成展示');
  assert.deepEqual(await idb('read'),stored);
  await trigger.click();await actual.waitFor();
  await ok('asset.update',{ids:['grid-19'],patch:{deletedAt:8}});
  await mount(kind).getByText('此图片在回收站中',{exact:true}).waitFor();
  const removed=await idb('read');
  await backButton.click();
  assert.equal(await tile('grid-19').count(),0);
  assert.equal(await search.evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(await idb('read'),removed);
  await ok('asset.update',{ids:['grid-19'],patch:{deletedAt:null}});
  report.checks.push({kind,assetId:'grid-19',before,returned,removedItemFallsBackToSearch:true,detailAndCloseWriteDelta:0});
 }
 assert.deepEqual(report.network,[]);assert.deepEqual(report.errors,[]);
}catch(error){report.failure=String(error.stack??error);process.exitCode=1;}
finally{await context.close();await writeFile(path.join(run,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(path.join(run,'result.json'));}



