import {createRequire} from 'node:module';
import {join} from 'node:path';
import {prepareS5} from '../scope/s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert, report, okay, read, binding, worker} = runtime;
  const f = await prepareS5(runtime);
  assert.equal(f.fixtureBridge, true);
  const load = name => createRequire(import.meta.url)(join(process.env.REVIEW_TREE,name));
  const {workspaceParameterLibraries: libraries} = load('src/shared/parameter-catalog.ts');
  const {blank} = load('src/shared/configurator.ts');
  const {compileOwner} = load('src/background/look-owners.ts');
  const block = (owner,selections) => compileOwner({lib:libraries[owner],locks:[]},{...blank(),selections},false).block;
  const light = block('lighting',{CR:['CR02']});
  const camera = block('camera_variation',{focal_length:['F02']});
  const skinGuard = light.text.split('\n').find(line => line.includes('保留基础肤色'));
  assert.ok(skinGuard);
  const occurrence = (text,fragment) => text.split(fragment).length-1;
  await f.setInputs({parameters:[light,camera],identity:false,useExtraPrompt:false});
  const d = await f.create('S5 专业参与核对');
  await f.byIntent(d,{action:'syncProfessional'});
  const row = async owner => (await read(d)).editor.paragraphs.find(p=>p.source.contributionKey===owner);
  const update = async (owner,action) => {
    const p=await row(owner);
    return f.byIntent(d,{...action,paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision});
  };
  const manual='维持面颊的亮暗关系，避免消除鼻翼的明暗交界。';
  await update('lighting',{action:'edit',text:manual});
  await update('camera_variation',{action:'participate',value:false});
  const current=await okay('readCurrentEvidence',{target:binding(await read(d))});
  assert.ok(current.original.includes(manual));
  assert.equal(occurrence(current.composed,manual),1);
  assert.ok(current.composed.includes(skinGuard));
  assert.ok(!current.composed.includes(camera.text));
  const ticket=await f.preview(await f.describe(d));
  assert.equal(ticket.pre.dispatchable,true);
  const effective=ticket.intent.selection.request.inputs.parameters;
  assert.deepEqual(effective.map(p=>p.id),['lighting']);
  assert.equal(occurrence(effective[0].text,manual),1);
  assert.equal(occurrence(effective[0].text,skinGuard),1);
  const atFreeze=ticket.view.draftRevision;
  await f.updateSwitch('holdUpload',true);
  const accepted=await f.submit(ticket);assert.ok(accepted.ok,accepted.error);
  const [job]=accepted.data.jobIds;
  try {
    await f.wait(async()=>(await f.observed()).uploaded.length>0,'隔离通道开始接收附件');
    const history=await f.history(job,undefined,['frozenText','sentText']);
    assert.equal(history.fields.frozenText.state,'known');
    assert.equal(history.fields.sentText.state,'unrecorded');
    assert.ok(history.fields.frozenText.value.includes(manual));
    await update('lighting',{action:'participate',value:false});
    await update('camera_variation',{action:'participate',value:true});
    const now=await okay('readCurrentEvidence',{target:binding(await read(d))});
    assert.ok(!now.composed.includes(manual));
    assert.ok(now.composed.includes(camera.text));
  } finally { await worker.evaluate(()=>globalThis.p06S5Test.releaseUpload()); }
  const [done]=await f.terminal([job]);assert.equal(done.status,'done',done.error);
  const captures=(await f.observed()).captures;
  assert.equal(captures.length,1);
  const sent=captures[0];assert.equal(sent.id,done.nativeId);
  assert.equal(occurrence(sent.prompt,manual),1);assert.equal(occurrence(sent.prompt,skinGuard),1);
  assert.ok(!sent.prompt.includes(camera.text));
  assert.ok(!sent.prompt.includes('S5 已明确选择的固定附加词 ED17'));
  const evidence=await f.history(job,done.nativeId,['frozenText','sentText','frozenOrigin']);
  assert.equal(evidence.fields.frozenOrigin.value.draftRevision,atFreeze);
  assert.equal(evidence.fields.frozenText.value,sent.prompt);
  assert.equal(evidence.fields.sentText.value,sent.prompt);
  assert.ok(evidence.fields.sentText.evidenceRef);
  // Change the focal-length owner while the target document stays at the same revision.
  const another=await f.preview(await f.describe(d));
  assert.equal(another.pre.dispatchable,true);
  await f.setInputs({parameters:[light,block('camera_variation',{focal_length:['F05']})],identity:false,useExtraPrompt:false});
  assert.equal((await read(d)).draftRevision,another.view.draftRevision);
  const jobsBefore=(await f.jobs()).length;
  const refused=await f.submit(another);
  assert.equal(refused.ok,false);
  assert.match(refused.error,/^SOURCE_STALE$|^STALE_PREFLIGHT$/);
  assert.equal((await f.jobs()).length,jobsBefore);
  assert.equal((await f.observed()).captures.length,1);
  report.cases.professional={owner:'lighting',variable:'CR',option:'CR02',excludedOwner:'camera_variation',
    excludedOption:'F02',handEditAndSkinGuardOccurrences:[1,1],preHandoffSentText:'unrecorded',
    frozenRevision:atFreeze,currentRevision:(await read(d)).draftRevision,job,attempt:done.nativeId,
    frozenAndCapturedMatch:true,extraPromptExcluded:true,changedOwner:{from:'F02',to:'F05',refusal:refused.error,newJobs:0}};
}
