// P0 evidence: imports only existing pure dev interfaces. No RPC, storage or provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import {builtinLibraries} from '../../../src/shared/parameter-catalog';
import {blank,fromPreset,preview} from '../../../src/shared/configurator';
import {parameterBlocks} from '../../../src/shared/parameter-blocks';
import {identitySnapshot,makeSnapshot,generationPrompt,snapshotReferences} from '../../../src/shared/domain';
import {DEFAULT_PREFS} from '../../../src/shared/defaults';
import type {CharacterCard} from '../../../src/shared/types';

function selection(owner:string,id:string){
 const lib=builtinLibraries[owner];
 const preset=lib.presets.find(p=>p.id===id);
 assert.ok(preset,id);
 return {lib,choice:fromPreset(preset)};
}

test('five dev libraries; optional color and style capabilities are absent',()=>{
 assert.deepEqual(Object.keys(builtinLibraries).sort(),['camera_variation','female_body','image_quality','lighting','skin_surface']);
 for(const [id,count] of Object.entries({camera_variation:18,female_body:20,image_quality:42,lighting:36,skin_surface:27})){
  assert.equal(builtinLibraries[id].presets.length,count);
 }
});

test('CCD capture and flash are separate owners; partial adoption excludes CCD color science in both final texts',()=>{
 const iq=selection('image_quality','IQ07'),light=selection('lighting','LIGHT18');
 const partial=blank();
 partial.selections.highlights=[...iq.choice.selections.highlights];
 for(const compact of [false,true]){
  const whole=preview(iq.lib,iq.choice,compact),highlight=preview(iq.lib,partial,compact),lamp=preview(light.lib,light.choice,compact);
  assert.ok(whole.codes.includes('CS11')&&whole.codes.includes('HI06'));
  assert.ok(lamp.codes.includes('光源1·LS04'));
  assert.ok(highlight.codes.includes('HI06')&&!highlight.codes.includes('CS11'));
  const opt=iq.lib.variables.flatMap(v=>v.options).find(o=>o.id==='CS11')!;
  const colorText=(compact&&opt.short_prompt)||opt.prompt;
  assert.ok(whole.text.includes(colorText));
  const inputs={source:false,identity:false,recipe:true,decompose:false,white:false,parameters:[
   {id:iq.lib.library_id,name:iq.lib.name,text:highlight.text},
   {id:light.lib.library_id,name:light.lib.name,text:lamp.text}
  ]};
  const snapshot=makeSnapshot({kind:'generate',mode:'prompt',prompt:'合成人像，保留指定背景。',inputs},[],[],DEFAULT_PREFS,[]);
  const final=generationPrompt(snapshot);
  assert.ok(final.includes(highlight.text)&&final.includes(lamp.text)&&!final.includes(colorText));
  assert.deepEqual(snapshotReferences(snapshot),[]);
 }
});

test('skin preset includes makeup; texture alone can be previewed without that instruction',()=>{
 const {lib,choice}=selection('skin_surface','SKIN07');
 const texture=blank();texture.selections.texture=[...choice.selections.texture];
 const makeup=lib.variables.flatMap(v=>v.options).find(o=>o.id==='MK05')!;
 for(const compact of [true,false]){
  const full=preview(lib,choice,compact),part=preview(lib,texture,compact);
  assert.ok(full.codes.includes('MK05')&&part.codes.includes('TX02')&&!part.codes.includes('MK05'));
  const phrase=(compact&&makeup.short_prompt)||makeup.prompt;
  assert.ok(full.text.includes(phrase)&&!part.text.includes(phrase));
 }
});

test('raw photos freeze selected IDs but have no confirmed portrait version; unchecked sample stays out',()=>{
 const card:CharacterCard={id:'subject-a',name:'合成人物 A',tags:[],description:'',mainSourceId:'raw-a',sourceIds:['raw-a','raw-b'],
  referenceAssetIds:['raw-a'],versions:[],createdAt:1,updatedAt:1};
 const inputs={source:false,identity:true,recipe:true,decompose:false,white:false};
 const snap=makeSnapshot({kind:'generate',mode:'reference',characterId:card.id,sourceId:'unused-sample',inputs,prompt:'合成测试'},[card],[],DEFAULT_PREFS,[]);
 assert.equal(snap.identity?.versionId,undefined);card.referenceAssetIds=['raw-b'];
 assert.deepEqual(snapshotReferences(snap),['raw-a']);
 card.referenceAssetIds=[];assert.throws(()=>identitySnapshot(card));
});

test('old block reader drops unrecognized Look metadata; it cannot store an authoritative receipt',()=>{
 const stored=parameterBlocks([{id:'lighting',name:'光源',text:'合成说明',lookReceipt:{revision:1}}]);
 assert.deepEqual(stored,[{id:'lighting',name:'光源',text:'合成说明'}]);
});
