import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareAssetPurge} from '../src/background/asset-retention';
import {LegacyDraftCopy,legacyCopyKey} from '../src/background/legacy-draft-copy';
import {LookDraft} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {Asset,Job,WorkbenchDraft} from '../src/shared/types';

const inputs={source:false,recipe:true,identity:false,decompose:false,white:false};
const blob=new Blob(['synthetic']);
function image(id:string):Asset{
 return {id,kind:'source',name:'同名',mime:'image/png',width:1,height:1,size:blob.size,
  createdAt:1,deletedAt:4,favorite:false,tags:[],collection:'',blob,thumb:blob};
}
const context={draft:{},prefs:DEFAULT_PREFS};
const job:Job={id:'prepared',kind:'white',groupId:'group',stage:'done',status:'done',index:0,createdAt:2,updatedAt:3,
 snapshot:{mode:'prompt',batch:'variants',count:1,prompt:'image-name-only',ratio:'1:1',variables:{},preserve:[]},resultIds:['bound-result']};

test('a compatibility copy made after purge preparation retains every real reference on a second connection',async t=>{
 const name=crypto.randomUUID(),db=new Store(name),peer=new Store(name);t.after(async()=>{await db.close();await peer.close();});
 const draft:WorkbenchDraft={sourceId:'main',prompt:'image-name-only',inputs:{...inputs,extraSourceIds:['extra-sample'],
  decomposeId:'board',extraDecomposeIds:['extra-board'],whiteId:'white',extraWhiteIds:['extra-white'],sketchId:'sketch'},
  preparationJobs:{white:job.id}};
 const ids=['main','extra-sample','board','extra-board','white','extra-white','sketch','bound-result'];
 for(const id of [...ids,'image-name-only'])await db.saveAsset(image(id));
 await db.put('jobs',job);
 const pending=await Promise.all(ids.map(id=>prepareAssetPurge(db,id,context)));
 const owner=new LookDraft(peer,{get:async()=>({draft,prefs:DEFAULT_PREFS}),set:async()=>{throw Error('unexpected write');}});
 const copies=new LegacyDraftCopy(peer,owner,async()=>draft);
 const first=await copies.inspect();await copies.save(first.digest,first.revision,'edited');
 const record=await peer.get('meta',legacyCopyKey);
 for(const [i,ops] of pending.entries()){
  await assert.rejects(db.write(ops),/仍被.*引用/,ids[i]);
  assert.equal(await (await db.asset(ids[i]))?.blob.text(),'synthetic');
 }
 assert.deepEqual(await db.get('meta',legacyCopyKey),record);
 assert.deepEqual(await db.get('jobs',job.id),job);
 await db.write(await prepareAssetPurge(db,'image-name-only',context));
 assert.equal(await db.asset('image-name-only'),undefined);
});
