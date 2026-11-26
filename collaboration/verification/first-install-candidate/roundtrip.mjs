import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile,lstat,readdir} from 'node:fs/promises';
import {join,basename,resolve} from 'node:path';
import {candidateRoot,canonical,hash,livePrograms,safeChild,verifyZip} from './artifact-checks.mjs';
import {openCandidate} from './launch.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const root=await candidateRoot(process.argv[2]), source=basename(root);
const packagingOnly=process.argv[3]==='--packaging-rehearsal';
const tag=new Date().toISOString().replaceAll(':','-').replaceAll('.','-');
const profile=await safeChild(root,'profile',true);
const evidence=await safeChild(root,'verification/roundtrip-'+tag,true);
await mkdir(evidence,{recursive:true});
const knownId='njiggaadepdfngcneidcciogcaiacpnc';
const checks=JSON.parse(await readFile(await canonical(join(root,'hashes.json')),'utf8'));
assert.equal(checks.schema,1);
assert.equal(checks.sourceSha,source);
assert.equal(checks.extensionId,knownId);
for(const [name,variant] of [['启动隔离工作台','current'],['回退到隔离旧版','previous']]){
 const link=await readFile(await safeChild(root,name+'.cmd'),'utf8');
 assert.match(link,new RegExp('^powershell\\.exe[^\\r\\n]+-File "%~dp0start\\.ps1" '+variant+'\\s*$','im'));
}
const before=await livePrograms();
const artifacts={};
for(const label of ['previous','current']){
  const entry=checks.variants[label], dir=await safeChild(root,label+'/extension'), zip=await safeChild(root,label+'.zip');
  assert.equal(resolve(root,entry.extensionPath),dir);
  assert.equal(resolve(root,entry.zip),zip);
  assert.match(entry.sourceSha,/^[a-f0-9]{40}$/);
  const disk=await verifyZip(zip,dir);
  assert.equal(disk.zipHash,entry.zipSha256);
  assert.deepEqual(disk.inventory,entry.files);
  assert.equal(disk.manifestVersion,entry.version);
  assert.equal(disk.id,knownId);
  artifacts[label]={dir,version:entry.version,sha:entry.sourceSha,zip:disk.zipHash,files:disk.inventory};
}
assert.equal(artifacts.current.sha,source);
assert.notEqual(artifacts.previous.version,artifacts.current.version);
let contents=[];
try{contents=await readdir(profile);}catch(e){if(e.code!=='ENOENT')throw e;}
assert.deepEqual(contents,[],'Fresh rehearsal must start with an empty candidate-only profile');
await mkdir(profile,{recursive:true});
await canonical(profile);

async function rpc(page,message){
 const response=await page.evaluate(async m=>{
   let timer;
   const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('后台操作超时 '+m.op)),6000);});
   try{return await Promise.race([chrome.runtime.sendMessage({portraitStudio:1,...m}),deadline]);}
   finally{clearTimeout(timer);}
 },message);
 assert.ok(response?.ok,'Rejected '+message.op+': '+response?.error);
 return response.data;
}

async function screenshot(page,path,width,height){
 const session=await page.context().newCDPSession(page);
 try{
   const data=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:true,
     clip:{x:0,y:0,width,height,scale:1}});
   const bytes=Buffer.from(data.data,'base64');
   assert.equal(bytes.readUInt32BE(16),width);assert.equal(bytes.readUInt32BE(20),height);
   await writeFile(path,bytes);
 }finally{await session.detach();}
}

