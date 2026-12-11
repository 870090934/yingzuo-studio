import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {updateAssetMetadata} from '../src/background/asset-access';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {categoryGrantId,categoryMaterialKey,type CategoryImageMeta,type CategoryMaterial,type CategoryOutputGrant} from '../src/background/category-reverse-actions';
import {LocalAssetWorkbench} from '../src/background/local-asset-workbench';
import {Store,TABLES} from '../src/background/store';
import type {CharacterMediaMutation} from '../src/shared/character-media';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {TemplateCoverTarget} from '../src/shared/registered-media';
import type {Asset,CharacterCard,Creation,Snapshot} from '../src/shared/types';
import {historyIdentity} from '../src/shared/history-media';

const template=DEFAULT_TEMPLATES.find(item=>item.kind==='body')!;
const target:TemplateCoverTarget={id:template.id,kind:'body',version:template.version};
const card:CharacterCard={id:'local-card',name:'本地合成人物',description:'',tags:[],sourceIds:[],versions:[],
 referenceAssetIds:[],mainSourceId:'',createdAt:8,updatedAt:9};

function figure(id:string,part=id):Asset{
 const blob=new Blob([part],{type:'image/png'}),thumb=new Blob(['thumb '+part],{type:'image/webp'});
 return {id,name:'同名样本',kind:'source',createdAt:1,mime:blob.type,width:1,height:1,
  size:blob.size,favorite:false,tags:[],collection:'',blob,thumb};
}
function creation(id:string,assetId:string,refs?:string[]):Creation{
 const snapshot={sourceId:'',preserve:[],mode:'prompt',modificationReferences:[]} as unknown as Snapshot;
 return {id,assetId,jobId:'job-'+id,createdAt:1,prompt:'',snapshot,...(refs===undefined?{}:{actualReferenceIds:refs})};
}

async function makeStore(t:{after(fn:()=>unknown):void}){
 const dbName=crypto.randomUUID(),db=new Store(dbName),peer=new Store(dbName);
 t.after(()=>Promise.all([db.close(),peer.close()]));
 const host=new LocalAssetWorkbench(db);
 return {db,peer,call:(request:Parameters<LocalAssetWorkbench['handle']>[1],doc='trusted-document')=>host.handle(doc,request)};
}
const operation=()=>crypto.randomUUID();
const input=(revision:number)=>({cardId:card.id,cardUpdatedAt:card.updatedAt,revision,operationId:operation()});
const captured=async(db:Store)=>Promise.all(TABLES.map(table=>db.all(table)));

test('P09 displays only a version-bound local thumbnail; preview/cancel are read-only and races preserve the original bytes',async t=>{
 const {db,peer,call}=await makeStore(t);
 const local=figure('local'),foreign={...figure('external'),sourceUrl:'https://example.invalid/external.png'};
 await db.put('templates',template);
 await db.saveAsset(local);await db.saveAsset(foreign);
 const before=await captured(db);
 await assert.rejects(async()=>call({op:'cover.read',target},''),/独立工作台/);
 await assert.rejects(async()=>call({op:'cover.preview',target,assetId:foreign.id}),/不可用/);
 const preview=await call({op:'cover.preview',target,assetId:local.id}) as Awaited<ReturnType<import('../src/background/template-cover').TemplateCovers['preview']>>;
 assert.equal(preview.url,'data:image/webp;base64,'+Buffer.from('thumb local').toString('base64'));
 assert.deepEqual(await captured(db),before);
 const denied={op:'cover.confirm',target,previewId:preview.id,operationId:operation()} as const;
 await assert.rejects(async()=>call(denied,'different-document'),/重新预览/);
 await peer.put('images',{id:local.id,blob:figure('change').blob,thumb:local.thumb});
 await assert.rejects(async()=>call(denied),/不可用/);
 assert.equal(await call({op:'cover.receipt',target,operationId:denied.operationId}),null);
 await peer.saveAsset(local);
 await call({op:'cover.cancel',previewId:preview.id});
 await assert.rejects(async()=>call(denied),/重新预览/);
 const staged=await call({op:'cover.preview',target,assetId:local.id}) as typeof preview;
 const submitted={op:'cover.confirm',target,previewId:staged.id,operationId:operation()} as const;
 const receipt=await call(submitted);
 assert.deepEqual(await call(submitted),receipt);
 await assert.rejects(async()=>call(submitted,'another-document'),/重新预览/);
 assert.deepEqual(await call({op:'cover.receipt',target,operationId:submitted.operationId}),receipt);
 assert.deepEqual(await call({op:'cover.read',target}),{registered:true,url:preview.url});
 assert.deepEqual(await db.get('templates',template.id),template);
 assert.equal((await db.all('jobs')).length,0);
 await peer.put('templates',{...template,version:template.version+1});
 await assert.rejects(async()=>call({op:'cover.read',target}),/重新预览/);
 assert.deepEqual(await call({op:'cover.receipt',target,operationId:submitted.operationId}),receipt);
 assert.deepEqual(await call({op:'cover.read',target:{...target,version:target.version+1}}),{registered:false,url:null});
});

