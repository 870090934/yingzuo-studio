import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {professionalFavoriteRequest,professionalNavigationRequest,professionalPresetGroupRequest} from '../src/background/professional-navigation';
import {Store} from '../src/background/store';
import {initialConfig} from '../src/shared/configurator';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import type {ProfessionalLibraryDirectoryEntry} from '../src/shared/professional-navigation';
import {blankTemplate} from '../src/ui/Templates';

test('professional favorites are persistent and refuse an outdated preset without changing the configured choice',async()=>{
  const db=new Store('professional-favorite-'+crypto.randomUUID());
  try{
    const read=async()=>(await professionalNavigationRequest(db,{op:'list'}) as ProfessionalLibraryDirectoryEntry[])
      .find(row=>row.library.owner==='camera_variation')!;
    const initial=await read(),id=initial.presets[0].id;
    const favorite=(library:ProfessionalLibraryDirectoryEntry['library'],favorite:boolean,presetId?:string)=>
      professionalFavoriteRequest(db,{op:'favorite',library,favorite,...(presetId?{presetId}:{})});
    await favorite(initial.library,true);
    assert.equal((await read()).favorite,true);
    assert.equal(await db.get('meta','parameter-library:camera_variation'),undefined);
    await favorite(initial.library,true,id);
    const updated=await read();
    assert.equal(updated.presets.find(row=>row.id===id)?.favorite,true);
    const saved=await db.get('meta','parameter-library:camera_variation');
    const original=initialConfig(workspaceParameterLibraries.camera_variation);
    assert.deepEqual(saved?.value,{id:'camera_variation',version:1,config:{...original,favorites:[...new Set([...original.favorites,id])]}});
    await assert.rejects(favorite(initial.library,false,id),/重新选择/);
    await assert.rejects(favorite(updated.library,true,'unknown'),/重新选择/);
    assert.deepEqual(await db.get('meta','parameter-library:camera_variation'),saved);
    await favorite(updated.library,false,id);
    assert.equal((await read()).presets.find(row=>row.id===id)?.favorite,undefined);
    assert.equal((await read()).favorite,true);
    assert.deepEqual(await db.all('jobs'),[]);
  }finally{await db.close();}
});

test('P09 first directory read stays zero-write, and precise field navigation rejects an older owner revision', async () => {
  const db = new Store('professional-navigation-' + crypto.randomUUID());
  try {
    const directory = await professionalNavigationRequest(db, {op: 'list'}) as ProfessionalLibraryDirectoryEntry[];
    assert.equal(directory.length, 12);
    assert.deepEqual(await db.all('meta'), []);
    const camera = directory.find(entry => entry.library.owner === 'camera_variation')!;
    const target = {kind: 'library', library: camera.library, fieldId: 'aspect_ratio'};
    const result = await professionalNavigationRequest(db, {op: 'check', target});
    assert.deepEqual(result, {target, name: camera.name, detail: camera.fields.find(row => row.id === 'aspect_ratio')?.name});
    assert.deepEqual(await db.all('meta'), []);
    const light = directory.find(entry => entry.library.owner === 'lighting')!;
    await assert.rejects(professionalNavigationRequest(db, {op: 'check',
      target: {kind: 'library', library: light.library, fieldId: 'LH'}}), /重新选择/);

    const library = workspaceParameterLibraries.camera_variation;
    const owner = {id: 'camera_variation', version: 1, config: initialConfig(library)};
    await db.put('meta', {id: 'parameter-library:camera_variation', value: owner});
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target}), /重新选择/);
    const changed = {...target, library: {...target.library, ownerRevision: 1}};
    assert.deepEqual(await professionalNavigationRequest(db, {op: 'check', target: changed}), {...result, target: changed});
    assert.deepEqual(await db.all('meta'), [{id: 'parameter-library:camera_variation', value: owner}]);
  } finally { await db.close(); }
});

