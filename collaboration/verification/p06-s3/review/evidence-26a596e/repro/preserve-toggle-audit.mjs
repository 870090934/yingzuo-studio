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
 const cardAsset=await ok('asset.add',{name:'S3 合成人物原照',setDraft:false,dataUrl:await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const context=canvas.getContext('2d');context.fillStyle='#a19580';context.fillRect(0,0,16,16);return canvas.toDataURL();
 })});
 const card=await ok('card.save',{card:{name:'S3 合成人物保留测试',sourceIds:[cardAsset.id],mainSourceId:cardAsset.id,referenceAssetIds:[cardAsset.id]}});
 const preserveFrom={identity:['五官'],reference:['服装','构图']};
 const extra='独审显式附加 K18';
 await ok('prefs.save',{prefs:{generationExtraPrompt:extra,quick:{characterId:card.id,preserveFrom,ratio:'3:4',provider:'codex'}}});
 const old=(await ok('state')).draft;
 const panel='独审正文保留范围 K07';
 const saved=await ok('draft.save',{...old,prompt:panel,promptEdited:true,promptSourceId:source.id,inputs:{...old.inputs,recipe:true,identity:true,source:true,white:false,decompose:false,useExtraPrompt:true},expectedDraft:old});
 assert.equal(saved.saved,true);
 const state=await ok('state');
 assert.equal(state.draft.sourceId,source.id);
 assert.equal(state.draft.inputs.identity,true);
 assert.equal(state.draft.inputs.source,true);
 assert.equal(state.draft.inputs.useExtraPrompt,true);
 assert.deepEqual(state.prefs.quick.preserveFrom,preserveFrom);
 const domain=createRequire(import.meta.url)(join(process.env.REVIEW_TREE,'src','shared','domain.ts'));
 const normalRequest={kind:'generate',sourceId:source.id,characterId:card.id,prompt:panel,inputs:state.draft.inputs,
  count:1,modifications:'',mode:'reference',preserveFrom};
 const snap=domain.makeSnapshot(normalRequest,[card],[],state.prefs,[],{budgetPreview:true});
 const native=domain.generationPrompt(snap);
 assert.match(native,/保留人物卡：五官/);assert.match(native,/保留参考图：服装、构图/);
 assert.match(native,/是人物原照/);assert.ok(native.includes(extra));
 await button('创作草稿').click();await page.getByLabel('草稿名称').fill('S3 独审明确保留');await button('新建草稿').click();
 const select=page.getByLabel('打开草稿');
 await page.waitForFunction(()=>document.querySelector('select[aria-label="打开草稿"]')?.value||[...document.querySelectorAll('select')].some(s=>s.selectedOptions[0]?.textContent.includes('S3 独审明确保留')));
 const target={draftId:await select.inputValue(),scope:{kind:'single'}};
 const read=()=>ok('draft.target',{request:{op:'read',target}});
 const v=await read();
 assert.equal(v.sourceId,source.id);
 const binding={...target,draftRevision:v.draftRevision};
 const p=await ok('draft.target',{request:{op:'preview',target:binding,change:{kind:'paragraph',intent:{action:'insert',text:panel}}}});
 await ok('draft.save',{target:binding,previewId:p.previewId,previewDigest:p.previewDigest,operationId:randomUUID()});
 const current=await read();
 assert.ok(current.editor.paragraphs.some(row=>row.currentText===panel));
 const output=await ok('draft.target',{request:{op:'output',target:{...target,draftRevision:current.draftRevision}}});
 const relevant=text=>text.split('\n').filter(x=>/本次不使用人物卡|保留人物卡：|保留参考图：|是人物原照|第\d+张图是画面参考|独审显式附加/.test(x));
 assert.deepEqual(await read(),current);
 assert.equal((await ok('state')).jobs.length,0);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 Object.assign(report,{revision:process.env.REVIEW_SHA,
  actualFlags:{identity:state.draft.inputs.identity,source:state.draft.inputs.source,useExtraPrompt:state.draft.inputs.useExtraPrompt},
  actualPreserve:state.prefs.quick.preserveFrom,nativeCompilerLines:relevant(native),candidateOutputLines:relevant(output.compiled),jobs:0});

 const currentHost=(await ok('state')).draft;
 const optedOut=await ok('draft.save',{...currentHost,inputs:{...currentHost.inputs,identity:false},expectedDraft:currentHost});
 assert.equal(optedOut.saved,true);
 const suppressed=await ok('draft.target',{request:{op:'output',target:{...target,draftRevision:current.draftRevision}}});
 assert.match(suppressed.compiled,/本次不使用人物卡/);
 assert.doesNotMatch(suppressed.compiled,/第2张图是人物原照|保留人物卡：五官/);
 assert.match(suppressed.compiled,/保留参考图：服装、构图/);
 assert.ok(suppressed.compiled.includes(extra));
 assert.deepEqual((await ok('state')).prefs.quick.preserveFrom,preserveFrom);
 report.identityDisabledLines=relevant(suppressed.compiled);

 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
