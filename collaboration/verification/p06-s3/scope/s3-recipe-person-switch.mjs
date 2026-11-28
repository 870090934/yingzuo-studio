import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const v1 = '主体切换前已采用配方 Z17';
const v2 = '主体切换后未采用配方 Z28';
const ledgerKey = { table: 'meta', key: 'portraitLook:workbench:v2' };

export async function verify(runtime) {
  const { assert, binding, okay, report, rpc, read, records } = runtime;
  const { create, byIntent, source, other } = await makeFixtures(runtime);
  const getDraft = async () => (await okay('state')).draft;
  const adopt = async row => okay('template.adoptExact', {
    identity: { id: row.id, kind: row.kind, version: row.version }, expectedDraft: await getDraft(),
  });
  const ledger = async () => (await records([ledgerKey]))[0].value;
  const output = async draft => {
    const view = await read(draft);
    assert.equal(view.editor.paragraphs.some(row => row.source.kind === 'recipe'), false);
    return rpc('draft.target', { request: { op: 'output', target: binding(view) } });
  };
  const capture = () => records(['meta', 'templates', 'assets', 'jobs', 'creations'].map(table => ({ table })));

  const firstPerson = await okay('card.save', { card: { name: '合成甲', sourceIds: [source], mainSourceId: source } });
  const secondPerson = await okay('card.save', { card: { name: '合成乙', sourceIds: [other], mainSourceId: other } });
  await okay('prefs.save', { prefs: { quick: { characterId: firstPerson.id } } });
  await okay('portraitLook.open', { schema: 2 });
  const before = await getDraft();
  assert.equal((await okay('draft.save', { ...before, sourceId: source, expectedDraft: before,
    inputs: { ...before.inputs, identity: true, source: true, recipe: true },
  })).saved, true);
  const draft = await create('S3 配方与人物切换');
  await byIntent(draft, { action: 'insert', text: '切换人物仍保留稿 Z39' });
  const recipe = await okay('template.save', { template: {
    id: '', kind: 'generation', name: '合成配方人物切换', category: 'S3', instruction: v1,
    mode: 'prompt', ratio: 'auto', count: 1, batch: 'variants', identityStrategy: 'none',
    change: [], preserve: [], variables: [], version: 0, isDefault: false, sortOrder: 0, createdAt: 0, updatedAt: 0,
  } });
  await adopt(recipe);
  const initial = await output(draft);
  assert.equal(initial.ok, true, initial.error);
  assert.ok(initial.data.compiled.includes(v1));
  const previousLedger = await ledger();
  assert.equal(previousLedger.adoptedRecipe.version, recipe.version);

  await okay('prefs.save', { prefs: { quick: { characterId: secondPerson.id } } });
  const switched = await ledger();
  assert.equal(switched.prefs.quick.characterId, secondPerson.id);
  const later = await okay('template.save', { template: { ...recipe, instruction: v2 } });
  const beforeProjection = await capture();
  const attempted = await output(draft);
  assert.deepEqual(await capture(), beforeProjection);
  const result = report.cases['ED-05-17-pin-survives-person-switch'] = {
    oldRevision: recipe.version, editedRevision: later.version,
    sameRecipeSelected: switched.draft.inputs.generationRecipeId === recipe.id && switched.draft.inputs.recipe === true,
    adoptionRevisionAfterSwitch: switched.adoptedRecipe?.version ?? null, zeroWrites: true,
    projection: attempted.ok
      ? (attempted.data.compiled.includes(v2) ? 'unadopted-current-version-emitted' : 'no-unadopted-version')
      : attempted.error,
  };
  assert.notEqual(result.projection, 'unadopted-current-version-emitted');
  if (attempted.ok && result.sameRecipeSelected) assert.ok(attempted.data.compiled.includes(v1));
  if (!attempted.ok) assert.match(attempted.error, /SOURCE_STALE|SOURCE_UNMAPPED/);

  await adopt(later);
  const explicitlyReadopted = await output(draft);
  assert.equal(explicitlyReadopted.ok, true, explicitlyReadopted.error);
  assert.equal(explicitlyReadopted.data.compiled.split(v2).length - 1, 1);
  assert.ok(!explicitlyReadopted.data.compiled.includes(v1));
  assert.ok((await read(draft)).text.includes('切换人物仍保留稿 Z39'));
  assert.deepEqual((await okay('state')).jobs, []);
  result.passed = true;
  result.explicitReadoptionEmitsOnce = true;
}
