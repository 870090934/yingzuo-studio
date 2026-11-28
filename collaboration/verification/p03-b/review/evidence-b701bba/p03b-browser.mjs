import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofFile,lab,...flags]=process.argv.slice(2);
const proof=JSON.parse((await readFile(proofFile,'utf8')).replace(/^\uFEFF/u,''));
assert.match(resolve(lab),/^D:\\YingzuoStudio\\verification\\p03-b-independent/i);
await mkdir(lab,{recursive:true});
const root=await mkdtemp(join(lab,'chrome-')),extension=join(root,'extension');
await cp(proof.extension,extension,{recursive:true});
const sha=data=>createHash('sha256').update(data).digest('hex');
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const worker=sha(await readFile(join(extension,manifest.background.service_worker))),ui=sha(await readFile(join(extension,'ui.js')));
assert.equal(worker,proof.worker);assert.equal(ui,proof.ui);
manifest.permissions=manifest.permissions.filter(item=>item!=='nativeMessaging');
manifest.host_permissions=[];manifest.content_scripts=[];
await writeFile(manifestPath,JSON.stringify(manifest));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,a=>'abcdefghijklmnop'[parseInt(a,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context=await chromium.launchPersistentContext(join(root,'profile'),{headless:true,offline:true,executablePath:process.env.CHROMIUM_PATH,
 viewport:{width:1360,height:950},args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND',
 '--disable-extensions-except='+extension,'--load-extension='+extension]});
const report={commit:proof.commit,worker,ui,chrome:context.browser().version(),requests:[],pageErrors:[],cases:{}};
await context.route(/^https?:/i,route=>{report.requests.push(new URL(route.request().url()).origin);return route.abort();});
context.on('page',tab=>tab.on('pageerror',error=>report.pageErrors.push(error.message)));
const page=await context.newPage();page.setDefaultTimeout(7000);
const address='chrome-extension://'+id+'/index.html';
const rpc=(op,args={},tab=page)=>tab.evaluate(q=>chrome.runtime.sendMessage(q),{portraitStudio:1,op,...args});
async function ok(op,args,tab){const r=await rpc(op,args,tab);assert.equal(r.ok,true,op+' '+r.error);return r.data;}
const call=(request,tab)=>rpc('categoryReverse.request',{request},tab);
const host=(request,tab)=>ok('categoryReverse.request',{request},tab);
const state=()=>ok('state');
const equal=(name,expected,actual)=>{report.cases[name]={pass:JSON.stringify(expected)===JSON.stringify(actual),expected,actual};};
const button=(surface,name)=>surface.getByRole('button',{name,exact:true});
const modal=page.getByRole('dialog',{name:'分类反推',exact:true});
const preflight=()=>button(modal,'预检调用及费用').click();
const categories={white:'白模',sketch:'线稿',wardrobe:'服装',hair:'发型',makeup:'妆容',pose:'姿态',scene:'场景',prop:'道具',lighting:'光影',composition:'构图'};
const states={text:'仅提示词',image:'仅图片',both:'图文输出'};
async function png(color){
 return page.evaluate(color=>{const c=document.createElement('canvas');c.width=8;c.height=5;const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,8,5);return c.toDataURL('image/png');},color);
}
const add=async(name,color,setDraft=false)=>(await ok('asset.add',{dataUrl:await png(color),name,setDraft})).id;
async function db(action,input={}){
 return page.evaluate(async({action,input})=>{
  const request=req=>new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});
  const db=await request(indexedDB.open('portrait-studio-v1'));
  try{
   if(action==='put'){
    const tx=db.transaction([...new Set(input.rows.map(row=>row.table))],'readwrite');
    const done=new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error);});
    for(const row of input.rows)tx.objectStore(row.table).put(row.data);
    await done;return;
   }
   const names=[...db.objectStoreNames],tx=db.transaction(names);
   const values=await Promise.all(names.map(name=>request(tx.objectStore(name).getAll())));
   for(const image of values[names.indexOf('images')])for(const key of ['blob','thumb'])
    image[key]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await image[key].arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
   return {tables:Object.fromEntries(names.map((name,index)=>[name,values[index]])),prefs:await chrome.storage.local.get(null)};
  }finally{db.close();}
 },{action,input});
}
const fingerprint=val=>sha(JSON.stringify(val));
function batch(batchId,sourceAssetId,children,createdAt){
 return {table:'meta',data:{id:'categoryReverse:v1:batch:'+batchId,value:{batch:{batchId,sourceAssetId,children,createdAt},
  frozen:{selection:{sourceAssetId,categories:children.map(c=>c.categoryId),includeOverallPrompt:false,globalMode:'text',overrides:{}},sourceRevision:'',
   sourceName:'隔离合成',calls:[],quotes:[]}}}};
}
const child=(categoryId,attempts,tag='a')=>({categoryId,childId:'child-'+tag+'-'+categoryId,outputSetId:'set-'+tag+'-'+categoryId,attempts});
const attempt=(tag,state,extra={})=>({attemptId:'attempt-'+tag,callId:'call-'+tag,track:'text',state,...extra});
async function open(){
 await button(page,'分类反推').click();
 await modal.waitFor();
}
async function openSource(id,caption){
 await button(modal,'从资产库选择').click();
 const library=page.getByRole('dialog',{name:'选择分类反推来源',exact:true});
 await library.locator('[data-source-id="'+id+'"]').click();
 await modal.getByText(caption,{exact:true}).last().waitFor();
}
async function planChange(){
 const previous=await page.evaluate(()=>window.auditSelections.length);
 await preflight();
 await page.waitForFunction(n=>window.auditSelections.length>n,previous);
 await modal.getByText('当前不可派发',{exact:true}).waitFor();
 return page.evaluate(()=>window.auditSelections.at(-1));
}


