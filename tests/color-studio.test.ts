import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {fromPolar,polar,normalizeHex,rgb,toHex,swatch,palette,weights,harmonize} from '../src/shared/color/color';
import {lch,fromLch,paletteText,adjust} from '../src/shared/color/perceptual';
import {parseImport} from '../src/shared/color/import';
import {analyze,fullRegion} from '../src/shared/color/analysis';
import {grade,neutralRecipe,parseCube,validateRecipe} from '../src/shared/color/grading';
import {applyColors,colorTargets} from '../src/shared/color/mapping';
import {initialConfig,preview,validateChoice,fromPreset} from '../src/shared/configurator';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {checkImage} from '../src/shared/color/image-bounds';
import {readPaletteFile} from '../src/shared/color/swatch-files';
import {retainLockedFields} from '../src/shared/parameter-locks';
import {Store} from '../src/background/store';
import {saveColor,listColors,migrateFavorites} from '../src/background/color-studio';
import {makeAsset,designJSON} from '../src/shared/color/assets';
import {exportBackup,importBackup} from '../src/background/backup';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import legacy from './fixtures/color-studio/legacy_palette.json';
import identity from './fixtures/color-studio/identity_grading.json';
const p=palette([swatch('#F00'),swatch('#00F')]);
test('color spaces, neutral hue memory, gamut report and numeric boundaries',()=>{
 assert.equal(normalizeHex('#aBc'),'#AABBCC');assert.throws(()=>toHex([0,256,0]));assert.throws(()=>fromPolar([NaN,50,50],'HSV'));
 for(const hex of ['#FFFFFF','#000000','#787878','#FF0000','#00FF00','#0000FF','#F1AB3C','#010203']){for(const k of ['HSV','HSL'] as const)assert.equal(fromPolar(polar(hex,k,211),k),hex);assert.equal(fromLch(lch(hex)).hex,hex);}
 assert.equal(polar('#AAAAAA','HSV',277)[0],277);assert(fromLch([.8,.6,190]).mapped);
});
test('design JSON, imports with diagnostics, generation locks, zero and duplicate colors',()=>{
 const v=structuredClone(p);v.colors[0].locked=true;v.colors[1].role='辅光';
 assert.deepEqual(designJSON(parseImport(JSON.stringify(designJSON(v))).palettes[0]),designJSON(v));
 const mixed=parseImport('#ABC, invalid, #ABC, rgb(0,0,255)');assert.equal(mixed.palettes[0].colors.length,3);assert.deepEqual(mixed.errors,['invalid']);
 assert.equal(parseImport('https://coolors.co/palette/ff0000-123456').palettes[0].colors[1].hex,'#123456');
 const make=()=>harmonize(v,'#899999','互补色',25);assert.deepEqual(make().colors[0],v.colors[0]);assert.deepEqual(make().colors,make().colors);
 assert.deepEqual(adjust(v,'反相',50,'#000').colors[0],v.colors[0]);v.colors.forEach(c=>c.weight=0);assert.equal(weights(v.colors),null);assert.throws(()=>paletteText(v));
});
const pixels=new Uint8ClampedArray([255,0,0,255,0,0,255,255,0,255,0,0,255,0,0,255,0,0,255,255,0,0,0,0]);
test('real pixel counts, exact ROI, histogram/wave/vector totals and deterministic OKLab clustering',()=>{
 const a=analyze(pixels,3,2,fullRegion,6);assert.deepEqual(a.colors.map(c=>c.percent),[50,50]);assert.deepEqual(a.colors,analyze(pixels,3,2,fullRegion,6).colors);
 for(const h of [...a.hist,a.wave,a.vector,a.saturation,a.tones])assert.equal(h.reduce((s,n)=>s+n),4);
 const red=analyze(pixels,3,2,{x:0,y:0,w:1/3,h:1},3);assert.deepEqual(red.colors,[{hex:'#FF0000',percent:100}]);assert.throws(()=>analyze(pixels,3,2,{x:2/3,y:0,w:1/3,h:1},6),/透明/);
});
const cube='LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1';
test('recipe fixture, identity LUT, endpoints, protection, original bytes and frozen recipe',()=>{
 const r=neutralRecipe();Object.assign(r,{curves:identity.curves,wheels:identity.wheels});const img=new Uint8ClampedArray([30,60,90,255,210,135,112,255]),before=img.slice();
 assert.deepEqual(grade(img,2,1,r),before);r.lut=parseCube(cube,'identity');assert.deepEqual(grade(img,2,1,r),before);
 r.lut.values.fill(0);r.lutStrength=0;assert.deepEqual(grade(img,2,1,r),before);r.lutStrength=1;
 assert.deepEqual(Array.from(grade(img,2,1,r)),[0,0,0,255,0,0,0,255]);
 r.protect={...r.protect,amount:1,regionOnly:true,rect:{x:.5,y:0,w:.5,h:1}};assert.deepEqual(grade(img,2,1,r).slice(4),before.slice(4));assert.deepEqual(img,before);
 const blocks=parameterBlocks([{id:'image_quality',name:'画质',text:'调色',gradingRecipe:r}]);r.temperature=.5;assert.equal(blocks![0].gradingRecipe!.temperature,0);
 r.curves.R=[[0,0],[0,.5],[1,1]];assert.throws(()=>validateRecipe(r));assert.throws(()=>parseCube('LUT_1D_SIZE 2','bad'));
});
test('per-light target, real grading fields, lock, snapshots and unaffected neighboring values',()=>{
 const light=builtinLibraries.lighting,c=initialConfig(light).choice,targets=colorTargets(light,c);assert(targets.length>=2);
 const changed=applyColors(light,c,[],p,{[targets[0].target_id]:p.colors[0].id});validateChoice(light,changed);
 assert.deepEqual(changed.layers![1],c.layers![1]);assert.equal(changed.layers![0].selections.LI?.[0],c.layers![0].selections.LI?.[0]);assert.equal(changed.layers![0].custom_values.rgb,'#FF0000');
 assert.deepEqual(applyColors(light,c,['LC'],p,{[targets[0].target_id]:p.colors[0].id}),c);
 const quality=builtinLibraries.image_quality,q=initialConfig(quality).choice;
 const n=applyColors(quality,q,[],p,{shadow:p.colors[1].id,highlight:p.colors[0].id});validateChoice(quality,n);
 assert.deepEqual(n.selections.constraints,q.selections.constraints);assert.deepEqual(n.selections.white_balance,q.selections.white_balance);
 const s=preview(quality,n).text;assert.equal(s.split('#0000FF').length,2);assert.equal(s.split('#FF0000').length,2);const clone=fromPreset(n);n.colors!.grading_shadow_hue.palette.colors[0].name='changed';assert.notDeepEqual(clone.colors,n.colors);
});
test('migration idempotence, immutable source statistics, CAS, restart, backup restoration and transaction rollback',async()=>{
 const name='studio-'+crypto.randomUUID(),db=new Store(name),dest=new Store('dest-'+name);
 await Promise.all([migrateFavorites(db,legacy),migrateFavorites(db,legacy)]);const [old]=await listColors(db);assert.equal((await listColors(db)).length,1);
 assert(old.data.kind==='palette');const col=old.data.palette.colors[0] as any;assert.equal(col.weight,1);assert.equal(col.sourcePercent,50);
 const art=makeAsset('调色',{kind:'recipe',recipe:neutralRecipe()});const updated=await saveColor(db,art);await assert.rejects(saveColor(db,art),/其他窗口/);assert.equal(updated.revision,1);
 const key='rollback-check';await assert.rejects(db.write([{table:'meta',value:{id:key,value:true}},{table:'meta',id:'abort',update:()=>{throw Error('故障注入');}}]));assert.equal(await db.get('meta',key),undefined);
 await db.close();assert.equal((await listColors(new Store(name))).length,2);
 await importBackup(dest,await exportBackup(db,DEFAULT_PREFS),'keep');assert.deepEqual((await listColors(dest)).map(a=>a.data),(await listColors(db)).map(a=>a.data));
 await db.close();await dest.close();
});

