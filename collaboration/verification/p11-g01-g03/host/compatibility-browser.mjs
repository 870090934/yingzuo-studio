import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [source,out,revision,mode='candidate']=process.argv.slice(2);
assert.match(revision,/^[a-f0-9]{40}$/);
assert.match(path.resolve(out),/^D:\\YingzuoStudio\\verification\\p11-g01-g03-host-/i);
assert(['candidate','baseline'].includes(mode));
const sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(out,{recursive:true});
const run=await mkdtemp(path.join(out,'chromium-')),ext=path.join(run,'extension');
await cp(path.join(source,'dist/extension'),ext,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(ext,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
manifest.host_permissions=[];manifest.content_scripts=[];
await writeFile(path.join(ext,'manifest.json'),JSON.stringify(manifest));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const ctx=await chromium.launchPersistentContext(path.join(run,'profile'),{headless:true,offline:true,
 executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]});
const page=await ctx.newPage();
const report={revision,mode,chromium:ctx.browser().version(),extraCreate:{},cases:[],external:[],pageErrors:[],passed:false};
await ctx.route(/^https?:/i,r=>{report.external.push(r.request().method());return r.abort();});
page.on('pageerror',e=>report.pageErrors.push(e.message));
const call=(op,args={})=>page.evaluate(m=>chrome.runtime.sendMessage(m),{portraitStudio:1,op,...args});
async function ok(op,args={}){const r=await call(op,args);assert.equal(r.ok,true,op+' '+r.error);return r.data;}
async function fingerprint(){
 const rows=await page.evaluate(async()=>{
  const open=indexedDB.open('portrait-studio-v1');
  const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  try{
   const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
   const tables=Object.fromEntries(await Promise.all(names.map(name=>new Promise((resolve,reject)=>{
    const q=tx.objectStore(name).getAll();q.onsuccess=()=>resolve([name,q.result]);q.onerror=()=>reject(q.error);
   }))));
   for(const row of tables.images)for(const k of ['blob','thumb']){
    const d=await crypto.subtle.digest('SHA-256',await row[k].arrayBuffer());
    row[k]=Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');
   }
   return {tables,storage:await chrome.storage.local.get(null)};
  }finally{db.close();}
 });
 return sha(JSON.stringify(rows));
}
try{
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');await ok('state');
 const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/background.js'));assert(worker);
 const hashes=await page.evaluate(async()=>Promise.all(['ui.js','background.js'].map(async file=>{
  const b=await(await fetch(chrome.runtime.getURL(file))).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
 })));
 assert.deepEqual(hashes,await Promise.all(['ui.js','background.js'].map(async file=>sha(await readFile(path.join(ext,file))))));
 [report.ui,report.worker]=hashes;
 const assets={};let serial=0;
 for(const slot of ['source','extraSource','board','extraBoard','white','extraWhite','sketch','boundResult','free','active']){
  const url=await page.evaluate(n=>{const c=document.createElement('canvas');c.width=c.height=3;const g=c.getContext('2d');g.fillStyle='rgb('+n+',40,95)';g.fillRect(0,0,3,3);return c.toDataURL('image/png');},++serial);
  assets[slot]=(await ok('asset.add',{dataUrl:url,name:'同名合成.png',setDraft:false})).id;
 }
 assert.equal(new Set(Object.values(assets)).size,10);
 // Only the preparation history is seeded. Draft and compatibility copy use the original trusted RPCs.
 await page.evaluate(async ids=>{
  const open=indexedDB.open('portrait-studio-v1');const db=await new Promise(resolve=>{open.onsuccess=()=>resolve(open.result)});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('jobs','readwrite');
   tx.objectStore('jobs').put({id:'g03-prepared',groupId:'g03',kind:'white',index:0,status:'done',stage:'done',createdAt:1,updatedAt:1,
    resultIds:[ids.boundResult],snapshot:{mode:'prompt',batch:'variants',count:1,ratio:'1:1',prompt:'',variables:{},preserve:[]}});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
  }finally{db.close();}
 },assets);
 await ok('draft.save',{sourceId:assets.source});
 const first=(await ok('state')).draft;
 const original={...first,prompt:assets.free,inputs:{source:false,identity:false,recipe:true,white:false,decompose:false,
  extraSourceIds:[assets.extraSource],decomposeId:assets.board,extraDecomposeIds:[assets.extraBoard],whiteId:assets.white,
  extraWhiteIds:[assets.extraWhite],sketchId:assets.sketch},preparationJobs:{white:'g03-prepared'}};
 assert.equal((await ok('draft.save',{...original,expectedDraft:first})).saved,true);
 const preview=await ok('draft.legacy.inspect');
 const copy=await ok('draft.legacy.saveCopy',{expectedDigest:preview.digest,expectedRevision:preview.revision,text:'副本手稿'});
 assert.equal(copy.revision,1);
 const stored=(await ok('state')).draft;
 assert.equal((await ok('draft.save',{sourceId:assets.active,prompt:'当前新稿',inputs:{source:true,identity:false,recipe:true,white:false,decompose:false},expectedDraft:stored})).saved,true);
 const after=await ok('draft.legacy.inspect');assert.equal(after.diverged,true);
 const bound=['source','extraSource','board','extraBoard','white','extraWhite','sketch','boundResult'];
 await ok('asset.update',{ids:[...bound,'free'].map(k=>assets[k]),patch:{deletedAt:true}});
 for(const slot of bound){
  const before=await fingerprint(),r=await call('asset.purge',{id:assets[slot]}),end=await fingerprint();
  report.cases.push({slot,id:assets[slot],before,after:end,reply:r});
  if(mode==='candidate'){assert.equal(r.ok,false,slot);assert.match(r.error,/仍被.*引用/);assert.equal(end,before);}
 }
 if(mode==='baseline')assert(report.cases.some(c=>c.reply.ok),'expected old loss');
 await ok('asset.purge',{id:assets.free});assert(!(await ok('state')).assets.some(a=>a.id===assets.free));
 const before=await fingerprint(),q={op:'create',name:'合成多稿',operationId:crypto.randomUUID(),scope:{kind:'single'},sourceId:assets.active,extraSourceIds:[assets.free]};
 const response=await call('draft.target',{request:q}),end=await fingerprint();report.extraCreate={before,after:end,response};
 if(mode==='candidate'){assert.equal(response.ok,false);assert.match(response.error,/INVALID_CREATE/);assert.equal(end,before);}
 delete q.extraSourceIds;q.operationId=crypto.randomUUID();const receipt=await ok('draft.target',{request:q});assert.equal(receipt.operationId,q.operationId);
 report.copy=after;report.dualDraftReceipt=receipt;report.unreferencedRemoved=true;
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);report.passed=true;
} catch(err){report.error=String(err.stack??err);throw err;}
finally{await writeFile(path.join(run,'result.json'),JSON.stringify(report,null,2));await ctx.close();console.log(path.join(run,'result.json'));}
