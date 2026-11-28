import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {categoryIdentity} from '../src/shared/category-reverse-actions';
import {categoryGrantId,categoryMaterialKey,type CategoryMaterial} from '../src/background/category-reverse-actions';
import {lookDraftId} from '../src/background/look-draft';
import {digest} from '../src/background/look-owners';
import {Store,TABLES} from '../src/background/store';
import {seriesFinalRequest} from '../src/background/series-final';
import {ArchivedReferencesError} from '../src/shared/archived-references';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {SeriesFinalReview} from '../src/shared/series-final';
import {freezeStoryboard} from '../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {Asset,Creation,Job,Snapshot} from '../src/shared/types';

const image=new Blob([Buffer.from(
 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQCVgAAAGAAQUSaopEAAAAAElFTkSuQmCC','base64',
)],{type:'image/png'});
const snapshot:Snapshot={mode:'prompt',batch:'variants',ratio:'auto',prompt:'合成静物',count:1,variables:{},preserve:[]};
const job:Job={id:'job-old',groupId:'group-old',kind:'generate',status:'done',stage:'done',snapshot,index:0,createdAt:1,updatedAt:1,resultIds:['result']};
const creation:Creation={id:'work-old',assetId:'result',jobId:job.id,createdAt:1,snapshot,prompt:snapshot.prompt,actualReferenceIds:[]};
const legacy={prefs:DEFAULT_PREFS};
const archiveNote={version:7,note:'沿用未识别的历史字段'};
const isArchivedError=(code:ArchivedReferencesError['code'])=>(error:unknown)=>
 error instanceof ArchivedReferencesError&&error.code===code&&/归档参考/.test(error.message);

function database(t:TestContext,name=crypto.randomUUID()){
 const db=new Store(name);
 t.after(()=>db.close());
 return db;
}

function asset(id:string,extra:Partial<Asset>={}):Asset{
 return {id,name:id,kind:'source',mime:image.type,width:1,height:1,size:image.size,
  blob:image,thumb:image,createdAt:1,favorite:false,tags:[],collection:'',...extra};
}

function invalidWork(actualReferenceIds:unknown){
 return {...creation,actualReferenceIds,archiveNote};
}

async function state(db:Store){
 const rows=await Promise.all(TABLES.map(table=>db.all(table)));
 const images=await Promise.all((await db.all('images')).map(async({id,blob,thumb})=>
  [id,Buffer.from(await blob.arrayBuffer()),Buffer.from(await thumb.arrayBuffer())]));
 return {rows,images};
}

async function seedArchive(db:Store,references:string[]){
 await db.saveAsset(asset('ref-first'));
 await db.saveAsset(asset('ref-second'));
 await db.saveAsset(asset('result',{kind:'result',creationId:creation.id}));
 await db.put('jobs',job);
 await db.write([{table:'creations',value:{...creation,actualReferenceIds:references,archiveNote}}]);
}

async function addClassifiedText(db:Store){
 const material:CategoryMaterial={outputId:'label',outputRevision:1,outputSetId:'out',track:'text',categoryId:'makeup',
  sourceId:'ref-first',sourceRevision:1,callId:'call',attemptId:'attempt',digest:await digest('合成观察'),
  originalText:'合成观察',listed:true,revision:1,grantRevision:1};
 await db.put('meta',{id:categoryMaterialKey(material.outputId,1),value:material});
 await db.put('meta',{id:categoryGrantId(material.outputId),value:{
  outputId:material.outputId,outputRevision:1,sourceId:material.sourceId,sourceRevision:1,grantRevision:1,scopes:['archiveExport'],
  bodyRights:{identity:categoryIdentity(material),digest:material.digest,purposes:['save-with-asset']},
 }});
}

function withArchiveField(backup:Uint8Array,update:(row:Record<string,unknown>)=>void){
 const files=unzipSync(backup);
 const manifest=JSON.parse(strFromU8(files['manifest.json']));
 update(manifest.creations[0]);
 files['manifest.json']=strToU8(JSON.stringify(manifest));
 return zipSync(files);
}