test('P10 confirms four separate candidate types and composes same-card real face/body sources without changing identity',async t=>{
 const {db,peer,call}=await makeStore(t);
 const parts=['face','body','front','side','back','expression','same-as-face'];
 for(const id of parts)await db.saveAsset(figure(id,id==='same-as-face'?'face':id));
 await db.put('cards',card);
 type Receipt={id:string;revision:number};
 const mutate=async(mutation:CharacterMediaMutation)=>await call({op:'person.mutate',mutation}) as Receipt;
 const stage=async(revision:number,mediaKind:'face'|'headless-body'|'whole-body'|'expression',assetIds:string[])=>
  mutate({kind:'stage',...input(revision),mediaKind,assetIds});
 const faceRequest={kind:'stage',...input(0),mediaKind:'face',assetIds:['face']} as const;
 const face=await mutate({...faceRequest,assetIds:['face']});
 const body=await stage(1,'headless-body',['body']);
 await assert.rejects(mutate({kind:'combine',...input(2),reviewed:true,faceVersionId:face.id,bodyVersionId:body.id}),/独立部件/);
 await assert.rejects(stage(2,'whole-body',['face','same-as-face','back']),/独立部件/);
 const full=await stage(2,'whole-body',['front','side','back']);
 const expression=await stage(3,'expression',['expression']);
 await assert.rejects(mutate({kind:'confirm',...input(2),reviewed:true,versionId:face.id}),/已变化/);
 assert.equal(await call({op:'person.image',cardId:card.id,versionId:full.id,index:1}),
  'data:image/webp;base64,'+Buffer.from('thumb side').toString('base64'));
 await peer.put('images',{id:'expression',blob:figure('substitute').blob,thumb:figure('expression').thumb});
 await assert.rejects(mutate({kind:'confirm',...input(4),reviewed:true,versionId:expression.id}),/不可用/);
 assert.equal(await call({op:'person.image',cardId:card.id,versionId:expression.id,index:0}),null);
 await mutate({kind:'confirm',...input(4),reviewed:true,versionId:face.id});
 await mutate({kind:'confirm',...input(5),reviewed:true,versionId:body.id});
 await assert.rejects(mutate({kind:'combine',...input(6),reviewed:true,faceVersionId:face.id,bodyVersionId:full.id}),/独立部件/);
 const pair={kind:'combine',...input(6),reviewed:true,faceVersionId:face.id,bodyVersionId:body.id} as const;
 const combination=await mutate(pair);
 assert.equal(combination.revision,7);
 assert.deepEqual(await mutate(pair),combination);
 assert.deepEqual(await mutate({...faceRequest,assetIds:['face']}),face);
 assert.deepEqual(await call({op:'person.receipt',cardId:card.id,operationId:faceRequest.operationId}),face);
 assert.deepEqual(await db.get('cards',card.id),card);
 assert.equal((await db.all('jobs')).length,0);
 await peer.put('cards',{...card,createdAt:999});
 await assert.rejects(async()=>call({op:'person.image',cardId:card.id,versionId:face.id,index:0}),/已变化/);
});

test('P11 transactional closure protects real new relations and preserves valid legacy ZIP scopes',async t=>{
 const {db,peer,call}=await makeStore(t);
 await db.put('cards',card);await db.put('templates',template);
 const cover=figure('cover'),face=figure('face-for-archive'),free=figure('free'),ordinary=figure('other-card-source');
 for(const item of [cover,face,free,ordinary])await db.saveAsset(item);
 const otherCard={...card,id:'other-card',mainSourceId:ordinary.id,sourceIds:[ordinary.id]};
 const otherTemplate=DEFAULT_TEMPLATES.find(item=>item.id!==template.id)!;
 await db.put('cards',otherCard);await db.put('templates',otherTemplate);
 const original=await exportBackup(db,DEFAULT_PREFS,{type:'template',id:template.id});
 assert.equal((await readBackup(original)).manifest.schema,1);
 // The physical purge is planned first. The second connection creates a new relation before commit.
 await updateAssetMetadata(db,[face.id],{deletedAt:1});
 const prepared=await prepareAssetPurge(db,face.id,{prefs:DEFAULT_PREFS});
 await updateAssetMetadata(peer,[face.id],{deletedAt:null});
 await call({op:'person.mutate',mutation:{kind:'stage',...input(0),mediaKind:'face',assetIds:[face.id]}});
 const untyped=await call({op:'cover.preview',target,assetId:cover.id}) as {id:string};
 await call({op:'cover.confirm',target,previewId:untyped.id,operationId:operation()});
 await updateAssetMetadata(peer,[cover.id,face.id,free.id],{deletedAt:1});
 await assert.rejects(db.write(prepared),/已变化|仍被/);
 const before=await captured(db);
 for(const id of [cover.id,face.id]){
  await assert.rejects(db.write(await prepareAssetPurge(db,id,{prefs:DEFAULT_PREFS})),/仍被.*引用/);
  assert.deepEqual(await captured(db),before);
 }
 await db.write(await prepareAssetPurge(db,free.id,{prefs:DEFAULT_PREFS}));
 assert.equal(await db.get('images',free.id),undefined);
 await assert.rejects(exportBackup(db,DEFAULT_PREFS,{type:'card',id:card.id}),/无法保留人物部件/);
 await assert.rejects(exportBackup(db,DEFAULT_PREFS,{type:'template',id:template.id}),/无法保留方案封面/);
 await assert.rejects(exportBackup(db,DEFAULT_PREFS),/无法保留/);
 const otherCardZip=await readBackup(await exportBackup(db,DEFAULT_PREFS,{type:'card',id:otherCard.id}));
 assert.equal(otherCardZip.manifest.schema,1);
 assert.deepEqual(otherCardZip.manifest.cards,[otherCard]);
 assert.deepEqual(otherCardZip.manifest.images.map(image=>image.id),[ordinary.id]);
 const otherTemplateZip=await readBackup(await exportBackup(db,DEFAULT_PREFS,{type:'template',id:otherTemplate.id}));
 assert.equal(otherTemplateZip.manifest.schema,1);
 assert.deepEqual(otherTemplateZip.manifest.templates,[otherTemplate]);
 assert.deepEqual(otherTemplateZip.manifest.images,[]);
 const priorMeta=await db.all('meta');
 await importBackup(db,original,'keep');
 assert.deepEqual(await db.all('meta'),priorMeta);
 assert.equal((await call({op:'cover.read',target}) as {url:string|null}).url,null);
});

