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
 await page.goto(address+'?standalone=1');
 await button(page,'分类反推').waitFor();
 const aid=await add('独审当前甲','#b15c7a',true),bid=await add('独审库乙','#529da2'),recent=await add('独审近期成片','#738c58'),
  missing=await add('独审缺字节','#a48d6c');
 const info=await state(),recipe=info.templates.find(t=>t.id===info.prefs.quick.reverseTemplateId);
 assert.ok(recipe&&recipe.kind==='reverse');
 const raw=await db('read'),recentAsset=raw.tables.assets.find(a=>a.id===recent);
 const snap={mode:'reference',batch:'variants',ratio:'3:4',count:1,prompt:'合成冻结',variables:{},preserve:[],sourceId:aid};
 await db('put',{rows:[{table:'assets',data:{...recentAsset,kind:'result',creationId:'p03-c-new'}},
  {table:'creations',data:{id:'p03-c-new',assetId:recent,jobId:'p03-j-result',snapshot:snap,prompt:'合成冻结',createdAt:12,actualReferenceIds:[]}},
  {table:'jobs',data:{id:'p03-j-legacy-a',groupId:'legacy-g',kind:'reverse',status:'done',stage:'done',index:0,createdAt:5,updatedAt:6,resultIds:[],
   snapshot:snap,reversePrompt:'旧整体独审正文甲'}},
  {table:'jobs',data:{id:'p03-j-foreign-b',groupId:'legacy-g',kind:'reverse',status:'done',stage:'done',index:0,createdAt:8,updatedAt:9,resultIds:[],
   snapshot:{...snap,sourceId:bid},reversePrompt:'旧整体独审正文乙'}}]});
 await page.reload();await button(page,'分类反推').waitFor();
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.auditSelections=[];window.auditOperations=[];window.auditPreviewReply=undefined;
  chrome.runtime.sendMessage=async(message,...args)=>{
   if(message.op==='categoryReverse.request'){
    window.auditOperations.push(message.request.op);
    if(message.request.op==='preview')window.auditSelections.push(message.request);
   }
   const response=await original(message,...args);
   if(message.op==='categoryReverse.request'&&message.request.op==='preview')window.auditPreviewReply=response;
   return response;
  };
 });
 const other=await context.newPage();
 await other.goto(address+'?embedded=1');
 const denied=await call({op:'list',sourceAssetId:aid},other);
 equal('A only trusted standalone message entry',false,denied.ok);
 await other.close();
 const steady=await db('read');
 await open();await button(modal,'使用当前样片').click();
 await modal.getByText('独审当前甲',{exact:true}).last().waitFor();
 equal('A current read-only initial source',aid,(await state()).draft.sourceId);
 await modal.getByRole('combobox',{name:'最近成片'}).selectOption(recent);
 await modal.locator('figcaption').getByText('独审近期成片',{exact:true}).waitFor();
 await openSource(bid,'独审库乙');
 equal('A open, choose and switch zero writes',fingerprint(steady),fingerprint(await db('read')));
 await button(modal,'使用当前样片').click();
 for(const label of Object.values(categories))await modal.getByRole('checkbox',{name:label,exact:true}).check();
 for(const [mode,label] of Object.entries(states)){
  await modal.getByRole('radio',{name:label,exact:true}).check();
  const sent=await planChange();
  equal('A ten categories via visible UI '+mode,{categories:Object.keys(categories),globalMode:mode,overrides:{}},
   {categories:sent.categories,globalMode:sent.globalMode,overrides:sent.overrides});
  const res=await page.evaluate(()=>window.auditPreviewReply);
  assert.equal(res.ok,true,res.error);
  equal('A host resolver ten effective rows for '+mode,
   Object.keys(categories).map(name=>[name,mode,false,null]),
   res.data.rows.map(row=>[row.id,row.mode,row.explicit,row.plannedCalls]));
 }
 const invalid=async(name,patch)=>{
  const request={op:'preview',sourceAssetId:aid,categories:['white'],globalMode:'text',overrides:{},includeOverallPrompt:false,...patch};
  const r=await call(request);equal(name,true,r.ok===false||r.data?.canDispatch===false&&r.data.issues?.length>0);
 };
 await invalid('A invalid category',{categories:['unregistered']});
 await invalid('A duplicate category',{categories:['white','white']});
 await invalid('A invalid global mode',{globalMode:'unsupported'});
 await invalid('A unselected override',{overrides:{hair:'text'}});
 for(const label of Object.values(categories))if(!['服装','发型'].includes(label))await modal.getByRole('checkbox',{name:label,exact:true}).uncheck();
 await modal.getByRole('radio',{name:'仅提示词',exact:true}).check();
 await button(modal,'高级选项').click();
 await modal.getByRole('combobox',{name:'发型输出方式'}).selectOption('text');
 await button(modal,'收起高级选项').click();
 await modal.getByRole('radio',{name:'图文输出',exact:true}).check();
 let sent=await planChange();
 equal('A explicit equal-to-original override remains explicit',{globalMode:'both',overrides:{hair:'text'}},{globalMode:sent.globalMode,overrides:sent.overrides});
 await modal.getByRole('checkbox',{name:'发型',exact:true}).uncheck();
 sent=await planChange();equal('A unchecked override omitted',{},sent.overrides);
 await modal.getByRole('checkbox',{name:'发型',exact:true}).check();
 sent=await planChange();equal('A reselect restores override',{hair:'text'},sent.overrides);
 await button(modal,'高级选项').click();await button(modal,'恢复全局').click();await button(modal,'收起高级选项').click();
 sent=await planChange();equal('A restore global clears explicit key',{},sent.overrides);
 await modal.getByRole('checkbox',{name:'服装',exact:true}).uncheck();await modal.getByRole('checkbox',{name:'发型',exact:true}).uncheck();
 await modal.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
 sent=await planChange();
 equal('A whole-only actual host coordinates',{categories:[],overrides:{},sourceId:aid,recipeId:recipe.id,revision:recipe.version},
  {categories:sent.categories,overrides:sent.overrides,sourceId:sent.sourceAssetId,recipeId:sent.selectedRecipe.recipeId,revision:sent.selectedRecipe.revision});
 const directResult=await page.evaluate(()=>window.auditPreviewReply);assert.equal(directResult.ok,true,directResult.error);
 const exact=directResult.data;
 equal('A stock whole-only no invented fees or track work',{rows:['overall'],canDispatch:false,totalCost:null,unit:null},
  {rows:exact.rows.map(r=>r.id),canDispatch:exact.canDispatch,totalCost:exact.totalCost,unit:exact.unit});
 await invalid('A old overall recipe version rejected',{categories:[],includeOverallPrompt:true,selectedRecipe:{recipeId:recipe.id,revision:recipe.version+1}});
 await invalid('A absent overall recipe rejected',{categories:[],includeOverallPrompt:true,selectedRecipe:null});
 await invalid('A missing source rejected',{sourceAssetId:'unregistered-source'});
 const checkedState=await db('read');
 equal('A all preview paths zero persisted writes',fingerprint(steady),fingerprint(checkedState));
 report.cases['A all preview paths zero persisted writes'].diff={
  tables:Object.keys(steady.tables).filter(name=>fingerprint(steady.tables[name])!==fingerprint(checkedState.tables[name])),
  changedMeta:checkedState.tables.meta.filter(row=>!steady.tables.meta.some(old=>old.id===row.id&&fingerprint(old)===fingerprint(row))).map(row=>row.id),
  preferenceKeys:Object.keys(checkedState.prefs).filter(name=>fingerprint(steady.prefs[name]??null)!==fingerprint(checkedState.prefs[name]??null))};
 const local=Buffer.from((await png('#39985a')).split(',')[1],'base64');
 await modal.locator('input[type=file]').first().setInputFiles({name:'独审未保存图.png',mimeType:'image/png',buffer:local});
 await modal.locator('figcaption').getByText('独审未保存图.png',{exact:true}).waitFor();
 const beforeTemporary=await db('read');
 const peek=await page.evaluate(()=>window.auditSelections.length);
 await preflight();
 equal('A temporary upload makes no host preview',peek,await page.evaluate(()=>window.auditSelections.length));
 equal('A temporary upload zero writes',fingerprint(beforeTemporary),fingerprint(await db('read')));
 const invalidStart=await call({op:'start',previewId:'no-authoritative-preview',previewDigest:'invalid',operationId:'p03a-unapproved'});
 equal('A temporary/unapproved start refused',false,invalidStart.ok);
 await button(modal,'保存为样片并用作本次来源').click();
 let saved;
 for(let i=0;i<50;i++){saved=(await state()).assets.find(a=>a.name==='独审未保存图.png');if(saved)break;await new Promise(res=>setTimeout(res,75));}
 assert.ok(saved);
 sent=await planChange();
 equal('A explicit upload saves only independent source',{draft:aid,hostSource:saved.id},{draft:(await state()).draft.sourceId,hostSource:sent.sourceAssetId});
 const afterUpload=await db('read');
 const metaChanges=afterUpload.tables.meta.filter(row=>!beforeTemporary.tables.meta.some(old=>old.id===row.id&&fingerprint(old)===fingerprint(row)));
 equal('A explicit upload changes only asset and its existing dedup index',{tables:['assets','images','meta'],indexed:true},{
  tables:Object.keys(beforeTemporary.tables).filter(name=>fingerprint(beforeTemporary.tables[name])!==fingerprint(afterUpload.tables[name])),
  indexed:metaChanges.length===1&&metaChanges[0].id.startsWith('source-v2:')&&metaChanges[0].value===saved.id});
 await button(modal,'使用当前样片').click();await button(modal,'提示词结果').click();
 await modal.getByText('旧整体独审正文甲',{exact:true}).waitFor();
 const viewSetup=await db('read');
 equal('A unknown legacy recipe stated without inventing',true,await modal.getByText(/原配方未记录/u).isVisible());
 await openSource(bid,'独审库乙');
 await modal.getByText('旧整体独审正文乙',{exact:true}).waitFor();
 equal('A switch source keeps other old overall result hidden',false,await modal.getByText('旧整体独审正文甲',{exact:true}).isVisible());
 equal('A browse old ordinary overall zero writes',fingerprint(viewSetup),fingerprint(await db('read')));
 await button(modal,'分类素材').click();
 const onlyKnown=(state)=>({quoted:1,charged:null,unit:'fixture',error:'隔离 '+state});
 await db('put',{rows:[batch('p03-batch-b',bid,[child('hair',[attempt('b-known','failed',onlyKnown('乙'))],'b')],50),
  batch('p03-batch-a',aid,[child('white',[attempt('a-missing','failed')]),child('wardrobe',[attempt('a-cancel','cancelled',{quoted:1,charged:null,unit:'fixture'})]),
   child('pose',[attempt('a-unknown','pendingCheck',{quoted:2,charged:null,unit:'fixture'})]),child('lighting',[])],52)]});
 await openSource(aid,'独审当前甲');
 await modal.locator('[data-category="white"] [data-status="failed"]').waitFor();
 const beforeHistory=await db('read'),content=await modal.locator('.category-reverse-runs').textContent();
 equal('A missing cost is never displayed as undefined or fabricated zero',false,/undefined|报价 0|已记 0/u.test(content));
 equal('A historical failed, cancelled and unknown distinct',[true,true,true],
  await Promise.all(['failed','cancelled','pendingCheck'].map(status=>modal.locator('[data-status="'+status+'"]').isVisible())));
 equal('A unexecuted history is explicit',true,/未执行|尚未运行|未运行/u.test(content));
 await openSource(bid,'独审库乙');
 await modal.locator('[data-category="hair"] [data-status="failed"]').waitFor();
 equal('A opposite classification history hidden',false,await modal.locator('[data-category="white"]').isVisible());
 equal('A history inspection and source switch zero writes',fingerprint(beforeHistory),fingerprint(await db('read')));
 const validMetaSetup=await db('read');
 const srcDigest=validMetaSetup.tables.images.find(x=>x.id===aid).blob;
 const oldOutput={outputId:'p03-old-without-trace',outputRevision:1,childId:'old-clip',outputSetId:'old-set',track:'text',categoryId:'wardrobe',
  sourceId:aid,sourceRevision:srcDigest,sourceName:'独审当前甲',attemptId:'old-a',callId:'old-call',grantRevision:1,grants:['localPreview'],text:'旧分类只读片段'};
 const deniedAsset=validMetaSetup.tables.assets.find(x=>x.id===missing);
 const key='category-reverse:material:p03-viewonly:1';
 await db('put',{rows:[{table:'meta',data:{id:'categoryReverse:v1:output:p03-old-without-trace',value:oldOutput}},
  {table:'meta',data:{id:'category-reverse:grant:p03-old-without-trace',value:{outputId:oldOutput.outputId,outputRevision:1,sourceId:aid,
    sourceRevision:srcDigest,grantRevision:1,scopes:['localPreview']}}},
  {table:'assets',data:{...deniedAsset,kind:'result',categoryReverseMaterial:{key,referenceOnly:false}}},
  {table:'meta',data:{id:key,value:{...oldOutput,outputId:'p03-viewonly',assetId:missing,track:'image',listed:true}}},
  {table:'meta',data:{id:'category-reverse:grant:p03-viewonly',value:{outputId:'p03-viewonly',outputRevision:1,
    sourceId:aid,sourceRevision:srcDigest,grantRevision:1,scopes:['localPreview']}}}]});
 const beforeOld=await db('read');
 const old=await call({op:'output-read',outputId:oldOutput.outputId,outputRevision:1,sourceAssetId:aid});
 const wrong=await call({op:'output-read',outputId:oldOutput.outputId,outputRevision:1,sourceAssetId:bid});
 equal('A legacy output with missing trace remains readable',{ok:true,traceKnown:false},{ok:old.ok,traceKnown:old.ok?old.data?.trace?.some(p=>p.status==='available'):null});
 report.cases['A legacy output with missing trace remains readable'].reply=old;
 equal('A output does not belong to a different source',false,wrong.ok);
 const noRights=await call({op:'preview',sourceAssetId:missing,categories:[],globalMode:'text',overrides:{},includeOverallPrompt:true,
    selectedRecipe:{recipeId:recipe.id,revision:recipe.version}});
 equal('A preview refuses classified source without send scope',true,
    noRights.ok===false||noRights.data.canDispatch===false&&noRights.data.issues.some(msg=>/权限|授权/u.test(msg)));
 equal('A historical reads and missing rights checks zero writes',fingerprint(beforeOld),fingerprint(await db('read')));
 if(flags.includes('--history-contract')){
  const sourceHistory=await call({op:'history',sourceAssetId:aid});
  const otherHistory=await call({op:'history',sourceAssetId:bid});
  equal('A host history remains source scoped across batches and ordinary jobs',{
   a:['p03-batch-a','p03-j-legacy-a'],b:['p03-batch-b','p03-j-foreign-b']
  },{
   a:[...(sourceHistory.data?.batches??[]).map(b=>b.batchId),...(sourceHistory.data?.jobs??[]).map(j=>j.jobId)],
   b:[...(otherHistory.data?.batches??[]).map(b=>b.batchId),...(otherHistory.data?.jobs??[]).map(j=>j.jobId)]
  });
  const empty=await call({op:'history',sourceAssetId:recent});
  equal('A authorized empty history is explicit',{ok:true,batches:[],jobs:[]},{ok:empty.ok,batches:empty.data?.batches,jobs:empty.data?.jobs});
  const noSourceHistory=await call({op:'history',sourceAssetId:'p03-unavailable-source'});
  equal('A unavailable source history cannot show stale results',false,noSourceHistory.ok);
  await modal.getByRole('combobox',{name:'最近成片'}).selectOption(recent);
  await modal.locator('figcaption').getByText('独审近期成片',{exact:true}).waitFor();
  await modal.getByText('暂无分类结果。',{exact:true}).waitFor();
  equal('A empty next-source UI keeps stale prior records hidden',false,await modal.locator('[data-category="hair"]').isVisible());
  await page.evaluate(aid=>{
   const send=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async(message,...args)=>{
    const r=await send(message,...args);
    if(message.op==='categoryReverse.request'&&message.request.op==='history'&&message.request.sourceAssetId===aid){
     chrome.runtime.sendMessage=send;
     window.auditCachedHistory=r.data?.batches?.map(b=>b.batchId);
     await new Promise(resolve=>{window.auditReleaseHistory=resolve;});
     setTimeout(()=>{window.auditHistoryDone=true;},100);
    }
    return r;
   };
  },aid);
  await button(modal,'使用当前样片').click();
  await page.waitForFunction(()=>typeof window.auditReleaseHistory==='function');
  assert.deepEqual(await page.evaluate(()=>window.auditCachedHistory),['p03-batch-a']);
  await openSource(bid,'独审库乙');
  await modal.locator('[data-category="hair"]').waitFor();
  await page.evaluate(()=>window.auditReleaseHistory());
  await page.waitForFunction(()=>window.auditHistoryDone===true);
  equal('A late old-source history does not repaint new source',{old:false,new:true},
   {old:await modal.locator('[data-category="white"]').isVisible(),new:await modal.locator('[data-category="hair"]').isVisible()});
  equal('A full historical read replay remains zero write',fingerprint(beforeOld),fingerprint(await db('read')));
 }
 equal('A zero unrequested operations apart from controlled unapproved start',false,
  (await page.evaluate(()=>window.auditOperations)).some(op=>['cancel','check','retry-one','confirm-actions','apply-overall','save-overall'].includes(op)));
}
try{
 await main();
 if(report.requests.length||report.pageErrors.length||Object.values(report.cases).some(item=>!item.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(root,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(root,'report.json'));}

