import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assetSummary, readonlyAgentReader} from '../../../src/background/global-agent';
import {Store, TABLES} from '../../../src/background/store';
import {DEFAULT_PREFS} from '../../../src/shared/defaults';
import {makeStoryboardSnapshots, snapshotReferences} from '../../../src/shared/domain';
import {newStoryboard, storyboardPresets} from '../../../src/shared/storyboard-presets';
import type {AssetMeta, CharacterCard, Creation, CreateRequest, Job} from '../../../src/shared/types';
import {compareAuthorizedProjections, frozenReviewRef, matchAttemptEvidence, readFrozenPreview} from './read-only-review';

const asset = (id: string): AssetMeta => ({
  id, name: id, kind: 'source', mime: 'image/png', width: 1, height: 1, size: 8,
  createdAt: 1, favorite: false, tags: [], collection: '',
});
const board = () => newStoryboard(storyboardPresets.find(preset => preset.id === 'pink-room-9')!);
const sourceRequest: CreateRequest = {
  kind: 'generate', provider: 'codex', mode: 'reference', batch: 'series', sourceId: 'sample',
  inputs: {source: true, identity: false, recipe: true, decompose: false, white: false}, prompt: '旧镜正文',
};

function archived(): Creation {
  const plan = board();
  const character: CharacterCard = {
    id: 'character', name: '合成角色', tags: [], description: '', sourceIds: ['sample', 'hidden'],
    mainSourceId: 'sample', referenceAssetIds: ['sample', 'hidden'], versions: [], createdAt: 1, updatedAt: 1,
  };
  const [snapshot] = makeStoryboardSnapshots({
    ...sourceRequest, storyboard: plan, characterId: character.id,
    inputs: {...sourceRequest.inputs!, identity: true},
  }, [character], [], DEFAULT_PREFS, []);
  return {
    id: 'work', assetId: 'result', jobId: 'job', createdAt: 1, snapshot,
    prompt: '归档正文', effectivePrompt: '历史本机有效正文', actualReferenceIds: snapshotReferences(snapshot),
  };
}

test('B08 reads one authorized frozen creation through actual Store read-only transactions', async () => {
  const db = new Store('dev-b-frozen-' + crypto.randomUUID());
  const creation = archived();
  const job: Job = {
    id: creation.jobId, groupId: 'group', kind: 'generate', status: 'done', stage: 'saved',
    index: 0, snapshot: creation.snapshot, resultIds: [creation.assetId], createdAt: 1, updatedAt: 1,
  };
  await db.put('creations', creation);
  await db.put('jobs', job);
  await db.put('assets', asset('sample'));
  await db.put('assets', asset('hidden'));
  await db.put('meta', {id: 'draft', value: {prompt: '后来编辑的正文', ratio: '16:9'}});
  const reference = await assetSummary(asset('sample'));
  const requested = await frozenReviewRef(creation);
  const scope = {workspaceId: 'w', sessionId: 's', revision: 1, creation: requested, references: [reference]};
  const allRecords = () => Promise.all(TABLES.map(table => db.all(table)));
  const before = await allRecords();
  const connection = await db.open();
  const original = connection.transaction.bind(connection);
  const transactions: {tables: string; mode: IDBTransactionMode}[] = [];
  connection.transaction = (tables, mode = 'readonly', ...args) => {
    transactions.push({tables: String(tables), mode});
    return original(tables, mode, ...args);
  };
  let preview: Awaited<ReturnType<typeof readFrozenPreview>>;
  try {
    preview = await readFrozenPreview(readonlyAgentReader(connection), () => scope, requested);
  } finally {
    connection.transaction = original;
  }
  assert.deepEqual(preview.recordedPrompt, {form: 'effective', text: '历史本机有效正文'});
  assert.equal(preview.ratio, creation.snapshot.ratio);
  assert.deepEqual(preview.relatedJob, {state: 'linked'});
  assert.equal('shotId' in preview.shot && preview.shot.shotId, creation.snapshot.storyboard!.shot.id);
  assert.ok(Array.isArray(preview.references));
  assert.deepEqual(preview.references.map(row => row.state), ['archived_selection', 'archived_selection', 'unavailable']);
  assert.deepEqual(preview.references[2], {position: 3, state: 'unavailable'});
  assert.equal(preview.references[0].state === 'archived_selection' && preview.references[0].uploaded.state, 'unknown');
  assert.deepEqual(new Set(transactions.map(row => row.mode)), new Set(['readonly']));
  assert.deepEqual(new Set(transactions.map(row => row.tables)), new Set(['creations', 'jobs', 'assets']));
  assert.deepEqual(await allRecords(), before);
});

test('B08 preserves absent legacy fields and rejects text-only changes to the bound version', async () => {
  const db = new Store('dev-b-legacy-' + crypto.randomUUID());
  const creation = {id: 'old', jobId: 'missing', assetId: 'old-asset', createdAt: 1, prompt: '原记录正文'};
  await db.write([{table: 'creations', value: creation}]);
  const reader = readonlyAgentReader(await db.open());
  const requested = await frozenReviewRef(creation);
  const scope = {workspaceId: 'w', sessionId: 's', revision: 1, creation: requested, references: []};
  const first = await readFrozenPreview(reader, () => scope, requested);
  assert.deepEqual(first.recordedPrompt, {form: 'legacy_recorded', text: '原记录正文'});
  assert.deepEqual(first.ratio, {state: 'unknown'});
  assert.deepEqual(first.references, {state: 'unknown'});
  await db.write([{table: 'creations', value: {...creation, prompt: '变化的旧正文'}}]);
  await assert.rejects(readFrozenPreview(reader, () => scope, requested), /STALE/);
});

