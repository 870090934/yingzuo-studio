import {blank, fromPreset, original, preview, validateChoice, type Choice, type ConfigState, type Preset} from './configurator';
import {retainLockedFields} from './parameter-locks';
import {sceneLibrary, sceneName, SCENE_ID, SCENE_VERSION, sceneObjectFields, sceneObjects, type SceneContact, type SceneObject} from './parameter-libraries/scene-styling';
import type {ParameterBlock} from './parameter-blocks';
import type {GenerationInputs, PreserveSelection} from './types';

export {sceneLibrary, sceneName, SCENE_ID, SCENE_VERSION};

export interface SceneHostInstance {
  instanceId: string;
  field: SceneObject['field'];
  anchorId: string;
}

export interface SceneAdoption {
  version: string;
  choice: Choice;
  locks: string[];
  compact: boolean;
  preset: string;
  hostInstances?: SceneHostInstance[];
}

export function readSceneAdoption(value: unknown): SceneAdoption {
  const record = value as Partial<SceneAdoption> | null;
  if (!record || record.version !== SCENE_VERSION || typeof record.compact !== 'boolean' ||
      typeof record.preset !== 'string' || !/^[\w-]{0,100}$/.test(record.preset) ||
      !Array.isArray(record.locks) || !record.locks.every(key => sceneLibrary.variables.some(field => field.id === key)) ||
      !record.choice || JSON.stringify(record.choice).length > 18000)
    throw Error('场景采用记录无效');
  const {selections, custom_values} = record.choice;
  const supplement = record.choice.supplement;
  if (supplement !== undefined && (typeof supplement !== 'string' || supplement.length > 2400))
    throw Error('场景补充要求过长');
  const choice = {selections, custom_values, ...(supplement ? {supplement} : {})};
  validateChoice(sceneLibrary, choice);
  if (Object.values(custom_values).some(text => text.length > 800)) throw Error('单项场景说明过长');
  const hostInstances = record.hostInstances === undefined ? undefined : readSceneHostInstances(record.hostInstances, choice);
  return {version: record.version, choice: fromPreset(choice), locks: [...new Set(record.locks)],
    compact: record.compact, preset: record.preset, ...(hostInstances === undefined ? {} : {hostInstances})};
}

export function previewScene(choice: Choice, compact: boolean) {
  const result = preview(sceneLibrary, choice, compact);
  return {...result, codes: result.codes.filter(code => code.startsWith('SC_'))};
}

export function sceneEditorState(adoption?: SceneAdoption) {
  return {choice: adoption ? fromPreset(adoption.choice) : blank(),
    lockedVariables: adoption?.locks ?? [], compact: adoption?.compact ?? false, preset: adoption?.preset ?? ''};
}

export function makeSceneBlock(state: Pick<ConfigState, 'choice' | 'preset' | 'compact' | 'lockedVariables'>): ParameterBlock {
  const scene = readSceneAdoption({version: SCENE_VERSION, choice: state.choice, locks: state.lockedVariables ?? [],
    compact: state.compact, preset: state.preset});
  const {text, codes} = previewScene(scene.choice, scene.compact);
  if (!text) throw Error('请先选择要采用的场景参数');
  return {id: SCENE_ID, name: sceneName, text, optionIds: codes, scene};
}

export function applyScenePreset(preset: Preset, state: Pick<ConfigState, 'choice' | 'lockedVariables'>, key?: string) {
  const incoming = fromPreset(preset);
  const next = key ? fromPreset(state.choice) : incoming;
  if (key) {
    if (!Object.hasOwn(incoming.selections, key) && !Object.hasOwn(incoming.custom_values, key)) return next;
    delete next.selections[key];
    delete next.custom_values[key];
    if (Object.hasOwn(incoming.selections, key)) next.selections[key] = incoming.selections[key];
    if (Object.hasOwn(incoming.custom_values, key)) next.custom_values[key] = incoming.custom_values[key];
  }
  return retainLockedFields(sceneLibrary, state.choice, next, state.lockedVariables);
}

export function sceneAnchors(choice?: Choice) {
  return [...sceneObjects].flatMap(([optionId, object]) =>
    !choice?.custom_values[object.field]?.trim() && choice?.selections[object.field]?.includes(optionId) ? [object] : []);
}

const sceneInstanceId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function readSceneHostInstances(value: unknown, choice: Choice): SceneHostInstance[] {
  const anchors = sceneAnchors(choice);
  if (!Array.isArray(value) || value.length > sceneObjectFields.length) throw Error('场景物件实例记录无效');
  const ids = new Set<string>();
  const fields = new Set<SceneHostInstance['field']>();
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error('场景物件实例记录无效');
    const {instanceId, field, anchorId} = entry as Partial<SceneHostInstance>;
    if (typeof instanceId !== 'string' || !sceneInstanceId.test(instanceId) || ids.has(instanceId) ||
        !field || fields.has(field) || typeof anchorId !== 'string' ||
        !anchors.some(anchor => anchor.field === field && anchor.id === anchorId))
      throw Error('场景物件实例记录无效');
    ids.add(instanceId);
    fields.add(field);
    return {instanceId, field, anchorId};
  });
}

