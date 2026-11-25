import {ACTIVE_STATUSES} from './domain';
import type {Job} from './types';

// A progress update must not reorder cards; only enqueue/retry changes this timestamp.
const queueTime=(job:Job)=>[job.queuedAt,job.startedAt,job.createdAt].find(time=>typeof time==='number'&&Number.isFinite(time))??0;
export const unfinishedJob=(job:Job)=>ACTIVE_STATUSES.has(job.status)||job.status==='interrupted';
const queuePriority=(job:Job)=>ACTIVE_STATUSES.has(job.status)?2:job.status==='interrupted'?1:0;
export function compareQueueJobs(a:Job,b:Job):number {
 return queuePriority(b)-queuePriority(a)
  ||queueTime(b)-queueTime(a)||a.index-b.index||a.id.localeCompare(b.id);
}
