import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofFile,lab,...flags]=process.argv.slice(2);
const proof=JSON.parse((await readFile(proofFile,'utf8')).replace(/^\uFEFF/u,''));
assert.match(resolve(lab),/^D:\\YingzuoStudio\\verification\\p03-c-independent/i);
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




const controls=()=>modal.getByRole('region',{name:'分类结果处置'});
const card=(name)=>controls().getByRole('group',{name,exact:true});
const review=()=>page.getByRole('dialog',{name:'确认所选处置',exact:true});
const undo=()=>page.getByRole('dialog',{name:'确认撤销所选处置',exact:true});
const receiptUI=()=>controls().getByRole('region',{name:'处置回执'});
const snapshot=async()=>fingerprint(await db('read'));
function caseEq(name,expected,actual){equal(name,expected,actual);}
const wait=async(fn,label)=>{
 for(let i=0;i<140;i++){if(await fn())return;await new Promise(r=>setTimeout(r,50));}
 throw Error('Did not settle: '+label);
};
const otherWrites=(a,b,tables)=>tables.filter(name=>fingerprint(a.tables[name])!==fingerprint(b.tables[name]));
const work=()=>button(page,'分类反推').waitFor();
const lesson=(category)=>modal.locator('[data-category="'+category+'"]');
const localEvents=(op)=>page.evaluate(op=>window.p03cCapture.log.filter(x=>x.request.op===op),op);
const lastEvent=async op=>(await localEvents(op)).at(-1);
function categoryAttempt(b,cat,track){return b.children.find(c=>c.categoryId===cat).attempts.find(a=>a.track===track);}
const savedMeta=(img)=>img?.categoryReverseMaterial;
async function instrument(){
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.p03cCapture={log:[],delay:'',drop:''};
  chrome.runtime.sendMessage=async (args,...rest)=>{
   const result=await original(args,...rest);
   if(args?.op==='categoryReverse.request'){
    const request=structuredClone(args.request);
    window.p03cCapture.log.push({request,result});
    if(window.p03cCapture.delay===request.op)await new Promise(resolve=>window.p03cCapture.deliver=resolve);
    if(window.p03cCapture.drop===request.op){window.p03cCapture.drop='';throw Error('已落库后丢回包的合成探针');}
   }
   return result;
  };
 });
}
async function enter(){
 await open();await button(modal,'使用当前样片').click();
}
async function startSample(){
 await modal.getByRole('checkbox',{name:'白模',exact:true}).check();
 await modal.getByRole('checkbox',{name:'妆容',exact:true}).check();
 await modal.getByRole('radio',{name:'仅图片',exact:true}).check();
 await button(modal,'高级选项').click();
 await modal.getByRole('combobox',{name:'妆容输出方式',exact:true}).selectOption('text');
 await preflight();
 await button(modal,'核对离线任务').click();
 const d=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await button(d,'确认运行离线任务').click();
 await lesson('white').locator('[data-status=succeeded]').waitFor();
 await lesson('makeup').locator('[data-status=succeeded]').waitFor();
 const log=await lastEvent('start');assert.equal(log.result.ok,true,log.result.error);
 return log.result.data;
}
async function chooseResult(key,track){
 await button(lesson(key),'查看'+(track==='image'?'图片':'文字')+'结果').click();
 const caption=(track==='image'?'白模 · 图片':'妆容 · 文字');
 await button(modal,'选择处置此结果').click();
 const row=card(caption);
 await row.getByRole('checkbox',{name:'资产保存',exact:true}).waitFor();
 return row;
}
const toggled=(row,name)=>row.getByRole('checkbox',{name,exact:true});
async function setChoice(image,text,settings){
 if(await toggled(image,'资产保存').isEnabled())await toggled(image,'资产保存').setChecked(settings.includes('save'));
 if(await toggled(text,'资产保存').isEnabled())await toggled(text,'资产保存').setChecked(settings.includes('save'));
 if(await toggled(image,'参考引用').isEnabled())await toggled(image,'参考引用').setChecked(settings.includes('ref'));
 if(settings.includes('ref'))await image.getByRole('combobox',{name:'参考目标',exact:true}).selectOption('white');
 if(await toggled(text,'专业配置采用').isEnabled())await toggled(text,'专业配置采用').setChecked(settings.includes('adopt'));
 if(settings.includes('adopt')){
  await text.getByRole('combobox',{name:'专业目标',exact:true}).selectOption('makeup_styling');
  await text.getByRole('checkbox',{name:/唇/}).first().check();
 }
}
async function comboCancel(image,text){
 const keys=[['save'],['ref'],['adopt'],['save','ref'],['save','adopt'],['ref','adopt'],['save','ref','adopt']];
 for(const k of keys){
  await setChoice(image,text,k);
  const before=await snapshot(),prior=(await localEvents('confirm-actions')).length;
  await button(controls(),'预览所选处置差异').click();
  await review().waitFor();
  const noneWritten=before===await snapshot();
  const canConfirm=await button(review(),'确认处置').isEnabled();
  await button(review(),'关闭').click();
  await review().waitFor({state:'hidden'});
  caseEq('取消组合 '+k.join(' + '),{before:true,after:true,actualConfirms:0,canConfirm:!k.includes('ref')||k.includes('save')},
   {before:noneWritten,after:before===await snapshot(),actualConfirms:(await localEvents('confirm-actions')).length-prior,canConfirm});
 }
}
async function confirmKnown(){
 await button(controls(),'预览所选处置差异').click();
 await review().waitFor();
 await button(review(),'确认处置').click();
 await receiptUI().waitFor();
 const log=await lastEvent('confirm-actions'); assert.equal(log.result.ok,true,log.result.error);
 return log;
}

