import { randomUUID } from 'node:crypto';
import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, rpc, read, binding, command, records } = runtime;
  const { create } = await makeFixtures(runtime);
  const draft = await create('S4 同会话授权重发验证');
  const first = await read(draft);
  const { sessionId } = await okay('agent.open');
  const tool = request => okay('agent.p06', { sessionId, request });
  const human = request => okay('draft.advisory', { sessionId, request });
  const grant = view => human({ op: 'grant', target: binding(view), paragraphIds: [], readText: true, suggest: true });
  const checkpoint = () => records(['meta', 'jobs', 'creations'].map(table => ({ table })));
  const operationId = randomUUID();
  const changes = [{ kind: 'freeText', source: { kind: 'manual' }, text: 'S4 原已落盘正文 R64' }];
  await grant(first);
  assert.equal((await tool({ op: 'p06.propose', ...binding(first), changes })).status, 'advisory');
  const prepared = await human({ op: 'prepare', target: binding(first), changeId: 'change-1', changes });
  const commit = { target: binding(first), previewId: prepared.previewId, previewDigest: prepared.previewDigest, operationId };
  const receipt = await okay('draft.save', commit);
  assert.equal(receipt.operationId, operationId);
  const current = await read(draft);
  const lookup = { op: 'p06.checkOperation', ...binding(current), operationId };
  assert.equal((await tool(lookup)).status, 'recorded');

  await human({ op: 'revoke' });
  const afterRevoke = await tool(lookup);
  assert.deepEqual(afterRevoke, { op: 'p06.checkOperation', status: 'unavailable', reason: 'UNAVAILABLE' });
  await grant(current);
  const before = await checkpoint();
  const wrongGrant = await tool(lookup);
  const wrongUndo = await rpc('draft.advisory', { sessionId, request: {
    op: 'prepare', target: binding(current), undoOperationId: operationId,
  } });
  const retry = await rpc('draft.save', commit);
  const userRead = await command('check', { target: current, operationId });
  assert.equal(userRead.state, 'recorded');
  assert.equal(userRead.receipt.operationId, operationId);
  const evidence = report.cases['ED-19-existing-session-regrant-cannot-read-or-replay-old-receipt'] = {
    passed: false,
    initial: 'recorded', revoked: afterRevoke.reason, regrant: wrongGrant.status, regrantReason: wrongGrant.reason,
    oldUndoUnderNewGrant: wrongUndo.ok ? 'PREPARED' : wrongUndo.error,
    duplicateOldWriteUnderNewGrant: retry.ok ? 'RETURNED_OLD_RECEIPT' : retry.error,
    humanOriginalReceiptReadable: true, sameSession: true,
  };
  assert.deepEqual(await checkpoint(), before);
  assert.deepEqual(wrongGrant, { op: 'p06.checkOperation', status: 'unavailable', reason: 'UNKNOWN' });
  assert.deepEqual(wrongUndo, { ok: false, error: 'DENIED' });
  assert.equal(retry.ok, false, JSON.stringify(retry));
  assert.equal((await read(draft)).text, changes[0].text);
  evidence.passed = true;
  evidence.unchanged = true;
}
