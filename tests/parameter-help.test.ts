import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {listParameterLibraries} from '../src/background/parameter-upgrade';
import {builtinLibraries,photographyConfiguratorIds} from '../src/shared/parameter-catalog';
import {initialConfig,preview,readLibrary} from '../src/shared/configurator';
import {matchesHelp,variableHelp,optionHelp,presetHelp} from '../src/shared/parameter-help';
import legacyLights from '../src/shared/parameter-libraries/legacy-lighting-prompts.json';

test('original photography groups, options, presets and guides survive round-trip and are searchable',()=>{
 let vars=0,options=0,presets=0;
 for(const lib of Object.values(builtinLibraries).filter(l=>photographyConfiguratorIds.has(l.library_id)&&l.library_id!=='photographic_color')){
  const restored=readLibrary(JSON.parse(JSON.stringify(lib)));
  assert.equal(restored.parameter_guide,lib.parameter_guide);assert.match(restored.parameter_guide!,/^# /);
  for(const v of restored.variables.filter(v=>v.control_content)){
   vars++;for(const key of variableHelp)assert.ok(v[key]);assert.ok(matchesHelp(v,v.usage_tips!));
   for(const o of v.options){options++;for(const key of optionHelp)assert.ok(o[key]);assert.ok(matchesHelp(o,o.recommended_usage!));assert.ok(o.short_prompt);}
  }
  for(const p of restored.presets){presets++;for(const k of presetHelp)assert.ok(p[k]);assert.ok(matchesHelp(p,p.core_combination!));}
 }
 assert.deepEqual([vars,options,presets],[97,918,143]);
});
test('help edits never enter either prompt mode; option prompt and short prompt do',()=>{
 const lib=structuredClone(builtinLibraries.camera_variation),v=lib.variables[0],o=v.options[0];
 const choice={selections:{[v.id]:[o.id]},custom_values:{}};
 const before=[preview(lib,choice,false).text,preview(lib,choice,true).text];
 for(const k of variableHelp)v[k]='仅供查看的测试说明';
 for(const k of optionHelp)o[k]='仅供查看的测试说明';
 for(const k of presetHelp)lib.presets[0][k]='仅供查看的测试说明';
 lib.parameter_guide='仅供查看的测试说明';assert.deepEqual([preview(lib,choice,false).text,preview(lib,choice,true).text],before);
 o.prompt='完整专用文字';o.short_prompt='短版专用文字';
 assert.match(preview(lib,choice).text,/完整专用文字/);assert.doesNotMatch(preview(lib,choice).text,/短版专用文字|测试说明/);
 assert.match(preview(lib,choice,true).text,/短版专用文字/);assert.doesNotMatch(preview(lib,choice,true).text,/完整专用文字|测试说明/);
 assert.throws(()=>readLibrary({...lib,parameter_guide:{}}),/说明格式/);
});
test('atomic migration preserves old user content, deletions, independent layers, favorites and original backup',async()=>{
 const db=new Store('metadata-'+crypto.randomUUID()),lib=structuredClone(builtinLibraries.lighting);
 try{
  delete lib.metadata_version;delete lib.documentation_version;delete lib.parameter_guide;
  for(const v of lib.variables){for(const k of variableHelp)delete v[k];for(const o of v.options)for(const k of optionHelp)delete o[k];}
  const env=lib.variables.find(v=>v.id==='EL')!;env.options[0].prompt=legacyLights.EL01;env.options[1].prompt='手动用词  保留原样';env.options[1].description='旧版手写定义';
  lib.variables[0].options.push({id:'MY01',name:'私有参数',prompt:'私有词'});
  const deleted=lib.presets.pop()!;const custom=structuredClone(lib.presets[0]);custom.id='MINE';custom.custom=true;custom.layers!.reverse();lib.presets.push(custom);
  const config={...initialConfig(lib),library:lib,preset:custom.id,choice:custom,favorites:[custom.id],compact:true};
  const record={id:'lighting',version:9,config};await db.put('meta',{id:'parameter-library:lighting',value:record});
  const [rows,again]=await Promise.all([listParameterLibraries(db),listParameterLibraries(db)]);assert.deepEqual(rows,again);assert.equal(rows.length,Object.keys(builtinLibraries).length);
  const next=rows.find(r=>r.id==='lighting')!;assert.equal(next.version,10);
  const current=next.config.library!,newEnv=current.variables.find(v=>v.id==='EL')!;
  assert.notEqual(newEnv.options[0].prompt,legacyLights.EL01);assert.equal(newEnv.options[1].prompt,'手动用词  保留原样');
  assert.equal(newEnv.options[1].description,'旧版手写定义');assert.ok(newEnv.options[1].technical_notes);
  assert.deepEqual(next.config.choice,custom);assert.deepEqual(next.config.favorites,['MINE']);assert.equal(next.config.compact,true);
  assert.equal(current.presets.some(p=>p.id===deleted.id),false);assert.equal(current.variables[0].options.at(-1)?.id,'MY01');
  assert.deepEqual((await db.get('meta','parameter-help-backup-v2:lighting'))?.value,record);
  assert.deepEqual(await listParameterLibraries(db),rows);
 }finally{await db.close();}
});
test('legacy saved combinations enter favorites once, including imported libraries',async()=>{
 const db=new Store('favorites-'+crypto.randomUUID());
 try{
  for(const key of ['lighting','imported-lights']){
   const lib=structuredClone(builtinLibraries.lighting);lib.library_id=key;
   lib.presets.push({...structuredClone(lib.presets[0]),id:'MY_LIGHT',name:'我的窗光',custom:true});
   const config={...initialConfig(lib),library:lib,favorites:['LIGHT02']};delete config.savedFavoritesInitialized;
   await db.put('meta',{id:'parameter-library:'+key,value:{id:key,version:3,config}});
  }
  const rows=await listParameterLibraries(db);
  for(const key of ['lighting','imported-lights']){
   const record=rows.find(row=>row.id===key)!;assert.deepEqual(record.config.favorites,['LIGHT02','MY_LIGHT']);
   record.config.favorites=['LIGHT02'];await db.put('meta',{id:'parameter-library:'+key,value:record});
  }
  const again=await listParameterLibraries(db);
  assert.deepEqual(again.find(row=>row.id==='imported-lights')!.config.favorites,['LIGHT02']);
  assert.deepEqual(again.find(row=>row.id==='lighting')!.config.favorites,['LIGHT02']);
 }finally{await db.close();}
});
