import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';

const [extension,out]=process.argv.slice(2);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
await mkdir(out,{recursive:true});
const run=await mkdtemp(join(resolve(out),'s3-')),mount=join(run,'extension');
await cp(resolve(extension),mount,{recursive:true});
const manifest=JSON.parse(await readFile(join(mount,'manifest.json')));
const worker=await readFile(join(mount,manifest.background.service_worker));
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
manifest.background.service_worker='isolated-'+sha(worker).slice(0,16)+'.js';
await writeFile(join(mount,manifest.background.service_worker),worker);
await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const browser=await chromium.launchPersistentContext(join(run,'profile'),{executablePath:process.env.CHROMIUM_PATH,headless:true,
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
const report={worker:sha(worker),ui:sha(await readFile(join(mount,'ui.js'))),version:browser.browser().version(),errors:[],external:[]};
try{
 await browser.route(/^https?:/,r=>{report.external.push(new URL(r.request().url()).origin);return r.abort();});
 const page=await browser.newPage();page.setDefaultTimeout(9000);page.on('pageerror',e=>report.errors.push(e.message));
 const id=[...sha(Buffer.from(manifest.key,'base64')).slice(0,32)].map(c=>'abcdefghijklmnop'[parseInt(c,16)]).join('');
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 await button('创作草稿').waitFor();
 const send=(op,args={})=>page.evaluate(([op,args])=>chrome.runtime.sendMessage({portraitStudio:1,op,...args}),[op,args]);
 const ok=async(op,args)=>{const r=await send(op,args);assert.ok(r.ok,r.error);return r.data;};
 const source=await ok('asset.add',{name:'S3合成',setDraft:true,dataUrl:await page.evaluate(()=>document.createElement('canvas').toDataURL())});
const sName='S3 独审未同步配方';
 const original='P06_S3_EXACT_ORIGINAL_497';
 const replacement='P06_S3_UNAPPROVED_NEW_830';
 const t=await ok('template.save',{template:{kind:'generation',name:sName,instruction:original,
   preserve:[],change:[],variables:[],mode:'prompt',count:1,batch:'variants',ratio:'auto',identityStrategy:'none'}});
 const standardUrl='chrome-extension://'+id+'/index.html';
 await page.goto(standardUrl);
 await page.getByLabel('本次生图配方').waitFor();
 await page.getByLabel('本次生图配方').selectOption(t.id);
 let selectedLegacy;
 for(let attempt=0;attempt<60;attempt++){
  selectedLegacy=(await ok('state')).draft;
  if(selectedLegacy.inputs?.generationRecipeId===t.id)break;
  await new Promise(resolve=>setTimeout(resolve,125));
 }
 assert.ok(selectedLegacy.inputs,'original workbench selection never persisted');
 assert.equal(selectedLegacy.inputs.generationRecipeId,t.id);
 assert.equal(selectedLegacy.inputs.recipe,true);
 if(['nonempty','cleared'].includes(process.env.LEGACY_PANEL)){
  const input=page.getByRole('textbox',{name:'创作提示词',exact:true});
  await input.fill('旧工作台确有原文 S3-214');await input.press('Tab');
  for(let attempt=0;attempt<60;attempt++){
   selectedLegacy=(await ok('state')).draft;
   if(selectedLegacy.prompt==='旧工作台确有原文 S3-214')break;
   await new Promise(resolve=>setTimeout(resolve,125));
  }
  assert.equal(selectedLegacy.prompt,'旧工作台确有原文 S3-214');
  if(process.env.LEGACY_PANEL==='cleared'){
   await input.fill('');await input.press('Tab');
   for(let attempt=0;attempt<60;attempt++){
    selectedLegacy=(await ok('state')).draft;
    if(Object.hasOwn(selectedLegacy,'prompt')&&selectedLegacy.prompt==='')break;
    await new Promise(resolve=>setTimeout(resolve,125));
   }
   assert.equal(selectedLegacy.prompt,'');assert.equal(selectedLegacy.promptEdited,true);
  }
 }
 report.legacyHostPrompt={hasOwnPrompt:Object.hasOwn(selectedLegacy,'prompt'),text:selectedLegacy.prompt??null};
 await page.goto(standardUrl+'?standalone=1');
 await button('创作草稿').waitFor();
 await button('创作草稿').click();await page.getByLabel('草稿名称').fill('S3 独审无段落投影');await button('新建草稿').click();
 const select=page.getByLabel('打开草稿');
 await page.waitForFunction(()=>document.querySelector('select[aria-label="打开草稿"]')?.value||[...document.querySelectorAll('select')].some(s=>s.selectedOptions[0]?.textContent.includes('S3 独审无段落投影')));
 const target={draftId:await select.inputValue(),scope:{kind:'single'}};
 const read=()=>ok('draft.target',{request:{op:'read',target}});
 const v=await read();assert.equal(v.sourceId,source.id);
 assert.ok(!v.editor.paragraphs.some(p=>p.source.kind==='recipe'));
 const captured={...target,draftRevision:v.draftRevision};
 const output=()=>send('draft.target',{request:{op:'output',target:captured}});
 const before=await output();
 const count=(txt,needle)=>txt?.split(needle).length-1||0;
 const firstSync=await send('draft.target',{request:{op:'preview',target:captured,change:{kind:'paragraph',intent:{action:'syncRecipe'}}}});
 assert.deepEqual(await read(),v);
 await button('查看段落').click();
 await button('查看本地有效正文').click();
 const label=page.getByLabel('本地有效正文',{exact:true});
 await page.waitForFunction(()=>!!document.querySelector('pre[aria-label="本地有效正文"]')?.textContent?.trim());
 const blockedLabel=await label.textContent();
 await page.keyboard.press('Escape');
 await page.getByRole('dialog',{name:'创作草稿',exact:true}).waitFor({state:'hidden'});
 await page.getByText('配方、参考与生成设置',{exact:true}).click();
 await button('配方库').click();
 const library=page.getByRole('dialog',{name:'方案库',exact:true});
 await library.getByRole('button',{name:'生图配方',exact:true}).click();
 const recipeTile=library.locator('.template-tile').filter({has:page.getByRole('heading',{name:new RegExp(t.name)})});
 const attempts=[];
 const authority=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta','readonly'),q=tx.objectStore('meta').get('portraitLook:workbench:v2');
    tx.oncomplete=()=>{const ledger=q.result?.value;db.close();resolve({adoptedRecipe:ledger?.adoptedRecipe,selectedRecipe:ledger?.draft.inputs?.generationRecipeId});};
    tx.onabort=()=>reject(tx.error);};
  open.onerror=()=>reject(open.error);
 }));
 {
  const initialDraft=(await ok('state')).draft;
  const initialAuthority=await authority();
  await recipeTile.getByRole('button',{name:'使用这套',exact:true}).click();
  const cancelDialog=page.getByRole('dialog',{name:'确认采用指定方案版本',exact:true});
  await cancelDialog.getByRole('button',{name:'取消采用',exact:true}).click();
  assert.deepEqual(await authority(),initialAuthority);
  assert.deepEqual((await ok('state')).draft,initialDraft);
  report.openAndCancelZeroWrites=true;
 }
 let followedUI=false;
 for(let index=0;index<2;index++){
  await recipeTile.getByRole('button',{name:'使用这套',exact:true}).click();
  const confirmation=page.getByRole('dialog',{name:'确认采用指定方案版本',exact:true});
  const before=(await ok('state')).draft;
  const beforeAuthority=await authority();
  await confirmation.getByRole('button',{name:'采用此版本',exact:true}).click();
  let issue=null;
  for(let tick=0;tick<50;tick++){
   if(!await confirmation.isVisible())break;
   const alert=confirmation.getByRole('alert');if(await alert.isVisible()){issue=await alert.textContent();break;}
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  const afterAuthority=await authority();
  const after=(await ok('state')).draft;
  attempts.push({issue,beforeAuthority,afterAuthority,draftBeforeEqualsAfter:JSON.stringify(before)===JSON.stringify(after)});
  if(afterAuthority.adoptedRecipe?.version===t.version){followedUI=true;break;}
  if(await confirmation.isVisible())await confirmation.getByRole('button',{name:'取消采用',exact:true}).click();
 }
 if(!followedUI){if(await library.isVisible())await page.keyboard.press('Escape');}
 await button('创作草稿').click();
 await read();
 const uiOutput=await output();
 if(!followedUI){
  const adoption=await ok('template.adoptExact',{identity:{id:t.id,version:t.version,kind:'generation'},expectedDraft:(await ok('state')).draft});
  assert.equal(adoption.inputs.generationRecipeId,t.id);
 }
 const explicit=await output();
 assert.equal(explicit.ok,true,explicit.error);
 assert.equal(count(explicit.data?.compiled,original),1);
 const persistedAfterUI=(await ok('state')).draft;
 const afterLegacyPrompt={hasOwnPrompt:Object.hasOwn(persistedAfterUI,'prompt'),text:persistedAfterUI.prompt??null,edited:persistedAfterUI.promptEdited??null};
 assert.equal(afterLegacyPrompt.hasOwnPrompt,report.legacyHostPrompt.hasOwnPrompt);
 assert.equal(afterLegacyPrompt.text,report.legacyHostPrompt.text);
 report.afterLegacyPrompt=afterLegacyPrompt;
 if(process.env.LEGACY_PANEL==='cleared')assert.equal(afterLegacyPrompt.edited,true);
 report.actualOutputLabel=blockedLabel;
 report.sameRecipeReadoptedViaNormalLibraryUI=followedUI;
 report.normalLibraryAttempts=attempts;
 report.outputImmediatelyAfterNormalLibrary=uiOutput.ok?'compiled':uiOutput.error;
 assert.equal((await ok('state')).jobs.length,0);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 Object.assign(report,{revision:process.env.REVIEW_SHA,priorWorkbenchSelectionPersisted:true,legacyRecipeId:t.id,legacyParticipation:true,
   legacyOutput:before.ok?'compiled':before.error,legacyOccurrences:count(before.data?.compiled,original),
   firstRecipeSync:firstSync.ok?'allowed':firstSync.error,openedNoRecipeParagraph:true,explicitSameVersionOccurrences:1,jobs:0});
 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
