import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const [folder,expected]=process.argv.slice(2);
assert.ok(['available','DENIED'].includes(expected));
const root=await realpath(folder);
const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const browser=await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(),'professional-regional-')),{
  offline:true,headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking','--disable-sync',
    '--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+root,'--load-extension='+root]
});
try{
  const network=[],errors=[];
  await browser.route(/^https?:/i,r=>{network.push(r.request().method());return r.abort();});
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const results=await page.evaluate(async()=>{
    const call=async(op,args={})=>{
      const result=await chrome.runtime.sendMessage({portraitStudio:1,op,...args});
      if(!result?.ok)throw Error(result?.error||'missing reply');
      return result.data;
    };
    const before=await call('state');
    const {sessionId}=await call('agent.open');
    const read=request=>call('agent.read',{sessionId,request});
    const capabilities=await read({tool:'list_capabilities'});
    const flows=[];
    for(const workflow of ['portrait','regional','mix','series','review']){
      const result=await call('agent.models.professional',{sessionId,workflow});
      if(!result.ok)throw Error(result.reason);
      flows.push({workflow:result.workflow,tools:result.tools.map(t=>t.tool),role:result.roleKey});
    }
    const art=await read({tool:'search_library',owner:'art_style',query:'丝印'});
    const context=await read({tool:'read_context',owners:['art_style']});
    const missingBinding=await call('agent.models.previewQuestion',{sessionId,workflow:'regional',text:'解释背景丝印'});
    const after=await call('state');
    return {flows,advertised:capabilities.data.find(c=>c.owner==='art_style').availability,art:art.ok?art.data:art.code,
      context:context.code,missingBinding:missingBinding.reason,jobs:after.jobs.length,priorJobs:before.jobs.length,
      draftUnchanged:JSON.stringify(before.draft)===JSON.stringify(after.draft)};
  });
  for(const f of results.flows)assert.equal(new Set(f.tools).size,7);
  assert.equal(results.flows.length,5);assert.equal(results.advertised,'available');
  if(expected==='available')assert.ok(results.art.items.some(o=>o.name.includes('丝印')));
  else assert.equal(results.art,expected);
  assert.equal(results.context,'DENIED');assert.equal(results.missingBinding,'BLOCKED_MAPPING');
  assert.equal(results.jobs,0);assert.equal(results.priorJobs,0);assert.equal(results.draftUnchanged,true);
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({chromium:browser.browser().version(),workerSha256:hash(await readFile(join(root,manifest.background.service_worker))),
    ...results,network,errors},null,2));
} finally{await browser.close();}
