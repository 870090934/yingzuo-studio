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
 const page=await browser.newPage();page.on('pageerror',e=>report.errors.push(e.message));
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
 const adoption=await ok('template.adoptExact',{identity:{id:t.id,version:t.version,kind:'generation'},expectedDraft:(await ok('state')).draft});
 assert.equal(adoption.inputs.generationRecipeId,t.id);
 const explicit=await output();
 assert.equal(explicit.ok,true,explicit.error);
 assert.equal(count(explicit.data?.compiled,original),1);
 assert.equal((await ok('state')).jobs.length,0);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 Object.assign(report,{revision:process.env.REVIEW_SHA,priorWorkbenchSelectionPersisted:true,legacyRecipeId:t.id,legacyParticipation:true,
   legacyOutput:before.ok?'compiled':before.error,legacyOccurrences:count(before.data?.compiled,original),
   firstRecipeSync:firstSync.ok?'allowed':firstSync.error,openedNoRecipeParagraph:true,explicitSameVersionOccurrences:1,jobs:0});
 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
