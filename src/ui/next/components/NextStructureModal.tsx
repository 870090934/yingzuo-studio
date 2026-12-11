import {useCallback,useEffect,useMemo,useRef,useState,type DragEvent} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Copy,
  FolderOpen,
  ImagePlus,
  ScanSearch,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {AppState,Job} from '../../../shared/types';
import {ACTIVE_STATUSES} from '../../../shared/domain';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {
  findStructureRecipe,
  hasStructurePrompt,
  hasStructureResult,
  structureAnalysisStart,
  structureRecipeName,
} from '../../../shared/structure-analysis';
import {dateLabel,upload} from '../../api';
import {jobStatusNames} from '../../jobDetails';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';
import {NextAssetPickerDialog} from './NextAssetPickerDialog';

export interface NextStructureModalProps {
  state: AppState;
  initialSourceId?: string;
  initialJobId?: string;
  onClose: () => void;
  onApplyPrompt: (text: string) => Promise<{saved: boolean; duplicate?: boolean; error?: string}>;
  onOpenAsset?: (assetId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextStructureModal({
  state,
  initialSourceId,
  initialJobId,
  onClose,
  onApplyPrompt,
  onOpenAsset,
  onRefresh,
  onNotify,
}: NextStructureModalProps) {
  const candidates = useMemo(
    () => state.assets.filter(a => !a.deletedAt && !isClassifiedAsset(a)),
    [state.assets],
  );
  const records = useMemo(
    () =>
      state.jobs
        .filter(job => (!job.hidden && job.snapshot.structureAnalysis) || hasStructureResult(job))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [state.jobs],
  );

  const initialRecord = useMemo(
    () => (initialJobId ? records.find(j => j.id === initialJobId) : undefined),
    [initialJobId, records],
  );

  const [sourceId, setSourceId] = useState<string>(
    () => initialRecord?.snapshot.sourceId ?? initialSourceId ?? state.draft.sourceId ?? candidates[0]?.id ?? '',
  );
  const [selectedJobId, setSelectedJobId] = useState<string | undefined>(() => {
    if (initialJobId) return initialJobId;
    if (initialSourceId) return records.find(j => j.snapshot.sourceId === initialSourceId)?.id;
    return records[0]?.id;
  });
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [collectingKey, setCollectingKey] = useState<string | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteGuardRef = useRef(false);

  const {recipe, issue: recipeIssue} = useMemo(() => findStructureRecipe(state.templates), [state.templates]);

  const selectedSource = useMemo(
    () => state.assets.find(a => a.id === sourceId && !a.deletedAt),
    [state.assets, sourceId],
  );

  // Strict task-source alignment: when a history job is explicitly selected, show that exact job.
  const activeJob: Job | undefined = useMemo(() => {
    if (selectedJobId) return records.find(j => j.id === selectedJobId);
    if (sourceId) return records.find(j => j.snapshot.sourceId === sourceId);
    return records[0];
  }, [records, selectedJobId, sourceId]);

  const activeJobSource = useMemo(
    () => (activeJob?.snapshot.sourceId ? state.assets.find(a => a.id === activeJob.snapshot.sourceId && !a.deletedAt) : undefined),
    [state.assets, activeJob?.snapshot.sourceId],
  );

  const pendingOnSelectedSource = Boolean(
    activeJob &&
      activeJob.snapshot.sourceId === sourceId &&
      (ACTIVE_STATUSES.has(activeJob.status) || activeJob.status === 'interrupted'),
  );

  const importLocalImage = useCallback(
    async (files: File[], fallbackName: string) => {
      const images = files.filter(f => f.type.startsWith('image/'));
      if (images.length === 0) return;
      if (images.length > 1) {
        const msg = '画面结构分析一次仅支持导入 1 张图片，请单张选择或粘贴。';
        setInlineError(msg);
        onNotify(msg, true);
        return;
      }
      if (importing) return;
      setImporting(true);
      setInlineError('');
      try {
        const file = images[0];
        const id = await upload(file, file.name || fallbackName, false);
        setSourceId(id);
        setSelectedJobId(undefined);
        await onRefresh();
        onNotify(`已导入分析原图「${file.name || fallbackName}」`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '导入图片失败';
        setInlineError(msg);
        onNotify(msg, true);
      } finally {
        setImporting(false);
      }
    },
    [importing, onRefresh, onNotify],
  );

  // Global Ctrl+V image paste inside the modal (never swallows plain-text paste).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (libraryOpen) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) {
        return;
      }
      const files: File[] = [];
      for (const f of Array.from(event.clipboardData?.files ?? [])) {
        if (f.type.startsWith('image/')) files.push(f);
      }
      if (files.length === 0) {
        for (const item of Array.from(event.clipboardData?.items ?? [])) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) files.push(f);
          }
        }
      }
      if (files.length === 0) return; // Plain-text paste passes through untouched.
      event.preventDefault();
      event.stopPropagation();
      if (pasteGuardRef.current) return;
      pasteGuardRef.current = true;
      void importLocalImage(files, '粘贴的分析原图.png').finally(() => {
        pasteGuardRef.current = false;
      });
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  }, [libraryOpen, importLocalImage]);

  // Escape closes asset picker first, then modal.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (libraryOpen) {
          e.preventDefault();
          setLibraryOpen(false);
        } else if (!busy && !importing) {
          e.preventDefault();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [libraryOpen, busy, importing, onClose]);

  const handleClipboardButton = async () => {
    if (importing) return;
    if (!navigator.clipboard?.read) {
      onNotify('当前浏览器不支持读取剪贴板图片，请直接按 Ctrl+V 粘贴', true);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const imageFiles: File[] = [];
      for (const item of items) {
        const mime = item.types.find(t => t.startsWith('image/'));
        if (!mime) continue;
        const blob = await item.getType(mime);
        const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        imageFiles.push(new File([blob], `剪贴板图片.${ext}`, {type: mime}));
      }
      if (imageFiles.length === 0) {
        onNotify('剪贴板中未检测到图片', true);
        return;
      }
      await importLocalImage(imageFiles, '剪贴板图片.png');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '读取剪贴板失败，可直接按 Ctrl+V 粘贴', true);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) void importLocalImage(files, '拖入的分析原图.png');
  };

  const handleStart = async () => {
    if (busy || importing) return;
    setInlineError('');
    if (!selectedSource) {
      const msg = '请先选择或粘贴一张可用的分析原图';
      setInlineError(msg);
      onNotify(msg, true);
      return;
    }
    if (!recipe) {
      const msg = recipeIssue ?? `未找到唯一有效的「${structureRecipeName}」反推配方`;
      setInlineError(msg);
      onNotify(msg, true);
      return;
    }
    setBusy(true);
    try {
      const res = await getTransport().rpc<{id: string}>(structureAnalysisStart, {
        request: {sourceId: selectedSource.id, recipeId: recipe.id, version: recipe.version},
      });
      setSelectedJobId(res.id);
      await onRefresh();
      onNotify(`已使用「${recipe.name} · v${recipe.version}」启动画面结构分析`);
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : '启动画面结构分析失败';
      setInlineError(msg);
      onNotify(msg, true);
    } finally {
      setBusy(false);
    }
  };

  const handleCollectSection = async (item: {label: string; value: string}, idx: number) => {
    const selected = window.getSelection()?.toString().trim() ?? '';
    const isSnippet = Boolean(selected && selected !== item.value && item.value.includes(selected));
    const value = isSnippet ? selected : item.value;
    const key = `${idx}:${item.label}:${value}`;
    setCollectingKey(key);
    try {
      await getTransport().rpc('structure.collect', {label: item.label, value, enabled: true});
      await onRefresh();
      onNotify(isSnippet ? `已收录「${item.label}」选段到画面结构摘录` : `已收录「${item.label}」整项到画面结构摘录`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '收录结构摘录失败', true);
    } finally {
      setCollectingKey(null);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => onNotify(`${label}已复制`))
      .catch(() => onNotify(`复制${label}失败`, true));
  };

  const handleApply = async () => {
    if (!activeJob || !hasStructurePrompt(activeJob) || !activeJob.reversePrompt?.trim()) return;
    setInlineError('');
    const res = await onApplyPrompt(activeJob.reversePrompt.trim());
    if (!res.saved && res.error) {
      setInlineError(res.error);
    }
  };

  const sections = activeJob?.analysis?.sections ?? [];
  const promptText = activeJob && hasStructurePrompt(activeJob) ? (activeJob.reversePrompt ?? '').trim() : '';
  const variantText = activeJob?.analysis?.variant?.trim() ?? '';
  const savedNotes = state.prefs.structureNotes ?? [];
  const activeRecipeMeta = activeJob?.snapshot.reverseTemplate;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy && !importing && !libraryOpen) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="画面结构分析"
        className="w-[min(1340px,95vw)] h-[90dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center shrink-0">
              <ScanSearch className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-primary">画面结构分析</h2>
                <Badge
                  variant={recipe ? 'info' : 'warning'}
                  label={recipe ? `固定配方 · ${recipe.name} · v${recipe.version}` : `配方不可用 · ${structureRecipeName}`}
                />
              </div>
              <p className="text-[11px] text-secondary truncate">
                展开查看有序结构分项、完整中文成片提示词与同风格变体；支持资产库选图、本地上传与 Ctrl+V 粘贴
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭画面结构分析"
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] overflow-hidden">
          {/* Left Column: Source Input + History */}
          <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-4 space-y-4 bg-surface">
            <div className="p-3.5 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary">待分析图片</span>
                <Button
                  variant="primary"
                  size="sm"
                  label={busy ? '启动中…' : '开始结构分析'}
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                  isDisabled={busy || importing || !selectedSource || !recipe || pendingOnSelectedSource}
                  onClick={() => void handleStart()}
                />
              </div>

              {/* Preview + Drag & Drop Zone */}
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`rounded-xl bg-muted border-2 transition h-[210px] overflow-hidden flex items-center justify-center relative ${
                  dragOver
                    ? 'border-[var(--color-accent)] bg-accent-muted/40'
                    : 'border-dashed border-[var(--color-border-emphasized)]'
                }`}
              >
                {selectedSource ? (
                  <>
                    <AssetThumb assetId={selectedSource.id} alt={selectedSource.name} fit="contain" className="w-full h-full" />
                    <div className="absolute bottom-1.5 left-1.5 right-1.5 px-2 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-[10px] text-white flex items-center justify-between gap-2">
                      <span className="truncate">{selectedSource.name}</span>
                      <span className="tabular-nums shrink-0 opacity-85">
                        {selectedSource.width}×{selectedSource.height}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-xs text-secondary px-4 text-center">
                    <ImagePlus className="w-6 h-6 opacity-45" />
                    <span>拖入图片、按 Ctrl+V 粘贴，或从资产库选择</span>
                  </div>
                )}
              </div>

              {/* Input Source Controls: Asset Library / Local Upload / Clipboard Paste */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setLibraryOpen(true)}
                  className="h-8 px-2 rounded-lg bg-surface border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[11px] font-medium text-primary inline-flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="truncate">从资产库选</span>
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-2 rounded-lg bg-surface border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[11px] font-medium text-primary inline-flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="truncate">上传图片</span>
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleClipboardButton()}
                  className="h-8 px-2 rounded-lg bg-surface border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[11px] font-medium text-primary inline-flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="truncate">粘贴图片</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (files.length > 0) void importLocalImage(files, '上传的分析原图.png');
                  }}
                />
              </div>

              {(recipeIssue || inlineError) && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300 leading-relaxed"
                >
                  {inlineError || recipeIssue}
                </div>
              )}

              {/* Quick Recent Assets */}
              {candidates.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-secondary">
                    <span>最近资产快选</span>
                    <button
                      type="button"
                      onClick={() => setLibraryOpen(true)}
                      className="text-accent hover:underline cursor-pointer"
                    >
                      查看全部 ({candidates.length})
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 max-h-32 overflow-y-auto yz-scroll">
                    {candidates.slice(0, 15).map(asset => (
                      <button
                        key={asset.id}
                        type="button"
                        title={asset.name}
                        onClick={() => {
                          setSourceId(asset.id);
                          setSelectedJobId(records.find(j => j.snapshot.sourceId === asset.id)?.id);
                          setInlineError('');
                        }}
                        className={`aspect-[3/4] rounded-lg overflow-hidden border-2 cursor-pointer ${
                          sourceId === asset.id
                            ? 'border-[var(--color-accent)]'
                            : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                        }`}
                      >
                        <AssetThumb assetId={asset.id} alt={asset.name} fit="contain" className="w-full h-full" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Analysis History */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary">分析历史 ({records.length})</span>
                <span className="text-[10px] text-secondary">点击直接回读，不重跑模型</span>
              </div>
              {records.length === 0 ? (
                <div className="p-4 rounded-xl bg-card border border-[var(--color-border)] text-xs text-secondary text-center">
                  暂无画面结构分析记录
                </div>
              ) : (
                <div className="space-y-1.5">
                  {records.map(job => {
                    const active = activeJob?.id === job.id;
                    const jobSource = job.snapshot.sourceId
                      ? state.assets.find(a => a.id === job.snapshot.sourceId && !a.deletedAt)
                      : undefined;
                    const tpl = job.snapshot.reverseTemplate;
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => {
                          setSelectedJobId(job.id);
                          if (job.snapshot.sourceId) setSourceId(job.snapshot.sourceId);
                          setInlineError('');
                        }}
                        className={`w-full p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          active
                            ? 'bg-accent-muted/75 border-[var(--color-accent)]'
                            : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                        }`}
                      >
                        {job.snapshot.sourceId ? (
                          <AssetThumb assetId={job.snapshot.sourceId} alt={jobSource?.name || '原图'} className="w-10 h-10 rounded-lg shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-muted shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-primary truncate">
                            {jobSource?.name || '原图不可用'}
                          </div>
                          <div className="text-[10px] text-secondary truncate mt-0.5">
                            {tpl ? `${tpl.name} · v${tpl.version}` : '结构分析'} · {dateLabel(job.updatedAt)}
                          </div>
                        </div>
                        <Badge
                          variant={ACTIVE_STATUSES.has(job.status) ? 'info' : job.status === 'failed' || job.status === 'interrupted' ? 'warning' : 'neutral'}
                          label={jobStatusNames[job.status] ?? job.status}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Structured Breakdown + Full Prompt + Variant */}
          <div className="h-full overflow-y-auto yz-scroll p-5 bg-body space-y-4">
            {!activeJob ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-secondary">
                <ScanSearch className="w-9 h-9 opacity-30" />
                <span>选择左侧图片并点击「开始结构分析」，结构分项、成片提示词与变体将在此完整展示</span>
              </div>
            ) : (
              <>
                {/* Active Job Header */}
                <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {activeJob.snapshot.sourceId && (
                      <button
                        type="button"
                        disabled={!activeJobSource || !onOpenAsset}
                        onClick={() => activeJobSource && onOpenAsset?.(activeJobSource.id)}
                        title={activeJobSource ? `查看分析原图：${activeJobSource.name}` : '原图不可用'}
                        className={`w-12 h-12 rounded-xl overflow-hidden border border-[var(--color-border)] shrink-0 ${
                          activeJobSource && onOpenAsset ? 'cursor-pointer hover:border-[var(--color-accent)]' : ''
                        }`}
                      >
                        <AssetThumb assetId={activeJob.snapshot.sourceId} alt={activeJobSource?.name || '分析原图'} className="w-full h-full" />
                      </button>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-primary truncate">
                          {activeJobSource?.name || '原图不可用'}
                        </span>
                        <Badge
                          variant={ACTIVE_STATUSES.has(activeJob.status) ? 'info' : activeJob.status === 'failed' || activeJob.status === 'interrupted' ? 'warning' : 'neutral'}
                          label={jobStatusNames[activeJob.status] ?? activeJob.status}
                        />
                        {activeRecipeMeta && (
                          <Badge variant="neutral" label={`${activeRecipeMeta.name} · v${activeRecipeMeta.version}`} />
                        )}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {activeJob.stage || '画面结构分析'} · 更新于 {dateLabel(activeJob.updatedAt)}
                        {sections.length > 0 ? ` · 共 ${sections.length} 个结构分项` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {promptText && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          label="复制提示词"
                          icon={<Copy className="w-3.5 h-3.5" />}
                          onClick={() => handleCopyText(promptText, '中文成片提示词')}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          label="应用到主草稿"
                          icon={<Check className="w-3.5 h-3.5" />}
                          isDisabled={!activeJobSource}
                          onClick={() => void handleApply()}
                        />
                      </>
                    )}
                  </div>
                </div>

                {activeJob.error && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
                  >
                    {activeJob.error}
                  </div>
                )}

                {/* 1. Structured Sections Breakdown (Default Visible!) */}
                {sections.length > 0 ? (
                  <section
                    aria-label="画面解构分项"
                    className="rounded-2xl bg-card border border-[var(--color-border)] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-[var(--color-border)] bg-surface/60 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-primary">画面解构（{sections.length} 项）</span>
                      </div>
                      <span className="text-[11px] text-secondary">
                        选中文字再点「收录」可仅收录选段，不选则收录整项
                      </span>
                    </div>
                    <dl className="divide-y divide-[var(--color-border)]">
                      {sections.map((item, idx) => {
                        const isCollected = savedNotes.some(n => n.label === item.label && n.value === item.value);
                        const isBusyCollect = collectingKey?.startsWith(`${idx}:${item.label}:`) ?? false;
                        return (
                          <div
                            key={`${idx}-${item.label}`}
                            className="px-4 py-3 grid grid-cols-1 md:grid-cols-[148px_minmax(0,1fr)] gap-2 md:gap-4 items-start hover:bg-muted/35 transition"
                          >
                            <dt className="text-xs font-semibold text-accent pt-0.5 break-words">{item.label}</dt>
                            <dd className="min-w-0 flex items-start justify-between gap-3">
                              <p className="text-xs text-primary leading-relaxed whitespace-pre-wrap break-words flex-1 select-text">
                                {item.value}
                              </p>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title="复制此分项"
                                  onClick={() => handleCopyText(`${item.label}：${item.value}`, item.label)}
                                  className="h-7 px-2 rounded-lg border border-[var(--color-border)] bg-surface hover:border-[var(--color-border-emphasized)] text-[11px] text-secondary hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusyCollect}
                                  title="未选中文字时收录整项；选中该项中的一段文字后点击，仅收录所选片段"
                                  onMouseDown={e => e.preventDefault()}
                                  onClick={() => void handleCollectSection(item, idx)}
                                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                                    isCollected
                                      ? 'bg-accent-muted border-[var(--color-accent)] text-accent'
                                      : 'bg-surface border-[var(--color-border)] text-primary hover:border-[var(--color-accent)] hover:text-accent'
                                  }`}
                                >
                                  {isCollected ? (
                                    <BookmarkCheck className="w-3 h-3" />
                                  ) : (
                                    <BookmarkPlus className="w-3 h-3" />
                                  )}
                                  <span>{isCollected ? '已收录' : '收录'}</span>
                                </button>
                              </div>
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </section>
                ) : (
                  <div className="p-10 rounded-2xl bg-card border border-[var(--color-border)] text-center text-xs text-secondary">
                    {ACTIVE_STATUSES.has(activeJob.status)
                      ? '正在分析画面结构，请稍候…'
                      : activeJob.status === 'interrupted'
                        ? '本次分析任务状态待核对，请在任务中心核对结果。'
                        : '暂无可展示的结构分项'}
                  </div>
                )}

                {/* 2. Full Generation Prompt */}
                {promptText && (
                  <section
                    aria-label="中文成片提示词"
                    className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-primary">中文成片提示词</span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          label="复制"
                          icon={<Copy className="w-3.5 h-3.5" />}
                          onClick={() => handleCopyText(promptText, '中文成片提示词')}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          label="应用到主草稿"
                          icon={<Check className="w-3.5 h-3.5" />}
                          isDisabled={!activeJobSource}
                          onClick={() => void handleApply()}
                        />
                      </div>
                    </div>
                    <pre className="p-3.5 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words leading-relaxed font-sans select-text">
                      {promptText}
                    </pre>
                  </section>
                )}

                {/* 3. Same-Style Variant Prompt (when present) */}
                {variantText && (
                  <section
                    aria-label="同风格变体提示词"
                    className="p-4 rounded-2xl bg-card border border-[var(--color-border-emphasized)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-accent">同风格变体提示词</span>
                        <Badge variant="info" label="保持媒介与画风" />
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        label="复制变体"
                        icon={<Copy className="w-3.5 h-3.5" />}
                        onClick={() => handleCopyText(variantText, '同风格变体提示词')}
                      />
                    </div>
                    <pre className="p-3.5 rounded-xl bg-accent-muted/35 border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words leading-relaxed font-sans select-text">
                      {variantText}
                    </pre>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Full Asset Library Picker Dialog */}
      {libraryOpen && (
        <NextAssetPickerDialog
          title="选择画面结构分析原图"
          state={state}
          activeId={sourceId}
          excludeClassified
          onSelect={id => {
            setSourceId(id);
            setSelectedJobId(records.find(j => j.snapshot.sourceId === id)?.id);
            setLibraryOpen(false);
            setInlineError('');
          }}
          onClose={() => setLibraryOpen(false)}
        />
      )}
    </div>
  );
}
