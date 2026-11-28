import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofPath,lab,mode]=process.argv.slice(2);
assert.ok(proofPath&&lab&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE);
assert.ok(mode===undefined||mode==='--stock');
const stock=mode==='--stock';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const proof=JSON.parse(await readFile(proofPath,'utf8'));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
const expectedWorker=stock?proof.productWorker:proof.worker;
const root=resolve(lab);
assert.match(root,/^D:\\/iu);
await mkdir(root,{recursive:true});
const run=await mkdtemp(join(root,'scope-'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const report={commit:proof.commit,mode:stock?'stock':'offline-fixture',unit:stock?null:'本地合成单位',sessions:[],checks:{}};
const contexts=[];
const label=(page,name)=>page.getByRole('button',{name,exact:true});
async function open(context,origin){
 const page=await context.newPage();
 await page.goto(origin+'index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});
 return page;
}
async function launch(stage,priorProfile){
 const mount=join(run,stage+'-extension');
 await cp(stock?proof.productExtension:proof.extension,mount,{recursive:true});
 const manifest=JSON.parse(await readFile(join(mount,'manifest.json'),'utf8'));
 const worker=manifest.background.service_worker;
 assert.equal(manifest.version,proof.version);
 assert.equal(sha(await readFile(join(mount,worker))),expectedWorker);
 assert.equal(sha(await readFile(join(mount,'ui.js'))),proof.ui);
 const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
 manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
 manifest.host_permissions=[];
 manifest.content_scripts=[];
 await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
 const profile=join(run,stage+'-profile');
 if(priorProfile)await cp(priorProfile,profile,{recursive:true});
 const context=await chromium.launchPersistentContext(profile,{headless:true,offline:true,
  executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:920},args:['--disable-background-networking',
   '--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
 contexts.push(context);
 context.setDefaultTimeout(8000);
 const session={stage,chromium:context.browser().version(),worker:expectedWorker,ui:proof.ui,external:[],errors:[]};
 report.sessions.push(session);
 context.on('request',req=>{if(/^https?:/u.test(req.url()))session.external.push(new URL(req.url()).origin);});
 context.on('page',p=>{p.on('pageerror',error=>session.errors.push(error.message));p.on('websocket',socket=>session.external.push(new URL(socket.url()).origin));});
 await context.route(/^https?:/u,route=>route.abort());
 const origin='chrome-extension://'+id+'/';
 const page=await open(context,origin);
 const actual=await page.evaluate(async paths=>Promise.all(paths.map(async path=>{
  const bytes=await (await fetch(chrome.runtime.getURL(path),{cache:'no-store'})).arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 })),[worker,'ui.js']);
 assert.deepEqual(actual,[expectedWorker,proof.ui]);
 return {context,origin,page};
}
const send=(page,op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage(msg),{portraitStudio:1,op,...args});
async function ok(page,op,args){
 const reply=await send(page,op,args);
 assert.equal(reply.ok,true,op+' '+reply.error);
 return reply.data;
}
async function idb(page){
 return page.evaluate(async()=>{
  const req=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await req(indexedDB.open('portrait-studio-v1'));
  try {
   const names=Array.from(db.objectStoreNames),tx=db.transaction(names);
   const result=Object.fromEntries(await Promise.all(names.map(async name=>[name,await req(tx.objectStore(name).getAll())])));
   async function hash(blob){
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
   }
   result.images=await Promise.all(result.images.map(async image=>({id:image.id,blob:await hash(image.blob),thumb:await hash(image.thumb)})));
   return result;
  }finally{db.close();}
 });
}

const state=page=>ok(page,'state');
const request=(page,data)=>ok(page,'categoryReverse.request',{request:data});
const raw=(page,data)=>send(page,'categoryReverse.request',{request:data});
const list=(page,sourceAssetId)=>request(page,{op:'list',sourceAssetId});
const getBatch=async(page,sourceId,id)=>(await list(page,sourceId)).find(row=>row.batchId===id);
async function until(fn,name){
 for(let i=0;i<140;i++){
  const value=await fn();if(value)return value;
  await new Promise(resolve=>setTimeout(resolve,55));
 }
 throw Error('未等到实际状态 '+name);
}
async function verify(name,fn){
 console.log(name+' running');
 try{report.checks[name]={passed:true,...await fn()}; console.log(name+' passed');}
 catch(error){report.checks[name]={passed:false,error:error.stack??String(error)};console.error(name+' '+error.message);}
}
async function add(page,name,tint,setDraft=false){
 const dataUrl=await page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=39;canvas.height=44;
  const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,39,44);
  ctx.fillStyle='#e3c895';ctx.fillRect(7,5,13,25);return canvas.toDataURL('image/png');
 },tint);
 return {...await ok(page,'asset.add',{dataUrl,name,setDraft}),name};
}
async function snapshot(page){
 return {rows:await idb(page),prefs:await page.evaluate(()=>chrome.storage.local.get(['draft','prefs','colorRevision','referenceDraftRevision']))};
}
async function instrument(page){
 await page.evaluate(()=>{
  const runtime=chrome.runtime,original=runtime.sendMessage.bind(runtime);
  const taps={rows:[],held:null,rule:null};
  window.p03d=taps;
  runtime.sendMessage=async(message,...rest)=>{
   if(message?.op!=='categoryReverse.request')return original(message,...rest);
   const request=message.request,rule=taps.rule?.op===request.op&&(!taps.rule.purpose||taps.rule.purpose===request.purpose)?taps.rule:null;
   if(rule)taps.rule=null;
   const reply=await original(message,...rest);
   taps.rows.push({request,reply});
   if(rule?.kind==='drop')throw Error('P03-D1 本地测试夹具丢弃真实回包');
   if(rule?.kind==='hold'){
    taps.held={request,reply};
    await new Promise(resolve=>{taps.release=resolve;});
   }
   return reply;
  };
 });
}
const events=page=>page.evaluate(()=>window.p03d.rows);
const arm=(page,op,kind,purpose)=>page.evaluate(({op,kind,purpose})=>{window.p03d.held=null;window.p03d.rule={op,kind,purpose};},{op,kind,purpose});
const held=page=>page.waitForFunction(()=>!!window.p03d.held).then(()=>page.evaluate(()=>window.p03d.held));
const release=page=>page.evaluate(()=>window.p03d.release());
const journal=(page,id)=>page.evaluate(id=>localStorage.getItem('yingzuo.category-reverse-operation.'+id),id);
async function observed(page,op,at=0,matching=()=>true){
 return until(async()=>(await events(page)).slice(at).find(row=>row.request.op===op&&matching(row.request)),op);
}
async function secondWindow(ctx,url){
 const signal=ctx.context.waitForEvent('page');
 await ctx.page.evaluate(url=>chrome.windows.create({url,type:'normal',focused:false}),url);
 const peer=await signal;
 await peer.waitForURL(url);
 await label(peer,'分类反推').first().waitFor();
 return peer;
}

const ledgerKey='portraitLook:workbench:v2';
const binding=view=>({draftId:view.draftId,scope:view.scope,draftRevision:view.draftRevision});
const led=snapshot=>snapshot.rows.meta.find(row=>row.id===ledgerKey)?.value;
const dtarget=(page,request)=>ok(page,'draft.target',{request});
const dtargetRaw=(page,request)=>send(page,'draft.target',{request});
const pendingPrefix='核对原正文操作 ';
const targetRegion=page=>page.getByRole('region',{name:'草稿与作用域'});
const seedTitle='D1 非个人合成正文';
const oldOverall=proof.commit.startsWith('5d510aa');

function ui(page){
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 const runs=panel.locator('.category-reverse-runs');
 const item=runs.locator('.category-reverse-overall');
 const version=item.getByRole('combobox',{name:'正文版本',exact:true});
 const batch=runs.getByRole('combobox',{name:'离线批次',exact:true});
 const review=undo=>page.getByRole('dialog',{name:undo?'确认撤销整体正文':'确认采用整体正文',exact:true});
 const shown=runs.locator('.category-reverse-shown');
 async function open(source){
  await label(page,'分类反推').first().click();
  if(source){
   await label(panel,'从资产库选择').click();
   const lib=page.getByRole('dialog',{name:'选择分类反推来源',exact:true});
   await lib.getByRole('button',{name:new RegExp(source.name)}).first().click();
   await lib.waitFor({state:'detached'});
  }else await label(panel,'使用当前样片').click();
  await panel.locator('.category-reverse-source figcaption').waitFor();
 }
 async function close(){
  for(const dialog of [page.getByRole('dialog',{name:'阅读整体提示词',exact:true}),review(true),review(false),panel]){
   if(await dialog.isVisible()){await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});}
  }
 }
 async function prepare(){
  await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  const recipe=panel.getByRole('combobox',{name:'整体反推配方',exact:true});
  const first=await recipe.locator('option').nth(1).getAttribute('value');
  assert.ok(first);await recipe.selectOption(first);
  const offset=(await events(page)).length;
  await label(panel,'预检调用及费用').click();
  const checked=await observed(page,'preview',offset);
  assert.equal(checked.reply.ok,true,checked.reply.error);
  assert.deepEqual(checked.request.categories,[]);assert.deepEqual(checked.request.overrides,{});
  assert.equal(checked.request.includeOverallPrompt,true);
  return checked;
 }
 async function start(){
  const checked=await prepare();
  assert.equal(checked.reply.data.canDispatch,true,JSON.stringify(checked.reply.data.issues));
  const offset=(await events(page)).length;
  await label(panel,'核对离线任务').click();
  await label(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
  const accepted=await observed(page,'start',offset);
  assert.equal(accepted.reply.ok,true,accepted.reply.error);
  const {data}=accepted.reply;
  assert.deepEqual(data.children.map(child=>[child.categoryId,child.attempts.map(a=>[a.track,a.state])]),[['overall',[['text','succeeded']]]]);
  const child=data.children[0],attempt=child.attempts[0];
  return {batchId:data.batchId,sourceId:data.sourceAssetId,childId:child.childId,outputSetId:child.outputSetId,
   outputId:attempt.outputId,outputRevision:1,attemptId:attempt.attemptId,callId:attempt.callId,track:attempt.track,recipe:checked.request.selectedRecipe};
 }
 async function history(){await label(panel,'提示词结果').click();}
 async function select(output){
  await history();
  await batch.selectOption(output.batchId);
  const offset=(await events(page)).length;
  await label(runs.locator('[data-category=overall]'),'查看文字结果').click();
  const read=await observed(page,'output-read',offset,q=>q.outputId===output.outputId);
  assert.equal(read.reply.ok,true,read.reply.error);
  await runs.locator('.category-reverse-shown[data-output-id='+JSON.stringify(output.outputId)+'] .category-reverse-overall').waitFor();
  if(!oldOverall){
   const current=await observed(page,'read-overall',offset,q=>q.identity?.outputId===output.outputId&&q.purpose==='view'&&q.resultRevision===1);
   assert.equal(current.reply.ok,true,current.reply.error);
   assert.deepEqual(Object.keys(current.reply.data),['text']);
   await waitText({item},current.reply.data.text);
   return {...read.reply.data,text:current.reply.data.text};
  }
  return read.reply.data;
 }
 async function edit(text){
  await label(item,'编辑副本').click();
  const scratch=item.getByRole('textbox',{name:'编辑整体提示词副本',exact:true});
  await scratch.fill(text);
  return scratch;
 }
 async function save(){
  const offset=(await events(page)).length;
  await label(item,'保存为副本').click();
  return observed(page,'save-overall',offset);
 }
 async function preview(undo=false){
  const offset=(await events(page)).length;
  await label(item,undo?'预览撤销本次正文采用':'预览采用正文').click();
  return observed(page,undo?'preview-undo-overall':'preview-apply-overall',offset);
 }
 async function confirm(undo=false){
  const offset=(await events(page)).length;
  await label(review(undo),undo?'确认撤销整体正文':'确认采用整体正文').click();
  return observed(page,undo?'undo-overall':'apply-overall',offset);
 }
 return {panel,runs,item,shown,version,review,open,close,prepare,start,history,select,edit,save,preview,confirm};
}

async function seedLegacy(page,a,b){
 const data=(await state(page)).templates.find(t=>t.kind==='reverse');
 const snap=(sourceId,recipe)=>({mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'',variables:{},preserve:[],sourceId,
  ...(recipe?{reverseTemplate:{id:data.id,name:recipe,version:data.version}}:{})});
 const sections=[{label:'记录的构图',value:'左侧前景，合成窗边站姿，右侧留白。'},{label:'记录的光影',value:'窗光从右进入。'}];
 const addJob=(id,source,text,n,recipe,analysis)=>({id,groupId:id,kind:'reverse',status:'done',stage:'旧版合成',index:0,
  createdAt:n,updatedAt:n,resultIds:[],reversePrompt:text,snapshot:snap(source,recipe),...(analysis?{analysis}:{})});
 const jobs=[
  addJob('d1-legacy-ordered',a,'同图较新的原任务正文',300,'隔离已记录配方',{imageType:'合成演示',sections,variant:'合成同风格变体'}),
  addJob('d1-legacy-unknown',a,'同图较早的原任务正文',200),
  addJob('d1-legacy-other',b,'另一图原任务正文',100,'隔离对照配方'),
 ];
 await page.evaluate(jobs=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('portrait-studio-v1');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('jobs','readwrite');
   for(const job of jobs)tx.objectStore('jobs').put(job);
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
  };
 }),jobs);
 return {jobs,sections};
}

