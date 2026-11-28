import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [proofFile,lab,...flags]=process.argv.slice(2);
const proof=JSON.parse((await readFile(proofFile,'utf8')).replace(/^\uFEFF/u,''));
assert.match(resolve(lab),/^D:\\YingzuoStudio\\verification\\unified-p06-p11-p03-independent/i);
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






const region=tab=>tab.getByRole('dialog',{name:'分类反推',exact:true});
const result=tab=>region(tab).locator('.category-reverse-overall:visible').last();
const version=tab=>result(tab).getByRole('combobox',{name:'正文版本',exact:true});
const scratch=tab=>result(tab).getByRole('textbox',{name:'编辑整体提示词副本',exact:true});
const need=async(fn,label)=>{
 for(let i=0;i<150;i++){if(await fn())return;await new Promise(r=>setTimeout(r,50));}
 throw Error('Did not settle: '+label);
};
const compare=(name,expected,actual)=>equal(name,expected,actual);
const stateHash=async()=>fingerprint(await db('read'));
const readRows=(op,tab=page)=>tab.evaluate(op=>window.d1Journal.rows.filter(x=>x.request.op===op),op);
const last=async(op,tab=page)=>(await readRows(op,tab)).at(-1);
const out=(s,id,tab)=>host({op:'output-read',outputId:id,outputRevision:1,sourceAssetId:s,purpose:'view'},tab);
const getReceipt=(operationId,sourceAssetId,tab)=>host({op:'query-operation',operationId,sourceAssetId},tab);
async function monitor(tab=page){
 await tab.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.d1Journal={rows:[],drop:'',hold:''};
  chrome.runtime.sendMessage=async(req,...args)=>{
   const reply=await send(req,...args);
   if(req.op==='categoryReverse.request'){
    const q=structuredClone(req.request);
    window.d1Journal.rows.push({request:q,reply});
    if(window.d1Journal.hold===q.op){
     window.d1Journal.hold='';
     await new Promise(resolve=>window.d1Journal.deliver=resolve);
    }
    if(window.d1Journal.drop===q.op){window.d1Journal.drop='';throw Error('本地实验只丢掉后台已返回的真实回复');}
   }
   return reply;
  };
 });
}
async function begin(tab=page){
 await button(tab,'分类反推').click();
 await region(tab).waitFor();
 await button(region(tab),'使用当前样片').click();
 await button(region(tab),'提示词结果').click();
}
async function generate(){
 await modal.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
 await preflight();
 await button(modal,'核对离线任务').click();
 const approve=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
 await button(approve,'确认运行离线任务').click();
 await need(async()=>Boolean(await last('start')),'the actual overall attempt was captured');
 const record=(await last('start')).reply;
 assert.equal(record.ok,true,record.error);
 const batch=record.data;
 assert.equal(batch.children.length,1);
 assert.equal(batch.children[0].categoryId,'overall');
 const a=batch.children[0].attempts[0];
 assert.equal(a.state,'succeeded');
 assert.equal(a.track,'text');
 return {batch,id:a.outputId,attempt:a.attemptId};
}
async function choose(tab=page){
 await button(region(tab).locator('[data-category=overall]'),'查看文字结果').click();
 await result(tab).locator('pre').first().waitFor();
}
async function openOther(){
 const tab=await context.newPage();tab.setDefaultTimeout(7000);
 await tab.goto(address+'?standalone=1');
 await button(tab,'分类反推').waitFor();
 await monitor(tab);
 await begin(tab);await choose(tab);
 return tab;
}
async function enterEdit(txt,tab=page){
 await button(result(tab),'编辑副本').click();
 await scratch(tab).fill(txt);
}
async function submitCopy(tab=page){
 const previous=(await readRows('save-overall',tab)).length;
 await button(result(tab),'保存为副本').click();
 await need(async()=>(await readRows('save-overall',tab)).length>previous,'save acknowledgement from actual isolated host');
 return last('save-overall',tab);
}
async function baselineStale(id,o){
 const second=await openOther();
 await enterEdit('第一窗的合成手写副本，冲突时应保留。');
 await enterEdit('由第二窗先存的另一个合成副本。',second);
 const good=await submitCopy(second);assert.equal(good.reply.ok,true,good.reply.error);
 const before=await stateHash(),start=(await state()).draft;
 const buttonBefore=await button(result(page),'保存为副本').isEnabled();
 if(buttonBefore){
  const stale=await submitCopy();
  await need(async()=>(await result(page).getByRole('status').count())>0,'client displays result');
  const noOp=await getReceipt(stale.request.operationId,id);
  const pending=await result(page).getByRole('button',{name:/核对原正文操作/u}).count();
  compare('已证明未提交的副本保存允许复核重试并保留手写',
   {reject:true,operationMissing:true,sameDraft:true,noWrites:true,retainsEdit:true,pending:0,recoverable:true},
   {reject:stale.reply.ok===false,operationMissing:noOp==null,sameDraft:fingerprint(start)===fingerprint((await state()).draft),
    noWrites:before===await stateHash(),retainsEdit:await scratch(page).inputValue()==='第一窗的合成手写副本，冲突时应保留。',pending,
    recoverable:await button(result(page),'保存为副本').isEnabled()});
  report.stale={baseRevision:stale.request.baseResultRevision,response:stale.reply,originalOperation:stale.request.operationId,otherReceipt:good.reply.data.resultRevision};
  if(flags.includes('stale-rebase')){
   const expected='第一窗的合成手写副本，冲突时应保留。';
   const rebase=button(result(page),'保留手写并以最新修订另存');
   await rebase.waitFor();
   await rebase.click();
   const retained=await scratch(page).inputValue();
   const retried=await submitCopy();
   compare('显式按新当前版重新保存后 v3 保留缓冲且不采用',
    {writes:true,revision:3,manual:true,unchanged:true},{writes:retried.reply.ok,revision:retried.reply.data?.resultRevision,manual:retained===expected,unchanged:fingerprint((await state()).draft)===fingerprint(start)});
  }
 }else{
  report.stale={gateAlreadyBlocks:true,manual:await scratch(page).inputValue()};
 }
 await second.close();
}
async function baselineSerial(id,o){
 const before=await db('read'),draft=(await state()).draft;
 const v1=await out(id,o.id);
 const original=await result(page).locator('pre').first().textContent();
 const large=page.getByRole('dialog',{name:'阅读整体提示词',exact:true});
 await button(result(page),'放大阅读').click();await large.waitFor();
 const same=await large.locator('pre').textContent();
 await button(large,'关闭').click();
 compare('查看放大零写且原文逐字一致',{whole:true,draft:true},
  {whole:v1.text===original&&same===original,draft:fingerprint(before)===await stateHash()});
 await enterEdit('   合成副本正文第一行。\n第二行保留空白。  ');
 const c=await submitCopy();assert.equal(c.reply.ok,true,c.reply.error);
 const selected=(await state()).draft;
 compare('保存新副本保留原文、工作台及独立结果版本',{original:true,version:2,sameDraft:true},
  {original:(await out(id,o.id)).text===original,version:c.reply.data.resultRevision,sameDraft:fingerprint(draft)===fingerprint(selected)});
 const saved=await getReceipt(c.request.operationId,id);
 assert.equal(saved.resultRevision,2);
 await button(result(page),'预览采用正文').click();
 const confirm=page.getByRole('dialog',{name:'确认采用整体正文',exact:true});
 await confirm.waitFor();
 const atPreview=fingerprint((await state()).draft)===fingerprint(selected);
 await button(confirm,'确认采用整体正文').click();
 await need(async()=>Boolean(await last('apply-overall')),'adoption');
 const applied=(await last('apply-overall')).reply;
 assert.equal(applied.ok,true,applied.error);
 const byDraft=(await state()).draft;
 compare('只显式确认才按选定版本写入画面配方',{atPreview:true,after:c.reply.data.text,source:id},
  {atPreview,after:byDraft.prompt,source:byDraft.promptSourceId});
 await button(result(page),'预览撤销本次正文采用').click();
 const undo=page.getByRole('dialog',{name:'确认撤销整体正文',exact:true});
 await button(undo,'确认撤销整体正文').click();
 await need(async()=>Boolean(await last('undo-overall')),'undo acknowledgement');
 assert.equal((await last('undo-overall')).reply.ok,true);
 const end=(await db('read')).tables;
 compare('精确撤销恢复原稿，不增加任务或改原配方',{sameDraft:true,unchangedJobs:true,unchangedRecipes:true},
  {sameDraft:fingerprint((await state()).draft)===fingerprint(draft),unchangedJobs:fingerprint(end.jobs)===fingerprint(before.tables.jobs),
   unchangedRecipes:fingerprint(end.templates)===fingerprint(before.tables.templates)});
 report.final={source:id,outputId:o.id,attempt:o.attempt,operationIds:[c.request.operationId,applied.data.operationId,(await last('undo-overall')).request.operationId]};
}