let workerContext;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const expect=async(fn, label)=>{
 for(let i=0;i<140;i++){if(await fn())return;await sleep(50);}
 throw Error('Condition did not settle: '+label);
};
const cards=(tab=page)=>tab.getByRole('dialog',{name:'分类反推',exact:true});
const wardrobe=(tab=page)=>cards(tab).locator('[data-category="wardrobe"]');
const choice=(row,track)=>row.locator('[data-track="'+track+'"]');
const cap=()=>workerContext.evaluate(()=>globalThis.independentB.events.slice());
const conf=(key,value)=>workerContext.evaluate(({key,value})=>{globalThis.independentB[key]=value;},{key,value});
function byTrack(row,track){return row.children.find(c=>c.categoryId==='wardrobe').attempts.filter(attempt=>attempt.track===track);}
const history=id=>host({op:'list',sourceAssetId:id});
const receipt=(operationId,sourceAssetId)=>host({op:'query-operation',operationId,sourceAssetId});
function capture(logName,{expected,trueOnly=false}={}) {
 return async actual=>{ report[logName]={...actual}; };
}
function assertCase(name,actual,expected){
 equal(name,expected,actual);
}
async function tap(tab){
 await tab.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.independentB={packets:[],drop:''};
  chrome.runtime.sendMessage=async(req,...args)=>{
   const reply=await send(req,...args);
   if(req.op==='categoryReverse.request'){
    window.independentB.packets.push({request:req.request,reply});
    if(window.independentB.drop===req.request.op){window.independentB.drop='';throw Error('隔离测试模拟已落库的回执丢失');}
   }
   return reply;
  };
 });
}
const packet=(op,tab=page)=>tab.evaluate(op=>window.independentB.packets.filter(row=>row.request.op===op).at(-1),op);
async function uiOpen(tab=page){
 await button(tab,'分类反推').click();
 await cards(tab).waitFor();
 await button(cards(tab),'使用当前样片').click();
}
function target(row,track,overrides={}){
 const child=row.children.find(c=>c.categoryId==='wardrobe'),last=byTrack(row,track).at(-1);
 return {batchId:row.batchId,childId:child.childId,previousAttemptId:last.attemptId,callId:last.callId,track,...overrides};
}
const plan=(id,tab=page)=>host({op:'preview',sourceAssetId:id,categories:['wardrobe'],globalMode:'both',overrides:{},includeOverallPrompt:false},tab);
const submit=(ticket,operationId,tab=page)=>call({op:'start',previewId:ticket.previewId,previewDigest:ticket.previewDigest,operationId},tab);
const retryPlan=(t,tab=page)=>host({op:'preview-retry-one',...t},tab);
const retry=(t,ticket,operationId,tab=page)=>call({op:'retry-one',...t,previewDigest:ticket.previewDigest,operationId},tab);
const attemptRequest=(op,t,tab=page)=>call({op,batchId:t.batchId,childId:t.childId,attemptId:t.previousAttemptId},tab);
async function missingCase(name,work){
 const before=fingerprint(await db('read')),count=(await cap()).filter(e=>e.kind==='execute').length;
 const reply=await work();
 assertCase(name,{accepted:reply.ok,stored:fingerprint(await db('read'))!==before,exec:(await cap()).filter(e=>e.kind==='execute').length-count},{accepted:false,stored:false,exec:0});
 report.cases[name].error=reply.error;
}
async function uiStart(){
 await cards().getByRole('checkbox',{name:'服装',exact:true}).check();
 await cards().getByRole('radio',{name:'图文输出',exact:true}).check();
 await preflight();
 await button(cards(),'核对离线任务').click();
 const review=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await button(review,'确认运行离线任务').click();
 await expect(async()=>Boolean(await packet('start')),'start packet');
 return (await packet('start')).reply;
}
async function imageOutput(row,id){
 const a=byTrack(row,'image').at(-1);
 const output=await host({op:'output-read',outputId:a.outputId,outputRevision:1,sourceAssetId:id,purpose:'view'});
 return {attemptId:a.attemptId,callId:a.callId,outputId:a.outputId,sha256:sha(Buffer.from(output.imageUrl.split(',')[1],'base64'))};
}

