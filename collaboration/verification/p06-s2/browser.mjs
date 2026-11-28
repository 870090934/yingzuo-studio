// Chromium uses a disposable profile and a copy of the compiled extension with Native Messaging removed.
import assert from 'node:assert/strict';
import {verifyLookOwners} from './look-owner-cases.mjs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const [extension,out]=process.argv.slice(2);
assert.ok(extension&&out&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(out,{recursive:true});
const run=await mkdtemp(join(resolve(out),'target-')),mount=join(run,'extension'),profile=join(run,'profile');
await cp(resolve(extension),mount,{recursive:true});
const manifest=JSON.parse(await readFile(join(mount,'manifest.json')));
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
const workerBytes=await readFile(join(mount,manifest.background.service_worker));
manifest.background.service_worker='isolated-'+sha(workerBytes).slice(0,16)+'.js';
await writeFile(join(mount,manifest.background.service_worker),workerBytes);
await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
const id=[...sha(Buffer.from(manifest.key,'base64')).slice(0,32)].map(c=>'abcdefghijklmnop'[parseInt(c,16)]).join('');
const url='chrome-extension://'+id+'/index.html?standalone=1';
const evidence={extensionId:id,uiSha256:sha(await readFile(join(mount,'ui.js'))),workerSha256:sha(workerBytes),external:[],errors:[],cases:[]};
let context,worker,one,two;
async function boot(){
 context=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
 evidence.chromium=context.browser().version();
 await context.route(/^https?:/,r=>{evidence.external.push(new URL(r.request().url()).origin);return r.abort();});
 context.on('page',p=>p.on('pageerror',e=>evidence.errors.push(e.message)));
 one=await context.newPage();await one.goto(url);await one.getByRole('button',{name:'创作草稿',exact:true}).first().waitFor();
 worker=context.serviceWorkers().find(w=>w.url().endsWith(manifest.background.service_worker))??await context.waitForEvent('serviceworker');
 assert.ok(worker.url().endsWith(manifest.background.service_worker));
 const actual=await one.evaluate(async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await (await fetch(chrome.runtime.getURL('ui.js'))).arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''));
 assert.equal(actual,evidence.uiSha256);
}
const send=(p,op,args={})=>p.evaluate(([op,args])=>chrome.runtime.sendMessage({portraitStudio:1,op,...args}),[op,args]);
const ok=async(p,op,args)=>{const r=await send(p,op,args);assert.ok(r?.ok,r?.error);return r.data;};
const req=(p,op,args={})=>ok(p,'draft.target',{request:{op,...args}});
const bind=v=>({draftId:v.draftId,draftRevision:v.draftRevision,scope:v.scope});
const addr=v=>({draftId:v.draftId,scope:v.scope});
const read=(p,t)=>req(p,'read',{target:addr(t)});
const waitFor=async fn=>{for(let i=0;i<120;i++){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,100));}throw Error('等待产品状态超时');};
const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
async function openDialog(p){await btn(p,'创作草稿').click();await p.getByRole('dialog',{name:'创作草稿'}).waitFor();}
async function create(p,name){await p.getByLabel('草稿名称').fill(name);await btn(p,'新建草稿').click();return waitFor(async()=>{const id=await p.getByLabel('打开草稿').inputValue();return id&&(await req(p,'list')).find(c=>c.draftId===id&&c.name===name);});}
const stage=(p,v,change)=>req(p,'preview',{target:bind(v),change});
const commit=(p,v,diff,operationId)=>send(p,'draft.save',{target:bind(v),previewId:diff.previewId,previewDigest:diff.previewDigest,operationId});
try {
 await boot();
 const seed=await one.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=3;canvas.height=2;return canvas.toDataURL();});
 const {id:sourceId}=await ok(one,'asset.add',{name:'ED 合成样片',dataUrl:seed,setDraft:true});
 await waitFor(async()=>(await ok(one,'state')).draft.sourceId===sourceId);
 await openDialog(one);const draft=await create(one,'段落事务');
 const view=()=>read(one,draft);
 async function change(change){
  const before=await view(),preview=await stage(one,before,change),operationId=crypto.randomUUID();
  const result=await commit(one,before,preview,operationId);
  assert.ok(result.ok,result.error);return {receipt:result.data,state:await view()};
 }
 const intent=data=>({kind:'paragraph',intent:data});
 await btn(one,'查看段落').click();
 await one.getByLabel('新增段落正文').fill('原始逐字段落');
 await btn(one,'核对新增段落').click();await btn(one,'确认修改').click();
 await one.getByRole('group',{name:/段落 1 · 修订/}).waitFor();
 const first=await view(),row=first.editor.paragraphs[0],basis={paragraphId:row.paragraphId,expectedRevision:row.paragraphRevision};
 const action=intent({action:'participate',...basis,value:false}),preview=await stage(one,first,action),failedId=crypto.randomUUID();
 await worker.evaluate(op=>{const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...args){
   const write=put.call(this,value,...args);
   if(this.name==='meta'&&value.id==='p06:s1:op:'+op){IDBObjectStore.prototype.put=put;write.addEventListener('success',()=>this.transaction.abort(),{once:true});}
   return write;
  };},failedId);
 const rejected=await commit(one,first,preview,failedId);
 assert.equal(rejected.error,'DRAFT_TRANSACTION_ROLLED_BACK');assert.deepEqual(await view(),first);
 assert.deepEqual(await req(one,'check',{operationId:failedId,target:addr(first)}),{state:'unknown'});
 const {receipt,state:masked}=await change(action);
 assert.equal(masked.editor.paragraphs[0].participates,false);
 const check=await req(one,'check',{operationId:receipt.operationId,target:addr(first)});
 assert.deepEqual(check.receipt,receipt);
 const free='  行首\r\n\r\n原始逐字段落 é🌗  ';
 const saved=(await change({kind:'text',text:free})).state;
 assert.equal(saved.text,free);assert.deepEqual(saved.editor.paragraphs,masked.editor.paragraphs);
 const blocked=await send(one,'draft.target',{request:{op:'output',target:bind(saved)}});
 assert.equal(blocked.error,'UNMAPPED_FULL_TEXT');
 await context.close();await boot();const reopened=await view();
 assert.deepEqual(reopened.editor,saved.editor);assert.equal(reopened.text,free);
 const old=await req(one,'check',{operationId:receipt.operationId,target:addr(first)});
 assert.deepEqual(old.receipt,receipt);
 const restored=(await change(intent({action:'restoreStructured'}))).state;
 assert.equal(restored.editor.paragraphs[0].participates,false);assert.equal(restored.editor.fullText.text,free);
 await ok(one,'portraitLook.open',{schema:2});
 async function setLight(enabled){
  const current=(await ok(one,'state')).draft;
  // This paragraph-only fixture has no selected character. Preserve an existing explicit selection.
  const inputs={identity:false,...current.inputs,recipe:true,parameters:enabled?[{id:'lighting',name:'光影',text:'账本光位'}]:[]};
  assert.ok((await ok(one,'draft.save',{...current,inputs,expectedDraft:current})).saved);
 }
 await setLight(true);
 const synced=(await change(intent({action:'sync'}))).state;
 const light=synced.editor.paragraphs.find(p=>p.source.contributionKey==='lighting');
 const removeLight=p=>change(intent({action:'remove',paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision}));
 const firstRemoval=await removeLight(light);
 const continuous=(await change({kind:'undo',originalOperationId:firstRemoval.receipt.operationId})).state.editor.paragraphs.find(p=>p.paragraphId===light.paragraphId);
 assert.equal(continuous.state,'active');assert.deepEqual(continuous.source,light.source);
 const secondRemoval=await removeLight(continuous);
 const continuousTomb=secondRemoval.state.editor.paragraphs.find(p=>p.paragraphId===light.paragraphId);
 const continuousRestore=(await change(intent({action:'restore',paragraphId:continuousTomb.paragraphId,expectedRevision:continuousTomb.paragraphRevision}))).state.editor.paragraphs.find(p=>p.paragraphId===light.paragraphId);
 assert.deepEqual(continuousRestore.source,light.source);
 const removed=await removeLight(continuousRestore);
 const hidden=removed.state.editor.paragraphs.find(p=>p.paragraphId===light.paragraphId);
 const restore=intent({action:'restore',paragraphId:hidden.paragraphId,expectedRevision:hidden.paragraphRevision});
 const undo={kind:'undo',originalOperationId:removed.receipt.operationId};
 const changes=[restore,undo];
 const pending=await Promise.all(changes.map(c=>stage(one,removed.state,c)));
 async function assertRefused(index,expected){
  const id=crypto.randomUUID();
  const result=await commit(one,removed.state,pending[index],id);
  assert.match(result.error,expected);
  assert.deepEqual(await req(one,'check',{operationId:id,target:addr(draft)}),{state:'unknown'});
  assert.deepEqual(await view(),removed.state);
 }
 await setLight(false);
 for(const [i,c] of changes.entries()){
  await assertRefused(i,/^SOURCE_STALE$/);
  assert.equal((await send(one,'draft.target',{request:{op:'preview',target:bind(removed.state),change:c}})).error,'SOURCE_STALE');
 }
 await setLight(true);
 for(const i of changes.keys())await assertRefused(i,/^(SOURCE_STALE|STALE_PREVIEW)$/);
 assert.equal((await send(one,'draft.target',{request:{op:'preview',target:bind(removed.state),change:undo}})).error,'SOURCE_STALE');
 const rebound=(await change(restore)).state.editor.paragraphs.find(p=>p.paragraphId===light.paragraphId);
 assert.equal(rebound.state,'active');assert.equal(rebound.originalText,light.originalText);
 assert.ok(rebound.source.generation>light.source.generation);
 evidence.cases.push({case:'ED-05 same bytes withdrawn and readopted',oldGeneration:light.source.generation,newGeneration:rebound.source.generation,staleApprovalsRejected:4,continuousUndoAndRestore:true,freshRestoreConfirmed:true,failedReceipts:0});

 await openDialog(one);
 const outputDraft=await create(one,'本地有效正文失效');
 if(await btn(one,'查看段落').isVisible())await btn(one,'查看段落').click();
 const markers=['甲段预览标记','乙段有效标记'];
 for(const [i,marker] of markers.entries()){
  await one.getByLabel('新增段落正文').fill(marker);
  await btn(one,'核对新增段落').click();await btn(one,'确认修改').click();
  await waitFor(async()=>(await read(one,outputDraft)).editor.paragraphs.length>=i+1);
 }
 const output=one.locator('pre[aria-label="本地有效正文"]');
 await btn(one,'查看本地有效正文').click();
 await waitFor(async()=>(await output.textContent()).includes(markers[1]));
 assert.ok((await output.textContent()).includes(markers[0]));
 const firstGroup=one.getByRole('group',{name:/段落 1 · 修订/});
 await firstGroup.getByRole('button',{name:'排除此段',exact:true}).click();await btn(one,'确认修改').click();
 await waitFor(async()=>!(await read(one,outputDraft)).editor.paragraphs[0].participates);
 await waitFor(async()=>(await output.textContent())==='');
 await btn(one,'查看本地有效正文').click();
 await waitFor(async()=>(await output.textContent()).includes(markers[1]));
 assert.ok(!(await output.textContent()).includes(markers[0]));

 // Deliver an old successful worker reply after a different window changes the real host.
 two=await context.newPage();await two.goto(url);
 const currentHost=(await ok(two,'state')).draft;
 assert.ok((await ok(two,'draft.save',{...currentHost,inputs:{...currentHost.inputs,parameters:[]},expectedDraft:currentHost})).saved);
 await waitFor(async()=>(await output.textContent())==='');
 await one.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.delayOutput=true;
  chrome.runtime.sendMessage=async(...args)=>{
   const reply=await original(...args);
   if(globalThis.delayOutput&&args[0]?.op==='draft.target'&&args[0]?.request?.op==='output'){
    globalThis.delayOutput=false;
    await new Promise(resolve=>{globalThis.releaseOutput=resolve;});
   }
   return reply;
  };
 });
 await btn(one,'查看本地有效正文').click();await one.waitForFunction(()=>!!globalThis.releaseOutput);
 const draftBefore=(await ok(two,'state')).draft;
 const inputs={...draftBefore.inputs,parameters:currentHost.inputs.parameters};
 assert.ok((await ok(two,'draft.save',{...draftBefore,inputs,expectedDraft:draftBefore})).saved);
 await one.evaluate(()=>globalThis.releaseOutput());
 await one.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await output.textContent(),'');
 await btn(one,'查看本地有效正文').click();
 await waitFor(async()=>(await output.textContent()).includes(markers[1]));
 assert.ok(!(await output.textContent()).includes(markers[0]));
 const secondGroup=one.locator('legend').filter({hasText:/^段落 2 · 修订/}).locator('..');
 const dirty='第二段尚未提交的手稿';
 await secondGroup.getByRole('textbox').fill(dirty);
 const currentTarget=await read(two,outputDraft);
 const secondRow=currentTarget.editor.paragraphs[1];
 const remoteDiff=await stage(two,currentTarget,intent({action:'participate',paragraphId:secondRow.paragraphId,expectedRevision:secondRow.paragraphRevision,value:false}));
 const remoteResult=await commit(two,currentTarget,remoteDiff,crypto.randomUUID());
 assert.ok(remoteResult.ok,remoteResult.error);
 await waitFor(async()=>(await output.textContent())==='');
 assert.equal(await secondGroup.getByRole('textbox').inputValue(),dirty);
 const fromHost=await read(two,outputDraft);
 assert.equal(fromHost.editor.paragraphs[1].currentText,markers[1]);
 evidence.cases.push({case:'ED-08 opened output and delayed successful reply',crossWindowTargetChange:true,dirtyBufferRetained:true,excludedMarker:markers[0],retainedMarker:markers[1],clearedAfterCommit:true,clearedAfterSecondWindowChangedSource:true,oldReplyAfterHostWriteDiscarded:true,explicitRecalculation:true});
 evidence.cases.push(await verifyLookOwners({page:one,sourceId,ok,send,req,read,bind,stage,commit}));
 assert.equal((await ok(one,'state')).jobs.length,0);
 evidence.cases.push({case:'ED-06 transaction abort',operationId:failedId,reason:rejected.error,unchangedDraftRevision:first.draftRevision},
  {case:'ED-08 masked paragraph after browser restart',paragraphId:basis.paragraphId,operationId:receipt.operationId,participates:false},
  {case:'ED-15 exact free text with retained structured baseline',freeUtf16:free.length,freeSha256:sha(Buffer.from(free)),blocked:blocked.error,revision:reopened.draftRevision});
 assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.external,[]);
 await writeFile(join(out,'browser-result.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log('Chromium '+evidence.chromium+'，段落事务、掩码、原号与重启回读通过。');
} finally {await context?.close();}
