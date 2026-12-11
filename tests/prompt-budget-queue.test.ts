import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {DEFAULT_EVOLINK} from '../src/shared/evolink';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';

test('PB02 a later oversized reference blocks the entire actual upload list',async()=>{
 const db=new Store('budget-image-limit-'+crypto.randomUUID());let uploads=0,submits=0;
 const bridge:JobBridge={async upload(){uploads++;return 'test'},async submit(){submits++;throw Error('unexpected')},
  async query(){throw Error('unexpected')},async cancel(){throw Error('unexpected')},async download(){throw Error('unexpected')}};
 const manager=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),undefined,bridge);
 try{
  const secondBytes=10485761;
  for(const [id,blob] of [['one',new Blob(['a'])],['two',new Blob([new Uint8Array(secondBytes)])]] as const){
   await db.put('images',{id,blob,thumb:new Blob()});
  }
  const [job]=await manager.create({kind:'generate',provider:'evolink',evolink:{...DEFAULT_EVOLINK,model:'doubao-seedream-4.5'},
   sourceId:'one',mode:'reference',prompt:'双样片',inputs:{source:true,extraSourceIds:['two'],identity:false,recipe:true,decompose:false,white:false}});
  for(let i=0;i<400;i++){
   const current=await db.get('jobs',job.id);
   if(current?.status==='failed'){
    assert.match(current.error!,/第2张图/);assert.match(current.error!,/10485761 \/ 10485760 imageBytes/);
    assert.equal(current.nativeId,undefined);assert.equal(uploads,0);assert.equal(submits,0);return;
   }
   await new Promise(r=>setTimeout(r,10));
  }
  assert.fail('超限作业未在发送前明确结束');
 }finally{await db.close()}
});
test('PB01 the 48,000 composition cap remains separately observable from the compiled and wrapped prompt',async()=>{
 const db=new Store('budget-draft-'+crypto.randomUUID());
 const bridge:JobBridge={upload:async()=>{throw Error('unexpected')},submit:async()=>{throw Error('unexpected')},
  query:async()=>{throw Error('unexpected')},cancel:async()=>{throw Error('unexpected')},download:async()=>{throw Error('unexpected')}};
 const manager=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS));
 try{
  for(const length of [48000,48001]){
   const request={kind:'generate' as const,prompt:'x'.repeat(length),mode:'prompt' as const,count:1};
   const [report]=await manager.previewBudget(request);
   assert.equal(report.stages[0].measured.utf16CodeUnits,length);
   assert.equal(report.violations.some(v=>v.stage==='draft-composition'),length>48000);
   assert(report.violations.some(v=>v.stage==='compiled-prompt'));
   assert.equal((await db.all('jobs')).length,0);
   await assert.rejects(()=>manager.create(request),/过长|超过/);assert.equal((await db.all('jobs')).length,0);
  }
 }finally{await db.close()}
});
