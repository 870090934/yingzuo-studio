import {useEffect,useMemo,useRef,useState,type MouseEvent} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  Columns2,
  Heart,
  MessageSquareText,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus,
  UserMinus,
  X,
} from 'lucide-react';
import type {AppState,AssetMeta,Creation} from '../../../shared/types';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

export interface NextCompareModalProps {
  state: AppState;
  initialIds: string[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onOpenContinue?: (creation: Creation, mode: 'continue' | 'edit') => void;
  onSendToDirector?: (asset: AssetMeta) => void;
  onNotify: (message: string, error?: boolean) => void;
}

const ZOOM_LEVELS = [
  {value: 1, label: '适应'},
  {value: 1.5, label: '150%'},
  {value: 2, label: '200%'},
  {value: 3, label: '300%'},
];

export function NextCompareModal({
  state,
  initialIds,
  onClose,
  onRefresh,
  onOpenContinue,
  onSendToDirector,
  onNotify,
}: NextCompareModalProps) {
  const [ids, setIds] = useState<string[]>(() => initialIds.slice(0, 4));
  const [includeIdentity, setIncludeIdentity] = useState(false);
  const [syncView, setSyncView] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({x: 0, y: 0});
  const [busyId, setBusyId] = useState<string | null>(null);
  const dragRef = useRef<{startX: number; startY: number; origX: number; origY: number} | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const candidates = useMemo(
    () =>
      ids
        .map(id => state.assets.find(a => a.id === id && !a.deletedAt))
        .filter((a): a is AssetMeta => Boolean(a)),
    [ids, state.assets],
  );

  const creationByAsset = useMemo(() => {
    const map = new Map<string, Creation>();
    for (const c of state.creations) {
      if (c.assetId && c.snapshot) map.set(c.assetId, c);
    }
    return map;
  }, [state.creations]);

  const handleMouseDown = (e: MouseEvent) => {
    if (zoom <= 1) return;
    e.preventDefault();
    dragRef.current = {startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y};
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!dragRef.current || zoom <= 1) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({x: dragRef.current.origX + dx, y: dragRef.current.origY + dy});
  };

  const handleMouseUp = () => {
    dragRef.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({x: 0, y: 0});
  };

  const handleToggleFavorite = async (asset: AssetMeta) => {
    setBusyId(asset.id);
    try {
      await getTransport().rpc('asset.update', {ids: [asset.id], patch: {favorite: !asset.favorite}});
      await onRefresh();
      onNotify(asset.favorite ? `已取消收藏「${asset.name}」` : `已收藏胜出图「${asset.name}」`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '收藏操作失败', true);
    } finally {
      setBusyId(null);
    }
  };

  const handleTrash = async (asset: AssetMeta) => {
    setBusyId(asset.id);
    try {
      await getTransport().rpc('asset.update', {ids: [asset.id], patch: {deletedAt: Date.now()}});
      await onRefresh();
      setIds(prev => prev.filter(id => id !== asset.id));
      onNotify(`已将「${asset.name}」移入回收站`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '移入回收站失败', true);
    } finally {
      setBusyId(null);
    }
  };

  const activeCard = useMemo(
    () => state.cards.find(c => c.id === state.prefs.quick?.characterId) ?? state.cards.find(c => !c.deletedAt) ?? null,
    [state.cards, state.prefs.quick?.characterId],
  );
  const identityRefId = useMemo(() => {
    if (!activeCard) return null;
    const confirmed =
      activeCard.versions.find(v => v.id === activeCard.activeVersionId && v.confirmed) ??
      activeCard.versions.find(v => v.confirmed);
    return confirmed?.assetId ?? activeCard.mainSourceId ?? activeCard.sourceIds[0] ?? null;
  }, [activeCard]);

