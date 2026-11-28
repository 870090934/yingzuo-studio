import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8,unzipSync} from 'fflate';
import {exerciseToolbar} from './toolbar.mjs';

const [source,output,revision]=process.argv.slice(2);
assert.match(revision,/^[a-f0-9]{40}$/);
assert.match(path.resolve(output),/^D:\\YingzuoStudio\\verification\\p11-l1-host-/i);
const sha=data=>createHash('sha256').update(data).digest('hex');
await mkdir(output,{recursive:true});
const run=await mkdtemp(path.join(output,'mixed-'));
const ext=path.join(run,'extension');
await cp(path.join(source,'dist/extension'),ext,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(ext,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
manifest.host_permissions=[];manifest.content_scripts=[];
await writeFile(path.join(ext,'manifest.json'),JSON.stringify(manifest));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const ctx=await chromium.launchPersistentContext(path.join(run,'profile'),{headless:true,offline:true,
 executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:960},args:['--disable-sync','--disable-background-networking',
 '--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]});
const page=await ctx.newPage();
const report={revision,chromium:ctx.browser().version(),worker:sha(await readFile(path.join(ext,'background.js'))),
 ui:sha(await readFile(path.join(ext,'ui.js'))),checks:[],external:[],pageErrors:[]};
await ctx.route(/^https?:/i,route=>{report.external.push(route.request().method());return route.abort();});
page.on('pageerror',err=>report.pageErrors.push(err.message));
const send=(op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage(msg),{portraitStudio:1,op,...args});
async function ok(op,args){const r=await send(op,args);assert.equal(r.ok,true,op+' '+r.error);return r.data;}
async function snapshot(){
 return page.evaluate(async()=>{
  const open=indexedDB.open('portrait-studio-v1');
  const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  try{
   const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
   const rows=await Promise.all(names.map(name=>new Promise((resolve,reject)=>{
    const r=tx.objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   })));
   const tables=Object.fromEntries(names.map((name,i)=>[name,rows[i]]));
   for(const row of tables.images)for(const key of ['blob','thumb']){
    const bytes=await row[key].arrayBuffer();
    row[key]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   }
   return {tables,prefs:await chrome.storage.local.get(null)};
  }finally{db.close();}
 });
}
const digest=x=>sha(JSON.stringify(x));
const remove=(state,table,id)=>{state.tables[table]=state.tables[table].filter(x=>x.id!==id);};
const snap={mode:'prompt',ratio:'1:1',count:1,batch:'variants',prompt:'合成',variables:{},preserve:[]};
const makeJob=(id,resultIds,more={})=>({id,groupId:'l1-group',kind:'generate',status:'done',stage:'done',
 index:0,createdAt:11,updatedAt:12,resultIds,nativeId:'attempt-'+id,snapshot:snap,...more});
let worker;
async function seedRelations(){
 const body={tables:{jobs:[makeJob('free-job',['free','sibling']),makeJob('prep-job',['dependency']),
  makeJob('child-job',[],{dependencies:[{kind:'white',jobId:'prep-job'}]}),
  makeJob('late-job',['late']),makeJob('merge-job',['merge'])],
  creations:[{id:'free-work',assetId:'free',jobId:'free-job',createdAt:11,snapshot:snap,prompt:'合成',actualReferenceIds:[]}],
  meta:[{id:'categoryReverse:v1:batch:l1-pending',value:{batch:{sourceAssetId:'pending',children:[{attempts:[{state:'pendingCheck'}]}]}}}]}};
 await page.evaluate(async({tables})=>{
  const open=indexedDB.open('portrait-studio-v1'),db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  try{
   const tx=db.transaction(['assets','images',...Object.keys(tables)],'readwrite');
   const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const assets=tx.objectStore('assets'),images=tx.objectStore('images');
   const a=assets.get('l2-source'),b=images.get('l2-source');
   const ids=['free','sibling','card','draft','target-source','dependency','pending','late','restored','merge','fault','class-only','new-white','new-decompose'];
   a.onsuccess=()=>{for(const id of ids){const row={...a.result,id,name:'同名合成图',createdAt:8};
    delete row.deletedAt;delete row.creationId;
    if(id==='class-only')row.categoryReverseMaterial={key:'unapproved-test-output',referenceOnly:false};
    if(id==='free'){row.creationId='free-work';row.kind='result';}
    assets.put(row);}};
   b.onsuccess=()=>{for(const id of ids)images.put({...b.result,id});};
   for(const [name,rows] of Object.entries(tables))for(const row of rows)tx.objectStore(name).put(row);
   await done;
  }finally{db.close();}
 },body);
}
// Schedule an independent connection just before the real six-store purge transaction.
async function interleave(kind,table,row,stores=['creations','assets','images','jobs','meta','cards']){
 await worker.evaluate(async({kind,table,row,stores})=>{
  const opened=indexedDB.open('portrait-studio-v1');
  const db=await new Promise((resolve,reject)=>{opened.onsuccess=()=>resolve(opened.result);opened.onerror=()=>reject(opened.error);});
  const original=IDBDatabase.prototype.transaction;
  self.l1Completed=undefined;
  IDBDatabase.prototype.transaction=function(names,mode,...rest){
   if(mode==='readwrite'&&Array.isArray(names)&&stores.every(x=>names.includes(x))){
    IDBDatabase.prototype.transaction=original;
    const tx=original.call(db,table,'readwrite');
    tx.objectStore(table).put(row);
    tx.oncomplete=()=>{self.l1Completed=kind;db.close();};
   }
   return original.call(this,names,mode,...rest);
  };
 },{kind,table,row,stores});
}
async function assertRace(kind,assetId,table,row,editExpected,rejectPattern){
 const before=await snapshot();
 await interleave(kind,table,row);
 const result=await send('asset.purge',{id:assetId});
 assert.equal(await worker.evaluate(()=>self.l1Completed),kind);
 const expected=structuredClone(before);
 const records=expected.tables[table],i=records.findIndex(current=>current.id===row.id);
 if(i>=0)records[i]=row;else records.push(row);
 records.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(editExpected)editExpected(expected);
 if(rejectPattern){assert.equal(result.ok,false);assert.match(result.error,rejectPattern);}else assert.equal(result.ok,true);
 const actual=await snapshot();assert.deepEqual(actual,expected);
 report.checks.push({case:kind,assetId,result,before:digest(before),expected:digest(expected),actual:digest(actual)});
}
try{
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');await ok('state');
 worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/background.js'));assert(worker);
 const bytes=await readFile(path.join(source,'collaboration/verification/p11-l2/scope/evidence-ae5a6d2/valid-v3.zip'));
 const archive=JSON.parse(strFromU8(unzipSync(bytes)['manifest.json']));
 report.fixtureSha256=sha(bytes);
 const {token}=await ok('backup.uploadBegin',{size:bytes.length});
 for(let offset=0;offset<bytes.length;offset+=524288)await ok('backup.uploadChunk',{token,offset,data:bytes.subarray(offset,offset+524288).toString('base64')});
 await ok('backup.inspect',{token});await ok('backup.import',{token,policy:'keep'});await ok('backup.release',{token});
 await seedRelations();
 const card=await ok('card.save',{card:{name:'合成引用',sourceIds:['card'],mainSourceId:'card'}});
 assert.equal(card.mainSourceId,'card');
 await ok('draft.save',{sourceId:'draft',prompt:'合成工作台正文'});
 const targetRequest={op:'create',operationId:crypto.randomUUID(),scope:{kind:'single'},sourceId:'target-source',name:'L1 已存草稿'};
 const targetReceipt=await ok('draft.target',{request:targetRequest});
 assert.equal(targetReceipt.operationId,targetRequest.operationId);assert.equal(targetReceipt.draftRevision,0);
 const mixed=['free','card','draft','target-source','dependency','pending','l2-asset-old','l2-asset-new','l2-source'];
 await ok('asset.update',{ids:mixed,patch:{deletedAt:true}});
 const checkReceipts=async()=>{
  for(const {request,receipt} of archive.seriesFinal.receipts){
   assert.deepEqual(await ok('series.finalSelection',{request:{op:'check',planId:request.planId,shotId:request.shotId,requestId:request.requestId}}),receipt);
  }
 };
 await checkReceipts();
 await page.reload();
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'我的资产',exact:true}).click();
 await page.getByRole('navigation',{name:'资产分类'}).getByRole('button',{name:'回收站',exact:true}).click();
 await page.getByText('全选筛选结果',{exact:true}).click();
 const selected=await page.locator('.asset-tile.selected').evaluateAll(xs=>xs.map(x=>x.dataset.assetId).sort());
 assert.deepEqual(selected,[...mixed].sort());
 await page.evaluate(()=>{
  const orig=chrome.runtime.sendMessage.bind(chrome.runtime);
  self.l1Calls=[];
  chrome.runtime.sendMessage=(msg,...args)=>{
   const p=orig(msg,...args);
   if(msg?.op==='asset.purge')p.then(reply=>self.l1Calls.push({id:msg.id,reply}));
   return p;
  };
 });
 const before=await snapshot();
 page.once('dialog',d=>d.dismiss());
 await page.getByRole('button',{name:'永久删除',exact:true}).click();
 assert.deepEqual(await snapshot(),before);assert.equal(await page.evaluate(()=>self.l1Calls.length),0);
 report.checks.push({case:'mixed-cancel',ids:selected,before:digest(before),after:digest(await snapshot())});
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'永久删除',exact:true}).click();
 await page.getByText(/已永久删除 1 张，8 张保留/).waitFor({timeout:12000});
 const calls=await page.evaluate(()=>self.l1Calls);
 assert.deepEqual(calls.map(c=>c.id).sort(),selected);assert.deepEqual(calls.filter(c=>c.reply.ok).map(c=>c.id),['free']);
 const expected=structuredClone(before);
 remove(expected,'images','free');remove(expected,'assets','free');remove(expected,'creations','free-work');
 expected.tables.jobs.find(j=>j.id==='free-job').resultIds=['sibling'];
 const actual=await snapshot();assert.deepEqual(actual,expected);
 await checkReceipts();
 const visible=(await ok('state')).assets.map(a=>a.id);assert(!visible.includes('free'));
 for(const item of selected.filter(x=>x!=='free'))assert(visible.includes(item));
 await page.screenshot({path:path.join(run,'工作台混批删除.png')});
 report.checks.push({case:'mixed-confirm',calls,before:digest(before),expected:digest(expected),after:digest(actual),
  targetReceipt,receiptIds:archive.seriesFinal.receipts.map(x=>x.request.requestId)});
 await ok('asset.update',{ids:['free'],patch:{favorite:true,collection:'已清除对象'}});
 assert.deepEqual(await snapshot(),actual);
 report.checks.push({case:'metadata-after-delete',after:digest(await snapshot())});
 await ok('asset.update',{ids:['late','restored','merge','fault'],patch:{deletedAt:true}});
 await assertRace('new-dependency','late','jobs',makeJob('late-child',[],{dependencies:[{kind:'white',jobId:'late-job'}]}),undefined,/引用/);
 const restored={...(await snapshot()).tables.assets.find(a=>a.id==='restored')};delete restored.deletedAt;
 await assertRace('concurrent-restore','restored','assets',restored,undefined,/变化/);
 const changed=makeJob('merge-job',['merge','sibling'],{stage:'另窗已核对',hidden:true,updatedAt:31});
 await assertRace('concurrent-unrelated-job-update','merge','jobs',changed,state=>{
  remove(state,'assets','merge');remove(state,'images','merge');state.tables.jobs.find(j=>j.id==='merge-job').resultIds=['sibling'];
 });
 const preAbort=await snapshot();
 await worker.evaluate(()=>{
  const orig=IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.delete=function(key){
   const result=orig.call(this,key);
   if(this.name==='images'&&key==='fault'){
    IDBObjectStore.prototype.delete=orig;const tx=this.transaction;
    result.addEventListener('success',()=>{self.l1Aborted=true;tx.abort();},{once:true});
   }
   return result;
  };
 });
 const aborted=await send('asset.purge',{id:'fault'});
 assert.equal(await worker.evaluate(()=>self.l1Aborted),true);
 assert.deepEqual(aborted,{ok:false,error:'资料库事务中断'});assert.deepEqual(await snapshot(),preAbort);
 await ok('asset.purge',{id:'fault'});const afterRetry=structuredClone(preAbort);
 remove(afterRetry,'assets','fault');remove(afterRetry,'images','fault');assert.deepEqual(await snapshot(),afterRetry);
 report.checks.push({case:'real-abort-and-retry',aborted,before:digest(preAbort),afterRollback:digest(preAbort),afterRetry:digest(afterRetry)});
 await checkReceipts();
 report.toolbar=await exerciseToolbar(ctx,page,'chrome-extension://'+id+'/index.html?standalone=1');
 for(const mode of ['existing-profile','ledger']){
  if(mode==='ledger')await ok('portraitLook.open',{schema:2});
  const state=await ok('state'),draft=state.draft,base=await snapshot();
  const valid=mode==='ledger'?'new-decompose':'new-white';
  const inputs={...state.prefs.quick.inputs,...draft.inputs};
  const attempts=[
   {...draft,sourceId:'class-only'},
   {...draft,inputs:{...inputs,extraSourceIds:['class-only']}},
   {...draft,inputs:{...inputs,decompose:true,decomposeId:valid,extraDecomposeIds:['class-only']}},
   {...draft,inputs:{...inputs,white:true,whiteId:valid,extraWhiteIds:['class-only']}},
   {...draft,inputs:{...inputs,sketch:true,sketchId:'class-only'}}
  ];
  for(const candidate of attempts){
   const refused=await send('draft.save',{...candidate,expectedDraft:draft,expectedReferenceVersion:state.referenceDraftVersion});
   assert.equal(refused.ok,false,JSON.stringify(refused));assert.match(refused.error,/分类素材/);
   assert.deepEqual(await snapshot(),base);
  }
  const recycled={...base.tables.assets.find(a=>a.id===valid),deletedAt:100};
  await interleave('chosen-recycled', 'assets',recycled,['assets','images','meta']);
  const candidate={...draft,inputs:{...inputs,white:true,whiteId:valid}};
  const rejected=await send('draft.save',{...candidate,expectedDraft:draft});
  assert.equal(await worker.evaluate(()=>self.l1Completed),'chosen-recycled');
  assert.equal(rejected.ok,false);assert.match(rejected.error,/不可用/);
  const expected=structuredClone(base);
  expected.tables.assets=expected.tables.assets.map(row=>row.id===valid?recycled:row);
  assert.deepEqual(await snapshot(),expected);
  await ok('asset.update',{ids:[valid],patch:{deletedAt:null}});
  const accepted=await ok('draft.save',{...candidate,expectedDraft:draft});
  assert.equal(accepted.saved,true);assert.equal((await ok('state')).draft.inputs.whiteId,valid);
  report.checks.push({case:'guard-new-reference-'+mode,mixedRefusals:attempts.length,
   racedId:valid,rejected,restoredSaved:accepted.saved,rollback:digest(expected)});
 }
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);report.passed=true;
}catch(err){report.error=String(err.stack??err);throw err;}
finally{
 await writeFile(path.join(run,'result.json'),JSON.stringify(report,null,2));
 await ctx.close();console.log(path.join(run,'result.json'));
}