async function oldStructure(id){
 const aId='d1-legacy-structure',oldId='d1-legacy-no-structure';
 const snap={mode:'reference',batch:'variants',ratio:'3:4',count:1,prompt:'合成冻结',variables:{},preserve:[],sourceId:id,provider:'codex-cli'};
 const sections=[{label:'构图',value:'合成主体靠左，留白居右。'},{label:'光线',value:'柔和窗光，右侧有层次。'},{label:'服饰',value:'落肩外套，内层浅色。'}];
 const job=(jobId,n,analysis)=>({id:jobId,groupId:jobId+'-group',kind:'reverse',status:'done',stage:'done',index:0,createdAt:n,updatedAt:n,resultIds:[],
  snapshot:snap,reversePrompt:jobId===aId?'完整旧反推文本。':'旧档仅有正文。',...(analysis?{analysis}:{})});
 await db('put',{rows:[{table:'jobs',data:job(oldId,2)},{table:'jobs',data:job(aId,3,{imageType:'合成旧结构',sections,variant:'原记录既有同风格变体。'})}]});
 await page.reload();await button(page,'分类反推').waitFor();await monitor();
 const before=await db('read'),first=await state(),d=page.getByRole('dialog',{name:'画面结构分析',exact:true});
 await button(page,'画面结构分析').click();await d.waitFor();
 const names=await d.locator('dt').allTextContents(),values=await d.locator('dd').allTextContents();
 compare('旧结构显示既有顺序、值和变体，查看全表不动',
  {order:sections.map(s=>s.label),values:true,viewStable:true},
  {order:names,values:values.every((txt,i)=>txt.startsWith(sections[i].value)),viewStable:fingerprint(before)===await stateHash()});
 await d.getByText('同风格变体提示词',{exact:true}).click();
 assert.equal(await d.getByText('原记录既有同风格变体。',{exact:true}).isVisible(),true);
 const rows=d.locator('dl>div'),view=d.getByRole('combobox',{name:'分析记录',exact:true});
 assert.equal(await view.locator('option').count(),1);
 assert.equal(await view.inputValue(),aId);
 await button(rows.nth(0),'收录').click();
 await need(async()=>(await state()).prefs.structureNotes?.some(q=>q.label===sections[0].label&&q.value===sections[0].value),'confirmed old section collected');
 const head=(await state()).prefs.structureNotes;
 await rows.nth(1).locator('dd').evaluate(dd=>{
  const text=Array.from(dd.childNodes).find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
  const end=text.textContent.indexOf('，');
  const r=document.createRange();r.setStart(text,0);r.setEnd(text,end);
  window.getSelection().removeAllRanges();window.getSelection().addRange(r);
 });
 await button(rows.nth(1),'收录').click();
 await need(async()=>(await state()).prefs.structureNotes?.some(q=>q.label===sections[1].label&&q.value==='柔和窗光'),'partial collection keeps exact text');
 await button(rows.nth(0),'已收录').click();
 await need(async()=>(await state()).prefs.structureNotes?.length===2,'duplicate read remains two distinct notes');
 const newer=(await state()).prefs.structureNotes,after=await db('read');
 compare('单收、真实选段和重复收录依实际标签与值',
  {ordinary:true,partial:true,dup:1,templateSame:true,jobSame:true,draftSame:true},
  {ordinary:head.length===1&&head[0].value===sections[0].value,partial:newer.some(q=>q.label===sections[1].label&&q.value==='柔和窗光'),
   dup:newer.filter(q=>q.label===sections[0].label&&q.value===sections[0].value).length,
   templateSame:fingerprint(after.tables.templates)===fingerprint(before.tables.templates),jobSame:fingerprint(after.tables.jobs)===fingerprint(before.tables.jobs),
   draftSame:fingerprint((await state()).draft)===fingerprint(first.draft)});
 await button(d,'关闭').click();
 await begin();const picker=region(page).getByRole('combobox',{name:'已有反推记录',exact:true});
 await picker.waitFor();
 await picker.selectOption(oldId);
 const rawBlock=region(page).getByText('旧档仅有正文。',{exact:true});
 await rawBlock.waitFor();
 compare('缺结构的旧反推保留正文和未知元数据，无合成旧结构',
  {text:true,oldSection:false,recipeUnknown:true},
  {text:await rawBlock.isVisible(),oldSection:await region(page).getByText('原任务画面结构',{exact:true}).count()>0,
   recipeUnknown:await region(page).getByText('原配方未记录',{exact:true}).count()>0});
 report.old={jobId:aId,missingRowId:oldId,sections,newer,jobChanged:false,ordinaryExecution:false};
}


