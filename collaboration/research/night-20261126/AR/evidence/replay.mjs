// Isolated research replay. Reads pinned Git blobs; exercises only pure host functions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readStoryboardPlan, freezeStoryboard, storyboardInputs } from '../../../../../src/shared/storyboard.ts';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url),'utf8').replace(/^\uFEFF/,''));
const blob = (rev,path) => execFileSync('git',['show',rev+':'+path],{encoding:'utf8',maxBuffer:4000000});
const root='collaboration/research/night-20261126/';
const b='bf21ce4fa83e2b7366d0725e562422ce7ee24ed2';
const n='14725b3f6fe5888cabbdc3e90907b280d73ab8e1';
const m='1a42274b1c38973d41b35f1beb02bb4dfd8bdd20';
const x='9d91384d71f63654e3a3b76e92fd40abb9f998ae';
const pack='collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/';
const spec='397caba527ed6292c025d077a9ddbbd24eac5792';
const seeds=JSON.parse(blob(spec,pack+'07_AR_AGENT_DIRECTOR_READINESS/four_concept_briefs.json'));
const catalog=JSON.parse(blob(b,root+'B-style-audit/evidence/本地编译.json')).rows;
const coverage=new Map(blob(n,root+'N4/coverage.tsv').trim().split(/\r?\n/).slice(1).map(line=>line.split('\t').slice(0,2)));
const scheme=JSON.parse(blob(m,root+'M/concept_global_plan.json'));
assert.equal(scheme.control.writeAllowed,false);
assert.equal(scheme.control.canAutoGenerate,false);
assert.match(blob(x,'collaboration/research/YZ-NIGHT-20261126/X/architecture.md'),/instanceId/);
const cases=read('../四例.json'), contract=read('../concept_tool_contract.json');
assert.deepEqual(cases.map(c=>c.caseId),seeds.map(c=>c.caseId));
assert.deepEqual(cases.map(c=>c.shots.length),[1,9,6,3]);
assert.deepEqual(contract.readOperations,['describe','propose','validate']);
assert(contract.operations.every(op=>op.callableByAgentNow===false));
assert.equal(contract.agentWrites,false);
assert.equal(contract.agentEnqueue,false);
for(const c of cases){
  assert.deepEqual(c.referenceAssetIds,[]);
  assert.equal(c.autoApply,false);
  for(const {coordinate,owner,variable,option} of c.candidates){
    const row=catalog.find(r=>r.coord===coordinate);
    assert.ok(row?.owners.find(g=>g.owner===owner)?.fields[variable]?.includes(option),[coordinate,owner,variable,option].join('/'));
  }
  const rules=Object.fromEntries(c.pf.map(id=>{assert(coverage.has(id));return [id,coverage.get(id)];}));
  if(c.mode==='single'){
    assert.equal(c.shots.length,1);
    console.log(JSON.stringify({caseId:c.caseId,candidates:c.candidates.length,rules,mode:'single brief only; 3:4; no queue'}));
    continue;
  }
  const rev=1, shots=c.shots.map(s=>({...s,continuity:c.locks.join('；'),exceptions:{},omit:[]}));
  const plan=readStoryboardPlan({schema:1,id:c.caseId,revision:rev,brief:{name:c.name,theme:c.intent,ratio:'3:4',ratioLocked:true,
    facts:{look:{text:c.locks.join('；'),locked:true},scene:{text:c.scene,locked:true}}},shots});
  if(c.caseId==='AR03'){
    const byShot=c.shots.slice(2).map(s=>s.proposedLightContrast);
    assert.deepEqual(byShot,['CR02','CR03','CR02','CR03']);
    assert(byShot.every(o=>c.candidates.some(v=>v.owner==='lighting' && v.variable==='CR' && v.option===o)));
  }
  const saved=JSON.stringify(plan);
  const frozen=freezeStoryboard(plan);
  assert.deepEqual(frozen.map(f=>f.shot.id),shots.map(s=>s.id));
  assert(frozen.every(f=>f.revision===rev && f.brief.facts.look.locked));
  if(c.caseId==='AR04') {
    for(const f of frozen) for(const anchor of ['双层袖口','主体左胸一枚徽章']) assert(f.shot.continuity.includes(anchor));
    assert(frozen.every(f=>!f.shot.continuity.includes('折扇')));
  }
  const flipped=freezeStoryboard({...plan,shots:[...plan.shots].reverse()},[shots[0].id]);
  assert.equal(flipped.length,1);assert.equal(flipped[0].position,shots.length);
  assert.equal(flipped[0].shot.id,shots[0].id);
  const altered=structuredClone(plan);
  altered.shots[0].exceptions.look={mode:'omit'};
  assert.throws(()=>freezeStoryboard(altered),/锁定/);
  const omit=storyboardInputs({source:true,extraSourceIds:['synthetic-source'],usePalette:true},{...shots[0],omit:['source']});
  assert.equal(omit.source,false);assert.equal(omit.extraSourceIds,undefined);
  assert.equal(JSON.stringify(plan),saved);
  console.log(JSON.stringify({caseId:c.caseId,candidates:c.candidates.length,rules,frozenIds:frozen.map(f=>f.shot.id),reorderedSelection:'same ID',lockedOverride:'rejected',omittedSource:'absent',beforeAfter:'equal'}));
}