function stableExcept(before,after,prefixes=[],allowLook=false){
 assert.deepEqual(after.prefs,before.prefs);
 for(const name of Object.keys(before.rows).filter(name=>name!=='meta'))assert.deepEqual(after.rows[name],before.rows[name],name);
 const keep=row=>!(allowLook&&row.id===ledgerKey)&&!prefixes.some(prefix=>row.id.startsWith(prefix));
 assert.deepEqual(after.rows.meta.filter(keep),before.rows.meta.filter(keep));
}
const overallKeys=['categoryReverse:overall:'];
const dispatchKeys=['categoryReverse:v1:'];
async function noExecution(page,offset){
 assert.deepEqual((await events(page)).slice(offset).filter(row=>['start','retry-one','check'].includes(row.request.op)),[]);
}
const itemText=r=>r.item.locator('pre.prompt-record').first().textContent();
const waitText=(r,text)=>until(async()=>await itemText(r)===text,'可见版本正文一致');
const drafts=(before,after)=>assert.deepEqual(after.rows.meta.filter(row=>row.id.startsWith('p06:')),before.rows.meta.filter(row=>row.id.startsWith('p06:')));

async function oldHistory(page,r,a,b,seed){
 await verify('D1-01-two-original-jobs-and-other-source-only-read',async()=>{
  const before=await snapshot(page),at=(await events(page)).length;
  await r.open();
  try{
   await r.history();
   const history=r.runs.getByRole('combobox',{name:'已有反推记录',exact:true});
   const display=r.runs.locator('section').first();
   await history.waitFor();
   assert.deepEqual(await history.locator('option').evaluateAll(options=>options.map(o=>o.value)),['d1-legacy-ordered','d1-legacy-unknown']);
   await history.selectOption('d1-legacy-unknown');
   assert.match(await display.innerText(),/同图较早的原任务正文/);
   assert.match(await display.innerText(),/原配方未记录|未记录/);
   await history.selectOption('d1-legacy-ordered');
   assert.match(await display.innerText(),/同图较新的原任务正文/);
   assert.match(await display.innerText(),/隔离已记录配方/);
   assert.equal(await r.item.count(),0);
   await r.close();await r.open(b);await r.history();
   await history.locator('option[value=d1-legacy-other]').waitFor({state:'attached'});
   assert.deepEqual(await history.locator('option').evaluateAll(options=>options.map(o=>o.value)),['d1-legacy-other']);
   assert.match(await display.innerText(),/另一图原任务正文/);
   assert.deepEqual(await snapshot(page),before);await noExecution(page,at);
   return {a:a.id,b:b.id,originalJobs:seed.jobs.map(job=>job.id),durableWrites:0};
  }finally{await r.close();}
 });

 await verify('D1-02-old-structure-order-selection-and-dedup',async()=>{
  const before=await snapshot(page);
  await label(page,'画面结构分析').first().click();
  const panel=page.getByRole('dialog',{name:'画面结构分析',exact:true});
  const proof=panel.getByRole('region',{name:'分项视觉证据'});
  try{
   await panel.getByRole('combobox',{name:'分析记录',exact:true}).selectOption('d1-legacy-ordered');
   assert.deepEqual(await proof.locator('dt').allTextContents(),seed.sections.map(s=>s.label));
   assert.deepEqual(await snapshot(page),before);
   const first=proof.locator('dd').first(),piece='合成窗边站姿';
   await first.evaluate((dd,piece)=>{
    const node=dd.firstChild,offset=node.textContent.indexOf(piece);
    if(offset<0)throw Error('合成栏目原段未显示');
    const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+piece.length);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
   },piece);
   const collect=label(first,'收录');
   await collect.click();
   const notes=async()=>(await state(page)).prefs.structureNotes??[];
   await until(async()=>(await notes()).some(note=>note.label===seed.sections[0].label&&note.value===piece),'选择片段已持久化');
   await collect.click();
   await label(proof.locator('dd').nth(1),'收录').click();
   await until(async()=>(await notes()).some(note=>note.label===seed.sections[1].label&&note.value===seed.sections[1].value),'单项原文已持久化');
   assert.equal((await notes()).filter(note=>note.label===seed.sections[0].label&&note.value===piece).length,1);
   const after=await snapshot(page);
   assert.deepEqual(after.rows.jobs,before.rows.jobs);assert.deepEqual(after.rows.images,before.rows.images);drafts(before,after);
   assert.deepEqual(led(after),led(before));
   return {job:'d1-legacy-ordered',originalOrder:seed.sections.map(s=>s.label),notes:(await notes()).map(note=>[note.label,note.value]),ordinaryJobsUnchanged:true};
  }finally{await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});}
 });
}

