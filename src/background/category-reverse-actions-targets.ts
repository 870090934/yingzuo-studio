import {effective,activeField,type Choice,type Library} from '../shared/configurator';
import {workspaceParameterLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {makeProfessionalProfile,matchProfessionalObservation,parseProfessionalResult} from '../shared/professional-reverse';
import {normalizePreserveSelection} from '../shared/requirements';
import {normalizeGenerationInputs} from '../shared/preparation';
import type {CategoryActionDiscovery,CategoryTrack} from '../shared/category-reverse-actions';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {WorkbenchDraft} from '../shared/types';
import {compileOwner,recoverChoice} from './look-owners';
import {same,type LookDraft,type Ledger} from './look-draft';
import type {Store} from './store';

export type CategoryGrantScope='localPreview'|'catalogSave'|'currentReference'|'parameterAdopt'|'archiveExport'|'modelSend';
export const categoryTraceSegments=['originalInstruction','submittedPrompt','returnedDescription'] as const;
type TraceSegment=typeof categoryTraceSegments[number];
export type CategoryTracePurpose='view'|'copy'|'save-with-asset';
export type CategoryTraceText=Partial<Record<TraceSegment,string>>;
export type CategoryTraceRights=Partial<Record<TraceSegment,CategoryTracePurpose[]>>;
export interface CategoryOutputTrace {
 outputId:string;outputRevision:number;attemptId:string;
 parts:Partial<Record<TraceSegment,{attemptId:string;status:string;disclosed?:Partial<Record<CategoryTracePurpose,string>>}>>;
}
export interface CategoryOutput {
 outputId:string;outputRevision:number;outputSetId:string;track:CategoryTrack;categoryId:string;sourceId:string;
 sourceRevision:string|number;callId:string;attemptId:string;sourceName?:string;attemptSource?:string;
 bodyPurposes?:CategoryTracePurpose[];text?:string;image?:Blob;observations?:unknown[];grantRevision?:number;grants?:CategoryGrantScope[];trace?:CategoryOutputTrace;
}
export type Checks=Parameters<Store['write']>[0];
export type Slot='white'|'sketch'|'depth';
const targets={
 makeup:{owner:'makeup_styling',group:'makeup',fields:['brow','eye_shadow','eyeliner','lashes','blush','contour','lip_color','lip_finish','face_art']},
 hair:{owner:'makeup_styling',group:'hair',fields:['hair_form','hair_part','hair_texture','hair_color']},
 composition:{owner:'camera_variation',group:'composition_camera',fields:['shot_size','height','tilt','composition','depth_of_field']},
 lighting:{owner:'lighting',group:'lighting',fields:['CR','SD','SR','BG','EL']}
} as const;

export type Knob={key:string;label:string;optionId:string;locked:boolean;reason?:string};
export type ParameterHost={lib:Library;locks:string[];choice:Choice;current?:ParameterBlock;version:number;keys:Knob[];compact:boolean};
export interface Targets {ledger?:Ledger;draft:WorkbenchDraft;slot?:Slot;parameter?:ParameterHost;checks:Checks}
const slotLabels={white:'白模参考',sketch:'线稿参考',depth:'深度图参考'};
const preservePatterns={
 hair:/发型|发色|頭髮|头发|刘海|毛发|hair/i,
 makeup:/妆|眉|眼线|眼影|睫毛|腮红|唇|make.?up/i,
 composition:/构图|景别|镜头|机位|取景|景深|camera|framing|composition/i,
 lighting:/布光|光影|光线|照明|灯光|阴影|高光|light/i
};

export async function readCategoryTargets(workbench:LookDraft,output:CategoryOutput,
 ledger?:Ledger):Promise<Targets>{
 const checks:Checks=[];
 const draft=ledger?.draft??(await workbench.get('draft')).draft??{};
 if(!ledger||draft.sourceId!==output.sourceId)return {ledger,draft,checks};
 if(output.track==='image'){
  const slot=output.categoryId==='white'||output.categoryId==='sketch'||output.categoryId==='depth'?output.categoryId:undefined;
  return {ledger,draft,checks,slot};
 }
 const spec=targets[output.categoryId as keyof typeof targets];
 if(!spec||!Object.hasOwn(targets,output.categoryId)||!output.text||!output.observations?.length)return {ledger,draft,checks};
 const key='parameter-library:'+spec.owner;
 const previous=await workbench.db.get('meta',key);
 checks.push({table:'meta',id:key,update:live=>{if(!same(live,previous))throw Error('专业配置版本已变化');}});
 const saved=previous?.value as SavedParameters|undefined;
 if(saved){validateSavedParameters(saved);if(saved.id!==spec.owner)throw Error('专业配置编号失效');}
 const lib=saved?.config.library??workspaceParameterLibraries[spec.owner];
 const locks=saved?.config.lockedVariables??[];
 const inputs=normalizeGenerationInputs(draft.inputs??ledger.prefs.quick.inputs,ledger.prefs.quick.mode);
 const current=inputs.parameters?.find(b=>b.id===spec.owner);
 if(current?.adoptedPalette||current?.gradingRecipe||current?.lookChoice?.layers?.length)return {ledger,draft,checks};
 const choice=recoverChoice({lib,locks,saved:saved?.config.choice},current);
 if(!choice)return {ledger,draft,checks};
 const profile=makeProfessionalProfile([],{[spec.owner]:lib});
 const kept=normalizePreserveSelection(ledger.prefs.quick.preserveFrom);
 const pattern=preservePatterns[output.categoryId as keyof typeof preservePatterns];
 const protectedBlock=[...kept.reference,...(inputs.identity?kept.identity:[])].some(p=>pattern.test(p));
 const multiple=inputs.identity&&!!inputs.additionalCardIds?.length;
 let observed;
 try{observed=parseProfessionalResult(JSON.stringify({schemaVersion:2,imageType:'分类反推',prompt:output.text,observations:output.observations})).observations;}
 catch{return {ledger,draft,checks};}
 const matches=new Map<string,Knob>(),ambiguous=new Set<string>();
 for(const row of observed){
  if(row.group!==spec.group||row.certainty!=='observed'||!row.candidate||!(spec.fields as readonly string[]).includes(row.candidate.variableId))continue;
  const matched=matchProfessionalObservation(row,profile,{[spec.owner]:lib});
  const field=lib.variables.find(v=>v.id===matched.variableId);
  if(matched.status!=='matched'||!matched.optionId||!field||field.selection_type!=='single'||
     field.parent_variable||field.scope&&field.scope!=='global')continue;
  const reason=protectedBlock?'当前专业字段受到保留规则保护':multiple?'多人物作用域尚未核实':
   locks.includes(field.id)?'配置器已锁定此字段':choice.custom_values[field.id]||choice.colors?.[field.id]?
   '当前字段含自定义配置，请在原配置器核对':undefined;
  if(matches.has(field.id)&&matches.get(field.id)?.optionId!==matched.optionId)ambiguous.add(field.id);
  matches.set(field.id,{key:field.id,label:field.name,optionId:matched.optionId,locked:!!reason,reason});
 }
 const keys=[...matches.values()].filter(k=>!ambiguous.has(k.key));
 const full=compileOwner({lib,locks},choice,false).block.text;
 return {ledger,draft,checks,parameter:{lib,locks,choice,current,version:saved?.version??0,keys,compact:!!current&&full!==current.text}};
}

export function categoryTargetRevision(state:Targets){return (state.ledger?.revision??0)+1;}
export function discoverCategoryTargets(state:Targets):Pick<CategoryActionDiscovery,'referenceTargets'|'parameterTargets'>{
 const {slot,parameter,draft}=state,targetRevision=categoryTargetRevision(state);
 return {referenceTargets:slot?[{targetId:slot,targetRevision,label:slotLabels[slot],selectedForSending:draft.inputs?.[slot]===true}]:[],
  parameterTargets:parameter?[{targetId:parameter.lib.library_id,targetRevision,ownerId:parameter.lib.library_id,label:parameter.lib.name,keys:parameter.keys}]:[]};
}
export function categoryInputs(state:Targets){
 const {draft,ledger}=state;
 return normalizeGenerationInputs(draft.inputs??ledger?.prefs.quick.inputs,ledger?.prefs.quick.mode);
}
export function categorySlotValue(state:Targets,slot:Slot){return categoryInputs(state)[`${slot}Id`];}
export function assertCategorySlotWritable(state:Targets,slot:Slot,next:string|undefined){
 const inputs=categoryInputs(state);
 if(inputs[slot]&&categorySlotValue(state,slot)!==next)throw Error('该槽已参与发送，请先在工作台取消发送再重新预览');
}
export function applyCategorySlot(draft:WorkbenchDraft,state:Targets,slot:Slot,next:string|undefined):WorkbenchDraft{
 const jobs={...draft.preparationJobs};if(slot!=='depth')delete jobs[slot];
 const inputs={...categoryInputs({...state,draft})};
 const key=`${slot}Id` as const;
 if(next)inputs[key]=next;else delete inputs[key];
 return {...draft,inputs,preparationJobs:jobs};
}
export function applyCategoryFields(state:ParameterHost,fields:Map<string,string[]>){
 const choice=structuredClone(state.choice);
 const before=effective(state.lib,choice);
 for(const [key,value] of fields)choice.selections[key]=value;
 const after=effective(state.lib,choice);
 for(const field of state.lib.variables){
  if(fields.has(field.id))continue;
  if(!same(before[field.id],after[field.id])||activeField(field,before,state.choice.custom_values)!==activeField(field,after,choice.custom_values))
   throw Error('该项会影响未选参数，请在专业配置器核对');
 }
 const compiled=compileOwner(state,choice,state.compact);
 if(compiled.issues.length||!compiled.block.text||[...fields].some(([,v])=>v.some(id=>!compiled.block.optionIds?.includes(id))))
  throw Error(compiled.issues.join('；')||'所选字段无法编译到现有专业配置');
 return compiled.block;
}