async function lateSave(id,o){
 const draft=(await state()).draft,existing=await db('read');
 const sent='首笔明确另存的合成文本。',newText='等回执期间继续手写，新缓冲需要保留。';
 await enterEdit(sent);await page.evaluate(()=>window.d1Journal.hold='save-overall');
 await button(result(page),'保存为副本').click();
 await page.waitForFunction(()=>typeof window.d1Journal.deliver==='function');
 const first=await last('save-overall');
 assert.equal(first.reply.ok,true,first.reply.error);
 const blocked=await scratch(page).isDisabled();
 if(!blocked)await scratch(page).fill(newText);
 await page.evaluate(()=>window.d1Journal.deliver());
 await need(async()=>await result(page).getByRole('status').count()>0,'late save reply consumed');
 const shown=await scratch(page).count()===1?await scratch(page).inputValue():null;
 const after=await db('read');
 const rec=after.tables.meta.find(row=>row.id==='categoryReverse:overall:copies:'+o.id);
 const now=(await state()).draft;
 compare('保存等待期间可以输入时不得清除新增手写',
  {preserved:true,copy:sent,draftSame:true,jobsSame:true},
  {preserved:blocked||shown===newText,copy:rec?.value.find(z=>z.revision===2)?.text??null,draftSame:fingerprint(draft)===fingerprint(now),
   jobsSame:fingerprint(existing.tables.jobs)===fingerprint(after.tables.jobs)});
 report.lateCopy={firstOperation:first.request.operationId,disabled:blocked,scratchAfter:shown,persisted:rec?.value.length};
}
async function duplicateExactSave(id,o){
 const frozen=await out(id,o.id),req={op:'save-overall',outputId:o.id,identity:frozen.identity,resultRevision:1,baseResultRevision:1,
  editedText:'同一次合成保存并发回读。',operationId:'d1-duplicate-the-same-explicit-copy'};
 const a=await Promise.all([call(req),call(req)]);
 const landed=await host({op:'query-operation',operationId:req.operationId,sourceAssetId:id,identity:frozen.identity,resultRevision:2});
 const store=await db('read'),copies=store.tables.meta.find(row=>row.id==='categoryReverse:overall:copies:'+o.id);
 compare('同原号同内容的并发确认收敛为同一副本回执',{successes:2,revision:2,copies:1},
  {successes:a.filter(q=>q.ok).length,revision:landed?.resultRevision,copies:copies?.value.length});
 report.duplicate={result:a.map(q=>({ok:q.ok,error:q.error,resultRevision:q.data?.resultRevision}))};
}


