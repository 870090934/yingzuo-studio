// Exercise the real S1 backend from a separate tab in the disposable workbench.
import assert from 'node:assert/strict';

export async function probeS1({ ok, rpc, context, page, worker, currentPlan, priorPlan, revised, buffers, rollback, selection, ingress, reopened }) {
  const url = page.url();
  const second = await context.newPage();
  await second.goto(url);
  const request = (op, args = {}, tab = page) => tab.evaluate(([op, args]) =>
    chrome.runtime.sendMessage({ portraitStudio: 1, op: 'draft.target', request: { op, ...args } }), [op, args]);
  const reply = async (op, args, tab) => {
    const response = await request(op, args, tab);
    assert.equal(response.ok, true, response.error);
    return response.data;
  };
  const address = ({ draftId, scope }) => ({ draftId, scope });
  const binding = view => ({ ...address(view), draftRevision: view.draftRevision });
  const confirm = (view, preview, operationId) => rpc('draft.save',
    { target: binding(view), previewId: preview.previewId, previewDigest: preview.previewDigest, operationId });
  const rejection = (result, expected) => {
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error, expected);
    return result.error;
  };
  const shotScope = (plan, shotId) => ({ kind: 'seriesShot', planId: plan.id,
    planRevision: plan.revision, shotId });
  const armAbort = operationId => worker.evaluate(operationId => {
    const original = IDBObjectStore.prototype.put;
    const prefix = 'p06:s1:op:';
    globalThis.p06ScopeAbort = { original, triggered: 0 };
    IDBObjectStore.prototype.put = function (...args) {
      const req = original.apply(this, args);
      const id = args[0]?.id;
      if (this.name === 'meta' && id?.startsWith(prefix) && (!operationId || id === prefix + operationId)) {
        req.addEventListener('success', () => {
          globalThis.p06ScopeAbort.triggered++;
          this.transaction.abort();
        }, { once: true });
      }
      return req;
    };
  }, operationId);
  const restoreAbort = async () => {
    const count = await worker.evaluate(() => {
      const { original, triggered } = globalThis.p06ScopeAbort;
      IDBObjectStore.prototype.put = original;
      delete globalThis.p06ScopeAbort;
      return triggered;
    });
    assert.equal(count, 1, 'the real IndexedDB transaction must reach the receipt write');
  };
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';
  const base = await ok('asset.add', { dataUrl: pixel, name: '合成底图', setDraft: false });
  const otherPixel = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#3874a0';
    ctx.fillRect(0, 0, 2, 2);
    return canvas.toDataURL('image/png');
  });
  const other = await ok('asset.add', { dataUrl: otherPixel, name: '合成另一底图', setDraft: false });
  assert.notEqual(base.id, other.id);
  const recordsBefore = await ok('state');
  const single = { kind: 'single' };
  const a = await reply('create', { name: '同图 A', scope: single, sourceId: base.id, operationId: 'create-a' });
  const b = await reply('create', { name: '同图 B', scope: single, sourceId: base.id, operationId: 'create-b' });
  assert.notEqual(a.draftId, b.draftId);
  const a1 = await reply('read', { target: address(a) });
  const a2 = await reply('read', { target: address(a) }, second);
  const av = await reply('preview', { target: binding(a1), change: { kind: 'text', text: 'A 新正文' } });
  const bv = await reply('preview', { target: binding(a2), change: { kind: 'text', text: '败方的停留输入' } }, second);
  const saved = await confirm(a1, av, 'write-a');
  assert.equal(saved.ok, true, saved.error);
  const rejected = await second.evaluate(({ target, previewId, previewDigest }) => chrome.runtime.sendMessage({
    portraitStudio: 1, op: 'draft.save', target, previewId, previewDigest, operationId: 'write-concurrent',
  }), { target: binding(a2), previewId: bv.previewId, previewDigest: bv.previewDigest });
  const oldWindow = rejection(rejected, 'STALE_DRAFT');
  const currentB = await reply('read', { target: address(b) });
  assert.equal(currentB.text, '');
  assert.equal(currentB.sourceId, base.id);
  assert.equal(currentB.draftRevision, 0);
  const queryA = await reply('check', { target: address(a), operationId: 'write-a' });
  assert.deepEqual(queryA.receipt, saved.data);
  const collision = rejection(await confirm(currentB, av, 'write-a'), 'OPERATION_MISMATCH');
  const unknown = await reply('check', { target: address(a), operationId: 'write-concurrent' });
  assert.equal(unknown.state, 'unknown');
  const originalA = await reply('read', { target: address(a) });
  const advance = await reply('preview', { target: binding(originalA), change: { kind: 'text', text: 'A 后继正文' } });
  const advanceReceipt = await confirm(originalA, advance, 'successor-a');
  assert.equal(advanceReceipt.ok, true, advanceReceipt.error);
  const finalA = await reply('read', { target: address(a) });
  const successor = rejection(await request('preview', { target: binding(finalA),
    change: { kind: 'undo', originalOperationId: 'write-a' } }), 'SUCCESSOR');

  const lateJobId = 'fixture-late-a';
  await worker.evaluate(async ({ id, target, sourceId }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('portrait-studio-v1');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('jobs', 'readwrite');
        tx.objectStore('jobs').put({ id, kind: 'reverse', groupId: 'fixture-group', index: 0,
          status: 'done', stage: 'done', createdAt: 1, updatedAt: 2, resultIds: [],
          snapshot: { provider: 'codex', sourceId, mode: 'reference', ratio: '1:1', count: 1, batch: 'variants',
            prompt: '', variables: {}, preserve: [] },
          draftTarget: target, reversePrompt: 'A 原版的迟到文本' });
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, { id: lateJobId, target: binding(a1), sourceId: base.id });
  const historyA = await reply('read', { target: address(a) });
  assert.deepEqual(historyA.history.map(job => job.jobId), [lateJobId]);
  const lateInA = rejection(await request('preview', { target: binding(historyA),
    change: { kind: 'adopt', jobId: lateJobId } }), 'SOURCE_STALE');
  const historyB = await reply('read', { target: address(b) });
  assert.equal(historyB.text, '');
  assert.equal(historyB.history.length, 0);
  const lateInB = rejection(await request('preview', { target: binding(historyB),
    change: { kind: 'adopt', jobId: lateJobId } }), 'SOURCE_STALE');

  const series = { kind: 'seriesGlobal', planId: currentPlan.id, planRevision: currentPlan.revision };
  const group = await reply('create', { name: '系列夹具', scope: series, operationId: 'create-series' });
  const owner = await reply('read', { target: address(group) });
  assert.deepEqual(owner.shots, currentPlan.shots.map(shot => shot.id));
  const staleShot = rejection(await request('read', { target: { draftId: group.draftId,
    scope: shotScope(priorPlan, 'shot-c') } }), 'SOURCE_STALE');
  const unknownShot = rejection(await request('read', { target: { draftId: group.draftId,
    scope: shotScope(currentPlan, 'shot-unknown') } }), 'SCOPE_MISMATCH');
  const currentShot = await reply('read', { target: { draftId: group.draftId, scope: shotScope(currentPlan, 'shot-c') } });
  const nextShot = await reply('read', { target: { draftId: group.draftId, scope: shotScope(currentPlan, 'shot-b') } });
  const switchedShot = rejection(await request('preview', {
    target: binding(currentShot), change: { kind: 'text', text: '不可写入另一镜' },
  }), 'SCOPE_MISMATCH');
  assert.equal(nextShot.text, '');
  const rootView = await reply('read', { target: address(group) });
  const rootEdit = await reply('preview', { target: binding(rootView), change: { kind: 'text', text: '应继承的全局正文' } });
  assert.equal((await confirm(rootView, rootEdit, 'series-root-write')).ok, true);
  const initialShot = await reply('read', { target: address(currentShot) });
  assert.equal(initialShot.inherited, true);
  const shotEdit = await reply('preview', { target: binding(initialShot), change: { kind: 'text', text: '单镜覆盖' } });
  assert.equal((await confirm(initialShot, shotEdit, 'series-shot-write')).ok, true);
  const editedShot = await reply('read', { target: address(currentShot) });
  const undo = await reply('preview', { target: binding(editedShot), change: { kind: 'undo', originalOperationId: 'series-shot-write' } });
  assert.equal((await confirm(editedShot, undo, 'series-shot-undo')).ok, true);
  const restored = await reply('read', { target: address(currentShot) });
  assert.equal(restored.inherited, true);
  assert.equal(restored.text, initialShot.text);
  const undoEffectiveText = { previewAfter: undo.after, committedText: restored.text, matches: undo.after === restored.text };

  await worker.evaluate(async ({ assetId }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('portrait-studio-v1');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('creations', 'readwrite');
        tx.objectStore('creations').put({ id: 'creation-test', assetId, jobId: 'fixture-old-job', createdAt: 1,
          snapshot: { provider: 'codex', mode: 'prompt', ratio: '1:1', count: 1, batch: 'variants',
            prompt: '旧作品夹具', variables: {}, preserve: [] },
          prompt: '旧作品夹具', actualReferenceIds: [] });
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, { assetId: base.id });
  const editScope = { kind: 'localEdit', creationId: 'creation-test', baseAssetId: base.id };
  const local = await reply('create', { name: '局改', scope: editScope, sourceId: base.id, operationId: 'create-edit' });
  const lv = await reply('read', { target: address(local) });
  assert.equal(lv.sourceId, base.id);
  const mismatchedParent = rejection(await request('create', { name: '错父作底图', sourceId: other.id,
    scope: { ...editScope, baseAssetId: other.id }, operationId: 'create-edit-invalid' }), 'DENIED');
  const stableA = await reply('read', { target: address(a) });
  const abortPreview = await reply('preview', { target: binding(stableA), change: { kind: 'text', text: '中断不能留下半写' } });
  const abortOperationId = 'abort-draft-operation';
  await armAbort(abortOperationId);
  let abortResult;
  try {
    abortResult = await confirm(stableA, abortPreview, abortOperationId);
  } finally {
    await restoreAbort();
  }
  assert.equal(abortResult.ok, false);
  if (rollback) assert.equal(abortResult.error, 'DRAFT_TRANSACTION_ROLLED_BACK');
  await second.reload();
  const durableA = await reply('read', { target: address(a) }, second);
  assert.equal(durableA.text, stableA.text);
  assert.equal(durableA.draftRevision, stableA.draftRevision);
  assert.deepEqual(await reply('check', { target: address(a), operationId: abortOperationId }, second), { state: 'unknown' });

  let revisedChecks;
  if (revised) {
    const foreign = await reply('check', { target: address(b), operationId: 'write-a' });
    const absent = await reply('check', { target: address(b), operationId: 'absent-operation' });
    assert.deepEqual(foreign, { state: 'unknown' });
    assert.deepEqual(foreign, absent);

    const b0 = await reply('read', { target: address(b) });
    const lock = await reply('preview', { target: binding(b0), change: { kind: 'lock', locked: true } });
    assert.equal((await confirm(b0, lock, 'lock-b')).ok, true);
    await page.getByRole('button', { name: '创作草稿', exact: true }).first().click();
    const region = page.getByRole('region', { name: '草稿与作用域' });
    const drafts = region.getByLabel('打开草稿');
    await drafts.getByRole('option', { name: '同图 B · 单张' }).waitFor({ state: 'attached' });
    await drafts.selectOption(b.draftId);
    await region.getByRole('button', { name: '核对解锁' }).waitFor();
    const textbox = region.getByRole('textbox', { name: '草稿正文' });
    await textbox.fill('有权手动修改且锁保留');
    await region.getByRole('button', { name: '核对正文修改' }).click();
    await region.getByRole('button', { name: '确认修改', exact: true }).click();
    await region.getByRole('status').filter({ hasText: '草稿修订 2' }).waitFor();
    const manualUnderLock = await reply('read', { target: address(b) });
    assert.equal(manualUnderLock.text, '有权手动修改且锁保留');
    assert.equal(manualUnderLock.locked, true);
    const manualOperationId = (await region.getByRole('status').innerText()).match(/原操作 ([a-f0-9-]{36})/)?.[1];
    assert.ok(manualOperationId);
    const manualUndo = rejection(await request('preview', { target: binding(manualUnderLock),
      change: { kind: 'undo', originalOperationId: manualOperationId },
    }), 'LOCKED');
    revisedChecks = { foreignAndAbsentReceiptIndistinguishable: true, manualUnderLock: true, manualUndo };
  }
  if (buffers) {
    await second.getByRole('button', { name: '创作草稿', exact: true }).first().click();
    const editor = second.getByRole('region', { name: '草稿与作用域' });
    const choices = editor.getByLabel('打开草稿');
    await choices.getByRole('option', { name: '同图 A · 单张' }).waitFor({ state: 'attached' });
    await choices.selectOption(a.draftId);
    const localText = '败方留存的手写';
    const winningText = '另一窗成功保存';
    const textbox = editor.getByRole('textbox', { name: '草稿正文' });
    await textbox.fill(localText);
    const regularCompare = editor.getByRole('button', { name: '核对正文修改' });
    await regularCompare.click();
    const loserConfirm = editor.getByRole('button', { name: '确认修改', exact: true });
    await loserConfirm.waitFor();
    const winner = await reply('read', { target: address(a) });
    const winnerPreview = await reply('preview', { target: binding(winner), change: { kind: 'text', text: winningText } });
    assert.equal((await confirm(winner, winnerPreview, 'window-a-wins')).ok, true);
    await loserConfirm.click();
    await editor.getByRole('status').filter({ hasText: '草稿已被其他窗口修改' }).waitFor();
    assert.equal(await textbox.inputValue(), localText);
    await editor.getByRole('button', { name: '刷新草稿' }).click();
    const conflict = editor.getByRole('region', { name: '草稿版本冲突' });
    await conflict.waitFor();
    assert.equal(await textbox.inputValue(), localText);
    assert.equal(await regularCompare.isEnabled(), false);
    assert.match(await conflict.innerText(), new RegExp(winningText));
    await conflict.getByRole('button', { name: '以当前修订核对保留的手稿' }).click();
    const comparison = editor.getByRole('region', { name: '确认差异' });
    assert.match(await comparison.innerText(), new RegExp(winningText));
    assert.match(await comparison.innerText(), new RegExp(localText));
    await comparison.getByRole('button', { name: '取消修改' }).click();
    await second.reload();
    await second.getByRole('button', { name: '创作草稿', exact: true }).first().click();
    await conflict.waitFor();
    assert.equal(await textbox.inputValue(), localText);
    assert.equal((await reply('read', { target: address(a) })).text, winningText);
    revisedChecks = { ...revisedChecks, staleWindowTextRetainedAfterRefreshAndReload: true,
      currentAndLocalTextComparedBeforeConsent: true };
    if (rollback) {
      const compareRetained = conflict.getByRole('button', { name: '以当前修订核对保留的手稿' });
      await compareRetained.click();
      await loserConfirm.waitFor();
      await armAbort();
      try {
        await loserConfirm.click();
        await editor.getByRole('status').filter({ hasText: '后台已确认事务回滚' }).waitFor();
      } finally {
        await restoreAbort();
      }
      assert.equal(await textbox.inputValue(), localText);
      assert.equal(await editor.getByRole('button', { name: '核对原操作', exact: true }).count(), 0);
      assert.equal(await loserConfirm.count(), 0);
      assert.equal((await reply('read', { target: address(a) })).text, winningText);
      await compareRetained.click();
      await loserConfirm.click();
      await editor.getByRole('status').filter({ hasText: /已核对原操作 / }).waitFor();
      const afterReconfirm = await reply('read', { target: address(a) });
      assert.equal(afterReconfirm.text, localText);
      const lostReplyText = '已保存但本窗未收到响应';
      await textbox.fill(lostReplyText);
      await regularCompare.click();
      await loserConfirm.waitFor();
      await second.evaluate(() => {
        const runtime = chrome.runtime;
        const original = runtime.sendMessage.bind(runtime);
        globalThis.p06SyntheticLink = { events: [], original, dropped: false };
        runtime.sendMessage = async (...args) => {
          const [message] = args;
          const log = globalThis.p06SyntheticLink;
          const result = await original(...args);
          if (message?.op === 'draft.save' && message.target) {
            log.events.push({ action: 'confirm', id: message.operationId });
            if (result?.ok && !log.dropped) {
              log.dropped = true;
              throw Error('合成链路响应丢失');
            }
          } else if (message?.op === 'draft.target' && message.request?.op === 'check') {
            log.events.push({ action: 'check', id: message.request.operationId });
          }
          return result;
        };
      });
      try {
        await loserConfirm.click();
        await editor.getByRole('status').filter({ hasText: '合成链路响应丢失' }).waitFor();
        assert.equal(await textbox.inputValue(), lostReplyText);
        assert.equal(await loserConfirm.isEnabled(), false);
        const stored = await reply('read', { target: address(a) });
        assert.equal(stored.text, lostReplyText);
        assert.equal(stored.draftRevision, afterReconfirm.draftRevision + 1);
        if (reopened) {
          const pendingId = await second.evaluate(() => JSON.parse(sessionStorage.getItem('p06.s1.pending')).operationId);
          await second.keyboard.press('Escape');
          await editor.waitFor({ state: 'hidden' });
          await second.getByRole('button', { name: '创作草稿', exact: true }).first().click();
          await editor.getByRole('button', { name: '核对原操作', exact: true }).waitFor();
          assert.equal(await second.evaluate(() => JSON.parse(sessionStorage.getItem('p06.s1.pending')).operationId), pendingId);
        }
        await editor.getByRole('button', { name: '核对原操作', exact: true }).click();
        await editor.getByRole('status').filter({ hasText: /已核对原操作 / }).waitFor();
        const stillStored = await reply('read', { target: address(a) });
        assert.equal(stillStored.draftRevision, stored.draftRevision);
      } finally {
        const events = await second.evaluate(() => {
          const { events, original } = globalThis.p06SyntheticLink;
          chrome.runtime.sendMessage = original;
          delete globalThis.p06SyntheticLink;
          return events;
        });
        assert.deepEqual(events.map(event => event.action), ['confirm', 'check']);
        assert.equal(events[0].id, events[1].id);
      }
      revisedChecks = { ...revisedChecks, knownRollbackRetainsBuffer: true,
        knownRollbackRequiresNewPreviewAndConfirmation: true,
        lostReplyReadsOriginalWithoutResubmit: true,
        ...(reopened ? { unknownReplyPreservedAcrossReopen: true } : {}) };
    }
  }
  if (selection) {
    async function previewDuringRead(marker, reread) {
      const start = await reply('read', { target: address(a) });
      await worker.evaluate(marker => {
        const original = crypto.subtle.digest.bind(crypto.subtle);
        const pause = { original, entered: false };
        globalThis.p06SelectionPause = pause;
        crypto.subtle.digest = async (algorithm, bytes) => {
          if (new TextDecoder().decode(bytes).includes(marker)) {
            pause.entered = true;
            await new Promise(resolve => { pause.release = resolve; });
          }
          return original(algorithm, bytes);
        };
      }, marker);
      const inFlight = request('preview', { target: binding(start), change: { kind: 'text', text: marker } });
      try {
        await worker.evaluate(async () => {
          const deadline = Date.now() + 5000;
          while (!globalThis.p06SelectionPause.entered) {
            if (Date.now() > deadline) throw Error('Did not reach the real preview digest');
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        });
        await reread();
      } finally {
        await worker.evaluate(() => {
          const { original, release } = globalThis.p06SelectionPause;
          crypto.subtle.digest = original;
          release?.();
          delete globalThis.p06SelectionPause;
        });
      }
      return { start, response: await inFlight };
    }
    const stale = await previewDuringRead('合成在途切换', async () => {
      await reply('read', { target: address(b) });
      await reply('read', { target: address(a) });
    });
    const expiredInFlight = rejection(stale.response, 'SCOPE_MISMATCH');
    const alreadyMade = await reply('preview', { target: binding(stale.start), change: { kind: 'text', text: '已显示的旧预览' } });
    await reply('read', { target: address(b) });
    await reply('read', { target: address(a) });
    const expiredConfirmation = rejection(await confirm(stale.start, alreadyMade, 'old-selection-write'), 'STALE_PREVIEW');
    assert.deepEqual(await reply('check', { target: address(a), operationId: 'old-selection-write' }), { state: 'unknown' });
    assert.equal((await reply('read', { target: address(a) })).text, stale.start.text);
    const retained = await previewDuringRead('合成重复读取同目标', async () => {
      await reply('read', { target: address(a) });
      await reply('read', { target: address(a) });
    });
    assert.equal(retained.response.ok, true, retained.response.error);
    const valid = await confirm(retained.start, retained.response.data, 'same-selection-write');
    assert.equal(valid.ok, true, valid.error);
    assert.equal(valid.data.draftRevision, retained.start.draftRevision + 1);
    assert.equal((await reply('read', { target: address(a) })).text, '合成重复读取同目标');
    revisedChecks = { ...revisedChecks, expiredInFlight, expiredConfirmation,
      sameTargetRepeatReadAllowsOriginalConfirmation: true };
  }
  const originalAfter = await ok('state');
  assert.deepEqual(originalAfter.draft, recordsBefore.draft);
  assert.deepEqual(originalAfter.jobs.filter(job => job.id !== lateJobId), recordsBefore.jobs);
  const ingressChecks = ingress ? await (await import('./s1-ingress-probe.mjs')).probeIngress({
    ok, reply, page, second, worker, a, b, address, binding, reopened,
  }) : undefined;
  return { sameSourceSeparateDrafts: true, oldWindow, collision, unknownOperation: unknown.state,
    successor, lateInA, lateInB, lateResultFixtureOnly: true,
    stableShotIds: owner.shots, staleShot, unknownShot, switchedShot, undoEffectiveText, mismatchedParent,
    abortedAfterReceiptPut: true, draftAndReceiptRolledBack: true,
    legacyDraftAndQueueUnchanged: true, ...(revisedChecks ? { revisedChecks } : {}),
    ...(ingressChecks ? { ingressChecks } : {}) };
}
