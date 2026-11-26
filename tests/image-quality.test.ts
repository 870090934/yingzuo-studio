import test from 'node:test';
import assert from 'node:assert/strict';
import {builtinLibraries,parameterGroups} from '../src/shared/parameter-catalog';
import {blank,fromPreset,preview,randomChoice,readLibrary,selectAttribute,validateChoice} from '../src/shared/configurator';
import {digitalNoiseAdvice,matchQualityDevice,qualityContextWarnings} from '../src/shared/image-quality';
import {retainLockedFields} from '../src/shared/parameter-locks';
import {parameterBlocks} from '../src/shared/parameter-blocks';

const lib=builtinLibraries.image_quality;
test('the complete quality package renders in both modes and round-trips all presets',()=>{
 const rows=parameterGroups(lib),options=rows.flatMap(row=>row.variable.options);
 assert.equal(rows.length,30);assert.equal(options.length,299);assert.equal(lib.presets.length,42);
 const loaded=readLibrary(JSON.parse(JSON.stringify(lib)));
 for(const p of lib.presets){
  validateChoice(lib,p);
  for(const short of [true,false]){
   const result=preview(lib,p,short);
   assert.equal(result.text,preview(loaded,p,short).text);
   assert.ok(result.text.includes(short?options.find(o=>result.codes.includes(o.id))!.short_prompt!:options.find(o=>result.codes.includes(o.id))!.prompt));
   assert.doesNotMatch(result.text,/\{\{|\}\}|undefined/);
  }
 }
});
test('exclusive picks replace only the conflicting options and invalid imports fail',()=>{
 const defects=lib.variables.find(v=>v.id==='defects')!,pick=(ids:string[],id:string)=>selectAttribute(defects,ids,defects.options.find(o=>o.id===id)!,true);
 assert.deepEqual(pick(['OD01','OD03'],'OD02'),['OD03','OD02']);
 assert.deepEqual(pick(['OD12'],'OD03'),['OD03']);
 assert.deepEqual(pick(['OD03','OD08'],'OD12'),['OD12']);
 const c=blank();c.selections.defects=['OD03','OD12'];assert.throws(()=>validateChoice(lib,c),/其他属性/);
 for(let i=0;i<30;i++)validateChoice(lib,randomChoice(lib));
});
test('numeric adjustments follow the active option, parent lock and preset save',()=>{
 const c=blank();c.selections.white_balance=['WB09'];c.custom_values.white_balance_kelvin='7600';
 c.selections.defects=['OD03'];c.custom_values.defects_OD03_strength='57';
 validateChoice(lib,c);assert.match(preview(lib,c).text,/7600 K/);assert.match(preview(lib,c,true).text,/57%/);
 const saved=retainLockedFields(lib,c,fromPreset(lib.presets[0]),['white_balance']);
 assert.match(preview(lib,saved).text,/7600 K/);
 c.selections.white_balance=[];c.selections.defects=['OD12'];assert.doesNotMatch(preview(lib,c).text,/7600|57%/);
 c.custom_values.exposure='9';assert.throws(()=>validateChoice(lib,c),/数值越界/);
});
test('device matching and photographic warnings preserve explicit choices',()=>{
 const c=blank();c.selections.resolution=[];c.custom_values.sharpness='手写锐度';
 matchQualityDevice(lib,c,'DV01',['sensor']);assert.deepEqual(c.selections.resolution,[]);
 assert.equal(c.custom_values.sharpness,'手写锐度');assert.equal(c.selections.sensor,undefined);assert.ok(c.selections.grain?.length);
 c.selections.sensor=['SE03'];c.selections.computational=['CP03'];assert.ok(preview(lib,c).issues.some(m=>m.includes('CCD')));
 const blocks=parameterBlocks([{id:'camera_variation',name:'镜头',text:'浅景深',optionIds:['P02']},{id:'lighting',name:'光影',text:'直闪',optionIds:['LS04']}])!;
 assert.equal(qualityContextWarnings(['AF04','HI06'],blocks).length,1);
 assert.ok(qualityContextWarnings(['HI06'],[]).length);
});

test('A11 shows optional advice only for the effective strong digital noise and denoise pair',()=>{
 const choice=blank();
 choice.selections={noise:['DN05'],denoise:['NR05'],grain:['FG07'],iso:['IS08']};
 for(const compact of [false,true]){
  const result=preview(lib,choice,compact);
  assert.match(digitalNoiseAdvice(result.codes)!,/保留当前组合/);
  assert.doesNotMatch(result.text,/可以降低降噪强度/);
  assert.deepEqual(result.issues,[]);
 }
 for(const codes of [['FG07','NR05'],['IS08','NR05'],['DN05','NR03'],['DN03','NR05']]){
  assert.equal(digitalNoiseAdvice(codes),undefined);
 }
 choice.custom_values.noise='后期叠加颗粒';
 assert.equal(digitalNoiseAdvice(preview(lib,choice).codes),undefined);
});