async function selectOverallFixture(r,source){
 await r.open(source);
 try{return await r.start();}finally{await r.close();}
}

async function copies(page,r,a,b){
 await verify('D1-03-read-enlarge-and-save-copies-do-not-adopt',async()=>{
  await r.open();
  try{
   const original=await r.select(a);
   assert.equal(original.sourceId,a.sourceId);
   assert.deepEqual([original.recipe.id,original.recipe.revision],[a.recipe.recipeId,a.recipe.revision]);
   assert.ok(original.text);const before=await snapshot(page),offset=(await events(page)).length;
   await label(r.item,'放大阅读').click();
   const large=page.getByRole('dialog',{name:'阅读整体提示词',exact:true});
   assert.equal(await large.locator('pre').textContent(),original.text);
   await page.keyboard.press('Escape');await large.waitFor({state:'detached'});
   await r.edit('应只留在编辑态的临时正文');await label(r.item,'取消编辑').click();
   assert.deepEqual(await snapshot(page),before);await noExecution(page,offset);
   const copied=seedTitle+' · 同图第一批\n  保留尾端  ';
   await r.edit(copied);const saved=await r.save();
   assert.equal(saved.reply.ok,true,saved.reply.error);
   const v=saved.reply.data.resultRevision;
   assert.equal(v,2);
   await until(async()=>await r.version.inputValue()===String(v),'已选已保存副本');
   await waitText(r,copied);
   if(!oldOverall)assert.equal(saved.reply.data.text,undefined);
   const firstContent=await itemText(r);
   const afterSave=await snapshot(page);stableExcept(before,afterSave,[...overallKeys,'category-reverse:grant:']);
   await r.select(b);
   assert.equal(await r.version.locator('option').count(),1);
   await r.select(a);
   await r.version.locator('option[value="2"]').waitFor({state:'attached'});
   await r.version.selectOption('2');await waitText(r,firstContent);
   await r.version.selectOption('1');await waitText(r,original.text);
   await r.edit(seedTitle+' · 同图第二个保存版本');
   const another=await r.save();assert.equal(another.reply.ok,true,another.reply.error);
   assert.equal(another.reply.data.resultRevision,3);
   await r.version.locator('option[value="3"]').waitFor({state:'attached'});
   await r.version.selectOption('2');await waitText(r,firstContent);
   await r.version.selectOption('1');await waitText(r,original.text);
   stableExcept(before,await snapshot(page),[...overallKeys,'category-reverse:grant:']);
   return {firstBatch:a.batchId,otherBatch:b.batchId,originalHash:sha(original.text),copyHashes:[sha(copied),sha(seedTitle+' · 同图第二个保存版本')],originalUnchanged:true,workbenchWrites:0};
  }finally{await r.close();}
 });
}

