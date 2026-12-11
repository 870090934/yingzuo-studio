import {useEffect,useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Heart,
  Layers,
  Link2,
  Paintbrush,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {AppState,AssetMeta,Creation} from '../../../shared/types';
import {preparationNames} from '../../../shared/preparation';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {legacyPreserveSelection,normalizePreserveSelection} from '../../../shared/requirements';
import {historyIdentity} from '../../../shared/history-media';
import {dateLabel,downloadAsset} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {preparationReferences,type ImagePreparationKind} from '../../preparationReferences';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

const KIND_NAMES: Record<AssetMeta['kind'], string> = {
  source: '素材',
  result: '作品',
  portrait: '人物三视图',
};

function splitTags(text: string): string[] {
  return [...new Set(text.split(/[,，、;\n]+/).map(s => s.trim()).filter(Boolean))];
}

export interface NextAssetDetailModalProps {
  state: AppState;
  assetId: string;
  orderedIds?: string[];
  onClose: () => void;
  onSelectAsset: (assetId: string) => void;
  onRefresh: () => Promise<void>;
  onUseAsSource: (assetId: string) => Promise<void>;
  onUseAsReference: (assetId: string, kind: ImagePreparationKind) => Promise<void>;
  onOpenRelations: (assetId: string) => void;
  onOpenColorStudio: (assetId: string) => void;
  onOpenContinue: (creation: Creation, mode: 'continue' | 'edit') => void;
  onDistillRecipe?: (asset: AssetMeta, creation?: Creation) => void;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextAssetDetailModal({
  state,
  assetId,
  orderedIds,
  onClose,
  onSelectAsset,
  onRefresh,
  onUseAsSource,
  onUseAsReference,
  onOpenRelations,
  onOpenColorStudio,
  onOpenContinue,
  onDistillRecipe,
  onNotify,
}: NextAssetDetailModalProps) {
  const showImage = useImagePreview();
  const asset = useMemo(() => state.assets.find(a => a.id === assetId), [state.assets, assetId]);
  const archived = useMemo(
    () => (asset ? state.creations.find(c => c.id === asset.creationId && c.assetId === asset.id) : undefined),
    [asset, state.creations],
  );
  const creation: Creation | undefined = archived?.snapshot ? archived : undefined;
  const reference = useMemo(
    () => (asset ? preparationReferences(state).find(item => item.asset.id === asset.id) : undefined),
    [asset, state],
  );

  const [busy, setBusy] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [collection, setCollection] = useState(asset?.collection ?? '');
  const [tags, setTags] = useState((asset?.tags ?? []).join('，'));

  useEffect(() => {
    setCollection(asset?.collection ?? '');
    setTags((asset?.tags ?? []).join('，'));
    setEditingMeta(false);
  }, [asset?.id, asset?.collection, asset?.tags]);

  const navIds = useMemo(() => {
    const viewingTrash = Boolean(asset?.deletedAt);
    const valid = new Set(state.assets.filter(a => Boolean(a.deletedAt) === viewingTrash).map(a => a.id));
    if (orderedIds && orderedIds.length > 0) {
      return orderedIds.filter(id => valid.has(id));
    }
    return state.assets
      .filter(a => Boolean(a.deletedAt) === viewingTrash)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(a => a.id);
  }, [orderedIds, state.assets, asset?.deletedAt]);

  const currentIdx = navIds.indexOf(assetId);
  const prevId = currentIdx > 0 ? navIds[currentIdx - 1] : undefined;
  const nextId = currentIdx >= 0 && currentIdx < navIds.length - 1 ? navIds[currentIdx + 1] : undefined;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowLeft' && prevId) {
        e.preventDefault();
        onSelectAsset(prevId);
      } else if (e.key === 'ArrowRight' && nextId) {
        e.preventDefault();
        onSelectAsset(nextId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prevId, nextId, onSelectAsset]);

  const collections = useMemo(
    () => [...new Set(state.assets.map(a => a.collection).filter(Boolean))],
    [state.assets],
  );

  const runAction = async (fn: () => Promise<void>, message?: string) => {
    setBusy(true);
    try {
      await fn();
      await onRefresh();
      if (message) onNotify(message);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '操作失败', true);
    } finally {
      setBusy(false);
    }
  };

  if (!asset) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
        onMouseDown={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <section className="w-[420px] rounded-2xl bg-surface border border-[var(--color-border)] p-6 text-center space-y-3 shadow-2xl">
          <div className="text-sm font-semibold text-primary">这张图片已不在资料库中</div>
          <Button variant="primary" size="sm" label="关闭" onClick={onClose} />
        </section>
      </div>
    );
  }

  const classified = isClassifiedAsset(asset);
  const identity = creation ? historyIdentity(creation.snapshot) : undefined;
  const parent = creation?.parentId ? state.creations.find(c => c.id === creation.parentId) : undefined;
  const children = creation ? state.creations.filter(c => c.parentId === creation.id) : [];
  const preserve = creation
    ? normalizePreserveSelection(creation.snapshot.preserveFrom ?? legacyPreserveSelection(creation.snapshot.preserve))
    : undefined;
  const effectivePrompt = creation?.effectivePrompt ?? creation?.prompt ?? '';
  const referenceLabel =
    reference?.kind === 'sketch'
      ? '用作线稿参考'
      : reference?.kind === 'white'
        ? '用作白模参考'
        : '用作拆解参考';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="作品与创作记录"
        className="w-[min(1320px,95vw)] h-[90dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <Badge
              variant="info"
              label={
                creation?.snapshot.preparation
                  ? preparationNames[creation.snapshot.preparation.kind]
                  : KIND_NAMES[asset.kind]
              }
            />
            <h2 className="text-sm font-semibold text-primary truncate">{asset.name}</h2>
            {currentIdx >= 0 && navIds.length > 1 && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted border border-[var(--color-border)] text-secondary tabular-nums shrink-0">
                {currentIdx + 1} / {navIds.length}
              </span>
            )}
            <span className="text-xs text-secondary tabular-nums shrink-0">
              {asset.width} × {asset.height} · {(asset.size / 1024 / 1024).toFixed(2)} MB · {dateLabel(asset.createdAt)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  await getTransport().rpc('asset.update', {
                    ids: [asset.id],
                    patch: {favorite: !asset.favorite},
                  });
                })
              }
              title={asset.favorite ? '取消收藏' : '收藏'}
              className={`h-8 px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs transition cursor-pointer ${
                asset.favorite
                  ? 'bg-accent-muted text-accent border-[var(--color-accent)] font-semibold'
                  : 'bg-surface text-secondary border-[var(--color-border)] hover:text-primary'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${asset.favorite ? 'fill-current' : ''}`} />
              {asset.favorite ? '已收藏' : '收藏'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 2K Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] overflow-hidden">
          {/* Left: Full-Height Uncropped Image Stage with Prev/Next Quick Arrows */}
          <div className="relative h-full bg-muted/60 border-r border-[var(--color-border)] p-5 flex flex-col items-center justify-center overflow-hidden group/stage">
            {prevId && (
              <button
                type="button"
                aria-label="上一张（←）"
                title="上一张（键盘 ←）"
                onClick={() => onSelectAsset(prevId)}
                className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-surface/85 hover:bg-accent text-primary hover:text-white border border-[var(--color-border-emphasized)] shadow-lg inline-flex items-center justify-center transition cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={event => showImage?.({id: asset.id, alt: asset.name, opener: event.currentTarget})}
              title="点击放大查看高清原图"
              className="w-full h-full flex items-center justify-center cursor-zoom-in overflow-hidden rounded-xl"
            >
              <AssetThumb assetId={asset.id} alt={asset.name} full fit="contain" className="w-full h-full" />
            </button>
            {nextId && (
              <button
                type="button"
                aria-label="下一张（→）"
                title="下一张（键盘 →）"
                onClick={() => onSelectAsset(nextId)}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-surface/85 hover:bg-accent text-primary hover:text-white border border-[var(--color-border-emphasized)] shadow-lg inline-flex items-center justify-center transition cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Right: Actions + Metadata + Prompt + Lineage */}
          <div className="h-full overflow-y-auto yz-scroll p-5 space-y-4 bg-body">
            {/* Primary Action Cluster */}
            <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {reference && !asset.deletedAt && (
                  <Button
                    variant="primary"
                    size="sm"
                    label={referenceLabel}
                    icon={<Check className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() => void runAction(() => onUseAsReference(asset.id, reference.kind))}
                  />
                )}
                {creation && !asset.deletedAt && (
                  <>
                    {!creation.snapshot.preparation && (
                      <Button
                        variant="primary"
                        size="sm"
                        label="继续创作"
                        icon={<Sparkles className="w-3.5 h-3.5" />}
                        onClick={() => onOpenContinue(creation, 'continue')}
                      />
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      label="修改这张"
                      icon={<Paintbrush className="w-3.5 h-3.5" />}
                      onClick={() => onOpenContinue(creation, 'edit')}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      label="再生成"
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await getTransport().rpc('job.regenerate', {creationId: creation.id});
                        }, '已按原作品记录创建新的生成任务')
                      }
                    />
                  </>
                )}
                {!classified && !asset.deletedAt && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="用作样片"
                    icon={<Layers className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() => void onUseAsSource(asset.id)}
                  />
                )}
                {!classified && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="下载原图"
                    icon={<Download className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await downloadAsset(asset.id, `${asset.name}.${asset.mime.split('/')[1] || 'png'}`);
                      })
                    }
                  />
                )}
                {!asset.deletedAt && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="关联素材"
                    icon={<Link2 className="w-3.5 h-3.5" />}
                    onClick={() => onOpenRelations(asset.id)}
                  />
                )}
                {!classified && !asset.deletedAt && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="色彩分析 / 调色"
                    icon={<Palette className="w-3.5 h-3.5" />}
                    onClick={() => onOpenColorStudio(asset.id)}
                  />
                )}
                {!classified && !asset.deletedAt && effectivePrompt && onDistillRecipe && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="沉淀为配方"
                    icon={<BookmarkPlus className="w-3.5 h-3.5" />}
                    onClick={() => onDistillRecipe(asset, creation)}
                  />
                )}
                {asset.deletedAt ? (
                  <Button
                    variant="primary"
                    size="sm"
                    label="从回收站恢复"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await getTransport().rpc('asset.update', {ids: [asset.id], patch: {deletedAt: null}});
                      }, '图片已恢复')
                    }
                  />
                ) : (
                  <Button
                    variant="destructive"
                    size="sm"
                    label="移入回收站"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await getTransport().rpc('asset.update', {ids: [asset.id], patch: {deletedAt: Date.now()}});
                        const fallbackNext = nextId ?? prevId;
                        if (fallbackNext) onSelectAsset(fallbackNext);
                        else onClose();
                      }, '已移入回收站')
                    }
                  />
                )}
              </div>
              {classified && (
                <p className="text-[11px] text-secondary">
                  此图片为分类反推归档素材，受权限策略保护（不支持直接导出原图或作为普通样片）。
                </p>
              )}
            </div>

            {/* Collection & Tags */}
            <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary">整理这张图片</span>
                <button
                  type="button"
                  onClick={() => setEditingMeta(v => !v)}
                  className="text-xs text-accent hover:underline cursor-pointer"
                >
                  {editingMeta ? '取消' : '编辑集合 / 关键词'}
                </button>
              </div>
              {editingMeta ? (
                <div className="space-y-2">
                  <input
                    list="next-detail-collections"
                    value={collection}
                    onChange={e => setCollection(e.target.value)}
                    placeholder="集合名称（例如：秋日写真）"
                    className="w-full h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                  />
                  <datalist id="next-detail-collections">
                    {collections.map(c => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  <input
                    value={tags}
                    onChange={e => setTags(e.target.value)}
                    placeholder="关键词，用逗号分隔"
                    className="w-full h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    label="保存资料"
                    isDisabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await getTransport().rpc('asset.update', {
                          ids: [asset.id],
                          patch: {collection: collection.trim(), tags: splitTags(tags)},
                        });
                        setEditingMeta(false);
                      }, '图片资料已保存')
                    }
                  />
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {asset.collection && <Badge variant="info" label={asset.collection} />}
                  {asset.classifiedReferenceCollection && (
                    <Badge variant="info" label={asset.classifiedReferenceCollection} />
                  )}
                  {(asset.tags ?? []).map(tag => (
                    <Badge key={tag} variant="neutral" label={tag} />
                  ))}
                  {!asset.collection && !asset.classifiedReferenceCollection && !(asset.tags ?? []).length && (
                    <span className="text-xs text-secondary">暂无集合或关键词</span>
                  )}
                </div>
              )}
            </div>

            {/* Creation Metadata & Archived References */}
            {creation && (
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="text-xs font-semibold text-primary">创作记录</div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {creation.snapshot.generationRecipe && (
                    <div>
                      <dt className="text-[11px] text-secondary">生图配方</dt>
                      <dd className="text-primary font-medium">
                        {creation.snapshot.generationRecipe.name} · v{creation.snapshot.generationRecipe.version}
                      </dd>
                    </div>
                  )}
                  {creation.snapshot.bodyTemplate && (
                    <div>
                      <dt className="text-[11px] text-secondary">身材配方</dt>
                      <dd className="text-primary font-medium">
                        {creation.snapshot.bodyTemplate.name} · v{creation.snapshot.bodyTemplate.version}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-[11px] text-secondary">画幅与方式</dt>
                    <dd className="text-primary">
                      {creation.snapshot.ratio} · {creation.snapshot.batch === 'series' ? '拍一套' : '单张/多版本'}
                    </dd>
                  </div>
                  {identity && (
                    <div>
                      <dt className="text-[11px] text-secondary">人物</dt>
                      <dd className="text-primary">{identity.label}</dd>
                    </div>
                  )}
                  {preserve && (preserve.identity.length > 0 || preserve.reference.length > 0) && (
                    <div className="col-span-2">
                      <dt className="text-[11px] text-secondary">明确保留</dt>
                      <dd className="text-primary">
                        {[
                          preserve.identity.length ? `人物卡：${preserve.identity.join('、')}` : '',
                          preserve.reference.length ? `参考图：${preserve.reference.join('、')}` : '',
                        ]
                          .filter(Boolean)
                          .join(' ｜ ')}
                      </dd>
                    </div>
                  )}
                  {creation.snapshot.modifications && (
                    <div className="col-span-2">
                      <dt className="text-[11px] text-secondary">希望修改</dt>
                      <dd className="text-primary">{creation.snapshot.modifications}</dd>
                    </div>
                  )}
                </dl>

                {creation.actualReferenceIds && creation.actualReferenceIds.length > 0 && (
                  <div className="pt-2 border-t border-[var(--color-border)] space-y-2">
                    <div className="text-[11px] font-semibold text-secondary">
                      作品归档参考图 ({creation.actualReferenceIds.length})
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {creation.actualReferenceIds.map((refId, idx) => (
                        <button
                          key={`${refId}-${idx}`}
                          type="button"
                          onClick={() => onSelectAsset(refId)}
                          className="aspect-[3/4] rounded-lg overflow-hidden bg-muted border border-[var(--color-border)] hover:border-[var(--color-accent)] transition cursor-pointer"
                        >
                          <AssetThumb assetId={refId} alt={`归档参考 ${idx + 1}`} fit="contain" className="w-full h-full" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Effective Prompt */}
            {effectivePrompt && (
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-primary">本机记录的有效提示词</span>
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(effectivePrompt)
                        .then(() => onNotify('提示词已复制'))
                        .catch(() => onNotify('复制失败', true))
                    }
                    className="inline-flex items-center gap-1 text-xs text-accent hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    复制
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words max-h-56 overflow-y-auto yz-scroll leading-relaxed font-sans">
                  {effectivePrompt}
                </pre>
              </div>
            )}

            {/* Lineage */}
            {(parent || children.length > 0) && (
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2">
                <div className="text-xs font-semibold text-primary">创作链</div>
                <div className="space-y-1.5">
                  {parent && (
                    <button
                      type="button"
                      onClick={() => onSelectAsset(parent.assetId)}
                      className="w-full p-2 rounded-xl bg-muted hover:bg-accent-muted/60 border border-[var(--color-border)] flex items-center gap-2.5 text-left transition cursor-pointer"
                    >
                      <AssetThumb assetId={parent.assetId} alt="父作品" className="w-10 h-10 rounded-lg shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] text-secondary">来自父作品</div>
                        <div className="text-xs font-medium text-primary">查看父作品</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-secondary shrink-0" />
                    </button>
                  )}
                  {children.map(child => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onSelectAsset(child.assetId)}
                      className="w-full p-2 rounded-xl bg-muted hover:bg-accent-muted/60 border border-[var(--color-border)] flex items-center gap-2.5 text-left transition cursor-pointer"
                    >
                      <AssetThumb assetId={child.assetId} alt="后续创作" className="w-10 h-10 rounded-lg shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] text-secondary">{dateLabel(child.createdAt)}</div>
                        <div className="text-xs font-medium text-primary">查看后续创作</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-secondary shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
