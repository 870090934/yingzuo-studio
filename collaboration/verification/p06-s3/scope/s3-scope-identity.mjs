import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, binding, okay, records, report, rpc, read } = runtime;
  const { create, byIntent, source, other, parentFixture } = await makeFixtures(runtime);
  const capture = () => records(['meta', 'cards', 'assets', 'jobs', 'creations'].map(table => ({ table })));
  const output = async (draft, label) => {
    const before = await capture();
    const result = await rpc('draft.target', { request: { op: 'output', target: binding(await read(draft)) } });
    assert.deepEqual(await capture(), before, label);
    assert.equal(result.ok, true, result.error);
    return result.data.compiled;
  };
  const sourcePreference = { identity: ['五官'], reference: ['服装', '构图'] };
  const extra = '合成固定附加正文 Y20';
  const manual = '合成单张原稿 Y31';
  const local = '合成局改仅本次 Y42';
  const portrait = await okay('card.save', { card: { name: '隔离人物卡', sourceIds: [other], mainSourceId: other } });
  await okay('prefs.save', { prefs: {
    quick: { characterId: portrait.id, preserveFrom: sourcePreference }, generationExtraPrompt: extra,
  } });
  await okay('portraitLook.open', { schema: 2 });
  const { draft: before } = await okay('state');
  const inputs = { ...before.inputs, identity: true, source: true, recipe: true, includePanelPrompt: true,
    useExtraPrompt: true, decompose: false, white: false };
  assert.equal((await okay('draft.save', { ...before, sourceId: source, inputs, expectedDraft: before })).saved, true);
  const draft = await create('S3 已选择人物身份和样片');
  await byIntent(draft, { action: 'insert', text: manual });
  const selected = await output(draft, 'active identity and reference');
  report.cases['ED-17-active-role-and-preserve'] = {
    identityOmitted: selected.includes('本次不使用人物卡'),
    facialFeaturesPreserved: selected.includes('保留人物卡：五官'),
    sampleWardrobeCompositionPreserved: selected.includes('保留参考图：服装、构图'),
    extraSourcePresent: selected.includes(extra),
    zeroWrites: true,
  };
  const claims = report.cases['ED-17-active-role-and-preserve'];
  assert.equal(claims.identityOmitted, false);
  assert.equal(claims.facialFeaturesPreserved, true);
  assert.equal(claims.sampleWardrobeCompositionPreserved, true);
  assert.equal(claims.extraSourcePresent, true);
  assert.match(selected, new RegExp(manual));
  claims.passed = true;

  const now = (await okay('state')).draft;
  assert.equal((await okay('draft.save', { ...now, inputs: { ...now.inputs, identity: false }, expectedDraft: now })).saved, true);
  const without = await output(draft, 'explicitly deselected identity');
  assert.match(without, /本次不使用人物卡/);
  assert.doesNotMatch(without, /保留人物卡：五官/);
  assert.match(without, /保留参考图：服装、构图/);

  const parent = await parentFixture();
  const isolated = await create('S3 局改与活动身份隔离',
    { kind: 'localEdit', creationId: parent.id, baseAssetId: parent.assetId }, parent.assetId);
  await byIntent(isolated, { action: 'insert', text: local });
  const localText = await output(isolated, 'localEdit unique base');
  assert.match(localText, new RegExp(local));
  for (const outside of [parent.prompt, extra, manual, '保留参考图：服装、构图']) {
    assert.ok(!localText.includes(outside), outside);
  }
  const after = await okay('state');
  assert.equal(after.jobs.length, 0);
  assert.deepEqual(after.creations, [parent]);
  report.cases['ED-17-identity-deselection-and-local-only'] = {
    passed: true, identityDeselectKeptSampleProtection: true, localParentUnaffected: true, localNoGlobalExtra: true,
  };
}