async function proposedText(page,view,text){
 return dtarget(page,{op:'preview',target:binding(view),change:{kind:'text',text}});
}
async function writeDraft(page,draft,change){
 const target={draftId:draft.draftId,scope:draft.scope};
 const view=await dtarget(page,{op:'read',target});
 const preview=await dtarget(page,{op:'preview',target:binding(view),change});
 await ok(page,'draft.save',{target:binding(preview),previewId:preview.previewId,previewDigest:preview.previewDigest,operationId:crypto.randomUUID()});
 return dtarget(page,{op:'read',target});
}

async function lateVersion(page,r,a,chooseTarget){
 await verify('D1-04-late-preview-is-not-shown-for-another-version',async()=>{
  await r.open();
  try{
   await r.select(a);
   await r.version.selectOption('2');
   if(chooseTarget)await chooseTarget(r);
   const before=await snapshot(page),at=(await events(page)).length;
   await arm(page,'preview-apply-overall','hold');
   await label(r.item,'预览采用正文').click();
   const deferred=await held(page);
   assert.equal(deferred.reply.ok,true,deferred.reply.error);
   assert.equal(deferred.request.resultRevision,2);
   await r.version.selectOption('3');
   await release(page);
   await until(()=>label(r.item,'预览采用正文').isEnabled(),'旧预检回包处理完毕');
   const wrongDialog=await r.review(false).isVisible();
   report.lateVersion={request:deferred.request,selected:await r.version.inputValue(),wrongDialog,durableWrites:0};
   assert.deepEqual(await snapshot(page),before);await noExecution(page,at);
   assert.equal(wrongDialog,false,'v2 的迟到预览不能显示在已改选的 v3 正文下');
   return report.lateVersion;
  }finally{await r.close();}
 });
}

async function legacyRecovery(lab,r,fixture,a,b){
 const {page,origin}=lab;
 const peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await verify('D1-05-old-original-receipt-is-not-exposed-to-another-source',async()=>{
  await r.open();
  try{
   await r.select(fixture);
   const planned=await r.preview();assert.equal(planned.reply.ok,true,planned.reply.error);
   await arm(page,'apply-overall','drop');
   const actual=await r.confirm();assert.equal(actual.reply.ok,true,actual.reply.error);
   const original=actual.request.operationId;
   assert.ok(await journal(page,original));
   await page.reload();await instrument(page);await r.open();await r.select(fixture);
   const before=await snapshot(peer),offset=(await events(page)).length;
   await label(r.item,pendingPrefix+original.slice(0,8)).click();
   const checked=await observed(page,'query-operation',offset);
   assert.equal(checked.request.operationId,original);assert.equal(checked.reply.data.receiptId,actual.reply.data.receiptId);
   assert.deepEqual(await snapshot(peer),before);
   assert.deepEqual((await events(page)).slice(offset).filter(row=>row.request.op==='apply-overall'),[]);
   const wrong=await raw(peer,{...checked.request,sourceAssetId:b.id});
   report.legacyRecovery={operationId:original,requestedSource:a.id,wrongSource:b.id,wrong,readWasOnly:true};
   assert.deepEqual(await snapshot(peer),before);
   assert.ok(!wrong.ok||wrong.data==null,'另一来源不能查回含原稿前后值的回执');
   return report.legacyRecovery;
  }finally{await r.close();}
 });
 await peer.close();
}
const targetAddress=(draft,scope=draft.scope)=>({draftId:draft.draftId,scope});
const readDraft=(page,draft,scope=draft.scope)=>dtarget(page,{op:'read',target:targetAddress(draft,scope)});
const otherJournal=async page=>(await snapshot(page)).rows.meta.filter(row=>row.id.startsWith('p06:'));
async function chooseDraft(r,draft,shot){
 const select=r.item.getByRole('combobox',{name:'采用目标草稿',exact:true});
 await select.locator('option[value='+JSON.stringify(draft.draftId)+']').waitFor({state:'attached'});
 await select.selectOption(draft.draftId);
 if(shot){
  await r.item.getByRole('combobox',{name:'采用目标范围',exact:true}).selectOption(shot);
  await r.item.getByText(new RegExp('当前目标 '+draft.draftId+' · '+shot+' · r')).waitFor();
 }else await r.item.getByText(new RegExp('当前目标 '+draft.draftId+' · '+draft.scope.kind+' · r')).waitFor();
}
function exactIdentity(record,fixture){
 for(const key of ['outputId','outputRevision','outputSetId','sourceId','track','callId','attemptId'])assert.equal(record[key],fixture[key],key);
 assert.match(record.sourceRevision,/^[a-f0-9]{64}$/);
}
async function targets(page,a,b){
 const add=async(name,scope,sourceId)=>({...await dtarget(page,{op:'create',name,scope,sourceId,operationId:crypto.randomUUID()}),name});
 const plain={kind:'single'};
 const single=await add('D1 单张甲',plain,a.id);
 const same=await add('D1 同图另稿',plain,a.id);
 const wrong=await add('D1 不同源稿',plain,b.id);
 const draft=(await state(page)).draft;
 const id='d1-stable-series',revision=1,shot=(id,camera)=>({id,camera,purpose:'同图不同作用域',performance:'',focus:'',continuity:'',exceptions:{},omit:[]});
 const storyboard={schema:1,id,revision,brief:{name:'D1 隔离系列',theme:'分镜',ratioLocked:false,facts:{}},shots:[shot('d1-shot-a','近景'),shot('d1-shot-b','远景')]};
 const planResult=await ok(page,'draft.save',{...draft,storyboard,batch:'series',expectedDraft:draft});assert.equal(planResult.saved,true);
 const series=await add('D1 同图系列',{kind:'seriesGlobal',planId:id,planRevision:revision},a.id);
 const parent={id:'d1-offline-parent',assetId:a.id,jobId:'d1-offline-parent-source',createdAt:1,
  snapshot:{provider:'codex',mode:'prompt',ratio:'1:1',count:1,batch:'variants',prompt:'父作合成',variables:{},preserve:[]},
  prompt:'父作合成',actualReferenceIds:[]};
 await page.evaluate(parent=>new Promise((resolve,reject)=>{
  const op=indexedDB.open('portrait-studio-v1');
  op.onerror=()=>reject(op.error);op.onsuccess=()=>{
   const db=op.result,tx=db.transaction('creations','readwrite');tx.objectStore('creations').put(parent);
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
  };
 }),parent);
 const local=await add('D1 同图局部',{kind:'localEdit',creationId:parent.id,baseAssetId:a.id},a.id);
 await writeDraft(page,single,{kind:'text',text:'单张原手写 · 不参与替换'});
 await writeDraft(page,same,{kind:'text',text:'同图另稿原手写'});
 await writeDraft(page,series,{kind:'text',text:'系列全局原手写'});
 return {single,same,wrong,series,local,shotA:{kind:'seriesShot',planId:id,planRevision:revision,shotId:'d1-shot-a'},
  shotB:{kind:'seriesShot',planId:id,planRevision:revision,shotId:'d1-shot-b'}};
}

