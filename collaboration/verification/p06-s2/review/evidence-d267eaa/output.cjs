const assert=require('node:assert/strict'), fs=require('node:fs/promises'), path=require('node:path'), os=require('node:os'), {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE);
const [oldRoot,newRoot,out]=process.argv.slice(2);
const fixtureDir='collaboration/experience/packages/p06-draft';
const copyKey='p06:legacy-copy:v1',ledgerKey='portraitLook:workbench:v2';
const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=x=>sha(JSON.stringify(x));
const bytesFixture=async id=>{
 const rows=JSON.parse(await fs.readFile(path.join(newRoot,fixtureDir,'host/legacy-examples.json'),'utf8'));
 const row=rows.find(x=>x.id===id), raw=Buffer.from(row.preservedUtf8,'base64');
 assert.equal(sha(raw),row.sha256); return JSON.parse(raw);
};
const rootPromise=fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-s0-browser-'));
(async()=>{
const root=await rootPromise,mount=path.join(root,'extension'),referenceA=path.join(root,'reference-A');let profile=referenceA;
const known={
  old:await fs.readFile(path.join(oldRoot,'dist/extension/background.js')),
  new:await fs.readFile(path.join(newRoot,'dist/extension/background.js'))
};
assert.notEqual(sha(known.old),sha(known.new));
const extid=(await fs.readFile(path.join(newRoot,'extension-id.txt'),'utf8')).trim();
const historical={
  id:'audit-old-job',groupId:'audit-old-group',kind:'generate',status:'done',stage:'audit frozen',
  createdAt:1,updatedAt:1,finishedAt:2,index:0,resultIds:[],
  snapshot:{provider:'codex',mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'历史固定正文甲\r\n不补默认',sourceId:'old-unselected-source',variables:{},preserve:[]},
  effectivePrompt:'外发状态未知，仅有本机有效正文'
};
const creation={id:'audit-old-creation',assetId:'audit-old-result',jobId:historical.id,createdAt:3,updatedAt:3,snapshot:structuredClone(historical.snapshot),prompt:historical.snapshot.prompt,actualReferenceIds:[]};
const raw=await bytesFixture('opaque'), clear=await bytesFixture('empty');
const reports={revision:'d267eaa4d3e1d894e6c1c1f019e1839cdf5e6001',baseline:'70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6',
 browser:'',workers:{old:sha(known.old),new:sha(known.new)},steps:{},outbound:[],errors:[]};
const saveReport=()=>fs.writeFile(out,JSON.stringify(reports,null,2)+'\n');
let launches=0,context,pg,w;
async function switchTo(label){
 await context?.close();
 const src=path.join(label==='old'?oldRoot:newRoot,'dist/extension');
 await fs.mkdir(mount,{recursive:true});
 await fs.cp(src,mount,{recursive:true,force:true});
 const config=path.join(mount,'manifest.json'), m=JSON.parse(await fs.readFile(config,'utf8'));
 m.permissions=m.permissions.filter(p=>p!=='nativeMessaging');m.host_permissions=[];m.content_scripts=[];
 m.content_security_policy.extension_pages+="; connect-src 'self' data: blob:";
 await fs.writeFile(config,JSON.stringify(m));
 if(launches){
   const old=path.join(profile,'Default','Service Worker');
   try {await fs.rename(old,path.join(root,'sw-cache-'+launches));}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 launches++;
 context=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
  args:['--disable-sync','--disable-background-networking','--disable-component-update','--no-first-run','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--host-resolver-rules=MAP * ~NOTFOUND','--load-extension='+mount,'--disable-extensions-except='+mount]});
 reports.browser=context.browser().version();
 await context.route(/^https?:/i,r=>{reports.outbound.push(new URL(r.request().url()).hostname);return r.abort()});
 pg=await context.newPage();
 pg.on('pageerror',e=>reports.errors.push(e.message));
 const url='chrome-extension://'+extid+'/index.html?standalone=1';
 for(let i=0;;i++){
  try{await pg.goto(url);break}catch(e){if(i>=9)throw e;await new Promise(r=>setTimeout(r,180));}
 }
 w=context.serviceWorkers().find(x=>x.url().endsWith('/background.js'))||await context.waitForEvent('serviceworker',{timeout:15000});
 await rpcOK('state');
 const browserSha=await pg.evaluate(async()=> {
  const res=await fetch(chrome.runtime.getURL('background.js'),{cache:'no-store'});
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await res.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 });
 assert.equal(browserSha,sha(known[label]));

 const uiBundleSha=await pg.evaluate(async()=>{
  const script=Array.from(document.scripts).find(item=>item.src.endsWith('/ui.js'));
  if(!script)throw Error('Workbench UI bundle is not loaded');
  const response=await fetch(script.src,{cache:'no-store'});
  if(!response.ok)throw Error('Workbench UI bundle read failed');
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 });
 assert.equal(uiBundleSha,sha(await fs.readFile(path.join(src,'ui.js'))));
 reports.uiBundles??={};
 reports.uiBundles[label]=uiBundleSha;

 return browserSha;
}
function rpc(op,detail={}){
 return pg.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...detail});
}
async function rpcOK(op,detail={}){
 const r=await rpc(op,detail);
 assert.equal(r?.ok,true,op+' '+r?.error);
 return r.data;
}
async function put(table,id,value){
 return pg.evaluate(({table,id,value})=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction(table,'readwrite'),s=tx.objectStore(table);
   value===null?s.delete(id):s.put(value);
   tx.oncomplete=()=>{db.close();resolve(true)};tx.onabort=()=>reject(tx.error);
  };
 }),{table,id,value});
}
async function runtimeSnapshot(){
 return pg.evaluate(async keys=>{
  const local=await chrome.storage.local.get(['draft','colorRevision']);
  const values=await new Promise((resolve,reject)=>{
   const open=indexedDB.open('portrait-studio-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const db=open.result, tx=db.transaction(['meta','jobs','creations','assets','templates']);
    const queries=[...keys.map(k=>tx.objectStore('meta').get(k)),...['jobs','creations','assets','templates'].map(t=>tx.objectStore(t).getAll())];
    tx.oncomplete=()=>{db.close();resolve(queries.map(q=>q.result??null))};
    tx.onabort=()=>reject(tx.error);
   };
  });
  return {local,ledger:values[0],sidecar:values[1],jobs:values[2],creations:values[3],assets:values[4],templates:values[5]};
 },[ledgerKey,copyKey]);
}
async function seedLocal(value){
 await pg.evaluate(async value=>{if(value===null)await chrome.storage.local.remove('draft');else await chrome.storage.local.set({draft:value});},value);
}
async function checkFrozen(){
 const s=await rpcOK('state');
 assert.deepEqual(s.jobs.find(j=>j.id===historical.id),historical);
 assert.deepEqual(s.creations.find(j=>j.id===creation.id),creation);
 assert.ok(!Object.hasOwn(s.jobs.find(j=>j.id===historical.id).snapshot,'inputs'));
 return [digest(historical),digest(creation)];
}
try{







 await switchTo('new');
 const pix=await fs.readFile(path.join(process.env.P06_S1_FIXTURES||path.join(os.tmpdir(),'yingzuo-p06-s1-independent-prep-bc47f53'),'合成共享样片.png'));
 const asset=await rpcOK('asset.add',{dataUrl:'data:image/png;base64,'+pix.toString('base64'),name:'独立合成输入样片',setDraft:true});
 await rpcOK('portraitLook.open',{schema:2});
 const prefs=await rpcOK('prefs.save',{prefs:{generationExtraPrompt:'ALLOWED-EXTRA-ONLY'}});
 assert.equal(prefs.generationExtraPrompt,'ALLOWED-EXTRA-ONLY');
 const recipe=await rpcOK('template.save',{template:{
   kind:'generation',name:'独立配方',category:'合成',description:'离线测试',instruction:'ALLOWED-RECIPE-ONLY',
   preserve:[],change:[],variables:[],mode:'prompt',count:1,ratio:'3:4',batch:'variants',identityStrategy:'inherit',isDefault:false
 }});
 const shot=(id,i)=>({id,camera:['近景','半身','远景'][i],purpose:['开场','过渡','收束'][i],performance:['正视','侧脸','回望'][i],focus:['面部','手部','环境'][i],continuity:'',exceptions:{},omit:[]});
 const board={schema:1,id:'p06s2-offline-series',revision:4,brief:{name:'本地编译对照',theme:'离线核验',ratioLocked:false,facts:{}},shots:['shot-b','shot-c','shot-a'].map(shot)};
 const {draft}=await rpcOK('state');
 const oldSaved=await rpcOK('draft.save',{...draft,sourceId:asset.id,batch:'series',storyboard:board,inputs:{...draft.inputs,
  recipe:true,identity:false,source:false,decompose:false,white:false,useExtraPrompt:true,includePanelPrompt:true,generationRecipeId:recipe.id,parameters:[]},expectedDraft:draft});
 assert.equal(oldSaved.saved,true);
 const cmd=(op,args)=>rpcOK('draft.target',{request:{op,...args}});
 const raw=(op,args)=>rpc('draft.target',{request:{op,...args}});
 const target=d=>({draftId:d.draftId,scope:d.scope});
 const bind=v=>({...target(v),draftRevision:v.draftRevision});
 const read=d=>cmd('read',{target:target(d)});
 const change=(action,more={})=>({kind:'paragraph',intent:{action,...more}});
 const create=(name,scope)=>cmd('create',{scope,sourceId:asset.id,name,operationId:crypto.randomUUID()});
 const output=v=>raw('output',{target:bind(v)});
 const ref=p=>({paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision});
 async function apply(d,delta){
   const view=await read(d),proposal=await cmd('preview',{target:bind(view),change:delta});
   const saved=await rpcOK('draft.save',{target:bind(view),previewId:proposal.previewId,previewDigest:proposal.previewDigest,operationId:crypto.randomUUID()});
   return {view:await read(d),saved};
 }
 const single=await create('独立合成正文',{kind:'single'});
 await apply(single,change('insert',{text:'EXCLUDED-PANEL-ONLY'}));
 let view=(await apply(single,change('insert',{text:'ALLOWED-STRUCTURED-ONLY'}))).view;
 const p0=view.editor.paragraphs[0],p1=view.editor.paragraphs[1];
 view=(await apply(single,change('participate',{...ref(p0),value:false}))).view;
 let good=await output(view);
 assert.equal(good.ok,true,good.error);
 assert.match(good.data.compiled,/ALLOWED-EXTRA-ONLY/);
 assert.match(good.data.compiled,/ALLOWED-RECIPE-ONLY/);
 assert.match(good.data.compiled,/ALLOWED-STRUCTURED-ONLY/);
 assert.doesNotMatch(good.data.compiled,/EXCLUDED-PANEL-ONLY/);
 view=(await apply(single,change('panel',{value:false}))).view;
 good=await output(view);
 assert.equal(good.ok,true,good.error);
 assert.match(good.data.compiled,/ALLOWED-EXTRA-ONLY/);
 assert.match(good.data.compiled,/ALLOWED-RECIPE-ONLY/);
 assert.doesNotMatch(good.data.compiled,/EXCLUDED-PANEL-ONLY|ALLOWED-STRUCTURED-ONLY/);
 assert.match(view.text,/EXCLUDED-PANEL-ONLY/);
 assert.equal(view.editor.paragraphs[0].participates,false);
 view=(await apply(single,change('panel',{value:true}))).view;
 view=(await apply(single,change('edit',{...ref(view.editor.paragraphs[0]),text:'柔光'}))).view;
 view=(await apply(single,change('edit',{...ref(view.editor.paragraphs[1]),text:'柔光'}))).view;
 view=(await apply(single,change('lock',{...ref(view.editor.paragraphs[1]),value:true}))).view;
 view=(await apply(single,change('reorder',{order:[p1.paragraphId,p0.paragraphId]}))).view;
 const savedRows=structuredClone(view.editor.paragraphs);
 const exact='  原稿边界 B\r\n柔光\r\n\r\n新增 🌗 e\u0301\r\n原稿边界 A\r\n柔光  ';
 view=(await apply(single,{kind:'text',text:exact})).view;
 assert.equal(view.editor.fullText.text,exact);
 assert.deepEqual(view.editor.paragraphs,savedRows);
 assert.deepEqual(await output(view),{ok:false,error:'UNMAPPED_FULL_TEXT'});
 await pg.reload();
 view=await read(single);
 assert.equal(view.editor.fullText.text,exact);
 assert.deepEqual(view.editor.paragraphs,savedRows);
 view=(await apply(single,change('restoreStructured'))).view;
 assert.deepEqual(view.editor.paragraphs,savedRows);
 const global=await create('独立系列',{kind:'seriesGlobal',planId:board.id,planRevision:board.revision});
 const g=(await apply(global,change('insert',{text:'SERIES-POSITIVE-ONLY'}))).view;
 const singleShot=await read({draftId:g.draftId,scope:{...g.scope,kind:'seriesShot',shotId:'shot-c'}});
 const gOut=await output(await read(g)),cOut=await output(await read(singleShot));
 if(gOut.ok)assert.match(gOut.data.compiled,/SERIES-POSITIVE-ONLY/);
 if(cOut.ok)assert.match(cOut.data.compiled,/SERIES-POSITIVE-ONLY/);
 const after=await rpcOK('state');
 assert.deepEqual(after.jobs,[]);
 assert.deepEqual(after.creations,[]);
 reports.steps.output={structuredExcludedMarkerDoesNotCompile:true,wholePanelExclusionKeepsRecipeAndExtra:true,protectedDuplicateFullTextBlocked:true,exactUnicodeWhitespaceCRLF:true,oldStableIdsOrderLockAndExcludePreserved:true,heldRevision:board.revision,seriesGlobalCompiled:gOut.ok,seriesGlobalError:gOut.error??null,seriesShotCompiled:cOut.ok,seriesShotError:cOut.error??null,realQueuesUnchanged:true};


 assert.equal(gOut.ok,true,gOut.error);
 assert.equal(cOut.ok,true,cOut.error);
 assert.equal(gOut.data.outputs.length,3);
 assert.equal(cOut.data.outputs.length,1);
 const override=(await apply(singleShot,change('edit',{...ref(singleShot.editor.paragraphs[0]),text:'SHOT-C-OVERRIDE'}))).view;
 const afterOverride=await output(await read(g));
 assert.equal(afterOverride.ok,true,afterOverride.error);
 assert.equal(afterOverride.data.outputs.length,3);
 const outputRows=afterOverride.data.outputs.map(result=>result.compiled.includes('SHOT-C-OVERRIDE'));
 assert.deepEqual(outputRows,[false,true,false]);
 assert.equal((await read(override)).text,'SHOT-C-OVERRIDE');
 reports.steps.series={globalThreeInPlanOrder:true,selectedShotOne:true,shotOverrideOnlyInItsOwnOutput:true};

 assert.deepEqual(reports.outbound,[]); assert.deepEqual(reports.errors,[]);
 reports.status='PASS';await saveReport();console.log(JSON.stringify(reports,null,2));
} catch(e){reports.status='FAILED';reports.failure=e.message;reports.failureUi=await pg?.locator('details').evaluateAll(items=>items.filter(x=>x.querySelector('summary')?.textContent==='旧稿与兼容副本').map(x=>({open:x.open,text:x.textContent,markup:x.outerHTML})));reports.failureRpc=await pg?.evaluate(()=>globalThis.auditRpc);reports.failureFault=await w?.evaluate(()=>globalThis.auditSeenAbort);await saveReport();throw e;}
finally{await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
