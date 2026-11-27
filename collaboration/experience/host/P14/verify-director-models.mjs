import {verifyDirectorAdoption} from '../../../verification/full-experience-fe/verify-director-adoption.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=await realpath(process.argv[2]);
assert.match(root,/YingzuoStudio[\\/]verification[\\/]/i);
const extension=join(root,'extension');
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32).replace(/./g,x=>'abcdefghijklmnop'[parseInt(x,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const ctx=await chromium.launchPersistentContext(await mkdtemp(join(root,'director-')),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,args:['--disable-sync','--disable-background-networking',
 '--load-extension='+extension,'--disable-extensions-except='+extension]});
const requests=[],errors=[];
await ctx.route(/^https?:/,route=>{requests.push(route.request().method());return route.abort();});
try{
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
 const send=async(op,fields={},tab=page)=>{
  const r=await tab.evaluate(m=>chrome.runtime.sendMessage({portraitStudio:1,...m}),{op,...fields});
  assert.ok(r?.ok,r?.error);return r.data;
 };
 const before=await send('state');
 let {sessionId}=await send('agent.open');
 const call=(op,fields={},tab)=>send('agent.models.'+op,{sessionId,...fields},tab);
 const professional=await call('professional',{workflow:'series'});
 assert.equal(professional.tools.length,7);assert.match(professional.instructions,/稳定镜号/);
 const initial=await call('discover');
 assert.equal(initial.revision,0);assert.deepEqual(initial.bindings,{reasoning:null,execution:null});
 const bind=(lane,model,expectedRevision)=>send('agent.roles.change',{command:{action:'bindModel',key:initial.roleKey,lane,model,expectedRevision}});
 await bind('reasoning','gpt-6.2-sol',0);
 assert.equal((await call('discover')).reason,'DENIED');
 await assert.rejects(bind('execution','gpt-image-2',0));
 await bind('execution','gpt-image-2',1);
 await page.reload();
 ({sessionId}=await send('agent.open'));
 const settings=await call('discover');assert.deepEqual(settings.bindings,{reasoning:'gpt-6.2-sol',execution:'gpt-image-2'});
 assert.equal((await call('suggest',{stage:'white'})).executable,false);
 const other=await ctx.newPage();await other.goto(page.url());
 assert.equal((await call('probe',{lane:'reasoning'},other)).reason,'DENIED');
 const probe=await call('probe',{lane:'reasoning'});assert.equal(probe.status,'unavailable');
 assert.equal((await call('previewQuestion',{text:'合成问题'})).reason,'BLOCKED_MAPPING');
 assert.equal((await call('probe',{lane:'execution'})).status,'unavailable');
 const gateway=await send('agent.read',{sessionId,request:{tool:'functionBindings.save'}});
 assert.equal(gateway.code,'DENIED');
 const after=await send('state');
 assert.deepEqual(after.prefs,before.prefs);assert.deepEqual(after.jobs,before.jobs);assert.deepEqual(after.draft,before.draft);
 let adoption;
 if(process.argv.includes('--adoption')){
  const dataUrl=await page.evaluate(()=>document.createElement('canvas').toDataURL('image/png'));
  const source=await send('asset.add',{dataUrl,name:'导演验收色块',setDraft:false});
  adoption=await verifyDirectorAdoption({page,send,sourceId:source.id,out:root,undo:true});
 }
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 const workerHash=createHash('sha256').update(await readFile(join(extension,manifest.background.service_worker))).digest('hex');
 const report={workerHash,chromium:ctx.browser().version(),role:settings.roleKey,bindings:settings.bindings,revision:settings.revision,
   readTools:settings.purposes.read,reasoning:probe.status,execution:'unavailable',imageExecution:settings.purposes.imageExecution,
   adoption,wrongRevisionRejected:true,otherDocumentRejected:true,settingsRetainedAfterReload:true,unchanged:['prefs','jobs','draft'],requests,errors};
 await writeFile(join(root,'director-models.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await ctx.close();}