async function apply(page,r,fixture,target){
 const preview=await r.preview();assert.equal(preview.reply.ok,true,preview.reply.error);
 assert.equal(preview.reply.data.canConfirm,true);
 exactIdentity(preview.request.identity,fixture);
 assert.equal(preview.request.target.draftId,target.draftId);
 await r.review(false).waitFor();
 assert.match(await r.review(false).innerText(),new RegExp(target.draftId));
 return preview;
}
async function undoApplied(page,r){
 const at=(await events(page)).length;
 const planned=await r.preview(true);assert.equal(planned.reply.ok,true,planned.reply.error);
 try{await r.review(true).waitFor({timeout:3500});}
 catch(error){
  (report.undoDisplay??=[]).push({planned,operations:(await events(page)).slice(at),
   dialogs:await page.evaluate(()=>Array.from(document.querySelectorAll('dialog')).map(d=>({open:d.open,label:d.getAttribute('aria-labelledby'),title:d.querySelector('h2')?.textContent}))),
   state:await r.item.allTextContents()});
  throw error;
 }
 const done=await r.confirm(true);assert.equal(done.reply.ok,true,done.reply.error);
 await r.item.getByRole('status').filter({hasText:/已撤销/}).waitFor();
 return done;
}

async function scopes(lab,r,fixture,t){
 const {page,origin}=lab,peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await verify('D1-06-exact-P06-scope-actors-and-original-paragraphs',async()=>{
  const results=[];
  for(const option of [{draft:t.single},{draft:t.series},{draft:t.series,shot:t.shotA},{draft:t.local}]){
   await r.open();
   try{
    const source=await r.select(fixture);
    assert.equal(await label(r.item,'预览采用正文').isEnabled(),false);
    await chooseDraft(r,option.draft,option.shot?.shotId);
    const actualScope=option.shot??option.draft.scope;
    const original=await readDraft(peer,option.draft,actualScope);
    const untouched=option.shot?await readDraft(peer,t.series,t.shotB):await readDraft(peer,t.same);
    const ownRoot=option.shot?await readDraft(peer,t.series):undefined;
    const before=await snapshot(peer),at=(await events(page)).length;
    const preview=await apply(page,r,fixture,option.draft);
    assert.deepEqual(preview.request.target,binding(original));
    assert.deepEqual(preview.reply.data.target,binding(original));
    assert.deepEqual(await snapshot(peer),before);
    assert.match(preview.reply.data.after,new RegExp(source.text.slice(0,6)));
    const outside=await raw(page,{...preview.request,op:'apply-overall',previewDigest:preview.reply.data.previewDigest,
     operationId:crypto.randomUUID(),target:{...preview.request.target,...(option.shot?{scope:t.shotB}:{draftId:t.same.draftId})}});
    assert.equal(outside.ok,false);assert.deepEqual(await snapshot(peer),before);
    const sent=await r.confirm();assert.equal(sent.reply.ok,true,sent.reply.error);
    const receipt=sent.reply.data;
    exactIdentity(receipt.identity,fixture);
    assert.equal(receipt.before,undefined);assert.equal(receipt.after,undefined);
    assert.deepEqual(receipt.target,{...binding(original),draftRevision:original.draftRevision+1});
    await label(r.item,'预览撤销本次正文采用').waitFor();
    const applied=await readDraft(peer,option.draft,actualScope);
    assert.ok(applied.text.includes(source.text));
    if(original.text)assert.ok(applied.text.includes(original.text));
    if(option.shot){
     assert.equal((await readDraft(peer,t.series)).text,ownRoot.text);
     assert.equal((await readDraft(peer,t.series,t.shotB)).text,untouched.text);
    }else assert.deepEqual(await readDraft(peer,t.same),untouched);
    const undid=await undoApplied(page,r);
    assert.equal(await r.item.count(),1);
    const restored=await readDraft(peer,option.draft,actualScope);
    assert.equal(restored.text,original.text);
    assert.deepEqual(restored.editor,original.editor);
    stableExcept(before,await snapshot(peer),[...overallKeys,'p06:s1:']);
    await noExecution(page,at);
    results.push({scope:actualScope,target:preview.request.target,receipt,undo:undid.reply.data,outsideTargetRefused:true,restoredTextHash:sha(restored.text)});
   }finally{await r.close();}
  }
  return {results,zeroWritesOutsideP06:true};
 });

 await verify('D1-07-target-lock-wrong-source-and-stale-cross-window-confirm',async()=>{
  const locked=await writeDraft(peer,t.same,{kind:'lock',locked:true});
  assert.equal(locked.locked,true);
  await r.open();
  try{
   await r.select(fixture);
   const select=r.item.getByRole('combobox',{name:'采用目标草稿',exact:true});
   await select.locator('option[value='+JSON.stringify(t.wrong.draftId)+']').waitFor({state:'attached'});
   await select.selectOption(t.wrong.draftId);
   await r.item.getByRole('status').filter({hasText:/样片与结果来源不同|来源不同/}).waitFor();
   assert.equal(await label(r.item,'预览采用正文').isEnabled(),false);
   await chooseDraft(r,t.same);
   const before=await snapshot(peer);
   const refused=await r.preview();assert.equal(refused.reply.ok,false);
   assert.match(refused.reply.error,/锁|LOCKED/);
   assert.deepEqual(await snapshot(peer),before);
   await chooseDraft(r,t.single);
   const original=await readDraft(peer,t.single);
   const approved=await apply(page,r,fixture,t.single);
   assert.deepEqual(approved.request.target,binding(original));
   const edited=await writeDraft(peer,t.single,{kind:'text',text:'另一窗口后继手写 D1'});
   const after=await snapshot(peer);
   const denied=await r.confirm();assert.equal(denied.reply.ok,false);
   await r.item.getByRole('status').waitFor();
   assert.equal(await journal(page,denied.request.operationId),null);
   assert.deepEqual(await snapshot(peer),after);
   assert.equal((await readDraft(peer,t.single)).text,edited.text);
   await writeDraft(peer,t.same,{kind:'lock',locked:false});
   return {lockedTarget:binding(locked),wrongSourceTarget:t.wrong.draftId,refused:refused.reply,
    changedTarget:binding(edited),denied:denied.reply,durableWritesOfRejection:0};
  }finally{await r.close();}
 });
 await peer.close();
}

