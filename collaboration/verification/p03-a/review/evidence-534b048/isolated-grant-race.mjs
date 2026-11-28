import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofFile,lab,...flags]=process.argv.slice(2);
const proof=JSON.parse((await readFile(proofFile,'utf8')).replace(/^\uFEFF/u,''));
assert.match(resolve(lab),/^D:\\YingzuoStudio\\verification\\p03-a-independent/i);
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
async function main(){
 assert.equal(proof.variant,'synthetic-only adapter');
 await page.goto(address+'?standalone=1');await button(page,'分类反推').waitFor();
 const aid=await add('离线仅整体甲','#4266af',true),bid=await add('离线仅整体乙','#ae574a');
 await page.reload();await button(page,'分类反推').waitFor();
 const current=await state(),recipe=current.templates.find(t=>t.id===current.prefs.quick.reverseTemplateId);assert.ok(recipe);
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.p03Packets=[];
  chrome.runtime.sendMessage=async(req,...args)=>{
   const reply=await send(req,...args);
   if(req.op==='categoryReverse.request')window.p03Packets.push({op:req.request.op,request:req.request,reply});
   return reply;
  };
 });
 const lookup=op=>page.evaluate(op=>window.p03Packets.filter(row=>row.op===op).at(-1),op);
 async function whole(){
  await open();await button(modal,'使用当前样片').click();
  await modal.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await preflight();
  await button(modal,'核对离线任务').waitFor();
  const preview=await lookup('preview');
  assert.equal(preview?.reply.ok,true);
  assert.equal(preview.reply.data.canDispatch,true);
  return preview;
 }
 async function original(candidate,op){
  return call({op:'start',previewId:candidate.reply.data.previewId,previewDigest:candidate.reply.data.previewDigest,operationId:op});
 }
 const initial=await db('read');
 const wrongSource=await whole();
 await openSource(bid,'离线仅整体乙');
 const changed=await db('read');
 const oldSource=await original(wrongSource,'independent-a-source-changed');
 equal('A prior source preview is refused before any new batch',{ok:false,unchanged:true},{ok:oldSource.ok,unchanged:fingerprint(changed)===fingerprint(await db('read'))});
 report.cases['A prior source preview is refused before any new batch'].outcome={ok:oldSource.ok,error:oldSource.error};
 await button(modal,'关闭').click();
 const closedTicket=await whole();
 await button(modal,'关闭').click();
 await modal.waitFor({state:'hidden'});
 const closedBase=await db('read');
 const closed=await original(closedTicket,'independent-a-closed');
 equal('A closing the panel disarms its preview',{ok:false,unchanged:true},{ok:closed.ok,unchanged:fingerprint(closedBase)===fingerprint(await db('read'))});
 report.cases['A closing the panel disarms its preview'].outcome={ok:closed.ok,error:closed.error};
 const fromTab=await whole();
 const peer=await context.newPage();
 await peer.goto(address+'?standalone=1');await button(peer,'分类反推').waitFor();
 const separate=await db('read');
 const wrongTab=await call({op:'start',previewId:fromTab.reply.data.previewId,previewDigest:fromTab.reply.data.previewDigest,
  operationId:'independent-a-peer-tab'},peer);
 equal('A other workbench cannot use the preview',{ok:false,unchanged:true},{ok:wrongTab.ok,unchanged:fingerprint(separate)===fingerprint(await db('read'))});
 report.cases['A other workbench cannot use the preview'].outcome={ok:wrongTab.ok,error:wrongTab.error};
 await peer.close();
 await button(modal,'关闭').click();
 if(flags.includes('--lifecycle')){
  const changedMode=await whole();
  await modal.getByRole('radio',{name:'图文输出',exact:true}).check();
  const modeBefore=await db('read');
  const modeRejected=await original(changedMode,'independent-a-mode-changed');
  equal('A mode change invalidates prior approval',{ok:false,unchanged:true},{ok:modeRejected.ok,unchanged:fingerprint(modeBefore)===fingerprint(await db('read'))});
  await button(modal,'关闭').click();
  const dismissed=await whole();
  await button(modal,'核对离线任务').click();
  const review=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
  await button(review,'关闭').click();await review.waitFor({state:'hidden'});
  const before=await db('read');
  const cancelled=await original(dismissed,'independent-a-dismissed-confirmation');
  equal('A dismissing confirmation discards old approval',{ok:false,unchanged:true},{ok:cancelled.ok,unchanged:fingerprint(before)===fingerprint(await db('read'))});
  await button(modal,'关闭').click();
  const elapsed=await whole();
  const background=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(background);
  const expBefore=await db('read');
  await background.evaluate(()=>{globalThis.auditRealNow=Date.now;Date.now=()=>globalThis.auditRealNow()+360000;});
  let used;
  try{used=await original(elapsed,'independent-a-expired');}
  finally{await background.evaluate(()=>{Date.now=globalThis.auditRealNow;delete globalThis.auditRealNow;});}
  equal('A elapsed ticket without approval cannot produce work',{ok:false,unchanged:true},{ok:used.ok,unchanged:fingerprint(expBefore)===fingerprint(await db('read'))});
  await button(modal,'关闭').click();
  const removed=await whole();
  await ok('asset.update',{ids:[aid],patch:{deletedAt:true}});
  const recycleBefore=await db('read');
  const stalePhoto=await original(removed,'independent-a-source-recalled');
  equal('A recalled source invalidates held approved preview',{ok:false,unchanged:true},{ok:stalePhoto.ok,unchanged:fingerprint(recycleBefore)===fingerprint(await db('read'))});
  await ok('asset.update',{ids:[aid],patch:{deletedAt:null}});
  await button(modal,'关闭').click();
 }
 if(flags.includes('--late-preview')){
  await open();await button(modal,'使用当前样片').click();
  await modal.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await page.evaluate(()=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   let first=true;
   chrome.runtime.sendMessage=async(message,...args)=>{
    if(first&&message.op==='categoryReverse.request'&&message.request.op==='preview'){
     first=false;
     await new Promise(resolve=>{window.auditResumeOldPreview=resolve;});
     const reply=await original(message,...args);
     window.auditOldPreviewResult=reply;
     chrome.runtime.sendMessage=original;
     return reply;
    }
    return original(message,...args);
   };
  });
  await preflight();
  await page.waitForFunction(()=>typeof window.auditResumeOldPreview==='function');
  await openSource(bid,'离线仅整体乙');
  await preflight();
  await button(modal,'核对离线任务').waitFor();
  const latest=(await lookup('preview')).request;
  assert.equal(latest.sourceAssetId,bid);
  const lateBefore=await db('read');
  await page.evaluate(()=>window.auditResumeOldPreview());
  await page.waitForFunction(()=>Boolean(window.auditOldPreviewResult));
  const late=await page.evaluate(()=>window.auditOldPreviewResult);
  equal('A cancelled old preview landing late cannot replace the latest',
   {oldAccepted:false,currentStillConfirmable:true,unchanged:true},
   {oldAccepted:late.ok,currentStillConfirmable:await button(modal,'核对离线任务').isVisible(),unchanged:fingerprint(lateBefore)===fingerprint(await db('read'))});
  report.cases['A cancelled old preview landing late cannot replace the latest'].outcome={ok:late.ok,error:late.error};
  await button(modal,'关闭').click();
 }
 const exact=await whole(),p=exact.request;
 equal('A isolated approved preview remains overall only',{categories:[],overrides:{},oneTrack:'overall',sourceId:aid,recipeId:recipe.id,revision:recipe.version},
  {categories:p.categories,overrides:p.overrides,oneTrack:exact.reply.data.rows.map(r=>r.id).join(' '),sourceId:p.sourceAssetId,
   recipeId:p.selectedRecipe.recipeId,revision:p.selectedRecipe.revision});
 const begin=await db('read');
 await button(modal,'核对离线任务').click();
 const confirmation=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await button(confirmation,'确认运行离线任务').click();
 await modal.locator('[data-category="overall"] [data-track="text"][data-status="succeeded"]').waitFor();
 const start=await lookup('start');assert.equal(start.reply.ok,true);
 const batchId=start.reply.data.batchId;
 const jobs=await host({op:'list',sourceAssetId:aid});
 const batch=jobs.find(b=>b.batchId===batchId);
 const actual=batch.children.flatMap(c=>c.attempts.map(a=>({id:c.categoryId,track:a.track,state:a.state})));
 equal('A approved overall creates one text attempt and no classification', [{id:'overall',track:'text',state:'succeeded'}],actual);
 const outputId=batch.children[0].attempts[0].outputId;
 const payload=await host({op:'output-read',outputId,outputRevision:1,sourceAssetId:aid});
 equal('A overall retains frozen source recipe and original body',
  {sourceId:aid,recipeId:recipe.id,revision:recipe.version,text:true},
  {sourceId:payload.sourceId,recipeId:payload.recipe?.id,revision:payload.recipe?.revision,text:typeof payload.text==='string'&&payload.text.length>0});
 const end=await db('read');
 equal('A approved overall leaves ordinary jobs and workbench draft intact',{jobs:initial.tables.jobs.length,draft:current.draft,otherChanged:false},
  {jobs:end.tables.jobs.length,draft:(await state()).draft,otherChanged:Object.keys(end.tables).filter(t=>t!=='meta').some(t=>fingerprint(end.tables[t])!==fingerprint(begin.tables[t]))});
 if(flags.includes('--batch')){
  await button(modal,'关闭').click();await whole();
  await button(modal,'核对离线任务').click();
  const again=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
  await button(again,'确认运行离线任务').click();
  await modal.locator('[data-category="overall"] [data-track="text"][data-status="succeeded"]').waitFor();
  const second=(await lookup('start')).reply.data;
  assert.notEqual(second.batchId,batchId);
  const two=modal.getByRole('combobox',{name:'离线批次'});
  await two.selectOption(batchId);
  await page.evaluate(expected=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async(message,...args)=>{
    const result=await original(message,...args);
    if(message.op==='categoryReverse.request'&&message.request.op==='output-read'&&message.request.outputId===expected){
     chrome.runtime.sendMessage=original;
     window.auditBatchOutput=result.data?.outputId;
     await new Promise(resolve=>{window.auditReleaseBatch=resolve;});
     setTimeout(()=>{window.auditBatchDone=true;},100);
    }
    return result;
   };
  },outputId);
  const holdBefore=await db('read');
  await button(modal,'查看文字结果').click();
  await page.waitForFunction(()=>typeof window.auditReleaseBatch==='function');
  assert.equal(await page.evaluate(()=>window.auditBatchOutput),outputId);
  await two.selectOption(second.batchId);
  await page.evaluate(()=>window.auditReleaseBatch());
  await page.waitForFunction(()=>window.auditBatchDone===true);
  equal('A old batch output reply cannot replace selected batch view',{shown:null,noWrites:true},
   {shown:await modal.locator('.category-reverse-shown').count()>0?await modal.locator('.category-reverse-shown').getAttribute('data-output-id'):null,
    noWrites:fingerprint(holdBefore)===fingerprint(await db('read'))});
  const id=second.children[0].attempts[0].outputId;
  await button(modal,'查看文字结果').click();
  await modal.locator('.category-reverse-shown[data-output-id="'+id+'"]').waitFor();
  equal('A selecting current batch reads exact current output',id,await modal.locator('.category-reverse-shown').getAttribute('data-output-id'));
 }
 if(flags.includes('--source-race')){
  await button(modal,'关闭').click();
  const selected=await whole();
  const workerContext=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(workerContext);
  await workerContext.evaluate(recipeId=>{
   const core=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=function(algo,data){
    const result=core(algo,data),text=new TextDecoder().decode(data);
    if(text.includes(recipeId)&&text.includes('"calls"')&&text.includes('"quotes"')){
     crypto.subtle.digest=core;
     return new Promise((resolve,reject)=>{globalThis.auditResumeSourceDigest=()=>result.then(resolve,reject);});
    }
    return result;
   };
  },recipe.id);
  const pending=original(selected,'independent-a-source-commit-order');
  for(let i=0;i<70&&!await workerContext.evaluate(()=>typeof globalThis.auditResumeSourceDigest==='function');i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(await workerContext.evaluate(()=>typeof globalThis.auditResumeSourceDigest==='function'),true);
  const rows=await db('read'),originalSource=rows.tables.assets.find(a=>a.id===aid);
  await db('put',{rows:[{table:'assets',data:{...originalSource,deletedAt:Date.now()}}]});
  const committed=await db('read');
  await workerContext.evaluate(()=>globalThis.auditResumeSourceDigest());
  const reply=await pending;
  equal('A recycled source before batch persistence rejects old approval',{ok:false,unchanged:true},
   {ok:reply.ok,unchanged:fingerprint(committed)===fingerprint(await db('read'))});
  report.cases['A recycled source before batch persistence rejects old approval'].outcome=
   {ok:reply.ok,error:reply.error,batchId:reply.data?.batchId,states:reply.data?.children?.flatMap(c=>c.attempts.map(a=>a.state))};
  await db('put',{rows:[{table:'assets',data:originalSource}]});
 }
 if(flags.includes('--recipe-race')){
  await button(modal,'关闭').click();
  const selected=await whole();
  const workerContext=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(workerContext);
  await workerContext.evaluate(recipeId=>{
   const core=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=function(algo,data){
    const result=core(algo,data),text=new TextDecoder().decode(data);
    if(text.includes(recipeId)&&text.includes('"calls"')&&text.includes('"quotes"')){
     crypto.subtle.digest=core;
     return new Promise((resolve,reject)=>{globalThis.auditResumeRecipeDigest=()=>result.then(resolve,reject);});
    }
    return result;
   };
  },recipe.id);
  const pending=original(selected,'independent-a-recipe-commit-order');
  for(let i=0;i<70&&!await workerContext.evaluate(()=>typeof globalThis.auditResumeRecipeDigest==='function');i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(await workerContext.evaluate(()=>typeof globalThis.auditResumeRecipeDigest==='function'),true);
  const changed={...recipe,name:recipe.name+'（隔离测试新版本）',version:recipe.version+1,updatedAt:Date.now()};
  await db('put',{rows:[{table:'templates',data:changed}]});
  const committed=await db('read');
  await workerContext.evaluate(()=>globalThis.auditResumeRecipeDigest());
  const reply=await pending;
  equal('A replaced recipe before batch persistence rejects old approval',{ok:false,unchanged:true},
   {ok:reply.ok,unchanged:fingerprint(committed)===fingerprint(await db('read'))});
  report.cases['A replaced recipe before batch persistence rejects old approval'].outcome={ok:reply.ok,error:reply.error,batchId:reply.data?.batchId};
 }
 if(flags.includes('--grant-race')){
  const clip=await add('隔离分类许可来源','#c1904e');
  const assets=(await db('read')).tables.assets;
  const imported=assets.find(a=>a.id===clip),origin=assets.find(a=>a.id===aid);
  const outputId='p03a-isolated-authority';
  const key='category-reverse:material:'+outputId+':1';
  const grant={outputId,outputRevision:1,sourceId:aid,sourceRevision:origin.createdAt,grantRevision:1,
   scopes:['localPreview','modelSend']};
  const grantId='category-reverse:grant:'+outputId;
  await db('put',{rows:[{table:'assets',data:{...imported,kind:'result',categoryReverseMaterial:{key,referenceOnly:false}}},
   {table:'meta',data:{id:key,value:{assetId:clip,outputId,outputRevision:1,sourceId:aid,sourceRevision:origin.createdAt,grantRevision:1,
    track:'image',categoryId:'white',listed:true,revision:1,callId:'isolated-call',attemptId:'isolated-prep',outputSetId:'isolated-set',digest:'a'.repeat(64)}}},
   {table:'meta',data:{id:grantId,value:grant}}]});
  await page.reload();await button(page,'分类反推').waitFor();
  const req={op:'preview',sourceAssetId:clip,categories:[],globalMode:'text',overrides:{},includeOverallPrompt:true,
   selectedRecipe:{recipeId:recipe.id,revision:recipe.version},intentId:String(Date.now())};
  const preview=await call(req);
  assert.equal(preview.ok,true,preview.error);
  assert.equal(preview.data.canDispatch,true,JSON.stringify(preview.data.issues));
  const workerContext=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(workerContext);
  await workerContext.evaluate(recipeId=>{
   const core=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=function(algo,data){
    const result=core(algo,data),text=new TextDecoder().decode(data);
    if(text.includes(recipeId)&&text.includes('"calls"')&&text.includes('"quotes"')){
     crypto.subtle.digest=core;
     return new Promise((resolve,reject)=>{globalThis.auditResumeGrantDigest=()=>result.then(resolve,reject);});
    }
    return result;
   };
  },recipe.id);
  const pending=original({reply:preview},'independent-a-grant-commit-order');
  for(let i=0;i<70&&!await workerContext.evaluate(()=>typeof globalThis.auditResumeGrantDigest==='function');i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(await workerContext.evaluate(()=>typeof globalThis.auditResumeGrantDigest==='function'),true);
  await db('put',{rows:[{table:'meta',data:{id:grantId,value:{...grant,revoked:true}}}]});
  const committed=await db('read');
  await workerContext.evaluate(()=>globalThis.auditResumeGrantDigest());
  const reply=await pending;
  equal('A revoked send grant before batch persistence rejects old approval',{ok:false,unchanged:true},
    {ok:reply.ok,unchanged:fingerprint(committed)===fingerprint(await db('read'))});
  report.cases['A revoked send grant before batch persistence rejects old approval'].outcome={ok:reply.ok,error:reply.error,batchId:reply.data?.batchId};
 }
}
try{
 await main();
 if(report.requests.length||report.pageErrors.length||Object.values(report.cases).some(item=>!item.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(root,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(root,'report.json'));}

