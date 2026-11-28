import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const marker = {
  single: '合成单张原稿K27',
  global: '合成系列全局K38',
  shot: '合成单镜修改K49',
  local: '合成局改指令K50',
  professional: '合成镜头贡献K61',
};

const count = (text, needle) => text.split(needle).length - 1;
const paragraphChange = (action, paragraph, details = {}) => ({
  action, paragraphId: paragraph.paragraphId, expectedRevision: paragraph.paragraphRevision, ...details,
});

export async function verify(runtime) {
  const { assert, report, page, openWorkbench, okay, rpc, read, target, binding, command, records } = runtime;
  const fixture = await makeFixtures(runtime);
  const { create, byIntent, change, plan, savePlan, shotTarget, parentFixture, draftRegion, previewChange, submit, source, other } = fixture;
  const errors = [];
  const record = async (name, callback) => {
    try {
      const facts = await callback();
      report.cases[name] = { passed: true, ...facts };
    } catch (error) {
      errors.push(name);
      report.cases[name] = { passed: false, error: error.message, at: error.stack?.split('\n').slice(1, 9).map(line => line.trim()).filter(Boolean) };
    }
  };
  const snapshot = () => records(['meta', 'jobs', 'creations', 'assets'].map(table => ({ table })));
  const output = async (view, tab) => {
    const selected = await read(view, tab);
    assert.equal(selected.draftRevision, view.draftRevision);
    return command('output', { target: binding(view) }, tab);
  };
  const preview = (view, delta, tab) => rpc('draft.target', {
    request: { op: 'preview', target: binding(view), change: delta },
  }, tab);
  const reject = (result, error) => {
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.match(result.error, error);
    return result.error;
  };

  report.stage = 'S3 scope fixture, upstream behavior and regression';
  report.pending = ['S3 registered synchronization action', 'real adopted main and auxiliary sources',
    'same-field equivalent-value collapse and same-rank conflict', 'S3 product acceptance'];

  await record('ED-04-05-existing-compiler-and-lock', async () => {
    const draft = await create('S3 隔离单张');
    const seeded = (await byIntent(draft, { action: 'insert', text: marker.single })).current;
    await okay('portraitLook.open', { schema: 2 });
    const { draft: workspace } = await okay('state');
    const parameter = { id: 'camera_variation', name: '隔离镜头块', text: marker.professional };
    assert.equal((await okay('draft.save', {
      ...workspace, sourceId: source, inputs: { ...workspace.inputs, identity: false, recipe: true, includePanelPrompt: true, parameters: [parameter] }, expectedDraft: workspace,
    })).saved, true);
    const first = (await byIntent(draft, { action: 'sync' })).current;
    const owner = view => view.editor.paragraphs.find(row => row.source.contributionKey === parameter.id);
    assert.ok(owner(first)?.source.version, JSON.stringify(owner(first)?.source));
    assert.ok(first.editor.paragraphs.some(row => row.paragraphId === seeded.editor.paragraphs[0].paragraphId));
    const repeated = (await byIntent(draft, { action: 'sync' })).current;
    assert.equal(owner(repeated).paragraphId, owner(first).paragraphId);
    const compiled = await output(repeated);
    assert.equal(count(compiled.compiled, marker.professional), 1);
    assert.equal(count(compiled.compiled, marker.single), 1);
    const locked = (await byIntent(draft, paragraphChange('lock', owner(repeated), { value: true }))).current;
    const before = await snapshot();
    const lockedRejection = reject(await preview(locked, {
      kind: 'paragraph', intent: paragraphChange('restoreAuto', owner(locked)),
    }), /LOCKED/);
    await output(locked);
    assert.deepEqual(await snapshot(), before);
    return { repeatedSourceSameParagraph: true, professionalEmissionCount: 1, userEmissionCount: 1,
      lockedRejection, readAndRejectedPreviewZeroWrites: true };
  });

  await record('ED-09-four-targets-and-stable-shot', async () => {
    await savePlan(plan);
    const seriesScope = { kind: 'seriesGlobal', planId: plan.id, planRevision: plan.revision };
    const root = await create('S3 隔离系列', seriesScope);
    await byIntent(root, { action: 'insert', text: marker.global });
    const c = shotTarget(root, plan, 'shot-c');
    const a = shotTarget(root, plan, 'shot-a');
    const cInitial = await read(c);
    assert.equal(cInitial.text, marker.global);
    assert.equal(cInitial.inherited, true);
    const cEdited = (await change(c, { kind: 'text', text: marker.shot })).current;
    assert.equal(cEdited.scope.shotId, 'shot-c');
    const currentRoot = await read(root);
    const sibling = await read(a);
    const globalOutput = await output(currentRoot);
    const editedOutput = await output(cEdited);
    const siblingOutput = await output(sibling);
    assert.equal(globalOutput.outputs.length, 3);
    assert.equal(editedOutput.outputs.length, 1);
    assert.equal(siblingOutput.outputs.length, 1);
    assert.ok(editedOutput.compiled.includes(marker.shot));
    assert.ok(!siblingOutput.compiled.includes(marker.shot));
    assert.ok(siblingOutput.compiled.includes(marker.global));

    const reordered = { ...plan, revision: plan.revision + 1, shots: [...plan.shots].reverse() };
    await savePlan(reordered);
    const stale = reject(await rpc('draft.target', { request: { op: 'read', target: target(c) } }), /SOURCE_STALE/);
    const cMoved = await read(shotTarget(root, reordered, 'shot-c'));
    assert.equal(cMoved.text, marker.shot);
    assert.equal((await read(shotTarget(root, reordered, 'shot-a'))).text, marker.global);

    const parent = await parentFixture();
    const localScope = { kind: 'localEdit', creationId: parent.id, baseAssetId: parent.assetId };
    const local = await create('S3 隔离局改', localScope, parent.assetId);
    const editedLocal = (await change(local, { kind: 'text', text: marker.local })).current;
    const before = await snapshot();
    const localOutput = await output(editedLocal);
    assert.equal(localOutput.outputs.length, 1);
    assert.ok(localOutput.compiled.includes(marker.local));
    for (const foreign of [parent.prompt, marker.global, marker.shot, marker.professional, marker.single]) {
      assert.ok(!localOutput.compiled.includes(foreign), foreign);
    }
    assert.notEqual(source, other);
    const wrongParentBase = reject(await rpc('draft.target', { request: { op: 'read', target: {
      draftId: local.draftId, scope: { ...localScope, baseAssetId: source },
    } } }), /SCOPE_MISMATCH|SOURCE_STALE/);
    assert.deepEqual(await snapshot(), before);
    return { outputs: { seriesGlobal: 3, seriesShot: 1, localEdit: 1 }, inheritedInitialShot: true,
      stale, stableShotAfterReorder: cMoved.scope.shotId, wrongParentBase, localIsolated: true };
  });

  await record('ED-09-two-real-windows-cas-and-zero-write-preview', async () => {
    const left = await create('S3 隔离双窗');
    const right = await openWorkbench();
    try {
      await draftRegion(left, page);
      await draftRegion(left, right);
      const seenLeft = await read(left, page);
      const seenRight = await read(left, right);
      assert.equal(seenLeft.draftRevision, seenRight.draftRevision);
      const before = await snapshot();
      const newLeft = await previewChange(seenLeft, { kind: 'text', text: '隔离获准正文' }, page);
      const staleRight = await previewChange(seenRight, { kind: 'text', text: '隔离过期正文' }, right);
      assert.deepEqual(await snapshot(), before);
      assert.equal((await submit(seenLeft, newLeft, page)).ok, true);
      const after = await snapshot();
      const stale = reject(await submit(seenRight, staleRight, right), /STALE_DRAFT|REVISION_CONFLICT|PREVIEW_STALE|SOURCE_STALE/);
      assert.deepEqual(await snapshot(), after);
      assert.equal((await read(left, right)).text, '隔离获准正文');
      return { sameStartingRevision: true, bothPreviewsZeroWrites: true, stale, storedWinnerOnly: true };
    } finally { await right.close(); }
  });

  assert.deepEqual(errors, [], 'Failed scope scenarios');
  const { jobs, creations } = await okay('state');
  assert.equal(jobs.length, 0);
  assert.equal(creations.length, 1);
  assert.equal(creations[0].id, 's2-synthetic-parent');
  report.syntheticEffects = { jobs: 0, creationsWrittenByProduct: 0, insertedParentFixtures: 1 };
}
