import {snapshotReferences} from '../shared/domain';
import {localChannel,type LocalAgentTasks,type PreparedTask,type TaskScope,type AssetRef,type TaskGrant,type TaskView,type TaskResult} from '../shared/global-agent-g3';
import type {Job,Snapshot} from '../shared/types';
import type {Store} from './store';
import type {createLocalQueue} from './global-agent-g3-queue';
import {authorize,requireTask,sameScope,TaskFault} from './global-agent-g3-policy';

interface PlanInput {taskId:string;snapshots:Snapshot[];assetRefs:AssetRef[];unitCost:number|null}
interface Dependencies {
 db:Store;queue:ReturnType<typeof createLocalQueue>;getScope():TaskScope;
 getPlan():Promise<PlanInput>;getGrant(taskId:string):TaskGrant|null;now?:()=>number;
}
interface Entry {jobId:string;shotId:string;attempt:number;submitted?:string}
interface Ledger {prepared:PreparedTask;grant:TaskGrant;entries:Entry[];stopped:boolean;revision:number}

const prefix='agent-g3:task:';
const key=(taskId:string)=>prefix+taskId;
async function result<T>(run:()=>Promise<T>):Promise<TaskResult<T>>{
 try{return {ok:true,value:await run()}}catch(e){return {ok:false,reason:e instanceof TaskFault?e.reason:'UNKNOWN'}}
}
async function digest(value:unknown){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return [...new Uint8Array(bytes)].map(i=>i.toString(16).padStart(2,'0')).join('');
}
/** The only transport paired with this host is a synthetic bridge in a dedicated database. */
export function createTaskHost(d:Dependencies):LocalAgentTasks&{beforeSubmit(nativeId:string):Promise<void>}{
 const now=d.now??Date.now;
 async function prepare(){
  const scope=structuredClone(d.getScope());
  const {taskId,snapshots,assetRefs,unitCost}=structuredClone(await d.getPlan());
  const first=snapshots[0]?.storyboard;
  requireTask(taskId&&first&&snapshots.length>=1&&snapshots.length<=9,'BLOCKED_MAPPING');
  requireTask(typeof unitCost==='number'&&Number.isSafeInteger(unitCost)&&unitCost>=0,'BLOCKED_MAPPING');
  const shots=snapshots.map(s=>{
   const b=s.storyboard;
   requireTask(b&&first.planId===b.planId&&first.revision===b.revision&&b.total===snapshots.length&&s.count===b.total&&(s.provider??'codex')==='codex','BLOCKED_MAPPING');
   return {id:b.shot.id,purpose:b.shot.purpose,ratio:s.ratio,referenceIds:snapshotReferences(s)};
  });
  requireTask(new Set(shots.map(s=>s.id)).size===shots.length,'BLOCKED_MAPPING');
  const referenced=new Set(shots.flatMap(s=>s.referenceIds));
  requireTask(assetRefs.length===referenced.size&&new Set(assetRefs.map(r=>r.id)).size===assetRefs.length&&assetRefs.every(r=>referenced.has(r.id)&&/^[a-f0-9]{64}$/.test(r.revision)),'DENIED');
  const prepared:PreparedTask={taskId,scope,plan:{id:first.planId,revision:first.revision,digest:await digest({snapshots,assetRefs,unitCost})},assetRefs,unitCost,unit:'local-unit',channel:localChannel,shots};
  requireTask(sameScope(scope,d.getScope()),'STALE');
  return {prepared,snapshots};
 }
 async function ledger(id:string){
  const l=(await d.db.get('meta',key(id)))?.value as Ledger|undefined;
  requireTask(l,'NOT_FOUND');requireTask(sameScope(l.prepared.scope,d.getScope()),'DENIED');return l;
 }
 function permission(l:Ledger,action:TaskGrant['actions'][number],count=l.entries.length){
  // Both the original grant and current authority bound every subsequent action.
  authorize(l.prepared,l.grant,d.getScope(),now(),action,count);
  return authorize(l.prepared,d.getGrant(l.prepared.taskId),d.getScope(),now(),action,count);
 }
 async function read(id:string):Promise<TaskView>{
  const l=await ledger(id),p=l.prepared;
  const attempts=await Promise.all(l.entries.map(async e=>{
   const j=await d.db.get('jobs',e.jobId);requireTask(j,'UNKNOWN');
   return {jobId:j.id,shotId:e.shotId,attempt:e.attempt,ratio:j.snapshot.ratio,referenceIds:snapshotReferences(j.snapshot),status:j.status,stage:j.stage,originalChannelId:j.nativeId,resultIds:j.resultIds};
  }));
  requireTask(sameScope(p.scope,d.getScope()),'DENIED');
  return {taskId:id,plan:p.plan,channel:p.channel,unit:p.unit,reservedUnits:l.entries.length*p.unitCost,submittedUnits:l.entries.filter(e=>e.submitted).length*p.unitCost,maxAttempts:l.grant.maxAttempts,maxOutputs:l.grant.maxOutputs,maxExtraOutputs:l.grant.maxExtraOutputs??0,costCeiling:l.grant.costCeiling,stopRequested:l.stopped,attempts};
 }
 function bind(id:string,expected:Ledger|undefined,next:Ledger,action:'generate'|'retry'){
  return (jobs:readonly Job[])=>[{
   table:'meta' as const,id:key(id),update:(row:{value:Ledger}|undefined)=>{
    requireTask(row?.value.revision===expected?.revision,'STALE');
    requireTask(!next.stopped,'DENIED');
    const entries=[...next.entries];
    for(const j of jobs){
     const shotId=j.snapshot.storyboard?.shot.id;requireTask(shotId&&next.prepared.shots.some(s=>s.id===shotId),'STALE');
     entries.push({jobId:j.id,shotId,attempt:1+entries.filter(e=>e.shotId===shotId).length});
    }
    permission(next,action,entries.length);
    return {id:key(id),value:{...next,entries,revision:next.revision+1}};
   }
  }];
 }
 return {
  prepare:()=>result(async()=>(await prepare()).prepared),
  start:id=>result(async()=>{
   if(await d.db.get('meta',key(id)))return read(id);
   const {prepared:p,snapshots}=await prepare();requireTask(id===p.taskId,'DENIED');
   const grant=structuredClone(authorize(p,d.getGrant(id),d.getScope(),now(),'generate',snapshots.length));
   const l:Ledger={prepared:p,grant,entries:[],stopped:false,revision:0};
   try{await d.queue.enqueue(snapshots,bind(id,undefined,l,'generate'))}
   catch(e){if(!await d.db.get('meta',key(id)))throw e}
   return read(id);
  }),
  read:id=>result(()=>read(id)),
  retry:(id,jobId)=>result(async()=>{
   const l=await ledger(id);requireTask(!l.stopped,'DENIED');
   const e=l.entries.find(e=>e.jobId===jobId);requireTask(e,'DENIED');
   requireTask(!l.entries.some(v=>v.shotId===e.shotId&&v.attempt>e.attempt),'STALE');
   permission(l,'retry',l.entries.length+1);
   const original=await d.db.get('jobs',jobId);requireTask(original?.status==='failed','DENIED');
   if(original.nativeId){
    const remote=await d.queue.readOriginal(original.nativeId);
    requireTask(remote.id===original.nativeId&&remote.state==='failed','UNKNOWN');
   }
   const refreshed=await prepare();requireTask(refreshed.prepared.plan.digest===l.prepared.plan.digest,'STALE');
   await d.queue.enqueue([original.snapshot],bind(id,l,l,'retry'));return read(id);
  }),
  reconcile:(id,jobId)=>result(async()=>{
   const l=await ledger(id);requireTask(l.entries.some(e=>e.jobId===jobId),'DENIED');
   const j=await d.db.get('jobs',jobId);requireTask(j,'NOT_FOUND');
   if(j.status==='interrupted'&&j.nativeId)await d.queue.reconcile(jobId);
   return read(id);
  }),
  cancel:id=>result(async()=>{
   const l=await ledger(id);
   const row=await d.db.mutate('meta',key(id),old=>{
    const current=old?.value as Ledger;requireTask(current&&sameScope(current.prepared.scope,d.getScope()),'DENIED');
    return {id:key(id),value:{...current,stopped:true,revision:current.revision+1}};
   });
   for(const e of (row.value as Ledger).entries)await d.queue.cancel(e.jobId);
   return read(l.prepared.taskId);
  }),
  review:(id,jobId)=>result(async()=>{
   const l=await ledger(id);permission(l,'review');
   const e=l.entries.find(e=>e.jobId===jobId);requireTask(e,'DENIED');
   const j=await d.db.get('jobs',jobId);requireTask(j?.status==='done'&&j.resultIds.length===1,'NO_IMAGE');
   const asset=await d.db.asset(j.resultIds[0]);
   const creation=asset?.creationId&&await d.db.get('creations',asset.creationId);
   requireTask(asset&&creation&&creation.jobId===j.id&&creation.assetId===asset.id&&creation.snapshot.storyboard?.shot.id===e.shotId,'NO_IMAGE');
   let bitmap:ImageBitmap;
   try{bitmap=await createImageBitmap(asset.blob)}catch{throw new TaskFault('NO_IMAGE')}
   try{
    const {width,height}=bitmap;
    const ctx=new OffscreenCanvas(1,1).getContext('2d');requireTask(ctx,'BLOCKED_MAPPING');
    ctx.drawImage(bitmap,Math.floor(width/2),Math.floor(height/2),1,1,0,0,1,1);
    const centerRGB=Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3));
    permission(l,'review');
    const {purpose,focus,continuity}=creation.snapshot.storyboard.shot;
    return {jobId,shotId:e.shotId,assetId:asset.id,width,height,centerRGB,planCriteria:{purpose,focus,continuity},decision:'needs-human-review' as const,unknowns:['人物身份、造型与画面审美需查看实际成片']};
   }finally{bitmap.close()}
  }),
  async beforeSubmit(nativeId){
   // The original manager has persisted its channel ID before this boundary.
   const j=(await d.db.all('jobs')).find(job=>job.nativeId===nativeId);
   requireTask(j,'DENIED');
   const rows=await d.db.all('meta');
   const record=rows.find(r=>r.id.startsWith(prefix)&&(r.value as Ledger).entries.some(e=>e.jobId===j.id));
   requireTask(record,'DENIED');
   const currentPlan=await prepare();
   await d.db.mutate('meta',record.id,old=>{
    const l=old?.value as Ledger;
    requireTask(l&&!l.stopped&&currentPlan.prepared.plan.digest===l.prepared.plan.digest,'STALE');
    const e=l.entries.find(e=>e.jobId===j.id);requireTask(e&&!e.submitted,'DENIED');
    permission(l,e.attempt===1?'generate':'retry');
    e.submitted=nativeId;l.revision++;
    return {id:record.id,value:l};
   });
  }
 };
}