test('purge gives stable legacy reference errors before other retention reasons, after target checks',async t=>{
 const db=database(t);
 await seedArchive(db,[]);
 await db.saveAsset(asset('recycled',{deletedAt:2}));
 await db.saveAsset(asset('active'));
 await db.saveAsset({...asset('class-recycled',{deletedAt:2}),
  categoryReverseMaterial:{key:'local-classification',referenceOnly:false}} as Asset);
 const absent={...creation,archiveNote} as Partial<Creation>&{archiveNote:typeof archiveNote};
 delete absent.actualReferenceIds;
 const sparse=[,'ref-first'];
 const variants=[
  [absent,'ARCHIVED_REFERENCES_UNKNOWN'],
  [invalidWork(undefined),'ARCHIVED_REFERENCES_UNKNOWN'],
  ...[null,0,'ref-first',sparse,[undefined],[2],[''],['a/b'],['x'.repeat(101)]].map(value=>
   [invalidWork(value),'ARCHIVED_REFERENCES_INVALID'] as const),
 ] as const;
 const selected={draft:{sourceId:'recycled'},prefs:DEFAULT_PREFS};
 for(const [row,code] of variants){
  await db.write([{table:'creations',value:row}]);
  const before=await state(db);
  await assert.rejects(db.write(await prepareAssetPurge(db,'recycled',selected)),isArchivedError(code));
  assert.deepEqual(await state(db),before);
 }
 await assert.rejects(prepareAssetPurge(db,'active',legacy),/先移入回收站/);
 await assert.rejects(prepareAssetPurge(db,'class-recycled',legacy),/分类素材/);
 const stalePurge=await prepareAssetPurge(db,'recycled',legacy);
 await db.saveAsset(asset('recycled'));
 await assert.rejects(db.write(stalePurge),/已变化/);
 await db.saveAsset(asset('recycled',{deletedAt:2}));

 await db.write([{table:'creations',value:{...creation,actualReferenceIds:['recycled'],archiveNote}}]);
 const before=await state(db);
 await assert.rejects(db.write(await prepareAssetPurge(db,'recycled',legacy)),/仍被.*引用/);
 assert.deepEqual(await state(db),before);
 await db.write([{table:'creations',value:{...creation,archiveNote}}]);
 await db.write(await prepareAssetPurge(db,'recycled',legacy));
 assert.equal(await db.get('assets','recycled'),undefined);
 assert.equal(await db.get('images','recycled'),undefined);
 assert.deepEqual(await db.get('creations',creation.id),{...creation,archiveNote});
});

test('purge rechecks a legacy reference change committed by another connection',async t=>{
 const name=crypto.randomUUID(),db=database(t,name),peer=database(t,name);
 await seedArchive(db,[]);
 await db.saveAsset(asset('recycled',{deletedAt:2}));
 const purge=await prepareAssetPurge(db,'recycled',legacy);
 await peer.write([{table:'creations',value:invalidWork(undefined)}]);
 const before=await state(db);
 await assert.rejects(db.write(purge),isArchivedError('ARCHIVED_REFERENCES_UNKNOWN'));
 assert.deepEqual(await state(db),before);
});

test('read, keep and copy reject malformed v1 and v2 ZIP fields before altering any stored data',async t=>{
 const source=database(t),target=database(t);
 await seedArchive(source,[]);
 await seedArchive(target,['ref-second']);
 await target.put('meta',{id:lookDraftId,value:{revision:7,draft:{sourceId:'ref-second'},prefs:DEFAULT_PREFS}});
 await target.put('meta',{id:'historical-receipt',value:{ref:'ref-second'}});
 const before=await state(target);
 for(const schema of [1,2]){
  if(schema===2)await addClassifiedText(source);
  const valid=await exportBackup(source,DEFAULT_PREFS);
  assert.equal((await readBackup(valid)).manifest.schema,schema);
  for(const [known,value] of [[false,undefined],[true,null],[true,'ref-first'],[true,[0]],[true,['a/b']]] as const){
   const archive=withArchiveField(valid,row=>{
    if(known)row.actualReferenceIds=value;
    else delete row.actualReferenceIds;
   });
   const original=archive.slice();
   const code=known?'BACKUP_ARCHIVED_REFERENCES_INVALID':'BACKUP_ARCHIVED_REFERENCES_UNKNOWN';
   await assert.rejects(readBackup(archive),isArchivedError(code));
   for(const policy of ['keep','copy'] as const){
    await assert.rejects(importBackup(target,archive,policy,true),isArchivedError(code));
    assert.deepEqual(await state(target),before);
   }
   assert.deepEqual(archive,original);
  }
  const fallback=database(t);
  await importBackup(fallback,valid,'keep');
  const copied=await importBackup(fallback,valid,'copy');
  assert.equal(copied.counts.creations,1);
  for(const row of await fallback.all('creations')){
   assert.deepEqual(row.actualReferenceIds,[]);
   assert.deepEqual((row as Creation&{archiveNote:unknown}).archiveNote,archiveNote);
  }
 }
});

