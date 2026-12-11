import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {SeriesDependencies,retainsSeriesDependencyAsset} from '../src/background/series-dependencies';
import {seriesFinalRequest} from '../src/background/series-final';
import {Store} from '../src/background/store';
import {emptyStoryboardShot,freezeStoryboard} from '../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {SeriesFinalReview} from '../src/shared/series-final';
import type {SeriesDependencyCandidate,SeriesDependencyChoice,SeriesDependencyPreview,SeriesDependencyReceipt,SeriesDependencyView} from '../src/shared/series-dependencies';
import type {Job,Snapshot} from '../src/shared/types';

const document='tab-one';
async function fixture(){
 const db=new Store('dependencies-'+crypto.randomUUID());
 const base=newStoryboard(storyboardPresets[0]);
 let plan={...base,shots:[...base.shots.slice(0,3),{...emptyStoryboardShot(),purpose:'合成独立镜',camera:'半身中景'}]};
 const binding=()=>({planId:plan.id,planRevision:plan.revision});
 const frozen=freezeStoryboard(plan);
 const host=new SeriesDependencies(db,async()=>plan);
 const call=<T>(op:string,args:Record<string,unknown>={},tab=document)=>host.handle({op,...binding(),...args},tab) as Promise<T>;
 async function asset(id:string,index:number){
  const snapshot:Snapshot={mode:'prompt',count:frozen[index].total,ratio:'3:4',batch:'series',prompt:'合成',
   variables:{},preserve:[],storyboard:frozen[index]};
  const job:Job={id:'job-'+id,groupId:'group',nativeId:'attempt-'+id,kind:'generate',status:'done',stage:'已完成',
   index,createdAt:1,updatedAt:1,snapshot,resultIds:[id]};
  await db.put('jobs',job);
  await db.put('creations',{id:'creation-'+id,jobId:job.id,assetId:id,createdAt:1,snapshot,prompt:'合成'});
  const blob=new Blob([id],{type:'image/png'});
  await db.saveAsset({id,kind:'result',name:id,mime:blob.type,width:1,height:1,size:blob.size,
   creationId:'creation-'+id,createdAt:1,favorite:false,tags:[],collection:'',blob,thumb:blob});
  return id;
 }
 async function choice(source:number,target:number,assetId?:string):Promise<SeriesDependencyChoice>{
  const sourceShotId=plan.shots[source].id,targetShotId=plan.shots[target].id;
  if(!assetId)return {action:'bind',sourceShotId,targetShotId};
  const rows=await call<SeriesDependencyCandidate[]>('candidates',{sourceShotId});
  const candidate=rows.find(row=>row.assetId===assetId)!;
  return {action:'bind',sourceShotId,targetShotId,candidate:{creationId:candidate.creationId,creationVersion:candidate.creationVersion}};
 }
 const preview=(choice:SeriesDependencyChoice,expectedRevision:number,tab?:string)=>
  call<SeriesDependencyPreview>('preview',{choice,expectedRevision},tab);
 const confirm=(p:SeriesDependencyPreview,operationId:string,tab?:string)=>
  call<SeriesDependencyReceipt>('confirm',{token:p.token,operationId},tab);
 async function selectFormal(assetId:string){
  const identity={planId:plan.id,shotId:frozen[0].shot.id,creationId:'creation-'+assetId};
  const current=await seriesFinalRequest(db,{op:'read',...identity}) as SeriesFinalReview;
  return seriesFinalRequest(db,{op:'select',...identity,creationVersion:current.candidate!.creationVersion,
   expectedReviewRevision:current.reviewRevision,requestId:'formal-'+assetId});
 }
 return {db,host,asset,call,choice,preview,confirm,selectFormal,get plan(){return plan;},
  update:(shots:typeof plan.shots)=>{plan={...plan,revision:plan.revision+1,shots};}};
}