  const totalCols = candidates.length + (includeIdentity && identityRefId ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex flex-col overflow-hidden"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Top Toolbar */}
      <header className="px-5 py-3 bg-surface border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <Columns2 className="w-4 h-4 text-accent" />
          <h2 className="text-sm font-semibold text-primary">写实人像 2K 选片对比台</h2>
          <Badge variant="info" label={`${candidates.length} 张候选`} />
          <span className="text-xs text-secondary hidden md:inline">
            放大后拖动任意画面可同步对齐查看五官还原度与皮肤纹理
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {identityRefId && (
            <Button
              variant={includeIdentity ? 'primary' : 'secondary'}
              size="sm"
              label={includeIdentity ? '移除人物卡' : '添加人物卡'}
              icon={includeIdentity ? <UserMinus className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
              onClick={() => setIncludeIdentity(v => !v)}
            />
          )}

          <div className="inline-flex items-center rounded-lg border border-[var(--color-border)] bg-muted p-0.5">
            {ZOOM_LEVELS.map(item => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setZoom(item.value);
                  if (item.value === 1) setPan({x: 0, y: 0});
                }}
                className={`h-7 px-2.5 rounded-md text-xs transition cursor-pointer ${
                  zoom === item.value
                    ? 'bg-accent text-white font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-primary px-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncView}
              onChange={e => setSyncView(e.target.checked)}
              className="accent-[var(--color-accent)]"
            />
            同步缩放平移
          </label>

          {zoom > 1 && (
            <Button variant="secondary" size="sm" label="复位" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={resetView} />
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭选片对比台"
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Split Compare Columns */}
      <div className="flex-1 min-h-0 p-4 overflow-hidden">
        {candidates.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-white/80 text-sm">
            <span>候选图片已全部处理完毕</span>
            <Button variant="primary" size="sm" label="返回" onClick={onClose} />
          </div>
        ) : (
          <div
            className="h-full grid gap-3"
            style={{gridTemplateColumns: `repeat(${Math.max(1, totalCols)}, minmax(0, 1fr))`}}
          >
            {/* Optional Character Card Reference Column */}
            {includeIdentity && identityRefId && (
              <div className="h-full rounded-2xl bg-surface border-2 border-[var(--color-accent)] flex flex-col overflow-hidden">
                <div className="px-3 py-2 bg-accent-muted/70 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <Badge variant="info" label="人物卡" />
                    <span className="text-xs font-semibold text-primary truncate">{activeCard?.name || '当前人物'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIncludeIdentity(false)}
                    className="text-[11px] text-secondary hover:text-primary cursor-pointer"
                  >
                    移出
                  </button>
                </div>
                <div
                  onMouseDown={handleMouseDown}
                  className={`flex-1 min-h-0 bg-muted/40 overflow-hidden relative flex items-center justify-center select-none ${
                    zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                  }`}
                >
                  <div
                    className="w-full h-full flex items-center justify-center transition-transform duration-75"
                    style={{
                      transform: syncView ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` : 'none',
                    }}
                  >
                    <AssetThumb assetId={identityRefId} alt="人物卡基准照" full fit="contain" className="w-full h-full" />
                  </div>
                </div>
                <div className="px-3 py-2 bg-card border-t border-[var(--color-border)] text-[11px] text-secondary shrink-0">
                  人物卡对照图（放大后可同步对照五官与轮廓）
                </div>
              </div>
            )}

            {/* Candidate Columns */}
            {candidates.map((asset, idx) => {
              const creation = creationByAsset.get(asset.id);
              const isBusy = busyId === asset.id;
              return (
                <div
                  key={asset.id}
                  className="h-full rounded-2xl bg-surface border border-[var(--color-border-emphasized)] flex flex-col overflow-hidden"
                >
                  <div className="px-3 py-2 bg-card border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Badge variant="neutral" label={`候选 ${idx + 1}`} />
                      <span className="text-xs font-semibold text-primary truncate" title={asset.name}>
                        {asset.name}
                      </span>
                    </div>
                    <span className="text-[10px] text-secondary tabular-nums shrink-0">
                      {asset.width}×{asset.height}
                    </span>
                  </div>

                  <div
                    onMouseDown={handleMouseDown}
                    onDoubleClick={() => {
                      if (zoom === 1) setZoom(2);
                      else resetView();
                    }}
                    className={`flex-1 min-h-0 bg-muted/40 overflow-hidden relative flex items-center justify-center select-none ${
                      zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                    }`}
                  >
                    <div
                      className="w-full h-full flex items-center justify-center transition-transform duration-75"
                      style={{transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`}}
                    >
                      <AssetThumb assetId={asset.id} alt={asset.name} full fit="contain" className="w-full h-full" />
                    </div>
                  </div>

                  <div className="px-2.5 py-2 bg-card border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFavorite(asset)}
                        className={`h-7 px-2 rounded-lg border text-[11px] inline-flex items-center gap-1 transition cursor-pointer ${
                          asset.favorite
                            ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                            : 'bg-surface text-primary border-[var(--color-border)] hover:border-[var(--color-accent)] hover:text-accent'
                        }`}
                      >
                        <Heart className={`w-3 h-3 ${asset.favorite ? 'fill-current' : ''}`} />
                        {asset.favorite ? '已收藏' : '收藏'}
                      </button>

                      {creation && onOpenContinue && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenContinue(creation, 'edit');
                              onClose();
                            }}
                            className="h-7 px-2 rounded-lg border border-[var(--color-border)] bg-surface hover:bg-muted text-[11px] text-primary inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Paintbrush className="w-3 h-3 text-accent" />
                            改图
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenContinue(creation, 'continue');
                              onClose();
                            }}
                            className="h-7 px-2 rounded-lg border border-[var(--color-border)] bg-surface hover:bg-muted text-[11px] text-primary inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3 text-accent" />
                            继续
                          </button>
                        </>
                      )}

                      {onSendToDirector && (
                        <button
                          type="button"
                          onClick={() => {
                            onSendToDirector(asset);
                            onClose();
                          }}
                          className="h-7 px-2 rounded-lg border border-[var(--color-border)] bg-surface hover:bg-accent-muted text-[11px] text-primary hover:text-accent inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquareText className="w-3 h-3" />
                          复盘
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTrash(asset)}
                      title="移入回收站"
                      className="h-7 px-2 rounded-lg border border-red-500/25 bg-red-500/10 hover:bg-red-500 hover:text-white text-[11px] text-red-600 inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      丢弃
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
