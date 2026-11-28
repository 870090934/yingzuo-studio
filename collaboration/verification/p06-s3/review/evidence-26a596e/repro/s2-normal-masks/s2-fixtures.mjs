import { randomUUID } from 'node:crypto';

const single = { kind: 'single' };
const draftKey = id => 'p06:s1:draft:' + id;
const opKey = id => 'p06:s1:op:' + id;

export async function makeFixtures({ assert, page, worker, rpc, okay, binding, target, command, read, records }) {
  const blank = await okay('state');
  assert.deepEqual(blank.jobs, []);
  const makePixel = async color => page.evaluate(color => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, 2, 2);
    return canvas.toDataURL('image/png');
  }, color);
  const source = (await okay('asset.add', { dataUrl: await makePixel('#305f8c'), name: '隔离样片', setDraft: false })).id;
  const other = (await okay('asset.add', { dataUrl: await makePixel('#bc8d31'), name: '隔离底图', setDraft: false })).id;
  assert.notEqual(source, other);
  const create = async (name, scope = single, sourceId = source) => ({
    ...await command('create', { name, scope, sourceId, operationId: randomUUID() }), name,
  });
  const submit = (view, preview, tab, operationId = randomUUID()) => rpc('draft.save', {
    target: binding(view), previewId: preview.previewId, previewDigest: preview.previewDigest, operationId,
  }, tab);
  const previewChange = (view, change, tab) => command('preview', { target: binding(view), change }, tab);
  const rawPreview = (view, change, tab) => rpc('draft.target', {
    request: { op: 'preview', target: binding(view), change },
  }, tab);
  const intent = action => ({ kind: 'paragraph', intent: action });
  const change = async (draft, delta, tab) => {
    const view = await read(draft, tab);
    const proposal = await previewChange(view, delta, tab);
    const result = await submit(view, proposal, tab);
    assert.equal(result.ok, true, result.error);
    const current = await read(draft, tab);
    return { current, result: result.data, proposal };
  };
  const byIntent = (draft, action, tab) => change(draft, intent(action), tab);
  const modelRecord = async draft => (await records([{ table: 'meta', key: draftKey(draft.draftId) }]))[0]?.value;
  const draftRegion = async (draft, tab = page) => {
    const region = tab.getByRole('region', { name: '草稿与作用域' });
    if (!(await region.isVisible())) await tab.getByRole('button', { name: '创作草稿', exact: true }).first().click();
    const picker = region.getByLabel('打开草稿');
    await picker.locator('option').filter({ hasText: draft.name }).waitFor({ state: 'attached' });
    await picker.selectOption(draft.draftId);
    await region.locator('p').filter({ hasText: new RegExp(draft.name + ' · .* · 修订') }).waitFor();
    return region;
  };
  async function fixtureRows(rows) {
    await worker.evaluate(async rows => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open('portrait-studio-v1');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction([...new Set(rows.map(row => row.table))], 'readwrite');
          for (const { table, value } of rows) tx.objectStore(table).put(value);
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
      } finally { db.close(); }
    }, rows);
  }
  const shot = (id, camera) => ({ id, camera, purpose: '原镜边界', performance: '', focus: '',
    continuity: '', exceptions: {}, omit: [] });
  const plan = {
    schema: 1, id: 's2-offline-series', revision: 1,
    brief: { name: 'S2 系列', theme: '四域隔离', ratioLocked: false, facts: {} },
    shots: [shot('shot-c', '近景'), shot('shot-a', '半身'), shot('shot-b', '远景')],
  };
  async function savePlan(next) {
    const { draft } = await okay('state');
    const updated = await okay('draft.save', { ...draft, sourceId: source, storyboard: next,
      batch: 'series', expectedDraft: draft });
    assert.equal(updated.saved, true);
  }
  const shotTarget = (group, board, shotId) => ({
    draftId: group.draftId, scope: { kind: 'seriesShot', planId: board.id, planRevision: board.revision, shotId },
  });
  async function parentFixture() {
    const prompt = '隔离父作历史文本';
    const snapshot = { provider: 'codex', mode: 'prompt', ratio: '1:1', count: 1, batch: 'variants',
      prompt, variables: {}, preserve: [] };
    const parent = { id: 's2-synthetic-parent', assetId: other, jobId: 's2-origin-job', createdAt: 1,
      snapshot, prompt, actualReferenceIds: [] };
    await fixtureRows([{ table: 'creations', value: parent }]);
    return parent;
  }
  async function reverseHistory(view, text, label = randomUUID()) {
    const jobId = 's2-job-' + label;
    const operationId = 's2-original-operation-' + label;
    const bound = binding(view);
    const receipt = { ...bound, operationId, kind: 'reverse', changed: false, jobId };
    const snapshot = { provider: 'codex', sourceId: view.sourceId, mode: 'reference', ratio: '1:1', count: 1,
      batch: 'variants', prompt: '', variables: {}, preserve: [] };
    await fixtureRows([
      { table: 'meta', value: { id: opKey(operationId), value: { receipt, signature: 'synthetic-history' } } },
      { table: 'jobs', value: { id: jobId, kind: 'reverse', status: 'done', groupId: 's2-fixture', index: 0,
        stage: '已完成', updatedAt: 2, createdAt: 1, resultIds: [], snapshot, reversePrompt: text,
        draftTarget: bound, draftOperationId: operationId } },
    ]);
    return jobId;
  }
  return { blank, source, other, create, submit, previewChange, rawPreview, byIntent, intent, change,
    draftRegion, fixtureRows, plan, savePlan, shotTarget, parentFixture, reverseHistory, modelRecord, draftKey };
}
