import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Store} from '../src/background/store';
import {CreationRestore} from '../src/background/creation-restore';
import {DraftTargets} from '../src/background/draft-targets';
import {defaultGenerationInputs} from '../src/shared/preparation';
import type {Creation, Job, Snapshot} from '../src/shared/types';
import type {DraftBinding} from '../src/shared/draft-target';
import type {FrozenRecipePreview, FrozenRecipeReceipt, FrozenTextPreview, FrozenTextReceipt, FrozenTextSource} from '../src/shared/creation-restore';

const document = 'workbench';
const shot = {kind: 'single'} as const;
const target = ({draftId, scope, draftRevision}: DraftBinding) => ({draftId, scope, draftRevision});
async function fixture() {
  const db = new Store('frozen-restore-' + crypto.randomUUID());
  const drafts = new DraftTargets(db, async () => {throw new Error('the Look draft is not used');});
  const restore = new CreationRestore(db, drafts);
  const snapshot: Snapshot = {mode: 'prompt', count: 1, ratio: '3:4', batch: 'variants', variables: {},
    preserve: [], prompt: '已冻结的配方', panelPrompt: '已冻结的正文',
    inputs: {...defaultGenerationInputs('prompt'), recipe: true, includePanelPrompt: true}};
  const assetId = 'original-image';
  const creation: Creation = {id: 'original-creation', assetId, jobId: 'original-job', createdAt: 1,
    snapshot, prompt: '归档正文', actualReferenceIds: ['archive-one']};
  const job: Job = {id: creation.jobId, groupId: 'original-group', kind: 'generate', status: 'done', stage: '已完成',
    snapshot: structuredClone(snapshot), resultIds: [assetId], index: 0, createdAt: 1, updatedAt: 1};
  const body = new Blob(['synthetic'], {type: 'image/png'});
  await db.saveAsset({id: assetId, name: '合成作品', kind: 'result', mime: body.type, width: 1, height: 1,
    size: body.size, createdAt: 1, tags: [], collection: '', favorite: false, blob: body, thumb: body, creationId: creation.id});
  await db.put('creations', creation);
  await db.put('jobs', job);
  const first = await drafts.create('new-first', '第一份草稿', shot, undefined);
  const second = await drafts.create('new-second', '第二份草稿', shot, undefined);
  const idSource = (await restore.handle({op: 'read', creationId: creation.id}, document)) as FrozenTextSource;
  const requestSource = {creationId: idSource.creationId, version: idSource.version};
  const request = <T>(input: unknown, visit = document) => restore.handle(input, visit) as Promise<T>;
  return {db, drafts, restore, request, first, second, idSource, requestSource, creation, job};
}
async function append(f: Awaited<ReturnType<typeof fixture>>, text: string) {
  const view = target(await f.drafts.read(f.first, document));
  const original = await f.drafts.preview(view, {kind: 'paragraph', intent: {action: 'insert', text}}, document);
  await f.drafts.confirm(view, original.previewId, original.previewDigest, crypto.randomUUID(), document);
  return target(await f.drafts.read(f.first, document));
}

test('B08 restore only the selected frozen paragraph and undo under the original receipt', async () => {
  const f = await fixture();
  try {
    assert.equal(f.idSource.archivedReferenceCount, 1);
    const binding = await append(f, '现有手写');
    const source = f.requestSource, section = 'panel';
    const checked = await f.request<FrozenTextPreview>({op: 'preview', source, section, target: binding});
    assert.equal(checked.before, '现有手写');
    assert.equal(checked.after, '现有手写\n\n已冻结的正文');
    assert.equal((await f.drafts.read(f.first)).text, '现有手写');
    const args = {op: 'confirm', source, section, target: binding, previewId: checked.previewId, previewDigest: checked.previewDigest,
      operationId: 'restore-once'};
    const result = await f.request<FrozenTextReceipt>(args);
    assert.deepEqual(await f.request(args), result);
    await assert.rejects(f.request({...args, previewId: 'different'}), {code: 'OPERATION_USED'});
    await f.drafts.read(f.second, 'other');
    assert.equal(await f.request({...args, op: 'check', target: f.second}, 'other'), null);
    assert.equal((await f.drafts.read(f.second)).text, '');
    const current = target(await f.drafts.read(f.first, document));
    const undo = await f.request<FrozenTextPreview>({op: 'preview-undo', source, section, target: current, undoOf: args.operationId});
    await f.request({...args, target: current, previewId: undo.previewId, previewDigest: undo.previewDigest, operationId: 'restore-undo'});
    assert.equal((await f.drafts.read(f.first)).text, '现有手写');
    assert.deepEqual(await f.db.all('creations'), [f.creation]);
    assert.deepEqual(await f.db.all('jobs'), [f.job]);
  } finally { await f.db.close(); }
});

