import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blank, fromPreset} from '../../../../../src/shared/configurator.ts';
import {DEFAULT_PREFS} from '../../../../../src/shared/defaults.ts';
import {generationPrompt, makeSnapshot, makeStoryboardSnapshots, snapshotReferences} from '../../../../../src/shared/domain.ts';
import type {ParameterBlock} from '../../../../../src/shared/parameter-blocks.ts';
import {makeSceneBlock, sceneLibrary, scenePoseIssue} from '../../../../../src/shared/scene-styling.ts';
import {newStoryboard, storyboardPresets} from '../../../../../src/shared/storyboard-presets.ts';
import type {CharacterCard, CreateRequest, Creation} from '../../../../../src/shared/types.ts';
import {changeWardrobeField, makeWardrobeBlock, wardrobeLibrary} from '../../../../../src/shared/wardrobe.ts';

const prefs = structuredClone(DEFAULT_PREFS);
const card: CharacterCard = {
  id: 'synthetic-card', name: '虚构角色', description: '身份夹具',
  tags: [], sourceIds: ['face-selected', 'face-unselected'],
  mainSourceId: 'face-selected', referenceAssetIds: ['face-selected'],
  versions: [], createdAt: 1, updatedAt: 1,
};
const request: CreateRequest = {
  kind: 'generate', provider: 'codex', mode: 'prompt', batch: 'variants',
  count: 1, prompt: '合成角色测试', characterId: card.id,
  inputs: {source: false, identity: true, recipe: true, decompose: false, white: false},
};
const snapshot = (overrides: Partial<CreateRequest> = {}, parents: Creation[] = []) =>
  makeSnapshot({...request, ...overrides}, [card], [], prefs, parents);
const inputsWith = (...parameters: ParameterBlock[]) => ({...request.inputs!, parameters});
const board = (id = 'pink-room-9') => newStoryboard(storyboardPresets.find(x => x.id === id)!);
const wardrobe = (s: ReturnType<typeof makeSnapshot>) => s.inputs?.parameters?.find(x => x.id === 'wardrobe_styling');
const saved = (s: ReturnType<typeof makeSnapshot>): Creation => ({
  id: 'parent', assetId: 'current-frame', jobId: 'local-synthetic', createdAt: 1,
  snapshot: s, prompt: s.prompt, actualReferenceIds: snapshotReferences(s),
});
const formalChoice = () => {
  const c = blank();
  c.selections = {
    wa_outer: ['WA_OUTER_TAILCOAT'], wa_outer_trim: ['WA_OUTER_TRIM_CUFF'],
    wa_chest: ['WA_CHEST_ROUND'], wa_prop: ['WA_PROP_FOLDING_FAN'],
  };
  return c;
};
const formal = (compact = false) => makeWardrobeBlock(formalChoice(), compact, ['wa_chest'], '');
const emeraldChoice = () => {
  const c = fromPreset(wardrobeLibrary.presets.find(p => p.id === 'WA_P_SATIN')!);
  c.selections.wa_outer = ['WA_OUTER_TAILCOAT'];
  c.selections.wa_outer_fabric = ['WA_OUTER_FABRIC_WOOL'];
  c.selections.wa_outer_color = ['WA_OUTER_COLOR_WHITE'];
  c.selections.wa_outer_trim = ['WA_OUTER_TRIM_CUFF'];
  c.selections.wa_chest = ['WA_CHEST_ROUND'];
  return c;
};
const file = (name: string) => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));

test('N2-01 and N2-14: full and compact freeze the same outfit, counts and side', () => {
  const full = formal(), compact = formal(true);
  assert.deepEqual(full.optionIds, compact.optionIds);
  assert.deepEqual(full.wardrobe.choice, compact.wardrobe.choice);
  assert.match(full.text, /两圈袖口/);
  assert.match(compact.text, /双层袖口/);
  for (const block of [full, compact]) {
    assert.equal([...block.text.matchAll(/主体左胸[^，、\n]*一枚/g)].length, 1);
    assert.equal([...block.text.matchAll(/一把[^，、\n]*折叠扇/g)].length, 1);
    assert.doesNotMatch(block.text, /主体右胸|两枚胸针|两把折叠扇/);
  }
});