test('P09 template trial keeps precise kind/version, with no job or draft writes', async () => {
  const db = new Store('professional-template-trial-' + crypto.randomUUID());
  try {
    const template = {...blankTemplate('generation'), id: 'example', version: 2, name: '离线合成试拍'};
    await db.put('templates', template);
    const target = {kind: 'template', id: 'example', version: 2, templateKind: 'generation'};
    assert.deepEqual(await professionalNavigationRequest(db, {op: 'check', target}),
      {target, name: template.name, detail: template.description});
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target: {...target, version: 1}}), /重新选择/);
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target: {...target, templateKind: 'body'}}), /重新选择/);
    assert.deepEqual(await db.all('meta'), []);
    assert.deepEqual(await db.all('jobs'), []);
    assert.deepEqual(await db.all('templates'), [template]);
  } finally { await db.close(); }
});
test('compact workbench configuration returns saved choices and defaults without initializing or enriching old settings',async()=>{
  const db=new Store('workbench-configuration-read-'+crypto.randomUUID());
  try{
    const owner='lighting',library=workspaceParameterLibraries[owner];
    const metadataId='parameter-library:'+owner;
    const oldConfig={...initialConfig(library),savedFavoritesInitialized:false};
    const previous={id:metadataId,value:{id:owner,version:4,config:oldConfig}};
    await db.put('meta',previous);
    const records=await professionalNavigationRequest(db,{op:'configurations'}) as import('../src/shared/parameter-catalog').SavedParameters[];
    assert.deepEqual(records.find(row=>row.id===owner),previous.value);
    const camera=records.find(row=>row.id==='camera_variation');
    assert.equal(camera?.version,0);
    assert.equal(camera?.config.library?.version,workspaceParameterLibraries.camera_variation.version);
    assert.deepEqual(await db.all('meta'),[previous]);
    await assert.rejects(professionalNavigationRequest(db,{op:'configurations',owners:['face_morphology']}),/重新选择/);
    assert.deepEqual(await db.all('meta'),[previous]);
  }finally{await db.close();}
});
test('P09 exact definition returns registered or saved library data without reading draft or writing rows',async()=>{
  const db=new Store('professional-definition-'+crypto.randomUUID());
  try{
    const owner='camera_variation',key='parameter-library:'+owner;
    const base=workspaceParameterLibraries[owner];
    const identity={owner,libraryVersion:base.version,ownerRevision:0};
    const read=(library:unknown)=>professionalNavigationRequest(db,{op:'definition',library});
    assert.deepEqual(await read(identity),{identity,definition:base});
    assert.deepEqual(await db.all('meta'),[]);

    const definition={...base,name:'隔离自定义镜头库',version:'19.0.4'};
    const stored={id:key,value:{id:owner,version:4,config:{...initialConfig(definition),library:definition}}};
    await db.put('meta',stored);
    const exact={owner,libraryVersion:definition.version,ownerRevision:4};
    assert.deepEqual(await read(exact),{identity:exact,definition});
    await assert.rejects(read(identity),/重新选择/);
    await assert.rejects(read({...exact,ownerRevision:3}),/重新选择/);
    await assert.rejects(read({...exact,libraryVersion:base.version}),/重新选择/);
    await assert.rejects(read({...exact,owner:'unregistered'}),/重新选择/);
    await assert.rejects(read({...exact,selection:{}}),/重新选择/);
    assert.deepEqual(await db.all('meta'),[stored]);
    assert.deepEqual(await db.all('jobs'),[]);

    await db.write([{table:'meta',id:key}]);
    await assert.rejects(read(exact),/重新选择/);
    assert.deepEqual(await read(identity),{identity,definition:base});
    assert.deepEqual(await db.all('meta'),[]);
  }finally{await db.close();}
});


test('professional preset subgroups are scoped, preserve empty groups and move only custom presets',async()=>{
  const db=new Store('professional-preset-group-'+crypto.randomUUID());
  try{
    const owner='camera_variation',key='parameter-library:'+owner;
    const base=workspaceParameterLibraries[owner];
    const id='fixture-custom',group='镜头常用参考';
    const preset={...base.presets[0],id,name:'隔离自定义镜头',custom:true,category:'旧分类'};
    const library={...base,presets:[...base.presets,preset]};
    const config=initialConfig(library);
    await db.put('meta',{id:key,value:{id:owner,version:1,config:{...config,library}}});
    const read=async()=>(await professionalNavigationRequest(db,{op:'list'}) as ProfessionalLibraryDirectoryEntry[])
      .find(row=>row.library.owner===owner)!;
    const initial=await read();
    assert.deepEqual(initial.presetGroups,['旧分类']);
    const create=(row:ProfessionalLibraryDirectoryEntry,group:string)=>
      professionalPresetGroupRequest(db,{op:'preset-group.create',library:row.library,group});
    const assign=(row:ProfessionalLibraryDirectoryEntry,presetId:string,group:string)=>
      professionalPresetGroupRequest(db,{op:'preset-group.assign',library:row.library,presetId,group});
    await create(initial,group);
    const grouped=await read();
    assert.deepEqual(grouped.presetGroups,[group,'旧分类']);
    await assert.rejects(create(grouped,group),/同名/);
    await assert.rejects(create(grouped,'自定义'),/子栏目无效/);
    await assert.rejects(assign(initial,id,group),/重新选择/);
    await assert.rejects(assign(grouped,base.presets[0].id,group),/重新选择/);
    await assert.rejects(assign(grouped,id,'别的专业库栏目'),/重新选择/);
    assert.deepEqual(await read(),grouped);
    await assign(grouped,id,group);
    const moved=await read();
    assert.deepEqual(moved.presets.find(item=>item.id===id),{id,name:preset.name,group,custom:true,favorite:true});
    const {definition}=await professionalNavigationRequest(db,{op:'definition',library:moved.library}) as import('../src/shared/professional-navigation').ProfessionalLibraryDefinition;
    assert.deepEqual(definition.presets.slice(0,-1),base.presets);
    assert.deepEqual(definition.presets.at(-1),{...preset,category:group});
    await assign(moved,id,'');
    const ungrouped=await read();
    assert.deepEqual(ungrouped.presetGroups,[group]);
    assert.equal(ungrouped.presets.find(item=>item.id===id)?.group,undefined);
    assert.equal((await db.all('meta')).length,1);
    assert.deepEqual(await db.all('jobs'),[]);
  }finally{await db.close();}
});