async function recoverAndUndo(lab,r,fixture,other,a,b,t){
 const {page,origin}=lab,peer=await secondWindow(lab,origin+'index.html?standalone=1');
 let duplicateEnabled;
 await verify('D1-08-dropped-confirm-original-number-is-output-version-source-and-target-bound',async()=>{
  await r.open();
  try{
   await r.select(fixture);await chooseDraft(r,t.single);
   await apply(page,r,fixture,t.single);
   await arm(page,'apply-overall','drop');
   const actual=await r.confirm();assert.equal(actual.reply.ok,true,actual.reply.error);
   const original=actual.request.operationId;
   assert.ok(await journal(page,original));
   await page.reload();await instrument(page);await r.open();await r.select(fixture);await chooseDraft(r,t.single);
   duplicateEnabled=await label(r.item,'预览采用正文').isEnabled();
   const before=await snapshot(peer),at=(await events(page)).length;
   await label(r.item,pendingPrefix+original.slice(0,8)).click();
   const checked=await observed(page,'query-operation',at,q=>q.operationId===original);
   assert.deepEqual(checked.reply.data,actual.reply.data);
   assert.equal(checked.reply.data.before,undefined);assert.equal(checked.reply.data.after,undefined);
   assert.deepEqual((await events(page)).slice(at).filter(row=>row.request.op==='apply-overall'),[]);
   assert.deepEqual(await snapshot(peer),before);
   await readDraft(peer,t.same);
   const wrongTarget=await raw(peer,{...checked.request,target:binding(await readDraft(peer,t.same))});
   const wrongSrc=await raw(peer,{...checked.request,sourceAssetId:b.id,identity:{...checked.request.identity,sourceId:b.id}});
   const wrongBatch=await raw(peer,{...checked.request,identity:{...checked.request.identity,outputId:other.outputId,attemptId:other.attemptId}});
   const wrongVersion=await raw(peer,{...checked.request,resultRevision:2});
   for(const answer of [wrongTarget,wrongSrc,wrongBatch,wrongVersion])assert.ok(!answer.ok||answer.data==null);
   assert.deepEqual(await snapshot(peer),before);
   await undoApplied(page,r);
   return {source:a.id,receipt:actual.reply.data,lookup:checked.request,wrongCoordinatesRefused:4,lookupDurableWrites:0};
  }finally{await r.close();}
 });

 await verify('D1-12-applying-again-is-blocked-while-original-confirmation-is-unknown',async()=>{
  assert.equal(duplicateEnabled,false,'未知确认尚未核对时同一结果不应可再次发起采用');
  return {newPreviewBlocked:true};
 });

 await verify('D1-09-later-same-text-write-protects-current-value-from-old-undo',async()=>{
  await r.open();
  try{
   await r.select(fixture);await chooseDraft(r,t.same);
   await apply(page,r,fixture,t.same);
   const adopted=await r.confirm();assert.equal(adopted.reply.ok,true,adopted.reply.error);
   await label(r.item,'预览撤销本次正文采用').waitFor();
   const applied=await readDraft(peer,t.same);
   await writeDraft(peer,t.same,{kind:'text',text:'中间的真实手写修订'});
   const newest=await writeDraft(peer,t.same,{kind:'text',text:applied.text});
   assert.equal(newest.text,applied.text);assert.ok(newest.draftRevision>adopted.reply.data.target.draftRevision);
   const current=await snapshot(peer);
   const denied=await r.preview(true);assert.equal(denied.reply.ok,false);
   assert.deepEqual(await snapshot(peer),current);
   assert.equal((await readDraft(peer,t.same)).text,newest.text);
   return {adopted:adopted.reply.data,latest:binding(newest),denied:denied.reply,unchanged:true};
  }finally{await r.close();}
 });
 await peer.close();
}
async function fixtureRight(page,outputId,version,purpose,allow=false){
 return page.evaluate(async ({outputId,version,purpose,allow})=>{
  const read=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await read(indexedDB.open('portrait-studio-v1'));
  try{
   const tx=db.transaction('meta','readwrite'),done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const store=tx.objectStore('meta'),row=await read(store.get('category-reverse:grant:'+outputId));
   const grant=row?.value?.overallRights?.find(r=>r.resultRevision===version);
   if(!grant)throw Error('合成正文版本缺少明确用途权');
   grant.purposes=allow?[...new Set([...grant.purposes,purpose])]:grant.purposes.filter(p=>p!==purpose);row.value.grantRevision++;
   store.put(row);await done;
   return {grantRevision:row.value.grantRevision,resultRevision:version,purposes:grant.purposes};
  }finally{db.close();}
 },{outputId,version,purpose,allow});
}

