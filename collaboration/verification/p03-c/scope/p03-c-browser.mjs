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
  window.p03c=taps;
  runtime.sendMessage=async(message,...rest)=>{
   if(message?.op!=='categoryReverse.request')return original(message,...rest);
   const request=message.request,rule=taps.rule?.op===request.op?taps.rule:null;
   if(rule)taps.rule=null;
   const reply=await original(message,...rest);
   taps.rows.push({request,reply});
   if(rule?.kind==='drop')throw Error('P03-C 本地测试夹具丢弃真实回包');
   if(rule?.kind==='hold'){
    taps.held={request,reply};
    await new Promise(resolve=>{taps.release=resolve;});
   }
   return reply;
  };
 });
}
const events=page=>page.evaluate(()=>window.p03c.rows);
const arm=(page,op,kind)=>page.evaluate(({op,kind})=>{window.p03c.held=null;window.p03c.rule={op,kind};},{op,kind});
const held=page=>page.waitForFunction(()=>!!window.p03c.held).then(()=>page.evaluate(()=>window.p03c.held));
const release=page=>page.evaluate(()=>window.p03c.release());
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
function ui(page){
 const p=page.getByRole('dialog',{name:'分类反推',exact:true});
 const runs=p.locator('.category-reverse-runs');
 const batch=runs.getByRole('combobox',{name:'离线批次',exact:true});
 const retry=text=>page.getByRole('dialog',{name:'确认仅重试'+text,exact:true});
 const track=(category,kind)=>runs.locator('[data-category="'+category+'"] [data-track="'+kind+'"]');
 async function open(){
  await label(page,'分类反推').first().click();
  await label(p,'使用当前样片').click();
  await p.locator('.category-reverse-source figcaption').waitFor();
 }
 async function close(){
  for(const dialog of [
   page.getByRole('dialog',{name:'确认所选处置',exact:true}),
   page.getByRole('dialog',{name:'确认撤销所选处置',exact:true}),page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),p]){
   if(await dialog.isVisible()){await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});}
  }
 }
 async function select(id){await batch.selectOption(id);assert.equal(await batch.inputValue(),id);}
 async function previewCategory(name,modeLabel){
  await p.getByRole('checkbox',{name,exact:true}).check();
  await p.getByRole('radio',{name:modeLabel,exact:true}).check();
  const index=(await events(page)).length;
  await label(p,'预检调用及费用').click();
  return observed(page,'preview',index);
 }
 async function launchCategory(name,modeLabel){
  const checked=await previewCategory(name,modeLabel);
  assert.equal(checked.reply.data.canDispatch,true,checked.reply.error);
  const index=(await events(page)).length;
  await label(p,'核对离线任务').click();
  await label(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
  return {checked,index};
 }
 return {p,runs,batch,retry,track,open,close,select,previewCategory,launchCategory};
}

const assertEffects=(receipt,expected)=>assert.deepEqual(receipt.rows.map(row=>row.action).sort(),[...expected].sort());
const actionRegion=r=>r.p.getByRole('region',{name:'分类结果处置',exact:true});
const actionGroup=(r,name)=>actionRegion(r).getByRole('group',{name,exact:true});
const box=(r,name)=>r.getByRole('checkbox',{name,exact:true});
const reviewDialog=(page,undo=false)=>page.getByRole('dialog',{name:undo?'确认撤销所选处置':'确认所选处置',exact:true});
const receiptRegion=r=>actionRegion(r).getByRole('region',{name:'处置回执',exact:true});
const actionWrites=rows=>rows.filter(row=>['confirm-actions','undo-actions'].includes(row.request.op));
const allFalse={saveAsset:false,referenceImage:false,adoptParameters:false};
const actionNames={saveAsset:'资产保存',referenceImage:'参考引用',adoptParameters:'专业配置采用'};
const ledgerKey='portraitLook:workbench:v2';

async function startOutputs(page,r){
 await box(r.p,'白模').check();
 await box(r.p,'妆容').check();
 await label(r.p,'高级选项').click();
 await r.p.getByRole('combobox',{name:'妆容输出方式',exact:true}).selectOption('text');
 const offset=(await events(page)).length;
 await label(r.p,'预检调用及费用').click();
 await r.p.getByText('离线预检通过',{exact:true}).waitFor();
 await label(r.p,'核对离线任务').click();
 await label(page.getByRole('dialog',{name:'确认运行离线任务',exact:true}),'确认运行离线任务').click();
 const started=await observed(page,'start',offset);
 assert.equal(started.reply.ok,true,started.reply.error);
 const batch=started.reply.data;
 const sourceId=batch.sourceAssetId;
 const img=(await idb(page)).images.find(asset=>asset.id===sourceId);
 assert.ok(img?.blob);
 const sourceRevision=img.blob;
 const find=(category,track)=>{
  const child=batch.children.find(item=>item.categoryId===category);
  const attempt=child.attempts.find(item=>item.track===track);
  assert.equal(attempt.state,'succeeded',JSON.stringify(attempt));
  return {category,track,sourceId,sourceRevision,callId:attempt.callId,childId:child.childId,attemptId:attempt.attemptId,
   outputSetId:child.outputSetId,outputId:attempt.outputId,outputRevision:1};
 };
 return {batchId:batch.batchId,image:find('white','image'),text:find('makeup','text')};
}

async function openOutput(page,r,item){
 const offset=(await events(page)).length;
 const enter=label(r.track(item.category,item.track),'查看'+(item.track==='image'?'图片':'文字')+'结果');
 await enter.click();
 const loaded=await observed(page,'output-read',offset,request=>request.outputId===item.outputId&&!request.purpose);
 assert.equal(loaded.request.outputId,item.outputId);
 assert.equal(loaded.reply.data.outputRevision,item.outputRevision);
 const shown=r.runs.locator('.category-reverse-shown[data-output-id='+JSON.stringify(item.outputId)+']');
 await shown.waitFor();
 assert.equal(await shown.getAttribute('data-output-id'),item.outputId);
 return {shown,loaded};
}

