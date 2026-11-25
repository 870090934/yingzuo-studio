import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSnapshot,jobFingerprint} from '../src/shared/domain';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {cleanPrefs} from '../src/background/backup';
import {DEFAULT_EVOLINK,evolinkOptions,evolinkInput} from '../src/shared/evolink';

const options={model:'gpt-image-2',resolution:'1K',quality:'medium'};
test('EvoLink provider and selected model survive preferences and freeze into ordinary/preparation jobs',()=>{
 const prefs:any=cleanPrefs({...structuredClone(DEFAULT_PREFS),evolink:options,quick:{...DEFAULT_PREFS.quick,provider:'evolink'}} as any);
 assert.equal(prefs.quick.provider,'evolink');assert.deepEqual(prefs.evolink,options);
 const request:any={kind:'generate',mode:'prompt',prompt:'蓝色立方体',preserveFrom:{identity:[],reference:[]}};
 const snapshot:any=makeSnapshot(request,[],[],prefs,[]);
 assert.equal(snapshot.provider,'evolink');assert.deepEqual(snapshot.evolink,options);
 prefs.evolink.model='doubao-seedream-4.5';prefs.evolink.resolution='2K';assert.equal(snapshot.evolink.model,'gpt-image-2');
 assert.notEqual(jobFingerprint('generate',snapshot),jobFingerprint('generate',{...snapshot,evolink:{...options,model:'doubao-seedream-4.5',resolution:'2K'}} as any));
 const plan=preparationPlan({...request,sourceId:'sample'},['decompose','white'],false,[],[],prefs,[]);
 assert.ok(plan.preparations.every(p=>(p.snapshot as any).evolink.model==='doubao-seedream-4.5'));
 assert.ok(plan.preparations.every(p=>p.snapshot.identity===undefined&&p.snapshot.sourceId==='sample'));
});
test('EvoLink preferences reject secrets, unsupported models and executable overrides',()=>{
 for(const extra of [{apiKey:'secret'},{path:'C:/evil.exe'},{model:'unknown-model'}])assert.throws(()=>cleanPrefs({...DEFAULT_PREFS,evolink:{...options,...extra}} as any));
});

test('Seedream 5.5 is the default image model and sends its own resolution and reference parameters',()=>{
 assert.equal(DEFAULT_EVOLINK.model,'doubao-seedream-5.5');
 assert.equal(cleanPrefs({}).evolink?.model,'doubao-seedream-5.5');
 const urls=Array.from({length:10},(_,i)=>`https://example.test/${i}.png`),prompt='保持本次参考图中的造型。'.repeat(250);
 for(const resolution of ['1K','1.5K','2K']){
  const settings=evolinkOptions({...DEFAULT_EVOLINK,resolution});
  assert.deepEqual(evolinkInput(prompt,'3:4',urls,settings),{prompt,size:'3:4',image_urls:urls,quality:resolution});
 }
 assert.throws(()=>evolinkInput('静物','1:1',[...urls,'https://example.test/11.png'],DEFAULT_EVOLINK),/10.*参考图/);
 assert.equal(evolinkOptions({...DEFAULT_EVOLINK,resolution:'4K'}).resolution,'2K');
 assert.throws(()=>evolinkOptions({...DEFAULT_EVOLINK,model:'seedance5.5'}),/不受支持/);
 assert.throws(()=>evolinkOptions({...DEFAULT_EVOLINK,model:'gpt-image-2',resolution:'1.5K'}),/GPT Image 2/);
 const legacy=evolinkOptions({...DEFAULT_EVOLINK,model:'doubao-seedream-4.5',resolution:'4K'});
 assert.deepEqual(evolinkInput('旧任务','auto',[],legacy),{prompt:'旧任务',size:'auto',n:1,quality:'4K'});
});