const scopeOne={kind:'single'};
const dt=(op,args={},tab=page)=>ok('draft.target',{request:{op,...args}},tab);
const ident=async id=>(await out(id.source,id.outputId)).identity;
const draftTarget=(draftId,scope=scopeOne)=>({draftId,scope});
const rb=r=>({draftId:r.draftId,scope:r.scope,draftRevision:r.draftRevision});
async function makeDraft(source,name,n){
 const res=await dt('create',{operationId:'d1-create-'+n,name,scope:scopeOne,sourceId:source});
 return draftTarget(res.draftId,res.scope);
}
async function editDraft(t,text,tag,change={kind:'text',text}){
 let d=await dt('read',{target:t});
 const target=rb(d),p=await dt('preview',{target,change});
 await ok('draft.save',{target,previewId:p.previewId,previewDigest:p.previewDigest,operationId:'d1-hand-edit-'+tag});
 return dt('read',{target:t});
}
async function onScopeRead(t,tab){return dt('read',{target:t},tab);}
async function selectD1Target(t){
 const select=result(page).getByRole('combobox',{name:'采用目标草稿',exact:true});
 await select.locator('option[value="'+t.draftId+'"]').waitFor({state:'attached'});
 await select.selectOption(t.draftId);
 await result(page).getByText(new RegExp('当前目标 '+t.draftId)).waitFor();
}
async function waitBody(tab=page){
 await need(async()=>{const x=await last('read-overall',tab);return x?.reply.ok===true&&typeof x.reply.data?.text==='string';},'current overall disclosure loaded');
 return result(tab).locator('pre').first().textContent();
}
async function explicitTarget(id,o,gates){
 const a=await makeDraft(id,'独审同图 A','a'),b=await makeDraft(id,'独审同图 B','b');
 const aText=gates==='long-body'?['  长原文首行','保留原文'.repeat(7600),'尾行及空白。  '].join(String.fromCharCode(10)):'已存在的 P06 手写句，采用时须仍在。';
 const aStart=await editDraft(a,aText,'a'),bStart=await editDraft(b,'同图 B 的另一条正文。','b');
 if(gates==='locked'){
  await editDraft(a,'','lock',{kind:'lock',locked:true});
  await choose();await waitBody();await selectD1Target(a);
  const before=await stateHash();
  await button(result(page),'预览采用正文').click();
  await need(async()=>Boolean(await last('preview-apply-overall')),'locked sheet authority');
  const x=await last('preview-apply-overall');
  compare('P06 目标明确锁定时拒绝整体采用且不写',
   {accepted:false,reason:'LOCKED',unchanged:true},
   {accepted:x.reply.ok,reason:x.reply.error,unchanged:before===await stateHash()});
  return;
 }
 await choose();let v1=await waitBody();
 if(gates==='lost-copy'||gates==='saved-receipt-copy'||gates==='settled-from-lost'||gates==='old-journal'){
  await enterEdit('采用 v2 时丢回包的合成正文。');
  const c=await submitCopy();assert.equal(c.reply.ok,true,c.reply.error);
  v1=(await bodyAt(2)).reply.data.text;
 }
 const modelStamp=(await db('read')).tables.jobs;
 await selectD1Target(a);
 const initial=await stateHash();
 await button(result(page),'预览采用正文').click();
 let d=page.getByRole('dialog',{name:'确认采用整体正文',exact:true});await d.waitFor();
 const p=await last('preview-apply-overall');
 assert.equal(p.reply.ok,true,p.reply.error);
 compare('整体正文只为显式选中的同图 P06 草稿预览，预览不落库',
  {draft:a.draftId,scope:scopeOne,beforeDigest:sha(aText),merge:true,unchanged:true},
  {draft:p.request.target.draftId,scope:p.request.target.scope,beforeDigest:sha(p.reply.data.before),
   merge:p.reply.data.after.includes(aText)&&p.reply.data.after.includes(v1),unchanged:initial===await stateHash()});

 if(gates==='view-right'){
  await button(d,'关闭').click();
  await need(async()=>Boolean(await last('invalidate-overall')),'old diff is explicitly closed');
  const row=(await db('read')).tables.meta.find(x=>x.id==='category-reverse:grant:'+o.id);
  const rights=row.value.overallRights.map(right=>right.resultRevision===1
   ? {...right,purposes:right.purposes.filter(purpose=>purpose!=='view')}
   : right);
  assert.ok(rights[0].purposes.includes('adopt'));
  await db('put',{rows:[{table:'meta',data:{...row,value:{...row.value,grantRevision:row.value.grantRevision+1,overallRights:rights}}}]});
  const revoked=await stateHash();
  const next=await call({...p.request,intentId:String(Number(p.request.intentId)+1)});
  compare('已撤回本版查看权时，保留采用用途仍不能获取草稿差异',
   {rejected:true,empty:true,safe:true},
   {rejected:!next.ok,empty:next.data==null,safe:revoked===await stateHash()});
  await result(page).getByText('此版正文受限或尚未读取',{exact:true}).waitFor();
  compare('展开的整体正文刷新后清除，采用入口关闭',
   {disabled:true,cleared:true},{disabled:await button(result(page),'预览采用正文').isDisabled(),cleared:await result(page).locator('pre').first().textContent()==='此版正文受限或尚未读取'});
  return;
 }
 if(gates==='cancel'){
  await button(d,'关闭').click();
  await need(async()=>Boolean(await last('invalidate-overall')),'actual cancel invalidates this host intent');
  compare('取消当前整体采用疑义全库零写',{unchanged:true,commit:0},{unchanged:initial===await stateHash(),commit:(await readRows('apply-overall')).length});
  return;
 }
 if(gates==='abort'){
  const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  await worker.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;globalThis.d1Aborted=false;
   IDBObjectStore.prototype.put=function(row,...args){
    const request=put.call(this,row,...args);
    if(this.name==='meta'&&row?.id?.startsWith('categoryReverse:overall:operation:')){
     IDBObjectStore.prototype.put=put;
     request.addEventListener('success',()=>{globalThis.d1Aborted=true;this.transaction.abort();},{once:true});
    }
    return request;
   };
  });
  await button(d,'确认采用整体正文').click();
  await need(async()=>Boolean(await last('apply-overall')),'aborted reply');
  const event=await last('apply-overall');
  const dropped=await host({op:'query-operation',operationId:event.request.operationId,identity:event.request.identity,resultRevision:event.request.resultRevision,target:event.request.target,sourceAssetId:id});
  compare('真实整体操作收据写请求成功后中止，全表回滚',
   {aborted:true,accepted:false,noReceipt:true,same:true},{aborted:await worker.evaluate(()=>globalThis.d1Aborted),accepted:event.reply.ok,noReceipt:dropped==null,same:initial===await stateHash()});
  report.aborted={error:event.reply.error,errorCode:event.reply.errorCode};
  return;
 }

 if(gates==='lost-apply'||gates==='lost-copy'||gates==='settled-from-lost')await page.evaluate(()=>window.d1Journal.drop='apply-overall');

 await button(d,'确认采用整体正文').click();
 await need(async()=>Boolean(await last('apply-overall')),'actual adoption reply');
 const q=await last('apply-overall');assert.equal(q.reply.ok,true,q.reply.error);
 const saved=q.reply.data;
 report.adopted={op:saved.op,receiptId:saved.receiptId,target:saved.target,changed:saved.changed};
 if(gates==='joint-retention'){
  const added=await dt('read',{target:a});
  const sourceRevision=p.request.identity.sourceRevision;
  const archive=await ok('backup.export',{scope:{type:'all'}});
  const chunks=[];
  try{
   for(let offset=0;offset<archive.total;){
    const chunk=await ok('backup.downloadChunk',{token:archive.token,offset,length:32768});
    chunks.push(Buffer.from(chunk.data,'base64'));offset=chunk.nextOffset;
   }
  }finally{await ok('backup.release',{token:archive.token});}
  const {unzipSync,strFromU8}=createRequire(join(proof.source,'package.json'))('fflate');
  const zip=Buffer.concat(chunks);
  const files=unzipSync(zip),json=strFromU8(files['manifest.json']);
  const manifest=JSON.parse(json);
  compare('同一工作台完成 P03→P06 采用后，真实 ZIP 保留原资产闭包，不携带整体授权和原操作号',
   {adopted:true,asset:true,receipt:false,overallAuthorities:false,ordinaryJobs:0},
   {adopted:added.text.includes(v1)&&added.text.includes(aText),asset:manifest.assets.some(entry=>(entry.id??entry.meta?.id)===id),
    receipt:json.includes(saved.operationId),overallAuthorities:/categoryReverse:overall:|category-reverse:grant:/u.test(json),ordinaryJobs:manifest.jobs.length});
  const original=await db('read');
  await ok('asset.update',{ids:[id],patch:{deletedAt:true}});
  const recycled=await db('read'),recycledHash=await stateHash();
  const purge=await rpc('asset.purge',{id});
  const phase=await call({op:'read-overall',identity:q.request.identity,resultRevision:q.request.resultRevision,purpose:'view'});
  const receipt=await call({op:'query-operation',operationId:saved.operationId,target:saved.target,identity:q.request.identity,resultRevision:q.request.resultRevision,sourceAssetId:id});
  const final=await db('read');
  const find=(record,table)=>record.tables[table].find(item=>item.id===id);
  compare('回收主图后同一原稿、旧整体回执与物理清除遵守各自持久守卫',
   {trashed:true,purgeDenied:true,resultHidden:true,receiptHidden:true,unchanged:true,image:true,sourceFrozen:true},
   {trashed:!!find(recycled,'assets')?.deletedAt,purgeDenied:!purge.ok&&/仍被.+引用/u.test(purge.error),
    resultHidden:!phase.ok&&phase.data==null,receiptHidden:receipt.data==null,unchanged:recycledHash===await stateHash(),
    image:fingerprint(find(final,'images'))===fingerprint(find(original,'images')),
    sourceFrozen:find(final,'images')?.blob===sourceRevision});
  await ok('asset.update',{ids:[id],patch:{deletedAt:false}});
  const src=await dt('read',{target:a}),peer=await dt('read',{target:b});
  compare('恢复原图后 P06 同图两稿保持各自正文及原版修订',
   {a:added.text,ar:added.draftRevision,b:bStart.text,br:bStart.draftRevision},
   {a:src.text,ar:src.draftRevision,b:peer.text,br:peer.draftRevision});
  report.joint={source:id,zipSha256:sha(zip),originalReceipt:saved.operationId,recycledError:purge.error,exportVersion:manifest.version??manifest.schemaVersion};
  return;
 }


 if(gates==='old-journal'){
  const op=q.request.operationId;
  await need(async()=>await result(page).getByText('采用回执 '+op,{exact:true}).count()>0,'settled before old journal compatibility');
  await page.evaluate(id=>{
   for(const key of Object.keys(localStorage).filter(k=>k.startsWith('yingzuo.category-reverse-receipt.'))){
    const rows=JSON.parse(localStorage.getItem(key));
    if(!rows.some(row=>row.operationId===id))continue;
    localStorage.setItem(key,JSON.stringify(rows.map(row=>row.operationId===id?{operationId:row.operationId,op:row.op}:row)));
    return;
   }
   throw Error('Missing receipt in local journal');
  },op);
  const prior=await stateHash();
  await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();
  const lookup=()=>result(page).getByRole('button',{name:'查看正文回执 '+op.slice(0,8),exact:true});
  await result(page).getByRole('combobox',{name:'正文版本',exact:true}).selectOption('2');await bodyAt(2);
  await selectD1Target(b);
  await lookup().click();
  await need(async()=>Boolean(await last('query-operation')),'old stored entry does not bypass exact wrong draft');
  const wrong=await last('query-operation');
  compare('旧条目手动选中 v2 后，同图错稿仍无法取得回执',
   {version:2,wrongTarget:b.draftId,empty:true,unchanged:true},
   {version:wrong.request.resultRevision,wrongTarget:wrong.request.target.draftId,empty:wrong.reply.data==null,unchanged:prior===await stateHash()});
  await selectD1Target(a);await lookup().click();
  await need(async()=>(await readRows('query-operation')).length===2,'legacy missing revision can be resolved by selecting true version');
  const actual=await last('query-operation');
  compare('缺版号的旧历史记录可手动选版取回当前有权的真实回执',
   {version:2,receipt:op,unchanged:true},{version:actual.request.resultRevision,receipt:actual.reply.data?.receiptId,unchanged:prior===await stateHash()});
  await need(async()=>await result(page).getByText('采用回执 '+op,{exact:true}).count()>0,'old record receipt refreshed before restart');
  await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();await selectD1Target(a);
  await lookup().click();
  await need(async()=>Boolean(await last('query-operation')),'verified old journal fills real v2');
  const hydrated=await last('query-operation');
  compare('旧日志经权威查回后补真实版本，默认 v1 重开仍按 v2 复查',
   {version:2,receipt:op,unchanged:true},
   {version:hydrated.request.resultRevision,receipt:hydrated.reply.data?.receiptId,unchanged:prior===await stateHash()});
  return;
 }
 if(gates==='saved-receipt-copy'){
  const op=q.request.operationId;
  assert.equal(saved.resultRevision,2);
  await need(async()=>await result(page).getByText('采用回执 '+op,{exact:true}).count()>0,'settled original receipt before refresh');
  const landed=await stateHash();
  await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();await selectD1Target(a);
  const recover=result(page).getByRole('button',{name:'查看正文回执 '+op.slice(0,8),exact:true});
  await recover.waitFor();await recover.click();
  await need(async()=>Boolean(await last('query-operation')),'read settled v2 receipt through visible receipt list');
  const queried=await last('query-operation');
  compare('已收到的 v2 采用回执重开后可直接按原号复查，不猜默认版本',
   {queryVersion:2,receipt:op,noWrite:true,noResend:true},
   {queryVersion:queried.request.resultRevision,receipt:queried.reply.data?.receiptId,noWrite:landed===await stateHash(),
    noResend:(await readRows('apply-overall')).length===0});
  let manualControl;
  if(!queried.reply.data&&queried.request.resultRevision!==2){
   await result(page).getByRole('combobox',{name:'正文版本',exact:true}).selectOption('2');
   await bodyAt(2);
   await recover.click();
   await need(async()=>(await readRows('query-operation')).length>1,'retry after manually selecting v2');
   const picked=await last('query-operation');
   manualControl=picked.reply.data?.receiptId===op&&picked.request.resultRevision===2;
  }
  report.savedCopyReceipt={version:saved.resultRevision,firstQuery:queried.request.resultRevision,manualControl};
  if(queried.reply.data?.receiptId===op){
   const receiptMarker=await page.evaluate(id=>Object.keys(localStorage).filter(k=>k.startsWith('yingzuo.category-reverse-receipt.')).flatMap(k=>JSON.parse(localStorage.getItem(k))).find(r=>r.operationId===id),op);
   compare('已结算历史记录只保留该原号的方法和确切版号',
    {op,version:2,fields:['op','operationId','resultRevision']},{op:receiptMarker?.operationId,version:receiptMarker?.resultRevision,fields:Object.keys(receiptMarker??{}).sort()});
   await button(result(page),'预览撤销本次正文采用').click();
   const dialog=page.getByRole('dialog',{name:'确认撤销整体正文',exact:true});
   await button(dialog,'确认撤销整体正文').click();
   await need(async()=>Boolean(await last('undo-overall')),'settled receipt exact actual undo');
   const undo=await last('undo-overall');
   compare('已结算历史回执直接精确撤销，原手写回到采用前',
    {preview:2,confirmed:2,body:aText,ok:true},{preview:(await last('preview-undo-overall')).request.resultRevision,
    confirmed:undo.request.resultRevision,body:(await dt('read',{target:a})).text,ok:undo.reply.ok});
   assert.equal(undo.reply.ok,true,undo.reply.error);
   const undoId=undo.request.operationId,stateAfterUndo=await stateHash();
   await need(async()=>await result(page).getByRole('button',{name:'查看正文回执 '+undoId.slice(0,8),exact:true}).count()>0,'settled undo receipt before refresh');
   await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();await selectD1Target(a);
   await result(page).getByRole('button',{name:'查看正文回执 '+undoId.slice(0,8),exact:true}).click();
   await need(async()=>Boolean(await last('query-operation')),'settled undo query fresh window');
   const undoQuery=await last('query-operation');
   compare('已结算撤销回执再次重开也按原 v2 只读查询',
    {version:2,receipt:undoId,changed:false,reissued:false},
    {version:undoQuery.request.resultRevision,receipt:undoQuery.reply.data?.receiptId,changed:stateAfterUndo!==await stateHash(),
     reissued:(await readRows('undo-overall')).length>0});
  }

  return;
 }


 if(gates==='lost-apply'||gates==='lost-copy'||gates==='settled-from-lost'){
  const landed=await stateHash(),op=q.request.operationId;
  await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();await selectD1Target(a);
  const recover=result(page).getByRole('button',{name:'核对原正文操作 '+op.slice(0,8),exact:true});
  await recover.waitFor();await recover.click();
  await need(async()=>Boolean(await last('query-operation')),'read original adoption after lost reply');
  const queried=await last('query-operation');
  compare('采用确认丢回包，刷新按同源原稿回读且保持七表',
   {receipt:saved.receiptId,state:true,newWrites:0,target:a.draftId},
   {receipt:queried.reply.data?.receiptId,state:landed===await stateHash(),
    newWrites:(await readRows('apply-overall')).length,target:queried.reply.data?.target?.draftId});

  if(gates==='settled-from-lost'){
   await need(async()=>await result(page).getByRole('button',{name:'查看正文回执 '+op.slice(0,8),exact:true}).count()>0,'settled marker after recovery');
   const before=await stateHash();
   await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();await waitBody();await selectD1Target(a);
   await result(page).getByRole('button',{name:'查看正文回执 '+op.slice(0,8),exact:true}).click();
   await need(async()=>Boolean(await last('query-operation')),'second restart after pending recovery');
   const settled=await last('query-operation');
   compare('丢回包首次查回后再次重开仍按同一 v2 原号查回',
    {version:2,receipt:saved.receiptId,same:true,noResend:true},
    {version:settled.request.resultRevision,receipt:settled.reply.data?.receiptId,same:before===await stateHash(),
     noResend:(await readRows('apply-overall')).length===0});
  }
  if(gates==='lost-copy'){
   await button(result(page),'预览撤销本次正文采用').click();
   await need(async()=>Boolean(await last('preview-undo-overall')),'actual recovered copy undo preview');
   const p=await last('preview-undo-overall');
   const noChangeBefore=landed===await stateHash();
   let undoVersion,restored=false;
   if(p.reply.ok){
    const d=page.getByRole('dialog',{name:'确认撤销整体正文',exact:true});
    await button(d,'确认撤销整体正文').click();
    await need(async()=>Boolean(await last('undo-overall')),'actual recovered copy undo confirm');
    const undo=await last('undo-overall');
    undoVersion=undo.request.resultRevision;
    restored=undo.reply.ok&&(await dt('read',{target:a})).text===aText;
   }
   compare('刷新恢复的 v2 原号仍可撤销原 v2 并恢复原手写',
    {readVersion:2,previewVersion:2,undoVersion:2,noChangeBefore:true,restored:true},
    {readVersion:queried.request.resultRevision,previewVersion:p.request.resultRevision,undoVersion,noChangeBefore,restored});
   report.lostCopy={query:queried.request.resultRevision,preview:p.request.resultRevision,error:p.reply.error};
  }
  return;
 }

 const peer=await context.newPage();await peer.goto(address+'?standalone=1');
 await button(peer,'分类反推').waitFor();
 const aDone=await onScopeRead(a,peer),bDone=await onScopeRead(b,peer);
 const otherReceipt=await host({op:'query-operation',operationId:saved.operationId,identity:q.request.identity,
  resultRevision:q.request.resultRevision,target:rb(bDone),sourceAssetId:id},peer);
 compare('同图不同稿的正常回执读取不会串用另一稿',null,otherReceipt);
 const rawBodyKeys=['before','after','text','draftText','prompt'];
 compare('确认只写同图 A，回执无正文，B 和普通 Job 保持',
  {draftId:a.draftId,revision:aStart.draftRevision+1,bodyAbsent:true,text:true,bUnchanged:true,jobsUnchanged:true},
  {draftId:saved.target.draftId,revision:aDone.draftRevision,bodyAbsent:rawBodyKeys.every(k=>!(k in saved)),text:aDone.text===p.reply.data.after,
   bUnchanged:fingerprint(bDone)===fingerprint(bStart),jobsUnchanged:fingerprint((await db('read')).tables.jobs)===fingerprint(modelStamp)});
 if(gates==='hand-edit'){
  const manual=await editDraft(a,'覆盖为后写的专用手稿。','later');
  await button(result(page),'预览撤销本次正文采用').click();
  await need(async()=>Boolean(await last('preview-undo-overall')),'later hand edit rejection');
  const failed=await last('preview-undo-overall');
  compare('后继手改后原撤销预览拒绝且保持两稿',
   {ok:false,latest:manual.text,latestRev:manual.draftRevision,bRev:bStart.draftRevision},
   {ok:failed.reply.ok,latest:(await onScopeRead(a,peer)).text,latestRev:(await onScopeRead(a,peer)).draftRevision,bRev:(await onScopeRead(b,peer)).draftRevision});
  await peer.close();return;
 }
 const undoButton=button(result(page),'预览撤销本次正文采用');
 if(!await undoButton.isVisible()){
  const receiptButton=button(result(page),'查看正文回执 '+saved.operationId.slice(0,8));
  await receiptButton.waitFor();
  const picker=result(page).getByRole('combobox',{name:'采用目标草稿',exact:true});
  if(await picker.inputValue()!==a.draftId)await selectD1Target(a);
  await receiptButton.click();
  await need(async()=>Boolean(await last('query-operation')),'historical adoption receipt restored in the real panel');
  const restoredReceipt=await last('query-operation');
  assert.equal(restoredReceipt.reply.data?.receiptId,saved.receiptId,restoredReceipt.reply.error);
 }
 await button(result(page),'预览撤销本次正文采用').click();
 await need(async()=>Boolean(await last('preview-undo-overall')),'undo preview');
 const preview=await last('preview-undo-overall');
 report.undoPreview={reply:preview.reply,request:preview.request,appliedTarget:saved.target};
 assert.equal(preview.reply.ok,true,preview.reply.error);
 d=page.getByRole('dialog',{name:'确认撤销整体正文',exact:true});
 await d.waitFor();await button(d,'确认撤销整体正文').click();
 await need(async()=>Boolean(await last('undo-overall')),'undo reply');
 const undo=await last('undo-overall');assert.equal(undo.reply.ok,true,undo.reply.error);
 const restored=await onScopeRead(a,peer);
 compare('原号撤销只恢复合成原稿，另一稿及两次冻结保持',
  {restored:sha(aText),currentRevision:aStart.draftRevision+2,bUnchanged:true,modelUnchanged:true,outputId:o.id},
  {restored:sha(restored.text),currentRevision:restored.draftRevision,bUnchanged:fingerprint(await onScopeRead(b,peer))===fingerprint(bStart),
   modelUnchanged:fingerprint((await db('read')).tables.jobs)===fingerprint(modelStamp),
   outputId:undo.reply.data.identity?.outputId});
 report.explicitTarget={adopted:rb(aDone),original:rb(aStart),restore:rb(restored),second:rb(bDone),operations:[q.request.operationId,undo.request.operationId]};
 await peer.close();
}
async function lostSave(id,o){
 const remembered='真实合成副本另存后的丢回包测试。';
 await enterEdit(remembered);
 await page.evaluate(()=>window.d1Journal.drop='save-overall');
 const first=await submitCopy();
 assert.equal(first.reply.ok,true,first.reply.error);
 const stable=await stateHash(),op=first.request.operationId;
 await page.reload();await button(page,'分类反推').waitFor();await monitor();await begin();await choose();
 const recover=result(page).getByRole('button',{name:'核对原正文操作 '+op.slice(0,8),exact:true});
 await recover.waitFor();await recover.click();
 await need(async()=>Boolean(await last('query-operation')),'read the actual original operation receipt');
 const replay=await last('query-operation');
 await need(async()=>await result(page).getByRole('status').count()>0,'known or unknown receipt announced');
 compare('另存丢回包从原选择恢复实际新版本，不重复写',
  {operation:op,revision:2,done:true,zeroNew:true,stable:true},
  {operation:replay.reply.data?.operationId,revision:replay.reply.data?.resultRevision,done:await recover.count()===0,
   zeroNew:(await readRows('save-overall')).length===0,stable:stable===await stateHash()});
 report.saveRecovery={originalVersion:first.request.resultRevision,persisted:first.reply.data?.resultRevision,queryVersion:replay.request.resultRevision,
  replyOK:replay.reply.ok,found:replay.reply.data?.operationId??null};
}