async function fixture(page){
 const clean=await rpc(page,{op:'state'});
 assert.deepEqual([clean.assets.length,clean.cards.length,clean.jobs.length,clean.creations.length],[0,0,0,0]);
 const [portrait,photo]=await page.evaluate(()=>[18,96].map(g=>{
   const c=document.createElement('canvas');c.width=12;c.height=16;const ctx=c.getContext('2d');
   ctx.fillStyle='rgb(32,'+g+',205)';ctx.fillRect(0,0,12,16);return c.toDataURL('image/png');
 }));
 const a=await rpc(page,{op:'asset.add',dataUrl:portrait,name:'升级验证·合成身份色块',setDraft:false});
 const b=await rpc(page,{op:'asset.add',dataUrl:photo,name:'升级验证·合成旧作品',setDraft:false});
 const card=await rpc(page,{op:'card.save',card:{name:'候选·合成人物',sourceIds:[a.id],mainSourceId:a.id,referenceAssetIds:[a.id]}});
 const text='候选升级复验的合成草稿。';
 assert.equal((await rpc(page,{op:'draft.save',sourceId:a.id,prompt:text,inputs:{identity:true,source:true,recipe:true,decompose:false,white:false}})).saved,true);
 // Seed a declared synthetic historical result, outside the dispatcher. No job can execute.
 const records=await page.evaluate(async({card,assetId,sourceId,text})=>{
   const db=await new Promise((ok,no)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
   const tx=db.transaction(['jobs','assets','creations'],'readwrite'),jobId='roundtrip-seed-job',creationId='roundtrip-seed-creation';
   const snapshot={mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:text,variables:{},preserve:[],identity:{cardId:card.id,name:card.name,description:'',referenceIds:[sourceId]}};
   const now=1;
   tx.objectStore('jobs').add({id:jobId,groupId:'roundtrip-seed-group',kind:'generate',status:'done',stage:'合成历史夹具',snapshot,index:0,createdAt:now,updatedAt:now,resultIds:[assetId]});
   tx.objectStore('creations').add({id:creationId,assetId,jobId,createdAt:now,snapshot,prompt:text,actualReferenceIds:[sourceId]});
   const s=tx.objectStore('assets'),get=s.get(assetId);
   get.onsuccess=()=>s.put({...get.result,kind:'result',creationId});
   await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error);tx.onerror=()=>no(tx.error);});
   db.close();return {jobId,creationId};
 },{card,assetId:b.id,sourceId:a.id,text});
 return {card,assetId:b.id,sourceId:a.id,portrait,photo,text,...records};
}
async function readFixture(page,seed){
 const s=await rpc(page,{op:'state'});
 assert.deepEqual(s.cards,[seed.card]);
 assert.equal(s.draft.prompt,seed.text);
 assert.equal(s.draft.sourceId,seed.sourceId);
 const c=s.creations.find(c=>c.id===seed.creationId), j=s.jobs.find(j=>j.id===seed.jobId);
 assert.equal(c?.assetId,seed.assetId);assert.deepEqual(c?.actualReferenceIds,[seed.sourceId]);
 assert.equal(j?.status,'done');assert.equal(j.snapshot.identity.cardId,seed.card.id);
 assert.equal(s.jobs.length,1);
 const photo=(await rpc(page,{op:'asset.get',id:seed.assetId})).url;
 const portrait=(await rpc(page,{op:'asset.get',id:seed.sourceId})).url;
 assert.equal(photo,seed.photo);
 assert.equal(portrait,seed.portrait);
 return {cardId:seed.card.id,photoId:c.assetId,historyJobId:j.id,draft:s.draft.prompt,
   photoSha256:hash(Buffer.from(photo.split(',')[1],'base64')),portraitSha256:hash(Buffer.from(portrait.split(',')[1],'base64'))};
}

