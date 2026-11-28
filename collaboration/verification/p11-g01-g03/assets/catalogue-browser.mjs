import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofPath,labPath]=process.argv.slice(2);
assert.ok(proofPath&&labPath&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
const proof=JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/u,''));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
const lab=resolve(labPath);
assert.match(lab,/^D:\\/iu);
await mkdir(lab,{recursive:true});
const run=await mkdtemp(join(lab,'g01-chromium-'));
const extension=join(run,'extension');
await cp(proof.extension,extension,{recursive:true});

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
const worker=manifest.background.service_worker;
assert.equal(manifest.version,proof.version);
assert.equal(sha(await readFile(join(extension,worker))),proof.worker);
assert.equal(sha(await readFile(join(extension,'ui.js'))),proof.ui);
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
await writeFile(join(extension,'manifest.json'),JSON.stringify(manifest));

const context=await chromium.launchPersistentContext(join(run,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+extension,'--load-extension='+extension],
});
const report={commit:proof.commit,version:proof.version,chrome:context.browser().version(),
 bundles:{worker:proof.worker,ui:proof.ui},external:[],pageErrors:[],cases:{}};
const send=(page,op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage(msg),{portraitStudio:1,op,...args});
async function call(page,op,args){
 const reply=await send(page,op,args);
 assert.equal(reply.ok,true,op+' '+reply.error);
 return reply.data;
}

