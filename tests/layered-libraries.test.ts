import test from 'node:test';
import assert from 'node:assert/strict';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {blank,fromPreset,preview,readLibrary,validateChoice,affectedPresets} from '../src/shared/configurator';
import {changeCoordinates,lightPosition} from '../src/shared/light-position';
import {generationPrompt,makeSnapshot} from '../src/shared/domain';
import {DEFAULT_PREFS} from '../src/shared/defaults';

const {lighting,skin_surface:skin}=builtinLibraries;
test('63 layered presets retain independent fields through JSON, in both prompt modes',()=>{
 for(const [lib,count] of [[lighting,36],[skin,27]] as const){
  assert.equal(lib.presets.length,count);
  const loaded=readLibrary(JSON.parse(JSON.stringify(lib)));
  for(const [i,p] of loaded.presets.entries()){
   const choice=fromPreset(p);validateChoice(lib,choice);
   for(const compact of [true,false]){
    const result=preview(loaded,choice,compact);
    assert.deepEqual(result,preview(lib,lib.presets[i],compact));
    assert.equal(result.missing.length,0);assert.ok(result.text.length>30);
    assert.doesNotMatch(result.text,/\{\{|undefined|null/);
    assert.equal(result.text.match(/【/g)?.length??0,choice.layers!.filter(l=>l.enabled).length);
   }
  }
 }
});
test('lighting overrides, muted lights, coordinates and lock',()=>{
 const c=fromPreset(lighting.presets[0]),first=c.layers![0];c.custom_values.subject_heading='70';
 const converted=changeCoordinates(c,first,'CO_subject');
 assert.deepEqual(lightPosition(c,converted),lightPosition(c,first));
 c.custom_values.subject_heading='90';assert.equal(lightPosition(c,converted).world,20);
 first.selections.LS=['LS01'];first.selections.LC=['LC04'];c.layers![1].enabled=false;
 const text=preview(lighting,c).text;assert.doesNotMatch(text,/光源距离：|光源色温：|光源2/);
 c.selections.LM=['LM10'];assert.doesNotMatch(preview(lighting,c).text,/【光源/);
 first.custom_values.LI='4';assert.throws(()=>validateChoice(lighting,c),/数值越界/);
 assert.ok(affectedPresets(lighting,'LS','LS05').length>0);
});
test('skin layers respect order, scoped exclusions, region requirement and percent override',()=>{
 const c=blank();c.selections.sheen=['SH01'];c.layers=['CV03','CV07'].map(id=>({...blank(),enabled:true,selections:{material:[id],area:['CA02'],location:['CL10']},custom_values:{area:'22',custom_region:'前臂外侧'}}));
 assert.match(preview(skin,c).text,/22%/);assert.equal(preview(skin,c).issues.length,2);
 c.layers.reverse();assert.match(preview(skin,c,true).text,/材质层1】\s*体表覆盖材质：轻薄护肤油/);
 delete c.layers[0].custom_values.custom_region;assert.match(preview(skin,c).missing[0],/指定区域/);
 c.layers[0].selections.physical=['MP01','MP02'];assert.throws(()=>validateChoice(skin,c),/互斥/);
 c.layers[0].selections.physical=['MP01'];c.layers[1].selections.physical=['MP02'];validateChoice(skin,c);
 c.layers[0].enabled=false;c.layers[1].selections.material=[];assert.doesNotMatch(preview(skin,c).text,/【材质层/);
});
test('skin, lights and camera are included together in the frozen generation prompt',()=>{
 const parameters=[skin,lighting,builtinLibraries.camera_variation].map(lib=>({id:lib.library_id,name:lib.name,text:preview(lib,lib.presets[0]).text}));
 for(const provider of ['codex','evolink','chatgpt'] as const){
  const inputs={source:false,identity:false,recipe:true,decompose:false,white:false,parameters};
  const snap=makeSnapshot({kind:'generate',mode:'prompt',prompt:'海边人像',provider,inputs},[],[],DEFAULT_PREFS,[]);
  const text=generationPrompt(snap);for(const p of parameters)assert.ok(text.includes(p.text));assert.match(text,/海边人像/);
 }
});