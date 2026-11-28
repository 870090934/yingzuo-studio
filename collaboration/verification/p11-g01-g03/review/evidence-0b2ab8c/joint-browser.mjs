import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';

const [proofPath,output,...flags]=process.argv.slice(2);
const proof=JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/u,''));
assert.match(proof.commit,/^[0-9a-f]{40}$/);
assert.match(resolve(output),/^D:\\YingzuoStudio\\verification\\p11-g01-g03-independent/i);
await mkdir(output,{recursive:true});
const folder=await mkdtemp(join(output,'chrome-'));
const extension=join(folder,'extension');
await cp(proof.extension,extension,{recursive:true});
const hash=data=>createHash('sha256').update(data).digest('hex');
const manifestFile=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
const worker=hash(await readFile(join(extension,manifest.background.service_worker)));
const ui=hash(await readFile(join(extension,'ui.js')));
assert.equal(worker,proof.worker);assert.equal(ui,proof.ui);
const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,value=>'abcdefghijklmnop'[parseInt(value,16)]);
manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
manifest.host_permissions=[];manifest.content_scripts=[];
await writeFile(manifestFile,JSON.stringify(manifest));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context=await chromium.launchPersistentContext(join(folder,'profile'),{headless:true,offline:true,executablePath:process.env.CHROMIUM_PATH,
 viewport:{width:1300,height:900},args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND',
 '--disable-extensions-except='+extension,'--load-extension='+extension]});
