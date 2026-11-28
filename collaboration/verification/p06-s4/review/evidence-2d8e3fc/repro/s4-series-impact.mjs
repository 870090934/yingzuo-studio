import { randomUUID } from 'node:crypto';
import { prepareTargets } from './s4-target-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, records, read, binding } = runtime;
  const { create, byIntent, change, plan, shotTarget } = await prepareTargets(runtime);
  const scope = { kind: 'seriesGlobal', planId: plan.id, planRevision: plan.revision };
  const group = await create('S4 全局对实际继承镜的差异', scope);
  const explicit = shotTarget(group, plan, 'shot-c');
  const cleared = shotTarget(group, plan, 'shot-b');
  const inherited = shotTarget(group, plan, 'shot-a');
  const manual = '显式覆盖的镜头正文 W56';
  const global = '只传给实际继承镜的全局正文 W67';
  await byIntent(explicit, { action: 'insert', text: manual });
  await byIntent(cleared, { action: 'clear' });
  const globalBefore = await read(group);
  assert.equal(globalBefore.text, '');
  const { sessionId } = await okay('agent.open');
  const tool = request => okay('agent.p06', { sessionId, request });
  const human = request => okay('draft.advisory', { sessionId, request });
  const target = binding(globalBefore);
  const tables = ['meta', 'jobs', 'creations'].map(table => ({ table }));
  const storedBefore = await records(tables);
  await human({ op: 'grant', target, paragraphIds: [], readText: true, suggest: true });
  const changes = [{ kind: 'freeText', source: { kind: 'manual' }, text: global }];
  await tool({ op: 'p06.propose', ...target, changes });
  const diff = await tool({ op: 'p06.preview', ...target, expectedRevision: target.draftRevision, changes });
  assert.equal(diff.capability, 'trustedConfirm');
  const [selected] = diff.deltas;
  assert.equal(selected.selectable, true);
  const prepared = await human({ op: 'prepare', target, changes, changeId: selected.changeId });
  assert.deepEqual(await records(tables), storedBefore);
  const receipt = await okay('draft.save', {
    target, previewId: prepared.previewId, previewDigest: prepared.previewDigest, operationId: randomUUID(),
  });
  assert.equal(receipt.draftRevision, globalBefore.draftRevision + 1);
  const afterExplicit = await read(explicit);
  const afterCleared = await read(cleared);
  const afterInherited = await read(inherited);
  assert.equal(afterExplicit.text, manual);
  assert.equal(afterExplicit.inherited, false);
  assert.equal(afterCleared.editor.clearIntent, true);
  assert.equal(afterCleared.text, '');
  assert.equal(afterInherited.text, global);
  assert.equal(afterInherited.inherited, true);
  const evidence = report.cases['ED-09-14-global-preview-only-lists-actual-inheriting-shots'] = {
    passed: false, previewAffected: selected.affectedShotIds,
    affectedAfterConfirmedWrite: [afterInherited.scope.shotId],
    explicitOverridePreserved: afterExplicit.scope.shotId, clearOverridePreserved: afterCleared.scope.shotId,
    preflightZeroWrites: true, oneDraftRevision: true,
  };
  const lockedGroup = await create('S4 一个继承镜明确锁定', scope);
  const lockedShot = shotTarget(lockedGroup, plan, 'shot-b');
  await change(lockedShot, { kind: 'lock', locked: true });
  const lockedView = await read(lockedShot);
  assert.equal(lockedView.inherited, true);
  assert.equal(lockedView.locked, true);
  const selectedGroup = await read(lockedGroup);
  const lockedTarget = binding(selectedGroup);
  await human({ op: 'grant', target: lockedTarget, paragraphIds: [], readText: true, suggest: true });
  await tool({ op: 'p06.propose', ...lockedTarget, changes });
  const beforeLock = await records(tables);
  const lockedDiff = await tool({ op: 'p06.preview', ...lockedTarget,
    expectedRevision: lockedTarget.draftRevision, changes });
  const lockedPrepare = await runtime.rpc('draft.advisory', { sessionId, request: {
    op: 'prepare', target: lockedTarget, changes, changeId: 'change-1',
  } });
  assert.deepEqual(await records(tables), beforeLock);
  report.cases['ED-09-14-global-preview-reports-inheriting-shot-lock'] = {
    passed: false, previewSelectable: lockedDiff.deltas[0].selectable,
    previewReason: lockedDiff.deltas[0].reason, realPreparation: lockedPrepare.error,
    lockedShot: lockedView.scope.shotId, zeroWrites: true,
  };
  assert.deepEqual(selected.affectedShotIds, [afterInherited.scope.shotId]);
  report.cases['ED-09-14-global-preview-reports-inheriting-shot-lock'].passed = !lockedDiff.deltas[0].selectable && !lockedPrepare.ok;
  assert.equal(report.cases['ED-09-14-global-preview-reports-inheriting-shot-lock'].passed, true);
  evidence.passed = true;
}