async function staleReview(secondBefore,id){
 await button(controls(),'预览所选处置差异').click();
 await review().waitFor();
 assert.equal(await button(review(),'确认处置').isEnabled(),true);
 const peer=await context.newPage();await peer.goto(address+'?standalone=1');
 const field=peer.getByRole('textbox',{name:'创作提示词',exact:true}).first();
 await field.waitFor();await field.fill('隔离次窗手写原文，新版本保留。');
 await wait(async()=>(await state()).draft.prompt==='隔离次窗手写原文，新版本保留。','second workbench saved through normal UI');
 const winner=await db('read');
 await button(review(),'确认处置').click();
 await wait(async()=>Boolean(await lastEvent('confirm-actions')),'stale preview reply is captured from actual host');
 const fail=await lastEvent('confirm-actions'),op=fail.request.operationId;
 assert.equal(fail.result.ok,false,fail.result.error);
 const ref=await host({op:'query-operation',operationId:op,sourceAssetId:id});
 const stayed=await db('read');
 await wait(async()=>await button(controls(),'重新读取可用处置').isEnabled(),'the result is displayed by the action panel');
 const refresh=button(controls(),'重新读取可用处置');
 const counter=(await localEvents('discover-actions')).length;
 await refresh.click();
 await wait(async()=>(await localEvents('discover-actions')).length>=counter+2,'reported instruction fetched current target revisions');
 await wait(async()=>await refresh.isEnabled(),'changed discovery settled');
 const previewButton=button(controls(),'预览所选处置差异'),canClick=await previewButton.isEnabled();
 const status=await controls().getByText(/核对原处置|核对原操作|结果待核对/).count();
 let canConfirm=false,newReceipt=false,newText=false;
 if(canClick){
  await previewButton.click();await review().waitFor();
  canConfirm=await button(review(),'确认处置').isEnabled();
  if(canConfirm){
   await button(review(),'确认处置').click();
   await wait(async()=>(await localEvents('confirm-actions')).length===2,'fresh explicit confirmation returns');
   const newConfirm=await lastEvent('confirm-actions');
   newReceipt=newConfirm.result.ok&&newConfirm.request.operationId!==op;
   newText=(await state()).draft.prompt==='隔离次窗手写原文，新版本保留。';
  }
 }
 caseEq('双窗明确拒绝后可重新预览和确认',{ok:false,empty:true,unchanged:true,fresh:true,buttonAvailable:true,status:0,newReceipt:true,newText:true},
  {ok:fail.result.ok,empty:ref==null,unchanged:fingerprint(winner)===fingerprint(stayed),fresh:canClick,buttonAvailable:canConfirm,status,newReceipt,newText});
 report.staleReview={originalError:fail.result.error,errorCode:fail.result.errorCode,originalConfirm:op,actualReadback:ref??null,
  winner:stayed.prefs?.draft?.prompt??(await state()).draft.prompt,previousPrompt:secondBefore.draft.prompt??null};
 await peer.close();
}


