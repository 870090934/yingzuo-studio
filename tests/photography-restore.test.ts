import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {listColors,saveColor} from '../src/background/color-studio';
import {Store} from '../src/background/store';
import {blank,initialConfig} from '../src/shared/configurator';
import {makeAsset} from '../src/shared/color/assets';
import {palette,swatch} from '../src/shared/color/color';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {makeSnapshot,validateTemplate} from '../src/shared/domain';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {builtinLibraries,photographyLibraries,type SavedParameters} from '../src/shared/parameter-catalog';
import {approvedLibraries,type ModuleSelection} from '../src/shared/photography-registry';
import type {CreateRequest,Job,Template} from '../src/shared/types';

const color=builtinLibraries.photographic_color;
const moduleChoice=(id:string):ModuleSelection=>{
 const lib=builtinLibraries[id],config=initialConfig(lib);
 return {id,libraryVersion:lib.version,preset:config.preset,choice:config.choice};
};
const plan=(modules:ModuleSelection[]):Template=>({...DEFAULT_TEMPLATES[0],id:'test-plan',name:'测试摄影组合',kind:'generation',
 description:'原始说明',instruction:'冻结的原方案正文',photography:{schema:1,modules}});
const store=()=>new Store(crypto.randomUUID());
const key=(id:string)=>'parameter-library:'+id;
const saveRecord=(db:Store,r:SavedParameters)=>db.put('meta',{id:key(r.id),value:r});
const readRecord=async(db:Store,id:string)=>(await db.get('meta',key(id)))?.value as SavedParameters;

test('full backup preserves a replaced color-only recipe with independent subjects and rejects unexplained empty recipe text',async()=>{
 const a=store(),b=store();
 try{
  const row={...moduleChoice(color.library_id),text:'历史色彩'};
  const t=plan([row]);t.instruction=row.text;
  const body:Template={...t,id:'body',kind:'body',photography:undefined,instruction:'自然匀称的人物比例'};
  await a.put('templates',t);await a.put('templates',body);
  await a.saveAsset({id:'image',kind:'source',name:'合成参考',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['t'])});
  const inputs={source:false,identity:false,recipe:true,decompose:false,white:false,generationRecipeId:t.id,
   parameters:[{id:color.library_id,name:color.name,text:'当前色彩'}]};
  const request:CreateRequest={kind:'generate',inputs};
  const prefs={...DEFAULT_PREFS,generationExtraPrompt:'桌面的水杯'},templates=[t,body];
  const snapshot=(patch:Partial<CreateRequest>)=>makeSnapshot({...request,...patch},[],templates,prefs,[]);
  const makeJob=(id:string,s:Job['snapshot']):Job=>({id,groupId:id,kind:'generate',status:'done',stage:'完成',snapshot:s,index:0,createdAt:1,updatedAt:1,resultIds:[]});
  const source=snapshot({sourceId:'image',inputs:{...inputs,source:true}});
  const cases=[source,snapshot({inputs:{...inputs,white:true,whiteId:'image'}}),snapshot({modifications:'拍摄窗台上的水杯'}),
   snapshot({modificationReferences:[{assetId:'image',instruction:'参考杯子造型'}]}),
   snapshot({inputs:{...inputs,bodyTemplateId:body.id}}),snapshot({inputs:{...inputs,useExtraPrompt:true}})];
  for(const [i,s] of cases.entries()){assert.equal(s.prompt,'');await a.put('jobs',makeJob('job-'+i,s));}
  await a.put('creations',{id:'result',jobId:'job-0',assetId:'image',actualReferenceIds:['image'],prompt:'',snapshot:source,createdAt:1});
  const pending=preparationPlan({...request,sourceId:'image'},['white'],true,[],templates,prefs,[]);
  await a.put('jobs',{...makeJob('dependency',pending.preparations[0].snapshot),kind:'white',status:'queued'});
  await a.put('jobs',{...makeJob('waiting',pending.generation!),status:'queued',dependencies:[{kind:'white',jobId:'dependency'}]});
  const bytes=await exportBackup(a,prefs);
  assert.equal((await readBackup(bytes)).manifest.jobs.length,cases.length+2);
  await importBackup(b,bytes,'keep');
  for(const job of (await b.all('jobs')).filter(j=>j.kind==='generate')){
   assert.equal(job.snapshot.prompt,'');assert.deepEqual(job.snapshot.inputs?.parameters,inputs.parameters);
  }
  assert.equal((await b.get('creations','result'))?.snapshot.prompt,'');
  const assertInvalidBackup=async(patch:(manifest:Awaited<ReturnType<typeof readBackup>>['manifest'])=>void,message:RegExp)=>{
   await assert.rejects(exportBackup(a,prefs),message);
   const files=unzipSync(bytes);
   const manifest=JSON.parse(strFromU8(files['manifest.json']));
   patch(manifest);
   files['manifest.json']=strToU8(JSON.stringify(manifest));
   await assert.rejects(readBackup(zipSync(files)),message);
  };
  for(const bad of [
   {...source,inputs:{...source.inputs!,parameters:undefined}},
   {...source,inputs:{...source.inputs!,source:false}},
   {...source,generationRecipe:{...source.generationRecipe!,photographicColor:row}},
   {...source,inputs:{...source.inputs!,parameters:[{...inputs.parameters[0],text:''}]}},
  ]){
   const invalid=makeJob('invalid',bad);
   await a.put('jobs',invalid);
   await assertInvalidBackup(manifest=>{manifest.jobs.push(invalid);},/配方快照无效|参数/);
  }
  await a.remove('jobs','invalid');
  const incompatible={...t,instruction:'与色彩独立的明确场景'};
  await a.put('templates',incompatible);
  await assertInvalidBackup(manifest=>{
   manifest.templates=manifest.templates.map(item=>item.id===t.id?incompatible:item);
  },/配方快照无效/);
  await a.put('templates',{...t,version:t.version+1,instruction:'后续版本修改后的场景'});
  assert.equal((await readBackup(await exportBackup(a,prefs))).manifest.creations[0].snapshot.prompt,'');
 }finally{await a.close();await b.close();}
});