test('B08 stale selected source and stale target do not write, and missing legacy masks stay unknown', async () => {
  const f = await fixture();
  try {
    const base = target(await f.drafts.read(f.first, document));
    const source = f.requestSource, section = 'panel';
    const checked = await f.request<FrozenTextPreview>({op: 'preview', source, section, target: base});
    await append(f, '另一窗口的正文');
    await assert.rejects(f.request({op: 'confirm', source, section, target: base, previewId: checked.previewId,
      previewDigest: checked.previewDigest, operationId: 'restore-stale'}), {code: 'STALE_DRAFT'});
    const current = target(await f.drafts.read(f.first, document));
    const later = await f.request<FrozenTextPreview>({op: 'preview', source, section, target: current});
    const archived = (await f.db.get('assets', f.creation.assetId))!;
    await f.db.put('assets', {...archived, deletedAt: 20});
    await assert.rejects(f.request({op: 'confirm', source, section, target: current, previewId: later.previewId,
      previewDigest: later.previewDigest, operationId: 'restore-hidden'}), {code: 'CREATION_SOURCE_UNAVAILABLE'});
    assert.equal((await f.drafts.read(f.first)).text, '另一窗口的正文');
    await f.db.put('assets', archived);
    await f.db.put('creations', {...f.creation, snapshot: {...f.creation.snapshot, inputs: undefined}});
    assert.deepEqual((await f.request<FrozenTextSource>({op: 'read', creationId: f.creation.id})).sections, []);
  } finally { await f.db.close(); }
});

test('B08 saves only the chosen, versioned frozen text as a new recipe and queries the original result', async () => {
  const f = await fixture();
  try {
    const scope = {source:f.requestSource,section:'panel'} as const;
    const before = await f.db.all('meta');
    const selected = await f.request<FrozenRecipePreview>({op:'recipe-preview',...scope,name:'取自作品'});
    assert.equal(selected.instruction,'已冻结的正文');
    assert.equal(selected.ratio,'3:4');
    assert.deepEqual(await f.db.all('meta'),before);
    assert.deepEqual(await f.db.all('templates'),[]);
    const request = {op:'recipe-save',...scope,name:selected.name,digest:selected.digest,operationId:'original-recipe'};
    await assert.rejects(f.request(request,'second-tab'), {code:'CREATION_RECIPE_CONFLICT'});
    await assert.rejects(f.request({...request,name:'编辑后的名称'}), {code:'CREATION_RECIPE_CONFLICT'});
    assert.deepEqual(await f.db.all('templates'),[]);
    const [saved,repeated] = await Promise.all([f.request<FrozenRecipeReceipt>(request),f.request<FrozenRecipeReceipt>(request)]);
    assert.deepEqual(saved,repeated);
    assert.deepEqual(await f.request({...scope,op:'recipe-check',operationId:request.operationId},'second-tab'),saved);
    assert.equal(await f.request({op:'recipe-check',source:f.requestSource,section:'prompt',operationId:request.operationId}),null);
    const [recipe] = await f.db.all('templates');
    assert.equal(recipe.id,saved.recipeId);
    assert.equal(recipe.instruction,selected.instruction);
    assert.equal(recipe.isDefault,false);
    assert.equal((await f.db.all('templates')).length,1);
    const asset = (await f.db.get('assets',f.creation.assetId))!;
    await f.db.put('assets',{...asset,deletedAt:20});
    await assert.rejects(f.request({...request,operationId:'recycled'}), {code:'CREATION_SOURCE_UNAVAILABLE'});
    assert.equal((await f.db.all('templates')).length,1);
    assert.deepEqual(await f.db.all('creations'),[f.creation]);
  } finally {await f.db.close();}
});
