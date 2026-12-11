import content from './category-reverse-professional.json';
import type {Library} from './configurator';
import {
  makeProfessionalProfile, matchProfessionalObservation, parseProfessionalResult,
  type ProfessionalProfile,
} from './professional-reverse';
import {MAX_PROMPT_LENGTH} from './types';

export type ProfessionalCategoryId = keyof typeof content.categories;
type Track = 'text' | 'image';

interface CategoryTextContext {
  /** Reuse the offered profile from the frozen attempt when reading a delayed result. */
  profile?: ProfessionalProfile;
  libraries?: Record<string, Library>;
  originalInstruction?: string;
  submittedPrompt?: string;
}

function categoryFor(id: string) {
  if (!Object.hasOwn(content.categories, id)) throw Error('未注册的反推分类');
  return content.categories[id as ProfessionalCategoryId];
}

function inCategory(id: string, field: string) {
  if (id === 'hair') return field.startsWith('hair_');
  if (id === 'makeup') return !field.startsWith('hair_');
  return true;
}

export function categoryDefaultPrompt(categoryId:string,track:Track){
 return categoryFor(categoryId)[track]??'';
}

export function buildCategoryInstruction(categoryId: string, track: Track, profile?: ProfessionalProfile, custom?:string): string {
  const category = categoryFor(categoryId);
  if (track === 'image') {
    if (!category.image) throw Error('白模和线稿图须从原 preparationPlan 冻结本次指令');
    return custom??category.image;
  }
  if (track !== 'text') throw Error('请按单个输出轨道构造指令');
  const fields = category.owner
    ? (profile ?? makeProfessionalProfile([])).fields[category.owner]?.variables.filter(id => inCategory(categoryId, id)) ?? []
    : [];
  const scope = {group: category.group, library: category.owner, fields};
  const instruction = [custom??category.text, content.textProtocol, JSON.stringify(scope)].join('\n');
  if (instruction.length > MAX_PROMPT_LENGTH) throw Error('分类文字指令超过通道上限');
  return instruction;
}

/** Validate one actual text return. Matches are review evidence; adoption belongs to the host. */
export function validateCategoryText(categoryId: string, raw: string, context: CategoryTextContext = {}) {
  const category = categoryFor(categoryId);
  const result = parseProfessionalResult(raw);
  const profile = context.profile ?? makeProfessionalProfile([], context.libraries);
  const instructions = [category.text, category.image, content.textProtocol, context.originalInstruction,
    context.submittedPrompt, buildCategoryInstruction(categoryId, 'text', profile)];
  if (instructions.some(instruction => instruction?.trim() === result.prompt.trim())) {
    throw Error('返回描述重复了执行指令');
  }

  const matches = result.observations.map(observation => {
    if (observation.group !== category.group) throw Error('观察分组超出所选分类');
    const candidate = observation.candidate;
    if (candidate && (observation.certainty !== 'observed' || candidate.libraryId !== category.owner ||
        !inCategory(categoryId, candidate.variableId))) {
      throw Error('参数候选超出本类可见证据或字段归属');
    }
    const match = matchProfessionalObservation(observation, profile, context.libraries);
    return {observationId: observation.id, ...match};
  });
  return {text: result.prompt, observations: result.observations, matches};
}
