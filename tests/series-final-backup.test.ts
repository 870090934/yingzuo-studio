import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {categoryGrantId,categoryMaterialKey,type CategoryImageMeta,type CategoryMaterial} from '../src/background/category-reverse-actions';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {updateAssetMetadata} from '../src/background/asset-access';
import {seriesFinalRequest} from '../src/background/series-final';
import {Store,TABLES} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {SeriesFinalReceipt,SeriesFinalReview} from '../src/shared/series-final';
import {freezeStoryboard} from '../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {Asset,Job,Snapshot} from '../src/shared/types';

function database(t:TestContext){
 const db=new Store('series-zip-'+crypto.randomUUID());
 t.after(()=>db.close());
 return db;
}
const storage=(db:Store)=>Promise.all(TABLES.map(table=>db.all(table)));
const asset=(id:string,creationId?:string):Asset=>{
 const blob=new Blob([id],{type:'image/png'});
 return {id,creationId,kind:creationId?'result':'source',mime:blob.type,width:1,height:1,size:blob.size,
  blob,thumb:blob,name:id,createdAt:1,tags:[],collection:'',favorite:false};
};
async function fixture(t:TestContext){
 const db=database(t);
 const plan=newStoryboard(storyboardPresets[0]);
 const [shot]=freezeStoryboard(plan);
 const coords={planId:plan.id,shotId:shot.shot.id};
 const source=asset('series-source');
 await db.saveAsset(source);
 for(const id of ['first','second']){
  const result=asset('asset-'+id,id);
  const snapshot:Snapshot={mode:'reference',ratio:shot.shot.ratio??shot.brief.ratio??'3:4',count:shot.total,batch:'series',
   inputs:{source:true,recipe:false,identity:false,decompose:false,white:false},
   prompt:'合成分镜',sourceId:source.id,variables:{},preserve:[],storyboard:shot};
  const job:Job={id:'job-'+id,groupId:'series-group',snapshot,kind:'generate',status:'done',stage:'done',index:0,
   createdAt:1,updatedAt:1,resultIds:[result.id],nativeId:'attempt-'+id};
  await db.saveAsset(result);
  await db.put('jobs',job);
  await db.put('creations',{id,jobId:job.id,assetId:result.id,createdAt:1,snapshot,prompt:'合成分镜',actualReferenceIds:[source.id]});
 }
 async function select(creationId:string,requestId:string){
  const view=await seriesFinalRequest(db,{op:'read',...coords,creationId}) as SeriesFinalReview;
  const command={op:'select',...coords,creationId,requestId,creationVersion:view.candidate!.creationVersion,
   expectedReviewRevision:view.reviewRevision};
  const receipt=await seriesFinalRequest(db,command) as SeriesFinalReceipt;
  return {command,receipt};
 }
 return {db,coords,select};
}

test('legacy series without formal selections round-trips in the ordinary ZIP format',async t=>{
 const {db,coords}=await fixture(t);
 const target=database(t);
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 assert.equal((await readBackup(bytes)).manifest.schema,1);
 await importBackup(target,bytes,'keep');
 const after=await storage(target);
 await importBackup(target,bytes,'keep');
 assert.deepEqual(await storage(target),after);
 assert.deepEqual(await seriesFinalRequest(target,{op:'read',...coords}),{reviewRevision:0,selection:undefined,candidate:undefined});
});

test('keep import preserves the current formal shot, older receipts and exact replay even after recycle',async t=>{
 const {db,coords,select}=await fixture(t);
 const first=await select('first','first-confirmation');
 const second=await select('second','replacement');
 await updateAssetMetadata(db,['asset-first'],{deletedAt:100});
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 const manifest=(await readBackup(bytes)).manifest;
 assert.equal(manifest.schema,3);
 assert.equal(manifest.seriesFinal?.receipts.length,2);
 assert.equal((await readBackup(await exportBackup(db,DEFAULT_PREFS,{type:'card',id:'missing'}))).manifest.schema,1);
 const target=database(t);
 await importBackup(target,bytes,'keep');
 const view=await seriesFinalRequest(target,{op:'read',...coords}) as SeriesFinalReview;
 assert.deepEqual(view.selection,second.receipt.selection);
 const archivedFirst=JSON.parse(JSON.stringify(first.receipt));
 assert.deepEqual(await seriesFinalRequest(target,{op:'check',...coords,requestId:first.command.requestId}),archivedFirst);
 const after=await storage(target);
 assert.deepEqual(await seriesFinalRequest(target,first.command),archivedFirst);
 await importBackup(target,bytes,'keep');
 assert.deepEqual(await storage(target),after);
 const purge=await prepareAssetPurge(target,'asset-first',{prefs:DEFAULT_PREFS});
 await assert.rejects(target.write(purge),/仍被.*引用/);
 assert(await target.get('images','asset-first'));
});