async function lateCheck(id, firstBatch){
 await conf('mode','pending');
 const p=await submit(await plan(id),'p03b-late-check-start');
 assert.equal(p.ok,true,p.error);
 const b=p.data, t=target(b,'text');
 await page.reload();await button(page,'分类反推').waitFor();await tap(page);await uiOpen();
 const batchSelect=cards().getByRole('combobox',{name:'离线批次',exact:true});
 await batchSelect.selectOption(b.batchId);
 await button(wardrobe(),'核对原尝试').waitFor();
 const before=await db('read'),eventsBefore=(await cap()).length;
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage=async(req,...args)=>{
   const result=await original(req,...args);
   if(req.op==='categoryReverse.request'&&req.request.op==='check')
    await new Promise(res=>window.releaseIndependentCheck=res);
   return result;
  };
 });
 await button(wardrobe(),'核对原尝试').click();
 await page.waitForFunction(()=>typeof window.releaseIndependentCheck==='function');
 await batchSelect.selectOption(firstBatch.batchId);
 const selectedBeforeRelease=await batchSelect.inputValue();
 await page.evaluate(()=>window.releaseIndependentCheck());
 await expect(async()=>!await button(wardrobe(),'查看图片结果').isDisabled(),'check returned to UI');
 const selectedAfter=await batchSelect.inputValue(),after=await db('read');
 const track=target((await history(id)).find(row=>row.batchId===b.batchId),'text');
 assertCase('核对甲批次尚未回包时切乙，原回包不夺回当前批次',
  {selectedBeforeRelease,selectedAfter,unchanged:fingerprint(after)===fingerprint(before),
   execute:(await cap()).slice(eventsBefore).filter(row=>row.kind==='execute').length,attempt:track.previousAttemptId},
  {selectedBeforeRelease:firstBatch.batchId,selectedAfter:firstBatch.batchId,unchanged:true,execute:0,attempt:t.previousAttemptId});
}


async function transactionCase(id,base){
 const t=target(base,'text'),ticket=await retryPlan(t),operation='p03b-explicit-abort-before-dispatch';
 const before=fingerprint(await db('read')),sent=(await cap()).length;
 await workerContext.evaluate(operation=>{
  const put=IDBObjectStore.prototype.put;
  globalThis.independentAbort={injected:false};
  IDBObjectStore.prototype.put=function(row,...args){
   const request=put.call(this,row,...args);
   if(this.name==='meta'&&row?.id==='categoryReverse:v1:operation:'+operation) {
    IDBObjectStore.prototype.put=put;
    request.addEventListener('success',()=>{
     globalThis.independentAbort.injected=true;
     this.transaction.abort();
    },{once:true});
   }
   return request;
  };
 },operation);
 const abort=await retry(t,ticket,operation);
 const actually=await workerContext.evaluate(()=>globalThis.independentAbort.injected);
 const undo=await receipt(operation,id);
 assertCase('真实事务写入操作号后中止，回滚所有账本与计量',
  {actually,ok:abort.ok,receipt:undo,same:fingerprint(await db('read'))===before,exec:(await cap()).length-sent},
  {actually:true,ok:false,receipt:null,same:true,exec:0});
 report.abort={error:abort.error};
 if(abort.ok||!actually)return;
 const explicit=await retry(t,ticket,operation);
 assertCase('事务中断后明确重试仍只派发一条原文轨',
  {ok:explicit.ok,batch:explicit.data?.batchId,calls:(await cap()).slice(sent).map(e=>e.track),receipt:(await receipt(operation,id))?.operationId},
  {ok:true,batch:base.batchId,calls:['text'],receipt:operation});
}
async function lateSuccess(id){
 await conf('mode','hold');
 const active=submit(await plan(id),'p03b-cancel-during-execute');
 await expect(async()=>Boolean(await workerContext.evaluate(()=>globalThis.independentB.holds.size)),'execute is paused at local adapter');
 let which;
 await expect(async()=>{
  which=(await history(id)).find(row=>byTrack(row,'text').some(a=>a.state==='running'));
  return Boolean(which?.children);
 },'authoritative running attempt');
 const t=target(which,'text');
 const sent=(await cap()).filter(which=>which.kind==='execute').length;
 const stopped=await attemptRequest('cancel',t);
 assertCase('交接中的取消仍是原尝试上的意图',byTrack(stopped.data,'text').map(a=>[a.state,a.charged,a.cancelRequested]),[['running',null,true]]);
 const good=await imageOutput(which,id);
 // A real call may finish after a cancel request; the synthetic adapter provides the same attempt's result.
 const rules=JSON.parse(await readFile(join(proof.source,'collaboration/specifications/category-reverse-intake/v1/professional/templates.json'),'utf8'));
 const example=rules.processors.find(item=>item.categoryId==='wardrobe').textOutput.example;
 await workerContext.evaluate(({attemptId,example})=>{
  const c=globalThis.independentB;
  c.final.set(attemptId,{state:'succeeded',charged:1,raw:JSON.stringify(example),returnedDescription:example.prompt});
 },{attemptId:t.previousAttemptId,example});
 const q=await attemptRequest('check',t);
 const finalTrack=byTrack(q.data,'text').at(-1);
 if(finalTrack.state!=='succeeded')report.unparsedTestResult=finalTrack;
 assertCase('取消后同一尝试迟到确认成功，不推测退款',
  {id:finalTrack.attemptId,state:finalTrack.state,charged:finalTrack.charged,requested:finalTrack.cancelRequested,image:await imageOutput(q.data,id),calls:(await cap()).filter(a=>a.kind==='execute').length-sent},
  {id:t.previousAttemptId,state:'succeeded',charged:1,requested:true,image:good,calls:0});
 await workerContext.evaluate(attemptId=>globalThis.independentB.holds.get(attemptId)(),t.previousAttemptId);
 await active;
}


