import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {assetSummary,createAgentSession,readonlyAgentReader,type AgentScope} from '../src/background/global-agent';
import {categoryGrantId,categoryMaterialKey,type CategoryImageMeta,type CategoryMaterial,type CategoryOutputGrant} from '../src/background/category-reverse-actions';
import {syntheticTurn} from '../src/background/global-agent-synthetic';
import {Store,TABLES} from '../src/background/store';
import type {Asset} from '../src/shared/types';
import type {ReadResult,VersionRef} from '../src/shared/global-agent';

const png=new Blob([Buffer.from(
 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQCVgAAAGAAQUSaopEAAAAAElFTkSuQmCC','base64',
)],{type:'image/png'});
function asset(id:string,name=id):Asset {
 return {id,name,kind:'source',mime:png.type,width:1,height:1,size:png.size,createdAt:1,
  favorite:false,tags:[],collection:'',sourceUrl:'https://fixture.invalid/source',blob:png,thumb:png};
}
function ok<T>(result:ReadResult<T>):T {assert.equal(result.ok,true,JSON.stringify(result));return result.data;}
function refuses<T>(result:ReadResult<T>,code='DENIED') {
 assert.equal(result.ok,false,JSON.stringify(result));
 assert.equal(result.code,code);
 assert.equal('data' in result,false);
}
async function contents(db:Store){
 const tables=await Promise.all(TABLES.map(table=>db.all(table)));
 const bytes=await Promise.all((await db.all('images')).map(async row=>[row.id,
  Buffer.from(await row.blob.arrayBuffer()),Buffer.from(await row.thumb.arrayBuffer())]));
 return {tables,bytes};
}
async function fixture(t:TestContext){
 const id='g01-isolated-'+crypto.randomUUID();
 const db=new Store(id),peer=new Store(id);
 t.after(()=>Promise.all([db.close(),peer.close()]));
 const source=asset('zz-source','原合成来源');
 await db.saveAsset(source);
 const scope:AgentScope={sessionId:'g01',workspaceId:id,revision:1,expiresAt:Date.now()+60000,
  owners:[],shotIds:[],assets:{selected:[],catalogue:true,syntheticExport:[]},jobIds:[],history:[]};
 const reader=readonlyAgentReader(await db.open());
 const session=createAgentSession(reader,()=>scope);
 async function classify(id:string,name:string,settings:{
  referenceOnly?:boolean; listed?:boolean; scopes?:CategoryOutputGrant['scopes']; revoked?:boolean; expiresAt?:number; sourceRevision?:CategoryMaterial['sourceRevision'];
 }={}){
  const key=categoryMaterialKey(id,1);
  const row:Asset&CategoryImageMeta={...asset(id,name),kind:'result',tags:['关键词-'+id],categoryReverseMaterial:{key,referenceOnly:settings.referenceOnly??false}};
  const material:CategoryMaterial={outputId:id,outputRevision:1,outputSetId:'set',track:'image',categoryId:'white',
   sourceId:source.id,sourceRevision:settings.sourceRevision??source.createdAt,callId:'call',attemptId:'attempt',digest:'e'.repeat(64),
   assetId:id,listed:settings.listed??true,revision:1,grantRevision:1};
  const grant:CategoryOutputGrant={outputId:id,outputRevision:1,sourceId:source.id,sourceRevision:material.sourceRevision,
   grantRevision:1,scopes:settings.scopes??['localPreview'],revoked:settings.revoked,expiresAt:settings.expiresAt};
  await db.saveAsset(row);
  await db.put('meta',{id:key,value:material});
  await db.put('meta',{id:categoryGrantId(id),value:grant});
  return {row,material,grant};
 }
 return {db,peer,reader,scope,session,source,classify};
}

test('G-01 catalogue filters denied rows before matching names and counting either page',async t=>{
 const {session,db,classify,scope}=await fixture(t);
 const normal=Array.from({length:24},(_,index)=>'m-'+String(index).padStart(2,'0'));
 for(const id of normal)await db.saveAsset(asset(id,'分页合成同名'));
 const hidden=await classify('a-hidden','分页合成同名',{revoked:true});
 await classify('n-hidden-tail','分页合成同名',{scopes:['archiveExport']});
 await classify('z-ref-only','分页合成同名',{referenceOnly:true,scopes:['localPreview','currentReference']});
 const req={tool:'search_assets',query:'分页合成同名'} as const;
 assert.deepEqual(ok(await session.read(req)).items.map(row=>row.id),normal);
 assert.equal(ok(await session.read(req)).nextPage,null);
 assert.deepEqual(ok(await session.read({...req,page:1})),{items:[],nextPage:null});
 for(const query of ['a-hidden','关键词-a-hidden','z-ref-only','关键词-z-ref-only','完全缺失']){
  assert.deepEqual(ok(await session.read({...req,query})),{items:[],nextPage:null});
 }
 await classify('y-authorized','分页合成同名');
 const page0=ok(await session.read(req));
 assert.deepEqual(page0.items.map(row=>row.id),normal);assert.equal(page0.nextPage,1);
 const page1=ok(await session.read({...req,page:1}));
 assert.deepEqual(page1.items.map(row=>row.id),['y-authorized']);assert.equal(page1.nextPage,null);
 for(const row of [...page0.items,...page1.items])assert.deepEqual(Object.keys(row).sort(),['id','kind','name','revision']);
 scope.assets.catalogue=false;
 scope.assets.selected=[hidden.row.id,'y-authorized',normal[0],'z-ref-only'];
 scope.revision++;
 assert.deepEqual(ok(await session.read(req)).items.map(row=>row.id),[normal[0],'y-authorized']);
});