test('copy import creates a separate series and receipts resolve its actual remapped assets and tasks',async t=>{
 const {db,coords,select}=await fixture(t);
 const first=await select('first','first-confirmation');
 const second=await select('second','replacement');
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 const target=database(t);
 await importBackup(target,bytes,'keep');
 await importBackup(target,bytes,'copy');
 const copied=(await target.all('creations')).find(work=>work.snapshot.storyboard&&work.snapshot.storyboard.planId!==coords.planId);
 assert(copied?.snapshot.storyboard);
 const copyCoords={planId:copied.snapshot.storyboard.planId,shotId:copied.snapshot.storyboard.shot.id};
 const current=await seriesFinalRequest(target,{op:'read',...copyCoords}) as SeriesFinalReview;
 assert(current.selection);
 assert.notEqual(current.selection.assetId,second.receipt.selection.assetId);
 const actual=await seriesFinalRequest(target,{op:'read',...copyCoords,creationId:current.selection.creationId}) as SeriesFinalReview;
 assert.deepEqual(actual.candidate,{planId:current.selection.planId,shotId:current.selection.shotId,
  creationId:current.selection.creationId,creationVersion:current.selection.creationVersion,
  assetId:current.selection.assetId,jobId:current.selection.jobId,planRevision:current.selection.planRevision});
 const receipts=(await target.all('meta')).filter(row=>row.id.startsWith('seriesFinal:v1:receipt:'+copyCoords.planId+':'));
 assert.equal(receipts.length,2);
 const replacement=receipts.map(row=>(row.value as {receipt:SeriesFinalReceipt}).receipt).find(receipt=>receipt.previousSelection);
 assert(replacement?.previousSelection);
 assert.notEqual(replacement.previousSelection.assetId,first.receipt.selection.assetId);
 assert(await target.get('images',replacement.previousSelection.assetId));
 for(const row of receipts){
  const saved=row.value as {receipt:SeriesFinalReceipt};
  const receipt=await seriesFinalRequest(target,{op:'check',...copyCoords,requestId:saved.receipt.requestId});
  assert.deepEqual(receipt,saved.receipt);
 }
 const original=await seriesFinalRequest(target,{op:'read',...coords}) as SeriesFinalReview;
 assert.deepEqual(original.selection,second.receipt.selection);
});

test('keep rejects a conflicting referenced creation without applying any other asset or receipt',async t=>{
 const {db,select}=await fixture(t);
 await select('first','first-confirmation');
 const target=database(t);
 const original=(await db.get('creations','first'))!;
 await target.put('creations',{...original,prompt:'本机已有不同原作品'});
 const before=await storage(target);
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 await assert.rejects(importBackup(target,bytes,'keep'),/冲突|不匹配|版本|候选/);
 assert.deepEqual(await storage(target),before);
});

test('an invalid formal ZIP version, missing old receipt or modified image leaves the target untouched',async t=>{
 const {db,select}=await fixture(t);
 await select('first','first-confirmation');
 await select('second','replacement');
 const target=database(t);
 await target.saveAsset(asset('existing-local'));
 const before=await storage(target);
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 const variants=[
  (files:Record<string,Uint8Array>)=>{
   const manifest=JSON.parse(strFromU8(files['manifest.json']));
   delete manifest.seriesFinal;
   files['manifest.json']=strToU8(JSON.stringify(manifest));
  },
  (files:Record<string,Uint8Array>)=>{
   const manifest=JSON.parse(strFromU8(files['manifest.json']));
   manifest.seriesFinal.receipts.shift();
   files['manifest.json']=strToU8(JSON.stringify(manifest));
  },
  (files:Record<string,Uint8Array>)=>{
   files['images/asset-first.bin']=strToU8('changed');
  }
 ];
 for(const tamper of variants){
  const files=unzipSync(bytes);
  tamper(files);
  await assert.rejects(importBackup(target,zipSync(files),'copy'),/正式片备份|图片校验失败/);
  assert.deepEqual(await storage(target),before);
 }
});

test('an authorized category archive coexists with formal selections without restoring export permissions',async t=>{
 const {db,coords,select}=await fixture(t);
 const selected=await select('first','first-confirmation');
 const material:CategoryMaterial={outputId:'my-white',outputRevision:1,outputSetId:'class-set',
  track:'image',categoryId:'white',sourceId:'series-source',sourceRevision:1,callId:'call',attemptId:'attempt',
  digest:'1'.repeat(64),assetId:'white-preview',listed:true,revision:1,grantRevision:1};
 const key=categoryMaterialKey(material.outputId,1);
 const image:Asset&CategoryImageMeta={...asset(material.assetId!),categoryReverseMaterial:{key,referenceOnly:false}};
 await db.saveAsset(image);
 await db.put('meta',{id:key,value:material});
 const grantKey=categoryGrantId(material.outputId);
 await db.put('meta',{id:grantKey,value:{outputId:material.outputId,outputRevision:1,
  sourceId:material.sourceId,sourceRevision:1,grantRevision:1,scopes:['archiveExport']}});
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 const {manifest}=await readBackup(bytes);
 assert.equal(manifest.schema,3);
 assert.equal(manifest.seriesFinal?.receipts.length,1);
 assert.equal(manifest.categoryMaterials?.materials.length,1);
 const target=database(t);
 await importBackup(target,bytes,'keep');
 assert.equal(await target.get('meta',grantKey),undefined);
 assert(await target.get('meta',key));
 const view=await seriesFinalRequest(target,{op:'read',...coords}) as SeriesFinalReview;
 assert.deepEqual(view.selection,selected.receipt.selection);
 await assert.rejects(exportBackup(target,DEFAULT_PREFS),/缺少导出授权/);
});

test('a concurrent claim of a candidate ID aborts the formal restore rather than overwriting it',async t=>{
 const {db,select}=await fixture(t);
 await select('first','first-confirmation');
 const target=database(t);
 const candidate=(await db.get('creations','first'))!;
 const incoming=await exportBackup(db,DEFAULT_PREFS);
 const write=target.write.bind(target);
 const competing={...candidate,prompt:'另一窗口刚保存的记录'};
 target.write=async ops=>{
  await write([{table:'creations',value:competing}]);
  return write(ops);
 };
 await assert.rejects(importBackup(target,incoming,'keep'),/目标资料已改变/);
 assert.deepEqual(await target.all('creations'),[competing]);
 for(const table of ['assets','images','jobs','meta'] as const)assert.deepEqual(await target.all(table),[]);
});
