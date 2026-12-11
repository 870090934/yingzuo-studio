import {useState,type DragEvent} from 'react';
import {Badge,Button,Switch} from '@astryxdesign/core';
import {
  ImagePlus,
  Layers,
  Link2,
  Palette,
  Plus,
  ScanSearch,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import type {AppState,GenerationInputs} from '../../../shared/types';
import {identitySnapshot} from '../../../shared/domain';
import {normalizeGenerationInputs,selectedOtherReferences} from '../../../shared/preparation';
import {selectedWorkbenchCardIds} from '../../../shared/workbench-reference';
import {AssetThumb} from './AssetThumb';
import {InteractiveAssetTile} from './InteractiveAssetTile';

type MaterialFilter = 'all' | 'identity' | 'source' | 'prep' | 'other';

export interface MaterialsColumnProps {
  state: AppState;
  width: number;
  selectedAssetId?: string;
  onSelectAsset: (assetId: string) => void;
  onOpenAsset: (assetId: string) => void;
  onOpenRelations: (assetId: string) => void;
  onUpdateInputs: (updater: (inputs: GenerationInputs) => GenerationInputs) => Promise<void>;
  onApplyCards: (ids: string[]) => Promise<void>;
  onOpenTool: (tool: string, extra?: Record<string, string>) => void;
  onDropSourceFiles: (files: File[]) => Promise<void>;
  onRemoveSource?: (assetId: string) => Promise<void>;
}

const FILTERS: {id: MaterialFilter; label: string}[] = [
  {id: 'all', label: '全部'},
  {id: 'identity', label: '人物卡'},
  {id: 'source', label: '样片'},
  {id: 'prep', label: '加工'},
  {id: 'other', label: '其他'},
];

export function MaterialsColumn({
  state,
  width,
  selectedAssetId,
  onSelectAsset,
  onOpenAsset,
  onOpenRelations,
  onUpdateInputs,
  onApplyCards,
  onOpenTool,
  onDropSourceFiles,
  onRemoveSource,
}: MaterialsColumnProps) {
  const [filter, setFilter] = useState<MaterialFilter>('all');
  const [dragOver, setDragOver] = useState(false);

  const mode = state.prefs.quick.mode;
  const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
  const cards = state.cards.filter(card => !card.deletedAt);
  const selectedCardIds = selectedWorkbenchCardIds(state);
  const selectedCards = selectedCardIds
    .map(id => cards.find(card => card.id === id))
    .filter((card): card is NonNullable<typeof card> => Boolean(card));
  const unselectedCards = cards.filter(card => !selectedCardIds.includes(card.id));
  const getCardRefIds = (card: AppState['cards'][number]): string[] => {
    try {
      return identitySnapshot(card).referenceIds;
    } catch {
      return card.referenceAssetIds ?? (card.mainSourceId ? [card.mainSourceId] : []);
    }
  };
  const totalSelectedCardRefCount = selectedCards.reduce((sum, card) => sum + getCardRefIds(card).length, 0);

  const sourceIds = [
    ...(state.draft.sourceId ? [state.draft.sourceId] : []),
    ...(inputs.extraSourceIds ?? []),
  ];

  const prepSlots: {
    key: 'white' | 'sketch' | 'decompose' | 'depth';
    label: string;
    tool: string;
    enabled: boolean;
    assetId?: string;
    toggle: (checked: boolean) => void;
  }[] = [
    {
      key: 'white',
      label: '白模',
      tool: 'reference-white',
      enabled: inputs.white,
      assetId: inputs.whiteId,
      toggle: checked => void onUpdateInputs(prev => ({...prev, white: checked})),
    },
    {
      key: 'sketch',
      label: '线稿',
      tool: 'reference-sketch',
      enabled: !!inputs.sketch,
      assetId: inputs.sketchId,
      toggle: checked => void onUpdateInputs(prev => ({...prev, sketch: checked})),
    },
    {
      key: 'decompose',
      label: '拆解板',
      tool: 'reference-decompose',
      enabled: inputs.decompose,
      assetId: inputs.decomposeId,
      toggle: checked => void onUpdateInputs(prev => ({...prev, decompose: checked})),
    },
    {
      key: 'depth',
      label: '深度图',
      tool: 'reference-depth',
      enabled: !!inputs.depth,
      assetId: inputs.depthId,
      toggle: checked => void onUpdateInputs(prev => ({...prev, depth: checked})),
    },
  ];

  const otherGroups = inputs.otherReferences ?? [];
  const enabledOtherCount = selectedOtherReferences(inputs).reduce((sum, g) => sum + g.assetIds.length, 0);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const files = [...event.dataTransfer.files].filter(file => file.type.startsWith('image/'));
    if (files.length > 0) {
      void onDropSourceFiles(files);
    }
  };

  return (
    <section
      aria-label="素材区"
      style={{width}}
      onDragOver={event => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`shrink-0 h-full bg-surface flex flex-col min-w-0 relative ${
        dragOver ? 'ring-2 ring-inset ring-[var(--color-accent)]' : ''
      }`}
    >
      {/* Header + Filter Pills */}
      <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--color-border)] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-primary">素材区</h2>
          <span className="text-[11px] text-secondary">
            已启用{' '}
            {(inputs.identity ? totalSelectedCardRefCount : 0) +
              (inputs.source ? sourceIds.length : 0) +
              prepSlots.filter(s => s.enabled && s.assetId).length +
              enabledOtherCount}{' '}
            张
          </span>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {FILTERS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                filter === item.id
                  ? 'bg-accent-muted text-accent font-semibold'
                  : 'text-secondary hover:bg-muted hover:text-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-3 space-y-3">
        {/* 1. 人物卡（支持多人物） */}
        {(filter === 'all' || filter === 'identity') && (
          <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Users className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-xs font-semibold text-primary">人物卡</span>
                <Badge
                  variant={inputs.identity && selectedCards.length > 0 ? 'info' : 'neutral'}
                  label={selectedCards.length > 0 ? `已选 ${selectedCards.length}` : String(cards.length)}
                />
              </div>
              <Switch
                label="人物参与生成"
                isLabelHidden
                value={inputs.identity}
                onChange={checked => void onUpdateInputs(prev => ({...prev, identity: checked}))}
              />
            </div>

            {cards.length > 0 ? (
              <div className="space-y-2">
                {selectedCards.length > 0 && (
                  <div className={`space-y-1.5 ${!inputs.identity ? 'opacity-55' : ''}`}>
                    {selectedCards.map((card, index) => {
                      const refIds = getCardRefIds(card);
                      return (
                        <div
                          key={card.id}
                          className="flex items-center gap-2 p-2 rounded-lg bg-muted border border-[var(--color-border)]"
                        >
                          <AssetThumb
                            assetId={refIds[0] ?? card.mainSourceId}
                            alt={card.name}
                            className="w-10 h-10 rounded-lg shrink-0"
                            placeholder="人物"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.2 rounded bg-accent-muted text-accent text-[10px] font-semibold shrink-0">
                                {index === 0 ? '主' : `人物 ${index + 1}`}
                              </span>
                              <span className="text-xs font-semibold text-primary truncate">{card.name}</span>
                            </div>
                            <div className="text-[11px] text-secondary mt-0.5">
                              已选 {refIds.length} 张粉框参考
                            </div>
                          </div>
                          <button
                            type="button"
                            title="管理这张人物卡"
                            onClick={() => onOpenTool('characters', {id: card.id})}
                            className="text-[11px] text-accent hover:underline shrink-0 cursor-pointer"
                          >
                            管理
                          </button>
                          <button
                            type="button"
                            aria-label={`移除人物 ${card.name}`}
                            title="移出本次生成"
                            onClick={() =>
                              void onApplyCards(selectedCardIds.filter(existingId => existingId !== card.id))
                            }
                            className="w-6 h-6 rounded-md text-secondary hover:text-primary hover:bg-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="添加人物卡"
                    value=""
                    onChange={event => {
                      const nextId = event.target.value;
                      if (!nextId) return;
                      void onApplyCards([...selectedCardIds, nextId]);
                    }}
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">
                      {selectedCards.length === 0
                        ? '+ 选择人物卡（可多选）'
                        : unselectedCards.length > 0
                          ? '+ 添加同框人物卡…'
                          : '已添加全部人物卡'}
                    </option>
                    {unselectedCards.map(card => (
                      <option key={card.id} value={card.id}>
                        {card.name}
                      </option>
                    ))}
                  </select>
                  {selectedCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void onApplyCards([])}
                      title="清空所有人物卡"
                      className="h-8 px-2 rounded-lg bg-muted hover:bg-accent-muted text-[11px] text-secondary hover:text-accent border border-[var(--color-border)] shrink-0 cursor-pointer"
                    >
                      清空
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted text-xs text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  尚未创建人物卡
                </span>
                <Button variant="secondary" size="sm" label="去创建" onClick={() => onOpenTool('characters')} />
              </div>
            )}
          </div>
        )}

        {/* 2. 样片参考 */}
        {(filter === 'all' || filter === 'source') && (
          <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5 text-accent" />
                <span className="text-xs font-semibold text-primary">样片参考</span>
                <Badge variant={inputs.source && sourceIds.length > 0 ? 'info' : 'neutral'} label={String(sourceIds.length)} />
              </div>
              <div className="flex items-center gap-1.5">
                {sourceIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId =
                        selectedAssetId && sourceIds.includes(selectedAssetId) ? selectedAssetId : sourceIds[0];
                      onOpenRelations(targetId);
                    }}
                    title="查看样片的关联素材"
                    className="h-6 px-1.5 rounded-md text-[11px] text-secondary hover:text-accent hover:bg-muted inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Link2 className="w-3 h-3" />
                    关联素材
                  </button>
                )}
                <Switch
                  label="样片参与生成"
                  isLabelHidden
                  value={inputs.source}
                  onChange={checked => void onUpdateInputs(prev => ({...prev, source: checked}))}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {sourceIds.map((id, idx) => (
                <div key={id} className="relative group">
                  <InteractiveAssetTile
                    assetId={id}
                    alt={idx === 0 ? '主样片' : `样片 ${idx + 1}`}
                    badge={idx === 0 ? '主样片' : `样片 ${idx + 1}`}
                    selected={selectedAssetId === id}
                    dimmed={!inputs.source}
                    onSelect={onSelectAsset}
                    onOpenDetail={onOpenAsset}
                  />
                  {onRemoveSource && (
                    <button
                      type="button"
                      aria-label={`移除${idx === 0 ? '主样片' : `样片 ${idx + 1}`}`}
                      title="移除该样片"
                      onClick={e => {
                        e.stopPropagation();
                        void onRemoveSource(id);
                      }}
                      className="absolute top-1 right-1 z-10 w-5 h-5 rounded-full bg-black/65 hover:bg-red-500 text-white inline-flex items-center justify-center shadow-sm transition cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => onOpenTool('reference-source')}
                className="aspect-[3/4] rounded-lg border border-dashed border-[var(--color-border-emphasized)] bg-muted/60 hover:bg-accent-muted/60 text-secondary hover:text-accent flex flex-col items-center justify-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="text-[11px]">添加/替换</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. 加工参考 */}
        {(filter === 'all' || filter === 'prep') && (
          <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-accent" />
                <span className="text-xs font-semibold text-primary">加工参考</span>
                <Badge
                  variant={prepSlots.some(s => s.enabled && s.assetId) ? 'info' : 'neutral'}
                  label={String(prepSlots.filter(s => s.assetId).length)}
                />
              </div>
              <span className="text-[11px] text-secondary">单击选 / 再点详情 / 双击放大</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {prepSlots.map(slot => (
                <div
                  key={slot.key}
                  className={`rounded-lg border p-1.5 space-y-1.5 transition ${
                    slot.enabled && slot.assetId
                      ? 'bg-accent-muted/40 border-[var(--color-border-emphasized)]'
                      : 'bg-muted/50 border-[var(--color-border)]'
                  }`}
                >
                  {slot.assetId ? (
                    <InteractiveAssetTile
                      assetId={slot.assetId}
                      alt={slot.label}
                      aspectClass="aspect-[4/3]"
                      selected={selectedAssetId === slot.assetId}
                      dimmed={!slot.enabled}
                      onSelect={onSelectAsset}
                      onOpenDetail={onOpenAsset}
                      overlay={
                        <button
                          type="button"
                          onClick={event => {
                            event.stopPropagation();
                            onOpenTool(slot.tool);
                          }}
                          className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] transition cursor-pointer"
                        >
                          替换
                        </button>
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTool(slot.tool)}
                      className="w-full aspect-[4/3] rounded-md border border-dashed border-[var(--color-border-emphasized)] bg-surface hover:bg-accent-muted/50 flex items-center justify-center cursor-pointer transition"
                    >
                      <span className="text-[11px] text-secondary flex items-center gap-1">
                        <Plus className="w-3 h-3" />
                        {slot.label}
                      </span>
                    </button>
                  )}
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[11px] font-medium text-primary truncate">{slot.label}</span>
                    <input
                      type="checkbox"
                      aria-label={`启用${slot.label}`}
                      checked={slot.enabled}
                      onChange={event => slot.toggle(event.target.checked)}
                      className="accent-[var(--color-accent)] cursor-pointer"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. 其他参考分组（带缩略图预览与快速移出/添加） */}
        {(filter === 'all' || filter === 'other') && (
          <div className="p-3 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-primary">其他参考分组</span>
              <button
                type="button"
                onClick={() => onOpenTool('reference-other')}
                className="text-[11px] font-medium text-accent hover:underline cursor-pointer inline-flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                管理/新建
              </button>
            </div>
            {otherGroups.length > 0 ? (
              <div className="space-y-2">
                {otherGroups.map(group => {
                  const hasImages = group.assetIds.length > 0;
                  return (
                    <div
                      key={group.name}
                      className={`p-2.5 rounded-xl border transition space-y-2 ${
                        group.enabled && hasImages
                          ? 'bg-accent-muted/35 border-[var(--color-border-emphasized)]'
                          : 'bg-muted/60 border-[var(--color-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenTool('reference-other', {group: group.name})}
                          className="text-xs text-primary font-semibold truncate hover:text-accent cursor-pointer"
                        >
                          {group.name} ({group.assetIds.length})
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          {!hasImages && (
                            <button
                              type="button"
                              onClick={() => onOpenTool('reference-other', {group: group.name})}
                              className="text-[11px] text-accent hover:underline cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Plus className="w-3 h-3" />
                              添加
                            </button>
                          )}
                          <Switch
                            label={`启用${group.name}`}
                            isLabelHidden
                            value={group.enabled}
                            onChange={checked =>
                              void onUpdateInputs(prev => ({
                                ...prev,
                                otherReferences: (prev.otherReferences ?? []).map(item =>
                                  item.name === group.name ? {...item, enabled: checked} : item,
                                ),
                              }))
                            }
                          />
                        </div>
                      </div>

                      {hasImages && (
                        <div className="grid grid-cols-3 gap-1.5">
                          {group.assetIds.map((assetId, idx) => (
                            <InteractiveAssetTile
                              key={`${group.name}-${assetId}-${idx}`}
                              assetId={assetId}
                              alt={`${group.name} ${idx + 1}`}
                              selected={selectedAssetId === assetId}
                              dimmed={!group.enabled}
                              onSelect={onSelectAsset}
                              onOpenDetail={onOpenAsset}
                              overlay={
                                <button
                                  type="button"
                                  title="从本分组移出"
                                  aria-label={`从${group.name}移出`}
                                  onClick={event => {
                                    event.stopPropagation();
                                    void onUpdateInputs(prev => ({
                                      ...prev,
                                      otherReferences: (prev.otherReferences ?? []).map(item =>
                                        item.name === group.name
                                          ? {...item, assetIds: item.assetIds.filter(id => id !== assetId)}
                                          : item,
                                      ),
                                    }));
                                  }}
                                  className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white inline-flex items-center justify-center transition cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              }
                            />
                          ))}
                          <button
                            type="button"
                            onClick={() => onOpenTool('reference-other', {group: group.name})}
                            className="aspect-[3/4] rounded-lg border border-dashed border-[var(--color-border-emphasized)] bg-surface/80 hover:bg-accent-muted/60 text-secondary hover:text-accent flex flex-col items-center justify-center gap-0.5 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span className="text-[10px]">添加</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[11px] text-secondary">暂无服装、妆造等扩展参考分组</div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Professional Analysis Tools */}
      <div className="p-2.5 border-t border-[var(--color-border)] bg-surface shrink-0">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTool('category-reverse')}
            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-muted hover:bg-accent-muted text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">分类反推</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTool('color-studio')}
            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-muted hover:bg-accent-muted text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">色彩工作室</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTool('structure')}
            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-muted hover:bg-accent-muted text-primary hover:text-accent border border-[var(--color-border)] transition cursor-pointer"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">画面结构</span>
          </button>
        </div>
      </div>
    </section>
  );
}
