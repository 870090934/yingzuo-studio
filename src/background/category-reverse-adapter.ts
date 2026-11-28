import type {CategoryTrack} from '../shared/category-reverse-host';

export interface ClassifiedCall {
 categoryId:string; track:CategoryTrack; instruction:string; revision:number;
}
export interface ClassifiedReturn {
 state:'succeeded'|'failed'|'cancelled'|'pendingCheck'; charged?:number|null; raw?:string; image?:Blob;
 submittedPrompt?:string; returnedDescription?:string; error?:string;
}
export interface ClassifiedAdapter {
 readonly id:'offline-synthetic';
 readonly unit:string;
 quote(call:ClassifiedCall):number|null;
 execute(call:ClassifiedCall,source:Blob,attemptNumber:number,attemptId:string):Promise<ClassifiedReturn>;
 lookup?(attemptId:string):Promise<ClassifiedReturn|undefined>;
}
// A real channel must have its own scoped permission and verifiable quote before registration.
export const categoryReverseAdapter:ClassifiedAdapter|undefined=undefined;
