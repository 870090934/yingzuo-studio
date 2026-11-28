// Chromium uses a disposable profile and a copy of the compiled extension with Native Messaging removed.
import assert from 'node:assert/strict';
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
try{
 await boot();
 const seed=await one.evaluate(()=>{const cv=document.createElement('canvas');cv.width=3;cv.height=2;cv.getContext('2d').fillRect(0,0,3,2);return cv.toDataURL();});
 const {id:sourceId}=await ok(one,'asset.add',{name:'离线合成样片',dataUrl:seed,setDraft:true});
 await waitFor(async()=>(await ok(one,'state')).draft.sourceId===sourceId);
 const legacy=(await ok(one,'state')).draft;
 await openDialog(one);const a=await create(one,'同图甲'),b=await create(one,'同图乙');
 assert.notEqual(a.draftId,b.draftId);await one.getByLabel('打开草稿').selectOption(a.draftId);
 await waitFor(async()=>await one.getByRole('dialog').getByText(/同图甲 · 单张 · 修订 0/).count());
 await one.evaluate(url=>chrome.windows.create({url,type:'normal',focused:false}),url);
 two=await waitFor(()=>context.pages().find(p=>p!==one&&p.url()===url));await openDialog(two);
 await two.getByLabel('打开草稿').selectOption(a.draftId);
 await two.getByLabel('草稿正文').fill('第二窗缓冲');await btn(two,'核对正文修改').click();await btn(two,'确认修改').waitFor();
 await one.getByLabel('草稿正文').fill('甲逐字\n未删');await btn(one,'核对正文修改').click();await btn(one,'确认修改').click();
 await one.getByRole('dialog').getByText(/同图甲 · 单张 · 修订 1/).waitFor();
 await btn(two,'确认修改').click();await two.getByText('草稿已被其他窗口修改，请先刷新核对。',{exact:true}).waitFor();
 assert.equal(await two.getByLabel('草稿正文').inputValue(),'第二窗缓冲');
 await btn(two,'刷新草稿').click();await btn(two,'以当前修订核对保留的手稿').waitFor();
 assert.ok(await btn(two,'核对正文修改').isDisabled());
 await two.getByLabel('打开草稿').selectOption(b.draftId);await waitFor(async()=>await two.getByLabel('草稿正文').inputValue()==='');
 await two.getByLabel('打开草稿').selectOption(a.draftId);await btn(two,'以当前修订核对保留的手稿').waitFor();
 assert.equal(await two.getByLabel('草稿正文').inputValue(),'第二窗缓冲');
 await btn(two,'以当前修订核对保留的手稿').click();await btn(two,'取消修改').click();
 await two.reload();await openDialog(two);await btn(two,'以当前修订核对保留的手稿').waitFor();
 assert.equal(await two.getByLabel('草稿正文').inputValue(),'第二窗缓冲');
 const a1=await read(one,a);assert.equal(a1.text,'甲逐字\n未删');assert.equal((await read(two,b)).text,'');
 evidence.cases.push({case:'ED-01',drafts:[a.draftId,b.draftId],sourceId,revision:a1.draftRevision,staleBufferPreserved:true});
 // Only this isolated worker receives a synthetic port. Delay the real JobManager result until the UI has switched targets.
 await worker.evaluate(png=>{
  globalThis.p06png=png;globalThis.p06images=new Set();
  globalThis.p06probe={released:false,submits:0,queries:0};chrome.runtime.connectNative=()=>{
   let reply;return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},postMessage:m=>{
    const s=globalThis.p06probe;let data={};
    if(m.op==='upload')data={received:m.total,complete:true};
    if(m.op==='submit'&&m.kind==='generate')globalThis.p06images.add(m.jobId);
    if(m.op==='submit'){s.submits++;data={id:m.jobId,kind:'reverse',state:'running',stage:'等待合成回复',createdAt:1};}
    if(m.op==='query'){s.queries++;data={id:m.jobId,kind:'reverse',state:s.released?'done':'running',stage:'离线',createdAt:1,text:s.released?'离线返回甲的正文':undefined};}
    if(m.op==='query'&&globalThis.p06images.has(m.jobId)){const {key,size}=globalThis.p06png;data={id:m.jobId,kind:'generate',state:'done',stage:'合成图片',createdAt:1,outputs:[{key,mime:'image/png',size}]};}
    if(m.op==='download'){const {size,data:bytes}=globalThis.p06png;data={total:size,nextOffset:size,mime:'image/png',data:bytes};}
    queueMicrotask(()=>reply({id:m.id,ok:true,data}));
   }};
  };
 },{key:sha(Buffer.from(seed.split(',')[1],'base64')),size:Buffer.from(seed.split(',')[1],'base64').length,data:seed.split(',')[1]});
 await btn(one,'对本稿样片发起反推').click();await waitFor(()=>worker.evaluate(()=>globalThis.p06probe.submits===1));
 await waitFor(async()=>await btn(one,'对本稿样片发起反推').isEnabled());
 await one.getByLabel('打开草稿').selectOption(b.draftId);
 await waitFor(async()=>await one.getByRole('dialog').getByText(/同图乙 · 单张 · 修订 0/).count());
 await worker.evaluate(()=>globalThis.p06probe.released=true);
 const done=await waitFor(async()=>(await ok(one,'state')).jobs.find(j=>j.draftTarget?.draftId===a.draftId&&j.status==='done'));
 assert.equal(await one.getByLabel('草稿正文').inputValue(),'');assert.deepEqual((await ok(one,'state')).draft,legacy);
 assert.equal((await read(one,b)).history.length,0);
 const wrong=await send(one,'draft.target',{request:{op:'preview',target:bind(await read(one,b)),change:{kind:'adopt',jobId:done.id}}});assert.equal(wrong.ok,false);
 await one.getByLabel('打开草稿').selectOption(a.draftId);await btn(one,'核对采用反推').click();await btn(one,'确认修改').click();
 await one.getByRole('dialog').getByText(/同图甲 · 单张 · 修订 2/).waitFor();
 const applied=await read(one,a);assert.equal(applied.text,'离线返回甲的正文');
 evidence.cases.push({case:'ED-02',jobId:done.id,operationId:done.draftOperationId,originalDraftId:done.draftTarget.draftId,otherDraftEmpty:true,transport:await worker.evaluate(()=>globalThis.p06probe)});
 // Create the original work from the legacy workbench. The two other documents are bound to structured drafts.
 const legacyWindow=await context.newPage();
 await legacyWindow.goto(url);
 await btn(legacyWindow,'创作草稿').waitFor();
 const parentRequest={request:{kind:'generate',mode:'prompt',provider:'codex',prompt:'合成测试方块',count:1,inputs:{recipe:true,identity:false,source:false,decompose:false,white:false}}};
 const [picture]=await ok(legacyWindow,'job.create',parentRequest);
 await legacyWindow.close();
 const parent=await waitFor(async()=>(await ok(two,'state')).creations.find(c=>c.jobId===picture.id));
 await two.getByLabel('新稿用途').selectOption('localEdit');await two.getByLabel('原作品').selectOption(parent.id);
 const local=await create(two,'局改草稿');assert.equal(local.scope.creationId,parent.id);assert.equal(local.scope.baseAssetId,parent.assetId);
 const invalidLocal=await send(two,'draft.target',{request:{op:'read',target:{...addr(local),scope:{...local.scope,baseAssetId:sourceId}}}});assert.equal(invalidLocal.ok,false);
 const currentLocal=await read(two,local);
 const lockPlan=await stage(two,currentLocal,{kind:'lock',locked:true});assert.ok((await commit(two,currentLocal,lockPlan,crypto.randomUUID())).ok);
 const locked=await read(two,local);assert.equal(locked.locked,true);
 const manual=await stage(two,locked,{kind:'text',text:'局改手稿'});assert.ok((await commit(two,locked,manual,crypto.randomUUID())).ok);
 evidence.cases.push({case:'ED-10-localEdit',creationId:parent.id,baseAssetId:parent.assetId,parentJob:picture.id,wrongBaseRejected:true,manualEditWhileLocked:true});
 const original=applied.lastChange.operationId;
 const undo=await stage(one,applied,{kind:'undo',originalOperationId:original});
 const undoId=crypto.randomUUID();const undoArgs={target:bind(applied),previewId:undo.previewId,previewDigest:undo.previewDigest,operationId:undoId};
 await one.evaluate(args=>new Promise(resolve=>chrome.runtime.sendMessage({portraitStudio:1,op:'draft.save',...args},()=>resolve())),undoArgs);
 const checked=await req(one,'check',{target:addr(a),operationId:undoId});assert.equal(checked.receipt.originalOperationId,original);
 assert.equal((await read(one,a)).text,'甲逐字\n未删');
 assert.deepEqual(await req(two,'check',{target:addr(b),operationId:undoId}),{state:'unknown'});
 const bad=await send(one,'draft.save',{target:bind(applied),...undoArgs,previewDigest:'different'});assert.equal(bad.ok,false);
 evidence.cases.push({case:'ED-14',undoId,original,restored:'甲逐字\n未删',foreignQuery:'unknown'});
 const f=await read(one,a);const fp=await stage(one,f,{kind:'text',text:'事务中断勿写'});
 const interrupted=crypto.randomUUID();
 await worker.evaluate(op=>{const previous=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...args){
  const req=previous.call(this,value,...args);if(this.name==='meta'&&value.id==='p06:s1:op:'+op){req.addEventListener('success',()=>{this.transaction.abort();IDBObjectStore.prototype.put=previous;},{once:true});}return req;};
 },interrupted);
 const failure=await commit(one,f,fp,interrupted);assert.equal(failure.error,'DRAFT_TRANSACTION_ROLLED_BACK');
 assert.deepEqual(await req(one,'check',{target:addr(a),operationId:interrupted}),{state:'unknown'});assert.equal((await read(one,a)).draftRevision,f.draftRevision);
 await btn(one,'刷新草稿').click();await waitFor(async()=>(await one.getByLabel('草稿正文').inputValue())==='甲逐字\n未删');
 await one.getByLabel('草稿正文').fill('事务明确回滚后的手稿');await btn(one,'核对正文修改').click();
 await worker.evaluate(()=>{const prev=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...args){
  const req=prev.call(this,value,...args);if(this.name==='meta'&&value.id?.startsWith('p06:s1:op:')){req.addEventListener('success',()=>{this.transaction.abort();IDBObjectStore.prototype.put=prev;},{once:true});}return req;
 };});
 await btn(one,'确认修改').click();await one.getByText('后台已确认事务回滚，修改未保存。手稿已保留，请重新核对。',{exact:true}).waitFor();
 assert.equal(await one.getByLabel('草稿正文').inputValue(),'事务明确回滚后的手稿');
 assert.equal(await btn(one,'核对原操作').count(),0);assert.equal(await btn(one,'确认修改').count(),0);
 await btn(one,'核对正文修改').click();await btn(one,'确认修改').waitFor();
 // Drop only the reply to a committed write, while leaving the production worker/transaction intact.
 await one.evaluate(()=>{const orig=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(...args)=>{
  const reply=await orig(...args);if(args[0]?.op==='draft.save'&&args[0]?.target){chrome.runtime.sendMessage=orig;return undefined;}return reply;};});
 await btn(one,'确认修改').click();await waitFor(async()=>await btn(one,'核对原操作').isEnabled());
 await one.reload();await openDialog(one);await btn(one,'核对原操作').click();
 await one.getByRole('dialog').getByText(/已核对原操作/).waitFor();
 const recovered=await read(one,a);assert.equal(recovered.text,'事务明确回滚后的手稿');assert.equal(recovered.draftRevision,f.draftRevision+1);
 evidence.cases.push({case:'ED-20-recovery',rolledBackUIRetainsBuffer:true,lostCommittedReplyRecovered:true,recoveredRevision:recovered.draftRevision});
 // Delay the actual Store.get success callback for the original operation, before a missing receipt reaches the action.
 async function duringLookup(operationId,start,switchVisit,key='p06:s1:op:'+operationId){
  await worker.evaluate(expected=>{
   const original=IDBObjectStore.prototype.get;
   globalThis.p06lookup={entered:false};
   IDBObjectStore.prototype.get=function(key){
    const request=original.call(this,key);
    if(this.name!=='meta'||(expected===null?!String(key).startsWith('p06:s1:op:'):key!==expected))return request;
    IDBObjectStore.prototype.get=original;
    const descriptor=Object.getOwnPropertyDescriptor(IDBRequest.prototype,'onsuccess');
    Object.defineProperty(request,'onsuccess',{set(handler){descriptor.set.call(this,event=>{
     globalThis.p06lookup.entered=true;globalThis.p06lookup.key=key;
     globalThis.p06lookup.release=()=>handler.call(request,event);
    });}});
    return request;
   };
  },key);
  const pending=start();
  await waitFor(()=>worker.evaluate(()=>globalThis.p06lookup.entered));
  try{await switchVisit();}finally{await worker.evaluate(()=>globalThis.p06lookup.release());}
  return pending;
 }
 const raceCreate=name=>req(one,'create',{operationId:crypto.randomUUID(),scope:{kind:'single'},name,sourceId});
 const raceA=await raceCreate('查号甲'),raceB=await raceCreate('查号乙');
 const initial=await read(one,raceA),target=bind(initial);
 const away=async()=>{await read(one,raceB);await read(one,raceA);};
 const same=async()=>{await read(one,raceA);await read(one,raceA);};
 const jobCount=async()=>(await ok(one,'state')).jobs.length;
 const priorJobs=await jobCount(),priorSubmits=await worker.evaluate(()=>globalThis.p06probe.submits);
 const reverse=id=>send(one,'job.create',{target,operationId:id,request:{kind:'reverse'}});
 const check=id=>req(one,'check',{target:addr(raceA),operationId:id});
 const probePreview=()=>send(one,'draft.target',{request:{op:'preview',target,change:{kind:'text',text:'预览目标'}}});
 const draftKey='p06:s1:draft:'+initial.draftId;
 assert.equal((await duringLookup(null,probePreview,away,draftKey)).error,'SCOPE_MISMATCH');
 assert.ok((await duringLookup(null,probePreview,same,draftKey)).ok);
 const staleCreateId=crypto.randomUUID(),countBefore=(await req(one,'list')).length;
 const staleCreate=()=>send(one,'draft.target',{request:{op:'create',scope:{kind:'single'},sourceId,name:'过期新建',operationId:staleCreateId}});
 assert.equal((await duringLookup(staleCreateId,staleCreate,away)).error,'SCOPE_MISMATCH');
 assert.deepEqual(await req(one,'check',{operationId:staleCreateId}),{state:'unknown'});
 assert.equal((await req(one,'list')).length,countBefore);
 const staleJobId=crypto.randomUUID(),staleEditId=crypto.randomUUID();
 const failedJob=await duringLookup(staleJobId,()=>reverse(staleJobId),away);
 assert.equal(failedJob.error,'SCOPE_MISMATCH');assert.deepEqual(await check(staleJobId),{state:'unknown'});
 const closedJobId=crypto.randomUUID();
 const afterClose=await duringLookup(closedJobId,()=>reverse(closedJobId),async()=>{await req(one,'close');await read(one,raceA);});
 assert.equal(afterClose.error,'SCOPE_MISMATCH');assert.deepEqual(await check(closedJobId),{state:'unknown'});
 const firstPreview=await stage(one,initial,{kind:'text',text:'失效修改'});
 const failedEdit=await duringLookup(staleEditId,()=>commit(one,initial,firstPreview,staleEditId),away);
 assert.equal(failedEdit.error,'SCOPE_MISMATCH');assert.deepEqual(await check(staleEditId),{state:'unknown'});
 assert.equal((await read(one,raceA)).draftRevision,0);assert.equal(await jobCount(),priorJobs);
 assert.equal(await worker.evaluate(()=>globalThis.p06probe.submits),priorSubmits);
 const goodJobId=crypto.randomUUID(),goodEditId=crypto.randomUUID();
 const acceptedJob=await duringLookup(goodJobId,()=>reverse(goodJobId),same);assert.ok(acceptedJob.ok,acceptedJob.error);
 await waitFor(async()=>(await ok(one,'state')).jobs.find(j=>j.id===acceptedJob.data.jobId&&j.status==='done'));
 const nextPreview=await stage(one,initial,{kind:'text',text:'连续重读保留权限'});
 const acceptedEdit=await duringLookup(goodEditId,()=>commit(one,initial,nextPreview,goodEditId),same);assert.ok(acceptedEdit.ok,acceptedEdit.error);
 await read(one,raceB);
 assert.deepEqual(await reverse(goodJobId),acceptedJob);assert.deepEqual(await commit(one,initial,nextPreview,goodEditId),acceptedEdit);
 assert.equal((await read(one,raceA)).draftRevision,1);assert.equal(await jobCount(),priorJobs+1);
 assert.equal(await worker.evaluate(()=>globalThis.p06probe.submits),priorSubmits+1);
 evidence.cases.push({case:'ED-20-ingress',firstLookup:'IndexedDB meta.get by original operationId',staleJobId,staleEditId,staleCreateId,staleCreateNoDraft:true,closedJobId,closedJobDenied:afterClose.error,previewSameTargetAccepted:true,previewAfterReturnDenied:true,
  rejected:[failedJob.error,failedEdit.error],afterSwitch:{newJobs:0,newSubmits:0,draftRevision:0,originalReceipts:0},
  sameTarget:{jobId:acceptedJob.data.jobId,operationIds:[goodJobId,goodEditId],newJobs:1,newSubmits:1,draftRevision:1},replayedReceiptsEqual:true});
 await btn(one,'刷新草稿').click();await waitFor(()=>btn(one,'对本稿样片发起反推').isEnabled());
 const startCount=await jobCount();let closedUiOperation;
 await duringLookup(null,()=>btn(one,'对本稿样片发起反推').click(),async()=>{
  closedUiOperation=await worker.evaluate(()=>globalThis.p06lookup.key.slice('p06:s1:op:'.length));
  await one.keyboard.press('Escape');await one.getByRole('dialog',{name:'创作草稿'}).waitFor({state:'hidden'});
  await openDialog(one);await btn(one,'核对原操作').waitFor();
  assert.ok(await btn(one,'对本稿样片发起反推').isDisabled());
 },null);
 await one.getByText('目标已切换或失效，请重新选择。',{exact:true}).waitFor();
 await btn(one,'核对原操作').waitFor({state:'hidden'});assert.ok(await btn(one,'对本稿样片发起反推').isEnabled());
 assert.equal(await jobCount(),startCount);assert.deepEqual(await req(one,'check',{target:addr(a),operationId:closedUiOperation}),{state:'unknown'});
 assert.equal(await one.evaluate(()=>sessionStorage.getItem('p06.s1.pending')),null);
 evidence.cases.push({case:'ED-20-reopen-UI',operationId:closedUiOperation,pendingDuringOriginalLookup:true,
  pendingAfterKnownRejection:false,reverseEnabledAfterKnownRejection:true,newJobs:0,rejectionVisible:true});
 // Place a distinct unresolved operation in the reopened tab to exercise the operation-ID check on a late rejection.
 const retainedId=crypto.randomUUID();let earlierId;
 await duringLookup(null,()=>btn(one,'对本稿样片发起反推').click(),async()=>{
  earlierId=await worker.evaluate(()=>globalThis.p06lookup.key.slice('p06:s1:op:'.length));
  await one.keyboard.press('Escape');await one.getByRole('dialog',{name:'创作草稿'}).waitFor({state:'hidden'});
  await one.evaluate(p=>sessionStorage.setItem('p06.s1.pending',JSON.stringify(p)),{operationId:retainedId,target:addr(a)});
  await openDialog(one);await btn(one,'核对原操作').waitFor();
 },null);
 await read(one,a);assert.deepEqual(await req(one,'check',{target:addr(a),operationId:earlierId}),{state:'unknown'});
 await btn(one,'核对原操作').click();await one.getByText('结果待核对。原操作 '+retainedId+' 尚无回执。',{exact:true}).waitFor();
 assert.equal(await one.evaluate(()=>JSON.parse(sessionStorage.getItem('p06.s1.pending')).operationId),retainedId);
 assert.ok(await btn(one,'对本稿样片发起反推').isDisabled());assert.equal(await jobCount(),startCount);
 evidence.cases.push({case:'ED-20-distinct-pending',earlierId,retainedId,fixture:'different pending original number in sessionStorage',retained:true,newJobs:0});
 await context.close();await boot();assert.equal((await read(one,a)).text,'事务明确回滚后的手稿');
 assert.equal((await req(one,'check',{target:addr(a),operationId:undoId})).receipt.operationId,undoId);
 assert.deepEqual(await req(one,'check',{target:addr(a),operationId:interrupted}),{state:'unknown'});
 evidence.cases.push({case:'ED-20',interrupted,failure:failure.error,persistentAfterBrowserRestart:true});
 const shots=['left','center','right'].map(id=>({id,purpose:'合成镜',camera:'平视',performance:'',focus:'',continuity:'',exceptions:{},omit:[]}));
 const plan={schema:1,id:'synthetic-plan',revision:1,brief:{name:'隔离',theme:'核对',ratioLocked:false,facts:{}},shots};
 const saved=await ok(one,'draft.save',{...legacy,expectedDraft:legacy,storyboard:plan,batch:'series'});assert.equal(saved.saved,true);
 const g=await req(one,'create',{operationId:crypto.randomUUID(),name:'系列稿',scope:{kind:'seriesGlobal',planId:plan.id,planRevision:1},sourceId});
 const shot={draftId:g.draftId,scope:{kind:'seriesShot',planId:plan.id,planRevision:1,shotId:'right'}};
 const sv=await read(one,shot),sp=await stage(one,sv,{kind:'text',text:'独立镜'});assert.ok((await commit(one,sv,sp,crypto.randomUUID())).ok);
 const held=(await ok(one,'state')).draft;
 assert.ok((await ok(one,'draft.save',{...held,expectedDraft:held,storyboard:{...plan,revision:2,shots:[...shots].reverse()}})).saved);
 assert.equal((await send(one,'draft.target',{request:{op:'read',target:shot}})).ok,false);
 assert.equal((await read(one,{...shot,scope:{...shot.scope,planRevision:2}})).text,'独立镜');
 evidence.cases.push({case:'ED-10',planId:plan.id,stableShot:'right',from:3,to:1,priorRevisionRejected:true});
 assert.deepEqual(evidence.external,[]);assert.deepEqual(evidence.errors,[]);
 await writeFile(join(out,'browser-result.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log(JSON.stringify(evidence));
}finally{await context?.close();}
