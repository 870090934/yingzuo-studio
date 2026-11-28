import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,copyFile,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [newProof,oldProof,laboratory,...flags]=process.argv.slice(2);
assert.ok(newProof&&oldProof&&laboratory&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
const root=resolve(laboratory);
assert.match(root,/^D:\\/iu);
await mkdir(root,{recursive:true});
const run=await mkdtemp(join(root,'chrome-'));
const here=dirname(fileURLToPath(import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/u,''));
const our=await json(newProof),old=await json(oldProof);
assert.equal(old.commit,'87329041be1d60fcc1386545abedf6ee3474023f');
assert.match(our.commit,/^[\da-f]{40}$/u);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const dependencies=createRequire(join(our.source,'package.json'));
const {zipSync,unzipSync,strFromU8,strToU8}=dependencies('fflate');
const report={candidate:our.commit,oldReader:{commit:old.commit,productVersion:old.version},sessions:[],cases:{},archives:{}};
const browsers=[];

async function launch(proof,stage,testEntry=false){
 const mount=join(run,stage),profile=join(run,stage+'-profile');
 await cp(proof.extension,mount,{recursive:true});
 const manifest=await json(join(mount,'manifest.json'));
 assert.equal(manifest.version,proof.version);
 const workerFile=manifest.background.service_worker;
 assert.equal(sha(await readFile(join(mount,workerFile))),proof.worker);
 assert.equal(sha(await readFile(join(mount,'ui.js'))),proof.ui);
 const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,hex=>'abcdefghijklmnop'[parseInt(hex,16)]);
 manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
 await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
 if(testEntry){
  const test=join(our.source,'collaboration/verification/p11-l2/scope');
  await mkdir(test,{recursive:true});
  await copyFile(join(here,'store-zip-probe.ts'),join(test,'store-zip-probe.ts'));
  const {build}=dependencies('esbuild');
  await build({absWorkingDir:our.source,stdin:{
   contents:"import {runL2,runOrdinaryZipRaces,runP06ArchiveOrigins} from './store-zip-probe.ts'; Object.assign(window,{runL2,runOrdinaryZipRaces,runP06ArchiveOrigins});",
   resolveDir:test},
   outfile:join(mount,'scope-probe.js'),target:'chrome120',platform:'browser',bundle:true,format:'esm'});
  await writeFile(join(mount,'scope-probe.html'),'<!doctype html><meta charset=utf-8><script type=module src=scope-probe.js></script>');
 }
 const browser=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROMIUM_PATH,headless:true,
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
   '--disable-extensions-except='+mount,'--load-extension='+mount]});
 browsers.push(browser);
 const session={stage,commit:proof.commit,version:manifest.version,browser:browser.browser().version(),worker:proof.worker,ui:proof.ui,
  requests:[],errors:[]};report.sessions.push(session);
 browser.on('request',request=>{if(/^https?:/.test(request.url()))session.requests.push(new URL(request.url()).origin);});
 browser.on('page',page=>{
  page.on('pageerror',error=>session.errors.push(error.message));
  page.on('websocket',socket=>session.requests.push(new URL(socket.url()).origin));
 });
 await browser.route(/^https?:/,route=>route.abort());
 const page=await browser.newPage(),origin='chrome-extension://'+id+'/';
 await page.goto(origin+'index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});
 const worker=browser.serviceWorkers().find(item=>item.url()===origin+workerFile)??await browser.waitForEvent('serviceworker',
  {predicate:item=>item.url()===origin+workerFile,timeout:15000});
 assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().permissions.includes('nativeMessaging')),false);
 const hashes=await page.evaluate(async paths=>Promise.all(paths.map(async file=>{
  const bytes=await (await fetch(chrome.runtime.getURL(file),{cache:'no-store'})).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 })),[workerFile,'ui.js']);
 assert.deepEqual(hashes,[proof.worker,proof.ui]);
 const rpc=(op,args={})=>page.evaluate(message=>chrome.runtime.sendMessage(message),{portraitStudio:1,op,...args});
 const okay=async (op,args={})=>{const reply=await rpc(op,args);assert.equal(reply.ok,true,reply.error);return reply.data;};
 await okay('state');
 const snapshot=()=>page.evaluate(async ()=>{
  const db=await new Promise((resolve,reject)=>{const open=indexedDB.open('portrait-studio-v1',1);
   open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  try{
   const values=await Promise.all(Array.from(db.objectStoreNames).map(name=>new Promise((resolve,reject)=>{
    const request=db.transaction(name).objectStore(name).getAll();
    request.onsuccess=()=>resolve([name,request.result]);request.onerror=()=>reject(request.error);
   })));
   const rows=Object.fromEntries(values);
   const blobHash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),
    value=>value.toString(16).padStart(2,'0')).join('');
   rows.images=await Promise.all(rows.images.map(async image=>({id:image.id,
    blob:await blobHash(image.blob),thumb:await blobHash(image.thumb)})));
   return {rows,settings:await chrome.storage.local.get(['draft','prefs','colorRevision'])};
  }finally{db.close();}
 });
 async function apply(bytes,action,policy){
  const {token}=await okay('backup.uploadBegin',{size:bytes.length});
  try {
   for(let offset=0;offset<bytes.length;offset+=32768){
    const chunk=bytes.subarray(offset,offset+32768);
    await okay('backup.uploadChunk',{token,offset,data:chunk.toString('base64')});
   }
   return await rpc('backup.'+action,{token,...(policy?{policy}:{}),restorePreferences:false});
  }finally{await okay('backup.release',{token});}
 }
 async function exportZip(){
  const {token,total}=await okay('backup.export',{scope:{type:'all'}});
  try{
   const chunks=[];
   for(let offset=0;offset<total;){
    const part=await okay('backup.downloadChunk',{token,offset});
    const chunk=Buffer.from(part.data,'base64');
    assert.equal(part.nextOffset-offset,chunk.length);
    chunks.push(chunk);offset=part.nextOffset;
   }
   return Buffer.concat(chunks,total);
  }finally{await okay('backup.release',{token});}
 }
 return {browser,page,origin,session,rpc,okay,snapshot,apply,exportZip};
}

