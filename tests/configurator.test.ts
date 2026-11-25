import 'fake-indexeddb/auto';
import {Store} from '../src/background/store';
import {exportBackup,importBackup} from '../src/background/backup';
import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,changeFoundation,effective,fromPreset,initialConfig,original,preview,randomChoice,readLibrary} from '../src/shared/configurator';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {generationPrompt,makeSnapshot,reversePrompt} from '../src/shared/domain';
import {DEFAULT_PREFS} from '../src/shared/defaults';
const body=builtinLibraries.female_body,camera=builtinLibraries.camera_variation;
test('body and camera packages retain every option, preset and valid ID',()=>{
 for(const [lib,groups,options,presets] of [[body,15,117,20],[camera,9,114,18]] as const){
  assert.equal(lib.variables.length,groups);assert.equal(new Set(lib.variables.flatMap(v=>v.options.map(o=>o.id))).size,options);assert.equal(lib.presets.length,presets);
  const loaded=readLibrary(JSON.parse(JSON.stringify(lib)));for(const p of lib.presets){
   for(const compact of [true,false]){const t=preview(loaded,fromPreset(p),compact).text;assert.ok(t.length>40);assert.doesNotMatch(t,/\{\{|\}\}/);assert.equal(t,preview(lib,p,compact).text);}
  }
 }
 const p=camera.presets.find(p=>p.id==='CAM02')!;assert.match(preview(camera,p).text,/3–5米/);
 assert.match(preview(camera,camera.presets[0]).text,/18mm/);
 assert.deepEqual(initialConfig(body).choice.selections.soft_tissue,['ST04']);
});
test('base defaults, explicit suppression, custom wording, slots and nonblocking conflicts',()=>{
 const c=blank();c.selections.base_type=['BT06'];assert.deepEqual(effective(body,c).shoulders,['SB03']);
 c.selections.shoulders=['SB01','SB04','SB07'];c.selections.waist=[];c.selections.frame=[original];c.custom_values.height='只沿用我指定的身高  设定。';
 const result=preview(body,c);assert.ok(result.issues.some(s=>s.includes('窄肩')));assert.ok(!result.codes.includes('SB03'));
 assert.match(result.text,/只沿用我指定的身高  设定。/);assert.doesNotMatch(result.text,/腰腹形态：|基础体型：/);assert.match(result.text,/骨架大小：沿用原设定/);
 assert.notEqual(preview(body,c,true).text,result.text);
 const bad=structuredClone(body);bad.presets[0].selections.torso=['TP02','TP04'];assert.throws(()=>readLibrary(bad),/互斥/);
 for(const lib of [body,camera]){const c=randomChoice(lib);assert.ok(preview(lib,c).text);assert.doesNotThrow(()=>readLibrary({...lib,presets:[{id:'copy',name:'copy',...c}],default_preset:undefined}));}
});
test('applied parameter text is frozen in final output for every provider and excluded from reverse',()=>{
 for(const provider of ['codex','evolink','chatgpt'] as const){
  const inputs={identity:false,source:false,recipe:true,decompose:false,white:false,parameters:[{id:'camera_variation',name:'镜头',text:'专用机位指令',ratio:'16:9' as const}]};
  const req={provider,inputs,kind:'generate' as const,mode:'prompt' as const,prompt:'手写的主体'};
  const s=makeSnapshot(req,[],[],DEFAULT_PREFS,[]);inputs.parameters[0].text='后续更改';
  assert.match(generationPrompt(s),/专用机位指令/);assert.match(generationPrompt(s),/手写的主体/);assert.equal(s.ratio,'16:9');
  const reverse=makeSnapshot({...req,kind:'reverse',sourceId:'sample'},[],[],DEFAULT_PREFS,[]);assert.equal(reverse.inputs?.parameters,undefined);assert.doesNotMatch(reversePrompt(reverse),/专用机位指令|后续更改/);
 }
});

test('changing the foundation preserves independently edited shoulder line and updates inherited width',()=>{
 const p=body.presets[0],choice=fromPreset(p);
 choice.selections.shoulders=['SB01','SB04'];
 const update=changeFoundation(body,choice,body.variables[0],['BT06'],p);
 update.selections.base_type=['BT06'];
 assert.deepEqual(effective(body,update).shoulders,['SB03','SB04']);
});

test('new JSON library renders and survives full backup round trip with custom choices and favorites',async()=>{
 const lighting=readLibrary({library_id:'lighting',name:'测试光影库',version:'1',template:{prefix:'光照',suffix:''},variables:[{id:'key',name:'主光',options:[{id:'LIGHT01',name:'侧光',prompt:'主光从人物侧面照入。',short_prompt:'侧光'}]}],presets:[{id:'LIGHTPRE',name:'日光',selections:{key:'LIGHT01'}}]});
 const config={...initialConfig(lighting),library:lighting,favorites:['LIGHTPRE']};
 const db=new Store('config-source-'+crypto.randomUUID()),dest=new Store('config-dest-'+crypto.randomUUID());
 try{
  await db.seed();await dest.seed();
  const saved={id:'lighting',version:1,config};await db.put('meta',{id:'parameter-library:lighting',value:saved});
  const zip=await exportBackup(db,DEFAULT_PREFS);await importBackup(dest,zip,'keep');
  const got=(await dest.get('meta','parameter-library:lighting'))!.value as typeof saved;
  assert.deepEqual(got.config.favorites,['LIGHTPRE']);assert.match(preview(got.config.library,got.config.choice).text,/主光从人物侧面照入/);
 }finally{await db.close();await dest.close();}
});
