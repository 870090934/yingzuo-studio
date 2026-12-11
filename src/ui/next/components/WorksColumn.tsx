import {useEffect,useMemo,useRef,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  Check,
  CheckCircle2,
  Clock,
  Columns2,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minimize2,
  Paintbrush,
  Sparkles,
} from 'lucide-react';
import type {AppState,Creation,Job} from '../../../shared/types';
import {ACTIVE_STATUSES} from '../../../shared/domain';
import {jobProgress} from '../../../shared/progress';
import {dateLabel} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {AssetThumb} from './AssetThumb';
import {InteractiveAssetTile} from './InteractiveAssetTile';

export interface WorksColumnProps {
  state: AppState;
  width: number;
  onOpenQueue: () => void;
  onOpenAsset: (assetId: string, orderedIds?: string[]) => void;
  onOpenCompare?: (ids: string[]) => void;
  onOpenRelations: (assetId: string) => void;
  onOpenAssetsPage: () => void;
  onOpenJob: (jobId: string) => void;
  onReviewWithDirector?: (assetId: string) => void;
  onVisionName?: (assetId: string) => void;
}

const MASONRY_COLS_KEY = 'yingzuo.next.works.columns';

function loadMasonryCols(): number {
  try {
    const n = Number(localStorage.getItem(MASONRY_COLS_KEY));
    if (n >= 2 && n <= 5) return Math.round(n);
  } catch {
    // Ignore storage errors.
  }
  return 3;
}

