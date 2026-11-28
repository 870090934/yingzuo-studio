import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, read, binding, page, openWorkbench } = runtime;
  page.setDefaultTimeout(10000);
  const { create, byIntent, draftRegion } = await makeFixtures(runtime);
  const target = await create('S4 双窗迟到读取');
  const initialText = 'S4 已授权但迟到的旧正文 D55';
  await byIntent(target, { action: 'insert', text: initialText });
  const region = await draftRegion(target);
  const panel = region.getByRole('region', { name: '导演草稿协作' });
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  await button(panel, '与导演讨论本稿').click();
  await panel.getByLabel('第 1 段').check();
  await panel.getByLabel('允许读取所选段正文').check();
  await button(panel, '授权当前稿与范围').click();
  await button(panel, '读取已授权段落').click();
  const initial = await read(target);
  const row = initial.editor.paragraphs[0];
  await panel.getByLabel('建议目标').selectOption(row.paragraphId);

  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.s4Late = { took: false, permitted: false, released: false, changed: false };
    chrome.runtime.onMessage.addListener(message => {
      if (message.event === 'draft-target-changed') window.s4Late.changed = true;
    });
    chrome.runtime.sendMessage = async (...args) => {
      const result = await send(...args);
      if (['agent.p06', 'agent.read'].includes(args[0]?.op) && args[0]?.request?.view === 'paragraph') {
        window.s4Late.sessionId = args[0].sessionId;
        window.s4Late.took = true;
        window.s4Late.permitted = result.ok && (result.data?.data ?? result.data)?.status === 'ready';
        await new Promise(resolve => { window.s4Late.release = resolve; });
        window.s4Late.released = true;
      }
      return result;
    };
  });
  await button(panel, '读取这段正文').click();
  await page.waitForFunction(() => window.s4Late.took);
  assert.equal(await page.evaluate(() => window.s4Late.permitted), true);
  const peer = await openWorkbench();
  try {
    const view = await read(target, peer);
    const otherText = 'S4 另一窗口已写入 D68';
    await byIntent(view, {
      action: 'edit', text: otherText, paragraphId: row.paragraphId, expectedRevision: row.paragraphRevision,
    }, peer);
    await page.waitForFunction(() => window.s4Late.changed);
    await page.evaluate(() => window.s4Late.release());
    await page.waitForFunction(() => window.s4Late.released);
    const section = panel.locator('fieldset');
    await section.locator('button:enabled').first().waitFor();
    const visibleAfterRelease = await panel.getByText(initialText, { exact: true }).count();
    const updated = await read(target, peer);
    const evidence = report.cases['ED-06-20-held-previous-text-dropped-after-peer-change'] = {
      passed: false, actualOldReadWasAllowed: true, peerRevision: updated.draftRevision,
      oldTextVisibleAfterRelease: visibleAfterRelease > 0, peerWriteRetained: updated.text === otherText,
    };
    assert.equal(visibleAfterRelease, 0, 'Prior permitted response must not show once another window changes the draft');
    assert.equal(updated.text, otherText);
    assert.deepEqual((await okay('state')).jobs, []);
    // Use the same granted director session to request the newly committed revision.
    // Capture the service worker's result before the wrapper waits, then release it.
    const sessionId = await page.evaluate(() => {
      window.s4Late.took = false;
      return window.s4Late.sessionId;
    });
    const newRead = okay('agent.p06', { sessionId, request: {
      op: 'p06.readDraft', ...binding(updated), view: 'paragraph', paragraphId: row.paragraphId,
    } });
    await page.waitForFunction(() => window.s4Late.took);
    await page.evaluate(() => window.s4Late.release());
    const latest = await newRead;
    evidence.oldGrantLatestResult = latest.status === 'ready' ? 'RETURNED_NEW_TEXT' : latest.reason;
    assert.deepEqual(latest, { op: 'p06.readDraft', status: 'unavailable', reason: 'STALE_DRAFT' });
    evidence.passed = true;
  } finally { await peer.close(); }
}
