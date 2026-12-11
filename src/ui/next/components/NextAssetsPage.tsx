import {useCallback,useEffect,useMemo,useRef,useState,type DragEvent} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  Check,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutPanelTop,
  Link2,
  Paintbrush,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {AppState,AssetMeta,Creation} from '../../../shared/types';
import {
  normalizeGenerationInputs,
  preparationNames,
  referenceAssetLibraries,
  selectedOtherReferences,
} from '../../../shared/preparation';
import {referenceCollectionIndex} from '../../../shared/asset-collections';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {historyIdentity} from '../../../shared/history-media';
import {legacyPreserveSelection,normalizePreserveSelection} from '../../../shared/requirements';
import {dateLabel,downloadAsset,upload} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {preparationReferences,type ImagePreparationKind} from '../../preparationReferences';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

type AssetFacet =
  | 'all'
  | 'works'
  | 'series'
  | 'references'
  | 'imports'
  | 'web'
  | 'favorites'
  | 'current'
  | 'trash';

const FACET_ITEMS: {id: AssetFacet; label: string}[] = [
  {id: 'all', label: '全部资料'},
  {id: 'works', label: '作品'},
  {id: 'series', label: '系列'},
  {id: 'references', label: '参考'},
  {id: 'imports', label: '本地导入'},
  {id: 'web', label: '网页采集'},
  {id: 'favorites', label: '收藏'},
  {id: 'current', label: '当前稿引用'},
  {id: 'trash', label: '回收站'},
];

const KIND_NAMES: Record<AssetMeta['kind'], string> = {
  source: '素材',
  result: '作品',
  portrait: '人物三视图',
};

const COLS_STORAGE_KEY = 'yingzuo.next.assets.columns';
const PAGE_SIZE = 48;

function loadColumns(): number {
  try {
    const n = Number(localStorage.getItem(COLS_STORAGE_KEY));
    if (n >= 3 && n <= 8) return Math.round(n);
  } catch {
    // Ignore storage errors.
  }
  return 6;
}

function localSource(asset: AssetMeta): boolean {
  return asset.kind === 'source' && !asset.sourceUrl && !asset.pageUrl;
}

function splitTags(text: string): string[] {
  return [...new Set(text.split(/[,，、;\n]+/).map(s => s.trim()).filter(Boolean))];
}

function matchesFacet(
  facet: AssetFacet,
  asset: AssetMeta,
  creation: Creation | undefined,
  preparation: ImagePreparationKind | undefined,
  currentRefs: ReadonlySet<string>,
): boolean {
  switch (facet) {
    case 'works':
      return Boolean(creation && !creation.snapshot.preparation);
    case 'series':
      return Boolean(
        creation &&
          !creation.snapshot.preparation &&
          (creation.snapshot.batch === 'series' || creation.snapshot.storyboard),
      );
    case 'references':
      return asset.kind === 'portrait' || Boolean(preparation) || isClassifiedAsset(asset);
    case 'imports':
      return localSource(asset);
    case 'web':
      return Boolean(asset.sourceUrl || asset.pageUrl);
    case 'favorites':
      return asset.favorite;
    case 'current':
      return currentRefs.has(asset.id);
    default:
      return true;
  }
}

export interface NextAssetsPageProps {
  state: AppState;
  hidden?: boolean;
  onRefresh: () => Promise<void>;
  onOpenAsset: (assetId: string, orderedIds?: string[]) => void;
  onOpenCompare?: (ids: string[]) => void;
  onOpenRelations: (assetId: string) => void;
  onOpenContinue?: (creation: Creation, mode: 'continue' | 'edit') => void;
  onOpenColorStudio?: (assetId: string) => void;
  onUseAsSource: (assetId: string) => Promise<void>;
  onOpenLegacyAssets: () => void;
  onNotify: (message: string, error?: boolean) => void;
}

interface LazyAssetCardProps {
  asset: AssetMeta;
  roleLabel: string;
  eager?: boolean;
  scrollRoot?: HTMLElement | null;
  isSelected: boolean;
  isChecked: boolean;
  isCurrentRef: boolean;
  isClassified: boolean;
  highRes: boolean;
  fixedAspect?: boolean;
  busy: boolean;
  onSelect: (id: string) => void;
  onOpenDetail: (id: string) => void;
  onOpenRelations: (id: string) => void;
  onToggleCheck: (id: string) => void;
  onToggleFavorite: (asset: AssetMeta) => void;
}

