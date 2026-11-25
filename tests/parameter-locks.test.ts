import assert from 'node:assert/strict';
import test from 'node:test';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {blank,effective,fromPreset,validateChoice} from '../src/shared/configurator';
import {retainLockedFields} from '../src/shared/parameter-locks';

test('preset switches preserve locked effective and custom values without mutating the preset',()=>{
 const lib=builtinLibraries.female_body;
 const before=fromPreset(lib.presets[0]),other=fromPreset(lib.presets[1]);
 before.custom_values.waist='沿用我手写的腰线';
 const next=retainLockedFields(lib,before,other,['waist','hips']);
 assert.equal(next.custom_values.waist,before.custom_values.waist);
 assert.deepEqual(next.selections.hips,effective(lib,before).hips);
 assert.deepEqual(next.selections.base_type,other.selections.base_type);
 assert.notEqual(other.custom_values.waist,before.custom_values.waist);
 validateChoice(lib,next);
});

test('layer locks retain distinct values when preset has fewer layers',()=>{
 const lib=builtinLibraries.lighting;
 const old=fromPreset(lib.presets.find(p=>(p.layers?.length??0)>=2)!);
 const next=retainLockedFields(lib,old,blank(),['LS']);
 assert.equal(next.layers!.length,old.layers!.length);
 for(const [i,layer] of next.layers!.entries())assert.deepEqual(layer.selections.LS,old.layers![i].selections.LS??[]);
 validateChoice(lib,next);
});