test('full export checks legacy shape and reference closure while a valid card selection stays readable',async t=>{
 const db=database(t);
 await seedArchive(db,[]);
 await db.put('cards',{id:'card-local',name:'本地测试卡',description:'',tags:[],sourceIds:['ref-first'],
  mainSourceId:'ref-first',versions:[],createdAt:1,updatedAt:1});
 for(const [value,code] of [[undefined,'BACKUP_ARCHIVED_REFERENCES_UNKNOWN'],[null,'BACKUP_ARCHIVED_REFERENCES_INVALID'],
  [[,'ref-first'],'BACKUP_ARCHIVED_REFERENCES_INVALID']] as const){
  await db.write([{table:'creations',value:invalidWork(value)}]);
  const before=await state(db);
  await assert.rejects(exportBackup(db,DEFAULT_PREFS),isArchivedError(code));
  const {manifest}=await readBackup(await exportBackup(db,DEFAULT_PREFS,{type:'card',id:'card-local'}));
  assert.deepEqual(manifest.creations,[]);
  assert.deepEqual(manifest.assets.map(row=>row.id),['ref-first']);
  assert.deepEqual(await state(db),before);
 }
 await db.write([{table:'creations',value:invalidWork(['missing-ref'])}]);
 await assert.rejects(exportBackup(db,DEFAULT_PREFS),/丢失的图片引用/);
});

test('export refuses a newly unknown closure observed after the image read began',async t=>{
 const name=crypto.randomUUID(),db=database(t,name),peer=database(t,name);
 await seedArchive(db,['ref-first']);
 const read=db.get.bind(db);
 let intervened=false;
 db.get=async(table,id)=>{
  const value=await read(table,id);
  if(table==='images'&&!intervened){
   intervened=true;
   await peer.write([{table:'creations',value:invalidWork(undefined)}]);
  }
  return value;
 };
 await assert.rejects(exportBackup(db,DEFAULT_PREFS),isArchivedError('BACKUP_ARCHIVED_REFERENCES_UNKNOWN'));
 assert(intervened);
 assert.equal((await db.get('creations',creation.id))?.actualReferenceIds,undefined);
 assert(await db.get('images','ref-first'));
});

test('valid keep and copy preserve opaque fields and remap each archived reference in its original order',async t=>{
 const source=database(t),target=database(t);
 await seedArchive(source,['ref-second','ref-first','ref-second']);
 await target.saveAsset(asset('ref-first'));
 const archive=await exportBackup(source,DEFAULT_PREFS);
 await importBackup(target,archive,'keep');
 const restored=(await target.get('creations',creation.id))!;
 assert.deepEqual(restored.actualReferenceIds,['ref-second','ref-first','ref-second']);
 await importBackup(target,archive,'copy');
 const copied=(await target.all('creations')).find(row=>row.id!==creation.id)!;
 const copiedIds=copied.actualReferenceIds,restoredIds=restored.actualReferenceIds;
 assert(Array.isArray(copiedIds)&&Array.isArray(restoredIds));
 const refs=await Promise.all(copiedIds.map(id=>target.get('assets',id)));
 assert.deepEqual(refs.map(row=>row?.name),['ref-second','ref-first','ref-second']);
 assert.equal(copiedIds[0],copiedIds[2]);
 assert(!copiedIds.some(id=>restoredIds.includes(id)));
 assert.deepEqual((copied as Creation&{archiveNote:unknown}).archiveNote,archiveNote);
});

