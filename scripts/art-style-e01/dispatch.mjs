import assert from 'node:assert/strict';
import {isDeepStrictEqual as equal} from 'node:util';
import {target} from './contract.mjs';
import {blocked,currentCell,currentGrants,keyOf,preview,put,sourceFor} from './preview.mjs';
const one=(scene,ref)=>target(scene,ref)[0];

function projection(s,pkg,o){
 const ids=o.optionIds,rows=s.picks.filter(p=>p.entryId===o.entryId&&p.target===o.target&&ids.includes(p.optionId));
 assert.deepEqual(rows.map(r=>r.optionId).sort(),[...ids].sort(),'invalid projection');
 if(o.projectOnly||o.type==='probe-character-revision-change')s.picks=ids.map(id=>rows.find(r=>r.optionId===id));
 return ids;
}
function trusted(pkg,current,o){
 const s=structuredClone(current);
 const {scene}=pkg,g=scene.trustedEvents[o.confirmationId];
 assert.equal(g.caseId,s.caseId);
 if(s.revoked.includes(o.confirmationId))return blocked('trusted-event-revoked');
 const mismatch=()=>blocked('trusted-event-context-mismatch');
 if(g.draftRevision!==s.draftRevision)return mismatch();
 if(o.type==='synthetic-trusted-confirm'){
  const t=one(scene,o.target);
  if(!(g.type==='confirm-person-operation'&&g.issuer==='synthetic-CharacterContext'&&s.active.includes(t.id)&&
   o.context===s.draftRevision&&g.personRef===t.id&&g.personRevision===t.revision&&s.revisions[t.id]===t.revision&&g.characterRevision===s.cards[t.id]&&g.leaf===t.region&&g.operation===o.operation))return mismatch();
 }else{
  const move=o.type==='rebind-approved-text',cell=move?o.to:o.target;
  if(!currentCell(scene,s,cell)||(move&&!currentCell(scene,s,o.from)))return mismatch();
  const prior=move?currentGrants(s,scene).find(([id,v])=>id===g.replaces&&v.cellRef===o.from):null;
  if(!(g.type==='confirm-text'&&g.issuer==='synthetic-CreationContext'&&g.cellRef===cell&&
    (move?prior&&prior[1].textExact===g.textExact:g.textExact===o.value)))return mismatch();
  const optionId=move?s.picks.find(p=>p.target===o.from&&pkg.opts.get(p.optionId).requiresContext?.owner==='CreationContext')?.optionId:o.optionId;
  if(!optionId||pkg.opts.get(optionId)?.requiresContext?.owner!=='CreationContext')return mismatch();
  const entryId=sourceFor(pkg,s,optionId,cell);
  if(!entryId)return mismatch();
  if(move)s.revoked.push(g.replaces);
  put(pkg,s,{entryId,optionId,target:cell});s.textDisabled=false;
 }
 s.grants[o.confirmationId]=structuredClone(g);
 const result=preview(pkg,s);
 if(!result.allowApply)return mismatch();
 Object.assign(current,{picks:s.picks,grants:s.grants,revoked:s.revoked,textDisabled:s.textDisabled});
 return result;
}
function apply(s,render,request){
 assert.ok(render.allowApply);if(s.receipts[request])return s.receipts[request];
 const before=structuredClone(s.draft.blocks);s.draft.blocks.art_style={full:render.full,short:render.short};
 s.draftVersion++;s.events.push('apply');
 return s.receipts[request]={id:request,version:s.draftVersion,before,after:structuredClone(s.draft.blocks.art_style)};
}
export function dispatch(pkg,s,o,checkpoints){
 const scene=pkg.scene;
 const assign=w=>{const t=one(scene,w.target);s.winners[keyOf(t,w.property)]=w.entryId;};
 const remove=id=>{s.entries=s.entries.filter(e=>e.entryId!==id);s.picks=s.picks.filter(p=>p.entryId!==id);};
 switch(o.type){
  case 'preview':
   if(o.mode)s.mode=o.mode;if(o.operands)s.operands={...o.operands};
   if(s.mode==='process-overlay')assert.deepEqual([scene.namedLayerMedia[s.operands.base],scene.namedLayerMedia[s.operands.overlay]],['photography','screen-ink']);
   if(o.excludeSuggestion||o.excludedSuggestion)s.excludedSuggestions.push(o.excludeSuggestion??o.excludedSuggestion);
   if(o.textAuthorization==='disabled')s.textDisabled=true;
   for(const w of o.winnerByKey??[])assign(w);break;
  case 'set':{
   if(!target(scene,o.target).every(t=>s.active.includes(t.id)&&s.revisions[t.id]===t.revision)){
    return blocked('target-missing-await-rebind');
   }
   const entryId=sourceFor(pkg,s,o.optionId,o.target);
   assert.ok(entryId,'ambiguous or unavailable bound source '+o.optionId);
   put(pkg,s,{target:o.target,optionId:o.optionId,entryId});break;
  }
  case 'inherit':{
   const initial=pkg.fixture.cases.find(c=>c.id===s.caseId).initialSelections;
   const row=initial.find(p=>p.target===o.target&&pkg.opts.get(p.optionId).typedMeaning.property===o.property);assert.ok(row);
   put(pkg,s,row);break;
  }
  case 'cancel-person-expansion':assert.equal(one(scene,o.target).kind,'person');break;
  case 'plan-only':{
   const refs=scene.sourceRefs.filter(r=>r.checked&&o.checkedSourceRefs.includes(r.assetId));
   assert.ok(o.uncheckedStyleRefs.every(id=>scene.sourceRefs.some(r=>r.assetId===id&&!r.checked&&r.role==='style')));
   return {...preview(pkg,s),attachmentPlan:refs.map((r,i)=>({stage:'single',ordinal:i+1,assetId:r.assetId,role:r.role}))};
  }
  case 'probe-halftone-context':{
   // Project the existing medium from this entry along with the trace selected for the scenario.
   const ink=s.picks.find(p=>p.entryId===o.entryId&&p.optionId==='V05.screen-ink');
   assert.ok(ink,'screen ink missing from projected entry');
   if(o.scenario==='without-person'){
    s.active=s.active.filter(id=>scene.targets.find(t=>t.ref===id).kind!=='person');
    s.relations=s.relations.filter(r=>s.active.includes(r.to.split('/')[0]));
   }
   s.picks=[{...ink,target:o.target},{entryId:o.entryId,target:o.target,optionId:o.optionId}];break;
  }
  case 'probe-option-selection':
   s.picks=[{entryId:o.entryId,target:o.target,optionId:o.optionId}];break;
  case 'simulate-remove-referenced-entry-in-branch':
   assert.ok(equal(s,checkpoints.get(o.returnTo)));remove(o.entryId);break;
  case 'remove-entry':
   remove(o.entryId);
   if(o.clearAssignmentsFromRemovedEntry){
    for(const [k,id] of Object.entries(s.winners))if(id===o.entryId){
     assert.ok(s.entries.some(e=>e.entryId===o.afterExplicitSourceReselection));s.winners[k]=o.afterExplicitSourceReselection;
    }
   }break;
  case 'set-winner':assign(o);break;
  case 'apply-and-undo-if-current-block-still-matches':{
   const original=structuredClone(s.draft),r=apply(s,preview(pkg,s),'apply-then-undo');
   assert.equal(r.version,s.draftVersion);assert.deepEqual(s.draft.blocks.art_style,r.after);if(r.before.art_style)s.draft.blocks.art_style=r.before.art_style;else delete s.draft.blocks.art_style;s.draftVersion++;s.events.push('undo');
   return {state:'restored',draftEqualsBeforeApply:equal(s.draft,original),externalModulesMatchBeforeUndo:equal(s.draft.locks,original.locks),handWrittenUnchanged:s.draft.handWritten===original.handWritten};
  }
  case 'confirm-identical-request-twice':{
   const rendered=preview(pkg,s),count=Object.keys(s.receipts).length;
   const first=apply(s,rendered,o.requestId),second=apply(s,rendered,o.requestId);
   return {state:'applied',blocksWithIdArtStyle:Object.keys(s.draft.blocks).filter(k=>k==='art_style').length,
    newReceipts:Object.keys(s.receipts).length-count,sameReceiptOnRepeat:first===second,externalColorLock:s.draft.locks[0]?.lockRef};
  }
  case 'preview-requested-targets':{
   s.pendingTargets=o.targets.filter(t=>one(scene,t).kind==='person');
   if(s.pendingTargets.length)return {state:'needs-explicit-target-confirmation',allowApply:false,retainedCandidate:o.targets.find(t=>!s.pendingTargets.includes(t)),excludedTargets:s.pendingTargets.map(t=>one(scene,t).id)};
   break;
  }
  case 'exclude-unapproved-target-and-preview':
   assert.ok(s.pendingTargets.includes(o.excludedTarget)&&s.picks.some(p=>p.target===o.retainedTarget));s.excluded.push(one(scene,o.excludedTarget).id);s.pendingTargets=[];break;
  case 'remove-object':s.active=s.active.filter(id=>id!==o.target);break;
  case 'decline-person-operation':{
   const t=one(scene,o.target);for(const [id,g] of currentGrants(s,scene))if(g.personRef===t.id&&g.leaf===t.region)s.revoked.push(id);
   break;
  }
  case 'try-untrusted-context-control':
   if(pkg.controls.get(o.controlId).contextAccess.acceptedAsSelection===false)return blocked('external-context-control-not-selectable');
   throw Error('unsafe context mirror');
  case 'synthetic-trusted-confirm':case 'synthetic-context-confirm-text-and-set':case 'rebind-approved-text':
   return trusted(pkg,s,o);
  case 'probe-context-revocation':{
   const ids=projection(s,pkg,o),e=scene.trustedEvents[o.revocationId],existing=s.grants[e.confirmationId];
   assert.ok(existing&&e.caseId===s.caseId&&e.draftRevision===s.draftRevision&&existing.issuer===e.issuer);
   assert.equal(e.type,existing.type==='confirm-text'?'revoke-text':'revoke-person-operation');
   s.revoked.push(e.confirmationId);return {...preview(pkg,s),residualOptionRetained:ids.every(id=>s.picks.some(p=>p.optionId===id))};
  }
  case 'probe-character-revision-change':{
   projection(s,pkg,o);const change=scene.characterRevisionFixtures[o.revisionRef],t=one(scene,o.target);
   assert.ok(change.personRef===t.id&&change.personRevision===t.revision&&change.draftRevision===s.draftRevision&&change.fromCharacterRevision===s.cards[t.id]);
   s.cards[t.id]=change.toCharacterRevision;
   return {...preview(pkg,s),currentCharacterRevision:s.cards[t.id],oldApprovalRecordRetained:Object.values(s.grants).some(g=>g.personRef===t.id&&g.characterRevision===change.fromCharacterRevision)};
  }
  case 'request-person-expansion':{
   const t=one(scene,o.target);
   const copy=structuredClone(s);copy.picks=copy.picks.map(p=>({...p,target:o.target}));const r=preview(pkg,copy);
   return r.reason==='person-grant-required'&&currentGrants(s,scene).some(([,g])=>g.personRef===t.id&&g.leaf!==t.region)?{...r,reason:'new-leaf-confirmation-required'}:r;
  }
  case 'replace-instance-and-preview':{
   const from=one(scene,o.from),to=one(scene,o.to);assert.ok(s.active.includes(from.id)&&scene.replacementTargets.includes(to.id));
   s.active=s.active.map(id=>id===from.id?to.id:id);
   s.picks=s.picks.map(p=>{const t=one(scene,p.target);return t.id===from.id?{...p,target:o.to+'/'+t.region}:p;});
   const r=preview(pkg,s);return r.reason==='person-grant-required'&&Object.values(s.grants).some(g=>g.personRef===from.id)?{...r,reason:'grant-subject-mismatch'}:r;
  }
  case 'restore-frozen-draft-and-evaluate-new-send':{
   const archive=scene.archiveFixtures[o.archiveRef];assert.equal(archive.kind,'frozen-task');
   const frozen=checkpoints.get(archive.frozenFromStep);assert.ok(frozen?.grants[archive.historicalConfirmationId]);
   s.picks=structuredClone(frozen.picks);s.grants={};s.events.push('query:'+archive.originalSubmissionId);
   const r=preview(pkg,s);
   // A stale object can independently block a send. Also isolate authorization with its original binding intact.
   const probe={...structuredClone(frozen),grants:{},revoked:[...s.revoked]},permission=preview(pkg,probe);
   return {state:'revalidate-current-grant',currentBindingReason:r.reason,authorizationOnlyReason:permission.reason,historicalGrantCannotAuthorizeNewSend:!permission.allowApply&&permission.reason==='person-grant-required',newSendAllowed:r.allowApply,
    queryTarget:archive.originalSubmissionId};
  }
  case 'disable-new-text':s.textDisabled=true;break;
  case 'open-missing-image-external-record':{
   const a=scene.archiveFixtures[o.archiveRef];assert.ok(a.kind==='external-record'&&!a.currentTargetBinding&&a.assets.some(v=>!v.exists));
   const before=structuredClone(a);
   const rebind=one(scene,s.entries[0].targets[0]);assert.ok(s.active.includes(rebind.id));
   const copies=new Map();
   const fork={id:a.snapshotId+'/copy',parent:a.snapshotId,binding:rebind,assets:a.assets.filter(v=>v.exists&&v.selected)};
   copies.set(fork.id,structuredClone(fork));const newDraft=copies.get(fork.id);
   return {state:'read-only-archive',attachments:a.assets.filter(v=>v.exists&&v.selected),rebindAndSaveCreatesNewDraft:newDraft.id!==a.snapshotId&&newDraft.parent===a.snapshotId&&equal(a,before)&&!!newDraft.binding};
  }
  default:throw Error('unsupported operation '+o.type);
 }
 return preview(pkg,s);
}
