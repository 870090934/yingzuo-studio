import {useEffect,useMemo,useState} from 'react';
import {Badge,Button,Switch} from '@astryxdesign/core';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  FileText,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {AppState,Template} from '../../../shared/types';
import {normalizeGenerationInputs} from '../../../shared/preparation';
import {blankTemplate} from '../../Templates';
import {CategoryPrompts} from '../../category-reverse/CategoryPrompts';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

export type RecipesTab = 'generation' | 'reverse' | 'category' | 'body' | 'continue' | 'fixed';

const TAB_LABELS: {id: RecipesTab; label: string}[] = [
  {id: 'generation', label: '生图配方'},
  {id: 'reverse', label: '反推方案'},
  {id: 'category', label: '分类反推配方'},
  {id: 'body', label: '身材配方'},
  {id: 'continue', label: '继续创作'},
  {id: 'fixed', label: '固定附加提示词'},
];

export interface NextRecipesModalProps {
  state: AppState;
  initialTab?: RecipesTab;
  initialDraftPrompt?: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSaveDraftExtraToggle?: (enabled: boolean) => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextRecipesModal({
  state,
  initialTab = 'generation',
  initialDraftPrompt,
  onClose,
  onRefresh,
  onSaveDraftExtraToggle,
  onNotify,
}: NextRecipesModalProps) {
  const [tab, setTab] = useState<RecipesTab>(initialTab);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [creating, setCreating] = useState(Boolean(initialDraftPrompt));
  const [showDiff, setShowDiff] = useState(false);
  const [name, setName] = useState(initialDraftPrompt ? '我的新配方' : '');
  const [instruction, setInstruction] = useState(initialDraftPrompt ?? '');
  const [busy, setBusy] = useState(false);

  // Fixed extra prompt state
  const [extraText, setExtraText] = useState(state.prefs.generationExtraPrompt ?? '');
  const [extraAuto, setExtraAuto] = useState(Boolean(state.prefs.generationExtraPromptAutomatic));

  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);