test('restore races roll back archive writes and preserve later claims and existing content',async t=>{
 const origin=database(t);
 await seedArchive(origin,['ref-first']);
 const archive=await exportBackup(origin,DEFAULT_PREFS);
 for(const policy of ['keep','copy'] as const){
  const name=crypto.randomUUID(),db=database(t,name),peer=database(t,name);
  await db.put('meta',{id:'existing-receipt',value:{value:1}});
  if(policy==='keep')await db.saveAsset(asset('ref-first'));
  const write=db.write.bind(db);
  let expected:Awaited<ReturnType<typeof state>>|undefined;
  db.write=async (ops,awaitAbortEvidence)=>{
   if(policy==='keep'){
    await peer.saveAsset(asset('ref-first',{blob:new Blob(['peer image'])}));
   }else{
    await peer.write([{table:'creations',value:{...creation,prompt:'来自另一窗口'}}]);
   }
   expected=await state(peer);
   return write(ops,awaitAbortEvidence);
  };
  await assert.rejects(importBackup(db,archive,policy),/目标作品或归档参考已变化/);
  assert(expected);
  assert.deepEqual(await state(db),expected);
 }
});

test('a competing claim of the work image aborts ordinary v1 restore even with an explicit empty archived list',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 const archive=await exportBackup(source,DEFAULT_PREFS);
 for(const policy of ['keep','copy'] as const){
  const name=crypto.randomUUID(),target=database(t,name),peer=database(t,name);
  const write=target.write.bind(target);
  let expected:Awaited<ReturnType<typeof state>>|undefined;
  target.write=async (ops,awaitAbortEvidence)=>{
   // Only the Blob row was claimed, so a check on metadata alone would miss it.
   const competing=new Blob(['the other window owns these bytes']);
   await peer.put('images',{id:creation.assetId,blob:competing,thumb:competing});
   expected=await state(peer);
   return write(ops,awaitAbortEvidence);
  };
  await assert.rejects(importBackup(target,archive,policy),/目标作品或归档参考已变化/);
  assert(expected);
  assert.deepEqual(await state(target),expected);
 }
});

test('keep refuses to attach a restored work to identical bytes already owned by another work',async t=>{
 const source=database(t),target=database(t);
 await seedArchive(source,[]);
 const archive=await exportBackup(source,DEFAULT_PREFS);
 await target.saveAsset(asset(creation.assetId,{kind:'result',creationId:'already-owns-image'}));
 const before=await state(target);
 await assert.rejects(importBackup(target,archive,'keep'),/目标作品或归档参考已变化/);
 assert.deepEqual(await state(target),before);
});

test('keep binds a restored child only to the same historical parent, preserving unrelated parent fields',async t=>{
 const source=database(t);
 const name=crypto.randomUUID(),target=database(t,name),peer=database(t,name);
 await seedArchive(source,['ref-first']);
 const childJob={...job,id:'job-child',resultIds:['result-child']};
 const child={...creation,id:'work-child',jobId:childJob.id,assetId:'result-child',parentId:creation.id};
 await source.saveAsset(asset(child.assetId,{kind:'result',creationId:child.id}));
 await source.put('jobs',childJob);
 await source.put('creations',child);
 const archive=await exportBackup(source,DEFAULT_PREFS);
 const matchingParent={...creation,actualReferenceIds:['ref-first'],archiveNote:{name:'保留本地附加字段'}};
 const conflictingParent={...matchingParent,actualReferenceIds:['ref-second']};
 await target.write([{table:'creations',value:matchingParent}]);
 const write=target.write.bind(target);
 let expected:Awaited<ReturnType<typeof state>>|undefined;
 target.write=async (ops,awaitAbortEvidence)=>{
  await peer.write([{table:'creations',value:conflictingParent}]);
  expected=await state(peer);
  return write(ops,awaitAbortEvidence);
 };
 await assert.rejects(importBackup(target,archive,'keep'),/目标作品或归档参考已变化/);
 assert(expected);
 assert.deepEqual(await state(target),expected);
 target.write=write;
 await target.write([{table:'creations',value:matchingParent}]);
 await importBackup(target,archive,'keep');
 assert.deepEqual(await target.get('creations',matchingParent.id),matchingParent);
 assert.equal((await target.get('creations',child.id))?.parentId,matchingParent.id);
 assert(await target.get('images',matchingParent.assetId));
});

