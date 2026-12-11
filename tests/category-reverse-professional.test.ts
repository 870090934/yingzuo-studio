import assert from 'node:assert/strict';
import test from 'node:test';
import {buildCategoryInstruction, validateCategoryText} from '../src/shared/category-reverse-professional';
import {makeProfessionalProfile} from '../src/shared/professional-reverse';
import {workspaceParameterLibraries as libraries} from '../src/shared/parameter-catalog';
import templates from '../collaboration/specifications/category-reverse-intake/v1/professional/templates.json';
import contract from '../collaboration/specifications/category-reverse-intake/v1/professional/output-contract.json';
import evidence from '../collaboration/specifications/category-reverse-intake/v1/professional/offline-evidence.json';
import {createHash} from 'node:crypto';

const profile = makeProfessionalProfile([]);
const {processors} = templates;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

for (const category of processors) {
  const {categoryId, textOutput, imageOutput} = category;
  const example = textOutput.example;
  const validate = (raw: unknown) => validateCategoryText(categoryId, JSON.stringify(raw), {profile});
  test(categoryId + ' 复用已固定的正文、真实 V2、原库和正反例', () => {
    const instruction = buildCategoryInstruction(categoryId, 'text', profile);
    const proof = evidence.reports.find(row => row.categoryId === categoryId && row.textInstruction);
    assert.equal(hash(instruction), proof?.textInstruction?.sha256);
    if (imageOutput.template) {
      assert.equal(buildCategoryInstruction(categoryId, 'image'), imageOutput.template);
    } else {
      assert.ok(['white', 'sketch'].includes(categoryId));
      assert.throws(() => buildCategoryInstruction(categoryId, 'image'), /preparationPlan/);
    }
    const parsed = validate(example);
    assert.equal(parsed.text, example.prompt);
    assert.deepEqual(parsed.observations, example.observations);
    assert.equal(parsed.matches[0].status, proof?.textMatch);
    for (const [i, row] of example.observations.entries()) {
      const match = parsed.matches[i];
      assert.equal(match.observationId, row.id);
      if (row.candidate) {
        const {libraryId, variableId} = row.candidate;
        const variable = libraries[libraryId].variables.find(v => v.id === variableId);
        assert.equal(variable?.options.find(o => o.id === match.optionId)?.name, row.candidate.value);
      } else assert.equal(match.optionId, undefined);
    }
    const first = example.observations[0];
    assert.throws(() => validate({...example, observations: [{...first, group: first.group === 'other' ? 'pose' : 'other'}]}));
    assert.throws(() => validate({...example, prompt: instruction}), /重复了执行指令/);
    assert.throws(() => validate({...example, observations: [{...first, candidate: {
      libraryId: 'wrong_owner', variableId: 'color', value: '红'}}]}));
    assert.throws(() => validate({...example, observations: [first, first]}));
  });
}

test('按实际字段边界和样片证据校验；未知值保留原文，锁及采用交由原宿主', () => {
  const sample = processors.find(p => p.categoryId === 'hair')!.textOutput.example;
  const first = sample.observations[0];
  const raw = (changes: object) => JSON.stringify({...sample, observations: [{...first, ...changes}]});
  assert.throws(() => validateCategoryText('hair', raw({certainty: 'inferred'})));
  assert.throws(() => validateCategoryText('hair', raw({candidate: {...first.candidate, variableId: 'lip_finish'}})));
  assert.throws(() => validateCategoryText('hair', raw({candidate: {...first.candidate, optionId: 'fake'}})));
  assert.throws(() => validateCategoryText('hair', JSON.stringify(sample), {submittedPrompt: sample.prompt}));
  const unknown = validateCategoryText('hair', raw({candidate: {...first.candidate, value: '未入库的描述'}}));
  assert.equal(unknown.text, sample.prompt);
  assert.equal(unknown.matches[0].status, 'observation');
  assert.equal(unknown.matches[0].optionId, undefined);
  const frozen = structuredClone(profile);
  frozen.fields.makeup_styling.variables = [];
  const restricted = validateCategoryText('hair', JSON.stringify(sample), {profile: frozen});
  assert.equal(restricted.matches[0].optionId, undefined);
  assert.equal(restricted.text, sample.prompt);
  const stale = structuredClone(profile);
  stale.fields.makeup_styling.revision += '-old';
  assert.equal(validateCategoryText('hair', JSON.stringify(sample), {profile: stale}).matches[0].status, 'review');
  assert.throws(() => buildCategoryInstruction('constructor', 'image'));
  assert.throws(() => validateCategoryText('overall', JSON.stringify(sample)));
  assert.equal(processors.length, contract.classification.allowedIds.length);
});
