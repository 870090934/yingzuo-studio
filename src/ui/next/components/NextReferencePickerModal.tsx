import {useCallback,useEffect,useMemo,useRef,useState,type DragEvent} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Check,Clipboard,ImagePlus,LayoutGrid,LayoutPanelTop,Plus,Search,Upload,X} from 'lucide-react';
import type {AppState,AssetMeta,GenerationInputs,WorkbenchDraft} from '../../../shared/types';
import {
  normalizeGenerationInputs,
  otherReferenceSuggestions,
  referenceAssetLibraries,
} from '../../../shared/preparation';
import {referenceCollectionIndex} from '../../../shared/asset-collections';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {upload} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {preparationReferences} from '../../preparationReferences';
import {AssetThumb} from './AssetThumb';

export type NextReferenceSlot =
  | 'source'
  | 'white'
  | 'sketch'
  | 'decompose'
  | 'depth'
  | 'other'
  | 'modification';

const SLOT_LABELS: Record<NextReferenceSlot, string> = {
  source: '样片参考',
  white: '白模参考',
  sketch: '姿态线稿参考',
  decompose: '拆解板参考',
  depth: '深度图参考',
  other: '其他参考分组',
  modification: '修改参考图',
};

const SINGLE_SLOTS = new Set<NextReferenceSlot>(['sketch', 'depth']);
const HISTORY_SLOTS = new Set<NextReferenceSlot>(['white', 'sketch', 'decompose']);

