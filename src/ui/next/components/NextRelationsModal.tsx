import {useEffect,useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Check,ExternalLink,Link2,Search,Sparkles,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {assetRelationsOperation,type AssetRelation} from '../../../shared/asset-relations';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {useImagePreview} from '../../ImagePreview';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

type Direction = 'all' | 'produced' | 'used' | 'source';

const DIRECTIONS: {id: Direction; label: string}[] = [
  {id: 'all', label: '全部关联'},
  {id: 'produced', label: '由此产出'},
  {id: 'used', label: '使用此素材'},
  {id: 'source', label: '此素材来源'},
];

function directionOf(row: AssetRelation): Exclude<Direction, 'all'> {
  if (row.direction === 'input') return 'source';
  if (row.relation === 'generation' || row.relation === 'continuation') return 'used';
  return 'produced';
}

export interface NextRelationsModalProps {
  state: AppState;
  assetId: string;
  onClose: () => void;
  onChangeSubject: (assetId: string) => void;
  onOpenAsset: (assetId: string) => void;
  onOpenJob: (jobId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextRelationsModal({
  state,
  assetId,
  onClose,
  onChangeSubject,
  onOpenAsset,
  onOpenJob,
  onRefresh,
  onNotify,
}: NextRelationsModalProps) {
  const showImage = useImagePreview();
  const [rows, setRows] = useState<AssetRelation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [direction, setDirection] = useState<Direction>('all');
  const [query, setQuery] = useState('');
  const [staged, setStaged] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);

  const subject = useMemo(
    () => state.assets.find(a => a.id === assetId && !a.deletedAt),
    [state.assets, assetId],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setStaged([]);
    void getTransport()
      .rpc<AssetRelation[]>(assetRelationsOperation, {id: assetId})
      .then(result => {
        if (!active) return;
        setRows(Array.isArray(result) ? result : []);
      })
      .catch(reason => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : '读取关联素材失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assetId]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter(row => {
      if (direction !== 'all' && directionOf(row) !== direction) return false;
      if (!term) return true;
      return [row.related.title, row.purpose, row.detail, row.task?.title]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [rows, direction, query]);

  const handleQuickApply = async (ids: string[]) => {
    if (!ids.length || applying) return;
    setApplying(true);
    try {
      const res = await getTransport().rpc<{count?: number; destinations?: string[]}>('asset.quickApply', {
        ids,
        ...(state.referenceDraftVersion ? {expectedReferenceVersion: state.referenceDraftVersion} : {}),
      });
      await onRefresh();
      const dest = res?.destinations?.length ? `（${res.destinations.join('、')}）` : '';
      onNotify(`已快速应用 ${res?.count ?? ids.length} 项素材到当前工作台${dest}`);
      setStaged([]);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '快速应用失败', true);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="关联素材"
        className="w-[min(1260px,94vw)] h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {subject && (
              <AssetThumb
                assetId={subject.id}
                alt={subject.name}
                className="w-9 h-9 rounded-lg shrink-0 border border-[var(--color-border)]"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-accent shrink-0" />
                <h2 className="text-sm font-semibold text-primary truncate">
                  关联素材 · {subject?.name ?? assetId}
                </h2>
                <Badge variant="neutral" label={`${rows.length} 项`} />
              </div>
              <p className="text-[11px] text-secondary">
                查看这张图片的上下游来源、派生作品、拆解/白模及分类反推结果
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {staged.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                label={applying ? '应用中…' : `一键应用所选 (${staged.length})`}
                icon={<Sparkles className="w-3.5 h-3.5" />}
                isDisabled={applying}
                onClick={() => void handleQuickApply(staged)}
              />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭关联素材"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Filter Bar */}
        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-surface flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-[var(--color-border)]">
            {DIRECTIONS.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDirection(item.id)}
                className={`h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer ${
                  direction === item.id
                    ? 'bg-surface text-accent shadow-xs font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-[320px] ml-auto">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="筛选用途、标题或任务…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4 bg-body">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-secondary">正在读取关联关系…</div>
          ) : error ? (
            <div className="h-full flex items-center justify-center text-xs text-rose-600">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-secondary">
              当前筛选下没有关联记录
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filtered.map((row, idx) => {
                const isAsset = row.related.kind === 'asset';
                const relatedAsset = isAsset
                  ? state.assets.find(a => a.id === row.related.id && !a.deletedAt)
                  : undefined;
                const canQuickApply =
                  relatedAsset && (!isClassifiedAsset(relatedAsset) || Boolean(relatedAsset.classifiedReferenceCollection));
                const checked = relatedAsset ? staged.includes(relatedAsset.id) : false;

                return (
                  <div
                    key={`${row.related.kind}-${row.related.id}-${idx}`}
                    className={`rounded-2xl bg-card border overflow-hidden flex flex-col transition ${
                      checked
                        ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30'
                        : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                    }`}
                  >
                    {relatedAsset && (
                      <div className="aspect-[4/3] w-full bg-muted relative overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onOpenAsset(relatedAsset.id)}
                          onDoubleClick={e =>
                            showImage?.({id: relatedAsset.id, alt: relatedAsset.name, opener: e.currentTarget})
                          }
                          className="w-full h-full cursor-pointer"
                        >
                          <AssetThumb
                            assetId={relatedAsset.id}
                            alt={relatedAsset.name}
                            fit="contain"
                            className="w-full h-full"
                          />
                        </button>
                        {canQuickApply && (
                          <button
                            type="button"
                            onClick={() =>
                              setStaged(prev =>
                                prev.includes(relatedAsset.id)
                                  ? prev.filter(id => id !== relatedAsset.id)
                                  : [...prev, relatedAsset.id],
                              )
                            }
                            className={`absolute top-2 left-2 w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer ${
                              checked
                                ? 'bg-accent-bg border-[var(--color-accent)] text-on-accent'
                                : 'bg-black/45 border-white/60 text-white'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="info" label={row.purpose || row.relation} />
                          <span className="text-[10px] text-secondary">
                            {directionOf(row) === 'source'
                              ? '来源'
                              : directionOf(row) === 'used'
                                ? '使用'
                                : '产出'}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-primary truncate">
                          {row.related.title || relatedAsset?.name || row.related.id}
                        </div>
                        {row.detail && <p className="text-[11px] text-secondary line-clamp-2">{row.detail}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--color-border)]">
                        {relatedAsset && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenAsset(relatedAsset.id)}
                              className="text-[11px] text-accent hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              详情
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeSubject(relatedAsset.id)}
                              className="text-[11px] text-secondary hover:text-primary cursor-pointer"
                            >
                              以它为中心
                            </button>
                            {canQuickApply && (
                              <button
                                type="button"
                                disabled={applying}
                                onClick={() => void handleQuickApply([relatedAsset.id])}
                                className="ml-auto text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                              >
                                快速应用
                              </button>
                            )}
                          </>
                        )}
                        {row.task?.kind === 'job' && (
                          <button
                            type="button"
                            onClick={() => onOpenJob(row.task!.id)}
                            className="text-[11px] text-secondary hover:text-accent cursor-pointer"
                          >
                            查看任务
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