async function rollbackOrDrop(id,flags){
 const before=await db('read');
 await button(controls(),'预览所选处置差异').click();await review().waitFor();
 assert.equal(await button(review(),'确认处置').isEnabled(),true);
 if(flags.includes('abort-only')){
  const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  await worker.evaluate(()=>{
   const original=IDBObjectStore.prototype.put;
   globalThis.p03cIDBAbort={done:false};
   IDBObjectStore.prototype.put=function(row,...args){
    const req=original.call(this,row,...args);
    if(this.name==='images'){
     IDBObjectStore.prototype.put=original;
     req.addEventListener('success',()=>{globalThis.p03cIDBAbort.done=true;this.transaction.abort();},{once:true});
    }
    return req;
   };
  });
  await button(review(),'确认处置').click();
  await wait(async()=>Boolean(await lastEvent('confirm-actions')),'error returns after genuine abort');
  const log=await lastEvent('confirm-actions');
  const auth=await host({op:'query-operation',operationId:log.request.operationId,sourceAssetId:id});
  const fields=await db('read');
  await wait(async()=>await button(controls(),'重新读取可用处置').isEnabled(),'workbench shows result');
  caseEq('实际图像写请求成功后中止，处置材料、草稿和原号整体回滚',
   {abort:true,ok:false,changes:[],prefsUnchanged:true,operationEmpty:true},
   {abort:await worker.evaluate(()=>globalThis.p03cIDBAbort.done),ok:log.result.ok,changes:otherWrites(before,fields,Object.keys(before.tables)),
   prefsUnchanged:fingerprint(before.prefs)===fingerprint(fields.prefs),operationEmpty:auth==null});
  report.abort={error:log.result.error,errorCode:log.result.errorCode??null,previewCanRun:await button(controls(),'预览所选处置差异').isEnabled()};
  return;
 }
 await page.evaluate(()=>window.p03cCapture.drop='confirm-actions');
 await button(review(),'确认处置').click();
 await wait(async()=>Boolean(await lastEvent('confirm-actions')),'the actual host finished and the browser lost the reply');
 const log=await lastEvent('confirm-actions');
 assert.equal(log.result.ok,true,log.result.error);
 const last=await db('read');
 await page.reload();await work();await instrument();await enter();
 const lookup=button(controls(),'核对原处置 '+log.request.operationId.slice(0,8));
 await lookup.waitFor();await lookup.click();
 await receiptUI().waitFor();
 const quote=(await lastEvent('query-operation')).result.data;
 caseEq('确认成功后客户端真正丢回包，刷新后按原号查回并保持全表',
  {id:log.result.data.receiptId,persist:true,confirms:0,originalMetadata:log.request.operationId},
  {id:quote.receiptId,persist:fingerprint(last)===await snapshot(),confirms:(await localEvents('confirm-actions')).length,originalMetadata:quote.operationId});
}
async function legacyChoice(){
 const before=await db('read');
 const image=await chooseResult('white','image'),text=await chooseResult('makeup','text');
 caseEq('旧草稿无原子桥时保持引用与采用停点',
  {imageSave:true,textSave:true,ref:false,adopt:false},
  {imageSave:await toggled(image,'资产保存').isEnabled(),textSave:await toggled(text,'资产保存').isEnabled(),
   ref:await toggled(image,'参考引用').isEnabled(),adopt:await toggled(text,'专业配置采用').isEnabled()});
 const saved=await confirmKnown();
 const after=await db('read'),rows=saved.result.data.rows;
 caseEq('旧草稿正常资产保存独立完成，不改原权威',
  {onlySave:true,unchanged:true,stable:[]},
  {onlySave:rows.length===2&&rows.every(row=>row.action==='saveAsset'),unchanged:fingerprint(before.prefs)===fingerprint(after.prefs),
   stable:otherWrites(before,after,['jobs','creations','cards','templates'])});
}
async function exportZip(){
 const {token,total}=await ok('backup.export',{scope:{type:'all'}});
 try{
  const chunks=[];
  for(let offset=0;offset<total;){
   const item=await ok('backup.downloadChunk',{token,offset});
   chunks.push(Buffer.from(item.data,'base64'));offset=item.nextOffset;
  }
  return Buffer.concat(chunks,total);
 }finally{await ok('backup.release',{token});}
}
async function uploadZip(bytes,policy){
 const {token}=await ok('backup.uploadBegin',{size:bytes.length});
 try{
  for(let offset=0;offset<bytes.length;offset+=32768)
   await ok('backup.uploadChunk',{token,offset,data:bytes.subarray(offset,offset+32768).toString('base64')});
  const inspect=await ok('backup.inspect',{token});
  const restored=await ok('backup.import',{token,policy,restorePreferences:false});
  return {inspect,restored};
 }finally{await ok('backup.release',{token});}
}
async function archives(){
 const zip=await exportZip();
 const {unzipSync,strFromU8}=createRequire(join(proof.source,'package.json'))('fflate'),entries=unzipSync(zip);
 const manifest=JSON.parse(strFromU8(entries['manifest.json']));
 const schema=manifest.schemaVersion??manifest.schema;
 assert.equal(schema,2);
 const materialRows=manifest.categoryMaterials?.materials??[];
 const before=await db('read');
 const keep=await uploadZip(zip,'keep'),copy=await uploadZip(zip,'copy');
 const after=await db('read');
 const materialKeys=row=>row.id.startsWith('category-reverse:material:');
 const known=before.tables.meta.filter(materialKeys);
 const persisted=after.tables.meta.filter(materialKeys);
 const copied=persisted.filter(row=>!known.some(prev=>prev.id===row.id));
 const originalIntact=known.every(row=>fingerprint(row)===fingerprint(persisted.find(latest=>latest.id===row.id)));
 const oldRights=after.tables.meta.filter(row=>row.id.startsWith('category-reverse:grant:'));
 const initialGrants=before.tables.meta.filter(row=>row.id.startsWith('category-reverse:grant:'));
 assert.equal(originalIntact,true,'keep preserves original materials');
 caseEq('真实分类 v2 归档 keep/copy 保持原记录，不补授发送权',
  {schema:2,copy:2,image:1,text:1,rightsUnchanged:true,jobUnchanged:true},
  {schema,copy:copied.length,image:copied.filter(row=>row.value.track==='image').length,text:copied.filter(row=>row.value.track==='text').length,
  rightsUnchanged:fingerprint(oldRights)===fingerprint(initialGrants),jobUnchanged:fingerprint(before.tables.jobs)===fingerprint(after.tables.jobs)});
 await writeFile(join(root,'classification-v2.zip'),zip);
 report.archives={sha256:sha(zip),archiveEntries:Object.keys(entries).length,sidecarRows:materialRows.length,keep,copy,
  copied:copied.map(row=>({id:row.id,assetId:row.value.assetId,sourceId:row.value.sourceId,outputId:row.value.outputId,track:row.value.track,archiveOrigin:row.value.archiveOrigin}))};
}


