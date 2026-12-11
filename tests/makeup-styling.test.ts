import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {exportBackup,importBackup} from '../src/background/backup';
import {listParameterLibraries} from '../src/background/parameter-upgrade';
import {Store} from '../src/background/store';
import {blank,fromPreset,initialConfig,original,preview,readLibrary,validateChoice} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {adoptedSkinMakeup,chooseMakeupPreset,makeupLibraryId} from '../src/shared/makeup-styling';
import {builtinLibraries,photographyConfiguratorIds,validateSavedParameters,type SavedParameters} from '../src/shared/parameter-catalog';
import {parameterBlocks,type ParameterBlock} from '../src/shared/parameter-blocks';
import {matchesHelp} from '../src/shared/parameter-help';
import {retainLockedFields} from '../src/shared/parameter-locks';
import {makeupReferences} from '../src/ui/makeup-references';
import suggestions from '../collaboration/specifications/portrait-specialist-modules/makeup-styling/look-suggestions.json';

const lib=builtinLibraries[makeupLibraryId];
const byId=(id:string)=>lib.presets.find(p=>p.id===id)!;

test('makeup options, independently usable presets, source links and Look suggestions match the registered library',()=>{
 assert.equal(lib.version,suggestions.version);
 assert.equal(suggestions.library_id,lib.library_id);
 assert.equal(photographyConfiguratorIds.has(makeupLibraryId),false);
 assert.equal(preview(lib,initialConfig(lib).choice).text,'');
 assert.equal(new Set(lib.variables.map(v=>v.group)).size,4);
 const roundTrip=readLibrary(JSON.parse(JSON.stringify(lib)));
 assert.deepEqual(roundTrip,lib);
 assert.match(roundTrip.parameter_guide!,/^# /);
 for(const v of roundTrip.variables){
  assert.ok(v.control_content);
  assert.ok(v.options.every(o=>o.description&&o.short_prompt&&matchesHelp(o,o.description)));
 }
 for(const p of lib.presets){
  assert.ok(p.visual_effect&&p.recommended_usage&&p.usage_tips);
  assert.ok(makeupReferences[p.id]?.every(ref=>new URL(ref.url).protocol==='https:'));
  assert.equal(p.preview_image,undefined);
  const full=preview(lib,p),short=preview(lib,p,true);
  assert.equal(full.missing.length,0);
  assert.equal(full.issues.length,0);
  assert.ok(full.text.includes('脸型、五官结构'));
  assert.notEqual(full.text,short.text);
  assert.deepEqual(full.codes,short.codes);
  assert.doesNotMatch(full.text,/底妆质感：|基础肤色：|皮肤纹理：/);
 }
 for(const row of suggestions.entries){
  const preset=byId(row.preset_id);
  assert.ok(preset);
  for(const [key,value] of Object.entries(row.selections))assert.deepEqual(preset.selections[key],value);
 }
});

test('scoped adoption preserves the other group, original and custom fields, and warns about incompatible attachments',()=>{
 const current={...blank(),selections:{hair_form:['HA_FORM_BUN'],hair_part:[original],hair_color:[]},custom_values:{hair_color:'黑发末端深茶渐变'}};
 const next=chooseMakeupPreset(lib,current,byId('MS_RED'),'makeup');
 assert.deepEqual(next.selections.hair_form,['HA_FORM_BUN']);
 assert.deepEqual(next.selections.hair_part,[original]);
 assert.equal(next.custom_values.hair_color,'黑发末端深茶渐变');
 const all=retainLockedFields(lib,next,fromPreset(byId('MS_PASTEL')),['hair_color','hair_part']);
 assert.deepEqual(all.selections.hair_color,[]);
 assert.deepEqual(all.selections.hair_part,[original]);
 assert.equal(all.custom_values.hair_color,current.custom_values.hair_color);
 const preserved=retainLockedFields(lib,blank(),all,['hair_form','lip_color']);
 assert.deepEqual(preserved.selections.hair_form,[]);
 assert.deepEqual(preserved.selections.lip_color,[]);
 all.selections.eye_shadow=[];
 all.selections.hair_accessory=['HA_PIN_BUN'];
 validateChoice(lib,all);
 for(const compact of [false,true]){
  const result=preview(lib,all,compact);
  assert.doesNotMatch(result.text,/眼影：/);
  assert.match(result.text,/分缝与刘海：沿用原设定/);
  assert.match(result.text,/发色：黑发末端深茶渐变/);
  assert.match(result.issues.join(),/需要低发髻/);
 }
});

test('skin context reports rendered legacy wording or structured selection without mutating the applied block',()=>{
 const skin=builtinLibraries.skin_surface;
 const legacy={id:skin.library_id,name:skin.name,text:'基础肤色：自然\n底妆质感：既有缎面\n局部高光：自然'};
 const current={...legacy,text:'自定义展示',lookChoice:{...blank(),selections:{makeup:['MK04']}}};
 assert.equal(adoptedSkinMakeup(skin,legacy),'既有缎面');
 assert.equal(adoptedSkinMakeup(skin,current),'柔雾底妆');
 assert.equal(adoptedSkinMakeup(skin,{...current,lookChoice:{...blank(),selections:{makeup:[original]}}}),'沿用原设定');
 assert.equal(adoptedSkinMakeup(skin,undefined),undefined);
 assert.deepEqual(current.lookChoice.selections,{makeup:['MK04']});
});

test('makeup backups retain built-in and custom configuration and frozen blocks using the current storage format',async()=>{
 const a=new Store(crypto.randomUUID()),b=new Store(crypto.randomUUID());
 try{
  const preset={...byId('MS_RED'),id:'P-makeup-example',name:'自定义妆造',custom:true};
  const choice=fromPreset(preset);
  choice.selections.eye_shadow=[];
  choice.selections.hair_part=[original];
  choice.selections.lip_color=[];
  choice.custom_values.lip_color='薄涂石榴红';
  const result=preview(lib,choice);
  const block:ParameterBlock={id:lib.library_id,name:lib.name,text:result.text,
   optionIds:result.codes.filter(id=>lib.variables.some(v=>v.options.some(o=>o.id===id)))};
  assert.deepEqual(parameterBlocks([block]),[block]);
  const savedLib=readLibrary({...lib,presets:[...lib.presets,preset]});
  const record:SavedParameters={id:lib.library_id,version:8,config:{...initialConfig(lib),library:savedLib,choice,
   preset:preset.id,lockedVariables:['hair_part'],favorites:[preset.id]}};
  validateSavedParameters(record);
  await a.put('meta',{id:'parameter-library:'+lib.library_id,value:record});
  const prefs=structuredClone(DEFAULT_PREFS);
  prefs.quick.inputs={...prefs.quick.inputs!,parameters:[block]};
  const bytes=await exportBackup(a,prefs);
  const restored=await importBackup(b,bytes,'keep');
  assert.deepEqual(restored.prefs.quick.inputs!.parameters,[block]);
  const row=(await listParameterLibraries(b)).find(row=>row.id===lib.library_id)!;
  assert.deepEqual(row.config.choice,choice);
  assert.deepEqual(row.config.favorites,[preset.id]);
  assert.deepEqual(row.config.lockedVariables,['hair_part']);
  assert.equal(row.config.library?.presets.find(p=>p.id===preset.id)?.name,preset.name);
 }finally{await a.close();await b.close();}
});
