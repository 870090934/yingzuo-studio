import assert from 'node:assert/strict';

const ledgerKey = 'portraitLook:workbench:v2';
const action = (scope, name) => scope.getByRole('button', { name, exact: true });
const choice = (scope, name) => scope.getByRole('checkbox', { name, exact: true });
const select = (scope, name) => scope.getByRole('combobox', { name, exact: true });
const revision = (view) => ({ draftId: view.draftId, scope: view.scope, draftRevision: view.draftRevision });

export async function verify(h) {
  const { page, report, okay, command, read, records } = h;
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 37;
    canvas.height = 41;
    const painter = canvas.getContext('2d');
    painter.fillStyle = '#58719b';
    painter.fillRect(0, 0, 37, 41);
    painter.fillStyle = '#dcc6a5';
    painter.fillRect(13, 8, 12, 21);
    return canvas.toDataURL('image/png');
  });
  const source = await okay('asset.add', { dataUrl: picture, name: '统一联验合成源图', setDraft: true });
  await okay('portraitLook.open', { schema: 2 });
  const scope = { kind: 'single' };
  const draft = await command('create', {
    name: '统一联验采用目标', scope, sourceId: source.id, operationId: crypto.randomUUID(),
  });
  const neighbor = await command('create', {
    name: '同图另一稿', scope, sourceId: source.id, operationId: crypto.randomUUID(),
  });
  const original = await read(draft);
  const handText = '跨模块联验的合成原稿';
  const proposal = await command('preview', {
    target: revision(original), change: { kind: 'text', text: handText },
  });
  await okay('draft.save', {
    target: revision(proposal), previewId: proposal.previewId,
    previewDigest: proposal.previewDigest, operationId: crypto.randomUUID(),
  });
  const beforeApply = await read(draft);
  assert.equal(beforeApply.text, handText);
  const neighborBefore = await read(neighbor);
  const peer = await h.openWorkbench();
  await page.reload();
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.combinedEvents = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      const reply = await send(message, ...rest);
      if (message?.op === 'categoryReverse.request') window.combinedEvents.push({ request: message.request, reply });
      return reply;
    };
  });
  const capture = () => page.evaluate(() => window.combinedEvents);
  const seen = async (op, after, requestMatches = {}) => {
    const event = await page.waitForFunction(({ op, after, requestMatches }) =>
      window.combinedEvents.slice(after).find(event => event.request.op === op &&
        Object.entries(requestMatches).every(([key, value]) => event.request[key] === value)),
    { op, after, requestMatches }, { timeout: 10000 });
    const result = await event.jsonValue();
    await event.dispose();
    assert.equal(result.reply.ok, true, result.reply.error);
    return result;
  };
  const triggering = async (op, trigger, matches) => {
    const after = (await capture()).length;
    await trigger.click();
    return seen(op, after, matches);
  };
  const liveLedger = async () => (await records([{ table: 'meta', key: ledgerKey }]))[0]?.value;
  const sameDraft = async () => {
    assert.deepEqual(await read(draft, peer), beforeApply);
    assert.deepEqual(await read(neighbor, peer), neighborBefore);
  };
  const panel = page.getByRole('dialog', { name: '分类反推', exact: true });
  const runs = panel.locator('.category-reverse-runs');
  const track = (category, kind) => runs.locator('[data-category="' + category + '"] [data-track="' + kind + '"]');
  await action(page, '分类反推').first().click();
  await action(panel, '使用当前样片').click();
  await panel.locator('.category-reverse-source figcaption').waitFor();
  for (const title of ['白模', '妆容', '服装', '整体提示词反推']) await choice(panel, title).check();
  await panel.getByRole('radio', { name: '图文输出', exact: true }).check();
  await action(panel, '高级选项').click();
  await select(panel, '妆容输出方式').selectOption('text');
  const recipe = select(panel, '整体反推配方');
  await recipe.selectOption({ index: 1 });

  const checked = await triggering('preview', action(panel, '预检调用及费用'));
  assert.deepEqual([...checked.request.categories].sort(), ['makeup', 'wardrobe', 'white']);
  assert.equal(checked.request.overrides.makeup, 'text');
  assert.equal(checked.request.includeOverallPrompt, true);
  assert.equal(checked.request.sourceAssetId, source.id);
  assert.equal(checked.reply.data.canDispatch, true);
  await action(panel, '核对离线任务').click();
  const started = await triggering('start', action(page.getByRole('dialog', {
    name: '确认运行离线任务', exact: true,
  }), '确认运行离线任务'));
  const batch = started.reply.data;
  assert.equal(batch.sourceAssetId, source.id);
  const child = (name) => batch.children.find(row => row.categoryId === name);
  const attempt = (name, kind) => child(name).attempts.find(row => row.track === kind);
  assert.equal(attempt('wardrobe', 'text').state, 'failed');
  assert.equal(attempt('wardrobe', 'image').state, 'succeeded');
  await sameDraft();
  report.cases['A-同批显式分类覆写及整体入口'] = {
    passed: true, batchId: batch.batchId, sourceId: source.id, payload: checked.request,
  };

  async function openOutput(category, kind, outputId) {
    await triggering('output-read', action(track(category, kind), kind === 'image' ? '查看图片结果' : '查看文字结果'), { outputId });
    const result = runs.locator('[data-output-id="' + outputId + '"]');
    await result.waitFor();
    return result;
  }
  async function imageSignature(category, outputId) {
    const shown = await openOutput(category, 'image', outputId);
    return shown.locator('img').evaluate(async (img) => {
      await img.decode();
      const bytes = await (await fetch(img.src)).arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      return { digest, width: img.naturalWidth, height: img.naturalHeight };
    });
  }

  const originalImage = attempt('wardrobe', 'image');
  const imageBefore = await imageSignature('wardrobe', originalImage.outputId);
  const retry = await triggering('preview-retry-one', action(track('wardrobe', 'text'), '预检重试文字'));
  assert.equal(retry.reply.data.canDispatch, true);
  const retried = await triggering('retry-one', action(page.getByRole('dialog', {
    name: '确认仅重试文字', exact: true,
  }), '确认仅重试文字'));
  const previous = attempt('wardrobe', 'text');
  assert.deepEqual(
    [retried.request.batchId, retried.request.childId, retried.request.previousAttemptId, retried.request.callId, retried.request.track],
    [batch.batchId, child('wardrobe').childId, previous.attemptId, previous.callId, 'text'],
  );
  assert.equal(retried.request.previewDigest, retry.reply.data.previewDigest);
  const updated = retried.reply.data.children.find(row => row.childId === child('wardrobe').childId);
  assert.deepEqual(updated.attempts.filter(row => row.track === 'image'), [originalImage]);
  const newText = updated.attempts.filter(row => row.track === 'text').at(-1);
  assert.equal(newText.state, 'succeeded');
  assert.notEqual(newText.attemptId, previous.attemptId);
  assert.deepEqual(await imageSignature('wardrobe', originalImage.outputId), imageBefore);
  await sameDraft();
  report.cases['B-只重试原文字轨并保留实际图像字节'] = {
    passed: true, operationId: retried.request.operationId, originalAttempt: previous.attemptId,
    retryAttempt: newText.attemptId, image: { id: originalImage.outputId, ...imageBefore },
  };

  const disposal = panel.getByRole('region', { name: '分类结果处置', exact: true });
  const white = attempt('white', 'image');
  const makeup = attempt('makeup', 'text');
  await triggering('discover-actions', action(await openOutput('white', 'image', white.outputId), '选择处置此结果'));
  await triggering('discover-actions', action(await openOutput('makeup', 'text', makeup.outputId), '选择处置此结果'));
  const whiteControls = disposal.getByRole('group', { name: '白模 · 图片', exact: true }).last();
  const makeupControls = disposal.getByRole('group', { name: '妆容 · 文字', exact: true }).last();
  await choice(whiteControls, '资产保存').check();
  await choice(whiteControls, '参考引用').check();
  await select(whiteControls, '参考目标').selectOption('white');
  await choice(makeupControls, '资产保存').uncheck();
  await choice(makeupControls, '专业配置采用').check();
  await select(makeupControls, '专业目标').selectOption('makeup_styling');
  await makeupControls.getByRole('checkbox', { name: /唇/ }).first().check();
  const beforeDisposal = await liveLedger();
  const planned = await triggering('preview-actions', action(disposal, '预览所选处置差异'));
  assert.equal(planned.reply.data.canConfirm, true, JSON.stringify(planned.reply.data.issues));
  assert.deepEqual(await liveLedger(), beforeDisposal);
  const disposed = await triggering('confirm-actions', action(page.getByRole('dialog', {
    name: '确认所选处置', exact: true,
  }), '确认处置'));
  const receipt = disposed.reply.data;
  assert.deepEqual(receipt.rows.map(row => row.action).sort(), ['adoptParameters', 'referenceImage', 'saveAsset']);
  const current = await liveLedger();
  assert.equal(current.draft.prompt, beforeDisposal.draft.prompt);
  assert.ok(current.draft.inputs.whiteId);
  assert.equal(!!current.draft.inputs.white, false);
  assert.ok(current.draft.inputs.parameters.some(row => row.id === 'makeup_styling'));
  await sameDraft();
  report.cases['C-分类保存引用和专业采用与P06独立'] = {
    passed: true, receiptId: receipt.receiptId, actionOutputIds: planned.request.rows.map(row => row.outputId),
    assetId: current.draft.inputs.whiteId, optedInForSending: false,
  };

  const overall = attempt('overall', 'text');
  await action(panel, '提示词结果').click();
  await select(runs, '离线批次').selectOption(batch.batchId);
  await triggering('output-read', action(runs.locator('[data-category="overall"]'), '查看文字结果'),
    { outputId: overall.outputId });
  const opened = runs.locator('[data-output-id="' + overall.outputId + '"]');
  const item = opened.locator('.category-reverse-overall');
  const body = item.locator('pre.prompt-record').first();
  await body.waitFor();
  const originalBody = await body.textContent();
  assert.match(originalBody, /合成验收/u);
  const editedBody = '统一联验的整体意思副本';
  await action(item, '编辑副本').click();
  await item.getByRole('textbox', { name: '编辑整体提示词副本', exact: true }).fill(editedBody);
  const copy = await triggering('save-overall', action(item, '保存为副本'));
  assert.equal(copy.reply.data.resultRevision, 2);
  await item.getByText(editedBody, { exact: true }).waitFor();
  await sameDraft();
  await select(item, '采用目标草稿').locator('option[value="' + draft.draftId + '"]').waitFor({ state: 'attached' });
  await select(item, '采用目标草稿').selectOption(draft.draftId);
  await item.getByText(new RegExp('当前目标 ' + draft.draftId + ' · single · r')).waitFor();
  const appliedPreview = await triggering('preview-apply-overall', action(item, '预览采用正文'));
  assert.equal(appliedPreview.reply.data.canConfirm, true);
  assert.deepEqual(appliedPreview.request.target, revision(beforeApply));
  assert.equal(appliedPreview.request.identity.outputId, overall.outputId);
  assert.equal(appliedPreview.request.resultRevision, 2);
  await sameDraft();
  const applied = await triggering('apply-overall', action(page.getByRole('dialog', {
    name: '确认采用整体正文', exact: true,
  }), '确认采用整体正文'));
  const changed = await read(draft, peer);
  assert.ok(changed.text.includes(handText) && changed.text.includes(editedBody));
  assert.equal(changed.draftRevision, beforeApply.draftRevision + 1);
  assert.deepEqual(await read(neighbor, peer), neighborBefore);
  assert.deepEqual(await liveLedger(), current);
  const undoPreview = await triggering('preview-undo-overall', action(item, '预览撤销本次正文采用'));
  assert.equal(undoPreview.reply.data.canConfirm, true);
  const undo = await triggering('undo-overall', action(page.getByRole('dialog', {
    name: '确认撤销整体正文', exact: true,
  }), '确认撤销整体正文'));
  const restored = await read(draft, peer);
  assert.equal(restored.text, beforeApply.text);
  assert.deepEqual(restored.editor, beforeApply.editor);
  assert.deepEqual(await read(neighbor, peer), neighborBefore);
  assert.deepEqual(await liveLedger(), current);
  const complete = await capture();
  for (const [op, count] of Object.entries({
    start: 1, 'retry-one': 1, 'confirm-actions': 1, 'save-overall': 1, 'apply-overall': 1, 'undo-overall': 1,
  })) assert.equal(complete.filter(event => event.request.op === op).length, count, op);
  report.cases['D1-同批整体副本采用撤销仅变更指定P06草稿'] = {
    passed: true, batchId: batch.batchId, outputId: overall.outputId, attemptId: overall.attemptId,
    copy: copy.reply.data, apply: applied.reply.data, undo: undo.reply.data,
    revisions: [beforeApply.draftRevision, changed.draftRevision, restored.draftRevision], originalBody,
  };

  const identity = appliedPreview.request.identity;
  const readRequest = { op: 'read-overall', identity, resultRevision: 2, purpose: 'view' };
  await okay('asset.update', { ids: [source.id], patch: { deletedAt: true } });
  const tables = ['assets', 'images', 'cards', 'creations', 'jobs', 'meta', 'templates'].map(table => ({ table }));
  const recycled = await records(tables);
  const denied = await h.rpc('categoryReverse.request', { request: readRequest });
  const retained = await h.rpc('asset.purge', { id: source.id });
  assert.equal(denied.ok, false);
  assert.equal(retained.ok, false);
  assert.deepEqual(await records(tables), recycled);
  await okay('asset.update', { ids: [source.id], patch: { deletedAt: false } });
  const recovered = await okay('categoryReverse.request', { request: readRequest });
  assert.equal(recovered.text, editedBody);
  report.cases['P11-同一持久样片回收阻断正文并可恢复'] = {
    passed: true, sourceId: source.id, outputId: overall.outputId, denied: denied.error,
    retained: retained.error, recoveredVersion: readRequest.resultRevision, rejectedWrites: 0,
  };
}
