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
 const marker='S3_画面要求_27';
 const template=await ok('template.save',{template:{kind:'generation',name:'S3 合成方案',instruction:marker,
  preserve:[],change:[],variables:[],mode:'prompt',count:1,batch:'variants',ratio:'auto',identityStrategy:'none'}});
 const host=(await ok('state')).draft;
 await ok('template.adoptExact',{identity:{id:template.id,version:template.version,kind:'generation'},expectedDraft:host});
 await button('创作草稿').click();await page.getByLabel('草稿名称').fill('S3 正常入口');await button('新建草稿').click();
 const select=page.getByLabel('打开草稿');
 await page.waitForFunction(()=>document.querySelector('select[aria-label="打开草稿"]')?.value||[...document.querySelectorAll('select')].some(s=>s.selectedOptions[0]?.textContent.includes('S3 正常入口')));
 const target={draftId:await select.inputValue(),scope:{kind:'single'}};
 const read=()=>ok('draft.target',{request:{op:'read',target}});
 await button('查看段落').click();await button('核对已采用的生图配方').click();await button('确认修改').click();
 await page.getByRole('group',{name:/段落 1/}).waitFor();
 const v=await read();assert.equal(v.sourceId,source.id);
 const base={...target,draftRevision:v.draftRevision};
 const output=()=>send('draft.target',{request:{op:'output',target:base}});
 const result=await output();assert.ok(result.ok,result.error);assert.equal(result.data.compiled.split(marker).length-1,1);
 const sourceRow=v.editor.paragraphs[0];assert.equal(sourceRow.source.kind,'recipe');assert.equal(sourceRow.source.contributionKey,template.id);
 const p=await ok('draft.target',{request:{op:'preview',target:base,change:{kind:'paragraph',intent:{action:'syncRecipe'}}}});
 const revised=await ok('template.save',{template:{...template,instruction:'NEW_S3'}});
 const stale=await send('draft.save',{target:base,previewId:p.previewId,previewDigest:p.previewDigest,operationId:randomUUID()});
 assert.ok(!stale.ok);assert.equal(stale.error,'SOURCE_STALE');assert.equal((await output()).error,'SOURCE_STALE');
 assert.equal((await read()).draftRevision,v.draftRevision);
 Object.assign(report,{exactTemplate:template.id,appliedVersion:template.version,currentVersion:revised.version,paragraphId:sourceRow.paragraphId,occurrences:1,stale:stale.error,jobs:(await ok('state')).jobs.length});
 assert.equal(report.jobs,0);assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
