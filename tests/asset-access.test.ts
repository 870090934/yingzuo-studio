import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readAssetImage,updateAssetMetadata} from '../src/background/asset-access';
import {saveCharacterWithSources} from '../src/background/character-source-write';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {categoryGrantId,categoryMaterialKey,type CategoryImageMeta,type CategoryMaterial,type CategoryOutputGrant} from '../src/background/category-reverse-actions';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {Asset,CharacterCard} from '../src/shared/types';

const original=new Blob(['original'],{type:'image/png'});
const thumbnail=new Blob(['thumbnail'],{type:'image/webp'});
const source:Asset={id:'source',kind:'source',name:'合成原照',mime:original.type,width:1,height:1,size:original.size,
 createdAt:10,favorite:false,tags:[],collection:'',blob:original,thumb:thumbnail};
const material:CategoryMaterial={outputId:'o1',outputRevision:1,outputSetId:'set',track:'image',categoryId:'makeup',
 sourceId:source.id,sourceRevision:source.createdAt,callId:'call',attemptId:'attempt',digest:'fixture',
 assetId:'classified',listed:true,revision:1,grantRevision:1};
const marker={key:categoryMaterialKey(material.outputId,material.outputRevision),referenceOnly:false};
const category:Asset&CategoryImageMeta={...source,id:'classified',name:'合成妆容参考',categoryReverseMaterial:marker};
const grant:CategoryOutputGrant={outputId:material.outputId,outputRevision:material.outputRevision,sourceId:material.sourceId,
 sourceRevision:material.sourceRevision,grantRevision:1,scopes:['localPreview','archiveExport','currentReference']};
const originalUrl='data:image/png;base64,'+Buffer.from('original').toString('base64');
const thumbnailUrl='data:image/webp;base64,'+Buffer.from('thumbnail').toString('base64');

async function sandbox(){
 const db=new Store(crypto.randomUUID());
 await db.saveAsset(source);
 return db;
}
async function classify(db:Store){
 await db.saveAsset(category);
 await db.put('meta',{id:marker.key,value:material});
 await db.put('meta',{id:categoryGrantId(material.outputId),value:grant});
}

test('ordinary assets keep thumbnail, original preview and original download paths',async t=>{
 const db=await sandbox();t.after(()=>db.close());
 assert.equal((await readAssetImage(db,source.id,'thumbnail')).url,thumbnailUrl);
 assert.equal((await readAssetImage(db,source.id,'preview')).url,originalUrl);
 assert.equal((await readAssetImage(db,source.id,'download')).url,originalUrl);
 assert.equal((await readAssetImage(db,source.id,'color-source')).url,originalUrl);
 await updateAssetMetadata(db,[source.id],{deletedAt:1});
 assert.equal((await readAssetImage(db,source.id,'preview')).url,originalUrl);
});

test('classified thumbnails require local preview; archive or reference rights never enable individual downloads',async t=>{
 const db=await sandbox();t.after(()=>db.close());
 await classify(db);
 assert.equal((await readAssetImage(db,category.id,'thumbnail')).url,thumbnailUrl);
 assert.equal((await readAssetImage(db,category.id,'preview')).url,thumbnailUrl);
 await assert.rejects(readAssetImage(db,category.id,'download'),/原图下载.*授权/);
 await assert.rejects(readAssetImage(db,category.id,'color-source'),/色彩处理授权/);
 await db.put('meta',{id:categoryGrantId(material.outputId),value:{...grant,scopes:['archiveExport','currentReference']}});
 await assert.rejects(readAssetImage(db,category.id,'preview'),/不可读取/);
 await db.put('meta',{id:categoryGrantId(material.outputId),value:{...grant,revoked:true}});
 await assert.rejects(readAssetImage(db,category.id,'thumbnail'),/不可读取/);
 await db.put('meta',{id:categoryGrantId(material.outputId),value:{...grant,expiresAt:1}});
 await assert.rejects(readAssetImage(db,category.id,'preview'),/不可读取/);
});

