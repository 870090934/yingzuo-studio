import {useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {BookmarkPlus,Sparkles,X} from 'lucide-react';
import type {AssetMeta,Creation} from '../../../shared/types';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

export interface NextRecipeDistillModalProps {
  asset: AssetMeta;
  creation?: Creation;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextRecipeDistillModal({
  asset,
  creation,
  onClose,
  onSaved,
  onNotify,
}: NextRecipeDistillModalProps) {
  const fullPrompt = (creation?.effectivePrompt ?? creation?.prompt ?? '').trim();
  const [mode, setMode] = useState<'full' | 'texture'>('full');
  const [name, setName] = useState(() => `${asset.name} · 配方`.slice(0, 48));
  const [instruction, setInstruction] = useState(fullPrompt);
  const [bindCover, setBindCover] = useState(true);
  const [distilling, setDistilling] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleExtractTexture = async () => {
    if (!fullPrompt || distilling) return;
    setMode('texture');
    setDistilling(true);
    try {
      const res = await getTransport().rpc<{text?: string}>('recipe.distill', {
        prompt: fullPrompt.slice(0, 3200),
      });
      if (res?.text?.trim()) {
        setInstruction(res.text.trim());
        onNotify('已提炼出可复用的写实光影与肤质质感配方');
      } else {
        onNotify('模型未返回有效提炼内容，已保留原文', true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 提炼质感配方失败', true);
    } finally {
      setDistilling(false);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    const cleanText = instruction.trim();
    if (!cleanName || !cleanText || saving) {
      onNotify('请填写配方名称与正文内容', true);
      return;
    }
    setSaving(true);
    try {
      await getTransport().rpc('template.save', {
        template: {
          kind: 'generation',
          name: cleanName,
          description: mode === 'texture' ? '由成片 AI 提炼的写实质感配方' : '由满意成片沉淀的生图配方',
          category: '写实摄影',
          instruction: cleanText,
          preserve: [],
          change: [],
          variables: [],
          mode: 'prompt',
          count: 1,
          ratio: 'auto',
          identityStrategy: 'selected',
          ...(bindCover ? {coverAssetId: asset.id} : {}),
        },
      });
      await onSaved();
      onNotify(`已保存生图配方「${cleanName}」`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存生图配方失败', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving && !distilling) onClose();
      }}
    >
      <section className="w-[min(860px,94vw)] max-h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-5 py-3.5 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-primary">从成片沉淀为写实摄影配方</h2>
            <Badge variant="info" label={mode === 'texture' ? 'AI 质感提炼' : '完整沉淀'} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-5 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-5">
          {/* Left: Cover Preview */}
          <div className="space-y-3">
            <div className="aspect-[3/4] rounded-xl overflow-hidden border border-[var(--color-border)] bg-muted">
              <AssetThumb assetId={asset.id} alt={asset.name} full fit="contain" className="w-full h-full" />
            </div>
            <label className="flex items-center gap-2 text-xs text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={bindCover}
                onChange={e => setBindCover(e.target.checked)}
                className="accent-[var(--color-accent)]"
              />
              设为配方效果封面图
            </label>
          </div>

          {/* Right: Mode + Form */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('full');
                  setInstruction(fullPrompt);
                }}
                className={`h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                  mode === 'full'
                    ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                    : 'bg-muted text-primary border-[var(--color-border)] hover:bg-card'
                }`}
              >
                1. 完整沉淀原提示词
              </button>
              <button
                type="button"
                disabled={distilling}
                onClick={() => void handleExtractTexture()}
                className={`h-8 px-3 rounded-lg border text-xs inline-flex items-center gap-1.5 transition cursor-pointer ${
                  mode === 'texture'
                    ? 'bg-accent text-white border-[var(--color-accent)] font-semibold'
                    : 'bg-accent-muted text-accent border-[var(--color-border-emphasized)] hover:opacity-90'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {distilling ? 'AI 提炼质感中…' : '2. AI 提炼可复用光影/肤质配方'}
              </button>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-secondary">配方名称</span>
              <input
                value={name}
                maxLength={60}
                onChange={e => setName(e.target.value)}
                className="h-9 px-3 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-secondary">配方正文（保存前可自由微调）</span>
              <textarea
                rows={12}
                value={instruction}
                onChange={e => setInstruction(e.target.value)}
                className="w-full p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary leading-relaxed resize-y outline-none focus:border-[var(--color-accent)]"
              />
            </label>
          </div>
        </div>

        <footer className="px-5 py-3 border-t border-[var(--color-border)] bg-card flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" label="取消" onClick={onClose} isDisabled={saving} />
          <Button
            variant="primary"
            size="sm"
            label={saving ? '保存中…' : '保存为生图配方'}
            icon={<BookmarkPlus className="w-3.5 h-3.5" />}
            isDisabled={saving || distilling}
            onClick={() => void handleSave()}
          />
        </footer>
      </section>
    </div>
  );
}
