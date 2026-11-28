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
 if(process.env.LEGACY_PANEL==='nonempty'){
  const input=page.getByRole('textbox',{name:'创作提示词',exact:true});
  await input.fill('旧工作台确有原文 S3-214');await input.press('Tab');
  for(let attempt=0;attempt<60;attempt++){
   selectedLegacy=(await ok('state')).draft;
   if(selectedLegacy.prompt==='旧工作台确有原文 S3-214')break;
   await new Promise(resolve=>setTimeout(resolve,125));
  }
  assert.equal(selectedLegacy.prompt,'旧工作台确有原文 S3-214');
 }
 report.legacyHostPrompt={hasOwnPrompt:Object.hasOwn(selectedLegacy,'prompt'),text:selectedLegacy.prompt??null};
 await page.goto(standardUrl+'?standalone=1');
 await button('创作草稿').waitFor();
 const openExact=async()=>{
  const details=page.getByText('配方、参考与生成设置',{exact:true});
  const expanded=await details.evaluate(el=>el.parentElement.open);
  if(!expanded)await details.click();
  await button('配方库').click();
  const library=page.getByRole('dialog',{name:'方案库',exact:true});
  const tile=library.locator('.template-tile').filter({has:page.getByRole('heading',{name:new RegExp(t.name)})});
  await tile.getByRole('button',{name:'使用这套',exact:true}).click();
  return page.getByRole('dialog',{name:'确认采用指定方案版本',exact:true});
 };
 const oldHost=(await ok('state')).draft;
 assert.equal(Object.hasOwn(oldHost,'prompt'),false);
 const confirmation=await openExact();
 const adopt=confirmation.getByRole('button',{name:'采用此版本',exact:true});
 assert.equal(await adopt.isEnabled(),true);
 const second=await browser.newPage();
 second.setDefaultTimeout(9000);
 await second.goto(standardUrl);
 const secondEditor=second.getByRole('textbox',{name:'创作提示词',exact:true});
 const foreignText='第二窗口已提交的新版手稿 WT27';
 await secondEditor.fill(foreignText);
 await secondEditor.press('Tab');
 let current;
 for(let i=0;i<60;i++){
  current=(await ok('state')).draft;
  if(current.prompt===foreignText)break;
  await new Promise(resolve=>setTimeout(resolve,125));
 }
 assert.equal(current.prompt,foreignText);
 if(await adopt.isEnabled())await adopt.click();
 const alert=confirmation.getByRole('alert');
 await alert.waitFor();
 const refusedInUI=await alert.textContent();
 assert.match(refusedInUI,/已变化|先核对|冲突/);
 const stale=await send('template.adoptExact',{identity:{id:t.id,version:t.version,kind:'generation'},expectedDraft:oldHost});
 assert.equal(stale.ok,false);
 assert.match(stale.error,/草稿已变化/);
 assert.deepEqual((await ok('state')).draft,current);
 const proof=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta','readonly'),q=tx.objectStore('meta').get('portraitLook:workbench:v2');
   tx.oncomplete=()=>{db.close();resolve(q.result?.value?.adoptedRecipe??null);};
   tx.onabort=()=>reject(tx.error);};
  open.onerror=()=>reject(open.error);
 }));
 assert.equal(await proof(),null);
 await page.reload();
 await button('创作草稿').waitFor();
 const fresh=await openExact();
 await fresh.getByRole('button',{name:'采用此版本',exact:true}).click();
 await fresh.waitFor({state:'hidden'});
 const authoritative=await proof();
 assert.equal(authoritative.id,t.id);
 assert.equal(authoritative.version,t.version);
 assert.equal((await ok('state')).draft.prompt,foreignText);
 assert.equal((await ok('state')).jobs.length,0);
 assert.deepEqual(report.errors,[]);
 assert.deepEqual(report.external,[]);
 Object.assign(report,{revision:process.env.REVIEW_SHA,initialPromptKeyAbsent:true,otherWindowPersisted:foreignText,staleUI:refusedInUI,
  staleWorker:stale.error,zeroAdoptionOnStale:true,freshVersion:authoritative.version,untouchedForeignText:true,jobs:0});
 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