const grantPrefix='category-reverse:grant:';
async function findGrant(outputId){
 return (await db('read')).tables.meta.find(r=>r.id===grantPrefix+outputId);
}
async function writeTestGrant(row){
 await db('put',{rows:[{table:'meta',data:row}]});
}
async function clearClipboardSpy(){
 await page.evaluate(()=>{
  window.p03cClipboard=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.p03cClipboard.push(text)}});
 });
}
async function observedClipboard(){return await page.evaluate(()=>window.p03cClipboard.slice());}
async function copyFromResult(id,b){
 const attempt=categoryAttempt(b,'makeup','text');
 await button(lesson('makeup'),'查看文字结果').click();
 const shown=modal.locator('.category-reverse-shown');
 await shown.locator('pre').waitFor();
 const body=await shown.locator('pre').textContent();
 const copy=shown.getByRole('button',{name:/复制(分类|原|提取).*正文|复制正文/u});
 await copy.first().waitFor();
 await clearClipboardSpy();
 await copy.first().click();
 await wait(async()=>(await observedClipboard()).length===1,'successful controlled copy');
 const last=await lastEvent('body-read');
 const expectedKeys=['attemptId','callId','outputId','outputRevision','outputSetId','sourceId','sourceRevision','track'].sort();
 caseEq('已授权正文按所选版本重取，返回仅正文',
  {text:body,fields:expectedKeys,returned:['text'],choice:attempt.outputId,attempt:attempt.attemptId},
  {text:(await observedClipboard())[0],fields:Object.keys(last.request.identity).sort(),returned:Object.keys(last.result.data).sort(),
   choice:last.request.identity.outputId,attempt:last.request.identity.attemptId});
 const grant=await findGrant(attempt.outputId);
 assert.ok(grant.value.bodyRights);
 const substitute={...grant,value:{...grant.value,grantRevision:grant.value.grantRevision+1,
  bodyRights:{...grant.value.bodyRights,purposes:['view']}}};
 await writeTestGrant(substitute);
 const after=fingerprint(await db('read'));
 const since=(await localEvents('body-read')).length;
 await copy.first().click();
 await wait(async()=>(await localEvents('body-read')).length>since,'the mounted UI rechecks current rights');
 const blocked=await lastEvent('body-read');
 caseEq('查看仍获授权时，撤销正文复制后剪贴板保持且不返回载荷',
  {allows:false,textPayload:false,clip:1,persist:true,visiblePrefix:true},
  {allows:blocked.result.ok,textPayload:blocked.result.data!==undefined&&blocked.result.data!==null,
   clip:(await observedClipboard()).length,persist:after===await snapshot(),visiblePrefix:(await shown.locator('pre').textContent())===body});

 const trace=shown.getByText('提示词查看',{exact:true});
 const copyTrace=shown.getByRole('button',{name:'复制原反推方案指令'});
 const authority=await findGrant(attempt.outputId);
 const allTrace=authority.value.traceRights;
 assert.ok(allTrace.originalInstruction);
 await writeTestGrant({...authority,value:{...authority.value,grantRevision:authority.value.grantRevision+1,traceRights:{
  originalInstruction:['view','copy','save-with-asset'],submittedPrompt:['view'],returnedDescription:['view']
 }}});
 await trace.click();
 const first=shown.getByRole('button',{name:/复制.*(原|冻结).*指令/u}).first();
 await first.waitFor();
 const traceBefore=await snapshot();
 await first.click();
 await wait(async()=>(await observedClipboard()).length===2,'only the granted trace segment is copied');
 const events=(await localEvents('output-read')).filter(q=>q.request.purpose==='copy');
 const x=events.at(-1);
 const readable=x?.result.data?.trace?.filter(p=>typeof p.text==='string');
 caseEq('正文复制拒绝后仍能复制独立获准追溯一段',
  {segments:['originalInstruction'],copied:true,body:false,same:true},
  {segments:readable?.map(p=>p.key),copied:readable?.[0]?.text===(await observedClipboard())[1],body:typeof x?.result.data?.text==='string',same:traceBefore===await snapshot()});

 report.copyAudit={selectedOutput:attempt.outputId,sourceAssetId:id,bodySha256:sha(body),received:blocked.result.error};
}


async function confirmCombination(id,selection,image,text){
 const keys=selection.split('+');
 if(keys.includes('ref')&&!keys.includes('save')){
  await setChoice(image,text,['save']);await confirmKnown();
  await wait(async()=>await button(controls(),'重新读取可用处置').isEnabled(),'both rows refreshed after a prior distinct catalog save');
 }
 const before=await db('read'),start=await state();
 await setChoice(image,text,keys);
 const prior=(await localEvents('confirm-actions')).length;
 await button(controls(),'预览所选处置差异').click();await review().waitFor();
 const p=(await lastEvent('preview-actions')).result;
 assert.equal(p.ok,true,p.error);assert.equal(await button(review(),'确认处置').isEnabled(),true);
 const zero=fingerprint(before)===await snapshot();
 await button(review(),'确认处置').click();
 await wait(async()=>(await localEvents('confirm-actions')).length>prior,'the fresh combination persisted');
 const confirmed=await lastEvent('confirm-actions');
 assert.equal(confirmed.result.ok,true,confirmed.result.error);
 const done=await state(),later=await db('read');
 const material=(state)=>state.tables.meta.filter(row=>row.id.startsWith('category-reverse:material:')).length;
 const actions=new Set(confirmed.result.data.rows.filter(r=>r.status==='ready').map(row=>row.action));
 const expectKinds=keys.map(k=>({save:'saveAsset',ref:'referenceImage',adopt:'adoptParameters'})[k]).sort();
 caseEq('显式确认组合 '+selection,
  {zero:true,actions:expectKinds,materials:keys.includes('save')?2:0,hasReference:keys.includes('ref'),adopted:keys.includes('adopt'),
   sameBody:true,sendToggled:false,unrelated:[]},
  {zero,actions:[...actions].sort(),materials:material(later)-material(before),hasReference:!!done.draft.inputs?.whiteId,
   adopted:!!done.draft.inputs?.parameters?.find(b=>b.id==='makeup_styling'),sameBody:done.draft.prompt===start.draft.prompt,
   sendToggled:!!done.draft.inputs?.white,unrelated:otherWrites(before,later,['jobs','creations','cards','templates'])});
 report.activeCombo={selection,operationId:confirmed.request.operationId,previewId:p.data.previewId,source:id,receiptId:confirmed.result.data.receiptId};
}