async function clipSpy(){
 await page.evaluate(()=>{
  window.d1Clipboard=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.d1Clipboard.push(text)}});
 });
}
const clipList=()=>page.evaluate(()=>window.d1Clipboard.slice());
async function bodyAt(versionNumber,tab=page){
 await need(async()=> (await readRows('read-overall',tab)).some(e=>e.request.resultRevision===versionNumber&&e.request.purpose==='view'&&e.reply.ok),
  'read selected version '+versionNumber);
 const events=(await readRows('read-overall',tab)).filter(e=>e.request.resultRevision===versionNumber&&e.request.purpose==='view'&&e.reply.ok);
 const entry=events.at(-1);
 await need(async()=> await result(tab).locator('pre').first().textContent()===entry.reply.data.text,'visible selected version '+versionNumber);
 return entry;
}
async function versionRights(id,o){
 const initial=await bodyAt(1);const base=initial.reply.data.text;
 assert.equal(initial.request.identity.outputId,o.id);
 await clipSpy();await button(result(page),'复制正文').click();
 await need(async()=>(await clipList()).length===1,'original explicitly granted copy');
 const original=(await readRows('read-overall')).filter(x=>x.request.purpose==='copy').at(-1);
 assert.equal(original.request.resultRevision,1);
 await enterEdit(base);
 const saved=await submitCopy();assert.equal(saved.reply.ok,true,saved.reply.error);
 assert.equal(saved.reply.data.resultRevision,2);
 const next=await bodyAt(2),before=await stateHash();
 const q={...next.request,purpose:'copy'};
 const sameOperation=await call(q);
 const copyCurrent=button(result(page),'复制正文');
 if(await copyCurrent.isEnabled())await copyCurrent.click();
 const change=(await clipList()).length;
 compare('内容相同但副本版本独立，另存不授予剪贴板权限',
  {bodyEqual:true,writeDenied:true,payloadNone:true,clipboard:1,stateSame:true,receiptHasNoText:true},
  {bodyEqual:next.reply.data.text===base,writeDenied:!sameOperation.ok,payloadNone:sameOperation.data===null||sameOperation.data===undefined,
   clipboard:change,stateSame:before===await stateHash(),receiptHasNoText:!('text' in saved.reply.data)});
 if(sameOperation.ok)return;
 const row=(await db('read')).tables.meta.find(x=>x.id==='category-reverse:grant:'+o.id);
 assert.ok(row?.value?.overallRights);
 const fresh={...row,value:{...row.value,grantRevision:row.value.grantRevision+1,overallRights:row.value.overallRights.map(right=>
  right.resultRevision===2?{...right,purposes:[...new Set([...right.purposes,'copy'])]}:right)}};
 await db('put',{rows:[{table:'meta',data:fresh}]});
 const more=await host(q);
 compare('独立为 v2 授权后只返回所选版正文载荷',{only:['text'],sameText:true},{only:Object.keys(more).sort(),sameText:more.text===base});
 report.disclosure={original:original.request,version2:next.request,copyPayloadKeys:Object.keys(more).sort()};
}

