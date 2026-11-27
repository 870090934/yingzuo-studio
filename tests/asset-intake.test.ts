import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {saveSourceAsset} from '../src/background/asset-intake';
import {sha256} from '../src/background/images';
import {Store} from '../src/background/store';
import type {Asset} from '../src/shared/types';

const bytes=new Blob(['isolated-image'],{type:'image/png'});
const website={sourceUrl:'https://source.invalid/image',pageUrl:'https://source.invalid/page-1'};
const secondPage={...website,pageUrl:'https://source.invalid/page-2'};
const make=async(blob:Blob,name:string):Promise<Asset>=>({id:crypto.randomUUID(),kind:'source',name,mime:blob.type,
 width:1,height:1,size:blob.size,createdAt:1,favorite:false,tags:[],collection:'',blob,thumb:blob});

test('source intake separates local, web, and different recorded pages even with identical bytes',async t=>{
 const db=new Store(crypto.randomUUID());t.after(()=>db.close());
 const localId=await saveSourceAsset(db,bytes,'local',{},make);
 const webId=await saveSourceAsset(db,bytes,'web',website,make);
 const secondId=await saveSourceAsset(db,bytes,'other page',secondPage,make);
 assert.equal(new Set([localId,webId,secondId]).size,3);
 assert.equal(await saveSourceAsset(db,bytes,'rename-not-requested',website,make),webId);
 assert.equal(await saveSourceAsset(db,bytes,'rename-not-requested',{},make),localId);
 assert.equal((await db.get('assets',localId))?.sourceUrl,undefined);
 assert.equal((await db.get('assets',webId))?.pageUrl,website.pageUrl);
 assert.equal((await db.get('assets',secondId))?.pageUrl,secondPage.pageUrl);
 assert.equal((await db.all('assets')).length,3);
});

test('source intake reuses matching live legacy bytes, without rebinding a recycled image',async t=>{
 const db=new Store(crypto.randomUUID());t.after(()=>db.close());
 const saved={...await make(bytes,'legacy'),...website};
 await db.saveAsset(saved);
 const key='source-'+await sha256(new Uint8Array(await bytes.arrayBuffer()));
 await db.put('meta',{id:key,value:saved.id});
 assert.notEqual(await saveSourceAsset(db,bytes,'local',{},make),saved.id);
 assert.equal(await saveSourceAsset(db,bytes,'web',website,make),saved.id);
 await db.put('assets',{...(await db.get('assets',saved.id))!,deletedAt:10});
 const nextId=await saveSourceAsset(db,bytes,'another intake',website,make);
 assert.notEqual(nextId,saved.id);
 assert.equal((await db.get('assets',saved.id))?.deletedAt,10);
 assert.equal((await db.get('meta',key))?.value,saved.id);
 assert.equal(await saveSourceAsset(db,bytes,'web',website,make),nextId);
});

test('concurrent source intake uses one stored asset and image for one exact source',async t=>{
 const name=crypto.randomUUID();
 const first=new Store(name),second=new Store(name);t.after(()=>Promise.all([first.close(),second.close()]));
 const ids=await Promise.all([saveSourceAsset(first,bytes,'one',website,make),
  saveSourceAsset(second,bytes,'two',website,make),saveSourceAsset(second,bytes,'three',website,make)]);
 assert.equal(new Set(ids).size,1);
 assert.equal((await first.all('assets')).length,1);
 assert.equal((await first.all('images')).length,1);
 assert.equal((await first.all('meta')).length,1);
 assert.equal(await (await first.asset(ids[0]))?.blob.text(),await bytes.text());
});
