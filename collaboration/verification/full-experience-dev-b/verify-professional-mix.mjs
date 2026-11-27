import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {assertProfessionalMixPreview,professionalMixExclusions} from '../../../src/shared/professional-mix.ts';

const root=resolve(import.meta.dirname,'../../..');
assert.match(root,/^D:\\YingzuoStudio\\worktrees\\/i);
const dest='D:/YingzuoStudio/verification/full-experience-dev-b';
await mkdir(dest,{recursive:true});
const out=await mkdtemp(join(dest,'p04-mix-'));
const extension=join(out,'extension');
await cp(join(root,'dist/extension'),extension,{recursive:true});
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
manifest.permissions=['storage','unlimitedStorage'];
delete manifest.host_permissions;
delete manifest.content_scripts;
delete manifest.web_accessible_resources;
manifest.content_security_policy.extension_pages=
 "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'";
await writeFile(manifestPath,JSON.stringify(manifest));

const registered=process.argv.includes('--registered');
if(!registered)await build({
 entryPoints:[join(root,'src/background/index.ts')],outfile:join(extension,manifest.background.service_worker),
 bundle:true,platform:'browser',format:'esm',target:'chrome120',
 define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
 plugins:[{name:'p04-readonly-test-registration',setup(plugin){
  plugin.onLoad({filter:/[\\/]src[\\/]background[\\/]index\.ts$/},async({path})=>{
   const source=await readFile(path,'utf8');
   const after="if(!await authorized(m,sender))throw new Error('请求来源无效');";
   assert.equal(source.split(after).length,2);
   const testOnly="if(m.op==='professionalMix.review'){if(!isTrustedAgentPage(sender))throw Error('独立工作台');return readProfessionalMix(store,m.request,new Set(['camera_variation','lighting','pose_expression','scene_styling','visual_effects']));}";
   return {loader:'ts',resolveDir:join(root,'src/background'),
    contents:"import {readProfessionalMix} from './professional-mix';\n"+source.replace(after,after+testOnly)};
  });
 }}],
});
const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
 .replace(/[0-9a-f]/g,item=>'abcdefghijklmnop'[parseInt(item,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
assert.ok(process.env.CHROMIUM_PATH);
const context=await chromium.launchPersistentContext(join(out,'profile'),{
 executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,viewport:{width:1440,height:900},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+extension,'--load-extension='+extension],
});
const external=[],errors=[];
try{
 await context.route(/^https?:/i,route=>{external.push(route.request().method());return route.abort();});
 const url='chrome-extension://'+id+'/index.html?standalone=1';
 const page=await context.newPage(),other=await context.newPage();
 for(const tab of [page,other]){tab.on('pageerror',error=>errors.push(error.message));await tab.goto(url);}
 const send=async(op,fields={},tab=page)=>{
  const reply=await tab.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...fields});
  assert.equal(reply?.ok,true,reply?.error);
  return reply.data;
 };
 const unwrap=value=>{assert.ok(value.ok,JSON.stringify(value));return value.value;};
 const image=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const draw=canvas.getContext('2d');draw.fillStyle='#4e7384';draw.fillRect(0,0,32,32);
  return canvas.toDataURL('image/png');
 });
 const {id:sourceId}=await send('asset.add',{dataUrl:image,name:'P04 合成样片'});
 const manual='手写原文：人物、发型和衣装保持原样。';
 const previous=await send('state');
 assert.equal((await send('draft.save',{...previous.draft,sourceId,prompt:manual,promptEdited:true,expectedDraft:previous.draft,
  inputs:{source:true,identity:false,recipe:true,decompose:false,white:false}})).saved,true);
 await send('prefs.save',{prefs:{quick:{ratio:'1:1'}}});
 await send('portraitLook.open',{schema:2});
 const libraries=await send('parameters.list');
 const module=(id,selections)=>({id,libraryVersion:libraries.find(item=>item.id===id).config.library.version,
  preset:'',choice:{selections,custom_values:{}}});
 const save=(name,modules)=>send('template.save',{template:{id:'',kind:'generation',name,category:'摄影组合',
  instruction:'P04 本地摄影组合。',mode:'prompt',ratio:'auto',count:1,batch:'variants',identityStrategy:'none',
  change:[],preserve:[],variables:[],version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0,
  photography:{schema:1,modules}}});
 const main=await save('P04 主方案',[module('camera_variation',{aspect_ratio:['R02'],focal_length:['F02']}),module('lighting',{CR:['CR03']})]);
 const aux=await save('P04 辅方案',[module('camera_variation',{aspect_ratio:['R02'],focal_length:['F05']})]);
 const ratio='camera_variation/aspect_ratio',focal='camera_variation/focal_length',contrast='lighting/CR';
 const refs=[{id:main.id,version:main.version,role:'main'},{id:aux.id,version:aux.version,role:'auxiliary'}];
 const review=(fields={})=>send('professionalMix.review',{request:{sources:refs,scope:{kind:'workbench'},...fields}});
 const before=await send('state'),raw=await review();
 assert.deepEqual(raw.view.rows.find(row=>row.key===ratio).options[0].sources.map(source=>source.id),[main.id,aux.id]);
 assert.equal(raw.view.rows.find(row=>row.key===focal).status,'conflict');
 assert.equal((await review({selected:[ratio,contrast]})).handoff,undefined);
 const after=await send('state');
 for(const key of ['draft','jobs','templates','creations','assets','prefs'])assert.deepEqual(after[key],before[key]);
 const handoff=(await review({selected:[ratio]})).handoff;
 const open=await send('agent.open',{planId:handoff.source.id});
 const second=await send('agent.open',{planId:handoff.source.id},other);
 const excluded=professionalMixExclusions(handoff,open.plan);
 const prepare=async(sessionId,tab=page)=>unwrap(await send('agent.preview',{sessionId,excluded},tab));
 const first=await prepare(open.sessionId);
 const stale=await prepare(second.sessionId,other);
 assertProfessionalMixPreview(handoff,first);
 const request={sessionId:open.sessionId,token:first.token,operationId:'p04-once'};
 const receipt=unwrap(await send('agent.confirm',request));
 assert.deepEqual(unwrap(await send('agent.confirm',request)),receipt);
 assert.deepEqual(await send('agent.confirm',{sessionId:second.sessionId,token:stale.token,operationId:'p04-stale'},other),
  {ok:false,reason:'STALE'});
 const applied=await send('state');
 assert.equal(applied.prefs.quick.ratio,'3:4');
 assert.equal(applied.draft.prompt,manual);
 assert.deepEqual(applied.draft.inputs.parameters.map(block=>block.id),['camera_variation']);
 const undoInput={sessionId:open.sessionId,originalOperationId:receipt.operationId};
 const previewUndo=unwrap(await send('agent.undoPreview',undoInput));
 const undone=unwrap(await send('agent.undoConfirm',{...undoInput,token:previewUndo.token,operationId:'p04-undo'}));
 assert.equal(undone.originalOperationId,receipt.operationId);
 const restored=await send('state');
 assert.equal(restored.draft.prompt,manual);
 assert.equal(restored.prefs.quick.ratio,'1:1');
 const proposal=await review({selected:[ratio,focal],resolutions:{[focal]:'F05'},saveName:'P04 单 owner 另存'});
 assert.equal(proposal.draftForSave.id,'');
 const stored=await send('template.save',{template:proposal.draftForSave});
 assert.deepEqual(stored.photography.modules[0].choice.selections,{aspect_ratio:['R02'],focal_length:['F05']});
 assert.notEqual(stored.id,main.id);
 assert.equal(stored.instruction,stored.photography.modules[0].text);
 const final=await send('state');
 assert.deepEqual(final.templates.find(template=>template.id===main.id),main);
 assert.equal(final.draft.prompt,manual);
 assert.deepEqual(final.jobs,[]);
 assert.deepEqual(external,[]);
 assert.deepEqual(errors,[]);
 await writeFile(join(out,'evidence.json'),JSON.stringify({
  sourceSha:process.env.TEST_SOURCE_SHA,chromium:context.browser()?.version(),registered,offline:true,external,errors,
  zeroStateChangesOnReview:true,selectedField:receipt.rows[0].id,ownerRevisions:receipt.ownerRevisions,
  staleWindowRejected:true,idempotentReceipt:true,undoOf:undone.originalOperationId,savedTemplate:{version:stored.version,
   owner:stored.photography.modules[0].id,options:stored.photography.modules[0].choice.selections},
 },null,2)+'\n');
 console.log(join(out,'evidence.json'));
}finally{await context.close();}