const report={commit:proof.commit,worker,ui,chrome:context.browser().version(),external:[],pageErrors:[],cases:{}};
await context.route(/^https?:/u,route=>{report.external.push(new URL(route.request().url()).origin);return route.abort();});
context.on('page',p=>p.on('pageerror',error=>report.pageErrors.push(error.message)));
const page=await context.newPage();page.setDefaultTimeout(10000);
const rpc=(op,p={})=>page.evaluate(message=>chrome.runtime.sendMessage(message),{portraitStudio:1,op,...p});
async function ok(op,p){const reply=await rpc(op,p);assert.equal(reply.ok,true,op+' '+reply.error);return reply.data;}
const target=(op,p)=>ok('draft.target',{request:{op,...p}});
const agent=(session,request)=>ok('agent.read',{sessionId:session.sessionId,request});
const run=(name,expected,actual)=>{report.cases[name]={pass:JSON.stringify(expected)===JSON.stringify(actual),expected,actual};};
const access=(data,keys)=>Object.fromEntries(keys.map(key=>[key,data[key]??null]));
async function database(action,params={}){
 return page.evaluate(async({action,params})=>{
  const request=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const db=await request(indexedDB.open('portrait-studio-v1'));
  try{
   const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   if(action==='snapshot'){
    const names=[...db.objectStoreNames],tx=db.transaction(names);
    const rows=await Promise.all(names.map(name=>request(tx.objectStore(name).getAll())));
    for(const image of rows[names.indexOf('images')]){
     for(const key of ['blob','thumb'])image[key]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await image[key].arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
    }
    return {tables:Object.fromEntries(names.map((name,i)=>[name,rows[i]])),storage:await chrome.storage.local.get(null)};
   }
   const tx=db.transaction(['assets','images','meta','jobs'],'readwrite');
   const end=done(tx),put=(table,value)=>tx.objectStore(table).put(value);
   if(action==='removeMeta'){
    tx.objectStore('meta').delete(params.id);await end;return;
   }
   if(action==='grant'){
    const key='category-reverse:grant:'+params.id;
    const row=await request(tx.objectStore('meta').get(key));
    put('meta',{...row,value:{...row.value,revoked:params.revoked}});await end;return;
   }
   const c=document.createElement('canvas');c.width=6;c.height=4;
   const g=c.getContext('2d');g.fillStyle='#63b0af';g.fillRect(0,0,6,4);
   const PNG=Uint8Array.from(atob(c.toDataURL().split(',')[1]),byte=>byte.charCodeAt(0));
   const blob=new Blob([PNG],{type:'image/png'});
   const add=(id,name,createdAt,patch={})=>{
    put('assets',{id,name,createdAt,kind:'source',mime:blob.type,size:blob.size,width:6,height:4,favorite:false,tags:[],collection:'',...patch});
    put('images',{id,blob,thumb:blob});
   };
   for(let i=0;i<50;i++)add('aux-'+String(i).padStart(2,'0'),'无关分页合成对照 '+i,20+i);
   for(let i=0;i<24;i++)add('valid-'+String(i).padStart(2,'0'),'独审 G01分页 '+i,100+i);
   add('class-source','分类合成原图',300);
   add('draft-source','P06 合成主图',301);
   add('other-source','P06 非引用对照',302);
   const classified=(id,name,revoked,referenceOnly,scopes)=>{
    const outputId='output-'+id,key='category-reverse:material:'+outputId+':1';
    add(id,name,400,{kind:'result',categoryReverseMaterial:{key,referenceOnly}});
    put('meta',{id:key,value:{assetId:id,outputId,outputRevision:1,outputSetId:'set-'+id,track:'image',categoryId:'white',
     sourceId:'class-source',sourceRevision:300,grantRevision:1,digest:'a'.repeat(64),listed:!referenceOnly,revision:1,callId:'call-'+id,attemptId:'attempt-'+id}});
    put('meta',{id:'category-reverse:grant:'+outputId,value:{outputId,outputRevision:1,sourceId:'class-source',sourceRevision:300,grantRevision:1,scopes,revoked}});
   };
   const copyIds=['copy-main','copy-extra-source','copy-white','copy-white-extra','copy-decompose','copy-decompose-extra','copy-sketch','copy-bound-result','copy-name-only','copy-replacement'];
   for(const [i,id] of copyIds.entries())add(id,'P06 隔离金样 '+id,600+i);
   put('jobs',{id:'copy-completed-job',groupId:'copy-job-group',kind:'white',status:'done',stage:'done',index:0,createdAt:100,updatedAt:101,
    resultIds:['copy-bound-result'],nativeId:'original-copy-prep',snapshot:{mode:'prompt',batch:'variants',count:1,prompt:'仅文字',
       ratio:'1:1',variables:{},preserve:[]}});
   classified('denied-revoked','G01分页 撤销测试类',true,false,['localPreview']);
   classified('denied-ref','G01分页 引用测试类',false,true,['currentReference']);
   classified('valid-class','G01预览 对照类',false,false,['localPreview']);
   classified('hidden-ref-preview','G01引用专用 预览另权',false,true,['localPreview','currentReference']);
   await end;
  }finally{db.close();}
 },{action,params});
}

