import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {SeriesDependencies} from '../src/background/series-dependencies';
import {Store,TABLES} from '../src/background/store';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {
 SeriesDependencyCandidate,SeriesDependencyChoice,SeriesDependencyPreview,SeriesDependencyReceipt,SeriesDependencyView,
} from '../src/shared/series-dependencies';
import {freezeStoryboard} from '../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {Asset,CharacterCard,Creation,Job,Snapshot} from '../src/shared/types';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQCVgAAAGAAQUSaopEAAAAAElFTkSuQmCC','base64');
const legacy={prefs:DEFAULT_PREFS};

function image(id:string):Asset{
 const blob=new Blob([png],{type:'image/png'});
 return {id,kind:'source',name:id,mime:blob.type,width:1,height:1,size:blob.size,
  createdAt:1,favorite:false,tags:[],collection:'',blob,thumb:blob};
}

async function arrange(t:TestContext){
 const dbName='p08-retention-'+crypto.randomUUID(),db=new Store(dbName),peer=new Store(dbName);
 t.after(()=>Promise.all([db.close(),peer.close()]));
 const plan=newStoryboard(storyboardPresets[0]);
 const [source,target]=plan.shots;
 const [frozen]=freezeStoryboard(plan);
 const coordinates={planId:plan.id,planRevision:plan.revision};
 const host=new SeriesDependencies(peer,async()=>plan);
 const call=<T>(op:string,args:Record<string,unknown>={})=>host.handle({op,...coordinates,...args},'isolated-document') as Promise<T>;

 async function candidate(id:string){
  const snapshot:Snapshot={mode:'prompt',ratio:'3:4',batch:'series',count:frozen.total,
   prompt:'隔离测试固定候选',variables:{},preserve:[],storyboard:frozen,
   inputs:{source:false,recipe:false,identity:false,decompose:false,white:false}};
  const job:Job={id:'job-'+id,groupId:'group',nativeId:'original-'+id,snapshot,index:0,kind:'generate',
   status:'done',stage:'已完成',createdAt:1,updatedAt:1,resultIds:[id]};
  const creation:Creation={id:'creation-'+id,assetId:id,jobId:job.id,prompt:snapshot.prompt,
   createdAt:1,snapshot,actualReferenceIds:[]};
  await db.saveAsset({...image(id),kind:'result',creationId:creation.id});
  await db.put('jobs',job);
  await db.put('creations',creation);
  return creation;
 }

 async function bind(expectedRevision:number,assetId?:string){
  const selection=assetId?(await call<SeriesDependencyCandidate[]>('candidates',{sourceShotId:source.id}))
   .find(item=>item.assetId===assetId):undefined;
  if(assetId)assert(selection);
  const choice:SeriesDependencyChoice={action:'bind',sourceShotId:source.id,targetShotId:target.id,
   ...(selection?{candidate:{creationId:selection.creationId,creationVersion:selection.creationVersion}}:{})};
  const preview=await call<SeriesDependencyPreview>('preview',{expectedRevision,choice});
  return confirm(preview);
 }

 async function confirm(preview:SeriesDependencyPreview){
  return call<SeriesDependencyReceipt>('confirm',{token:preview.token,operationId:crypto.randomUUID()});
 }

 async function remove(expectedRevision:number){
  const choice:SeriesDependencyChoice={action:'remove',sourceShotId:source.id,targetShotId:target.id};
  return confirm(await call<SeriesDependencyPreview>('preview',{expectedRevision,choice}));
 }

 async function setDeleted(id:string,deletedAt?:number){
  await peer.mutate('assets',id,row=>{
   assert(row);
   return {...row,deletedAt};
  });
 }

 return {db,peer,coordinates,candidate,bind,remove,setDeleted,call};
}

async function exactState(db:Store){
 const tables=await Promise.all(TABLES.filter(table=>table!=='images').map(table=>db.all(table)));
 const images=await Promise.all((await db.all('images')).map(async image=>[
  image.id,Buffer.from(await image.blob.arrayBuffer()),Buffer.from(await image.thumb.arrayBuffer()),
 ]));
 return {tables,images};
}

