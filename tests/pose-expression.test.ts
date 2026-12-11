
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import sharp from 'sharp';
import {blank, fromPreset, initialConfig, original, referencesOf} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationPrompt, makeSnapshot, seriesPrompt, snapshotReferences} from '../src/shared/domain';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {builtinLibraries, validateSavedParameters} from '../src/shared/parameter-catalog';
import {clearChangedPoseTarget, pickPosePreset, POSE_LIBRARY_ID, previewPose} from '../src/shared/pose-expression';
import type {CreateRequest, GenerationInputs} from '../src/shared/types';

const lib = builtinLibraries[POSE_LIBRARY_ID];
const inputs: GenerationInputs = {recipe:true, source:false, identity:false, white:false, decompose:false};
const preset = (id:string) => lib.presets.find(item => item.id === 'PEP_'+id)!;
const choice = (id:string) => fromPreset(preset(id));

test('all shipped pose presets preview both modes and point to decodable original thumbnails', async () => {
  assert.equal(initialConfig(lib).preset, '');
  assert.equal(previewPose(lib, initialConfig(lib).choice, false).text, '');
  const files = new Set<string>();
  for (const item of lib.presets) {
    for (const field of ['visual_effect','recommended_usage','technical_notes','core_combination'] as const) {
      assert.ok(item[field], item.id+' '+field);
    }
    const copy = fromPreset(item);
    copy.custom_values = {support_target:'原座面与靠背',left_hand_target:'原袖口',right_hand_target:'原折扇根部'};
    const full = previewPose(lib, copy, false);
    const short = previewPose(lib, copy, true);
    assert.ok(full.text && short.text, item.id);
    assert.deepEqual(full.codes, short.codes, item.id);
    assert.deepEqual(full.missing, [], item.id);
    assert.deepEqual(full.issues, [], item.id);
    assert.ok(referencesOf(item).length, item.id);
    for (const img of referencesOf(item)) {
      assert.match(img.src, /^pose-guides\/[a-z-]+\.webp$/);
      files.add(img.src);
    }
  }
  for (const src of files) {
    const file = await readFile(new URL('../src/assets/'+src, import.meta.url));
    const metadata = await sharp(file).metadata();
    assert.equal(metadata.format, 'webp', src);
    assert.equal(metadata.width, 280, src);
  }
  assert.equal(files.size, 28);
});

test('local hand or eye presets layer onto the current body while preserving explicit locks and original fields', () => {
  const start = choice('STAND_LEFT');
  start.selections.right_arm = [original];
  start.selections.mouth = ['PE_MOUTH_PRESS'];
  const hand = pickPosePreset(lib, start, preset('HAIR_R'), ['right_arm','left_leg']);
  const gaze = pickPosePreset(lib, hand, preset('GAZE_LENS'), ['left_leg']);
  assert.deepEqual(gaze.selections.weight, ['PE_WEIGHT_LEFT']);
  assert.deepEqual(gaze.selections.left_leg, ['PE_L_LEG_SUPPORT']);
  assert.deepEqual(gaze.selections.right_arm, [original]);
  assert.deepEqual(gaze.selections.right_hand, ['PE_R_HAND_HAIR']);
  assert.deepEqual(gaze.selections.mouth, ['PE_MOUTH_PRESS']);
  assert.equal(previewPose(lib, gaze, false).codes.includes('右臂与肘·原设定'), true);
  const stance = pickPosePreset(lib, gaze, preset('SIT_UP'), ['left_leg']);
  assert.deepEqual(stance.selections.left_leg, ['PE_L_LEG_SUPPORT']);
  assert.deepEqual(stance.selections.gaze, ['PE_GAZE_LENS']);
  assert.deepEqual(stance.selections.right_hand, ['PE_R_HAND_HAIR']);
  assert.deepEqual(start.selections.right_hand, undefined);
});

test('required existing objects block adoption and cleared actions leave no old contact text or option IDs', () => {
  const sit = choice('SIT_UP');
  assert.deepEqual(previewPose(lib, sit, false).missing, ['请填写已确认支撑物']);
  sit.custom_values.support_target = '原红椅坐面';
  assert.match(previewPose(lib, sit, true).text, /原红椅坐面/);
  const upright = pickPosePreset(lib, sit, preset('STAND'));
  assert.doesNotMatch(previewPose(lib, upright, false).text, /椅|坐面/);
  const grasp = pickPosePreset(lib, choice('STAND_LEFT'), preset('GRIP_R'));
  assert.deepEqual(previewPose(lib, grasp, true).missing, ['请填写已确认右手接触物']);
  grasp.custom_values.right_hand_target = '原折扇扇骨根部';
  assert.match(previewPose(lib, grasp, false).text, /原折扇扇骨根部/);
  const away = fromPreset(grasp);
  away.selections.right_hand = [];
  clearChangedPoseTarget(grasp, away, 'right_hand');
  for (const compact of [false, true]) {
    const result = previewPose(lib, away, compact);
    assert.doesNotMatch(result.text, /折扇|握点|持握/);
    assert.ok(!result.codes.includes('PE_R_HAND_GRIP'));
  }
  const contradiction = choice('STAND_LEFT');
  contradiction.selections.left_foot = ['PE_L_FOOT_AIR'];
  assert.ok(previewPose(lib, contradiction, true).issues.some(issue => issue.includes('离地')));
});