async function measurements(id){
 await conf('mode','no-charge-field');
 const got=(await submit(await plan(id),'p03b-missing-measurement')).data;
 const t=target(got,'text'),a=byTrack(got,'text')[0],i=byTrack(got,'image')[0];
 const asset=await imageOutput(got,id);
 await page.reload();await button(page,'分类反推').waitFor();await tap(page);await uiOpen();
 const batchSelect=cards().getByRole('combobox',{name:'离线批次',exact:true});
 await batchSelect.selectOption(got.batchId);
 assertCase('适配器未提供用量须区别于已确认的图片计量',
  {textMissing:await choice(wardrobe(),'text').getByText(/用量未记录/).count(),imageConfirmed:await choice(wardrobe(),'image').getByText(/已记 1 本地合成单位/).count(),
   text:a.measurement,confirmed:i.measurement},
  {textMissing:1,imageConfirmed:1,text:'missing',confirmed:'confirmed'});
 await conf('mode','retry-fails');
 const ticket=await retryPlan(t),sent=(await cap()).length;
 const retryResult=await retry(t,ticket,'p03b-retry-reports-failure');
 assert.equal(retryResult.ok,true,retryResult.error);
 assertCase('文字再次明确失败，成功图片字节和计量不变',
  {states:byTrack(retryResult.data,'text').map(row=>row.state),image:await imageOutput(retryResult.data,id),executed:(await cap()).slice(sent).map(x=>x.track),
   opt:await receipt('p03b-retry-reports-failure',id)},
  {states:['failed','failed'],image:asset,executed:['text'],opt:{batchId:got.batchId,operationId:'p03b-retry-reports-failure'}});
}


async function knownRefusal(id){
 await button(wardrobe(),'预检重试文字').click();
 const review=page.getByRole('dialog',{name:'确认仅重试文字',exact:true});
 await review.waitFor();
 const pre=fingerprint(await db('read')),sent=(await cap()).length;
 await conf('quoteMode','higher');
 await button(review,'确认仅重试文字').click();
 await expect(async()=>Boolean(await packet('retry-one')),'retry rejection');
 const p=await packet('retry-one');
 assert.equal(p.reply.ok,false,'confirmed domain rejection');
 const op=p.request.operationId;
 assert.equal(await receipt(op,id),null);
 const zero=fingerprint(await db('read'))===pre&&(await cap()).length===sent;
 await conf('quoteMode','ordinary');
 await page.reload();await button(page,'分类反推').waitFor();await tap(page);await uiOpen();
 const onCard=button(wardrobe(),'预检重试文字');
 await onCard.waitFor();
 const canRecheck=await onCard.isEnabled();
 if(canRecheck){
  await onCard.click();
  await expect(async()=>Boolean(await packet('preview-retry-one')),'new preview after known refusal');
 }
 const pending=cards().getByRole('button',{name:'核对原操作 '+op.slice(0,8),exact:true});
 assertCase('权威拒绝无任务且可重新预检，区别于传输未知',
  {zero,queryButton:await pending.count(),newReview:await review.isVisible(),accepted:false,originalReceipt:await receipt(op,id)},
  {zero:true,queryButton:0,newReview:true,accepted:false,originalReceipt:null});
 report.knownRefusal={error:p.reply.error,operationId:op,canRecheck};
}


