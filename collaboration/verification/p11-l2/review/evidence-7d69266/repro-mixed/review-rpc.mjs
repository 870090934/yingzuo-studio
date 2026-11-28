import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp, mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';

const [source, resultDir, sha, mode] = process.argv.slice(2);
assert.match(sha, /^[0-9a-f]{40}$/);
assert.match(path.resolve(resultDir), /^D:\\YingzuoStudio\\verification\\p11-l2-independent-/i);
const baseline = mode === 'baseline';
const hash = data => createHash('sha256').update(data).digest('hex');
await mkdir(resultDir, {recursive:true});
const run = await mkdtemp(path.join(resultDir,'chromium-'));
const extension = path.join(run,'extension');
await cp(path.join(source,'dist/extension'), extension,{recursive:true});
const manifestPath = path.join(extension,'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath,'utf8'));
manifest.permissions = manifest.permissions.filter(p => p !== 'nativeMessaging');
manifest.host_permissions = [];
manifest.content_scripts = [];
await writeFile(manifestPath,JSON.stringify(manifest));
const id = hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context = await chromium.launchPersistentContext(path.join(run,'profile'),{
  executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
        '--disable-extensions-except='+extension,'--load-extension='+extension]
});
const report = {sha,baseline,chromium:context.browser().version(),worker:hash(await readFile(path.join(extension,'background.js'))),
  ui:hash(await readFile(path.join(extension,'ui.js'))),checks:[],external:[],pageErrors:[]};
