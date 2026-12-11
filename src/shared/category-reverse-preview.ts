/** The installed workbench can inspect these choices without creating a job or changing a draft. */
export type CategoryOutputMode = 'text' | 'image' | 'both';

export const CATEGORY_GROUPS = [
  {label: '结构参考', items: [{id: 'white', name: '白模'}, {id: 'sketch', name: '线稿'}, {id: 'depth', name: '深度图'}]},
  {label: '人物造型', items: [{id: 'wardrobe', name: '服装'}, {id: 'hair', name: '发型'}, {id: 'makeup', name: '妆容'}]},
  {label: '人物演绎', items: [{id: 'pose', name: '姿态'}]},
  {label: '画面元素', items: [{id: 'scene', name: '场景'}, {id: 'prop', name: '道具'}, {id: 'lighting', name: '光影'}, {id: 'composition', name: '构图'}]},
] as const;

const categories = new Set<string>(CATEGORY_GROUPS.flatMap(group => group.items.map(item => item.id)));

export interface CategoryPreviewInput {
  source?: {id: string; revision?: string; name?: string};
  categories: readonly string[];
  globalMode: CategoryOutputMode;
  overrides: Readonly<Record<string, CategoryOutputMode>>;
  includeOverallPrompt: boolean;
  includeElementBreakdown?:boolean;
  recipe?: {id: string; version: number; name: string};
}

interface PreviewRow {
  id: string;
  mode: CategoryOutputMode;
  explicit: boolean;
  available: false;
  reason: string;
  plannedCalls: null;
}

function capabilityReason(id: string, mode: CategoryOutputMode): string {
  if (mode === 'text') return '分类文字提取尚无已验证的专用通道和报价。';
  if (mode === 'both') return '尚无已验证的图文联合调用或经确认的两次独立调用及报价。';
  if (id === 'white' || id === 'sketch') return '原加工入口可用；分类面板尚不能将完成图暂存至确认后入库。';
  return '此分类尚无已验证的专用出图通道和报价。';
}

export function categoryReversePreview(input: CategoryPreviewInput) {
  const rows: PreviewRow[] = [];
  const issues: string[] = [];
  if (!input.source?.id.trim()) issues.push('请明确选择一张来源图片。');
  if (!input.categories.length && !input.includeOverallPrompt && !input.includeElementBreakdown) issues.push('请勾选需要输出的分类或分析项目。');
  const selected = new Set<string>();
  for (const id of input.categories) {
    if (!categories.has(id) || selected.has(id)) {
      issues.push(categories.has(id) ? '分类重复，请重新选择。' : '选择含有未注册的分类。');
      continue;
    }
    selected.add(id);
    const explicit = id !== 'depth' && Object.hasOwn(input.overrides, id);
    const mode = id === 'depth' ? 'image' : explicit ? input.overrides[id] : input.globalMode;
    rows.push({id, mode, explicit, available: false, reason: capabilityReason(id, mode), plannedCalls: null});
  }
  if (input.includeElementBreakdown) rows.push({id:'decompose',mode:'image',explicit:true,available:false,reason:'使用配方库中的拆解提示词。',plannedCalls:null});
  if (input.includeOverallPrompt) {
    if (!input.recipe?.id.trim() || !Number.isSafeInteger(input.recipe.version) || input.recipe.version < 1) {
      issues.push('请选取已保存的整体反推配方及其版本。');
    }
    rows.push({id: 'overall', mode: 'text', explicit: false, available: false,
      reason: '原整体反推可在工作台使用；独立待确认结果与精确撤销尚未接通。', plannedCalls: null});
  }
  return {rows, issues, canDispatch: false as const, totalCost: null};
}

const traceLabels = {
  originalInstruction: '原始反推指令',
  submittedPrompt: '实际发送的模型提示词',
  returnedDescription: '模型返回的分类描述',
} as const;
type Segment = keyof typeof traceLabels;
type TracePurpose = 'view' | 'copy' | 'save-with-asset';
type TraceStatus = 'available' | 'legacy-missing' | 'not-returned' | 'unverifiable' | 'restricted';

interface TracePart {
  attemptId: string;
  status: TraceStatus;
  /** Only the host's purpose-specific disclosure is accepted here. Never pass a transport envelope. */
  disclosed?: Partial<Record<TracePurpose, string>>;
}

export interface CategoryTraceProjection {
  outputId: string;
  outputRevision: number;
  attemptId: string;
  parts: Partial<Record<Segment, TracePart>>;
}

export function projectCategoryTrace(record: CategoryTraceProjection | null, outputId: string, revision: number, purpose: TracePurpose) {
  return (Object.keys(traceLabels) as Segment[]).map(key => {
    const base = {key, label: traceLabels[key]};
    if (!record) return {...base, status: 'legacy-missing' as const, text: undefined};
    if (record.outputId !== outputId || record.outputRevision !== revision) {
      return {...base, status: 'restricted' as const, text: undefined};
    }
    const part = record.parts?.[key];
    if (!part) return {...base, status: 'legacy-missing' as const, text: undefined};
    if (!record.attemptId || part.attemptId !== record.attemptId) {
      return {...base, status: 'unverifiable' as const, text: undefined};
    }
    if (part.status !== 'available') return {...base, status: part.status, text: undefined};
    const text = part.disclosed?.[purpose];
    return text?.trim() ? {...base, status: 'available' as const, text} : {...base, status: 'restricted' as const, text: undefined};
  });
}
