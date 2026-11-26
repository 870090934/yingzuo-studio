import assert from 'node:assert/strict';
import {lookDraftId} from '../../../src/background/look-draft.ts';
import {planLookGeneration} from '../../../src/background/look-generation.ts';
import {builtinLibraries} from '../../../src/shared/parameter-catalog.ts';
import {initialConfig} from '../../../src/shared/configurator.ts';

// Each variant starts from the exact accepted synthetic r1 ledger. Never touch a user database.
export async function guardCases({db,repo,writer,request,receiptId,oldApproval}){
  const original=await repo.current(),creationKey=original.creationKey,observations=[];
  const reset=()=>db.put('meta',{id:lookDraftId,value:structuredClone(original)});
  const entry=s=>s.journal.find(e=>e.receipt.id===receiptId);
  const row=s=>entry(s).receipt.writes[0].difference;
  const key=row(original).effectiveKey;
  async function mutate(fn){
    const s=structuredClone(original);
    fn(s);await db.put('meta',{id:lookDraftId,value:s});
  }
  const variable=builtinLibraries.image_quality.variables.find(v=>v.id===JSON.parse(key).at(-1));
  const sibling=variable.options.find(o=>!row(original).after.optionIds.includes(o.id)).id;
  const attempted=async(caseId)=>{
    const before=await repo.current();
    let generated,reason;
    try{generated=!!await planLookGeneration(repo,request);}catch(error){generated=false;reason=error.message;}
    const undo=await writer.dispatch({creationKey,action:'undo',receiptId,requestId:'guard-'+caseId});
    const after=await repo.current();
    const unchanged=['draft','keys','journal','prefs','epoch','revision'].every(k=>JSON.stringify(before[k])===JSON.stringify(after[k]));
    observations.push({caseId,generated,reason:reason??null,undo:undo.state,rejection:undo.reason?.code??null,unchanged,
      pass:!generated&&['expired','blocked'].includes(undo.state)&&unchanged});
  };
  const corrupt=[
    ['wrong-card-revision',s=>{entry(s).receipt.card.revision+=':obsolete';}],
    ['expired-context',s=>{s.epoch+=':expired';}],
    ['missing-approval-record',s=>{delete entry(s).confirmed;}],
    ['foreign-receipt-origin',s=>{s.keys[key].origin.receiptId='unknown-receipt';}],
    ['wrong-operation-generation',s=>{s.keys[key].generation+=':superseded';}],
    ['wrong-option-same-owner',s=>{row(s).after.optionIds=[sibling];}],
    ['wrong-effective-key',s=>{row(s).effectiveKey=JSON.stringify(['other-target']);}],
    ['different-attachment',s=>{entry(s).confirmed.attachments[0].asset.id='not-this-selected-image';}],
  ];
  for(const [name,change] of corrupt){
    try{await mutate(change);await attempted(name);}finally{await reset();}
  }
  for(const [caseId,id] of [['other-library-digest','lighting'],['lock-adopted-variable','image_quality']]){
    const lib=structuredClone(builtinLibraries[id]),config=initialConfig(lib);
    if(id==='lighting')lib.name+='（合成变体）';
    else config.lockedVariables=[JSON.parse(key).at(-1)];
    config.library=lib;
    const setting='parameter-library:'+id;
    try{
      await db.put('meta',{id:setting,value:{id,version:1,config}});
      await attempted(caseId);
    }finally{
      await db.write([{table:'meta',id:setting}]);
      await reset();
    }
  }
  const old=await writer.dispatch({creationKey,action:'apply',approval:oldApproval,requestId:'old-approval-replay'});
  observations.push({caseId:'stale-preview-approval',state:old.state,pass:['blocked','expired'].includes(old.state)});
  await reset();
  return observations;
}
export async function staleGenerationCAS({db,repo,request}){
  const original=await repo.current(),plan=await planLookGeneration(repo,request);
  assert.ok(plan);
  try{
    await repo.set({draft:{...original.draft,prompt:original.draft.prompt+' 并发修改。'}});
    await assert.rejects(db.write([...plan.guards,{table:'meta',value:{id:'should-not-enqueue',value:true}}]));
    assert.equal(await db.get('meta','should-not-enqueue'),undefined);
  }finally{await db.put('meta',{id:lookDraftId,value:original});}
}