async function chooseOutput(page,r,item){
 const {shown}=await openOutput(page,r,item);
 const offset=(await events(page)).length;
 await label(shown,'选择处置此结果').click();
 const discovery=await observed(page,'discover-actions',offset,request=>request.outputId===item.outputId);
 assert.equal(discovery.reply.ok,true,discovery.reply.error);
 assert.equal(discovery.request.outputId,item.outputId);
 assert.equal(discovery.reply.data.track,item.track);
 const name=item.category==='white'?'白模 · 图片':'妆容 · 文字';
 const group=actionGroup(r,name).last();
 await box(group,'资产保存').waitFor();
 return {group,discovery:discovery.reply.data};
}

async function choices(group,selections){
 for(const [key,name] of Object.entries(actionNames)){
  const input=box(group,name);
  const desired=!!selections[key];
  if((await input.isChecked())!==desired)await input.setChecked(desired);
 }
 if(selections.referenceImage)await group.getByRole('combobox',{name:'参考目标',exact:true}).selectOption('white');
 if(selections.adoptParameters){
  await group.getByRole('combobox',{name:'专业目标',exact:true}).selectOption('makeup_styling');
  await group.getByRole('checkbox',{name:/唇/}).first().check();
 }
}

async function preview(page,r,kind='confirm'){
 const undo=kind==='undo';
 const offset=(await events(page)).length;
 await label(actionRegion(r),undo?'预览撤销所选处置':'预览所选处置差异').click();
 const result=await observed(page,undo?'preview-undo-actions':'preview-actions',offset);
 if(result.reply.ok)await reviewDialog(page,undo).waitFor();
 return result;
}
async function submit(page,r,kind='confirm'){
 const undo=kind==='undo';
 const offset=(await events(page)).length;
 await label(reviewDialog(page,undo),undo?'确认撤销':'确认处置').click();
 return observed(page,undo?'undo-actions':'confirm-actions',offset);
}
async function releaseReview(page,undo=false){
 const dialog=reviewDialog(page,undo);
 if(await dialog.isVisible()){
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
 }
}
async function undoAll(page,r,receipt){
 await receiptRegion(r).getByRole('heading',{name:new RegExp(receipt.receiptId)}).waitFor();
 for(const input of await receiptRegion(r).getByRole('checkbox').all())await input.check();
 const planned=await preview(page,r,'undo');
 assert.equal(planned.reply.ok,true,planned.reply.error);
 assert.equal(planned.reply.data.canConfirm,true,JSON.stringify(planned.reply.data.issues));
 const done=await submit(page,r,'undo');
 assert.equal(done.reply.ok,true,done.reply.error);
 await receiptRegion(r).getByRole('heading',{name:new RegExp(done.reply.data.receiptId)}).waitFor();
 return done.reply.data;
}

function draftAt(snapshot){return snapshot.rows.meta.find(row=>row.id===ledgerKey)?.value;}
function categoryMaterials(snapshot){return snapshot.rows.meta.filter(row=>row.id.startsWith('category-reverse:material:')).map(row=>row.value);}
const identityKeys=['outputId','outputSetId','sourceId','outputRevision','sourceRevision','track','callId','attemptId'];
function identityOf(row){return Object.fromEntries(identityKeys.map(name=>[name,row[name]]));}
function outputCoordinates(row,expected){
 for(const key of ['outputId','outputRevision','outputSetId','track'])assert.equal(row[key],expected[key],key);
 if(row.sourceId!==undefined)assert.deepEqual(identityOf(row),identityOf(expected));
}
function unaffected(before,after,allowDraft=false){
 assert.deepEqual(after.prefs,before.prefs);
 for(const name of ['jobs','creations','characters'])if(name in before.rows)assert.deepEqual(after.rows[name],before.rows[name],name);
 const keep=row=>!row.id.startsWith('category-reverse:')&&!row.id.startsWith('categoryReverse:')&&(!allowDraft||row.id!==ledgerKey);
 assert.deepEqual(after.rows.meta.filter(keep),before.rows.meta.filter(keep));
}
async function newFixture(page,r){
 await r.open();
 const data=await startOutputs(page,r);
 await r.select(data.batchId);
 return data;
}
async function noDispatch(page,offset){
 assert.deepEqual((await events(page)).slice(offset).filter(row=>['start','retry-one','check'].includes(row.request.op)),[]);
}

async function initialLegacy(page,r){
 const data=await newFixture(page,r);
 await verify('C-01-legacy-grants-no-indexeddb-workbench-target',async()=>{
  const before=await snapshot(page);
  assert.equal(draftAt(before),undefined);
  const text=await chooseOutput(page,r,data.text);
  const picture=await chooseOutput(page,r,data.image);
  assert.equal(await box(text.group,'专业配置采用').isEnabled(),false);
  assert.equal(await box(picture.group,'参考引用').isEnabled(),false);
  assert.equal(picture.discovery.actions.saveAsset.available,true);
  assert.deepEqual(picture.discovery.referenceTargets,[]);
  assert.deepEqual(text.discovery.parameterTargets,[]);
  const requests=[
   {...identityOf(data.image),selections:{...allFalse,saveAsset:true,referenceImage:true},referenceTarget:{targetId:'white',targetRevision:1}},
   {...identityOf(data.text),selections:{...allFalse,saveAsset:true,adoptParameters:true},parameterTarget:{targetId:'makeup_styling',targetRevision:1,keys:['lip_color']}}
  ];
  const blocked=await Promise.all(requests.map(row=>raw(page,{op:'preview-actions',rows:[row]})));
  for(const result of blocked){assert.equal(result.ok,true,result.error);assert.equal(result.data.canConfirm,false);assert.equal(result.data.previewId,undefined);}
  assert.deepEqual(await snapshot(page),before);
  await choices(picture.group,{});
  await choices(text.group,{saveAsset:true});
  const canSave=await preview(page,r);assert.equal(canSave.reply.data.canConfirm,true);
  const done=await submit(page,r);assert.equal(done.reply.ok,true,done.reply.error);
  assertEffects(done.reply.data,['saveAsset']);
  const after=await snapshot(page);
  assert.equal(draftAt(after),undefined);
  assert.deepEqual(after.prefs.draft,before.prefs.draft);
  assert.equal(categoryMaterials(after).find(row=>row.outputId===data.text.outputId)?.listed,true);
  return {targetUnavailable:true,storageDraft:before.prefs.draft?.sourceId,draftLedgerAbsent:true,blocked:blocked.map(row=>row.data),independentSave:done.reply.data};
 });
 await r.close();
 return data;
}