test('B08 denies disclosure when work access is withdrawn during asset read', async () => {
  const db = new Store('dev-b-revocation-' + crypto.randomUUID());
  const creation = {...archived(), actualReferenceIds: ['sample']};
  await db.put('creations', creation);
  await db.put('assets', asset('sample'));
  const reader = readonlyAgentReader(await db.open());
  const requested = await frozenReviewRef(creation);
  const scope = {workspaceId: 'w', sessionId: 's', revision: 1, creation: requested, references: [await assetSummary(asset('sample'))]};
  let authorized = true;
  await assert.rejects(readFrozenPreview({...reader, async asset(id) {
    const value = await reader.asset(id);
    authorized = false;
    return value;
  }}, () => authorized ? scope : undefined, requested), /STALE/);
});

test('B08 only accepts distinct positions from the exact attempt and rejects ambiguous rows', () => {
  const binding = {creationId: 'work', jobId: 'job', attemptId: 'first'};
  const handoff = {...binding, rows: [
    {position: 1, assetId: 'same', uploaded: true, role: 'source'},
    {position: 2, assetId: 'same', uploaded: true, role: 'identity'},
  ]} as const;
  const archivedIds = ['same', 'same', 'missing'];
  const roles = (attempt = handoff) => matchAttemptEvidence(archivedIds, binding, attempt).map(row => row.role);
  assert.deepEqual(roles(), [
    {state: 'known', value: 'source'}, {state: 'known', value: 'identity'}, {state: 'unknown'},
  ]);
  const otherAttempt = matchAttemptEvidence(archivedIds, binding, {...handoff, attemptId: 'retry'});
  assert.ok(otherAttempt.every(row => row.role.state === 'unknown' && row.uploaded.state === 'unknown'));
  const ambiguous = matchAttemptEvidence(archivedIds, binding, {...handoff, rows: [
    ...handoff.rows, {position: 1, assetId: 'different', role: 'identity'},
  ]});
  assert.deepEqual(ambiguous[0].role, {state: 'unknown'});
});

test('B11 deterministic views retain stable occurrences, locked and unknown fields without applying', () => {
  const coordinates = {planId: 'series', shotId: 'shot-a', owner: 'lighting', field: 'LH'};
  const lightA = {...coordinates, instanceId: 'a'};
  const lightB = {...coordinates, instanceId: 'b'};
  const value = (v: string | null) => ({state: 'known', value: v} as const);
  const shared = {workspaceId: 'w', targetId: 'draft', targetRevision: '8'};
  const current = {...shared, source: {id: 'draft', revision: '8'}, fields: [
    {key: lightB, value: value('blue'), locked: false},
    {key: lightA, value: value('red'), locked: true},
    {key: {...coordinates, instanceId: 'c'}, value: {state: 'unknown'} as const},
  ]};
  const candidate = {...shared, source: {id: 'suggestion', revision: '3'}, fields: [
    {key: lightA, value: value('amber')}, {key: lightB, value: value('blue')},
  ]};
  const before = structuredClone([current, candidate]);
  const all = compareAuthorizedProjections(current, candidate, 'all');
  assert.deepEqual(all.map(row => [row.key.instanceId, row.status, row.lock]), [
    ['a', 'locked', 'locked'], ['b', 'same', 'unlocked'], ['c', 'unknown', 'unknown'],
  ]);
  assert.deepEqual(compareAuthorizedProjections(current, {...candidate, fields: [...candidate.fields].reverse()}, 'all'), all);
  assert.deepEqual(compareAuthorizedProjections(current, candidate, 'configured').map(row => row.key.instanceId), ['a','b']);
  assert.deepEqual(compareAuthorizedProjections(current, candidate, 'changes').map(row => row.key.instanceId), ['a','c']);
  assert.throws(() => compareAuthorizedProjections(current, {...candidate, targetRevision: '9'}, 'all'), /STALE/);
  assert.deepEqual(compareAuthorizedProjections(current, {...candidate, fields: [
    ...candidate.fields, {key: lightB, value: value(null)},
  ]}, 'all').map(row => row.status), ['locked', 'conflict', 'unknown']);
  assert.deepEqual([current, candidate], before);
  assert.ok(all.every(row => !('approval' in row) && !('operationId' in row)));
});

test('P08 plain assets and existing works keep distinct sources while selected shots freeze in plan order', () => {
  const storyboard = board();
  const [first,,third] = storyboard.shots;
  third.omit = ['source'];
  const request = {...sourceRequest, storyboard, storyboardShotIds: [third.id, first.id]};
  const plain = makeStoryboardSnapshots(request, [], [], DEFAULT_PREFS, []);
  assert.deepEqual(plain.map(shot => shot.storyboard?.shot.id), [first.id, third.id]);
  assert.equal(plain[0].parentCreationId, undefined);
  assert.deepEqual(plain.map(snapshotReferences), [['sample'], []]);
  const parent = archived();
  const continuation = makeStoryboardSnapshots({
    ...request, parentCreationId: parent.id, referenceChoice: 'current', sourceId: undefined,
  }, [], [], DEFAULT_PREFS, [parent]);
  assert.equal(continuation[0].parentCreationId, parent.id);
  assert.equal(continuation[0].sourceId, parent.assetId);
  assert.deepEqual(continuation.map(snapshotReferences), [[parent.assetId], []]);
});
