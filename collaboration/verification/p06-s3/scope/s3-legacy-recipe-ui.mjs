import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, page, binding, okay, records, report, rpc, read } = runtime;
  const { create, byIntent, source } = await makeFixtures(runtime);
  const describe = '历史配方同版再采用 L43';
  const recipe = await okay('template.save', { template: {
    id: '', kind: 'generation', name: 'S3 旧记录配方复验', category: 'S3', instruction: describe,
    mode: 'prompt', ratio: 'auto', count: 1, batch: 'variants', identityStrategy: 'none',
    change: [], preserve: [], variables: [], version: 0, isDefault: false, sortOrder: 0, createdAt: 0, updatedAt: 0,
  } });
  const active = await okay('portraitLook.open', { schema: 2 });
  const { draft: previous } = await okay('state');
  const saved = await okay('draft.save', { ...previous, sourceId: source, prompt: '', expectedDraft: previous,
    inputs: { ...previous.inputs, identity: false, source: true, recipe: true, sketch: false, generationRecipeId: recipe.id },
  });
  assert.equal(saved.saved, true);
  const draft = await create('S3 旧配方工作台');
  await byIntent(draft, { action: 'insert', text: '旧稿仍可读取 L65' });
  const select = () => read(draft);
  const output = async () => rpc('draft.target', { request: { op: 'output', target: binding(await select()) } });
  const ledger = async () => (await records([{ table: 'meta', key: 'portraitLook:workbench:v2' }]))[0].value;
  assert.equal((await ledger()).adoptedRecipe, undefined);
  const missingProof = await output();
  assert.equal(missingProof.ok, false);
  assert.equal(missingProof.error, 'SOURCE_UNMAPPED');
  assert.equal((await select()).text, '旧稿仍可读取 L65');

  const emptyOriginal = process.env.S3_EMPTY_LEGACY_FIXTURE === '1';
  if (!emptyOriginal) {
    const { draft: current } = await okay('state');
    const seeded = await okay('draft.save', { ...current, expectedDraft: current,
      prompt: '正常工作台原文 L76', promptEdited: true,
    });
    assert.equal(seeded.saved, true);
  }
  await page.reload();
  report.workbenchOriginalWasEmpty = !(await okay('state')).draft.prompt;
  assert.equal(report.workbenchOriginalWasEmpty, emptyOriginal);
  assert.equal((await ledger()).adoptedRecipe, undefined);
  const nav = page.getByRole('navigation', { name: '主导航', exact: true });
  await nav.getByRole('button', { name: '专业库', exact: true }).click();
  await page.getByRole('button', { name: '打开方案库', exact: true }).click();
  const library = page.getByRole('dialog', { name: '方案库', exact: true });
  await library.getByRole('button', { name: '生图配方', exact: true }).click();
  const tile = library.locator('article').filter({ hasText: recipe.name });
  await tile.getByRole('button', { name: '使用这套', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: '确认采用指定方案版本', exact: true });
  await confirmation.getByText(recipe.name + ' · v' + recipe.version, { exact: true }).first().waitFor();
  await confirmation.getByRole('button', { name: '取消采用', exact: true }).click();
  assert.equal((await ledger()).adoptedRecipe, undefined);

  await tile.getByRole('button', { name: '使用这套', exact: true }).click();
  const hostBefore = (await okay('state')).draft;
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.scopeAdoptionTrace = [];
    chrome.runtime.sendMessage = async (...args) => {
      const result = await send(...args);
      if (['state', 'draft.save', 'template.adoptExact'].includes(args[0]?.op)) {
        window.scopeAdoptionTrace.push({
          op: args[0].op, ok: result.ok,
          draft: args[0].op === 'state' ? result.data?.draft : result.data?.draft ?? result.data,
        });
      }
      return result;
    };
  });
  await confirmation.getByRole('button', { name: '采用此版本', exact: true }).click();
  try {
    await confirmation.waitFor({ state: 'hidden', timeout: 5000 });
  } catch (error) {
    report.observedAdoptionAlert = await confirmation.getByRole('alert').allTextContents();
    report.adoptionProofPersisted = Boolean((await ledger()).adoptedRecipe);
    report.hostBefore = hostBefore;
    report.hostAfter = (await okay('state')).draft;
    report.trace = await page.evaluate(() => window.scopeAdoptionTrace);
    throw error;
  }
  const adopted = await ledger();
  assert.equal(adopted.adoptedRecipe.id, recipe.id);
  assert.equal(adopted.adoptedRecipe.version, recipe.version);
  assert.ok(adopted.adoptedRecipe.digest);
  assert.ok(active.creationKey);
  const compiled = await output();
  assert.equal(compiled.ok, true, compiled.error);
  assert.equal(compiled.data.compiled.split(describe).length - 1, 1);
  assert.equal((await select()).text, '旧稿仍可读取 L65');
  const state = await okay('state');
  assert.deepEqual(state.jobs, []);
  assert.deepEqual(state.creations, []);
  report.cases['ED-05-17-unpinned-old-selection-normal-ui-recovery'] = {
    passed: true, missingProof: missingProof.error, cancelPreservedMissingProof: true,
    adoptedVersion: adopted.adoptedRecipe.version, recognizedExistingTemplateId: true,
    displayedVersionBeforeConfirm: true, originalDraftIntact: true, emittedOnce: true,
  };
}
