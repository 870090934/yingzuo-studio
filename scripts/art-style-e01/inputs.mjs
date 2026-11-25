import assert from 'node:assert/strict';
import {target,index,allowed} from './contract.mjs';

export function validateInputs(pkg,caseData,step,prior){
 const {scene,fixture,opts,controls}=pkg,op=step.operation;
 const contract=fixture.operationContracts[op.type];assert.ok(contract?.input,'unknown operation '+op.type);
 const {required,optional,additionalFields}=contract.input;assert.equal(additionalFields,false);
 const entries=index(caseData.entries,'entryId');
 function check(type,value){
  if(type.endsWith('[]')&&type!=='Winner[]'){assert.ok(Array.isArray(value));for(const item of value)check(type.slice(0,-2),item);return;}
  if(type==='True'){assert.equal(value,true);return;}
  if(type==='LayerOperands'){
   const keys=Object.keys(value).sort().join();assert.ok(['base,overlay','lowerLayer,upperLayer'].includes(keys));
   const refs=Object.values(value);assert.ok(refs[0]!==refs[1]&&refs.every(x=>Object.hasOwn(scene.namedLayerMedia,x))&&refs[0].split('/')[0]===refs[1].split('/')[0]);return;
  }
  if(type==='Winner[]'){
   const keys=new Set();assert.ok(Array.isArray(value));for(const v of value){assert.deepEqual(Object.keys(v).sort(),['entryId','property','target']);check('EntryId',v.entryId);check('PropertyId',v.property);check('TargetRef',v.target);const k=v.target+'/'+v.property;assert.ok(!keys.has(k));keys.add(k);}return;
  }
  if(type==='UntrustedMirrorPayload'){
   assert.ok(value&&typeof value==='object');const names=Object.keys(value).sort().join();
   assert.ok(['attemptedOperation,target','requestedText,target'].includes(names));check('TargetRef',value.target);check('string',value.attemptedOperation??value.requestedText);return;
  }
  assert.ok(typeof value==='string'&&value.trim(),'invalid '+type);
  switch(type){
   case 'GridCellRef':assert.equal(target(scene,value)[0].kind,'cell');break;
   case 'StableTargetId':assert.ok(scene.targets.some(t=>t.ref===value));break;
   case 'PersonRevisionRef':case 'PersonLeafRef':{
    const [t]=target(scene,value);assert.ok(t.kind==='person'&&value.includes('@')&&(type==='PersonLeafRef')===(t.region!=='*'));break;
   }
   case 'TargetRef':target(scene,value);break;
   case 'EntryId':assert.ok(entries.has(value));break;
   case 'OptionId':assert.ok(opts.has(value));break;
   case 'ContextControlId':assert.ok(controls.has(value));break;
   case 'PropertyId':assert.ok([...opts.values()].some(o=>o.typedMeaning.property===value));break;
   case 'ScreenTraceId':assert.ok(opts.get(value)?.conditionalPromptRuleIds?.includes('protected-person-adjacency'));break;
   case 'FusionMode':assert.ok(['by-target','process-overlay','property-borrow'].includes(value));break;
   case 'HalftoneScenario':assert.ok(['without-person','person-present-target-not-adjacent'].includes(value));break;
   case 'TrustedEventId':case 'ArchiveRef':case 'CharacterRevisionFixtureId':{
    const table=type==='TrustedEventId'?scene.trustedEvents:type==='ArchiveRef'?scene.archiveFixtures:scene.characterRevisionFixtures;
    assert.equal(table[value]?.caseId,caseData.id,'out-of-case '+value);break;
   }
   case 'DraftRevision':assert.ok(Object.values(scene.draftRevisions).includes(value));break;
   case 'UntrustedSource':assert.ok(['import','art-style-selection'].includes(value));break;
   case 'AssetRef':assert.ok(scene.sourceRefs.some(r=>r.assetId===value));break;
   case 'PriorStepId':assert.ok(prior.includes(value));break;
   case 'Revision':assert.equal(target(scene,op.target)[0].revision,value);break;
   case 'Disabled':assert.equal(value,'disabled');break;
   case 'Graphite':assert.equal(value,'graphite');break;
   case 'RequestId':case 'BranchId':case 'ExactText':case 'string':break;
   default:throw Error('unknown contract input type '+type);
  }
 }
 for(const k of Object.keys(required))assert.ok(Object.hasOwn(op,k),'missing field '+k);
 for(const [k,v] of Object.entries(op))if(k!=='type'){assert.ok(Object.hasOwn(required,k)||Object.hasOwn(optional,k),'unexpected field '+k);check(required[k]??optional[k],v);}
 if(op.entryId&&(op.optionIds||op.optionId)){
  const entry=entries.get(op.entryId),source=(entry.kind==='fixture'?pkg.virtual:pkg.presets).get(entry.presetId);
  const ids=op.optionIds??[op.optionId];assert.ok(ids.length&&new Set(ids).size===ids.length);
  assert.ok(ids.every(id=>allowed(source).has(id)),'option outside declared source');
 }
 if(op.type==='set'){
  const canSet=caseData.entries.some(e=>e.kind==='library'&&allowed(pkg.presets.get(e.presetId)).has(op.optionId)&&
   target(scene,op.target).every(t=>e.targets.flatMap(ref=>target(scene,ref)).some(r=>r.id===t.id)));
  assert.ok(canSet,'set outside entry binding');
 }
 if(op.type==='replace-instance-and-preview')assert.ok(scene.replacementTargets.includes(target(scene,op.to)[0].id));
 if(op.type==='try-untrusted-context-control'){
  const mirror=controls.get(op.controlId);
  assert.ok(mirror.typedMeaning.owner==='CharacterContext'?'attemptedOperation' in op.payload:'requestedText' in op.payload);
 }
 if(contract.effect==='trusted-fixture-event'&&step.expected.state==='blocked'){
  assert.ok(contract.failureContract.reasons.includes(step.expected.reason));
  for(const field of contract.failureContract.requiredExpectedFields)assert.ok(Object.hasOwn(step.expected,field));
 }
 assert.ok(contract.outputStates.includes(step.expected.state));
 for(const key of fixture.runnerContract.expectedByState[step.expected.state])assert.ok(Object.hasOwn(step.expected,key),'missing assertion '+key);
}
