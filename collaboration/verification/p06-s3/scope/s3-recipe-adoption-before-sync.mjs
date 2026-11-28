import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const v1 = '合成已采用配方原修订 X16';
const v2 = '合成未采用配方新修订 X27';

export async function verify(runtime) {
  const { assert, binding, okay, report, rpc, read, records } = runtime;
  const { create, byIntent, source } = await makeFixtures(runtime);
  const getDraft = async () => (await okay('state')).draft;
  const output = async draft => {
    const current = await read(draft);
    assert.ok(!current.editor.paragraphs.some(row => row.source.kind === 'recipe'),
      'The scope draft must never have synchronized recipe paragraphs');
    return rpc('draft.target', { request: { op: 'output', target: binding(current) } });
  };
  const capture = () => records(['meta','templates','assets','jobs','creations'].map(table => ({ table })));
  const adopt = async row => okay('template.adoptExact', {
    identity: { id: row.id, kind: row.kind, version: row.version }, expectedDraft: await getDraft(),
  });
  const containsExactly = (result, included, excluded) => {
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data.compiled.split(included).length - 1, 1);
    assert.ok(!result.data.compiled.includes(excluded));
  };

  await okay('portraitLook.open', { schema: 2 });
  const original = await getDraft();
  assert.equal((await okay('draft.save', { ...original, sourceId: source, expectedDraft: original,
    inputs: { ...original.inputs, identity: false, source: true, recipe: true, includePanelPrompt: true },
  })).saved, true);
  const draft = await create('S3 配方首次投影前');
  await byIntent(draft, { action: 'insert', text: '配方试算保留人工正文 X38' });

  const first = await okay('template.save', { template: {
    id: '', kind: 'generation', name: '合成配方首次投影', category: 'S3', instruction: v1,
    mode: 'prompt', ratio: 'auto', count: 1, batch: 'variants', identityStrategy: 'none',
    change: [], preserve: [], variables: [], version: 0, isDefault: false, sortOrder: 0, createdAt: 0, updatedAt: 0,
  } });
  await adopt(first);
  const withRecipe = await getDraft();
  const combined = await okay('draft.save', {
    ...withRecipe, inputs: { ...withRecipe.inputs, includePanelPrompt: true }, expectedDraft: withRecipe,
  });
  assert.equal(combined.saved, true);
  assert.equal(combined.draft.inputs.includePanelPrompt, true);
  const originalOutput = await output(draft);
  containsExactly(originalOutput, v1, v2);

  const later = await okay('template.save', { template: { ...first, instruction: v2 } });
  assert.equal(later.id, first.id);
  assert.equal(later.version, first.version + 1);
  const before = await capture();
  const blocked = await output(draft);
  assert.deepEqual(await capture(), before, 'Output must remain a zero-write projection');
  report.cases['ED-05-17-adoption-version-before-first-sync'] = {
    pinnedVersion: first.version, unadoptedVersion: later.version,
    attemptedResult: blocked.ok
      ? (blocked.data.compiled.includes(v2) ? 'unadopted-current-version-emitted' : 'successful-unexpected')
      : blocked.error,
    zeroWrites: true,
  };
  assert.equal(blocked.ok, false, 'An updated template must not replace the adopted version before paragraph sync');
  assert.equal(blocked.error, 'SOURCE_STALE');

  await adopt(later);
  const readopted = await output(draft);
  containsExactly(readopted, v2, v1);
  const evidence = report.cases['ED-05-17-adoption-version-before-first-sync'];
  evidence.manualRemainsInDraft = (await read(draft)).text.includes('配方试算保留人工正文 X38');
  evidence.panelExplicitlyIncluded = (await getDraft()).inputs.includePanelPrompt === true;
  evidence.initialCompiledIncludesManual = originalOutput.data.compiled.includes('配方试算保留人工正文 X38');
  evidence.readoptedCompiledIncludesManual = readopted.data.compiled.includes('配方试算保留人工正文 X38');
  assert.equal(evidence.manualRemainsInDraft, true);
  assert.equal(evidence.panelExplicitlyIncluded, true);
  assert.equal(evidence.initialCompiledIncludesManual, true);
  assert.equal(evidence.readoptedCompiledIncludesManual, true);
  const last = await okay('state');
  assert.deepEqual(last.jobs, []);
  assert.deepEqual(last.creations, []);
  report.cases['ED-05-17-adoption-version-before-first-sync'].passed = true;
  report.cases['ED-05-17-adoption-version-before-first-sync'].explicitReadoptionEmitsOnce = true;
}
