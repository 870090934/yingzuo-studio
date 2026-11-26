import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const dir=await mkdtemp(join(tmpdir(),'yingzuo-ga-g2-'));
const root=fileURLToPath(new URL('../../../',import.meta.url));
await build({stdin:{contents:"export {createG2Fixture} from './collaboration/verification/global-agent-g2-host/fixture';export {createAgentTransactions} from './src/background/global-agent-g2';",resolveDir:root},bundle:true,platform:'browser',globalName:'fixtureApi',outfile:join(dir,'offline.js')});
const file=join(dir,'index.html');
await writeFile(file,"<!doctype html><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'self'; connect-src 'none'\"><script src='offline.js'></script>");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
try{
 const context=await browser.newContext({offline:true,serviceWorkers:'block'});
 const external=[],errors=[];context.on('request',r=>{if(/^(https?|wss?):/.test(r.url()))external.push(r.url());});
 const windows=await Promise.all([context.newPage(),context.newPage()]);
 for(const w of windows){w.on('pageerror',e=>errors.push(e.message));await w.goto(pathToFileURL(file).href);}
 const [a,b]=windows;
 const setup=await a.evaluate(async()=>{
  window.f=await fixtureApi.createG2Fixture();window.h=f.host();return {dbName:f.db.name,auth:f.auth,plan:f.plan};
 });
 await b.evaluate(async({dbName,auth,plan})=>{
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  window.f={db,auth,plan,approve:op=>{window.approval=op;}};
  window.h=fixtureApi.createAgentTransactions(db,()=>auth,()=>window.approval,()=>100);
 },setup);
 for(const [i,w] of windows.entries())await w.evaluate(async i=>{
  const p=await h.preview(f.plan);if(!p.ok)throw Error(p.reason);window.op={token:p.value.token,operationId:'window-'+i};f.approve(op);
 },i);
 const committed=await Promise.all(windows.map(w=>w.evaluate(()=>h.apply(op))));
 const success=committed.find(v=>v.ok);assert.ok(success);assert.equal(committed.filter(v=>!v.ok&&v.reason==='STALE').length,1);
 const receipt=success.value,stored=await b.evaluate(id=>h.check(id),receipt.operationId);
 assert.deepEqual(stored.value,receipt);assert.equal(receipt.committedDraftRevision,4);
 const fault=await a.evaluate(async()=>{
  const p=await h.preview(f.plan);if(!p.ok)throw Error(p.reason);
  const op={token:p.value.token,operationId:'failed-write'};f.approve(op);
  const before=JSON.stringify(await f.store.all('meta')),put=IDBObjectStore.prototype.put;let calls=0;
  IDBObjectStore.prototype.put=function(...args){if(++calls===2)throw Error('Injected write failure');return put.apply(this,args);};
  let error;try{error=await h.apply(op);}finally{IDBObjectStore.prototype.put=put;}
  return {calls,error,unchanged:before===JSON.stringify(await f.store.all('meta')),query:await h.check(op.operationId),jobs:(await f.store.all('jobs')).length};
 });
 assert.equal(fault.calls,2);assert.deepEqual(fault.error,{ok:false,reason:'INTERRUPTED'});
 assert.ok(fault.unchanged);assert.deepEqual(fault.query,{ok:true,value:null});assert.equal(fault.jobs,0);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browser:browser.version(),concurrentResults:committed.map(v=>v.ok?'COMMITTED':v.reason).sort(),
  writeBack:receipt.rows.map(({owner,field,after,ratio})=>({owner,field,after,ratio})),ownerRevisions:receipt.ownerRevisions,
  crossWindowReceipt:stored.ok,rollback:fault,externalRequests:external.length,pageErrors:errors.length},null,2));
}finally{await browser.close();}
