import assert from 'node:assert/strict';
import test from 'node:test';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {blank,effective,fromPreset,validateChoice} from '../src/shared/configurator';
import {palette,swatch} from '../src/shared/color/color';
import {applyColors} from '../src/shared/color/mapping';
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

function twoLights(){
 const lib=builtinLibraries.lighting;
 const base=fromPreset(lib.presets.find(p=>(p.layers?.length??0)>=2)!);
 const [a,b]=base.layers!;
 a.instanceId='lamp-a';b.instanceId='lamp-b';
 a.custom_values.LR=b.custom_values.LR='同名补光';
 base.layers=[a,b];
 const p=palette([swatch('#3162C4')]);
 const current=applyColors(lib,base,[],p,{'lamp-a':p.colors[0].id});
 return {lib,base,current};
}

test('lighting combination keeps a locked RGB binding on the same instance after reorder and same-name insertion',()=>{
 const {lib,base,current}=twoLights();
 const [a,b]=base.layers!;
 const added={...structuredClone(a),instanceId:'lamp-c'};
 const other={...base,layers:[added,b,a]};
 const next=retainLockedFields(lib,current,other,['LC']);
 assert.deepEqual(next.layers!.map(row=>row.instanceId),['lamp-c','lamp-b','lamp-a']);
 assert.equal(next.layers![2].colors?.rgb?.target_id,'lamp-a');
 assert.equal(next.layers![2].custom_values.rgb,'#3162C4');
 for(const layer of next.layers!.slice(0,2))assert.equal(layer.colors?.rgb,undefined);
 assert.equal(a.custom_values.rgb,undefined);
 validateChoice(lib,next);
});

test('lighting combination refuses deletion, same-name replacement and duplicate instance IDs while retaining layer locks',()=>{
 const {lib,base,current}=twoLights();
 const [a,b]=base.layers!;
 const original=structuredClone(current);
 assert.throws(()=>retainLockedFields(lib,current,{...base,layers:[b]},['LC']),/缺少.*已锁定灯层/);
 assert.throws(()=>retainLockedFields(lib,current,{...base,layers:[{...a,instanceId:'new-lamp'},b]},['LC']),/缺少.*已锁定灯层/);
 assert.throws(()=>retainLockedFields(lib,current,{...base,layers:[a,{...b,instanceId:a.instanceId}]},['LC']),/重复/);
 assert.throws(()=>retainLockedFields(lib,current,blank(),['LS']),/缺少.*已锁定灯层/);
 assert.deepEqual(current,original);
});

test('legacy lighting snapshots remain readable and can load without layer locks, but anonymous locks cannot be transferred',()=>{
 const {lib,base,current}=twoLights();
 const legacy={...base,layers:base.layers!.map(({instanceId,...layer})=>layer)};
 const archive=JSON.stringify(legacy);
 validateChoice(lib,legacy);
 assert.deepEqual(retainLockedFields(lib,current,legacy,[]),legacy);
 assert.throws(()=>retainLockedFields(lib,current,legacy,['rgb']),/缺少.*实例 ID/);
 assert.throws(()=>retainLockedFields(lib,legacy,base,['LC']),/缺少.*实例 ID/);
 assert.equal(JSON.stringify(legacy),archive);
});

test('a historically misplaced RGB binding can be read but cannot be written back onto another lamp',()=>{
 const {lib,current}=twoLights();
 const damaged=structuredClone(current);
 damaged.layers![0].instanceId='lamp-c';
 validateChoice(lib,damaged);
 assert.throws(()=>retainLockedFields(lib,current,damaged,[]),/灯色.*绑定/);
 const wrongOwner=structuredClone(current);
 wrongOwner.layers![0].colors!.rgb.module_id='skin_surface';
 validateChoice(lib,wrongOwner);
 assert.throws(()=>retainLockedFields(lib,current,wrongOwner,[]),/灯色.*绑定/);
});
