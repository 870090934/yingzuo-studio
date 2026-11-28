import { randomUUID } from 'node:crypto';
import { makeFixtures } from './s2-fixtures.mjs';

const ledgerKey = { table: 'meta', key: 'portraitLook:workbench:v2' };
const LIGHT_MARKER = '持续不变的光影 SOURCE-CONTROL';
const paragraph = (view, owner) => view.editor.paragraphs.find(item => item.source.contributionKey === owner);
const block = (ledger, owner) => ledger.draft.inputs.parameters.find(item => item.id === owner);
const pick = (action, row, values = {}) => ({
  action, paragraphId: row.paragraphId, expectedRevision: row.paragraphRevision, ...values,
});

export async function verify(runtime) {
  const { assert, report, page, rpc, okay, command, read, records, binding, target } = runtime;
  const { create, change, byIntent, intent, previewChange, rawPreview, submit, modelRecord, source } = await makeFixtures(runtime);
  const errors = [];
  async function record(id, fn) {
    try { report.cases[id] = { passed: true, ...await fn() }; }
    catch (error) {
      errors.push(id);
      report.cases[id] = { passed: false, error: error.message, at: error.stack?.split('\n').find(line => /\s+at /.test(line)) };
    }
  }
  const output = view => rpc('draft.target', { request: { op: 'output', target: binding(view) } });
  const ledger = async () => (await records([ledgerKey]))[0].value;
  const reject = (response, expected) => {
    assert.equal(response.ok, false, 'operation should not succeed');
    assert.match(response.error, expected);
    return response.error;
  };
  const check = (draft, operationId) => command('check', { operationId, target: target(draft) });
  const previewUndo = (view, originalOperationId) =>
    rawPreview(view, { kind: 'undo', originalOperationId });
  const portrait = (op, detail = {}) => okay('portraitLook.' + op, { schema: 2, ...detail });
  function writers(state) {
    return [...new Set(state.journal.at(-1).patches.map(patch => patch.owner))].sort();
  }
  function assertWatermark(state) {
    assert.equal(state.paragraphSourceWrites.revision, state.revision);
  }
  async function applyPortrait(owner) {
    const directory = await portrait('open');
    const ownerLibraries = ['camera_variation', 'photographic_color'];
    const revision = ['1', ...ownerLibraries.map(id => directory.context.owners.find(entry => entry.owner === id).libraryDigest)].join('.');
    const choice = { creationKey: directory.creationKey, look: { id: 'integration-camera-color', revision }, picked: [], mode: 'full' };
    const initial = await portrait('inspect', { choice });
    const line = initial.differences.find(row => row.owner === owner && row.source === 'selection');
    assert.ok(line, JSON.stringify(initial.stopReason ?? initial.differences));
    const prepared = await portrait('inspect', { choice: { ...choice, picked: [line.id] } });
    assert.ok(prepared.approval, JSON.stringify(prepared.stopReason ?? prepared.differences));
    const receipt = await portrait('dispatch', { operation: {
      action: 'apply', creationKey: directory.creationKey, requestId: randomUUID(), approval: prepared.approval,
    } });
    assert.equal(receipt.state, 'applied', JSON.stringify(receipt.reason));
    assert.deepEqual(writers(await ledger()), [owner]);
    return receipt;
  }
  async function undoPortrait(original, owner) {
    const current = await portrait('open');
    const receipt = await portrait('dispatch', { operation: {
      action: 'undo', creationKey: current.creationKey, requestId: randomUUID(), receiptId: original.receiptId,
    } });
    assert.equal(receipt.state, 'undone', JSON.stringify(receipt.reason));
    assert.deepEqual(writers(await ledger()), [owner]);
    return receipt;
  }
  async function assertLocalLight(draft, expected) {
    const view = await read(draft);
    assert.deepEqual(paragraph(view, 'lighting'), expected);
    const found = await output(view);
    assert.equal(found.ok, true, found.error);
    assert.match(found.data.compiled, /SOURCE-CONTROL/);
    return found.data.compiled;
  }

  const person = await okay('card.save', { card: { name: '离线合成人物', sourceIds: [source], mainSourceId: source } });
  await okay('prefs.save', { prefs: { quick: { characterId: person.id, mode: 'prompt', ratio: '1:1', count: 1, batch: 'variants' } } });
  await portrait('open');
  const original = (await okay('state')).draft;
  const initialized = await okay('draft.save', { ...original, sourceId: source, prompt: '合成工作台正文', promptEdited: true,
    promptSourceId: source, inputs: { ...original.inputs, identity: true, source: true, recipe: true, white: false, decompose: false,
      parameters: [{ id: 'lighting', name: '合成光影', text: LIGHT_MARKER }] }, expectedDraft: original });
  assert.equal(initialized.saved, true);

  await record('P1-03-real-color-apply-and-undo-preserve-lighting', async () => {
    const active = await create('P1-03 活动光影');
    const toRestore = await create('P1-03 光影撤销');
    const activeView = (await byIntent(active, { action: 'sync' })).current;
    const activeLight = paragraph(activeView, 'lighting');
    const toRestoreView = (await byIntent(toRestore, { action: 'sync' })).current;
    let deleted = await byIntent(toRestore, pick('remove', paragraph(toRestoreView, 'lighting')));
    const before = await ledger();
    assertWatermark(before);
    assert.equal(activeLight.source.generation, before.paragraphSourceWrites.lighting);
    assert.ok(await assertLocalLight(active, activeLight));
    await read(toRestore);
    const oldTicket = await previewChange(deleted.current, { kind: 'undo', originalOperationId: deleted.result.operationId });

    const color = await applyPortrait('photographic_color');
    const afterApply = await ledger();
    assertWatermark(afterApply);
    assert.equal(afterApply.revision, before.revision + 1);
    assert.equal(afterApply.paragraphSourceWrites.lighting, before.paragraphSourceWrites.lighting);
    assert.equal(afterApply.paragraphSourceWrites.camera_variation, before.paragraphSourceWrites.camera_variation);
    assert.deepEqual(block(afterApply, 'lighting'), block(before, 'lighting'));
    assert.ok(await assertLocalLight(active, activeLight));
    const durableDeletion = await modelRecord(toRestore);
    await read(toRestore);
    const oldId = randomUUID();
    const priorApproval = reject(await submit(deleted.current, oldTicket, page, oldId), /^STALE_PREVIEW$/);
    assert.deepEqual(await check(toRestore, oldId), { state: 'unknown' });
    assert.deepEqual(await modelRecord(toRestore), durableDeletion);
    const restored1 = await change(toRestore, { kind: 'undo', originalOperationId: deleted.result.operationId });
    assert.equal(paragraph(restored1.current, 'lighting').state, 'active');
    assert.deepEqual(paragraph(restored1.current, 'lighting').source, activeLight.source);

    deleted = await byIntent(toRestore, pick('remove', paragraph(restored1.current, 'lighting')));
    const colorUndo = await undoPortrait(color, 'photographic_color');
    const afterUndo = await ledger();
    assertWatermark(afterUndo);
    assert.equal(afterUndo.revision, afterApply.revision + 1);
    assert.equal(afterUndo.paragraphSourceWrites.lighting, before.paragraphSourceWrites.lighting);
    assert.equal(afterUndo.paragraphSourceWrites.camera_variation, before.paragraphSourceWrites.camera_variation);
    assert.deepEqual(block(afterUndo, 'lighting'), block(before, 'lighting'));
    assert.deepEqual(block(afterUndo, 'photographic_color'), block(before, 'photographic_color'));
    assert.ok(await assertLocalLight(active, activeLight));
    const restored2 = await change(toRestore, { kind: 'undo', originalOperationId: deleted.result.operationId });
    assert.equal(paragraph(restored2.current, 'lighting').state, 'active');
    assert.deepEqual(paragraph(restored2.current, 'lighting').source, activeLight.source);
    return { realApply: color.state, realUndo: colorUndo.state, journalOwners: ['photographic_color'],
      ledgerRevisions: [before.revision, afterApply.revision, afterUndo.revision],
      lightingGeneration: before.paragraphSourceWrites.lighting, cameraGeneration: before.paragraphSourceWrites.camera_variation,
      lightCompiledBeforeAndAfterBoth: true, latestUndoAfterApplyAndAfterUndo: true, priorApproval };
  });

  await record('P1-03-real-camera-source-undo-and-same-value-readopt-reject-old-source', async () => {
    const initial = await ledger();
    const active = await create('P1-03 原镜头活动稿');
    const removedDraft = await create('P1-03 原镜头退役稿');
    const first = await applyPortrait('camera_variation');
    const afterApply = await ledger();
    assertWatermark(afterApply);
    assert.equal(afterApply.paragraphSourceWrites.camera_variation, afterApply.revision);
    assert.equal(afterApply.paragraphSourceWrites.lighting, initial.paragraphSourceWrites.lighting);
    const originalBlock = block(afterApply, 'camera_variation');
    assert.ok(originalBlock?.text);
    const activeView = (await byIntent(active, { action: 'sync' })).current;
    const oldCamera = paragraph(activeView, 'camera_variation');
    assert.equal(oldCamera.source.generation, afterApply.paragraphSourceWrites.camera_variation);
    const activeCompiled = await output(activeView);
    assert.equal(activeCompiled.ok, true, activeCompiled.error);
    const mirrored = (await byIntent(removedDraft, { action: 'sync' })).current;
    const excluded = (await byIntent(removedDraft, pick('participate', paragraph(mirrored, 'camera_variation'), { value: false }))).current;
    const deletion = await byIntent(removedDraft, pick('remove', paragraph(excluded, 'camera_variation')));
    const targetBefore = await modelRecord(removedDraft);
    const restoreAction = intent(pick('restore', paragraph(deletion.current, 'camera_variation')));
    const undoAction = { kind: 'undo', originalOperationId: deletion.result.operationId };
    const tickets = [await previewChange(deletion.current, restoreAction), await previewChange(deletion.current, undoAction)];

    await undoPortrait(first, 'camera_variation');
    const withdrawn = await ledger();
    assertWatermark(withdrawn);
    assert.equal(block(withdrawn, 'camera_variation'), undefined);
    assert.ok(withdrawn.paragraphSourceWrites.camera_variation > afterApply.paragraphSourceWrites.camera_variation);
    assert.equal(withdrawn.paragraphSourceWrites.lighting, initial.paragraphSourceWrites.lighting);
    const oldWhileMissing = reject(await previewUndo(deletion.current, deletion.result.operationId), /^SOURCE_STALE$/);
    const reapply = await applyPortrait('camera_variation');
    const readopted = await ledger();
    assertWatermark(readopted);
    assert.deepEqual(block(readopted, 'camera_variation'), originalBlock);
    assert.ok(readopted.paragraphSourceWrites.camera_variation > withdrawn.paragraphSourceWrites.camera_variation);
    assert.equal(readopted.paragraphSourceWrites.lighting, initial.paragraphSourceWrites.lighting);
    const oldCompiled = reject(await output(await read(active)), /^SOURCE_STALE$/);
    await read(removedDraft);
    const oldConfirm = [];
    for (const ticket of tickets) {
      const id = randomUUID();
      oldConfirm.push(reject(await submit(deletion.current, ticket, page, id), /^(STALE_PREVIEW|SOURCE_STALE)$/));
      assert.deepEqual(await check(removedDraft, id), { state: 'unknown' });
    }
    assert.deepEqual(await modelRecord(removedDraft), targetBefore);
    const refreshed = (await byIntent(active, { action: 'sync' })).current;
    assert.equal(paragraph(refreshed, 'camera_variation').source.generation, readopted.paragraphSourceWrites.camera_variation);
    const compiled = await output(refreshed);
    assert.equal(compiled.ok, true, compiled.error);
    const restored = (await byIntent(removedDraft, pick('restore', paragraph(deletion.current, 'camera_variation')))).current;
    const currentCamera = paragraph(restored, 'camera_variation');
    assert.equal(currentCamera.source.generation, readopted.paragraphSourceWrites.camera_variation);
    assert.equal(currentCamera.participates, false);
    assert.equal(currentCamera.state, 'active');
    return { reapply: reapply.state, sameBlockBytesAfterReadoption: true,
      cameraGenerations: [afterApply.paragraphSourceWrites.camera_variation, withdrawn.paragraphSourceWrites.camera_variation,
        readopted.paragraphSourceWrites.camera_variation],
      oldWhileMissing, oldCompiled, oldConfirm, zeroWritesOnOldTickets: true,
      lightGenerationUnchanged: true, newSyncAndExplicitRestoreValid: true };
  });

  const { jobs, creations } = await okay('state');
  assert.deepEqual(jobs, []);
  assert.deepEqual(creations, []);
  if (errors.length) throw Error('Portrait writer cases with mismatches: ' + errors.join(', '));
}
