import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DraftStore} from '../src/background/draft';
import {LookDraft,referenceDraftVersion} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {WorkbenchDraft} from '../src/shared/types';

for(const ledger of [false,true]){
 test('reference selection keeps the opening revision through same-image edits and reversal, ledger='+ledger,async t=>{
  const store=new Store('reference-'+crypto.randomUUID());t.after(()=>store.close());
  const original:WorkbenchDraft={sourceId:'same-photo',prompt:'甲'};
  const values:Record<string,unknown>={draft:original,prefs:structuredClone(DEFAULT_PREFS)};
  const work=new LookDraft(store,{
   get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,structuredClone(values[k])])),
   set:async patch=>{Object.assign(values,structuredClone(patch));}
  });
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
