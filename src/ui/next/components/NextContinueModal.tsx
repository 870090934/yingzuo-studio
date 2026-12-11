import {useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Paintbrush,Play,Sparkles,X} from 'lucide-react';
import type {AppState,CreateRequest,Creation,Provider,Ratio} from '../../../shared/types';
import {DEFAULT_PRESERVE_OPTIONS,legacyPreserveSelection,normalizePreserveSelection} from '../../../shared/requirements';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

const RATIOS: Ratio[] = ['auto', '3:4', '4:3', '1:1', '9:16', '16:9'];
const PROVIDERS: {id: Provider; label: string}[] = [
  {id: 'evolink', label: 'EvoLink API'},
  {id: 'codex', label: 'Codex 本机'},
  {id: 'chatgpt', label: 'ChatGPT 网页'},
];

export interface NextContinueModalProps {
  state: AppState;
  creation: Creation;
  initialMode: 'continue' | 'edit';
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextContinueModal({
  state,
  creation,
  initialMode,
  onClose,
  onSubmitted,
  onNotify,
}: NextContinueModalProps) {
  const [actionMode, setActionMode] = useState<'continue' | 'edit'>(initialMode);
  const continueTemplates = useMemo(
    () => state.templates.filter(t => t.kind === 'continue' && !t.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder),
    [state.templates],
  );
  const [templateId, setTemplateId] = useState(
    state.prefs.defaultContinueId || continueTemplates[0]?.id || '',
  );
  const [provider, setProvider] = useState<Provider>(state.prefs.quick.provider ?? 'evolink');
  const [ratio, setRatio] = useState<Ratio>(creation.snapshot.ratio ?? '3:4');
  const [count, setCount] = useState<number>(1);
  const [referenceChoice, setReferenceChoice] = useState<'current' | 'initial'>('current');
  const [modifications, setModifications] = useState('');
  const [extraPrompt, setExtraPrompt] = useState('');
  const [preserveFrom, setPreserveFrom] = useState(() =>
    normalizePreserveSelection(creation.snapshot.preserveFrom ?? legacyPreserveSelection(creation.snapshot.preserve)),
  );
  const [submitting, setSubmitting] = useState(false);

  const togglePreserve = (group: 'identity' | 'reference', tag: string) => {
    setPreserveFrom(prev => {
      const list = prev[group];
      return {
        ...prev,
        [group]: list.includes(tag) ? list.filter(item => item !== tag) : [...list, tag],
      };
    });
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (actionMode === 'edit' && !modifications.trim()) {
      onNotify('请填写希望修改的具体内容', true);
      return;
    }
    setSubmitting(true);
    try {
      const req: CreateRequest =
        actionMode === 'edit'
          ? {
              kind: 'generate',
              operation: 'edit',
              provider,
              mode: 'reference',
              ratio,
              count,
              batch: 'variants',
              parentCreationId: creation.id,
              referenceChoice: 'current',
              modifications: modifications.trim(),
              prompt: '',
            }
          : {
              kind: 'generate',
              operation: 'create',
              provider,
              mode: 'reference',
              ratio,
              count,
              batch: 'variants',
              parentCreationId: creation.id,
              referenceChoice,
              ...(templateId ? {templateId} : {}),
              prompt: extraPrompt.trim(),
              modifications: modifications.trim() || undefined,
              preserveFrom,
            };
      await getTransport().rpc('job.create', {request: req});
      await onSubmitted();
      onNotify(actionMode === 'edit' ? '已提交「修改这张」任务' : '已提交「继续创作」任务');
      onClose();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '提交任务失败', true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={actionMode === 'edit' ? '修改这张' : '继续创作'}
        className="w-[min(980px,92vw)] max-h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setActionMode('continue')}
                className={`h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                  actionMode === 'continue'
                    ? 'bg-surface text-accent shadow-xs font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                继续创作
              </button>
              <button
                type="button"
                onClick={() => setActionMode('edit')}
                className={`h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                  actionMode === 'edit'
                    ? 'bg-surface text-accent shadow-xs font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                修改这张
              </button>
            </div>
            <Badge
              variant="neutral"
              label={actionMode === 'edit' ? '以当前作品为唯一底图局改' : '继承原作品人物身份继续延展'}
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)] overflow-hidden">
          <div className="p-4 bg-muted/50 border-r border-[var(--color-border)] flex flex-col items-center justify-center gap-2">
            <div className="w-full aspect-[3/4] rounded-xl overflow-hidden bg-muted border border-[var(--color-border)]">
              <AssetThumb assetId={creation.assetId} alt="原作品" fit="contain" className="w-full h-full" />
            </div>
            <span className="text-[11px] text-secondary">原画幅：{creation.snapshot.ratio}</span>
          </div>

          <div className="p-5 overflow-y-auto yz-scroll space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-secondary">生成通道</span>
                <select
                  value={provider}
                  onChange={e => setProvider(e.target.value as Provider)}
                  className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                >
                  {PROVIDERS.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-secondary">画幅</span>
                <select
                  value={ratio}
                  onChange={e => setRatio(e.target.value as Ratio)}
                  className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                >
                  {RATIOS.map(r => (
                    <option key={r} value={r}>
                      {r === 'auto' ? '自动匹配' : r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-secondary">生成张数</span>
                <select
                  value={String(count)}
                  onChange={e => setCount(Number(e.target.value) || 1)}
                  className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                >
                  {[1, 2, 3, 4].map(n => (
                    <option key={n} value={String(n)}>
                      {n} 张
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {actionMode === 'continue' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-secondary">继续创作方案</span>
                    <select
                      value={templateId}
                      onChange={e => setTemplateId(e.target.value)}
                      className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                    >
                      <option value="">不使用模板（仅用下方描述）</option>
                      {continueTemplates.map(tpl => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} · v{tpl.version}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-secondary">参考底图</span>
                    <select
                      value={referenceChoice}
                      onChange={e => setReferenceChoice(e.target.value as 'current' | 'initial')}
                      className="h-9 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary"
                    >
                      <option value="current">以当前作品为底图</option>
                      <option value="initial">回到最初样片</option>
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-primary">明确保留</div>
                  <div className="flex flex-wrap gap-1.5">
                    {DEFAULT_PRESERVE_OPTIONS.identity.map(tag => {
                      const active = preserveFrom.identity.includes(tag);
                      return (
                        <button
                          key={`ci-${tag}`}
                          type="button"
                          onClick={() => togglePreserve('identity', tag)}
                          className={`px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                            active
                              ? 'bg-accent-muted text-accent border-[var(--color-border-emphasized)] font-semibold'
                              : 'bg-muted text-secondary border-[var(--color-border)]'
                          }`}
                        >
                          {active ? `✓ 人物·${tag}` : `人物·${tag}`}
                        </button>
                      );
                    })}
                    {DEFAULT_PRESERVE_OPTIONS.reference.map(tag => {
                      const active = preserveFrom.reference.includes(tag);
                      return (
                        <button
                          key={`cr-${tag}`}
                          type="button"
                          onClick={() => togglePreserve('reference', tag)}
                          className={`px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                            active
                              ? 'bg-accent-muted text-accent border-[var(--color-border-emphasized)] font-semibold'
                              : 'bg-muted text-secondary border-[var(--color-border)]'
                          }`}
                        >
                          {active ? `✓ 画面·${tag}` : `画面·${tag}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-primary">补充画面指令（可选）</span>
                  <textarea
                    value={extraPrompt}
                    onChange={e => setExtraPrompt(e.target.value)}
                    rows={3}
                    placeholder="例如：切换到近景半身、夕阳逆光、人物微笑看向镜头…"
                    className="w-full p-2.5 rounded-xl bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                  />
                </label>
              </>
            )}

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-semibold text-primary">
                {actionMode === 'edit' ? '希望修改的内容 *' : '额外局部修改（可选）'}
              </span>
              <textarea
                value={modifications}
                onChange={e => setModifications(e.target.value)}
                rows={4}
                placeholder={
                  actionMode === 'edit'
                    ? '例如：把背景换成夜色霓虹街头，保留人物五官、姿势和服装。'
                    : '可选：补充需要局部调整的细节。'
                }
                className="w-full p-2.5 rounded-xl bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
              />
            </label>
          </div>
        </div>

        <footer className="px-5 py-3 border-t border-[var(--color-border)] bg-card flex items-center justify-end gap-2 shrink-0">
          <Button variant="secondary" size="sm" label="取消" isDisabled={submitting} onClick={onClose} />
          <Button
            variant="primary"
            size="sm"
            label={submitting ? '提交中…' : actionMode === 'edit' ? '提交修改任务' : '提交继续创作'}
            icon={<Play className="w-3.5 h-3.5" />}
            isDisabled={submitting}
            onClick={() => void handleSubmit()}
          />
        </footer>
      </section>
    </div>
  );
}