async function combinations(page,r){
 const variants=[
  ['save',['saveAsset']],
  ['reference',['referenceImage']],
  ['adopt',['adoptParameters']],
  ['save-reference',['saveAsset','referenceImage']],
  ['save-adopt',['saveAsset','adoptParameters']],
  ['reference-adopt',['referenceImage','adoptParameters']],
  ['all',['saveAsset','referenceImage','adoptParameters']],
 ];
 for(const [name,wanted] of variants){
  await verify('C-03-'+name,async()=>{
   const data=await newFixture(page,r);
   try{
    const image=await chooseOutput(page,r,data.image);
    const text=await chooseOutput(page,r,data.text);
    const use=wanted.includes.bind(wanted);
    const preSaved=use('referenceImage')&&!use('saveAsset');
    if(preSaved){
     await choices(text.group,{});
     await choices(image.group,{saveAsset:true});
     assert.equal((await preview(page,r)).reply.data.canConfirm,true);
     const saved=await submit(page,r);
     assert.equal(saved.reply.ok,true,saved.reply.error);
     await receiptRegion(r).getByRole('heading',{name:new RegExp(saved.reply.data.receiptId)}).waitFor();
     await label(actionRegion(r),'重新读取可用处置').click();
     await box(image.group,'参考引用').waitFor();
    }
    const saveText=use('saveAsset')&&use('adoptParameters')&&!use('referenceImage');
    const imageChoices={saveAsset:use('saveAsset')&&!saveText,referenceImage:use('referenceImage'),adoptParameters:false};
    const textChoices={saveAsset:saveText,referenceImage:false,adoptParameters:use('adoptParameters')};
    await choices(image.group,imageChoices);
    await choices(text.group,textChoices);
    const before=await snapshot(page),offset=(await events(page)).length;
    const planned=await preview(page,r);
    assert.equal(planned.reply.ok,true,planned.reply.error);
    assert.equal(planned.reply.data.canConfirm,true,JSON.stringify(planned.reply.data.issues));
    assertEffects(planned.reply.data,wanted);
    const expected=[{item:data.image,selections:imageChoices},{item:data.text,selections:textChoices}].filter(row=>Object.values(row.selections).some(Boolean));
    assert.equal(planned.request.rows.length,expected.length);
    for(const row of planned.request.rows){
     const {item,selections}=expected.find(entry=>entry.item.outputId===row.outputId);
     outputCoordinates(row,item);
     assert.deepEqual(row.selections,selections);
    }
    assert.deepEqual(await snapshot(page),before);
    const sent=await submit(page,r);
    assert.equal(sent.reply.ok,true,sent.reply.error);
    const receipt=sent.reply.data;
    assertEffects(receipt,wanted);
    assert.match(sent.request.operationId,/^[a-f0-9-]{36}$/);
    await receiptRegion(r).getByRole('heading',{name:new RegExp(receipt.receiptId)}).waitFor();
    const after=await snapshot(page);
    unaffected(before,after,true);
    const resultDraft=draftAt(after).draft,baseDraft=draftAt(before).draft;
    assert.equal(resultDraft.prompt,baseDraft.prompt);
    assert.equal(!!resultDraft.inputs?.white,false);
    assert.equal(!!resultDraft.inputs?.whiteId,use('referenceImage'));
    const listed=categoryMaterials(after).filter(row=>row.listed&&[data.image.outputId,data.text.outputId].includes(row.outputId));
    assert.equal(listed.length,(preSaved||use('saveAsset'))?1:0);
    if(listed.length)assert.equal(listed[0].outputId,saveText?data.text.outputId:data.image.outputId);
    assert.equal(!!resultDraft.inputs?.parameters?.some(row=>row.id==='makeup_styling'),use('adoptParameters'));
    if(use('referenceImage'))assert.equal(resultDraft.inputs.whiteId,listed[0].assetId);
    const undone=await undoAll(page,r,receipt);
    const final=await snapshot(page);
    const restored=draftAt(final).draft;
    assert.equal(restored.prompt,baseDraft.prompt);
    assert.equal(restored.inputs?.whiteId,baseDraft.inputs?.whiteId);
    assert.deepEqual(restored.inputs?.parameters??[],baseDraft.inputs?.parameters??[]);
    assert.equal(categoryMaterials(final).filter(row=>row.listed&&[data.image.outputId,data.text.outputId].includes(row.outputId)).length,preSaved?1:0);
    await noDispatch(page,offset);
    return {outputs:data,selections:planned.request.rows,receipt,undo:undone,referenceSending:false,previewWrites:0,priorMaterialKept:preSaved};
   }finally{await r.close();}
  });
 }
}

async function runWithoutWrites(page,r,source,data){
 await verify('C-02-all-off-first-refusal-and-cancel',async()=>{
  await r.open();
  try{
   await r.select(data.batchId);
   const image=await chooseOutput(page,r,data.image);
   const text=await chooseOutput(page,r,data.text);
   await choices(text.group,{});
   await choices(image.group,{});
   const before=await snapshot(page),offset=(await events(page)).length;
   assert.equal(await label(actionRegion(r),'预览所选处置差异').isEnabled(),false);
   const noActions=await raw(page,{op:'preview-actions',rows:[{...identityOf(data.image),selections:allFalse}]});
   assert.equal(noActions.ok,true,noActions.error);
   assert.equal(noActions.data.canConfirm,false);assert.equal(noActions.data.previewId,undefined);
   await choices(image.group,{referenceImage:true});
   const denied=await preview(page,r);
   assert.equal(denied.reply.ok,true,denied.reply.error);
   assert.equal(denied.reply.data.canConfirm,false);
   assert.match(denied.reply.data.issues.join(' '),/先保存|明确选择保存/);
   assert.equal(await label(reviewDialog(page),'确认处置').isEnabled(),false);
   await releaseReview(page);
   await choices(image.group,{saveAsset:true,referenceImage:true});
   const cancelled=await preview(page,r);
   assert.equal(cancelled.reply.data.canConfirm,true);
   await releaseReview(page);
   assert.deepEqual(actionWrites((await events(page)).slice(offset)),[]);
   assert.deepEqual(await snapshot(page),before);
   await noDispatch(page,offset);
   return {sourceId:source.id,allOffDisabled:true,rawAllOff:noActions,firstReference:denied.reply.data,cancelledPreview:cancelled.reply.data.previewId,durableWrites:0};
  }finally{await r.close();}
 });
}