async function clipboard(lab,r,fixture,other){
 const {page,context}=lab;
 await verify('D1-10-versioned-copy-auth-revocation-no-cache-no-cross-version',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await r.open();
  try{
   const opened=await r.select(fixture);
   const saved='D1 非个人合成正文 · 同图第一批\n  保留尾端  ';
   await r.version.selectOption('2');await waitText(r,saved);
   assert.deepEqual(opened.editedCopies,[{revision:2},{revision:3}]);
   const read=()=>page.evaluate(()=>navigator.clipboard.readText());
   const button=label(r.item,'复制正文');
   const sentinel='D1 剪贴板隔离哨兵';
   await page.evaluate(text=>navigator.clipboard.writeText(text),sentinel);
   let old=(await events(page)).length;
   await button.click();
   const ungranted=await observed(page,'read-overall',old,q=>q.purpose==='copy');
   await until(()=>button.isEnabled(),'未授权复制已处理');
   await verify('D1-13-no-clipboard-right-comes-with-saving-a-copy',async()=>{
    assert.equal(ungranted.reply.ok,false,'另存成功不应凭原文复制权直接取得副本复制权');
    assert.equal(ungranted.reply.data,undefined);assert.equal(await read(),sentinel);
    return {reply:ungranted.reply,systemClipboardUnchanged:true};
   });
   await fixtureRight(page,fixture.outputId,2,'copy',true);
   await fixtureRight(page,fixture.outputId,3,'copy',true);
   old=(await events(page)).length;
   await button.click();
   const copied=await observed(page,'read-overall',old,q=>q.purpose==='copy');
   exactIdentity(copied.request.identity,fixture);assert.equal(copied.request.resultRevision,2);
   assert.equal(copied.reply.ok,true,copied.reply.error);assert.deepEqual(copied.reply.data,{text:saved});
   await until(async()=>(await read()).replaceAll('\r\n','\n')===saved,'已复制唯一 v2 正文');
   await until(()=>button.isEnabled(),'复制已完成');
   await page.evaluate(text=>navigator.clipboard.writeText(text),sentinel);
   await arm(page,'read-overall','hold','copy');
   await button.click();
   const late=await held(page);
   assert.equal(late.request.purpose,'copy');assert.equal(late.request.resultRevision,2);
   await r.version.selectOption('3');await waitText(r,seedTitle+' · 同图第二个保存版本');
   await release(page);
   await until(()=>button.isEnabled(),'切版后可继续操作');
   assert.equal(await read(),sentinel);
   await r.version.selectOption('2');await waitText(r,saved);
   const grant=await fixtureRight(page,fixture.outputId,2,'copy');
   const baseline=await snapshot(page),offset=(await events(page)).length;
   await button.click();
   const denied=await observed(page,'read-overall',offset,q=>q.purpose==='copy');
   assert.equal(denied.reply.ok,false);assert.equal(denied.reply.data,undefined);
   await r.item.getByRole('status').filter({hasText:/不可用|无权|权限/}).waitFor();
   assert.equal(await read(),sentinel);
   const bogus=await raw(page,{...copied.request,identity:{...copied.request.identity,attemptId:other.attemptId}});
   assert.equal(bogus.ok,false);assert.equal(bogus.data,undefined);
   const view=await raw(page,{...copied.request,purpose:'view'});assert.equal(view.data.text,saved);
   const sibling=await raw(page,{...copied.request,resultRevision:3});
   assert.equal(sibling.ok,true);assert.deepEqual(sibling.data,{text:seedTitle+' · 同图第二个保存版本'});
   assert.deepEqual(await snapshot(page),baseline);await noExecution(page,offset);
   return {copied:copied.request,late:late.request,grant,denied:denied.reply,wrongAttempt:bogus,
    copyOfOtherVersionStillAuthorized:true,clipboardUnchanged:true,durableWrites:0};
  }finally{await r.close();}
 });
}
async function lostSave(page,r,fixture){
 await verify('D1-11-lost-save-recovers-original-number-without-guessing-new-version',async()=>{
  await r.open();
  try{
   await r.select(fixture);
   assert.equal(await r.version.inputValue(),'1');
   const text=seedTitle+' · 只按原号恢复的副本';
   await r.edit(text);await arm(page,'save-overall','drop');
   const actual=await r.save();assert.equal(actual.reply.ok,true,actual.reply.error);
   assert.ok(await journal(page,actual.request.operationId));
   await page.reload();await instrument(page);await r.open();await r.select(fixture);
   assert.equal(await r.version.inputValue(),'1');
   await r.version.locator('option[value='+JSON.stringify(String(actual.reply.data.resultRevision))+']').waitFor({state:'attached'});
   const before=await snapshot(page),at=(await events(page)).length;
   await label(r.item,pendingPrefix+actual.request.operationId.slice(0,8)).click();
   const checked=await observed(page,'query-operation',at);
   report.saveRecovery={accepted:actual.reply.data,query:checked.request,returned:checked.reply,visibleAtRequest:1};
   assert.deepEqual(await snapshot(page),before);
   assert.deepEqual((await events(page)).slice(at).filter(row=>row.request.op==='save-overall'),[]);
   assert.deepEqual(checked.reply.data,actual.reply.data,'原操作恢复不应要求用户猜测新副本版本');
   await waitText(r,text);assert.equal(await journal(page,actual.request.operationId),null);
   return {...report.saveRecovery,durableWrites:0};
  }finally{await r.close();}
 });
}
async function lateSave(page,r,fixture){
 await verify('D1-14-late-save-preserves-newer-user-scratch-and-saves-only-on-next-confirm',async()=>{
  await r.open();
  try{
   await r.select(fixture);
   const first=seedTitle+' · 实际先提交的手写';
   const later=seedTitle+' · 等回包期间后来手改';
   const scratch=await r.edit(first);
   await arm(page,'save-overall','hold');
   await label(r.item,'保存为副本').click();
   const actual=await held(page);
   assert.equal(actual.reply.ok,true,actual.reply.error);
   assert.equal(actual.request.editedText,first);
   await scratch.fill(later);
   const committed=await snapshot(page);
   await release(page);
   await until(()=>label(r.item,'保存为副本').isEnabled(),'旧回包后手写仍可继续');
   assert.equal(await scratch.inputValue(),later);
   assert.deepEqual(await snapshot(page),committed);
   const prior=await raw(page,{op:'read-overall',identity:actual.reply.data.identity,resultRevision:actual.reply.data.resultRevision,purpose:'view'});
   assert.deepEqual(prior.data,{text:first});
   const next=await r.save();assert.equal(next.reply.ok,true,next.reply.error);
   assert.equal(next.request.baseResultRevision,actual.reply.data.resultRevision);
   assert.equal(next.request.editedText,later);
   await waitText(r,later);
   return {first:actual.reply.data,next:next.reply.data,bufferPreserved:true,writesBeforeSecondExplicitConfirmation:0};
  }finally{await r.close();}
 });
}
async function recoverAdoptedCopy(page,r,fixture,target){
 await verify('D1-15-original-number-restores-adopted-copy-version-and-exact-undo',async()=>{
  const edited=seedTitle+' · 同图第一批\n  保留尾端  ';
  await r.open();
  try{
   await r.select(fixture);await r.version.selectOption('2');await waitText(r,edited);
   await chooseDraft(r,target);
   const original=await readDraft(page,target);
   await apply(page,r,fixture,target);
   await arm(page,'apply-overall','drop');
   const applied=await r.confirm();assert.equal(applied.reply.ok,true,applied.reply.error);
   assert.equal(applied.reply.data.resultRevision,2);
   const operationId=applied.request.operationId;assert.ok(await journal(page,operationId));
   await page.reload();await instrument(page);await r.open();
   await r.select(fixture);await chooseDraft(r,target);
   const visible=await r.version.inputValue();assert.equal(visible,'1');
   const before=await snapshot(page),at=(await events(page)).length;
   await label(r.item,pendingPrefix+operationId.slice(0,8)).click();
   const found=await observed(page,'query-operation',at);
   report.copyAdoptionRecovery={visibleVersion:visible,original:applied.reply.data,query:found.request,received:found.reply};
   assert.equal(found.request.resultRevision,2,'原号查回应自动带实际采用的版本');
   assert.deepEqual(found.reply.data,applied.reply.data);
   assert.deepEqual(await snapshot(page),before);
   assert.deepEqual((await events(page)).slice(at).filter(row=>row.request.op==='apply-overall'),[]);
   await label(r.item,'预览撤销本次正文采用').waitFor();
   await page.reload();await instrument(page);await r.open();
   await r.select(fixture);await chooseDraft(r,target);
   assert.equal(await r.version.inputValue(),'1');
   const historical=label(r.item,'查看正文回执 '+operationId.slice(0,8));
   const historyOffset=(await events(page)).length;
   await historical.click();
   const viewed=await observed(page,'query-operation',historyOffset,q=>q.operationId===operationId);
   report.copyAdoptionRecovery.settledReread=viewed;
   assert.equal(viewed.request.resultRevision,2,'已查回的原号转入回执列表后仍应保持 v2');
   assert.deepEqual(viewed.reply.data,applied.reply.data);
   assert.deepEqual(await snapshot(page),before);
   await label(r.item,'预览撤销本次正文采用').waitFor();
   const planned=await r.preview(true);
   report.copyAdoptionRecovery.undoPreview=planned;
   assert.equal(planned.request.resultRevision,2,'按收据撤销必须仍绑定实际采用的版本');
   assert.equal(planned.reply.ok,true,planned.reply.error);
   await r.review(true).waitFor();
   const undone=await r.confirm(true);assert.equal(undone.reply.ok,true,undone.reply.error);
   const restored=await readDraft(page,target);
   assert.equal(restored.text,original.text);assert.deepEqual(restored.editor,original.editor);
   return {...report.copyAdoptionRecovery,recoveredWithoutAnotherApply:true,exactlyRestored:true};
  }finally{await r.close();}
 });
}
async function sameTextDifferentGrant(lab,r,fixture){
 const {page,context}=lab;
 await verify('D1-16-identical-text-has-independent-per-version-copy-authority',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await r.open();
  try{
   await r.select(fixture);
   await r.version.selectOption('2');
   const twinText=seedTitle+' · 同图第一批\n  保留尾端  ';
   await waitText(r,twinText);await r.edit(twinText);
   const saved=await r.save();assert.equal(saved.reply.ok,true,saved.reply.error);
   assert.equal(saved.request.resultRevision,2);
   const v=saved.reply.data.resultRevision;assert.ok(v>2);
   await until(async()=>await r.version.inputValue()===String(v),'独立新版已显示');
   await waitText(r,twinText);
   const identity=saved.reply.data.identity;
   const out=await raw(page,{op:'read-overall',identity,resultRevision:v,purpose:'copy'});assert.equal(out.ok,false);
   const before=await snapshot(page);
   const grant=before.rows.meta.find(row=>row.id==='category-reverse:grant:'+fixture.outputId).value.overallRights;
   assert.equal(grant.find(row=>row.resultRevision===2).digest,grant.find(row=>row.resultRevision===v).digest);
   await fixtureRight(page,fixture.outputId,v,'copy',true);
   const settled=await snapshot(page),offset=(await events(page)).length;
   await label(r.item,'复制正文').click();
   const copied=await observed(page,'read-overall',offset,q=>q.purpose==='copy');
   assert.equal(copied.request.resultRevision,v);assert.deepEqual(copied.reply.data,{text:twinText});
   await until(async()=>await page.evaluate(()=>navigator.clipboard.readText()).then(s=>s.replaceAll('\r\n','\n'))===twinText,'独立获权版本进入剪贴板');
   const older=await raw(page,{...copied.request,resultRevision:2});
   assert.equal(older.ok,false);assert.equal(older.data,undefined);
   assert.deepEqual(await snapshot(page),settled);
   return {olderVersion:2,authorizedVersion:v,sameTextDigest:true,copyOtherRevisionRejected:true,copyWrites:0};
  }finally{await r.close();}
 });
}
async function knownReceiptAcrossRefresh(page,r,fixture,target){
 await verify('D1-17-acknowledged-copy-apply-and-undo-receipts-stay-bound-after-reload',async()=>{
  const selected=seedTitle+' · 同图第一批\n  保留尾端  ';
  async function reloadThenLookup(receipt){
   await page.reload();await instrument(page);await r.open();await r.select(fixture);await chooseDraft(r,target);
   const oldVersion=await r.version.inputValue();
   assert.equal(oldVersion,'1');
   const durable=await snapshot(page),offset=(await events(page)).length;
   const button=label(r.item,'查看正文回执 '+receipt.operationId.slice(0,8));
   await button.click();
   const checked=await observed(page,'query-operation',offset,q=>q.operationId===receipt.operationId);
   (report.historicalCopyReceipts??=[]).push({beforeVersion:oldVersion,originalReceipt:receipt,checked});
   assert.equal(checked.request.resultRevision,2,'已收到过的历史回执仍应自动使用原 v2');
   assert.deepEqual(checked.reply.data,receipt);
   await until(async()=>await r.version.inputValue()==='2','历史回执已同步实际正文版本');
   await waitText(r,selected);assert.deepEqual(await snapshot(page),durable);
   assert.deepEqual((await events(page)).slice(offset).filter(row=>['apply-overall','save-overall','undo-overall'].includes(row.request.op)),[]);
  }
  await r.open();
  try{
   await r.select(fixture);await r.version.selectOption('2');await waitText(r,selected);
   await chooseDraft(r,target);
   const original=await readDraft(page,target);
   await apply(page,r,fixture,target);
   const applied=await r.confirm();assert.equal(applied.reply.ok,true,applied.reply.error);
   await label(r.item,'预览撤销本次正文采用').waitFor();
   assert.equal(await journal(page,applied.request.operationId),null);
   await reloadThenLookup(applied.reply.data);
   const undone=await undoApplied(page,r);
   assert.equal(undone.reply.data.resultRevision,2);
   assert.equal(await journal(page,undone.request.operationId),null);
   await reloadThenLookup(undone.reply.data);
   const restored=await readDraft(page,target);
   assert.equal(restored.text,original.text);assert.deepEqual(restored.editor,original.editor);
   return {receipts:report.historicalCopyReceipts,recoveredWithoutGuessing:true,lookupWrites:0};
  }finally{await r.close();}
 });
}
async function stockCase(page,r){
 await verify('D1-stock-no-overall-provider',async()=>{
  const before=await snapshot(page);await r.open();
  try{
   const checked=await r.prepare();assert.equal(checked.reply.data.canDispatch,false);
   assert.equal(await label(r.panel,'核对离线任务').count(),0);
   assert.deepEqual(await snapshot(page),before);
   return {preflight:checked.request,plan:checked.reply.data,durableWrites:0};
  }finally{await r.close();}
 });
}