test('single template exports only its edited library definition and exact adopted asset',async()=>{
 const a=store(),b=store();
 try{
  const selected=await saveColor(a,makeAsset('采用色板',{kind:'palette',palette:palette([swatch('#113355')])}));
  assert.ok(selected.data.kind==='palette');
  await saveColor(a,makeAsset('其他色板',{kind:'palette',palette:palette([swatch('#FF0011')])}));
  const lib=structuredClone(color),row=moduleChoice(lib.library_id);
  const first=lib.variables[0].options[0];first.prompt='此定义随模板导出';
  lib.presets.push({...lib.presets[0],id:'PRIVATE',name:'无关个人预设',supplement:'同库秘密补充'});
  await saveRecord(a,{id:row.id,version:3,config:{...initialConfig(lib),library:lib,choice:{...blank(),supplement:'无关工作中正文'}}});
  await saveRecord(a,{id:'lighting',version:1,config:{...initialConfig(builtinLibraries.lighting),choice:{...blank(),supplement:'另库秘密补充'}}});
  row.choice.adoptedPalette={assetId:selected.id,revision:selected.revision,palette:selected.data.palette};
  const t=plan([row]);await a.put('templates',t);
  const prefs=structuredClone(DEFAULT_PREFS);prefs.generationExtraPrompt='全局私有提示词';
  const bytes=await exportBackup(a,prefs,{type:'template',id:t.id}),{manifest}=await readBackup(bytes);
  assert.deepEqual(manifest.colorAssets?.map(x=>x.id),[selected.id]);
  assert.deepEqual(manifest.parameterLibraries?.map(x=>x.id),[row.id]);
  assert.doesNotMatch(JSON.stringify(manifest),/无关个人预设|同库秘密补充|另库秘密补充|无关工作中正文|全局私有提示词|其他色板/);
  await importBackup(b,bytes,'keep');
  const restored=await b.get('templates',t.id),record=await readRecord(b,row.id);
  assert.deepEqual(restored,JSON.parse(JSON.stringify(t)));validateTemplate(restored!,approvedLibraries([record]));
  assert.equal(record.config.library!.variables[0].options[0].prompt,first.prompt);
  assert.equal((await listColors(b))[0].id,selected.id);
 }finally{await a.close();await b.close();}
});

