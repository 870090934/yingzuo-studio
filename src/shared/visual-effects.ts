import {blank, fromPreset, original, preview, readLibrary, validateChoice, type Choice} from './configurator';
import type {ParameterBlock} from './parameter-blocks';
import {sceneAnchors,type SceneAdoption} from './scene-styling';
import catalog from './parameter-libraries/visual-effects.json';

export const VISUAL_EFFECTS_ID = 'visual_effects';
export const visualEffectsLibrary = readLibrary(catalog);

const namedRegions = new Set(['window', 'object', 'detail']);
const effectRegions: Record<string, readonly string[]> = {
  prop_edge: ['object'], floating_object: ['object'], reflection_mismatch: ['object'],
  window_refraction: ['window'], window_mist: ['window', 'background'],
  ground_mist: ['floor'], back_halo: ['side', 'background'],
  background_echo: ['background', 'window'], bounded_overlay: ['background', 'window'],
  parallax_break: ['background', 'window'],
};
const regionDepths: Record<string, readonly string[]> = {
  background: ['back'], window: ['back', 'outline'], floor: ['near', 'mid', 'back'],
  foreground: ['near'], object: ['outline', 'mid', 'back'], detail: ['outline', 'mid'],
};

const strengths = {
  medium: ['微弱衰减，透得过原结构', '局部衰减可辨，背后结构仍连续', '只在指定介质核心显著衰减，边缘和主体仍可辨'],
  particles: ['少量离散点，留出明显空隙', '数量适中，近远尺寸和密度有差异', '只在指定区域局部加密，各元素仍有间隙'],
  floating: ['轮廓轻微可见，占幅克制', '材质边界和离地关系清楚', '局部轮廓鲜明，仍保留与周围物体的间距'],
  light_shape: ['亮度克制，线芯或环边可辨', '只增强发光元素自身亮度，保留路径细节', '线芯明亮但可读，光色留在元素与边缘'],
  optical: ['次像或折移很轻，原线条占主导', '有界次像或折移可辨，原结构仍可追踪', '仅在目标核心增强次像或偏移，主线与界外几何仍可辨'],
} as const;
const familyByEffect = {
  "window_mist": "medium",
  "ground_mist": "medium",
  "smoke_wisp": "medium",
  "water_veil": "medium",
  "dust": "particles",
  "fine_rain": "particles",
  "loose_snow": "particles",
  "stardust": "particles",
  "gold_dust": "particles",
  "star_sparks": "particles",
  "pollen": "particles",
  "petals": "floating",
  "droplets": "floating",
  "glass_shards": "floating",
  "floating_object": "floating",
  "ceramic_shards": "floating",
  "back_halo": "light_shape",
  "prop_edge": "light_shape",
  "orbit_line": "light_shape",
  "energy_ribbon": "light_shape",
  "background_echo": "optical",
  "bounded_overlay": "optical",
  "window_refraction": "optical",
  "parallax_break": "optical",
  "reflection_mismatch": "optical"
} as const;

function selected(choice: Choice, field: string) {
  const value = choice.selections[field]?.[0];
  return value === original ? undefined : value;
}

export function visualEffectUsesTarget(choice: Choice) {
  return namedRegions.has(selected(choice, 'region') ?? '');
}

export function visualEffectFieldVisible(choice: Choice, field: string) {
  if (field === 'effect') return true;
  if (!selected(choice, 'effect')) return false;
  return field !== 'target' || visualEffectUsesTarget(choice);
}

export function visualEffectTargetChanged(previous: Choice, next: Choice) {
  return selected(previous, 'region') !== selected(next, 'region') ||
    selected(previous, 'effect') !== selected(next, 'effect');
}

export function clearChangedVisualEffectTarget(previous: Choice, next: Choice, locks: readonly string[] = []) {
  if (locks.includes('target') || !visualEffectTargetChanged(previous, next)) return;
  delete next.selections.target;
  delete next.custom_values.target;
}

export interface EffectSceneSelection {
  field: 'opening' | 'reflection';
  anchorId: string;
  localScope?: string;
  compact: boolean;
}

export interface EffectSceneBinding extends EffectSceneSelection {
  schemaVersion: 1;
  scope: 'adopted_scene';
  instanceId: string;
  label: string;
}

