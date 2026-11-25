import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {coordinateFields,requestFields,targetFields,exactGrant} from './grant-key.mjs';

const evidence={source:process.env.PORTRAIT_RESEARCH_SHA, files:{}, anchors:[], stages:{}, probes:{}};
function read(name) {
  const bytes=readFileSync(join(process.env.PORTRAIT_FIXTURE_ROOT,name+'.json'));
  evidence.files[name]=createHash('sha256').update(bytes).digest('hex');
  return JSON.parse(bytes);
}
const legacy=read('research'), input=read('authorization');
const catalogs={R01:read('r01').cards.flatMap(c=>c.options??[]), R02:read('r02').studyTechniques};
function build(c,id) {
  const {targetId,optionSource,...choice}=c.requests[id];
  const option=catalogs[optionSource].find(o=>o.id===choice.optionId);
  assert.equal(option.typedMeaning.property,choice.semanticProperty);
  assert.equal(option.typedMeaning.owner,choice.owner);
  assert.ok(option.typedMeaning.targetTypes.includes('personRegion'));
  assert.equal(option.requiresContext.requiredValues?.operation ?? option.requiresContext.requiredOperation,choice.operation);
  const target=c.targets[targetId];
  if(option.targetSlot) assert.equal(target.leafRegionId.split('.')[0],option.targetSlot);
  return {...target,...choice};
}
function legacyKey(k) {
  return {owner:k.owner,optionId:k.optionId,property:k.semanticProperty,draftRevision:k.draftId+'@'+k.draftRevision,
    shotId:k.shotId,personInstance:k.personInstance,personInstanceRevision:k.personInstanceRevision,characterCardId:k.characterCardId,
    characterRevision:k.characterRevision,leafRegionId:k.leafRegionId,operation:k.operation};
}
test('final #24 research input and independent grant ledger against the R03 coordinate gate',()=>{
  assert.equal(input.notExecutable,true);
  assert.equal(input.lookRegistrationBlocked,true);
  assert.equal(input.contract.executableGrant,false);
  for(const k of ['defaultGrants','defaultAttachments','productionPresetIds']) assert.deepEqual(input[k],[]);
  assert.deepEqual(input.contract.targetFields,targetFields);
  assert.deepEqual(input.contract.requestFields,requestFields);
  evidence.anchors=legacy.protections.profiles.find(p=>p.id==='COS-WARDROBE').anchors;
  assert.equal(evidence.anchors.length,8);
  for(const c of input.cases) for(const phase of c.phases) {
    const current=phase.currentTargetIds.map(id=>c.targets[id]);
    const approvals=phase.grantIds.map(id=>({...input.syntheticApprovals[id],id}));
    const actual={eligible:{},rejected:{}}, keys=[];
    for(const id of phase.requestIds) {
      const req=build(c,id), verdict=exactGrant(req,current,approvals);
      if(verdict.grant){actual.eligible[id]=verdict.grant.id;keys.push(req);}
      else actual.rejected[id]=verdict.reason;
    }
    assert.deepEqual(actual,phase.expected);
    if(['F05-MAIN','F08-AFTER'].includes(phase.id)){
      assert.deepEqual(keys.map(legacyKey),legacy.caseRefinements.find(f=>f.id===c.id).expected.effectiveTechniqueKeys);
    }
    evidence.stages[phase.id]={...actual,keys};
  }
  assert.equal(Object.keys(evidence.stages).length,4);
});
test('missing and changed coordinates, wildcard and partial approvals cannot match',()=>{
  const spec=input.referenceProbes.control;
  const c=input.cases.find(c=>c.id===spec.caseId), req=build(c,spec.requestId), grant=input.syntheticApprovals[spec.grantId];
  assert.ok(exactGrant(req,[req],[grant]).grant);
  for(const field of coordinateFields){
    const missing={...req}, omitted={...grant}, altered={...req,[field]:req[field]+'-changed'};
    delete missing[field];delete omitted[field];
    const verdicts=[exactGrant(missing,[req],[grant]),exactGrant(req,[req],[omitted]),exactGrant(altered,[altered],[grant])];
    assert.equal(verdicts[0].reason,input.referenceProbes.expectedRemoval);
    assert.equal(verdicts[1].reason,input.referenceProbes.expectedRemoval);
    assert.ok(verdicts[2].reason && verdicts[2].reason !== 'stale-request-target' && !verdicts[2].grant);
    evidence.probes[field]=verdicts.map(v=>v.reason);
  }
  const split=exactGrant(req,[req],[{...grant,semanticProperty:'other'},{...grant,optionId:'other'}]);
  assert.ok(split.reason&&!split.grant);
  const wild={...req,leafRegionId:'*'};
  assert.equal(exactGrant(wild,[wild],[wild]).reason,'malformed-key');
  evidence.split=split.reason;
});
test.after(()=>writeFileSync(process.env.PORTRAIT_EVIDENCE, JSON.stringify(evidence,null,2)+'\n'));
