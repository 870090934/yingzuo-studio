// Run after npm run build. Everything runs inside an isolated extension profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {strToU8,zipSync} from 'fflate';
import {photographyLibraries} from '../src/shared/parameter-catalog';
import {initialConfig,preview} from '../src/shared/configurator';
import {palette,swatch} from '../src/shared/color/color';
import {applyColors} from '../src/shared/color/mapping';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temp=await mkdtemp(join(tmpdir(),'yingzuo-m13-')),extension=join(temp,'extension');
const button=(container,name)=>container.getByRole('button',{name,exact:true});
let context;
try{
 await cp('dist/extension',extension,{recursive:true});
 const manifestPath=join(extension,'manifest.json');
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
 manifest.host_permissions=[];manifest.content_scripts=[];
 manifest.content_security_policy.extension_pages+="; connect-src 'self'";
 await writeFile(manifestPath,JSON.stringify(manifest));
 context=await chromium.launchPersistentContext(join(temp,'profile'),{headless:true,
  executablePath:process.env.CHROMIUM_PATH,viewport:{width:1400,height:950},
  args:['--no-first-run','--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
   '--proxy-bypass-list=<-loopback>','--disable-extensions-except='+extension,'--load-extension='+extension]});
 await context.route(/^https?:\/\//,route=>route.abort());
 const page=await context.newPage();
 page.setDefaultTimeout(10000);
 const extensionId=(await readFile('extension-id.txt','utf8')).trim();
 await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
 const rpc=(op,args={},sender=page)=>sender.evaluate(async data=>{
  const result=await chrome.runtime.sendMessage({portraitStudio:1,...data});
  if(!result?.ok)throw Error(result?.error??'未收到后台回执');
  return result.data;
 },{op,...args});
 const records=()=>rpc('parameters.list');
 const current=async()=>(await records()).find(row=>row.id==='lighting');
 const write=async(choice,lockedVariables)=>{
  const saved=await current();
  return rpc('parameters.save',{...saved,config:{...saved.config,choice,lockedVariables}});
 };
 const state=()=>rpc('state');
 const initial=await state();
 assert.equal((await rpc('draft.save',{...initial.draft,expectedDraft:initial.draft,prompt:'M13 隔离验证草稿'})).saved,true);
 const draft=(await state()).draft;
 const lib=photographyLibraries.lighting;
 const fixture=initialConfig(lib).choice;
 const [a,b]=fixture.layers;
 a.instanceId='lamp-A';b.instanceId='lamp-B';
 a.custom_values.LR=b.custom_values.LR='同名补光';
 fixture.layers=[a,b];
 const p=palette([swatch('#3162C4')]);
 const blue=applyColors(lib,fixture,[],p,{'lamp-A':p.colors[0].id});
 await write(blue,['LC']);
 const seed=initial.templates.find(row=>row.kind==='generation')??
  {id:'',kind:'generation',name:'M13',category:'摄影组合',description:'',variables:[],preserve:[],change:[],
   mode:'prompt',ratio:'3:4',count:1,batch:'variants',version:0,isDefault:false};
 function template(name,choice){
  const text=preview(lib,choice).text;
  return {...seed,id:'',isDefault:false,name,instruction:text||'沿用本次灯光',
   photography:{schema:1,modules:[{id:lib.library_id,libraryVersion:lib.version,preset:'',choice,text}]}};
 }
 const middle={...structuredClone(a),instanceId:'lamp-C'};
 const swap={...fixture,layers:[b,middle,a]};
 const sorted=await rpc('template.save',{template:template('M13 重排与同名新增',swap)});
 const deleted=await rpc('template.save',{template:template('M13 移除原灯',{...fixture,layers:[b,middle]})});
 const dialog=page.locator('dialog.cs-dialog[open]');
 const panel=dialog.getByRole('region',{name:'摄影方案'});
 await button(page,'色彩工作室').click();
 await button(dialog,'保存方案').click();
 const select=panel.getByLabel('方案库',{exact:true});
 async function inspect(id){
  await select.selectOption(id);
  await panel.getByRole('checkbox',{name:new RegExp(lib.name)}).check();
  await button(panel,'预览参数变更').click();
 }
 async function apply(){
  await button(panel,'确认写回所选配置').click();
  await panel.locator('.cs-review').waitFor({state:'hidden'});
 }
 await inspect(sorted.id);
 await apply();
 const ordered=(await current()).config.choice.layers;
 assert.deepEqual(ordered.map(row=>row.instanceId),['lamp-B','lamp-C','lamp-A']);
 assert.deepEqual(ordered.map(row=>row.colors?.rgb?.target_id),[undefined,undefined,'lamp-A']);
 assert.equal(ordered[2].custom_values.rgb,'#3162C4');

 const before=await records();
 await inspect(deleted.id);
 await panel.getByRole('alert').filter({hasText:'缺少当前已锁定灯层 lamp-A'}).waitFor();
 assert.equal(await button(panel,'确认写回所选配置').count(),0);
 const camera=before.find(row=>row.id==='camera_variation');
 const light=before.find(row=>row.id==='lighting');
 const request=(row,choice)=>({id:row.id,version:row.version,libraryVersion:row.config.library.version,preset:'',choice});
 await assert.rejects(rpc('parameters.applyChoices',{changes:[request(camera,camera.config.choice),
  request(light,deleted.photography.modules[0].choice)]}),/缺少当前已锁定灯层 lamp-A/);
 assert.deepEqual(await records(),before);
 const duplicate={...fixture,layers:[a,{...b,instanceId:a.instanceId},middle]};
 await assert.rejects(rpc('parameters.applyChoices',{changes:[request(light,duplicate)]}),/实例 ID 重复/);
 assert.deepEqual(await records(),before);

 // Keep the first window's reviewed change open while committing from a second browser window.
 await inspect(sorted.id);
 await panel.locator('.cs-review summary').filter({hasText:`v${light.version} ·`}).waitFor();
 const firstSession=await context.newCDPSession(page);
 const secondOpened=context.waitForEvent('page');
 await firstSession.send('Target.createTarget',{url:'about:blank',newWindow:true});
 const second=await secondOpened;
 const secondSession=await context.newCDPSession(second);
 const firstWindow=await firstSession.send('Browser.getWindowForTarget');
 const secondWindow=await secondSession.send('Browser.getWindowForTarget');
 assert.notEqual(firstWindow.windowId,secondWindow.windowId);
 await second.goto(page.url());
 await button(second,'光影方案').click();
 await button(second.locator('.vc-layer-actions').first(),'下移').click();
 await second.waitForFunction(async version=>{
  const reply=await chrome.runtime.sendMessage({portraitStudio:1,op:'parameters.list'});
  return reply.ok&&reply.data.find(row=>row.id==='lighting').version===version+1;
 },light.version);
 const newer=await records();
 assert.deepEqual(newer.find(row=>row.id==='lighting').config.choice.layers.map(row=>row.instanceId),['lamp-C','lamp-B','lamp-A']);
 await button(panel,'确认写回所选配置').click();
 await panel.getByRole('alert').filter({hasText:'配置器已变更，请重新预览'}).waitFor();
 assert.equal(await button(panel,'确认写回所选配置').count(),0);
 assert.deepEqual(await records(),newer);
 assert.deepEqual((await state()).draft,draft);
 await button(panel,'预览参数变更').click();
 await panel.locator('.cs-review summary').filter({hasText:`v${light.version+1} ·`}).waitFor();
 await apply();
 assert.deepEqual((await current()).config.choice.layers.map(row=>row.instanceId),['lamp-B','lamp-C','lamp-A']);
 assert.equal((await current()).config.choice.layers[2].colors.rgb.target_id,'lamp-A');

 // Use a fresh record version to exercise the independent library-version guard in the same transaction.
 const libraryBefore=await current();
 const library={...libraryBefore.config.library,version:lib.version+'-m13-test'};
 await rpc('parameters.save',{...libraryBefore,config:{...libraryBefore.config,library}},second);
 const afterLibraryChange=await records();
 const lightingAfterUpdate=afterLibraryChange.find(row=>row.id==='lighting');
 assert.equal(lightingAfterUpdate.config.library.version,library.version);
 await assert.rejects(rpc('parameters.applyChoices',{changes:[request(camera,camera.config.choice),
  {...request(lightingAfterUpdate,lightingAfterUpdate.config.choice),libraryVersion:libraryBefore.config.library.version}]}),/版本已变化，请重新核对摄影组合/);
 assert.deepEqual(await records(),afterLibraryChange);
 assert.deepEqual((await state()).draft,draft);
 await rpc('parameters.save',{...lightingAfterUpdate,config:{...lightingAfterUpdate.config,library:libraryBefore.config.library}},second);
 await second.close();
 const beforeLegacy=await records();

 const legacy={...fixture,layers:fixture.layers.map(({instanceId,...layer})=>layer)};
 const incoming={...template('M13 旧版无实例照明',legacy),id:'m13-legacy-choice',version:1,createdAt:1,updatedAt:1,sortOrder:1};
 const zip=zipSync({'manifest.json':strToU8(JSON.stringify({format:'portrait-studio',schema:1,createdAt:1,
  assets:[],images:[],cards:[],templates:[incoming],jobs:[],creations:[],prefs:initial.prefs}))});
 const {token}=await rpc('backup.uploadBegin',{size:zip.length});
 await rpc('backup.uploadChunk',{token,offset:0,data:Buffer.from(zip).toString('base64')});
 await rpc('backup.inspect',{token});
 await rpc('backup.import',{token,policy:'keep'});
 const restored=(await state()).templates.find(row=>row.id===incoming.id);
 assert.deepEqual(restored.photography.modules[0].choice,legacy);
 assert.equal(restored.instruction,incoming.instruction);
 await button(panel,'关闭面板').click();
 await button(dialog,'保存方案').click();
 await inspect(incoming.id);
 await panel.getByRole('alert').filter({hasText:'缺少稳定实例 ID'}).waitFor();
 assert.deepEqual(await records(),beforeLegacy);

 await write((await current()).config.choice,[]);
 await button(panel,'关闭面板').click();
 await button(dialog,'保存方案').click();
 await inspect(incoming.id);
 await apply();
 assert.deepEqual((await current()).config.choice,legacy);
 await button(dialog,'关闭').click();
 await button(page,'光影方案').click();
 await button(page,'添加光源').click();
 await page.waitForFunction(async count=>{
  const reply=await chrome.runtime.sendMessage({portraitStudio:1,op:'parameters.list'});
  return reply.ok&&reply.data.find(row=>row.id==='lighting').config.choice.layers.length===count;
 },legacy.layers.length+1);
 const live=(await current()).config.choice.layers;
 assert.equal(new Set(live.map(layer=>layer.instanceId)).size,live.length);
 assert(live.every(layer=>layer.instanceId));
 for(const [i,{instanceId,...row}] of live.slice(0,-1).entries())assert.deepEqual(row,legacy.layers[i]);
 const after=await state();
 assert.deepEqual(after.draft,draft);
 assert.equal(after.jobs.length,0);
 assert.deepEqual(after.templates.find(row=>row.id===incoming.id).photography.modules[0].choice,legacy);
 console.log(JSON.stringify({browser:context.browser().version(),stableLockedTarget:'lamp-A',
  otherLayersUnchanged:['lamp-B','lamp-C'],blockedDeletionAndDuplicate:true,
  rejectedBatchUnchanged:true,staleWindowRejected:true,repreviewUsedFreshVersion:true,staleLibraryRejected:true,
  draftUnchanged:true,legacyBackupRestoredUnchanged:true,legacyLockedWriteRejected:true,
  legacyUnlockedWriteSucceeded:true,explicitEditPersistsDistinctLiveIds:true,queuedJobs:0,remoteModelRequests:0},null,2));
}finally{
 await context?.close();
 assert.equal(dirname(resolve(temp)),resolve(tmpdir()));
 assert(basename(temp).startsWith('yingzuo-m13-'));
 await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}
