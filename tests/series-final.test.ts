import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applySharedStoryboard,readSharedStoryboard,sharedStoryboard,sharedStoryboardChanges} from '../src/shared/storyboard-shared';
import {draftSignature} from '../src/shared/draft-comparison';
import {seriesCandidates} from '../src/shared/storyboard-history';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import {freezeStoryboard} from '../src/shared/storyboard';
import type {SeriesFinalReceipt,SeriesFinalReview} from '../src/shared/series-final';
import type {Job,Snapshot} from '../src/shared/types';
import {retainsSeriesFinalAsset,seriesFinalRequest} from '../src/background/series-final';
import {collectSeriesFinalArchive,prepareSeriesFinalRestore,remapSeriesFinalSnapshot,seriesFinalRestorePlanIds,validateSeriesFinalArchive} from '../src/background/series-final-backup';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {updateAssetMetadata} from '../src/background/asset-access';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';

function windowPlan(){return newStoryboard(storyboardPresets[0]);}

test('shared storyboard imports selected conditions, protects locks and keeps shot identity',()=>{
 const current=windowPlan();
 const incoming=windowPlan();
 incoming.brief.theme='新命题';
 incoming.brief.facts.scene={text:'另一个场景',locked:false};
 incoming.brief.facts.effect={text:'背光效果',locked:true};
 const file=sharedStoryboard(incoming);
 const source=readSharedStoryboard(JSON.parse(JSON.stringify({...file,shots:incoming.shots,assetId:'other'})),current);
 assert.deepEqual(Object.keys(source),['kind','schema','brief']);
 assert.equal(source.brief.name,'');
 const expected=draftSignature(current)!;
 const differences=sharedStoryboardChanges(current,source);
 assert.equal(differences.find(item=>item.key==='scene')?.locked,true);
 assert.throws(()=>applySharedStoryboard(current,source,['scene'],expected),/锁定/);
 const updated=applySharedStoryboard(current,source,['theme','effect'],expected);
 assert.equal(updated.brief.theme,'新命题');
 assert.deepEqual(updated.brief.facts.scene,current.brief.facts.scene);
 assert.deepEqual(updated.brief.facts.effect,{text:'背光效果',locked:false});
 assert.equal(updated.id,current.id);
 assert.equal(updated.revision,current.revision+1);
 assert.deepEqual(updated.shots,current.shots);
 assert.throws(()=>applySharedStoryboard(updated,source,['theme'],expected),/已经变化/);
});

async function fixture(includeAnchor=true){
 const name='series-final-'+crypto.randomUUID();
 const db=new Store(name);
 const other=new Store(name);
 const plan=windowPlan();
 const [first,second]=freezeStoryboard(plan);
 async function save(id:string,shot=first,anchor?:string){
  const snapshot:Snapshot={mode:'reference',ratio:'3:4',count:1,batch:'series',prompt:'source',
   variables:{},preserve:[],storyboard:shot,...(anchor?{parentCreationId:anchor}:{})};
  const job:Job={id:'job-'+id,groupId:'group',snapshot,kind:'generate',status:'done',stage:'done',index:0,
   createdAt:1,updatedAt:1,resultIds:['asset-'+id],nativeId:'attempt-'+id};
  const blob=new Blob([id],{type:'image/png'});
  await db.put('jobs',job);
  await db.put('creations',{id,jobId:job.id,assetId:'asset-'+id,createdAt:1,snapshot,prompt:'source',actualReferenceIds:[]});
  await db.saveAsset({id:'asset-'+id,kind:'result',name:id,mime:blob.type,width:1,height:1,size:blob.size,
   creationId:id,createdAt:1,favorite:false,tags:[],collection:'',blob,thumb:blob});
 }
 await save('first');
 await save('second');
 await save('other-shot',second,includeAnchor?'first':undefined);
 const target={planId:plan.id,shotId:first.shot.id};
 const read=(creationId?:string)=>seriesFinalRequest(db,{op:'read',...target,creationId}) as Promise<SeriesFinalReview>;
 const select=async(creationId:string,requestId:string)=>{
  const view=await read(creationId);
  return {op:'select',...target,creationId,requestId,creationVersion:view.candidate!.creationVersion,
   expectedReviewRevision:view.reviewRevision};
 };
 return {db,other,first,read,select,close:async()=>{await Promise.all([db.close(),other.close()]);}};
}