export function WorksColumn({
  state,
  width,
  onOpenQueue,
  onOpenAsset,
  onOpenCompare,
  onOpenRelations,
  onOpenAssetsPage,
  onOpenJob,
  onReviewWithDirector,
  onVisionName,
}: WorksColumnProps) {
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [selectedAssetId, setSelectedAssetId] = useState<string | undefined>();
  const [compareMode, setCompareMode] = useState(false);
  const [comparePicked, setComparePicked] = useState<string[]>([]);
  const [masonryCols, setMasonryCols] = useState<number>(loadMasonryCols);
  const [displayLimit, setDisplayLimit] = useState(48);
  const [now, setNow] = useState(() => Date.now());
  const heroClickTimer = useRef<number | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const showImage = useImagePreview();

  useEffect(() => {
    try {
      localStorage.setItem(MASONRY_COLS_KEY, String(masonryCols));
    } catch {
      // Ignore storage errors.
    }
  }, [masonryCols]);

  useEffect(() => {
    return () => window.clearTimeout(heroClickTimer.current);
  }, []);

  const activeJobs = useMemo(
    () =>
      state.jobs
        .filter(job => ACTIVE_STATUSES.has(job.status))
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.jobs],
  );
  const attentionJobs = useMemo(
    () => state.jobs.filter(job => job.status === 'interrupted' || job.status === 'failed'),
    [state.jobs],
  );
  const latestJob: Job | undefined = useMemo(
    () => [...state.jobs].filter(job => !job.hidden).sort((a, b) => b.updatedAt - a.updatedAt)[0],
    [state.jobs],
  );

  useEffect(() => {
    if (activeJobs.length === 0) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeJobs.length]);

  const visibleAssetById = useMemo(
    () => new Map(state.assets.filter(a => !a.deletedAt).map(a => [a.id, a])),
    [state.assets],
  );

  const allCreations = useMemo(() => {
    return [...state.creations]
      .filter(c => visibleAssetById.has(c.assetId))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [state.creations, visibleAssetById]);

  const visibleCreations = useMemo(
    () => allCreations.slice(0, displayLimit),
    [allCreations, displayLimit],
  );

  const masonryColumns = useMemo(() => {
    const count = Math.max(1, masonryCols);
    const cols: Creation[][] = Array.from({length: count}, () => []);
    const heights = new Array<number>(count).fill(0);
    for (const creation of visibleCreations) {
      let best = 0;
      for (let i = 1; i < count; i++) {
        if (heights[i] < heights[best]) best = i;
      }
      cols[best].push(creation);
      const meta = visibleAssetById.get(creation.assetId);
      const ratio = meta?.width && meta?.height ? Math.min(2.4, Math.max(0.45, meta.height / meta.width)) : 1.25;
      heights[best] += ratio + 0.08;
    }
    return cols;
  }, [visibleCreations, masonryCols, visibleAssetById]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || displayLimit >= allCreations.length) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setDisplayLimit(prev => Math.min(prev + 48, allCreations.length));
        }
      },
      {root, rootMargin: '360px'},
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [displayLimit, allCreations.length]);

  const featured: Creation | undefined = useMemo(() => {
    if (selectedAssetId) {
      const matched = allCreations.find(c => c.assetId === selectedAssetId);
      if (matched) return matched;
    }
    return allCreations[0];
  }, [allCreations, selectedAssetId]);

  const featuredMeta = featured ? visibleAssetById.get(featured.assetId) : undefined;
  const latestActive = activeJobs[0];

  return (
    <section
      aria-label="作品区"
      style={{width}}
      className="shrink-0 h-full bg-surface flex flex-col min-w-0 overflow-hidden"
    >
      {/* Header + Task Status Strip */}
      <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--color-border)] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-primary">作品区</h2>
          <div className="flex items-center gap-2">
            {onOpenCompare && allCreations.length >= 2 && (
              compareMode ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={comparePicked.length < 2}
                    onClick={() => {
                      if (comparePicked.length >= 2) {
                        onOpenCompare(comparePicked);
                        setCompareMode(false);
                        setComparePicked([]);
                      }
                    }}
                    className="h-6 px-2 rounded-md bg-accent text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    对比 ({comparePicked.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCompareMode(false);
                      setComparePicked([]);
                    }}
                    className="h-6 px-1.5 rounded-md bg-muted text-[11px] text-secondary hover:text-primary cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCompareMode(true);
                    setComparePicked([]);
                  }}
                  title="选择 2~4 张作品进入 2K 并排选片对比台"
                  className="h-6 px-2 rounded-md bg-muted hover:bg-accent-muted text-[11px] text-secondary hover:text-accent inline-flex items-center gap-1 cursor-pointer"
                >
                  <Columns2 className="w-3 h-3" />
                  选片对比
                </button>
              )
            )}
            <label className="inline-flex items-center gap-1.5 text-[11px] text-secondary" title="调节瀑布流列数">
              <span>{masonryCols} 列</span>
              <input
                type="range"
                min={2}
                max={5}
                step={1}
                value={masonryCols}
                onChange={e => setMasonryCols(Number(e.target.value))}
                className="w-16 accent-[var(--color-accent)] cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={onOpenAssetsPage}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              全部作品 ({allCreations.length})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenQueue}
          className="w-full px-2.5 py-2 rounded-xl bg-muted hover:bg-accent-muted/70 border border-[var(--color-border)] flex items-center justify-between gap-2 transition cursor-pointer text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {latestActive ? (
              <Clock className="w-3.5 h-3.5 text-accent shrink-0 animate-pulse" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            )}
            <span className="text-xs text-primary truncate">
              {latestActive
                ? `${latestActive.stage || '正在执行'}（估算）`
                : attentionJobs.length > 0
                  ? `有 ${attentionJobs.length} 条任务待核对或失败`
                  : '任务队列空闲'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {activeJobs.length > 0 && <Badge variant="info" label={`进行中 ${activeJobs.length}`} />}
            {attentionJobs.length > 0 && <Badge variant="warning" label={`待处理 ${attentionJobs.length}`} />}
          </div>
        </button>

        {/* Dedicated Task Progress Bar */}
        <div
          aria-label="当前任务进度"
          className="px-2.5 py-2 rounded-xl bg-card border border-[var(--color-border)] space-y-2"
        >
          {activeJobs.length > 0 ? (
            <>
              {activeJobs.slice(0, 3).map(job => {
                const progress = jobProgress(job, now);
                const secs = Math.max(0, Math.round(progress.elapsedMs / 1000));
                const elapsed = secs >= 60 ? `${Math.floor(secs / 60)}分${secs % 60}秒` : `${secs}秒`;
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => onOpenJob(job.id)}
                    className="w-full text-left space-y-1 group cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-primary group-hover:text-accent truncate">
                        {job.stage || progress.phase}
                      </span>
                      <span className="text-secondary shrink-0 tabular-nums">
                        {progress.label} · {elapsed}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.value}
                      className="h-2 w-full rounded-full bg-muted overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#f43f8e] to-[#fb7185] transition-[width] duration-500 ease-out"
                        style={{width: `${Math.max(4, Math.min(100, progress.value))}%`}}
                      />
                    </div>
                  </button>
                );
              })}
              {activeJobs.length > 3 && (
                <button
                  type="button"
                  onClick={onOpenQueue}
                  className="w-full text-center text-[11px] text-accent hover:underline cursor-pointer"
                >
                  还有 {activeJobs.length - 3} 个任务进行中，点击查看全部
                </button>
              )}
            </>
          ) : latestJob ? (
            (() => {
              const progress = jobProgress(latestJob, latestJob.updatedAt);
              const isDone = latestJob.status === 'done';
              const isError = latestJob.status === 'failed' || latestJob.status === 'interrupted';
              return (
                <button
                  type="button"
                  onClick={() => onOpenJob(latestJob.id)}
                  className="w-full text-left space-y-1 group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-secondary group-hover:text-accent truncate">
                      最近任务 · {latestJob.stage || progress.phase}
                    </span>
                    <span className="text-secondary shrink-0 tabular-nums">
                      {isDone ? '100% · 已完成' : progress.label}
                    </span>
                  </div>
                  {isError && latestJob.error && (
                    <div className="text-[11px] text-rose-600 bg-rose-50/80 border border-rose-200 rounded-md px-2 py-1 break-words line-clamp-2">
                      {latestJob.error}
                    </div>
                  )}
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress.value}
                    className="h-1.5 w-full rounded-full bg-muted overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isDone ? 'bg-emerald-500' : isError ? 'bg-amber-400' : 'bg-[var(--color-border-emphasized)]'
                      }`}
                      style={{width: `${Math.max(0, Math.min(100, progress.value))}%`}}
                    />
                  </div>
                </button>
              );
            })()
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-secondary">
                <span>当前任务进度</span>
                <span className="tabular-nums">0% · 空闲</span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={0}
                className="h-1.5 w-full rounded-full bg-muted overflow-hidden"
              >
                <div className="h-full w-0 rounded-full bg-accent-bg" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Preview Stage */}
      <div className="p-3 border-b border-[var(--color-border)] shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-secondary truncate">
            {featuredMeta
              ? `${featuredMeta.name} · ${featuredMeta.width} × ${featuredMeta.height}`
              : '最新成片预览'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setFitMode(prev => (prev === 'contain' ? 'cover' : 'contain'))}
              title={fitMode === 'contain' ? '铺满预览' : '完整适应窗口'}
              className="h-6 px-2 rounded-md text-[11px] text-secondary hover:text-primary hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
            >
              {fitMode === 'contain' ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
              {fitMode === 'contain' ? '适应' : '铺满'}
            </button>
            {featured && (
              <>
                {onReviewWithDirector && (
                  <button
                    type="button"
                    onClick={() => onReviewWithDirector(featured.assetId)}
                    title="让导演助手看图复盘并给出微调或局改建议"
                    className="h-6 px-2 rounded-md text-[11px] font-medium text-secondary hover:text-accent hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    导演复盘
                  </button>
                )}
                {onVisionName && (
                  <button
                    type="button"
                    onClick={() => onVisionName(featured.assetId)}
                    title="用 Gemini CLI 看图自动起名与打标签"
                    className="h-6 px-2 rounded-md text-[11px] font-medium text-secondary hover:text-accent hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                  >
                    AI 命名
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenRelations(featured.assetId)}
                  className="h-6 px-2 rounded-md text-[11px] font-medium text-secondary hover:text-accent hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  关联素材
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAsset(featured.assetId)}
                  className="h-6 px-2 rounded-md text-[11px] font-medium text-accent bg-accent-muted hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  详情/修改
                </button>
              </>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-muted border border-[var(--color-border)] h-[360px] overflow-hidden relative flex items-center justify-center">
          {featured ? (
            <button
              type="button"
              onClick={() => {
                window.clearTimeout(heroClickTimer.current);
                heroClickTimer.current = window.setTimeout(() => {
                  onOpenAsset(featured.assetId);
                }, 220);
              }}
              onDoubleClick={event => {
                window.clearTimeout(heroClickTimer.current);
                showImage?.({
                  id: featured.assetId,
                  alt: featuredMeta?.name ?? '成片预览',
                  opener: event.currentTarget,
                });
              }}
              title="单击打开详情，双击放大查看原图"
              className="w-full h-full flex items-center justify-center cursor-pointer"
            >
              <AssetThumb
                assetId={featured.assetId}
                alt={featuredMeta?.name ?? '成片预览'}
                full
                className={`w-full h-full ${fitMode === 'contain' ? '!object-contain' : '!object-cover'}`}
              />
            </button>
          ) : (
            <div className="text-center space-y-1.5 text-secondary px-4">
              <ImageIcon className="w-7 h-7 mx-auto opacity-45" />
              <div className="text-xs font-medium">还没有生成成片</div>
              <div className="text-[11px] opacity-75">勾选左侧参考并点击「立即生成」后，成片会第一时间出现在这里</div>
            </div>
          )}
        </div>

        {featured && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-secondary">
            <span>{dateLabel(featured.createdAt)}</span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                label="查看任务"
                icon={<Sparkles className="w-3 h-3" />}
                onClick={() => onOpenJob(featured.jobId)}
              />
              <Button
                variant="secondary"
                size="sm"
                label="打开详情 / 改图"
                icon={<Paintbrush className="w-3 h-3" />}
                onClick={() => onOpenAsset(featured.assetId)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Uncropped Masonry Waterfall Grid (Unlimited Infinite Scroll) */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto yz-scroll p-3">
        {allCreations.length > 0 ? (
          <>
            <div
              className="grid gap-2 items-start"
              style={{gridTemplateColumns: `repeat(${masonryCols}, minmax(0, 1fr))`}}
            >
              {masonryColumns.map((col, colIndex) => (
                <div key={colIndex} className="flex flex-col gap-2 min-w-0">
                  {col.map(creation => {
                    const selected = featured?.assetId === creation.assetId;
                    const pickedIdx = comparePicked.indexOf(creation.assetId);
                    const meta = visibleAssetById.get(creation.assetId);
                    return (
                      <div
                        key={creation.id}
                        className="relative"
                        style={meta?.width && meta?.height ? {aspectRatio: `${meta.width} / ${meta.height}`} : undefined}
                      >
                        <InteractiveAssetTile
                          assetId={creation.assetId}
                          alt={meta?.name ?? '作品缩略图'}
                          selected={compareMode ? pickedIdx >= 0 : selected}
                          natural
                          className="yz-cv-card"
                          onSelect={id => {
                            if (compareMode) {
                              setComparePicked(prev =>
                                prev.includes(id)
                                  ? prev.filter(x => x !== id)
                                  : prev.length < 4
                                    ? [...prev, id]
                                    : prev,
                              );
                            } else {
                              setSelectedAssetId(id);
                            }
                          }}
                          onOpenDetail={id => onOpenAsset(id, allCreations.map(c => c.assetId))}
                        />
                        {compareMode && (
                          <span
                            className={`pointer-events-none absolute top-1.5 left-1.5 w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center border ${
                              pickedIdx >= 0
                                ? 'bg-accent text-white border-[var(--color-accent)]'
                                : 'bg-black/45 text-white border-white/60'
                            }`}
                          >
                            {pickedIdx >= 0 ? pickedIdx + 1 : <Check className="w-3 h-3 opacity-60" />}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            {visibleCreations.length < allCreations.length && (
              <div ref={sentinelRef} className="py-4 flex justify-center">
                <Button
                  variant="secondary"
                  size="sm"
                  label={`加载更多 (${visibleCreations.length} / ${allCreations.length})`}
                  onClick={() => setDisplayLimit(prev => Math.min(prev + 48, allCreations.length))}
                />
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-secondary">
            最近创作记录将显示在此处
          </div>
        )}
      </div>
    </section>
  );
}
