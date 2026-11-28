import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';

const [proofPath,runRoot,output,mode='legacy']=process.argv.slice(2);
assert.ok(['legacy','ledger'].includes(mode));
assert.ok(proofPath&&runRoot&&output&&process.env.PLAYWRIGHT_CORE&&process.env.CHROMIUM_PATH);
assert.match(resolve(runRoot),/^D:\\/iu);
const proof=JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/u,''));
assert.match(proof.commit,/^[a-f0-9]{40}$/u);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
await mkdir(runRoot,{recursive:true});
const temporary=await mkdtemp(join(runRoot,'reference-boundary-'));
const extension=join(temporary,'extension');
await cp(proof.extension,extension,{recursive:true});
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const workerFile=manifest.background.service_worker;
assert.equal(digest(await readFile(join(extension,workerFile))),proof.worker);
assert.equal(digest(await readFile(join(extension,'ui.js'))),proof.ui);
manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
await writeFile(manifestPath,JSON.stringify(manifest));
const id=digest(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,hex=>'abcdefghijklmnop'[parseInt(hex,16)]);
const origin='chrome-extension://'+id+'/';
const context=await chromium.launchPersistentContext(join(temporary,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1440,height:980},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension],
});
const report={source:proof.commit,version:manifest.version,chromium:context.browser().version(),worker:proof.worker,
 ui:proof.ui,draftStore:mode,network:[],pageErrors:[],cases:{}};
context.on('request',request=>{if(/^https?:/.test(request.url()))report.network.push(new URL(request.url()).origin);});
context.on('page',page=>page.on('pageerror',error=>report.pageErrors.push(error.message)));
await context.route(/^https?:/,route=>route.abort());