test('bounded image decoding rejects forged huge PNG before bitmap allocation',async()=>{
 const header=new Uint8Array(24);header.set([137,80,78,71],0);header.set([73,72,68,82],12);
 const d=new DataView(header.buffer);d.setUint32(16,8192);d.setUint32(20,8192);
 await assert.rejects(checkImage(new Blob([header])),/4000/);d.setUint32(20,2000);assert.deepEqual(await checkImage(new Blob([header])),{width:8192,height:2000});
 await assert.rejects(checkImage(new Blob(['invalid png'])),/无法验证/);
});
test('GPL and binary ACO/ASE read actual RGB, report unsupported spaces and unknown schema',async()=>{
 const g=await readPaletteFile(new File(['GIMP Palette\n255 0 0 朱红'],'sample.gpl'));assert.equal(g.palettes[0].colors[0].name,'朱红');
 const aco=new Uint8Array(24),d=new DataView(aco.buffer);d.setUint16(0,1);d.setUint16(2,2);d.setUint16(6,65535);d.setUint16(14,2);
 const result=await readPaletteFile(new File([aco],'fixture.aco'));assert.deepEqual(result.palettes[0].colors.map(c=>c.hex),['#FF0000']);assert.equal(result.errors.length,1);
 const ase=new Uint8Array(40),view=new DataView(ase.buffer);ase.set([65,83,69,70],0);view.setUint16(4,1);view.setUint32(8,1);view.setUint16(12,1);view.setUint32(14,22);view.setUint16(18,1);ase.set([82,71,66,32],22);view.setFloat32(30,1);
 assert.equal((await readPaletteFile(new File([ase],'fixture.ase'))).palettes[0].colors[0].hex,'#00FF00');
 assert(parseImport(JSON.stringify({...designJSON(p),schemaVersion:9})).errors.length);assert.throws(()=>paletteText({...p,colors:p.colors.map(c=>({...c,weight:0}))}));
});
test('grading wheels, HSL bands, RGB curves, feathered selection and protected ranges affect real samples',()=>{
 const r=neutralRecipe(),input=new Uint8ClampedArray([195,98,65,255,25,41,208,255]);
 r.curves.R=[[0,.2],[.6,.87],[1,1]];assert.notDeepEqual(grade(input,2,1,r),input);
 const three=neutralRecipe();three.wheels.mid={hue:175,strength:.9,lightness:0};assert.notDeepEqual(grade(input,2,1,three),input);
 const band=neutralRecipe();band.hsl[5]=[100,-20,30];assert.notDeepEqual(grade(input,2,1,band),input);
 const s=neutralRecipe();s.select={...s.select,hue:15,width:30,shift:80,sMin:0,sMax:1,lMin:0,lMax:1};const changed=grade(input,2,1,s);assert.notDeepEqual(changed.slice(0,4),input.slice(0,4));assert.deepEqual(changed.slice(4),input.slice(4));
 s.protect={...s.protect,hue:15,width:30,amount:1,sMin:0,sMax:1,lMin:0,lMax:1};assert.deepEqual(grade(input,2,1,s),input);
});
test('lighting preset and explicit design palette retain snapshots, unmapped objects and locks',()=>{
 const lib=builtinLibraries.lighting,c=initialConfig(lib).choice;
 for(const [index,light] of c.layers!.entries())light.instanceId='current-light-'+index;
 const target=colorTargets(lib,c)[0];
 const n=applyColors(lib,c,[],p,{[target.target_id]:p.colors[1].id,unregistered:p.colors[0].id});
 const incoming={...fromPreset(lib.presets[1]),layers:structuredClone(c.layers)};
 const locked=retainLockedFields(lib,n,incoming,['LC']);assert.deepEqual(locked.layers![0].colors?.rgb,n.layers![0].colors?.rgb);
 const copied=structuredClone(p);const blocks=parameterBlocks([{id:'design_palette',name:'蓝红',text:paletteText(copied),designPalette:copied}]);copied.colors[0].hex='#FFFFFF';assert.equal(blocks![0].designPalette!.colors[0].hex,'#FF0000');assert.equal(parameterBlocks(undefined),undefined);
});
