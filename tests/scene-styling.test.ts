import assert from 'node:assert/strict';
import test from 'node:test';
import {blank, fromPreset, original, validateChoice} from '../src/shared/configurator';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {photographyConfiguratorIds, workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {applyScenePreset, makeSceneBlock, previewScene, readSceneAdoption, readSceneTargets, reconcileSceneHosts,
  sceneAnchors, sceneEditorState, sceneLibrary, scenePoseIssue, sceneReferenceIssue, SCENE_ID} from '../src/shared/scene-styling';

const preset = (id: string) => sceneLibrary.presets.find(p => p.id === 'SCP_' + id)!;
const pink = () => fromPreset(preset('PINK'));

test('scene is a manual specialist with 21 distinct, valid preset combinations and an empty editing start', () => {
  assert.equal(workspaceParameterLibraries[SCENE_ID], sceneLibrary);
  assert.equal(photographyConfiguratorIds.has(SCENE_ID), false);
  assert.equal(sceneEditorState().preset, '');
  assert.equal(previewScene(blank(), false).text, '');
  assert.equal(sceneLibrary.presets.length, 21);
  const completeTexts = new Set<string>();
  for (const p of sceneLibrary.presets) {
    validateChoice(sceneLibrary,p);
    const full = previewScene(p,false);
    const short = previewScene(p,true);
    assert.deepEqual(full.codes,short.codes,p.id);
    assert.ok(full.text && short.text && p.visual_effect && p.recommended_usage && p.technical_notes,p.id);
    completeTexts.add(full.text);
  }
  assert.equal(completeTexts.size,sceneLibrary.presets.length);
});

test('a limited preset changes a wall without changing the room or its anchor; a full change obeys locks', () => {
  const choice = pink();
  const locks = ['layout','opening','primary'];
  const partial = applyScenePreset(preset('WINDOW'),{choice,lockedVariables:locks},'wall');
  assert.deepEqual(partial.selections,{...choice.selections,wall:['SC_B_PLASTER']});
  assert.deepEqual(sceneAnchors(partial),sceneAnchors(choice));
  const next = applyScenePreset(preset('FITTING'),{choice,lockedVariables:locks});
  for (const key of locks) assert.deepEqual(next.selections[key],choice.selections[key]);
  assert.equal(next.selections.reflection[0],'SC_M01');
  assert.deepEqual(applyScenePreset(preset('FOREST'),{choice,lockedVariables:locks},'opening'),choice);
});

test('spatial reference follows current checked images and preserves explicit keep and remove in both previews', () => {
  const choice = pink();
  choice.selections.reference = ['SC_REF_WHITE'];
  assert.match(sceneReferenceIssue(choice,{inputs:{source:true,white:false,recipe:false},sourceId:'sample'})!,/主白模/);
  assert.equal(sceneReferenceIssue(choice,{inputs:{source:false,white:true,whiteId:'white',recipe:false}}),undefined);
  const keep = blank();
  keep.selections.wall = [original];
  keep.selections.floor = [original];
  assert.match(sceneReferenceIssue(keep,{})!,/沿用原场景/);
  assert.equal(sceneReferenceIssue(keep,{inputs:{source:false,white:false,recipe:true},hasRecipe:true}),undefined);
  assert.match(sceneReferenceIssue(pink(),{preserve:{identity:[],reference:['背景']}})!,/已要求保留/);
  keep.selections.primary = ['SC_REMOVE_primary'];
  keep.selections.prop = ['SC_REMOVE_prop'];
  for (const compact of [false,true]) {
    const text = previewScene(keep,compact).text;
    assert.match(text,/主墙材质：沿用原设定/);
    assert.match(text,/地面材质：沿用原设定/);
    assert.match(text,/移除.*主要陈设/);
    assert.match(text,/移除.*手持或可触道具/);
  }
});

test('stable anchors distinguish contact affordance and disappear when the object is cleared or replaced', () => {
  const target = readSceneTargets({support_target:{id:'S01',name:'奶油粉低背双人沙发'}});
  const choice = pink();
  assert.deepEqual(sceneAnchors(choice).map(x=>x.id),['W01','S01']);
  assert.equal(scenePoseIssue(target,choice,['PE_BASE_SIT']),undefined);
  assert.match(scenePoseIssue(target,choice,['PE_BASE_LIE'])!,/不支持当前动作/);
  assert.match(scenePoseIssue({support_target:{id:'W01',name:'超大白窗'}},choice,['PE_BASE_SIT'])!,/不支持当前动作/);
  choice.selections.primary = [];
  assert.match(scenePoseIssue(target,choice,['PE_BASE_SIT'])!,/奶油粉低背双人沙发.*已不在/);
  for (const compact of [false,true]) assert.doesNotMatch(previewScene(choice,compact).text,/S01|沙发/);
  const fitting = fromPreset(preset('FITTING'));
  fitting.selections.reflection = [];
  assert.doesNotMatch(previewScene(fitting,false).text,/穿衣镜/);
  assert.equal(scenePoseIssue(undefined,undefined,['PE_BASE_SIT']),undefined);
});

test('serialized scene and linked pose retain stable identity, edited selection, lock and historical text', () => {
  const choice = pink();
  const scene = makeSceneBlock({choice,preset:'SCP_PINK',compact:true,lockedVariables:['opening','primary']});
  const linked = {id:'pose_expression',name:'姿态与表演',text:'既有姿态',
    poseSceneTargets:{support_target:{id:'S01',name:'沙发'}}};
  const old = {id:'camera_variation',name:'镜头方案',text:'既有镜头'};
  assert.deepEqual(parameterBlocks(JSON.parse(JSON.stringify([old,scene,linked]))),[old,scene,linked]);
  assert.throws(()=>parameterBlocks([{...scene,id:'lighting'}]),/与参数库不匹配/);
  assert.throws(()=>parameterBlocks([{...linked,id:'wardrobe_styling'}]),/只可用于姿态/);
  assert.throws(()=>parameterBlocks([{...scene,scene:{...scene.scene,locks:['unknown']}}]),/采用记录无效/);
  assert.throws(()=>readSceneTargets({unexpected:{id:'W01',name:'窗'}}),/引用无效/);
});

const sceneRecord = (choice = pink(), lockedVariables: string[] = []) =>
  makeSceneBlock({choice,preset:'',compact:false,lockedVariables}).scene!;

test('legacy scene records read without minting hosts; frozen host records round trip', () => {
  const legacy = sceneRecord();
  assert.deepEqual(readSceneAdoption(legacy),legacy);
  assert.equal(Object.hasOwn(readSceneAdoption(legacy),'hostInstances'),false);
  assert.equal(Object.hasOwn(sceneEditorState(legacy),'hostInstances'),false);
  const committed = reconcileSceneHosts(legacy);
  assert.deepEqual(committed.hostInstances?.map(({field,anchorId})=>[field,anchorId]),[
    ['opening','W01'], ['primary','S01'],
  ]);
  assert.equal(new Set(committed.hostInstances?.map(host=>host.instanceId)).size,2);
  const frozen = JSON.parse(JSON.stringify(committed));
  assert.deepEqual(readSceneAdoption(frozen),committed);
  const block = makeSceneBlock({choice:legacy.choice,preset:'',compact:false});
  assert.deepEqual(parameterBlocks([{...block,scene:frozen}])?.[0]?.scene,committed);
  assert.equal(legacy.hostInstances,undefined);
});

test('host identity survives resetting unapplied edits, repeated adoption, material edits, and locked preset slots', () => {
  const previous = reconcileSceneHosts(sceneRecord(pink(),['opening']));
  const previousWindow = previous.hostInstances!.find(host=>host.anchorId==='W01')!;
  const local = sceneEditorState(previous);
  local.choice.selections.opening = ['SC_REMOVE_opening'];
  assert.equal(sceneRecord(local.choice).hostInstances,undefined);
  const reset = sceneEditorState(previous);
  assert.deepEqual(reset.choice,previous.choice);
  assert.deepEqual(reconcileSceneHosts(sceneRecord(reset.choice),previous).hostInstances,previous.hostInstances);
  reset.choice.selections.wall = ['SC_B_PLASTER'];
  assert.deepEqual(reconcileSceneHosts(sceneRecord(reset.choice),previous).hostInstances,previous.hostInstances);

  const switched = applyScenePreset(preset('FITTING'),reset);
  const adopted = reconcileSceneHosts(sceneRecord(switched),previous);
  assert.deepEqual(adopted.hostInstances?.find(host=>host.field==='opening'),previousWindow);
  assert.ok(adopted.hostInstances?.some(host=>host.anchorId==='M01'));
  assert.ok(!adopted.hostInstances?.some(host=>host.anchorId==='S01'));
});

test('remove, original, and custom override retire hosts; a supplied retired ID cannot return', () => {
  const previous = reconcileSceneHosts(sceneRecord());
  const originalHost = previous.hostInstances!.find(host=>host.field==='opening')!;
  for (const selection of ['SC_REMOVE_opening',original,'SC_W01']) {
    const choice = pink();
    choice.selections.opening = [selection];
    if (selection==='SC_W01') choice.custom_values.opening = '现有场所的自定义门洞';
    const removed = reconcileSceneHosts(sceneRecord(choice),previous);
    assert.ok(!removed.hostInstances?.some(host=>host.field==='opening'));
    const readded = reconcileSceneHosts({...sceneRecord(),hostInstances:[originalHost]},removed);
    assert.notEqual(readded.hostInstances?.find(host=>host.field==='opening')?.instanceId,originalHost.instanceId);
    assert.deepEqual(readSceneAdoption(previous),previous);
  }
  const newScene = reconcileSceneHosts({...sceneRecord(),hostInstances:[originalHost]});
  assert.notEqual(newScene.hostInstances?.find(host=>host.field==='opening')?.instanceId,originalHost.instanceId);
  const window = reconcileSceneHosts(sceneRecord(fromPreset(preset('WINDOW'))),previous);
  assert.equal(window.hostInstances?.find(host=>host.field==='opening')?.anchorId,'W02');
  assert.notEqual(window.hostInstances?.find(host=>host.field==='opening')?.instanceId,originalHost.instanceId);
});

test('read rejects malformed or duplicate instance rows and catalog anchors outside the effective slot', () => {
  const adopted = reconcileSceneHosts(sceneRecord());
  const [opening,primary] = adopted.hostInstances!;
  const fakeId = '00000000-0000-4000-8000-000000000001';
  for (const hostInstances of [
    null, [null], [{...opening,instanceId:'W01'}], [{...opening,field:'reflection'}],
    [{...opening,anchorId:'W02'}], [opening,{...opening,instanceId:fakeId}],
    [opening,{...primary,instanceId:opening.instanceId}],
  ]) assert.throws(()=>readSceneAdoption({...adopted,hostInstances}),/场景物件实例记录无效/);

  const choice = pink();
  choice.custom_values.opening = '一个文字指定的几何开口';
  assert.throws(()=>readSceneAdoption({...adopted,choice}),/场景物件实例记录无效/);
});
