import assert from 'node:assert/strict';

export async function probeIngress({ ok, reply, page, second, worker, a, b, address, binding, reopened }) {
  await ok('prefs.save', { prefs: { quick: { provider: 'codex', reverseProvider: 'codex' } } });
  assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().permissions.includes('nativeMessaging')), false);
  const before = await ok('state');
  const region = second.getByRole('region', { name: '草稿与作用域' });
  const reverse = region.getByRole('button', { name: '对本稿样片发起反推', exact: true });
  const openPanel = () => second.getByRole('button', { name: '创作草稿', exact: true }).first().click();
  const read = (draft, tab = second) => reply('read', { target: address(draft) }, tab);
  const send = (target, operationId, tab = second) => tab.evaluate(({ target, operationId }) =>
    chrome.runtime.sendMessage({ portraitStudio: 1, op: 'job.create', target, operationId, request: { kind: 'reverse' } }),
  { target, operationId });
  const check = (target, operationId) => reply('check', { target: address(target), operationId }, second);
  const missed = response => assert.deepEqual(response, { state: 'unknown' });
  const observeClick = operationId => second.evaluate(operationId => {
    const originalUUID = crypto.randomUUID.bind(crypto);
    const originalSend = chrome.runtime.sendMessage.bind(chrome.runtime);
    globalThis.p06Esc = { originalUUID, originalSend, replies: [], checks: [] };
    crypto.randomUUID = () => operationId;
    chrome.runtime.sendMessage = async (...args) => {
      const result = await originalSend(...args);
      if (args[0]?.op === 'job.create' && args[0].operationId === operationId) globalThis.p06Esc.replies.push(result);
      if (args[0]?.op === 'draft.target' && args[0].request.op === 'check') globalThis.p06Esc.checks.push(args[0].request.operationId);
      return result;
    };
  }, operationId);
  const restoreClick = () => second.evaluate(() => {
    const { originalUUID, originalSend, replies, checks } = globalThis.p06Esc;
    crypto.randomUUID = originalUUID;
    chrome.runtime.sendMessage = originalSend;
    delete globalThis.p06Esc;
    return { reply: replies[0], checks };
  });

  async function arm(operationId, queuedId) {
    await worker.evaluate(({ operationId, queuedId }) => {
      const get = IDBObjectStore.prototype.get;
      const property = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess');
      const pause = { get, entered: false, queued: false };
      pause.observe = message => {
        if (queuedId && message?.op === 'job.create' && message.operationId === queuedId) pause.queued = true;
      };
      chrome.runtime.onMessage.addListener(pause.observe);
      globalThis.p06IngressPause = pause;
      IDBObjectStore.prototype.get = function (...args) {
        const request = get.apply(this, args);
        if (this.name === 'meta' && args[0] === 'p06:s1:op:' + operationId && !pause.intercepted) {
          pause.intercepted = true;
          Object.defineProperty(request, 'onsuccess', { set(handler) {
            property.set.call(request, event => {
              pause.entered = true;
              pause.release = () => handler.call(request, event);
            });
          }});
        }
        return request;
      };
    }, { operationId, queuedId });
  }
  const wait = field => worker.evaluate(async field => {
    const deadline = Date.now() + 5000;
    while (!globalThis.p06IngressPause[field]) {
      if (Date.now() > deadline) throw Error('Worker did not reach ' + field);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }, field);
  const release = () => worker.evaluate(() => {
    const pause = globalThis.p06IngressPause;
    IDBObjectStore.prototype.get = pause.get;
    chrome.runtime.onMessage.removeListener(pause.observe);
    pause.release?.();
    delete globalThis.p06IngressPause;
  });

  const escId = '10101010-1010-4010-8010-101010101010';
  const queuedId = '20202020-2020-4020-8020-202020202020';
  const liveId = '30303030-3030-4030-8030-303030303030';
  if (!(await region.isVisible())) await openPanel();
  const picker = region.getByLabel('打开草稿');
  await picker.getByRole('option', { name: '同图 A · 单张' }).waitFor({ state: 'attached' });
  await picker.selectOption(a.draftId);
  const target = binding(await read(a));
  const queuedTarget = binding(await read(a, page));
  await observeClick(escId);
  await arm(escId, queuedId);
  let queued;
  try {
    await reverse.click();
    await wait('entered');
    queued = send(queuedTarget, queuedId, page);
    await wait('queued');
    await second.keyboard.press('Escape');
    await region.waitFor({ state: 'hidden' });
    await openPanel();
    await region.getByText(/同图 A · 单张 · 修订/).waitFor();
    await read(b, page);
    await read(a, page);
  } finally {
    await release();
  }
  await second.waitForFunction(() => globalThis.p06Esc.replies.length === 1);
  const { reply: exited } = await restoreClick();
  const delayed = await queued;
  assert.deepEqual(exited, { ok: false, error: 'SCOPE_MISMATCH' });
  assert.deepEqual(delayed, { ok: false, error: 'SCOPE_MISMATCH' });
  missed(await check(a, escId));
  missed(await check(a, queuedId));
  const staleState = await ok('state');
  assert.deepEqual(staleState.jobs, before.jobs);
  // Inspect the reopened UI after the old click resolves. Its state must be usable if the rejection is certain.
  const checkButton = region.getByRole('button', { name: '核对原操作', exact: true });
  if (reopened) await checkButton.waitFor({ state: 'hidden' });
  const pendingAfterKnownRejection = await checkButton.isVisible();
  const reverseEnabledAfterKnownRejection = await reverse.isEnabled();
  const sessionPendingAfterKnownRejection = Boolean(await second.evaluate(() => sessionStorage.getItem('p06.s1.pending')));
  let checkLeavesKnownRejectionBlocked = false;
  if (pendingAfterKnownRejection) {
    await checkButton.click();
    await region.getByRole('status').filter({ hasText: '尚无回执' }).waitFor();
    checkLeavesKnownRejectionBlocked = await checkButton.isVisible() && !(await reverse.isEnabled());
  }
  let newerPendingPreserved;
  if (reopened) {
    assert.equal(sessionPendingAfterKnownRejection, false);
    assert.equal(reverseEnabledAfterKnownRejection, true);
    const oldId = '40404040-4040-4040-8040-404040404040';
    const newerId = '50505050-5050-4050-8050-505050505050';
    await observeClick(oldId);
    await arm(oldId);
    try {
      await reverse.click();
      await wait('entered');
      await second.keyboard.press('Escape');
      await region.waitFor({ state: 'hidden' });
      // Set a newer recovery entry in this disposable profile to exercise late-reply ownership.
      await second.evaluate(value => sessionStorage.setItem('p06.s1.pending', JSON.stringify(value)),
        { operationId: newerId, target: address(a) });
      await openPanel();
      await checkButton.waitFor();
    } finally {
      await release();
    }
    await second.waitForFunction(() => globalThis.p06Esc.replies.length === 1);
    await checkButton.click();
    await region.getByRole('status').filter({ hasText: '尚无回执' }).waitFor();
    const older = await restoreClick();
    assert.deepEqual(older.reply, { ok: false, error: 'SCOPE_MISMATCH' });
    assert.deepEqual(older.checks, [newerId]);
    assert.equal(await second.evaluate(() => JSON.parse(sessionStorage.getItem('p06.s1.pending')).operationId), newerId);
    assert.deepEqual((await ok('state')).jobs, before.jobs);
    newerPendingPreserved = true;
  }

  // A separate real invocation checks that repeated reads of A do not invalidate an in-flight operation.
  await read(a);
  await arm(liveId);
  const current = send(target, liveId);
  try {
    await wait('entered');
    await read(a);
    await read(a);
  } finally {
    await release();
  }
  const accepted = await current;
  assert.equal(accepted.ok, true, accepted.error);
  assert.ok(accepted.data.jobId);
  await read(b);
  const replayed = await send(target, liveId);
  assert.deepEqual(replayed, accepted);
  assert.deepEqual(await check(a, liveId), { state: 'recorded', receipt: accepted.data });
  const actualState = await ok('state');
  const originals = new Set(before.jobs.map(job => job.id));
  const newJobs = actualState.jobs.filter(job => !originals.has(job.id));
  assert.equal(newJobs.length, 1);
  assert.equal(newJobs[0].id, accepted.data.jobId);
  assert.equal(newJobs[0].snapshot.provider, 'codex');
  assert.deepEqual(newJobs[0].draftTarget, target);
  return { escapedSameDraft: exited.error, queuedRoundTrip: delayed.error, rejectedJobs: 0,
    repeatedReadsAccepted: true, replayedSameJob: true, acceptedJobs: newJobs.length,
    provider: newJobs[0].snapshot.provider, nativePermissionPresent: false,
    pendingAfterKnownRejection, sessionPendingAfterKnownRejection, reverseEnabledAfterKnownRejection,
    checkLeavesKnownRejectionBlocked, ...(reopened ? { newerPendingPreserved } : {}),
    workbenchResult: pendingAfterKnownRejection || !reverseEnabledAfterKnownRejection ? 'BLOCKED' : 'PASS' };
}