const eligibleSceneAnchors = {opening: ['W01', 'W02'], reflection: ['M01', 'M04']};

export function readEffectSceneSelection(value: unknown): EffectSceneSelection {
  const item = value as Partial<EffectSceneSelection> | null;
  if (!item || (item.field !== 'opening' && item.field !== 'reflection') ||
      typeof item.anchorId !== 'string' || !eligibleSceneAnchors[item.field].includes(item.anchorId) ||
      typeof item.compact !== 'boolean' ||
      (item.localScope !== undefined && (typeof item.localScope !== 'string' || item.localScope.length > 240))) {
    throw Error('视觉特效场景选择无效');
  }
  const localScope = item.localScope?.trim();
  return {field: item.field, anchorId: item.anchorId, compact: item.compact, ...(localScope ? {localScope} : {})};
}

export function readEffectSceneBinding(value: unknown): EffectSceneBinding {
  const selection = readEffectSceneSelection(value);
  const item = value as Partial<EffectSceneBinding>;
  if (item.schemaVersion !== 1 || item.scope !== 'adopted_scene' ||
      typeof item.instanceId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.instanceId) ||
      typeof item.label !== 'string' || !item.label.trim() || item.label.length > 160) {
    throw Error('视觉特效场景绑定无效');
  }
  return {...selection, schemaVersion: 1, scope: 'adopted_scene', instanceId: item.instanceId, label: item.label};
}

export function effectSceneField(choice: Choice): EffectSceneSelection['field'] | undefined {
  const effect = selected(choice, 'effect');
  const region = selected(choice, 'region');
  if (effect === 'window_mist' && region === 'window') return 'opening';
  if (effect === 'reflection_mismatch' && region === 'object') return 'reflection';
}

export function effectSceneCandidates(choice: Choice, scene?: SceneAdoption) {
  const field = effectSceneField(choice);
  if (!field) return [];
  return sceneAnchors(scene?.choice).filter(anchor => anchor.field === field && eligibleSceneAnchors[field].includes(anchor.id));
}

export function effectSceneTargetText(anchor: {name: string; position: string}, localScope?: string) {
  return [anchor.name, anchor.position, localScope?.trim()].filter(Boolean).join('，');
}

export function effectSceneIssue(block?: ParameterBlock, scene?: SceneAdoption) {
  const binding = block?.effectSceneBinding;
  if (!binding) return;
  if (scene?.hostInstances?.some(host => host.instanceId === binding.instanceId &&
      host.field === binding.field && host.anchorId === binding.anchorId) && block.lookChoice &&
      effectSceneCandidates(block.lookChoice, scene).some(anchor => anchor.id === binding.anchorId)) return;
  return '视觉特效绑定的「' + binding.label + '」已不适用于当前场景。请重新选择物件、切回文字或移除此特效';
}

export function adoptEffectScene(block: ParameterBlock, scene: SceneAdoption, selection: EffectSceneSelection): ParameterBlock {
  const choice = block.lookChoice;
  const anchor = choice && effectSceneCandidates(choice, scene).find(item => item.id === selection.anchorId && item.field === selection.field);
  const host = scene.hostInstances?.find(item => item.field === selection.field && item.anchorId === selection.anchorId);
  if (!choice || !anchor || !host) throw Error('场景物件已变化，请重新打开视觉特效后选择');
  const binding: EffectSceneBinding = {...selection, schemaVersion: 1, scope: 'adopted_scene', instanceId: host.instanceId, label: anchor.name};
  return compileBoundEffect(choice, binding, anchor);
}

function compileBoundEffect(choice: Choice, binding: EffectSceneBinding, anchor: {name: string; position: string}) {
  const effective = fromPreset(choice);
  delete effective.selections.target;
  delete effective.custom_values.target;
  // Display wording is derived from the resolved scene, never persisted as a second target.
  return {...makeVisualEffectBlock(effective, binding.compact, effectSceneTargetText(anchor, binding.localScope)),
    effectSceneBinding: binding};
}

export function effectTextForScene(block: ParameterBlock, scene?: SceneAdoption): string {
  const binding = block.effectSceneBinding;
  if (!binding) return block.text;
  const issue = effectSceneIssue(block, scene);
  if (issue) throw Error(issue);
  const anchor = effectSceneCandidates(block.lookChoice!, scene).find(item => item.id === binding.anchorId)!;
  return compileBoundEffect(block.lookChoice!, binding, anchor).text;
}

