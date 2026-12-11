import {useEffect,useMemo,useRef,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  Check,
  CheckCircle2,
  Clipboard,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {AppState,CharacterCard} from '../../../shared/types';
import {identitySnapshot} from '../../../shared/domain';
import {selectedWorkbenchCardIds} from '../../../shared/workbench-reference';
import {dateLabel,upload} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

export interface NextCharactersPageProps {
  state: AppState;
  hidden?: boolean;
  focusCardId?: string;
  onRefresh: () => Promise<void>;
  onApplyCards: (ids: string[]) => Promise<void>;
  onOpenLegacyCharacters: (cardId?: string) => void;
  onNotify: (message: string, error?: boolean) => void;
}

function defaultCardRefIds(card: CharacterCard): string[] {
  if (card.referenceAssetIds !== undefined) return [...card.referenceAssetIds];
  try {
    return identitySnapshot(card).referenceIds;
  } catch {
    return card.mainSourceId ? [card.mainSourceId] : [];
  }
}

export function NextCharactersPage({
  state,
  hidden,
  focusCardId,
  onRefresh,
  onApplyCards,
  onOpenLegacyCharacters,
  onNotify,
}: NextCharactersPageProps) {
  const showImage = useImagePreview();
  const [showTrash, setShowTrash] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | undefined>(() =>
    state.prefs.quick.characterId || state.cards.find(c => !c.deletedAt)?.id,
  );

  // Editor draft state for active or new card
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [mainSourceId, setMainSourceId] = useState('');
  const [referenceAssetIds, setReferenceAssetIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedInWorkbench = useMemo(() => selectedWorkbenchCardIds(state), [state]);

  const visibleCards = useMemo(() => {
    const term = query.trim().toLowerCase();
    return state.cards
      .filter(card => Boolean(card.deletedAt) === showTrash)
      .filter(card => !term || `${card.name} ${card.description ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [state.cards, showTrash, query]);

  const activeCard = useMemo(
    () => (creating ? undefined : state.cards.find(c => c.id === activeCardId)),
    [creating, activeCardId, state.cards],
  );

  // Jump directly to a requested card when opened from main workbench "管理"
  useEffect(() => {
    if (!focusCardId) return;
    setShowTrash(false);
    setCreating(false);
    setActiveCardId(focusCardId);
  }, [focusCardId]);

  // Auto-select first visible card if current selection disappears
  useEffect(() => {
    if (creating) return;
    if (!activeCard && visibleCards.length > 0) {
      setActiveCardId(visibleCards[0].id);
    }
  }, [creating, activeCard, visibleCards]);

  // Sync editor form when activeCard changes
  useEffect(() => {
    if (creating) {
      setName('');
      setNotes('');
      setSourceIds([]);
      setMainSourceId('');
      setReferenceAssetIds([]);
      return;
    }
    if (!activeCard) return;
    setName(activeCard.name);
    setNotes(activeCard.description ?? '');
    setSourceIds([...activeCard.sourceIds]);
    setMainSourceId(activeCard.mainSourceId);
    setReferenceAssetIds(defaultCardRefIds(activeCard));
  }, [creating, activeCard?.id, activeCard?.updatedAt]);

  const handleUploadSources = async (files: File[]) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (!imageFiles.length || busy) return;
    const remaining = 5 - sourceIds.length;
    if (remaining <= 0) {
      onNotify('每张人物卡最多上传 5 张原照', true);
      return;
    }
    setBusy(true);
    try {
      const added: string[] = [];
      for (const file of imageFiles.slice(0, remaining)) {
        const id = await upload(file, file.name || '人物原照', false);
        added.push(id);
      }
      const nextSources = [...sourceIds, ...added];
      setSourceIds(nextSources);
      if (!mainSourceId && added[0]) {
        setMainSourceId(added[0]);
      }
      if (referenceAssetIds.length === 0 && added[0]) {
        setReferenceAssetIds([added[0]]);
      }
      onNotify(`已上传 ${added.length} 张原照（记得点击「保存人物卡」）`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '上传原照失败', true);
    } finally {
      setBusy(false);
    }
  };

  // Support Ctrl+V image paste directly into active/new character card sources
  useEffect(() => {
    if (hidden) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      void handleUploadSources(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleClipboardPaste = async () => {
    if (!navigator.clipboard?.read) {
      onNotify('请直接按 Ctrl+V 粘贴剪贴板图片', true);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const mime = item.types.find(t => ['image/png', 'image/jpeg', 'image/webp'].includes(t));
        if (mime) {
          const blob = await item.getType(mime);
          files.push(new File([blob], `人物原照.${mime.split('/')[1] || 'png'}`, {type: mime}));
        }
      }
      if (!files.length) {
        onNotify('剪贴板里没有图片', true);
        return;
      }
      await handleUploadSources(files);
    } catch {
      onNotify('无法直接读取剪贴板，请直接按 Ctrl+V 粘贴', true);
    }
  };

  const togglePinkReference = (assetId: string) => {
    setReferenceAssetIds(prev => {
      if (prev.includes(assetId)) return prev.filter(id => id !== assetId);
      if (prev.length >= 5) {
        onNotify('粉框参考最多选择 5 张', true);
        return prev;
      }
      return [...prev, assetId];
    });
  };

  const removeSource = (id: string) => {
    const next = sourceIds.filter(item => item !== id);
    setSourceIds(next);
    if (mainSourceId === id) setMainSourceId(next[0] ?? '');
    setReferenceAssetIds(prev => prev.filter(item => item !== id));
  };

  const handleSaveCard = async (andUseInWorkbench = false) => {
    if (!name.trim()) {
      onNotify('请先填写人物名称', true);
      return;
    }
    if (sourceIds.length < 1 || sourceIds.length > 5) {
      onNotify('请上传 1–5 张人物原照', true);
      return;
    }
    const resolvedMain = sourceIds.includes(mainSourceId) ? mainSourceId : sourceIds[0];
    setBusy(true);
    try {
      const saved = await getTransport().rpc<CharacterCard>('card.save', {
        card: {
          ...(activeCard ? {id: activeCard.id} : {}),
          name: name.trim(),
          description: notes.trim(),
          tags: activeCard?.tags ?? [],
          sourceIds,
          mainSourceId: resolvedMain,
          referenceAssetIds,
        },
        ...(activeCard ? {expectedUpdatedAt: activeCard.updatedAt} : {}),
      });
      setCreating(false);
      setActiveCardId(saved.id);
      await onRefresh();
      if (andUseInWorkbench && !selectedInWorkbench.includes(saved.id)) {
        await onApplyCards([...selectedInWorkbench, saved.id]);
      }
      onNotify(andUseInWorkbench ? `人物卡「${saved.name}」已保存并加入创作` : `人物卡「${saved.name}」已保存`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存人物卡失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateTriView = async () => {
    if (!activeCard) return;
    setBusy(true);
    try {
      await getTransport().rpc('job.create', {
        request: {kind: 'character', characterId: activeCard.id, forceNew: true},
      });
      await onRefresh();
      onNotify(`已提交「${activeCard.name}」三视图生成任务`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '提交三视图任务失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmVersion = async (versionId: string, assetId: string) => {
    if (!activeCard) return;
    setBusy(true);
    try {
      await getTransport().rpc('card.confirm', {
        id: activeCard.id,
        versionId,
        expected: {assetId, cardUpdatedAt: activeCard.updatedAt},
      });
      await onRefresh();
      onNotify('已确认为当前三视图版本，并同步设为粉框创作参考');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '确认三视图失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleTrashToggle = async (restore: boolean) => {
    if (!activeCard) return;
    setBusy(true);
    try {
      await getTransport().rpc('card.trash', {id: activeCard.id, restore});
      await onRefresh();
      onNotify(restore ? `已恢复人物卡「${activeCard.name}」` : `已将「${activeCard.name}」移入回收站`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '操作失败', true);
    } finally {
      setBusy(false);
    }
  };

  const toggleWorkbenchSelection = (cardId: string) => {
    const exists = selectedInWorkbench.includes(cardId);
    const next = exists ? selectedInWorkbench.filter(id => id !== cardId) : [...selectedInWorkbench, cardId];
    void onApplyCards(next);
  };

  return (
    <section
      hidden={hidden}
      aria-label="人物卡管理"
      className={`flex-1 min-h-0 flex overflow-hidden bg-body ${hidden ? 'hidden' : ''}`}
    >
      {/* Left Directory: Full-Height Card List */}
      <aside className="w-[300px] shrink-0 h-full bg-surface border-r border-[var(--color-border)] flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-[var(--color-border)] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-primary">人物卡</h2>
              <Badge variant="neutral" label={String(state.cards.filter(c => !c.deletedAt).length)} />
            </div>
            <Button
              variant="primary"
              size="sm"
              label="新建"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => {
                setShowTrash(false);
                setCreating(true);
              }}
            />
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="搜索人物卡名称或备注…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary placeholder:text-disabled"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-[var(--color-border)]">
            <button
              type="button"
              onClick={() => {
                setShowTrash(false);
                setCreating(false);
              }}
              className={`flex-1 h-7 rounded-md text-xs font-medium transition cursor-pointer ${
                !showTrash ? 'bg-surface text-accent shadow-xs font-semibold' : 'text-secondary hover:text-primary'
              }`}
            >
              全部人物 ({state.cards.filter(c => !c.deletedAt).length})
            </button>
            <button
              type="button"
              onClick={() => {
                setShowTrash(true);
                setCreating(false);
              }}
              className={`flex-1 h-7 rounded-md text-xs font-medium transition cursor-pointer ${
                showTrash ? 'bg-surface text-accent shadow-xs font-semibold' : 'text-secondary hover:text-primary'
              }`}
            >
              回收站 ({state.cards.filter(c => Boolean(c.deletedAt)).length})
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-2.5 space-y-2">
          {visibleCards.length === 0 ? (
            <div className="py-12 text-center text-xs text-secondary">
              {showTrash ? '回收站里没有人物卡' : '暂无人物卡，点右上角「新建」开始'}
            </div>
          ) : (
            visibleCards.map(card => {
              const isSelected = !creating && activeCardId === card.id;
              const wbIndex = selectedInWorkbench.indexOf(card.id);
              const inWorkbench = wbIndex >= 0;
              const thumbId = defaultCardRefIds(card)[0] ?? card.mainSourceId;
              return (
                <div
                  key={card.id}
                  onClick={() => {
                    setCreating(false);
                    setActiveCardId(card.id);
                  }}
                  className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center gap-2.5 ${
                    isSelected
                      ? 'bg-accent-muted/70 border-[var(--color-accent)] shadow-xs'
                      : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                  }`}
                >
                  <AssetThumb
                    assetId={thumbId}
                    alt={card.name}
                    className="w-12 h-12 rounded-lg shrink-0"
                    placeholder="人物"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-primary truncate">{card.name}</span>
                      {inWorkbench && (
                        <span className="px-1.5 py-0.2 rounded bg-accent-bg text-on-accent text-[10px] font-semibold shrink-0">
                          {wbIndex === 0 ? '主' : `人物${wbIndex + 1}`}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-secondary mt-0.5">
                      {card.sourceIds.length} 原照 · {card.versions.filter(v => v.confirmed).length} 已确认三视图
                    </div>
                  </div>
                  {!card.deletedAt && (
                    <button
                      type="button"
                      title={inWorkbench ? '移出当前创作' : '加入当前创作（支持多人物）'}
                      onClick={event => {
                        event.stopPropagation();
                        toggleWorkbenchSelection(card.id);
                      }}
                      className={`h-7 px-2 rounded-lg text-[11px] font-medium border transition shrink-0 cursor-pointer ${
                        inWorkbench
                          ? 'bg-surface text-accent border-[var(--color-accent)]'
                          : 'bg-muted text-secondary border-[var(--color-border)] hover:text-accent hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      {inWorkbench ? '已选用' : '选用'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-2.5 border-t border-[var(--color-border)] shrink-0">
          <button
            type="button"
            onClick={() => onOpenLegacyCharacters(activeCard?.id)}
            className="w-full h-8 px-2.5 rounded-lg bg-muted hover:bg-accent-muted/70 border border-[var(--color-border)] text-xs text-secondary hover:text-accent flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            人物卡制作 / 全身参考预审
          </button>
        </div>
      </aside>

      {/* Right Full-Width 2K Character Workspace (2-column rich layout) */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto yz-scroll p-5">
        {!creating && !activeCard ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-secondary">
            <Users className="w-10 h-10 opacity-30" />
            <div className="text-sm font-medium text-primary">选择左侧人物卡，或创建新人物卡</div>
            <Button
              variant="primary"
              size="md"
              label="新建人物卡"
              icon={<UserPlus className="w-4 h-4" />}
              onClick={() => setCreating(true)}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Header Action Bar */}
            <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-semibold text-primary">
                    {creating ? '新建人物卡' : activeCard?.name}
                  </h1>
                  {activeCard && selectedInWorkbench.includes(activeCard.id) && (
                    <Badge variant="info" label="当前创作已选用" />
                  )}
                  {activeCard?.deletedAt && <Badge variant="warning" label="在回收站中" />}
                </div>
                <p className="text-xs text-secondary">
                  粉框选中的原照或已确认三视图会作为实际人物参考图送给模型（最多 5 张）。
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeCard && !activeCard.deletedAt && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      label={selectedInWorkbench.includes(activeCard.id) ? '移出当前创作' : '加入当前创作'}
                      onClick={() => toggleWorkbenchSelection(activeCard.id)}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      label="生成三视图"
                      icon={<Sparkles className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() => void handleGenerateTriView()}
                    />
                  </>
                )}
                {activeCard?.deletedAt ? (
                  <Button
                    variant="primary"
                    size="sm"
                    label="恢复人物卡"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() => void handleTrashToggle(true)}
                  />
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      label={busy ? '保存中…' : '保存人物卡'}
                      icon={<Save className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() => void handleSaveCard(false)}
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      label="保存并用于创作"
                      icon={<Check className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() => void handleSaveCard(true)}
                    />
                    {activeCard && (
                      <Button
                        variant="destructive"
                        size="sm"
                        label="移入回收站"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        isDisabled={busy}
                        onClick={() => void handleTrashToggle(false)}
                      />
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 2-Column 2K Workspace Body */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
              {/* Left Column: Basic Info + 1-5 Source Photos & Pink-Frame Selection */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-primary">人物名称 *</span>
                    <input
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="例如：林晚 / 角色一号"
                      className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-primary">备注说明（可选）</span>
                    <input
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="外貌气质、发型特征等备注"
                      className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-primary">人物原照 ({sourceIds.length} / 5)</span>
                      <Badge variant="info" label={`粉框参考 ${referenceAssetIds.length} 张`} />
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={e => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (files.length) void handleUploadSources(files);
                      }}
                    />
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        label="剪贴板粘贴"
                        icon={<Clipboard className="w-3.5 h-3.5" />}
                        isDisabled={busy || sourceIds.length >= 5}
                        onClick={() => void handleClipboardPaste()}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        label="上传原照"
                        icon={<Upload className="w-3.5 h-3.5" />}
                        isDisabled={busy || sourceIds.length >= 5}
                        onClick={() => fileInputRef.current?.click()}
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-secondary">
                    支持本地选图、拖入图片或直接按 Ctrl+V 粘贴；单击切换粉框参与，双击放大原图。
                  </p>

                  <div
                    onDragOver={e => {
                      if (e.dataTransfer.types.includes('Files')) e.preventDefault();
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      const files = Array.from(e.dataTransfer.files ?? []);
                      if (files.length) void handleUploadSources(files);
                    }}
                    className="grid grid-cols-3 gap-3"
                  >
                    {sourceIds.map(id => {
                      const isMain = mainSourceId === id;
                      const isPink = referenceAssetIds.includes(id);
                      return (
                        <div
                          key={id}
                          className={`rounded-xl overflow-hidden border-2 transition bg-muted flex flex-col ${
                            isPink
                              ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30'
                              : 'border-[var(--color-border)]'
                          }`}
                        >
                          <button
                            type="button"
                            onDoubleClick={event =>
                              showImage?.({id, alt: name || '原照', opener: event.currentTarget})
                            }
                            onClick={() => togglePinkReference(id)}
                            title="单击切换粉框参与 · 双击放大原图"
                            className="aspect-[3/4] w-full bg-muted overflow-hidden relative cursor-pointer"
                          >
                            <AssetThumb assetId={id} alt={name || '人物原照'} fit="contain" className="w-full h-full" />
                            {isMain && (
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-accent-bg text-on-accent text-[10px] font-semibold inline-flex items-center gap-0.5">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                主照
                              </span>
                            )}
                            {isPink && (
                              <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--color-accent)] text-white inline-flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </button>

                          <div className="p-1.5 bg-surface border-t border-[var(--color-border)] flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => setMainSourceId(id)}
                              disabled={isMain}
                              className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                                isMain ? 'text-accent font-semibold' : 'text-secondary hover:text-primary'
                              }`}
                            >
                              {isMain ? '主原照' : '设为主照'}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSource(id)}
                              title="移除原照"
                              className="w-5 h-5 rounded text-secondary hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {sourceIds.length < 5 && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="aspect-[3/4] rounded-xl border border-dashed border-[var(--color-border-emphasized)] bg-muted/60 hover:bg-accent-muted/50 text-secondary hover:text-accent flex flex-col items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Upload className="w-5 h-5" />
                        <span className="text-xs font-medium">添加原照</span>
                        <span className="text-[10px]">最多 5 张</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Tri-View Versions & Confirmation */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-primary">
                      人物三视图版本 ({activeCard?.versions.length ?? 0})
                    </h3>
                    <p className="text-[11px] text-secondary mt-0.5">
                      白底、白衬衫、正面 / 45° / 90° 标准三视图；确认后可勾选粉框用于稳定保脸。
                    </p>
                  </div>
                  {activeCard && !activeCard.deletedAt && (
                    <Button
                      variant="secondary"
                      size="sm"
                      label="生成新三视图"
                      icon={<Sparkles className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() => void handleGenerateTriView()}
                    />
                  )}
                </div>

                {!activeCard || activeCard.versions.length === 0 ? (
                  <div className="min-h-[260px] rounded-xl bg-muted/60 border border-dashed border-[var(--color-border-emphasized)] flex flex-col items-center justify-center text-center gap-2 p-6 text-secondary">
                    <Sparkles className="w-7 h-7 opacity-35" />
                    <div className="text-xs font-medium text-primary">暂无三视图版本</div>
                    <p className="text-[11px] max-w-xs">
                      保存 1–5 张清晰原照后，点击「生成新三视图」即可生成标准白底三视图并确认入库。
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {[...activeCard.versions]
                      .sort((a, b) => b.createdAt - a.createdAt)
                      .map(ver => {
                        const isActive = activeCard.activeVersionId === ver.id;
                        const isPink = referenceAssetIds.includes(ver.assetId);
                        return (
                          <div
                            key={ver.id}
                            className={`rounded-xl overflow-hidden border-2 bg-muted flex flex-col ${
                              isPink
                                ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30'
                                : 'border-[var(--color-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              onDoubleClick={event =>
                                showImage?.({
                                  id: ver.assetId,
                                  alt: `${activeCard.name} 三视图`,
                                  opener: event.currentTarget,
                                })
                              }
                              onClick={() => {
                                if (ver.confirmed) togglePinkReference(ver.assetId);
                              }}
                              title={ver.confirmed ? '单击切换粉框参与 · 双击放大原图' : '双击放大查看，确认后可加入粉框'}
                              className="aspect-[4/3] w-full bg-muted overflow-hidden relative cursor-pointer"
                            >
                              <AssetThumb
                                assetId={ver.assetId}
                                alt={`${activeCard.name} 三视图`}
                                fit="contain"
                                className="w-full h-full"
                              />
                              <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                                {ver.confirmed && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold inline-flex items-center gap-0.5">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    {isActive ? '当前确认' : '已确认'}
                                  </span>
                                )}
                              </div>
                              {isPink && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--color-accent)] text-white inline-flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </button>

                            <div className="p-2 bg-surface border-t border-[var(--color-border)] flex items-center justify-between gap-2">
                              <span className="text-[10px] text-secondary tabular-nums">
                                {dateLabel(ver.createdAt)}
                              </span>
                              {ver.confirmed ? (
                                <button
                                  type="button"
                                  onClick={() => togglePinkReference(ver.assetId)}
                                  className={`text-[11px] font-medium cursor-pointer ${
                                    isPink ? 'text-accent' : 'text-secondary hover:text-primary'
                                  }`}
                                >
                                  {isPink ? '✓ 粉框参与中' : '+ 设为粉框参考'}
                                </button>
                              ) : (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  label="确认此三视图"
                                  isDisabled={busy}
                                  onClick={() => void handleConfirmVersion(ver.id, ver.assetId)}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
