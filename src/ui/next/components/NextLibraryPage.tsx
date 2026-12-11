import {useCallback,useEffect,useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  Check,
  Heart,
  Layers,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {normalizeGenerationInputs} from '../../../shared/preparation';
import {listProfessionalDirectory} from '../../../shared/professional-directory';
import {
  professionalNavigationOperation,
  type ProfessionalLibraryDefinition,
  type ProfessionalLibraryDirectoryEntry,
  type ProfessionalLibraryIdentity,
} from '../../../shared/professional-navigation';
import {
  professionalReferenceUrl,
  referenceCategoryLabel,
  referenceForPreset,
} from '../../professional-reference-images';
import {getTransport} from '../state/transport';

export interface NextLibraryPageProps {
  state: AppState;
  hidden?: boolean;
  onRefresh: () => Promise<void>;
  onOpenConfigurator: (ownerId: string) => void;
  onRemoveOwner: (ownerId: string) => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextLibraryPage({
  state,
  hidden,
  onRefresh,
  onOpenConfigurator,
  onRemoveOwner,
  onNotify,
}: NextLibraryPageProps) {
  const [entries, setEntries] = useState<ProfessionalLibraryDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOwner, setSelectedOwner] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [definition, setDefinition] = useState<ProfessionalLibraryDefinition>();
  const [query, setQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<'all' | 'builtin' | 'custom'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [previewRef, setPreviewRef] = useState<{url: string; title: string} | undefined>();

  const staticMetaById = useMemo(
    () => new Map(listProfessionalDirectory().map(item => [item.id, item])),
    [],
  );

  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
  const adoptedMap = useMemo(
    () => new Map((inputs.parameters ?? []).map(block => [block.id, block])),
    [inputs.parameters],
  );

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getTransport().rpc<ProfessionalLibraryDirectoryEntry[]>(professionalNavigationOperation, {
        request: {op: 'list'},
      });
      const safe = Array.isArray(list) ? list : [];
      setEntries(safe);
      setSelectedOwner(prev => (prev && safe.some(e => e.library.owner === prev) ? prev : safe[0]?.library.owner ?? ''));
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '读取专业库目录失败', true);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    const unsub = getTransport().subscribe(() => {
      void loadDirectory();
    });
    return unsub;
  }, [loadDirectory]);

  const activeEntry = useMemo(
    () => entries.find(e => e.library.owner === selectedOwner) ?? entries[0],
    [entries, selectedOwner],
  );

  // Load full library definition for the right-hand detail inspector
  useEffect(() => {
    if (!activeEntry) return;
    let active = true;
    void getTransport()
      .rpc<ProfessionalLibraryDefinition>(professionalNavigationOperation, {
        request: {op: 'definition', library: activeEntry.library},
      })
      .then(res => {
        if (active) setDefinition(res);
      })
      .catch(() => {
        if (active) setDefinition(undefined);
      });
    return () => {
      active = false;
    };
  }, [activeEntry?.library.owner, activeEntry?.library.ownerRevision]);

  const groupedEntries = useMemo(() => {
    const groups = new Map<string, ProfessionalLibraryDirectoryEntry[]>();
    for (const entry of entries) {
      if (onlyFavorites && !entry.favorite && !entry.presets.some(p => p.favorite)) continue;
      const cat = staticMetaById.get(entry.library.owner)?.category ?? '其他专业库';
      const list = groups.get(cat) ?? [];
      list.push(entry);
      groups.set(cat, list);
    }
    return [...groups.entries()];
  }, [entries, onlyFavorites, staticMetaById]);

  const visiblePresets = useMemo(() => {
    if (!activeEntry) return [];
    const term = query.trim().toLowerCase();
    return activeEntry.presets.filter(preset => {
      if (onlyFavorites && !preset.favorite) return false;
      if (originFilter === 'builtin' && preset.custom) return false;
      if (originFilter === 'custom' && !preset.custom) return false;
      if (!term) return true;
      return (
        preset.name.toLowerCase().includes(term) ||
        preset.id.toLowerCase().includes(term) ||
        (preset.group ?? '').toLowerCase().includes(term)
      );
    });
  }, [activeEntry, query, onlyFavorites, originFilter]);

  const activePreset = useMemo(
    () => visiblePresets.find(p => p.id === selectedPresetId) ?? visiblePresets[0],
    [visiblePresets, selectedPresetId],
  );

  const activePresetDef = useMemo(() => {
    if (!activePreset || !definition?.definition?.presets) return undefined;
    return definition.definition.presets.find(p => p.id === activePreset.id);
  }, [activePreset, definition]);

  const activePresetRef =
    activeEntry && activePreset ? referenceForPreset(activeEntry.library, activePreset) : undefined;
  const activePresetFullUrl =
    activeEntry && activePreset && activePresetRef
      ? professionalReferenceUrl(activeEntry.library.owner, activePreset.id, 'full')
      : undefined;

  const toggleFavorite = async (library: ProfessionalLibraryIdentity, favorite: boolean, presetId?: string) => {
    const key = `fav:${library.owner}:${presetId ?? ''}`;
    setBusyKey(key);
    try {
      await getTransport().rpc(professionalNavigationOperation, {
        request: {op: 'favorite', library, ...(presetId ? {presetId} : {}), favorite},
      });
      await loadDirectory();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '更新收藏失败', true);
    } finally {
      setBusyKey('');
    }
  };

  const applyPreset = async (library: ProfessionalLibraryIdentity, presetId: string, presetName: string) => {
    const key = `apply:${library.owner}:${presetId}`;
    setBusyKey(key);
    try {
      await getTransport().rpc('professional.quickCombination', {
        picks: [{library, presetId}],
        expectedDraft: state.draft,
        expectedCharacter: state.prefs.quick.characterId,
        expectedReferenceVersion: state.referenceDraftVersion ?? '',
      });
      await onRefresh();
      onNotify(`已采用预设「${presetName}」到当前草稿`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '采用预设失败', true);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <section
      hidden={hidden}
      aria-label="专业库"
      className={`flex-1 min-h-0 flex overflow-hidden bg-body ${hidden ? 'hidden' : ''}`}
    >
      {/* Left Column: Grouped 14-Library Directory */}
      <aside className="w-[240px] shrink-0 h-full bg-surface border-r border-[var(--color-border)] flex flex-col overflow-hidden">
        <div className="p-3 border-b border-[var(--color-border)] space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-primary">专业库</h2>
              <Badge variant="neutral" label={`${entries.length}`} />
            </div>
            <button
              type="button"
              onClick={() => void loadDirectory()}
              title="刷新专业库"
              className="w-7 h-7 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyFavorites}
              onChange={e => setOnlyFavorites(e.target.checked)}
              className="accent-[var(--color-accent)]"
            />
            <span>仅看已收藏</span>
          </label>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-2.5 space-y-3">
          {groupedEntries.map(([category, items]) => (
            <div key={category} className="space-y-1">
              <div className="px-2 text-[11px] font-semibold text-secondary">{category}</div>
              {items.map(entry => {
                const active = activeEntry?.library.owner === entry.library.owner;
                const adopted = adoptedMap.has(entry.library.owner);
                return (
                  <button
                    key={entry.library.owner}
                    type="button"
                    onClick={() => {
                      setSelectedOwner(entry.library.owner);
                      setSelectedPresetId('');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left transition cursor-pointer flex items-center justify-between gap-1.5 ${
                      active
                        ? 'bg-accent-muted text-accent font-semibold'
                        : 'text-primary hover:bg-muted'
                    }`}
                  >
                    <span className="text-xs truncate">{entry.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {adopted && (
                        <span className="px-1.5 py-0.2 rounded bg-accent-bg text-on-accent text-[10px] font-semibold">
                          用
                        </span>
                      )}
                      <span className="text-[10px] text-secondary tabular-nums">{entry.presets.length}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </aside>

      {/* Center Column: 5-Column Uncropped Portrait Preset Comparison Wall */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 bg-surface border-b border-[var(--color-border)] flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="text-sm font-semibold text-primary">{activeEntry?.name ?? '专业库'}</span>
          <div className="relative flex-1 min-w-[180px] max-w-[320px]">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="搜索预设名称或编号…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-[var(--color-border)]">
            {(
              [
                {id: 'all', label: '全部'},
                {id: 'builtin', label: '系统默认'},
                {id: 'custom', label: '自定义'},
              ] as const
            ).map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOriginFilter(item.id)}
                className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  originFilter === item.id
                    ? 'bg-surface text-accent shadow-xs font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="ml-auto text-xs text-secondary tabular-nums">共 {visiblePresets.length} 项</span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4">
          {!activeEntry ? (
            <div className="h-full flex items-center justify-center text-xs text-secondary">
              {loading ? '正在读取专业库目录…' : '暂无专业库数据'}
            </div>
          ) : visiblePresets.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-secondary">
              <span>当前筛选下没有预设</span>
              <Button
                variant="secondary"
                size="sm"
                label="打开专业配置器自由配置"
                onClick={() => onOpenConfigurator(activeEntry.library.owner)}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {visiblePresets.map(preset => {
                const isSelected = activePreset?.id === preset.id;
                const applying = busyKey === `apply:${activeEntry.library.owner}:${preset.id}`;
                const refMeta = referenceForPreset(activeEntry.library, preset);
                const thumbUrl = refMeta
                  ? professionalReferenceUrl(activeEntry.library.owner, preset.id, 'thumb')
                  : undefined;
                const fullUrl = refMeta
                  ? professionalReferenceUrl(activeEntry.library.owner, preset.id, 'full')
                  : undefined;

                return (
                  <article
                    key={preset.id}
                    onClick={() => setSelectedPresetId(preset.id)}
                    onDoubleClick={() => {
                      if (fullUrl || thumbUrl) {
                        setPreviewRef({
                          url: fullUrl ?? thumbUrl!,
                          title: `${activeEntry.name} · ${preset.name}`,
                        });
                      }
                    }}
                    className={`group rounded-xl overflow-hidden bg-card border-2 transition cursor-pointer flex flex-col relative ${
                      isSelected
                        ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30 shadow-sm'
                        : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                    }`}
                  >
                    {thumbUrl ? (
                      <div className="aspect-[3/4] w-full bg-muted relative overflow-hidden">
                        <img
                          src={thumbUrl}
                          alt={preset.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="p-4 bg-muted/50 border-b border-[var(--color-border)] flex items-center justify-between">
                        <span className="text-[11px] font-mono text-secondary">{preset.id}</span>
                        {preset.group && <Badge variant="neutral" label={preset.group} />}
                      </div>
                    )}

                    {/* Top-Right Quick Favorite & Quick Apply Overlay */}
                    <div className="absolute top-2 right-2 flex flex-col gap-1">
                      <button
                        type="button"
                        title={preset.favorite ? '取消收藏' : '收藏预设'}
                        onClick={e => {
                          e.stopPropagation();
                          void toggleFavorite(activeEntry.library, !preset.favorite, preset.id);
                        }}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                          preset.favorite
                            ? 'bg-[var(--color-accent)] text-white shadow'
                            : 'bg-black/45 hover:bg-black/65 text-white opacity-80 group-hover:opacity-100'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${preset.favorite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        title="快捷应用到当前草稿"
                        onClick={e => {
                          e.stopPropagation();
                          void applyPreset(activeEntry.library, preset.id, preset.name);
                        }}
                        className="w-7 h-7 rounded-lg bg-black/45 hover:bg-[var(--color-accent)] text-white flex items-center justify-center opacity-80 group-hover:opacity-100 transition cursor-pointer"
                      >
                        {applying ? <Sparkles className="w-3.5 h-3.5 animate-pulse" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="p-2.5 space-y-0.5">
                      <div className="text-xs font-semibold text-primary truncate">{preset.name}</div>
                      <div className="text-[10px] text-secondary truncate">
                        {activeEntry.name}
                        {refMeta?.category
                          ? ` · ${referenceCategoryLabel(activeEntry.library.owner, refMeta.category)}`
                          : ''}
                        {' · '}
                        {preset.id}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Permanent Preset Detail Inspector + Bottom Configurator CTA */}
      <aside
        aria-label="专业库详情"
        className="w-[340px] shrink-0 h-full bg-surface border-l border-[var(--color-border)] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-primary">详情</span>
          {activeEntry && adoptedMap.has(activeEntry.library.owner) && (
            <button
              type="button"
              onClick={() => void onRemoveOwner(activeEntry.library.owner)}
              className="text-[11px] text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              从草稿停用
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4 space-y-4">
          {activePreset && activeEntry ? (
            <>
              {activePresetFullUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewRef({
                      url: activePresetFullUrl,
                      title: `${activeEntry.name} · ${activePreset.name}`,
                    })
                  }
                  title="点击放大高清对比图"
                  className="w-full rounded-xl bg-muted border border-[var(--color-border)] h-[260px] overflow-hidden flex items-center justify-center cursor-zoom-in"
                >
                  <img
                    src={activePresetFullUrl}
                    alt={activePreset.name}
                    className="w-full h-full object-contain"
                  />
                </button>
              )}

              <div className="space-y-1">
                <h3 className="text-base font-semibold text-primary">{activePreset.name}</h3>
                <div className="text-xs text-secondary">
                  {activeEntry.name}
                  {activePresetRef?.category
                    ? ` · ${referenceCategoryLabel(activeEntry.library.owner, activePresetRef.category)}`
                    : ''}{' '}
                  · {activePreset.id}
                </div>
                <div className="text-[11px] text-secondary">
                  版本 v{activeEntry.library.libraryVersion} · 修订 {activeEntry.library.ownerRevision}
                </div>
              </div>

              {activePresetDef?.description && (
                <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-1">
                  <div className="text-[11px] font-semibold text-accent">预设说明</div>
                  <p className="text-xs text-primary leading-relaxed whitespace-pre-wrap">
                    {activePresetDef.description}
                  </p>
                </div>
              )}

              <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-secondary">所属专业库</span>
                  <span className="text-primary font-medium">{activeEntry.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-secondary">参数字段数</span>
                  <span className="text-primary tabular-nums">{activeEntry.fields.length} 项</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-secondary">库内预设数</span>
                  <span className="text-primary tabular-nums">{activeEntry.presets.length} 套</span>
                </div>
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-xs text-secondary">在中间选择一项预设查看详情</div>
          )}
        </div>

        {/* Sticky Bottom Action Bar (matching original screenshot) */}
        {activeEntry && (
          <div className="p-3 border-t border-[var(--color-border)] bg-card space-y-2 shrink-0">
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                size="md"
                label="打开专业配置器"
                icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                onClick={() => onOpenConfigurator(activeEntry.library.owner)}
              />
              {activePreset && (
                <Button
                  variant="secondary"
                  size="md"
                  label="快捷应用"
                  icon={<Check className="w-3.5 h-3.5" />}
                  isDisabled={Boolean(busyKey)}
                  onClick={() => void applyPreset(activeEntry.library, activePreset.id, activePreset.name)}
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              {activePreset && (
                <button
                  type="button"
                  onClick={() => void toggleFavorite(activeEntry.library, !activePreset.favorite, activePreset.id)}
                  className="text-secondary hover:text-accent cursor-pointer"
                >
                  {activePreset.favorite ? '★ 已收藏预设' : '☆ 收藏预设'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void toggleFavorite(activeEntry.library, !activeEntry.favorite)}
                className="text-secondary hover:text-accent cursor-pointer ml-auto"
              >
                {activeEntry.favorite ? '★ 已收藏专业库' : '☆ 收藏专业库'}
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Fullscreen Comparison Reference Preview */}
      {previewRef && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex flex-col p-5"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setPreviewRef(undefined);
          }}
        >
          <div className="flex items-center justify-between text-white pb-3 shrink-0">
            <span className="text-sm font-semibold">{previewRef.title}</span>
            <button
              type="button"
              onClick={() => setPreviewRef(undefined)}
              className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
            <img
              src={previewRef.url}
              alt={previewRef.title}
              className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
            />
          </div>
        </div>
      )}
    </section>
  );
}