async function recipeChanged(id){
 await conf('mode','overall-fails');
 const prefs=(await state()).prefs, all=(await state()).templates;
 const template=all.find(t=>t.id===prefs.quick.reverseTemplateId);
 assert.ok(template);
 const pendingRecipe=()=>host({op:'preview',sourceAssetId:id,categories:[],globalMode:'text',overrides:{},includeOverallPrompt:true,
 selectedRecipe:{recipeId:template.id,revision:template.version}});
 const r=await submit(await pendingRecipe(),'p03b-recipe-failed-once'), batch=r.data;
 assert.equal(r.ok,true,r.error); const child=batch.children.find(c=>c.categoryId==='overall'),attempt=child.attempts[0];
 assert.equal(attempt.state,'failed','use isolated fixture to explicitly fail an overall attempt');
 const selected={batchId:batch.batchId,childId:child.childId,previousAttemptId:attempt.attemptId,callId:attempt.callId,track:'text'};
 const ticket=await retryPlan(selected), beforeEvents=(await cap()).length;
 const replacement={...template,version:template.version+1,updatedAt:Date.now(),name:template.name+'（合成升版）'};
 await db('put',{rows:[{table:'templates',data:replacement}]});
 const afterChange=fingerprint(await db('read'));
 const refused=await retry(selected,ticket,'p03b-recipe-changed');
 assertCase('仅整体失败后，已选反推配方预检至确认间升版',
  {approved:refused.ok,same:fingerprint(await db('read'))===afterChange,extra:(await cap()).length-beforeEvents,known:await receipt('p03b-recipe-changed',id)},
  {approved:false,same:true,extra:0,known:null});
}
async function queuedNoCharge(id){
 const p=await plan(id);
 await workerContext.evaluate(()=>{
  const digest=crypto.subtle.digest.bind(crypto.subtle),put=IDBObjectStore.prototype.put;
  let release,committed=false,paused=0;
  const wait=new Promise(res=>{release=res;});
  globalThis.independentGate={paused:()=>paused,resume(){crypto.subtle.digest=digest;release();}};
  IDBObjectStore.prototype.put=function(row,...args){
   const req=put.call(this,row,...args);
   if(this.name==='meta'&&row?.id==='categoryReverse:v1:operation:p03b-queued-then-user-cancel'){
    IDBObjectStore.prototype.put=put;
    this.transaction.addEventListener('complete',()=>{committed=true;},{once:true});
   }
   return req;
  };
  crypto.subtle.digest=async(algorithm,data)=>{
   if(committed&&data instanceof ArrayBuffer&&paused<2){paused++;await wait;}
   return digest(algorithm,data);
  };
 });
 const before=(await cap()).length;
 const run=submit(p,'p03b-queued-then-user-cancel');
 await expect(async()=>await workerContext.evaluate(()=>globalThis.independentGate.paused()===2),'the two committed requests are queued before reading the source');
 // Use the operation row to locate the queued batch without opening a digest-backed history view.
 const queuedRow=(await db('read')).tables.meta.find(row=>row.value?.operationId==='p03b-queued-then-user-cancel');
 assert.ok(queuedRow);
 const queuedBatch=(await db('read')).tables.meta.find(row=>row.value?.batch?.batchId===queuedRow.value.batchId).value.batch;
 const beforeCancel=byTrack(queuedBatch,'text').at(-1);
 assert.equal(beforeCancel.state,'queued');
 // Let the cancel's own live-source check run while the already paused dispatch paths stay held.

 const stop=await attemptRequest('cancel',target(queuedBatch,'text'));
 await workerContext.evaluate(()=>globalThis.independentGate.resume());
 const final=await run;
 const after=byTrack(final.data,'text').at(-1);
 assertCase('确未交接的排队文轨取消时才记零',
  {cancelled:stop.ok,state:after.state,charged:after.charged,measurement:after.measurement,dispatched:(await cap()).slice(before).map(e=>e.track)},
  {cancelled:true,state:'cancelled',charged:0,measurement:'confirmed',dispatched:['image']});
}


