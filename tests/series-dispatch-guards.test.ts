import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';
import {seriesDependencyPlanPrefix} from '../src/background/series-dependencies';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import {freezeStoryboard} from '../src/shared/storyboard';
import type {Snapshot} from '../src/shared/types';

test('a dependency inserted after P06 selection but before the actual queue write blocks only the dependent shot',async()=>{
 const name='series-dispatch-'+crypto.randomUUID(),db=new Store(name),other=new Store(name);
 const plan=newStoryboard(storyboardPresets[0]);
 const shots=freezeStoryboard(plan).map((storyboard):Snapshot=>({storyboard,mode:'prompt',batch:'series',ratio:'3:4',count:storyboard.total,
  prompt:'合成',preserve:[],variables:{},inputs:{recipe:true,source:false,identity:false,decompose:false,white:false}}));
 const manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS);
 const original=db.write.bind(db),receipt='synthetic-receipt';
 db.write=async(ops,...rest)=>{
  db.write=original;
  await other.put('meta',{id:seriesDependencyPlanPrefix+plan.id,value:{revision:1,edges:[
   {sourceShotId:shots[0].storyboard!.shot.id,targetShotId:shots[1].storyboard!.shot.id,purpose:'continuity',anchorId:'fixture',revision:1}]}});
  return original(ops,...rest);
 };
 try{
  await assert.rejects(manager.createBoundShots(shots,()=>[{table:'meta',value:{id:receipt,value:'applied'}}]),/后继镜/);
  assert.equal((await db.all('jobs')).length,0);assert.equal(await db.get('meta',receipt),undefined);
  const jobs=await manager.createBoundShots(shots.slice(0,1),()=>[]);
  assert.equal(jobs.length,1);assert.equal(jobs[0].snapshot.storyboard?.shot.id,plan.shots[0].id);
  // The isolated bridge has no native endpoint. Let the one allowed job settle before closing its database.
  await new Promise<void>((resolve,reject)=>{
   const deadline=Date.now()+5000;
   async function poll(){
    const job=await db.get('jobs',jobs[0].id);
    if(job&&['failed','interrupted','done'].includes(job.status))return resolve();
    if(Date.now()>deadline)return reject(Error('隔离任务未终止'));
    setTimeout(()=>void poll().catch(reject),10);
   }
   void poll().catch(reject);
  });
 }finally{await db.close();await other.close();}
});
