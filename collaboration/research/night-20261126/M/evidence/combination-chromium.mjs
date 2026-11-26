import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {photographyLibraries} from '../../../../../src/shared/parameter-catalog.ts';
import {initialConfig,preview} from '../../../../../src/shared/configurator.ts';
import {palette,swatch} from '../../../../../src/shared/color/color.ts';
import {applyColors} from '../../../../../src/shared/color/mapping.ts';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const temp=await mkdtemp(join(tmpdir(),'yingzuo-night-m-')),extension=join(temp,'extension');
const button=(container,name)=>container.getByRole('button',{name,exact:true});
const synthetic=[];
let context;
try{
 await cp('dist/extension',extension,{recursive:true});
 const manifestFile=join(extension,'manifest.json');
 const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
 manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
 manifest.host_permissions=[];manifest.content_scripts=[];
 manifest.content_security_policy.extension_pages+="; connect-src 'self'";
 await writeFile(manifestFile,JSON.stringify(manifest));
 context=await chromium.launchPersistentContext(join(temp,'profile'),{headless:true,
  executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:980},
  args:['--no-first-run','--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
   '--proxy-bypass-list=<-loopback>','--disable-extensions-except='+extension,'--load-extension='+extension]});
 await context.route(/^https?:\/\//,route=>route.abort());
 const page=await context.newPage();
 page.setDefaultTimeout(12000);
 const extensionId=(await readFile('extension-id.txt','utf8')).trim();
 await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
 const rpc=(op,args={})=>page.evaluate(async data=>{
  const result=await chrome.runtime.sendMessage({portraitStudio:1,...data});
  if(!result?.ok)throw Error(result?.error??'未收到后台回执');
  return result.data;
 },{op,...args});
 const state=()=>rpc('state');
 const records=()=>rpc('parameters.list');
 const studio=page.locator('dialog.cs-dialog[open]');
 const panel=studio.getByRole('region',{name:'摄影方案'});
 const plan=panel.getByLabel('方案库',{exact:true});
 const pick=id=>panel.getByRole('checkbox',{name:new RegExp(photographyLibraries[id].name)});
 const editing=async()=>{
  await button(studio,'保存方案').click();
  await panel.getByRole('checkbox').first().waitFor();
 };
 const apply=async()=>{
  await button(panel,'确认写回所选配置').click();
  await panel.locator('.cs-review').waitFor({state:'hidden'});
 };

 assert((await rpc('draft.save',{prompt:'合成夹具手写正文与独立参考用途',
  inputs:{source:false,identity:false,recipe:true,white:false,decompose:false}})).saved);
 await page.reload();
 const before=(await state()).draft;
 assert.equal(before.prompt,'合成夹具手写正文与独立参考用途');
 await button(page,'色彩工作室').click();
 await editing();
 assert.equal(await panel.getByRole('checkbox').count(),6);
 for(const check of await panel.getByRole('checkbox').all())await check.check();
 await panel.getByLabel('新方案名称').fill('M 合成六库组合');
 await button(panel,'将所选当前配置保存到方案库').click();
 await plan.selectOption({label:'M 合成六库组合 · v1'});
 const saved=(await state()).templates.find(item=>item.name==='M 合成六库组合');
 assert.equal(saved.photography.modules.length,6);
 assert(saved.photography.modules.every(row=>!Object.hasOwn(row,'lockedVariables')));
 assert.equal((await state()).jobs.length,0);
 assert.deepEqual((await state()).draft,before);
 synthetic.push({caseId:'M01',savedOwners:saved.photography.modules.map(row=>row.id),draftUntouched:true,jobs:0});

 for(const id of ['camera_variation','lighting'])await pick(id).check();
 await button(panel,'预览参数变更').click();
 assert.equal(await panel.locator('.cs-review details').count(),2);
 const initial=await records();
 await button(panel,'关闭面板').click();
 assert.deepEqual(await records(),initial);
 assert.deepEqual((await state()).draft,before);
 synthetic.push({caseId:'M11',cancelWritesNoConfigOrDraft:true});

 await editing();
 await plan.selectOption(saved.id);
 for(const id of ['camera_variation','lighting'])await pick(id).check();
 await button(panel,'预览参数变更').click();
 await apply();
 const applied=await records();
 assert.deepEqual(applied.filter(row=>row.version!==initial.find(old=>old.id===row.id).version)
  .map(row=>row.id).sort(),['camera_variation','lighting']);
 assert.deepEqual((await state()).draft,before);
 synthetic.push({caseId:'M02',updated:['camera_variation','lighting'],storage:'configurator_records',draftUntouched:true});

 await button(panel,'预览参数变更').click();
 const camera=applied.find(row=>row.id==='camera_variation');
 await rpc('parameters.save',camera);
 const postRace=await records();
 await apply();
 await panel.getByRole('alert').filter({hasText:'配置器已变更'}).waitFor();
 assert.deepEqual(await records(),postRace);
 assert.deepEqual((await state()).draft,before);
 const v2=await rpc('template.save',{template:{...saved,instruction:'模板第二版本正文'}});
 assert.equal(v2.version,saved.version+1);
 await assert.rejects(rpc('template.save',{template:saved}),/已在其他窗口更改/);
 assert.equal((await state()).templates.filter(t=>t.id===saved.id).length,1);
 synthetic.push({caseId:'M06',staleMultiWriteAborted:true,staleSameIdTemplateSaveRejected:true,templatePriorVersionIsNotListEntry:true});

 const light=photographyLibraries.lighting;
 const choice=initialConfig(light).choice;
 const a=choice.layers[0],b=choice.layers[1];
 a.instanceId='lamp-A';b.instanceId='lamp-B';
 const p=palette([swatch('#3162C4')]);
 const old=applyColors(light,choice,[],p,{'lamp-A':p.colors[0].id});
 const active=(await records()).find(row=>row.id==='lighting');
 await rpc('parameters.save',{...active,config:{...active.config,choice:old,lockedVariables:['LC']}});
 const reordered=structuredClone(choice);
 [reordered.layers[0],reordered.layers[1]]=[reordered.layers[1],reordered.layers[0]];
 const module={id:'lighting',libraryVersion:light.version,preset:'',
  choice:reordered,text:preview(light,reordered).text};
 const swapped=await rpc('template.save',{template:{...saved,id:'',name:'M 锁灯重排复现',
  instruction:module.text,photography:{schema:1,modules:[module]}}});
 await button(panel,'关闭面板').click();
 await editing();
 await plan.selectOption(swapped.id);
 await pick('lighting').check();
 await button(panel,'预览参数变更').click();
 await apply();
 const after=(await records()).find(row=>row.id==='lighting').config.choice.layers;
 assert.equal(after[0].instanceId,'lamp-B');
 assert.equal(after[0].colors.rgb.target_id,'lamp-A');
 assert.equal(after[0].custom_values.rgb,'#3162C4');
 assert.equal((await state()).jobs.length,0);
 synthetic.push({caseId:'M13',finding:'GAP_REPRODUCED',acceptedAndStored:true,
  actualLayer:after[0].instanceId,bindingTarget:after[0].colors.rgb.target_id});
 console.log(JSON.stringify({browser:context.browser().version(),nativeMessaging:false,remoteModelRequests:0,cases:synthetic},null,2));
}finally{
 await context?.close();
 assert.equal(dirname(resolve(temp)),resolve(tmpdir()));
 assert(basename(temp).startsWith('yingzuo-night-m-'));
 await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}