test('N2-02 and N2-03: crop, occlusion and reflected framing keep the same subject-left fact', () => {
  const plan = board('window-light-3');
  plan.shots[0].camera = '正面全身，左襟入画';
  plan.shots[1].camera = '侧身中景，左胸由上臂遮挡';
  plan.shots[2].camera = '镜面取景，重新显露人物左襟';
  const block = formal();
  const shots = makeStoryboardSnapshots({...request, batch: 'series', storyboard: plan, inputs: inputsWith(block)}, [card], [], prefs, []);
  for (const shot of shots) {
    assert.deepEqual(wardrobe(shot), block);
    assert.match(generationPrompt(shot), /主体左胸/);
    assert.doesNotMatch(generationPrompt(shot), /主体右胸/);
  }
  const sample = file('character-examples.json').find(x => x.id === 'formal-fan');
  assert.deepEqual(sample.observations.map(x => x.visibility), ['VISIBLE', 'NOT_VISIBLE', 'VISIBLE']);
  assert.equal(sample.observations.every(x => x.factId === 'formal-pin'), true);
});

test('N2-04: changing the real scene block does not replace or duplicate the wardrobe block', () => {
  const block = formal();
  const current = ['SCP_WINDOW', 'SCP_CYC'].map(preset => makeSceneBlock({
    choice: fromPreset(sceneLibrary.presets.find(p => p.id === preset)!),
    compact: false, lockedVariables: [], preset,
  }));
  assert.notEqual(current[0].text, current[1].text);
  for (const scene of current) {
    const s = snapshot({inputs: inputsWith(block, scene)});
    assert.deepEqual(wardrobe(s), block);
    assert.equal(generationPrompt(s).split(block.text).length - 1, 1);
    assert.match(generationPrompt(s), /一把[^，、\n]*折叠扇/);
  }
});

test('N2-05: scene light exceptions keep the intrinsic fabric colors and one double-strand necklace', () => {
  const plan = board('window-light-3');
  delete plan.brief.facts.light;
  plan.shots[0].exceptions.light = {mode: 'set', text: '中性工作室光'};
  plan.shots[1].exceptions.light = {mode: 'set', text: '冷色工作室光'};
  const block = makeWardrobeBlock(emeraldChoice(), false, ['wa_outer_color', 'wa_neck'], '');
  const shots = makeStoryboardSnapshots({...request, batch: 'series', storyboard: plan, inputs: inputsWith(block)}, [card], [], prefs, []);
  assert.match(generationPrompt(shots[0]), /中性工作室光/);
  assert.match(generationPrompt(shots[1]), /冷色工作室光/);
  for (const shot of shots) {
    assert.deepEqual(wardrobe(shot), block);
    assert.match(generationPrompt(shot), /墨绿/);
    assert.match(generationPrompt(shot), /中性白/);
    assert.match(generationPrompt(shot), /一条双层白珍珠项链/);
  }
});

test('N2-06 and N2-13: one fabric field changes and structure and locked values are retained', () => {
  const c = emeraldChoice();
  c.selections.wa_reference = ['WA_REFERENCE_REAL'];
  const locks = ['wa_chest', 'wa_outer_color', 'wa_neck', 'wa_outer_trim'];
  const fabric = wardrobeLibrary.variables.find(v => v.id === 'wa_outer_fabric')!;
  const attemptedChestChange = changeWardrobeField(c, wardrobeLibrary.variables.find(v => v.id === 'wa_chest')!, ['WA_CHEST_GLAZE'], undefined, locks);
  const after = changeWardrobeField(c, fabric, ['WA_OUTER_FABRIC_SATIN'], undefined, locks);
  assert.deepEqual(attemptedChestChange, c);
  assert.deepEqual(after.selections, {...c.selections, wa_outer_fabric: ['WA_OUTER_FABRIC_SATIN']});
  assert.deepEqual(after.custom_values, c.custom_values);
  const result = makeWardrobeBlock(after, false, locks, '');
  assert.deepEqual(new Set(result.wardrobe.locks), new Set(locks));
  assert.match(result.text, /写实材质转译仅作用于选中的面料/);
  assert.match(result.text, /柔垂|连续亮带/);
  const eastern = file('character-examples.json').find(x => x.id === 'eastern-knot');
  assert.equal(eastern.facts.find(x => x.id === 'eastern-knot-side').value, '主体左侧');
  assert.deepEqual(eastern.scopedChange.allowed, ['wardrobe.material']);
});