async function groupUndo(id,firstBatch){
 const approved=await host({op:'preview',sourceAssetId:id,categories:['makeup'],globalMode:'text',overrides:{},includeOverallPrompt:false});
 const next=await host({op:'start',previewId:approved.previewId,previewDigest:approved.previewDigest,operationId:'p03c-second-makeup'});
 const batches=[firstBatch,next],rows=[],before=await db('read'),originalDraft=(await state()).draft;
 for(const b of batches){
  const child=b.children.find(c=>c.categoryId==='makeup'),a=child.attempts.at(-1);
  assert.equal(a.state,'succeeded');
  const o=await host({op:'output-read',sourceAssetId:id,outputId:a.outputId,outputRevision:1,purpose:'view'});
  const d=await host({op:'discover-actions',outputId:a.outputId,outputRevision:1});
  const dp=d.parameterTargets.find(t=>t.targetId==='makeup_styling'),key=dp.keys.find(k=>k.key==='lip_finish'&&!k.locked).key;
  const fallback={outputSetId:child.outputSetId,outputId:a.outputId,outputRevision:1,track:'text'};
  rows.push({...o.identity??fallback,selections:{saveAsset:false,referenceImage:false,adoptParameters:true},
   parameterTarget:{targetId:dp.targetId,targetRevision:dp.targetRevision,keys:[key]}});
 }
 const p=await host({op:'preview-actions',rows});
 assert.equal(p.canConfirm,true);
 const group=p.rows[0].mutationGroupId;
 const rc=await host({op:'confirm-actions',previewId:p.previewId,previewDigest:p.previewDigest,operationId:'p03c-joint-contributions'});
 const marked=await state(),after=await snapshot();
 caseEq('同键同值的两条来源只改变同一实际字段',
  {distinct:true,sameGroup:true,contributions:[2,2],owner:1,noArchives:true},
  {distinct:rows[0].outputId!==rows[1].outputId,sameGroup:p.rows.every(row=>row.mutationGroupId===group),
   contributions:p.rows.map(row=>row.contributingActionIds?.length),owner:marked.draft.inputs?.parameters?.filter(b=>b.id==='makeup_styling').length??0,
   noArchives:(await db('read')).tables.meta.filter(row=>row.id.startsWith('category-reverse:material:')).length===before.tables.meta.filter(row=>row.id.startsWith('category-reverse:material:')).length});
 const actionIds=rc.rows.map(x=>x.actionId);
 const partial=await host({op:'preview-undo-actions',receiptId:rc.receiptId,actionIds:actionIds.slice(0,1)});
 caseEq('只撤共享写入组一条贡献时无预检许可且零写',
   {canConfirm:false,same:true},{canConfirm:partial.canConfirm,same:after===await snapshot()});
 const full=await host({op:'preview-undo-actions',receiptId:rc.receiptId,actionIds});
 assert.equal(full.canConfirm,true);
 const done=await host({op:'undo-actions',receiptId:rc.receiptId,previewId:full.previewId,previewDigest:full.previewDigest,operationId:'p03c-joint-undo'});
 const end=await state();
 const again=await host({op:'preview-undo-actions',receiptId:rc.receiptId,actionIds});
 caseEq('全部贡献显式撤销后原确认不可重复撤销',
  {done:'undo',owner:false,history:2,repeat:false},
  {done:done.kind,owner:!!end.draft.inputs?.parameters?.find(b=>b.id==='makeup_styling'),
   history:(await host({op:'list',sourceAssetId:id})).length,repeat:again.canConfirm});
 if(flags.includes('assert-draft-shape'))caseEq('撤销共享组后旧输入与缺省字段完整一致',true,fingerprint(end.draft)===fingerprint(originalDraft));
 report.group={actions:rc.rows,confirm:rc.receiptId,undo:done.receiptId};
}


async function eightIdentity(id){
 await button(controls(),'预览所选处置差异').click();await review().waitFor();
 const valid=(await lastEvent('preview-actions')).request;
 await button(review(),'关闭').click();
 const required=['outputId','outputSetId','sourceId','outputRevision','sourceRevision','track','callId','attemptId'];
 const text=valid.rows.find(row=>row.track==='text');
 assert.ok(text&&required.every(key=>text[key]!==undefined));
 const allowed=await host({op:'preview-actions',rows:[text]});
 assert.equal(allowed.canConfirm,true);
 const before=await snapshot();
 const afterNegatives=[];
 for(const key of required){
  const value=key==='track'?'image':key==='outputRevision'?text[key]+1:'not-the-selected-synthetic-'+key;
  const request={op:'preview-actions',rows:[{...text,[key]:value}]};
  const r=await call(request);
  afterNegatives.push({key,rejected:r.ok===false||r.data?.canConfirm===false&&!r.data?.previewId});
 }
 caseEq('处置身份八坐标逐一不匹配时拒绝且全表保持',
  {coords:required.map(key=>({key,rejected:true})),equal:true},
  {coords:afterNegatives,equal:before===await snapshot()});
 report.identity={keys:required,source:id,exactOutput:text.outputId,valid:true};
}