  const list = useMemo(() => {
    if (tab === 'fixed' || tab === 'category') return [];
    return state.templates
      .filter(t => !t.deletedAt && t.kind === tab)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [state.templates, tab]);

  const activeTemplate: Template | undefined = useMemo(
    () => (creating ? undefined : list.find(t => t.id === selectedId) ?? list[0]),
    [creating, list, selectedId],
  );

  useEffect(() => {
    if (tab === 'fixed' || creating) return;
    if (activeTemplate) {
      setName(activeTemplate.name);
      setInstruction(activeTemplate.instruction ?? '');
    } else {
      setName('');
      setInstruction('');
    }
  }, [tab, creating, activeTemplate?.id, activeTemplate?.version]);

  const handleSaveTemplate = async () => {
    if (tab === 'fixed' || tab === 'category') return;
    if (!name.trim() || !instruction.trim()) {
      onNotify('请填写方案名称与正文内容', true);
      return;
    }
    setBusy(true);
    try {
      const base = activeTemplate ? {...activeTemplate} : blankTemplate(tab);
      const saved = await getTransport().rpc<Template>('template.save', {
        template: {
          ...base,
          kind: tab,
          name: name.trim(),
          instruction: instruction.trim(),
        },
      });
      setCreating(false);
      setSelectedId(saved.id);
      await onRefresh();
      onNotify(`方案「${saved.name}」已保存`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存方案失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleAdopt = async (tpl: Template) => {
    setBusy(true);
    try {
      if (tpl.kind === 'generation' || tpl.kind === 'body') {
        await getTransport().rpc('template.adoptExact', {
          identity: {id: tpl.id, kind: tpl.kind, version: tpl.version},
          expectedDraft: state.draft,
        });
      } else if (tpl.kind === 'reverse') {
        await getTransport().rpc('prefs.save', {
          prefs: {quick: {reverseTemplateId: tpl.id}},
        });
      }
      await onRefresh();
      onNotify(`已采用「${tpl.name}」`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '采用方案失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExtraPrompt = async (enableInDraft = false) => {
    setBusy(true);
    try {
      await getTransport().rpc('prefs.save', {
        prefs: {
          generationExtraPrompt: extraText.trim(),
          generationExtraPromptAutomatic: extraAuto,
        },
      });
      if (enableInDraft && extraText.trim() && onSaveDraftExtraToggle) {
        await onSaveDraftExtraToggle(true);
      }
      await onRefresh();
      onNotify('固定附加提示词已保存');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存固定附加提示词失败', true);
    } finally {
      setBusy(false);
    }
  };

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
        aria-label="配方与方案库"
        className="w-[min(1180px,93vw)] h-[86dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              {tab === 'fixed' ? <FileText className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">配方与方案库</h2>
              <p className="text-[11px] text-secondary">管理生图配方、反推方案、身材配方、继续创作模板与固定附加提示词</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭方案库"
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Tabs */}
        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-surface flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {TAB_LABELS.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setCreating(false);
                  setSelectedId(undefined);
                }}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-accent-muted text-accent font-semibold'
                    : 'text-secondary hover:bg-muted hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab !== 'fixed' && (
            <Button
              variant="primary"
              size="sm"
              label={`新建${TAB_LABELS.find(t => t.id === tab)?.label ?? '方案'}`}
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => {
                setCreating(true);
                setName('');
                setInstruction('');
              }}
            />
          )}
        </div>

        {tab === 'fixed' ? (
          <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-6 bg-body">
            <div className="max-w-3xl mx-auto p-5 rounded-2xl bg-card border border-[var(--color-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-primary">固定附加提示词</h3>
                  <p className="text-xs text-secondary mt-0.5">
                    独立于主面板正文与生图配方，可随每次生图自动或手动附带在末尾。
                  </p>
                </div>
                <Switch
                  label="每次生图自动附加"
                  value={extraAuto}
                  onChange={setExtraAuto}
                />
              </div>

              <textarea
                value={extraText}
                onChange={e => setExtraText(e.target.value)}
                rows={10}
                placeholder="填写希望固定附带的画质、光影、质感或负向约束要求…"
                className="w-full p-3.5 rounded-xl bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-sm leading-relaxed text-primary"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-secondary tabular-nums">{extraText.trim().length} 字</span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    label="保存"
                    icon={<Save className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() => void handleSaveExtraPrompt(false)}
                  />
                  {!extraAuto && (
                    <Button
                      variant="primary"
                      size="sm"
                      label="保存并在当前草稿启用"
                      icon={<Check className="w-3.5 h-3.5" />}
                      isDisabled={busy || !extraText.trim()}
                      onClick={() => void handleSaveExtraPrompt(true)}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : tab === 'category' ? (
          <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-5 bg-body">
            <div className="max-w-4xl mx-auto p-5 rounded-2xl bg-card border border-[var(--color-border)] yz-category-prompts">
              <CategoryPrompts
                prefs={state.prefs}
                notify={(message, error) => {
                  onNotify(message, error);
                  if (!error) void onRefresh();
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] overflow-hidden">
            {/* Left List */}
            <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-3 space-y-2 bg-surface">
              {list.length === 0 ? (
                <div className="py-12 text-center text-xs text-secondary">暂无保存的方案，点右上角新建</div>
              ) : (
                list.map(tpl => {
                  const selected = !creating && activeTemplate?.id === tpl.id;
                  const adopted =
                    (tpl.kind === 'generation' && inputs.generationRecipeId === tpl.id) ||
                    (tpl.kind === 'body' && inputs.bodyTemplateId === tpl.id) ||
                    (tpl.kind === 'reverse' && state.prefs.quick.reverseTemplateId === tpl.id);
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => {
                        setCreating(false);
                        setSelectedId(tpl.id);
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-accent-muted/70 border-[var(--color-accent)] shadow-xs'
                          : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {tpl.coverAssetId && (
                          <div className="w-10 h-12 rounded-lg overflow-hidden border border-[var(--color-border)] bg-muted shrink-0">
                            <AssetThumb assetId={tpl.coverAssetId} alt={tpl.name} fit="cover" className="w-full h-full" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-primary truncate">{tpl.name}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {adopted && <Badge variant="info" label="已采用" />}
                              {tpl.isDefault && <Badge variant="neutral" label="默认" />}
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-secondary">
                            <span>v{tpl.version} · {(tpl.instruction ?? '').length} 字</span>
                        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            title="上移"
                            onClick={() =>
                              void getTransport()
                                .rpc('template.move', {id: tpl.id, direction: -1})
                                .then(() => onRefresh())
                            }
                            className="w-5 h-5 rounded hover:bg-muted inline-flex items-center justify-center cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="下移"
                            onClick={() =>
                              void getTransport()
                                .rpc('template.move', {id: tpl.id, direction: 1})
                                .then(() => onRefresh())
                            }
                            className="w-5 h-5 rounded hover:bg-muted inline-flex items-center justify-center cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right Editor */}
            <div className="h-full overflow-y-auto yz-scroll p-5 bg-body">
              <div className="p-5 rounded-2xl bg-card border border-[var(--color-border)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-primary">
                    {creating ? '新建方案' : activeTemplate ? `${activeTemplate.name} · v${activeTemplate.version}` : '编辑方案'}
                  </h3>
                  {activeTemplate && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!creating && instruction !== (activeTemplate.instruction ?? '') && (
                        <button
                          type="button"
                          onClick={() => setShowDiff(v => !v)}
                          className={`h-8 px-2.5 rounded-lg border text-xs transition cursor-pointer ${
                            showDiff
                              ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                              : 'bg-muted text-primary border-[var(--color-border)] hover:bg-surface'
                          }`}
                        >
                          {showDiff ? '关闭改动对比' : '对比改动 (Diff)'}
                        </button>
                      )}
                      {(activeTemplate.kind === 'generation' ||
                        activeTemplate.kind === 'body' ||
                        activeTemplate.kind === 'reverse') && (
                        <Button
                          variant="primary"
                          size="sm"
                          label="采用到当前草稿"
                          icon={<Check className="w-3.5 h-3.5" />}
                          isDisabled={busy}
                          onClick={() => void handleAdopt(activeTemplate)}
                        />
                      )}
                      {!activeTemplate.isDefault && (
                        <Button
                          variant="secondary"
                          size="sm"
                          label="设为默认"
                          icon={<Star className="w-3.5 h-3.5" />}
                          isDisabled={busy}
                          onClick={() =>
                            void getTransport()
                              .rpc('template.default', {id: activeTemplate.id})
                              .then(() => onRefresh())
                              .then(() => onNotify('已设为默认方案'))
                          }
                        />
                      )}
                      <Button
                        variant="destructive"
                        size="sm"
                        label="删除"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        isDisabled={busy}
                        onClick={() => {
                          if (!confirm(`确定删除方案「${activeTemplate.name}」？`)) return;
                          void getTransport()
                            .rpc('template.delete', {id: activeTemplate.id})
                            .then(() => {
                              setSelectedId(undefined);
                              return onRefresh();
                            })
                            .then(() => onNotify('方案已删除'));
                        }}
                      />
                    </div>
                  )}
                </div>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-primary">方案名称</span>
                  <input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="给这套方案起个名字"
                    className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-primary">方案正文</span>
                  {showDiff && activeTemplate && !creating && (
                    <div className="p-3 rounded-xl bg-muted/60 border border-[var(--color-border)] text-[11px] space-y-1 max-h-44 overflow-y-auto yz-scroll font-mono">
                      <div className="text-[10px] font-sans font-semibold text-secondary mb-1">
                        与已保存 v{activeTemplate.version} 行级差异对比
                      </div>
                      {(() => {
                        const oldLines = (activeTemplate.instruction ?? '').split(/\r?\n/);
                        const newLines = instruction.split(/\r?\n/);
                        const diffRows: Array<{kind: 'same' | 'del' | 'add'; text: string}> = [];
                        const m = oldLines.length;
                        const n = newLines.length;
                        if (m * n <= 62500) {
                          const dp = Array.from({length: m + 1}, () => new Uint16Array(n + 1));
                          for (let i = m - 1; i >= 0; i--) {
                            for (let j = n - 1; j >= 0; j--) {
                              dp[i][j] =
                                oldLines[i] === newLines[j]
                                  ? dp[i + 1][j + 1] + 1
                                  : Math.max(dp[i + 1][j], dp[i][j + 1]);
                            }
                          }
                          let i = 0;
                          let j = 0;
                          while (i < m && j < n) {
                            if (oldLines[i] === newLines[j]) {
                              diffRows.push({kind: 'same', text: oldLines[i]});
                              i++;
                              j++;
                            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                              diffRows.push({kind: 'del', text: oldLines[i++]});
                            } else {
                              diffRows.push({kind: 'add', text: newLines[j++]});
                            }
                          }
                          while (i < m) diffRows.push({kind: 'del', text: oldLines[i++]});
                          while (j < n) diffRows.push({kind: 'add', text: newLines[j++]});
                        } else {
                          for (const l of oldLines) diffRows.push({kind: 'del', text: l});
                          for (const l of newLines) diffRows.push({kind: 'add', text: l});
                        }
                        return diffRows.map((row, i) => (
                          <div
                            key={i}
                            className={`px-1.5 py-0.5 rounded whitespace-pre-wrap break-words ${
                              row.kind === 'add'
                                ? 'bg-emerald-500/15 text-emerald-700'
                                : row.kind === 'del'
                                  ? 'bg-red-500/15 text-red-700 line-through'
                                  : 'text-secondary'
                            }`}
                          >
                            {row.kind === 'add' ? '+ ' : row.kind === 'del' ? '- ' : '  '}
                            {row.text || ' '}
                          </div>
                        ));
                      })()}
                    </div>
                  )}
                  <textarea
                    value={instruction}
                    onChange={e => setInstruction(e.target.value)}
                    rows={12}
                    placeholder="填写完整提示词或反推模板正文…"
                    className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs leading-relaxed text-primary"
                  />
                </label>

                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    label={busy ? '保存中…' : '保存新版本'}
                    icon={<Save className="w-3.5 h-3.5" />}
                    isDisabled={busy}
                    onClick={() => void handleSaveTemplate()}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