test('asset purge retains both formal selections through their persisted receipts',async t=>{
 const f=await fixture(false);t.after(f.close);
 await seriesFinalRequest(f.db,await f.select('first','select-original'));
 await seriesFinalRequest(f.other,await f.select('second','select-replacement'));
 const beforeReceipts=await f.db.all('meta');
 await updateAssetMetadata(f.db,['asset-first','asset-second','asset-other-shot'],{deletedAt:1});
 for(const id of ['asset-first','asset-second']){
  const purge=await prepareAssetPurge(f.db,id,{prefs:DEFAULT_PREFS});
  await assert.rejects(f.db.write(purge),/仍被.*引用/);
  assert(await f.db.get('images',id));
 }
 await f.db.write(await prepareAssetPurge(f.db,'asset-other-shot',{prefs:DEFAULT_PREFS}));
 assert.equal(await f.db.get('images','asset-other-shot'),undefined);
 assert.deepEqual(await f.db.all('meta'),beforeReceipts);
});

test('formal selection keeps original jobs and candidate ancestry, and confirms replacement against the review revision',async()=>{
 const f=await fixture();
 try{
  const before={jobs:await f.db.all('jobs'),work:await f.db.all('creations'),assets:await f.db.all('assets')};
  assert.equal(seriesCandidates(f.first,before.work,before.jobs,before.assets).length,2);
  const start=await f.select('first','first-request');
  const competing=await f.select('second','competing-request');
  const result=await seriesFinalRequest(f.db,start) as SeriesFinalReceipt;
  assert.equal(result.selection.reviewRevision,1);
  assert.equal(result.selection.jobId,'job-first');
  assert.deepEqual(await seriesFinalRequest(f.other,start),result);
  await assert.rejects(seriesFinalRequest(f.other,competing),/已变化/);
  await assert.rejects(f.read('other-shot'),/找不到/);
  const replacement=await f.select('second','replace-request');
  const replaced=await seriesFinalRequest(f.other,replacement) as SeriesFinalReceipt;
  assert.equal(replaced.selection.reviewRevision,2);
  assert.deepEqual(replaced.previousSelection,result.selection);
  assert.equal((await f.read()).selection?.creationId,'second');
  const rows=await f.db.all('meta');
  const check={op:'check',planId:start.planId,shotId:start.shotId,requestId:start.requestId};
  assert.deepEqual(await seriesFinalRequest(f.other,check),result);
  assert.equal(await seriesFinalRequest(f.other,{...check,shotId:'foreign-shot'}),null);
  assert.equal(await seriesFinalRequest(f.other,{...check,requestId:'unknown'}),null);
  assert.deepEqual(await f.db.all('meta'),rows);
  assert.equal(retainsSeriesFinalAsset(rows,'asset-first'),true);
  assert.equal(retainsSeriesFinalAsset(rows,'asset-second'),true);
  assert.equal(retainsSeriesFinalAsset(rows,'asset-other-shot'),false);
  assert.deepEqual(await f.db.all('jobs'),before.jobs);
  assert.deepEqual(await f.db.all('creations'),before.work);
  assert.deepEqual(await f.db.all('assets'),before.assets);
  assert.deepEqual(await seriesFinalRequest(f.db,start),result);
  assert.equal((await f.read()).selection?.creationId,'second');
  const reverted=await seriesFinalRequest(f.db,await f.select('first','restore-original')) as SeriesFinalReceipt;
  assert.equal(reverted.selection.reviewRevision,3);
  assert.equal(reverted.selection.creationVersion,result.selection.creationVersion);
 }finally{await f.close();}
});

test('formal selection permits one concurrent write and rejects an unavailable or changed candidate',async()=>{
 const f=await fixture();
 try{
  const a=await f.select('first','a'),b=await f.select('second','b');
  const race=await Promise.allSettled([seriesFinalRequest(f.db,a),seriesFinalRequest(f.other,b)]);
  assert.equal(race.filter(item=>item.status==='fulfilled').length,1);
  assert.equal((await f.read()).reviewRevision,1);
  const revoked=await f.select('second','revoked');
  const write=f.db.write.bind(f.db);
  f.db.write=async ops=>{
   await f.other.mutate('assets','asset-second',asset=>({...asset!,deletedAt:7}));
   return write(ops);
  };
  await assert.rejects(seriesFinalRequest(f.db,revoked),/已变化/);
  assert.equal((await f.read()).reviewRevision,1);
  await assert.rejects(f.read('second'),/找不到/);
  await f.other.mutate('jobs','job-first',job=>({...job!,resultIds:['asset-first','other']}));
  await assert.rejects(f.read('first'),/找不到/);
 }finally{await f.close();}
});

