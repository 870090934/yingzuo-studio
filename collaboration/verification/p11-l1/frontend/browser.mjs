import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';

const [proofPath,runRoot,outPath]=process.argv.slice(2);
assert.ok(proofPath&&runRoot&&outPath&&process.env.PLAYWRIGHT_CORE&&process.env.CHROMIUM_PATH);
assert.match(resolve(runRoot),/^D:\\/iu);
const proof=JSON.parse(await readFile(proofPath,'utf8'));
assert.equal(proof.commit,'7d69266d3ef91f69202c357e263e1cb260e668a2');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
await mkdir(runRoot,{recursive:true});
const temporary=await mkdtemp(join(runRoot,'chromium-'));
const extension=join(temporary,'extension');
await cp(proof.extension,extension,{recursive:true});
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const workerFile=manifest.background.service_worker;
assert.equal(sha(await readFile(join(extension,workerFile))),proof.worker);
assert.equal(sha(await readFile(join(extension,'ui.js'))),proof.ui);
manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
await writeFile(manifestPath,JSON.stringify(manifest));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,hex=>'abcdefghijklmnop'[parseInt(hex,16)]);
const origin='chrome-extension://'+id+'/';
const profile=await chromium.launchPersistentContext(join(temporary,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1440,height:980},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension],
});
const report={baseline:proof.commit,spec:'2238747f01465797f9586467369bffc606c18eee',version:manifest.version,
 chromium:profile.browser().version(),worker:proof.worker,ui:proof.ui,requests:[],pageErrors:[],cases:{}};
profile.on('request',request=>{if(/^https?:/.test(request.url()))report.requests.push(new URL(request.url()).origin);});
profile.on('page',page=>page.on('pageerror',error=>report.pageErrors.push(error.message)));
await profile.route(/^https?:/,route=>route.abort());

const button=(surface,name)=>surface.getByRole('button',{name,exact:true});
const rpc=(page,op,args={})=>page.evaluate(data=>chrome.runtime.sendMessage(data),{portraitStudio:1,op,...args});
const okay=async(page,op,args)=>{const result=await rpc(page,op,args);assert.equal(result.ok,true,result.error);return result.data;};
const state=page=>okay(page,'state');
const idb=(page,ids)=>page.evaluate(async keys=>{
 const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 try{
  const get=(table,key)=>new Promise((resolve,reject)=>{const req=db.transaction(table).objectStore(table).get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  return await Promise.all(keys.map(async id=>{
   const [asset,image]=await Promise.all([get('assets',id),get('images',id)]);
   const hash=image?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await image.blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''):null;
   return {id,metadata:asset??null,imageSha:hash};
  }));
 }finally{db.close();}
},ids);
const fixture=(page,index)=>page.evaluate(index=>{
 const canvas=document.createElement('canvas');canvas.width=18;canvas.height=18;
 const ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+index*29+','+(240-index*13)+','+(index*17)+')';ctx.fillRect(0,0,18,18);
 ctx.fillStyle='white';ctx.fillRect(index,2,2,7);return canvas.toDataURL('image/png');
},index);
const wait=async(fn,description)=>{for(let i=0;i<90;i++){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,75));}throw Error('Timed out: '+description);};
const tile=(page,id)=>page.locator('.assets-library:visible [data-asset-id="'+id+'"]');
async function open(page){await page.goto(origin+'index.html?standalone=1');await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();}
async function picker(page,label){
 const opener=button(page,'添加'+label);await opener.click();
 const panel=page.getByRole('region',{name:'添加'+label+'窗口',exact:true});await panel.waitFor();
 return {opener,panel,dialog:page.getByRole('dialog').filter({has:panel})};
}
async function gate(page,op,phase){
 await page.evaluate(({op,phase})=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  const audit=window.l1Gate={op,phase,waiting:false,released:false,result:null};
  let armed=true;
  const pause=()=>new Promise(resolve=>{audit.waiting=true;audit.resume=()=>{audit.released=true;resolve();};});
  chrome.runtime.sendMessage=async(...args)=>{
   if(!armed||args[0]?.op!==op)return original(...args);
   armed=false;
   if(phase==='before')await pause();
   const response=await original(...args);audit.result=response;
   if(phase==='after')await pause();
   return response;
  };
 },{op,phase});
}
const gateReady=page=>page.waitForFunction(()=>window.l1Gate?.waiting===true);
const release=page=>page.evaluate(()=>window.l1Gate.resume());