test('ordinary v1 and v2 restore reject concurrent claims of the actual work job, including copy remapping',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 await source.put('jobs',{...job,nativeId:'archive-original-attempt'});
 for(const schema of [1,2]){
  if(schema===2)await addClassifiedText(source);
  const zip=await exportBackup(source,DEFAULT_PREFS),original=zip.slice();
  assert.equal((await readBackup(zip)).manifest.schema,schema);
  for(const {policy,remapped} of [
   {policy:'keep',remapped:false},{policy:'copy',remapped:false},{policy:'copy',remapped:true},
  ] as const){
   const name=crypto.randomUUID(),target=database(t,name),peer=database(t,name);
   await target.saveAsset(asset('unrelated-existing'));
   await target.put('meta',{id:'existing-receipt',value:{version:7}});
   const prior={...job,resultIds:[],status:'interrupted' as const,nativeId:'existing-at-source-id'};
   if(remapped)await target.put('jobs',prior);
   const write=target.write.bind(target);
   let expected:Awaited<ReturnType<typeof state>>|undefined;
   let competing:Job|undefined;
   target.write=async (ops,awaitAbortEvidence)=>{
    const plannedWork=ops.find(op=>op.table==='creations'&&op.value)?.value as Creation|undefined;
    assert(plannedWork);
    const plannedJob=ops.find(op=>op.table==='jobs'&&(op.value as Job|undefined)?.id===plannedWork.jobId)?.value as Job|undefined;
    assert(plannedJob);
    assert.equal(plannedJob.nativeId,'archive-original-attempt');
    assert.equal(plannedJob.id!==job.id,remapped);
    competing={...prior,id:plannedJob.id,nativeId:'peer-original-attempt',nativeReverseId:'peer-original-reverse',updatedAt:99};
    await peer.put('jobs',competing);
    expected=await state(peer);
    return write(ops,awaitAbortEvidence);
   };
   await assert.rejects(importBackup(target,zip,policy),/作品关联任务已变化或被占用/);
   assert(expected&&competing);
   assert.deepEqual(await state(target),expected);
   assert.deepEqual(await target.get('jobs',competing.id),competing);
   if(remapped)assert.deepEqual(await target.get('jobs',job.id),prior);
   assert.deepEqual(zip,original);
  }
 }
});

test('keep reuses a matching work job without writing it and rejects a changed original attempt',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 const archived={...job,nativeId:'archive-original-attempt',nativeReverseId:'archive-original-reverse'};
 await source.put('jobs',archived);
 const zip=await exportBackup(source,DEFAULT_PREFS);
 const kept={...archived,hidden:true,updatedAt:12};
 const matching=database(t);
 await matching.put('jobs',kept);
 await importBackup(matching,zip,'keep');
 assert.deepEqual(await matching.get('jobs',job.id),kept);
 assert.equal((await matching.get('creations',creation.id))?.jobId,job.id);
 const originalWork=await matching.get('creations',creation.id);
 await importBackup(matching,zip,'copy');
 const copiedWork=(await matching.all('creations')).find(row=>row.id!==creation.id);
 assert(copiedWork&&copiedWork.jobId!==job.id);
 assert.equal((await matching.get('jobs',copiedWork.jobId))?.nativeId,archived.nativeId);
 assert.equal((await matching.get('jobs',copiedWork.jobId))?.nativeReverseId,archived.nativeReverseId);
 assert.deepEqual(await matching.get('jobs',job.id),kept);
 assert.deepEqual(await matching.get('creations',creation.id),originalWork);

 const changed={...kept,nativeReverseId:'different-original-reverse'};
 const existingConflict=database(t);
 await existingConflict.put('jobs',changed);
 const before=await state(existingConflict);
 await assert.rejects(importBackup(existingConflict,zip,'keep'),/作品关联任务已变化或被占用/);
 assert.deepEqual(await state(existingConflict),before);

 const name=crypto.randomUUID(),target=database(t,name),peer=database(t,name);
 await target.put('jobs',kept);
 const write=target.write.bind(target);
 let expected:Awaited<ReturnType<typeof state>>|undefined;
 target.write=async (ops,awaitAbortEvidence)=>{
  await peer.put('jobs',changed);
  expected=await state(peer);
  return write(ops,awaitAbortEvidence);
 };
 await assert.rejects(importBackup(target,zip,'keep'),/作品关联任务已变化或被占用/);
 assert(expected);
 assert.deepEqual(await state(target),expected);
 assert.deepEqual(await target.get('jobs',job.id),changed);
});

