import {useMemo} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Copy,Gauge,Trash2,X} from 'lucide-react';
import type {AppState,GenerationInputs,ModificationReference} from '../../../shared/types';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,evolinkPromptTokenBudget} from '../../../shared/evolink';
import {normalizeGenerationInputs,selectedOtherReferences} from '../../../shared/preparation';
import {normalizePreserveSelection,selectedExtraPrompt} from '../../../shared/requirements';
import {identitySnapshot} from '../../../shared/domain';
import {AssetThumb} from './AssetThumb';

export interface NextBudgetModalProps {
  state: AppState;
  onClose: () => void;
  onUpdateInputs: (updater: (inputs: GenerationInputs) => GenerationInputs) => Promise<void>;
  onRemoveParameterBlock: (blockId: string) => Promise<void>;
  onUpdateModificationRefs: (refs: ModificationReference[]) => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

interface VisualEntry {
  key: string;
  id: string;
  title: string;
  sourceLabel: string;
  purposeLabel: string;
  onRemove: () => void;
}

export function NextBudgetModal({
  state,
  onClose,
  onUpdateInputs,
  onRemoveParameterBlock,
  onUpdateModificationRefs,
  onNotify,
}: NextBudgetModalProps) {
  const mode = state.prefs.quick.mode;
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
  const provider = state.prefs.quick.provider ?? 'evolink';
  const evolink = {...DEFAULT_EVOLINK, ...state.prefs.evolink};
  const modelMeta = EVOLINK_MODELS.find(m => m.id === evolink.model) ?? EVOLINK_MODELS[0];
  const tokenBudget = evolinkPromptTokenBudget(evolink.model);
  const assetById = useMemo(() => new Map(state.assets.map(a => [a.id, a])), [state.assets]);

  const selectedRecipe = useMemo(
    () => state.templates.find(t => !t.deletedAt && t.kind === 'generation' && t.id === inputs.generationRecipeId),
    [state.templates, inputs.generationRecipeId],
  );
  const extraPrompt = selectedExtraPrompt(state.prefs, inputs.useExtraPrompt);
  const preserve = normalizePreserveSelection(state.prefs.quick.preserveFrom);
  const modifications = (state.prefs.quick.modifications ?? '').trim();
  const adoptedParams = inputs.parameters ?? [];

  const assembledPrompt = useMemo(() => {
    const parts: string[] = [];
    if (inputs.recipe) {
      if (selectedRecipe?.instruction) parts.push(`【生图配方 · ${selectedRecipe.name}】\n${selectedRecipe.instruction}`);
      if (state.draft.prompt?.trim() && (!selectedRecipe || inputs.includePanelPrompt)) {
        parts.push(`【主面板提示词】\n${state.draft.prompt.trim()}`);
      }
    }
    if (adoptedParams.length > 0) {
      for (const block of adoptedParams) {
        if (block.text?.trim()) parts.push(`【专业库 · ${block.name ?? block.id}】\n${block.text.trim()}`);
      }
    }
    if (extraPrompt) parts.push(`【固定附加提示词】\n${extraPrompt}`);
    if (preserve.identity.length > 0 || preserve.reference.length > 0) {
      parts.push(
        `【明确保留】${[
          preserve.identity.length ? `人物卡：${preserve.identity.join('、')}` : '',
          preserve.reference.length ? `参考图：${preserve.reference.join('、')}` : '',
        ]
          .filter(Boolean)
          .join('；')}`,
      );
    }
    if (modifications) parts.push(`【希望修改】\n${modifications}`);
    return parts.join('\n\n');
  }, [inputs, selectedRecipe, state.draft.prompt, adoptedParams, extraPrompt, preserve, modifications]);

  const visuals = useMemo(() => {
    const list: VisualEntry[] = [];
    const primaryCardId = state.prefs.quick.characterId;
    if (inputs.identity) {
      const cardIds = [primaryCardId, ...(inputs.additionalCardIds ?? [])].filter((id): id is string => Boolean(id));
      for (const cid of cardIds) {
        const card = state.cards.find(c => c.id === cid && !c.deletedAt);
        if (!card) continue;
        let refIds: string[] = [];
        try {
          refIds = identitySnapshot(card).referenceIds;
        } catch {
          if (card.mainSourceId) refIds = [card.mainSourceId];
        }
        const isPrimary = cid === primaryCardId;
        for (const id of refIds) {
          list.push({
            key: `card-${cid}-${id}`,
            id,
            title: card.name,
            sourceLabel: `来源 · 人物卡 · ${card.name} · ${card.versions.some(v => v.assetId === id) ? '三视图' : '人物原照'}`,
            purposeLabel: '用途 · 身份与面部特征',
            onRemove: () => {
              if (isPrimary) {
                void onUpdateInputs(prev => ({...prev, identity: false}));
                onNotify(`已取消人物卡「${card.name}」参与本次生成`);
              } else {
                void onUpdateInputs(prev => ({
                  ...prev,
                  additionalCardIds: (prev.additionalCardIds ?? []).filter(item => item !== cid),
                }));
                onNotify(`已移出附加人物卡「${card.name}」`);
              }
            },
          });
        }
      }
    }
    if (inputs.source && state.draft.sourceId) {
      const mainId = state.draft.sourceId;
      list.push({
        key: `source-${mainId}`,
        id: mainId,
        title: '主样片',
        sourceLabel: '来源 · 工作台样片',
        purposeLabel: '用途 · 画面、氛围与构图参考',
        onRemove: () => {
          void onUpdateInputs(prev => ({...prev, source: false}));
          onNotify('已取消样片参与本次生成');
        },
      });
      for (const id of inputs.extraSourceIds ?? []) {
        list.push({
          key: `extra-source-${id}`,
          id,
          title: '附加样片',
          sourceLabel: '来源 · 工作台附加样片',
          purposeLabel: '用途 · 补充画面与风格参考',
          onRemove: () => {
            void onUpdateInputs(prev => ({
              ...prev,
              extraSourceIds: (prev.extraSourceIds ?? []).filter(item => item !== id),
            }));
            onNotify('已移出该附加样片');
          },
        });
      }
    }
    if (inputs.white && inputs.whiteId) {
      list.push({
        key: `white-${inputs.whiteId}`,
        id: inputs.whiteId,
        title: '白模参考',
        sourceLabel: '来源 · 加工参考 · 白模',
        purposeLabel: '用途 · 姿态、体积与构图结构',
        onRemove: () => {
          void onUpdateInputs(prev => ({...prev, white: false}));
          onNotify('已取消白模参考参与');
        },
      });
    }
    if (inputs.sketch && inputs.sketchId) {
      list.push({
        key: `sketch-${inputs.sketchId}`,
        id: inputs.sketchId,
        title: '线稿参考',
        sourceLabel: '来源 · 加工参考 · 线稿',
        purposeLabel: '用途 · 轮廓与线条结构',
        onRemove: () => {
          void onUpdateInputs(prev => ({...prev, sketch: false}));
          onNotify('已取消线稿参考参与');
        },
      });
    }
    if (inputs.decompose && inputs.decomposeId) {
      list.push({
        key: `decompose-${inputs.decomposeId}`,
        id: inputs.decomposeId,
        title: '拆解板参考',
        sourceLabel: '来源 · 加工参考 · 拆解板',
        purposeLabel: '用途 · 服装、配饰与元素细节',
        onRemove: () => {
          void onUpdateInputs(prev => ({...prev, decompose: false}));
          onNotify('已取消拆解板参考参与');
        },
      });
    }
    if (inputs.depth && inputs.depthId) {
      list.push({
        key: `depth-${inputs.depthId}`,
        id: inputs.depthId,
        title: '深度图参考',
        sourceLabel: '来源 · 加工参考 · 深度图',
        purposeLabel: '用途 · 空间纵深与前后景层次',
        onRemove: () => {
          void onUpdateInputs(prev => ({...prev, depth: false}));
          onNotify('已取消深度图参考参与');
        },
      });
    }
    for (const g of selectedOtherReferences(inputs)) {
      for (const id of g.assetIds) {
        list.push({
          key: `other-${g.name}-${id}`,
          id,
          title: g.name,
          sourceLabel: `来源 · 其他参考分组 · ${g.name}`,
          purposeLabel: `用途 · ${g.name}专项参考`,
          onRemove: () => {
            void onUpdateInputs(prev => ({
              ...prev,
              otherReferences: (prev.otherReferences ?? []).map(item =>
                item.name === g.name
                  ? {...item, assetIds: item.assetIds.filter(aid => aid !== id)}
                  : item,
              ),
            }));
            onNotify(`已从「${g.name}」移出该参考图`);
          },
        });
      }
    }
    const modRefs = state.prefs.quick.modificationReferences ?? [];
    modRefs.forEach((mod, idx) => {
      list.push({
        key: `mod-${mod.assetId}-${idx}`,
        id: mod.assetId,
        title: mod.instruction || `修改参考 ${idx + 1}`,
        sourceLabel: '来源 · 希望修改附件',
        purposeLabel: mod.instruction ? `用途 · ${mod.instruction}` : '用途 · 局部外观修改参考',
        onRemove: () => {
          void onUpdateModificationRefs(modRefs.filter((_, i) => i !== idx));
          onNotify('已取消该修改参考图参与');
        },
      });
    });
    return list;
  }, [inputs, state, onUpdateInputs, onUpdateModificationRefs, onNotify]);

  const charCount = assembledPrompt.length;
  const overImages = provider === 'evolink' && visuals.length > modelMeta.maxImages;
  const hasAnythingActive = visuals.length > 0 || adoptedParams.length > 0 || Boolean(inputs.generationRecipeId);

  const handleClearAllVisuals = () => {
    void onUpdateInputs(prev => ({
      ...prev,
      identity: false,
      additionalCardIds: [],
      source: false,
      extraSourceIds: [],
      white: false,
      sketch: false,
      decompose: false,
      depth: false,
      otherReferences: (prev.otherReferences ?? []).map(group => ({...group, enabled: false, assetIds: []})),
    }));
    if ((state.prefs.quick.modificationReferences ?? []).length > 0) {
      void onUpdateModificationRefs([]);
    }
    onNotify('已一键清除全部参与参考图');
  };

  const handleClearAllConfigs = () => {
    void onUpdateInputs(prev => ({...prev, parameters: []}));
    onNotify('已一键清除全部已采用专业配置');
  };

  const handleClearEverything = () => {
    void onUpdateInputs(prev => ({
      ...prev,
      identity: false,
      additionalCardIds: [],
      source: false,
      extraSourceIds: [],
      white: false,
      sketch: false,
      decompose: false,
      depth: false,
      otherReferences: (prev.otherReferences ?? []).map(group => ({...group, enabled: false, assetIds: []})),
      parameters: [],
      generationRecipeId: undefined,
      useExtraPrompt: false,
    }));
    if ((state.prefs.quick.modificationReferences ?? []).length > 0) {
      void onUpdateModificationRefs([]);
    }
    onNotify('已一键清除本次全部参与参考图与配置');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="执行预览与预算"
        className="w-[min(1180px,94vw)] h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <Gauge className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">本次生图配置检查与 Token 预算</h2>
              <p className="text-[11px] text-secondary">
                {provider === 'evolink' ? `EvoLink · ${modelMeta.label} (${evolink.resolution})` : provider} · 参考图片{' '}
                {visuals.length} 张 · 已采用配置 {adoptedParams.length} 项 · 拼装正文 {charCount} 字
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              label="一键清除"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              isDisabled={!hasAnythingActive}
              onClick={handleClearEverything}
            />
            <Button
              variant="secondary"
              size="sm"
              label="复制完整拼装指令"
              icon={<Copy className="w-3.5 h-3.5" />}
              isDisabled={!assembledPrompt}
              onClick={() =>
                void navigator.clipboard
                  .writeText(assembledPrompt)
                  .then(() => onNotify('已复制完整拼装指令'))
                  .catch(() => onNotify('复制失败', true))
              }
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

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-5 space-y-4 bg-body">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-card border border-[var(--color-border)]">
              <div className="text-[11px] text-secondary">文本字数 / 预算</div>
              <div className="text-base font-semibold text-primary mt-1 tabular-nums">
                {charCount.toLocaleString()} 字
                {tokenBudget && <span className="text-xs font-normal text-secondary"> / 建议 ≤ {tokenBudget.softCharacters}</span>}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-card border border-[var(--color-border)]">
              <div className="text-[11px] text-secondary">参考图片</div>
              <div className="text-base font-semibold text-primary mt-1 flex items-center gap-2 tabular-nums">
                {visuals.length} 张
                {overImages && <Badge variant="warning" label={`超过 ${modelMeta.label} 上限 (${modelMeta.maxImages})`} />}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-card border border-[var(--color-border)]">
              <div className="text-[11px] text-secondary">画幅与张数</div>
              <div className="text-base font-semibold text-primary mt-1">
                {state.prefs.quick.ratio === 'auto' ? '自动匹配' : state.prefs.quick.ratio} · {state.prefs.quick.count} 张
              </div>
            </div>
          </div>

          {/* Interactive Reference Images with 取消参与 */}
          <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-primary">参考图片 · {visuals.length} 张</div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-secondary">点击右侧「取消参与」可直接移出本次生图</span>
                {visuals.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllVisuals}
                    className="h-6 px-2 rounded-lg bg-surface hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 border border-[var(--color-border)] text-[11px] text-secondary transition cursor-pointer"
                  >
                    清除参考图
                  </button>
                )}
              </div>
            </div>
            {visuals.length === 0 ? (
              <div className="p-4 rounded-xl bg-muted/40 border border-dashed border-[var(--color-border)] text-xs text-secondary text-center">
                当前未勾选任何参考图片（纯文字生图模式）
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {visuals.map((item, idx) => {
                  const asset = assetById.get(item.id);
                  return (
                    <div
                      key={item.key}
                      className="p-3 rounded-xl bg-muted/45 border border-[var(--color-border)] flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-primary truncate">
                          {idx + 1}. {item.title}
                        </span>
                        <button
                          type="button"
                          onClick={item.onRemove}
                          className="h-6 px-2.5 rounded-lg bg-surface hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 border border-[var(--color-border)] text-[11px] text-secondary transition cursor-pointer shrink-0"
                        >
                          取消参与
                        </button>
                      </div>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-16 rounded-lg overflow-hidden bg-surface border border-[var(--color-border)] shrink-0">
                          <AssetThumb assetId={item.id} alt={item.title} fit="contain" className="w-full h-full" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-medium text-primary truncate">{asset?.name ?? item.id}</div>
                          <div className="text-[11px] text-secondary truncate">{item.sourceLabel}</div>
                          <div className="text-[11px] text-secondary truncate">{item.purposeLabel}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Adopted Professional Configs with × Remove */}
          <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-primary">已采用配置 · {adoptedParams.length} 项</div>
              {adoptedParams.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-secondary">点击右侧 × 可取消采用</span>
                  <button
                    type="button"
                    onClick={handleClearAllConfigs}
                    className="h-6 px-2 rounded-lg bg-surface hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 border border-[var(--color-border)] text-[11px] text-secondary transition cursor-pointer"
                  >
                    清除配置
                  </button>
                </div>
              )}
            </div>
            {adoptedParams.length === 0 ? (
              <div className="text-xs text-secondary">暂未采用专业库参数配置。</div>
            ) : (
              <div className="space-y-1.5">
                {adoptedParams.map(block => (
                  <div
                    key={block.id}
                    className="px-3 py-2 rounded-xl bg-muted/45 border border-[var(--color-border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-primary truncate">
                        • {block.name ?? block.id}
                      </div>
                      {block.text && (
                        <div className="text-[11px] text-secondary truncate mt-0.5">{block.text}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`移除配置 ${block.name ?? block.id}`}
                      onClick={() => {
                        void onRemoveParameterBlock(block.id);
                        onNotify(`已移除配置「${block.name ?? block.id}」`);
                      }}
                      className="w-7 h-7 rounded-lg bg-surface hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 border border-[var(--color-border)] text-secondary inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2">
            <div className="text-xs font-semibold text-primary">完整拼装提示词预览</div>
            <pre className="p-4 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words leading-relaxed font-sans min-h-[200px]">
              {assembledPrompt || '（当前未启用正文、配方或附加提示词，将按参考图默认人物摄影指令生成）'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