test('P07 reopens exact historical relations and rechecks revoked classified preview without leaking other uses',async t=>{
 const {db,peer,call}=await makeStore(t);
 assert.equal(historyIdentity({}).label,'人物选图未记录');
 const frozen={cardId:'old',name:'旧人物',description:'',referenceIds:['one']};
 assert.equal(historyIdentity({identity:frozen,inputs:{...DEFAULT_PREFS.quick.inputs!,identity:false}}).label,'本次明确排除人物');
 assert.equal(historyIdentity({identity:{...frozen,referenceIds:[]}}).label,'归档人物选图为空');
 assert.deepEqual(historyIdentity({identity:frozen}),{label:'旧人物',retained:true,versionId:undefined,count:1});
 const source=figure('source'),sameName=figure('same-name'),parent=figure('parent'),work=figure('work');
 for(const item of [source,sameName,{...parent,creationId:'p'},{...work,creationId:'w'}])await db.saveAsset(item);
 const material:CategoryMaterial={outputId:'out',outputRevision:1,outputSetId:'set',track:'image',categoryId:'makeup',
  sourceId:source.id,sourceRevision:source.createdAt,callId:'call',attemptId:'attempt',digest:'synthetic',
  assetId:'category',listed:true,revision:1,grantRevision:1};
 const key=categoryMaterialKey(material.outputId,1);
 await db.saveAsset({...figure('category'),categoryReverseMaterial:{key,referenceOnly:false}} as Asset&CategoryImageMeta);
 await db.put('meta',{id:key,value:material});
 const grant:CategoryOutputGrant={outputId:'out',outputRevision:1,sourceId:source.id,
  sourceRevision:source.createdAt,grantRevision:1,scopes:['localPreview','archiveExport']};
 await db.put('meta',{id:categoryGrantId('out'),value:grant});
 await db.put('creations',creation('p',parent.id,[]));
 const saved=creation('w',work.id,['category']);
 saved.parentId='p';
 saved.snapshot.modificationReferences=[{assetId:source.id,instruction:'合成用途'}];
 await db.put('creations',saved);
 const read=(slot:import('../src/shared/history-media').HistoryMediaSlot,workAssetId=work.id)=>
  call({op:'history.read',request:{creationId:'w',workAssetId,slot,thumbnail:false}});
 await assert.rejects(async()=>call({op:'cover.preview',target:{...target,id:'absent'},assetId:'category'}),/重新预览/);
 const expected=(assetId:string,mime:string,bytes:string)=>({status:'available',assetId,name:'同名样本',
  url:'data:'+mime+';base64,'+Buffer.from(bytes).toString('base64')});
 assert.deepEqual(await read({kind:'parent'}),expected(parent.id,'image/png','parent'));
 assert.deepEqual(await read({kind:'modification',index:0}),expected(source.id,'image/png','source'));
 assert.deepEqual(await read({kind:'archived',index:0}),expected('category','image/webp','thumb category'));
 assert.deepEqual(await read({kind:'archived',index:0},sameName.id),{status:'unavailable'});
 await peer.put('meta',{id:categoryGrantId('out'),value:{...grant,scopes:['archiveExport']}});
 assert.deepEqual(await read({kind:'archived',index:0}),{status:'unavailable'});
 await peer.remove('images',parent.id);
 assert.deepEqual(await read({kind:'parent'}),{status:'unavailable'});
 await peer.put('creations',{...saved,actualReferenceIds:'invalid'} as unknown as Creation);
 assert.deepEqual(await read({kind:'archived',index:0}),{status:'unknown'});
 assert.equal((await db.get('creations','w'))?.actualReferenceIds,'invalid');
});
