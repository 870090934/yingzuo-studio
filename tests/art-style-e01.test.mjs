import test from 'node:test';
import assert from 'node:assert/strict';
import {readPackage,loadPackage} from '../scripts/art-style-e01/contract.mjs';
import {replay} from '../scripts/art-style-e01/replay.mjs';
import {initial,preview} from '../scripts/art-style-e01/preview.mjs';
import {compare,observations} from '../scripts/art-style-e01/verify.mjs';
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

test('both halftone contexts require independent ink and trace keys and text',()=>{
 const {library,fixture}=readPackage(),pkg=loadPackage(library,fixture),c=fixture.cases[0];
 for(const step of c.steps.filter(s=>s.operation.type==='probe-halftone-context')){
  const op=step.operation,before=initial(pkg,c),s=structuredClone(before);
  const result=dispatch(pkg,s,op,new Map()),actual=observations(pkg,before,s,result,true);
  assert.deepEqual(actual.keys.map(k=>k.optionId).sort(),['V05.screen-ink',op.optionId]);
  assert.equal(compare(pkg,step.expected,actual,op).passed,true);
  s.picks=s.picks.filter(p=>p.optionId!=='V05.screen-ink');
  const withoutInk=observations(pkg,before,s,preview(pkg,s),true);
  assert.equal(compare(pkg,step.expected,withoutInk,op).passed,false);
  assert.equal(compare(pkg,step.expected,{...actual,keys:withoutInk.keys},op).passed,false);
  assert.throws(()=>dispatch(pkg,s,op,new Map()),/screen ink missing/);
  const ink=actual.keys.find(k=>k.optionId==='V05.screen-ink');
  for(const mode of ['full','short']){
   const changed={...actual,[mode]:actual[mode].replace(ink.phrases[mode],'丝印表现')};
   assert.equal(compare(pkg,step.expected,changed,op).passed,false);
  }
 }
});

test('ordinary edits respect bound leaves, revisions and equivalent target spellings',()=>{
 const pack=readPackage(),c=pack.fixture.cases.find(c=>c.id==='T04'),op=c.steps.find(s=>s.id==='dry').operation;
 const pkg=loadPackage(pack.library,pack.fixture),s=initial(pkg,c),before=structuredClone(s);
 op.target='X/contour';
 assert.throws(()=>replay(pack),e=>e.code==='invalid-fixture-input'&&e.counters.dispatch===0);
 assert.throws(()=>dispatch(pkg,s,op,new Map()));assert.deepEqual(s,before);
 op.target='object-x@r9/wash-edge';assert.throws(()=>replay(pack),/unknown target revision/);
 op.target='object-x@r1/wash-edge';
 const stale=structuredClone(before);stale.revisions['object-x']='r2';
 const snapshot=structuredClone(stale);
 assert.equal(dispatch(pkg,stale,op,new Map()).reason,'target-missing-await-rebind');assert.deepEqual(stale,snapshot);
 const row=replay(pack).matrix.find(r=>r.case==='T04'&&r.step==='dry');
 assert.equal(row.verification.passed,true,JSON.stringify(row.verification.errors));
 assert.deepEqual(row.actual.keys.filter(k=>k.optionId.startsWith('V13.')).map(k=>[k.leafRegionId,k.optionId]),[['wash-edge',op.optionId]]);
});

test('text approval and rebind reject stale targets and failed previews atomically',()=>{
 const {library,fixture}=readPackage(),pkg=loadPackage(library,fixture),c=fixture.cases.find(c=>c.id==='T07');
 const ops=Object.fromEntries(c.steps.map(s=>[s.id,s.operation]));
 for(const operation of ['approve','move']){
  for(const invalidate of ['removed','revision','preview-veto']){
   const s=initial(pkg,c);
   dispatch(pkg,s,ops['no-type'],new Map());
   if(operation==='move')assert.equal(dispatch(pkg,s,ops.approve,new Map()).state,'preview-ready');
   if(invalidate==='removed')dispatch(pkg,s,{type:'remove-object',target:'poster-layout',revision:'r1'},new Map());
   if(invalidate==='revision')s.revisions['poster-layout']='r2';
   if(invalidate==='preview-veto')s.winners['missing-key']='missing-entry';
   const before=structuredClone(s),result=dispatch(pkg,s,ops[operation],new Map());
   assert.equal(result.reason,'trusted-event-context-mismatch',operation+'/'+invalidate);
   assert.deepEqual(s,before);
   const actual=observations(pkg,before,s,result,false);
   assert.equal(actual.sessionUnchanged,true);assert.deepEqual(actual.attachmentPlan,[]);
   assert.ok(Object.values(actual.counters).every(n=>n===0));
  }
 }
});

test('T07 replay records the denied checkpoint after removing the layout before approve or rebind',()=>{
 for(const id of ['approve','move']){
  const pack=readPackage(),c=pack.fixture.cases.find(c=>c.id==='T07');
  const steps=Object.fromEntries(c.steps.map(s=>[s.id,s]));
  const removal=structuredClone(pack.fixture.cases.find(c=>c.id==='T04').steps.find(s=>s.id==='delete-x'));
  removal.id='delete-layout';removal.operation.target='poster-layout';
  const denied=step=>{
   const expected={...step.assertionProbes[0].expected};
   delete expected.restoreMainState;
   return {...step,expected,assertionProbes:[]};
  };
  c.steps=[...c.steps.slice(0,3),steps.disable];
  if(id==='move')c.steps.push(steps.approve);
  c.steps.push(removal);
  if(id==='approve')c.steps.push(denied(steps.approve));
  c.steps.push(denied(steps.move));
  const {matrix}=replay(pack),row=matrix.find(r=>r.case==='T07'&&r.step===id);
  assert.equal(row.verification.passed,true,JSON.stringify(row.verification.errors));
  assert.equal(row.input,row.evaluated);assert.equal(row.input,row.next);
  assert.equal(row.actual.approvedText,null);assert.deepEqual(row.actual.attachmentPlan,[]);
  assert.ok(matrix.every(r=>r.verification.passed),JSON.stringify(matrix.filter(r=>!r.verification.passed).map(r=>[r.step,r.verification.errors])));
 }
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
