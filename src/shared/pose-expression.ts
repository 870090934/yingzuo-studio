
import {effective, fromPreset, original, preview, type Choice, type Library, type Preset} from './configurator';
import {retainLockedFields} from './parameter-locks';
import type {GenerationInputs, PreserveSelection} from './types';

export const POSE_LIBRARY_ID = 'pose_expression';
export const poseSourceOptions = {
  PE_SOURCE_WHITE: 'white',
  PE_SOURCE_SKETCH: 'sketch',
  PE_SOURCE_SAMPLE: 'source',
  PE_SOURCE_RECIPE: 'recipe',
} as const;
type PoseSource = typeof poseSourceOptions[keyof typeof poseSourceOptions];
export const poseSourceNames: Record<PoseSource, string> = {
  white: '主白模', sketch: '主姿态线稿', source: '主样片', recipe: '画面配方',
};

export interface PoseContext {
  inputs?: GenerationInputs;
  sourceId?: string;
  hasRecipe?: boolean;
  preserve?: PreserveSelection;
}

const bodyKeys = ['base', 'weight', 'support_contact', 'support_target', 'torso', 'shoulders',
  'head_turn', 'head_pitch', 'left_leg', 'right_leg', 'left_foot', 'right_foot', 'moment', 'contact_response'];
const poseLockKeys = [...bodyKeys, 'left_arm', 'right_arm', 'left_hand', 'right_hand',
  'left_hand_target', 'right_hand_target', 'hands_relation'];
const requiredTargets = {
  support_target: ['PE_BASE_SIT', 'PE_BASE_LEAN', 'PE_BASE_LIE', 'PE_WEIGHT_SEAT', 'PE_WEIGHT_SIDE',
    'PE_CONTACT_SHOULDER', 'PE_CONTACT_BACK', 'PE_CONTACT_FOREARM', 'PE_CONTACT_HIP', 'PE_RESPONSE_SEAT'],
  left_hand_target: ['PE_L_HAND_COLLAR', 'PE_L_HAND_CUFF', 'PE_L_HAND_GRIP', 'PE_L_HAND_REST'],
  right_hand_target: ['PE_R_HAND_COLLAR', 'PE_R_HAND_CUFF', 'PE_R_HAND_GRIP', 'PE_R_HAND_REST'],
} as const;
type TargetKey = keyof typeof requiredTargets;
const targetControllers = {
  base: 'support_target', weight: 'support_target', support_contact: 'support_target',
  contact_response: 'support_target', left_hand: 'left_hand_target', right_hand: 'right_hand_target',
} as const;
const targetNames: Record<TargetKey, string> = {
  support_target: '已确认支撑物',
  left_hand_target: '已确认左手接触物',
  right_hand_target: '已确认右手接触物',
};

export function referencePoseLocked(preserve?: PreserveSelection): boolean {
  return !!preserve?.reference.some(tag => /^(姿势|姿态)$/.test(tag));
}

export function poseLockIssue(choice: Choice | undefined, preserve?: PreserveSelection): string | undefined {
  if (!choice || !referencePoseLocked(preserve)) return;
  const changesBody = poseLockKeys.some(key => {
    const selected = choice.selections[key];
    const custom = choice.custom_values[key];
    return typeof custom === 'string' && !!custom.trim() ||
      Array.isArray(selected) && selected.some(id => id !== original);
  });
  if (changesBody) return '工作台保留了原姿势，请沿用原姿势或先取消该保留项';
}

export function poseReferenceStatus(context: PoseContext): Record<PoseSource, boolean> {
  const {inputs, sourceId, hasRecipe} = context;
  return {
    white: !!(inputs?.white && inputs.whiteId),
    sketch: !!(inputs?.sketch && inputs.sketchId),
    source: !!(inputs?.source && sourceId),
    recipe: !!(inputs?.recipe && hasRecipe),
  };
}