test('an incompatible registered library refuses keep and copy with no partial writes',async()=>{
 const a=store(),b=store();
 try{
  const row=moduleChoice(color.library_id),t=plan([row]);
  await a.put('templates',t);
  await saveColor(a,makeAsset('随包色库',{kind:'palette',palette:palette([swatch('#113355')])}));
  const bytes=await exportBackup(a,DEFAULT_PREFS),target=structuredClone(color);
  const record={id:row.id,version:7,config:{...initialConfig(target),library:target}};
  for(const policy of ['copy','keep'] as const){
   for(const diff of ['version','semantics']){
    target.version=diff==='version'?'newer':color.version;
    target.variables[0].options[0].prompt=diff==='semantics'?'同 ID 已另作解释':color.variables[0].options[0].prompt;
    await saveRecord(b,record);
    await assert.rejects(importBackup(b,bytes,policy),/注册库.*版本或选项定义.*不兼容/);
    assert.deepEqual(await b.all('meta'),[{id:key(row.id),value:record}]);assert.deepEqual(await b.all('templates'),[]);
   }
  }
 }finally{await a.close();await b.close();}
});

test('copy remaps active color references while job and creation keep their frozen color ID and text',async()=>{
 const a=store(),b=store();
 try{
  const asset=await saveColor(a,makeAsset('原版',{kind:'palette',palette:palette([swatch('#314159')])}));
  assert.ok(asset.data.kind==='palette');
  await saveColor(b,{...makeAsset('同 ID 不同资产',{kind:'palette',palette:palette([swatch('#ABCDEF')])}),id:asset.id});
  const adoption={assetId:asset.id,revision:asset.revision,palette:asset.data.palette};
  const lib=structuredClone(color),row=moduleChoice(lib.library_id);row.choice.adoptedPalette=adoption;
  lib.presets[0].adoptedPalette=adoption;
  await saveRecord(a,{id:row.id,version:2,config:{...initialConfig(lib),library:lib,choice:row.choice}});
  await saveRecord(b,{id:row.id,version:9,config:initialConfig(color)});
  const t=plan([row]);await a.put('templates',t);
  const block={id:row.id,name:'色彩',text:'冻结的  色彩正文。',adoptedPalette:adoption};
  const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.inputs!.parameters=[block];
  const snapshot:Job['snapshot']={mode:'prompt',ratio:'1:1',count:1,batch:'variants',prompt:'冻结提示词',variables:{},preserve:[],inputs:{...prefs.quick.inputs!,parameters:[block]}};
  const j:Job={id:'job',groupId:'group',kind:'generate',status:'done',stage:'完成',snapshot,index:0,createdAt:1,updatedAt:1,resultIds:['result']};
  await a.put('jobs',j);
  await a.saveAsset({id:'result',kind:'result',name:'result',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['t'])});
  await a.put('creations',{id:'creation',jobId:j.id,assetId:'result',prompt:snapshot.prompt,snapshot,actualReferenceIds:[],createdAt:1});
  const bytes=await exportBackup(a,prefs),before=await b.all('meta');
  await assert.rejects(importBackup(b,bytes,'keep'),/色库.*同 ID 不同内容/);
  assert.deepEqual(await b.all('meta'),before);assert.deepEqual(await b.all('jobs'),[]);assert.deepEqual(await b.all('images'),[]);
  const restored=await importBackup(b,bytes,'copy'),copied=(await listColors(b)).find(x=>x.name==='原版')!;
  assert.notEqual(copied.id,asset.id);
  const copiedRecord=(await b.all('meta')).find(x=>x.id.startsWith(key('lib-')))!.value as SavedParameters;
  assert.equal(copiedRecord.config.choice.adoptedPalette!.assetId,copied.id);
  assert.equal(copiedRecord.config.library!.presets[0].adoptedPalette!.assetId,copied.id);
  const module=(await b.get('templates',t.id))!.photography!.modules[0];
  assert.equal(module.id,row.id);assert.equal(module.choice.adoptedPalette!.assetId,copied.id);
  assert.equal(restored.prefs.quick.inputs!.parameters![0].adoptedPalette!.assetId,copied.id);
  for(const item of [...await b.all('jobs'),...await b.all('creations')]){
   assert.equal(item.snapshot.prompt,snapshot.prompt);assert.deepEqual(item.snapshot.inputs!.parameters,JSON.parse(JSON.stringify([block])));
  }
 }finally{await a.close();await b.close();}
});

