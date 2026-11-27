// Reference acceptance fixture. All deliveries, quotes and receipts below are synthetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const {processors}=read('./templates.json'),c=read('./output-contract.json');
const cases=[];
function test(name,run){run();cases.push(name);}
const request={selected:['hair','white'],globalMode:'image',overrides:{hair:'image'},includeOverallPrompt:true};
function resolve(req){
  assert.ok(c.hostFields.globalMode.includes(req.globalMode));
  return req.selected.map(id=>{
    const proc=processors.find(p=>p.categoryId===id),explicit=Object.hasOwn(req.overrides,id);
    const mode=explicit?req.overrides[id]:req.globalMode;
    assert.ok(proc&&c.hostFields.globalMode.includes(mode));
    return {id,mode,explicit,tracks:proc.modes[mode].parts};
  });
}
test('all-ten-by-three',()=>{
  for(const p of processors)for(const mode of c.hostFields.globalMode){
    assert.deepEqual(resolve({selected:[p.categoryId],globalMode:mode,overrides:{}})[0].tracks,
      mode==='both'?['text','image']:[mode]);
  }
});
test('global-changed-equal-valued-explicit-stays',()=>{
  const next=resolve({...request,globalMode:'both'});
  assert.deepEqual(next.map(x=>[x.id,x.mode,x.explicit]),[['hair','image',true],['white','both',false]]);
});
test('advanced-exit-summary-and-reopen-preserve-sparse-overrides',()=>{
  const stored=JSON.parse(JSON.stringify(request));assert.deepEqual(resolve(stored),resolve(request));
  assert.equal(resolve(stored).filter(x=>x.explicit).length,1);
});
test('advanced-only-selected-and-no-unselected-work',()=>{
  assert.deepEqual(resolve({...request,selected:['white']}).map(x=>x.id),['white']);
});
test('explicit-restore-only-target',()=>{
  const s=structuredClone({...request,globalMode:'text',overrides:{hair:'image',white:'both'}});
  delete s.overrides.hair;
  assert.deepEqual(resolve(s).map(x=>[x.mode,x.explicit]),[['text',false],['both',true]]);
});
function plan(req,models){
  const selected=resolve(req);
  return {whole:req.includeOverallPrompt===true,
    categories:selected.map(({id,mode,tracks})=>({id,mode,parts:tracks.map(track=>{
      const cap=models[id]?.[track];
      const eligible=cap?.verified===true&&cap.transferAllowed===true&&Number.isFinite(cap.quote)&&cap.quote>=0;
      return {track,eligible,quote:eligible?cap.quote:null};
    })}))};
}
const whiteImage={verified:true,transferAllowed:true,quote:4};
test('whole-is-independent-and-no-text-task-in-image-only',()=>{
  for(const globalMode of c.hostFields.globalMode)assert.deepEqual(plan({...request,selected:[],globalMode},{}),{whole:true,categories:[]});
  assert.deepEqual(plan({...request,selected:['white']},{white:{image:whiteImage}}).categories[0].parts.map(x=>x.track),['image']);
});
test('unknown-text-capability-never-substitutes-image',()=>{
  const p=plan({...request,selected:['white'],globalMode:'both'},{white:{image:whiteImage}}).categories[0];
  assert.deepEqual(p.parts,[{track:'text',eligible:false,quote:null},{track:'image',eligible:true,quote:4}]);
  assert.ok(!p.parts.every(x=>x.eligible)); // do not start the available part as if both were authorized
});
test('unknown-quote-or-transfer-denial-blocks',()=>{
  for(const cap of [{...whiteImage,quote:null},{...whiteImage,transferAllowed:false}]){
    assert.equal(plan({...request,selected:['white']},{white:{image:cap}}).categories[0].parts[0].eligible,false);
  }
});
const binding={sourceId:'fixture',sourceRevision:'1',categoryId:'hair',childId:'h1',outputSetId:'set1'};
const task=(track,attemptId,outputId)=>({...binding,track,callId:'call-'+attemptId,attemptId,outputId,outputRevision:'1'});
const t=task('text','a1','text1'),i=task('image','a2','image1');
function receiptMatches(target,receipt){
  return [...c.hostFields.categoryGrouping,...c.hostFields.trackIdentity].every(k=>target[k]===receipt[k]);
}
function textResult(target,receipt){
  return target.track==='text'&&receiptMatches(target,receipt)&&receipt.provenance==='verified-model-return'
    &&typeof receipt.returnedDescription==='string'&&!!receipt.returnedDescription.trim()
    &&![receipt.originalInstruction,receipt.submittedPrompt].some(body=>typeof body==='string'&&body.trim()===receipt.returnedDescription.trim());
}
test('actual-text-only-verified-reply',()=>{
  const reply={...t,provenance:'verified-model-return',returnedDescription:'额前发束向画面左侧聚拢。'};
  assert.ok(textResult(t,reply));
  for(const patch of [{attemptId:'other'},{sourceRevision:'0'},{track:'image'},{provenance:'compiled-instruction'},{returnedDescription:''},{submittedPrompt:reply.returnedDescription}]){
    assert.ok(!textResult(t,{...reply,...patch}));
  }
  assert.ok(!textResult(t,{...t,originalInstruction:'描述头发',submittedPrompt:'请输出描述'}));
});
test('partial-retry-preserves-sibling',()=>{
  const state=[{...t,status:'succeeded',saved:true},{...i,status:'failed',saved:false}];
  const retry=state.filter(x=>x.status==='failed').map(x=>({...x,attemptId:'a3',callId:'call-a3',status:'awaiting-quote'}));
  assert.equal(retry.length,1);assert.equal(retry[0].track,'image');
  assert.equal(retry[0].outputSetId,t.outputSetId);assert.ok(!receiptMatches(retry[0],i));
  assert.ok(state[0].saved);assert.equal(state[0].attemptId,'a1');
});
test('uncertain-is-not-failed',()=>{
  assert.deepEqual([{...i,status:'unknown'}].filter(x=>x.status==='failed'),[]);
});
function canAdopt(x){return x.confirmed&&x.ownerMatches&&x.unique&&x.current&&!x.locked&&x.writable;}
test('keep-raw-and-only-adopt-confirmed-mapped',()=>{
  const original={returnedDescription:'后侧被遮挡。',confirmed:true,ownerMatches:true,unique:true,current:true,locked:false,writable:true};
  assert.ok(canAdopt(original));
  for(const patch of [{confirmed:false},{ownerMatches:false},{unique:false},{current:false},{locked:true},{writable:false}]){
    const item={...original,...patch};assert.ok(!canAdopt(item));assert.equal(item.returnedDescription,original.returnedDescription);
  }
});
console.log(JSON.stringify({scope:'configuration-reference-only',matrixCells:processors.length*c.hostFields.globalMode.length,cases,remoteCalls:0,actualPrice:null},null,2));