try{
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();
 await database('seed');await page.reload();
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();
 const start=await database('snapshot');
 const session=await ok('agent.open',{catalogue:true});
 assert.ok(session.sessionId);
 const search=(query,page=0)=>agent(session,{tool:'search_assets',query,page});
 const q0=await search('G01分页'),q1=await search('G01分页',1);
 assert.equal(q0.ok,true);assert.equal(q1.ok,true);
 run('G01 catalogue filters before pagination',
  {count:24,onlyOrdinary:true,nextPage:null,second:[]},
  {count:q0.data.items.length,onlyOrdinary:q0.data.items.every(a=>a.id.startsWith('valid-')),nextPage:q0.data.nextPage,second:q1.data.items.map(a=>a.id)});
 for(const query of ['撤销测试类','引用测试类','G01引用专用']){
  const found=await search(query);assert.equal(found.ok,true);
  run('G01 no named hit '+query,{items:[],nextPage:null},{items:found.data.items.map(a=>a.id),nextPage:found.data.nextPage});
 }
 const allowed=await search('G01预览 对照类');
 run('G01 positive classified preview discovery',['valid-class'],allowed.data?.items.map(a=>a.id));
 const ref=allowed.data?.items[0];
 assert.ok(ref);
 const readArgs={tool:'read_asset',assetRef:{id:ref.id,revision:ref.revision},purpose:'inspect'};
 const current=await agent(session,readArgs);
 run('G01 positive scoped metadata read',{ok:true,id:'valid-class'},{ok:current.ok,id:current.data?.id});
 const stable=await database('snapshot');
 run('G01 read only',hash(JSON.stringify(start)),hash(JSON.stringify(stable)));
 await database('grant',{id:'output-valid-class',revoked:true});
 const revokeState=await database('snapshot');
 const after=await agent(session,readArgs);
 run('G01 current revocation rechecked',{ok:false,code:'DENIED',data:null},access(after,['ok','code','data']));
 const again=await search('G01预览 对照类');
 run('G01 same live session drops revoked name',[],again.data?.items.map(a=>a.id));
 run('G01 post-revoke reads zero write',hash(JSON.stringify(revokeState)),hash(JSON.stringify(await database('snapshot'))));
 if(flags.includes('--timing')){
  await database('grant',{id:'output-valid-class',revoked:false});
  const workerContext=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(workerContext);
  for(const [operation,requested] of [
   ['G01 revoke during detail digest',()=>agent(session,readArgs)],
   ['G01 revoke during filtered page digest',()=>search('G01预览 对照类')]
  ]){
   await database('grant',{id:'output-valid-class',revoked:false});
   await workerContext.evaluate(()=>{
    const original=crypto.subtle.digest.bind(crypto.subtle);
    globalThis.auditHeld=false;
    crypto.subtle.digest=function(algo,data){
     const result=original(algo,data);
     if(new TextDecoder().decode(data).includes('valid-class')){
      crypto.subtle.digest=original;globalThis.auditHeld=true;
      return new Promise((res,rej)=>{globalThis.auditRelease=()=>result.then(res,rej);});
     }
     return result;
    };
   });
   const pending=requested();
   for(let i=0;i<60&&!await workerContext.evaluate(()=>globalThis.auditHeld);i++)await new Promise(resolve=>setTimeout(resolve,50));
   assert.equal(await workerContext.evaluate(()=>globalThis.auditHeld),true);
   await database('grant',{id:'output-valid-class',revoked:true});
   const frozen=await database('snapshot');
   await workerContext.evaluate(()=>globalThis.auditRelease());
   const reply=await pending;
   const exposed=reply.ok&&('items' in reply.data?reply.data.items.some(a=>a.id==='valid-class'):reply.data.id==='valid-class');
   run(operation,{exposed:false,noChanges:true},{exposed,noChanges:hash(JSON.stringify(frozen))===hash(JSON.stringify(await database('snapshot')))});
   report.cases[operation].outcome=reply;
  }
 }
 await ok('agent.close',{sessionId:session.sessionId});
 if(flags.includes('--ui')){
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
  await panel.getByLabel('允许本次会话搜索本地目录元数据').setChecked(true);
  await panel.getByRole('button',{name:/^(连接本地助手|更新本地会话)$/u}).click();
  const summary=panel.getByText('查询授权资产',{exact:true});
  const results=panel.getByRole('list',{name:'资产结果'});
  const hit=results.getByText('G01预览 对照类',{exact:true});
  const input=panel.getByRole('searchbox',{name:'名称、类型或标签'});
  const search=panel.getByRole('button',{name:'搜索资产',exact:true});
  const collapse=panel.getByRole('button',{name:'收起侧栏',exact:true});
  async function ensureSection(){if(!await input.isVisible())await summary.click();}
  async function knownSearch(){
   await database('grant',{id:'output-valid-class',revoked:false});
   await ensureSection();
   await input.fill('G01预览 对照类');await search.click();await hit.waitFor();
  }
  async function revoked(){
   await database('grant',{id:'output-valid-class',revoked:true});
   return hash(JSON.stringify(await database('snapshot')));
  }
  await knownSearch();
  const first=await revoked();
  await summary.click();await ensureSection();
  run('G01 UI reopened lookup hides revoked cache',{nameVisible:false,noChanges:true},
   {nameVisible:await hit.isVisible(),noChanges:first===hash(JSON.stringify(await database('snapshot')))});
  await knownSearch();
  const second=await revoked();
  await collapse.click();
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  await ensureSection();
  run('G01 UI reopened sidebar hides revoked cache',{nameVisible:false,noChanges:true},
   {nameVisible:await hit.isVisible(),noChanges:second===hash(JSON.stringify(await database('snapshot')))});
  await database('grant',{id:'output-valid-class',revoked:false});await ensureSection();
  await input.fill('G01预览 对照类');
  await page.evaluate(()=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async(message,...args)=>{
    const reply=await original(message,...args);
    if(message.op==='agent.read'&&message.request?.tool==='search_assets'){
     chrome.runtime.sendMessage=original;
     window.auditReplyHasName=reply.data?.data?.items?.some(a=>a.id==='valid-class')===true;
     await new Promise(resolve=>{window.auditReleaseUi=resolve;});
     setTimeout(()=>{window.auditUiDone=true;},100);
    }
    return reply;
   };
  });
  await search.click();
  await page.waitForFunction(()=>typeof window.auditReleaseUi==='function');
  assert.equal(await page.evaluate(()=>window.auditReplyHasName),true);
  await collapse.click();
  const third=await revoked();
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  await ensureSection();
  await page.evaluate(()=>window.auditReleaseUi());
  await page.waitForFunction(()=>window.auditUiDone===true);
  run('G01 UI late read from closed panel stays hidden',{nameVisible:false,noChanges:true},
   {nameVisible:await hit.isVisible(),noChanges:third===hash(JSON.stringify(await database('snapshot')))});
  if(flags.includes('--refresh')){
   await knownSearch();
   const open=await revoked();
   await hit.waitFor({state:'hidden',timeout:4700});
   run('G01 UI open page revalidates unbroadcast revocation',{nameVisible:false,noChanges:true},
    {nameVisible:await hit.isVisible(),noChanges:open===hash(JSON.stringify(await database('snapshot')))});
   await knownSearch();
   await page.evaluate(()=>{
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(message,...args)=>{
     const reply=await original(message,...args);
     if(message.op==='agent.read'&&message.request?.tool==='search_assets'){
      chrome.runtime.sendMessage=original;
      window.auditRefreshHasName=reply.data?.data?.items?.some(a=>a.id==='valid-class')===true;
      await new Promise(resolve=>{window.auditReleaseRefresh=resolve;});
      setTimeout(()=>{window.auditRefreshDone=true;},100);
     }
     return reply;
    };
   });
   await page.waitForFunction(()=>typeof window.auditReleaseRefresh==='function');
   assert.equal(await page.evaluate(()=>window.auditRefreshHasName),true);
   const delayed=await revoked();
   await hit.waitFor({state:'hidden',timeout:4700});
   await page.evaluate(()=>window.auditReleaseRefresh());
   await page.waitForFunction(()=>window.auditRefreshDone===true);
   run('G01 UI overdue refresh cannot restore the expired page',{nameVisible:false,noChanges:true},
    {nameVisible:await hit.isVisible(),noChanges:delayed===hash(JSON.stringify(await database('snapshot')))});
  }
  await collapse.click();
 }
 const oldSelection=(await ok('state')).draft;
 const selectedWrite=await ok('draft.save',{...oldSelection,sourceId:'valid-00',prompt:'单项 Agent 目录隔离',expectedDraft:oldSelection,
  inputs:{recipe:false,source:true,identity:false,white:false,decompose:false}});
 assert.equal(selectedWrite.saved,true);
 const selectedSession=await ok('agent.open',{catalogue:false});
 const selectedBefore=await database('snapshot');
 const selectedResults=await agent(selectedSession,{tool:'search_assets',query:'G01分页'});
 run('G01 selected scope retains only current ordinary image',
  {items:['valid-00'],nextPage:null},
  {items:selectedResults.data?.items.map(a=>a.id),nextPage:selectedResults.data?.nextPage});
 run('G01 selected scope read only',hash(JSON.stringify(selectedBefore)),hash(JSON.stringify(await database('snapshot'))));
 await ok('agent.close',{sessionId:selectedSession.sessionId});
 const scope={kind:'single'};
 const receipt=await target('create',{operationId:'g03-main-original',scope,name:'合成 P06 主样片稿',sourceId:'draft-source'});
 assert.equal(receipt.kind,'create');
 const draft=await target('read',{target:{scope,draftId:receipt.draftId}});
 run('G03 original draft read',{sourceId:'draft-source',draftRevision:0},access(draft,['sourceId','draftRevision']));
 const unsupportedBefore=await database('snapshot');
 const unsupported=await rpc('draft.target',{request:{op:'create',operationId:'g03-unmapped-extra',scope,name:'合成未登记附加稿',
  sourceId:'draft-source',extraSourceIds:['other-source']}});
 run('G03 unmapped S1 create denied',{ok:false,error:'INVALID_CREATE'},{ok:unsupported.ok,error:unsupported.error});
 run('G03 unmapped S1 create zero persistent delta',hash(JSON.stringify(unsupportedBefore)),hash(JSON.stringify(await database('snapshot'))));
 await ok('asset.update',{ids:['draft-source','other-source'],patch:{deletedAt:true}});
 const g03Before=await database('snapshot');
 const blocked=await rpc('asset.purge',{id:'draft-source'});
 run('G03 persisted main source delete rejected',false,blocked.ok);
 report.cases['G03 persisted main source delete rejected'].outcome=blocked;
 run('G03 protected attempt zero writes',hash(JSON.stringify(g03Before)),hash(JSON.stringify(await database('snapshot'))));
 const orphan=await rpc('asset.purge',{id:'other-source'});
 run('G03 unrelated asset purges',true,orphan.ok&&orphan.data===true);
 const g03After=await database('snapshot');
 run('G03 removes only unrelated rows',
  {assets:['other-source'],images:['other-source'],otherUnchanged:true},
  {assets:g03Before.tables.assets.filter(a=>!g03After.tables.assets.some(b=>a.id===b.id)).map(a=>a.id),
   images:g03Before.tables.images.filter(a=>!g03After.tables.images.some(b=>a.id===b.id)).map(a=>a.id),
   otherUnchanged:Object.keys(g03Before.tables).filter(name=>!['assets','images'].includes(name)).every(name=>JSON.stringify(g03Before.tables[name])===JSON.stringify(g03After.tables[name]))});
 const normalInputs={source:true,white:false,decompose:false,sketch:false,identity:false,recipe:true};
 let raw=(await ok('state')).draft;
 const first=await ok('draft.save',{...raw,sourceId:'copy-main',prompt:'copy-name-only',inputs:normalInputs,expectedDraft:raw});
 assert.equal(first.saved,true);
 raw=(await ok('state')).draft;
 const refs={...normalInputs,extraSourceIds:['copy-extra-source'],whiteId:'copy-white',extraWhiteIds:['copy-white-extra'],
  decomposeId:'copy-decompose',extraDecomposeIds:['copy-decompose-extra'],sketchId:'copy-sketch'};
 const filled=await ok('draft.save',{...raw,inputs:refs,preparationJobs:{white:'copy-completed-job'},expectedDraft:raw});
 assert.equal(filled.saved,true);
 await page.reload();
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor();
 const panel=page.locator('details').filter({has:page.locator('summary',{hasText:'旧稿与兼容副本'})}).first();
 await panel.locator('summary').click();
 await panel.getByRole('button',{name:'另存兼容副本',exact:true}).click();
 let fork;
 for(let i=0;i<25;i++){
  fork=await ok('draft.legacy.inspect');if(fork.revision===1)break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.equal(fork.revision,1);assert.equal(fork.copy.text,'copy-name-only');
 raw=(await ok('state')).draft;
 const replaced=await ok('draft.save',{...raw,sourceId:'copy-replacement',prompt:'现行稿已移除全部旧引用',inputs:normalInputs,
  preparationJobs:undefined,expectedDraft:raw});
 assert.equal(replaced.saved,true);
 const stableDraft=(await ok('state')).draft;
 assert.equal(stableDraft.sourceId,'copy-replacement');
 assert.ok(!stableDraft.inputs?.whiteId&&!stableDraft.preparationJobs?.white);
 const ids=['copy-main','copy-extra-source','copy-white','copy-white-extra','copy-decompose','copy-decompose-extra','copy-sketch','copy-bound-result'];
 await ok('asset.update',{ids:[...ids,'copy-name-only'],patch:{deletedAt:true}});
 const copyBase=await database('snapshot');
 const copyRow=copyBase.tables.meta.find(row=>row.id==='p06:legacy-copy:v1');
 assert.equal(copyRow.value.revision,1);
 assert.deepEqual(copyRow.value.draft.inputs.extraSourceIds,['copy-extra-source']);
 for(const id of ids){
  const before=await database('snapshot'),reply=await rpc('asset.purge',{id}),after=await database('snapshot');
  run('G03 copy retains '+id,{denied:true,noChanges:true},{denied:reply.ok===false&&/引用/u.test(reply.error),noChanges:hash(JSON.stringify(before))===hash(JSON.stringify(after))});
  report.cases['G03 copy retains '+id].outcome=reply;
 }
 const textOnly=await rpc('asset.purge',{id:'copy-name-only'});
 run('G03 text does not become an attachment',true,textOnly.ok&&textOnly.data===true);
 const kept=await database('snapshot');
 run('G03 compatibility row stays identical',copyRow,kept.tables.meta.find(row=>row.id==='p06:legacy-copy:v1'));
 if(flags.includes('--timing')){
  await database('removeMeta',{id:'p06:legacy-copy:v1'});
  const empty=await database('snapshot');
  const workerContext=context.serviceWorkers().find(w=>w.url().endsWith('/'+manifest.background.service_worker));
  assert.ok(workerContext);
  await workerContext.evaluate(row=>{
   const original=IDBDatabase.prototype.transaction;
   globalThis.auditLateCopy=false;
   IDBDatabase.prototype.transaction=function(tables,mode,...rest){
    if(mode==='readwrite'&&Array.isArray(tables)&&['assets','images','meta','creations','jobs','cards'].every(name=>tables.includes(name))){
     IDBDatabase.prototype.transaction=original;
     const writer=original.call(this,['meta'],'readwrite');
     writer.objectStore('meta').put(row);
     writer.oncomplete=()=>{globalThis.auditLateCopy=true;};
    }
    return original.call(this,tables,mode,...rest);
   };
  },copyRow);
  const reply=await rpc('asset.purge',{id:'copy-extra-source'});
  const complete=await workerContext.evaluate(()=>globalThis.auditLateCopy);
  assert.equal(complete,true);
  empty.tables.meta.push(copyRow);
  empty.tables.meta.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const final=await database('snapshot');
  run('G03 current copy enters before real purge transaction',
   {denied:true,onlyCompetingWrite:true},
   {denied:reply.ok===false&&/引用/u.test(reply.error),onlyCompetingWrite:hash(JSON.stringify(empty))===hash(JSON.stringify(final))});
  report.cases['G03 current copy enters before real purge transaction'].outcome=reply;
 }
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
 if(Object.values(report.cases).some(item=>!item.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(folder,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(folder,'report.json'));}