export function poseReferenceIssue(codes: readonly string[], context: PoseContext): string | undefined {
  const ready = poseReferenceStatus(context);
  for (const [code, role] of Object.entries(poseSourceOptions)) {
    if (!codes.includes(code)) continue;
    if (!ready[role]) return '请在工作台勾选有效的「' + poseSourceNames[role] + '」或重新选择身体姿态来源';
    if (role !== 'source' && ready.source && referencePoseLocked(context.preserve)) {
      return '工作台已锁定主样片姿势，请沿用主样片或先取消该保留项';
    }
  }
}

export function poseTargetRequired(key: string, codes: readonly string[]): key is TargetKey {
  return Object.hasOwn(requiredTargets, key) && requiredTargets[key as TargetKey].some(code => codes.includes(code));
}

export function pickPosePreset(lib: Library, previous: Choice, preset: Preset, locks: string[] = []): Choice {
  if (preset.custom) return retainLockedFields(lib, previous, fromPreset(preset), locks);
  const next = fromPreset(previous);
  const scope = Object.keys(preset.selections);
  if (preset.selections.base?.length) scope.push(...bodyKeys);
  if (preset.selections.left_hand?.length) scope.push('left_hand_target');
  if (preset.selections.right_hand?.length) scope.push('right_hand_target');
  for (const id of new Set(scope)) {
    delete next.selections[id];
    delete next.custom_values[id];
  }
  Object.assign(next.selections, structuredClone(preset.selections));
  Object.assign(next.custom_values, structuredClone(preset.custom_values));
  return retainLockedFields(lib, previous, next, locks);
}

// A new contact choice must not silently carry the previous physical object's name.
export function clearChangedPoseTarget(choice: Choice, next: Choice, key: string, locks: string[] = []): void {
  if (!Object.hasOwn(targetControllers, key) || locks.includes(key)) return;
  const target = targetControllers[key as keyof typeof targetControllers];
  const before = choice.selections[key]?.[0];
  const after = next.selections[key]?.[0];
  if (!locks.includes(target) && before && before !== after && poseTargetRequired(target, [before])) {
    const otherOwner = target === 'support_target' && Object.keys(targetControllers).some(other =>
      other !== key && targetControllers[other as keyof typeof targetControllers] === target
      && poseTargetRequired(target, next.selections[other] ?? []));
    if (!otherOwner || after && poseTargetRequired(target, [after])) delete next.custom_values[target];
  }
}

export function previewPose(lib: Library, choice: Choice, compact: boolean, context?: PoseContext) {
  const draft = fromPreset(choice);
  const values = effective(lib, draft);
  const ids = Object.entries(values).flatMap(([key, options]) =>
    draft.custom_values[key]?.trim() ? [] : options.filter(id => id !== original));
  const missing: string[] = [];

  for (const key of Object.keys(requiredTargets) as TargetKey[]) {
    if (!poseTargetRequired(key, ids)) {
      delete draft.custom_values[key];
      continue;
    }
    if (!draft.custom_values[key]?.trim()) missing.push('请填写'+targetNames[key]);
  }

  if (ids.includes('PE_ACT_PRESENT') && !ids.some(id => id === 'PE_L_HAND_GRIP' || id === 'PE_R_HAND_GRIP')) {
    missing.push('请指定实际持握道具的手');
  }
  if (ids.includes('PE_GAZE_NEAR') && !['support_target', 'left_hand_target', 'right_hand_target'].some(key =>
    draft.custom_values[key]?.trim()) && !ids.some(id => /_HAND_(HAIR|WAIST)$/.test(id) || id === 'PE_CONTACT_GROUND')) {
    missing.push('请明确视线对应的实际触点');
  }

  const result = preview(lib, draft, compact);
  if (context) {
    const sourceIssue = poseReferenceIssue(result.codes, context);
    if (sourceIssue) missing.push(sourceIssue);
    const lockIssue = poseLockIssue({selections:values,custom_values:draft.custom_values}, context.preserve);
    if (lockIssue) missing.push(lockIssue);
  }
  result.missing.push(...missing);
  return {...result, choice:{...draft, selections:values}};
}