async function test(name,fn){
 try{report.cases[name]={passed:true,...await fn()};}
 catch(error){report.cases[name]={passed:false,error:error.message};}
}
try{
 const current=await launch(our,'candidate',true);
 const page=await current.browser.newPage();
 await page.goto(current.origin+'scope-probe.html');
 await page.waitForFunction(()=>typeof window.runL2==='function');
 const mixed=flags.includes('--origins-and-mixed-zip');
 if(flags.includes('--ordinary-zip-only')||mixed){
  report.scope=mixed?'G-04 S1/S5 provenance and v3 with an ordinary work':'G-04 ordinary v1/v2 race, no seriesFinal sidecar';
  const frozen=join(here,'evidence-ae5a6d2');
  const previousReport=await json(join(frozen,'scope-browser.json'));
  const inputs=[];
  for(const version of mixed?[1,2,3]:[1,2]){
   const file=join(frozen,'valid-v'+version+'.zip'),bytes=await readFile(file);
   const digest=sha(bytes);
   assert.equal(digest,previousReport.archives[version].sha256);
   report.archives[version]={file,size:bytes.length,sha256:digest};
   inputs.push({version,data:bytes.toString('base64')});
  }
  const output=await page.evaluate(async ({inputs,mixed})=>{
   if(!mixed)return {cases:await window.runOrdinaryZipRaces(inputs),fixtures:{}};
   const fixtures={};
   const ordinary=await window.runP06ArchiveOrigins(inputs.filter(item=>item.version!==3),fixtures);
   const withFormalHistory=await window.runOrdinaryZipRaces(inputs.filter(item=>item.version===3),fixtures);
   return {cases:{...ordinary,...withFormalHistory},fixtures};
  },{inputs,mixed});
  Object.assign(report.cases,output.cases);
  if(mixed)report.derivedArchives={};
  for(const [name,archive] of Object.entries(output.fixtures)){
   assert.match(name,/^[a-z0-9-]+$/);
   const bytes=Buffer.from(archive.data,'base64'),file=join(run,name+'.zip');
   assert.equal(sha(bytes),archive.sha256);
   await writeFile(file,bytes);report.derivedArchives[name]={file,size:bytes.length,sha256:archive.sha256};
  }
  for(const original of Object.values(report.archives))assert.equal(sha(await readFile(original.file)),original.sha256);
 }else{
 const probe=await page.evaluate(expectReadableAbort=>window.runL2(expectReadableAbort),flags.includes('--expect-readable-abort'));
 Object.assign(report.cases,probe.cases);
 const files={};
 for(const [version,archive] of Object.entries(probe.archives)){
  const bytes=Buffer.from(archive.bytes,'base64'),file=join(run,'valid-v'+version+'.zip');
  assert.equal(sha(bytes),archive.sha256);assert.equal(bytes.length,archive.size);
  await writeFile(file,bytes);files[version]=file;
  report.archives[version]={file,size:archive.size,sha256:archive.sha256};
 }
 assert.equal(Object.keys(files).length,3);
 const read=version=>readFile(files[version]);
 const previous=await launch(old,'old-actual-reader');
 for(const version of [1,2]){
  await test('G-04-old-reader-valid-v'+version,async()=>{
   const bytes=await read(version),shaBefore=sha(bytes);
   const inspect=await previous.apply(bytes,'inspect');
   assert.equal(inspect.ok,true,inspect.error);
   const policy=version===1?'keep':'copy';
   const before=await previous.snapshot();
   const applied=await previous.apply(bytes,'import',policy);
   assert.equal(applied.ok,true,applied.error);
   const after=await previous.snapshot();
   const knownOld=after.rows.creations.filter(row=>row.createdAt===1);
   assert.equal(after.rows.creations.length,before.rows.creations.length+2);
   assert.ok(knownOld.length>=1&&knownOld.every(row=>Array.isArray(row.actualReferenceIds)&&row.actualReferenceIds.length===0));
   if(version===1)assert.ok(knownOld.some(row=>row.id==='old'));
   if(version===2)assert.ok(knownOld.some(row=>row.id!=='old'));
   const {id,assetId}=knownOld.find(row=>version===1?row.id==='old':row.id!=='old');
   const entries=unzipSync(bytes),expectedOldHash=sha(entries['images/l2-asset-old.bin']);
   assert.equal(after.rows.images.find(image=>image.id===assetId)?.blob,expectedOldHash);
   assert.equal(sha(await read(version)),shaBefore);
   return {policy,oldReaderVersion:previous.session.version,knownEmptyPreserved:true,creationId:id,
    counts:applied.data,archiveSha256:shaBefore,oldImageSha256:expectedOldHash};
  });
 }
 await test('G-04-old-reader-rejects-v3-without-downgrade',async()=>{
  const bytes=await read(3),before=await previous.snapshot(),messages=[];
  for(const [action,policy] of [['inspect'],['import','keep'],['import','copy']]){
   const reply=await previous.apply(bytes,action,policy);
   assert.equal(reply.ok,false);
   assert.match(reply.error,/支持|版本/);
   messages.push({action,...(policy?{policy}:{}),error:reply.error});
   assert.deepEqual(await previous.snapshot(),before);
  }
  assert.equal(sha(await read(3)),report.archives[3].sha256);
  return {actualWorkBenchRpc:true,noWritableFallback:true,allTablesAndPreferencesUnchanged:true,messages};
 });
 for(const [name,value,expected] of [['unknown',undefined,'BACKUP_ARCHIVED_REFERENCES_UNKNOWN'],
   ['invalid',null,'BACKUP_ARCHIVED_REFERENCES_INVALID']]){
  await test('G-04-workbench-rpc-'+name,async()=>{
   const entries=unzipSync(await read(1)),m=JSON.parse(strFromU8(entries['manifest.json']));
   const creation=m.creations.find(row=>row.id==='old');
   creation.actualReferenceIds=value;
   entries['manifest.json']=strToU8(JSON.stringify(m));
   const bytes=Buffer.from(zipSync(entries));
   const before=await current.snapshot(),cases=[];
   for(const [mode,policy] of [['inspect'],['import','keep'],['import','copy']]){
    const reply=await current.apply(bytes,mode,policy);
    assert.equal(reply.ok,false);assert.equal(reply.errorCode,expected,reply.error);
    assert.deepEqual(await current.snapshot(),before);
    cases.push({mode,policy,errorCode:reply.errorCode});
   }
   return {actualWorkbenchRpc:true,bytesSha256:sha(bytes),allTablesAndPreferencesUnchanged:true,cases};
  });
 }
 await test('G-04-workbench-v3-real-transfer-and-old-receipt',async()=>{
  const bytes=await read(3);
  const manifest=JSON.parse(strFromU8(unzipSync(bytes)['manifest.json']));
  const original=manifest.seriesFinal.receipts.find(row=>row.request.requestId==='l2-first-confirmation');
  assert.ok(original);
  const adopted=await current.apply(bytes,'import','keep');
  assert.equal(adopted.ok,true,adopted.error);
  const readReceipt=await current.okay('series.finalSelection',{request:{op:'check',planId:original.request.planId,
   shotId:original.request.shotId,requestId:original.request.requestId}});
  assert.deepEqual(readReceipt,original.receipt);
  const before=await current.snapshot();
  assert.deepEqual(await current.okay('series.finalSelection',{request:original.request}),original.receipt);
  assert.deepEqual(await current.snapshot(),before);
  const outgoing=await current.exportZip(),outgoingFiles=unzipSync(outgoing);
  const outgoingManifest=JSON.parse(strFromU8(outgoingFiles['manifest.json']));
  assert.equal(outgoingManifest.schema,3);
  assert.deepEqual(outgoingManifest.seriesFinal,manifest.seriesFinal);
  assert.equal(sha(outgoingFiles['images/l2-asset-old.bin']),sha(unzipSync(bytes)['images/l2-asset-old.bin']));
  const transfer=join(run,'workbench-v3-roundtrip.zip');await writeFile(transfer,outgoing);
  return {archivedRestored:true,oldReceiptAndReplayExact:true,writeOnReplay:false,exportSha256:sha(outgoing),newArchive:transfer};
 });
 await test('G-02-workbench-codes-preserve-old-detail-and-unrelated-trash',async()=>{
  const pixel=await current.page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=3;canvas.height=2;
   const context=canvas.getContext('2d');context.fillStyle='#4b7390';context.fillRect(0,0,3,2);
   return canvas.toDataURL('image/png');
  });
  const id=(await current.okay('asset.add',{name:'合成未使用回收项',dataUrl:pixel,setDraft:false})).id;
  await current.okay('asset.update',{ids:[id],patch:{deletedAt:112}});
  const baseline=await current.snapshot();
  const legacy=baseline.rows.creations.find(creation=>creation.id==='old');
  assert.ok(legacy);
  const writeFixture=value=>current.page.evaluate(async value=>{
   const db=await new Promise((resolve,reject)=>{const open=indexedDB.open('portrait-studio-v1',1);
    open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
   try{await new Promise((resolve,reject)=>{
    const tx=db.transaction('creations','readwrite');tx.objectStore('creations').put(value);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
   });}finally{db.close();}
  },value);
  const missing={...legacy};delete missing.actualReferenceIds;
  const codes=[];
  for(const [row,purgeCode,zipCode] of [
   [missing,'ARCHIVED_REFERENCES_UNKNOWN','BACKUP_ARCHIVED_REFERENCES_UNKNOWN'],
   [{...legacy,actualReferenceIds:[null]},'ARCHIVED_REFERENCES_INVALID','BACKUP_ARCHIVED_REFERENCES_INVALID'],
  ]){
   await writeFixture(row);
   const before=await current.snapshot();
   const purge=await current.rpc('asset.purge',{id});
   assert.equal(purge.ok,false);assert.equal(purge.errorCode,purgeCode,purge.error);
   const backup=await current.rpc('backup.export',{scope:{type:'all'}});
   assert.equal(backup.ok,false);assert.equal(backup.errorCode,zipCode,backup.error);
   const visible=(await current.okay('state')).creations.find(creation=>creation.id==='old');
   assert.ok(visible,'old creation must remain readable');
   assert.deepEqual(await current.snapshot(),before);
   codes.push({purge:purge.errorCode,export:backup.errorCode});
  }
  await writeFixture(legacy);
  const removed=await current.rpc('asset.purge',{id});assert.equal(removed.ok,true,removed.error);
  const after=await current.snapshot();
  assert.equal(after.rows.assets.some(asset=>asset.id===id),false);
  assert.equal(after.rows.images.some(image=>image.id===id),false);
  assert.deepEqual(after.rows.creations.find(creation=>creation.id==='old'),legacy);
  return {actualWorkbenchRpc:true,legacyDetailReadable:true,knownEmptyNormalPurge:true,codes};
 });
 }
 for(const session of report.sessions){assert.deepEqual(session.requests,[]);assert.deepEqual(session.errors,[]);}
}catch(error){
 report.failure={error:error.message,stack:error.stack?.split('\n').slice(1,5)};
}finally{
 await Promise.all(browsers.map(browser=>browser.close()));
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
}
if(report.failure||Object.values(report.cases).some(row=>!row.passed))process.exitCode=1;
