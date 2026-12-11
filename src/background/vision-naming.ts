import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {GeminiCliModel} from '../shared/director-models';
import type {AssetMeta} from '../shared/types';
import type {Store} from './store';

export interface VisionNamingTransport {
  upload: (blob: Blob) => Promise<string>;
  request: <T = unknown>(op: string, fields?: Record<string, unknown>, timeout?: number) => Promise<T>;
}

export interface VisionNamingResult {
  assetId: string;
  title: string;
  tags: string[];
}

export const isDefaultWorkTitle = (name: string): boolean => /^作品\s*\d+$/.test(name.trim());

export async function nameAssetFromImage(
  db: Store,
  transport: VisionNamingTransport,
  assetId: string,
  options: {model?: GeminiCliModel; force?: boolean; onUpdated?: () => void} = {},
): Promise<VisionNamingResult | null> {
  const asset = await db.get('assets', assetId);
  if (!asset || asset.deletedAt) {
    if (options.force) throw new Error('素材不存在或已进入回收站');
    return null;
  }
  if (isClassifiedAsset(asset)) {
    if (options.force) throw new Error('分类反推保护素材不支持单独看图命名');
    return null;
  }
  if (!options.force && (asset.titleEditedByUser === true || !isDefaultWorkTitle(asset.name))) return null;

  const imageRow = await db.get('images', assetId);
  const blob = imageRow?.thumb ?? imageRow?.blob;
  if (!blob) {
    if (options.force) throw new Error('找不到该素材的图片数据');
    return null;
  }

  const key = await transport.upload(blob);
  const reply = await transport.request<{title?: string; tags?: string[]}>(
    'gemini.visionName',
    {key, model: options.model ?? 'gemini-4-neon-low'},
    65_000,
  );
  const title = typeof reply?.title === 'string' ? reply.title.trim().slice(0, 24) : '';
  if (!title) {
    if (options.force) throw new Error('Gemini 未返回有效标题');
    return null;
  }
  const nextTags = Array.isArray(reply?.tags)
    ? reply.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map(t => t.trim().slice(0, 16))
        .slice(0, 6)
    : [];

  let updated = false;
  const applyUpdate = (current: AssetMeta | undefined): AssetMeta | undefined => {
    if (!current || current.deletedAt || isClassifiedAsset(current)) return undefined;
    if (!options.force && (current.titleEditedByUser === true || !isDefaultWorkTitle(current.name))) return undefined;
    updated = true;
    const mergedTags = [...new Set([...(current.tags ?? []), ...nextTags])].slice(0, 20);
    return {...current, name: title, tags: mergedTags};
  };
  if (typeof db.write === 'function') {
    await db.write([{table: 'assets', id: assetId, update: applyUpdate}]);
  } else {
    await db.mutate('assets', assetId, (current: AssetMeta | undefined) => {
      if (!current) return undefined as unknown as AssetMeta;
      return applyUpdate(current) ?? current;
    });
  }

  if (updated) options.onUpdated?.();
  return updated ? {assetId, title, tags: nextTags} : null;
}