test('keep verifies S1 draft origin and frozen P06 attempt identity while preserving mutable job state',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 const draftTarget:NonNullable<Job['draftTarget']>={draftId:'original-draft',draftRevision:4,scope:{kind:'single'}};
 const execution:NonNullable<Job['execution']>={
  operationId:'execution-operation',domain:'isolated',revision:2,action:'generate',stage:'generate',
  plannedAttemptId:'primary-attempt',snapshotDigest:'frozen-snapshot-digest',frozen:{text:'冻结的合成测试'},
  attempts:[{jobId:job.id,attemptId:'primary-attempt',channel:'isolated',evidenceRef:'handoff-primary-attempt'}],
  result:{assetId:creation.assetId,bytesSha256:'fixture-image-digest',attemptId:'primary-attempt'},
 };
 const original:Job={...job,draftOperationId:'draft-operation',draftTarget,execution,nativeId:'primary-attempt'};
 await source.put('jobs',original);
 const zip=await exportBackup(source,DEFAULT_PREFS);
 const mutable:Job={...original,status:'interrupted',stage:'等待核对',hidden:true,updatedAt:20};
 const target=database(t);
 await target.put('jobs',mutable);
 await importBackup(target,zip,'keep');
 assert.deepEqual(await target.get('jobs',job.id),mutable);
 assert.equal((await target.get('creations',creation.id))?.jobId,job.id);

 for(const conflicting of [
  {...mutable,draftOperationId:'other-draft-operation'},
  {...mutable,draftTarget:{...draftTarget,draftId:'other-draft'}},
  {...mutable,draftTarget:{...draftTarget,draftRevision:5}},
  {...mutable,execution:{...execution,operationId:'different-execution-operation'}},
  {...mutable,execution:{...execution,revision:3}},
  {...mutable,execution:{...execution,plannedAttemptId:'another-plan-attempt'}},
  {...mutable,execution:{...execution,expectedDependencies:[{kind:'white',jobId:'white',attemptId:'different-white-attempt'}]}},
  {...mutable,execution:{...execution,snapshotDigest:'different-frozen-snapshot'}},
  {...mutable,execution:{...execution,attempts:[{...execution.attempts![0],jobId:'other-work-job'}]}},
  {...mutable,execution:{...execution,result:{...execution.result!,attemptId:'different-result-attempt'}}},
 ]){
  const occupied=database(t);
  await occupied.put('jobs',conflicting);
  const before=await state(occupied);
  await assert.rejects(importBackup(occupied,zip,'keep'),/作品关联任务已变化或被占用/);
  assert.deepEqual(await state(occupied),before);
 }
 await importBackup(target,zip,'copy');
 const copy=(await target.all('creations')).find(work=>work.id!==creation.id);
 assert(copy&&copy.jobId!==job.id);
 const copiedJob=await target.get('jobs',copy.jobId);
 assert(copiedJob&&copiedJob.groupId!==original.groupId);
 assert.equal(copiedJob.nativeId,original.nativeId);
 assert.equal(copiedJob.draftOperationId,original.draftOperationId);
 assert.deepEqual(copiedJob.draftTarget,original.draftTarget);
 assert.deepEqual(copiedJob.execution,original.execution);
 assert.deepEqual(await target.get('jobs',job.id),mutable);
});

