import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {Store} from './src/background/store.ts';
import {JobManager} from './src/background/jobs.ts';
import {CategoryReverseHost} from './src/background/category-reverse-runtime.ts';
import {categoryReverseAdapter} from './scripts/fixtures/category-reverse-adapter.ts';
import {exportBackup,importBackup,readBackup} from './src/background/backup.ts';
import {makeSnapshot,snapshotReferences} from './src/shared/domain.ts';
import {preparationPlan} from './src/shared/preparation-snapshot.ts';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from './src/shared/defaults.ts';

const fixture=JSON.parse(await readFile(process.argv[2],'utf8'));
const PNG=Buffer.from(fixture.resources.png.base64,'base64');
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
globalThis.OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
const bytesHash=value=>createHash('sha256').update(value).digest('hex');
const source=fixture.external.sendIsolationScenarios.localOnly.after.sourceId;
const white='asset_white_stays';
const face='asset_identity_stays';
const card={id:'actor',name:'synthetic actor',tags:[],description:'',sourceIds:[face],mainSourceId:face,versions:[],createdAt:1,updatedAt:1};
const baseRequest={kind:'generate',sourceId:source,characterId:card.id,inputs:{source:false,recipe:false,identity:true,decompose:false,white:true,whiteId:white}};
const oldGenerate=snapshotReferences(makeSnapshot(baseRequest,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]));
const processingRules=[false,true].map(generateAfter=>({generateAfter,attachments:snapshotReferences(preparationPlan(baseRequest,['white'],generateAfter,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]).preparations[0].snapshot)}));
assert.deepEqual(oldGenerate,[white,face]);
assert.deepEqual(processingRules.map(x=>x.attachments),[[source],[source]]);

async function recordAsset(db,id,kind='source',creationId){
 const blob=new Blob([id],{type:'image/png'});
 await db.saveAsset({id,name:id,kind,creationId,mime:blob.type,width:1,height:1,size:blob.size,
  blob,thumb:new Blob(['thumb']),createdAt:1,tags:[],collection:'',favorite:false});
}
const runtime=new Store('p11-review-order-'+crypto.randomUUID());
await runtime.seed();
for(const id of [source,white,face]) await recordAsset(runtime,id);
await runtime.put('cards',card);
const captures=[];
const localBridge={
 upload:async blob=>Buffer.from(await blob.arrayBuffer()).equals(PNG)?'asset_white_from_this_pipeline':await blob.text(),
 submit:async(id,kind,prompt,refs)=>{captures.push({id,kind,keys:refs.map(ref=>ref.key)});},
 query:async()=>({state:'done',outputs:[{key:'synthetic',mime:'image/png',size:PNG.length}]}),
 download:async()=>new Blob([PNG],{type:'image/png'})
};
let order;
try{
 const manager=new JobManager(runtime,localBridge,async()=>DEFAULT_PREFS);
 const jobs=await manager.prepare({...baseRequest,inputs:{...baseRequest.inputs,source:true}},['white'],true);
 assert.equal(jobs.length,2);
 let final;
 for(let i=0;i<250;i++){
  final=(await runtime.all('jobs')).find(job=>job.kind==='generate');
  if(final?.status==='done')break;
  if(final?.status==='failed')throw Error(final.error);
  await new Promise(resolve=>setTimeout(resolve,12));
 }
 assert.equal(final?.status,'done');
 const freshWhite=final.snapshot.inputs.whiteId;
 assert.ok(freshWhite && freshWhite!==white);
 const actualFrozen=snapshotReferences(final.snapshot).map(id=>id===freshWhite?'asset_white_from_this_pipeline':id);
 const actualSent=captures.find(row=>row.id===final.nativeId).keys;
 const fixtureFinal=fixture.external.sendIsolationScenarios.reauthorized.runs.find(row=>row.entry==='一键生成').stages.find(row=>row.phase==='generation');
 assert.deepEqual(actualFrozen,[source,'asset_white_from_this_pipeline',face]);
 assert.deepEqual(actualFrozen,actualSent);
 assert.deepEqual([...actualFrozen].sort(),[...fixtureFinal.freezeAssetIds].sort());
 order={actualFrozen,actualSent,fixtureFrozen:fixtureFinal.freezeAssetIds,fixtureSent:fixtureFinal.requestAttachmentIds,fixtureOrderMatches:JSON.stringify(actualFrozen)===JSON.stringify(fixtureFinal.freezeAssetIds),localDispatches:captures.length};
}finally{await runtime.close();}