try{
 const lab=await launch('p03-d1'),{page}=lab;
 const a=await add(page,'D1 合成主样片','#385883',true);
 const b=await add(page,'D1 合成另一来源','#a06e63');
 const seed=await seedLegacy(page,a.id,b.id);
 await page.reload();await instrument(page);
 const r=ui(page);
 await oldHistory(page,r,a,b,seed);
 if(stock)await stockCase(page,r);
 else{
  await ok(page,'portraitLook.open',{schema:2});
  const one=await selectOverallFixture(r),two=await selectOverallFixture(r);
  report.outputs={one,two};
  assert.notEqual(one.batchId,two.batchId);
  assert.equal(one.sourceId,two.sourceId);
  await copies(page,r,one,two);
  if(oldOverall){await lateVersion(page,r,one);await legacyRecovery(lab,r,two,a,b);}
  else{
   const t=await targets(page,a,b);
   await lateVersion(page,r,one,r=>chooseDraft(r,t.single));
   await scopes(lab,r,two,t);
   await recoverAndUndo(lab,r,two,one,a,b,t);
   await clipboard(lab,r,one,two);
   await lostSave(page,r,two);
   await lateSave(page,r,two);
   await recoverAdoptedCopy(page,r,one,t.single);
   await sameTextDifferentGrant(lab,r,one);
   await knownReceiptAcrossRefresh(page,r,one,t.single);
  }
 }
 assert.ok(report.sessions.every(item=>!item.external.length&&!item.errors.length));
 if(Object.values(report.checks).some(check=>!check.passed))process.exitCode=1;
}catch(error){report.failure=error.stack??String(error);process.exitCode=1;}
finally{
 for(const context of contexts.reverse())await context.close();
 await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(join(run,'report.json'));
 if(report.failure)console.error(report.failure);
}
