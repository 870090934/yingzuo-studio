import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {strFromU8, unzipSync} from 'fflate';
import {Store} from '../src/background/store';
import {SeriesExport} from '../src/background/series-export';
import {seriesFinalRequest} from '../src/background/series-final';
import {freezeStoryboard} from '../src/shared/storyboard';
import {newStoryboard, storyboardPresets} from '../src/shared/storyboard-presets';
import {sha256} from '../src/shared/sha256';
import type {SeriesFinalReview} from '../src/shared/series-final';
import type {SeriesExportChunk, SeriesExportOpened} from '../src/shared/series-export';
import type {Job, Snapshot} from '../src/shared/types';

async function fixture() {
  const db = new Store('series-export-' + crypto.randomUUID());
  const initial = newStoryboard(storyboardPresets[0]);
  const original = freezeStoryboard(initial);
  let plan = {...initial, revision: initial.revision + 1, shots: [...initial.shots].reverse()};
  const exporter = new SeriesExport(db, async () => plan);
  for (const [index, frozen] of original.entries()) {
    const snapshot: Snapshot = {mode: 'prompt', ratio: '3:4', count: 1, batch: 'series', prompt: '合成',
      variables: {}, preserve: [], storyboard: frozen};
    const creationId = 'frame-' + index;
    const assetId = 'asset-' + index;
    const job: Job = {id: 'job-' + index, groupId: 'group', snapshot, kind: 'generate', status: 'done',
      stage: 'done', index, createdAt: 1, updatedAt: 1, resultIds: [assetId], nativeId: 'attempt-' + index};
    const blob = new Blob([creationId], {type: 'image/png'});
    await db.put('jobs', job);
    await db.put('creations', {id: creationId, jobId: job.id, assetId, createdAt: 1, snapshot, prompt: '合成'});
    await db.saveAsset({id: assetId, kind: 'result', name: creationId, mime: blob.type, width: 1, height: 1,
      size: blob.size, creationId, createdAt: 1, favorite: false, tags: [], collection: '', blob, thumb: blob});
    const identity = {planId: initial.id, shotId: frozen.shot.id, creationId};
    const view = await seriesFinalRequest(db, {op: 'read', ...identity}) as SeriesFinalReview;
    await seriesFinalRequest(db, {op: 'select', ...identity, creationVersion: view.candidate!.creationVersion,
      expectedReviewRevision: view.reviewRevision, requestId: 'select-' + index});
  }
  return {db, exporter, initial, get plan() {return plan;}, move: () => {plan = {...plan, revision: plan.revision + 1};}};
}

test('P08 completed local ZIP follows current stable shot order and preserves the exact archived bytes', async () => {
  const f = await fixture();
  try {
    const before = await f.db.all('meta');
    const selected = [f.plan.shots.at(-1)!.id, f.plan.shots[0].id];
    const result = await f.exporter.handle({op: 'open', planId: f.plan.id, planRevision: f.plan.revision,
      shotIds: selected}, 'doc-a') as SeriesExportOpened;
    assert.equal(result.files, 2);
    const chunk = {op: 'chunk', token: result.token, offset: 0};
    await assert.rejects(f.exporter.handle(chunk, 'doc-b'), /无效/);
    const raw = await f.exporter.handle(chunk, 'doc-a') as SeriesExportChunk;
    assert.equal(raw.nextOffset, result.total);
    const archive = unzipSync(Uint8Array.from(atob(raw.data), char => char.charCodeAt(0)));
    const manifest = JSON.parse(strFromU8(archive['series.json']));
    assert.deepEqual(manifest.shots.map((row: {shotId: string}) => row.shotId), [...selected].reverse());
    for (const file of manifest.shots) {
      assert.equal(file.frozenPlanRevision, f.initial.revision);
      assert.equal(file.sha256, await sha256(archive[file.name]));
      assert.equal(strFromU8(archive[file.name]), file.creationId);
    }
    await f.exporter.handle({op: 'release', token: result.token}, 'doc-a');
    await assert.rejects(f.exporter.handle(chunk, 'doc-a'), /无效/);
    assert.deepEqual(await f.db.all('meta'), before);
  } finally { await f.db.close(); }
});

test('P08 export refuses a stale plan and a recycled original, without writing or exporting other frames', async () => {
  const f = await fixture();
  try {
    const stale = {op: 'open', planId: f.plan.id, planRevision: f.plan.revision};
    f.move();
    await assert.rejects(f.exporter.handle(stale, 'doc'), /已变化/);
    const removed = (await f.db.get('assets', 'asset-0'))!;
    await f.db.put('assets', {...removed, deletedAt: 7});
    const before = await f.db.all('meta');
    await assert.rejects(f.exporter.handle({...stale, planRevision: f.plan.revision}, 'doc'), /已变化/);
    assert.deepEqual(await f.db.all('meta'), before);
    assert.equal((await f.db.all('images')).length, f.initial.shots.length);
  } finally { await f.db.close(); }
});
