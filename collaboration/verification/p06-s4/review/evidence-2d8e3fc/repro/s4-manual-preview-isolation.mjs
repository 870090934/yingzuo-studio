import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, page, read, openWorkbench } = runtime;
  page.setDefaultTimeout(10000);
  const { create, byIntent, draftRegion } = await makeFixtures(runtime);
  const current = await create('S4 普通正文确认');
  const unrelated = await create('S4 另稿操作');
  const peer = await openWorkbench();
  try {
    const region = await draftRegion(current);
    const confirmation = region.getByRole('region', { name: '确认差异' });
    const manual = '普通编辑预览仍有效 M14';
    await region.getByLabel('草稿正文', { exact: true }).fill(manual);
    await region.getByRole('button', { name: '核对正文修改', exact: true }).click();
    await confirmation.getByText('拟改为 ' + manual, { exact: true }).waitFor();
    await page.evaluate(() => {
      window.s4UnrelatedChanged = false;
      chrome.runtime.onMessage.addListener(message => {
        if (message.event === 'draft-target-changed') window.s4UnrelatedChanged = true;
      });
    });
    await read(unrelated, peer);
    await byIntent(unrelated, { action: 'insert', text: '其他稿的实际更新 M25' }, peer);
    await page.waitForFunction(() => window.s4UnrelatedChanged === true);
    const original = await read(current);
    assert.equal(original.draftRevision, 0);
    const evidence = report.cases['S1-ED06-unrelated-change-preserves-manual-confirmation'] = {
      passed: false, originalRevisionPreserved: true,
      manualConfirmationVisible: await confirmation.isVisible(),
    };
    assert.equal(evidence.manualConfirmationVisible, true);
    await confirmation.getByRole('button', { name: '确认修改', exact: true }).click();
    await region.getByText(/修订 1$/).first().waitFor();
    assert.equal((await read(current)).text, manual);
    assert.equal((await read(unrelated, peer)).text, '其他稿的实际更新 M25');
    evidence.passed = true;
    evidence.bothDraftsIntact = true;
  } finally { await peer.close(); }
}
