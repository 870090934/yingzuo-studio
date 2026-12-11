import {useEffect,useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {ExternalLink,Search,X} from 'lucide-react';

const POSEWARE_GROUPS = [
  {
    title: '姿态',
    entries: [
      {id: 'pose', name: '姿势'},
      {id: 'depth', name: '深度姿势'},
    ],
  },
  {
    title: '服饰',
    entries: [
      {id: 'costume', name: '服装'},
      {id: 'anime', name: '动画服装'},
      {id: 'dyn', name: '历代服饰'},
    ],
  },
  {
    title: '人物造型',
    entries: [
      {id: 'portrait', name: '人像'},
      {id: 'expr', name: '表情'},
      {id: 'hair', name: '发型'},
    ],
  },
  {
    title: '环境与物件',
    entries: [
      {id: 'scene', name: '场景'},
      {id: 'light', name: '光影'},
      {id: 'prop', name: '道具'},
      {id: 'furn', name: '家具'},
    ],
  },
] as const;

const IMAGE_ORIGINS = new Set([
  'https://posewear.pages.dev',
  'https://pwimg.0vo.pro',
  'https://charadb-2fi.pages.dev',
]);

interface PosewareView {
  label?: string;
  thumb: string;
  display: string;
}

interface PosewareRow {
  id: string;
  name: string;
  tags?: string[];
  size?: [number, number];
  views: PosewareView[];
}

interface PosewareCatalogue {
  items?: PosewareRow[];
  rows?: PosewareRow[];
}

function safeImageUrl(input?: string): string | undefined {
  if (!input) return undefined;
  try {
    const url = new URL(input);
    return IMAGE_ORIGINS.has(url.origin) && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export interface NextPosewareModalProps {
  onClose: () => void;
}

export function NextPosewareModal({onClose}: NextPosewareModalProps) {
  const [categoryId, setCategoryId] = useState<string>('pose');
  const [rows, setRows] = useState<PosewareRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(36);
  const [selectedId, setSelectedId] = useState<string>();
  const [viewIndex, setViewIndex] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    setLimit(36);
    setViewIndex(0);
    fetch(new URL(`poseware-catalogue/${categoryId}.json`, location.href))
      .then(async res => {
        if (!res.ok) throw new Error('目录文件暂时不可读');
        return (await res.json()) as PosewareCatalogue | PosewareRow[];
      })
      .then(data => {
        if (!live) return;
        const list = Array.isArray(data) ? data : data.items ?? data.rows ?? [];
        setRows(list);
        setSelectedId(list[0]?.id);
      })
      .catch(reason => {
        if (live) setError(reason instanceof Error ? reason.message : '加载 POSEWARE 目录失败');
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [categoryId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      row =>
        row.name.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q) ||
        (row.tags ?? []).some(t => t.toLowerCase().includes(q)),
    );
  }, [rows, query]);

  const visible = filtered.slice(0, limit);
  const selectedRow = filtered.find(r => r.id === selectedId) ?? visible[0];
  const activeView = selectedRow?.views[viewIndex] ?? selectedRow?.views[0];
  const activeUrl = safeImageUrl(activeView?.display ?? activeView?.thumb);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="POSEWARE 参考图库"
        className="w-[min(1480px,96vw)] h-[90dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-primary">POSEWARE 参考图库</h2>
            <Badge variant="info" label={`${filtered.length} 项`} />
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setLimit(36);
                }}
                placeholder="搜索名称、编号或标签…"
                className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="返回资产页"
              className="h-8 px-3 rounded-lg bg-muted hover:bg-accent-muted text-xs font-medium text-primary hover:text-accent border border-[var(--color-border)] inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              返回资产页
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)_340px] overflow-hidden">
          {/* Left: Category Tree */}
          <aside className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-3 space-y-3 bg-surface">
            {POSEWARE_GROUPS.map(group => (
              <div key={group.title} className="space-y-1">
                <div className="px-2 text-[11px] font-semibold text-secondary">{group.title}</div>
                <div className="space-y-0.5">
                  {group.entries.map(entry => {
                    const active = categoryId === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setCategoryId(entry.id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs transition cursor-pointer ${
                          active
                            ? 'bg-accent-muted text-accent font-semibold border border-[var(--color-border-emphasized)]'
                            : 'text-primary hover:bg-muted'
                        }`}
                      >
                        {entry.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          {/* Center: Paginated Grid */}
          <div className="h-full overflow-y-auto yz-scroll p-4 bg-body">
            {loading ? (
              <div className="h-48 flex items-center justify-center text-xs text-secondary">正在读取目录…</div>
            ) : error ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-600">{error}</div>
            ) : visible.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-secondary">没有匹配的参考素材</div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                  {visible.map(row => {
                    const thumb = safeImageUrl(row.views[0]?.thumb ?? row.views[0]?.display);
                    const active = selectedRow?.id === row.id;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(row.id);
                          setViewIndex(0);
                        }}
                        className={`rounded-xl overflow-hidden bg-card border text-left transition cursor-pointer flex flex-col ${
                          active
                            ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
                            : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                        }`}
                      >
                        <div className="aspect-[3/4] bg-muted overflow-hidden flex items-center justify-center">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={row.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span className="text-[10px] text-secondary">无预览</span>
                          )}
                        </div>
                        <div className="px-2 py-1.5 border-t border-[var(--color-border)]">
                          <div className="text-[11px] font-medium text-primary truncate">{row.name}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {limit < filtered.length && (
                  <div className="pt-4 flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      label={`加载更多（${visible.length} / ${filtered.length}）`}
                      onClick={() => setLimit(prev => prev + 36)}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Detail & Variant Switcher */}
          <aside className="h-full overflow-y-auto yz-scroll border-l border-[var(--color-border)] p-4 space-y-3 bg-surface">
            {selectedRow ? (
              <>
                <div className="text-xs font-semibold text-primary">{selectedRow.name}</div>
                <div className="rounded-xl bg-muted border border-[var(--color-border)] aspect-[3/4] overflow-hidden flex items-center justify-center">
                  {activeUrl ? (
                    <img
                      src={activeUrl}
                      alt={selectedRow.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-secondary">无预览图</span>
                  )}
                </div>

                {selectedRow.views.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-secondary">
                      姿势 / 视角变体 ({selectedRow.views.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedRow.views.map((view, idx) => (
                        <button
                          key={`${selectedRow.id}-v-${idx}`}
                          type="button"
                          onClick={() => setViewIndex(idx)}
                          className={`px-2.5 py-1 rounded-lg border text-xs transition cursor-pointer ${
                            idx === viewIndex
                              ? 'bg-accent-muted border-[var(--color-accent)] text-accent font-semibold'
                              : 'bg-card border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                          }`}
                        >
                          {view.label || `视图 ${idx + 1}`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeUrl && (
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-card hover:bg-accent-muted border border-[var(--color-border)] text-xs text-primary hover:text-accent transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    打开来源原图
                  </a>
                )}
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-secondary">请选择左侧素材</div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
