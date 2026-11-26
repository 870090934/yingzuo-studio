import {rpc} from '../api';
import type {Job,PreserveSelection,Provider} from '../../shared/types';

export type ReverseMode = 'legacy' | 'professional';
export type ReverseObservation = {
 id:string;
 group:string;
 target:string;
 evidence:string;
 interpretation:string;
 certainty:'observed'|'inferred'|'unknown';
 candidate:{libraryId:string;variableId:string;value:string}|null;
};
export type ProfessionalResult = {schemaVersion:2;imageType:string;prompt:string;observations:ReverseObservation[]};
export type ReverseRow = {
 id:string;
 before:string;
 after:string;
 status:'ready'|'blocked'|'manual'|'observation';
 reason:string;
 libraryId?:string;
 variableId?:string;
 optionId?:string;
 libraryName?:string;
 variableName?:string;
};
type ReversePreview = {rows:ReverseRow[];token:string;prompt:string};

export const professionalJob = (job:Job)=>job.kind==='reverse'&&
 Boolean((job.snapshot as Job['snapshot']&{professionalReverse?:unknown}).professionalReverse);
export const professionalResult = (job:Job)=>(job as Job&{professionalResult?:ProfessionalResult;professionalRaw?:string});
export const startProfessionalReverse = (sourceId:string,provider:Provider,preserveFrom:PreserveSelection,characterId?:string)=>
 rpc<Job[]>('job.create',{request:{kind:'reverse',reverseMode:'professional',sourceId,provider,preserveFrom,characterId,
  inputs:{source:true,identity:!!characterId,recipe:false,decompose:false,white:false}}});
export const professionalReversePreview = (jobId:string,selected:string[])=>
 rpc<ReversePreview>('professionalReverse.preview',{jobId,selected});
export const professionalReverseApply = (jobId:string,selected:string[],token:string)=>
 rpc<{saved:true}>('professionalReverse.apply',{jobId,selected,token});