test('classified read rejects superseded rights and a legacy source without stored bytes',async t=>{
 const db=await sandbox();t.after(()=>db.close());await classify(db);
 await db.put('meta',{id:marker.key,value:{...material,grantRevision:2}});
 await assert.rejects(readAssetImage(db,category.id,'thumbnail'),/不可读取/);
 await db.put('meta',{id:categoryGrantId(material.outputId),value:{...grant,grantRevision:2}});
 assert.equal((await readAssetImage(db,category.id,'thumbnail')).url,thumbnailUrl);
 await db.remove('images',source.id);
 await assert.rejects(readAssetImage(db,category.id,'thumbnail'),/不可读取/);
});

test('asset read rechecks classified rights after reading the thumbnail',async t=>{
 const db=await sandbox();t.after(()=>db.close());await classify(db);
 const originalGet=db.get.bind(db);
 db.get=async(table,id)=>{
  const row=await originalGet(table,id);
  if(table==='images'&&id===category.id)
   await db.put('meta',{id:categoryGrantId(material.outputId),value:{...grant,revoked:true}});
  return row;
 };
 await assert.rejects(readAssetImage(db,category.id,'preview'),/不可读取/);
});

test('asset metadata writers apply fields to the current row and cannot resurrect purged assets',async t=>{
 const db=await sandbox();t.after(()=>db.close());
 await Promise.all([updateAssetMetadata(db,[source.id],{collection:'合成批次'}),
  updateAssetMetadata(db,[source.id,source.id],{favorite:true,tags:['合成',3]})]);
 const asset=await db.get('assets',source.id);
 assert.equal(asset?.collection,'合成批次');
 assert.equal(asset?.favorite,true);
 assert.deepEqual(asset?.tags,['合成']);
 await updateAssetMetadata(db,[source.id],{deletedAt:1});
 const purge=await prepareAssetPurge(db,source.id,{prefs:DEFAULT_PREFS});
 await db.write(purge);
 await updateAssetMetadata(db,[source.id],{deletedAt:null,collection:'迟到的整理'});
 assert.equal(await db.get('assets',source.id),undefined);
 assert.equal(await db.get('images',source.id),undefined);
});

test('card saves keep old sources and cannot add a classified image or persist a purged source',async t=>{
 const db=await sandbox();t.after(()=>db.close());await classify(db);
 const identity={...source,id:'identity-source'};
 await db.saveAsset(identity);
 const card:CharacterCard={id:'card',name:'合成人物',tags:[],description:'',sourceIds:[identity.id],
  mainSourceId:identity.id,versions:[],createdAt:1,updatedAt:2,referenceAssetIds:[]};
 await assert.rejects(saveCharacterWithSources(db,card.id,[category.id],()=>
  ({...card,sourceIds:[category.id],mainSourceId:category.id})),/未授权作为人物原照/);
 assert.equal(await db.get('cards',card.id),undefined);
 const legacy={...card,id:'legacy-card',sourceIds:[category.id],mainSourceId:category.id};
 await db.put('cards',legacy);
 const retained=await saveCharacterWithSources(db,legacy.id,legacy.sourceIds,()=>({...legacy,name:'历史标签更新'}));
 assert.deepEqual(retained.sourceIds,legacy.sourceIds);
 const saved=await saveCharacterWithSources(db,card.id,card.sourceIds,()=>card);
 assert.deepEqual(saved.referenceAssetIds,[]);
 await updateAssetMetadata(db,[identity.id],{deletedAt:1});
 await assert.rejects(db.write(await prepareAssetPurge(db,identity.id,{prefs:DEFAULT_PREFS})),/仍被.*引用/);
 await db.remove('cards',card.id);
 await db.write(await prepareAssetPurge(db,identity.id,{prefs:DEFAULT_PREFS}));
 await assert.rejects(saveCharacterWithSources(db,card.id,card.sourceIds,()=>card),/源照片不存在/);
 assert.equal(await db.get('cards',card.id),undefined);
});