const button=(surface,name)=>surface.getByRole('button',{name,exact:true});
const rpc=(page,op,args={})=>page.evaluate(data=>chrome.runtime.sendMessage(data),{portraitStudio:1,op,...args});
const okay=async(page,op,args)=>{const reply=await rpc(page,op,args);assert.equal(reply.ok,true,reply.error);return reply.data;};
const state=page=>okay(page,'state');
async function pageOpen(){
 const page=await context.newPage();page.setDefaultTimeout(10000);
 await page.goto(origin+'index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();
 return page;
}
const fixture=(page,index)=>page.evaluate(index=>{
 const canvas=document.createElement('canvas');canvas.width=24;canvas.height=16;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#212839';ctx.fillRect(0,0,24,16);
 ctx.fillStyle='#bef2c1';ctx.fillRect(index,2,2,8);return canvas.toDataURL('image/png');
},index);
const imageReadback=(page,id)=>page.evaluate(async id=>{
 const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 try{
  const get=(table,key)=>new Promise((resolve,reject)=>{const req=db.transaction(table).objectStore(table).get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const [asset,img]=await Promise.all([get('assets',id),get('images',id)]);
  const bytes=await img.blob.arrayBuffer();
  return {id:asset.id,name:asset.name,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')};
 }finally{db.close();}
},id);
async function gate(page,operation,before){
 await page.evaluate(({operation,before})=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  const monitor=window.referenceBoundary={held:false,settled:false,saves:[],draftReads:[],uploadId:null};
  let armed=true;
  const pause=()=>new Promise(resolve=>{monitor.held=true;monitor.release=resolve;});
  chrome.runtime.sendMessage=async(...args)=>{
   const message=args[0],isSave=message?.op==='draft.save';
   const target=armed&&message?.op===operation;
   if(target)armed=false;
   if(target&&before)await pause();
   const reply=await original(...args);
   if(message?.op==='state'&&reply?.ok)monitor.draftReads.push(reply.data.draft);
   if(message?.op==='asset.add'&&reply?.ok)monitor.uploadId=reply.data.id;
   if(isSave)monitor.saves.push({ok:reply?.ok,saved:reply?.data?.saved??null,error:reply?.error??null});
   if(target&&!before)await pause();
   if(target)monitor.settled=true;
   return reply;
  };
 },{operation,before});
}
const probe=page=>page.evaluate(()=>(({held,settled,saves,uploadId})=>({held,settled,saves,uploadId}))(window.referenceBoundary));
const release=page=>page.evaluate(()=>window.referenceBoundary.release());
const popup=(page,label)=>page.getByRole('dialog',{name:'添加'+label,exact:true});
async function patchDraft(page,patch){
 const {draft}=await state(page);
 const result=await okay(page,'draft.save',{...draft,...patch,expectedDraft:draft});
 assert.equal(result.saved,true);
 return result.draft;
}
const reduced=draft=>({sourceId:draft.sourceId??null,prompt:draft.prompt??'',whiteId:draft.inputs?.whiteId??null,
 sourceExtras:draft.inputs?.extraSourceIds??[],whiteExtras:draft.inputs?.extraWhiteIds??[],whiteEnabled:draft.inputs?.white===true});

async function changeSyntheticIdb(page,operation,args){
 return page.evaluate(async ({operation,args})=>{
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{
   if(operation==='missing-image'){
    await new Promise((resolve,reject)=>{const tx=db.transaction('images','readwrite');tx.objectStore('images').delete(args.id);
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    return;
   }
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(['assets','meta'],'readwrite');
    const assets=tx.objectStore('assets'),meta=tx.objectStore('meta');
    const original=assets.get(args.source);
    const image=assets.get(args.id);
    image.onsuccess=()=>{
     const key='category-reverse:material:fe-clip-output:1';
     const sourceRevision=original.result.createdAt;
     assets.put({...image.result,categoryReverseMaterial:{key,referenceOnly:false}});
     meta.put({id:key,value:{assetId:args.id,outputId:'fe-clip-output',outputRevision:1,outputSetId:'fe-clip-set',
      track:'image',categoryId:'white',sourceId:args.source,sourceRevision,grantRevision:1,digest:'a'.repeat(64),
      listed:true,revision:1,callId:'fe-clip-call',attemptId:'fe-clip-attempt'}});
     meta.put({id:'category-reverse:grant:fe-clip-output',value:{outputId:'fe-clip-output',outputRevision:1,sourceId:args.source,
      sourceRevision,grantRevision:1,scopes:['localPreview']}});
    };
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
   });
  }finally{db.close();}
 },{operation,args});
}
async function uploadThrough(page,channel,dialog,bytes,name){
 if(channel==='picker'||channel==='toolbar-upload'){
  const input=channel==='picker'?dialog.locator('input[type=file]'):page.locator('.source-toolbar:visible input[type=file]');
  await input.setInputFiles({name,mimeType:'image/png',buffer:bytes});
  return;
 }
 await page.evaluate(({channel,data,name})=>{
  const transfer=new DataTransfer();
  transfer.items.add(new File([new Uint8Array(data)],name,{type:'image/png'}));
  if(channel==='toolbar-paste'){
   window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
  }else{
   const surface=document.querySelector('.experience-references');
   if(!surface)throw Error('正式工作台参考区域未找到');
   surface.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
  }
 },{channel,data:[...bytes],name});
}

try{
 const peer=await pageOpen();
 assert.equal(manifest.version,proof.version);
 const worker=context.serviceWorkers().find(w=>w.url()===origin+workerFile)??await context.waitForEvent('serviceworker');
 assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().permissions.includes('nativeMessaging')),false);
 assert.deepEqual(await peer.evaluate(async paths=>Promise.all(paths.map(async path=>{
  const raw=await (await fetch(chrome.runtime.getURL(path),{cache:'no-store'})).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('');
 })),[workerFile,'ui.js']),[proof.worker,proof.ui]);
 if(mode==='ledger'){
  await okay(peer,'portraitLook.open',{schema:2});
  const authority=await peer.evaluate(async ()=>{
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   try{return await new Promise((resolve,reject)=>{const req=db.transaction('meta').objectStore('meta').get('portraitLook:workbench:v2');
    req.onsuccess=()=>resolve(!!req.result);req.onerror=()=>reject(req.error);});}
   finally{db.close();}
  });
  assert.equal(authority,true);
 }
 const add=async (number,name)=>(await okay(peer,'asset.add',{dataUrl:await fixture(peer,number),name,setDraft:false})).id;
 const sourceA=await add(1,'P11 合成主样片 A.png');
 const sourceB=await add(2,'P11 合成主样片 B.png');
 const existing=await add(3,'P11 合成已有白模.png');
 const cases=[
  {key:'normal-open',n:4,outcome:'bind'},
  {key:'closed-while-upload-reply-held',n:5,close:true,outcome:'preserve'},
  {key:'open-changed-source',n:6,patch:{sourceId:sourceB},outcome:'preserve'},
  {key:'open-same-source-new-prompt',n:7,patch:{prompt:'P11 同源另一稿（正文）',promptEdited:true},outcome:'preserve'},
  {key:'open-same-source-changed-slot',n:8,patch:{inputs:{source:true,white:true,whiteId:existing}},outcome:'preserve'},
  {key:'open-same-source-after-refocus',n:10,syncUi:true,patch:{prompt:'P11 同源且已同步的新正文',promptEdited:true},outcome:'preserve'},
  {key:'closed-while-draft-save-held',n:9,lateSave:true,close:true,outcome:'preserve'},
  {key:'open-draft-a-b-a',n:11,aba:true,outcome:'preserve'},
  {key:'selected-recycled-before-save',n:18,lateSave:true,recycle:true,outcome:'preserve'},
  {key:'selected-original-missing-before-save',n:19,lateSave:true,missingOriginal:true,outcome:'preserve'},
  ...['toolbar-upload','toolbar-paste','toolbar-drop'].flatMap((channel,i)=>[
   {key:channel+'-normal',n:12+i*2,channel,outcome:'append'},
   {key:channel+'-stale',n:13+i*2,channel,patch:{prompt:'P11 其他窗新正文 '+channel,promptEdited:true},outcome:'preserve'},
  ]),
 ];
 for(const entry of cases){
  const {key,n,patch,close,lateSave,aba,recycle,missingOriginal,channel='picker'}=entry;
  const initial=await patchDraft(peer,{sourceId:sourceA,prompt:'P11 原稿 '+n,inputs:{source:true,white:false}});
  const beforeVersion=(await state(peer)).referenceDraftVersion??null;
  const a=await pageOpen();
  const {cases}=report;
  try{
   await gate(a,lateSave?'draft.save':'asset.add',!!lateSave);
   const dialog=popup(a,'白模参考');
   if(channel==='picker'){await button(a,'添加白模参考').click();await dialog.waitFor();}
   const bytes=Buffer.from((await fixture(a,n)).split(',')[1],'base64');
   await uploadThrough(a,channel,dialog,bytes,'P11 合成上传 '+n+'.png');
   await a.waitForFunction(()=>window.referenceBoundary?.held);
   const toolbarUpload=a.locator('.source-toolbar:visible > button').filter({hasText:'上传样片'});
   if(channel!=='picker')assert.equal(await toolbarUpload.isDisabled(),true);
   const uploaded=(await probe(a)).uploadId;
   assert.ok(uploaded);
   if(close){
    await button(dialog,'关闭').click();
    await dialog.waitFor({state:'hidden'});
   }
   if(aba){
    await patchDraft(peer,{prompt:'P11 A→B→A 的中间草稿'});
    assert.deepEqual(await patchDraft(peer,initial),initial);
   }
   const expected=patch?await patchDraft(peer,patch):initial;
   if(patch){
    await a.waitForFunction(({sourceId,prompt,whiteId})=>window.referenceBoundary.draftReads.some(draft=>
     draft.sourceId===sourceId&&draft.prompt===prompt&&(draft.inputs?.whiteId??null)===whiteId),reduced(expected));
    if(entry.syncUi){
     // Headless tab activation does not always emit focus; exercise App's real focus refresh listener explicitly.
     await peer.bringToFront();await a.bringToFront();
     await a.evaluate(()=>window.dispatchEvent(new FocusEvent('focus')));
     await a.waitForFunction(text=>document.querySelector('textarea[aria-label="创作提示词"]')?.value===text,expected.prompt);
    }
    if(channel==='picker')assert.equal(await dialog.isVisible(),true);
   }
   if(recycle)await okay(peer,'asset.update',{ids:[uploaded],patch:{deletedAt:Date.now()}});
   if(missingOriginal)await changeSyntheticIdb(peer,'missing-image',{id:uploaded});
   const readBefore=await state(peer),confirmed=readBefore.draft;
   const contenderVersion=readBefore.referenceDraftVersion??null;
   if(aba&&beforeVersion!==null)assert.notEqual(contenderVersion,beforeVersion);

   await release(a);
   await a.waitForFunction(()=>window.referenceBoundary?.settled===true);
   await a.waitForFunction(()=>{
    const picker=document.querySelector('.reference-picker');return !picker||picker.getAttribute('aria-busy')==='false';
   });
   if(channel!=='picker'){
    await a.locator('.source-toolbar:visible > button:not(:disabled)').filter({hasText:'上传样片'}).waitFor();
   }
   const finalState=await state(peer),observed=finalState.draft,seen=await probe(a);
   const retainedAsset=finalState.assets.find(asset=>asset.id===uploaded);
   assert.equal(missingOriginal?retainedAsset?.id:uploaded,uploaded);
   const landed=missingOriginal?{id:uploaded,assetMetadataRemains:true,originalRemovedByFixture:true}:await imageReadback(peer,uploaded);
   assert.equal(landed.id,uploaded);
   if(!missingOriginal)assert.equal(landed.sha256,digest(bytes));
   if(recycle)assert.ok(retainedAsset.deletedAt);
   if(recycle||missingOriginal){
    assert.equal(seen.saves.length,1);
    assert.equal(seen.saves[0].ok,false);
    assert.match(seen.saves[0].error,/参考图已不可用/);
   }
   cases[key]={initial:reduced(initial),expected:reduced(expected),observed:reduced(observed),uploaded:landed,saves:seen.saves,
    pickerOpenAfter:await dialog.isVisible(),firstWindowRefocused:entry.syncUi===true,recycled:recycle?!!retainedAsset?.deletedAt:false,
    versions:{before:beforeVersion,contender:contenderVersion,final:finalState.referenceDraftVersion??null}};
   if(entry.outcome==='bind'){
    assert.equal(observed.inputs.whiteId,uploaded);assert.equal(observed.inputs.white,true);
    assert.equal(observed.sourceId,expected.sourceId);assert.equal(observed.prompt,expected.prompt);
    assert.equal(await dialog.isVisible(),false);
   }else if(entry.outcome==='append'){
    assert.equal(observed.sourceId,expected.sourceId);assert.equal(observed.prompt,expected.prompt);
    assert.deepEqual(observed.inputs.extraSourceIds,[uploaded]);
   }else{
    assert.deepEqual(observed,confirmed);
    if(contenderVersion!==null)assert.equal(finalState.referenceDraftVersion,contenderVersion);
   }
   cases[key].passed=true;
  }catch(error){cases[key]={...cases[key],passed:false,failure:error.stack};process.exitCode=1;}
  finally{await a.close();}
 }
 const normalSource=await pageOpen();
 try{
  await patchDraft(peer,{sourceId:undefined,prompt:'P11 样片多选正文',inputs:{source:false,white:false}});
  await normalSource.reload();
  await normalSource.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();
  await button(normalSource,'添加样片参考').click();
  const selector=popup(normalSource,'样片参考');await selector.waitFor();
  for(const name of ['P11 合成主样片 A.png','P11 合成主样片 B.png']){
   await selector.getByRole('checkbox',{name:'同时选用 '+name,exact:true}).click();
   await selector.getByRole('checkbox',{name:'同时选用 '+name,exact:true}).waitFor();
   await normalSource.waitForFunction(name=>Array.from(document.querySelectorAll('.reference-picker input[type=checkbox]'))
    .some(node=>node.getAttribute('aria-label')==='同时选用 '+name&&node.checked),name);
   assert.equal(await selector.isVisible(),true);
  }
  const selected=(await state(peer)).draft;
  assert.equal(selected.sourceId,sourceA);
  assert.deepEqual(selected.inputs.extraSourceIds,[sourceB]);
  await button(selector,'关闭').click();await selector.waitFor({state:'hidden'});
  assert.deepEqual((await state(peer)).draft,selected);
  report.cases['source-picker-sequential-selection']={passed:true,sourceId:sourceA,extraSourceIds:[sourceB]};
 }catch(error){report.cases['source-picker-sequential-selection']={passed:false,failure:error.stack};process.exitCode=1;}
 finally{await normalSource.close();}
 const category=await add(20,'P11 分类仅预览 PNG.png');
 const recycled=await add(21,'P11 已回收 PNG.png');
 await changeSyntheticIdb(peer,'category-preview',{id:category,source:sourceA});
 await okay(peer,'asset.update',{ids:[recycled],patch:{deletedAt:Date.now()}});
 const filter=await pageOpen();
 try{
  const thumbnail=await okay(peer,'asset.get',{id:category,thumbnail:true});
  assert.ok(thumbnail.url.startsWith('data:image/'));
  const previous=await state(peer);
  const slots=[];
  for(const label of ['样片参考','拆解参考','白模参考','线稿参考']){
   await button(filter,'添加'+label).click();
   const dialog=popup(filter,label);await dialog.waitFor();
   if(label!=='样片参考')await button(dialog,'本机资产').click();
   const search=dialog.getByRole('searchbox');
   for(const blocked of ['P11 分类仅预览 PNG.png','P11 已回收 PNG.png']){
    await search.fill(blocked);
    await dialog.getByText('暂无匹配图片',{exact:true}).waitFor();
    assert.equal(await button(dialog,'选作'+label+'：'+blocked).count(),0);
   }
   await search.fill('P11 合成已有白模.png');
   await button(dialog,'选作'+label+'：P11 合成已有白模.png').waitFor();
   await button(dialog,'关闭').click();await dialog.waitFor({state:'hidden'});
   slots.push(label);
  }
  const inputs={...previous.draft.inputs,white:true,whiteId:existing,extraWhiteIds:[category]};
  const attempt=await rpc(peer,'draft.save',{...previous.draft,inputs,expectedDraft:previous.draft});
  assert.equal(attempt.ok,false);
  assert.match(attempt.error,/分类素材须通过已授权的分类结果采用/);
  const after=await state(peer);
  assert.equal(after.referenceDraftVersion,previous.referenceDraftVersion);
  assert.deepEqual(after.draft,previous.draft);
  const classifiedImage=await imageReadback(peer,category);
  report.cases['ordinary-picker-classified-and-recycled']={passed:true,slots,classifiedPreviewReadable:true,
   classifiedId:category,recycledId:recycled,mixedDraftRejected:attempt.error,originalHash:classifiedImage.sha256};
 }catch(error){report.cases['ordinary-picker-classified-and-recycled']={passed:false,failure:error.stack};process.exitCode=1;}
 finally{await filter.close();}
 const final=await state(peer);
 assert.equal(final.jobs.length,0);assert.equal(final.creations.length,0);
 assert.deepEqual(report.network,[]);assert.deepEqual(report.pageErrors,[]);
}catch(error){report.failure=error.stack;process.exitCode=1;}
finally{
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 await context.close();
}
console.log(JSON.stringify({source:proof.commit,cases:Object.fromEntries(Object.entries(report.cases).map(([key,v])=>[key,v.passed])),failure:report.failure},null,2));