async function competition(lab,source,fixture){
 const {page,origin}=lab;
 const r=ui(page),peer=await secondWindow(lab,origin+'index.html?standalone=1'),r2=ui(peer);
 await instrument(peer);
 const other=await add(peer,'P03 C 不同来源的历史查询','#9a654c');
 await verify('C-04-cross-window-known-denial-and-refresh-original-receipt',async()=>{
  await r.open();await r2.open();
  try{
   await r.select(fixture.batchId);await r2.select(fixture.batchId);
   const left=await chooseOutput(page,r,fixture.text),right=await chooseOutput(peer,r2,fixture.text);
   await choices(left.group,{adoptParameters:true});
   await choices(right.group,{adoptParameters:true,saveAsset:true});
   const [p1,p2]=await Promise.all([preview(page,r),preview(peer,r2)]);
   assert.equal(p1.reply.data.canConfirm,true);
   assert.equal(p2.reply.data.canConfirm,true);
   assert.notEqual(p1.reply.data.previewId,p2.reply.data.previewId);
   await arm(page,'confirm-actions','drop');
   const first=await submit(page,r);
   assert.equal(first.reply.ok,true,first.reply.error);
   const original=first.request.operationId;
   const beforeSecond=await snapshot(peer);
   const maybeSent=(await events(peer)).length;
   const secondButton=label(reviewDialog(peer),'确认处置');
   await secondButton.click();
   let second;
   for(let tries=0;tries<25&&!second;tries++){
    second=(await events(peer)).slice(maybeSent).find(row=>row.request.op==='confirm-actions');
    if(!second)await new Promise(resolve=>setTimeout(resolve,50));
   }
   const stillOpen=await reviewDialog(peer).isVisible();
   const alerts=await actionRegion(r2).getByRole('alert').allTextContents();
   const note=stillOpen?await reviewDialog(peer).innerText():alerts.join(' ');
   const silent=!second&&!/待核对|核对原处置|另一个窗口|其他处置/.test(note);
   const beforeQuery=await snapshot(peer);
   assert.deepEqual(beforeQuery,beforeSecond);
   if(second)assert.equal(second.reply.ok,false);
   report.competition={sourceId:source.id,original,winningReceipt:first.reply.data,second:second??null,
    initialWasSilent:silent,initialRendered:note,originalPending:!!await journal(page,original),rejectedPending:second?!!await journal(peer,second.request.operationId):null};
   assert.equal(report.competition.originalPending,true);
   await page.reload();await instrument(page);await r.open();
   const byId=label(actionRegion(r),'核对原处置 '+original.slice(0,8));
   await byId.waitFor();
   const offset=(await events(page)).length;
   await byId.click();
   const actual=await observed(page,'query-operation',offset);
   await receiptRegion(r).getByRole('heading',{name:new RegExp(first.reply.data.receiptId)}).waitFor();
   assert.equal(actual.request.operationId,original);
   assert.deepEqual(actual.reply.data,first.reply.data);
   assert.equal(await journal(page,original),null);
   assert.deepEqual(await snapshot(peer),beforeQuery);
   assert.deepEqual(actionWrites((await events(page)).slice(offset)),[]);
   report.competition.query=actual.request;
   if(actual.request.sourceAssetId!==undefined){
    assert.equal(actual.request.sourceAssetId,source.id);
    const different=await raw(peer,{op:'query-operation',operationId:original,sourceAssetId:other.id});
    assert.ok(!different.ok||different.data==null);
    assert.deepEqual(await snapshot(peer),beforeQuery);
    report.competition.wrongSource=different;
   }
   if(second)assert.equal(report.competition.rejectedPending,false);
   await undoAll(page,r,first.reply.data);
   assert.equal(report.competition.initialWasSilent,false,'原未知时另一已打开确认须有可读状态');
   return report.competition;
  }finally{await r.close();await r2.close();}
 });
 await peer.close();
}

async function sharedAndSelected(page,r){
 await verify('C-06-selected-output-identities-and-indivisible-shared-undo',async()=>{
  const a=await newFixture(page,r);await r.close();
  const b=await newFixture(page,r);
  try{
   await r.select(a.batchId);await chooseOutput(page,r,a.text);
   await r.select(b.batchId);await chooseOutput(page,r,b.text);
   const rows=actionGroup(r,'妆容 · 文字');
   assert.equal(await rows.count(),2);
   await choices(rows.first(),{adoptParameters:true});await choices(rows.last(),{adoptParameters:true});
   const before=await snapshot(page),offset=(await events(page)).length;
   const planned=await preview(page,r);
   assert.equal(planned.reply.ok,true,planned.reply.error);
   assert.equal(planned.reply.data.canConfirm,true,JSON.stringify(planned.reply.data.issues));
   assert.equal(planned.request.rows.length,2);
   outputCoordinates(planned.request.rows[0],a.text);outputCoordinates(planned.request.rows[1],b.text);
   const switched=[{...planned.request.rows[0],outputSetId:b.text.outputSetId}];
   const refused=await raw(page,{op:'preview-actions',rows:switched});
   assert.equal(refused.ok,false);
   assert.deepEqual(await snapshot(page),before);
   const committed=await submit(page,r);
   assert.equal(committed.reply.ok,true,committed.reply.error);
   const applied=committed.reply.data;
   const group=applied.rows[0].mutationGroupId;
   assert.ok(group);assert.equal(applied.rows[1].mutationGroupId,group);
   assert.equal(draftAt(await snapshot(page)).draft.inputs.parameters.filter(p=>p.id==='makeup_styling').length,1);
   await receiptRegion(r).getByRole('heading',{name:new RegExp(applied.receiptId)}).waitFor();
   await receiptRegion(r).getByRole('checkbox').first().check();
   const beforeUndo=await snapshot(page);
   const partial=await preview(page,r,'undo');
   assert.equal(partial.reply.ok,true,partial.reply.error);
   assert.equal(partial.reply.data.canConfirm,false);
   assert.match(partial.reply.data.issues.join(' '),/全部贡献|同一组/);
   assert.deepEqual(await snapshot(page),beforeUndo);
   await releaseReview(page,true);
   const undone=await undoAll(page,r,applied);
   assert.equal((draftAt(await snapshot(page)).draft.inputs?.parameters??[]).some(p=>p.id==='makeup_styling'),false);
   await noDispatch(page,offset);
   return {selected:planned.request.rows,wrongOutputSet:refused,sharedGroup:group,partial:partial.reply.data,undone};
  }finally{await r.close();}
 });
}

