import {useEffect,useMemo,useRef,useState} from 'react';
import {Badge,Button,Switch} from '@astryxdesign/core';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {MAX_VISUAL_INPUTS,type AppState,type GenerationInputs,type ModificationReference,type PreparationKind,type Provider,type Ratio} from '../../../shared/types';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,evolinkOptions,type EvolinkOptions} from '../../../shared/evolink';
import {identitySnapshot} from '../../../shared/domain';
import {listProfessionalDirectory} from '../../../shared/professional-directory';
import {normalizeGenerationInputs,normalizeOutputs,selectedOtherReferences} from '../../../shared/preparation';
import {DEFAULT_PRESERVE_OPTIONS,normalizePreserveSelection} from '../../../shared/requirements';
import {InteractiveAssetTile} from './InteractiveAssetTile';

export interface EditorColumnProps {
  state: AppState;
  savingDraft: boolean;
  generating: boolean;
  selectedAssetId?: string;
  onSelectAsset: (assetId: string) => void;
  onOpenAsset: (assetId: string) => void;
  onSavePrompt: (prompt: string, autoCheckRecipe: boolean) => Promise<boolean>;
  onUpdateInputs: (updater: (inputs: GenerationInputs) => GenerationInputs) => Promise<void>;
  onToggleOutput: (kind: PreparationKind) => Promise<void>;
  onTogglePreserve: (group: 'identity' | 'reference', tag: string) => Promise<void>;
  onUpdatePreserveOptions: (group: 'identity' | 'reference', nextTags: string[]) => Promise<void>;
  onSaveModifications: (text: string) => Promise<boolean>;
  onUpdateModificationRefs: (refs: ModificationReference[]) => Promise<void>;
  onOpenModificationPicker: () => void;
  onSaveDefaultQuick: () => Promise<void>;
  onOpenQuickRecipes: () => void;
  onOpenProfessional: (ownerId?: string) => void;
  onRemoveParameterBlock: (ownerId: string) => Promise<void>;
  onOpenTool: (tool: string) => void;
  onGenerate: (action: 'prepare' | 'pipeline' | 'generate') => Promise<void>;
  onChangeQuickPrefs: (patch: {provider?: Provider; ratio?: Ratio; count?: number}) => Promise<void>;
  onChangeEvolink: (patch: Partial<EvolinkOptions>) => Promise<void>;
  onNotify: (text: string) => void;
}

const RATIOS: Ratio[] = ['auto', '3:4', '4:3', '1:1', '9:16', '16:9'];
const PROVIDERS: {id: Provider; label: string}[] = [
  {id: 'evolink', label: 'EvoLink API'},
  {id: 'codex', label: 'Codex 本机'},
  {id: 'chatgpt', label: 'ChatGPT 网页'},
];
const OUTPUT_OPTIONS: {kind: PreparationKind; label: string; hint: string}[] = [
  {kind: 'reverse', label: '反推提示词', hint: '提取画面配方'},
  {kind: 'decompose', label: '拆解板', hint: '服装/元素拆解'},
  {kind: 'white', label: '白模', hint: '结构与光影白模'},
  {kind: 'sketch', label: '姿态线稿', hint: '动作轮廓线稿'},
];

