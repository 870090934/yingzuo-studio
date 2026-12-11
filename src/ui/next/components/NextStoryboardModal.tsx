import {useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  Film,
  Lock,
  Play,
  Plus,
  Save,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {AppState,CreateRequest,Ratio,WorkbenchDraft} from '../../../shared/types';
import {normalizeGenerationInputs} from '../../../shared/preparation';
import {effectivePreserveSelection,normalizePreserveSelection} from '../../../shared/requirements';
import {shootingPreserve} from '../../../shared/shooting-sheet';
import {
  storyboardFacts,
  storyboardRatios,
  type StoryboardPlan,
  type StoryboardPreview,
  type StoryboardShot,
} from '../../../shared/storyboard';
import {downloadBlob} from '../../api';
import {getTransport} from '../state/transport';

function createBlankShot(index: number): StoryboardShot {
  return {
    id: `shot-${crypto.randomUUID().slice(0, 8)}`,
    purpose: `镜头 ${index + 1}`,
    camera: '',
    performance: '',
    focus: '',
    continuity: '',
    exceptions: {},
    omit: [],
  };
}

function createInitialPlan(existing?: StoryboardPlan): StoryboardPlan {
  if (existing) return structuredClone(existing);
  return {
    schema: 1,
    id: `plan-${crypto.randomUUID().slice(0, 8)}`,
    revision: 1,
    brief: {
      name: '新系列分镜',
      theme: '',
      ratio: undefined,
      ratioLocked: false,
      facts: {},
    },
    shots: [createBlankShot(0), createBlankShot(1), createBlankShot(2)],
  };
}

export interface NextStoryboardModalProps {
  state: AppState;
  onClose: () => void;
  onSaveDraft: (updater: (draft: WorkbenchDraft) => WorkbenchDraft) => Promise<{saved: boolean; error?: string}>;
  onShoot: (plan: StoryboardPlan) => Promise<boolean>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextStoryboardModal({
  state,
  onClose,
  onSaveDraft,
  onShoot,
  onNotify,
}: NextStoryboardModalProps) {
  const [plan, setPlan] = useState<StoryboardPlan>(() => createInitialPlan(state.draft.storyboard));
  const [selectedShotId, setSelectedShotId] = useState<string>(() => plan.shots[0]?.id ?? '');
  const [preview, setPreview] = useState<StoryboardPreview>();
  const [busy, setBusy] = useState(false);

  const activeShot = plan.shots.find(s => s.id === selectedShotId) ?? plan.shots[0];

  const updateBrief = (patch: Partial<StoryboardPlan['brief']>) => {
    setPlan(prev => ({...prev, revision: prev.revision + 1, brief: {...prev.brief, ...patch}}));
  };

  const updateFact = (key: keyof typeof storyboardFacts, text: string, locked?: boolean) => {
    setPlan(prev => {
      const cur = prev.brief.facts[key] ?? {text: '', locked: false};
      return {
        ...prev,
        revision: prev.revision + 1,
        brief: {
          ...prev.brief,
          facts: {...prev.brief.facts, [key]: {text, locked: locked ?? cur.locked}},
        },
      };
    });
  };

  const updateShot = (shotId: string, patch: Partial<StoryboardShot>) => {
    setPlan(prev => ({
      ...prev,
      revision: prev.revision + 1,
      shots: prev.shots.map(s => (s.id === shotId ? {...s, ...patch} : s)),
    }));
  };

  const moveShot = (index: number, delta: -1 | 1) => {
    const to = index + delta;
    if (to < 0 || to >= plan.shots.length) return;
    setPlan(prev => {
      const next = [...prev.shots];
      [next[index], next[to]] = [next[to], next[index]];
      return {...prev, revision: prev.revision + 1, shots: next};
    });
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const res = await onSaveDraft(draft => ({...draft, storyboard: plan, batch: 'series'}));
      if (!res.saved && res.error) onNotify(res.error, true);
      else onNotify('系列分镜方案已保存到当前草稿');
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewShot = async () => {
    if (!activeShot || busy) return;
    setBusy(true);
    try {
      const mode = state.prefs.quick.mode;
      const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
      const rawPreserve = normalizePreserveSelection(state.prefs.quick.preserveFrom);
      const activePreserve = shootingPreserve(effectivePreserveSelection(rawPreserve, inputs.identity), inputs);
      const usePanel = inputs.generationRecipeId ? inputs.includePanelPrompt !== false : true;
      const req: CreateRequest = {
        kind: 'generate',
        provider: state.prefs.quick.provider ?? 'evolink',
        mode,
        ratio: state.prefs.quick.ratio ?? '3:4',
        count: 1,
        batch: 'series',
        prompt: usePanel ? (state.draft.prompt ?? '').trim() : '',
        sourceId: state.draft.sourceId,
        characterId: state.prefs.quick.characterId,
        reverseTemplateId: state.prefs.quick.reverseTemplateId,
        inputs,
        variables: state.prefs.quick.variables ?? {},
        preserve: [...new Set([...activePreserve.identity, ...activePreserve.reference])],
        preserveFrom: activePreserve,
        modifications: state.prefs.quick.modifications,
        modificationReferences: state.prefs.quick.modificationReferences,
        storyboard: plan,
        storyboardShotIds: [activeShot.id],
      };
      const rows = await getTransport().rpc<StoryboardPreview[]>('storyboard.preview', {request: req});
      const first = Array.isArray(rows) ? rows[0] : (rows as unknown as StoryboardPreview | undefined);
      if (!first) {
        onNotify('未返回本镜预览结果', true);
        return;
      }
      setPreview(first);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '预览分镜失败', true);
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
        aria-label="系列分镜策划"
        className="w-[min(1360px,95vw)] h-[90dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <Film className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-primary">{plan.brief.name || '系列分镜策划'}</h2>
                <Badge variant="info" label={`${plan.shots.length} 镜 · 修订 ${plan.revision}`} />
              </div>
              <p className="text-[11px] text-secondary">统一设定全组连贯规则，逐镜编排景别、姿态与焦点</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              label="导出 JSON"
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={() =>
                downloadBlob(
                  new Blob([JSON.stringify(plan, null, 2)], {type: 'application/json'}),
                  `${plan.brief.name || '分镜方案'}.json`,
                )
              }
            />
            <Button
              variant="secondary"
              size="sm"
              label="保存分镜"
              icon={<Save className="w-3.5 h-3.5" />}
              isDisabled={busy}
              onClick={() => void handleSave()}
            />
            <Button
              variant="primary"
              size="sm"
              label="保存并开拍"
              icon={<Play className="w-3.5 h-3.5" />}
              isDisabled={busy}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  try {
                    const res = await onSaveDraft(draft => ({...draft, storyboard: plan, batch: 'series'}));
                    if (!res.saved) {
                      onNotify(res.error ?? '保存分镜失败，已保留当前编辑内容，未发起开拍', true);
                      return;
                    }
                    const dispatched = await onShoot(plan);
                    if (dispatched) onClose();
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            />
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 3-Column 2K Storyboard Workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_260px_minmax(0,1fr)] overflow-hidden">
          {/* Left: Global Series Brief */}
          <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-4 space-y-3 bg-surface">
            <div className="text-xs font-semibold text-primary">全组设定</div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-secondary">系列名称</span>
              <input
                value={plan.brief.name}
                onChange={e => updateBrief({name: e.target.value})}
                className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-secondary">全组画幅</span>
              <select
                value={plan.brief.ratio ?? ''}
                onChange={e => updateBrief({ratio: (e.target.value || undefined) as Ratio | undefined})}
                className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
              >
                <option value="">沿用工作台画幅</option>
                {storyboardRatios.map(r => (
                  <option key={r} value={r}>
                    {r === 'auto' ? '自动匹配' : r}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-secondary">创作命题</span>
              <textarea
                rows={2}
                value={plan.brief.theme}
                onChange={e => updateBrief({theme: e.target.value})}
                placeholder="整组系列的叙事基调与情绪脉络…"
                className="p-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary resize-y"
              />
            </label>

            {(Object.entries(storyboardFacts) as [keyof typeof storyboardFacts, string][]).map(([key, label]) => {
              const fact = plan.brief.facts[key] ?? {text: '', locked: false};
              return (
                <div key={key} className="p-2.5 rounded-xl bg-card border border-[var(--color-border)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-primary">{label}</span>
                    <button
                      type="button"
                      onClick={() => updateFact(key, fact.text, !fact.locked)}
                      className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                        fact.locked ? 'bg-accent-muted text-accent font-semibold' : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {fact.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      {fact.locked ? '已锁定' : '未锁定'}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={fact.text}
                    onChange={e => updateFact(key, e.target.value)}
                    placeholder={`填写${label}要求…`}
                    className="w-full p-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary resize-y"
                  />
                </div>
              );
            })}
          </div>

          {/* Center: Shot List */}
          <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-3 space-y-2 bg-surface">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">镜头列表 ({plan.shots.length})</span>
              <Button
                variant="secondary"
                size="sm"
                label="加一镜"
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => {
                  const shot = createBlankShot(plan.shots.length);
                  setPlan(prev => ({...prev, revision: prev.revision + 1, shots: [...prev.shots, shot]}));
                  setSelectedShotId(shot.id);
                }}
              />
            </div>

            {plan.shots.map((shot, idx) => {
              const active = activeShot?.id === shot.id;
              return (
                <div
                  key={shot.id}
                  onClick={() => {
                    setSelectedShotId(shot.id);
                    setPreview(undefined);
                  }}
                  className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                    active
                      ? 'bg-accent-muted/75 border-[var(--color-accent)]'
                      : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-primary truncate">
                      {String(idx + 1).padStart(2, '0')} · {shot.purpose || '未命名镜头'}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => moveShot(idx, -1)}
                        className="w-5 h-5 rounded hover:bg-muted inline-flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveShot(idx, 1)}
                        className="w-5 h-5 rounded hover:bg-muted inline-flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {plan.shots.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPlan(prev => ({
                              ...prev,
                              revision: prev.revision + 1,
                              shots: prev.shots.filter(s => s.id !== shot.id),
                            }))
                          }
                          className="w-5 h-5 rounded hover:bg-rose-500/15 text-secondary hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-secondary line-clamp-2">
                    {shot.camera || shot.performance || '点击编辑本镜构图与表演'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Active Shot Editor + Preview */}
          <div className="h-full overflow-y-auto yz-scroll p-5 bg-body space-y-4">
            {activeShot ? (
              <>
                <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-primary">
                      第 {plan.shots.findIndex(s => s.id === activeShot.id) + 1} 镜详情
                    </h3>
                    <Button
                      variant="secondary"
                      size="sm"
                      label="预览本镜编译指令"
                      icon={<Eye className="w-3.5 h-3.5" />}
                      isDisabled={busy}
                      onClick={() => void handlePreviewShot()}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">镜头用途</span>
                      <input
                        value={activeShot.purpose}
                        onChange={e => updateShot(activeShot.id, {purpose: e.target.value})}
                        placeholder="例如：环境肖像 / 手部特写"
                        className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">本镜画幅</span>
                      <select
                        value={activeShot.ratio ?? ''}
                        onChange={e =>
                          updateShot(activeShot.id, {ratio: (e.target.value || undefined) as Ratio | undefined})
                        }
                        className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                      >
                        <option value="">继承全组画幅</option>
                        {storyboardRatios.map(r => (
                          <option key={r} value={r}>
                            {r === 'auto' ? '自动匹配' : r}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">景别、机位与构图</span>
                      <textarea
                        rows={3}
                        value={activeShot.camera}
                        onChange={e => updateShot(activeShot.id, {camera: e.target.value})}
                        placeholder="例如：35mm 等效环境全景，眼平视角，窗线占画面三分之一…"
                        className="p-2.5 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">位置、姿态、视线与情绪</span>
                      <textarea
                        rows={3}
                        value={activeShot.performance}
                        onChange={e => updateShot(activeShot.id, {performance: e.target.value})}
                        placeholder="例如：在窗边站定，重心落在靠窗一侧脚掌，目光越过玻璃…"
                        className="p-2.5 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">画面焦点</span>
                      <textarea
                        rows={2}
                        value={activeShot.focus}
                        onChange={e => updateShot(activeShot.id, {focus: e.target.value})}
                        placeholder="例如：窗光与人物面部的距离层次"
                        className="p-2.5 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-primary">本镜连续性</span>
                      <textarea
                        rows={2}
                        value={activeShot.continuity}
                        onChange={e => updateShot(activeShot.id, {continuity: e.target.value})}
                        placeholder="例如：保持窗的位置和光线方向与前镜一致"
                        className="p-2.5 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary"
                      />
                    </label>
                  </div>
                </div>

                {preview && (
                  <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-accent">本镜编译指令预览</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-secondary">
                        <span>镜头 ID：{preview.shotId}</span>
                        <span>· 画幅：{preview.ratio}</span>
                        <span>· 附件：{preview.referenceIds.length} 张</span>
                      </div>
                    </div>
                    <pre className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words font-sans">
                      {preview.full || preview.compact}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-secondary">请选择左侧镜头</div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
