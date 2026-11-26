import assert from 'node:assert/strict';
import test from 'node:test';
import { preview, validateChoice } from '../src/shared/configurator';
import { builtinLibraries } from '../src/shared/parameter-catalog';
import photography from '../src/shared/portrait-look-photography.json';
import content from '../src/shared/portrait-look-content.json';

type ModuleChoice = { variableId: string; optionIds: string[] };

const classifications = {
  portrait: ['PS01', 'PS07', 'PS19'],
  layout: ['PS13'],
  technique: ['PS25', 'PS31', 'PS37', 'PS43'],
};

test('the first eight entries preserve the three output types and separate visual references from adoption', () => {
  assert.deepEqual(content.map(card => card.id), ['PS01', 'PS07', 'PS13', 'PS19', 'PS25', 'PS31', 'PS37', 'PS43']);
  for (const [category, ids] of Object.entries(classifications)) {
    assert.deepEqual(content.filter(card => card.category === category).map(card => card.id), ids);
  }

  for (const card of content) {
    assert.equal(card.availability, card.category === 'portrait' ? 'available' : card.category === 'layout' ? 'reference' : 'partial');
    assert.ok(card.name && card.description && card.scene && card.limitation);
    assert.ok(card.expression.full.length > card.expression.short.length);
    assert.equal(card.expression.use, 'manual-brief');
    assert.equal(card.expression.automatic, false);
    if (card.category === 'layout') assert.deepEqual(card.modules, {});
    if (card.category === 'technique') {
      assert.ok(card.localTechnique);
      assert.equal(card.localTechnique.status, 'reference-only');
      assert.equal(card.localTechnique.automatic, false);
    }
    assert.ok(card.visualReferences.some(ref => ref.kind === 'external-link'));
    for (const ref of card.visualReferences) {
      assert.ok(ref.title && ref.rights && ref.purpose);
      assert.equal(ref.bundle, false);
      assert.equal(ref.modelInput, false);
      assert.equal(ref.defaultSelected, false);
      if (ref.kind === 'external-link') assert.equal(new URL(ref.url ?? '').protocol, 'https:');
      else {
        assert.equal(ref.kind, 'local-review');
        assert.equal(ref.rights, 'internal-review-only');
        assert.ok('sha256' in ref);
        assert.ok(typeof ref.sha256 === 'string');
        assert.match(ref.sha256, /^[a-f0-9]{64}$/);
      }
    }
  }
});

function verifyModules(card:{id:string;modules:Partial<Record<string,ModuleChoice[]>>}) {
    let ownerGroups=0,variableRows=0,optionRefs=0;
    for (const [owner, rows] of Object.entries<ModuleChoice[] | undefined>(card.modules)) {
      const lib = builtinLibraries[owner];
      assert.ok(lib, owner);
      assert.notEqual(owner, 'female_body');
      assert.ok(rows?.length);
      const selections = Object.fromEntries(rows.map(({ variableId, optionIds }) => [variableId, optionIds]));
      assert.equal(Object.keys(selections).length, rows.length);
      for (const { variableId } of rows) {
        const variable = lib.variables.find(entry => entry.id === variableId);
        assert.ok(variable, `${card.id} / ${owner} / ${variableId}`);
        assert.ok(!lib.repeat || variable.scope !== lib.repeat.scope, 'repeat layers require a separately confirmed anchor');
      }

      const choice = { selections, custom_values: {} };
      validateChoice(lib, choice);
      const selected = rows.flatMap(row => row.optionIds);
      for (const compact of [false, true]) {
        const rendered = preview(lib, choice, compact);
        assert.ok(rendered.text.trim(), `${card.id} / ${owner}`);
        assert.deepEqual(rendered.missing, []);
        assert.deepEqual(rendered.issues, []);
        assert.deepEqual(new Set(rendered.codes), new Set(selected));
      }
      ownerGroups += 1;
      variableRows += rows.length;
      optionRefs += selected.length;
    }

    return {ownerGroups,variableRows,optionRefs};
}

test('every adoptable selection exists in the stock owner library and emits in both preview modes', () => {
  let ownerGroups=0,variableRows=0,optionRefs=0;
  for(const card of content){
    const counts=verifyModules(card);
    ownerGroups+=counts.ownerGroups;
    variableRows+=counts.variableRows;
    optionRefs+=counts.optionRefs;
    for (const { owner, variableId, optionIds } of card.manualChoices ?? []) {
      assert.ok(builtinLibraries[owner]);
      validateChoice(builtinLibraries[owner], { selections: { [variableId]: optionIds }, custom_values: {} });
    }
  }
  assert.deepEqual({ ownerGroups, variableRows, optionRefs }, { ownerGroups: 35, variableRows: 87, optionRefs: 89 });
});

test('photography research batches compile only adoptable global choices in both modes',()=>{
  assert.equal(photography.cards.length,41);
  for(const card of photography.cards){
    assert.ok(verifyModules(card).ownerGroups>0);
    assert.equal(card.offerBodyPreservation,false);
  }
});

test('role briefs preserve the current commission without supplying a fixture character or prop', () => {
  for (const id of ['PL-F07-01', 'PL-F07-02']) {
    const card = photography.cards.find(item => item.id === id)!;
    assert.equal(card.revision, '2');
    for (const body of [card.expression.full, card.expression.short]) {
      for (const fact of ['身份', '衣装', '数量', '佩戴位置', '持握人', '手侧']) assert.ok(body.includes(fact), id + ' / ' + fact);
      assert.doesNotMatch(body, /燕尾|胸针|袖口|折扇|折叠扇|抬腕|\bA\b/);
    }
  }
});

test('manual technique briefs retain local scope and permission in both versions', () => {
  const terms: Record<string, string[]> = {
    PS25: ['参考', '获准', '非皮肤饰件', '85mm'],
    PS31: ['另行采用', '指定背景叶区', '面积覆盖率', '收净'],
    PS37: ['参考', '逐叶区', '逐效果授权', '发块', '外颊', '衣身', '85mm'],
    PS43: ['参考', '逐叶区', '逐效果授权', '画布', '背景', '85mm'],
  };
  for (const [id, required] of Object.entries(terms)) {
    const card = content.find(item => item.id === id)!;
    assert.equal(card.revision, '2');
    for (const body of [card.expression.full, card.expression.short]) {
      for (const word of required) assert.ok(body.includes(word), id + ' / ' + word);
    }
  }
});
