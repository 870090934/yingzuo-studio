import assert from 'node:assert/strict';
import test from 'node:test';
import {builtinLibraries,parameterGroups} from '../src/shared/parameter-catalog';
import {fromPreset,preview,readLibrary,referencesOf,updateCover,type Illustrated} from '../src/shared/configurator';

test('numbered groups follow the four packages and include all adapter inputs exactly once',()=>{
 for(const [id,groups,parameters,presets] of [
  ['camera_variation',9,114,18],['female_body',15,117,20],['skin_surface',22,182,27],['lighting',21,206,36]
 ] as const){
  const lib=builtinLibraries[id],rows=parameterGroups(lib);
  assert.equal(rows.length,groups);
  assert.equal(rows.reduce((sum,row)=>sum+row.variable.options.length,0),parameters);
  assert.equal(lib.presets.length,presets);
  const controls=rows.flatMap(row=>[row.variable,...row.auxiliary]).map(v=>v.id);
  assert.deepEqual(controls.sort(),lib.variables.map(v=>v.id).sort());
 }
});

test('supplement survives preset and library round trip, gallery metadata never enters prompt',()=>{
 const lib=structuredClone(builtinLibraries.camera_variation),preset=lib.presets[0];
 preset.supplement='额外要求  保持原文。';
 const images=[{src:'a.png',generation_prompt:'图片专用描述',model:'example',seed:'42',notes:'展示备注'},{src:'b.png'}];
 preset.reference_images=images;lib.variables[0].options[0].reference_images=images;
 const loaded=readLibrary(JSON.parse(JSON.stringify(lib)));
 assert.deepEqual(referencesOf(loaded.presets[0]),images);
 for(const compact of [false,true]){
  const text=preview(loaded,fromPreset(loaded.presets[0]),compact).text;
  assert.ok(text.endsWith(preset.supplement));assert.doesNotMatch(text,/图片专用描述|展示备注/);
 }
 lib.presets[0].reference_images=[{src:'invalid'}];assert.throws(()=>readLibrary(lib),/参考图/);
});

test('legacy cover changes preserve additional images and composition warnings leave inputs untouched',()=>{
 const item:Illustrated={preview_image:'a.png',reference_images:[{src:'a.png',seed:'4'},{src:'b.png'}]};
 updateCover(item,'c.png');assert.deepEqual(referencesOf(item),[{src:'c.png',seed:'4'},{src:'b.png'}]);
 updateCover(item,'');assert.equal(item.preview_image,'b.png');
 const lib=builtinLibraries.camera_variation,choice=fromPreset(lib.presets[0]);
 choice.selections.composition=['C14'];choice.selections.shot_size=['S12'];
 const before=structuredClone(choice);assert.ok(preview(lib,choice).issues.some(i=>i.includes('环境主导')));assert.deepEqual(choice,before);
});