async function main(){
 report.variant=proof.variant??'stock';
 await page.goto(address+'?standalone=1');await button(page,'分类反推').waitFor();
 const id=await add('隔离 D1 合成样片','#695785',true);
 if(flags.includes('legacy-structure-only')){await oldStructure(id);return;}
 await ok('portraitLook.open',{schema:2});
 await page.reload();await button(page,'分类反推').waitFor();await monitor();
 await begin();await region(page).waitFor();
 if(!proof.variant){
  const before=await stateHash();
  await modal.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await preflight();await modal.getByText('当前不可派发',{exact:true}).waitFor();
  compare('原样无登记通道时整体只预检且全表保持',
   {dispatch:false,budget:null,noWrites:true}, {dispatch:(await last('preview')).reply.data.canDispatch,budget:(await last('preview')).reply.data.totalCost,noWrites:before===await stateHash()});
  return;
 }
 const o=await generate();
 if(flags.includes('modern-target')){await explicitTarget(id,o,flags[1]);return;}
 await choose();
 if(flags.includes('version-rights-only')){await versionRights(id,o);return;}
 if(flags.includes('lost-save-only')){await lostSave(id,o);return;}
 if(flags.includes('late-save-only')){await lateSave(id,o);return;}
 if(flags.includes('duplicate-only')){await duplicateExactSave(id,o);return;}
 if(flags.includes('stale-only')){await baselineStale(id,o);return;}
 await baselineSerial(id,o);
}
try{
 await main();
 if(report.requests.length||report.pageErrors.length||Object.values(report.cases).some(row=>!row.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=2;}
finally{await context.close();await writeFile(join(root,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(join(root,'report.json'));}



