const seen=[],screenshots=[];
let seed,sessionFromFirstInstall;
async function stage(label,position) {
 const {dir,version,files}=artifacts[label], phase=position+'-'+label;
 const {context,browser,pid,close}=await openCandidate(chromium,root,label);
 const outbound=[],errors=[];
 context.on('request',req=>{if(/^https?:/i.test(req.url()))outbound.push(req.url());});
 const watch=p=>{p.on('websocket',socket=>outbound.push(socket.url()));p.on('pageerror',e=>errors.push(e.message));};
 context.pages().forEach(watch); context.on('page',watch);
 await context.route(/^https?:/i,r=>r.abort());
 try{
  const manager=await context.newPage();
  await manager.goto('chrome://extensions/');
  const supplied=await manager.evaluate(async id=>(await chrome.developerPrivate.getExtensionsInfo()).filter(item=>item.id===id).map(item=>({path:item.path,version:item.version,enabled:item.state==='ENABLED'})),knownId);
  assert.equal(supplied.length,1);
  const ext=supplied[0];
  await manager.close();
  assert.equal(await canonical(ext.path),await canonical(dir));
  assert.equal(ext.version,version);assert.equal(ext.enabled,true);
  // The shipped launcher opens the real extension URL directly. This also wakes a dormant MV3 worker.
  const wanted='chrome-extension://'+knownId+'/index.html?standalone=1';
  const limit=Date.now()+12000;
  let startup;
  while(!startup&&Date.now()<limit){startup=context.pages().find(p=>p.url()===wanted);if(!startup)await new Promise(r=>setTimeout(r,70));}
  assert.ok(startup,'Actual isolated launcher did not open the workbench URL');
  await startup.getByRole('navigation',{name:'工作台导航'}).waitFor();
  await rpc(startup,{op:'state'});
  const page=startup;
  const sw=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'+knownId+'/'))||
    await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'+knownId+'/'),timeout:15000});
  assert.equal(await sw.evaluate(()=>chrome.runtime.getManifest().version),version);
  assert.equal(new URL(sw.url()).pathname,'/'+await sw.evaluate(()=>chrome.runtime.getManifest().background.service_worker));
  await page.setViewportSize({width:1340,height:880});
  await page.getByRole('navigation',{name:'工作台导航'}).waitFor();
  const loaded=await page.evaluate(async files=>{
    const actual={};
    for(const name of files){
      const response=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});if(!response.ok)throw Error('Missing '+name);
      const bytes=await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
      actual[name]=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
    }
    return actual;
  },Object.keys(files));
  assert.deepEqual(loaded,files,'Browser resource bytes do not match zipped candidate');
  if(!seed)seed=await fixture(page);
  const data=await readFixture(page,seed);
  const toggle=page.getByRole('button',{name:/^(?:展开|打开)?创作助手$/});
  const hasAssistant=await toggle.count()>0;
  let authorization;
  if(label==='previous'){
    assert.equal(hasAssistant,false,'Baseline UI unexpectedly shows the new panel');
    const oldHost=await page.evaluate(()=>chrome.runtime.sendMessage({portraitStudio:1,op:'agent.open'}));
    assert.equal(oldHost?.ok,false,'Baseline service worker unexpectedly serves the new session RPC');
    assert.match(oldHost.error,/不支持的操作/);
    authorization={baselineRejectedSession:true};
  }
  if(label==='current'&&!packagingOnly){
    await toggle.waitFor({timeout:8000});await toggle.focus();await page.keyboard.press('Enter');
    await page.getByRole('heading',{name:'创作助手',exact:true}).waitFor();
    await page.bringToFront();await screenshot(page,join(evidence,phase+'-workbench.png'),1340,880);screenshots.push(phase+'-workbench.png');
    await page.keyboard.press('Escape');
    await toggle.waitFor();assert.equal(await toggle.evaluate(b=>b===document.activeElement),true);
    await page.setViewportSize({width:390,height:750});await toggle.focus();await page.keyboard.press('Space');
    await page.getByRole('heading',{name:'创作助手',exact:true}).waitFor();
    await screenshot(page,join(evidence,phase+'-narrow.png'),390,750);screenshots.push(phase+'-narrow.png');
    await page.keyboard.press('Escape');await toggle.waitFor();
    assert.equal((await rpc(page,{op:'state'})).draft.prompt,seed.text);
    const call=sessionId=>rpc(page,{op:'agent.read',sessionId,request:{tool:'list_capabilities'}});
    if(sessionFromFirstInstall){
      const stale=await call(sessionFromFirstInstall);
      assert.equal(stale.ok,false);assert.equal(stale.code,'DENIED');
    }
    const opened=await rpc(page,{op:'agent.open'});
    assert.ok(opened.sessionId);assert.equal(opened.generation,'BLOCKED_MAPPING');
    assert.equal((await call(opened.sessionId)).ok,true);
    const gate=await rpc(page,{op:'agent.taskPrepare',sessionId:opened.sessionId});
    assert.deepEqual(gate,{ok:false,reason:'BLOCKED_MAPPING'});
    assert.equal((await rpc(page,{op:'state'})).jobs.length,1);
    authorization={freshSessionRead:true,generation:opened.generation,taskPrepare:gate,queued:0,priorSessionDenied:!!sessionFromFirstInstall};
    if(!sessionFromFirstInstall) sessionFromFirstInstall=opened.sessionId;
  }
  assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
  seen.push({phase,version,extensionId:knownId,loadedPath:ext.path,launcher:'start.ps1 '+label,probeBrowserPid:pid,
    workerScript:sw.url(),action:'start.ps1 startup URL',url:page.url(),hasAssistant,
    verifiedBrowserResources:Object.keys(loaded).length,data,authorization,browser:browser.version(),
    networkWindow:'after debugger attachment',requestAttempts:outbound,pageErrors:errors});
 }catch(error){
  const workbench=context.pages().find(p=>p.url().startsWith('chrome-extension://'+knownId+'/'));
  const workerScripts=context.serviceWorkers().map(w=>w.url());
  const detail={phase,workerScripts,pageErrors:errors,requestAttempts:outbound,reason:String(error),
    body:workbench?(await workbench.locator('body').innerText().catch(()=>'')).slice(0,300):null};
  await writeFile(join(evidence,phase+'-failed.json'),JSON.stringify(detail,null,2)+'\n');
  throw error;
 }finally{await close();}
}
try{
 for(const [i,label] of ['previous','current','previous','current'].entries()) await stage(label,i+1);
 const after=await livePrograms();
 assert.deepEqual(before,after,'Live program changed during isolated check');
 const report={source,profile,packagingOnly,variants:Object.fromEntries(Object.entries(artifacts).map(([label,a])=>[label,{sha:a.sha,zipSha256:a.zip,version:a.version,files:Object.keys(a.files).length}])),
   beforeLivePrograms:before,afterLivePrograms:after,stages:seen,screenshots};
 await writeFile(join(evidence,'results.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({evidence,source,liveCount:before.count,liveDigest:after.digest,stages:seen.map(v=>({phase:v.phase,version:v.version,resources:v.verifiedBrowserResources}))},null,2));
}catch(e){
 await writeFile(join(evidence,'failed.json'),JSON.stringify({source,passedStages:seen,error:String(e),liveReadback:await livePrograms()},null,2)+'\n');
 throw e;
}

