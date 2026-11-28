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
 const host=(await ok('state')).draft;
 await ok('template.adoptExact',{identity:{id:t.id,version:t.version,kind:'generation'},expectedDraft:host});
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
 assert.equal(before.ok,true,before.error);
 const count=(txt,needle)=>txt?.split(needle).length-1||0;
 assert.equal(count(before.data.compiled,original),1);
 const cardAsset=await ok('asset.add',{name:'切换至合成人物',setDraft:false,dataUrl:await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;
  const context=canvas.getContext('2d');context.fillStyle='#846e57';context.fillRect(0,0,8,8);return canvas.toDataURL();
 })});
 const card=await ok('card.save',{card:{name:'配方版本控制的合成人物',sourceIds:[cardAsset.id],mainSourceId:cardAsset.id}});
 await ok('prefs.save',{prefs:{quick:{characterId:card.id}}});
 const switched=await ok('state');
 assert.equal(switched.prefs.quick.characterId,card.id);
 assert.equal(switched.draft.inputs.generationRecipeId,t.id);
 assert.equal(switched.draft.inputs.recipe,true);

 const changed=await ok('template.save',{template:{...t,instruction:replacement}});
 assert.ok(changed.version>t.version);
 const after=await output();
 const firstSync=await send('draft.target',{request:{op:'preview',target:captured,change:{kind:'paragraph',intent:{action:'syncRecipe'}}}});
 assert.deepEqual(await read(),v);
 assert.equal((await ok('state')).jobs.length,0);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 const snapshot=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('portrait-studio-v1');
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('meta','readonly'),q=tx.objectStore('meta').get('portraitLook:workbench:v2');
    tx.oncomplete=()=>{const ledger=q.result.value;db.close();resolve({adoptedRecipe:ledger.adoptedRecipe,selectedRecipe:ledger.draft.inputs.generationRecipeId});};
    tx.onabort=()=>reject(tx.error);};
  open.onerror=()=>reject(open.error);
 }));
 const authority=await snapshot();
 assert.equal(authority.selectedRecipe,t.id);
 Object.assign(report,{revision:process.env.REVIEW_SHA,authority,subjectSwitch:true,oldTemplateVersion:t.version,newTemplateVersion:changed.version,recipeParagraphExists:false,
    beforeOriginalOccurrences:count(before.data.compiled,original),afterOutput:after.ok?'compiled':after.error,
    afterOriginalOccurrences:count(after.data?.compiled,original),
    afterUnadoptedNewOccurrences:count(after.data?.compiled,replacement),
    firstRecipeSync:firstSync.ok?'allowed':firstSync.error,unchangedEditorRevision:true,jobs:0});

 const persisted=(await ok('state')).draft;
 await ok('template.adoptExact',{identity:{id:t.id,version:changed.version,kind:'generation'},expectedDraft:persisted});
 const accepted=await output();
 assert.equal(accepted.ok,true,accepted.error);
 assert.equal(count(accepted.data.compiled,replacement),1);
 assert.equal(count(accepted.data.compiled,original),0);
 assert.equal((await snapshot()).adoptedRecipe.version,changed.version);
 report.explicitReadoptedNewOccurrences=1;
 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