test('P08 exact series candidates, explicit rebind and old formal replacement retain independent evidence',async()=>{
 const f=await fixture();
 try {
  const a=await f.asset('candidate-a',0),b=await f.asset('candidate-b',0),mid=await f.asset('candidate-mid',1);
  await f.selectFormal(a);
  const choose=await f.choice(0,1,a);
  const before=await f.db.all('meta');
  const p=await f.preview(choose,0);
  assert.equal(p.after?.candidate?.attemptId,'attempt-'+a);
  assert.deepEqual(await f.db.all('meta'),before);
  await assert.rejects(f.confirm(p,'other-tab','unrelated'),{code:'SERIES_DEPENDENCY_STALE'});
  const first=await f.confirm(p,'bind-original');
  assert.deepEqual(await f.confirm(p,'bind-original'),first);
  await f.selectFormal(b);
  const view=()=>f.call<SeriesDependencyView>('read');
  assert.equal((await view()).edges[0].edge.candidate?.assetId,a);
  const p2=await f.preview(await f.choice(1,2,mid),1);
  await f.confirm(p2,'bind-next');
  assert.deepEqual((await view()).shots.map(row=>row.state),['independent','local-ready','local-ready','independent']);
  await assert.rejects(f.host.assertDispatch(f.plan,[f.plan.shots[2].id]),{code:'SERIES_DEPENDENCY_ADAPTER'});
  await f.host.assertDispatch(f.plan,[f.plan.shots[3].id]);
  const row=(await f.db.get('assets',a))!;
  await f.db.put('assets',{...row,deletedAt:15});
  assert.deepEqual((await view()).shots.map(row=>row.state),['independent','waiting','waiting','independent']);
  assert.deepEqual((await view()).edges.map(row=>row.reason),['candidate-unavailable','upstream-waiting']);
  const replacement=await f.preview(await f.choice(0,1,b),2);
  assert.equal(replacement.before?.candidate?.assetId,a);
  assert.equal(replacement.after?.candidate?.assetId,b);
  const saved=await f.confirm(replacement,'explicit-rebind');
  assert.equal(saved.before?.anchorId,saved.after?.anchorId);
  assert.equal(saved.after?.revision,2);
  assert.deepEqual(await f.call('check',{operationId:'explicit-rebind'},'tab-two'),saved);
  assert.equal(retainsSeriesDependencyAsset(await f.db.all('meta'),a),true);
  assert.equal(retainsSeriesDependencyAsset(await f.db.all('meta'),b),true);
 } finally {await f.db.close();}
});

test('P08 waits for unbound predecessor, rejects cycles and stale, locked or changed source writes',async()=>{
 const f=await fixture();
 try {
  const a=await f.asset('candidate-a',0);
  const p=await f.preview(await f.choice(0,1),0);
  const conflict=await f.preview(await f.choice(0,2),0,'tab-two');
  await f.confirm(p,'first');
  await assert.rejects(f.confirm(conflict,'too-late','tab-two'),{code:'SERIES_DEPENDENCY_STALE'});
  const reading=await f.call<SeriesDependencyView>('read');
  assert.equal(reading.edges[0].reason,'anchor-required');
  assert.equal(reading.shots[1].canDispatch,false);
  await assert.rejects(f.preview(await f.choice(1,0),1),{code:'SERIES_DEPENDENCY_CYCLE'});
  const locked=f.plan.shots.map((shot,index)=>index===2?{...shot,locked:true as const}:shot);
  f.update(locked);
  await assert.rejects(f.preview(await f.choice(0,2,a),1),{code:'SERIES_DEPENDENCY_LOCKED'});
  const pending=await f.preview(await f.choice(0,1,a),1);
  const originalWrite=f.db.write.bind(f.db);
  const image=(await f.db.get('images',a))!;
  f.db.write=async(operations,...options)=>{
   f.db.write=originalWrite;
   await f.db.put('images',{...image,blob:new Blob(['changed'],{type:'image/png'})});
   return originalWrite(operations,...options);
  };
  await assert.rejects(f.confirm(pending,'changed-bytes'),{code:'SERIES_DEPENDENCY_CANDIDATE'});
  assert.equal(await f.call('check',{operationId:'changed-bytes'}),null);
  assert.equal((await f.call<SeriesDependencyView>('read')).revision,1);
  const removing=await f.preview({...await f.choice(0,1),action:'remove'},1);
  await f.confirm(removing,'unbind-explicitly');
  await f.host.assertDispatch(f.plan);
 } finally {await f.db.close();}
});
