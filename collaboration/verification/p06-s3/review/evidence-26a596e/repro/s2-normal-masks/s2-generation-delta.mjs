import { randomUUID } from 'node:crypto';

const ledgerKey = { table: 'meta', key: 'portraitLook:workbench:v2' };
const actOn = (action, paragraph, fields = {}) => ({
  action, paragraphId: paragraph.paragraphId, expectedRevision: paragraph.paragraphRevision, ...fields,
});
const light = text => ({ id: 'lighting', name: '隔离光位', text });
const camera = text => ({ id: 'camera_variation', name: '隔离镜头', text });

export async function verifyGenerationDelta(runtime, fixture, record) {
  const { assert, page, openWorkbench, rpc, okay, command, read, target, binding, records } = runtime;
  const { create, byIntent, intent, rawPreview, previewChange, submit, modelRecord, draftRegion } = fixture;
  const owner = (view, key) => view.editor.paragraphs.find(paragraph => paragraph.source.contributionKey === key);
  const host = async () => (await records([ledgerKey]))[0].value;
  const output = view => rpc('draft.target', { request: { op: 'output', target: binding(view) } });
  const setOwnerBlocks = async parameters => {
    const { draft } = await okay('state');
    const written = await okay('draft.save', { ...draft, inputs: { ...draft.inputs, identity:false, parameters }, expectedDraft: draft });
    assert.equal(written.saved, true);
  };
  const scopeRegion = tab => tab.getByRole('region', { name: '草稿与作用域' });
  const sections = region => region.getByRole('region', { name: '段落与参与' });
  async function expand(section) {
    const show = section.getByRole('button', { name: '查看段落', exact: true });
    if (await show.isVisible()) await show.click();
    await section.getByRole('button', { name: '收起段落', exact: true }).waitFor();
  }
  const rejects = (response, expected) => {
    assert.equal(response.ok, false, 'operation should be refused');
    assert.match(response.error, expected);
    return response.error;
  };

  await record('ED-05-same-value-readoption-rechecks-generation', async () => {
    const text = '已采用的光位正文';
    await setOwnerBlocks([light(text), camera('其它镜头')]);
    const a = await create('ED05 同值恢复');
    const adopted = (await byIntent(a, { action: 'sync' })).current;
    const captured = owner(adopted, 'lighting');
    assert.ok(Number.isInteger(captured.source.generation));
    const excluded = (await byIntent(a, actOn('participate', captured, { value: false }))).current;
    const removed = await byIntent(a, actOn('remove', owner(excluded, 'lighting')));
    const restore = intent(actOn('restore', owner(removed.current, 'lighting')));
    const undo = { kind: 'undo', originalOperationId: removed.result.operationId };
    const previews = [await previewChange(removed.current, restore), await previewChange(removed.current, undo)];
    const originalLedger = await host();
    const before = await modelRecord(a);

    await setOwnerBlocks([camera('其它镜头')]);
    const withdrawn = await host();
    assert.ok(!withdrawn.draft.inputs.parameters?.some(block => block.id === 'lighting'));
    await setOwnerBlocks([light(text), camera('其它镜头')]);
    const readopted = await host();
    assert.deepEqual(readopted.draft.inputs.parameters, originalLedger.draft.inputs.parameters);
    assert.equal(readopted.creationKey, originalLedger.creationKey);
    assert.ok(readopted.paragraphSourceWrites.lighting > originalLedger.paragraphSourceWrites.lighting);
    assert.equal(readopted.paragraphSourceWrites.camera_variation, originalLedger.paragraphSourceWrites.camera_variation);
    const refused = [];
    for (const preview of previews) {
      const operationId = randomUUID();
      refused.push(rejects(await submit(removed.current, preview, page, operationId), /^(SOURCE_STALE|STALE_PREVIEW)$/));
      const receipt = await command('check', { operationId, target: target(a) });
      assert.deepEqual(receipt, { state: 'unknown' });
    }
    const staleUndo = rejects(await rawPreview(removed.current, undo), /^SOURCE_STALE$/);
    assert.deepEqual(await modelRecord(a), before);

    const region = await draftRegion(a);
    const section = sections(region);
    await expand(section);
    const panel = region.getByRole('region', { name: '确认差异' });
    await section.getByRole('button', { name: '核对恢复段落', exact: true }).click();
    await panel.locator('p').filter({ hasText: /重新采用当前来源 · lighting · 来源代次/ }).waitFor();
    await panel.getByRole('button', { name: '取消修改', exact: true }).click();
    await panel.waitFor({ state: 'hidden' });
    assert.deepEqual(await modelRecord(a), before);
    await section.getByRole('button', { name: '核对恢复段落', exact: true }).click();
    await panel.getByRole('button', { name: '确认修改', exact: true }).click();
    await region.getByRole('status').filter({ hasText: '已核对原操作' }).waitFor();
    const live = owner(await read(a), 'lighting');
    assert.equal(live.paragraphId, captured.paragraphId);
    assert.equal(live.source.version, captured.source.version);
    assert.equal(live.source.generation, readopted.paragraphSourceWrites.lighting);
    assert.equal(live.participates, false);
    assert.equal(live.state, 'active');
    await page.keyboard.press('Escape');
    await region.waitFor({ state: 'hidden' });
    return { original: captured.source.generation, readopted: live.source.generation, staleRestore: refused[0],
      staleUndoConfirm: refused[1], freshOldUndo: staleUndo, zeroWritesBeforeExplicitConfirmation: true,
      confirmedNewGenerationAndKeptExclusion: true };
  });

  await record('ED-04-08-unrelated-owner-generation-is-stable', async () => {
    await setOwnerBlocks([light('保留光位的独立标记'), camera('镜头第一版标记')]);
    const draft = await create('ED08 其他来源无关改动');
    const synced = (await byIntent(draft, { action: 'sync' })).current;
    const originalLight = owner(synced, 'lighting');
    const hidden = (await byIntent(draft, actOn('participate', owner(synced, 'camera_variation'), { value: false }))).current;
    const before = await host();
    const first = await output(hidden);
    assert.equal(first.ok, true, first.error);
    assert.match(first.data.compiled, /保留光位的独立标记/);
    assert.doesNotMatch(first.data.compiled, /镜头第一版标记/);

    await setOwnerBlocks([light('保留光位的独立标记'), camera('镜头第二版标记')]);
    const second = await host();
    assert.ok(second.revision > before.revision);
    assert.equal(second.paragraphSourceWrites.lighting, before.paragraphSourceWrites.lighting);
    assert.ok(second.paragraphSourceWrites.camera_variation > before.paragraphSourceWrites.camera_variation);
    assert.deepEqual(owner(await read(draft), 'lighting'), originalLight);
    const compiled = await output(hidden);
    assert.equal(compiled.ok, true, compiled.error);
    assert.equal(compiled.data.compiled, first.data.compiled);

    const dropped = (await byIntent(draft, actOn('remove', owner(hidden, 'lighting')))).current;
    const restore = intent(actOn('restore', owner(dropped, 'lighting')));
    const oldTicket = await previewChange(dropped, restore);
    await setOwnerBlocks([light('保留光位的独立标记'), camera('镜头第三版标记')]);
    const third = await host();
    assert.equal(third.paragraphSourceWrites.lighting, before.paragraphSourceWrites.lighting);
    const oldId = randomUUID();
    const wholeLedgerRecheck = rejects(await submit(dropped, oldTicket, page, oldId), /^STALE_PREVIEW$/);
    assert.deepEqual(await command('check', { operationId: oldId, target: target(draft) }), { state: 'unknown' });
    const restored = (await byIntent(draft, actOn('restore', owner(dropped, 'lighting')))).current;
    assert.deepEqual(owner(restored, 'lighting').source, originalLight.source);
    return { unchangedLightGeneration: second.paragraphSourceWrites.lighting,
      changedCameraGeneration: second.paragraphSourceWrites.camera_variation,
      exactSameOutputForUnaffectedSource: true, wholeLedgerRecheck, freshRestoreKeptOwnerGeneration: true };
  });

  await record('ED-08-old-and-delayed-output-disappear', async () => {
    const draft = await create('ED08 只读输出时序');
    await byIntent(draft, { action: 'insert', text: '保留输出的段落' });
    const both = (await byIntent(draft, { action: 'insert', text: '稍后排除的界面旧正文' })).current;
    const [keep, exclude] = both.editor.paragraphs;
    const region = await draftRegion(draft);
    const section = sections(scopeRegion(page));
    const show = section.getByRole('button', { name: '查看本地有效正文', exact: true });
    const displayed = section.locator('pre[aria-label="本地有效正文"]');
    await expand(section);
    await show.click();
    await section.locator('pre[aria-label="本地有效正文"]').filter({ hasText: '稍后排除的界面旧正文' }).waitFor();

    const anotherTab = await openWorkbench();
    try {
      const removed = (await byIntent(draft, actOn('participate', exclude, { value: false }), anotherTab)).current;
      await page.waitForFunction(() => document.querySelector('pre[aria-label="本地有效正文"]')?.textContent === '');
      assert.equal(await displayed.textContent(), '');
      await region.getByRole('button', { name: '刷新草稿', exact: true }).click();
      await region.locator('p').filter({ hasText: new RegExp('ED08 只读输出时序 · 单张 · 修订 ' + removed.draftRevision) }).waitFor();
      await expand(section);
      await show.click();
      await displayed.filter({ hasText: '保留输出的段落' }).waitFor();
      assert.doesNotMatch(await displayed.textContent(), /稍后排除的界面旧正文/);

      await page.evaluate(() => {
        const runtime = chrome.runtime;
        const original = runtime.sendMessage.bind(runtime);
        const probe = { original, received: false, changed: false };
        probe.listener = message => {
          if (message?.event === 'draft-target-changed') probe.changed = true;
        };
        runtime.onMessage.addListener(probe.listener);
        globalThis.p06S2OutputProbe = probe;
        runtime.sendMessage = async (...args) => {
          const result = await original(...args);
          if (args[0]?.op === 'draft.target' && args[0].request.op === 'output') {
            probe.received = true;
            probe.prior = result;
            await new Promise(resolve => { probe.release = resolve; });
          }
          return result;
        };
      });
      try {
        await show.click();
        await page.waitForFunction(() => globalThis.p06S2OutputProbe.received);
        const raw = await page.evaluate(() => globalThis.p06S2OutputProbe.prior);
        assert.equal(raw.ok, true, raw.error);
        assert.match(raw.data.compiled, /保留输出的段落/);
        const current = removed.editor.paragraphs.find(paragraph => paragraph.paragraphId === keep.paragraphId);
        const newRevision = (await byIntent(draft, actOn('edit', current, { text: '另窗写下的新正文' }), anotherTab)).current;
        await page.waitForFunction(() => globalThis.p06S2OutputProbe.changed);
        await page.evaluate(() => globalThis.p06S2OutputProbe.release());
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await displayed.textContent(), '', 'late cached result must not repopulate the preview');

        await page.evaluate(() => {
          const probe = globalThis.p06S2OutputProbe;
          chrome.runtime.sendMessage = probe.original;
        });
        await region.getByRole('button', { name: '刷新草稿', exact: true }).click();
        await region.locator('p').filter({ hasText: new RegExp('ED08 只读输出时序 · 单张 · 修订 ' + newRevision.draftRevision) }).waitFor();
        await expand(section);
        await show.click();
        await displayed.filter({ hasText: '另窗写下的新正文' }).waitFor();
        assert.doesNotMatch(await displayed.textContent(), /保留输出的段落|稍后排除的界面旧正文/);
      } finally {
        await page.evaluate(() => {
          const probe = globalThis.p06S2OutputProbe;
          probe.release?.();
          chrome.runtime.onMessage.removeListener(probe.listener);
          chrome.runtime.sendMessage = probe.original;
          delete globalThis.p06S2OutputProbe;
        });
      }
    } finally {
      await anotherTab.close();
      await page.keyboard.press('Escape');
      await region.waitFor({ state: 'hidden' });
    }
    return { oldVisibleResultCleared: true, delayedResultIgnored: true, refreshedResultUsesNewRevision: true };
  });
}
