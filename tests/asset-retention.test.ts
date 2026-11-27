import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {categoryMaterialKey,type CategoryMaterial} from '../src/background/category-reverse-actions';
import {LookDraft} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {Asset,Creation,GenerationInputs,Job,Snapshot,WorkbenchDraft} from '../src/shared/types';

const blob=new Blob(['isolated'],{type:'image/png'});
const image:Asset={id:'purge',name:'合成测试图',kind:'source',mime:blob.type,width:1,height:1,size:blob.size,
 blob,thumb:blob,createdAt:10,deletedAt:20,tags:[],collection:'',favorite:false};
const snapshot:Snapshot={batch:'variants',mode:'prompt',ratio:'auto',count:1,prompt:'合成',variables:{},preserve:[]};
const inputs:GenerationInputs={source:false,recipe:false,identity:false,decompose:false,white:false};
const job:Job={id:'job',groupId:'group',kind:'generate',status:'done',stage:'done',snapshot,index:0,
 createdAt:10,updatedAt:10,resultIds:[image.id,'other']};
const creation:Creation={id:'created',assetId:image.id,jobId:job.id,createdAt:10,snapshot,
 prompt:'合成',actualReferenceIds:[]};
const legacy={prefs:DEFAULT_PREFS};

async function sandbox(draft:WorkbenchDraft={}){
 const db=new Store(crypto.randomUUID());
 const values={draft,prefs:DEFAULT_PREFS};
 const workbench=new LookDraft(db,{get:async()=>values,set:async patch=>Object.assign(values,patch)});
 await db.saveAsset(image);
 return {db,workbench};
}
async function assertStillPresent(db:Store){
 assert.equal((await db.get('assets',image.id))?.deletedAt,20);
 assert.equal(await (await db.get('images',image.id))?.blob.text(),await blob.text());
}

test('asset retention rechecks the persisted draft at commit and rolls back every deletion',async t=>{
 const {db,workbench}=await sandbox();t.after(()=>db.close());
 await workbench.start();
 const ops=await prepareAssetPurge(db,image.id,legacy);
 await workbench.set({draft:{sourceId:image.id,inputs}});
 await assert.rejects(db.write(ops),/仍被.*引用/);
 await assertStillPresent(db);
 await workbench.set({draft:{inputs:{...inputs,whiteId:image.id}}});
 await assert.rejects(db.write(await prepareAssetPurge(db,image.id,legacy)),/仍被.*引用/);
 await assertStillPresent(db);
 await workbench.set({draft:{}});
 await db.write(await prepareAssetPurge(db,image.id,{...legacy,draft:{sourceId:image.id}}));
 assert.equal(await db.get('assets',image.id),undefined);
});

test('asset retention preserves the legacy sample before draft migration',async t=>{
 const {db}=await sandbox();t.after(()=>db.close());
 await assert.rejects(db.write(await prepareAssetPurge(db,image.id,{...legacy,draft:{sourceId:image.id}})),/仍被.*引用/);
 await assertStillPresent(db);
 assert.deepEqual(await db.all('meta'),[]);
});

test('asset retention sees a classified source recorded between preparation and commit',async t=>{
 const {db}=await sandbox();t.after(()=>db.close());
 const ops=await prepareAssetPurge(db,image.id,legacy);
 const material:CategoryMaterial={outputId:'text-out',outputRevision:1,outputSetId:'out-set',track:'text',categoryId:'makeup',
  sourceId:image.id,sourceRevision:10,callId:'text-call',attemptId:'text-attempt',digest:'fixture',originalText:'合成',
  listed:true,revision:1,grantRevision:1};
 await db.put('meta',{id:categoryMaterialKey(material.outputId,1),value:material});
 await assert.rejects(db.write(ops),/仍被.*引用/);
 await assertStillPresent(db);
});

test('asset retention protects archived works, active category attempts and local classified metadata',async t=>{
 const {db}=await sandbox();t.after(()=>db.close());
 const oldWork={...creation,id:'old-work',assetId:'old-image',actualReferenceIds:[image.id]};
 await db.put('creations',oldWork);
 await assert.rejects(db.write(await prepareAssetPurge(db,image.id,legacy)),/仍被.*引用/);
 await db.write([{table:'creations',id:oldWork.id},{table:'meta',
  value:{id:'categoryReverse:v1:batch:batch1',value:{batch:{sourceAssetId:image.id,children:[{attempts:[{state:'pendingCheck'}]}]}}}}]);
 await assert.rejects(db.write(await prepareAssetPurge(db,image.id,legacy)),/仍被.*引用/);
 await db.put('meta',{id:'categoryReverse:v1:output:output1',value:{sourceId:image.id}});
 await db.write([{table:'meta',id:'categoryReverse:v1:batch:batch1'}]);
 await assert.rejects(db.write(await prepareAssetPurge(db,image.id,legacy)),/仍被.*引用/);
 await assertStillPresent(db);
 await db.saveAsset({...image,categoryReverseMaterial:{key:'classified',referenceOnly:false}} as Asset);
 await assert.rejects(prepareAssetPurge(db,image.id,legacy),/分类素材/);
});

test('asset retention keeps latest job fields and rejects new job, draft or recycle references',async t=>{
 const {db,workbench}=await sandbox();t.after(()=>db.close());
 await db.saveAsset({...image,kind:'result',creationId:creation.id});
 await db.write([{table:'creations',value:creation},{table:'jobs',value:job}]);
 const ops=await prepareAssetPurge(db,image.id,legacy);
 const child:Job={...job,id:'child',resultIds:[],dependencies:[{kind:'white',jobId:job.id}]};
 await db.put('jobs',child);
 await assert.rejects(db.write(ops),/仍被.*引用/);
 await assertStillPresent(db);
 await db.write([{table:'jobs',id:child.id}]);
 await workbench.start();
 await workbench.set({draft:{preparationJobs:{white:job.id}}});
 await assert.rejects(db.write(ops),/仍被.*引用/);
 await assertStillPresent(db);
 await workbench.set({draft:{}});
 await db.put('assets',{...(await db.get('assets',image.id))!,deletedAt:21});
 await assert.rejects(db.write(ops),/已变化/);
 const fresh=await prepareAssetPurge(db,image.id,legacy);
 await db.put('jobs',{...job,resultIds:[image.id,'new-result','other'],stage:'new-stage',updatedAt:30});
 await db.write(fresh);
 assert.deepEqual(await db.get('jobs',job.id),{...job,resultIds:['new-result','other'],stage:'new-stage',updatedAt:30});
 assert.equal(await db.get('creations',creation.id),undefined);
 assert.equal(await db.get('assets',image.id),undefined);
 assert.equal(await db.get('images',image.id),undefined);
});
