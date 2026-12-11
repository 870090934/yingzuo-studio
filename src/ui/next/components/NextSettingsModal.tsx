import {useEffect,useRef,useState} from 'react';
import {Badge,Button,Switch} from '@astryxdesign/core';
import {
  CheckCircle2,
  Cpu,
  Download,
  FileJson,
  Globe,
  HardDrive,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,probeEvolink,type EvolinkOptions,type EvolinkStatus} from '../../../shared/evolink';
import {directorReasoningModelLabels,geminiCliModels,type GeminiCliModel} from '../../../shared/director-models';
import {downloadBlob,exportZip,extensionVersion,stageBackup} from '../../api';
import {getTransport} from '../state/transport';

type SettingsTab = 'channels' | 'backup' | 'maintenance';

export interface NextSettingsModalProps {
  state: AppState;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextSettingsModal({state, onClose, onRefresh, onNotify}: NextSettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('channels');
  const [evolink, setEvolink] = useState<EvolinkOptions>(() => ({...DEFAULT_EVOLINK, ...state.prefs.evolink}));
  const [prepEvolink, setPrepEvolink] = useState<EvolinkOptions>(() => {
    const saved =
      state.prefs.functionDefaults?.images?.white ??
      state.prefs.functionDefaults?.images?.decompose ??
      state.prefs.functionDefaults?.images?.sketch;
    if (saved) return {...DEFAULT_EVOLINK, ...saved};
    const base = {...DEFAULT_EVOLINK, ...state.prefs.evolink};
    const meta = EVOLINK_MODELS.find(m => m.id === base.model) ?? EVOLINK_MODELS[0];
    const defaultPrepRes: EvolinkOptions['resolution'] = (meta.resolutions as readonly string[]).includes('1K')
      ? '1K'
      : meta.resolutions[0];
    return {...base, resolution: defaultPrepRes};
  });
  const [evolinkStatus, setEvolinkStatus] = useState<EvolinkStatus>();
  const [geminiStatus, setGeminiStatus] = useState<{connected: boolean; version?: string; error?: string}>();
  const [autoNamingEnabled, setAutoNamingEnabled] = useState<boolean>(
    () => state.prefs.autoVisionNaming?.enabled !== false,
  );
  const [autoNamingModel, setAutoNamingModel] = useState<GeminiCliModel>(
    () => (state.prefs.autoVisionNaming?.model as GeminiCliModel | undefined) ?? 'gemini-4-neon-low',
  );
  const [projectUrl, setProjectUrl] = useState(state.prefs.chatgptProjectUrl ?? '');
  const [convUrl, setConvUrl] = useState(state.prefs.chatgptConversationUrl ?? '');
  const [busy, setBusy] = useState('');
  const [diagnostics, setDiagnostics] = useState<unknown>();

  // Staged backup import
  const [staged, setStaged] = useState<{
    token: string;
    name: string;
    counts: {assets: number; cards: number; templates: number; jobs: number};
  }>();
  const [importPolicy, setImportPolicy] = useState<'keep' | 'copy'>('keep');
  const [restorePrefs, setRestorePrefs] = useState(false);
  const tokenRef = useRef<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      const held = tokenRef.current;
      if (held) {
        tokenRef.current = undefined;
        void getTransport().rpc('backup.release', {token: held}).catch(() => {});
      }
    };
  }, []);

  const selectedModel = EVOLINK_MODELS.find(m => m.id === evolink.model) ?? EVOLINK_MODELS[0];

  const handleSaveEvolink = async () => {
    setBusy('evolink');
    try {
      await getTransport().rpc('prefs.save', {prefs: {evolink}});
      let rev = state.prefs.functionDefaults?.revision ?? 0;
      for (const fnId of ['decompose', 'white', 'sketch'] as const) {
        const res = await getTransport().rpc<{revision: number}>('functionBindings.save', {
          functionId: fnId,
          options: prepEvolink,
          expectedRevision: rev,
        });
        rev = typeof res?.revision === 'number' ? res.revision : rev + 1;
      }
      await onRefresh();
      onNotify('EvoLink 成片与反推加工模型设置已保存');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存 EvoLink 设置失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleProbeEvolink = async () => {
    setBusy('probe-evolink');
    try {
      const res = await probeEvolink(() => getTransport().rpc('evolink.status'));
      setEvolinkStatus(res);
      onNotify(res.connected ? 'EvoLink CLI 已就绪' : res.error || 'EvoLink 未就绪', !res.connected);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '检查 EvoLink 状态失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleProbeGemini = async () => {
    setBusy('probe-gemini');
    try {
      const res = await getTransport().rpc<{connected: boolean; version?: string; error?: string}>('gemini.status');
      setGeminiStatus(res);
      onNotify(
        res.connected ? `本机 Gemini CLI 已就绪 (${res.version ?? 'OK'})` : res.error || '未检测到本机 Gemini CLI',
        !res.connected,
      );
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '检查 Gemini CLI 失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleSaveAutoNaming = async () => {
    setBusy('auto-naming');
    try {
      await getTransport().rpc('prefs.save', {
        prefs: {autoVisionNaming: {enabled: autoNamingEnabled, model: autoNamingModel}},
      });
      await onRefresh();
      onNotify('成片自动 AI 看图命名设置已保存');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存看图命名设置失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleSaveChatGpt = async () => {
    setBusy('chatgpt');
    try {
      await getTransport().rpc('prefs.save', {
        prefs: {
          chatgptProjectUrl: projectUrl.trim(),
          chatgptConversationUrl: convUrl.trim(),
        },
      });
      await onRefresh();
      onNotify('ChatGPT 网页通道设置已保存');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '保存 ChatGPT 设置失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleExportZip = async () => {
    setBusy('export-zip');
    try {
      await exportZip({type: 'all'}, `映作资料备份-${new Date().toISOString().slice(0, 10)}.zip`);
      onNotify('全量资料 ZIP 备份已导出');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '导出备份失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleExportRecipesText = async () => {
    setBusy('export-text');
    try {
      const data = await getTransport().rpc('template.exportText');
      downloadBlob(
        new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}),
        `映作文字配方-${new Date().toISOString().slice(0, 10)}.json`,
      );
      onNotify('文字配方已导出');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '导出文字配方失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleStageZip = async (file: File) => {
    setBusy('stage-zip');
    try {
      if (tokenRef.current) {
        await getTransport().rpc('backup.release', {token: tokenRef.current}).catch(() => {});
        tokenRef.current = undefined;
      }
      const res = await stageBackup(file);
      tokenRef.current = res.token;
      setStaged({token: res.token, name: file.name, counts: res.counts});
      onNotify('备份包校验通过，请确认导入选项');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '备份包校验失败', true);
    } finally {
      setBusy('');
    }
  };

  const handleCommitImport = async () => {
    if (!staged) return;
    setBusy('import-zip');
    try {
      await getTransport().rpc('backup.import', {
        token: staged.token,
        policy: importPolicy,
        restorePreferences: restorePrefs,
      });
      tokenRef.current = undefined;
      setStaged(undefined);
      await onRefresh();
      onNotify('备份导入完成');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '导入失败', true);
    } finally {
      setBusy('');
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
        aria-label="工作台设置与诊断"
        className="w-[min(1040px,92vw)] h-[86dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <Settings className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">工作台设置与备份</h2>
              <p className="text-[11px] text-secondary">
                版本 v{extensionVersion()} · 仅在本机保存资料，不读取或导出任何密钥与登录凭据
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-surface flex items-center gap-1.5 shrink-0">
          {(
            [
              {id: 'channels', label: '生成通道 (EvoLink / Codex / ChatGPT)', icon: Cpu},
              {id: 'backup', label: '资料备份与导出', icon: HardDrive},
              {id: 'maintenance', label: '站点与本机维护', icon: ShieldCheck},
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

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-5 space-y-4 bg-body">
          {tab === 'channels' && (
            <>
              {/* EvoLink API */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-primary">EvoLink API 生图通道</h3>
                    <p className="text-xs text-secondary">默认使用 Seedream 5.5，免报价确认直接生成</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {evolinkStatus && (
                      <Badge
                        variant={evolinkStatus.connected ? 'info' : 'warning'}
                        label={evolinkStatus.connected ? 'CLI 已就绪' : '未就绪'}
                      />
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      label="检查 CLI 连接"
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      isDisabled={Boolean(busy)}
                      onClick={() => void handleProbeEvolink()}
                    />
                  </div>
                </div>

                {/* 1. Final Image Generation */}
                <div className="p-3 rounded-xl bg-muted/40 border border-[var(--color-border)] space-y-2">
                  <div className="text-xs font-semibold text-primary">
                    1. 正式成片生图（立即生成 / 继续创作 / 局改）
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary">成片模型</span>
                      <select
                        value={evolink.model}
                        onChange={e => {
                          const model = e.target.value as EvolinkOptions['model'];
                          const meta = EVOLINK_MODELS.find(m => m.id === model) ?? EVOLINK_MODELS[0];
                          const res = (meta.resolutions as readonly string[]).includes(evolink.resolution)
                            ? evolink.resolution
                            : (meta.resolutions[0] as EvolinkOptions['resolution']);
                          setEvolink(prev => ({...prev, model, resolution: res}));
                        }}
                        className="h-9 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                      >
                        {EVOLINK_MODELS.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.label}（最多 {m.maxImages} 张参考）
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary">成片分辨率</span>
                      <select
                        value={evolink.resolution}
                        onChange={e =>
                          setEvolink(prev => ({...prev, resolution: e.target.value as EvolinkOptions['resolution']}))
                        }
                        className="h-9 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                      >
                        {selectedModel.resolutions.map(r => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>

                    {evolink.model === 'gpt-image-2' && (
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-secondary">质量档位 (GPT Image 2)</span>
                        <select
                          value={evolink.quality}
                          onChange={e =>
                            setEvolink(prev => ({...prev, quality: e.target.value as EvolinkOptions['quality']}))
                          }
                          className="h-9 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                        >
                          <option value="low">快速 (low)</option>
                          <option value="medium">标准 (medium)</option>
                          <option value="high">精细 (high)</option>
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {/* 2. Reverse / Preparation Reference Images */}
                {(() => {
                  const prepMeta = EVOLINK_MODELS.find(m => m.id === prepEvolink.model) ?? EVOLINK_MODELS[0];
                  return (
                    <div className="p-3 rounded-xl bg-muted/40 border border-[var(--color-border)] space-y-2">
                      <div className="text-xs font-semibold text-primary">
                        2. 反推与加工出图（白模 / 线稿 / 拆解板 / 分类反推参考图，默认 1K）
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <label className="flex flex-col gap-1 text-xs">
                          <span className="text-secondary">反推/加工模型</span>
                          <select
                            value={prepEvolink.model}
                            onChange={e => {
                              const model = e.target.value as EvolinkOptions['model'];
                              const meta = EVOLINK_MODELS.find(m => m.id === model) ?? EVOLINK_MODELS[0];
                              const res = (meta.resolutions as readonly string[]).includes('1K')
                                ? '1K'
                                : (meta.resolutions[0] as EvolinkOptions['resolution']);
                              setPrepEvolink(prev => ({...prev, model, resolution: res}));
                            }}
                            className="h-9 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                          >
                            {EVOLINK_MODELS.map(m => (
                              <option key={m.id} value={m.id}>
                                {m.label}（最多 {m.maxImages} 张参考）
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs">
                          <span className="text-secondary">反推/加工分辨率</span>
                          <select
                            value={prepEvolink.resolution}
                            onChange={e =>
                              setPrepEvolink(prev => ({
                                ...prev,
                                resolution: e.target.value as EvolinkOptions['resolution'],
                              }))
                            }
                            className="h-9 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                          >
                            {prepMeta.resolutions.map(r => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    label={busy === 'evolink' ? '保存中…' : '保存 EvoLink 设置'}
                    icon={<Save className="w-3.5 h-3.5" />}
                    isDisabled={Boolean(busy)}
                    onClick={() => void handleSaveEvolink()}
                  />
                </div>
              </div>

              {/* Local Gemini CLI & Auto Vision Naming */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-primary">本机 Antigravity / Gemini CLI 与看图命名</h3>
                    <p className="text-xs text-secondary">
                      优先直连本机 Antigravity CLI（agy，直接复用桌面端账号与 Gemini 4 / Claude 5.5，零凭据进扩展），亦支持 EvoLink Grok 4.7 与 Gemini CLI
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {geminiStatus && (
                      <Badge
                        variant={geminiStatus.connected ? 'info' : 'warning'}
                        label={geminiStatus.connected ? `CLI ${geminiStatus.version ?? '已就绪'}` : '未就绪'}
                      />
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      label="检查 Gemini CLI"
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      isDisabled={Boolean(busy)}
                      onClick={() => void handleProbeGemini()}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoNamingEnabled}
                      onChange={e => setAutoNamingEnabled(e.target.checked)}
                    />
                    新成片保存后异步 AI 看图自动起名与打标签（不影响出图速度）
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="看图命名模型"
                      value={autoNamingModel}
                      onChange={e => setAutoNamingModel(e.target.value as GeminiCliModel)}
                      className="h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs text-primary"
                    >
                      {geminiCliModels.map(m => (
                        <option key={m} value={m}>
                          {directorReasoningModelLabels[m] ?? m}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="primary"
                      size="sm"
                      label={busy === 'auto-naming' ? '保存中…' : '保存看图命名'}
                      icon={<Save className="w-3.5 h-3.5" />}
                      isDisabled={Boolean(busy)}
                      onClick={() => void handleSaveAutoNaming()}
                    />
                  </div>
                </div>
              </div>

              {/* Codex Bridge Status */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-primary">本机 Codex 连接器</h3>
                    <Badge
                      variant={state.connection.connected && state.connection.loggedIn ? 'info' : 'warning'}
                      label={
                        state.connection.connected
                          ? state.connection.loggedIn
                            ? '已连接并登录'
                            : '已连接（待登录）'
                          : '未连接'
                      }
                    />
                  </div>
                  <p className="text-xs text-secondary">
                    {state.connection.codexVersion ? `Codex ${state.connection.codexVersion}` : state.connection.error || '使用本机官方 Codex app-server 进行文字反推与生图'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  label="重新检测连接"
                  icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  isDisabled={Boolean(busy)}
                  onClick={() => {
                    setBusy('codex');
                    void getTransport()
                      .rpc('status')
                      .then(() => onRefresh())
                      .then(() => onNotify('本机 Codex 状态已刷新'))
                      .catch(e => onNotify(e instanceof Error ? e.message : '检测失败', true))
                      .finally(() => setBusy(''));
                  }}
                />
              </div>

              {/* ChatGPT Web Channel */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-semibold text-primary">ChatGPT 网页通道</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-secondary">指定项目首页地址（留空使用普通对话）</span>
                    <input
                      value={projectUrl}
                      onChange={e => setProjectUrl(e.target.value)}
                      placeholder="https://chatgpt.com/g/g-p-.../project"
                      className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-secondary">固定复用对话地址（留空则多对话并行）</span>
                    <input
                      value={convUrl}
                      onChange={e => setConvUrl(e.target.value)}
                      placeholder="https://chatgpt.com/c/..."
                      className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    label={busy === 'chatgpt' ? '保存中…' : '保存网页通道设置'}
                    icon={<Save className="w-3.5 h-3.5" />}
                    isDisabled={Boolean(busy)}
                    onClick={() => void handleSaveChatGpt()}
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'backup' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <h3 className="text-sm font-semibold text-primary">导出本机资料</h3>
                <p className="text-xs text-secondary leading-relaxed">
                  支持导出全量资料 ZIP（含人物卡、资产、配方与任务记录，不含私密凭据），或单独导出轻量级文字配方 JSON。
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    label={busy === 'export-zip' ? '打包中…' : '导出全量 ZIP 备份'}
                    icon={<Download className="w-3.5 h-3.5" />}
                    isDisabled={Boolean(busy)}
                    onClick={() => void handleExportZip()}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    label="仅导出文字配方 JSON"
                    icon={<FileJson className="w-3.5 h-3.5" />}
                    isDisabled={Boolean(busy)}
                    onClick={() => void handleExportRecipesText()}
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <h3 className="text-sm font-semibold text-primary">从 ZIP 备份恢复</h3>
                <p className="text-xs text-secondary">
                  导入前会自动校验分块摘要与结构完整性；有活动任务时会自动阻止导入以防损坏。
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleStageZip(file);
                  }}
                />
                {!staged ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    label={busy === 'stage-zip' ? '校验中…' : '选择备份 ZIP 文件'}
                    icon={<Upload className="w-3.5 h-3.5" />}
                    isDisabled={Boolean(busy)}
                    onClick={() => fileInputRef.current?.click()}
                  />
                ) : (
                  <div className="p-3 rounded-xl bg-muted border border-[var(--color-border)] space-y-2.5 text-xs">
                    <div className="font-semibold text-primary truncate">{staged.name}</div>
                    <div className="text-secondary">
                      资产 {staged.counts.assets} · 人物卡 {staged.counts.cards} · 配方 {staged.counts.templates} · 任务{' '}
                      {staged.counts.jobs}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="radio"
                          checked={importPolicy === 'keep'}
                          onChange={() => setImportPolicy('keep')}
                        />
                        合并保留已有
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="radio"
                          checked={importPolicy === 'copy'}
                          onChange={() => setImportPolicy('copy')}
                        />
                        冲突另存副本
                      </label>
                    </div>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restorePrefs}
                        onChange={e => setRestorePrefs(e.target.checked)}
                      />
                      同时恢复工作台偏好设置
                    </label>
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="primary"
                        size="sm"
                        label={busy === 'import-zip' ? '导入中…' : '确认导入'}
                        isDisabled={Boolean(busy)}
                        onClick={() => void handleCommitImport()}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        label="取消"
                        isDisabled={Boolean(busy)}
                        onClick={() => {
                          if (tokenRef.current) {
                            void getTransport().rpc('backup.release', {token: tokenRef.current}).catch(() => {});
                            tokenRef.current = undefined;
                          }
                          setStaged(undefined);
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
                <h3 className="text-sm font-semibold text-primary">已关闭悬浮入口的站点</h3>
                {state.prefs.disabledSites.length === 0 ? (
                  <p className="text-xs text-secondary">暂无关闭的站点。</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {state.prefs.disabledSites.map(site => (
                      <span
                        key={site}
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-muted border border-[var(--color-border)] text-xs text-primary"
                      >
                        {site}
                        <button
                          type="button"
                          onClick={() => {
                            void getTransport()
                              .rpc('prefs.save', {
                                prefs: {disabledSites: state.prefs.disabledSites.filter(s => s !== site)},
                              })
                              .then(() => onRefresh())
                              .then(() => onNotify(`已恢复 ${site} 的悬浮入口`));
                          }}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          恢复
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-primary">
                      画面结构摘录（{(state.prefs.structureNotes ?? []).length}）
                    </h3>
                    <p className="text-xs text-secondary">
                      在「画面结构分析」中收录的整项或选段描述，支持同名不同内容，随时可在此移除
                    </p>
                  </div>
                </div>
                {(state.prefs.structureNotes ?? []).length === 0 ? (
                  <p className="text-xs text-secondary">暂无已收录的画面结构摘录</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto yz-scroll pr-1">
                    {(state.prefs.structureNotes ?? []).map((item, idx) => (
                      <div
                        key={`${idx}-${item.label}-${item.value.slice(0, 32)}`}
                        className="p-2.5 rounded-xl bg-surface border border-[var(--color-border)] flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[11px] font-semibold text-accent">{item.label}</div>
                          <div className="text-xs text-primary whitespace-pre-wrap break-words leading-relaxed">
                            {item.value}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => {
                            setBusy('structure-note');
                            void getTransport()
                              .rpc('structure.collect', {label: item.label, value: item.value, enabled: false})
                              .then(() => onRefresh())
                              .then(() => onNotify(`已移除「${item.label}」摘录`))
                              .catch(e => onNotify(e instanceof Error ? e.message : '移除摘录失败', true))
                              .finally(() => setBusy(''));
                          }}
                          className="h-7 px-2.5 rounded-lg border border-[var(--color-border)] bg-card hover:border-rose-400 hover:text-rose-600 text-[11px] text-secondary shrink-0 cursor-pointer"
                        >
                          移除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-primary">本机维护与脱敏诊断</h3>
                    <p className="text-xs text-secondary">读取脱敏运行状态与队列映射，不含提示词、图片或凭据</p>
                  </div>
                  <Switch
                    label="维护模式"
                    value={Boolean(state.prefs.maintenance)}
                    onChange={checked => {
                      void getTransport()
                        .rpc('prefs.save', {prefs: {maintenance: checked}})
                        .then(() => onRefresh());
                    }}
                  />
                </div>
                {state.prefs.maintenance && (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        label="读取脱敏诊断"
                        isDisabled={Boolean(busy)}
                        onClick={() => {
                          setBusy('diag');
                          void getTransport()
                            .rpc('diagnostics')
                            .then(setDiagnostics)
                            .catch(e => onNotify(e instanceof Error ? e.message : '读取失败', true))
                            .finally(() => setBusy(''));
                        }}
                      />
                      {diagnostics !== undefined && (
                        <Button
                          variant="secondary"
                          size="sm"
                          label="下载诊断 JSON"
                          icon={<Download className="w-3.5 h-3.5" />}
                          onClick={() =>
                            downloadBlob(
                              new Blob([JSON.stringify(diagnostics, null, 2)], {type: 'application/json'}),
                              '映作脱敏诊断.json',
                            )
                          }
                        />
                      )}
                    </div>
                    {diagnostics !== undefined && (
                      <pre className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-[11px] text-primary max-h-60 overflow-auto">
                        {JSON.stringify(diagnostics, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
