import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {JobManager, type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';
import {blank} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationPrompt, makeSnapshot, makeStoryboardSnapshots} from '../src/shared/domain';
import type {ParameterBlock} from '../src/shared/parameter-blocks';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {newStoryboard, storyboardPresets} from '../src/shared/storyboard-presets';
import type {CreateRequest, Creation} from '../src/shared/types';
import {makeWardrobeBlock} from '../src/shared/wardrobe';

const prefs = structuredClone(DEFAULT_PREFS);
const wardrobe = (supplement = '确认本角色右手持握同一把折扇', compact = false) => makeWardrobeBlock({
  ...blank(), selections: {wa_prop: ['WA_PROP_FOLDING_FAN']}, supplement,
}, compact, ['wa_prop'], '');

function pose(custom: Record<string, string> = {left_hand: '左手插兜', right_hand: '右手插兜'}): ParameterBlock {
  return {id: 'pose_expression', name: '姿态与表演', text: Object.values(custom).join('\n'),
    lookChoice: {...blank(), custom_values: custom}};
}

const request: CreateRequest = {
  kind: 'generate', mode: 'prompt', provider: 'codex', batch: 'variants',
  prompt: '一位成年角色的摄影作品',
  inputs: {source: false, recipe: true, identity: false, decompose: false, white: false},
};
const withBlocks = (...parameters: ParameterBlock[]): CreateRequest => ({...request, inputs: {...request.inputs!, parameters}});
const snapshot = (req: CreateRequest) => makeSnapshot(req, [], [], prefs, []);
const issue = /右手.*持.*折扇.*插兜.*姿态与表演.*服装与配饰/;

test('N2-10 rejects the same hand occupied by a confirmed prop and a pocket and preserves the selections', () => {
  for (const compact of [false, true]) {
    const outfit = wardrobe(undefined, compact);
    const input = withBlocks(outfit, pose());
    const original = structuredClone(input);
    assert.throws(() => snapshot(input), issue);
    assert.deepEqual(input, original);

    const adjusted = snapshot(withBlocks(outfit, pose({left_hand: '左手插兜'})));
    assert.deepEqual(adjusted.inputs?.parameters?.[0], outfit);
    assert.match(generationPrompt(adjusted), /右手持握同一把折扇/);
    assert.match(generationPrompt(adjusted), /左手插兜/);
    assert.doesNotMatch(generationPrompt(adjusted), /右手插兜/);
  }
});

test('only determinate side and simultaneous action are grounds to request adjustment', () => {
  const legacyPose: ParameterBlock = {id: 'pose_expression', name: '姿态与表演', text: '双手插兜'};
  const customProp = makeWardrobeBlock({...blank(), custom_values: {wa_prop: '左手握一把折扇'}}, false, [], '');
  assert.throws(() => snapshot(withBlocks(wardrobe(), legacyPose)), issue);
  assert.throws(() => snapshot(withBlocks(wardrobe(), pose({hands_relation: '双手都插在裤兜里'}))), issue);
  assert.throws(() => snapshot(withBlocks(customProp, legacyPose)), /左手.*持.*折扇.*插兜/);
  assert.throws(() => snapshot(withBlocks(wardrobe(), pose({right_hand: '插进口袋'}))), issue);
  for (const outfit of [
    wardrobe(''), wardrobe('右手不持折扇'), wardrobe('先站立，随后右手持折扇'),
    wardrobe('人物甲右手持扇，人物乙双手插兜'), wardrobe('右手持扇或把扇放在桌上'),
    wardrobe('同一把折扇收起，放在桌上'),
  ]) assert.doesNotThrow(() => snapshot(withBlocks(outfit, legacyPose)));
  for (const text of ['双手靠近口袋', '双手不插兜', '右手先插兜再持扇', '右手拇指勾住兜口', '画面右手插兜', '左手插兜']) {
    assert.doesNotThrow(() => snapshot(withBlocks(wardrobe(), pose({right_hand: text}))), text);
  }
  assert.doesNotThrow(() => snapshot({...withBlocks(wardrobe()), prompt: '双手插兜，另作画面配方参考'}));
});

test('an inherited outfit checks each eligible storyboard shot and names only the conflicting shot', () => {
  const outfit = wardrobe();
  const prior = snapshot(withBlocks(outfit));
  const parent: Creation = {id: 'parent', assetId: 'parent-img', jobId: 'old-job', createdAt: 1,
    snapshot: prior, prompt: prior.prompt, actualReferenceIds: []};
  const storyboard = newStoryboard(storyboardPresets.find(p => p.id === 'window-light-3')!);
  storyboard.shots[0].performance = '左手插兜';
  storyboard.shots[1].performance = '双手插兜';
  storyboard.shots[2].performance = '先持扇，再放好折扇并双手插兜';
  const req: CreateRequest = {...request, mode: 'reference', batch: 'series', storyboard, parentCreationId: parent.id,
    inheritStoryboardParameters: true, inputs: {...request.inputs!, source: true}};
  const plan = (overrides: Partial<CreateRequest> = {}) =>
    makeStoryboardSnapshots({...req, ...overrides}, [], [], prefs, [parent]);
  assert.throws(() => plan(), /第 2 镜.*右手.*折扇.*插兜/);
  const ok = plan({storyboardShotIds: [storyboard.shots[0].id, storyboard.shots[2].id]});
  assert.equal(ok.length, 2);
  assert.ok(ok.every(shot => shot.inputs?.parameters?.[0].text === outfit.text));
  assert.equal(plan({inheritStoryboardParameters: false}).length, 3);
  const explicit = pose({left_hand: '左手插兜'});
  assert.equal(plan({inputs: {...req.inputs!, parameters: [explicit]}}).length, 3);
});

test('pure preparation and historical compilation keep working while new quick and frozen requests require adjustment', async () => {
  const input = withBlocks(wardrobe(), pose());
  const current = {...input, sourceId: 'sample'};
  assert.equal(preparationPlan(current, ['sketch'], false, [], [], prefs, []).preparations.length, 1);
  assert.throws(() => preparationPlan(current, ['sketch'], true, [], [], prefs, []), issue);
  assert.throws(() => snapshot({...current,kind: 'quick'}), issue);
  const old = snapshot(withBlocks(wardrobe()));
  old.inputs!.parameters = input.inputs!.parameters;
  const copy = structuredClone(old);
  assert.match(generationPrompt(old), /右手持握同一把折扇[\s\S]*右手插兜/);
  assert.deepEqual(old, copy);

  const db = new Store('n2-10-' + crypto.randomUUID());
  await db.seed();
  let calls = 0;
  const bridge: JobBridge = {
    submit: async () => { calls++; throw Error('unexpected submit'); },
    upload: async () => { throw Error('unexpected upload'); },
    query: async () => { throw Error('unexpected query'); },
    cancel: async () => { throw Error('unexpected cancel'); },
    download: async () => { throw Error('unexpected download'); },
  };
  const jobs = new JobManager(db, bridge, async () => prefs);
  try {
    await assert.rejects(jobs.create(input, old), issue);
    await assert.rejects(jobs.create(input), issue);
    assert.equal(calls, 0);
    assert.deepEqual(await db.all('jobs'), []);
  } finally { await db.close(); }
});
