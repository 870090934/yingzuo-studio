import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRequestedEvolinkDefault} from '../src/background/preferences';
import {DEFAULT_EVOLINK} from '../src/shared/evolink';
import {DEFAULT_PREFS} from '../src/shared/defaults';

test('the requested default is applied once with a backup, without changing channel or later explicit choices',async()=>{
 const old={model:'gpt-image-2',resolution:'4K',quality:'high'};
 const data:any={prefs:{...structuredClone(DEFAULT_PREFS),evolink:old,maintenance:true}};
 const originalQuick=structuredClone(data.prefs.quick);
 let writes=0;
 const storage:any={get:async()=>structuredClone(data),set:async(values:any)=>{writes++;Object.assign(data,structuredClone(values));}};
 await applyRequestedEvolinkDefault(storage);
 assert.deepEqual(data.prefs.evolink,DEFAULT_EVOLINK);assert.equal(data.prefs.evolink.model,'doubao-seedream-5.5');
 assert.deepEqual(data.prefs.quick,originalQuick);assert.equal(data.prefs.maintenance,true);
 assert.deepEqual(data.evolinkDefaultSeedream55Backup.options,old);
 data.prefs.evolink=old;
 await applyRequestedEvolinkDefault(storage);
 assert.deepEqual(data.prefs.evolink,old);assert.equal(writes,1);
});

test('a fresh profile receives the requested API default without selecting an unrelated generation channel',async()=>{
 const data:any={};const storage:any={get:async()=>structuredClone(data),set:async(v:any)=>Object.assign(data,v)};
 await applyRequestedEvolinkDefault(storage);
 assert.deepEqual(data.prefs.evolink,DEFAULT_EVOLINK);
 assert.equal(data.prefs.quick,undefined);assert.equal(data.evolinkDefaultSeedream55Backup.options,null);
});
