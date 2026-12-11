import {useCallback,useEffect,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {BookOpen,Brain,Download,Plus,Save,Shield,SlidersHorizontal,Trash2,Upload,X} from 'lucide-react';
import {
  directorConfigOperation,
  directorMemoryKinds,
  readDirectorConfig,
  type DirectorConfig,
  type DirectorConfigView,
  type DirectorMemory,
  type DirectorModule,
} from '../../../shared/director-config';
import {directorChatBudgets,directorChatEfforts,type DirectorChatSettings} from '../../../shared/director-chat';
import {directorReasoningModels,directorReasoningModelLabels} from '../../../shared/director-models';
import {downloadBlob} from '../../api';
import {getTransport} from '../state/transport';

type ConfigTab = 'base' | 'modules' | 'memories' | 'tools';
interface RegisteredTool {
  id: string;
  description: string;
  level: number;
}

const MEMORY_LABELS: Record<(typeof directorMemoryKinds)[number], string> = {
  aesthetic: '审美偏好',
  habit: '创作习惯',
  character: '人物要求',
  effect: '视觉效果',
  work: '满意作品',
  feedback: '反馈与修改',
  recipe: '方案与提示词',
};

const MODEL_LABELS: Record<string, string> = {
  default: '默认（跟随本机 Codex）',
  ...directorReasoningModelLabels,
};

export interface NextDirectorConfigModalProps {
  onClose: () => void;
  onSaved?: () => void;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextDirectorConfigModal({onClose, onSaved, onNotify}: NextDirectorConfigModalProps) {
  const [tab, setTab] = useState<ConfigTab>('base');
  const [view, setView] = useState<DirectorConfigView>();
  const [draft, setDraft] = useState<DirectorConfig>();
  const [tools, setTools] = useState<RegisteredTool[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('');
  const [selectedMemoryId, setSelectedMemoryId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const callConfig = useCallback(
    <T,>(request: Record<string, unknown>) => getTransport().rpc<T>(directorConfigOperation, {request}),
    [],
  );

  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.all([callConfig<DirectorConfigView>({op: 'read'}), callConfig<RegisteredTool[]>({op: 'tools'})])
      .then(([cfg, registered]) => {
        if (!live) return;
        setView(cfg);
        setDraft(structuredClone(cfg.config));
        setPersonaModelKey(cfg.config.settings.model ?? 'default');
        setTools(Array.isArray(registered) ? registered : []);
        setSelectedModuleId(cfg.config.modules[0]?.id ?? '');
        setSelectedMemoryId(cfg.config.memories[0]?.id ?? '');
      })
      .catch(reason => {
        if (live) onNotify(reason instanceof Error ? reason.message : '读取导演配置失败', true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [callConfig, onNotify]);

  const dirty = Boolean(view && draft && JSON.stringify(view.config) !== JSON.stringify(draft));

  const [personaModelKey, setPersonaModelKey] = useState<string>('default');
  const [memoryAgentFilter, setMemoryAgentFilter] = useState<string>('all');

  const updateSettings = (patch: Partial<DirectorChatSettings>) => {
    setDraft(prev => (prev ? {...prev, settings: {...prev.settings, ...patch}} : prev));
    if ('model' in patch) setPersonaModelKey(patch.model ?? 'default');
  };

  const updateModelPersona = (key: string, text: string) => {
    setDraft(prev => {
      if (!prev) return prev;
      const nextMap: Record<string, string> = {...(prev.settings.modelPersonas ?? {})};
      if (text) nextMap[key] = text;
      else delete nextMap[key];
      return {
        ...prev,
        settings: {
          ...prev.settings,
          modelPersonas: Object.keys(nextMap).length ? nextMap : undefined,
        },
      };
    });
  };

  const handleSave = async () => {
    if (!view || !draft || busy) return;
    setBusy(true);
    try {
      const next = await callConfig<DirectorConfigView>({
        op: 'save',
        expectedRevision: view.revision,
        config: draft,
      });
      setView(next);
      setDraft(structuredClone(next.config));
      onSaved?.();
      onNotify(`导演配置已保存（v${next.revision}）`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存导演配置失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleAddModule = () => {
    if (!draft) return;
    const id = `mod-${crypto.randomUUID().slice(0, 8)}`;
    const nextMod: DirectorModule = {
      id,
      version: 1,
      kind: 'knowledge',
      scope: 'custom',
      title: '新专业知识模块',
      tags: ['摄影'],
      enabled: true,
      body: '在这里写下希望导演遵守的摄影规范、布光风格或出图经验。',
    };
    setDraft({...draft, modules: [nextMod, ...draft.modules]});
    setSelectedModuleId(id);
  };

  const handleAddMemory = () => {
    if (!draft) return;
    const id = `mem-${crypto.randomUUID().slice(0, 8)}`;
    const targetAgent =
      memoryAgentFilter === 'all'
        ? (draft.settings.model ?? 'default')
        : memoryAgentFilter === 'shared'
          ? undefined
          : memoryAgentFilter;
    const nextMem: DirectorMemory = {
      id,
      kind: 'habit',
      projectId: null,
      ...(targetAgent ? {agentModel: targetAgent} : {}),
      title: '新跨对话记忆',
      body: '例如：偏好自然肤质与电影感低饱和光影，或与用户的专属称呼与互动习惯。',
    };
    setDraft({...draft, memories: [nextMem, ...draft.memories]});
    setSelectedMemoryId(id);
  };

  const activeModule = draft?.modules.find(m => m.id === selectedModuleId);
  const activeMemory = draft?.memories.find(m => m.id === selectedMemoryId);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="导演配置中心"
        className="w-[min(1260px,95vw)] h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-primary">导演配置中心</h2>
                {view && <Badge variant="info" label={`v${view.revision}`} />}
                {dirty && <Badge variant="warning" label="有未保存修改" />}
              </div>
              <p className="text-[11px] text-secondary">
                管理导演推理大脑（Gemini CLI / Codex）、系统人设提示词、专业知识模块、长期创作记忆与工具权限
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              label={busy ? '保存中…' : '保存配置'}
              icon={<Save className="w-3.5 h-3.5" />}
              isDisabled={busy || !draft || !dirty}
              onClick={() => void handleSave()}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭导演配置中心"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sub-nav Tabs */}
        <div className="px-5 py-2 border-b border-[var(--color-border)] bg-surface flex flex-wrap items-center gap-1.5 shrink-0">
          {(
            [
              {id: 'base', label: '基础与推理大脑', icon: SlidersHorizontal},
              {id: 'modules', label: `知识与技能 (${draft?.modules.length ?? 0})`, icon: BookOpen},
              {id: 'memories', label: `长期创作记忆 (${draft?.memories.length ?? 0})`, icon: Brain},
              {id: 'tools', label: `工具权限与导入导出 (${tools.length})`, icon: Shield},
            ] as const
          ).map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-accent-muted text-accent font-semibold'
                    : 'text-secondary hover:bg-muted hover:text-primary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden bg-body">
          {loading || !draft ? (
            <div className="h-full flex items-center justify-center text-xs text-secondary">正在读取导演配置…</div>
          ) : tab === 'base' ? (
            <div className="h-full overflow-y-auto yz-scroll p-5 space-y-4">
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-secondary">配置名称</span>
                  <input
                    value={draft.name}
                    maxLength={80}
                    onChange={e => setDraft({...draft, name: e.target.value})}
                    className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-secondary">导演推理大脑</span>
                  <select
                    value={draft.settings.model ?? ''}
                    onChange={e => updateSettings({model: (e.target.value || null) as DirectorChatSettings['model']})}
                    className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                  >
                    <option value="">默认（跟随本机 Codex）</option>
                    {directorReasoningModels.map(m => (
                      <option key={m} value={m}>
                        {MODEL_LABELS[m] ?? m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-secondary">思考深度</span>
                  <select
                    value={draft.settings.effort}
                    onChange={e => updateSettings({effort: e.target.value as DirectorChatSettings['effort']})}
                    className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                  >
                    {directorChatEfforts.map(eff => (
                      <option key={eff} value={eff}>
                        {eff}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-secondary">上下文预算</span>
                  <select
                    value={String(draft.settings.budget)}
                    onChange={e => updateSettings({budget: Number(e.target.value) as DirectorChatSettings['budget']})}
                    className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                  >
                    {directorChatBudgets.map(b => (
                      <option key={b} value={String(b)}>
                        {b.toLocaleString()} tokens
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-wrap items-center gap-5 text-xs text-primary">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.settings.includeWorkbench !== false}
                    onChange={e => updateSettings({includeWorkbench: e.target.checked})}
                  />
                  对话时自动感知当前工作台草稿、样片与配置
                </label>
                {draft.settings.includeWorkbench !== false && (
                  <label className="inline-flex items-center gap-2">
                    <span className="text-secondary">读取模式</span>
                    <select
                      value={draft.settings.workbenchContextMode ?? 'on-demand'}
                      onChange={e =>
                        updateSettings({workbenchContextMode: e.target.value as 'on-demand' | 'always'})
                      }
                      className="h-7 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none"
                    >
                      <option value="on-demand">按需读取（省 Token）</option>
                      <option value="always">始终自动读取（每轮同步）</option>
                    </select>
                  </label>
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.settings.autoImages !== false}
                    onChange={e => updateSettings({autoImages: e.target.checked})}
                  />
                  允许导演自动读取工作台样片/作品图片
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.settings.autoMemory !== false}
                    onChange={e => updateSettings({autoMemory: e.target.checked})}
                  />
                  跨对话自动提炼各 Agent 专属记忆（默认开启）
                </label>
                <label className="inline-flex items-center gap-2">
                  <span className="text-secondary">单次任务最大参考图</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={draft.maxTaskImages}
                    onChange={e =>
                      setDraft({...draft, maxTaskImages: Math.max(1, Math.min(99, Number(e.target.value) || 10))})
                    }
                    className="w-16 h-7 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <label className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-col gap-2 text-xs">
                  <span className="font-semibold text-primary">导演人设系统提示词（System Prompt）</span>
                  <textarea
                    rows={10}
                    value={draft.settings.systemPrompt ?? ''}
                    onChange={e => updateSettings({systemPrompt: e.target.value})}
                    placeholder="定义导演的专业背景、审美取向、沟通语气与出图策略…"
                    className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed resize-y"
                  />
                </label>
                <label className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-col gap-2 text-xs">
                  <span className="font-semibold text-primary">工作规范与指令（Instructions）</span>
                  <textarea
                    rows={10}
                    value={draft.settings.instructions}
                    onChange={e => updateSettings({instructions: e.target.value})}
                    placeholder="例如：优先先诊断光影与构图再提出修改方案；修改草稿前说明改动原因…"
                    className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed resize-y"
                  />
                </label>
              </div>

              {/* Per-Agent Unique Persona / Style Prompt */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-primary">各 Agent 专属风格人设提示词（按模型独立保存）</span>
                    <p className="text-[11px] text-secondary mt-0.5">
                      为每个模型单独定制性格、审美流派、回复语气与创作侧重；切换推理大脑时自动注入对应 Agent，互不覆盖。
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      label={MODEL_LABELS[personaModelKey] ?? personaModelKey}
                      variant="info"
                    />
                    {(draft.settings.modelPersonas?.[personaModelKey] ?? '').trim() && (
                      <button
                        type="button"
                        onClick={() => updateModelPersona(personaModelKey, '')}
                        className="h-7 px-2.5 rounded-lg border border-[var(--color-border)] bg-surface hover:bg-muted text-[11px] text-secondary hover:text-primary cursor-pointer"
                      >
                        清空此 Agent 人设
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(['default', ...directorReasoningModels] as string[]).map(key => {
                    const active = personaModelKey === key;
                    const hasPersona = Boolean(draft.settings.modelPersonas?.[key]?.trim());
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPersonaModelKey(key)}
                        className={`h-7 px-2.5 rounded-full text-[11px] border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                            : 'bg-muted hover:bg-surface text-primary border-[var(--color-border)]'
                        }`}
                      >
                        {hasPersona && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : 'bg-accent'}`}
                            aria-hidden="true"
                          />
                        )}
                        {MODEL_LABELS[key] ?? key}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-secondary">
                    <span>正在编辑：{MODEL_LABELS[personaModelKey] ?? personaModelKey}</span>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-primary cursor-pointer" title="默认关闭：完整保留通用导演的工作台能力，并将专属人设以最高优先级叠加到末尾生效">
                        <input
                          type="checkbox"
                          checked={draft.settings.personaOverridesBase === true}
                          onChange={e => updateSettings({personaOverridesBase: e.target.checked})}
                        />
                        完全替换通用系统提示词（默认保留导演能力并叠加人设）
                      </label>
                      <span>{(draft.settings.modelPersonas?.[personaModelKey] ?? '').length} / 4000</span>
                    </div>
                  </div>
                  <textarea
                    rows={6}
                    maxLength={4000}
                    value={draft.settings.modelPersonas?.[personaModelKey] ?? ''}
                    onChange={e => updateModelPersona(personaModelKey, e.target.value)}
                    placeholder={`为「${MODEL_LABELS[personaModelKey] ?? personaModelKey}」编写专属人设与风格，例如：偏爱电影感暗调胶片与锐利情绪张力、点评直给痛点、优先提供 3 组差异化布光方案…`}
                    className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed resize-y"
                  />
                </div>
              </div>
            </div>
          ) : tab === 'modules' ? (
            <div className="h-full grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] overflow-hidden">
              <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-4 space-y-2.5 bg-surface">
                <Button
                  variant="primary"
                  size="sm"
                  label="新建知识/技能模块"
                  icon={<Plus className="w-3.5 h-3.5" />}
                  onClick={handleAddModule}
                />
                {draft.modules.length === 0 ? (
                  <div className="p-4 text-xs text-secondary text-center">暂无专业知识模块</div>
                ) : (
                  draft.modules.map(mod => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setSelectedModuleId(mod.id)}
                      className={`w-full p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        mod.id === selectedModuleId
                          ? 'bg-accent-muted border-[var(--color-accent)] text-accent'
                          : 'bg-card border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{mod.title}</div>
                        <div className="text-[10px] opacity-75 truncate">
                          {mod.kind === 'skill' ? '技能' : '知识'} · {mod.tags.join(' / ') || '无标签'}
                        </div>
                      </div>
                      <Badge variant={mod.enabled ? 'info' : 'neutral'} label={mod.enabled ? '启用' : '停用'} />
                    </button>
                  ))
                )}
              </div>
              <div className="h-full overflow-y-auto yz-scroll p-5 space-y-3">
                {activeModule ? (
                  <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        value={activeModule.title}
                        maxLength={100}
                        onChange={e =>
                          setDraft({
                            ...draft,
                            modules: draft.modules.map(m =>
                              m.id === activeModule.id ? {...m, title: e.target.value} : m,
                            ),
                          })
                        }
                        className="flex-1 h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs font-semibold text-primary"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeModule.enabled}
                          onChange={e =>
                            setDraft({
                              ...draft,
                              modules: draft.modules.map(m =>
                                m.id === activeModule.id ? {...m, enabled: e.target.checked} : m,
                              ),
                            })
                          }
                        />
                        启用
                      </label>
                      <Button
                        variant="secondary"
                        size="sm"
                        label="删除"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setDraft({...draft, modules: draft.modules.filter(m => m.id !== activeModule.id)});
                          setSelectedModuleId('');
                        }}
                      />
                    </div>
                    <textarea
                      rows={14}
                      value={activeModule.body}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          modules: draft.modules.map(m =>
                            m.id === activeModule.id ? {...m, body: e.target.value} : m,
                          ),
                        })
                      }
                      className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed"
                    />
                  </div>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-secondary">
                    选择或新建左侧知识模块
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'memories' ? (
            <div className="h-full grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] overflow-hidden">
              <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-4 space-y-2.5 bg-surface">
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    label="新增记忆"
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={handleAddMemory}
                  />
                  <select
                    aria-label="按 Agent 筛选记忆"
                    value={memoryAgentFilter}
                    onChange={e => setMemoryAgentFilter(e.target.value)}
                    className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-[11px] text-primary"
                  >
                    <option value="all">全部记忆 ({draft.memories.length})</option>
                    <option value="shared">全部 Agent 共享</option>
                    {(['default', ...directorReasoningModels] as string[]).map(key => {
                      const count = draft.memories.filter(m => m.agentModel === key).length;
                      return (
                        <option key={key} value={key}>
                          {MODEL_LABELS[key] ?? key}
                          {count > 0 ? ` (${count})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                {(() => {
                  const visibleMemories = draft.memories.filter(mem => {
                    if (memoryAgentFilter === 'all') return true;
                    if (memoryAgentFilter === 'shared') return !mem.agentModel;
                    return mem.agentModel === memoryAgentFilter;
                  });
                  if (visibleMemories.length === 0) {
                    return <div className="p-4 text-xs text-secondary text-center">该筛选下暂无记忆</div>;
                  }
                  return visibleMemories.map(mem => (
                    <button
                      key={mem.id}
                      type="button"
                      onClick={() => setSelectedMemoryId(mem.id)}
                      className={`w-full p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        mem.id === selectedMemoryId
                          ? 'bg-accent-muted border-[var(--color-accent)] text-accent'
                          : 'bg-card border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{mem.title}</div>
                        <div className="text-[10px] opacity-75 truncate">
                          {mem.agentModel ? `专属 · ${MODEL_LABELS[mem.agentModel] ?? mem.agentModel}` : '全局共享'}
                        </div>
                      </div>
                      <Badge variant="neutral" label={MEMORY_LABELS[mem.kind]} />
                    </button>
                  ));
                })()}
              </div>
              <div className="h-full overflow-y-auto yz-scroll p-5 space-y-3">
                {activeMemory ? (
                  <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={activeMemory.title}
                        maxLength={100}
                        onChange={e =>
                          setDraft({
                            ...draft,
                            memories: draft.memories.map(m =>
                              m.id === activeMemory.id ? {...m, title: e.target.value} : m,
                            ),
                          })
                        }
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs font-semibold text-primary"
                      />
                      <select
                        value={activeMemory.kind}
                        onChange={e =>
                          setDraft({
                            ...draft,
                            memories: draft.memories.map(m =>
                              m.id === activeMemory.id
                                ? {...m, kind: e.target.value as DirectorMemory['kind']}
                                : m,
                            ),
                          })
                        }
                        className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                      >
                        {directorMemoryKinds.map(k => (
                          <option key={k} value={k}>
                            {MEMORY_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="所属 Agent"
                        value={activeMemory.agentModel ?? ''}
                        onChange={e => {
                          const nextAgent = e.target.value || undefined;
                          setDraft({
                            ...draft,
                            memories: draft.memories.map(m =>
                              m.id === activeMemory.id ? {...m, agentModel: nextAgent} : m,
                            ),
                          });
                        }}
                        className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary max-w-[220px]"
                      >
                        <option value="">全部 Agent 共享</option>
                        {(['default', ...directorReasoningModels] as string[]).map(key => (
                          <option key={key} value={key}>
                            专属：{MODEL_LABELS[key] ?? key}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="secondary"
                        size="sm"
                        label="删除"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setDraft({...draft, memories: draft.memories.filter(m => m.id !== activeMemory.id)});
                          setSelectedMemoryId('');
                        }}
                      />
                    </div>
                    <textarea
                      rows={10}
                      value={activeMemory.body}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          memories: draft.memories.map(m =>
                            m.id === activeMemory.id ? {...m, body: e.target.value} : m,
                          ),
                        })
                      }
                      className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed"
                    />
                  </div>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-secondary">
                    选择或新增左侧长期创作记忆
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="h-full overflow-y-auto yz-scroll p-5 space-y-4">
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-primary">配置包导出与导入</div>
                  <div className="text-[11px] text-secondary">
                    导出完整人设、知识模块、长期记忆与工具权限 JSON（不含任何登录凭据）
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    label="导出 JSON"
                    icon={<Download className="w-3.5 h-3.5" />}
                    onClick={() => {
                      downloadBlob(
                        new Blob([JSON.stringify(draft, null, 2)], {type: 'application/json'}),
                        `${draft.name || '映作导演配置'}.json`,
                      );
                      onNotify('已导出导演配置 JSON');
                    }}
                  />
                  <label className="h-8 px-3 rounded-lg bg-muted hover:bg-accent-muted border border-[var(--color-border)] text-xs font-medium text-primary hover:text-accent inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    导入 JSON
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        void file
                          .text()
                          .then(raw => {
                            const parsed = readDirectorConfig(JSON.parse(raw));
                            setDraft(parsed);
                            onNotify('配置已载入编辑区，点击右上角「保存配置」生效');
                          })
                          .catch(reason =>
                            onNotify(reason instanceof Error ? reason.message : '配置文件格式无效', true),
                          );
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
                <div className="text-xs font-semibold text-primary">
                  已登记工作台工具权限（勾选允许导演使用，L4 执行类仍需你的确认单批准）
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {tools.map(tool => {
                    const allowed = !draft.deniedTools.includes(tool.id);
                    return (
                      <label
                        key={tool.id}
                        className="p-2.5 rounded-xl bg-muted/45 border border-[var(--color-border)] flex items-start gap-2.5 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={allowed}
                          onChange={e => {
                            const nextDenied = e.target.checked
                              ? draft.deniedTools.filter(id => id !== tool.id)
                              : [...new Set([...draft.deniedTools, tool.id])];
                            setDraft({...draft, deniedTools: nextDenied});
                          }}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-primary">{tool.id}</span>
                            <Badge variant={tool.level >= 4 ? 'warning' : 'info'} label={`L${tool.level}`} />
                          </div>
                          <div className="text-[11px] text-secondary mt-0.5">{tool.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