/** Resolve IDs for a committed adoption from the previous scene confirmed by the draft store. */
export function reconcileSceneHosts(next: SceneAdoption, previous?: SceneAdoption): SceneAdoption {
  const hostInstances = sceneAnchors(next.choice).map(({field, id: anchorId}) => {
    const retained = previous?.hostInstances?.find(host => host.field === field && host.anchorId === anchorId);
    return {field, anchorId, instanceId: retained?.instanceId ?? crypto.randomUUID()};
  });
  return {...next, hostInstances};
}

export interface SceneContext {
  inputs?: Pick<GenerationInputs, 'source' | 'white' | 'whiteId' | 'recipe'>;
  sourceId?: string;
  hasRecipe?: boolean;
  preserve?: PreserveSelection;
}

export function sceneReferenceIssue(choice: Choice, {inputs, sourceId, hasRecipe, preserve}: SceneContext) {
  const mode = choice.selections.reference?.[0];
  if (mode === 'SC_REF_SOURCE' && !(inputs?.source && sourceId)) return '场景采用了主样片，请勾选有效主样片或切换场景来源';
  if (mode === 'SC_REF_WHITE' && !(inputs?.white && inputs.whiteId)) return '场景采用了主白模，请勾选有效主白模或切换场景来源';
  const ready = !!(inputs?.source && sourceId || inputs?.white && inputs.whiteId || inputs?.recipe && hasRecipe);
  if (!ready && Object.values(choice.selections).some(ids => ids.includes(original)))
    return '沿用原场景设定需要勾选主样片、主白模或提供已勾选的画面配方';
  const mutatesScene = sceneLibrary.variables.some(({id}) => !['reference','continuity'].includes(id) &&
    (choice.custom_values[id]?.trim() || choice.selections[id]?.some(value => value !== original)));
  if (preserve?.reference.some(tag => /^(场景|背景)$/.test(tag)) && (mutatesScene || choice.supplement?.trim()))
    return '工作台已要求保留参考场景或背景。请取消该保留项，或在场景配置器沿用原设定';
}

export const sceneTargetKeys = ['support_target', 'left_hand_target', 'right_hand_target'] as const;
export type SceneTargetKey = typeof sceneTargetKeys[number];
export type SceneTargets = Partial<Record<SceneTargetKey, {id: string; name: string}>>;
export const sceneTargetNames: Record<SceneTargetKey, string> = {
  support_target: '身体支撑', left_hand_target: '左手接触', right_hand_target: '右手接触',
};
export function readSceneTargets(value: unknown): SceneTargets {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('姿态场景引用无效');
  return Object.fromEntries(Object.entries(value).map(([key, binding]) => {
    if (!sceneTargetKeys.includes(key as SceneTargetKey) || !binding || typeof binding.id !== 'string' ||
        !/^[A-Z][0-9]{2}$/.test(binding.id) || typeof binding.name !== 'string' || !binding.name.trim() ||
        binding.name.length > 160) throw Error('姿态场景引用无效');
    return [key, {id: binding.id, name: binding.name}];
  }));
}

export function sceneContactKinds(key: SceneTargetKey, codes: readonly string[]): SceneContact[] {
  const has = (...ids: string[]) => ids.some(id => codes.includes(id));
  if (key !== 'support_target') {
    const side = key === 'left_hand_target' ? 'L' : 'R';
    return has('PE_' + side + '_HAND_GRIP') ? ['grip'] : ['touch'];
  }
  const contacts: SceneContact[] = [];
  if (has('PE_BASE_SIT','PE_WEIGHT_SEAT','PE_RESPONSE_SEAT')) contacts.push('sit');
  if (has('PE_BASE_LEAN','PE_WEIGHT_SIDE','PE_CONTACT_SHOULDER','PE_CONTACT_BACK','PE_CONTACT_FOREARM','PE_CONTACT_HIP'))
    contacts.push('lean');
  if (has('PE_BASE_LIE')) contacts.push('lie');
  return contacts.length ? contacts : ['touch'];
}

export function sceneContactPoint(object: SceneObject, contacts: SceneContact[]): string | undefined {
  const points = [...new Set(contacts.map(contact => object.points?.[contact] ?? object.point).filter(Boolean))];
  return points.length ? points.join('、') : undefined;
}

export function scenePoseIssue(targets: SceneTargets | undefined, choice: Choice | undefined, codes: readonly string[]) {
  if (!targets) return;
  const anchors = sceneAnchors(choice);
  for (const key of sceneTargetKeys) {
    const binding = targets[key];
    if (!binding) continue;
    const object = anchors.find(item => item.id === binding.id);
    const task = sceneTargetNames[key] + '「' + binding.name + '」';
    if (!object) return task + '已不在当前场景。请恢复该物件，或在姿态配置器重新指定接触或取消该动作';
    if (!sceneContactKinds(key, codes).every(contact => object.contacts.includes(contact)))
      return task + '不支持当前动作。请在姿态配置器重新指定接触或取消该动作';
  }
}