async function moreBoundaries(id,b){
 const t=target(b,'text'),first=await retryPlan(t);
 for(const [label,change] of [['批次',{batchId:'other-synthetic-batch'}],['分类子项',{childId:'other-synthetic-child'}],['原尝试',{previousAttemptId:'older-synthetic-attempt'}],['调用号',{callId:'other-synthetic-call'}]]){
  await missingCase('确认错误'+label,()=>retry({...t,...change},first,'p03b-mismatch-'+Object.keys(change)[0]));
 }
 const timed=await retryPlan(t);
 await workerContext.evaluate(()=>{const now=Date.now.bind(Date);globalThis.p03bClock=now;Date.now=()=>now()+301000;});
 try{await missingCase('隔离时钟推进五分钟预检失效',()=>retry(t,timed,'p03b-preview-expired'));}
 finally{await workerContext.evaluate(()=>{Date.now=globalThis.p03bClock;});}
 const p2=await context.newPage();await p2.goto(address+'?standalone=1');await button(p2,'分类反推').waitFor();
 const p1=await retryPlan(t),px=await retryPlan(t,p2),before=(await cap()).length;
 const ids=['p03b-tab-one-retry','p03b-tab-two-retry'];
 const replies=await Promise.all([retry(t,p1,ids[0]),retry(t,px,ids[1],p2)]);
 assertCase('两窗口各自新批准同一失败轨只有一个胜者',
  {num:replies.filter(r=>r.ok).length,events:(await cap()).slice(before).map(e=>e.track),receiptNum:(await Promise.all(ids.map(op=>receipt(op,id)))).filter(Boolean).length},
  {num:1,events:['text'],receiptNum:1});
 const idx=replies.findIndex(row=>row.ok);
 if(idx<0)return;
 const tab=idx===0?page:p2,ticket=idx===0?p1:px;
 await missingCase('已有原号的异摘要重放拒绝',()=>retry(t,{...ticket,previewDigest:'different-synthetic-retry-digest'},ids[idx],tab));
 await p2.close();
}
async function resultAbort(id){
 await conf('mode','pending');
 const started=await submit(await plan(id),'p03b-abort-output-original');
 const t=target(started.data,'text'),image=await imageOutput(started.data,id);
 const templates=JSON.parse(await readFile(join(proof.source,'collaboration/specifications/category-reverse-intake/v1/professional/templates.json'),'utf8'));
 const example=templates.processors.find(item=>item.categoryId==='wardrobe').textOutput.example;
 await workerContext.evaluate(({attemptId,example})=>{
  const control=globalThis.independentB,original=IDBObjectStore.prototype.put;
  control.final.set(attemptId,{state:'succeeded',charged:1,raw:JSON.stringify(example),returnedDescription:example.prompt});
  control.resultAbort=false;
  IDBObjectStore.prototype.put=function(row,...args){
   const request=original.call(this,row,...args);
   if(this.name==='meta'&&row?.id?.startsWith('category-reverse:grant:')){
    IDBObjectStore.prototype.put=original;
    request.addEventListener('success',()=>{control.resultAbort=true;this.transaction.abort();},{once:true});
   }
   return request;
  };
 },{attemptId:t.previousAttemptId,example});
 const before=fingerprint(await db('read')),count=(await cap()).filter(row=>row.kind==='execute').length;
 const broken=await attemptRequest('check',t);
 const still=byTrack((await history(id)).find(row=>row.batchId===t.batchId),'text').at(-1);
 assertCase('真实产物授权写入后中止，状态、产物与计量一起回滚',
  {actually:await workerContext.evaluate(()=>globalThis.independentB.resultAbort),ok:broken.ok,unchanged:fingerprint(await db('read'))===before,attempt:still.attemptId,
   state:still.state,charged:still.charged,output:still.outputId??null},
  {actually:true,ok:false,unchanged:true,attempt:t.previousAttemptId,state:'pendingCheck',charged:null,output:null});
 const results=await Promise.all([attemptRequest('check',t),attemptRequest('check',t)]);
 const terminal=byTrack(results[0].data,'text').at(-1);
 const stored=(await db('read')).tables.meta.filter(row=>row.value?.attemptId===t.previousAttemptId&&row.id.startsWith('categoryReverse:v1:output:'));
 assertCase('中断后并发只核对同一原尝试、只入库一份产物和一笔用量',
  {ok:results.every(r=>r.ok),same:results.every(r=>byTrack(r.data,'text').at(-1).outputId===terminal.outputId),status:terminal.state,charge:terminal.charged,
   out:stored.length,exec:(await cap()).filter(row=>row.kind==='execute').length-count,image:await imageOutput(results[0].data,id)},
  {ok:true,same:true,status:'succeeded',charge:1,out:1,exec:0,image});
}


async function pendingAccounting(id){
 await conf('mode','pending');
 const start=await submit(await plan(id),'p03b-pending-with-number'),t=target(start.data,'text');
 const old=byTrack(start.data,'text').at(-1);
 assert.equal(old.measurement,'pending');assert.equal(old.charged,null);
 const n=(await cap()).filter(e=>e.kind==='execute').length;
 await workerContext.evaluate(attemptId=>{
  globalThis.independentB.final.set(attemptId,{state:'pendingCheck',charged:1,error:'本地合成回复仍待核对，只携带非终态数值'});
 },t.previousAttemptId);
 const checking=await attemptRequest('check',t);
 const a=byTrack(checking.data,'text').at(-1);
 assertCase('待核对的非终态数值不得变成已确认计量',
 {id:a.attemptId,status:a.state,charged:a.charged,measurement:a.measurement,extra:(await cap()).filter(e=>e.kind==='execute').length-n},
 {id:t.previousAttemptId,status:'pendingCheck',charged:null,measurement:'pending',extra:0});
 await workerContext.evaluate(attemptId=>{
  globalThis.independentB.final.set(attemptId,{state:'cancelled',charged:1,error:'本地合成回执确认终态和用量'});
 },t.previousAttemptId);
 const settled=byTrack((await attemptRequest('check',t)).data,'text').at(-1);
 assertCase('原尝试有取消终态及明确用量时才确认',
 {id:settled.attemptId,status:settled.state,charged:settled.charged,measurement:settled.measurement,extra:(await cap()).filter(e=>e.kind==='execute').length-n},
 {id:t.previousAttemptId,status:'cancelled',charged:1,measurement:'confirmed',extra:0});
}