test('a gaze-only change can respect source locking, with a missing explicit source rejected both before adoption and during snapshot creation', () => {
  const gaze = choice('GAZE_LENS');
  const preserve = {identity:[],reference:['姿势']};
  const context = {inputs:{...inputs,white:true,whiteId:'white-ref'}, preserve};
  gaze.selections.pose_source = ['PE_SOURCE_WHITE'];
  const full = previewPose(lib, gaze, false, context);
  assert.deepEqual(full.missing, []);
  assert.ok(!/^(姿态基型|主承重|头部转向|嘴唇与嘴角)：/m.test(full.text));
  assert.match(full.text, /双眼自然对准拍摄镜头/);
  assert.match(previewPose(lib, gaze, false, {inputs}).missing.join(''), /勾选有效.*主白模/);
  assert.match(previewPose(lib, choice('STAND'), false, context).missing.join(''), /工作台保留/);
  const block = {id:POSE_LIBRARY_ID,name:lib.name,text:full.text,optionIds:full.codes};
  const camera = {id:'camera_variation',name:'镜头方案',text:'当前镜头 85mm',ratio:'3:4' as const};
  const body = {id:'female_body',name:'身材参数',text:'已有固定身材'};
  const request: CreateRequest = {kind:'generate',mode:'prompt',sourceId:'unchecked-source',prompt:'旧配方：红椅与旧穿搭',
    preserveFrom:preserve,inputs:{...context.inputs,parameters:[camera,body,block]},count:1};
  const snapshot = makeSnapshot(request, [], [], DEFAULT_PREFS, []);
  assert.deepEqual(snapshot.inputs?.parameters, [camera,body,block]);
  assert.deepEqual(snapshotReferences(snapshot), ['white-ref']);
  assert.equal(snapshot.ratio, '3:4');
  const payload = generationPrompt(snapshot);
  for (const text of [block.text, camera.text, body.text, request.prompt!, '工作台已锁定参考姿势']) {
    assert.ok(payload.includes(text), text);
  }
  assert.throws(() => makeSnapshot({...request,inputs:{...request.inputs!,white:false}},[],[],DEFAULT_PREFS,[]), /主白模/);
  assert.throws(() => makeSnapshot({...request,inputs:{...request.inputs!,source:true}},[],[],DEFAULT_PREFS,[]), /锁定主样片/);
  assert.deepEqual(parameterBlocks(JSON.parse(JSON.stringify([block]))), [block]);
  const bodyChange = previewPose(lib, choice('STAND'), false);
  const adoptedBeforeLock = {...block, text:bodyChange.text, optionIds:bodyChange.codes, lookChoice:bodyChange.choice};
  assert.throws(() => makeSnapshot({...request,inputs:{...request.inputs!,parameters:[adoptedBeforeLock]}},
    [],[],DEFAULT_PREFS,[]), /工作台保留了原姿势/);
  assert.doesNotMatch(seriesPrompt('', 0, 2, request.inputs), /自然站姿|放松表情/);
  assert.match(seriesPrompt('', 0, 2, inputs), /自然站姿/);
});

test('custom pose presets and empty/original distinctions survive existing record validation', () => {
  const state = initialConfig(lib);
  const local = blank();
  local.selections.base = [original];
  local.selections.gaze = [];
  local.custom_values.right_hand = '只微收中指，保持原手腕';
  const saved = structuredClone(lib);
  saved.presets.push({...local,id:'pose-custom',name:'隔离验收',custom:true});
  const serialized = JSON.parse(JSON.stringify({id:lib.library_id,version:2,
    config:{...state,library:saved,choice:local,preset:'pose-custom',lockedVariables:['left_leg'],favorites:['pose-custom']}}));
  assert.doesNotThrow(() => validateSavedParameters(serialized));
  const restored = previewPose(saved, serialized.config.choice, true);
  assert.deepEqual(restored.codes, ['姿态基型·原设定','右手手势·自定义']);
  assert.match(restored.text, /微收中指/);
  assert.doesNotMatch(restored.text, /^视线目标：/m);
});