try{
 const a=await profile.newPage(),b=await profile.newPage();
 a.setDefaultTimeout(9000);b.setDefaultTimeout(9000);
 await open(a);await open(b);await a.bringToFront();
 const worker=profile.serviceWorkers().find(w=>w.url()===origin+workerFile)??await profile.waitForEvent('serviceworker');
 assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().permissions.includes('nativeMessaging')),false);
 assert.deepEqual(await a.evaluate(async paths=>Promise.all(paths.map(async path=>{
  const bytes=await (await fetch(chrome.runtime.getURL(path),{cache:'no-store'})).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 })),[workerFile,'ui.js']),[proof.worker,proof.ui]);
 const add=async(index,name)=>(await okay(a,'asset.add',{dataUrl:await fixture(a,index),name,setDraft:false})).id;
 const held=await add(1,'L1 同名图.png'),free=await add(2,'L1 同名图.png');
 const candidate=await add(3,'L1 白模候选.png'),extra=await add(4,'L1 拆解候选.png'),sketch=await add(5,'L1 线稿候选.png');
 assert.equal(new Set([held,free,candidate,extra,sketch]).size,5);
 await button(a,'我的资产').click();
 const search=a.getByRole('textbox',{name:'搜索资产',exact:true});
 await search.fill('L1 同名图');
 await tile(a,held).waitFor();await tile(a,free).waitFor();
 assert.equal(await a.locator('.assets-library:visible [data-asset-id]').count(),2);
 const opener=button(tile(a,held),'L1 同名图.png');await opener.click();
 await button(a,'编辑').click();
 await a.getByLabel('集合',{exact:true}).fill('L1 参考集合');
 await a.getByLabel('关键词',{exact:true}).fill('L1 标签甲，L1 标签乙');
 await button(a,'保存资料').click();
 await a.getByText('L1 标签甲',{exact:true}).waitFor();
 await button(a,'返回资产库').click();
 await opener.waitFor();
 assert.equal(await search.inputValue(),'L1 同名图');
 assert.equal(await opener.evaluate(node=>node===document.activeElement),true);
 await tile(a,held).getByRole('button',{name:'收藏',exact:true}).click();
 const organized=await wait(async()=>{
  const items=await idb(a,[held,free]);return items[0].metadata.favorite?items:false;
 },'asset metadata');
 assert.equal(organized[0].metadata.collection,'L1 参考集合');
 assert.deepEqual(organized[0].metadata.tags,['L1 标签甲','L1 标签乙']);
 assert.equal(organized[1].metadata.favorite,false);
 assert.equal(organized[1].metadata.collection,'');
 await search.fill('L1 标签乙');await tile(a,held).waitFor();assert.equal(await tile(a,free).count(),0);
 await search.fill('');await a.getByLabel('集合筛选').selectOption('L1 参考集合');
 await tile(a,held).waitFor();assert.equal(await tile(a,free).count(),0);
 await a.getByLabel('集合筛选').selectOption('all');
 await button(a,'收藏').first().click();
 await tile(a,held).waitFor();assert.equal(await tile(a,free).count(),0);
 report.cases.assets={exactIds:[held,free],tags:organized[0].metadata.tags,collection:organized[0].metadata.collection,
  idbHashes:organized.map(x=>x.imageSha),focusAndSearchRestored:true};

 await button(a,'工作台').click();
 let ui=await picker(a,'样片参考');
 await ui.panel.getByRole('searchbox').fill('L1 标签乙');
 assert.equal(await ui.panel.locator('.reference-library-item').count(),1);
 await ui.panel.getByRole('checkbox',{name:'同时选用 L1 同名图.png'}).check();
 await wait(async()=>(await state(a)).draft.sourceId===held,'exact source id');
 await button(ui.dialog,'关闭').click();await ui.panel.waitFor({state:'hidden'});
 assert.equal((await state(a)).draft.sourceId,held);

 ui=await picker(a,'白模参考');
 await button(ui.panel,'本机资产').click();
 for(const name of ['L1 白模候选.png','L1 拆解候选.png']){
  await ui.panel.getByRole('checkbox',{name:'同时选用 '+name,exact:true}).check();
 }
 const beforeClosing=(await state(a)).draft;
 await button(ui.dialog,'关闭').click();await ui.panel.waitFor({state:'hidden'});
 assert.deepEqual((await state(a)).draft,beforeClosing);
 ui=await picker(a,'白模参考');await button(ui.panel,'本机资产').click();
 for(const name of ['L1 白模候选.png','L1 拆解候选.png']){
  await ui.panel.getByRole('checkbox',{name:'同时选用 '+name,exact:true}).check();
 }
 await button(ui.panel,'添加选中的 2 张').click();await ui.panel.waitFor({state:'hidden'});
 let saved=await state(a);
 assert.deepEqual([saved.draft.inputs.whiteId,...saved.draft.inputs.extraWhiteIds],[candidate,extra]);
 assert.equal(saved.draft.inputs.white,true);
 for(const [label,key,file,asset] of [['拆解参考','decompose','L1 拆解候选.png',extra],['线稿参考','sketch','L1 线稿候选.png',sketch]]){
  ui=await picker(a,label);await button(ui.panel,'本机资产').click();
  await button(ui.panel,'选作'+label+'：'+file).click();
  await ui.panel.waitFor({state:'hidden'});
  saved=await state(a);
  assert.equal(saved.draft.inputs[key+'Id'],asset);assert.equal(saved.draft.inputs[key],true);
 }
 assert.equal(saved.draft.sourceId,held);
 report.cases.picker={ordinaryExactId:held,slots:{white:[candidate,extra],decompose:extra,sketch},closedStagedBatchKeptDraft:true};

 ui=await picker(a,'拆解参考');
 await gate(a,'asset.add','after');
 const beforeLate=(await state(a)).draft;
 const late=Buffer.from((await fixture(a,6)).split(',')[1],'base64');
 await ui.panel.locator('input[type=file]').setInputFiles({name:'L1 迟到上传.png',mimeType:'image/png',buffer:late});
 await gateReady(a);
 const lateId=await a.evaluate(()=>window.l1Gate.result.data.id);
 await button(ui.dialog,'关闭').click();await ui.panel.waitFor({state:'hidden'});
 await release(a);
 const landed=await idb(a,[lateId]);
 assert.equal(landed[0].metadata.name,'L1 迟到上传.png');assert.ok(landed[0].imageSha);
 assert.deepEqual((await state(a)).draft,beforeLate);
 report.cases.lateUpload={id:lateId,sha:landed[0].imageSha,unchangedDraft:true};

 ui=await picker(a,'线稿参考');await button(ui.panel,'本机资产').click();
 await gate(a,'draft.save','before');
 await button(ui.panel,'选作线稿参考：L1 白模候选.png').click();
 await gateReady(a);
 const remoteBefore=(await state(b)).draft;
 const winner=await okay(b,'draft.save',{...remoteBefore,expectedDraft:remoteBefore,prompt:'L1 第二窗口原始草稿',promptEdited:true});
 assert.equal(winner.saved,true);
 await release(a);
 const rejected=await wait(()=>a.evaluate(()=>window.l1Gate.result),'first-window CAS');
 assert.equal(rejected.ok,true);assert.equal(rejected.data.saved,false);
 assert.deepEqual((await state(b)).draft,winner.draft);
 await a.getByText(/其他网页的草稿已更新，本地参考选择已保留/).first().waitFor();
 await button(ui.dialog,'关闭').click();
 await button(a,'载入最新草稿').click();
 const resolved=await state(a);assert.deepEqual(resolved.draft,winner.draft);assert.equal(resolved.draft.inputs.sketchId,sketch);
 report.cases.conflict={secondWindowSaved:true,firstWindowSaved:false,loadedLatest:true,originalSketch:sketch};

 await button(a,'我的资产').click();
 await button(a,'全部资料').click();
 await search.fill('L1 同名图');
 for(const asset of [held,free])await tile(a,asset).getByRole('checkbox').check();
 await button(a,'移入回收站').click();
 await wait(async()=>{const result=await idb(a,[held,free]);return result.every(row=>row.metadata?.deletedAt);},'soft deletion');
 await button(a,'回收站').click();
 await search.fill('L1 同名图');
 for(const asset of [held,free])await tile(a,asset).getByRole('checkbox').check();
 await a.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.l1Purge=[];
  chrome.runtime.sendMessage=async(...args)=>{
   const result=await original(...args);
   if(args[0]?.op==='asset.purge')window.l1Purge.push({id:args[0].id,ok:result.ok});
   return result;
  };
 });
 const beforeCancel=await idb(a,[held,free]);
 a.once('dialog',dialog=>dialog.dismiss());
 await button(a,'永久删除').click();
 assert.deepEqual(await idb(a,[held,free]),beforeCancel);
 assert.deepEqual(await a.evaluate(()=>window.l1Purge),[]);
 a.once('dialog',dialog=>dialog.accept());
 await button(a,'永久删除').click();
 await a.getByText(/已永久删除 1 张，1 张保留/).first().waitFor();
 const requests=await a.evaluate(()=>window.l1Purge);
 assert.deepEqual(requests,[{id:held,ok:false},{id:free,ok:true}]);
 const after=await idb(a,[held,free]);
 assert.deepEqual(after[0],beforeCancel[0]);assert.deepEqual(after[1],{id:free,metadata:null,imageSha:null});
 assert.equal((await state(a)).draft.sourceId,held);
 await tile(a,held).getByRole('checkbox').check();
 await button(a,'恢复所选').click();
 await wait(async()=>{const [read]=await idb(a,[held]);return !!read.metadata&&!read.metadata.deletedAt;},'restore held');
 const [restored]=await idb(a,[held]);assert.equal(restored.imageSha,organized[0].imageSha);
 assert.equal(restored.metadata.favorite,true);assert.equal(restored.metadata.collection,'L1 参考集合');
 report.cases.mixedOrdinary={cancelNoWrites:true,removed:[free],kept:[held],requests,assetAndBlobReadback:true,restoredSameId:true};
 const final=await state(a);assert.equal(final.jobs.length,0);assert.equal(final.creations.length,0);
 assert.deepEqual(report.requests,[]);assert.deepEqual(report.pageErrors,[]);
 report.result='PASS';
}catch(error){report.result='FAIL';report.failure=error.stack;process.exitCode=1;}
finally{await writeFile(outPath,JSON.stringify(report,null,2)+'\n');await profile.close();}
console.log(JSON.stringify({result:report.result,cases:Object.keys(report.cases),failure:report.failure},null,2));
