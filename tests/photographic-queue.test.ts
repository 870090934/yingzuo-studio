import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {saveColor} from '../src/background/color-studio';
import {makeAsset} from '../src/shared/color/assets';
import {palette,swatch} from '../src/shared/color/color';
import type {AdoptedPalette} from '../src/shared/color/photographic';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {blank} from '../src/shared/configurator';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import type {CreateRequest,Template} from '../src/shared/types';

const library=builtinLibraries.photographic_color;
const mismatch=/没有匹配的采用版本/;
function request(adoptedPalette?:AdoptedPalette):CreateRequest{
 return {kind:'generate',mode:'prompt',prompt:'窗边的瓷杯',sourceId:'sample',forceNew:true,inputs:{
  recipe:true,source:false,identity:false,decompose:false,white:false,
  parameters:[{id:library.library_id,name:library.name,text:'窗边柔和的冷色',adoptedPalette}]
 }};
}
async function setup(){
 const db=new Store(crypto.randomUUID());
 await db.seed();
 await db.put('images',{id:'sample',blob:new Blob(['sample']),thumb:new Blob(['thumb'])});
 const manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS);
 // Exercise the production queue and IndexedDB, with its execution worker paused.
 Object.defineProperty(manager,'pump',{value:async()=>{}});
 const colors=palette([swatch('#456789')]);
 const asset=await saveColor(db,makeAsset('合成色板',{kind:'palette',palette:colors}));
 const v1={assetId:asset.id,revision:asset.revision,palette:colors};
 return {db,manager,asset,v1};
}
test('active block on ordinary and prepared submissions validates ID, revision and content; frozen retries survive deletion',async()=>{
 const {db,manager,asset,v1}=await setup();
 try{
  const req=request(v1);
  const [job]=await manager.create(req);
  const held=await manager.freezePreparation(req,['reverse'],true);
  assert.equal((await manager.prepare(req,['reverse'],true,held)).length,2);
  const v2Colors=palette([swatch('#FAAB32')]);
  const latest=await saveColor(db,{...asset,data:{kind:'palette',palette:v2Colors}});
  const v2={assetId:latest.id,revision:latest.revision,palette:v2Colors};
  const before=(await db.all('jobs')).length;
  await assert.rejects(manager.create(req),mismatch);
  await assert.rejects(manager.create(req,job.snapshot),mismatch);
  await assert.rejects(manager.prepare(req,['reverse'],true,held),mismatch);
  await assert.rejects(manager.freezePreparation(req,['reverse'],true),mismatch);
  await assert.rejects(manager.prepare(req,['reverse'],true),mismatch);
  await assert.rejects(manager.create(request({...v2,palette:v1.palette})),mismatch);
  await assert.rejects(manager.create(request({...v2,assetId:'foreign'})),mismatch);
  assert.equal((await db.all('jobs')).length,before);
  assert.equal((await manager.create(request(v2))).length,1);
  assert.equal((await manager.prepare(request(v2),['reverse'],true)).length,2);
  await db.deleteColorRevision(latest.id,latest.revision);
  await assert.rejects(manager.create(request(v2)),mismatch);
  await assert.rejects(manager.prepare(request(v2),['reverse'],true),mismatch);
  await db.put('jobs',{...job,status:'interrupted'});
  await manager.reconcile(job.id);
  await manager.retry(job.id);
  const retried=await db.get('jobs',job.id);
  assert.equal(retried?.status,'queued');
  assert.deepEqual(retried.snapshot,job.snapshot);
  assert.equal((await manager.create(request())).length,1);
  assert.equal((await manager.prepare(request(),['reverse'],true)).length,2);
  assert.equal((await manager.prepare(req,['reverse'],false)).length,1);
 }finally{await db.close();}
});
test('an explicit block, including text only, takes precedence over the stale recipe adoption',async()=>{
 const {db,manager,asset,v1}=await setup();
 try{
  const module={id:library.library_id,libraryVersion:library.version,preset:'',choice:{...blank(),adoptedPalette:v1},text:'原先的配色'};
  const recipe:Template={...DEFAULT_TEMPLATES[0],id:'recipe-color',kind:'generation',instruction:module.text,photography:{schema:1,modules:[module]}};
  await db.put('templates',recipe);
  const v2={...v1,revision:(await saveColor(db,asset)).revision};
  for(const active of [v2,undefined]){
   const req=request(active);Object.assign(req.inputs!,{generationRecipeId:recipe.id,includePanelPrompt:true});
   for(const job of [...await manager.create(req),...await manager.prepare(req,['reverse'],true)].filter(j=>j.kind==='generate')){
    assert.equal(job.snapshot.generationRecipe?.photographicColor,undefined);
    assert.equal(job.snapshot.inputs?.parameters?.[0].adoptedPalette?.revision,active?.revision);
   }
   for(const selector of [{templateId:recipe.id},{templateOverride:recipe}]){
    const generic={...request(active),...selector};
    const [fresh]=await manager.create(generic);
    assert.ok(!fresh.snapshot.prompt.includes(module.text));
    delete generic.inputs!.parameters;
    await assert.rejects(manager.create(generic),mismatch);
    await assert.rejects(manager.prepare(generic,['white'],true),mismatch);
    const replaced=await manager.prepare(generic,['reverse'],true);
    const reverseSnapshot=replaced.find(job=>job.kind==='generate')!.snapshot;
    assert.equal(reverseSnapshot.prompt,'');
    assert.equal(reverseSnapshot.template?.photography,undefined);
    assert.equal((await manager.create({kind:'generate',forceNew:true},{...reverseSnapshot,prompt:'反推的蓝杯子'})).length,1);
   }
   delete req.inputs!.parameters;
   await assert.rejects(manager.create(req),mismatch);
   await assert.rejects(manager.prepare(req,['reverse'],true),mismatch);
  }
 }finally{await db.close();}
});
test('palette change after preflight aborts the whole enqueue transaction',async()=>{
 for(const prepared of [false,true]){
  const {db,manager,asset,v1}=await setup();
  try{
   const write=db.write.bind(db);
   db.write=async ops=>{
    if(ops.some(op=>op.table==='jobs'))await saveColor(db,asset);
    return write(ops);
   };
   const req={...request(v1),count:3};
   await assert.rejects(prepared?manager.prepare(req,['reverse'],true):manager.create(req),mismatch);
   assert.deepEqual(await db.all('jobs'),[]);
  }finally{await db.close();}
 }
});
