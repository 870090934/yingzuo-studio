import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {loadPackage,index} from './contract.mjs';
import {validateInputs} from './inputs.mjs';
import {initial} from './preview.mjs';
import {dispatch} from './dispatch.mjs';
import {observations,compare} from './verify.mjs';

function preflight({library,fixture}){
 const pkg=loadPackage(library,fixture),cases=index(fixture.cases,'id');
 const {operationContracts,runnerContract}=fixture;
 // Validate the complete suite before running any step, including event references on negative branches.
 for(const c of cases.values()){
  const prior=[];
  for(const step of c.steps){
   validateInputs(pkg,c,step,prior);
   for(const p of step.assertionProbes??[]){
    assert.ok(runnerContract.assertionProbes.checkpoints.includes(p.checkpoint));
    if(p.checkpoint==='isolated-after-step')assert.equal(operationContracts[step.operation.type].effect,'isolated');
    validateInputs(pkg,c,p,prior);
   }
   prior.push(step.id);
  }
 }
 return {pkg,cases};
}
export function replay(input){
 let loaded;
 try{loaded=preflight(input);}catch(cause){
  const error=new Error('invalid-fixture-input: '+cause.message,{cause});
  error.code='invalid-fixture-input';error.counters={dispatch:0,applications:0,writes:0,uploads:0,submissions:0};throw error;
 }
 const {pkg,cases}=loaded,{fixture,library}=input,{operationContracts,runnerContract}=fixture;
 const operations=new Set(),states={},matrix=[];
 const saveState=s=>{
  const json=JSON.stringify(s),hash=createHash('sha256').update(json).digest('hex');
  states[hash]??=structuredClone(s);return hash;
 };
 for(const id of runnerContract.executionOrder){
  const c=cases.get(id),checkpoints=new Map();let main=initial(pkg,c);
  function run(step,input,probe){
   const before=structuredClone(input),work=structuredClone(input),op=step.operation,effect=operationContracts[op.type].effect;
   operations.add(op.type);
   const result=dispatch(pkg,work,op,checkpoints);
   if(effect==='read-only'||(effect==='trusted-fixture-event'&&result.state==='blocked'))assert.deepEqual(work,before,op.type+' mutated restricted state');
   const discard=probe||effect==='isolated';
   const next=discard?input:work,actual=observations(pkg,before,work,result,discard&&equal(input,before));
   const verification=compare(pkg,step.expected,actual,op);
   matrix.push({case:id,step:step.id,kind:probe?'assertion':'main',checkpoint:step.checkpoint??null,operation:op,input:saveState(before),evaluated:saveState(work),next:saveState(next),actual,expected:step.expected,verification});
   return {next,work};
  }
  for(const step of c.steps){
   const probes=step.assertionProbes??[];
   for(const p of probes.filter(p=>p.checkpoint==='before-step'))run(p,main,true);
   const {next,work}=run(step,main,false);main=next;checkpoints.set(step.id,structuredClone(main));
   for(const p of probes.filter(p=>p.checkpoint!=='before-step'))run(p,p.checkpoint==='isolated-after-step'?work:main,true);
  }
 }
 const main=matrix.filter(r=>r.kind==='main'),probes=matrix.filter(r=>r.kind==='assertion');
 assert.deepEqual([...operations].sort(),Object.keys(operationContracts).sort());
 return {version:library.libraryVersion,summary:{presets:pkg.presets.size,options:pkg.opts.size,mirrors:pkg.controls.size,fixtureSources:pkg.virtual.size,
  main:main.length,probes:probes.length,modes:main.filter(r=>typeof r.expected.full==='string'&&typeof r.expected.short==='string').length,
  operations:[...operations].sort(),passed:matrix.filter(r=>r.verification.passed).length},matrix,states};
}