await context.route(/^https?:/i,route=>{report.external.push(route.request().method());return route.abort();});
const page=await context.newPage();
page.on('pageerror',error=>report.pageErrors.push(error.message));
const send=(op,args={},from=page)=>from.evaluate(msg=>chrome.runtime.sendMessage(msg),{portraitStudio:1,op,...args});
async function ok(op,args){
  const reply=await send(op,args);assert.equal(reply.ok,true,op+' '+reply.error);return reply.data;
}
async function observeCheck(label,fn){const result=await fn();report.checks.push({label,...result});}
async function inspectState(action,variant){
  return page.evaluate(async({action,variant})=>{
    const open=indexedDB.open('portrait-studio-v1');
    const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
    const request=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
    try{
      if(action==='empty-fixture'){
        const tables=['assets','images','jobs','creations'],tx=db.transaction(tables,'readwrite'),end=done(tx);
        for(const table of tables)tx.objectStore(table).clear();
        await end;return;
      }
      if(action==='digest'){
        const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
        const rows=await Promise.all(names.map(name=>request(tx.objectStore(name).getAll())));
        if(variant==='without-competing-job'){
          const jobs=rows[names.indexOf('jobs')];assertSingleCompetitor(jobs);jobs.splice(0,1);
        }
        function assertSingleCompetitor(jobs){
          if(jobs.length!==1||jobs[0].id!=='job'||jobs[0].nativeId!=='competing-local')
            throw Error('导入覆盖了并发提交的任务');
        }
        for(const img of rows[names.indexOf('images')]){
          for(const k of ['blob','thumb'])img[k]=await digest(await img[k].arrayBuffer());
        }
        const local=await chrome.storage.local.get(null);
        return {tables:await digest(new TextEncoder().encode(JSON.stringify(rows))),local:await digest(new TextEncoder().encode(JSON.stringify(local))),
          counts:Object.fromEntries(names.map((name,i)=>[name,rows[i].length]))};
      }
      if(action==='seed'){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=490;
        const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);let seed=1717;
        for(let i=0;i<pixels.data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels.data[i]=i%4===3?255:seed>>>24;}
        ctx.putImageData(pixels,0,0);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        canvas.width=canvas.height=1;const thumb=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp'));
        const tx=db.transaction(['assets','images','creations','jobs'],'readwrite'),end=done(tx);
        for(const id of ['free','work-image']){
          tx.objectStore('assets').put({id,name:id,kind:id==='free'?'source':'result',mime:'image/png',size:blob.size,width:490,height:490,
            createdAt:1,favorite:false,tags:[],collection:'',...(id==='free'?{deletedAt:5}:{creationId:'work'})});
          tx.objectStore('images').put({id,blob,thumb});
        }
        const snapshot={mode:'prompt',ratio:'1:1',count:1,batch:'variants',prompt:'synthetic',variables:{},preserve:[]};
        tx.objectStore('jobs').put({id:'job',groupId:'group',kind:'generate',status:'done',stage:'done',index:0,createdAt:1,updatedAt:1,resultIds:['work-image'],snapshot});
        tx.objectStore('creations').put({id:'work',assetId:'work-image',jobId:'job',createdAt:1,snapshot,prompt:snapshot.prompt,actualReferenceIds:[]});
        await end;return;
      }
      const tx=db.transaction('creations','readwrite'),end=done(tx),store=tx.objectStore('creations'),row=await request(store.get('work'));
      if(variant==='missing')delete row.actualReferenceIds;
      else row.actualReferenceIds=variant;
      store.put(row);await end;
    }finally{db.close();}
  },{action,variant});
}
async function download(){
  const descriptor=await ok('backup.export',{scope:{type:'all'}});const chunks=[];
  try{let offset=0;while(offset<descriptor.total){
    const chunk=await ok('backup.downloadChunk',{token:descriptor.token,offset});
    const bytes=Buffer.from(chunk.data,'base64');assert.equal(chunk.nextOffset,offset+bytes.length);
    chunks.push(bytes);offset=chunk.nextOffset;
  }assert(chunks.length>=2);return Buffer.concat(chunks);}finally{await ok('backup.release',{token:descriptor.token});}
}
async function upload(bytes){
  const {token}=await ok('backup.uploadBegin',{size:bytes.length});let count=0;
  for(let offset=0;offset<bytes.length;offset+=512*1024){
    const part=bytes.subarray(offset,offset+512*1024);
    const result=await ok('backup.uploadChunk',{token,offset,data:part.toString('base64')});
    assert.equal(result.received,offset+part.length);count++;
  }assert(count>=2);return token;
}
const checkRefusal=(reply,code)=>{
  assert.equal(reply.ok,false);assert.equal(reply.data,undefined);
  if(!baseline){assert.equal(reply.errorCode,code);assert.match(reply.error,/归档参考/);}
};
try{
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  await ok('state');await inspectState('seed');
  const valid=await download();
  const files=unzipSync(valid),manifestData=JSON.parse(strFromU8(files['manifest.json']));
  assert.equal(manifestData.schema,1);
  const rejected=await context.newPage();await rejected.goto('chrome-extension://'+id+'/index.html?embedded=1');
  const denied=await send('asset.purge',{id:'free'},rejected);assert.equal(denied.ok,false);assert.match(denied.error,/来源无效/);await rejected.close();
  for(const [name,value,suffix] of [['missing','missing','UNKNOWN'],['null',null,'INVALID'],['scalar','free','INVALID'],['member',[42],'INVALID']]){
    await observeCheck(name,async()=>{
      await inspectState('set',value);const before=await inspectState('digest');
      const history=(await ok('state')).creations.find(c=>c.id==='work');
      assert.equal(history.jobId,'job');
      if(!baseline)assert(!Object.hasOwn(history,'actualReferenceIds'));
      if(!baseline&&name==='scalar'){
        await page.reload();
        await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'我的资产',exact:true}).click();
        await page.locator('[data-asset-id="work-image"]').getByRole('button',{name:'work-image',exact:true}).click();
        const detail=page.getByRole('complementary',{name:'资产详情'});
        await detail.getByRole('heading',{name:/作品归档参考图.*未知/}).waitFor();
        await detail.getByText('查看作品冻结方案与差异',{exact:true}).click();
        await detail.getByText('冻结选图',{exact:true}).waitFor();
        assert.equal(await detail.getByRole('list',{name:'冻结选图及通道证据'}).count(),0);
        await page.screenshot({path:path.join(run,'旧作品归档参考未知.png')});
      }
      const purge=await send('asset.purge',{id:'free'});
      let legacyDeletion;
      if(baseline&&name==='member'){
        assert.equal(purge.ok,true);
        legacyDeletion=await inspectState('digest');
        assert.equal(legacyDeletion.counts.assets,before.counts.assets-1);
        assert.equal(legacyDeletion.counts.images,before.counts.images-1);
        await inspectState('seed');await inspectState('set',value);
      }else checkRefusal(purge,'ARCHIVED_REFERENCES_'+suffix);
      const exp=await send('backup.export',{scope:{type:'all'}});
      if(baseline&&exp.ok)await ok('backup.release',{token:exp.data.token});
      else checkRefusal(exp,'BACKUP_ARCHIVED_REFERENCES_'+suffix);
      const changed=structuredClone(manifestData);
      if(value==='missing')delete changed.creations[0].actualReferenceIds;
      else changed.creations[0].actualReferenceIds=value;
      const archive=Buffer.from(zipSync({...files,'manifest.json':strToU8(JSON.stringify(changed))},{level:0}));
      const archiveSha=hash(archive), token=await upload(archive),replies={};
      try{
        for(const [label,op,args] of [['inspect','backup.inspect',{}],['keep','backup.import',{policy:'keep'}],['copy','backup.import',{policy:'copy'}]]){
          const reply=await send(op,{token,...args,restorePreferences:true});
          checkRefusal(reply,'BACKUP_ARCHIVED_REFERENCES_'+suffix);
          replies[label]=reply;
        }
      }finally{await ok('backup.release',{token});}
      assert.equal(hash(archive),archiveSha);const after=await inspectState('digest');assert.deepEqual(after,before);
      return {historyHasReferenceList:Object.hasOwn(history,'actualReferenceIds'),purge,legacyDeletion,export:exp.ok?{ok:true}:exp,replies,archiveSha,before,after};
    });
  }
  await inspectState('set',['free']);const held=await send('asset.purge',{id:'free'});assert.equal(held.ok,false);assert.match(held.error,/引用/);
  await inspectState('set',[]);await ok('asset.purge',{id:'free'});
  const after=await inspectState('digest');assert.equal(after.counts.images,1);assert.equal(after.counts.creations,1);
  report.checks.push({label:'retained-reference-then-known-empty',held,after});
  for(const policy of ['keep','copy']){
    const token=await upload(valid);const counts=await ok('backup.inspect',{token});assert.equal(counts.assets,2);assert.equal(counts.jobs,1);
    await ok('backup.import',{policy,token});
    const state=await inspectState('digest');assert.equal(state.counts.creations,policy==='keep'?1:2);
    report.checks.push({label:'valid-'+policy,state,archiveSha:hash(valid)});
  }
  if(!baseline){
    const token=await upload(valid),before=await inspectState('digest');
    const worker=context.serviceWorkers().find(w=>w.url().endsWith('/background.js'));
    assert(worker);
    await worker.evaluate(()=>{
      const original=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        const request=original.apply(this,args);
        if(this.name==='images'){
          IDBObjectStore.prototype.put=original;
          const tx=this.transaction;
          request.addEventListener('success',()=>{self.p11AbortAfterPut=true;tx.abort();},{once:true});
        }
        return request;
      };
    });
    const aborted=await send('backup.import',{token,policy:'copy',restorePreferences:true});
    assert(await worker.evaluate(()=>self.p11AbortAfterPut));
    const after=await inspectState('digest');assert.deepEqual(after,before);
    report.checks.push({label:'import-abort-after-image-put',aborted,before,after});
    assert.equal(aborted.ok,false);assert.equal(aborted.errorCode,undefined);
    assert.match(aborted.error,/事务中断|导入失败/);
    const retried=await ok('backup.import',{token,policy:'copy'});assert.equal(retried.creations,1);
    await inspectState('empty-fixture');
    const beforeRace=await inspectState('digest'),raceToken=await upload(valid);
    await worker.evaluate(async job=>{
      const opened=indexedDB.open('portrait-studio-v1');
      const other=await new Promise((resolve,reject)=>{opened.onsuccess=()=>resolve(opened.result);opened.onerror=()=>reject(opened.error);});
      const transaction=IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction=function(names,mode,...rest){
        if(mode==='readwrite'&&Array.isArray(names)&&names.includes('jobs')&&names.includes('images')&&names.includes('creations')){
          IDBDatabase.prototype.transaction=transaction;
          const first=transaction.call(other,'jobs','readwrite');
          first.objectStore('jobs').put({...job,nativeId:'competing-local',stage:'原窗口写入'});
          first.oncomplete=()=>{self.p11CompetingJob=true;other.close();};
        }
        return transaction.call(this,names,mode,...rest);
      };
    },manifestData.jobs[0]);
    const conflict=await send('backup.import',{token:raceToken,policy:'keep',restorePreferences:true});
    assert(await worker.evaluate(()=>self.p11CompetingJob));assert.equal(conflict.ok,false);
    assert.equal(conflict.errorCode,undefined);assert(conflict.error&&conflict.error!=='null');
    const afterRace=await inspectState('digest','without-competing-job');assert.deepEqual(afterRace,beforeRace);
    await ok('backup.release',{token:raceToken});
    report.checks.push({label:'ordinary-keep-concurrent-job',conflict,archiveSha:hash(valid),beforeRace,afterExcludingOtherWritersJob:afterRace});
    // A valid v3 ZIP can contain ordinary works alongside the formal selections.
    // Reuse the real split-transfer specimen and the competing ordinary job above.
    const formalSample=await readFile(path.join(source,'collaboration/verification/p11-l2/scope/evidence-ae5a6d2/valid-v3.zip'));
    const mixedFiles=unzipSync(formalSample),mixed=JSON.parse(strFromU8(mixedFiles['manifest.json']));
    for(const key of ['assets','images','creations','jobs'])mixed[key].push(...manifestData[key]);
    for(const [name,bytes] of Object.entries(files)){
      if(name==='manifest.json')continue;
      assert(!Object.hasOwn(mixedFiles,name));mixedFiles[name]=bytes;
    }
    mixedFiles['manifest.json']=strToU8(JSON.stringify(mixed));
    const mixedZip=Buffer.from(zipSync(mixedFiles)),mixedToken=await upload(mixedZip);
    const summary=await ok('backup.inspect',{token:mixedToken});assert.equal(summary.jobs,mixed.jobs.length);
    const beforeMixed=await inspectState('digest');
    const mixedKeep=await send('backup.import',{token:mixedToken,policy:'keep',restorePreferences:true});
    const afterMixed=await inspectState('digest');
    const mixedCheck={label:'mixed-v3-existing-ordinary-job',archiveSha:hash(mixedZip),summary,mixedKeep,beforeMixed,afterMixed};
    report.checks.push(mixedCheck);
    assert.equal(mixedKeep.ok,false);assert.match(mixedKeep.error,/作品关联任务/);
    assert.deepEqual(afterMixed,beforeMixed);
    const copied=await ok('backup.import',{token:mixedToken,policy:'copy'});
    mixedCheck.copied=copied;
    assert.equal(copied.creations,mixed.creations.length);
    await ok('backup.release',{token:mixedToken});
  }
  assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);report.passed=true;
}catch(error){report.failure=String(error.stack??error);throw error;}
finally{await writeFile(path.join(resultDir,'rpc-browser.json'),JSON.stringify(report,null,2));await context.close();}