try{
 context.on('request',request=>{if(/^https?:/u.test(request.url()))report.external.push(new URL(request.url()).origin);});
 context.on('page',page=>{page.on('pageerror',error=>report.pageErrors.push(error.message));page.on('websocket',socket=>report.external.push(new URL(socket.url()).origin));});
 await context.route(/^https?:/u,route=>route.abort());
 const page=await context.newPage();
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});
 const hashes=await page.evaluate(async paths=>Promise.all(paths.map(async path=>{
  const bytes=await (await fetch(chrome.runtime.getURL(path),{cache:'no-store'})).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 })),[worker,'ui.js']);
 assert.deepEqual(hashes,[proof.worker,proof.ui]);
 await call(page,'state');

 const fixture=await page.evaluate(async()=>{
  const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const hex=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
  const pixels=canvas.getContext('2d');pixels.fillStyle='#355c7d';pixels.fillRect(0,0,2,2);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  const source='z-source';
  const row=(id,name)=>({id,name,kind:'source',mime:png.type,width:2,height:2,size:png.size,createdAt:5,favorite:false,tags:['tag-'+id],collection:''});
  const rows=[row(source,'G01 ordinary source')];
  const ordinary=Array.from({length:24},(_,i)=>'m-ordinary-'+String(i).padStart(2,'0'));
  for(const id of ordinary)rows.push(row(id,'G01 catalogue cohort'));
  const meta=[],grants={};
  const sourceRevision=await hex(png);
  function classified(id,{listed=true,referenceOnly=false,scopes=['localPreview'],revoked=false,expiresAt}={}){
   const key='category-reverse:material:'+id+':1',outputRevision=1;
   const material={outputId:id,outputRevision,outputSetId:'g01-set',track:'image',categoryId:'white',
    sourceId:source,sourceRevision,callId:id,attemptId:id,digest:sourceRevision,assetId:id,listed,revision:1,grantRevision:1};
   const grant={outputId:id,outputRevision,sourceId:source,sourceRevision,grantRevision:1,scopes,revoked,expiresAt};
   grants[id]={id:'category-reverse:grant:'+id,value:grant};
   meta.push({id:key,value:material},grants[id]);
   rows.push({...row(id,'G01 catalogue cohort'),kind:'result',categoryReverseMaterial:{key,referenceOnly}});
  }
  classified('a-revoked',{revoked:true});
  classified('a-reference',{referenceOnly:true,scopes:['localPreview','currentReference']});
  classified('w-expired',{expiresAt:1});
  classified('x-export',{scopes:['archiveExport']});
  classified('x-hidden',{listed:false});
  classified('y-live');
  const db=await req(indexedDB.open('portrait-studio-v1'));
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(['assets','images','meta'],'readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    for(const a of rows){
     tx.objectStore('assets').put(a);
     tx.objectStore('images').put({id:a.id,blob:png,thumb:png});
    }
    for(const item of meta)tx.objectStore('meta').put(item);
   });
  }finally{db.close();}
  return {source,ordinary,grants};
 });
 async function stateSnapshot(){
  return page.evaluate(async()=>{
   const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const db=await req(indexedDB.open('portrait-studio-v1'));
   try{
    const names=Array.from(db.objectStoreNames),tx=db.transaction(names,'readonly');
    const records=Object.fromEntries(await Promise.all(names.map(async name=>[name,await req(tx.objectStore(name).getAll())])));
    const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    records.images=await Promise.all(records.images.map(async x=>({id:x.id,blob:await digest(x.blob),thumb:await digest(x.thumb)})));
    return {records,preferences:await chrome.storage.local.get(null)};
   }finally{db.close();}
  });
 }
 const before=await stateSnapshot();
 const opened=await call(page,'agent.open',{catalogue:true});
 assert.ok(opened.role.readTools.includes('search_assets')&&opened.role.readTools.includes('read_asset'));
 const read=request=>call(page,'agent.read',{sessionId:opened.sessionId,request});
 async function search(query,page=0){
  const response=await read({tool:'search_assets',query,page});
  assert.equal(response.ok,true);
  return response.data;
 }
 function inspect({id,revision},purpose='inspect'){return read({tool:'read_asset',assetRef:{id,revision},purpose});}
 const title='G01 catalogue cohort';
 const ordinaryPage=await search(title);
 const classPage=await search(title,1);
 assert.deepEqual(ordinaryPage.items.map(x=>x.id),fixture.ordinary);
 assert.equal(ordinaryPage.nextPage,1);
 assert.deepEqual(classPage.items.map(x=>x.id),['y-live']);
 assert.equal(classPage.nextPage,null);
 const [live]=classPage.items;
 assert.deepEqual(Object.keys(live).sort(),['id','kind','name','revision']);
 assert.deepEqual((await inspect(live)).data,live);
 const absent=await inspect({id:'not-present',revision:live.revision});
 assert.equal(absent.code,'DENIED');
 for(const id of ['a-revoked','a-reference','w-expired','x-export','x-hidden']){
  for(const query of [id,'tag-'+id])assert.deepEqual(await search(query),{items:[],nextPage:null});
  assert.deepEqual(await inspect({id,revision:live.revision}),absent);
 }
 assert.equal((await send(page,'asset.get',{id:live.id,thumbnail:true})).ok,true);
 for(const op of ['asset.download','asset.colorSource'])assert.equal((await send(page,op,{id:live.id})).ok,false);
 const ordinary=(await search(fixture.source)).items[0];
 assert.equal((await inspect(ordinary)).ok,true);
 assert.equal((await inspect(ordinary,'synthetic-export')).code,'DENIED');
 assert.deepEqual(await stateSnapshot(),before);
 report.cases.before={pages:[ordinaryPage.items.length,classPage.items.length],absentEquivalent:5,
  detailKeys:Object.keys(live),ordinaryRead:true,classifiedThumbnail:true,classifiedDownloadAndColorDenied:true,
  registeredInspect:true,registeredSyntheticExportDenied:true,zeroWrites:true};

 const grant=fixture.grants[live.id];
 await page.evaluate(async grant=>{
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('meta','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    tx.objectStore('meta').put({...grant,value:{...grant.value,revoked:true}});
   });
  }finally{db.close();}
 },grant);
 const afterRevoke=await stateSnapshot();
 assert.deepEqual(await search(title),{items:ordinaryPage.items,nextPage:null});
 assert.deepEqual(await search(title,1),{items:[],nextPage:null});
 assert.deepEqual(await search('tag-y-live'),{items:[],nextPage:null});
 assert.deepEqual(await inspect(live),absent);
 assert.equal((await send(page,'asset.get',{id:live.id,thumbnail:true})).ok,false);
 assert.equal((await inspect(ordinary)).ok,true);
 assert.deepEqual(await stateSnapshot(),afterRevoke);
 assert.equal(afterRevoke.records.jobs.length,0);
 assert.equal(afterRevoke.records.creations.length,0);
 report.cases.after={pages:[24,0],noNextPage:true,exactRefDeniedLikeUnknown:true,thumbnailDenied:true,
  ordinaryRead:true,unchangedTables:Object.keys(afterRevoke.records),unchangedPreferences:true,jobs:0,creations:0};
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
}finally{
 await context.close();
 await writeFile(join(run,'browser.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'browser.json'));
}
