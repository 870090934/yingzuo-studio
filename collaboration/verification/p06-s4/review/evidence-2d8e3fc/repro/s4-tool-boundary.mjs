const sortedKeys = value => Object.keys(value).sort();
const readRequest = (binding, view, detail = {}) => ({ op: 'p06.readDraft', ...binding, view, ...detail });

function assertUnavailable(assert, actual, op, restrictedValues) {
  assert.deepEqual(sortedKeys(actual), ['op', 'reason', 'status']);
  assert.equal(actual.op, op);
  assert.equal(actual.status, 'unavailable');
  for (const value of restrictedValues) assert.ok(!JSON.stringify(actual).includes(value));
  return actual.reason;
}

/**
 * Exercise the actual registered tool adapter passed by the browser runner.
 * The adapter is responsible for real app grants, session switching and role invocation.
 */
export async function verifyReadBoundary(runtime, fixtures, adapter) {
  const { assert, binding, read, records } = runtime;
  const { first, second, shot, sibling, local, text } = fixtures;
  const capture = () => records(['meta', 'assets', 'jobs', 'creations'].map(table => ({ table })));
  const owner = await read(first);
  const sameName = await read(second);
  const exactParagraph = owner.editor.paragraphs.find(row => row.currentText === text.first);
  const foreignParagraph = sameName.editor.paragraphs.find(row => row.currentText === text.second);
  assert.ok(exactParagraph);
  assert.ok(foreignParagraph);

  const denied = await adapter.invokeUnapproved(readRequest(binding(owner), 'paragraph', {
    paragraphId: exactParagraph.paragraphId,
  }));
  const beforeGrant = assertUnavailable(assert, denied, 'p06.readDraft', [text.first, owner.draftId]);
  const grant = await adapter.approve(owner);
  const before = await capture();
  const outline = await adapter.invoke(grant, readRequest(binding(owner), 'outline'));
  assert.equal(outline.status, 'ready');
  assert.equal(outline.projection.view, 'outline');
  assert.ok(outline.projection.paragraphs.some(row => row.paragraphId === exactParagraph.paragraphId));
  assert.ok(!JSON.stringify(outline).includes(text.first), 'Outline exposes only limited metadata');

  const paragraph = await adapter.invoke(grant, readRequest(binding(owner), 'paragraph', {
    paragraphId: exactParagraph.paragraphId,
  }));
  assert.equal(paragraph.status, 'ready');
  assert.deepEqual(paragraph.scope, owner.scope);
  assert.equal(paragraph.draftRevision, owner.draftRevision);
  assert.equal(paragraph.projection.paragraph.paragraphId, exactParagraph.paragraphId);
  assert.ok(JSON.stringify(paragraph.projection).includes(text.first));

  const wrongDraft = await adapter.invoke(grant, readRequest(binding(sameName), 'paragraph', {
    paragraphId: foreignParagraph.paragraphId,
  }));
  const requestWrongRecord = await adapter.invoke(grant, readRequest(binding(owner), 'paragraph', {
    paragraphId: foreignParagraph.paragraphId,
  }));
  const forbid = [text.second, sameName.draftId, foreignParagraph.paragraphId, sameName.sourceId];
  const deniedDraft = assertUnavailable(assert, wrongDraft, 'p06.readDraft', forbid);
  const deniedParagraph = assertUnavailable(assert, requestWrongRecord, 'p06.readDraft', forbid);
  assert.deepEqual(await capture(), before);

  await adapter.revoke(grant);
  const noLongerAuthorized = await adapter.invoke(grant, readRequest(binding(owner), 'outline'));
  const revoked = assertUnavailable(assert, noLongerAuthorized, 'p06.readDraft', [text.first, owner.draftId]);
  const localView = await read(local);
  const localGrant = await adapter.approve(localView);
  const localScope = await adapter.invoke(localGrant, readRequest(binding(localView), 'outline'));
  assert.equal(localScope.status, 'ready');
  assert.deepEqual(localScope.scope, local.scope);
  const shotView = await read(shot);
  const otherShot = await read(sibling);
  const shotGrant = await adapter.approve(shotView);
  const sameShot = await adapter.invoke(shotGrant, readRequest(binding(shotView), 'outline'));
  assert.equal(sameShot.status, 'ready');
  assert.deepEqual(sameShot.scope, shot.scope);
  const crossShot = await adapter.invoke(shotGrant, readRequest(binding(otherShot), 'outline'));
  const deniedShot = assertUnavailable(assert, crossShot, 'p06.readDraft',
    [text.shot, otherShot.scope.shotId, otherShot.editor.paragraphs[0].paragraphId]);
  return { beforeGrant, deniedDraft, deniedParagraph, revoked, deniedShot,
    outlineLimited: true, sameNameDistinct: true, seriesAndLocalScopeVerified: true, toolReadsZeroWrites: true };
}
