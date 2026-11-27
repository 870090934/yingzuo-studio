import {EVOLINK_MODELS,type EvolinkOptions} from './evolink.ts';

// Registered text-only deployments. Availability is checked by opening an isolated thread with the exact ID.
export const directorReasoningModels=['gpt-6.2-sol','gpt-6.2-astra'] as const;
export type DirectorReasoningModel=typeof directorReasoningModels[number];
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