async function setFixtureTraceCopy(page,outputId,on,kind='trace'){
 return page.evaluate(async ({outputId,on,kind})=>{
  const result=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await result(indexedDB.open('portrait-studio-v1'));
  try{
   const tx=db.transaction('meta','readwrite');
   const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const store=tx.objectStore('meta'),id='category-reverse:grant:'+outputId;
   const row=await result(store.get(id));
   if(!row?.value?.traceRights)throw Error('隔离测试缺原生权限记录');
   const copy=rights=>on?[...new Set([...rights,'copy'])]:rights.filter(right=>right!=='copy');
   if(kind==='body'){
    if(!row.value.bodyRights)throw Error('隔离测试缺正文授权');
    row.value.bodyRights.purposes=copy(row.value.bodyRights.purposes);
   }else row.value.traceRights=Object.fromEntries(Object.entries(row.value.traceRights).map(([part,rights])=>[part,copy(rights)]));
   row.value.grantRevision++;
   store.put(row);await done;
   return {id,grantRevision:row.value.grantRevision,traceRights:row.value.traceRights,bodyRights:row.value.bodyRights};
  }finally{db.close();}
 },{outputId,on,kind});
}

async function clipboardCase(lab,r,fixture){
 const {page,context}=lab;
 await verify('C-07-real-classified-clipboard-denial-no-fallback',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await r.open();
  try{
   await r.select(fixture.batchId);
   const {shown,loaded}=await openOutput(page,r,fixture.image);
   const sample=loaded.reply.data.trace.find(part=>part.key==='originalInstruction');
   assert.equal(sample.status,'available');assert.ok(sample.text);
   await shown.getByText('提示词查看',{exact:true}).click();
   const copy=label(shown,'复制原始反推指令');
   const at=(await events(page)).length;
   await copy.click();
   const allow=await observed(page,'output-read',at,request=>request.purpose==='copy');
   assert.equal(allow.reply.ok,true,allow.reply.error);
   await shown.getByText('已复制此段。',{exact:true}).waitFor();
   const read=()=>page.evaluate(()=>navigator.clipboard.readText());
   const normalize=value=>value.replaceAll('\r\n','\n');
   assert.equal(normalize(await read()),normalize(sample.text));
   const sentinel='P03 C 剪贴板保留哨兵';
   await page.evaluate(value=>navigator.clipboard.writeText(value),sentinel);
   const grant=await setFixtureTraceCopy(page,fixture.image.outputId,false);
   const before=await snapshot(page),offset=(await events(page)).length;
   assert.match(await shown.locator('.category-reverse-trace').innerText(),/原始反推指令/);
   await copy.click();
   const denial=await observed(page,'output-read',offset,request=>request.purpose==='copy');
   assert.equal(denial.request.outputId,fixture.image.outputId);
   assert.equal(denial.request.outputRevision,fixture.image.outputRevision);
   if(denial.reply.ok){
    const projection=denial.reply.data.trace.find(part=>part.key==='originalInstruction');
    assert.equal(projection.status,'restricted');assert.equal(projection.text,undefined);
   }
   await shown.getByText(/无权复制|不可复制|复制权限|不可读取/).first().waitFor();
   assert.equal(await read(),sentinel);
   assert.deepEqual(await snapshot(page),before);await noDispatch(page,offset);
   return {grant,allowedPurpose:allow.request,deniedPurpose:denial.request,actualClipboardUnchanged:true,cacheStillRendered:true,durableWrites:0};
  }finally{await r.close();}
 });
}