test('G-01 detail treats expired, missing, scope-only and reference-only assets like unknown IDs',async t=>{
 const {session,scope,db,classify,source}=await fixture(t);
 const publicItem=await classify('listed','获准分类');
 const deniedItems=await Promise.all([
  classify('revoked','撤权分类',{revoked:true}),classify('expired','过期分类',{expiresAt:1}),
  classify('other-purpose','另用途',{scopes:['archiveExport','currentReference','modelSend']}),
  classify('old-reference','引用项',{referenceOnly:true}),classify('unlisted','未列目录',{listed:false}),
  classify('wrong-source-revision','来源修订不同',{sourceRevision:197}),
  classify('no-final-bytes','归档丢图'),classify('no-grant','权利记录缺失'),
 ]);
 await db.remove('images','no-final-bytes');await db.remove('meta',categoryGrantId('no-grant'));
 const request=(assetRef:VersionRef,purpose:'inspect'|'synthetic-export'='inspect')=>session.read({tool:'read_asset',assetRef,purpose});
 const visible=await assetSummary(publicItem.row);
 assert.deepEqual(ok(await request(visible)),visible);
 refuses(await request({...visible,revision:'stale'}),'STALE');
 const absent=await request({id:'absent',revision:'any'});
 for(const {row} of deniedItems){
  assert.deepEqual(await request(await assetSummary(row)),absent);
  assert.deepEqual(await request({id:row.id,revision:'any'}),absent);
 }
 scope.assets.syntheticExport=[visible];scope.revision++;
 refuses(await request(visible,'synthetic-export'));
 const ordinary=await assetSummary(source);
 scope.assets.syntheticExport=[ordinary];scope.revision++;
 assert.deepEqual(ok(await request(ordinary,'synthetic-export')),ordinary);
 const before=await contents(db);
 await request(visible);
 await session.read({tool:'search_assets',query:''});
 assert.deepEqual(await contents(db),before);
});

test('G-01 repeats live checks when the same session loses a permission or its recorded source',async t=>{
 const {session,db,peer,classify,source}=await fixture(t);
 const listed=await classify('listed','合成逐次核权');
 const search=()=>session.read({tool:'search_assets',query:listed.row.name});
 const ref=ok(await search()).items[0];assert(ref);
 const read=()=>session.read({tool:'read_asset',assetRef:ref,purpose:'inspect'});
 assert.deepEqual(ok(await read()),ref);
 await peer.put('meta',{id:categoryGrantId(ref.id),value:{...listed.grant,revoked:true}});
 assert.deepEqual(ok(await search()),{items:[],nextPage:null});
 refuses(await read());
 await peer.put('meta',{id:categoryGrantId(ref.id),value:listed.grant});
 assert.deepEqual(ok(await search()).items,[ref]);
 await peer.saveAsset({...source,deletedAt:8});
 refuses(await read());
 assert.deepEqual(ok(await search()),{items:[],nextPage:null});
 await peer.saveAsset(source);await peer.remove('images',source.id);
 refuses(await read());
 const before=await contents(db);
 await read();await search();
 assert.deepEqual(await contents(db),before);
});

