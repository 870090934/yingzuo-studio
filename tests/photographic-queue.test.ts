import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {exportBackup,importBackup} from '../src/background/backup';
import {generationPrompt} from '../src/shared/domain';
import {saveColor} from '../src/background/color-studio';
import {makeAsset} from '../src/shared/color/assets';
import {palette,swatch} from '../src/shared/color/color';
import type {AdoptedPalette} from '../src/shared/color/photographic';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {blank,initialConfig} from '../src/shared/configurator';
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

test('an intact color module is replaced in edited recipe text without changing handwritten lines',async()=>{
 const {db,manager,asset,v1}=await setup();
 try{
  const oldText='整体：旧 HEX #456789\n保护：保留基础肤色';
  const module={id:library.library_id,libraryVersion:library.version,preset:'',choice:{...blank(),adoptedPalette:v1},text:oldText};
  const lighting=builtinLibraries.lighting;
  const other={id:lighting.library_id,libraryVersion:lighting.version,preset:'',choice:blank(),text:'柔和侧光'};
  const prefix='  手写主体：窗边瓷杯  \n', middle='\n手写中段：一个空杯。 \n', suffix='\n 手写尾注：保留原标点！  ';
  const text=prefix+other.text+middle+oldText+suffix;
  const recipe:Template={...DEFAULT_TEMPLATES[0],id:'edited-color',kind:'generation',instruction:text,photography:{schema:1,modules:[other,module]}};
  await db.put('templates',recipe);
  const good=palette([swatch('#102938')]),next=await saveColor(db,makeAsset('独立配色',{kind:'palette',palette:good}));
  const adopted={assetId:next.id,revision:next.revision,palette:good};
  const requestWith=(adoption?:AdoptedPalette)=>({...request(adoption),inputs:{...request(adoption).inputs!,generationRecipeId:recipe.id,includePanelPrompt:true}});
  for(const update of ['revision','delete']){
   if(update==='revision')await saveColor(db,asset);
   else await db.deleteColorRevision(asset.id,2);
   for(const current of [adopted,undefined]){
    const req=requestWith(current);
    req.inputs.parameters![0].text=current?'独立配色 #102938':'仅使用冷蓝与银灰';
    for(const job of [...await manager.create(req),...(await manager.prepare(req,['reverse'],true)).filter(j=>j.kind==='generate')]){
     assert.equal(job.snapshot.prompt,prefix+other.text+middle+suffix);
     assert.equal(job.snapshot.generationRecipe?.photographicColor,undefined);
     const final=generationPrompt(job.snapshot);
     assert.ok(final.includes(prefix+other.text+middle+suffix));
     assert.ok(final.includes(req.inputs.parameters![0].text));
     assert.doesNotMatch(final,/#456789/i);
    }
   }
  }
  const plain=requestWith();delete plain.inputs.parameters;
  await assert.rejects(manager.create(plain),mismatch);
  assert.equal((await db.get('templates',recipe.id))?.instruction,text);
 }finally{await db.close();}
});

test('rewritten, duplicated or residual old color instructions reject the entire enqueue without editing the recipe',async()=>{
 const {db,manager,asset,v1}=await setup();
 try{
  const oldText='整体：旧方案 #456789\n保护：保留肤色';
  const module={id:library.library_id,libraryVersion:library.version,preset:'',choice:{...blank(),adoptedPalette:v1},text:oldText};
  await db.deleteColorRevision(asset.id,asset.revision);
  for(const instruction of [
   '玻璃杯\n'+oldText.replace('旧方案','手工编辑原色彩段'),
   oldText.replace('\n','\n手工插入原段内部\n'),
   oldText+'\n手写尾注：仍指定 #456789',
   oldText+'\n手写尾注\n'+oldText,
  ]){
   const recipe:Template={...DEFAULT_TEMPLATES[0],id:'ambiguous-color',kind:'generation',instruction,photography:{schema:1,modules:[module]}};
   await db.put('templates',recipe);
   const req={...request(),count:3};Object.assign(req.inputs!,{generationRecipeId:recipe.id,includePanelPrompt:true});
   await assert.rejects(manager.create(req),/色彩.*冲突/);
   await assert.rejects(manager.prepare(req,['reverse'],true),/色彩.*冲突/);
   assert.deepEqual(await db.all('jobs'),[]);
   assert.equal((await db.get('templates',recipe.id))?.instruction,instruction);
  }
 }finally{await db.close();}
});

test('ZIP-restored version and option mismatches reject fresh jobs while the original frozen task can retry',async()=>{
 const origin=new Store(crypto.randomUUID()),{db,manager}=await setup();
 try{
  const camera=builtinLibraries.camera_variation;
  const row={id:camera.library_id,libraryVersion:camera.version,preset:'',text:'冻结镜头要求',choice:blank()};
  const recipe:Template={...DEFAULT_TEMPLATES[0],id:'archived-combination',kind:'generation',instruction:row.text,
   photography:{schema:1,modules:[row]}};
  await db.put('templates',recipe);
  const req={...request(),count:3,inputs:{...request().inputs!,generationRecipeId:recipe.id}};
  delete req.inputs.parameters;
  const [frozen]=await manager.create({...req,count:1,sourceId:undefined});
  const beforeMarker={...frozen,snapshot:{...frozen.snapshot,generationRecipe:{...frozen.snapshot.generationRecipe!,photography:undefined}}};
  await db.put('jobs',beforeMarker);
  assert.equal((await manager.create({...req,count:1,sourceId:undefined,forceNew:false}))[0].id,frozen.id);
  const held=await manager.freezePreparation(req,['reverse'],true);
  await origin.put('jobs',{...frozen,status:'failed'});
  const probes=[
   {...recipe,photography:{schema:1 as const,modules:[{...row,libraryVersion:'retired'}]}},
   {...recipe,id:'archived-removed-option',photography:{schema:1 as const,modules:[{...row,choice:{...blank(),selections:{[camera.variables[0].id]:['REMOVED_OPTION']}}}]}},
  ];
  for(const probe of probes)await origin.put('templates',probe);
  await db.remove('templates',recipe.id);
  await db.remove('jobs',frozen.id);
  await importBackup(db,await exportBackup(origin,DEFAULT_PREFS),'copy');
  const before=await db.all('jobs');
  for(const probe of probes){
   assert.match((await db.get('templates',probe.id))!.description,/待复核|复核/);
   const fresh={...req,inputs:{...req.inputs,generationRecipeId:probe.id}};
   await assert.rejects(manager.create(fresh),/版本|选项/);
   await assert.rejects(manager.prepare(fresh,['reverse'],true),/版本|选项/);
   assert.deepEqual(await db.all('jobs'),before);
  }
  await assert.rejects(manager.prepare(req,['reverse'],true,held),/版本|选项/);
  assert.deepEqual(await db.all('jobs'),before);
  assert.equal(JSON.stringify(before[0].snapshot),JSON.stringify(frozen.snapshot));
  await manager.retry(frozen.id);
  assert.deepEqual((await db.get('jobs',frozen.id))?.snapshot,before[0].snapshot);
 }finally{await origin.close();await db.close();}
});

test('using the registered user library succeeds until a selected option is removed during the enqueue transaction',async()=>{
 for(const prepared of [false,true]){
  const {db,manager}=await setup();
  try{
   const lib=structuredClone(library),variable=lib.variables[0],selected=structuredClone(variable.options[0]);
   selected.id='S02_CUSTOM_CHOICE';
   variable.options.push(selected);
   const record={id:lib.library_id,version:5,config:{...initialConfig(lib),library:lib}};
   const key='parameter-library:'+lib.library_id;
   await db.put('meta',{id:key,value:record});
   const choice={...blank(),selections:{[variable.id]:[selected.id]}};
   const text='手写主体，应用已注册的自定义色彩选项';
   const row={id:lib.library_id,libraryVersion:lib.version,preset:'',text:'自由色彩',choice};
   const recipe:Template={...DEFAULT_TEMPLATES[0],id:'custom-definition',kind:'generation',instruction:text,
    photography:{schema:1,modules:[row]}};
   await db.put('templates',recipe);
   const req={...request(),count:3,inputs:{...request().inputs!,generationRecipeId:recipe.id}};
   delete req.inputs.parameters;
   const generate=()=>prepared?manager.prepare(req,['reverse'],true):manager.create(req);
   assert.equal((await generate()).length,prepared?4:3);
   const before=await db.all('jobs');
   const write=db.write.bind(db);
   db.write=async ops=>{
    if(ops.some(op=>op.table==='jobs')){
     const changed=structuredClone(record);
     changed.version++;
     changed.config.library.variables[0].options.pop();
     await write([{table:'meta',value:{id:key,value:changed}}]);
    }
    return write(ops);
   };
   await assert.rejects(generate(),/无效的变量或选项引用/);
   assert.deepEqual(await db.all('jobs'),before);
  }finally{await db.close();}
 }
});

test('legacy reverse replaces an edited generic template before evaluating any color override',async()=>{
 const {db,manager,v1}=await setup();
 try{
  const oldText='整体：旧配色 #456789\n空间：以背景色为主';
  const module={id:library.library_id,libraryVersion:library.version,preset:'',choice:{...blank(),adoptedPalette:v1},text:oldText};
  const recipe:Template={...DEFAULT_TEMPLATES[0],id:'legacy-reverse-color',kind:'generation',
   instruction:oldText.replace('\n','\n手写插入：先出现白色瓷杯\n'),photography:{schema:1,modules:[module]}};
  await db.put('templates',recipe);
  for(const selector of [{templateId:recipe.id},{templateOverride:recipe}]){
   const req={...request(),...selector};
   await assert.rejects(manager.create(req),/色彩.*冲突/);
   const group=await manager.prepare(req,['reverse'],true);
   const snapshot=group.find(job=>job.kind==='generate')!.snapshot;
   assert.equal(snapshot.prompt,'');
   assert.equal(snapshot.template?.photography,undefined);
   const final=generationPrompt(snapshot,'本轮反推得到的蓝色瓷杯');
   assert.match(final,/本轮反推得到的蓝色瓷杯/);
   assert.match(final,/窗边柔和的冷色/);
   assert.doesNotMatch(final,/#456789|手写插入/);
  }
 }finally{await db.close();}
});
