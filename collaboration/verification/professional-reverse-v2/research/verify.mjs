// Run from the checkout root with the project's tsx loader. No model or application storage.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {workspaceParameterLibraries as libs} from '../../../../src/shared/parameter-catalog.ts';
import {blank, validateChoice, preview} from '../../../../src/shared/configurator.ts';
import {retainLockedFields} from '../../../../src/shared/parameter-locks.ts';
import {previewPose} from '../../../../src/shared/pose-expression.ts';
import {sceneAnchors, makeSceneBlock, scenePoseIssue} from '../../../../src/shared/scene-styling.ts';
import {artPreset, artPresetOptions} from '../../../../src/shared/art-style/catalog.ts';
import {newArtChoice, makeArtStyleBlock, makeArtRequestBlock, artSemanticTarget} from '../../../../src/shared/art-style/recipe.ts';
import {makeVisualEffectBlock} from '../../../../src/shared/visual-effects.ts';

const spec = '380fe105badced48161c61e4aaca1ae55d11c758';
function input(name) {
  const content = execFileSync('git', ['show', spec + ':collaboration/specifications/professional-reverse/config-pack-v2/' + name]);
  return JSON.parse(content.toString('utf8'));
}
const catalog = input('mapping-catalog.json');
const fixtures = input('test_fixtures.json').fixtures;
const criteria = JSON.parse(readFileSync(new URL('./seed-criteria.json', import.meta.url), 'utf8'));
const normalize = value => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const key = row => [row.libraryId, row.variableId, row.optionId].join('/');
assert.equal(catalog.entries.length, 37);
assert.equal(catalog.registry.length, 10);
assert.equal(fixtures.length, 20);
const matrix = readFileSync(new URL('./验收矩阵.md', import.meta.url), 'utf8');
assert.deepEqual([...matrix.matchAll(/^\| (R\d{2}) \|/gm)].map(match => match[1]), fixtures.map(f => f.id));
assert.equal(criteria.length, 37);
assert.deepEqual(criteria.map(row => row.key).sort(), catalog.entries.map(key).sort());
assert.equal(new Set(criteria.map(row => row.key)).size, criteria.length);
for (const row of criteria) {
  assert.ok(['match', 'review'].includes(row.disposition) && row.evidence.trim() && row.nearMiss.trim());
}
let fieldCount = 0;
for (const row of catalog.registry) {
  const actual = libs[row.libraryId].variables.map(v => ({id:v.id, name:v.name, optionCount:v.options.length}));
  assert.deepEqual(actual, row.fields, row.libraryId);
  fieldCount += actual.length;
}
// Compare exact labels and reviewed aliases against every option in this field, including non-seeds.
function matches(libraryId, variableId, value, seeds = catalog.entries) {
  const field = libs[libraryId]?.variables.find(v => v.id === variableId);
  if (!field) return [];
  return field.options.filter(option => {
    const seed = seeds.find(s => s.libraryId === libraryId && s.variableId === variableId &&
      s.optionId === option.id && s.label === option.name);
    return [option.name, ...(seed?.aliases ?? [])].some(label => normalize(label) === normalize(value));
  }).map(option => option.id);
}
for (const row of catalog.entries) {
  for (const value of [row.label, ...row.aliases]) {
    assert.deepEqual(matches(row.libraryId, row.variableId, value), [row.optionId], key(row) + ' ' + value);
  }
}
const r03 = fixtures.find(f => f.id === 'R03');
const actualMatches = [], actualObservations = [];
for (const row of r03.input.observations) {
  if (!row.candidate) { actualObservations.push(row.id); continue; }
  const {libraryId, variableId, value} = row.candidate;
  const ids = matches(libraryId, variableId, value);
  assert.equal(ids.length, 1);
  actualMatches.push(row.id + ':' + [libraryId, variableId, ids[0]].join('/'));
}
assert.deepEqual(actualMatches, r03.expected.exactCandidateMatches);
assert.deepEqual(actualObservations, r03.expected.observationOnly);
assert.deepEqual(matches('skin_surface','texture','SH03'), []);
assert.deepEqual(matches('camera_variation','tilt','仰拍程度轻一些'), []);
assert.deepEqual(matches('makeup_styling','hair_form',' 齐颌短Ｂｏｂ '), ['HA_FORM_BOB']);
const shotSeeds = catalog.entries.filter(s => s.variableId === 'shot_size');
const collision = shotSeeds.map(s => ({...s, aliases:['模拟同名']})); // Synthetic R07, isolated from real data.
assert.ok(matches('camera_variation','shot_size','模拟同名',collision).length > 1);
assert.deepEqual(matches('makeup_styling','eyeliner','短上扬眼线',catalog.entries.map(s => ({...s,label:'过期标签'}))), []);