test('N2-07 and N2-08: the checked sketch only supplies its declared pose role; unchecked assets stay out', () => {
  const block = formal();
  const pose: ParameterBlock = {id: 'pose_expression', name: '姿态', text: '沿用线稿骨架', optionIds: ['PE_SOURCE_SKETCH']};
  const input = {...inputsWith(block, pose), sketch: true, sketchId: 'pose-line', decomposeId: 'unused-board', whiteId: 'unused-white'};
  const s = snapshot({sourceId: 'unused-source', inputs: input});
  assert.deepEqual(snapshotReferences(s), ['pose-line', 'face-selected']);
  assert.match(generationPrompt(s), /姿态线稿，优先沿用人物姿态、取景、比例、遮挡与接触点/);
  assert.deepEqual(wardrobe(s), block);
  assert.throws(() => snapshot({inputs: {...input, sketch: false}}), /线稿/);
});

test('N2-09: nine independent shots inherit the frozen outfit with explicit opt-in', () => {
  const block = formal(true);
  const parent = saved(snapshot({inputs: inputsWith(block)}));
  const req = {...request, mode: 'reference' as const, inputs: undefined, batch: 'series' as const,
    storyboard: board(), parentCreationId: parent.id, inheritStoryboardParameters: true};
  const inherited = makeStoryboardSnapshots(req, [], [], prefs, [parent]);
  assert.equal(inherited.length, 9);
  assert.equal(new Set(inherited.map(s => s.storyboard?.shot.id)).size, 9);
  for (const shot of inherited) {
    assert.equal(shot.count, 9);
    assert.equal(shot.identity?.cardId, card.id);
    assert.deepEqual(snapshotReferences(shot), ['current-frame', 'face-selected']);
    assert.deepEqual(wardrobe(shot), block);
    const prompt = generationPrompt(shot);
    assert.equal(prompt.split(block.text).length - 1, 1);
    assert.match(prompt, /每镜独立生成一张静态照片/);
  }
  const without = makeStoryboardSnapshots({...req, inheritStoryboardParameters: false}, [], [], prefs, [parent]);
  assert.equal(without.every(s => !wardrobe(s)), true);
});

test('N2-10: baseline gap reproduced for free-text pocket conflict with a confirmed right-hand fan', () => {
  const c = formalChoice();
  c.supplement = '确认本角色右手持握同一把折扇';
  const block = makeWardrobeBlock(c, false, ['wa_prop'], '');
  const pose: ParameterBlock = {id: 'pose_expression', name: '姿态', text: '双手插兜',
    lookChoice: {...blank(), custom_values: {left_hand: '左手插兜', right_hand: '右手插兜'}}};
  const prompt = generationPrompt(snapshot({inputs: inputsWith(block, pose)}));
  assert.match(prompt, /右手持握同一把折扇/);
  assert.match(prompt, /双手插兜/);
  const sample = file('character-examples.json').find(x => x.id === 'formal-fan');
  assert.equal(sample.conflict.review, 'NEEDS_CONFIRMATION');
});

test('N2-11 and N2-15: an unobserved rear joint stays unknown and badge light has separate evidence', () => {
  const base = fromPreset(wardrobeLibrary.presets.find(p => p.id === 'WA_P_COS')!);
  const block = makeWardrobeBlock(base, false, [], 'WA_P_COS');
  assert.doesNotMatch(block.text, /背部磁扣|品牌|武装/);
  const sample = file('character-examples.json').find(x => x.id === 'badge-pauldron');
  const rear = sample.facts.find(x => x.id === 'badge-back-joint');
  assert.equal(rear.evidence, 'UNKNOWN');
  assert.equal(rear.value, null);
  assert.equal(rear.confirmation, 'UNCONFIRMED');
  assert.deepEqual(sample.facts.filter(x => ['badge-entity', 'badge-emission', 'badge-halo'].includes(x.id)).map(x => x.owner),
    ['wardrobe_styling', 'wardrobe_styling', 'visual_effects']);
  assert.equal(sample.facts.find(x => x.id === 'badge-entity').value, 1);
});

