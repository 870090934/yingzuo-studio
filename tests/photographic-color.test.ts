import {reconcileImportedPalettes} from '../src/shared/color/photographic';
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,fromPreset,initialConfig,preview,readLibrary,validateChoice} from '../src/shared/configurator';
import {builtinLibraries,photographyLibraries,workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {retainLockedFields} from '../src/shared/parameter-locks';
import {validatePhotography,maxPhotographyBytes} from '../src/shared/photography-registry';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {applyCreativeColor} from '../src/shared/color/creation';
import {palette,swatch} from '../src/shared/color/color';
import {makeSnapshot,snapshotReferences,generationPrompt} from '../src/shared/domain';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {exportBackup,importBackup} from '../src/background/backup';
import {Store} from '../src/background/store';

const lib=builtinLibraries.photographic_color;
const rows=Object.values(photographyLibraries).map(l=>({id:l.library_id,libraryVersion:l.version,preset:initialConfig(l).preset,choice:initialConfig(l).choice}));
test('48 photography and art choices round-trip with separate editable scoped outputs',()=>{
 const restored=readLibrary(JSON.parse(JSON.stringify(lib)));
 assert.deepEqual(['photography','art_color'].map(c=>restored.presets.filter(p=>p.category===c).length),[24,24]);
 assert.equal(new Set(lib.variables.map(v=>v.group)).size,30);assert.equal(lib.variables.length,37);
 const shortTexts=new Set(),fullTexts=new Set();
 for(const preset of restored.presets){
  const choice=fromPreset(preset);validateChoice(lib,choice);
  const full=preview(lib,choice),short=preview(lib,choice,true);
  assert.equal(full.missing.length,0,preset.id);assert.deepEqual(full.issues,[],preset.id);
  for(const label of ['整体','明度与彩度','空间与对象','保护'])assert.ok(full.text.includes(label+'：'),preset.id+' '+label);
  assert.ok(short.text.length<full.text.length,preset.id);
  assert.doesNotMatch(full.text+short.text,/#[0-9A-F]{6}|PC_PRE_|undefined/iu);
  fullTexts.add(full.text);shortTexts.add(short.text);
  const field=lib.variables.find(v=>v.id==='PC_A01_TONE')!;
  const original=choice.selections[field.id],edited=fromPreset(choice);
  edited.selections[field.id]=[field.options.find(o=>!original?.includes(o.id)&&o.emit_prompt!==false)!.id];
  assert.notEqual(preview(lib,edited).text,full.text,preset.id);
  assert.notEqual(preview(lib,edited,true).text,short.text,preset.id);
  const locked=retainLockedFields(lib,edited,fromPreset(restored.presets.at(-1)!),[field.id]);
  assert.deepEqual(locked.selections[field.id],edited.selections[field.id]);
  assert.ok(preview(lib,locked,false,[field.id]).text.includes('已锁定的'+field.name));
  const user=fromPreset(edited);user.custom_values[field.id]='  手写  A / B  ';user.supplement='前景原句  保留。';
  assert.ok(preview(lib,user,true).text.includes(user.custom_values[field.id]));assert.ok(preview(lib,user).text.endsWith(user.supplement));
 }
 assert.equal(fullTexts.size,48);assert.equal(shortTexts.size,48);
});
test('all emitted options have dynamic meanings and all silent options stay silent',()=>{
 let silent=0;
 for(const v of lib.variables)for(const o of v.options){
  const c={...blank(),selections:{[v.id]:[o.id]}};
  const full=preview(lib,c).text,short=preview(lib,c,true).text;
  if(o.emit_prompt===false){silent++;assert.equal(full+short,'');}
  else{assert.ok(full.includes(o.prompt.replace(/[。；，、]+$/u,'')),o.id);assert.ok(short.includes(o.semantic!.phrase.replace(/[。；，、]+$/u,'')),o.id);}
 }
 assert.equal(silent,8);
 const copy=structuredClone(lib),v=copy.variables[0],o=v.options[0];delete o.semantic;
 assert.match(preview(copy,{...blank(),selections:{[v.id]:[o.id]}}).issues.join(' '),new RegExp(o.id));
});
test('module plans validate a single, the original five, six and a future approved seventh, and reject invalid payloads',()=>{
 const plan=(modules:typeof rows)=>({schema:1,modules});
 validatePhotography(plan(rows.filter(r=>r.id!=='photographic_color')));validatePhotography(plan(rows));
 const seventh={...lib,library_id:'future'},next={...rows.at(-1)!,id:'future',libraryVersion:lib.version,choice:blank()};
 validatePhotography(plan([...rows,next]),{...photographyLibraries,future:seventh});validatePhotography(plan([rows[0]]));
 for(const id of ['makeup_styling','wardrobe_styling']){
  const specialist=workspaceParameterLibraries[id];
  assert.throws(()=>validatePhotography(plan([{...next,id,libraryVersion:specialist.version,choice:initialConfig(specialist).choice}])),/未知或重复模块/);
 }
 for(const invalid of [[rows[0],rows[0]],[next],[{...rows[0],libraryVersion:'obsolete'}],[{...rows[0],choice:{...blank(),selections:{unknown:['bad']}}}],[{...rows[0],choice:{...blank(),supplement:'色'.repeat(Math.ceil(maxPhotographyBytes/3))}}]])assert.throws(()=>validatePhotography(plan(invalid)));
});
test('explicit adoption freezes the palette and selected block independently of reference images',()=>{
 const choice=fromPreset(lib.presets[0]),asset={assetId:'test-asset',revision:3,palette:palette([swatch('#4C518E')])};
 choice.adoptedPalette=asset;
 const rendered=preview(lib,choice),block=parameterBlocks([{id:lib.library_id,name:lib.name,text:rendered.text,adoptedPalette:asset}])![0];
 const inputs={identity:false,source:false,recipe:true,decompose:false,white:false};
 const draft={sourceId:'unchecked',prompt:'手写主体',inputs};
 const applied=applyCreativeColor(draft,inputs,block,false);
 const replaced=applyCreativeColor(applied,applied.inputs!,{...block,text:'替换后的摄影色彩'},false);
 assert.equal(replaced.inputs?.parameters?.length,1);assert.equal(replaced.prompt,draft.prompt);
 const req={kind:'generate' as const,mode:'prompt' as const,sourceId:'unchecked',prompt:draft.prompt,inputs:applied.inputs};
 const snap=makeSnapshot(req,[],[],DEFAULT_PREFS,[]);
 assert.deepEqual(snapshotReferences(snap),[]);asset.palette.colors[0].hex='#000000';
 assert.equal(snap.inputs?.parameters?.[0].adoptedPalette?.palette.colors[0].hex,'#4C518E');
 assert.match(generationPrompt(snap),/#4C518E/);assert.throws(()=>makeSnapshot({...req,prompt:''},[],[],DEFAULT_PREFS,[]));
});
test('backup restores edited presets, favorite, current selections and lock state',async()=>{
 const a=new Store(crypto.randomUUID()),b=new Store(crypto.randomUUID());
 try{
  const l=structuredClone(lib),saved={...structuredClone(l.presets[0]),id:'CUSTOM_S02',name:'我的配色',custom:true};
  saved.supplement='仅此一份手写补充';l.presets.push(saved);
  const config={...initialConfig(l),library:l,preset:saved.id,choice:fromPreset(saved),favorites:[saved.id],lockedVariables:[l.variables[0].id]};
  await a.put('meta',{id:'parameter-library:'+l.library_id,value:{id:l.library_id,version:2,config}});
  await importBackup(b,await exportBackup(a,DEFAULT_PREFS),'keep');
  const restored=await b.get('meta','parameter-library:'+lib.library_id);
  assert.deepEqual(restored?.value,{id:l.library_id,version:2,config});
 }finally{await a.close();await b.close();}
});

test('silent selections stay silent when locked; intentional custom notes and edited meanings survive deduplication',()=>{
 for(const v of lib.variables)for(const o of v.options.filter(o=>!o.emit_prompt)){
  const c={...blank(),selections:{[v.id]:[o.id]}};
  assert.equal(preview(lib,c,false,[v.id]).text,'',o.id);
  if(v.allow_custom){c.custom_values[v.id]='手写原句  A';assert.ok(preview(lib,c,true).text.includes('手写原句  A'));}
 }
 const copy=structuredClone(lib),lower=copy.variables.flatMap(v=>v.options).find(o=>o.id==='PC_D03_SEPARATION_VALUE')!;
 lower.semantic!.editedFull=true;lower.prompt='特定对象手写措辞';
 assert.ok(preview(copy,copy.presets.find(p=>p.id==='PC_PRE_PHOTO_003')!).text.includes(lower.prompt));
});
test('standalone parameter JSON loses a foreign adoption but retains its proposed colors and weights',()=>{
 const l=structuredClone(lib),c=swatch('#2B3377');c.weight=12;
 const a={assetId:'external-asset',revision:3,palette:palette([c])};
 l.presets[0].adoptedPalette=a;
 assert.equal(reconcileImportedPalettes(l,[]),1);
 assert.equal(l.presets[0].adoptedPalette,undefined);
 assert.deepEqual(l.presets[0].candidate_palette,[{role:c.role,weight:12,hex:'#2B3377'}]);
 assert.ok(!preview(l,l.presets[0]).text.includes('#2B3377'));
});
test('using a saved color-only recipe requires independent subject and freezes the adopted recipe, explicit replacement wins',()=>{
 const c=fromPreset(lib.presets[0]);
 c.adoptedPalette={assetId:'color-asset',revision:1,palette:palette([swatch('#1982B3')])};
 const module={id:lib.library_id,libraryVersion:lib.version,preset:lib.presets[0].id,choice:c,text:preview(lib,c).text};
 const recipe={...DEFAULT_TEMPLATES[0],id:'photography-plan',kind:'generation' as const,instruction:module.text,photography:{schema:1 as const,modules:[module]}};
 const inputs={recipe:true,source:false,identity:false,decompose:false,white:false,generationRecipeId:recipe.id,includePanelPrompt:true};
 const req={kind:'generate' as const,mode:'prompt' as const,inputs,prompt:'窗畔白花'};
 assert.throws(()=>makeSnapshot({...req,prompt:''},[],[recipe],DEFAULT_PREFS,[]),/主体/);
 for(const legacy of [{templateId:recipe.id},{templateOverride:recipe}]){
  const generic={...req,...legacy,inputs:{...inputs,generationRecipeId:undefined},prompt:''};
  assert.throws(()=>makeSnapshot(generic,[],[recipe],DEFAULT_PREFS,[]),/主体/);
  assert.match(makeSnapshot({...generic,prompt:'窗边的花'},[],[recipe],DEFAULT_PREFS,[]).prompt,/窗边的花/);
 }
 const written={...recipe,instruction:'海边停放着一辆蓝色汽车'};
 const authored=makeSnapshot({...req,prompt:''},[],[written],DEFAULT_PREFS,[]);
 assert.match(generationPrompt(authored),/海边停放着一辆蓝色汽车/);
 const first=makeSnapshot(req,[],[recipe],DEFAULT_PREFS,[]);
 assert.equal(first.generationRecipe?.photographicColor?.choice.adoptedPalette?.assetId,'color-asset');
 const next=makeSnapshot({...req,inputs:{...inputs,parameters:[{id:lib.library_id,name:lib.name,text:'修改后的色彩'}]}},[],[recipe],DEFAULT_PREFS,[]);
 assert.doesNotMatch(generationPrompt(next),/#1982B3/);assert.match(generationPrompt(next),/窗畔白花/);
 assert.equal(generationPrompt(next).split('修改后的色彩').length,2);
 c.adoptedPalette.palette.colors[0].hex='#000000';assert.match(generationPrompt(first),/#1982B3/);
});

test('opposing unified temperatures warn, while intentional subject/environment separation survives locked preset switching',()=>{
 const tone='PC_A01_TONE',thermal='PC_C02_THERMAL';
 const route=(global:string,assignment:string)=>({...blank(),selections:{
  [tone]:['PC_A01_TONE_'+global],[thermal]:['PC_C02_THERMAL_'+assignment],
 }});
 for(const [global,unified,split] of [
  ['COOL','WARM_UNIFIED','WARM_SUBJECT_COOL_ENV'],
  ['WARM','COOL_UNIFIED','COOL_SUBJECT_WARM_ENV'],
 ]){
  assert.match(preview(lib,route(global,unified)).issues.join(' '),/总体色调与统一冷暖方向相反/);
  const assigned=route(global,split);
  assert.deepEqual(preview(lib,assigned).issues,[]);
  const switched=retainLockedFields(lib,assigned,route(global,unified),[thermal]);
  assert.deepEqual(switched.selections[thermal],assigned.selections[thermal]);
  const splitMeaning=lib.variables.find(v=>v.id===thermal)!.options.find(o=>o.id===assigned.selections[thermal][0])!.semantic!.phrase;
  assert.ok(preview(lib,switched,true,[thermal]).text.includes(splitMeaning.replace(/[。；，、]+$/u,'')));
  assert.deepEqual(preview(lib,switched).issues,[]);
 }
});
