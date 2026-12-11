import {EVOLINK_MODELS,type EvolinkOptions} from './evolink.ts';

// Registered reasoning models (Codex app-server + local Antigravity CLI `agy` + EvoLink Grok + Gemini CLI).
export const agyCliModels=[
  'gemini-4-neon-medium',
  'gemini-4-neon-low',
  'gemini-4-neon-high',
  'gemini-4-carbon-medium',
  'gemini-4-hydrogen-medium',
  'claude-sonnet-5-5-medium',
  'claude-opus-5-5-medium',
] as const;
export const evolinkReasoningModels=['grok-4.7'] as const;
export const geminiCliModels=[
  ...agyCliModels,
  ...evolinkReasoningModels,
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
] as const;
export type GeminiCliModel=typeof geminiCliModels[number];
export const isGeminiCliModel=(model:unknown):model is GeminiCliModel=>typeof model==='string'&&(geminiCliModels as readonly string[]).includes(model);
export const directorReasoningModels=['gpt-6.2-sol','gpt-6.2-astra',...geminiCliModels] as const;
export type DirectorReasoningModel=typeof directorReasoningModels[number];
export const isEvolinkReasoningModel=(model:string|null|undefined):boolean=>typeof model==='string'&&(evolinkReasoningModels as readonly string[]).includes(model);
export const isGeminiReasoningModel=(model:string|null|undefined):boolean=>typeof model==='string'&&(model.startsWith('gemini-')||model.startsWith('claude-')||isEvolinkReasoningModel(model));

export const directorReasoningModelLabels:Record<DirectorReasoningModel,string>={
  'gpt-6.2-sol':'Codex · gpt-6.2-sol',
  'gpt-6.2-astra':'Codex · gpt-6.2-astra',
  'gemini-4-neon-medium':'Gemini 4 Neon · 均衡（Antigravity CLI）',
  'gemini-4-neon-low':'Gemini 4 Neon · 极速（Antigravity CLI）',
  'gemini-4-neon-high':'Gemini 4 Neon · 深度（Antigravity CLI）',
  'gemini-4-carbon-medium':'Gemini 4 Carbon · 均衡（Antigravity CLI）',
  'gemini-4-hydrogen-medium':'Gemini 4 Hydrogen · 均衡（Antigravity CLI）',
  'claude-sonnet-5-5-medium':'Claude Sonnet 5.5（Antigravity CLI）',
  'claude-opus-5-5-medium':'Claude Opus 5.5（Antigravity CLI）',
  'grok-4.7':'Grok 4.7（EvoLink API）',
  'gemini-3.5-flash':'Gemini 3.5 Flash（Gemini CLI）',
  'gemini-3.1-flash-lite':'Gemini 3.1 Flash Lite（Gemini CLI）',
  'gemini-2.5-pro':'Gemini 2.5 Pro（Gemini CLI）',
  'gemini-2.5-flash':'Gemini 2.5 Flash（Gemini CLI）',
};
export type DirectorExecutionModel=EvolinkOptions['model'];
export interface DirectorModels {reasoning:DirectorReasoningModel|null;execution:DirectorExecutionModel|null}
export const unboundDirectorModels=():DirectorModels=>({reasoning:null,execution:null});

export function updateDirectorModels(previous:DirectorModels,lane:unknown,model:unknown):DirectorModels{
  if(lane==='reasoning'&&(model===null||directorReasoningModels.some(id=>id===model)))
    return {...previous,reasoning:model as DirectorReasoningModel|null};
  if(lane==='execution'&&(model===null||EVOLINK_MODELS.some(row=>row.id===model)))
    return {...previous,execution:model as DirectorExecutionModel|null};
  throw Error('该模型与岗位用途不匹配');
}
