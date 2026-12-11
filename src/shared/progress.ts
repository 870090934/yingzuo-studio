import type {Job,ProgressPhase} from './types';

export type JobStageUpdate=Pick<Job,'id'|'status'|'stage'|'updatedAt'>;
type ProgressJob=Pick<Job,'status'|'stage'|'createdAt'|'updatedAt'|'startedAt'|'finishedAt'|'phaseStartedAt'|'progressPhase'|
 'nativeId'|'nativeReverseId'|'kind'|'waitingForService'>;

const phaseNames:Record<ProgressPhase,string>={loading:'读取图片',reversing:'反推',generating:'生成',saving:'保存图片'};
/** UI estimate, not a provider-reported percentage. Completion is based only on persisted job state. */
export function jobProgress<T extends ProgressJob>(job:T,now=Date.now()):{value:number;estimated:boolean;label:string;phase:string;elapsedMs:number}{
 const stopped=['done','failed','cancelled','interrupted'].includes(job.status);
 const end=stopped?(job.finishedAt??job.updatedAt):now;
 const elapsedMs=Math.max(0,end-(job.startedAt??job.createdAt));
 if(job.status==='done')return {value:100,estimated:false,label:'100%',phase:'已完成',elapsedMs};
 if(job.status==='queued')return {value:0,estimated:false,label:'等待启动',phase:job.stage||'等待启动',elapsedMs:0};
 if(stopped&&!job.startedAt&&!job.progressPhase&&!job.nativeId&&!job.nativeReverseId)return {value:0,estimated:false,label:'未开始',phase:job.stage||'未开始',elapsedMs:0};
 const phase:ProgressPhase=job.progressPhase??(job.status==='reversing'||job.nativeReverseId&&!job.nativeId?'reversing':job.status==='generating'||job.nativeId?'generating':'loading');
 const [start,ceiling,seconds]=phase==='loading'?[2,9,6]:phase==='reversing'?[10,job.kind==='reverse'?95:35,50]:phase==='generating'?[job.kind==='quick'?38:12,94,150]:[96,99,8];
 const phaseElapsed=job.waitingForService?0:Math.max(0,end-(job.phaseStartedAt??job.updatedAt));
 const value=Math.min(ceiling,Math.floor(start+(ceiling-start)*(1-Math.exp(-phaseElapsed/(seconds*1000)))));
 return {value,estimated:true,label:`约 ${value}%（估算）`,phase:job.waitingForService?'服务端等待':phaseNames[phase],elapsedMs};
}

export const jobStatusNames:Record<Job['status'],string>={queued:'排队',loading:'读取图片',reversing:'反推中',generating:'生成中',done:'已完成',failed:'失败',cancelled:'已取消',interrupted:'待核对'};
