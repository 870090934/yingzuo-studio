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
const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
 .replace(/./g,x=>'abcdefghijklmnop'[parseInt(x,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context=await chromium.launchPersistentContext(await mkdtemp(join(root,'api-')),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,viewport:{width:1440,height:900},
 args:['--disable-sync','--disable-background-networking','--load-extension='+extension,'--disable-extensions-except='+extension]
});
const external=[],errors=[];
await context.route(/^https?:/,route=>{external.push(route.request().method());return route.abort();});
try{
 const p=await context.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto('chrome-extension://'+id+'/index.html?standalone=1');
 const send=async(op,fields={})=>{
  const reply=await p.evaluate(m=>chrome.runtime.sendMessage({portraitStudio:1,...m}),{op,...fields});
  assert.ok(reply?.ok,reply?.error);return reply.data;
 };
 const before=await send('state');
 const dock=p.getByRole('region',{name:'全局生成控制栏'});
 await dock.getByText('配方、参考与生成设置',{exact:true}).click();
 await dock.getByRole('button',{name:/生图模型/}).click();
 await p.getByRole('button',{name:'API 快速配置',exact:true}).click();
 const section=p.getByRole('dialog',{name:'API 快速配置'}).locator('details').filter({hasText:'按功能设置生图模型'});
 await section.locator('summary').click();
 const select=section.getByLabel('生图功能');
 for(const [kind,model,resolution,version] of [['white','gpt-image-2','4K',1],['sketch','doubao-seedream-4.5','2K',2]]){
  await select.selectOption(kind);
  await section.getByLabel('EvoLink 生图模型').selectOption(model);
  await section.getByLabel('EvoLink 分辨率').selectOption(resolution);
  await section.getByRole('button',{name:'保存此功能设置'}).click();
  await p.waitForFunction(async({version,kind,model})=>{
   const {data}=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
   return data.prefs.functionDefaults?.revision===version&&data.prefs.functionDefaults.images[kind]?.model===model;
  },{version,kind,model});
 }
 const configured=await send('state');
 assert.deepEqual(configured.jobs,before.jobs);assert.deepEqual(configured.prefs.evolink,before.prefs.evolink);
 const png=await p.evaluate(()=>document.createElement('canvas').toDataURL('image/png'));
 const {id:sourceId}=await send('asset.add',{dataUrl:png,name:'合成色块',setDraft:false});
 const jobs=await send('job.prepare',{request:{kind:'generate',provider:'evolink',sourceId},outputs:['white','sketch'],generateAfter:false});
 const stages=jobs.map(({kind,snapshot})=>({kind,model:snapshot.evolink.model,resolution:snapshot.evolink.resolution,binding:snapshot.functionBinding}));
 assert.deepEqual(stages.map(s=>[s.kind,s.model,s.resolution,s.binding.revision]).sort(),[
  ['sketch','doubao-seedream-4.5','2K',2],['white','gpt-image-2','4K',2]]);
 await section.getByRole('button',{name:'恢复通道默认'}).click();
 await p.waitForFunction(async()=>{const s=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});return s.data.prefs.functionDefaults.revision===3;});
 const after=await send('state');
 assert.equal(after.prefs.functionDefaults.images.sketch,undefined);
 assert.equal(after.prefs.functionDefaults.images.white.model,'gpt-image-2');
 for(const j of jobs)assert.deepEqual(after.jobs.find(v=>v.id===j.id)?.snapshot,j.snapshot);
 if(process.argv.includes('--reviewed')){
  const describe=await send('functionBindings.describe');
  assert.equal(Object.keys(describe.functions).length,7);assert.equal(describe.defaults.revision,3);
  const probe=await send('functionBindings.probe',{functionId:'reverse'});
  assert.deepEqual(probe,{schema:1,functionId:'reverse',connectionId:'evolink',accountStatus:'unavailable',keyConfigured:null,modelExecution:'unverified',quote:null});
  if(!describe.durableSettingsReceipt)await send('portraitLook.open',{schema:2});
  const original={operationId:'settings-one',functionId:'decompose',expectedRevision:3,options:{model:'gpt-image-2',resolution:'2K',quality:'high'}};
  const saved=await send('functionBindings.save',original);
  assert.deepEqual(await send('functionBindings.save',original),saved);
  const undone=await send('functionBindings.undo',{operationId:'settings-inverse',undoOf:'settings-one',expectedRevision:saved.revision});
  assert.equal(undone.current,null);
  await p.reload();
  assert.deepEqual(await send('functionBindings.check',{operationId:'settings-inverse'}),undone);
  const afterUndo=(await send('functionBindings.describe')).defaults;
  assert.deepEqual(afterUndo.images,describe.defaults.images);
  const gpt={model:'gpt-image-2',resolution:'4K',quality:'high'};
  const seed={model:'doubao-seedream-5.5',resolution:'2K',quality:'medium'};
  const template=await send('template.save',{template:{...before.templates[0],id:'',kind:'generation',name:'阶段路由合成配方',
   isDefault:false,preparationRoutes:{default:gpt,stages:{sketch:seed}}}});
  const imageRecipes=await send('functionBindings.recipes',{stage:'sketch'});
  assert.deepEqual(imageRecipes.find(r=>r.id===template.id),{id:template.id,name:template.name,version:1,output:'image',variables:[],options:seed,available:true});
  const reverseRecipes=await send('functionBindings.recipes',{stage:'reverse'});
  assert.equal(reverseRecipes.find(r=>r.id==='reverse-visual-structure')?.output,'prompt+sections');
  const request={provider:'evolink',kind:'generate',sourceId};
  const routing={recipe:{id:template.id,version:template.version},stages:{white:seed}};
  const fields={request,outputs:['white','sketch'],generateAfter:false,routing};
  const countBefore=(await send('state')).jobs.length;
  const prepared=await send('job.previewPreparation',fields);
  assert.deepEqual(prepared.rows.map(row=>row.binding.level),['explicit-stage','recipe-stage']);
  assert.equal(prepared.imageBudgets.length,2);assert.equal(prepared.price,null);
  assert.equal((await send('state')).jobs.length,countBefore);
  const command={...fields,operationId:'reviewed-test',previewDigest:prepared.previewDigest,declaration:prepared.declaration};
  const recorded=await send('job.prepare',command);
  await p.reload();
  const receipt=await send('job.checkPreparation',{operationId:command.operationId});
  assert.deepEqual(receipt.jobIds,recorded.map(job=>job.id));
  const replay=await send('job.prepare',command);
  assert.deepEqual(replay.map(job=>job.id),receipt.jobIds);
  await send('template.save',{template:{...template,description:'合成修订 2'}});
  await assert.rejects(send('job.prepare',{...command,operationId:'stale-second'}),/变化/);
  assert.equal(await send('job.checkPreparation',{operationId:'stale-second'}),null);
  const state=await send('state');assert.equal(state.jobs.length,countBefore+2);
  assert.deepEqual(state.prefs.functionDefaults,afterUndo);
  await writeFile(join(root,'reviewed-routing.json'),JSON.stringify({probe,inputs:fields.outputs,rows:prepared.rows,receipt,
   settingsRevision:afterUndo.revision,settingsUndoAfterReload:undone,replayedOriginalIds:true,staleRevisionRejected:true,
   actualVendorCalls:0,externalRequests:external.length,pageErrors:errors.length},null,2));
 }
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 await writeFile(join(root,'function-models.json'),JSON.stringify({stages,resetRevision:3,configurationJobsAdded:0,oldJobsRetained:2,externalRequests:0,pageErrors:0},null,2));
 console.log('两项功能独立配置、同批冻结与恢复通道默认通过');
}finally{await context.close();}