async function mixedV3(){
 const original=await readFile(join(proof.source,'collaboration/verification/p11-l2/review/evidence-7d69266/repro-mixed/valid-v3.zip'));
 const tools=createRequire(join(proof.source,'package.json'))('fflate');
 const signed=JSON.parse(tools.strFromU8(tools.unzipSync(original)['manifest.json']));
 assert.equal(signed.schema,3);
 const originalImport=await uploadZip(original,'keep');
 const before=await db('read');
 const zip=await exportZip(),entries=tools.unzipSync(zip),manifest=JSON.parse(tools.strFromU8(entries['manifest.json']));
 const items=manifest.categoryMaterials?.materials??[];
 assert.equal(manifest.schema,3);
 assert.equal(items.length,2);
 const keep=await uploadZip(zip,'keep'),copy=await uploadZip(zip,'copy'),after=await db('read');
 const knownMeta=before.tables.meta.filter(row=>row.id.startsWith('category-reverse:grant:'));
 const assets=after.tables.meta.filter(row=>row.id.startsWith('category-reverse:material:'));
 const previousMat=before.tables.meta.filter(row=>row.id.startsWith('category-reverse:material:'));
 const present=previousMat.every(r=>fingerprint(assets.find(q=>q.id===r.id))===fingerprint(r));
 const sourcesDistinct=assets.filter(r=>!previousMat.some(p=>p.id===r.id)).every(r=>!previousMat.some(p=>p.value.sourceId===r.value.sourceId));
 const originalCreations=before.tables.creations;
 const originalJobs=before.tables.jobs;
 caseEq('P11 正式片与分类图文同存形成真实 v3，保留原关系及授权边界',
  {schema:3,materials:2,copied:2,originalMaterials:true,uniqueSources:true,grantCount:knownMeta.length,jobPreserved:true,creationPreserved:true,formalCount:true},
  {schema:manifest.schema,materials:items.length,copied:assets.length-previousMat.length,originalMaterials:present,uniqueSources:sourcesDistinct,
   grantCount:after.tables.meta.filter(row=>row.id.startsWith('category-reverse:grant:')).length,
   jobPreserved:originalJobs.length>0&&originalJobs.every(row=>fingerprint(after.tables.jobs.find(x=>x.id===row.id))===fingerprint(row)),
   creationPreserved:originalCreations.length>0&&originalCreations.every(row=>fingerprint(after.tables.creations.find(x=>x.id===row.id))===fingerprint(row)),
   formalCount:!!manifest.seriesFinal&&after.tables.creations.length>originalCreations.length});
 report.mixedArchive={schema:manifest.schema,oldSha256:sha(original),combinedSha256:sha(zip),oldCreatives:originalCreations.length,
  newCreatives:after.tables.creations.length,oldJobs:originalJobs.length,newJobs:after.tables.jobs.length,archiveCount:archiveSize(entries),
  originalImport,keep,copy};
 await writeFile(join(root,'mixed-classification-v3.zip'),zip);
}
function archiveSize(archive){return Object.keys(archive).length;}


async function raceActions(id){
 await button(controls(),'预览所选处置差异').click();await review().waitFor();
 const first=(await lastEvent('preview-actions')).result.data,req=(await lastEvent('preview-actions')).request;
 const peer=await context.newPage();await peer.goto(address+'?standalone=1');
 await button(peer,'分类反推').waitFor();
 const p2=await host({op:'preview-actions',rows:req.rows},peer);
 assert.equal(first.canConfirm,true);assert.equal(p2.canConfirm,true);
 const records=[
  {op:'confirm-actions',previewId:first.previewId,previewDigest:first.previewDigest,operationId:'p03c-window-a-own-confirmation'},
  {op:'confirm-actions',previewId:p2.previewId,previewDigest:p2.previewDigest,operationId:'p03c-window-b-own-confirmation'}
 ];
 const results=await Promise.all([call(records[0],page),call(records[1],peer)]);
 const winner=results.findIndex(r=>r.ok),loser=1-winner;
 assert.ok(winner>=0);
 const received=results[winner].data,known=await host({op:'query-operation',operationId:records[winner].operationId,sourceAssetId:id});
 const prior=await snapshot();
 const returnWinner=await call(records[winner],winner===0?page:peer);
 const unknown=await host({op:'query-operation',operationId:records[loser].operationId,sourceAssetId:id});
 const ledger=await db('read');
 const rows=ledger.tables.meta.filter(row=>row.id.startsWith('category-reverse:material:'));
 caseEq('两个真实窗口各持自己的预览并发确认，只有一个原处置落库',
  {success:1,receipts:true,loserEmpty:true,unchanged:true,assets:2,lookWrites:true},
  {success:results.filter(r=>r.ok).length,receipts:returnWinner.ok&&returnWinner.data.receiptId===received.receiptId&&known.receiptId===received.receiptId,
   loserEmpty:unknown==null,unchanged:prior===await snapshot(),assets:rows.length,
   lookWrites:!!(await state()).draft.inputs?.parameters?.find(p=>p.id==='makeup_styling')});
 report.race={winner:received.operationId,loser:records[loser].operationId,errorCode:results[loser].errorCode??null};
 await peer.close();
}