test('a single template with a missing or changed adopted palette preserves the old swatches as history',async()=>{
 const a=store(),b=store(),c=store();
 try{
  const asset=await saveColor(a,makeAsset('曾经采用',{kind:'palette',palette:palette([swatch('#55BB99')])}));
  assert.ok(asset.data.kind==='palette');
  const row=moduleChoice(color.library_id),adoption={assetId:asset.id,revision:asset.revision,palette:asset.data.palette};
  row.choice.adoptedPalette=adoption;const t=plan([row]);await a.put('templates',t);
  await saveColor(a,{...asset,data:{kind:'palette',palette:palette([swatch('#000000')])}});
  const bytes=await exportBackup(a,DEFAULT_PREFS,{type:'template',id:t.id});
  assert.equal((await readBackup(bytes)).manifest.colorAssets,undefined);
  await importBackup(b,bytes,'copy');const stored=await b.get('templates',t.id);
  assert.equal(stored?.instruction,t.instruction);assert.match(stored!.description,/仅保留历史快照/);
  assert.deepEqual(stored?.photography?.modules[0].choice.adoptedPalette,JSON.parse(JSON.stringify(adoption)));assert.deepEqual(await listColors(b),[]);
  await saveColor(c,{...makeAsset('冲突',{kind:'palette',palette:palette([swatch('#FFFFFF')])}),id:asset.id});
  for(const policy of ['copy','keep'] as const)await assert.rejects(importBackup(c,bytes,policy),/缺少可重映射/);
  assert.deepEqual(await c.all('templates'),[]);
  const local=(await listColors(c))[0];
  await saveColor(c,local); // A newer local revision can coexist with the archived template.
  await importBackup(c,bytes,'keep');
  const old=await c.get('templates',t.id);
  assert.equal(old?.instruction,t.instruction);assert.equal(old?.photography?.modules[0].choice.adoptedPalette?.revision,1);
  assert.match(old!.description,/待复核/);assert.equal((await listColors(c))[0].revision,2);
 }finally{await a.close();await b.close();await c.close();}
});

test('old five-module plans still apply and stale known choices remain readable without blocking other records',async()=>{
 const a=store(),b=store();
 try{
  const original=plan(Object.keys(photographyLibraries).filter(id=>id!==color.library_id).map(moduleChoice));
  await a.put('templates',original);
  const stale=plan([moduleChoice(color.library_id)]);stale.id='archived';
  stale.photography!.modules[0].choice.selections[color.variables[0].id]=['REMOVED_OPTION'];
  await a.put('templates',stale);
  await b.put('templates',stale);
  await importBackup(b,await exportBackup(a,DEFAULT_PREFS),'keep');
  validateTemplate((await b.get('templates',original.id))!);
  const archived=(await b.get('templates',stale.id))!;
  assert.equal(archived.instruction,stale.instruction);assert.deepEqual(archived.photography,stale.photography);
  assert.match(archived.description,/应用前需复核/);assert.throws(()=>validateTemplate(archived),/无效的变量或选项引用/);
 }finally{await a.close();await b.close();}
});
