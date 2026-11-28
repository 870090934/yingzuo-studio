import { randomUUID } from 'node:crypto';
import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, rpc, read, binding, records, openWorkbench } = runtime;
  const { create, byIntent } = await makeFixtures(runtime);
  const draft = await create('S4 保留原号但撤销不伤后继');
  const before = await read(draft);
  const { sessionId } = await okay('agent.open');
  const human = request => okay('draft.advisory', { sessionId, request });
  const tool = request => okay('agent.p06', { sessionId, request });
  const changes = [{ kind: 'freeText', source: { kind: 'manual' }, text: 'S4 采用原正文 N46' }];
  const operationId = randomUUID();
  const target = binding(before);
  await human({ op: 'grant', target, paragraphIds: [], readText: true, suggest: true });
  await tool({ op: 'p06.propose', ...target, changes });
  const plan = await human({ op: 'prepare', target, changes, changeId: 'change-1' });
  const receipt = await okay('draft.save', {
    target, operationId, previewId: plan.previewId, previewDigest: plan.previewDigest,
  });
  const applied = await read(draft);
  assert.equal(applied.draftRevision, 1);
  assert.equal(receipt.operationId, operationId);
  const peer = await openWorkbench();
  try {
    const shown = await read(draft, peer);
    const node = shown.editor.paragraphs[0];
    const laterText = 'S4 另一窗口后来手稿 N57';
    const later = (await byIntent(shown, { action: 'edit', paragraphId: node.paragraphId,
      expectedRevision: node.paragraphRevision, text: laterText }, peer)).current;
    assert.equal(later.draftRevision, 2);

    const checkpoint = () => records(['meta', 'jobs', 'creations'].map(table => ({ table })));
    const storedBefore = await checkpoint();
    const check = await tool({ op: 'p06.checkOperation', ...binding(applied), operationId });
    const freshRead = await tool({ op: 'p06.readDraft', ...binding(later), view: 'paragraph',
      paragraphId: node.paragraphId });
    const undo = await rpc('draft.advisory', { sessionId, request: {
      op: 'prepare', target: binding(later), undoOperationId: operationId,
    } });
    const evidence = report.cases['ED-19-20-original-receipt-after-newer-manual-edit'] = {
      passed: false, originalOperation: check.status === 'recorded' ? check.outcome : check.reason,
      scopeRevisionInOriginalQuery: applied.draftRevision, currentRevision: check.currentRevision,
      textReadDenied: freshRead.status === 'unavailable' && !JSON.stringify(freshRead).includes(laterText),
      undoDenied: !undo.ok, undoReason: undo.error, peerTextIntact: later.text === laterText,
    };
    assert.deepEqual(await checkpoint(), storedBefore);
    assert.equal(check.status, 'recorded');
    assert.equal(check.operationId, operationId);
    assert.equal(check.currentRevision, later.draftRevision);
    assert.equal(check.outcome, 'applied');
    assert.deepEqual(freshRead, { op: 'p06.readDraft', status: 'unavailable', reason: 'STALE_DRAFT' });
    assert.deepEqual(undo, { ok: false, error: 'STALE_DRAFT' });
    assert.equal((await read(draft, peer)).text, laterText);
    evidence.passed = true;
    evidence.zeroWrites = true;
  } finally { await peer.close(); }
}

