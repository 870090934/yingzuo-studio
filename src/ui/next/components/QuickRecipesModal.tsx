import {useMemo,useState} from 'react';
import {Button} from '@astryxdesign/core';
import {Wand2,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {normalizeGenerationInputs,normalizeOutputs} from '../../../shared/preparation';
import {
  quickRecipeKinds,
  quickRecipeLabels,
  quickRecipeOptions,
  type QuickRecipeChanges,
  type QuickRecipeKind,
} from '../../../shared/quick-recipes';
import {getTransport} from '../state/transport';

type Selection = {id: string; enabled: boolean};
type Selections = Record<QuickRecipeKind, Selection>;

export interface QuickRecipesModalProps {
  state: AppState;
  onClose: () => void;
  onApplied: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function QuickRecipesModal({state, onClose, onApplied, onNotify}: QuickRecipesModalProps) {
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
  const outputs = normalizeOutputs(state.draft.outputs ?? state.prefs.quick.outputs);
  const professionalBody = (inputs.parameters ?? []).some(block => block.id === 'female_body');

  const initial: Selections = useMemo(
    () => ({
      generation: {
        id: inputs.generationRecipeId ?? '',
        enabled: Boolean(inputs.generationRecipeId && inputs.recipe),
      },
      reverse: {
        id: state.prefs.quick.reverseTemplateId ?? '',
        enabled: Boolean(state.prefs.quick.reverseTemplateId && outputs.includes('reverse')),
      },
      body: {
        id: inputs.bodyTemplateId ?? '',
        enabled: Boolean(inputs.bodyTemplateId),
      },
    }),
    // Capture snapshot at open time
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [values, setValues] = useState<Selections>(initial);
  const [saving, setSaving] = useState(false);

  const versions = useMemo(() => new Map(state.templates.map(t => [t.id, t.version])), [state.templates]);

  const {changes, missing} = useMemo(() => {
    const diff: QuickRecipeChanges = {};
    let hasMissing = false;
    for (const kind of quickRecipeKinds) {
      const selected = values[kind];
      if (selected.id === initial[kind].id && selected.enabled === initial[kind].enabled) continue;
      const version = versions.get(selected.id);
      if (selected.enabled && version === undefined) hasMissing = true;
      diff[kind] = {
        enabled: selected.enabled,
        ...(version !== undefined ? {template: {id: selected.id, version}} : {}),
      };
    }
    return {changes: diff, missing: hasMissing};
  }, [values, initial, versions]);

  const hasChanges = Object.keys(changes).length > 0;

  const handleSubmit = async () => {
    if (saving || missing || !hasChanges) return;
    setSaving(true);
    try {
      await getTransport().rpc('template.quickConfigure', {
        choices: changes,
        expectedDraft: state.draft,
        expectedReferenceVersion: state.referenceDraftVersion ?? '',
        expectedReverse: state.prefs.quick.reverseTemplateId,
      });
      await onApplied();
      onNotify('快速配置已应用');
      onClose();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '应用快速配置失败', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="快速配置"
        className="w-[min(520px,92vw)] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl overflow-hidden flex flex-col"
      >
        <header className="px-5 py-3.5 border-b border-[var(--color-border)] flex items-center justify-between gap-2 bg-card">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-accent-muted text-accent inline-flex items-center justify-center">
              <Wand2 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">快速配置</h2>
              <p className="text-[11px] text-secondary">一次配置生图配方、反推方案与身材配方</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="关闭快速配置"
            className="w-7 h-7 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4 overflow-y-auto max-h-[75dvh]">
          {quickRecipeKinds.map(kind => {
            const selected = values[kind];
            const label = quickRecipeLabels[kind];
            const options = quickRecipeOptions(state.templates, kind);
            const chosen = options.find(opt => opt.id === selected.id);
            return (
              <div
                key={kind}
                className="p-3.5 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-primary">{label}</span>
                  <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selected.enabled}
                      disabled={saving || (!chosen && !selected.enabled)}
                      onChange={event => {
                        const enabled = event.target.checked;
                        setValues(prev => ({...prev, [kind]: {...prev[kind], enabled}}));
                      }}
                      className="accent-[var(--color-accent)]"
                    />
                    <span>{kind === 'reverse' ? '参与反推输出' : '应用到生图'}</span>
                  </label>
                </div>

                <select
                  aria-label={label}
                  value={selected.id}
                  disabled={saving}
                  onChange={event => {
                    const id = event.target.value;
                    setValues(prev => ({
                      ...prev,
                      [kind]: {id, enabled: Boolean(id)},
                    }));
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                >
                  <option value="">不使用{label}</option>
                  {selected.id && !chosen && (
                    <option value={selected.id} disabled>
                      当前配方已不可用
                    </option>
                  )}
                  {options.map(tpl => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} · v{tpl.version}
                      {tpl.isDefault ? ' · 默认' : ''}
                    </option>
                  ))}
                </select>

                {kind === 'reverse' && (
                  <p className="text-[11px] text-secondary">用于「确认输出」和「一键生成」的反推阶段。</p>
                )}
                {kind === 'body' && professionalBody && selected.enabled && (
                  <p className="text-[11px] text-amber-600">应用后将替换当前专业身材配置。</p>
                )}
              </div>
            );
          })}
        </div>

        <footer className="px-5 py-3 border-t border-[var(--color-border)] bg-card flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" label="取消" isDisabled={saving} onClick={onClose} />
          <Button
            variant="primary"
            size="sm"
            label={saving ? '应用中…' : '应用配置'}
            isDisabled={saving || missing || !hasChanges}
            onClick={() => void handleSubmit()}
          />
        </footer>
      </section>
    </div>
  );
}
