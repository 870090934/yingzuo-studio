import {variableValue} from './template-variables';
import {draftSignature} from './draft-comparison';
import {inspectRecipeTopology} from './recipe-topology';
import type {PreparationPlan} from './preparation-snapshot';
import type {FrozenVariable,PreparationKind} from './types';
import {ANALYSIS_FORMAT} from './visual-analysis';

export type RegisteredStage=PreparationKind|'generate';
export interface PreparationFlowStep {
  stepId:RegisteredStage;
  dependsOn:PreparationKind[];
  inputs:{port:string;from:'entry'|'step'|'variable';variableKey?:string;entryPort?:'source';stepId?:PreparationKind;outputPort?:'result'}[];
  outputs:[{port:'result';type:'image'|'prompt'|'prompt+sections'}];
}
export interface PreparationFlow {
  schemaVersion:1;
  variables:(Omit<FrozenVariable['definition'],'defaultValue'|'type'>&{type:NonNullable<FrozenVariable['definition']['type']>;default?:string|number|boolean})[];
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
  const declarations=new Map<string,PreparationFlow['variables'][number]>();
  for(const step of steps){
    const snapshot=step.stepId==='generate'?plan.generation:plan.preparations.find(p=>p.kind===step.stepId)?.snapshot;
    for(const v of snapshot?.typedVariables??[]){
      const {key,type,required}=v.definition;
      if(!type)continue;
      const prior=declarations.get(key);
      const {defaultValue,...constraints}=v.definition;
      const fallback=variableValue(v.definition,defaultValue,false);
      const declaration={...constraints,key,type,required,...(fallback!==null?{default:fallback}:{})};
      if(prior&&draftSignature(prior)!==draftSignature(declaration))throw Error('同名变量的阶段声明不一致：'+key);
      declarations.set(key,declaration);
      if(!step.inputs.some(p=>p.variableKey===key))step.inputs.push({port:'variable-'+(step.inputs.length+1),from:'variable',variableKey:key});
    }
  }
  const expected:PreparationFlow={schemaVersion:1,variables:[...declarations.values()],flow:{kind:steps.length===1?'single':'dag',steps}};
  if(requested!==true){
    inspectRecipeTopology(requested);
    if(draftSignature(requested)!==draftSignature(expected))throw Error('此流程的阶段、依赖或输出类型与已登记的加工适配器不符');
  }
  return expected;
}