test('N2-12: changing a wearable entity uses only the parent base and the selected edit attachment', () => {
  const world: ParameterBlock = {id: 'makeup_styling', name: '妆造', text: '历史发饰锚点标记'};
  const parent = saved(snapshot({inputs: inputsWith(formal(), world)}));
  const s = snapshot({parentCreationId: parent.id, operation: 'edit',
    modifications: '只改发饰实体样式，保持原固定点、发型和人脸几何',
    modificationReferences: [{assetId: 'selected-headpiece', instruction: '只参考发饰形状'}],
  }, [parent]);
  assert.deepEqual(snapshotReferences(s), ['current-frame', 'selected-headpiece']);
  const prompt = generationPrompt(s);
  assert.match(prompt, /保持原固定点、发型和人脸几何/);
  assert.doesNotMatch(prompt, /历史发饰锚点标记|主体左胸/);
});

test('N2-16 and N2-18: restricted background and draft suggestions do not authorize wardrobe writes', () => {
  const sample = file('character-examples.json').find(x => x.id === 'eastern-knot');
  const knot = sample.facts.find(x => x.id === 'eastern-knot-side');
  assert.equal(knot.confirmation, 'CONFIRMED');
  assert.equal(knot.value, '主体左侧');
  assert.deepEqual(sample.referenceRoles.find(x => x.id === 'background-only').allow, ['scene.background']);
  assert.equal(sample.proposal.status, 'SUGGESTION');
  assert.deepEqual(sample.proposal.canWrite, []);
  assert.equal(sample.facts.find(x => x.id === 'eastern-headpiece').confirmation, 'CONFIRMED');
});

test('N2-17: a real registered prop anchor rejects stale or incompatible contact', () => {
  const c = blank();
  c.selections.primary = ['SC_S08'];
  const target = {right_hand_target: {id: 'S08', name: '造型展示台'}};
  assert.equal(scenePoseIssue(target, c, ['PE_R_HAND_REST']), undefined);
  assert.match(scenePoseIssue(target, c, ['PE_R_HAND_GRIP'])!, /不支持当前动作/);
  c.selections.primary = [];
  assert.match(scenePoseIssue(target, c, ['PE_R_HAND_REST'])!, /已不在当前场景/);
});

test('N2-19: baseline gap reproduced when legacy card description includes other role attributes', () => {
  const legacy: CharacterCard = {...card, description: '虚构旧卡限制：肤色必须青绿，发型必须高马尾'};
  const identityOnly = {...request, preserveFrom: {identity: ['人物'], reference: []}};
  const selected = makeSnapshot(identityOnly, [legacy], [], prefs, []);
  assert.deepEqual(selected.preserveFrom?.identity, ['人物']);
  assert.deepEqual(snapshotReferences(selected), ['face-selected']);
  assert.match(generationPrompt(selected), /人物描述（辅助）：虚构旧卡限制：肤色必须青绿，发型必须高马尾/);
  const unchecked = makeSnapshot({...identityOnly, inputs: {...request.inputs!, identity: false}}, [legacy], [], prefs, []);
  assert.deepEqual(snapshotReferences(unchecked), []);
  assert.doesNotMatch(generationPrompt(unchecked), /虚构旧卡限制/);
});

test('N2 evidence metadata joins all 19 cases to cited source groups', () => {
  const facts = file('facts.json');
  const results = file('results.json');
  assert.equal(facts.fields.length, 29);
  assert.equal(new Set(facts.fields.map(x => x.key)).size, facts.fields.length);
  assert.equal(results.length, 19);
  assert.equal(results.filter(x => x.origin === 'V1.2.1').length, 14);
  for (const entry of [...facts.fields, ...results]) {
    assert.equal(entry.evidence.every(id => Object.hasOwn(facts.sourceEvidence, id)), true);
  }
  assert.equal(results.every(x => x.visualActualStatus === 'NOT_RUN'), true);
  const known = new Set(facts.fields.map(x => x.key));
  for (const sample of file('character-examples.json')) {
    assert.equal(sample.synthetic, true);
    const ids = new Set(sample.facts.map(x => x.id));
    assert.equal(ids.size, sample.facts.length);
    for (const fact of sample.facts) {
      assert.equal(known.has(fact.key), true, fact.id);
      assert.equal(Object.hasOwn(facts.evidenceStates, fact.evidence), true, fact.id);
      if (fact.evidence === 'UNKNOWN') assert.equal(fact.confirmation, 'UNCONFIRMED', fact.id);
    }
    for (const observation of sample.observations ?? []) assert.equal(ids.has(observation.factId), true);
    for (const key of sample.scopedChange?.allowed ?? []) assert.equal(known.has(key), true, key);
  }
});