async function laterEdit(lab,r,fixture){
 const {page,origin}=lab;
 const peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await verify('C-08-later-draft-same-value-is-not-owned-by-old-receipt',async()=>{
  await r.open();
  try{
   await r.select(fixture.batchId);
   const text=await chooseOutput(page,r,fixture.text);
   await choices(text.group,{adoptParameters:true});
   assert.equal((await preview(page,r)).reply.data.canConfirm,true);
   const receipt=(await submit(page,r)).reply.data;
   await receiptRegion(r).getByRole('heading',{name:new RegExp(receipt.receiptId)}).waitFor();
   const saved=(await state(peer)).draft;
   const original=structuredClone(saved.inputs.parameters);
   assert.ok(original.some(row=>row.id==='makeup_styling'));
   const edited={...saved,inputs:{...saved.inputs,parameters:original.filter(row=>row.id!=='makeup_styling')}};
   assert.equal((await ok(peer,'draft.save',{...edited,expectedDraft:saved})).saved,true);
   const cleared=(await state(peer)).draft;
   assert.ok(!(cleared.inputs?.parameters??[]).some(row=>row.id==='makeup_styling'));
   assert.equal((await ok(peer,'draft.save',{...saved,expectedDraft:cleared})).saved,true);
   const after=await snapshot(peer);
   assert.deepEqual(draftAt(after).draft.inputs.parameters,original);
   await receiptRegion(r).getByRole('checkbox').first().check();
   const denied=await preview(page,r,'undo');
   assert.equal(denied.reply.ok,true,denied.reply.error);
   assert.equal(denied.reply.data.canConfirm,false);
   assert.match(denied.reply.data.issues.join(' '),/代次|后来|再次编辑|后续/);
   assert.deepEqual(await snapshot(peer),after);
   const restored={...saved,inputs:{...saved.inputs,parameters:original.filter(row=>row.id!=='makeup_styling')}};
   assert.equal((await ok(peer,'draft.save',{...restored,expectedDraft:(await state(peer)).draft})).saved,true);
   return {receiptId:receipt.receiptId,afterRevision:draftAt(after).revision,outputId:fixture.text.outputId,denied:denied.reply.data,zeroUndoWrites:true};
  }finally{await r.close();}
 });
 await peer.close();
}
async function bodyClipboardCase(lab,r,fixture){
 const {page,context}=lab;
 await verify('C-09-eight-coordinate-classified-body-copy-and-live-denial',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const second=await newFixture(page,r);
  try{
   await r.select(fixture.batchId);
   const {shown,loaded}=await openOutput(page,r,fixture.text);
   const proof=loaded.reply.data;
   assert.deepEqual(proof.identity,identityOf(fixture.text));
   assert.ok(proof.text);
   const copy=label(shown,'复制分类正文');
   assert.equal(await copy.count(),1);
   const offset=(await events(page)).length;
   const beforeAllow=await snapshot(page);
   await copy.click();
   const allow=await observed(page,'body-read',offset);
   assert.equal(allow.reply.ok,true,allow.reply.error);
   assert.deepEqual(allow.reply.data,{text:proof.text});
   assert.deepEqual(allow.request.identity,identityOf(fixture.text));
   assert.equal(allow.request.purpose,'copy');
   const read=()=>page.evaluate(()=>navigator.clipboard.readText());
   await until(async()=>(await read()).replaceAll('\r\n','\n')===proof.text.replaceAll('\r\n','\n'),'真实正文复制');
   assert.deepEqual(await snapshot(page),beforeAllow);
   await noDispatch(page,offset);
   const wrong={...allow.request,identity:{...allow.request.identity,attemptId:second.text.attemptId}};
   assert.notEqual(wrong.identity.attemptId,proof.identity.attemptId);
   const wrongAttempt=await raw(page,wrong);assert.equal(wrongAttempt.ok,false);
   assert.equal(wrongAttempt.data,undefined);
   const wrongRevision=await raw(page,{...allow.request,identity:{...allow.request.identity,outputRevision:proof.identity.outputRevision+1}});
   assert.equal(wrongRevision.ok,false);assert.equal(wrongRevision.data,undefined);
   const sentinel='P03 C 正文剪贴板保留哨兵';
   await page.evaluate(value=>navigator.clipboard.writeText(value),sentinel);
   await arm(page,'body-read','hold');await copy.click();
   const late=await held(page);assert.equal(late.reply.ok,true,late.reply.error);
   assert.deepEqual(late.request.identity,proof.identity);
   await r.select(second.batchId);await release(page);
   await r.runs.getByRole('alert').filter({hasText:/所选结果已变化/}).first().waitFor();
   assert.equal(await read(),sentinel);
   assert.deepEqual(await snapshot(page),beforeAllow);
   await r.select(fixture.batchId);await openOutput(page,r,fixture.text);
   const grant=await setFixtureTraceCopy(page,fixture.text.outputId,false,'body');
   const beforeDenied=await snapshot(page),again=(await events(page)).length;
   assert.equal(await shown.locator('pre').innerText(),proof.text);
   await copy.click();
   const denied=await observed(page,'body-read',again);
   assert.equal(denied.reply.ok,false);assert.equal(denied.reply.data,undefined);
   assert.ok(!JSON.stringify(denied.reply).includes(proof.text.slice(0,12)));
   await r.runs.getByRole('alert').getByText(/无权复制|不可复制|复制权限/).or(r.runs.getByRole('alert').filter({hasText:/无权复制|不可复制|复制权限/})).first().waitFor();
   assert.equal(await read(),sentinel);
   assert.deepEqual(await snapshot(page),beforeDenied);await noDispatch(page,again);
   assert.deepEqual((await events(page)).slice(again).filter(row=>row.request.op==='output-read'&&row.request.purpose==='copy'),[]);
   return {identity:proof.identity,allowedKeys:Object.keys(allow.reply.data),grant,wrongAttempt,wrongRevision,lateAfterBatchChange:late.request,denied:denied.reply,actualClipboardUnchanged:true};
  }finally{await r.close();}
 });
}

