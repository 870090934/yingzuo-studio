import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const text = {
  first: '合成同名草稿 A-41',
  second: '合成同名草稿 B-52',
  root: '合成系列全局 S-63',
  shot: '合成单镜 S-74',
  edit: '合成局改要求 E-85',
};

export async function prepareTargets(runtime) {
  const { assert, okay, read, target } = runtime;
  const fixture = await makeFixtures(runtime);
  const { create, byIntent, plan, savePlan, shotTarget, parentFixture, source } = fixture;

  await okay('portraitLook.open', { schema: 2 });
  const { draft: current } = await okay('state');
  assert.equal((await okay('draft.save', { ...current, sourceId: source, expectedDraft: current,
    inputs: { ...current.inputs, identity: false, source: true, recipe: true },
  })).saved, true);

  const write = async (draft, marker) => (await byIntent(draft, { action: 'insert', text: marker })).current;
  const sameName = 'S4 同名验证稿';
  const first = await write(await create(sameName), text.first);
  const second = await write(await create(sameName), text.second);
  assert.notEqual(first.draftId, second.draftId);
  assert.equal(first.name, second.name);
  assert.equal(first.sourceId, second.sourceId);
  assert.notEqual(first.editor.paragraphs[0].paragraphId, second.editor.paragraphs[0].paragraphId);

  await savePlan(plan);
  const group = await create('S4 系列工作台', { kind: 'seriesGlobal', planId: plan.id, planRevision: plan.revision });
  const series = await write(group, text.root);
  const changedShot = await write(shotTarget(group, plan, 'shot-c'), text.shot);
  const sibling = await read(shotTarget(group, plan, 'shot-a'));
  assert.equal(changedShot.scope.shotId, 'shot-c');
  assert.equal(sibling.scope.shotId, 'shot-a');
  assert.notEqual(changedShot.editor.paragraphs[0].paragraphId, sibling.editor.paragraphs[0].paragraphId);

  const parent = await parentFixture();
  const local = await write(await create('S4 独立局改', {
    kind: 'localEdit', creationId: parent.id, baseAssetId: parent.assetId,
  }, parent.assetId), text.edit);

  return { ...fixture, first: target(first), second: target(second), series: target(series),
    shot: target(changedShot), sibling: target(sibling), local: target(local), parent, text };
}

export async function verify(runtime) {
  const { assert, read, report, okay, rpc, binding, records, openWorkbench } = runtime;
  const { first, second, series, shot, sibling, local, parent, text } = await prepareTargets(runtime);
  const right = await openWorkbench();
  const capture = () => records(['meta', 'assets', 'jobs', 'creations'].map(table => ({ table })));
  try {
    const firstView = await read(first);
    const secondView = await read(second, right);
    assert.equal(firstView.text, text.first);
    assert.equal(secondView.text, text.second);
    const before = await capture();
    const crossDraft = await rpc('draft.target', { request: {
      op: 'preview', target: binding(secondView), change: { kind: 'paragraph', intent: {
        action: 'edit', text: '合成非法跨稿',
        paragraphId: firstView.editor.paragraphs[0].paragraphId,
        expectedRevision: firstView.editor.paragraphs[0].paragraphRevision,
      } },
    } }, right);
    assert.equal(crossDraft.ok, false);
    assert.equal(crossDraft.error, 'SCOPE_MISMATCH');
    assert.equal((await read(series)).text, text.root);
    assert.ok((await read(shot)).text.includes(text.shot));
    assert.equal((await read(sibling)).text, text.root);
    assert.equal((await read(local)).text, text.edit);
    assert.deepEqual(await capture(), before);
    const { jobs, creations } = await okay('state');
    assert.deepEqual(jobs, []);
    assert.deepEqual(creations, [parent]);
    report.cases['S4-synthetic-target-preparation'] = {
      passed: true, sameNameAndImage: true, distinctDraftAndParagraphIds: true,
      fourDurableScopes: true, siblingRetainsGlobalOnly: true,
      existingHostCrossDraft: crossDraft.error, preparationZeroJobs: true,
      agentCapabilityAcceptance: 'NOT_RUN',
    };
  } finally {
    await right.close();
  }
}
