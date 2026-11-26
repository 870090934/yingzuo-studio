import type {JobStatus,Ratio} from './types';

/** In-process local rehearsal. Units are synthetic integer credits with no currency value. */
export const agentTaskVersion='g3.1' as const;
export const localChannel='synthetic-job-manager' as const;
export interface TaskScope {workspaceId:string;sessionId:string;revision:number}
export interface AssetRef {id:string;revision:string}
export interface PreparedTask {
 taskId:string;scope:TaskScope;plan:{id:string;revision:number;digest:string};
 channel:typeof localChannel;unit:'local-unit';unitCost:number;assetRefs:AssetRef[];
 shots:{id:string;ratio:Ratio;referenceIds:string[];purpose:string}[];
}
export interface TaskGrant {
 taskId:string;scope:TaskScope;plan:PreparedTask['plan'];channel:typeof localChannel;
 assets:AssetRef[];actions:('generate'|'retry'|'review')[];
 maxOutputs:number;maxAttempts:number;maxExtraOutputs?:number;
 unit:'local-unit';costCeiling:number;expiresAt:number;
}
export interface TaskAttempt {
 jobId:string;shotId:string;ratio:Ratio;referenceIds:string[];attempt:number;
 status:JobStatus;stage:string;originalChannelId?:string;resultIds:string[];
}
export interface TaskView {
 taskId:string;plan:PreparedTask['plan'];channel:typeof localChannel;unit:'local-unit';
 reservedUnits:number;submittedUnits:number;maxAttempts:number;maxOutputs:number;costCeiling:number;
 maxExtraOutputs:number;stopRequested:boolean;attempts:TaskAttempt[];
}
export interface ImageReview {
 shotId:string;jobId:string;assetId:string;width:number;height:number;
 centerRGB:number[];planCriteria:{purpose:string;focus:string;continuity:string};
 decision:'needs-human-review';unknowns:string[];
}
export type TaskReason='DENIED'|'STALE'|'LIMIT'|'BLOCKED_MAPPING'|'NOT_FOUND'|'NO_IMAGE'|'UNKNOWN';
export type TaskResult<T>={ok:true;value:T}|{ok:false;reason:TaskReason};
export interface LocalAgentTasks {
 prepare():Promise<TaskResult<PreparedTask>>;
 start(taskId:string):Promise<TaskResult<TaskView>>;
 read(taskId:string):Promise<TaskResult<TaskView>>;
 reconcile(taskId:string,jobId:string):Promise<TaskResult<TaskView>>;
 cancel(taskId:string):Promise<TaskResult<TaskView>>;
 retry(taskId:string,jobId:string):Promise<TaskResult<TaskView>>;
 review(taskId:string,jobId:string):Promise<TaskResult<ImageReview>>;
}
