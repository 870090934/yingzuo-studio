import {createG3Fixture} from '../../../src/background/global-agent-g3-fixture';
import type {PreparedTask,TaskGrant,TaskResult,TaskView} from '../../../src/shared/global-agent-g3';

type Fixture = Awaited<ReturnType<typeof createG3Fixture>>;
const assert = (condition:unknown, message:string) => { if (!condition) throw Error(message); };
function value<T>(reply:TaskResult<T>):T {
  if (!reply.ok) throw Error('Unexpected rejection: '+reply.reason);
  return reply.value;
}
function equal(actual:unknown, expected:unknown, message:string) {
  if (JSON.stringify(actual)!==JSON.stringify(expected)) throw Error(message+' '+JSON.stringify({actual,expected}));
}
function grant(plan:PreparedTask, patch:Partial<TaskGrant>={}):TaskGrant {
  return {
    taskId:plan.taskId,scope:structuredClone(plan.scope),plan:structuredClone(plan.plan),channel:plan.channel,
    assets:structuredClone(plan.assetRefs),actions:['generate','review'],maxAttempts:plan.shots.length,maxOutputs:plan.shots.length,
    unit:plan.unit,costCeiling:plan.unitCost*plan.shots.length,expiresAt:Date.now()+120000,...patch,
  };
}
async function hash(bytes:Blob) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
}
const submits = (f:Fixture) => f.events.filter(e=>e.kind==='submit');
async function until(f:Fixture, condition:(v:TaskView)=>boolean) {
  const start=Date.now();
  let state:TaskView;
  do {
    state=value(await f.host.read(f.taskId));
    if (condition(state)) return state;
    await new Promise(resolve=>setTimeout(resolve,30));
  } while(Date.now()-start<18000);
  throw Error('Timed out reading '+f.taskId+' '+JSON.stringify(state.attempts));
}
async function bounded(f:Fixture) {
  const p=value(await f.host.prepare());
  assert(p.shots.length===9,'Need the real nine-shot plan');
  const oldCard=await f.db.get('cards',f.cardId);
  const oldAsset=await f.db.asset(f.inputAssetId);
  assert(oldCard && oldAsset,'Missing synthetic input and identity');
  const originalHash=await hash(oldAsset!.blob);
  const failures:Record<string,string>={};
  const noGrant=await f.host.start(f.taskId);
  assert(!noGrant.ok,'Unsigned task reached queue');
  for (const [name,patch] of Object.entries({
    outputs:{maxOutputs:8}, attempts:{maxAttempts:8}, budget:{costCeiling:9*p.unitCost-1},
    assetVersion:{assets:p.assetRefs.map(a=>({...a,revision:a.revision+'old'}))},
    scope:{scope:{...p.scope,revision:p.scope.revision+1}}, plan:{plan:{...p.plan,digest:'stale'}},
    expired:{expiresAt:1}, unauthorizedChannel:{channel:'web' as TaskGrant['channel']},
  })) {
    await f.approve(grant(p,patch));
    const refused=await f.host.start(f.taskId);
    if (refused.ok) throw Error('Unexpected admission: '+name);
    failures[name]=refused.reason;
    equal((await f.db.all('jobs')).length,0,'Denied submission wrote jobs: '+name);
    equal(submits(f).length,0,'Denied submission reached adapter: '+name);
  }
  await f.approve(grant(p));
  value(await f.host.start(f.taskId));
  const complete=await until(f,v=>v.attempts.length===9&&v.attempts.every(a=>a.status==='done'));
  equal(submits(f).length,9,'Wrong number of submits');
  equal(complete.reservedUnits,9*p.unitCost,'Reserved units');
  equal(complete.submittedUnits,9*p.unitCost,'Submitted units');
  equal(complete.maxExtraOutputs,0,'Default retake allowance');
  await f.host.start(f.taskId);
  equal((await f.db.all('jobs')).length,9,'Repeated submission added jobs');
  equal(new Set(complete.attempts.map(a=>a.jobId)).size,9,'Job reuse across shots');
  const creations=await f.db.all('creations');
  equal(creations.length,9,'Wrong number of recorded photos');
  const shots=[];
  for(const shot of p.shots) {
    const a=complete.attempts.find(t=>t.shotId===shot.id)!;
    const j=await f.db.get('jobs',a.jobId);
    const c=creations.find(c=>c.jobId===a.jobId);
    assert(j&&c,'Missing persisted job/photo');
    equal(c!.snapshot,j!.snapshot,'History is not linked to original frozen snapshot');
    equal(j!.snapshot.storyboard?.shot.id,shot.id,'Frozen shot ID');
    equal(j!.snapshot.ratio,shot.ratio,'Frozen ratio');
    equal(j!.snapshot.identity?.versionId,oldCard!.activeVersionId,'Frozen identity version');
    equal(c!.actualReferenceIds,shot.referenceIds,'Sent references');
    equal(c!.assetId,a.resultIds[0],'Result asset mismatch');
    const captured=submits(f).find(e=>e.nativeId===a.originalChannelId);
    assert(captured && captured.prompt?.includes(shot.purpose),'Compiled purpose missing from captured original submit: '+shot.id);
    equal(captured!.ratio,shot.ratio,'Channel ratio');
    equal(captured!.images?.map(i=>[i.key,i.role]),[[originalHash,'identity']],'Unexpected identity image bytes or role');
    const r=value(await f.host.review(f.taskId,a.jobId));
    equal(r.assetId,c!.assetId,'Visual evidence must bind returned image');
    equal(r.planCriteria,{purpose:shot.purpose,focus:j!.snapshot.storyboard!.shot.focus,continuity:j!.snapshot.storyboard!.shot.continuity},'Review not bound to frozen shot criteria');
    equal(r.decision,'needs-human-review','Human review required for aesthetic judgement');
    const result=await f.db.asset(r.assetId);
    const bitmap=await createImageBitmap(result!.blob);
    const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=canvas.getContext('2d')!;
    ctx.drawImage(bitmap,0,0);
    const rgb=Array.from(ctx.getImageData(Math.floor(bitmap.width/2),Math.floor(bitmap.height/2),1,1).data).slice(0,3);
    equal([r.width,r.height],[bitmap.width,bitmap.height],'Measured dimensions');
    equal(r.centerRGB,rgb,'Measured center RGB');
    assert(r.unknowns.length>0,'Synthetic result needs review limits');
    bitmap.close();
    shots.push({shot:shot.id,ratio:shot.ratio,jobId:a.jobId,originalChannelId:a.originalChannelId,
      purpose:shot.purpose,referenceIds:c!.actualReferenceIds,assetId:r.assetId,width:r.width,height:r.height,
      centerRGB:rgb,criteria:r.planCriteria,decision:r.decision,reviewUnknowns:r.unknowns,promptSha256:await hash(new Blob([captured!.prompt!]))});
  }
  equal(await f.db.get('cards',f.cardId),oldCard,'Card identity/revision changed');
  equal(await hash((await f.db.asset(f.inputAssetId))!.blob),originalHash,'Source bytes changed');
  equal((await f.db.all('assets')).filter(a=>a.kind==='result').length,9,'Output assets did not append independently');
  equal(new Set(shots.map(s=>s.promptSha256)).size,9,'Duplicate compiled shot text');
  const foreignReview=await f.host.review(f.taskId,'a-job-outside-the-authorized-plan');
  assert(!foreignReview.ok,'Exposed a foreign job');
  await f.approve(grant(p,{actions:['generate']}));
  const noReviewAction=await f.host.review(f.taskId,shots[0].jobId);
  assert(!noReviewAction.ok,'Grant without review read pixels');
  await f.approve(grant(p));
  f.setScope({...p.scope,sessionId:p.scope.sessionId+'-other'});
  const deniedRead=await f.host.read(f.taskId), deniedReview=await f.host.review(f.taskId,shots[0].jobId);
  assert(!deniedRead.ok && !deniedReview.ok,'Task ID revealed data after moving to another scope');
  f.setScope(p.scope);
  f.revoke();
  const revokedReview=await f.host.review(f.taskId,shots[0].jobId);
  assert(!revokedReview.ok,'Reviewed an image after revocation');
  return {failures,shots,crossScope:{deniedRead,deniedReview,revokedReview,foreignReview,noReviewAction},unit:p.unit,unitCost:p.unitCost,reserved:complete.reservedUnits,
    submitted:complete.submittedUnits,retakes:complete.maxExtraOutputs,inputSha256:originalHash,
    inputAssetId:f.inputAssetId,cardId:f.cardId,cardUnchanged:true,originalsAppendOnly:true};
}
async function unknownAndRecovery() {
  const f=await createG3Fixture({count:1,unitCost:2});
  const p=value(await f.host.prepare());
  await f.approve(grant(p,{actions:['generate','review','retry'],maxAttempts:2,maxOutputs:2,maxExtraOutputs:1,costCeiling:4}));
  f.setOutcome(p.shots[0].id,'unknown');
  value(await f.host.start(f.taskId));
  const original=(await until(f,v=>v.attempts[0]?.status==='interrupted')).attempts[0];
  assert(original.originalChannelId,'Missing channel id after uncertain submit');
  const noImage=await f.host.review(f.taskId,original.jobId);
  equal(noImage,{ok:false,reason:'NO_IMAGE'},'Unknown job produced review without pixels');
  const noRetry=await f.host.retry(f.taskId,original.jobId);
  assert(!noRetry.ok,'Retried an unknown submission');
  await f.host.start(f.taskId);
  equal(submits(f).length,1,'Unknown submit was replayed');
  f.resolveOriginal(original.originalChannelId!,'done');
  value(await f.host.reconcile(f.taskId,original.jobId));
  const done=await until(f,v=>v.attempts[0].status==='done');
  equal(done.attempts[0].jobId,original.jobId,'New job during recovery');
  equal(submits(f).length,1,'Reconcile resubmitted');
  const queries=f.events.filter(e=>e.kind==='query');
  assert(queries.length>0 && queries.every(q=>q.nativeId===original.originalChannelId),'Recovery used different channel ID');
  return {originalJobId:original.jobId,originalChannelId:original.originalChannelId,noImage,
    retryOfUnknown:noRetry,queries:queries.map(q=>q.nativeId),submitCount:submits(f).length,recovered:done.attempts[0].status};
}
async function cancelled(unknown:boolean) {
  const f=await createG3Fixture({count:1});
  const p=value(await f.host.prepare());
  await f.approve(grant(p));
  f.setOutcome(p.shots[0].id,unknown?'cancel-unknown':'pending');
  value(await f.host.start(f.taskId));
  await until(f,()=>submits(f).length===1);
  const stopped=value(await f.host.cancel(f.taskId));
  assert(stopped.stopRequested,'Missing durable local stop');
  const state=await until(f,v=>v.attempts[0].status===(unknown?'interrupted':'cancelled'));
  const a=state.attempts[0];
  equal(f.events.filter(e=>e.kind==='cancel').map(e=>e.nativeId),[a.originalChannelId],'Cancel did not reach original adapter task');
  equal(submits(f).length,1,'Cancel caused a new submit');
  if (unknown) {
    f.resolveOriginal(a.originalChannelId!,'cancelled');
    value(await f.host.reconcile(f.taskId,a.jobId));
    await until(f,v=>v.attempts[0].status==='cancelled');
  }
  return {jobId:a.jobId,originalChannelId:a.originalChannelId,stopRequested:state.stopRequested,
    adapterState:a.status,final:(value(await f.host.read(f.taskId))).attempts[0].status,submits:submits(f).length};
}
async function retake(explicit:boolean) {
  const f=await createG3Fixture({count:1});
  const p=value(await f.host.prepare());
  const g=explicit?grant(p,{actions:['generate','review','retry'],maxAttempts:2,maxOutputs:2,maxExtraOutputs:1,costCeiling:2*p.unitCost}):grant(p);
  await f.approve(g);
  f.setOutcome(p.shots[0].id,'failed');
  value(await f.host.start(f.taskId));
  const old=(await until(f,v=>v.attempts[0].status==='failed')).attempts[0];
  equal(submits(f).length,1,'Automatically retried a failure');
  f.setOutcome(p.shots[0].id,'done');
  const reply=await f.host.retry(f.taskId,old.jobId);
  if (!explicit) {
    assert(!reply.ok,'Retake allowed without authorization');
    equal(submits(f).length,1,'No-retake grant issued another submit');
    return {allowed:false,reply,submits:1};
  }
  value(reply);
  const next=await until(f,v=>v.attempts.length===2 && v.attempts.some(a=>a.status==='done'));
  const second=next.attempts.find(a=>a.status==='done')!;
  assert(old.jobId!==second.jobId,'Overwrote original attempt');
  equal(next.reservedUnits,2*p.unitCost,'Retry reservation');
  equal((await f.host.retry(f.taskId,old.jobId)).ok,false,'Exceeded retry cap');
  equal(submits(f).length,2,'Submit count exceeded retry cap');
  const checked=f.events.findIndex(event=>event.kind==='query'&&event.nativeId===old.originalChannelId&&event.explicitQuery);
  const handedOff=f.events.findIndex(event=>event.kind==='submit'&&event.nativeId===second.originalChannelId);
  assert(checked>=0 && handedOff>checked,'Retake was submitted before original-channel failure reconciliation');
  return {allowed:true,original:old.jobId,retry:second.jobId,checkedOriginalNativeId:old.originalChannelId,submitted:submits(f).length};
}
export async function run() {
  const unpriced=await createG3Fixture({count:1,unitCost:null});
  const unknownQuote=await unpriced.host.prepare();
  equal(unknownQuote,{ok:false,reason:'BLOCKED_MAPPING'},'Unknown estimate must block task planning');
  equal(submits(unpriced).length,0,'Unknown estimate submitted');
  const f=await createG3Fixture({count:9,unitCost:2});
  const nine=await bounded(f);
  const recovery=await unknownAndRecovery();
  const confirmCancel=await cancelled(false);
  const unknownCancel=await cancelled(true);
  const noRetake=await retake(false);
  const oneRetake=await retake(true);
  return {nine,unknownQuote,recovery,confirmCancel,unknownCancel,noRetake,oneRetake};
}