async function draftRoundTrip(lab,r,fixture){
 const {page,origin}=lab;
 const peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await verify('C-05-other-window-aba-stale-confirm-is-zero-write-known-refusal',async()=>{
  await r.open();
  try{
   await r.select(fixture.batchId);
   const image=await chooseOutput(page,r,fixture.image);
   await choices(image.group,{saveAsset:true,referenceImage:true});
   const planned=await preview(page,r);assert.equal(planned.reply.data.canConfirm,true);
   const before=await snapshot(peer),base=draftAt(before);
   const alternate=await add(peer,'P03 C 第二窗口模拟新稿','#946e65',true);
   const mid=draftAt(await snapshot(peer));
   assert.equal(mid.draft.sourceId,alternate.id);assert.notEqual(mid.epoch,base.epoch);
   const result=await ok(peer,'draft.save',{...base.draft,expectedDraft:(await state(peer)).draft});
   assert.equal(result.saved,true);
   const after=await snapshot(peer),restored=draftAt(after);
   assert.equal(restored.draft.sourceId,base.draft.sourceId);
   assert.notEqual(restored.epoch,base.epoch);assert.ok(restored.revision>base.revision);
   const rejected=await submit(page,r);
   assert.equal(rejected.reply.ok,false);
   await actionRegion(r).getByRole('alert').waitFor();
   assert.deepEqual(await snapshot(peer),after);
   const stalePending=!!await journal(page,rejected.request.operationId);
   report.draftRoundTrip={old:{revision:base.revision,epoch:base.epoch},current:{revision:restored.revision,epoch:restored.epoch},
    patchedSource:alternate.id,requested:rejected.request,reply:rejected.reply,durableWrites:0,stalePending};
   assert.equal(stalePending,false,'工作台明确收到旧批准无效后应清原号');
   return report.draftRoundTrip;
  }finally{await r.close();}
 });
 await peer.close();
}
async function disownedApproval(lab,r,fixture){
 const {page,origin}=lab;
 const peer=await secondWindow(lab,origin+'index.html?standalone=1');
 await verify('C-10-foreign-window-and-cancelled-approval-cannot-commit',async()=>{
  await r.open();
  try{
   await r.select(fixture.batchId);
   const image=await chooseOutput(page,r,fixture.image);
   await choices(image.group,{saveAsset:true});
   const planned=await preview(page,r);assert.equal(planned.reply.data.canConfirm,true);
   const {previewId,previewDigest}=planned.reply.data;
   const attempt={op:'confirm-actions',previewId,previewDigest,operationId:crypto.randomUUID()};
   const before=await snapshot(peer);
   const foreign=await raw(peer,attempt);
   report.foreignAttempt={request:attempt,reply:foreign};
   assert.equal(foreign.ok,false,'不属于当前窗口的预检票不能消费');
   assert.deepEqual(await snapshot(peer),before);
   const offset=(await events(page)).length;
   await releaseReview(page);
   const invalidated=await observed(page,'invalidate-actions',offset);
   assert.equal(invalidated.request.intentId,planned.request.intentId);
   const cancelled=await raw(page,{...attempt,operationId:crypto.randomUUID()});
   assert.equal(cancelled.ok,false);
   assert.deepEqual(await snapshot(peer),before);
   return {foreign,invalidated:invalidated.request,cancelled,durableWrites:0};
  }finally{await r.close();}
 });
 await peer.close();
}
async function changeSavedTraceFixture(page,outputId,operation){
 return page.evaluate(async ({outputId,operation})=>{
  const query=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const db=await query(indexedDB.open('portrait-studio-v1'));
  try{
   const tx=db.transaction('meta','readwrite');
   const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const store=tx.objectStore('meta'),id='categoryReverse:v1:output:'+outputId;
   if(operation==='revoke'||operation==='restoreGrant'){
    const row=await query(store.get('category-reverse:grant:'+outputId));
    const purposes=operation==='revoke'?['save-with-asset']:['view','copy','save-with-asset'];
    for(const key of ['submittedPrompt','returnedDescription'])row.value.traceRights[key]=purposes;
    row.value.grantRevision++;store.put(row);
   }else{
    const row=await query(store.get(id));
    const text='P03 C 离线夹具在同一尝试返回的描述。';
    if(operation==='seed')row.value.trace.parts.returnedDescription={attemptId:row.value.attemptId,status:'available',
     disclosed:{view:text,copy:text,'save-with-asset':text}};
    else if(operation==='mismatch')row.value.trace.parts.returnedDescription.disclosed.view='P03 C 当前投影视图已经变化。';
    else if(operation==='restore')row.value.trace.parts.returnedDescription.disclosed.view=text;
    else throw Error('未知隔离夹具操作');
    store.put(row);
   }
   await done;
  }finally{db.close();}
 },{outputId,operation});
}

