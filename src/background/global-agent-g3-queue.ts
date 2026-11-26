import {JobManager,type JobBridge} from './jobs';
import type {Store} from './store';
import type {Job,Preferences,Snapshot} from '../shared/types';

/** Local fixture only. Web and external API transports have no binding here. */
export function createLocalQueue(db:Store,prefs:()=>Promise<Preferences>,bridge:JobBridge){
 const manager=new JobManager(db,bridge,prefs);
 return {
  async enqueue(snapshots:readonly Snapshot[],bind:(jobs:readonly Job[])=>Parameters<Store['write']>[0]){
   if(snapshots.some(snapshot=>(snapshot.provider??'codex')!=='codex'))throw Error('隔离队列只支持本地合成通道');
   return manager.createBoundShots(snapshots,bind);
  },
  reconcile:(jobId:string)=>manager.reconcile(jobId),
  readOriginal:(nativeId:string)=>bridge.query(nativeId,true),
  cancel:(jobId:string)=>manager.cancel(jobId)
 };
}
