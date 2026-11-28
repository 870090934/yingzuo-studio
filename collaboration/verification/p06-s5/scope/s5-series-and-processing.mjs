import { randomUUID } from 'node:crypto';
import { prepareS5 } from './s5-execution-live.mjs';

const draftMarkers={root:'S5 系列全局 T48',explicit:'S5 单镜只在本镜 T49',local:'S5 本次局改 T50',old:'S5 父作旧文不可入 T51'};
const findJob=(rows,kind)=>rows.find(row=>row.kind===kind);

export async function verify(runtime) {
  const {assert,report,page,worker,rpc,okay,read,binding,records}=runtime;
  const s=await prepareS5(runtime);
  const {create,byIntent,describe,preview,submit,history,observed,terminal,wait,jobs,fixtureRows,
    plan,savePlan,shotTarget,source,other,parentFixture,initialChoice,updateSwitch,checkpoint,original}=s;
  assert.equal(s.fixtureBridge,true);
  const rejected=[];
  const run=async (name,fn)=>{
    try {report.cases[name]={passed:true,...await fn()};}
    catch(error){
      rejected.push(name); report.cases[name]={passed:false,error:error.message,
        at:error.stack?.split('\n').filter(row=>/at .*s5-/.test(row)).slice(0,5)};
    }
  };
  const permitted=ticket=>assert.equal(ticket.pre.dispatchable,true,JSON.stringify(ticket.pre));
  const completed=rows=>{
    for(const j of rows)assert.equal(j.status,'done',JSON.stringify({kind:j.kind,error:j.error,stage:j.stage}));
  };
  const sole=(list,label)=>{assert.equal(list.length,1,label);return list[0];};

  await run('ED-10-series-selected-stable-nonadjacent-shots',async()=>{
    assert.equal(plan.shots.map(row=>row.id).join(','),'shot-c,shot-a,shot-b');
    await savePlan(plan);
    const scope={kind:'seriesGlobal',planId:plan.id,planRevision:plan.revision};
    const draft=await create('S5 同图非连续系列',scope);
    await byIntent(draft,{action:'insert',text:draftMarkers.root});
    const selected=shotTarget(draft,plan,'shot-b');
    await byIntent(selected,{action:'insert',text:draftMarkers.explicit});
    const choice={...initialChoice,shotIds:['shot-c','shot-b']};
    const old=await preview(await describe(draft,choice));
    permitted(old);
    assert.deepEqual(old.pre.basis.perShot.map(shot=>shot.shotId),choice.shotIds);
    const shuffling={...plan,revision:plan.revision+1,shots:[plan.shots[2],plan.shots[1],plan.shots[0]]};
    await savePlan(shuffling);
    const queuedBefore=(await jobs()).length;
    const oldRejected=await submit(old);
    assert.equal(oldRejected.ok,false);
    assert.match(oldRejected.error,/SOURCE_STALE|STALE_PREFLIGHT|SCOPE_MISMATCH/);
    assert.equal((await jobs()).length,queuedBefore);
    const next={...draft,scope:{...scope,planRevision:shuffling.revision}};
    const reordered=['shot-b','shot-c'];
    const okOrder=await describe(next,{...choice,shotIds:reordered});
    const refusedOrder=await rpc('describeExecution',{target:binding(okOrder.view),choice});
    assert.deepEqual(refusedOrder,{ok:false,error:'SCOPE_MISMATCH'});
    const oneClick=await rpc('describeExecution',{target:binding(okOrder.view),
      choice:{...choice,shotIds:reordered,action:'pipeline',outputs:['reverse']}});
    assert.deepEqual(oneClick,{ok:false,error:'UNMAPPED'});
    const ticket=await preview(okOrder);
    permitted(ticket);
    const started=(await observed()).captures.length;
    const saved=await submit(ticket);
    assert.equal(saved.ok,true,saved.error);
    assert.equal(saved.data.jobIds.length,2);
    const rows=await terminal(saved.data.jobIds);
    completed(rows);
    assert.deepEqual(rows.map(j=>j.snapshot.storyboard.shot.id),reordered);
    assert.deepEqual(rows.map(j=>j.draftTarget.scope.shotId),reordered);
    assert.equal(rows[0].draftTarget.scope.planRevision,shuffling.revision);
    const sent=(await observed()).captures.slice(started);
    assert.equal(sent.length,2);
    const explicit=sent.find(row=>row.id===rows[0].nativeId);
    const inherited=sent.find(row=>row.id===rows[1].nativeId);
    assert.ok(explicit.prompt.includes(draftMarkers.explicit));
    assert.ok(!inherited.prompt.includes(draftMarkers.explicit));
    assert.ok(inherited.prompt.includes(draftMarkers.root));
    return {oldPreviewAfterReordering:oldRejected.error,wrongOrderRejected:true,
      stableSelectedFrozenAndDispatched:reordered,unselectedShotNotQueued:true,seriesPipelineRejected:true};
  });

  await run('ED-11-local-edit-unique-parent-base-and-explicit-additional-bytes',async()=>{
    const parent=await parentFixture();
    const previous={...parent,prompt:draftMarkers.old,
      snapshot:{...parent.snapshot,prompt:draftMarkers.old,sourceId:source,identity:{referenceIds:[source]}}};
    await fixtureRows([{table:'creations',value:previous}]);
    const supplemental=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');
      canvas.width=4;canvas.height=3;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#b53e53';ctx.fillRect(0,0,4,3);
      return canvas.toDataURL('image/png');
    }).then(dataUrl=>okay('asset.add',{dataUrl,name:'S5 本次修改明确参考',setDraft:false}));
    const scope={kind:'localEdit',creationId:parent.id,baseAssetId:parent.assetId};
    const draft=await create('S5 唯一父作',scope,parent.assetId);
    await byIntent(draft,{action:'insert',text:draftMarkers.local});
    const choice={...initialChoice,controls:{...initialChoice.controls,
      modificationReferences:[{assetId:supplemental.id,instruction:'只参考胸针 ED11'}]}};
    const selected=await describe(draft,choice);
    const ticket=await preview(selected);
    permitted(ticket);
    assert.deepEqual(ticket.pre.basis.selection.orderedAssets.map(row=>row.assetId),[parent.assetId,supplemental.id]);
    const cut=await submit(ticket);
    assert.equal(cut.ok,true,cut.error);
    const job=sole(await terminal(cut.data.jobIds),'local edit uses one job');
    completed([job]);
    assert.equal(job.snapshot.parentCreationId,parent.id);
    assert.equal(job.snapshot.operation,'edit');
    const actual=(await observed()).captures.find(row=>row.id===job.nativeId);
    assert.ok(actual.prompt.includes(draftMarkers.local));
    assert.ok(actual.prompt.includes('只参考胸针 ED11'));
    assert.ok(!actual.prompt.includes(draftMarkers.old));
    assert.equal(actual.images.length,2);
    const readback=await history(job.id,job.nativeId,['frozenImages','sentImages']);
    assert.deepEqual(readback.fields.sentImages.value.map(row=>row.assetId),[parent.assetId,supplemental.id]);
    assert.deepEqual(readback.fields.frozenImages.value,readback.fields.sentImages.value);
    const wrong=await rpc('draft.target',{request:{op:'read',target:{draftId:draft.draftId,
      scope:{...scope,baseAssetId:source}}}});
    assert.equal(wrong.ok,false);
    return {uniqueParentProven:true,firstInputWasParentResult:true,explicitModificationReferenceOnly:true,
      oldPromptAndImagesOmitted:true,wrongBaseRejected:wrong.error};
  });

  await run('ED-16-confirm-processing-and-pipeline-exact-dependency-capture',async()=>{
    const draft=await create('S5 原三操作派发分界');
    await byIntent(draft,{action:'insert',text:'S5 本次加工入口原稿 T62'});
    const span=async (action,outputs)=>preview(await describe(draft,{...initialChoice,action,outputs}));
    const prepare=await span('prepare',['reverse']);
    permitted(prepare);
    assert.deepEqual(prepare.pre.basis.stages.map(row=>row.stageId),['reverse']);
    let before=(await observed()).captures.length;
    const proc=await submit(prepare);
    assert.equal(proc.ok,true,proc.error);
    const prepRows=await terminal(proc.data.jobIds);
    completed(prepRows);
    assert.deepEqual(prepRows.map(j=>j.kind),['reverse']);
    assert.deepEqual((await observed()).captures.slice(before).map(c=>c.kind),['reverse']);
    const oldReverse=prepRows[0];
    const reverseEvidence=await history(oldReverse.id,oldReverse.nativeReverseId,['sentImages','sentText','frozenText']);
    assert.equal(reverseEvidence.fields.sentImages.state,'known');
    assert.equal(reverseEvidence.fields.sentText.value,reverseEvidence.fields.frozenText.value);

    const pipeline=await span('pipeline',['reverse','white']);
    permitted(pipeline);
    assert.deepEqual(pipeline.pre.basis.stages.map(row=>row.stageId),['reverse','white','generate']);
    before=(await observed()).captures.length;
    await updateSwitch('holdQueries',true);
    let queued;
    try{
      const ready=await submit(pipeline);
      assert.equal(ready.ok,true,ready.error);
      queued=ready.data;
      await wait(async()=> (await observed()).captures.length>before,'本轮第一道加工开始');
      const unfinished=await jobs(queued.jobIds);
      const final=findJob(unfinished,'generate');
      assert.ok(final);
      assert.equal(final.nativeId,undefined);
      assert.equal((final.dependencies??[]).length,2);
      assert.ok(final.dependencies.every(dep=>queued.jobIds.includes(dep.jobId)&&dep.jobId!==oldReverse.id));
      assert.deepEqual(await original(pipeline.intent.operationId,draft),{state:'recorded',receipt:queued});
    } finally {await updateSwitch('holdQueries',false);}
    const rows=await terminal(queued.jobIds);
    completed(rows);
    const final=findJob(rows,'generate');
    const reverse=findJob(rows,'reverse');
    const white=findJob(rows,'white');
    assert.equal(final.dependenciesResolved,true);
    assert.equal(final.snapshot.inputs.whiteId,sole(white.resultIds,'white result'));
    assert.equal(final.snapshot.prompt,reverse.reversePrompt);
    assert.notEqual(reverse.id,oldReverse.id);
    const sent=(await observed()).captures.slice(before);
    assert.equal(sent.length,3);
    const last=sent.at(-1);
    assert.equal(last.id,final.nativeId);
    assert.ok(last.prompt.includes(reverse.reversePrompt));
    const actual=await history(final.id,final.nativeId,['sentImages']);
    assert.ok(actual.fields.sentImages.value.some(image=>image.assetId===final.snapshot.inputs.whiteId));
    return {prepareOnlyReverse:true,pipelineExactJobIds:true,oldMatchingReverseIgnored:true,
      finalBlockedBeforeDependencies:true,actualPreparedBytesIncluded:true};
  });

  assert.deepEqual(rejected,[]);
}
