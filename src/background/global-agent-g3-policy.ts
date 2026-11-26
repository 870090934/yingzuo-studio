import {localChannel,type PreparedTask,type TaskGrant,type TaskReason,type TaskScope} from '../shared/global-agent-g3';

export class TaskFault extends Error {constructor(readonly reason:TaskReason){super(reason)}}
export function requireTask(condition:unknown,reason:TaskReason):asserts condition {if(!condition)throw new TaskFault(reason)}
const natural=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export const sameScope=(a:TaskScope,b:TaskScope)=>a.workspaceId===b.workspaceId&&a.sessionId===b.sessionId&&a.revision===b.revision;
export function authorize(p:PreparedTask,g:TaskGrant|null,scope:TaskScope,now:number,action:TaskGrant['actions'][number],total:number):TaskGrant {
 requireTask(g&&sameScope(g.scope,scope)&&sameScope(scope,p.scope)&&g.taskId===p.taskId,'DENIED');
 requireTask(Number.isSafeInteger(g.expiresAt)&&g.expiresAt>now&&g.actions.includes(action),'DENIED');
 requireTask(g.channel===localChannel&&g.unit==='local-unit'&&g.plan.id===p.plan.id&&g.plan.revision===p.plan.revision&&g.plan.digest===p.plan.digest,'STALE');
 requireTask(g.assets.length===p.assetRefs.length&&g.assets.every((r,i)=>r.id===p.assetRefs[i].id&&r.revision===p.assetRefs[i].revision),'DENIED');
 const extra=g.maxExtraOutputs??0;
 requireTask([total,p.unitCost,g.maxAttempts,g.maxOutputs,g.costCeiling,extra].every(natural)&&total>=p.shots.length,'LIMIT');
 requireTask(total<=g.maxAttempts&&total<=g.maxOutputs&&total-p.shots.length<=extra&&Number.isSafeInteger(total*p.unitCost)&&total*p.unitCost<=g.costCeiling,'LIMIT');
 return g;
}
