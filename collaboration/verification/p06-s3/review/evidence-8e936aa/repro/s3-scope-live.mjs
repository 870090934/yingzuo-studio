import { randomUUID } from 'node:crypto';
import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const manual = '合成 S3 人工正文 M31';
const recipeText = '合成 S3 核准配方正文 J42';
const occurrences = (text, term) => text.split(term).length - 1;
const professional = editor => editor.paragraphs.find(row => row.source.contributionKey === 'lighting');
const editParagraph = (action, row, detail = {}) => ({
  action, paragraphId: row.paragraphId, expectedRevision: row.paragraphRevision, ...detail,
});

export async function verify(runtime) {
  const { assert, report, okay, page, rpc, command, binding, target, read, openWorkbench, records } = runtime;
  const { create, byIntent, rawPreview, previewChange, submit, intent, draftRegion, plan, savePlan,
    shotTarget, source, parentFixture } = await makeFixtures(runtime);
  const rejected = [];
  const capture = () => records(['meta', 'templates', 'assets', 'jobs', 'creations'].map(table => ({ table })));
  const output = async (draft, tab) => {
    const current = await read(draft, tab);
    return rpc('draft.target', { request: { op: 'output', target: binding(current) } }, tab);
  };
  const run = async (id, test) => {
    try { report.cases[id] = { passed: true, ...await test() }; }
    catch (error) {
      rejected.push(id);
      report.cases[id] = {
        passed: false, error: error.message,
        at: error.stack?.split('\n').filter(line => /\s+at .*s3-scope-live/.test(line)).slice(0, 3).map(line => line.trim()),
      };
    }
  };
  const fail = (response, expected) => {
    assert.equal(response.ok, false, JSON.stringify(response));
    assert.match(response.error, expected);
    return response.error;
  };
  const unwrap = result => {
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.value;
  };
  const getState = () => okay('state');
  const preview = (view, action, tab) => previewChange(view, intent({ action }), tab);
  const saveTemplate = async (name, instruction, modules = []) => okay('template.save', { template: {
    id: '', kind: 'generation', name, category: '摄影组合', instruction, mode: 'prompt', ratio: 'auto',
    count: 1, batch: 'variants', identityStrategy: 'none',
    change: [], preserve: [], variables: [], version: 0, isDefault: false, sortOrder: 0, createdAt: 0, updatedAt: 0,
    ...(modules.length ? { photography: { schema: 1, modules } } : {}),
  } });

  await okay('portraitLook.open', { schema: 2 });
  const before = (await getState()).draft;
  assert.equal((await okay('draft.save', { ...before, sourceId: source, expectedDraft: before,
    inputs: { ...before.inputs, source: true, identity: false, recipe: true, includePanelPrompt: true },
  })).saved, true);
  const draft = await create('S3 结构化专业贡献');
  await byIntent(draft, { action: 'insert', text: manual });

  await run('ED-07-existing-main-aux-review-and-S3-confirmed-source', async () => {
    const libraries = await okay('parameters.list');
    const module = (id, selections) => ({
      id, libraryVersion: libraries.find(item => item.id === id).config.library.version,
      preset: '', choice: { selections, custom_values: {} },
    });
    const lightModule = module('lighting', { CR: ['CR03'] });
    const main = await saveTemplate('S3 合成主方案', 'S3 主方案', [
      lightModule, module('camera_variation', { focal_length: ['F02'] }),
    ]);
    const auxiliary = await saveTemplate('S3 合成辅方案', 'S3 辅方案', [
      lightModule, module('camera_variation', { focal_length: ['F05'] }),
    ]);
    const sources = [
      { id: main.id, version: main.version, role: 'main' },
      { id: auxiliary.id, version: auxiliary.version, role: 'auxiliary' },
    ];
    const lightingKey = 'lighting/CR';
    const focalKey = 'camera_variation/focal_length';
    const review = (fields = {}) => okay('professionalMix.review', { request: {
      scope: { kind: 'workbench' }, sources, ...fields,
    } });
    const beforeReview = await capture();
    const diff = await review();
    const lighting = diff.view.rows.find(row => row.key === lightingKey);
    const focal = diff.view.rows.find(row => row.key === focalKey);
    assert.deepEqual(lighting.options[0].sources.map(row => row.id), [main.id, auxiliary.id]);
    assert.equal(focal.status, 'conflict');
    assert.deepEqual(focal.options.map(row => row.id).sort(), ['F02', 'F05']);
    assert.equal((await review({ selected: [lightingKey, focalKey] })).handoff, undefined);
    assert.deepEqual(await capture(), beforeReview);

    const handoff = (await review({ selected: [lightingKey] })).handoff;
    assert.ok(handoff, JSON.stringify(lighting));
    const open = await okay('agent.open', { planId: handoff.source.id });
    const excluded = open.plan.edits
      .filter(change => change.owner !== 'lighting' || change.field !== 'CR')
      .map(change => change.id);
    const adopted = unwrap(await okay('agent.preview', { sessionId: open.sessionId, excluded }));
    const operationId = randomUUID();
    const receipt = unwrap(await okay('agent.confirm', { sessionId: open.sessionId, token: adopted.token, operationId }));
    assert.deepEqual(receipt.rows.map(row => [row.owner, row.field, row.optionId]), [['lighting', 'CR', 'CR03']]);

    const region = await draftRegion(draft, page);
    const selected = await read(draft);
    const beforeSync = await capture();
    await region.getByRole('button', { name: '查看段落', exact: true }).click();
    await region.getByRole('button', { name: '核对全部已采用的专业配置', exact: true }).click();
    await region.getByRole('button', { name: '取消修改', exact: true }).click();
    assert.deepEqual(await capture(), beforeSync);
    const prepared = await preview(selected, 'syncProfessional');
    assert.deepEqual(await capture(), beforeSync);
    const project = professional(prepared.editorAfter);
    const claim = project.mapping.fields.find(field => field.key === 'CR');
    assert.equal(claim.decision, 'selected');
    assert.equal(claim.value, 'CR03');
    assert.deepEqual(claim.contributors.map(row => [row.kind, row.value]), [
      ['professional', 'CR03'], ['adoptedAdvice', 'CR03'],
    ]);
    assert.equal(claim.contributors[1].receiptId, operationId);
    assert.equal(claim.contributors[1].objectId, receipt.planId);
    assert.equal(claim.contributors[1].version, receipt.planRevision);
    const applied = await submit(selected, prepared, page);
    assert.equal(applied.ok, true, applied.error);
    const synced = await read(draft);
    assert.equal(professional(synced.editor).paragraphId, project.paragraphId);
    const repeated = (await byIntent(draft, { action: 'syncProfessional' })).current;
    assert.equal(professional(repeated.editor).paragraphId, project.paragraphId);
    assert.equal(repeated.draftRevision, synced.draftRevision);

    const productBlock = (await getState()).draft.inputs.parameters.find(row => row.id === 'lighting');
    const compiled = await output(draft);
    assert.equal(compiled.ok, true, compiled.error);
    assert.equal(occurrences(compiled.data.compiled, productBlock.text.trim()), 1);
    assert.equal(occurrences(compiled.data.compiled, manual), 1);
    return { mainAuxDiffEquivalentSources: lighting.options[0].sources.length, conflictingOptions: 2,
      unresolvedMixHasNoHandoff: true, reviewAndSyncPreviewZeroWrites: true,
      acceptedField: lightingKey, contributors: claim.contributors.map(row => row.kind),
      boundOriginalReceipt: true, paragraphStableOnRepeat: true, compiledOwnerOccurrences: 1 };
  });

  await run('ED-05-09-real-scope-authority-and-four-domain-output', async () => {
    await savePlan(plan);
    const root = await create('S3 专业系列全局', { kind: 'seriesGlobal', planId: plan.id, planRevision: plan.revision });
    await byIntent(root, { action: 'insert', text: '系列正文入口 S63' });
    const global = (await byIntent(root, { action: 'syncProfessional' })).current;
    const globalLight = professional(global.editor);
    assert.ok(globalLight?.mapping?.fields.some(field => field.key === 'CR'));
    const c = shotTarget(root, plan, 'shot-c');
    const sibling = shotTarget(root, plan, 'shot-a');
    const inherited = await read(c);
    assert.equal(inherited.inherited, true);
    assert.notEqual(professional(inherited.editor).paragraphId, globalLight.paragraphId);
    assert.equal((await output(c)).ok, true);
    const persisted = (await byIntent(c, editParagraph('participate', professional(inherited.editor), { value: false }))).current;
    assert.equal(professional(persisted.editor).participates, false);
    const exact = await output(c);
    assert.equal(exact.ok, true, exact.error);
    const siblingOutput = await output(sibling);
    assert.equal(siblingOutput.ok, true, siblingOutput.error);
    assert.equal(exact.data.outputs.length, 1);
    assert.equal(siblingOutput.data.outputs.length, 1);
    assert.equal(occurrences(exact.data.compiled, globalLight.currentText.trim()), 0);
    assert.equal(occurrences(siblingOutput.data.compiled, globalLight.currentText.trim()), 1);
    assert.equal((await read(root)).editor.paragraphs.find(row => row.paragraphId === globalLight.paragraphId).participates, true);

    const wrongShot = await read(sibling);
    const beforeForeign = await capture();
    const error = fail(await rawPreview(wrongShot, intent(editParagraph('participate', professional(persisted.editor), { value: true }))), /SCOPE_MISMATCH/);
    assert.deepEqual(await capture(), beforeForeign);
    const parent = await parentFixture();
    const local = await create('S3 专业局改', { kind: 'localEdit', creationId: parent.id, baseAssetId: parent.assetId }, parent.assetId);
    await byIntent(local, { action: 'insert', text: '局改仅本次内容 S74' });
    const selected = await read(local);
    const beforeLocal = await capture();
    const professionalIsolation = fail(await rawPreview(selected, intent({ action: 'syncProfessional' })), /SOURCE_UNMAPPED/);
    const recipeIsolation = fail(await rawPreview(selected, intent({ action: 'syncRecipe' })), /SOURCE_UNMAPPED/);
    const localOutput = await output(local);
    assert.equal(localOutput.ok, true, localOutput.error);
    assert.match(localOutput.data.compiled, /局改仅本次内容 S74/);
    assert.equal(occurrences(localOutput.data.compiled, globalLight.currentText.trim()), 0);
    assert.deepEqual(await capture(), beforeLocal);
    return { crossShot: error, stableShot: persisted.scope.shotId, isolatedSibling: true,
      localProfessional: professionalIsolation, localRecipe: recipeIsolation,
      localUniqueParent: parent.id === selected.scope.creationId };
  });

  await run('ED-04-17-hand-edit-keeps-owner-wrapper-and-reference', async () => {
    const data = (await getState()).draft.inputs.parameters.find(row => row.id === 'lighting');
    assert.ok(data, 'Expected the actual adopted global light block');
    const handDraft = await create('S3 光影手改保护');
    await byIntent(handDraft, { action: 'insert', text: '独立用户原稿 H10' });
    const synced = (await byIntent(handDraft, { action: 'syncProfessional' })).current;
    const row = professional(synced.editor);
    const original = await output(handDraft);
    assert.equal(original.ok, true, original.error);
    const safetyLine = original.data.compiled.split('\n').find(line => /保留基础肤色/.test(line));
    assert.ok(safetyLine, original.data.compiled);
    const revised = '合成手改光影正文 H21';
    const changed = (await byIntent(handDraft, editParagraph('edit', row, { text: revised }))).current;
    const beforeRead = await capture();
    const revisedOutput = await output(handDraft);
    assert.equal(revisedOutput.ok, true, revisedOutput.error);
    assert.equal(occurrences(revisedOutput.data.compiled, data.text.trim()), 0);
    assert.equal(occurrences(revisedOutput.data.compiled, revised), 1);
    assert.equal(occurrences(revisedOutput.data.compiled, safetyLine), 1);
    assert.equal(occurrences(revisedOutput.data.compiled, '独立用户原稿 H10'), 1);
    assert.deepEqual(await capture(), beforeRead);
    const refreshed = (await byIntent(handDraft, { action: 'syncProfessional' })).current;
    assert.equal(professional(refreshed.editor).currentText, revised);
    assert.equal(professional(refreshed.editor).paragraphId, professional(changed.editor).paragraphId);
    const ambiguous = '损坏包裹 H22\n额外覆盖身份';
    const kept = (await byIntent(handDraft, editParagraph('edit', professional(refreshed.editor), { text: ambiguous }))).current;
    const beforeBlocked = await capture();
    const multiLineBlocked = fail(await output(handDraft), /SOURCE_UNMAPPED/);
    assert.equal(professional(kept.editor).currentText, ambiguous);
    assert.deepEqual(await capture(), beforeBlocked);
    return { previousOwnerTextOmitted: true, manualOnce: true, wrapperPreserved: true,
      sourceIdentityRetained: true, multiLineBlocked };
  });

  await run('ED-04-05-17-adopted-recipe-revision-participation-and-undo', async () => {
    const template = await saveTemplate('S3 合成正文配方', recipeText);
    const adopt = async row => okay('template.adoptExact', {
      identity: { id: row.id, kind: row.kind, version: row.version }, expectedDraft: (await getState()).draft,
    });
    const unadoptedView = await read(draft);
    const unadopted = await preview(unadoptedView, 'syncRecipe');
    assert.ok(!unadopted.editorAfter?.paragraphs.some(row => row.source.kind === 'recipe'));
    await adopt(template);
    const synced = (await byIntent(draft, { action: 'syncRecipe' })).current;
    const recipe = synced.editor.paragraphs.find(row => row.source.kind === 'recipe');
    assert.equal(recipe.source.contributionKey, template.id);
    assert.equal(recipe.source.version, String(template.version));
    const first = await output(draft);
    assert.equal(first.ok, true, first.error);
    assert.equal(occurrences(first.data.compiled, recipeText), 1);

    const changed = await byIntent(draft, editParagraph('participate', recipe, { value: false }));
    const off = await output(draft);
    assert.equal(off.ok, true, off.error);
    assert.equal(occurrences(off.data.compiled, recipeText), 0);
    const undo = await previewChange(changed.current, { kind: 'undo', originalOperationId: changed.result.operationId });
    const restored = await submit(changed.current, undo);
    assert.equal(restored.ok, true, restored.error);
    const resumed = await output(draft);
    assert.equal(resumed.ok, true, resumed.error);
    assert.equal(occurrences(resumed.data.compiled, recipeText), 1);

    const viewing = await read(draft);
    const prepared = await preview(viewing, 'syncRecipe');
    const next = await okay('template.save', { template: { ...template, instruction: '合成配方新修订 T85' } });
    assert.notEqual(next.version, template.version);
    const beforeStale = await capture();
    const stale = fail(await submit(viewing, prepared), /STALE_PREVIEW|SOURCE_STALE/);
    assert.deepEqual(await capture(), beforeStale);
    const staleOutput = fail(await output(draft), /SOURCE_STALE/);
    return { recipeWasUnadopted: true, recipeOnce: true, excludeBeforeUndo: true, undoRestoredOnce: true,
      templateRevisionChanged: true, stale, staleOutput, staleSubmitZeroWrites: true };
  });

  await run('ED-05-07-17-receipt-withdrawal-two-to-one-to-zero', async () => {
    const current = await getState();
    const block = current.draft.inputs.parameters.find(row => row.id === 'lighting');
    const template = current.templates.find(row => row.name === 'S3 合成主方案');
    assert.ok(block && template, 'This regression uses the actual accepted professional block');
    const replaceLight = async selected => {
      const { draft: workbench } = await getState();
      const inputs = { ...workbench.inputs, includePanelPrompt: true };
      delete inputs.generationRecipeId;
      const other = (inputs.parameters ?? []).filter(row => row.id !== 'lighting');
      inputs.parameters = selected ? [...other, selected] : other;
      const saved = await okay('draft.save', { ...workbench, inputs, storyboard: undefined, batch: 'variants', expectedDraft: workbench });
      assert.equal(saved.saved, true);
    };
    await replaceLight(undefined);
    await replaceLight(block);
    const scopeDraft = await create('S3 专业来源撤回');
    await byIntent(scopeDraft, { action: 'insert', text: '撤回保留原稿 U96' });
    const open = await okay('agent.open', { planId: template.id });
    const excluded = open.plan.edits.filter(row => row.owner !== 'lighting').map(row => row.id);
    const approved = unwrap(await okay('agent.preview', { sessionId: open.sessionId, excluded }));
    const operationId = randomUUID();
    unwrap(await okay('agent.confirm', { sessionId: open.sessionId, token: approved.token, operationId }));
    const observe = async (expected, expectedCount) => {
      const synced = (await byIntent(scopeDraft, { action: 'syncProfessional' })).current;
      const row = professional(synced.editor);
      const field = row?.state === 'active' ? row.mapping?.fields.find(entry => entry.key === 'CR') : undefined;
      assert.deepEqual(field?.contributors.map(entry => entry.kind) ?? [], expected);
      const compiled = await output(scopeDraft);
      assert.equal(compiled.ok, true, compiled.error);
      assert.equal(occurrences(compiled.data.compiled, block.text.trim()), expectedCount);
      assert.equal(occurrences(compiled.data.compiled, '撤回保留原稿 U96'), 1);
      return row;
    };
    const first = await observe(['professional', 'adoptedAdvice'], 1);
    const undo = { sessionId: open.sessionId, originalOperationId: operationId };
    const previewUndo = unwrap(await okay('agent.undoPreview', undo));
    const undone = unwrap(await okay('agent.undoConfirm', { ...undo, token: previewUndo.token, operationId: randomUUID() }));
    assert.equal(undone.originalOperationId, operationId);
    const second = await observe(['professional'], 1);
    await replaceLight(undefined);
    await observe([], 0);
    assert.equal(first.paragraphId, second.paragraphId);
    return { sourceCounts: [2, 1, 0], emittedCounts: [1, 1, 0], originalUndoMatched: true, preservedManual: true };
  });

  const state = await getState();
  assert.equal(state.jobs.length, 0);
  assert.ok(state.creations.every(row => row.id === 's2-synthetic-parent'));
  report.syntheticEffects = { jobs: state.jobs.length, creationsWrittenByProduct: 0, parentFixtures: state.creations.length };
  assert.deepEqual(rejected, [], 'Failed S3 browser scenarios');
}