async function savedTrace(id,b){
 const a=categoryAttempt(b,'white','image');
 const granted=await findGrant(a.outputId);
 assert.ok(granted.value.traceRights.originalInstruction);
 const saved=(await state()).assets.find(asset=>savedMeta(asset));
 assert.ok(saved);
 await button(modal,'关闭').click();await modal.waitFor({state:'hidden'});
 const menu=page.getByRole('navigation',{name:'主导航'});
 await button(menu,'我的资产').click();
 const library=page.getByRole('main').filter({has:page.getByRole('heading',{name:'我的资产',exact:true})});
 await library.locator('.asset-tile').filter({hasText:saved.name}).first().getByRole('button').first().click();
 const title=library.getByText('提示词查看',{exact:true});
 await title.click();
 const clip=library.getByRole('button',{name:'复制原始反推指令',exact:true});
 await clip.waitFor();
 await clearClipboardSpy();
 await clip.click();
 await wait(async()=>(await observedClipboard()).length===1,'actual asset details copies original required segment');
 const event=await lastEvent('asset-trace');
 const authorized=event.result.data.trace.filter(p=>typeof p.text==='string');
 caseEq('已保存资产的实际复制只交付所点中的获准追溯段',
  {segment:'originalInstruction',parts:['originalInstruction'],value:true,scope:saved.id},
  {segment:event.request.segment,parts:authorized.map(p=>p.key),value:authorized[0]?.text===(await observedClipboard())[0],scope:event.request.assetId});

 if(flags.includes('assert-race-trace')){
  await title.click();
  await wait(async()=>await title.evaluate(summary=>!summary.closest('details').open),'asset disclosure is closed before arming held legacy response');
  await page.evaluate(()=>{
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);let hold=true;
   chrome.runtime.sendMessage=async(req,...args)=>{
    const r=await send(req,...args);
    if(hold&&req.op==='categoryReverse.request'&&req.request.op==='asset-trace'&&req.request.purpose==='view'){
     hold=false;
     await new Promise(res=>{window.resumeEarlierGrantedView=res;});
     window.earlierGrantedViewReleased=true;
    }
    return r;
   };
  });
  await title.click();
  await wait(async()=>await title.evaluate(summary=>summary.closest('details').open),'asset disclosure reopened for an explicit initial read');
  await page.waitForFunction(()=>typeof window.resumeEarlierGrantedView==='function');
 }

 const after={...granted,value:{...granted.value,grantRevision:granted.value.grantRevision+1,
  traceRights:{...granted.value.traceRights,originalInstruction:['save-with-asset']}}};
 await writeTestGrant(after);
 const prior=await snapshot();
 if(flags.includes('assert-live-trace')){
  const row=library.locator('.category-reverse-trace > div').filter({has:page.getByText('原始反推指令',{exact:true})});
  await wait(async()=>await row.getByText('受限',{exact:true}).count()===1,'expanded details follows current authorization without collapse');
  const savedRead=await lastEvent('asset-trace');
  assert.equal(savedRead.request.assetId,saved.id);
  const part=savedRead.result.data.trace.find(p=>p.key==='originalInstruction');
  caseEq('资产追溯展开期间授权改变，无需重开即清除原段',
   {sameAsset:true,restricted:true,otherVisible:true,clip:1,stable:true},
   {sameAsset:savedRead.request.assetId===saved.id,restricted:part.status==='restricted'&&typeof part.text!=='string',
    otherVisible:savedRead.result.data.trace.some(p=>p.key!=='originalInstruction'&&p.status==='available'),
    clip:(await observedClipboard()).length,stable:prior===await snapshot()});

  if(flags.includes('assert-race-trace')){
   await page.evaluate(()=>window.resumeEarlierGrantedView());
   await page.waitForFunction(()=>window.earlierGrantedViewReleased===true);
   await new Promise(resolve=>setTimeout(resolve,150));
   caseEq('较早获准回包晚于当前撤权回包时保持受限',
    {restricted:true,clipboard:1,stable:true},
    {restricted:await row.getByText('受限',{exact:true}).count()===1,clipboard:(await observedClipboard()).length,stable:prior===await snapshot()});
  }

 }
 await title.click();await title.click();
 await wait(async()=>(await lastEvent('asset-trace'))?.request.purpose==='view','reopening invokes live asset trace');
 const latest=await lastEvent('asset-trace'),lookup=latest.result.data.trace.find(p=>p.key==='originalInstruction');
 await clip.click();
 await wait(async()=>(await lastEvent('asset-trace'))?.request.purpose==='copy','saved asset copy checks live grant again');
 const denied=(await lastEvent('asset-trace')).result.data.trace.filter(p=>p.text);
 caseEq('资产再开后重查当前单段用途，撤权不可复制且库和剪贴板保持',
  {view:'restricted',viewPayload:false,copies:1,denied:0,stable:true},
  {view:lookup.status,viewPayload:typeof lookup.text==='string',copies:(await observedClipboard()).length,denied:denied.length,stable:prior===await snapshot()});
 report.savedTrace={assetId:saved.id,outputId:a.outputId,sourceId:id,copiedDigest:sha((await observedClipboard())[0])};
}

