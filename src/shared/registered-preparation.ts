import {draftSignature} from './draft-comparison';
import {inspectRecipeTopology} from './recipe-topology';
import type {PreparationPlan} from './preparation-snapshot';
import type {PreparationKind} from './types';
import {ANALYSIS_FORMAT} from './visual-analysis';

export type RegisteredStage=PreparationKind|'generate';
export interface PreparationFlowStep {
  stepId:RegisteredStage;
  dependsOn:PreparationKind[];
  inputs:{port:string;from:'entry'|'step';entryPort?:'source';stepId?:PreparationKind;outputPort?:'result'}[];
  outputs:[{port:'result';type:'image'|'prompt'|'prompt+sections'}];
}
export interface PreparationFlow {
  schemaVersion:1;
  variables:[];
  flow:{kind:'single'|'dag';steps:PreparationFlowStep[]};
}

export function registeredPreparation(plan:PreparationPlan,requested:unknown):PreparationFlow{
  const steps:PreparationFlowStep[]=plan.preparations.map(({kind,snapshot})=>({
    stepId:kind,dependsOn:[],inputs:[{port:'source',from:'entry',entryPort:'source'}],
    outputs:[{port:'result',type:kind!=='reverse'?'image':snapshot.reverseTemplate?.instruction.includes(ANALYSIS_FORMAT)?'prompt+sections':'prompt'}],
  }));
  if(plan.generation){
    const ids=plan.preparations.map(stage=>stage.kind);
    steps.push({stepId:'generate',dependsOn:ids,inputs:ids.map(id=>({port:id,from:'step',stepId:id,outputPort:'result'})),outputs:[{port:'result',type:'image'}]});
  }
  const expected:PreparationFlow={schemaVersion:1,variables:[],flow:{kind:steps.length===1?'single':'dag',steps}};
  if(requested!==true){
    inspectRecipeTopology(requested);
    if(draftSignature(requested)!==draftSignature(expected))throw Error('此流程的阶段、依赖或输出类型与已登记的加工适配器不符');
  }
  return expected;
}
