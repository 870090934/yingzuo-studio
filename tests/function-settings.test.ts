import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Store} from '../src/background/store';
import {LookDraft} from '../src/background/look-draft';
import {changeFunctionSettings,readSettingsReceipt} from '../src/background/function-settings';
import {DEFAULT_EVOLINK} from '../src/shared/evolink';
import {DEFAULT_PREFS} from '../src/shared/defaults';

test('durable settings and original undo receipts share the active ledger transaction and cannot roll back later settings',async()=>{
 const store=new Store('function-settings-'+crypto.randomUUID());
 const workbench=new LookDraft(store,{get:async()=>({prefs:DEFAULT_PREFS}),set:async()=>{throw Error('legacy write');}});
 const change={operationId:'one',functionId:'white',expectedRevision:0,options:DEFAULT_EVOLINK};
 try{
  await assert.rejects(changeFunctionSettings(workbench,change),/存储/);
  assert.equal(await workbench.current(),undefined);
  await workbench.start();
  const first=await changeFunctionSettings(workbench,change);
  assert.deepEqual(await changeFunctionSettings(workbench,change),first);
  assert.deepEqual(await readSettingsReceipt(workbench,'one'),first);
  await assert.rejects(changeFunctionSettings(workbench,{...change,options:null}),/不同/);
  const undo={operationId:'undo-one',expectedRevision:1,undoOf:'one'};
  const reverted=await changeFunctionSettings(workbench,undo);
  assert.deepEqual(await changeFunctionSettings(workbench,undo),reverted);
  assert.deepEqual((await workbench.current())!.prefs.functionDefaults,{revision:2,images:{}});
  await changeFunctionSettings(workbench,{...change,operationId:'two',expectedRevision:2});
  await assert.rejects(changeFunctionSettings(workbench,{...undo,operationId:'other',expectedRevision:3}),/无法撤销/);
  assert.equal(await readSettingsReceipt(workbench,'other'),null);
  assert.equal((await workbench.current())!.prefs.functionDefaults?.revision,3);
  assert.deepEqual(await store.all('jobs'),[]);
 }finally{await store.close();}
});
