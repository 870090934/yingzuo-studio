import {zipSync, strToU8} from 'fflate';
import {draftSignature} from '../shared/draft-comparison';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {sha256} from '../shared/sha256';
import {readStoryboardPlan, type StoryboardPlan} from '../shared/storyboard';
import {seriesCandidates} from '../shared/storyboard-history';
import type {SeriesExportOpened, SeriesExportRequest} from '../shared/series-export';
import type {AssetMeta, Creation, Job} from '../shared/types';
import {seriesFinalCreationVersion, seriesFinalReviewPrefix, type SeriesFinalReviewRecord} from './series-final';
import type {Store} from './store';

const mimeSuffix: Readonly<Record<string, string>> = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'};
const bad = () => new Error('系列导出请求无效或已过期');
const moved = () => new Error('系列或正式片已变化，请重新核对后再导出');
const validId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const safeName = (value: string) => value.replace(/[\x00-\x1f<>:"/\\|?*]/g, '-').trim().replace(/[. ]+$/, '').slice(0, 65) || '映作系列';
type Open = Extract<SeriesExportRequest, {op: 'open'}>;
interface Ready {document: string; bytes: Uint8Array; expires: number}

function read<T>(store: IDBObjectStore, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const ask = store.get(key);
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = () => reject(ask.error);
  });
}
function parse(input: unknown): SeriesExportRequest {
  const request = input as SeriesExportRequest | null;
  if (request?.op === 'open' && validId(request.planId) &&
      Number.isSafeInteger(request.planRevision) && request.planRevision >= 0 &&
      (request.shotIds === undefined || Array.isArray(request.shotIds) && request.shotIds.length > 0 &&
        request.shotIds.every(validId) && new Set(request.shotIds).size === request.shotIds.length)) return request;
  if (request?.op === 'release' && validId(request.token)) return request;
  if (request?.op === 'chunk' && validId(request.token) && Number.isSafeInteger(request.offset) && request.offset >= 0) return request;
  throw bad();
}

export class SeriesExport {
  private ready = new Map<string, Ready>();
  private active = new Set<string>();

  constructor(private store: Store, private currentPlan: () => Promise<StoryboardPlan | undefined>) {}

  async handle(input: unknown, document: string) {
    const request = parse(input);
    const now = Date.now();
    for (const [token, entry] of this.ready) if (entry.expires <= now) this.ready.delete(token);
    if (request.op === 'open') {
      if (this.active.has(document)) throw new Error('正在准备系列导出');
      this.active.add(document);
      try { return await this.open(request, document); }
      finally { this.active.delete(document); }
    }
    const entry = this.ready.get(request.token);
    if (!entry || entry.document !== document) throw bad();
    if (request.op === 'release') { this.ready.delete(request.token); return true; }
    if (request.offset >= entry.bytes.length) throw bad();
    const end = Math.min(request.offset + 256 * 1024, entry.bytes.length);
    let binary = '';
    for (let cursor = request.offset; cursor < end; cursor += 32 * 1024)
      binary += String.fromCharCode(...entry.bytes.subarray(cursor, Math.min(end, cursor + 32 * 1024)));
    return {data: btoa(binary), nextOffset: end};
  }

  private async plan(request: Open) {
    const raw = await this.currentPlan();
    if (!raw || raw.id !== request.planId || raw.revision !== request.planRevision) throw moved();
    return readStoryboardPlan(raw);
  }

  private async open(request: Open, document: string): Promise<SeriesExportOpened> {
    const plan = await this.plan(request);
    const selected = request.shotIds && new Set(request.shotIds);
    const ordered = plan.shots.flatMap((shot, index) => !selected || selected.has(shot.id) ? [{shot, index}] : []);
    if (selected && ordered.length !== selected.size) throw moved();
    const db = await this.store.open();
    const tx = db.transaction(['meta', 'creations', 'jobs', 'assets', 'images'], 'readonly');
    const key = seriesFinalReviewPrefix + plan.id;
    const approved = (await read<{value: SeriesFinalReviewRecord}>(tx.objectStore('meta'), key))?.value;
    if (!approved) throw new Error('请先在作品详情选择正式片');
    const blobs = await Promise.all(ordered.map(async ({shot, index}) => {
      const final = Object.hasOwn(approved.selections, shot.id) ? approved.selections[shot.id] : undefined;
      if (!final || final.planId !== plan.id || final.shotId !== shot.id)
        throw new Error('第 ' + (index + 1) + ' 镜还没有正式片');
      const [creation, job, asset, image] = await Promise.all([
        read<Creation>(tx.objectStore('creations'), final.creationId), read<Job>(tx.objectStore('jobs'), final.jobId),
        read<AssetMeta>(tx.objectStore('assets'), final.assetId), read<{blob: Blob}>(tx.objectStore('images'), final.assetId),
      ]);
      const frozen = creation?.snapshot.storyboard;
      const ext = image?.blob?.type && mimeSuffix[image.blob.type];
      if (!creation || !frozen || !job || !asset || isClassifiedAsset(asset) || !image?.blob?.size || !ext ||
          creation.jobId !== final.jobId || creation.assetId !== final.assetId || frozen.planId !== plan.id ||
          frozen.shot.id !== shot.id || frozen.revision !== final.planRevision ||
          !seriesCandidates(frozen, [creation], [job], [asset]).length ||
          await seriesFinalCreationVersion(creation) !== final.creationVersion)
        throw moved();
      return {shotId: shot.id, position: index + 1, creationId: creation.id, jobId: job.id, assetId: asset.id,
        frozenPlanRevision: frozen.revision, name: String(index + 1).padStart(3,'0') + '_' + shot.id + '.' + ext,
        blob: image.blob};
    }));
    if (blobs.reduce((size, item) => size + item.blob.size, 0) > 128 * 1024 * 1024)
      throw new Error('本次图片超过单个本地导出文件的容量，请分镜选择后导出');
    const files: Record<string, Uint8Array> = {};
    const manifest = [];
    for (const {blob, ...item} of blobs) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      files[item.name] = bytes;
      manifest.push({...item, sha256: await sha256(bytes)});
    }
    if (draftSignature(await this.plan(request)) !== draftSignature(plan) ||
        draftSignature((await this.store.get('meta', key))?.value) !== draftSignature(approved)) throw moved();
    files['series.json'] = strToU8(JSON.stringify({schema: 1, planId: plan.id, planRevision: plan.revision,
      reviewRevision: approved.revision, shots: manifest}, null, 2) + '\n');
    const bytes = zipSync(files, {level: 0});
    for (const [token, entry] of this.ready) if (entry.document === document) this.ready.delete(token);
    const token = crypto.randomUUID();
    this.ready.set(token, {document, bytes, expires: Date.now() + 300_000});
    return {token, total: bytes.length, name: safeName(plan.brief.name) + '.zip', files: manifest.length};
  }
}
