import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DraftStore} from '../src/background/draft';
import {LookDraft,referenceDraftVersion} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {CategoryImageMeta} from '../src/background/category-reverse-actions';
import type {WorkbenchDraft} from '../src/shared/types';

for(const ledger of [false,true]){
 test('ordinary reference save validates new slot IDs and retains historical bindings, ledger='+ledger,async t=>{
  const store=new Store('rights-'+crypto.randomUUID());t.after(()=>store.close());
  const blob=new Blob(['image']);
  const image={id:'ordinary',kind:'source' as const,name:'ordinary',mime:'image/png',width:1,height:1,size:5,createdAt:1,
   favorite:false,tags:[],collection:'',blob,thumb:blob};
  const marker:CategoryImageMeta['categoryReverseMaterial']={key:'classified-output',referenceOnly:false};
  const classified={...image,id:'classified',categoryReverseMaterial:marker};
  await store.saveAsset(image);await store.saveAsset(classified);
  const inputs={source:true,identity:false,recipe:false,decompose:false,white:false};
  const original:WorkbenchDraft={sourceId:'ordinary',prompt:'旧稿',inputs};
  const values:Record<string,unknown>={draft:original,prefs:structuredClone(DEFAULT_PREFS)};
  const work=new LookDraft(store,{
   get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,structuredClone(values[k])])),
   set:async patch=>{Object.assign(values,structuredClone(patch));}
  });
  if(ledger)await work.start();
  const drafts=new DraftStore(work),authorizedState=await work.current();
  const invalid:WorkbenchDraft[]=[
   {...original,sourceId:'classified'},
   {...original,inputs:{...inputs,extraSourceIds:['classified']}},
   {...original,inputs:{...inputs,decomposeId:'ordinary',extraDecomposeIds:['classified']}},
   {...original,inputs:{...inputs,white:true,whiteId:'ordinary',extraWhiteIds:['classified']}},
   {...original,inputs:{...inputs,sketch:true,sketchId:'classified'}}
  ];
  for(const candidate of invalid){
   await assert.rejects(drafts.save(candidate,original),/分类素材/);
   assert.deepEqual((await work.get('draft')).draft,original);
   assert.deepEqual(await work.current(),authorizedState);
  }
  const adopted={...original,inputs:{...inputs,whiteId:'classified'}};
  // Seed the already-authorized relation through the separate authoritative writer.
  await work.set({draft:adopted});
  await drafts.save({...adopted,prompt:'修改正文'},adopted);
  assert.equal((await work.get('draft')).draft.inputs.whiteId,'classified');
 });

 test('reference selection keeps the opening revision through same-image edits and reversal, ledger='+ledger,async t=>{
  const store=new Store('reference-'+crypto.randomUUID());t.after(()=>store.close());
  const original:WorkbenchDraft={sourceId:'same-photo',prompt:'甲'};
  const values:Record<string,unknown>={draft:original,prefs:structuredClone(DEFAULT_PREFS)};
  const work=new LookDraft(store,{
   get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,structuredClone(values[k])])),
   set:async patch=>{Object.assign(values,structuredClone(patch));}
  });
  for(const id of ['white','same-photo'])await store.saveAsset({id,kind:'result',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,
   favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['x'])});
  if(ledger)await work.start();
  const drafts=new DraftStore(work);
  const readVersion=async()=>referenceDraftVersion(await work.current(),values.referenceDraftRevision as string|undefined);
  const opening=await readVersion(),selected={...original,inputs:{source:true,identity:false,recipe:true,decompose:false,white:true,whiteId:'white'}};
  const other={...original,prompt:'乙'};
  assert.equal((await drafts.save(other,original)).saved,true);
  assert.equal((await drafts.save(selected,original,undefined,undefined,undefined,opening)).saved,false);
  assert.deepEqual((await work.get('draft')).draft,other);
  assert.equal((await drafts.save(original,other)).saved,true);
  const fresh=await readVersion();assert.notEqual(fresh,opening);
  await assert.rejects(drafts.save(selected,original,undefined,undefined,undefined,opening),/所属草稿已变化/);
  assert.deepEqual((await work.get('draft')).draft,original);assert.equal(await readVersion(),fresh);
  assert.equal((await drafts.save(selected,original,undefined,undefined,undefined,fresh)).saved,true);
  assert.equal((await work.get('draft')).draft.inputs.whiteId,'white');
 });
}