function LazyAssetCard({
  asset,
  roleLabel,
  eager = false,
  scrollRoot,
  isSelected,
  isChecked,
  isCurrentRef,
  isClassified,
  highRes,
  fixedAspect = false,
  busy,
  onSelect,
  onOpenDetail,
  onOpenRelations,
  onToggleCheck,
  onToggleFavorite,
}: LazyAssetCardProps) {
  const showImage = useImagePreview();
  const cardRef = useRef<HTMLElement>(null);
  const clickTimer = useRef<number | undefined>(undefined);
  const [visible, setVisible] = useState(eager);

  useEffect(() => {
    if (eager) {
      setVisible(true);
      return;
    }
    const el = cardRef.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      {root: scrollRoot ?? null, rootMargin: '360px'},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [eager, scrollRoot, visible]);

  useEffect(() => () => window.clearTimeout(clickTimer.current), []);

  const aspectRatio = fixedAspect
    ? '3 / 4'
    : asset.width > 0 && asset.height > 0
      ? `${asset.width} / ${asset.height}`
      : '3 / 4';

  return (
    <article
      ref={cardRef}
      data-asset-id={asset.id}
      className={`group break-inside-avoid mb-3 rounded-xl overflow-hidden bg-card border transition relative ${
        isSelected || isChecked
          ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/35 shadow-sm'
          : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = window.setTimeout(() => {
            if (isSelected) {
              onOpenDetail(asset.id);
            } else {
              onSelect(asset.id);
            }
          }, 210);
        }}
        onDoubleClick={event => {
          window.clearTimeout(clickTimer.current);
          showImage?.({
            id: asset.id,
            alt: asset.name,
            opener: event.currentTarget,
          });
        }}
        title={isSelected ? '再次点击查看详情 · 双击放大原图' : '单击选中 · 再次点击详情 · 双击放大'}
        className="w-full block text-left cursor-pointer focus:outline-none"
      >
        <div className="w-full bg-muted relative overflow-hidden" style={{aspectRatio}}>
          {visible ? (
            <AssetThumb
              assetId={asset.id}
              alt={asset.name}
              full={highRes && !isClassified}
              fit="contain"
              className="w-full h-full"
            />
          ) : (
            <div className="w-full h-full bg-muted/80" />
          )}
        </div>
      </button>

      {/* Top-Left Multi-Select Checkbox */}
      <button
        type="button"
        aria-label={isChecked ? `取消勾选 ${asset.name}` : `勾选 ${asset.name}`}
        onClick={event => {
          event.stopPropagation();
          onToggleCheck(asset.id);
        }}
        className={`absolute top-2 left-2 w-6 h-6 rounded-md border flex items-center justify-center transition cursor-pointer ${
          isChecked
            ? 'bg-accent-bg border-[var(--color-accent)] text-on-accent opacity-100'
            : 'bg-black/45 border-white/60 text-white opacity-0 group-hover:opacity-100'
        }`}
      >
        {isChecked && <Check className="w-3.5 h-3.5" />}
      </button>

      {/* Top-Right Favorite & Relations Quick Actions */}
      <div className="absolute top-2 right-2 flex items-center gap-1">
        {!asset.deletedAt && (
          <button
            type="button"
            title="关联素材"
            onClick={event => {
              event.stopPropagation();
              onOpenRelations(asset.id);
            }}
            className="w-6 h-6 rounded-md bg-black/45 hover:bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          title={asset.favorite ? '取消收藏' : '收藏'}
          onClick={event => {
            event.stopPropagation();
            onToggleFavorite(asset);
          }}
          className={`w-6 h-6 rounded-md flex items-center justify-center transition cursor-pointer ${
            asset.favorite
              ? 'bg-[var(--color-accent)] text-white opacity-100'
              : 'bg-black/45 hover:bg-black/65 text-white opacity-0 group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${asset.favorite ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Bottom Caption */}
      <div className="px-2.5 py-2 space-y-1">
        <div className="text-xs font-medium text-primary truncate">{asset.name}</div>
        <div className="flex items-center justify-between gap-1 text-[10px] text-secondary">
          <span className="truncate">
            {roleLabel} · {asset.width}×{asset.height}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {isCurrentRef && (
              <span className="px-1.5 py-0.2 rounded bg-accent-muted text-accent font-medium">引用中</span>
            )}
            {isClassified && (
              <span className="px-1.5 py-0.2 rounded bg-muted text-secondary">分类</span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function NextAssetsPage({
  state,
  hidden,
  onRefresh,
  onOpenAsset,
  onOpenCompare,
  onOpenRelations,
  onOpenContinue,
  onOpenColorStudio,
  onUseAsSource,
  onOpenLegacyAssets,
  onNotify,
}: NextAssetsPageProps) {
  const showImage = useImagePreview();
  const [facet, setFacet] = useState<AssetFacet>('all');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [character, setCharacter] = useState('all');
  const [collection, setCollection] = useState('all');
  const [sort, setSort] = useState<'最新' | '名称' | '大小'>('最新');
  const [columns, setColumns] = useState<number>(loadColumns);
  const [layoutMode, setLayoutMode] = useState<'grid' | 'masonry'>(() => {
    try {
      return localStorage.getItem('yingzuo.next.assets.layout') === 'masonry' ? 'masonry' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const toggleLayoutMode = () => {
    setLayoutMode(prev => {
      const next = prev === 'grid' ? 'masonry' : 'grid';
      try {
        localStorage.setItem('yingzuo.next.assets.layout', next);
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [assignCollection, setAssignCollection] = useState('');
  const [busy, setBusy] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [editCollection, setEditCollection] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editingMeta, setEditingMeta] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [showAllTags, setShowAllTags] = useState(false);
  const [batchNaming, setBatchNaming] = useState<{done: number; total: number; skipped: number} | null>(null);
  const batchStopRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(COLS_STORAGE_KEY, String(columns));
    } catch {
      // Ignore storage errors.
    }
  }, [columns]);

  const currentReferenceIds = useMemo(() => {
    const ids = new Set<string>();
    const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
    if (state.draft.sourceId) ids.add(state.draft.sourceId);
    for (const id of inputs.extraSourceIds ?? []) ids.add(id);
    if (inputs.whiteId) ids.add(inputs.whiteId);
    for (const id of inputs.extraWhiteIds ?? []) ids.add(id);
    if (inputs.sketchId) ids.add(inputs.sketchId);
    if (inputs.decomposeId) ids.add(inputs.decomposeId);
    for (const id of inputs.extraDecomposeIds ?? []) ids.add(id);
    if (inputs.depthId) ids.add(inputs.depthId);
    for (const group of selectedOtherReferences(inputs)) {
      for (const id of group.assetIds) ids.add(id);
    }
    return ids;
  }, [state.draft, state.prefs.quick]);

  const creationsById = useMemo(() => new Map(state.creations.map(c => [c.id, c])), [state.creations]);
  const preparationsById = useMemo(
    () => new Map(preparationReferences(state).map(entry => [entry.asset.id, entry.kind])),
    [state.assets, state.creations, state.jobs],
  );

  const creationFor = useCallback(
    (asset: AssetMeta) => {
      const creation = asset.creationId ? creationsById.get(asset.creationId) : undefined;
      return creation?.assetId === asset.id && creation.snapshot ? creation : undefined;
    },
    [creationsById],
  );

  const collectionAliases = useMemo(
    () => referenceCollectionIndex(state.prefs.referenceLibraries),
    [state.prefs.referenceLibraries],
  );
  const canonicalCollection = useCallback(
    (name?: string) => (name ? collectionAliases.get(name) ?? name : ''),
    [collectionAliases],
  );

  const assetBelongsToCollection = useCallback(
    (asset: AssetMeta, targetCollection: string, prep?: ImagePreparationKind) => {
      const target = canonicalCollection(targetCollection);
      if (!target) return false;
      if (canonicalCollection(asset.classifiedReferenceCollection) === target) return true;
      const primary = asset.collection || (prep ? referenceAssetLibraries[prep] : '');
      if (canonicalCollection(primary) === target) return true;
      if (asset.directorReferenceCollections?.some(name => canonicalCollection(name) === target)) return true;
      return false;
    },
    [canonicalCollection],
  );

  const {collections, collectionCounts} = useMemo(() => {
    const names = new Set<string>([
      ...Object.values(referenceAssetLibraries).map(name => canonicalCollection(name)),
      ...(state.prefs.referenceLibraries ?? []).map(name => canonicalCollection(name)),
    ]);
    for (const a of state.assets) {
      if (a.deletedAt) continue;
      if (a.collection) names.add(canonicalCollection(a.collection));
      if (a.classifiedReferenceCollection) names.add(canonicalCollection(a.classifiedReferenceCollection));
      for (const name of a.directorReferenceCollections ?? []) {
        if (name) names.add(canonicalCollection(name));
      }
    }
    const list = [...names].filter(Boolean);
    const counts = new Map<string, number>();
    for (const name of list) counts.set(name, 0);
    for (const a of state.assets) {
      if (a.deletedAt) continue;
      const prep = preparationsById.get(a.id);
      for (const name of list) {
        if (assetBelongsToCollection(a, name, prep)) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
      }
    }
    // Sort non-empty collections first for faster discovery on 2K
    list.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b, 'zh-CN'));
    return {collections: list, collectionCounts: counts};
  }, [state.assets, state.prefs.referenceLibraries, preparationsById, canonicalCollection, assetBelongsToCollection]);

  const facetCounts = useMemo(() => {
    const counts: Record<AssetFacet, number> = {
      all: 0,
      works: 0,
      series: 0,
      references: 0,
      imports: 0,
      web: 0,
      favorites: 0,
      current: 0,
      trash: 0,
    };
    for (const asset of state.assets) {
      if (asset.deletedAt) {
        counts.trash++;
        continue;
      }
      counts.all++;
      const creation = creationFor(asset);
      const prep = preparationsById.get(asset.id);
      if (matchesFacet('works', asset, creation, prep, currentReferenceIds)) counts.works++;
      if (matchesFacet('series', asset, creation, prep, currentReferenceIds)) counts.series++;
      if (matchesFacet('references', asset, creation, prep, currentReferenceIds)) counts.references++;
      if (matchesFacet('imports', asset, creation, prep, currentReferenceIds)) counts.imports++;
      if (matchesFacet('web', asset, creation, prep, currentReferenceIds)) counts.web++;
      if (asset.favorite) counts.favorites++;
      if (currentReferenceIds.has(asset.id)) counts.current++;
    }
    return counts;
  }, [state.assets, creationFor, preparationsById, currentReferenceIds]);

  const isTrash = facet === 'trash';
  const topTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of state.assets) {
      if (a.deletedAt) continue;
      for (const t of a.tags) {
        const clean = t.trim();
        if (!clean) continue;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  }, [state.assets]);

  const term = query.trim().toLowerCase();

  const filteredAssets = useMemo(() => {
    return state.assets
      .filter(asset => {
        if (Boolean(asset.deletedAt) !== isTrash) return false;
        const creation = creationFor(asset);
        const prep = preparationsById.get(asset.id);
        if (!isTrash && !matchesFacet(facet, asset, creation, prep, currentReferenceIds)) return false;
        if (kind !== 'all' && (prep ?? creation?.snapshot.preparation?.kind ?? asset.kind) !== kind) return false;
        if (
          !(
            origin === 'all' ||
            (origin === 'web' && Boolean(asset.sourceUrl || asset.pageUrl)) ||
            (origin === 'local' && localSource(asset)) ||
            (origin === 'created' && Boolean(asset.creationId))
          )
        ) {
          return false;
        }
        const identity = creation?.snapshot.identity;
        const additional = creation?.snapshot.additionalIdentities ?? [];
        if (
          character !== 'all' &&
          identity?.cardId !== character &&
          !additional.some(person => person.cardId === character)
        ) {
          return false;
        }
        if (collection !== 'all' && !assetBelongsToCollection(asset, collection, prep)) {
          return false;
        }
        if (selectedTags.length > 0 && !selectedTags.every(tag => asset.tags.includes(tag))) {
          return false;
        }
        if (!term) return true;
        const searchable = [
          asset.id,
          asset.name,
          ...asset.tags,
          asset.collection,
          ...(asset.directorReferenceCollections ?? []),
          asset.sourceUrl,
          asset.pageUrl,
          creation?.prompt,
          identity?.name,
          ...additional.map(person => person.name),
        ];
        return searchable.join(' ').toLowerCase().includes(term);
      })
      .sort((a, b) =>
        sort === '名称'
          ? a.name.localeCompare(b.name, 'zh-CN')
          : sort === '大小'
            ? b.size - a.size || b.createdAt - a.createdAt
            : b.createdAt - a.createdAt,
      );
  }, [
    state.assets,
    isTrash,
    facet,
    kind,
    origin,
    character,
    collection,
    selectedTags,
    term,
    sort,
    creationFor,
    preparationsById,
    currentReferenceIds,
  ]);

  // Reset pagination when filters change
  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [facet, query, kind, origin, character, collection, selectedTags, sort]);

  // Auto-load more on scroll near bottom
  useEffect(() => {
    if (hidden) return;
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || limit >= filteredAssets.length) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setLimit(prev => Math.min(prev + PAGE_SIZE, filteredAssets.length));
        }
      },
      {root, rootMargin: '420px'},
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hidden, limit, filteredAssets.length]);

  const displayedAssets = useMemo(() => filteredAssets.slice(0, limit), [filteredAssets, limit]);
  const visibleChecked = useMemo(
    () => checkedIds.filter(id => filteredAssets.some(a => a.id === id)),
    [checkedIds, filteredAssets],
  );
  const selectedAsset = useMemo(
    () => (selectedId ? state.assets.find(a => a.id === selectedId) : displayedAssets[0]),
    [selectedId, state.assets, displayedAssets],
  );
  const selectedCreation = selectedAsset ? creationFor(selectedAsset) : undefined;
  const selectedClassified = selectedAsset ? isClassifiedAsset(selectedAsset) : false;
  const selectedIdentity = selectedCreation ? historyIdentity(selectedCreation.snapshot) : undefined;
  const selectedPreserve = selectedCreation
    ? normalizePreserveSelection(
        selectedCreation.snapshot.preserveFrom ?? legacyPreserveSelection(selectedCreation.snapshot.preserve),
      )
    : undefined;
  const selectedEffectivePrompt = selectedCreation?.effectivePrompt ?? selectedCreation?.prompt ?? '';

  useEffect(() => {
    if (selectedAsset) {
      setEditCollection(selectedAsset.collection || '');
      setEditTags((selectedAsset.tags ?? []).join('，'));
      setEditingMeta(false);
    }
  }, [selectedAsset?.id]);

  const runAction = useCallback(
    async (fn: () => Promise<void>, successMessage?: string) => {
      setBusy(true);
      try {
        await fn();
        await onRefresh();
        if (successMessage) onNotify(successMessage);
      } catch (reason) {
        onNotify(reason instanceof Error ? reason.message : '操作失败', true);
      } finally {
        setBusy(false);
      }
    },
    [onRefresh, onNotify],
  );

  const handleToggleFavorite = useCallback(
    (asset: AssetMeta) => {
      void runAction(async () => {
        await getTransport().rpc('asset.update', {
          ids: [asset.id],
          patch: {favorite: !asset.favorite},
        });
      });
    },
    [runAction],
  );

  const handleBulkUpdate = useCallback(
    (patch: Record<string, unknown>, message: string) => {
      if (!visibleChecked.length) return;
      void runAction(async () => {
        await getTransport().rpc('asset.update', {ids: visibleChecked, patch});
        setCheckedIds([]);
      }, message);
    },
    [visibleChecked, runAction],
  );

  const handleBulkRecycle = useCallback(() => {
    if (!visibleChecked.length) return;
    const allNormal =
      visibleChecked.length <= 100 &&
      visibleChecked.every(id => {
        const a = state.assets.find(item => item.id === id);
        return a && !a.deletedAt && !isClassifiedAsset(a);
      });
    void runAction(async () => {
      if (allNormal) {
        await getTransport().rpc('asset.recycleMany', {ids: visibleChecked});
      } else {
        await getTransport().rpc('asset.update', {ids: visibleChecked, patch: {deletedAt: Date.now()}});
      }
      setCheckedIds([]);
    }, `已将 ${visibleChecked.length} 张图片移入回收站`);
  }, [visibleChecked, state.assets, runAction]);

  const handleBulkPurge = useCallback(() => {
    if (!visibleChecked.length) return;
    if (!confirm(`永久删除这 ${visibleChecked.length} 张图片？此操作无法撤销，仍有引用的图片会被自动保护保留。`)) {
      return;
    }
    void runAction(async () => {
      let deleted = 0;
      const failures: string[] = [];
      for (const id of visibleChecked) {
        try {
          await getTransport().rpc('asset.purge', {id});
          deleted++;
        } catch (reason) {
          failures.push(reason instanceof Error ? reason.message : '存在引用保护');
        }
      }
      setCheckedIds([]);
      const blocked = failures.length ? `，${failures.length} 张因引用保护保留` : '';
      onNotify(`已永久删除 ${deleted} 张${blocked}`, failures.length > 0);
    });
  }, [visibleChecked, runAction, onNotify]);

  const handleImportFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter(f => f.type.startsWith('image/'));
      if (!imageFiles.length || busy) return;
      await runAction(async () => {
        for (const file of imageFiles) {
          await upload(file, file.name, false);
        }
      }, `已导入 ${imageFiles.length} 张图片到我的资产`);
    },
    [busy, runAction],
  );

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropActive(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) void handleImportFiles(files);
  };

  const toggleChecked = useCallback((id: string) => {
    setCheckedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  }, []);

  const handleBatchVisionNaming = async () => {
    if (batchNaming) return;
    const explicitSelection = visibleChecked.length > 0;
    const pool = explicitSelection
      ? filteredAssets.filter(a => visibleChecked.includes(a.id) && !a.deletedAt && !isClassifiedAsset(a))
      : filteredAssets.filter(
          a => !a.deletedAt && !isClassifiedAsset(a) && !a.titleEditedByUser && /^作品\s*\d+$/.test(a.name.trim()),
        );
    if (pool.length === 0) {
      onNotify(
        explicitSelection
          ? '所选图片中没有可命名的普通素材（分类反推保护素材会自动跳过）'
          : '当前筛选下没有未手动改名的「作品 X」成片；你也可以先勾选指定图片再点批量命名',
      );
      return;
    }
    batchStopRef.current = false;
    const namingModel = state.prefs.autoVisionNaming?.model ?? 'gemini-4-neon-low';
    let done = 0;
    let skipped = 0;
    let consecutiveFails = 0;
    let lastError = '';
    setBatchNaming({done: 0, total: pool.length, skipped: 0});
    for (const item of pool) {
      if (batchStopRef.current) break;
      try {
        const res = await getTransport().rpc<{assetId?: string; title?: string; tags?: string[]} | null>('asset.visionName', {
          id: item.id,
          model: namingModel,
          force: explicitSelection,
        });
        if (res && typeof res.title === 'string' && res.title.trim()) {
          done++;
          consecutiveFails = 0;
        } else {
          skipped++;
        }
      } catch (err) {
        skipped++;
        consecutiveFails++;
        lastError = err instanceof Error ? err.message : String(err);
        if (skipped === 1) {
          onNotify(`看图命名跳过（${namingModel}）：${lastError}`, true);
        }
        if (done === 0 && consecutiveFails >= 5) {
          batchStopRef.current = true;
          break;
        }
      }
      setBatchNaming({done, total: pool.length, skipped});
      if (done > 0 && done % 3 === 0) await onRefresh();
    }
    if (done > 0) await onRefresh();
    const stopped = batchStopRef.current;
    setBatchNaming(null);
    onNotify(
      stopped && done === 0 && lastError
        ? `批量命名已自动停止（连续失败）：${lastError}`
        : stopped
          ? `已停止批量命名：完成 ${done} 张，跳过 ${skipped} 张${lastError ? `（最近原因：${lastError}）` : ''}`
          : `批量 AI 命名完成：已命名 ${done} 张${skipped > 0 ? `，跳过 ${skipped} 张` : ''}`,
      done === 0 && skipped > 0,
    );
  };

  return (
    <section
      hidden={hidden}
      aria-label="我的资产"
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setDropActive(false);
        }
      }}
      onDrop={handleDrop}
      className={`flex-1 min-h-0 flex overflow-hidden bg-body ${hidden ? 'hidden' : ''} ${
        dropActive ? 'ring-2 ring-inset ring-[var(--color-accent)]' : ''
      }`}
    >
      {/* Left Navigation Sidebar: Facets + Collections + Quick Import */}
      <aside className="w-[220px] shrink-0 h-full bg-surface border-r border-[var(--color-border)] flex flex-col overflow-hidden">
        <div className="p-3 border-b border-[var(--color-border)] space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-primary">我的资产</h2>
            <Badge variant="neutral" label={`${state.assets.filter(a => !a.deletedAt).length}`} />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length) void handleImportFiles(files);
            }}
          />
          <Button
            variant="primary"
            size="sm"
            label={busy ? '处理中…' : '导入本地图片'}
            icon={<Upload className="w-3.5 h-3.5" />}
            isDisabled={busy}
            onClick={() => fileInputRef.current?.click()}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-2.5 space-y-4">
          {/* Facets */}
          <nav aria-label="资产分类" className="space-y-0.5">
            <div className="px-2 pb-1 text-[11px] font-semibold text-secondary">分类视图</div>
            {FACET_ITEMS.map(item => {
              const active = facet === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFacet(item.id);
                    setCollection('all');
                    setCheckedIds([]);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                    active
                      ? 'bg-accent-muted text-accent font-semibold'
                      : 'text-primary hover:bg-muted'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="text-[11px] tabular-nums opacity-75">{facetCounts[item.id]}</span>
                </button>
              );
            })}
          </nav>

          {/* Collections */}
          <div className="space-y-0.5">
            <div className="px-2 pb-1 flex items-center justify-between text-[11px] font-semibold text-secondary">
              <span className="inline-flex items-center gap-1">
                <FolderOpen className="w-3 h-3 text-accent" />
                集合目录
              </span>
              {collection !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCollection('all')}
                  className="text-accent hover:underline cursor-pointer font-normal"
                >
                  重置
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCollection('all')}
              className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-left truncate transition cursor-pointer ${
                collection === 'all'
                  ? 'bg-accent-muted text-accent font-semibold'
                  : 'text-primary hover:bg-muted'
              }`}
            >
              全部集合
            </button>
            {collections.map(name => {
              const count = collectionCounts.get(name) ?? 0;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setCollection(name);
                    setFacet('all');
                    setCheckedIds([]);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                    collection === name
                      ? 'bg-accent-muted text-accent font-semibold'
                      : count === 0
                        ? 'text-secondary hover:bg-muted'
                        : 'text-primary hover:bg-muted'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  <span className="text-[11px] tabular-nums opacity-75 shrink-0">{count}</span>
                </button>
              );
            })}
          </div>

          {/* High-Frequency AI Photography Tags */}
          {topTags.length > 0 && (
            <div className="space-y-1.5">
              <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-secondary">
                <span className="inline-flex items-center gap-1">
                  <Tag className="w-3 h-3 text-accent" />
                  高频摄影标签
                </span>
                {selectedTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTags([])}
                    className="text-[10px] text-accent hover:underline cursor-pointer"
                  >
                    清空 ({selectedTags.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1 px-1">
                {(showAllTags ? topTags : topTags.slice(0, 24)).map(([tag, count]) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTags(prev =>
                          prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag],
                        )
                      }
                      className={`px-2 py-0.5 rounded-full text-[10px] border transition cursor-pointer inline-flex items-center gap-1 ${
                        active
                          ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                          : 'bg-muted hover:bg-card text-primary border-[var(--color-border)]'
                      }`}
                    >
                      <span>{tag}</span>
                      <span className="opacity-70 tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
              {topTags.length > 24 && (
                <button
                  type="button"
                  onClick={() => setShowAllTags(v => !v)}
                  className="px-2 text-[10px] text-secondary hover:text-accent cursor-pointer"
                >
                  {showAllTags ? '收起标签' : `展开全部 ${topTags.length} 个标签`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer link to legacy / PoseWear if needed */}
        <div className="p-2.5 border-t border-[var(--color-border)]">
          <button
            type="button"
            onClick={onOpenLegacyAssets}
            className="w-full h-8 px-2.5 rounded-lg bg-muted hover:bg-accent-muted/70 border border-[var(--color-border)] text-xs text-secondary hover:text-accent flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            PoseWear / 旧版视图
          </button>
        </div>
      </aside>

      {/* Main 2K Full-Width Waterfall Area */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Filter & Density Toolbar */}
        <div className="px-4 py-2.5 bg-surface border-b border-[var(--color-border)] flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative flex-1 min-w-[220px] max-w-[360px]">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="搜索资产"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索名称、关键词、人物或提示词…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary placeholder:text-disabled"
            />
          </div>

          <select
            aria-label="图片类型"
            value={kind}
            onChange={event => setKind(event.target.value)}
            className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
          >
            <option value="all">全部类型</option>
            <option value="source">素材</option>
            <option value="result">创作结果</option>
            <option value="portrait">人物三视图</option>
            <option value="decompose">拆解图</option>
            <option value="white">白模图</option>
            <option value="sketch">姿态线稿</option>
          </select>

          <select
            aria-label="图片来源"
            value={origin}
            onChange={event => setOrigin(event.target.value)}
            className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
          >
            <option value="all">全部来源</option>
            <option value="created">生成作品</option>
            <option value="local">本地导入</option>
            <option value="web">网页采集</option>
          </select>

          <select
            aria-label="人物筛选"
            value={character}
            onChange={event => setCharacter(event.target.value)}
            className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
          >
            <option value="all">全部人物</option>
            {state.cards.map(card => (
              <option key={card.id} value={card.id}>
                {card.name}
                {card.deletedAt ? '（已删除）' : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="排序方式"
            value={sort}
            onChange={event => setSort(event.target.value as '最新' | '名称' | '大小')}
            className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
          >
            <option value="最新">最新</option>
            <option value="名称">名称</option>
            <option value="大小">大小</option>
          </select>

          {/* Select All, Batch AI Naming & Density Slider */}
          <div className="ml-auto flex items-center gap-2.5">
            {!isTrash && (
              batchNaming ? (
                <div className="inline-flex items-center gap-2 px-2.5 h-8 rounded-lg bg-accent-muted border border-[var(--color-accent)] text-xs text-accent">
                  <span className="tabular-nums font-medium">
                    AI 命名 {batchNaming.done}/{batchNaming.total}
                    {batchNaming.skipped > 0 ? `（跳过 ${batchNaming.skipped}）` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      batchStopRef.current = true;
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-accent text-white text-[10px] cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    停止
                  </button>
                </div>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  label={visibleChecked.length > 0 ? `AI 命名所选 (${visibleChecked.length})` : '批量 AI 命名'}
                  icon={<Sparkles className="w-3.5 h-3.5 text-accent" />}
                  isDisabled={busy}
                  onClick={() => void handleBatchVisionNaming()}
                />
              )
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filteredAssets.length > 0 && visibleChecked.length === filteredAssets.length}
                onChange={event =>
                  setCheckedIds(event.target.checked ? filteredAssets.map(a => a.id) : [])
                }
                className="accent-[var(--color-accent)]"
              />
              <span>全选 ({filteredAssets.length})</span>
            </label>

            <button
              type="button"
              onClick={toggleLayoutMode}
              title={layoutMode === 'grid' ? '当前：严格按时间横排网格（点击切换瀑布流）' : '当前：横向瀑布流（点击切换严格横排网格）'}
              className="h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-primary inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              {layoutMode === 'grid' ? (
                <LayoutGrid className="w-3.5 h-3.5 text-accent" />
              ) : (
                <LayoutPanelTop className="w-3.5 h-3.5 text-accent" />
              )}
              <span>{layoutMode === 'grid' ? '按时间网格' : '瀑布流'}</span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-secondary">
              <span>{columns} 列</span>
              <input
                type="range"
                min={3}
                max={8}
                step={1}
                aria-label="资产瀑布流列数"
                value={columns}
                onChange={event => setColumns(Number(event.target.value) || 6)}
                className="w-20 accent-[var(--color-accent)] cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {visibleChecked.length > 0 && (
          <div className="px-4 py-2 bg-accent-muted/70 border-b border-[var(--color-border-emphasized)] flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-accent">已选 {visibleChecked.length} 张</span>
            <Button
              variant="ghost"
              size="sm"
              label="取消勾选"
              onClick={() => setCheckedIds([])}
            />
            {isTrash ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  label="恢复所选"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() => handleBulkUpdate({deletedAt: null}, '所选图片已恢复')}
                />
                <Button
                  variant="destructive"
                  size="sm"
                  label="永久删除"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={handleBulkPurge}
                />
              </>
            ) : (
              <>
                {onOpenCompare && visibleChecked.length >= 2 && visibleChecked.length <= 4 && (
                  <Button
                    variant="primary"
                    size="sm"
                    label={`2K 并排对比 (${visibleChecked.length})`}
                    icon={<Columns2 className="w-3.5 h-3.5" />}
                    onClick={() => onOpenCompare(visibleChecked)}
                  />
                )}
                <input
                  list="next-asset-collections"
                  value={assignCollection}
                  onChange={event => setAssignCollection(event.target.value)}
                  placeholder="集合名称（留空移出）"
                  className="h-7 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)] w-40"
                />
                <datalist id="next-asset-collections">
                  {collections.map(name => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <Button
                  variant="secondary"
                  size="sm"
                  label="设定集合"
                  isDisabled={busy}
                  onClick={() => handleBulkUpdate({collection: assignCollection.trim()}, '集合已更新')}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  label="收藏"
                  isDisabled={busy}
                  onClick={() => handleBulkUpdate({favorite: true}, '已收藏所选图片')}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  label="取消收藏"
                  isDisabled={busy}
                  onClick={() => handleBulkUpdate({favorite: false}, '已取消收藏')}
                />
                <Button
                  variant="destructive"
                  size="sm"
                  label="移入回收站"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={handleBulkRecycle}
                />
              </>
            )}
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="ml-auto text-xs text-secondary hover:text-primary inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              取消选择
            </button>
          </div>
        )}

        {/* Masonry Scroll Container */}
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4">
          {displayedAssets.length === 0 ? (
            <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center gap-3 text-secondary">
              <ImageIcon className="w-10 h-10 opacity-30" />
              <div className="text-sm font-medium text-primary">
                {isTrash ? '回收站是空的' : '没有找到匹配的图片'}
              </div>
              <p className="text-xs max-w-xs">
                {isTrash
                  ? '移入回收站的图片会保留在这里，可以随时恢复或永久清理。'
                  : '试试调整筛选条件，或直接把本地图片拖入窗口导入。'}
              </p>
            </div>
          ) : (
            <>
              {layoutMode === 'grid' ? (
                <div
                  className="grid gap-2.5 items-start"
                  style={{gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`}}
                >
                  {displayedAssets.map((asset, index) => {
                    const prep = preparationsById.get(asset.id) ?? creationFor(asset)?.snapshot.preparation?.kind;
                    const roleLabel = prep ? preparationNames[prep] : KIND_NAMES[asset.kind];
                    return (
                      <LazyAssetCard
                        key={asset.id}
                        asset={asset}
                        roleLabel={roleLabel}
                        eager={index < 24}
                        scrollRoot={scrollRef.current}
                        isSelected={selectedId === asset.id}
                        isChecked={visibleChecked.includes(asset.id)}
                        isCurrentRef={currentReferenceIds.has(asset.id)}
                        isClassified={isClassifiedAsset(asset)}
                        highRes={columns <= 5}
                        busy={busy}
                        onSelect={setSelectedId}
                        onOpenDetail={id => onOpenAsset(id, filteredAssets.map(a => a.id))}
                        onOpenRelations={onOpenRelations}
                        onToggleCheck={toggleChecked}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  className="grid gap-3 items-start"
                  style={{gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`}}
                >
                  {(() => {
                    const count = Math.max(1, columns);
                    const cols: {asset: AssetMeta; index: number}[][] = Array.from({length: count}, () => []);
                    const heights = new Array<number>(count).fill(0);
                    displayedAssets.forEach((asset, index) => {
                      let best = 0;
                      for (let i = 1; i < count; i++) {
                        if (heights[i] < heights[best]) best = i;
                      }
                      cols[best].push({asset, index});
                      const ratio =
                        asset.width && asset.height
                          ? Math.min(2.4, Math.max(0.45, asset.height / asset.width))
                          : 1.25;
                      heights[best] += ratio + 0.32;
                    });
                    return cols.map((col, colIndex) => (
                      <div key={colIndex} className="flex flex-col gap-3 min-w-0">
                        {col.map(({asset, index}) => {
                          const prep = preparationsById.get(asset.id) ?? creationFor(asset)?.snapshot.preparation?.kind;
                          const roleLabel = prep ? preparationNames[prep] : KIND_NAMES[asset.kind];
                          return (
                            <LazyAssetCard
                              key={asset.id}
                              asset={asset}
                              roleLabel={roleLabel}
                              eager={index < 24}
                              scrollRoot={scrollRef.current}
                              isSelected={selectedId === asset.id}
                              isChecked={visibleChecked.includes(asset.id)}
                              isCurrentRef={currentReferenceIds.has(asset.id)}
                              isClassified={isClassifiedAsset(asset)}
                              highRes={columns <= 5}
                              busy={busy}
                              onSelect={setSelectedId}
                              onOpenDetail={id => onOpenAsset(id, filteredAssets.map(a => a.id))}
                              onOpenRelations={onOpenRelations}
                              onToggleCheck={toggleChecked}
                              onToggleFavorite={handleToggleFavorite}
                            />
                          );
                        })}
                      </div>
                    ));
                  })()}
                </div>
              )}

              {displayedAssets.length < filteredAssets.length && (
                <div ref={sentinelRef} className="py-6 flex items-center justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    label={`加载更多 (${displayedAssets.length} / ${filteredAssets.length})`}
                    onClick={() => setLimit(prev => Math.min(prev + PAGE_SIZE, filteredAssets.length))}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right Permanent Full Asset Detail Column (matching original 3-column layout) */}
      <aside
        aria-label="资产详情"
        className="w-[360px] shrink-0 h-full bg-surface border-l border-[var(--color-border)] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-2.5 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-primary truncate">
            {selectedAsset ? `资产详情 · ${selectedAsset.name}` : '资产详情'}
          </span>
          {selectedAsset && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleToggleFavorite(selectedAsset)}
                title={selectedAsset.favorite ? '取消收藏' : '收藏'}
                className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                  selectedAsset.favorite ? 'text-[var(--color-accent)]' : 'text-secondary hover:text-primary'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${selectedAsset.favorite ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onOpenAsset(selectedAsset.id)}
                title="弹窗放大查看完整详情"
                className="w-6 h-6 rounded-md text-secondary hover:text-accent hover:bg-muted inline-flex items-center justify-center cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {!selectedAsset ? (
          <div className="flex-1 flex items-center justify-center text-xs text-secondary p-6 text-center">
            在中间单击任意图片查看完整详情与创作记录
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-3.5 space-y-3.5">
            {/* Uncropped Preview */}
            <button
              type="button"
              onClick={event =>
                showImage?.({
                  id: selectedAsset.id,
                  alt: selectedAsset.name,
                  opener: event.currentTarget,
                })
              }
              title="点击放大原图"
              className="w-full rounded-xl bg-muted border border-[var(--color-border)] h-[260px] overflow-hidden flex items-center justify-center cursor-zoom-in"
            >
              <AssetThumb
                assetId={selectedAsset.id}
                alt={selectedAsset.name}
                full
                fit="contain"
                className="w-full h-full"
              />
            </button>

            <div className="text-center text-[11px] text-secondary tabular-nums">
              {selectedAsset.width} × {selectedAsset.height} · {(selectedAsset.size / 1024 / 1024).toFixed(2)} MB ·{' '}
              {dateLabel(selectedAsset.createdAt)}
            </div>

            {/* Full Action Cluster */}
            <div className="flex flex-wrap gap-1.5">
              {selectedCreation && !selectedAsset.deletedAt && onOpenContinue && (
                <>
                  {!selectedCreation.snapshot.preparation && (
                    <Button
                      variant="primary"
                      size="sm"
                      label="继续创作"
                      icon={<Sparkles className="w-3.5 h-3.5" />}
                      onClick={() => onOpenContinue(selectedCreation, 'continue')}
                    />
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    label="修改这张"
                    icon={<Paintbrush className="w-3.5 h-3.5" />}
                    onClick={() => onOpenContinue(selectedCreation, 'edit')}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    label="再生成"
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await getTransport().rpc('job.regenerate', {creationId: selectedCreation.id});
                      }, '已按原作品记录创建新的生成任务')
                    }
                  />
                </>
              )}
              {!selectedAsset.deletedAt && !selectedClassified && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="用作样片"
                  icon={<Layers className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() => void onUseAsSource(selectedAsset.id)}
                />
              )}
              {!selectedClassified && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="下载原图"
                  icon={<Download className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await downloadAsset(
                        selectedAsset.id,
                        `${selectedAsset.name}.${selectedAsset.mime.split('/')[1] || 'png'}`,
                      );
                    })
                  }
                />
              )}
              {!selectedAsset.deletedAt && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="关联素材"
                  icon={<Link2 className="w-3.5 h-3.5" />}
                  onClick={() => onOpenRelations(selectedAsset.id)}
                />
              )}
              {!selectedAsset.deletedAt && !selectedClassified && onOpenColorStudio && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="色彩工具"
                  icon={<Palette className="w-3.5 h-3.5" />}
                  onClick={() => onOpenColorStudio(selectedAsset.id)}
                />
              )}
            </div>

            {/* Quick Collection & Tags Editor */}
            <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary">整理这张图片</span>
                <button
                  type="button"
                  onClick={() => setEditingMeta(v => !v)}
                  className="text-[11px] text-accent hover:underline cursor-pointer"
                >
                  {editingMeta ? '取消' : '编辑'}
                </button>
              </div>
              {editingMeta ? (
                <div className="space-y-2">
                  <input
                    list="next-asset-collections"
                    value={editCollection}
                    onChange={event => setEditCollection(event.target.value)}
                    placeholder="集合名称"
                    className="w-full h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                  />
                  <input
                    value={editTags}
                    onChange={event => setEditTags(event.target.value)}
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
                          ids: [selectedAsset.id],
                          patch: {
                            collection: editCollection.trim(),
                            tags: splitTags(editTags),
                          },
                        });
                        setEditingMeta(false);
                      }, '图片资料已保存')
                    }
                  />
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedAsset.collection && <Badge variant="info" label={selectedAsset.collection} />}
                  {selectedAsset.classifiedReferenceCollection && (
                    <Badge variant="info" label={selectedAsset.classifiedReferenceCollection} />
                  )}
                  {(selectedAsset.tags ?? []).map(tag => (
                    <Badge key={tag} variant="neutral" label={tag} />
                  ))}
                  {!selectedAsset.collection &&
                    !selectedAsset.classifiedReferenceCollection &&
                    !(selectedAsset.tags ?? []).length && (
                      <span className="text-[11px] text-secondary">添加集合与关键词，让好作品更容易找到。</span>
                    )}
                </div>
              )}
            </div>

            {/* Full Creation Record */}
            {selectedCreation && (
              <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5 text-xs">
                <div className="font-semibold text-primary">创作记录</div>
                <dl className="space-y-1.5">
                  {selectedCreation.snapshot.generationRecipe && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-secondary shrink-0">生图配方</dt>
                      <dd className="text-primary truncate">
                        {selectedCreation.snapshot.generationRecipe.name} · v
                        {selectedCreation.snapshot.generationRecipe.version}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <dt className="text-secondary shrink-0">画幅与方式</dt>
                    <dd className="text-primary">
                      {selectedCreation.snapshot.ratio} ·{' '}
                      {selectedCreation.snapshot.batch === 'series' ? '拍一套' : '多个版本'}
                    </dd>
                  </div>
                  {selectedIdentity && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-secondary shrink-0">人物</dt>
                      <dd className="text-primary truncate">{selectedIdentity.label}</dd>
                    </div>
                  )}
                  {selectedPreserve &&
                    (selectedPreserve.identity.length > 0 || selectedPreserve.reference.length > 0) && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-secondary shrink-0">明确保留</dt>
                        <dd className="text-primary text-right">
                          {[...selectedPreserve.identity, ...selectedPreserve.reference].join('、')}
                        </dd>
                      </div>
                    )}
                </dl>

                {selectedCreation.actualReferenceIds && selectedCreation.actualReferenceIds.length > 0 && (
                  <div className="pt-2 border-t border-[var(--color-border)] space-y-1.5">
                    <div className="text-[11px] font-semibold text-secondary">
                      作品归档参考图 ({selectedCreation.actualReferenceIds.length})
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {selectedCreation.actualReferenceIds.map((refId, idx) => (
                        <button
                          key={`${refId}-${idx}`}
                          type="button"
                          onClick={() => setSelectedId(refId)}
                          className="aspect-[3/4] rounded-lg overflow-hidden bg-muted border border-[var(--color-border)] hover:border-[var(--color-accent)] cursor-pointer"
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
            {selectedEffectivePrompt && (
              <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-primary">本机记录的有效提示词</span>
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(selectedEffectivePrompt)
                        .then(() => onNotify('提示词已复制'))
                        .catch(() => onNotify('复制失败', true))
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    复制
                  </button>
                </div>
                <pre className="p-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-[11px] text-primary whitespace-pre-wrap break-words max-h-44 overflow-y-auto yz-scroll leading-relaxed font-sans">
                  {selectedEffectivePrompt}
                </pre>
              </div>
            )}

            {/* Trash / Restore */}
            <div className="pt-1">
              {selectedAsset.deletedAt ? (
                <Button
                  variant="secondary"
                  size="sm"
                  label="从回收站恢复"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await getTransport().rpc('asset.update', {
                        ids: [selectedAsset.id],
                        patch: {deletedAt: null},
                      });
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
                      await getTransport().rpc('asset.update', {
                        ids: [selectedAsset.id],
                        patch: {deletedAt: Date.now()},
                      });
                      setSelectedId(undefined);
                    }, '已移入回收站')
                  }
                />
              )}
            </div>
          </div>
        )}
      </aside>
    </section>
  );
}
