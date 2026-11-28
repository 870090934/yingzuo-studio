import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const [extension,out]=process.argv.slice(2);
const root=resolve(extension,'../..'),hash=b=>createHash('sha256').update(b).digest('hex');
await mkdir(out,{recursive:true});
const run=await mkdtemp(join(resolve(out),'workbench-')),mount=join(run,'extension');
await cp(resolve(extension),mount,{recursive:true});
const manifest=JSON.parse(await readFile(join(mount,'manifest.json')));
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
await writeFile(join(mount,'manifest.json'),JSON.stringify(manifest));
const workerFile=join(mount,manifest.background.service_worker),productionWorker=hash(await readFile(workerFile));
const fixture=await readFile(join(dirname(fileURLToPath(import.meta.url)),'capture.ts'),'utf8');
const adapter=resolve(root,'src/background/p06-execution-adapter.ts');
await build({absWorkingDir:root,entryPoints:['src/background/index.ts'],outfile:workerFile,bundle:true,platform:'browser',format:'esm',target:'chrome120',
 define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
 plugins:[{name:'local-capture',setup(b){b.onLoad({filter:/p06-execution-adapter\.ts$/},async()=>({contents:(await readFile(adapter,'utf8')).replace('export const executionAdapter:ExecutionAdapter|undefined=undefined;',fixture),loader:'ts',resolveDir:dirname(adapter)}));}}]});
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const browser=await chromium.launchPersistentContext(join(run,'profile'),{headless:true,executablePath:process.env.CHROMIUM_PATH,
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+mount,'--load-extension='+mount]});
const report={productionWorker,worker:hash(await readFile(workerFile)),ui:hash(await readFile(join(mount,'ui.js'))),fixture:hash(fixture),version:browser.browser().version(),errors:[],external:[],cases:[]};
try{
 await browser.route(/^https?:/,r=>{report.external.push(new URL(r.request().url()).origin);return r.abort();});
 const page=await browser.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 const id=[...hash(Buffer.from(manifest.key,'base64')).slice(0,32)].map(c=>'abcdefghijklmnop'[parseInt(c,16)]).join('');
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
 const btn=name=>page.getByRole('button',{name,exact:true}).first();
 const rpc=(op,args={})=>page.evaluate(([op,args])=>chrome.runtime.sendMessage({portraitStudio:1,op,...args}),[op,args]);
 const ok=async(op,args)=>{const r=await rpc(op,args);assert.ok(r.ok,r.error);return r.data;};
 await btn('创作草稿').waitFor();
 const dataUrl=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=8;const ctx=c.getContext('2d');ctx.fillStyle='#5898aa';ctx.fillRect(0,0,8,8);return c.toDataURL();});
 const {id:sourceId}=await ok('asset.add',{name:'隔离合成图',dataUrl});
 await ok('portraitLook.open',{schema:2});
 const old=(await ok('state')).draft;
 await ok('draft.save',{sourceId,expectedDraft:old,inputs:{source:true,identity:false,recipe:true,decompose:false,white:false}});
 await btn('创作草稿').click();await page.getByLabel('草稿名称').fill('S5 合成稿');await btn('新建草稿').click();
 await page.getByLabel('草稿正文',{exact:true}).fill('S5本稿已确认的原始微光');
 await btn('核对正文修改').click();await btn('确认修改').click();
 const selected=await page.getByLabel('打开草稿').inputValue(),address={draftId:selected,scope:{kind:'single'}};
 const read=()=>ok('draft.target',{request:{op:'read',target:address}});
 const v=await read();assert.equal(v.text,'S5本稿已确认的原始微光');
 await page.getByText('草稿执行与历史',{exact:true}).click();
 for(const [action,name] of [['prepare','确认输出'],['generate','生成'],['pipeline','一键生成']]){
  await btn('预检'+name).click();
  try{await btn('确认执行本次预检').waitFor({timeout:7000});}catch(e){throw Error(await page.getByText('草稿执行与历史',{exact:true}).locator('..').innerText(),{cause:e});}
  const before=(await ok('state')).jobs;
  await btn('确认执行本次预检').click();
  let done=[];
  for(let n=0;n<100;n++){
   done=(await ok('state')).jobs.filter(j=>j.execution?.action===action&&!before.some(p=>p.id===j.id));
   if(done.length&&done.every(j=>['done','failed','cancelled','interrupted'].includes(j.status)))break;
   await new Promise(r=>setTimeout(r,80));
  }
  assert.equal(done.length,action==='pipeline'?2:1,await page.locator('details').filter({hasText:'草稿执行与历史'}).last().innerText());
  assert.ok(done.every(j=>j.status==='done'),JSON.stringify(done.map(j=>[j.kind,j.status,j.error])));
  const jobs=[];
  for(const job of done){
   const attemptId=job.nativeId??job.nativeReverseId;
   const history=(await ok('readEvidence',{request:{jobId:job.id,attemptId,fields:['frozenText','sentText','sentImages']}})).fields;
   assert.equal(history.frozenText.value,history.sentText.value);
   assert.equal(history.sentImages.value[0].assetId,sourceId);
   jobs.push({jobId:job.id,kind:job.kind,attemptId,dependencies:job.dependencies,text:history.sentText.value,images:history.sentImages.value});
  }
  report.cases.push({action,jobs});
 }
 assert.deepEqual(report.external,[]);assert.deepEqual(report.errors,[]);
}finally{await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');await browser.close();}