test('permanent purge keeps the current and every historical P08 anchor while allowing an unbound candidate',async t=>{
 const f=await arrange(t);
 const first=await f.candidate('original'),replacement=await f.candidate('replacement'),free=await f.candidate('unbound');
 await f.bind(0,first.assetId);
 await f.setDeleted(first.assetId,15);
 await f.bind(1,replacement.assetId);
 await f.setDeleted(replacement.assetId,15);
 await f.setDeleted(free.assetId,15);
 assert.equal((await f.call<SeriesDependencyView>('read')).edges[0].edge.candidate?.assetId,replacement.assetId);
 for(const creation of [first,replacement]){
  const prior=await exactState(f.db);
  await assert.rejects(f.db.write(await prepareAssetPurge(f.db,creation.assetId,legacy)),/仍被.*引用/);
  assert.deepEqual(await exactState(f.db),prior);
 }
 await f.db.write(await prepareAssetPurge(f.db,free.assetId,legacy));
 assert.equal(await f.db.get('images',free.assetId),undefined);
 assert.equal(await f.db.get('assets',free.assetId),undefined);
 assert.equal(await f.db.get('creations',free.id),undefined);
 assert.deepEqual((await f.db.get('jobs',free.jobId))?.resultIds,[]);
 const removal=await f.remove(2);
 assert.equal(removal.before?.candidate?.assetId,replacement.assetId);
 assert.equal(removal.after,undefined);
 assert.deepEqual((await f.call<SeriesDependencyView>('read')).edges,[]);
 for(const creation of [first,replacement]){
  const prior=await exactState(f.db);
  await assert.rejects(f.db.write(await prepareAssetPurge(f.db,creation.assetId,legacy)),/仍被.*引用/);
  assert.deepEqual(await exactState(f.db),prior);
 }
});

test('permanent purge rechecks a dependency created by a second connection after planning',async t=>{
 const f=await arrange(t);
 const late=await f.candidate('late');
 await f.setDeleted(late.assetId,15);
 const prepared=await prepareAssetPurge(f.db,late.assetId,legacy);
 await f.setDeleted(late.assetId);
 const confirmed=await f.bind(0,late.assetId);
 assert.equal(confirmed.after?.candidate?.jobId,late.jobId);
 // Match the originally planned recycle marker to force the retention guard to decide.
 await f.setDeleted(late.assetId,15);
 const prior=await exactState(f.db);
 await assert.rejects(f.db.write(prepared),/仍被.*引用/);
 assert.deepEqual(await exactState(f.db),prior);
});

test('legacy ZIP cannot drop P08 history and still supports an unrelated card, template and older full archive',async t=>{
 const f=await arrange(t);
 const ordinary=image('local-person');
 await f.db.saveAsset(ordinary);
 const card:CharacterCard={id:'card',name:'隔离人物',description:'',tags:[],sourceIds:[ordinary.id],
  mainSourceId:ordinary.id,referenceAssetIds:[],versions:[],createdAt:1,updatedAt:2};
 await f.db.put('cards',card);
 const template=DEFAULT_TEMPLATES[0];
 await f.db.put('templates',template);
 const anchor=await f.candidate('archive-anchor');
 const old=await exportBackup(f.db,DEFAULT_PREFS);
 assert.equal((await readBackup(old)).manifest.schema,1);
 const confirmed=await f.bind(0,anchor.assetId);
 assert.equal(confirmed.after?.candidate?.assetId,anchor.assetId);
 const withAnchor=await exactState(f.db);
 await assert.rejects(exportBackup(f.db,DEFAULT_PREFS),/无法保留系列依赖与历史锚点/);
 assert.deepEqual(await exactState(f.db),withAnchor);
 const cardArchive=await readBackup(await exportBackup(f.db,DEFAULT_PREFS,{type:'card',id:card.id}));
 assert.deepEqual(cardArchive.manifest.cards,[card]);
 assert.deepEqual(cardArchive.manifest.images.map(item=>item.id),[ordinary.id]);
 const templateArchive=await readBackup(await exportBackup(f.db,DEFAULT_PREFS,{type:'template',id:template.id}));
 assert.deepEqual(templateArchive.manifest.templates,[template]);
 assert.deepEqual(templateArchive.manifest.images,[]);
 await f.remove(1);
 assert.deepEqual((await f.call<SeriesDependencyView>('read')).edges,[]);
 const history=await exactState(f.db);
 await assert.rejects(exportBackup(f.db,DEFAULT_PREFS),/无法保留系列依赖与历史锚点/);
 assert.deepEqual(await exactState(f.db),history);
 const existingRelations=await f.db.all('meta');
 await importBackup(f.db,old,'keep');
 assert.deepEqual(await f.db.all('meta'),existingRelations);
});

test('full ZIP rechecks a late P08 binding before returning any bytes',async t=>{
 const f=await arrange(t);
 const anchor=await f.candidate('late-zip');
 const read=f.db.get.bind(f.db);
 let binding:SeriesDependencyReceipt|undefined;
 f.db.get=async(table,id)=>{
  const result=await read(table,id);
  if(!binding&&table==='images'&&id===anchor.assetId)binding=await f.bind(0,anchor.assetId);
  return result;
 };
 await assert.rejects(exportBackup(f.db,DEFAULT_PREFS),/无法保留系列依赖与历史锚点/);
 assert.equal(binding?.after?.candidate?.assetId,anchor.assetId);
 assert.deepEqual(await f.call('check',{operationId:binding?.operationId}),binding);
});