const snapshot={batch:'variants',mode:'prompt',ratio:'auto',count:1,prompt:'synthetic work',variables:{},preserve:[]};
async function compareZip(variation){
 const db=new Store('p11-review-zip-'+crypto.randomUUID());
 const target=new Store('p11-review-zip-target-'+crypto.randomUUID());
 try{
  await db.seed();
  await recordAsset(db,'work_image','result','work');
  await recordAsset(db,'other_reference');
  await db.put('jobs',{id:'work_job',groupId:'work_group',kind:'generate',status:'done',stage:'done',snapshot,index:0,createdAt:1,updatedAt:1,resultIds:['work_image']});
  const copy={id:'work',assetId:'work_image',jobId:'work_job',createdAt:1,snapshot,prompt:'synthetic work'};
  if(variation!=='missing') copy.actualReferenceIds={empty:[],null:null,notArray:'other_reference',invalidMember:[42],validNonempty:['other_reference']}[variation];
  await db.put('creations',copy);
  const zip=await exportBackup(db,DEFAULT_PREFS);
  const digestBefore=bytesHash(zip);
  const written=JSON.parse(strFromU8(unzipSync(zip)['manifest.json']));
  const state=async()=>({assets:(await target.all('assets')).map(x=>x.id),creations:(await target.all('creations')).map(x=>x.id),jobs:(await target.all('jobs')).map(x=>x.id),meta:(await target.all('meta')).map(x=>x.id),sentinel:await(await target.asset('sentinel')).blob.text()});
  await recordAsset(target,'sentinel');
  const before=await state(), outcomes={};
  for(const [name,run] of [['read',()=>readBackup(zip)],['keep',()=>importBackup(target,zip,'keep')],['copy',()=>importBackup(target,zip,'copy')]]){
   const prior=await state();
   try{await run();outcomes[name]='accepted';}
   catch(error){outcomes[name]=error.message;assert.deepEqual(await state(),prior);}
  }
  assert.equal(bytesHash(zip),digestBefore);
  const valid=variation==='empty'||variation==='validNonempty';
  assert.equal(outcomes.read==='accepted',valid);
  assert.equal(outcomes.keep==='accepted',valid);
  assert.equal(outcomes.copy==='accepted',valid);
  if(!valid)assert.deepEqual(await state(),before);
  return {variation,schema:written.schema,exportReturnedZip:true,hasArchivedReferences:Object.hasOwn(written.creations[0],'actualReferenceIds'),outcomes,rejectedImportsZeroWrites:valid?null:true};
 }finally{await target.close();await db.close();}
}
const zips=[];
for(const variation of ['empty','missing','null','notArray','invalidMember','validNonempty'])zips.push(await compareZip(variation));
const mixed=new Store('p03-namespace-'+crypto.randomUUID());
let p03;
try{
 await mixed.seed();
 await recordAsset(mixed,'shared_sample');
 const recipe=(await mixed.all('templates')).find(t=>t.kind==='reverse');
 const resultText='单图合成验收，人物面向窗边。';
 const ordinaryBridge={
  upload:async()=> 'local-reference',submit:async()=>{},
  query:async()=>({state:'done',text:resultText})
 };
 const manager=new JobManager(mixed,ordinaryBridge,async()=>DEFAULT_PREFS);
 const [ordinary]=await manager.prepare({kind:'generate',sourceId:'shared_sample',reverseTemplateId:recipe.id},['reverse'],false);
 let prior;
 for(let i=0;i<250;i++){
  prior=await mixed.get('jobs',ordinary.id);
  if(prior?.status==='done')break;
  if(prior?.status==='failed')throw Error(prior.error);
  await new Promise(resolve=>setTimeout(resolve,12));
 }
 assert.equal(prior.status,'done');
 const host=new CategoryReverseHost(mixed,async()=>DEFAULT_PREFS,categoryReverseAdapter);
 const p=await host.preview({sourceAssetId:'shared_sample',categories:[],globalMode:'both',overrides:{},
  includeOverallPrompt:true,selectedRecipe:{recipeId:recipe.id,revision:recipe.version}});
 assert.equal(p.canDispatch,true);
 const operationId='category-original-id';
 const batch=await host.start(p.previewId,p.previewDigest,operationId);
 assert.deepEqual(batch.children.map(c=>[c.categoryId,c.attempts.map(a=>a.track)]),[['overall',['text']]]);
 assert.equal((await host.getOutput(batch.children[0].attempts[0].outputId)).text,prior.reversePrompt);
 assert.equal((await mixed.all('jobs')).length,1);
 assert.deepEqual(await mixed.get('jobs',ordinary.id),prior);
 assert.equal(await mixed.get('jobs',operationId),undefined);
 assert.equal(await host.handle({op:'query-operation',operationId:ordinary.id}),null);
 assert.deepEqual(await host.handle({op:'query-operation',operationId}),{operationId,batchId:batch.batchId});
 p03={ordinaryRetained:true,classificationJobsDelta:0,categoryChildren:1,textAttempts:1,sameSourceRecipeAndText:true,
  crossedIdsDenied:true,chargedSyntheticUnits:batch.children[0].attempts[0].charged,ordinaryChargeRecorded:prior.evolinkReceipt!==undefined};
}finally{await mixed.close();}
console.log(JSON.stringify({p03,realm:'fixed baseline, Fake IndexedDB, in-memory ZIP and isolated synthetic bridge',oldGenerate,processingRules,oneClickOrder:order,zips},null,2));
