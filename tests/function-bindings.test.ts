import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {readFunctionDefaults} from '../src/shared/function-bindings';
import {cleanPrefs} from '../src/background/backup';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {evolinkInput,probeEvolink} from '../src/shared/evolink';

test('white and sketch freeze separate registered image models in one preparation',()=>{
 const gpt={model:'gpt-image-2',resolution:'4K',quality:'high'};
 const seed={model:'doubao-seedream-4.5',resolution:'2K',quality:'medium'};
 const functionDefaults=readFunctionDefaults({revision:3,images:{white:gpt,sketch:seed}});
 const prefs=cleanPrefs({...DEFAULT_PREFS,functionDefaults});
 const request={kind:'generate' as const,sourceId:'s',provider:'evolink' as const};
 const plan=preparationPlan(request,['white','sketch'],false,[],DEFAULT_TEMPLATES,prefs,[]);
 for(const stage of plan.preparations){
  assert.equal(stage.snapshot.functionBinding?.functionId,stage.kind);
  assert.equal(stage.snapshot.functionBinding?.revision,3);
  const input=evolinkInput('离线测试','1:1',[],stage.snapshot.evolink!);
  if(stage.kind==='white'){assert.equal(input.resolution,'4K');assert.equal(input.quality,'high');}
  else {assert.equal(input.quality,'2K');assert.equal(stage.snapshot.evolink?.model,seed.model);}
 }
 assert.deepEqual(prefs.functionDefaults,functionDefaults);
 const local=preparationPlan({...request,provider:'codex'},['white'],false,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(local.preparations[0].snapshot.functionBinding,undefined);
 assert.throws(()=>readFunctionDefaults({revision:4,images:{white:{...gpt,model:'doubao-seedream-5.5'}}}));
 assert.throws(()=>readFunctionDefaults({revision:4,images:{white:{...gpt,token:'forbidden'}}}));
});

test('explicit connection status returns only safe capability evidence and never reflects native diagnostics',async()=>{
 const withPrivateFields={connected:true,reverseKeyConfigured:false,version:'1.2.3',balanceUsd:0,
  arbitrarySecret:'test-only',error:'private paths',balanceCredits:Infinity};
 let calls=0;
 assert.deepEqual(await probeEvolink(async()=>{calls++;return withPrivateFields;}),{
  connected:true,reverseKeyConfigured:false,version:'1.2.3',balanceUsd:0});
 assert.equal(calls,1);
 assert.deepEqual(await probeEvolink(async()=>({connected:true,version:'private-value'})),{connected:true});
 assert.deepEqual(await probeEvolink(async()=>{throw Error('test private value');}),{connected:false});
});