export function EditorColumn({
  state,
  savingDraft,
  generating,
  selectedAssetId,
  onSelectAsset,
  onOpenAsset,
  onSavePrompt,
  onUpdateInputs,
  onToggleOutput,
  onTogglePreserve,
  onUpdatePreserveOptions,
  onSaveModifications,
  onUpdateModificationRefs,
  onOpenModificationPicker,
  onSaveDefaultQuick,
  onOpenQuickRecipes,
  onOpenProfessional,
  onRemoveParameterBlock,
  onOpenTool,
  onGenerate,
  onChangeQuickPrefs,
  onChangeEvolink,
  onNotify,
}: EditorColumnProps) {
  const [localPrompt, setLocalPrompt] = useState(state.draft.prompt ?? '');
  const [dirty, setDirty] = useState(false);
  const [localModify, setLocalModify] = useState(state.prefs.quick.modifications ?? '');
  const [modifyDirty, setModifyDirty] = useState(false);
  const [editingPreserveTags, setEditingPreserveTags] = useState(false);
  const [newIdentityTag, setNewIdentityTag] = useState('');
  const [newReferenceTag, setNewReferenceTag] = useState('');
  const [profExpanded, setProfExpanded] = useState(true);
  const [profQuery, setProfQuery] = useState('');
  const profSectionRef = useRef<HTMLDivElement>(null);
  const manuallyDisabledRecipe = useRef(false);

  useEffect(() => {
    if (!dirty) {
      setLocalPrompt(state.draft.prompt ?? '');
    }
  }, [state.draft.prompt, dirty]);

  useEffect(() => {
    if (!modifyDirty) {
      setLocalModify(state.prefs.quick.modifications ?? '');
    }
  }, [state.prefs.quick.modifications, modifyDirty]);

  const mode = state.prefs.quick.mode;
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
  const outputs = normalizeOutputs(state.draft.outputs ?? state.prefs.quick.outputs);
  const directory = useMemo(() => listProfessionalDirectory(), []);
  const nameById = useMemo(() => new Map(directory.map(entry => [entry.id, entry.name])), [directory]);
  const adoptedBlocks = inputs.parameters ?? [];
  const adoptedIdSet = useMemo(() => new Set(adoptedBlocks.map(b => b.id)), [adoptedBlocks]);
  const filteredDirectory = useMemo(() => {
    const q = profQuery.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      item =>
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [directory, profQuery]);

  const provider: Provider = state.prefs.quick.provider ?? 'evolink';
  const ratio: Ratio = state.prefs.quick.ratio ?? '3:4';
  const count = state.prefs.quick.count ?? 1;
  const evolink = useMemo(() => {
    try {
      return evolinkOptions({...DEFAULT_EVOLINK, ...state.prefs.evolink});
    } catch {
      return DEFAULT_EVOLINK;
    }
  }, [state.prefs.evolink]);
  const evolinkModelMeta = useMemo(
    () => EVOLINK_MODELS.find(m => m.id === evolink.model) ?? EVOLINK_MODELS[0],
    [evolink.model],
  );

  const activeGenerationRecipe = useMemo(
    () => state.templates.find(t => !t.deletedAt && t.kind === 'generation' && t.id === inputs.generationRecipeId),
    [state.templates, inputs.generationRecipeId],
  );
  const activeReverseRecipe = useMemo(
    () => state.templates.find(t => !t.deletedAt && t.kind === 'reverse' && t.id === state.prefs.quick.reverseTemplateId),
    [state.templates, state.prefs.quick.reverseTemplateId],
  );
  const activeBodyRecipe = useMemo(
    () => state.templates.find(t => !t.deletedAt && t.kind === 'body' && t.id === inputs.bodyTemplateId),
    [state.templates, inputs.bodyTemplateId],
  );

  const extraPromptText = (state.prefs.generationExtraPrompt ?? '').trim();
  const extraPromptAutomatic = Boolean(state.prefs.generationExtraPromptAutomatic);
  const extraPromptActive = Boolean(extraPromptText && (extraPromptAutomatic || inputs.useExtraPrompt));
  const preserveFrom = useMemo(
    () => normalizePreserveSelection(state.prefs.quick.preserveFrom),
    [state.prefs.quick.preserveFrom],
  );
  const preserveOptions = useMemo(() => {
    const saved = state.prefs.quick.preserveOptions;
    return {
      identity: [...new Set([...DEFAULT_PRESERVE_OPTIONS.identity, ...(saved?.identity ?? []), ...preserveFrom.identity])],
      reference: [...new Set([...DEFAULT_PRESERVE_OPTIONS.reference, ...(saved?.reference ?? []), ...preserveFrom.reference])],
    };
  }, [state.prefs.quick.preserveOptions, preserveFrom]);

  // Live visual payload preview
  const activeVisuals = useMemo(() => {
    const items: {id: string; role: string}[] = [];
    if (inputs.identity) {
      const card = state.cards.find(c => c.id === state.prefs.quick.characterId && !c.deletedAt);
      if (card) {
        try {
          for (const id of identitySnapshot(card).referenceIds) {
            items.push({id, role: `人物 · ${card.name}`});
          }
        } catch {
          if (card.mainSourceId) items.push({id: card.mainSourceId, role: `人物 · ${card.name}`});
        }
      }
    }
    if (inputs.source && state.draft.sourceId) {
      items.push({id: state.draft.sourceId, role: '主样片'});
      for (const id of inputs.extraSourceIds ?? []) items.push({id, role: '附加样片'});
    }
    if (inputs.white && inputs.whiteId) {
      items.push({id: inputs.whiteId, role: '白模'});
      for (const id of inputs.extraWhiteIds ?? []) items.push({id, role: '附加白模'});
    }
    if (inputs.sketch && inputs.sketchId) items.push({id: inputs.sketchId, role: '线稿'});
    if (inputs.decompose && inputs.decomposeId) {
      items.push({id: inputs.decomposeId, role: '拆解板'});
      for (const id of inputs.extraDecomposeIds ?? []) items.push({id, role: '附加拆解'});
    }
    if (inputs.depth && inputs.depthId) items.push({id: inputs.depthId, role: '深度图'});
    for (const group of selectedOtherReferences(inputs)) {
      for (const id of group.assetIds) items.push({id, role: group.name});
    }
    return items;
  }, [inputs, state.cards, state.prefs.quick.characterId, state.draft.sourceId]);

  const modRefs = state.prefs.quick.modificationReferences ?? [];
  const totalVisualCount = activeVisuals.length + modRefs.length;

  const commitPrompt = async (nextText: string): Promise<boolean> => {
    const wasEmpty = !(state.draft.prompt ?? '').trim();
    const isNowNonEmpty = nextText.trim().length > 0;
    // Respect Checklist 2.7 / AGENTS.md 0.1.29: only auto-check on first non-empty entry if user hasn't explicitly unchecked.
    const shouldAutoCheck = wasEmpty && isNowNonEmpty && !manuallyDisabledRecipe.current && !inputs.generationRecipeId;
    const saved = await onSavePrompt(nextText, shouldAutoCheck);
    if (saved) setDirty(false);
    return saved;
  };

  const commitModifications = async (nextText: string): Promise<boolean> => {
    const saved = await onSaveModifications(nextText);
    if (saved) setModifyDirty(false);
    return saved;
  };

  const handleCopyPrompt = () => {
    if (!localPrompt.trim()) return;
    void navigator.clipboard.writeText(localPrompt).then(
      () => onNotify('已复制配方正文'),
      () => onNotify('复制失败，请手动选中复制'),
    );
  };

  return (
    <section
      aria-label="创作编辑区"
      className="flex-1 min-w-[420px] h-full bg-body flex flex-col overflow-hidden"
    >
      {/* Top Bar: Applied Professional Config Chips (Approach 1) */}
      <div className="px-4 py-2.5 bg-surface border-b border-[var(--color-border)] flex flex-wrap items-center gap-1.5 shrink-0">
        <span className="text-[11px] font-semibold text-secondary mr-1 inline-flex items-center gap-1">
          <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
          专业配置
        </span>

        {adoptedBlocks.length === 0 ? (
          <span className="text-xs text-secondary">当前未启用专业库（可在下方专业配置区随时点选）</span>
        ) : (
          adoptedBlocks.map(block => {
            const label = nameById.get(block.id) ?? block.name ?? block.id;
            return (
              <span
                key={block.id}
                className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-accent-muted text-accent border border-[var(--color-border-emphasized)] text-xs font-medium"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfessional(block.id)}
                  className="hover:underline cursor-pointer"
                >
                  {label}
                </button>
                <button
                  type="button"
                  aria-label={`移除${label}`}
                  onClick={() => void onRemoveParameterBlock(block.id)}
                  className="w-4 h-4 rounded-full hover:bg-black/10 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })
        )}

        <button
          type="button"
          onClick={() => {
            setProfExpanded(prev => !prev);
            if (!profExpanded) {
              window.setTimeout(() => profSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'}), 40);
            }
          }}
          className="ml-auto inline-flex items-center gap-1 h-7 px-3 rounded-full bg-accent-muted hover:opacity-90 text-accent border border-[var(--color-border-emphasized)] text-xs font-semibold transition cursor-pointer"
        >
          {profExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>专业配置 ({adoptedBlocks.length}/{directory.length})</span>
        </button>
      </div>

      {/* Editor Body: Single-Screen Full-Density Layout (no redundant tabs) */}
      <div className="flex-1 min-h-0 overflow-y-auto yz-scroll px-4 py-3 space-y-3.5">
        {/* Main Prompt Composer Card */}
        <div className="rounded-2xl bg-card border border-[var(--color-border)] shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-2 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 bg-muted/50">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-primary">
                {localPrompt.trim() ? '作品配方正文' : '空草稿'}
              </span>
              <span className="text-[11px] text-secondary">
                {savingDraft ? '保存草稿中…' : dirty ? '有未保存修改' : '草稿已保存'}
              </span>
              {!inputs.recipe && <Badge variant="warning" label="当前不参与生成" />}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] text-secondary tabular-nums">{localPrompt.length} 字</span>
              <button
                type="button"
                onClick={handleCopyPrompt}
                disabled={!localPrompt.trim()}
                className="inline-flex items-center gap-1 text-[11px] text-secondary hover:text-accent disabled:opacity-40 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                复制
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('editor-recipe')}
                className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
              >
                <FilePlus2 className="w-3 h-3" />
                导入为配方
              </button>
              <Switch
                label="参与生成"
                value={inputs.recipe}
                onChange={checked => {
                  manuallyDisabledRecipe.current = !checked;
                  void onUpdateInputs(prev => ({...prev, recipe: checked}));
                }}
              />
            </div>
          </div>

              <textarea
                value={localPrompt}
                onChange={event => {
                  setLocalPrompt(event.target.value);
                  setDirty(true);
                }}
                onBlur={() => {
                  if (dirty) void commitPrompt(localPrompt);
                }}
                placeholder="写下你想要的画面、光影、氛围或镜头描述；也可以先勾选白模/拆解参考直接生图，或用左侧导演助手协助润色…"
                rows={9}
                className="w-full p-4 bg-transparent border-0 outline-none resize-y text-sm leading-relaxed text-primary placeholder:text-disabled min-h-[210px]"
              />

              <div className="px-4 py-2 border-t border-[var(--color-border)] bg-muted/35 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenTool('recipes')}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-surface hover:bg-accent-muted text-xs text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    本机方案库
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTool('editor-fixed-prompt')}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-surface hover:bg-accent-muted text-xs text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    固定附加提示词
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTool('editor-reverse')}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-surface hover:bg-accent-muted text-xs text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    反推方案
                  </button>
                </div>
                {dirty && (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="保存正文"
                    onClick={() => void commitPrompt(localPrompt)}
                  />
                )}
              </div>
            </div>

            {/* 2-Column Rich Utility Grid for 2K Screen */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
              {/* Left Card: Preparation Outputs + Generation Params */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-4">
                {/* Active Quick Recipe Summary Pills (click to open native QuickRecipesModal) */}
                {(activeGenerationRecipe || activeReverseRecipe || activeBodyRecipe) && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-[var(--color-border)]">
                    <span className="text-[11px] font-semibold text-secondary mr-0.5">当前已选组合：</span>
                    {activeGenerationRecipe && (
                      <Badge variant="info" label={`生图 · ${activeGenerationRecipe.name}`} />
                    )}
                    {activeReverseRecipe && (
                      <Badge variant="neutral" label={`反推 · ${activeReverseRecipe.name}`} />
                    )}
                    {activeBodyRecipe && (
                      <Badge variant="info" label={`身材 · ${activeBodyRecipe.name}`} />
                    )}
                    <button
                      type="button"
                      onClick={onOpenQuickRecipes}
                      className="ml-auto text-[11px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      调整 →
                    </button>
                  </div>
                )}

                {/* Output Checkboxes */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-accent" />
                      加工输出勾选（确认输出 / 一键生成）
                    </span>
                    <span className="text-[11px] text-secondary">已选 {outputs.length} 项</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {OUTPUT_OPTIONS.map(opt => {
                      const active = outputs.includes(opt.kind);
                      return (
                        <button
                          key={opt.kind}
                          type="button"
                          onClick={() => void onToggleOutput(opt.kind)}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-accent-muted border-[var(--color-border-emphasized)] text-accent'
                              : 'bg-muted/50 border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{opt.label}</div>
                            <div className="text-[10px] opacity-75 truncate">{opt.hint}</div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded-md shrink-0 inline-flex items-center justify-center border ${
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
                </div>

                {/* Generation Parameters */}
                <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">本次生成参数</span>
                    <div className="flex items-center gap-2">
                      {extraPromptAutomatic ? (
                        <Badge
                          variant={extraPromptText ? 'info' : 'neutral'}
                          label={extraPromptText ? `固定提示词自动附加 · ${extraPromptText.length}字` : '固定提示词 · 未填写'}
                        />
                      ) : (
                        <Switch
                          label={
                            extraPromptText
                              ? `附带固定提示词 (${extraPromptText.length}字)`
                              : '附带固定提示词 (未填写)'
                          }
                          value={Boolean(inputs.useExtraPrompt && extraPromptText)}
                          onChange={checked => {
                            if (checked && !extraPromptText) {
                              onOpenTool('editor-fixed-prompt');
                              return;
                            }
                            void onUpdateInputs(prev => ({...prev, useExtraPrompt: checked}));
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenTool('editor-fixed-prompt')}
                        className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                      >
                        {extraPromptText ? '编辑' : '填写'}
                      </button>
                    </div>
                  </div>
                  {extraPromptActive && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-accent-muted/50 border border-[var(--color-border-emphasized)] text-[11px] text-primary line-clamp-2">
                      <span className="font-semibold text-accent mr-1">固定附加：</span>
                      {extraPromptText}
                    </div>
                  )}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary text-[11px]">生成通道</span>
                      <select
                        value={provider}
                        onChange={event => void onChangeQuickPrefs({provider: event.target.value as Provider})}
                        className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                      >
                        {PROVIDERS.map(item => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary text-[11px]">生图模型</span>
                      {provider === 'evolink' ? (
                        <select
                          aria-label="生图模型"
                          value={evolink.model}
                          onChange={event => {
                            const nextModel = event.target.value as EvolinkOptions['model'];
                            const nextMeta = EVOLINK_MODELS.find(m => m.id === nextModel) ?? EVOLINK_MODELS[0];
                            const nextRes = (nextMeta.resolutions as readonly string[]).includes(evolink.resolution)
                              ? evolink.resolution
                              : nextMeta.resolutions[0];
                            void onChangeEvolink({model: nextModel, resolution: nextRes});
                          }}
                          className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                        >
                          {EVOLINK_MODELS.map(item => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          aria-label="生图模型"
                          disabled
                          value="default"
                          className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-secondary opacity-70"
                        >
                          <option value="default">通道默认</option>
                        </select>
                      )}
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary text-[11px]">画面比例</span>
                      <select
                        value={ratio}
                        onChange={event => void onChangeQuickPrefs({ratio: event.target.value as Ratio})}
                        className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                      >
                        {RATIOS.map(item => (
                          <option key={item} value={item}>
                            {item === 'auto' ? '自动匹配' : item}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-secondary text-[11px]">生图分辨率</span>
                      {provider === 'evolink' ? (
                        <select
                          aria-label="生图分辨率"
                          value={evolink.resolution}
                          onChange={event =>
                            void onChangeEvolink({resolution: event.target.value as EvolinkOptions['resolution']})
                          }
                          className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                        >
                          {evolinkModelMeta.resolutions.map(res => (
                            <option key={res} value={res}>
                              {res}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          aria-label="生图分辨率"
                          disabled
                          value="default"
                          className="h-8 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-secondary opacity-70"
                        >
                          <option value="default">通道默认</option>
                        </select>
                      )}
                    </label>
                  </div>
                </div>

                {/* Execution Summary Strip (Inline Preview right on main workbench) */}
                <div className="pt-3 border-t border-[var(--color-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">本次执行摘要</span>
                    <button
                      type="button"
                      onClick={() => onOpenTool('budget')}
                      className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      完整指令与 Token 预算 →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)] text-primary">
                      {PROVIDERS.find(p => p.id === provider)?.label ?? provider}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)] text-primary">
                      画幅 {ratio === 'auto' ? '自动匹配' : ratio}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)] text-primary">
                      {provider === 'evolink' ? `分辨率 ${evolink.resolution}` : `${count} 张`}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)] text-primary">
                      视觉参考 {totalVisualCount} 张
                    </span>
                    {extraPromptActive && (
                      <span className="px-2 py-0.5 rounded-md bg-accent-muted text-accent font-medium">
                        固定附加 +{extraPromptText.length} 字
                      </span>
                    )}
                    {adoptedBlocks.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-accent-muted text-accent font-medium">
                        专业库 {adoptedBlocks.length} 项
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Card: Live Visual Payload + Always-Open Preserve & Modifications */}
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary inline-flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-accent" />
                      本次实际发送视觉参考 ({totalVisualCount} / {MAX_VISUAL_INPUTS} 张)
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      label="保存为默认快捷设置"
                      icon={<Save className="w-3.5 h-3.5" />}
                      onClick={() => void onSaveDefaultQuick()}
                    />
                  </div>

                  {activeVisuals.length > 0 ? (
                    <div className="grid grid-cols-4 gap-2">
                      {activeVisuals.slice(0, 8).map((item, idx) => (
                        <InteractiveAssetTile
                          key={`${item.id}-${idx}`}
                          assetId={item.id}
                          alt={item.role}
                          badge={item.role}
                          selected={selectedAssetId === item.id}
                          onSelect={onSelectAsset}
                          onOpenDetail={onOpenAsset}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="h-20 rounded-xl bg-muted/60 border border-dashed border-[var(--color-border-emphasized)] flex items-center justify-center text-xs text-secondary px-4 text-center">
                      当前未勾选参考图片（纯文字生图模式，或可在左侧勾选人物卡/样片/加工图）
                    </div>
                  )}
                </div>

                {/* Always-Open Explicit Preserve Tags (with inline custom tag editor) */}
                <div className="pt-3 border-t border-[var(--color-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">明确保留</span>
                    <button
                      type="button"
                      onClick={() => setEditingPreserveTags(v => !v)}
                      className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      {editingPreserveTags ? '完成编辑标签' : '编辑标签'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-secondary w-11 shrink-0">人物卡</span>
                      {preserveOptions.identity.map(tag => {
                        const active = preserveFrom.identity.includes(tag);
                        const isBuiltin = DEFAULT_PRESERVE_OPTIONS.identity.includes(tag);
                        return (
                          <span key={`id-${tag}`} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => void onTogglePreserve('identity', tag)}
                              className={`px-2 py-0.5 rounded-full text-[11px] border transition cursor-pointer ${
                                active
                                  ? 'bg-accent-muted text-accent border-[var(--color-border-emphasized)] font-semibold'
                                  : 'bg-muted/60 text-secondary border-[var(--color-border)] hover:text-primary'
                              }`}
                            >
                              {active ? `✓ ${tag}` : tag}
                            </button>
                            {editingPreserveTags && !isBuiltin && (
                              <button
                                type="button"
                                aria-label={`删除标签 ${tag}`}
                                onClick={() =>
                                  void onUpdatePreserveOptions(
                                    'identity',
                                    preserveOptions.identity.filter(item => item !== tag),
                                  )
                                }
                                className="ml-0.5 w-4 h-4 rounded-full text-secondary hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                      {editingPreserveTags && (
                        <form
                          className="inline-flex items-center gap-1"
                          onSubmit={e => {
                            e.preventDefault();
                            const t = newIdentityTag.trim();
                            if (!t) return;
                            setNewIdentityTag('');
                            if (!preserveOptions.identity.includes(t)) {
                              void onUpdatePreserveOptions('identity', [...preserveOptions.identity, t]);
                            }
                          }}
                        >
                          <input
                            value={newIdentityTag}
                            maxLength={20}
                            onChange={e => setNewIdentityTag(e.target.value)}
                            placeholder="+ 新人物标签"
                            className="h-6 w-24 px-2 rounded-full bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-[11px] text-primary"
                          />
                        </form>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-secondary w-11 shrink-0">参考图</span>
                      {preserveOptions.reference.map(tag => {
                        const active = preserveFrom.reference.includes(tag);
                        const isBuiltin = DEFAULT_PRESERVE_OPTIONS.reference.includes(tag);
                        return (
                          <span key={`ref-${tag}`} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => void onTogglePreserve('reference', tag)}
                              className={`px-2 py-0.5 rounded-full text-[11px] border transition cursor-pointer ${
                                active
                                  ? 'bg-accent-muted text-accent border-[var(--color-border-emphasized)] font-semibold'
                                  : 'bg-muted/60 text-secondary border-[var(--color-border)] hover:text-primary'
                              }`}
                            >
                              {active ? `✓ ${tag}` : tag}
                            </button>
                            {editingPreserveTags && !isBuiltin && (
                              <button
                                type="button"
                                aria-label={`删除标签 ${tag}`}
                                onClick={() =>
                                  void onUpdatePreserveOptions(
                                    'reference',
                                    preserveOptions.reference.filter(item => item !== tag),
                                  )
                                }
                                className="ml-0.5 w-4 h-4 rounded-full text-secondary hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                      {editingPreserveTags && (
                        <form
                          className="inline-flex items-center gap-1"
                          onSubmit={e => {
                            e.preventDefault();
                            const t = newReferenceTag.trim();
                            if (!t) return;
                            setNewReferenceTag('');
                            if (!preserveOptions.reference.includes(t)) {
                              void onUpdatePreserveOptions('reference', [...preserveOptions.reference, t]);
                            }
                          }}
                        >
                          <input
                            value={newReferenceTag}
                            maxLength={20}
                            onChange={e => setNewReferenceTag(e.target.value)}
                            placeholder="+ 新参考标签"
                            className="h-6 w-24 px-2 rounded-full bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-[11px] text-primary"
                          />
                        </form>
                      )}
                    </div>
                  </div>
                </div>

                {/* Always-Open Modification Requirements + Inline Modification References */}
                <div className="pt-3 border-t border-[var(--color-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">希望修改</span>
                    <button
                      type="button"
                      onClick={onOpenModificationPicker}
                      className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      + 添加修改参考图 ({modRefs.length})
                    </button>
                  </div>
                  <textarea
                    value={localModify}
                    onChange={e => {
                      setLocalModify(e.target.value);
                      setModifyDirty(true);
                    }}
                    onBlur={() => {
                      if (modifyDirty) void commitModifications(localModify);
                    }}
                    rows={3}
                    placeholder="例如：戴黑框眼镜、头发改为粉红色；其余按上方保留。"
                    className="w-full p-2.5 rounded-xl bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs leading-relaxed text-primary placeholder:text-disabled resize-y"
                  />
                  {modRefs.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {modRefs.map((ref, idx) => (
                        <div
                          key={`${ref.assetId}-${idx}`}
                          className="p-2 rounded-xl bg-muted border border-[var(--color-border)] flex items-center gap-2.5"
                        >
                          <div className="w-11 h-11 shrink-0">
                            <InteractiveAssetTile
                              assetId={ref.assetId}
                              alt={ref.instruction || `修改参考 ${idx + 1}`}
                              selected={selectedAssetId === ref.assetId}
                              onSelect={onSelectAsset}
                              onOpenDetail={onOpenAsset}
                            />
                          </div>
                          <input
                            defaultValue={ref.instruction ?? ''}
                            placeholder={`修改参考 ${idx + 1} 的用途说明（如：替换为这款眼镜）`}
                            onBlur={e => {
                              const next = e.target.value.trim();
                              if (next === (ref.instruction ?? '')) return;
                              void onUpdateModificationRefs(
                                modRefs.map((item, i) => (i === idx ? {...item, instruction: next} : item)),
                              );
                            }}
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
                          />
                          <button
                            type="button"
                            aria-label={`移除修改参考 ${idx + 1}`}
                            onClick={() =>
                              void onUpdateModificationRefs(modRefs.filter((_, i) => i !== idx))
                            }
                            className="w-7 h-7 rounded-lg text-secondary hover:text-rose-600 hover:bg-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Inline Professional Configs Grid (fills bottom of middle column, zero far-right drawer!) */}
            <div
              ref={profSectionRef}
              className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setProfExpanded(prev => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-accent cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                  专业参数配置库 ({adoptedBlocks.length}/{directory.length})
                  {profExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-secondary" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-secondary" />
                  )}
                </button>
                {profExpanded && (
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      value={profQuery}
                      onChange={e => setProfQuery(e.target.value)}
                      placeholder="搜索光影、色彩、构图、妆造…"
                      className="w-full h-7 pl-7 pr-2.5 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-[11px] text-primary placeholder:text-disabled"
                    />
                  </div>
                )}
              </div>

              {profExpanded && (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2">
                  {filteredDirectory.map(item => {
                    const adopted = adoptedIdSet.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                          adopted
                            ? 'bg-accent-muted/75 border-[var(--color-accent)] shadow-xs'
                            : 'bg-muted/40 border-[var(--color-border)] hover:border-[var(--color-border-emphasized)] hover:bg-surface'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfessional(item.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className={`text-xs font-semibold truncate ${adopted ? 'text-accent' : 'text-primary'}`}>
                            {item.name}
                          </div>
                          <div className="text-[10px] text-secondary truncate mt-0.5">
                            {item.category}
                          </div>
                        </button>
                        {adopted ? (
                          <button
                            type="button"
                            aria-label={`移除${item.name}`}
                            title="取消采用"
                            onClick={() => void onRemoveParameterBlock(item.id)}
                            className="w-6 h-6 rounded-lg bg-surface/90 hover:bg-rose-50 hover:text-rose-600 border border-[var(--color-border)] text-secondary inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenProfessional(item.id)}
                            className="h-6 px-2 rounded-lg bg-surface hover:bg-accent-muted text-[11px] font-medium text-primary hover:text-accent border border-[var(--color-border)] shrink-0 cursor-pointer"
                          >
                            配置
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
      </div>

      {/* Bottom Action Dock: Restored 4-button cluster */}
      <div className="px-4 py-2.5 bg-surface border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs text-secondary">
          <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)]">
            视觉输入 {totalVisualCount} 张
          </span>
          <span className="px-2 py-0.5 rounded-md bg-muted border border-[var(--color-border)]">
            {localPrompt.trim() ? (inputs.recipe ? '正文参与' : '正文未勾选') : '正文为空'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            label="快速配置"
            icon={<Wand2 className="w-3.5 h-3.5" />}
            onClick={onOpenQuickRecipes}
          />
          <Button
            variant="secondary"
            size="md"
            label="确认输出"
            icon={<Sparkles className="w-3.5 h-3.5" />}
            isDisabled={generating}
            onClick={() => void onGenerate('prepare')}
          />
          <Button
            variant="secondary"
            size="md"
            label="一键生成"
            icon={<Zap className="w-3.5 h-3.5" />}
            isDisabled={generating}
            onClick={() => void onGenerate('pipeline')}
          />
          <Button
            variant="primary"
            size="md"
            label={generating ? '提交中…' : '立即生成'}
            icon={<Play className="w-3.5 h-3.5" />}
            isLoading={generating}
            onClick={() => {
              void (async () => {
                if (dirty) {
                  const ok = await commitPrompt(localPrompt);
                  if (!ok) return;
                }
                if (modifyDirty) {
                  const ok = await commitModifications(localModify);
                  if (!ok) return;
                }
                await onGenerate('generate');
              })();
            }}
          />
        </div>
      </div>
    </section>
  );
}
