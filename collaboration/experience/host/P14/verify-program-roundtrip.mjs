import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rename} from 'node:fs/promises';
import path from 'node:path';
import {zipSync,unzipSync} from 'fflate';

const [oldPackage,currentExtension,outputParent]=process.argv.slice(2);
const root=await mkdtemp(path.join(outputParent,'program-roundtrip-'));
const profile=path.join(root,'profile');

const previousInfo=JSON.parse(await readFile(path.join(oldPackage,'build-info.json')));
assert.equal(previousInfo.commit,'82ec1f7c88c88d96b453fc0f1deac2726a323784');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function inventory(dir,prefix=''){
  const files={};
  for(const item of await readdir(dir,{withFileTypes:true})){
    const name=prefix+item.name;
    if(item.isDirectory())Object.assign(files,await inventory(path.join(dir,item.name),name+'/'));
    else {assert.ok(item.isFile());files[name]=await readFile(path.join(dir,item.name));}
  }
  return files;
}
const packs={previous:await inventory(path.join(oldPackage,'extension')),current:await inventory(currentExtension)};
for(const [name,bytes] of Object.entries(packs.previous))assert.equal(hash(bytes),previousInfo.extensionFiles[name],name);
assert.equal(Object.keys(packs.previous).length,Object.keys(previousInfo.extensionFiles).length);
const zip=zipSync(packs.current);
await writeFile(path.join(root,'candidate.zip'),zip);
const decoded=unzipSync(zip);
assert.deepEqual(Object.keys(decoded).sort(),Object.keys(packs.current).sort());
for(const [name,bytes] of Object.entries(decoded))assert.equal(hash(bytes),hash(packs.current[name]));
const id=previousInfo.extensionId;
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const report={candidateZip:hash(zip),fileCount:Object.keys(decoded).length,previousCommit:previousInfo.commit,id,launches:[]};
const frozen={id:'roundtrip-job',groupId:'roundtrip-group',kind:'white',status:'done',stage:'离线终态',createdAt:1,updatedAt:1,
 index:0,resultIds:[],snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'原任务手写正文',variables:{},preserve:[],
 preparation:{kind:'white',version:12345,instruction:'旧白模冻结正文',referencePolicy:'source-only'}}};
const draftText='同资料切版 · 合成草稿';
for(const [index,variant] of ['previous','current','previous','current'].entries()){
  const mount=path.join(root,'extension');
  const files=packs[variant];
  const manifest=JSON.parse(files['manifest.json']);
  assert.equal(hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]),id);
  const worker=files[manifest.background.service_worker];
  // Keep the production worker intact. Disable the native permission only in this test copy.
  manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
  const workerName=manifest.background.service_worker;



  for(const [name,bytes] of Object.entries(files)){
    const dest=path.join(mount,name);
    await mkdir(path.dirname(dest),{recursive:true});
    await writeFile(dest,bytes);
  }

  await writeFile(path.join(mount,'manifest.json'),JSON.stringify(manifest));
  // Switch only the offline profile's service-worker cache. Chromium otherwise reuses a
  // registration from the previous unpacked build even after its JS on disk has changed.
  if(index)await rename(path.join(profile,'Default','Service Worker'),path.join(root,'worker-cache-'+index));
  const ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
   args:['--disable-sync','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--load-extension='+mount,'--disable-extensions-except='+mount]});
  try{
    const outbound=[],errors=[];
    await ctx.route(/^https?:/i,r=>{outbound.push(r.request().method());return r.abort();});
    const page=await ctx.newPage();page.on('pageerror',err=>{errors.push(err.message);console.log('page error',err.message)});
    const startupDeadline=Date.now()+15000;
    while(true){
      try{await page.goto('chrome-extension://'+id+'/index.html?standalone=1');break;}
      catch(error){if(Date.now()>startupDeadline||!String(error).includes('ERR_BLOCKED_BY_CLIENT'))throw error;}
      await new Promise(r=>setTimeout(r,150));
    }
    const rpc=(op,fields={})=>page.evaluate(async msg=>{
      const result=await chrome.runtime.sendMessage({portraitStudio:1,...msg});if(!result.ok)throw Error(result.error);return result.data;
    },{op,...fields});
    const getState=()=>rpc('state');


    const workerInstance=ctx.serviceWorkers().find(w=>w.url().endsWith('/'+workerName))||await ctx.waitForEvent('serviceworker',{timeout:15000});
    assert.equal(await workerInstance.evaluate(()=>chrome.runtime.onMessage.hasListeners()),true);
    const before=await Promise.race([getState(),new Promise((_,reject)=>setTimeout(()=>reject(Error('State RPC timed out')),10000))]);
    const lookup=()=>rpc('categoryReverse.request',{request:{op:'asset-trace',assetId:'absent-offline-asset'}});
    if(variant==='current')assert.equal(await lookup(),null);
    else await assert.rejects(lookup,/不支持/);
    const actualHashes=await page.evaluate(async names=>{
      const hashes={};
      for(const name of names){
        const response=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});
        if(!response.ok)throw Error('缺少程序文件 '+name);
        const bytes=await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
        hashes[name]=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
      }
      return hashes;
    },Object.keys(files).filter(name=>name!=='manifest.json'));
    for(const [name,digest] of Object.entries(actualHashes))assert.equal(digest,hash(files[name]),name);
    if(!index){
      await rpc('draft.save',{...before.draft,prompt:draftText,expectedDraft:before.draft});
      await page.evaluate(job=>new Promise((resolve,reject)=>{
        const opening=indexedDB.open('portrait-studio-v1');opening.onerror=()=>reject(opening.error);
        opening.onsuccess=()=>{const db=opening.result;const tx=db.transaction('jobs','readwrite');tx.objectStore('jobs').put(job);
          tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error);};
      }),frozen);
    }
    const state=await getState();
    assert.deepEqual(state.jobs.find(j=>j.id===frozen.id),frozen);
    assert.equal(state.draft.prompt,draftText);
    assert.equal(state.jobs.length,1);
    if(variant==='current'){
      const button=name=>page.getByRole('button',{name,exact:true});
      await button('专业库').click();
      await button('打开方案库').click();
      await button('只读预检').first().click();
      const reader=page.getByRole('region',{name:'配方只读预检'});await reader.waitFor();
      await reader.getByText('查看原始指令').click();
      assert.ok((await reader.locator('pre').first().innerText()).trim());
      await button('本地预检正文').click();
      assert.ok(await reader.getByRole('region',{name:'预检正文'}).count()||await reader.getByRole('alert').count());
      const after=await getState();
      assert.deepEqual(after.draft,state.draft);assert.deepEqual(after.templates,state.templates);assert.deepEqual(after.jobs,state.jobs);
    }
    const runtime=await page.evaluate(()=>({id:chrome.runtime.id,version:chrome.runtime.getManifest().version,worker:chrome.runtime.getManifest().background.service_worker}));
    assert.equal(runtime.worker,workerName);assert.equal(runtime.id,id);
    assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
    report.launches.push({variant,...runtime,workerSha:hash(worker),verifiedResources:Object.keys(actualHashes).length,frozenPreserved:true,jobCount:1,nativeEnabled:false,externalRequests:0});
  }finally{await ctx.close();}
}
await writeFile(path.join(root,'verification.json'),JSON.stringify(report,null,2));
console.log(root,JSON.stringify(report));
