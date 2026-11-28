import { makeFixtures } from './s2-fixtures.mjs';

const paragraphIntent = (action, paragraph, more = {}) => ({
  action, paragraphId: paragraph.paragraphId, expectedRevision: paragraph.paragraphRevision, ...more,
});
const find = (view, id) => view.editor.paragraphs.find(paragraph => paragraph.paragraphId === id);
const active = view => view.editor.paragraphs.filter(paragraph => paragraph.state !== 'removed');
const seriesScope = board => ({ kind: 'seriesGlobal', planId: board.id, planRevision: board.revision });

export async function verify(runtime) {
  const { assert, report, page, openWorkbench, rpc, okay, target, binding, command, read, records } = runtime;
  const fixture = await makeFixtures(runtime);
  const { create, change, byIntent, intent, rawPreview, previewChange, submit, reverseHistory,
    modelRecord, plan, savePlan, shotTarget, parentFixture, draftRegion, fixtureRows } = fixture;
  const errors = [];
  const record = async (name, probe) => {
    try { report.cases[name] = { passed: true, ...await probe() }; }
    catch (error) {
      errors.push(name);
      report.cases[name] = { passed: false, error: error.message, at: error.stack?.split('\n')[1]?.trim() };
    }
  };
  const rejects = (response, code) => {
    assert.equal(response.ok, false, JSON.stringify(response));
    if (code instanceof RegExp) assert.match(response.error, code);
    else assert.equal(response.error, code);
    return response.error;
  };
  const output = (view, tab) => rpc('draft.target', { request: { op: 'output', target: binding(view) } }, tab);
  const outputText = async (view, tab) => {
    const limited = await output(view, tab);
    assert.equal(limited.ok, true, limited.error);
    return limited.data.text;
  };
  const add = (draft, text, tab) => byIntent(draft, { action: 'insert', text }, tab);

  await record('ED-03-clear-and-late', async () => {
    const a = await create('ED03 甲稿');
    const b = await create('ED03 同图乙稿');
    const original = (await add(a, '保留的原稿')).current;
    const lateId = await reverseHistory(original, '迟到的原反推正文', 'clear-fixture');
    const cleared = (await byIntent(a, { action: 'clear' })).current;
    assert.equal(cleared.editor.clearIntent, true);
    assert.equal(cleared.text, '');
    assert.equal(cleared.editor.paragraphs[0].originalText, '保留的原稿');
    const reopenedTab = await openWorkbench();
    const reloaded = await read(a, reopenedTab);
    assert.equal(reloaded.draftRevision, cleared.draftRevision);
    assert.equal(reloaded.editor.clearIntent, true);
    assert.deepEqual(reloaded.history.map(job => job.jobId), [lateId]);
    const beforeRead = await modelRecord(a);
    const outputAfterClear = await output(reloaded, reopenedTab);
    if (outputAfterClear.ok) assert.equal(outputAfterClear.data.text, '');
    else assert.match(outputAfterClear.error, /至少一项有效生成参考|无可参与正文/);
    const late = await rawPreview(reloaded, intent({ action: 'adoptReverse', jobId: lateId }), reopenedTab);
    rejects(late, /EDITOR_CONFLICT|SOURCE_STALE/);
    assert.deepEqual(await modelRecord(a), beforeRead);
    const neighbour = await read(b, reopenedTab);
    assert.equal(neighbour.text, '');
    assert.deepEqual(neighbour.history, []);
    const restored = (await byIntent(a, { action: 'restoreStructured' }, reopenedTab)).current;
    assert.equal(restored.editor.clearIntent, false);
    assert.equal(restored.text, '保留的原稿');
    await reopenedTab.close();
    return { explicitClearPersisted: true, lateReadFromOriginalHistory: true,
      cleanOutput: outputAfterClear.ok ? 'empty' : 'no-generation-input', rejectedLate: late.error, explicitRestore: true };
  });

  await record('ED-05-08-distinct-segment-intents', async () => {
    const draft = await create('ED05 ED08 段落意图');
    await add(draft, '可参与正文');
    const two = (await add(draft, '不能进入合成')).current;
    const off = (await byIntent(draft, paragraphIntent('participate', active(two)[1], { value: false }))).current;
    const pid = active(off)[1].paragraphId;
    const ledgerKey = { table: 'meta', key: 'portraitLook:workbench:v2' };
    assert.deepEqual(await records([ledgerKey]), [undefined]);
    const freshOutput = await output(off);
    assert.equal(freshOutput.ok, true, freshOutput.error);
    assert.equal(freshOutput.data.text, '可参与正文');
    assert.match(freshOutput.data.compiled, /可参与正文/);
    assert.doesNotMatch(freshOutput.data.compiled, /不能进入合成/);
    assert.deepEqual(await records([ledgerKey]), [undefined]);
    assert.equal(find(off, pid).state, 'active');
    assert.equal(find(off, pid).currentText, '不能进入合成');
    const removed = (await byIntent(draft, paragraphIntent('remove', find(off, pid)))).current;
    assert.equal(find(removed, pid).state, 'removed');
    assert.equal(find(removed, pid).participates, false);
    assert.equal(await outputText(removed), '可参与正文');
    const again = (await add(draft, '不能进入合成')).current;
    const newId = active(again).at(-1).paragraphId;
    assert.notEqual(newId, pid);
    const restored = (await byIntent(draft, paragraphIntent('restore', find(again, pid)))).current;
    assert.equal(find(restored, pid).state, 'active');
    assert.equal(find(restored, pid).participates, false);
    assert.equal(find(restored, newId).participates, true);
    const explicitEmpty = (await byIntent(draft, paragraphIntent('edit', find(restored, newId), { text: '' }))).current;
    assert.equal(find(explicitEmpty, newId).currentText, '');
    assert.equal(find(explicitEmpty, newId).manuallyEdited, true);
    assert.equal(explicitEmpty.editor.clearIntent, false);
    const offPanel = (await byIntent(draft, { action: 'panel', value: false })).current;
    const outputWithPanelOff = await output(offPanel);
    if (outputWithPanelOff.ok) assert.equal(outputWithPanelOff.data.text, '');
    else assert.match(outputWithPanelOff.error, /至少一项有效生成参考|无可参与正文/);
    assert.equal(find(offPanel, pid).participates, false);
    const panel = (await byIntent(draft, { action: 'panel', value: true })).current;
    assert.equal((await outputText(panel)).includes('不能进入合成'), false);
    return { sameTextNewIdentity: true, sourceTextRetained: true, maskedAfterRestore: true,
      explicitEmptyIsNotClear: true, legacyCompilationDidNotSeedLedger: true };
  });

  await record('ED-15-unmapped-full-text', async () => {
    const draft = await create('ED15 全文未映射');
    await add(draft, '同文结构段');
    const two = (await add(draft, '同文结构段')).current;
    const second = active(two)[1];
    const locked = (await byIntent(draft, paragraphIntent('lock', second, { value: true }))).current;
    const masked = (await byIntent(draft, paragraphIntent('participate', find(locked, second.paragraphId), { value: false }))).current;
    const exact = '全文首行\r\n\r\n同文结构段 🌗\r\n尾行  ';
    const edited = (await change(draft, { kind: 'text', text: exact })).current;
    assert.equal(edited.editor.mode, 'fullText');
    assert.equal(edited.editor.fullText.text, exact);
    assert.deepEqual(edited.editor.paragraphs, masked.editor.paragraphs);
    const beforeRead = await modelRecord(draft);
    assert.equal((await read(draft)).editor.fullText.text, exact);
    assert.deepEqual(await modelRecord(draft), beforeRead);
    const unmapped = rejects(await output(edited), 'UNMAPPED_FULL_TEXT');
    const back = (await byIntent(draft, { action: 'restoreStructured' })).current;
    assert.equal(back.editor.mode, 'structured');
    assert.deepEqual(back.editor.paragraphs, masked.editor.paragraphs);
    assert.equal(await outputText(back), '同文结构段');
    return { exactCodepointsAndCRLF: true, exactOldStructure: true, unmapped,
      oldExcludedAndLockedPersist: find(back, second.paragraphId).locked && !find(back, second.paragraphId).participates };
  });

  await record('ED-03-08-15-workbench-buttons', async () => {
    const draft = await create('ED03 ED15 独立工作台');
    const region = await draftRegion(draft);
    const section = region.getByRole('region', { name: '段落与参与' });
    const comparison = region.getByRole('region', { name: '确认差异' });
    const expand = async () => {
      const open = section.getByRole('button', { name: '查看段落', exact: true });
      if (await open.isVisible()) await open.click();
      await section.getByRole('button', { name: '收起段落', exact: true }).waitFor();
    };
    const confirm = async () => {
      await comparison.getByRole('button', { name: '确认修改', exact: true }).click();
      await region.getByRole('status').filter({ hasText: '已核对原操作' }).waitFor();
      await comparison.waitFor({ state: 'hidden' });
    };
    for (const text of ['工作台保留段', '工作台排除段']) {
      await expand();
      await section.getByRole('textbox', { name: '新增段落正文', exact: true }).fill(text);
      await section.getByRole('button', { name: '核对新增段落', exact: true }).click();
      await confirm();
    }
    const before = await read(draft);
    const [keep, hidden] = active(before);
    await expand();
    await section.getByRole('group', { name: /^段落 2/ }).getByRole('button', { name: '排除此段', exact: true }).click();
    await confirm();
    const excluded = await read(draft);
    assert.equal(find(excluded, hidden.paragraphId).participates, false);
    assert.equal(find(excluded, keep.paragraphId).participates, true);
    await expand();
    const beforePreview = await modelRecord(draft);
    await section.getByRole('button', { name: '核对清空整稿' }).click();
    await comparison.getByRole('button', { name: '取消修改' }).click();
    assert.deepEqual(await modelRecord(draft), beforePreview);
    await section.getByRole('button', { name: '核对清空整稿' }).click();
    await confirm();
    await expand();
    await section.getByText(/已明确清空/).waitFor();
    assert.equal((await read(draft)).editor.clearIntent, true);
    await section.getByRole('button', { name: '核对恢复结构基线' }).click();
    await confirm();
    const textbox = region.getByRole('textbox', { name: '草稿正文', exact: true });
    await textbox.fill('自由全文参照 工作台排除段');
    await region.getByRole('button', { name: '核对正文修改', exact: true }).click();
    await confirm();
    await expand();
    const fullTextIndicator = section.locator('p').filter({ hasText: /^自由全文 ·/ });
    await fullTextIndicator.waitFor();
    const accepted = await modelRecord(draft);
    for (let i = 0; i < 2; i++) {
      await section.getByRole('button', { name: '收起段落' }).click();
      await expand();
      await fullTextIndicator.waitFor();
    }
    assert.deepEqual(await modelRecord(draft), accepted);
    const full = await read(draft);
    assert.equal(full.editor.fullText.text, '自由全文参照 工作台排除段');
    assert.equal(find(full, hidden.paragraphId).participates, false);
    const finalScopeEdition = !['00a69f1', '61ef9bf'].some(ancestor => report.candidate.startsWith(ancestor));
    if (finalScopeEdition) {
      const archived = section.getByText('查看已保存的自由全文', { exact: true });
      if (!report.candidate.startsWith('e9fe21d')) assert.equal(await archived.count(), 0);
      await section.getByRole('button', { name: '核对恢复结构基线', exact: true }).click();
      await confirm();
      await expand();
      const structured = await read(draft);
      assert.equal(structured.editor.mode, 'structured');
      assert.equal(find(structured, hidden.paragraphId).participates, false);
      const beforeArchive = await modelRecord(draft);
      await archived.click();
      await section.locator('pre').filter({ hasText: /^自由全文参照 工作台排除段$/ }).waitFor();
      await archived.click();
      assert.deepEqual(await modelRecord(draft), beforeArchive);
    }
    await page.keyboard.press('Escape');
    await region.waitFor({ state: 'hidden' });
    return { explicitClearViaUI: true, cancelKeptRevision: true, repeatedViewsZeroWrites: true, excludedParagraphPersists: true,
      ...(finalScopeEdition ? { storedFreeTextReadableFromStructuredWithoutWrites: true } : {}) };
  });

  await record('ED-06-cross-window-and-reordering', async () => {
    const a = await create('ED06 主稿');
    const b = await create('ED06 同图副稿');
    await add(a, '相同素材文本');
    const two = (await add(a, '相同素材文本')).current;
    const [first, second] = active(two);
    const otherTab = await openWorkbench();
    const stale = await read(a, otherTab);
    const oldPreview = await previewChange(stale, intent(paragraphIntent('edit', first, { text: '败窗草稿' })), otherTab);
    const locked = (await byIntent(a, paragraphIntent('lock', first, { value: true }))).current;
    const edited = (await byIntent(a, paragraphIntent('edit', find(locked, first.paragraphId), { text: '胜窗手写' }))).current;
    assert.equal(find(edited, first.paragraphId).locked, true);
    const staleError = rejects(await submit(stale, oldPreview, otherTab), 'STALE_DRAFT');
    const viewed = await read(a, otherTab);
    const staleParagraph = rejects(await rawPreview(viewed, intent(paragraphIntent('edit', first, { text: '旧段覆盖' })), otherTab), 'STALE_PARAGRAPH');
    const reordered = (await byIntent(a, { action: 'reorder', order: [second.paragraphId, first.paragraphId] })).current;
    assert.deepEqual(active(reordered).map(paragraph => paragraph.paragraphId), [second.paragraphId, first.paragraphId]);
    assert.equal(find(reordered, first.paragraphId).currentText, '胜窗手写');
    assert.equal(find(reordered, second.paragraphId).currentText, '相同素材文本');
    const bView = await read(b, otherTab);
    const crossDraft = rejects(await rawPreview(bView, intent(paragraphIntent('edit', find(reordered, first.paragraphId), { text: '错误串稿' })), otherTab), 'SCOPE_MISMATCH');
    await otherTab.close();
    return { retainedLockThroughManualEdit: true, staleError, staleParagraph, crossDraft, reorderRetainedIdentity: true };
  });

  await record('ED-06-workbench-conflicting-buffer', async () => {
    const draft = await create('ED06 段落缓冲');
    const neighbour = await create('ED06 同图缓冲隔离');
    const value = (await add(draft, '共同起点')).current;
    const paragraph = active(value)[0];
    const localTab = await openWorkbench();
    try {
      const region = await draftRegion(draft, localTab);
      const sections = region.getByRole('region', { name: '段落与参与' });
      const show = () => sections.getByRole('button', { name: '查看段落', exact: true });
      await show().click();
      const buffer = sections.getByRole('textbox', { name: '段落正文', exact: true });
      await buffer.fill('败窗未保存手写');
      const edited = (await byIntent(draft, paragraphIntent('edit', paragraph, { text: '另一窗已保存' }))).current;
      await sections.getByRole('button', { name: '核对手改此段' }).click();
      await region.getByRole('status').filter({ hasText: /草稿已被其他窗口修改|段落已更新/ }).waitFor();
      assert.equal(await buffer.inputValue(), '败窗未保存手写');
      await region.getByRole('button', { name: '刷新草稿', exact: true }).click();
      await region.locator('p').filter({ hasText: new RegExp('ED06 段落缓冲 · 单张 · 修订 ' + edited.draftRevision) }).waitFor();
      if (await show().isVisible()) await show().click();
      assert.equal((await read(draft)).draftRevision, edited.draftRevision);
      assert.equal(find(await read(draft), paragraph.paragraphId).currentText, '另一窗已保存');
      assert.equal(await buffer.inputValue(), '败窗未保存手写', 'refresh must allow comparison with the actual buffered paragraph');
      const conflict = sections.getByRole('region', { name: '段落版本冲突' });
      await conflict.waitFor();
      assert.match(await conflict.innerText(), /共同起点/);
      assert.match(await conflict.innerText(), /另一窗已保存/);
      assert.equal(await sections.getByRole('button', { name: '核对手改此段', exact: true }).isEnabled(), false);
      await conflict.getByRole('button', { name: '以当前修订核对保留的段落手稿' }).click();
      const comparison = region.getByRole('region', { name: '确认差异' });
      await comparison.waitFor();
      assert.match(await comparison.innerText(), /败窗未保存手写/);
      await comparison.getByRole('button', { name: '取消修改', exact: true }).click();
      await draftRegion(neighbour, localTab);
      if (await show().isVisible()) await show().click();
      assert.equal(await buffer.count(), 0);
      await draftRegion(draft, localTab);
      if (await show().isVisible()) await show().click();
      assert.equal(await buffer.inputValue(), '败窗未保存手写');
      await localTab.reload();
      await draftRegion(draft, localTab);
      if (await show().isVisible()) await show().click();
      assert.equal(await buffer.inputValue(), '败窗未保存手写');
      assert.equal(find(await read(draft), paragraph.paragraphId).currentText, '另一窗已保存');
      return { bufferAndPersistedTextStayedDistinct: true, comparedBeforeConsent: true,
        keptAfterSameImageDraftSwitchAndReload: true };
    } finally { await localTab.close(); }
  });

  await record('ED-10-series-and-local-scope-regression', async () => {
    await savePlan(plan);
    const root = await create('S2 系列稿', seriesScope(plan));
    const initial = (await add(root, '系列全局原文')).current;
    const c = shotTarget(root, plan, 'shot-c');
    const a = shotTarget(root, plan, 'shot-a');
    const originalC = await read(c);
    assert.equal(originalC.text, '系列全局原文');
    assert.equal(originalC.inherited, true);
    const emptyC = (await byIntent(c, { action: 'clear' })).current;
    assert.equal(emptyC.editor.clearIntent, true);
    assert.equal(emptyC.text, '');
    assert.equal((await read(a)).text, '系列全局原文');
    assert.equal((await read(root)).text, '系列全局原文');
    assert.notEqual(initial.editor.paragraphs[0].paragraphId, originalC.editor.paragraphs[0].paragraphId);
    const nextPlan = { ...plan, revision: 2, shots: [plan.shots[2], plan.shots[1], plan.shots[0]] };
    await savePlan(nextPlan);
    const stalePlan = rejects(await rpc('draft.target', { request: { op: 'read', target: target(c) } }), 'SOURCE_STALE');
    const cMoved = await read(shotTarget(root, nextPlan, 'shot-c'));
    assert.equal(cMoved.editor.clearIntent, true);
    const aMoved = await read(shotTarget(root, nextPlan, 'shot-a'));
    assert.equal(aMoved.text, '系列全局原文');
    const parent = await parentFixture();
    const local = await create('隔离局改稿', { kind: 'localEdit', creationId: parent.id, baseAssetId: parent.assetId }, parent.assetId);
    const localWithText = (await add(local, '独立局改段')).current;
    const parentAfter = (await okay('state')).creations.find(record => record.id === parent.id);
    assert.deepEqual(parentAfter, parent);
    const compiledLocal = await output(localWithText);
    assert.equal(compiledLocal.ok, true, compiledLocal.error);
    assert.match(compiledLocal.data.compiled, /独立局改段/);
    return { clearedOneStableShotOnly: true, stalePlan, afterReorder: cMoved.scope.shotId, unchangedParent: true, localCompiled: true };
  });
  await record('ED-08-series-local-compilation', async () => {
    const currentPlan = (await okay('state')).draft.storyboard;
    assert.equal(currentPlan.id, plan.id);
    const draft = await create('ED08 系列本地合成', seriesScope(currentPlan));
    const root = (await add(draft, '全局正文参与')).current;
    const rootOutput = await output(root);
    assert.equal(rootOutput.ok, true, rootOutput.error);
    assert.equal(rootOutput.data.outputs.length, currentPlan.shots.length);
    const shot = shotTarget(draft, currentPlan, 'shot-a');
    const withLocal = (await add(shot, '单镜排除后不能入合成')).current;
    const hidden = active(withLocal).at(-1);
    const off = (await byIntent(shot, paragraphIntent('participate', hidden, { value: false }))).current;
    const before = await modelRecord(draft);
    const shotOutput = await output(off);
    assert.equal(shotOutput.ok, true, shotOutput.error);
    assert.equal(shotOutput.data.outputs.length, 1);
    assert.match(shotOutput.data.compiled, /半身/);
    assert.doesNotMatch(shotOutput.data.compiled, /单镜排除后不能入合成/);
    const finalScopeEdition = !['00a69f1', '61ef9bf'].some(ancestor => report.candidate.startsWith(ancestor));
    if (finalScopeEdition) {
      const currentGlobal = await read(draft);
      const globalAfter = await output(currentGlobal);
      assert.equal(globalAfter.ok, true, globalAfter.error);
      assert.equal(globalAfter.data.outputs.length, currentPlan.shots.length);
      assert.doesNotMatch(globalAfter.data.compiled, /单镜排除后不能入合成/);
    }
    assert.deepEqual(await modelRecord(draft), before);
    return { globalOutputs: rootOutput.data.outputs.length, exactShot: 'shot-a', selectedOutputCount: 1, excludedFromCompiledText: true };
  });
  await record('S1-regression-undo-restores-series-inheritance', async () => {
    const board = (await okay('state')).draft.storyboard;
    const root = await create('S1 精确撤销回归', seriesScope(board));
    await change(root, { kind: 'text', text: '全局第一版' });
    const shot = shotTarget(root, board, 'shot-a');
    const inherited = await read(shot);
    assert.equal(inherited.inherited, true);
    const own = await change(shot, { kind: 'text', text: '单镜显式覆盖' });
    assert.equal(own.current.inherited, false);
    const undo = await change(shot, { kind: 'undo', originalOperationId: own.result.operationId });
    assert.equal(undo.current.text, '全局第一版');
    report.observations ??= {};
    report.observations.inheritedImmediatelyAfterUndo = undo.current.inherited;
    await change(root, { kind: 'text', text: '全局后续改版' });
    const afterRootChange = await read(shot);
    report.observations.inheritedTextAfterGlobalChange = afterRootChange.text;
    assert.equal(undo.current.inherited, true, 'undo must remove the local override instead of copying the old inherited text');
    assert.equal(afterRootChange.text, '全局后续改版');
    return { noLocalOverrideAfterUndo: true, followsLaterGlobalEdit: true };
  });
  await record('ED-04-05-owner-projection-withdrawal', async () => {
    async function bindExistingParameters(entries) {
      const { draft } = await okay('state');
      const parameters = entries.map(([id, name, text]) => ({ id, name, text }));
      const response = await okay('draft.save', { ...draft, inputs: { ...draft.inputs, identity:false, parameters }, expectedDraft: draft });
      assert.equal(response.saved, true);
    }
    const lighting = text => ['lighting', '隔离光位', text];
    const camera = text => ['camera_variation', '隔离镜头', text];
    const draft = await create('ED04 ED05 源贡献');
    await bindExistingParameters([lighting('两源初始同文'), camera('两源初始同文')]);
    const seeded = (await byIntent(draft, { action: 'sync' })).current;
    const sourceId = id => seeded.editor.paragraphs.find(paragraph => paragraph.source.contributionKey === id)?.paragraphId;
    const lightId = sourceId('lighting'), cameraId = sourceId('camera_variation');
    assert.ok(lightId && cameraId);
    assert.notEqual(lightId, cameraId);
    const manual = (await byIntent(draft, paragraphIntent('edit', find(seeded, lightId), { text: '本人修订' }))).current;
    const sameAgain = (await byIntent(draft, paragraphIntent('edit', find(manual, lightId), { text: '两源初始同文' }))).current;
    assert.equal(find(sameAgain, lightId).manuallyEdited, true);
    await bindExistingParameters([lighting('光位二版'), camera('镜头二版')]);
    const updated = (await byIntent(draft, { action: 'sync' })).current;
    assert.equal(find(updated, lightId).currentText, '两源初始同文');
    assert.equal(find(updated, cameraId).currentText, '镜头二版');
    const locked = (await byIntent(draft, paragraphIntent('lock', find(updated, cameraId), { value: true }))).current;
    await bindExistingParameters([lighting('光位三版'), camera('镜头三版')]);
    const protectedView = (await byIntent(draft, { action: 'sync' })).current;
    assert.equal(find(protectedView, cameraId).currentText, '镜头二版');
    assert.equal(find(protectedView, cameraId).locked, true);
    assert.equal(find(locked, cameraId).paragraphId, find(protectedView, cameraId).paragraphId);
    const cannotAutoRestore = rejects(await rawPreview(protectedView, intent(paragraphIntent('restoreAuto', find(protectedView, cameraId))), page), 'LOCKED');
    const unlocked = (await byIntent(draft, paragraphIntent('lock', find(protectedView, cameraId), { value: false }))).current;
    const restored = (await byIntent(draft, paragraphIntent('restoreAuto', find(unlocked, cameraId)))).current;
    assert.equal(find(restored, cameraId).currentText, '镜头三版');
    await bindExistingParameters([camera('镜头三版')]);
    const withdrawn = (await byIntent(draft, { action: 'sync' })).current;
    assert.equal(find(withdrawn, lightId).state, 'detached');
    assert.equal(find(withdrawn, lightId).currentText, '两源初始同文');
    assert.equal(find(withdrawn, cameraId).currentText, '镜头三版');
    return { twoSameTextSourcesStayedDistinct: true, manualFlagOnSameText: true,
      untouchedSourceUpdated: true, lockGuard: cannotAutoRestore, explicitRestoreUsesCurrentVersion: true, withdrawnManualSurvives: true };
  });
  await record('ED-08-identical-text-from-another-source-ledger', async () => {
    const draft = await create('ED08 权威账本隔离');
    const { draft: old } = await okay('state');
    const ownerText = '源账本精确同文标记';
    const saved = await okay('draft.save', { ...old, inputs: { ...old.inputs, identity:false,
      parameters: [{ id: 'camera_variation', name: '合成镜头', text: ownerText }] }, expectedDraft: old });
    assert.equal(saved.saved, true);
    const synced = (await byIntent(draft, { action: 'sync' })).current;
    const baseline = await output(synced);
    assert.equal(baseline.ok, true, baseline.error);
    assert.match(baseline.data.compiled, /源账本精确同文标记/);
    const before = await modelRecord(draft);
    const [ledger] = await records([{ table: 'meta', key: 'portraitLook:workbench:v2' }]);
    const differentAuthority = { ...ledger, value: { ...ledger.value, creationKey: 'separate-synthetic-ledger' } };
    await fixtureRows([{ table: 'meta', value: differentAuthority }]);
    try {
      const attempted = await output(synced);
      const error = rejects(attempted, /SOURCE_UNMAPPED|SOURCE_STALE/);
      assert.deepEqual(await modelRecord(draft), before);
      return { ownLedgerCompiled: true, identicalTextDifferentLedgerRejected: error, draftUnchanged: true };
    } finally { await fixtureRows([{ table: 'meta', value: ledger }]); }
  });
  const restorationGuardEdition = !['00a69f1', '61ef9bf', 'e9fe21d', '956093d'].some(ancestor => report.candidate.startsWith(ancestor));
  if (restorationGuardEdition) await record('ED-05-06-restoration-rechecks-excluded-source', async () => {
    const draft = await create('ED05 原来源版本复核');
    const current = await read(draft);
    const jobId = await reverseHistory(current, '可确认的原来源', 'restore-fixture');
    const adopted = (await byIntent(draft, { action: 'adoptReverse', jobId })).current;
    const pid = active(adopted)[0].paragraphId;
    const off = (await byIntent(draft, paragraphIntent('participate', find(adopted, pid), { value: false }))).current;
    const deleted = await byIntent(draft, paragraphIntent('remove', find(off, pid)));
    const previousSource = find(deleted.current, pid).source;
    const before = await modelRecord(draft);
    const [job] = await records([{ table: 'jobs', key: jobId }]);
    await fixtureRows([{ table: 'jobs', value: { ...job, reversePrompt: '原号的修订文字', updatedAt: job.updatedAt + 1 } }]);
    let staleRestore, staleUndo;
    try {
      staleRestore = rejects(await rawPreview(deleted.current, intent(paragraphIntent('restore', find(deleted.current, pid)))), 'SOURCE_STALE');
      staleUndo = rejects(await rawPreview(deleted.current, { kind: 'undo', originalOperationId: deleted.result.operationId }), 'SOURCE_STALE');
      assert.deepEqual(await modelRecord(draft), before);
    } finally { await fixtureRows([{ table: 'jobs', value: job }]); }
    const restored = (await byIntent(draft, paragraphIntent('restore', find(deleted.current, pid)))).current;
    assert.deepEqual(find(restored, pid).source, previousSource);
    assert.equal(find(restored, pid).participates, false);
    assert.equal(find(restored, pid).state, 'active');
    return { staleRestore, staleUndo, exactOriginalCanRestoreWithoutReenabling: true };
  });
  const ownerGenerationEdition = !['00a69f1', '61ef9bf', 'e9fe21d', '956093d', 'c9a1e76'].some(ancestor => report.candidate.startsWith(ancestor));
  if (ownerGenerationEdition) {
    const { verifyGenerationDelta } = await import('./s2-generation-delta.mjs');
    await verifyGenerationDelta(runtime, fixture, record);
  }
  if (errors.length) throw Error('Cases with mismatches: ' + errors.join(', '));
}