async function savedAssetDisclosure(lab,r){
 const {page,context}=lab;
 await verify('C-11-archived-asset-view-revalidates-current-segments-on-reopen',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const item=(await newFixture(page,r)).image;
  try{
   await changeSavedTraceFixture(page,item.outputId,'seed');
   const selected=await chooseOutput(page,r,item);
   await choices(selected.group,{saveAsset:true});
   const planned=await preview(page,r);assert.equal(planned.reply.data.canConfirm,true);
   const saved=await submit(page,r);assert.equal(saved.reply.ok,true,saved.reply.error);
   await receiptRegion(r).getByRole('heading',{name:new RegExp(saved.reply.data.receiptId)}).waitFor();
  }finally{await r.close();}
  const stored=categoryMaterials(await snapshot(page)).find(row=>row.outputId===item.outputId);
  assert.ok(stored?.assetId);
  const expected=['submittedPrompt','returnedDescription'].map(key=>[key,stored.trace[key]]);
  assert.ok(expected.every(pair=>pair[1]));
  await label(page.getByRole('navigation',{name:'主导航'}),'我的资产').click();
  const main=page.getByRole('main').filter({has:page.getByRole('heading',{name:'我的资产',exact:true})});
  const exactTile=main.locator('[data-asset-id='+JSON.stringify(stored.assetId)+']');
  await exactTile.getByRole('button').first().click();
  const trace=main.locator('details').filter({hasText:'提示词查看'});
  const summary=trace.getByText('提示词查看',{exact:true});
  const labels={submittedPrompt:'实际发送的模型提示词',returnedDescription:'模型返回的分类描述'};
  const segment=key=>trace.locator('dt').filter({hasText:labels[key]}).locator('xpath=..').locator('.category-reverse-trace-text');
  const openView=async()=>{
   const slice=(await events(page)).length;
   await summary.click();
   return observed(page,'asset-trace',slice,req=>req.purpose==='view'&&req.assetId===stored.assetId);
  };
  const one=(reply,key)=>reply.data.trace.find(part=>part.key===key);
  try{
   const opened=await openView();assert.equal(opened.reply.ok,true,opened.reply.error);
   for(const [key,text] of expected){
    assert.equal(one(opened.reply,key).text,text);
    await until(async()=>await segment(key).textContent()===text,'归档段 '+key);
   }
   await changeSavedTraceFixture(page,item.outputId,'mismatch');
   const beforeMismatch=await snapshot(page);
   await summary.click();
   const unequal=await openView();
   assert.equal(one(unequal.reply,'submittedPrompt').text,expected[0][1]);
   assert.equal(one(unequal.reply,'returnedDescription').text,undefined);
   assert.equal(one(unequal.reply,'returnedDescription').status,'restricted');
   await until(async()=>await segment('returnedDescription').textContent()==='受限','未匹配的返回描述');
   assert.deepEqual(await snapshot(page),beforeMismatch);
   await changeSavedTraceFixture(page,item.outputId,'restore');
   await summary.click();await openView();
   await until(async()=>await segment('returnedDescription').textContent()===expected[1][1],'恢复真实的返回描述');
   await changeSavedTraceFixture(page,item.outputId,'revoke');
   const before=await snapshot(page),offset=(await events(page)).length;
   await summary.click();
   await arm(page,'asset-trace','hold');await summary.click();
   const reread=await held(page);
   for(const [key,text] of expected){
    assert.equal(one(reread.reply,key).text,undefined);
    assert.equal(one(reread.reply,key).status,'restricted');
    assert.notEqual(await segment(key).textContent(),text,'重新打开时不能短暂显示撤权缓存');
   }
   await release(page);
   for(const [key] of expected)await until(async()=>await segment(key).textContent()==='受限','撤权后 '+key);
   const sentinel='P03 C 已保存素材剪贴板哨兵';
   await page.evaluate(value=>navigator.clipboard.writeText(value),sentinel);
   await label(trace,'复制模型返回的分类描述').click();
   const denied=await observed(page,'asset-trace',offset,req=>req.purpose==='copy'&&req.assetId===stored.assetId);
   assert.equal(denied.request.segment,'returnedDescription');
   assert.equal(one(denied.reply,'returnedDescription').text,undefined);
   await trace.getByText('当前无权复制此段。',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),sentinel);
   assert.deepEqual(await snapshot(page),before);
   await noDispatch(page,offset);
   await verify('C-12-open-asset-detail-refreshes-and-removes-revoked-segments',async()=>{
    await changeSavedTraceFixture(page,item.outputId,'restoreGrant');
    await summary.click();await openView();
    for(const [key,text] of expected)await until(async()=>await segment(key).textContent()===text,'重新授权 '+key);
    assert.equal(await trace.evaluate(element=>element.open),true);
    await changeSavedTraceFixture(page,item.outputId,'revoke');
    const earlier=await snapshot(page),start=(await events(page)).length;
    const current=await observed(page,'asset-trace',start,req=>req.assetId===stored.assetId&&req.purpose==='view');
    assert.equal(current.reply.ok,true,current.reply.error);
    for(const [key] of expected){
     assert.equal(one(current.reply,key).text,undefined);assert.equal(one(current.reply,key).status,'restricted');
     await until(async()=>await segment(key).textContent()==='受限','保持展开后 '+key);
    }
    assert.equal(await trace.evaluate(element=>element.open),true);
    assert.deepEqual(await snapshot(page),earlier);
    await noDispatch(page,start);
    return {assetId:stored.assetId,current:current.request,viewStayedOpen:true,segmentsReplaced:expected.map(([key])=>key),
     storedOriginalUnchanged:true,durableWrites:0};
   });
   await verify('C-13-delayed-allowed-asset-view-cannot-overwrite-new-restriction',async()=>{
    await changeSavedTraceFixture(page,item.outputId,'restoreGrant');
    await summary.click();
    await trace.evaluate(el=>{if(el.open)throw Error('资产追溯未收起');});
    await arm(page,'asset-trace','hold');await summary.click();
    const older=await held(page);
    assert.equal(older.request.purpose,'view');assert.equal(older.request.assetId,stored.assetId);
    for(const [key,text] of expected)assert.equal(one(older.reply,key).text,text);
    try{
     await changeSavedTraceFixture(page,item.outputId,'revoke');
     const earlier=await snapshot(page),start=(await events(page)).length;
     const newer=await observed(page,'asset-trace',start,req=>req.assetId===stored.assetId&&req.purpose==='view');
     for(const [key] of expected){
      assert.equal(one(newer.reply,key).status,'restricted');assert.equal(one(newer.reply,key).text,undefined);
      await until(async()=>await segment(key).textContent()==='受限','最新已拒绝 '+key);
     }
     await release(page);
     await until(()=>label(trace,'复制模型返回的分类描述').isEnabled(),'迟到原回包已处理');
     for(const [key] of expected)assert.equal(await segment(key).textContent(),'受限');
     assert.equal(await trace.evaluate(element=>element.open),true);
     assert.deepEqual(await snapshot(page),earlier);await noDispatch(page,start);
     return {assetId:stored.assetId,olderAuthorized:older.request,newerRestricted:newer.request,
      shownAfterOlderReply:expected.map(([key])=>({segment:key,status:'restricted'})),durableWrites:0};
    }finally{await release(page);}
   });
   return {assetId:stored.assetId,source:identityOf(item),opened:opened.request,currentMismatchRedacted:true,
    expectedSegments:expected.map(([key])=>key),reactivatedGrantRead:reread.request,copy:denied.request,
    cachedResponseHidden:true,actualClipboardUnchanged:true,durableWrites:0};
  }finally{
   await label(main,'返回资产库').click();
   await label(main,'返回工作台').click();
   await main.waitFor({state:'hidden'});
  }
 });
}
async function stockRun(page,r){
 await verify('stock-action-surface-stays-read-only-without-provider',async()=>{
  await r.open();
  try{
   const before=await snapshot(page);
   const plan=await r.previewCategory('白模','仅图片');
   assert.equal(plan.reply.data.canDispatch,false);
   assert.equal(await label(r.p,'核对离线任务').count(),0);
   assert.equal(await actionRegion(r).count(),0);
   assert.deepEqual(await snapshot(page),before);
   return {preview:plan.reply.data,writes:0};
  }finally{await r.close();}
 });
}

try{
 const lab=await launch('p03-c'),{page}=lab;
 const source=await add(page,'P03 C 合成主样片','#385883',true);
 await page.reload();await instrument(page);
 const r=ui(page);
 if(stock)await stockRun(page,r);
 else{
  const first=await initialLegacy(page,r);
  await ok(page,'portraitLook.open',{schema:2});
  await page.reload();await instrument(page);
  await runWithoutWrites(page,r,source,first);
  await combinations(page,r);
  await sharedAndSelected(page,r);
  await clipboardCase(lab,r,first);
  await bodyClipboardCase(lab,r,first);
  await r.open();
  const another=await startOutputs(page,r);
  await r.close();
  await laterEdit(lab,r,first);
  await competition(lab,source,another);
  await draftRoundTrip(lab,r,first);
  await disownedApproval(lab,r,first);
  await savedAssetDisclosure(lab,r);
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
