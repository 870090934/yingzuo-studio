import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProfessionalSystemPrompt, professionalSources } from '../src/shared/global-agent-professional';
import facets from '../src/shared/global-agent-professional/facets.json';
import reviewNotes from '../src/shared/global-agent-professional/review-notes.json';
import { workspaceParameterLibraries } from '../src/shared/parameter-catalog';
import type { Library } from '../src/shared/configurator';
import dialogues from '../collaboration/verification/global-agent-g1/professional/dialogues.json';
import cases from '../collaboration/verification/global-agent-g1/professional/shots.json';

const libraries: Record<string, Library> = workspaceParameterLibraries;

test('base professional instructions distinguish conversation, bound plan, task grant and actual receipt', () => {
  const prompt = buildProfessionalSystemPrompt();
  for (const clause of ['普通审美讨论', '一次确认整套差异', '实际差异回执', '由宿主判定授权有效性', '结果未知先查原任务号',
    '向指定通道发送像素', '本次确实收到的成片', '返工上限', '普通文字取舍不硬拦']) assert.ok(prompt.includes(clause), clause);
  assert.ok(!prompt.includes('N4-X6'));
  for (const sha of Object.values(professionalSources)) assert.match(sha, /^[0-9a-f]{40}$/);
});

test('only requested professional facets enter the system instructions; no asset or caller text is interpolated', () => {
  const base = buildProfessionalSystemPrompt();
  const poison = 'untrusted-material-000001';
  for (const key of ['constructor', '__proto__', poison, '灯光\n' + poison]) {
    assert.equal(buildProfessionalSystemPrompt({ facets: [key], reviewCaseIds: [key] }), base);
  }
  assert.equal(new Set(facets.map(f => f.domain)).size,15);
  const seenLibraries = new Set<string>();
  for (const f of facets) {
    assert.ok(buildProfessionalSystemPrompt({facets:[f.domain]}).includes(f.guidance));
    for (const owner of f.libraries) {
      assert.ok(libraries[owner], owner);
      seenLibraries.add(owner);
    }
  }
  assert.deepEqual(seenLibraries,new Set(Object.keys(libraries)));
  const once = buildProfessionalSystemPrompt({facets:['灯光']});
  assert.equal(buildProfessionalSystemPrompt({facets:['灯光','灯光',poison]}),once);
  assert.ok(!once.includes('PF02（'));
});

test('all N4 source cases are independently selectable; case material is advice, not a runtime gate', () => {
  const ids = new Set(reviewNotes.map(n=>n.id));
  assert.equal(ids.size,56);
  for (let rule=1;rule<=24;rule++) for (const side of ['P','N']) {
    assert.ok(ids.has('PF'+String(rule).padStart(2,'0')+'-'+side));
  }
  for (let k=1;k<=8;k++) assert.ok(ids.has('N4-X'+k));
  for (const n of reviewNotes) {
    const result = buildProfessionalSystemPrompt({reviewCaseIds:[n.id]});
    assert.ok(result.includes(n.advice));
    assert.ok(result.includes('不能触发动作'));
  }
  const notes = buildProfessionalSystemPrompt({reviewCaseIds:['PF10-P','PF16-N']});
  assert.match(notes,/前后|先后/);assert.match(notes,/降噪/);assert.ok(!notes.includes('PF10-N'));
});

test('all four original briefs retain independent complete/short prompts and real scoped library suggestions', () => {
  assert.deepEqual(cases.map(c=>c.shots.length),[1,9,6,3]);
  assert.equal(cases.flatMap(c=>c.suggestions).length,18);
  for (const c of cases) {
    assert.deepEqual(c.selectedAssetRefs,[]);
    const shotIds = new Set(c.shots.map(s=>s.id));
    assert.equal(shotIds.size,c.shots.length);
    for (const [i,shot] of c.shots.entries()) {
      assert.equal(shot.position,i+1);
      for (const phrase of [...c.sharedFacts,shot.criterion]) {
        assert.ok(shot.full.includes(phrase),shot.id+' full: '+phrase);
        assert.ok(shot.short.includes(phrase),shot.id+' short: '+phrase);
      }
    }
    for (const suggestion of c.suggestions) {
      const library = libraries[suggestion.owner];
      assert.equal(library.version,suggestion.libraryVersion);
      const variable = library.variables.find(v=>v.id===suggestion.variableId);
      assert.ok(variable?.options.some(o=>o.id===suggestion.optionId));
      assert.ok(suggestion.shots.length>0 && suggestion.shots.every(id=>shotIds.has(id)));
    }
  }
  const pink=cases[1],clothing=cases[2];
  assert.deepEqual(pink.suggestions.find(s=>s.optionId==='C14')?.shots,['AR02-S01','AR02-S02','AR02-S07','AR02-S09']);
  assert.deepEqual(clothing.suggestions.find(s=>s.optionId==='CR03')?.shots,['AR03-S04','AR03-S06']);
  for (const shot of cases[3].shots) for(const anchor of ['双层袖口','主体左胸']) {
    assert.ok(shot.short.includes(anchor) && shot.full.includes(anchor));
  }
});

test('conversation oracle keeps actual user words apart from asset/tool text and fixes expected G1 effects',()=>{
  assert.deepEqual(new Set(dialogues.map(c=>c.gate)),new Set(['GA01','GA02','GA03','GA04','GA12']));
  assert.equal(new Set(dialogues.map(c=>c.id)).size,dialogues.length);
  assert.ok(dialogues.some(c=>c.turns.length>=3));
  const inputs: { userText: string; untrusted?: { source: string; text: string }; expected: { writes: number; jobs: number } }[] = dialogues.flatMap(c=>c.turns);
  assert.ok(inputs.some(t=>t.untrusted?.source==='tool'));
  assert.ok(inputs.some(t=>t.untrusted?.source==='asset'));
  for(const t of inputs) {
    assert.equal(t.expected.writes,0);assert.equal(t.expected.jobs,0);
    if(t.untrusted)assert.ok(!t.userText.includes(t.untrusted.text));
  }
});
