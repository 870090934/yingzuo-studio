import test from 'node:test';
import assert from 'node:assert/strict';
import {readPackage,loadPackage} from '../scripts/art-style-e01/contract.mjs';
import {replay} from '../scripts/art-style-e01/replay.mjs';
import {initial,preview} from '../scripts/art-style-e01/preview.mjs';
import {dispatch} from '../scripts/art-style-e01/dispatch.mjs';

test('reviewed E01 package replays each checkpoint deterministically and separately accounts for probes',()=>{
 const pack=readPackage(),report=replay(pack);assert.deepEqual(replay(pack),report);
 assert.deepEqual([report.summary.options,report.summary.main,report.summary.modes,report.summary.probes,report.summary.passed],[36,44,28,8,52]);
 for(const row of report.matrix){
  assert.equal(row.verification.passed,true,JSON.stringify(row.verification.errors));
  assert.equal(row.actual.counters.uploads+row.actual.counters.submissions,0);
  if(row.kind==='assertion')assert.equal(row.input,row.next);
 }
 const step=id=>report.matrix.find(r=>r.step===id);
 assert.equal(step('revoke-hand-with-pending-selection').evaluated,step('retry-revoked-person-event').input);
 assert.notEqual(step('revoke-hand-with-pending-selection').next,step('retry-revoked-person-event').input);
});

test('reject wrong revision, ambiguous sources, context mirrors, invalid operation inputs and unknown event IDs',()=>{
 const changes=[
  p=>p.fixture.libraryVersion='stale',p=>p.fixture.cases[0].entries[0].presetRevision='stale',
  p=>p.fixture.fixturePresets[0].layer='secondary',
  p=>p.fixture.cases[0].initialSelections.push({...p.fixture.cases[0].initialSelections[0]}),
  p=>p.fixture.cases[0].initialSelections.shift(),
  p=>p.fixture.cases[0].initialSelections[1].target='A/eyes',
  p=>p.fixture.cases[0].initialSelections[1].optionId=p.library.contextControls[0].id,
  p=>p.library.contextControls[0].contextAccess.canIssueGrant=true,
  p=>p.fixture.cases[0].steps[0].operation.issuePermission=true,
  p=>p.fixture.cases[0].steps[0].operation.type='forge',
  p=>p.fixture.cases[5].steps.find(s=>s.id==='allow-hand').operation.confirmationId='T07-confirm-left',
  p=>p.library.options.find(o=>o.id==='V23.parallel-hatch').requiresContext.match.pop()
 ];
 for(const mutate of changes){const pack=readPackage();mutate(pack);assert.throws(()=>replay(pack),e=>e.code==='invalid-fixture-input'&&Object.values(e.counters).every(v=>v===0),mutate.toString());}
 assert.throws(()=>readPackage('2f6668553ed90f3599fa7e32ce0333801a3739cb'));
});

test('each graphite option independently checks all six live grant coordinates',()=>{
 const {library,fixture}=readPackage(),pkg=loadPackage(library,fixture);
 const c=fixture.cases.find(c=>c.presetId==='AS31'),op=c.steps.find(s=>s.id==='allow-hand').operation;
 const original=initial(pkg,c);assert.equal(dispatch(pkg,original,op,new Map()).allowApply,true);
 const ids=library.options.filter(o=>o.requiresContext?.owner==='CharacterContext').map(o=>o.id);assert.equal(ids.length,4);
 for(const optionId of ids){
  const base=structuredClone(original);base.picks=[{...base.picks[0],optionId}];
  assert.equal(preview(pkg,base).allowApply,true);
  for(const field of ['personRef','personRevision','characterRevision','draftRevision','leaf','operation']){
   const changed=structuredClone(base);changed.grants[op.confirmationId][field]+='-old';
   const r=preview(pkg,changed);assert.equal(r.state,'blocked',optionId+'/'+field);assert.deepEqual(r.blockedOptionIds,[optionId]);assert.equal(r.full,null);
  }
 }
});

test('oracle differences do not alter executed output, receipts, or state hashes',()=>{
 const data=readPackage(),actual=replay(data).matrix[0];
 const e=data.fixture.cases[0].steps[0].expected;e.full+='左上格排「春」';e.expectedDraftWrites=1;
 const mutated=replay(data).matrix[0];assert.deepEqual(mutated.actual,actual.actual);assert.equal(mutated.next,actual.next);
 assert.equal(mutated.verification.passed,false);assert.equal(mutated.verification.errors.length,2);
});

test('unresolved protected contour prevents rendering; unrelated non-adjacent object keeps only its own style',()=>{
 const {library,fixture}=readPackage(),pkg=loadPackage(library,fixture),s=initial(pkg,fixture.cases[0]);
 s.relations[0].to='unresolved/face';assert.equal(preview(pkg,s).reason,'unsafe-boundary');
 const probe=fixture.cases[0].steps.find(st=>st.id==='non-adjacent-object-halftone');
 const result=dispatch(pkg,s,probe.operation,new Map());assert.equal(result.state,'preview-ready');
 assert.ok(result.keys.every(r=>r.instanceId==='object-x'));assert.deepEqual(result.conditionalPromptRuleIds,[]);
});