function effectiveVisualEffectChoice(choice: Choice): Choice {
  return {
    selections: Object.fromEntries(Object.entries(choice.selections)
      .filter(([key]) => visualEffectFieldVisible(choice, key))
      .map(([key, ids]) => [key, [...ids]])),
    custom_values: Object.fromEntries(Object.entries(choice.custom_values)
      .filter(([key, value]) => visualEffectFieldVisible(choice, key) && value.trim())
      .map(([key, value]) => [key, value.trim()])),
  };
}

export function previewVisualEffects(choice: Choice, compact = false, sceneTarget?: string) {
  const effect = selected(choice, 'effect');
  if (!effect) return {...preview(visualEffectsLibrary, blank(), compact), missing: []};
  const region = selected(choice, 'region');
  const depth = selected(choice, 'depth');
  const strength = selected(choice, 'strength');
  const target = sceneTarget ?? choice.custom_values.target?.trim();
  const missing: string[] = [];
  if (!region) missing.push('请选择本次作用区域');
  if (!depth) missing.push('请选择效果的空间层');
  if (!strength) missing.push('请选择效果的可见强度');
  if (visualEffectUsesTarget(choice) && !target) missing.push('请写明现有对象或本次获准部位');
  if (region && effectRegions[effect] && !effectRegions[effect].includes(region)) {
    missing.push('当前效果需要匹配的背景、窗区或已存在物件，请重新选择作用区域');
  }
  if (region && depth && regionDepths[region] && !regionDepths[region].includes(depth)) {
    missing.push('空间层与作用区域不一致，请调整其中一项');
  }
  if (effect === 'back_halo' && depth && depth !== 'back') missing.push('角色背后光环应处于后景');
  for (const field of ['target', 'appearance', 'protection']) {
    if (visualEffectFieldVisible(choice, field) && (choice.custom_values[field]?.length ?? 0) > 240) {
      missing.push('对象、元素外观及附加保护均限 240 字以内');
      break;
    }
  }
  if (missing.length) return {text: '', codes: [], issues: [], missing};

  const active = effectiveVisualEffectChoice(choice);
  if (sceneTarget) active.custom_values.target = sceneTarget;
  const level = strength === 'strong' ? 2 : strength === 'medium_strength' ? 1 : 0;
  const family = familyByEffect[effect as keyof typeof familyByEffect];
  if (!family) return {text: '', codes: [], issues: [], missing: ['当前效果选项不受此版本支持']};
  active.custom_values.strength = strengths[family][level];
  const library = compact ? {
    ...visualEffectsLibrary,
    template: {
      ...visualEffectsLibrary.template,
      suffix: '只作用所选区域，避开脸手及衣装标志，保身份、身体、妆服、手势、场景、镜头与原光色。',
    },
  } : visualEffectsLibrary;
  const result = preview(library, active, compact);
  if (sceneTarget) result.text += '\n仅在已绑定物件入镜且可见的部分表现此效果，保留构图和遮挡关系。';
  result.codes = result.codes.filter(code => code !== '可见强度·自定义').concat(strength!);
  return result;
}

export function makeVisualEffectBlock(choice: Choice, compact: boolean, sceneTarget?: string): ParameterBlock {
  validateChoice(visualEffectsLibrary, choice);
  const result = previewVisualEffects(choice, compact, sceneTarget);
  if (!result.text || result.missing.length) throw Error(result.missing.join('。') || '请先选择有效的视觉特效');
  const optionIds = result.codes.filter(code => !code.includes('·'));
  return {id: VISUAL_EFFECTS_ID, name: visualEffectsLibrary.name, text: result.text, optionIds, lookChoice: effectiveVisualEffectChoice(choice)};
}

export function visualEffectEditorState(block?: ParameterBlock) {
  if (!block?.lookChoice) return {choice: blank(), compact: false, preset: ''};
  const choice = fromPreset(block.lookChoice);
  return {choice, compact: block.effectSceneBinding?.compact ?? (previewVisualEffects(choice, true).text === block.text), preset: ''};
}
