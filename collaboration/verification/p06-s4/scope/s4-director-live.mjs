import { randomUUID } from 'node:crypto';
import { prepareTargets } from './s4-target-fixtures.mjs';
import { verifyReadBoundary } from './s4-tool-boundary.mjs';

export async function verify(runtime) {
  const { assert, report, page, rpc, okay, read, binding, records, openWorkbench } = runtime;
  const fixtures = await prepareTargets(runtime);
  const { create, parent, draftRegion, byIntent } = fixtures;
  const captures = () => records(['meta', 'assets', 'jobs', 'creations', 'templates'].map(table => ({ table })));
  const tool = (sessionId, request, tab = page) => okay('agent.p06', { sessionId, request }, tab);
  const human = (sessionId, request, tab = page) => okay('draft.advisory', { sessionId, request }, tab);
  const cases = [];
  async function run(name, test) {
    try {
      report.cases[name] = { passed: true, ...await test() };
    } catch (error) {
      if (!page.isClosed()) await page.evaluate(() => { if (window.s4Probe) window.s4Probe.loseNextSave = false; });
      cases.push(name);
      report.cases[name] = { passed: false, error: error.message, at: error.stack?.split('\n').filter(line => /at .*s4-/.test(line)).slice(0, 4) };
    }
  }

  await run('ED-06-09-grant-paragraph-scope-and-revocation', async () => {
    const { sessionId } = await okay('agent.open');
    const invoke = (id, request) => tool(id, request);
    const approve = async view => {
      const exact = await read(view);
      const guidance = await human(sessionId, {
        op: 'grant', target: binding(exact), paragraphIds: exact.editor.paragraphs.map(row => row.paragraphId),
        readText: true, suggest: true,
      });
      assert.equal(guidance.tools.length, 4);
      return sessionId;
    };
    const result = await verifyReadBoundary(runtime, fixtures, {
      invokeUnapproved: request => invoke(sessionId, request), invoke, approve, revoke: id => human(id, { op: 'revoke' }),
    });
    const hiddenText = '同稿未授权段 I52';
    const baseline = (await byIntent(fixtures.first, { action: 'insert', text: hiddenText })).current;
    const [paragraph, hidden] = baseline.editor.paragraphs;
    await human(sessionId, { op: 'grant', target: binding(baseline), paragraphIds: [paragraph.paragraphId],
      readText: true, suggest: true });
    const granted = await tool(sessionId, { ...binding(baseline), op: 'p06.readDraft', view: 'outline' });
    assert.deepEqual(granted.projection.paragraphs.map(row => row.paragraphId), [paragraph.paragraphId]);
    const deniedHidden = await tool(sessionId, { ...binding(baseline), op: 'p06.readDraft', view: 'paragraph',
      paragraphId: hidden.paragraphId });
    assert.deepEqual(deniedHidden, { op: 'p06.readDraft', status: 'unavailable', reason: 'UNAVAILABLE' });
    const ownerPlan = { kind: 'ownerValue', target: { owner: 'lighting', instanceId: 'fixture-light', fieldKey: 'CR' },
      source: { kind: 'professional', owner: 'lighting', objectId: 'fixture-block', version: 1, contributionKey: 'CR' },
      value: 'CR03' };
    const ownerPreview = await tool(sessionId, { ...binding(baseline), op: 'p06.preview',
      expectedRevision: baseline.draftRevision, changes: [ownerPlan] });
    assert.equal(ownerPreview.capability, 'previewOnly');
    assert.equal(ownerPreview.deltas[0].selectable, false);
    assert.equal(ownerPreview.deltas[0].reason, 'UNMAPPED');
    const outlineOnly = await human(sessionId, { op: 'grant', target: binding(baseline),
      paragraphIds: [paragraph.paragraphId], readText: false, suggest: false });
    assert.deepEqual(outlineOnly.tools.map(row => row.op), ['p06.readDraft']);
    const before = await captures();
    const notText = await tool(sessionId, { ...binding(baseline), op: 'p06.readDraft', view: 'paragraph', paragraphId: paragraph.paragraphId });
    assert.deepEqual(notText, { op: 'p06.readDraft', status: 'unavailable', reason: 'UNAVAILABLE' });
    const notHistory = await tool(sessionId, { ...binding(baseline), op: 'p06.readDraft', view: 'executionEvidence' });
    assert.deepEqual(notHistory, notText);
    assert.deepEqual(await captures(), before);
    await human(sessionId, { op: 'revoke' });
    await okay('agent.close', { sessionId });
    return { ...result, selectedParagraphOnly: true, ownerValuePreviewOnly: true, outlineOnlyDeniesTextAndHistory: true };
  });

  await run('ED-14-19-20-dual-entry-confirm-undo-original-receipt', async () => {
    const empty = await create('S4 导演双入口空稿');
    page.setDefaultTimeout(10000);
    const region = await draftRegion(empty);
    const draftChooser = region.getByLabel('打开草稿');
    assert.equal(await draftChooser.inputValue(), empty.draftId);
    const dialog = page.getByRole('dialog').filter({ has: region });
    await dialog.press('Escape');
    await region.waitFor({ state: 'hidden' });
    const expand = page.getByRole('button', { name: '展开创作助手', exact: true });
    const openedDirector = (await expand.count()) > 0;
    if (openedDirector) await expand.click();
    const director = page.getByRole('complementary', { name: '创作助手' });
    if (!openedDirector && await director.getByRole('button', { name: '连接本地助手', exact: true }).isVisible()) {
      await director.getByRole('button', { name: '连接本地助手', exact: true }).click();
    }
    await director.getByRole('button', { name: '与导演讨论创作草稿', exact: true }).waitFor({ timeout: 10000 });

    await page.evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      window.s4Probe = { trace: [], loseNextSave: false };
      chrome.runtime.sendMessage = async (...args) => {
        const response = await send(...args);
        const message = args[0];
        if (['draft.advisory', 'agent.p06', 'agent.read', 'agent.discuss', 'draft.save', 'draft.target'].includes(message.op)) {
          window.s4Probe.trace.push({ message, response });
        }
        if (window.s4Probe.loseNextSave && message.op === 'draft.save' && message.target && response.ok) {
          window.s4Probe.loseNextSave = false;
          throw Error('合成丢回包');
        }
        return response;
      };
    });
    const trace = () => page.evaluate(() => window.s4Probe.trace);
    const button = (inRegion, name) => inRegion.getByRole('button', { name, exact: true });
    const advice = region.getByRole('region', { name: '导演草稿协作' });
    const confirmation = region.getByRole('region', { name: '确认差异' });
    const idea = 'S4 隔离通过原导演提议 J28';
    async function prepare(entry, label) {
      await button(director, entry).click();
      await advice.getByText(new RegExp('^导演' + label + '$')).waitFor();
      assert.equal(await draftChooser.inputValue(), empty.draftId);
      await advice.getByLabel('允许读取所选段正文').check();
      await advice.getByLabel('允许建议和差异预览').check();
      await button(advice, '授权当前稿与范围').click();
      await button(advice, '读取已授权段落').waitFor();
      await advice.getByLabel('本地建议正文').fill(idea);
      await button(advice, '预览本稿建议差异').click();
      await button(advice, '选择此项并核对采用').click();
      await confirmation.getByText('拟改为 ' + idea, { exact: true }).waitFor();
      const logs = await trace();
      const preview = logs.findLast(row => row.message.request?.op === 'p06.preview' || row.message.request?.tool === 'p06.preview');
      assert.equal(preview.response.ok, true);
      assert.equal((preview.response.data.data ?? preview.response.data).capability, 'trustedConfirm');
      return preview;
    }

    const peer = await openWorkbench();
    const peerDraft = await read(empty, peer);
    const before = await captures();
    const first = await prepare('与导演讨论创作草稿', '对话');
    await button(confirmation, '取消修改').click();
    await confirmation.waitFor({ state: 'hidden' });
    assert.deepEqual(await captures(), before);
    await dialog.press('Escape');
    await region.waitFor({ state: 'hidden' });


    const otherWindow = await tool(first.message.sessionId, {
      op: 'p06.readDraft', ...binding(peerDraft), view: 'outline',
    }, peer);
    assert.deepEqual(otherWindow, { op: 'p06.readDraft', status: 'unavailable', reason: 'UNAVAILABLE' });

    const second = await prepare('查看创作草稿建议', '建议');
    assert.deepEqual(second.message, first.message);
    assert.deepEqual(second.response, first.response);
    assert.deepEqual(await captures(), before);

    await page.evaluate(() => { window.s4Probe.loseNextSave = true; });
    await button(confirmation, '确认修改').click();
    await button(region, '核对原操作').waitFor();
    const sent = (await trace()).findLast(row => row.message.op === 'draft.save');
    assert.ok(sent?.response.ok);
    assert.equal(sent.response.data.operationId, sent.message.operationId);
    await button(region, '核对原操作').click();
    await region.getByText(new RegExp('已核对原操作 ' + sent.message.operationId)).waitFor();
    const recovered = await read(empty);
    assert.equal(recovered.text, idea);
    assert.equal(recovered.draftRevision, 1);
    const afterRecovery = await trace();
    assert.equal(afterRecovery.filter(row => row.message.op === 'draft.save').length, 1);
    const lookup = afterRecovery.find(row => row.message.request?.op === 'check' && row.message.request.operationId === sent.message.operationId);
    assert.ok(lookup?.response.ok);
    assert.equal(lookup.response.data.receipt.operationId, sent.message.operationId);

    const sameOp = await tool(second.message.sessionId, {
      op: 'p06.checkOperation', ...binding(recovered), operationId: sent.message.operationId,
    });
    assert.equal(sameOp.status, 'recorded');
    assert.equal(sameOp.outcome, 'applied');
    const guessed = await tool(second.message.sessionId, {
      op: 'p06.checkOperation', ...binding(recovered), operationId: randomUUID(),
    });
    assert.deepEqual(guessed, { op: 'p06.checkOperation', status: 'unavailable', reason: 'UNKNOWN' });

    await button(advice, '核对撤销本次导演采用').click();
    await confirmation.waitFor();
    await button(confirmation, '确认修改').click();
    await region.getByText(/修订 2$/).first().waitFor();
    const undone = await read(empty);
    assert.equal(undone.text, '');
    const undoWrite = (await trace()).findLast(row => row.message.op === 'draft.save');
    assert.equal(undoWrite.response.data.kind, 'undo');
    assert.equal(undoWrite.response.data.originalOperationId, sent.message.operationId);
    const originalUndo = await tool(second.message.sessionId, {
      op: 'p06.checkOperation', ...binding(undone), operationId: undoWrite.message.operationId,
    });
    assert.equal(originalUndo.outcome, 'undone');
    await peer.close();
    await dialog.press('Escape');
    await region.waitFor({ state: 'hidden' });
    return { equalRequestAndDifferenceAcrossEntries: true, canceledZeroWrites: true, onlyOneAdoptionSend: true,
      originalReceiptRecovered: true, sameSessionReceiptRead: true, guessedOperationUnknown: true,
      wrongWindowDenied: true, exactUndoThroughUI: true, adoptedRevision: recovered.draftRevision, undoneRevision: undone.draftRevision };
  });

  await run('ED-06-14-19-late-cancel-and-replaced-grant', async () => {
    const empty = await create('S4 撤权迟到空稿');
    const view = await read(empty);
    const { sessionId } = await okay('agent.open');
    const bound = binding(view);
    const grant = () => human(sessionId, {
      op: 'grant', target: bound, paragraphIds: [], readText: true, suggest: true,
    });
    const changes = [{ kind: 'freeText', source: { kind: 'manual' }, text: 'S4 撤权不能写入 X93' }];
    const input = { ...bound, changes };
    const prepared = async () => {
      assert.equal((await tool(sessionId, { ...input, op: 'p06.propose' })).status, 'advisory');
      return human(sessionId, { op: 'prepare', target: bound, changes, changeId: 'change-1' });
    };
    const submit = preview => rpc('draft.save', { target: bound, operationId: randomUUID(),
      previewId: preview.previewId, previewDigest: preview.previewDigest });
    await grant();
    const canceled = await prepared();
    const beforeCancel = await captures();
    await okay('draft.target', { request: { op: 'cancelPreview', previewId: canceled.previewId } });
    assert.deepEqual(await submit(canceled), { ok: false, error: 'STALE_PREVIEW' });
    assert.deepEqual(await captures(), beforeCancel);
    const ticket = await prepared();
    const before = await captures();
    const malformed = await rpc('agent.p06', { sessionId, request: {
      ...input, op: 'p06.preview', expectedRevision: bound.draftRevision, confirmed: true,
    } });
    assert.deepEqual(malformed, { ok: false, error: 'INVALID_REQUEST' });
    await human(sessionId, { op: 'revoke' });
    assert.equal((await submit(ticket)).ok, false);
    assert.deepEqual(await captures(), before);
    await grant();
    const another = await prepared();
    const foreign = await read(fixtures.second);
    assert.notEqual(foreign.draftId, view.draftId);
    await read(empty);
    assert.equal((await submit(another)).ok, false);
    assert.deepEqual(await captures(), before);
    assert.equal((await read(empty)).text, '');
    const protect = await read(fixtures.first);
    const row = protect.editor.paragraphs[0];
    const locked = (await byIntent(protect, { action: 'lock', paragraphId: row.paragraphId,
      expectedRevision: row.paragraphRevision, value: true })).current;
    const protectedRow = locked.editor.paragraphs[0];
    await human(sessionId, { op: 'grant', target: binding(locked), paragraphIds: [protectedRow.paragraphId],
      readText: true, suggest: true });
    const beforeLocked = await captures();
    const protectedDiff = await tool(sessionId, { op: 'p06.preview', ...binding(locked),
      expectedRevision: locked.draftRevision, changes: [{ kind: 'paragraphText', paragraphId: protectedRow.paragraphId,
        expectedParagraphRevision: protectedRow.paragraphRevision, source: protectedRow.source, text: '不能覆盖锁定正文' }] });
    assert.equal(protectedDiff.capability, 'previewOnly');
    assert.equal(protectedDiff.deltas[0].reason, 'LOCKED');
    assert.equal(protectedDiff.deltas[0].selectable, false);
    assert.deepEqual(await captures(), beforeLocked);
    return { canceledPreparedWriteRejected: true, revokedPreparedWriteRejected: true, laterTargetSwitchRejected: true, malformedToolRejected: true,
      realLockedParagraphProtected: true, zeroWritesOnRejections: true };
  });

  const state = await okay('state');
  assert.deepEqual(state.jobs, []);
  assert.deepEqual(state.creations, [parent]);
  assert.deepEqual(cases, []);
}