async function main(){
 report.variant=proof.variant??'stock worker and UI';
 await page.goto(address+'?standalone=1');await button(page,'分类反推').waitFor();
 const id=await add('隔离分轨合成样片','#566497',true);
 await page.reload();await button(page,'分类反推').waitFor();
 await tap(page);
 workerContext=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 await uiOpen();
 if(!proof.variant){
  const before=fingerprint(await db('read'));
  await cards().getByRole('checkbox',{name:'服装',exact:true}).check();
  await cards().getByRole('radio',{name:'图文输出',exact:true}).check();
  await preflight();
  await cards().getByText('当前不可派发',{exact:true}).waitFor();
  const p=(await packet('preview')).reply.data;
  const refused=await submit(p,'p03b-stock-no-channel');
  assertCase('原样制品真实入口无可核验通道',{canDispatch:p.canDispatch,totalCost:p.totalCost,unit:p.unit,accept:refused.ok,stored:fingerprint(await db('read'))!==before},
   {canDispatch:false,totalCost:null,unit:null,accept:false,stored:false});
  return;
 }
 const first=await uiStart();assert.equal(first.ok,true,first.error);
 const b=first.data,image=await imageOutput(b,id),text=byTrack(b,'text').at(-1);
 report.initial={sourceAssetId:id,batchId:b.batchId,image,text};
 await button(wardrobe(),'查看图片结果').click();
 const displayed=await cards().getByRole('img',{name:'本次离线图片结果'}).getAttribute('src');
 assertCase('真实工作台图成文败与读取',{sameBytes:sha(Buffer.from(displayed.split(',')[1],'base64'))===image.sha256,states:[byTrack(b,'image')[0].state,text.state],writes:(await cap()).length},
  {sameBytes:true,states:['succeeded','failed'],writes:2});
 await page.reload();await button(page,'分类反推').waitFor();await tap(page);await uiOpen();
 await button(wardrobe(),'查看图片结果').click();
 const newImage=await cards().getByRole('img',{name:'本次离线图片结果'}).getAttribute('src');
 assertCase('刷新后重开原图片未改变',{sha:sha(Buffer.from(newImage.split(',')[1],'base64')),id:await cards().locator('[data-output-id]').first().getAttribute('data-output-id')},{sha:image.sha256,id:image.outputId});

 if(flags.includes('late-check-only')){await lateCheck(id,b);return;}
 if(flags.includes('abort-only')){await transactionCase(id,b);return;}
 if(flags.includes('cancel-late-success-only')){await lateSuccess(id);return;}
 if(flags.includes('measurements-only')){await measurements(id);return;}
 if(flags.includes('known-refusal-only')){await knownRefusal(id);return;}
 if(flags.includes('recipe-change-only')){await recipeChanged(id);return;}
 if(flags.includes('queued-only')){await queuedNoCharge(id);return;}
 if(flags.includes('boundaries-only')){await moreBoundaries(id,b);return;}
 if(flags.includes('result-abort-only')){await resultAbort(id);return;}
 if(flags.includes('pending-accounting-only')){await pendingAccounting(id);return;}
 const t=target(b,'text');
 for(const [name,changed] of [['成功图',target(b,'image')],['错误调用号',{...t,callId:'unrelated-fixture-call'}],['错误轨道',{...t,track:'image'}]]){
  await missingCase('预检拒绝'+name,()=>call({op:'preview-retry-one',...changed}));
 }
 const wrongTrackTicket=await retryPlan(t);
 if(flags.includes('probe-wrong-track')){
  await missingCase('确认改轨必须拒绝',()=>retry({...t,track:'image'},wrongTrackTicket,'p03b-retry-wrong-track'));
  if(!report.cases['确认改轨必须拒绝'].pass)return;
 }
 for(const [mode,title] of [['missing','缺报价'],['infinite','非有限报价']]){
  await conf('quoteMode',mode);
  const cost=await plan(id);
  assertCase(title+'保留未知',{canDispatch:cost.canDispatch,totalCost:cost.totalCost,unit:cost.unit},{canDispatch:false,totalCost:null,unit:null});
  await missingCase(title+'零落库',()=>submit(cost,'p03b-'+mode+'-quote'));
 }
 await conf('quoteMode','ordinary');
 const startTicket=await plan(id);
 const changedTicket=await retryPlan(t);
 await conf('quoteMode','higher');
 await missingCase('首次确认报价变更拒绝',()=>submit(startTicket,'p03b-start-new-quote'));
 await missingCase('单轨重试报价变更拒绝',()=>retry(t,changedTicket,'p03b-retry-new-quote'));
 await conf('quoteMode','ordinary');

 await button(wardrobe(),'预检重试文字').click();
 const retryDialog=page.getByRole('dialog',{name:'确认仅重试文字',exact:true});
 await retryDialog.waitFor();
 await page.evaluate(()=>{window.independentB.packets=[];window.independentB.drop='retry-one';});
 await button(retryDialog,'确认仅重试文字').click();
 await expect(async()=>Boolean(await packet('retry-one')),'retry reply was captured at UI transport');
 const submitted=await packet('retry-one');
 assert.equal(submitted.reply.ok,true,submitted.reply.error);
 const op=submitted.request.operationId;
 const readButton=cards().getByRole('button',{name:'核对原操作 '+op.slice(0,8),exact:true});
 await readButton.waitFor();
 const origBefore=fingerprint(await db('read'));
 await readButton.click();
 await expect(async()=>Boolean(await packet('query-operation')),'query operation');
 await readButton.waitFor({state:'hidden'});
 const same=await receipt(op,id),later=(await history(id)).find(row=>row.batchId===b.batchId);
 const imageAfter=await imageOutput(later,id);
 report.afterRetry={request:submitted.request,receipt:same,actualCalls:await cap(),image:imageAfter};
 assertCase('丢确认回执只查原号，图保持且仅增文字一次',
  {sameBatch:same.batchId===b.batchId,source:id===later.sourceAssetId,unchanged:fingerprint(await db('read'))===origBefore,image:imageAfter,
   attempts:byTrack(later,'text').map(which=>which.state),sent:(await cap()).filter(e=>e.kind==='execute').map(e=>e.track).sort()},
  {sameBatch:true,source:true,unchanged:true,image,attempts:['failed','succeeded'],sent:['image','text','text']});
 await missingCase('已有成功的文轨不重复，旧失败尝试不能再用',()=>call({op:'preview-retry-one',...t}));
 const replayBefore=fingerprint(await db('read')),eventsBefore=(await cap()).length;
 const repeat=await call(submitted.request);
 const unknown=await receipt('p03b-nonexistent',id);
 assertCase('相同操作回到原结果，未知号纯读',{ok:repeat.ok,batch:repeat.data?.batchId,unknown,write:fingerprint(await db('read'))!==replayBefore,events:(await cap()).length-eventsBefore},
  {ok:true,batch:b.batchId,unknown:null,write:false,events:0});

 const another=await plan(id);
 const p0=(await cap()).length;
 const a1=await Promise.all([submit(another,'p03b-concurrent-1'),submit(another,'p03b-concurrent-2')]);
 assertCase('同一预检双确认最多一次',
  {success:a1.filter(r=>r.ok).length,increment:(await cap()).length-p0},
  {success:1,increment:2});
 const concurrentBatch=a1.find(r=>r.ok).data;
 const t2=target(concurrentBatch,'text'),retryOK=await retryPlan(t2),different=await retryPlan(t2);
 const p1=(await cap()).length;
 const a2=await Promise.all([retry(t2,retryOK,'p03b-concurrent-retry-1'),retry(t2,different,'p03b-concurrent-retry-2')]);
 assertCase('同一失败尝试双重批准最多一条新尝试',
  {success:a2.filter(r=>r.ok).length,increment:(await cap()).length-p1},
  {success:1,increment:1});

 await conf('mode','pending');
 const pending=(await submit(await plan(id),'p03b-unknown-track')).data;
 const pt=target(pending,'text');
 const beforeCancel=(await cap()).filter(e=>e.kind==='execute').length;
 const cancelled=await attemptRequest('cancel',pt);
 const c=byTrack(cancelled.data,'text').at(-1);
 assertCase('结果待核对的取消只有意图',{state:c.state,requested:c.cancelRequested,charged:c.charged},{state:'pendingCheck',requested:true,charged:null});
 const absent=await attemptRequest('check',pt);
 const k=byTrack(absent.data,'text').at(-1);
 assertCase('查原尝试仍未知只读回',{state:k.state,requested:k.cancelRequested,charged:k.charged,execute:(await cap()).filter(e=>e.kind==='execute').length-beforeCancel},{state:'pendingCheck',requested:true,charged:null,execute:0});
 await missingCase('未知且已请求取消仍不能重试',()=>call({op:'preview-retry-one',...pt}));
 if(flags.includes('cancel-receipt')){
  await workerContext.evaluate(attemptId=>globalThis.independentB.final.set(attemptId,{state:'cancelled',charged:null,error:'离线权威回收确认已取消，计量待结算'}),pt.previousAttemptId);
  const terminal=await attemptRequest('check',pt),done=byTrack(terminal.data,'text').at(-1);
  assertCase('权威取消确认不编造退款',{state:done.state,charged:done.charged,outputId:done.outputId??null},{state:'cancelled',charged:null,outputId:null});
  const safe=await retryPlan(pt),values=await retry(pt,safe,'p03b-explicit-post-cancel');
  assertCase('明确已取消后可只重试文轨',{ok:values.ok,tracks:byTrack(values.data,'text').map(a=>a.state),image:await imageOutput(values.data,id)},
   {ok:true,tracks:['cancelled','succeeded'],image:await imageOutput(pending,id)});
 }
 report.execution=await cap();
}
try{
 await main();
 if(report.requests.length||report.pageErrors.length||Object.values(report.cases).some(item=>!item.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(root,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(root,'report.json'));}










