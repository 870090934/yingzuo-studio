import {useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Check,Sparkles,X,Zap} from 'lucide-react';
import type {AppState,Batch,CreateRequest,PreparationKind} from '../../../shared/types';
import {normalizeGenerationInputs,normalizeOutputs} from '../../../shared/preparation';
import {getTransport} from '../state/transport';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,evolinkOptions,type EvolinkOptions} from '../../../shared/evolink';
import {readFunctionDefaults} from '../../../shared/function-bindings';

const OUTPUT_META: {kind: PreparationKind; label: string; desc: string}[] = [
  {kind: 'reverse', label: '反推提示词', desc: '从当前样片提取画面配方正文'},
  {kind: 'decompose', label: '拆解板', desc: '拆分服装、配饰与细节元素'},
  {kind: 'white', label: '白模', desc: '提取光影、体积与结构白模'},
  {kind: 'sketch', label: '姿态线稿', desc: '提取人物动作轮廓线稿'},
];

export interface NextExecutionModalProps {
  state: AppState;
  action: 'prepare' | 'pipeline';
  batch: Batch;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextExecutionModal({
  state,
  action,
  batch,
  onClose,
  onSubmitted,
  onNotify,
}: NextExecutionModalProps) {
  const mode = state.prefs.quick.mode;
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
  const [selectedOutputs, setSelectedOutputs] = useState<PreparationKind[]>(() =>
    normalizeOutputs(state.draft.outputs ?? state.prefs.quick.outputs),
  );
  const [submitting, setSubmitting] = useState(false);

  const toggle = (kind: PreparationKind) => {
    setSelectedOutputs(prev => (prev.includes(kind) ? prev.filter(k => k !== kind) : [...prev, kind]));
  };

  const handleConfirm = async () => {
    if (submitting) return;
    if (selectedOutputs.length === 0) {
      onNotify('请至少勾选一项要加工的输出', true);
      return;
    }
    setSubmitting(true);
    try {
      const provider = state.prefs.quick.provider ?? 'evolink';
      const curEvolink = (() => {
        try {
          return evolinkOptions({...DEFAULT_EVOLINK, ...state.prefs.evolink});
        } catch {
          return DEFAULT_EVOLINK;
        }
      })();
      const fnDefaults = (() => {
        try {
          return state.prefs.functionDefaults ? readFunctionDefaults(state.prefs.functionDefaults) : undefined;
        } catch {
          return undefined;
        }
      })();
      const fallbackPrepEvolink = (): EvolinkOptions => {
        const modelMeta = EVOLINK_MODELS.find(m => m.id === curEvolink.model) ?? EVOLINK_MODELS[0];
        const prepResolution: EvolinkOptions['resolution'] = (modelMeta.resolutions as readonly string[]).includes('1K')
          ? '1K'
          : modelMeta.resolutions[0];
        return {...curEvolink, resolution: prepResolution};
      };
      const stageEvolink = (stage: 'decompose' | 'white' | 'sketch'): EvolinkOptions => {
        const bound = fnDefaults?.images?.[stage];
        if (bound) {
          try {
            return evolinkOptions(bound);
          } catch {
            // Fall through to default 1K fallback.
          }
        }
        return fallbackPrepEvolink();
      };
      const request: CreateRequest = {
        kind: action === 'pipeline' ? 'quick' : 'generate',
        provider,
        mode,
        ratio: state.prefs.quick.ratio ?? '3:4',
        count: state.prefs.quick.count ?? 1,
        batch,
        prompt: state.draft.prompt ?? '',
        sourceId: state.draft.sourceId,
        characterId: inputs.identity ? state.prefs.quick.characterId : '',
        reverseTemplateId: state.prefs.quick.reverseTemplateId,
        inputs,
        variables: state.prefs.quick.variables ?? {},
        preserveFrom: state.prefs.quick.preserveFrom,
        modifications: state.prefs.quick.modifications,
        modificationReferences: state.prefs.quick.modificationReferences,
      };
      if (provider === 'evolink') {
        const routingStages: Record<string, EvolinkOptions> = {};
        for (const stage of selectedOutputs) {
          if (stage === 'decompose' || stage === 'white' || stage === 'sketch') {
            if (fnDefaults?.images?.[stage]) {
              routingStages[stage] = stageEvolink(stage);
            }
          }
        }
        if (action === 'pipeline') {
          routingStages.generate = curEvolink;
        }
        const routing = Object.keys(routingStages).length ? {stages: routingStages} : undefined;
        const preview = await getTransport().rpc<{previewDigest: string}>('job.previewPreparation', {
          request,
          outputs: selectedOutputs,
          generateAfter: action === 'pipeline',
          ...(routing ? {routing} : {}),
        });
        await getTransport().rpc('job.prepare', {
          request,
          outputs: selectedOutputs,
          generateAfter: action === 'pipeline',
          ...(routing ? {routing} : {}),
          previewDigest: preview.previewDigest,
          operationId: crypto.randomUUID(),
          expectedReferenceVersion: state.referenceDraftVersion,
          expectedCharacter: state.prefs.quick.characterId ?? '',
        });
      } else {
        await getTransport().rpc('job.prepare', {
          request,
          outputs: selectedOutputs,
          generateAfter: action === 'pipeline',
        });
      }
      await onSubmitted();
      onNotify(
        action === 'pipeline'
          ? '已提交「一键生成」流水线任务，等待本轮加工完成后自动成片'
          : '已提交「确认输出」加工任务',
      );
      onClose();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '提交加工任务失败', true);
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
        aria-label={action === 'pipeline' ? '一键生成' : '确认输出'}
        className="w-[min(540px,92vw)] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl overflow-hidden flex flex-col"
      >
        <header className="px-5 py-3.5 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-accent-muted text-accent inline-flex items-center justify-center">
              {action === 'pipeline' ? <Zap className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">
                {action === 'pipeline' ? '一键生成（先加工再成片）' : '确认输出（仅加工所选参考）'}
              </h2>
              <p className="text-[11px] text-secondary">
                {action === 'pipeline'
                  ? '最终成片将精确绑定本轮新产出的加工结果'
                  : '仅分析当前样片并产出勾选的加工图或反推正文'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-3">
          {!state.draft.sourceId && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
              当前草稿还没有主样片，加工反推/拆解/白模/线稿需要先在左侧添加样片。
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {OUTPUT_META.map(opt => {
              const active = selectedOutputs.includes(opt.kind);
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => toggle(opt.kind)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start justify-between gap-2 ${
                    active
                      ? 'bg-accent-muted/75 border-[var(--color-accent)] text-accent'
                      : 'bg-card border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">{opt.desc}</div>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-md shrink-0 inline-flex items-center justify-center border mt-0.5 ${
                      active
                        ? 'bg-accent-bg border-[var(--color-accent)] text-on-accent'
                        : 'bg-surface border-[var(--color-border-control)]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs text-secondary pt-1">
            <span>已选 {selectedOutputs.length} 项加工输出</span>
            <Badge variant="neutral" label={batch === 'series' ? '系列分镜模式' : '单张/多版本模式'} />
          </div>
        </div>

        <footer className="px-5 py-3 border-t border-[var(--color-border)] bg-card flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" label="取消" isDisabled={submitting} onClick={onClose} />
          <Button
            variant="primary"
            size="sm"
            label={submitting ? '提交中…' : action === 'pipeline' ? '开始一键生成' : '开始确认输出'}
            isDisabled={submitting || selectedOutputs.length === 0 || !state.draft.sourceId}
            onClick={() => void handleConfirm()}
          />
        </footer>
      </section>
    </div>
  );
}