export interface NextReferencePickerModalProps {
  state: AppState;
  slot: NextReferenceSlot;
  initialGroup?: string;
  onClose: () => void;
  onSaveDraft: (updater: (draft: WorkbenchDraft) => WorkbenchDraft) => Promise<{saved: boolean; error?: string}>;
  onAddModificationRefs?: (assetIds: string[]) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextReferencePickerModal({
  state,
  slot,
  initialGroup,
  onClose,
  onSaveDraft,
  onAddModificationRefs,
  onRefresh,
  onNotify,
}: NextReferencePickerModalProps) {
  const showImage = useImagePreview();
  const mode = state.prefs.quick.mode;
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
  const single = SINGLE_SLOTS.has(slot);
  const hasHistory = HISTORY_SLOTS.has(slot);

  const existingGroups = useMemo(
    () => (inputs.otherReferences ?? []).map(g => g.name),
    [inputs.otherReferences],
  );
  const [groupName, setGroupName] = useState(initialGroup || existingGroups[0] || '');
  const [newGroupInput, setNewGroupInput] = useState('');
  const [libraryTab, setLibraryTab] = useState<'assets' | 'history'>('assets');
  const [onlyLibrary, setOnlyLibrary] = useState(slot !== 'source' && slot !== 'modification');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(48);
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
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const aliases = useMemo(
    () => referenceCollectionIndex(state.prefs.referenceLibraries),
    [state.prefs.referenceLibraries],
  );
  const canonical = useCallback((name?: string) => (name ? aliases.get(name) ?? name : ''), [aliases]);

  const targetCollection = useMemo(() => {
    if (slot === 'other') return canonical(groupName);
    if (slot === 'white' || slot === 'sketch' || slot === 'decompose' || slot === 'depth') {
      return canonical(referenceAssetLibraries[slot]);
    }
    return '';
  }, [slot, groupName, canonical]);

  const currentSlotIds = useMemo(() => {
    switch (slot) {
      case 'source':
        return [
          ...(state.draft.sourceId ? [state.draft.sourceId] : []),
          ...(inputs.extraSourceIds ?? []),
        ];
      case 'white':
        return [...(inputs.whiteId ? [inputs.whiteId] : []), ...(inputs.extraWhiteIds ?? [])];
      case 'sketch':
        return inputs.sketchId ? [inputs.sketchId] : [];
      case 'decompose':
        return [...(inputs.decomposeId ? [inputs.decomposeId] : []), ...(inputs.extraDecomposeIds ?? [])];
      case 'depth':
        return inputs.depthId ? [inputs.depthId] : [];
      case 'other': {
        const g = (inputs.otherReferences ?? []).find(item => item.name === groupName);
        return g ? [...g.assetIds] : [];
      }
      case 'modification':
        return (state.prefs.quick.modificationReferences ?? []).map(item => item.assetId);
    }
  }, [slot, state.draft.sourceId, inputs, groupName, state.prefs.quick.modificationReferences]);

  const historyItems = useMemo(() => {
    if (!hasHistory) return [];
    const term = query.trim().toLowerCase();
    return preparationReferences(state)
      .filter(item => {
        if (item.kind !== slot || isClassifiedAsset(item.asset)) return false;
        if (!term) return true;
        return `${item.asset.name} ${item.asset.collection} ${item.asset.tags.join(' ')}`
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => b.asset.createdAt - a.asset.createdAt);
  }, [hasHistory, state, slot, query]);

  const historicIdSet = useMemo(
    () => new Set(historyItems.map(item => item.asset.id)),
    [historyItems],
  );

  const filteredAssets = useMemo(() => {
    const term = query.trim().toLowerCase();
    return state.assets
      .filter(asset => {
        if (asset.deletedAt) return false;
        if (slot === 'modification' && isClassifiedAsset(asset)) return false;
        if (onlyLibrary && targetCollection) {
          const matchesCol =
            canonical(asset.classifiedReferenceCollection) === targetCollection ||
            canonical(asset.collection) === targetCollection ||
            Boolean(asset.directorReferenceCollections?.some(name => canonical(name) === targetCollection)) ||
            historicIdSet.has(asset.id);
          if (!matchesCol) return false;
        }
        if (!term) return true;
        return [
          asset.name,
          asset.collection,
          asset.classifiedReferenceCollection ?? '',
          ...(asset.directorReferenceCollections ?? []),
          ...asset.tags,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [state.assets, slot, onlyLibrary, targetCollection, canonical, historicIdSet, query]);

  const applyIdsToSlot = useCallback(
    async (ids: string[], replaceSingle = false) => {
      if (!ids.length) return;
      if (slot === 'other' && !groupName.trim()) {
        onNotify('请先选择或新建一个参考分组', true);
        return;
      }
      if (slot === 'modification') {
        if (onAddModificationRefs) {
          await onAddModificationRefs(ids);
        }
        return;
      }
      const res = await onSaveDraft(draft => {
        const cur: GenerationInputs = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        if (slot === 'source') {
          if (!draft.sourceId || replaceSingle) {
            const [first, ...rest] = ids;
            const clearAutoPrompt = Boolean(draft.promptSourceId && !draft.promptEdited);
            return {
              ...draft,
              sourceId: first,
              ...(clearAutoPrompt ? {prompt: '', promptSourceId: undefined} : {}),
              preparationJobs: undefined,
              inputs: {
                ...cur,
                source: true,
                extraSourceIds: rest.length ? rest : undefined,
                decomposeId: draft.preparationJobs?.decompose ? undefined : cur.decomposeId,
                whiteId: draft.preparationJobs?.white ? undefined : cur.whiteId,
                sketchId: draft.preparationJobs?.sketch ? undefined : cur.sketchId,
              },
            };
          }
          const existing = new Set([draft.sourceId, ...(cur.extraSourceIds ?? [])]);
          const nextExtra = [...(cur.extraSourceIds ?? [])];
          for (const id of ids) {
            if (!existing.has(id)) {
              existing.add(id);
              nextExtra.push(id);
            }
          }
          return {
            ...draft,
            inputs: {...cur, source: true, extraSourceIds: nextExtra.length ? nextExtra : undefined},
          };
        }

        if (slot === 'sketch') {
          const nextPrep = draft.preparationJobs ? {...draft.preparationJobs} : undefined;
          if (nextPrep) delete nextPrep.sketch;
          return {
            ...draft,
            preparationJobs: nextPrep,
            inputs: {...cur, sketch: true, sketchId: ids[0]},
          };
        }

        if (slot === 'depth') {
          return {
            ...draft,
            inputs: {...cur, depth: true, depthId: ids[0]},
          };
        }

        if (slot === 'white') {
          const nextPrep = draft.preparationJobs ? {...draft.preparationJobs} : undefined;
          if (nextPrep) delete nextPrep.white;
          const all = [...(cur.whiteId ? [cur.whiteId] : []), ...(cur.extraWhiteIds ?? [])];
          for (const id of ids) {
            if (!all.includes(id)) all.push(id);
          }
          const [first, ...rest] = all;
          return {
            ...draft,
            preparationJobs: nextPrep,
            inputs: {
              ...cur,
              white: true,
              whiteId: first,
              extraWhiteIds: rest.length ? rest : undefined,
            },
          };
        }

        if (slot === 'decompose') {
          const nextPrep = draft.preparationJobs ? {...draft.preparationJobs} : undefined;
          if (nextPrep) delete nextPrep.decompose;
          const all = [...(cur.decomposeId ? [cur.decomposeId] : []), ...(cur.extraDecomposeIds ?? [])];
          for (const id of ids) {
            if (!all.includes(id)) all.push(id);
          }
          const [first, ...rest] = all;
          return {
            ...draft,
            preparationJobs: nextPrep,
            inputs: {
              ...cur,
              decompose: true,
              decomposeId: first,
              extraDecomposeIds: rest.length ? rest : undefined,
            },
          };
        }

        // other reference group
        const targetName = groupName.trim();
        const groups = [...(cur.otherReferences ?? [])];
        const idx = groups.findIndex(g => g.name === targetName);
        if (idx >= 0) {
          const merged = [...groups[idx].assetIds];
          for (const id of ids) {
            if (!merged.includes(id)) merged.push(id);
          }
          groups[idx] = {...groups[idx], enabled: true, assetIds: merged};
        } else {
          groups.push({name: targetName, enabled: true, assetIds: [...ids]});
        }
        return {
          ...draft,
          inputs: {...cur, otherReferences: groups},
        };
      });
      if (!res.saved && res.error) {
        onNotify(res.error, true);
      } else {
        onNotify(`已添加到「${slot === 'other' ? groupName : SLOT_LABELS[slot]}」`);
        if (single) onClose();
      }
    },
    [slot, groupName, onSaveDraft, state.prefs.quick.inputs, mode, onAddModificationRefs, onNotify, single, onClose],
  );

  const toggleAsset = useCallback(
    async (asset: AssetMeta) => {
      if (busy) return;
      const already = currentSlotIds.includes(asset.id);
      setBusy(true);
      try {
        if (already && slot !== 'modification') {
          // Remove from slot
          const res = await onSaveDraft(draft => {
            const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
            if (slot === 'source') {
              if (draft.sourceId === asset.id) {
                const [nextFirst, ...rest] = cur.extraSourceIds ?? [];
                return {
                  ...draft,
                  sourceId: nextFirst,
                  inputs: {...cur, extraSourceIds: rest.length ? rest : undefined},
                };
              }
              const rest = (cur.extraSourceIds ?? []).filter(id => id !== asset.id);
              return {...draft, inputs: {...cur, extraSourceIds: rest.length ? rest : undefined}};
            }
            if (slot === 'white') {
              const rest = [...(cur.whiteId ? [cur.whiteId] : []), ...(cur.extraWhiteIds ?? [])].filter(
                id => id !== asset.id,
              );
              const [first, ...extra] = rest;
              return {...draft, inputs: {...cur, whiteId: first, extraWhiteIds: extra.length ? extra : undefined}};
            }
            if (slot === 'decompose') {
              const rest = [...(cur.decomposeId ? [cur.decomposeId] : []), ...(cur.extraDecomposeIds ?? [])].filter(
                id => id !== asset.id,
              );
              const [first, ...extra] = rest;
              return {
                ...draft,
                inputs: {...cur, decomposeId: first, extraDecomposeIds: extra.length ? extra : undefined},
              };
            }
            if (slot === 'sketch') return {...draft, inputs: {...cur, sketchId: undefined}};
            if (slot === 'depth') return {...draft, inputs: {...cur, depthId: undefined}};
            if (slot === 'other') {
              const groups = (cur.otherReferences ?? []).map(g =>
                g.name === groupName ? {...g, assetIds: g.assetIds.filter(id => id !== asset.id)} : g,
              );
              return {...draft, inputs: {...cur, otherReferences: groups}};
            }
            return draft;
          });
          if (!res.saved && res.error) onNotify(res.error, true);
        } else {
          await applyIdsToSlot([asset.id]);
        }
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [busy, currentSlotIds, slot, onSaveDraft, state.prefs.quick.inputs, mode, groupName, onNotify, applyIdsToSlot],
  );

  const importFiles = useCallback(
    async (files: File[]) => {
      const images = files.filter(f => f.type.startsWith('image/'));
      if (!images.length || busy) return;
      if (single && images.length > 1) {
        onNotify(`${SLOT_LABELS[slot]}一次只能添加 1 张图片`, true);
        return;
      }
      if (slot === 'other' && !groupName.trim()) {
        onNotify('请先选择或新建参考分组，再上传图片', true);
        return;
      }
      setBusy(true);
      try {
        const ids: string[] = [];
        for (const file of images) {
          if (!mounted.current) return;
          const id = await upload(file, file.name || SLOT_LABELS[slot], false, targetCollection || undefined);
          ids.push(id);
        }
        if (!mounted.current) return;
        await onRefresh();
        await applyIdsToSlot(ids);
      } catch (reason) {
        onNotify(reason instanceof Error ? reason.message : '导入图片失败', true);
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [busy, single, slot, groupName, targetCollection, onRefresh, applyIdsToSlot, onNotify],
  );

  // Modal-scoped Ctrl+V paste (never swallows plain text inputs)
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void importFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importFiles]);

  const handleClipboardButton = async () => {
    if (!navigator.clipboard?.read) {
      onNotify('请保持此窗口打开，直接按 Ctrl+V 粘贴图片', true);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const mime = item.types.find(t => ['image/png', 'image/jpeg', 'image/webp'].includes(t));
        if (mime) {
          const blob = await item.getType(mime);
          files.push(new File([blob], `${SLOT_LABELS[slot]}.${mime.split('/')[1] || 'png'}`, {type: mime}));
        }
      }
      if (!files.length) {
        onNotify('剪贴板里没有图片', true);
        return;
      }
      await importFiles(files);
    } catch {
      onNotify('无法直接读取剪贴板，请直接按 Ctrl+V 粘贴', true);
    }
  };

  const handleCreateGroup = async () => {
    const trimmed = newGroupInput.trim();
    if (!trimmed) return;
    setGroupName(trimmed);
    setNewGroupInput('');
    if (!existingGroups.includes(trimmed)) {
      await onSaveDraft(draft => {
        const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        const groups = [...(cur.otherReferences ?? []), {name: trimmed, enabled: true, assetIds: []}];
        return {...draft, inputs: {...cur, otherReferences: groups}};
      });
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) void importFiles(files);
  };

  const listToRender: AssetMeta[] =
    libraryTab === 'history'
      ? historyItems.map(item => item.asset)
      : filteredAssets.slice(0, limit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`添加${SLOT_LABELS[slot]}`}
        onDragOver={e => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`w-[min(1240px,94vw)] h-[88dvh] rounded-2xl bg-surface border shadow-2xl flex flex-col overflow-hidden ${
          dragOver ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/40' : 'border-[var(--color-border-emphasized)]'
        }`}
      >
        {/* Header */}
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <ImagePlus className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">
                添加 / 管理{SLOT_LABELS[slot]}
                {slot === 'other' && groupName ? ` · ${groupName}` : ''}
              </h2>
              <p className="text-[11px] text-secondary">
                已选 {currentSlotIds.length} 张 · 支持拖入图片、Ctrl+V 粘贴或直接从下方资产库点击勾选（双击放大）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple={!single}
              className="hidden"
              onChange={e => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length) void importFiles(files);
              }}
            />
            <Button
              variant="primary"
              size="sm"
              label={busy ? '处理中…' : '选择本地图片'}
              icon={<Upload className="w-3.5 h-3.5" />}
              isDisabled={busy}
              onClick={() => fileInputRef.current?.click()}
            />
            <Button
              variant="secondary"
              size="sm"
              label="剪贴板粘贴"
              icon={<Clipboard className="w-3.5 h-3.5" />}
              isDisabled={busy}
              onClick={() => void handleClipboardButton()}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭选图弹窗"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Other Group Bar (when slot === 'other') */}
        {slot === 'other' && (
          <div className="px-5 py-2.5 bg-muted/50 border-b border-[var(--color-border)] flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-primary">当前分组：</span>
            <div className="flex flex-wrap gap-1.5">
              {existingGroups.map(name => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setGroupName(name)}
                  className={`px-2.5 py-1 rounded-full text-xs border transition cursor-pointer ${
                    groupName === name
                      ? 'bg-accent-muted text-accent border-[var(--color-accent)] font-semibold'
                      : 'bg-surface text-primary border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <input
                list="next-other-group-suggestions"
                value={newGroupInput}
                maxLength={40}
                onChange={e => setNewGroupInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateGroup();
                  }
                }}
                placeholder="新建分组名（如：服装 / 发型）"
                className="h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary w-48"
              />
              <datalist id="next-other-group-suggestions">
                {otherReferenceSuggestions.map(item => (
                  <option key={item} value={item} />
                ))}
              </datalist>
              <Button
                variant="secondary"
                size="sm"
                label="新建分组"
                icon={<Plus className="w-3.5 h-3.5" />}
                isDisabled={busy || !newGroupInput.trim()}
                onClick={() => void handleCreateGroup()}
              />
            </div>
          </div>
        )}

        {/* Search & Source Tabs */}
        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-surface flex flex-wrap items-center gap-3 shrink-0">
          {hasHistory && (
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setLibraryTab('assets')}
                className={`h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer ${
                  libraryTab === 'assets' ? 'bg-surface text-accent shadow-xs font-semibold' : 'text-secondary hover:text-primary'
                }`}
              >
                资产库 ({filteredAssets.length})
              </button>
              <button
                type="button"
                onClick={() => setLibraryTab('history')}
                className={`h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer ${
                  libraryTab === 'history' ? 'bg-surface text-accent shadow-xs font-semibold' : 'text-secondary hover:text-primary'
                }`}
              >
                加工历史 ({historyItems.length})
              </button>
            </div>
          )}

          <div className="relative flex-1 min-w-[200px] max-w-[340px]">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="搜索图片名称、集合或关键词…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
            />
          </div>

          {libraryTab === 'assets' && targetCollection && (
            <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyLibrary}
                onChange={e => setOnlyLibrary(e.target.checked)}
                className="accent-[var(--color-accent)]"
              />
              <span>只看「{targetCollection}」及历史加工</span>
            </label>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLayoutMode}
              title={layoutMode === 'grid' ? '当前：严格按时间横排网格（点击切换瀑布流）' : '当前：横向瀑布流（点击切换严格横排网格）'}
              className="h-7 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[11px] font-medium text-primary inline-flex items-center gap-1 transition cursor-pointer"
            >
              {layoutMode === 'grid' ? (
                <LayoutGrid className="w-3.5 h-3.5 text-accent" />
              ) : (
                <LayoutPanelTop className="w-3.5 h-3.5 text-accent" />
              )}
              <span>{layoutMode === 'grid' ? '按时间网格' : '瀑布流'}</span>
            </button>
            <Badge variant="info" label={`当前已选 ${currentSlotIds.length} 张`} />
            {slot !== 'modification' && currentSlotIds.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                label="取消勾选"
                isDisabled={busy}
                onClick={() => {
                  setBusy(true);
                  void onSaveDraft(draft => {
                    const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
                    if (slot === 'source') {
                      const nextPrompt = draft.promptEdited ? draft.prompt : '';
                      return {
                        ...draft,
                        sourceId: undefined,
                        prompt: nextPrompt,
                        promptSourceId: undefined,
                        inputs: {...cur, source: false, extraSourceIds: undefined},
                      };
                    }
                    if (slot === 'decompose') {
                      return {...draft, inputs: {...cur, decompose: false, decomposeId: undefined, extraDecomposeIds: undefined}};
                    }
                    if (slot === 'white') {
                      return {...draft, inputs: {...cur, white: false, whiteId: undefined, extraWhiteIds: undefined}};
                    }
                    if (slot === 'sketch') {
                      return {...draft, inputs: {...cur, sketch: false, sketchId: undefined}};
                    }
                    if (slot === 'depth') {
                      return {...draft, inputs: {...cur, depth: false, depthId: undefined}};
                    }
                    const groups = (cur.otherReferences ?? []).map(g =>
                      g.name === groupName.trim() ? {...g, enabled: false, assetIds: []} : g,
                    );
                    return {...draft, inputs: {...cur, otherReferences: groups}};
                  })
                    .then(res => {
                      if (!res.saved && res.error) onNotify(res.error, true);
                      else onNotify('已清空当前栏位勾选');
                    })
                    .finally(() => setBusy(false));
                }}
              />
            )}
            <Button variant="primary" size="sm" label="完成" onClick={onClose} />
          </div>
        </div>

        {/* Strict Chronological Grid OR Balanced Horizontal Masonry */}
        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4 bg-body">
          {listToRender.length === 0 ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-2 text-secondary">
              <ImagePlus className="w-8 h-8 opacity-30" />
              <div className="text-xs font-medium text-primary">当前筛选下没有图片</div>
              <p className="text-[11px]">
                {onlyLibrary && targetCollection
                  ? '可取消勾选「只看对应集合」查看全部资产，或直接拖入/粘贴新图片。'
                  : '可直接拖入图片、按 Ctrl+V 粘贴，或点击右上角「选择本地图片」。'}
              </p>
            </div>
          ) : (
            <>
              {(() => {
                const renderCard = (asset: AssetMeta, fixedAspect: boolean) => {
                  const selected = currentSlotIds.includes(asset.id);
                  const aspectRatio = fixedAspect
                    ? '3 / 4'
                    : asset.width > 0 && asset.height > 0
                      ? `${asset.width} / ${asset.height}`
                      : '3 / 4';
                  return (
                    <div
                      key={asset.id}
                      className={`rounded-xl overflow-hidden bg-card border-2 transition relative ${
                        selected
                          ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/35 shadow-sm'
                          : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleAsset(asset)}
                        onDoubleClick={event =>
                          showImage?.({id: asset.id, alt: asset.name, opener: event.currentTarget})
                        }
                        title="单击选用/取消 · 双击放大原图"
                        className="w-full block text-left cursor-pointer"
                      >
                        <div className="w-full bg-muted relative" style={{aspectRatio}}>
                          <AssetThumb assetId={asset.id} alt={asset.name} fit="contain" className="w-full h-full" />
                          {selected && (
                            <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--color-accent)] text-white inline-flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="px-2.5 py-1.5">
                          <div className="text-[11px] font-medium text-primary truncate">{asset.name}</div>
                          <div className="text-[10px] text-secondary truncate">
                            {asset.width}×{asset.height}
                            {asset.collection ? ` · ${asset.collection}` : ''}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                };

                if (layoutMode === 'grid') {
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 items-start">
                      {listToRender.map(asset => renderCard(asset, false))}
                    </div>
                  );
                }

                // Balanced horizontal shortest-column masonry (newest across Row 1 left-to-right).
                const count = 5;
                const cols: AssetMeta[][] = Array.from({length: count}, () => []);
                const heights = new Array<number>(count).fill(0);
                for (const asset of listToRender) {
                  let best = 0;
                  for (let i = 1; i < count; i++) {
                    if (heights[i] < heights[best]) best = i;
                  }
                  cols[best].push(asset);
                  const ratio =
                    asset.width && asset.height ? Math.min(2.4, Math.max(0.45, asset.height / asset.width)) : 1.25;
                  heights[best] += ratio + 0.3;
                }
                return (
                  <div className="grid grid-cols-5 gap-3 items-start">
                    {cols.map((col, colIdx) => (
                      <div key={colIdx} className="flex flex-col gap-3 min-w-0">
                        {col.map(asset => renderCard(asset, false))}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {libraryTab === 'assets' && limit < filteredAssets.length && (
                <div className="py-4 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    label={`加载更多 (${limit} / ${filteredAssets.length})`}
                    onClick={() => setLimit(prev => Math.min(prev + 48, filteredAssets.length))}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