test('a v3 archive with a formal shot still checks the original attempt for an ordinary work',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 const archivedJob={...job,nativeId:'ordinary-original-attempt'};
 await source.put('jobs',archivedJob);
 const [shot]=freezeStoryboard(newStoryboard(storyboardPresets[0]));
 const refs={source:true,recipe:false,identity:false,decompose:false,white:false};
 const formalSnapshot:Snapshot={...snapshot,mode:'reference',batch:'series',ratio:shot.shot.ratio??shot.brief.ratio??'3:4',
  count:shot.total,inputs:refs,sourceId:'ref-first',storyboard:shot};
 const formalWork:Creation={...creation,id:'formal-work',assetId:'formal-image',jobId:'formal-job',snapshot:formalSnapshot,
  actualReferenceIds:['ref-first']};
 await source.saveAsset(asset(formalWork.assetId,{kind:'result',creationId:formalWork.id}));
 await source.put('jobs',{...job,id:formalWork.jobId,groupId:'series-group',snapshot:formalSnapshot,resultIds:[formalWork.assetId]});
 await source.put('creations',formalWork);
 const coordinates={planId:shot.planId,shotId:shot.shot.id,creationId:formalWork.id};
 const review=await seriesFinalRequest(source,{op:'read',...coordinates}) as SeriesFinalReview;
 await seriesFinalRequest(source,{op:'select',...coordinates,requestId:'formal-confirm',
  creationVersion:review.candidate!.creationVersion,expectedReviewRevision:review.reviewRevision});
 const zip=await exportBackup(source,DEFAULT_PREFS),originalZip=zip.slice();
 assert.equal((await readBackup(zip)).manifest.schema,3);

 const target=database(t);
 const unrelated={...archivedJob,nativeId:'unrelated-original-attempt',hidden:true};
 await target.put('jobs',unrelated);
 const before=await state(target);
 await assert.rejects(importBackup(target,zip,'keep'),/作品关联任务已变化或被占用/);
 assert.deepEqual(await state(target),before);
 assert.deepEqual(zip,originalZip);

 await importBackup(target,zip,'copy');
 const ordinary=await target.get('creations',creation.id);
 assert(ordinary&&ordinary.jobId!==job.id);
 assert.equal((await target.get('jobs',ordinary.jobId))?.nativeId,archivedJob.nativeId);
 assert.deepEqual(await target.get('jobs',job.id),unrelated);
 const restoredFormal=await target.get('creations',formalWork.id);
 assert(restoredFormal?.snapshot.storyboard&&restoredFormal.snapshot.storyboard.planId!==shot.planId);
 const restoredReview=await seriesFinalRequest(target,{op:'read',...coordinates,
  planId:restoredFormal.snapshot.storyboard.planId}) as SeriesFinalReview;
 assert.equal(restoredReview.selection?.creationId,formalWork.id);
});

test('a legacy work with no job in the ZIP keeps its unknown history without binding to an unrelated local job',async t=>{
 const source=database(t);
 await seedArchive(source,[]);
 await source.remove('jobs',job.id);
 const zip=await exportBackup(source,DEFAULT_PREFS);
 const fresh=database(t);
 await importBackup(fresh,zip,'keep');
 assert.equal((await fresh.get('creations',creation.id))?.jobId,job.id);
 assert.equal(await fresh.get('jobs',job.id),undefined);
 const occupied=database(t);
 await occupied.put('jobs',{...job,resultIds:[],nativeId:'unrelated-attempt'});
 const before=await state(occupied);
 for(const policy of ['keep','copy'] as const){
  await assert.rejects(importBackup(occupied,zip,policy),/作品关联任务已变化或被占用/);
  assert.deepEqual(await state(occupied),before);
 }
});

test('export and reader share the per-entry ZIP size limit including the manifest',async t=>{
 const db=database(t);
 await seedArchive(db,[]);
 const oversizedText='x'.repeat(40*1024*1024);
 await db.write([{table:'creations',value:{...creation,oversizedText}}]);
 await assert.rejects(exportBackup(db,DEFAULT_PREFS),/解压后的备份过大/);
 const compressed=zipSync({'manifest.json':strToU8(oversizedText+'x')});
 await assert.rejects(readBackup(compressed),/解压后的备份过大/);
 await assert.rejects(readBackup(new Uint8Array(256*1024*1024+1)),/备份超过256MB/);
});
