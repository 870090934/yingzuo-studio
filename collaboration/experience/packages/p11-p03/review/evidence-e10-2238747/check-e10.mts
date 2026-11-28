import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Store} from './src/background/store.ts';
import {JobManager} from './src/background/jobs.ts';
import {snapshotReferences} from './src/shared/domain.ts';
import {measureExecution} from './src/background/p06-dispatch.ts';
import {DEFAULT_PREFS} from './src/shared/defaults.ts';

const [fixturePath, candidate, product] = process.argv.slice(2);
const fixture=JSON.parse(await readFile(fixturePath,'utf8'));
const scenario=fixture.external.sendIsolationScenarios.reauthorized;
const run=scenario.runs.find(item=>item.entry==='一键生成');
const source=scenario.currentDraft.sourceId;
const [oldWhite, person]=scenario.currentDraft.otherReferenceIds;
const whiteAlias='asset_white_from_this_pipeline';
const imageBytes=Buffer.from(fixture.resources.png.base64,'base64');
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
globalThis.OffscreenCanvas=class{
 getContext(){return{drawImage(){}}}
 async convertToBlob(){return new Blob(['synthetic thumbnail'],{type:'image/webp'})}
};
const db=new Store('e10-review-'+crypto.randomUUID());
const submissions=[];
const localBridge={
 upload:async blob=>Buffer.from(await blob.arrayBuffer()).equals(imageBytes)?whiteAlias:await blob.text(),
 submit:async(id,kind,prompt,refs)=>{submissions.push({id,kind,prompt,refs});},
 query:async()=>({state:'done',outputs:[{key:'synthetic-result',mime:'image/png',size:imageBytes.length}]}),
 download:async()=>new Blob([imageBytes],{type:'image/png'})
};
try{
 await db.seed();
 for(const id of [source,oldWhite,person]){
  const blob=new Blob([id],{type:'image/png'});
  await db.saveAsset({id,name:id,kind:'source',mime:blob.type,width:1,height:1,size:blob.size,
   createdAt:1,tags:[],collection:'',favorite:false,blob,thumb:blob});
 }
 const card={id:'actor',name:'合成人物',tags:[],description:'',sourceIds:[person],mainSourceId:person,
  versions:[],createdAt:1,updatedAt:1};
 await db.put('cards',card);
 const manager=new JobManager(db,localBridge,async()=>DEFAULT_PREFS);
 const jobs=await manager.prepare({kind:'generate',sourceId:source,characterId:card.id,
  inputs:{source:true,recipe:false,identity:true,decompose:false,white:true,whiteId:oldWhite}},['white'],true);
 assert.equal(jobs.length,2);
 let final;
 for(let i=0;i<250;i++){
  final=(await db.all('jobs')).find(job=>job.kind==='generate');
  if(final?.status==='done')break;
  if(final?.status==='failed')throw Error(final.error);
  await new Promise(resolve=>setTimeout(resolve,12));
 }
 assert.equal(final?.status,'done');
 assert.equal(final.dependenciesResolved,true);
 assert.equal(final.dependencies?.length,1);
 const preparation=await db.get('jobs',final.dependencies[0].jobId);
 assert.equal(preparation?.kind,'white');
 assert.equal(preparation.status,'done');
 assert.equal(preparation.resultIds.length,1);
 const newWhite=preparation.resultIds[0];
 assert.equal(final.snapshot.inputs.whiteId,newWhite);
 assert.notEqual(newWhite,oldWhite);
 const actualFrozen=snapshotReferences(final.snapshot);
 const fixtureKey=id=>id===newWhite?whiteAlias:id;
 const sent=submissions.find(row=>row.id===final.nativeId);
 const processed=submissions.find(row=>row.id===preparation.nativeId);
 const measured=await measureExecution(db,final.snapshot,final.kind,final.index);
 assert.deepEqual(actualFrozen,[source,newWhite,person]);
 assert.deepEqual(actualFrozen.map(fixtureKey),run.stages[1].freezeAssetIds);
 assert.deepEqual(sent.refs.map(ref=>ref.key),run.stages[1].requestAttachmentIds);
 assert.deepEqual(snapshotReferences(preparation.snapshot),run.stages[0].freezeAssetIds);
 assert.deepEqual(processed.refs.map(ref=>ref.key),run.stages[0].requestAttachmentIds);
 assert.deepEqual(measured.images.map(image=>image.assetId),actualFrozen);
 assert.deepEqual(measured.images.map(image=>image.ordinal),[1,2,3]);
 assert.deepEqual(sent.refs.map(ref=>ref.role),['source','source','identity']);
 assert.equal(sent.prompt,measured.text);
 const markers=['第1张图是画面参考','第2张图是白模图，用于姿势','第3张图是人物原照，用于核对同一人物的核心面部特征'];
 assert.ok(markers.every((marker,i)=>sent.prompt.includes(marker)&&(!i||sent.prompt.indexOf(marker)>sent.prompt.indexOf(markers[i-1]))));
 assert.equal(submissions.length,2);
 assert.equal((await db.all('jobs')).length,2);
 console.log(JSON.stringify({candidate,product,evidenceLayer:'Fixed JobManager, synthetic data, Fake IndexedDB and local bridge',
  stages:[{kind:'white',frozenIds:snapshotReferences(preparation.snapshot),dispatchedKeys:processed.refs.map(ref=>ref.key)},
   {kind:'generate',frozenIds:actualFrozen,fixtureIds:actualFrozen.map(fixtureKey),dispatchedKeys:sent.refs.map(ref=>ref.key),
    attachmentOrder:measured.images.map((image,i)=>({id:image.assetId,fixtureKey:fixtureKey(image.assetId),ordinal:image.ordinal,
     role:sent.refs[i].role,roleInPrompt:markers[i]}))}],
  oldWhiteExcluded:true,dependencyResultUsed:true,localDispatches:submissions.length,jobs:jobs.length,
  externalAssetAttachmentImplemented:false},null,2));
}finally{await db.close();}