test('formal backup restores history with keep and copies it into an independent plan and replay namespace',async()=>{
 const f=await fixture();
 try{
  const start=await f.select('first','first-request');
  const first=await seriesFinalRequest(f.db,start) as SeriesFinalReceipt;
  await seriesFinalRequest(f.db,await f.select('second','second-request'));
  await f.db.mutate('assets','asset-first',asset=>({...asset!,deletedAt:7}));
  const rows=await f.db.all('meta');
  const pictures=await f.db.all('images');
  const evidence={assets:await f.db.all('assets'),jobs:await f.db.all('jobs'),creations:await f.db.all('creations'),
   imageIds:new Set(pictures.map(image=>image.id))};
  const archive=(await collectSeriesFinalArchive(rows,evidence))!;
  assert.equal(archive.receipts.length,2);
  await assert.rejects(validateSeriesFinalArchive({...archive,receipts:archive.receipts.slice(1)},evidence),/闭包/);
  await assert.rejects(validateSeriesFinalArchive(archive,{...evidence,imageIds:new Set(['asset-second'])}),/闭包/);
  const keep=await prepareSeriesFinalRestore(archive,{policy:'keep',planIds:seriesFinalRestorePlanIds(archive,'keep'),
   remap:(_table,id)=>id,projected:evidence});
  await f.db.write(keep);
  assert.deepEqual(await f.db.all('meta'),rows);
  assert.deepEqual(await seriesFinalRequest(f.db,{op:'check',planId:start.planId,shotId:start.shotId,requestId:start.requestId}),first);
  const planIds=seriesFinalRestorePlanIds(archive,'copy');
  const copyId=(id:string)=>'copy-'+id;
  const copied={assets:evidence.assets.map(a=>({...a,id:copyId(a.id),creationId:copyId(a.creationId!)})),
   creations:evidence.creations.map(c=>({...c,id:copyId(c.id),jobId:copyId(c.jobId),assetId:copyId(c.assetId),
    snapshot:remapSeriesFinalSnapshot({...c.snapshot,parentCreationId:c.snapshot.parentCreationId&&copyId(c.snapshot.parentCreationId)},planIds)})),
   jobs:evidence.jobs.map(j=>({...j,id:copyId(j.id),groupId:'copy-group',resultIds:j.resultIds.map(copyId),
    snapshot:remapSeriesFinalSnapshot({...j.snapshot,parentCreationId:j.snapshot.parentCreationId&&copyId(j.snapshot.parentCreationId)},planIds)})),
   imageIds:new Set([...evidence.imageIds].map(copyId))};
  const ops=await prepareSeriesFinalRestore(archive,{policy:'copy',planIds,remap:(_table,id)=>copyId(id),projected:copied});
  const data=[...copied.assets.map(value=>({table:'assets' as const,value})),...copied.creations.map(value=>({table:'creations' as const,value})),
   ...copied.jobs.map(value=>({table:'jobs' as const,value})),...pictures.map(image=>({table:'images' as const,value:{...image,id:copyId(image.id)}}))];
  await assert.rejects(f.db.write([...data.filter(op=>op.value.id!=='copy-asset-first'||op.table!=='images'),...ops]),/冲突/);
  assert.deepEqual(await f.db.all('meta'),rows);
  assert.equal(await f.db.get('assets','copy-asset-first'),undefined);
  await f.db.write([...data,...ops]);
  const planId=planIds.get(start.planId)!;
  const view=await seriesFinalRequest(f.db,{op:'read',planId,shotId:start.shotId}) as SeriesFinalReview;
  assert.equal(view.selection?.creationId,'copy-second');
  assert.equal(view.selection?.jobId,'copy-job-second');
  assert.notEqual(view.selection?.creationVersion,archive.reviews[0].record.selections[start.shotId].creationVersion);
  assert.equal(await seriesFinalRequest(f.db,{op:'check',planId,shotId:start.shotId,requestId:start.requestId}),null);
  assert.deepEqual(await seriesFinalRequest(f.db,{op:'check',planId:start.planId,shotId:start.shotId,requestId:start.requestId}),first);
  const both=await collectSeriesFinalArchive(await f.db.all('meta'),{assets:[...evidence.assets,...copied.assets],
   jobs:[...evidence.jobs,...copied.jobs],creations:[...evidence.creations,...copied.creations],
   imageIds:new Set([...evidence.imageIds,...copied.imageIds])});
  const remapped=both!.receipts.find(row=>row.request.planId===planId&&row.receipt.selection.creationId==='copy-first')!;
  assert.deepEqual(remapped.original?.receipt,first);
  assert.equal(retainsSeriesFinalAsset(await f.db.all('meta'),'copy-asset-first'),true);
 }finally{await f.close();}
});