const camera = libs.camera_variation;
const previous = {...blank(), selections:{focal_length:['F10'], composition:['C01']}};
const next = structuredClone(previous);
next.selections.shot_size = ['S10'];
const kept = retainLockedFields(camera,previous,next,['focal_length','composition']);
validateChoice(camera, kept);
assert.deepEqual(kept.selections,{...previous.selections,shot_size:['S10']});
assert.ok(preview(camera, kept).text.includes('胸口'));
for (const [id,label] of [['SC_T_STUDIO','摄影棚'],['SC_T_HOME','居住室内']]) {
  assert.deepEqual(matches('scene_styling','type',label), [id]);
  const choice = {...blank(),selections:{type:[id]}};
  const block = makeSceneBlock({choice,preset:'',compact:false,lockedVariables:[]});
  assert.deepEqual(block.optionIds,[id]);
  assert.deepEqual(sceneAnchors(choice),[]);
  assert.throws(() => validateChoice(libs.scene_styling,{...blank(),selections:{type:[id.slice(3)]}}));
}
assert.ok(previewPose(libs.pose_expression,{...blank(),selections:{base:['PE_BASE_SIT']}},false).missing.some(reason => reason.includes('支撑物')));
assert.match(scenePoseIssue({support_target:{id:'S04',name:'边椅'}},blank(),['PE_BASE_SIT']),/已不在/);
const print = artPreset('screenprint');
assert.ok(Object.hasOwn(artPresetOptions(print,'V25'),'dots'));
const art = newArtChoice(print,'background',{kind:'background'});
art.primary.picks.V25 = 'dots';
const block = makeArtStyleBlock(art);
assert.ok(makeArtRequestBlock(block,{baseId:'sample-a'}).text.includes('网点'));
const region = artSemanticTarget('衣袖',{baseId:'sample-a'});
const overlay = newArtChoice(print,'overlay',region);
assert.throws(() => makeArtRequestBlock(makeArtStyleBlock(overlay),{baseId:'sample-a'}), /确认/);
assert.throws(() => makeArtRequestBlock(makeArtStyleBlock(overlay),{baseId:'sample-b'}), /变化/);
const effect = {...blank(),selections:{effect:['window_mist'],region:['window'],depth:['back'],strength:['medium_strength']}};
assert.throws(() => makeVisualEffectBlock(effect,false), /写明/);
effect.custom_values.target = '样片右后方可见的固定窗面';
assert.equal(makeVisualEffectBlock(effect,false).id,'visual_effects');
assert.equal(Object.hasOwn(libs,'face_morphology'),false);
assert.equal(Object.hasOwn(libs,'art_style'),false);
console.log(JSON.stringify({libraries:catalog.registry.length, fields:fieldCount, seeds:criteria.length,
  fixturesIndexed:fixtures.length, r03Matched:actualMatches, r03Observation:actualObservations,
  sceneCodes:['SC_T_STUDIO','SC_T_HOME'], modelCalls:0, draftWrites:0},null,2));