async function main(){
 report.variant=proof.variant??'stock worker and UI';
 await page.goto(address+'?standalone=1');await work();await instrument();
 const id=await add('离线处置合成样片','#5f7188',true);
 if(!flags.includes('legacy-only'))await ok('portraitLook.open',{schema:2});
 await page.reload();await work();await instrument();await enter();
 if(!proof.variant){
  const pristine=await snapshot();
  await modal.getByRole('checkbox',{name:'白模',exact:true}).check();
  await preflight();await modal.getByText('当前不可派发',{exact:true}).waitFor();
  caseEq('原样独立面板无通道零写',{cap:false,stable:true},{cap:(await lastEvent('preview')).result.data.canDispatch,stable:pristine===await snapshot()});
  return;
 }
 const batch=await startSample();
 assert.deepEqual(batch.children.map(c=>c.categoryId).sort(),['makeup','white']);
 if(flags.includes('copy-only')){await copyFromResult(id,batch);return;}
 if(flags.includes('group-only')){await groupUndo(id,batch);return;}
 if(flags.includes('legacy-only')){await legacyChoice();return;}
 const start=await state(),before=await db('read');
 const image=await chooseResult('white','image'),text=await chooseResult('makeup','text');
 caseEq('图文目标分别由真实工作台提供',{whiteHasReference:true,whiteAdoptDisabled:true,textRefDisabled:true,textCanAdopt:true},
 {whiteHasReference:await toggled(image,'参考引用').isEnabled(),whiteAdoptDisabled:!await toggled(image,'专业配置采用').isEnabled(),
 textRefDisabled:!await toggled(text,'参考引用').isEnabled(),textCanAdopt:await toggled(text,'专业配置采用').isEnabled()});
 if(flags.includes('identity-only')){await setChoice(image,text,['save','ref','adopt']);await eightIdentity(id);return;}
 if(flags.includes('race-only')){await setChoice(image,text,['save','ref','adopt']);await raceActions(id);return;}
 if(flags.includes('stale-only')){await setChoice(image,text,['save','ref','adopt']);await staleReview(start,id);return;}
 if(flags.includes('abort-only')||flags.includes('drop-only')){await setChoice(image,text,['save','ref','adopt']);await rollbackOrDrop(id,flags);return;}
 if(flags.includes('saved-trace-only')){await setChoice(image,text,['save']);await confirmKnown();await savedTrace(id,batch);return;}
 if(flags.includes('v3-only')){await setChoice(image,text,['save']);await confirmKnown();await mixedV3();return;}
 if(flags.includes('archive-only')){await setChoice(image,text,['save']);await confirmKnown();await archives();return;}
 const selection=flags.find(s=>s.startsWith('combo='));
 if(selection){await confirmCombination(id,selection.slice(6),image,text);return;}
 await comboCancel(image,text);
 await setChoice(image,text,['save','ref','adopt']);
 const c=await confirmKnown();
 const req=c.request;
 const batchReceipt=c.result.data;
 const next=await state(),now=await db('read');
 const outputIds=[categoryAttempt(batch,'white','image').outputId,categoryAttempt(batch,'makeup','text').outputId].sort();
 report.discovered=await localEvents('discover-actions');
 report.confirm={request:req,result:batchReceipt,preview:(await lastEvent('preview-actions')).result.data};
 const white=next.draft.inputs?.whiteId;
 const imageAsset=next.assets.find(a=>a.id===white);
 const outputSets=now.tables.meta.filter(row=>String(row.id).startsWith('category-reverse:material:'));
 caseEq('正常原子组合只改变已选值',{ids:outputIds,white:true,sending:false,handwritten:start.draft.prompt??null,owner:true,disjointTables:[]},
 {ids:outputSets.map(row=>row.value.outputId).sort(),white:!!savedMeta(imageAsset),sending:!!next.draft.inputs?.white,
 handwritten:next.draft.prompt??null,owner:!!next.draft.inputs?.parameters?.find(b=>b.id==='makeup_styling'),
 disjointTables:otherWrites(before,now,['jobs','creations','cards','templates'])});
 const receiptRead=await host({op:'query-operation',operationId:req.operationId,sourceAssetId:id});
 caseEq('原号回读不重复落库',{receiptId:batchReceipt.receiptId,stable:true},{receiptId:receiptRead.receiptId,stable:fingerprint(now)===await snapshot()});
 for(const item of await receiptUI().getByRole('checkbox').all())await item.check();
 await button(controls(),'预览撤销所选处置').click();await undo().waitFor();
 const beforeUndo=await snapshot();
 await button(undo(),'关闭').click();await undo().waitFor({state:'hidden'});
 caseEq('取消撤销零写',true,beforeUndo===await snapshot());
 await button(controls(),'预览撤销所选处置').click();await undo().waitFor();
 await button(undo(),'确认撤销').click();
 await wait(async()=>Boolean(await lastEvent('undo-actions')),'undo reply');
 const ack=(await lastEvent('undo-actions')).result;
 assert.equal(ack.ok,true,ack.error);
 const ended=await state();
 caseEq('精确撤销复位草稿值且保留已冻结批次',
 {white:start.draft.inputs?.whiteId??null,prompt:start.draft.prompt??null,hasPack:false,attemptIds:batch.children.flatMap(q=>q.attempts.map(a=>a.attemptId))},
 {white:ended.draft.inputs?.whiteId??null,prompt:ended.draft.prompt??null,hasPack:!!ended.draft.inputs?.parameters?.find(b=>b.id==='makeup_styling'),
 attemptIds:(await host({op:'list',sourceAssetId:id})).find(b=>b.batchId===batch.batchId).children.flatMap(q=>q.attempts.map(a=>a.attemptId))});
 report.undo=ack.data;
}
try{
 await main();
 if(report.requests.length||report.pageErrors.length||Object.values(report.cases).some(row=>!row.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(root,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(root,'report.json'));}



















