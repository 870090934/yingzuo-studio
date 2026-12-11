import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,fromPreset,preview} from '../src/shared/configurator';
import {builtinLibraries} from '../src/shared/parameter-catalog';

const lib=builtinLibraries.photographic_color;
test('both prompt lengths retain the defining local color relationships in photography and art',()=>{
 const examples:[string,RegExp[]][]=[
  ['PHOTO_006',[/冰白/,/冷蓝灰/,/基础肤色/]],
  ['PHOTO_007',[/环境.*冷|冷.*环境/,/主体.*暖/,/中低/]],
  ['PHOTO_010',[/局部.*红/,/深黑灰/,/基础肤色/]],
  ['PHOTO_019',[/原闪光与噪点设置/,/蓝灰暗部.*紫粉明部/]],
  ['ART_001',[/浅粉.*灰薄荷/,/局部轻微异色/]],
  ['ART_012',[/单色配色/,/同系玫瑰色按明度和彩度递进/,/稳定各对象原有色相关系/]],
  ['PHOTO_020',[/深蓝暗底.*局部高彩/,/背景色主导/,/基础肤色/]],
  ['ART_018',[/雾蓝与淡紫/,/保留原材质/,/基础肤色/]],
  ['ART_019',[/深蓝暗底.*局部高彩/,/小面积.*(?:聚焦|视觉注意力)/,/基础肤色/]],
  ['ART_020',[/保留原反射/,/近乎无彩/]],
 ];
 for(const [suffix,relationships] of examples){
  const c=fromPreset(lib.presets.find(p=>p.id==='PC_PRE_'+suffix)!);
  for(const compact of [false,true]){
   const result=preview(lib,c,compact);
   for(const relationship of relationships)assert.match(result.text,relationship,suffix);
   assert.deepEqual(result.issues,[]);
  }
 }
});
test('seeded mixed scopes preserve independent directions and warn on genuinely conflicting instructions',()=>{
 let seed=0x520214;
 const draw=(n:number)=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return Math.floor(seed/2**32*n);};
 const combinations=new Set<string>();
 for(let i=0;i<256;i++){
  const choice=blank();
  const select=(variable:string,options:string[])=>{
   const suffix=options[draw(options.length)];
   choice.selections[variable]=[variable+'_'+suffix];
   return suffix;
  };
  const tone=select('PC_A01_TONE',['COOL','WARM']);
  const thermal=select('PC_C02_THERMAL',['COOL_UNIFIED','WARM_UNIFIED','WARM_SUBJECT_COOL_ENV','COOL_SUBJECT_WARM_ENV']);
  const value=select('PC_C03_VALUE',['HIGH','LOW']);
  const separation=select('PC_C03_VALUE_SEP',['SOFT','SUBJECT_LIGHT']);
  const chroma=select('PC_C04_CHROMA',['HIGH_LOCAL','LOW']);
  const distribution=select('PC_C04_DISTRIBUTION',['EVEN','LOCAL_ACCENT']);
  const harmony=select('PC_B03_HARMONY',['MONO','ANALOGOUS']);
  const hue=select('PC_C01_HUE_REL',['STABLE','SEPARATE']);
  combinations.add([tone,thermal,value,chroma,distribution,harmony,hue].join('/'));
  const expected=[tone==='COOL'&&thermal==='WARM_UNIFIED'||tone==='WARM'&&thermal==='COOL_UNIFIED',
   chroma==='HIGH_LOCAL'&&distribution==='EVEN',harmony==='MONO'&&hue==='SEPARATE'];
  const rendered=preview(lib,choice,true);
  assert.equal(rendered.issues.length,expected.filter(Boolean).length);
  for(const [index,word] of ['统一冷暖','均匀彩度','色相差'].entries())assert.equal(rendered.issues.some(s=>s.includes(word)),expected[index]);
  if(thermal==='WARM_SUBJECT_COOL_ENV')assert.match(rendered.text,/主体自然偏暖、环境偏冷/);
  if(thermal==='COOL_SUBJECT_WARM_ENV')assert.match(rendered.text,/主体偏冷、环境偏暖/);
  if(separation==='SUBJECT_LIGHT')assert.match(rendered.text,/主体现有亮区更突出/);
  assert.match(rendered.text,value==='HIGH'?/高调明亮/:/低调深暗/);
 }
 assert.ok(combinations.size>150);
});

test('Mermaid Haze keeps the blue-lilac haze while Sugar Rot keeps its intentional pink haze',()=>{
 for(const compact of [false,true]){
  const text=(id:string)=>preview(lib,fromPreset(lib.presets.find(p=>p.id==='PC_PRE_'+id)!),compact).text;
  assert.doesNotMatch(text('ART_018'),/粉雾/);
  assert.match(text('ART_002'),/粉雾/);
  assert.doesNotMatch(text('ART_019'),/背景色主导/);
  for(const id of ['PHOTO_020','ART_019'])assert.doesNotMatch(text(id),/霓虹灯|改材质|改妆/);
 }
});