test('G-01 revalidates a look-ahead match and detail before returning them',async t=>{
 const {db,peer,reader,scope,classify}=await fixture(t);
 for(let i=0;i<24;i++)await db.saveAsset(asset('a-'+String(i).padStart(2,'0'),'审批变动'));
 const classified=await classify('y-last','审批变动');
 const grantKey=categoryGrantId(classified.row.id);
 let changeAfterLookup=false;
 const session=createAgentSession({...reader,async allowsAsset(asset,purpose){
  const allowed=await reader.allowsAsset!(asset,purpose);
  if(allowed&&changeAfterLookup){
   changeAfterLookup=false;
   await peer.put('meta',{id:grantKey,value:{...classified.grant,revoked:true}});
  }
  return allowed;
 }},()=>scope);
 const search={tool:'search_assets',query:'审批变动'} as const;
 assert.equal(ok(await session.read(search)).nextPage,1);
 changeAfterLookup=true;
 const result=ok(await session.read(search));
 assert.equal(result.items.length,24);assert.equal(result.nextPage,null);
 assert.deepEqual(ok(await session.read({...search,page:1})),{items:[],nextPage:null});
 await peer.put('meta',{id:grantKey,value:classified.grant});
 changeAfterLookup=true;
 const ref=await assetSummary(classified.row);
 refuses(await session.read({tool:'read_asset',assetRef:{...ref,revision:'old'},purpose:'inspect'}));
});

test('G-01 compares exact source bytes when permission binds a content revision',async t=>{
 const {peer,session,source,classify}=await fixture(t);
 const revision=Buffer.from(await crypto.subtle.digest('SHA-256',await png.arrayBuffer())).toString('hex');
 const {row}=await classify('digest-bound','原图字节',{sourceRevision:revision});
 const assetRef=await assetSummary(row);
 const read=()=>session.read({tool:'read_asset',assetRef,purpose:'inspect'});
 assert.deepEqual(ok(await read()),assetRef);
 await peer.saveAsset({...source,blob:new Blob([new Uint8Array([1,2,3])],{type:png.type})});
 refuses(await read());
 assert.deepEqual(ok(await session.read({tool:'search_assets',query:row.name})),{items:[],nextPage:null});
});

test('G-01 local synthetic frames fail as a whole when an earlier exact row becomes unusable',async t=>{
 const {db,peer,scope,reader,classify}=await fixture(t);
 const a=asset('plain-1','合成一'),b=asset('plain-2','合成二');
 await db.saveAsset(a);await db.saveAsset(b);
 const metadata=await Promise.all([a,b].map(assetSummary));
 const classified=await classify('not-exportable','仅本地目录',{scopes:['localPreview','archiveExport']});
 const forbidden=await assetSummary(classified.row);
 scope.assets.syntheticExport=[...metadata,forbidden];
 const input={userText:'如何安排合成场景？'};
 let updateAfterBatch=false;
 const batches:string[][]=[];
 const session=createAgentSession({...reader,async assetRows(ids){
  batches.push([...ids]);
  const rows=await reader.assetRows(ids);
  if(updateAfterBatch){
   updateAfterBatch=false;await peer.saveAsset({...a,deletedAt:12});
  }
  return rows;
 }},()=>scope);
 const first=await syntheticTurn(session,input,metadata);
 assert.equal(first.ok,true);
 assert.equal(first.data.channel,'local-synthetic');assert.deepEqual(first.data.metadata,metadata);
 assert.deepEqual(batches,[['plain-1','plain-2'],['plain-1','plain-2']]);
 updateAfterBatch=true;
 assert.deepEqual(await syntheticTurn(session,input,metadata),{ok:false,sessionId:scope.sessionId,scopeRevision:scope.revision,code:'DENIED'});
 assert.deepEqual(await syntheticTurn(session,input,metadata),{ok:false,sessionId:scope.sessionId,scopeRevision:scope.revision,code:'DENIED'});
 await peer.saveAsset({...a,name:'合成一新修订'});
 assert.deepEqual(await syntheticTurn(session,input,metadata),{ok:false,sessionId:scope.sessionId,scopeRevision:scope.revision,code:'STALE'});
 assert.deepEqual(await syntheticTurn(session,input,[metadata[1],forbidden]),{ok:false,sessionId:scope.sessionId,scopeRevision:scope.revision,code:'DENIED'});
});

test('G-01 first ordinary page stops scanning after one bounded batch and opens no image or rights transaction',async t=>{
 const {db,session}=await fixture(t);
 const rows=Array.from({length:180},(_,i)=>asset('a-'+String(i).padStart(3,'0'),'普通目录'));
 await Promise.all(rows.map(({blob,thumb,...row})=>db.put('assets',row)));
 const connection=await db.open(),old=connection.transaction.bind(connection);
 const transactions:Parameters<typeof old>[0][]=[];
 connection.transaction=(...args:Parameters<typeof old>)=>{transactions.push(args[0]);return old(...args);};
 try {
  const page=ok(await session.read({tool:'search_assets',query:'普通目录'}));
  assert.equal(page.nextPage,1);
  assert.deepEqual(page.items.map(row=>row.id),rows.slice(0,24).map(row=>row.id));
  assert.deepEqual(transactions,['assets','assets']);
 }finally{connection.transaction=old;}
});
