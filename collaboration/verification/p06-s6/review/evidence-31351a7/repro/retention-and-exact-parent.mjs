import {prepareS5} from './s6-current-helper.mjs';
export async function verify(runtime){
 const {assert,page,rpc,okay,read,records,report,worker}=runtime;
 const s=await prepareS5(runtime);
 const d=await s.create('S6 独立保留组和附加词');
 const current=(await s.byIntent(d,{action:'insert',text:'保持当前原稿手写不能外推其他参考 S6-ESSENTIAL'})).current;
 const enabled=await s.preview(await s.describe(d));
 assert.equal(enabled.pre.dispatchable,true,enabled.pre.reason);
 assert.equal(enabled.intent.selection.masks.useExtraPrompt,true);
 assert.equal(enabled.intent.selection.masks.identity,true);
 const receipt=await s.submit(enabled);
 assert.equal(receipt.ok,true,receipt.error);
 const [job]=await s.terminal(receipt.data.jobIds);assert.equal(job.status,'done');
 const wired=(await s.observed()).captures.find(x=>x.id===job.nativeId);
 const history=await s.history(job.id,job.nativeId,['frozenText','sentText','frozenImages','sentImages']);
 assert.equal(history.fields.frozenText.value,wired.prompt);
 assert.equal(history.fields.sentText.value,wired.prompt);
 assert.match(wired.prompt,/保留人物卡：五官/);assert.match(wired.prompt,/保留参考图：服装、构图/);
 assert.ok(wired.prompt.includes('S5 已明确选择的固定附加词 ED17'));
 assert.ok(wired.prompt.includes(current.text));assert.equal(wired.images.length,2);
 await worker.evaluate(id=>{globalThis.independentS5.layerVisibility={sentImages:[id]};},s.source);
 const partial=await s.history(job.id,job.nativeId,['frozenImages','sentImages']);
 assert.equal(partial.fields.frozenImages.state,'known');assert.equal(partial.fields.sentImages.state,'partial');
 assert.deepEqual(partial.fields.sentImages.value.map(row=>row.assetId),[s.source]);
 assert.ok(!JSON.stringify(partial.fields.sentImages).includes(s.other));
 await worker.evaluate(()=>{globalThis.independentS5.layerVisibility=null;});
 await s.setInputs({identity:false,useExtraPrompt:false});
 const limited=await s.preview(await s.describe(d));
 assert.equal(limited.pre.dispatchable,true,limited.pre.reason);
 const second=await s.submit(limited);assert.equal(second.ok,true,second.error);
 const [job2]=await s.terminal(second.data.jobIds);assert.equal(job2.status,'done');
 const head=(await s.observed()).captures.find(row=>row.id===job2.nativeId);
 assert.ok(head.prompt.includes(current.text));assert.match(head.prompt,/保留参考图：服装、构图/);
 assert.ok(!head.prompt.includes('S5 已明确选择的固定附加词 ED17'));
 assert.doesNotMatch(head.prompt,/保留人物卡：五官/);assert.equal(head.images.length,1);
 assert.equal((await read(d)).text,current.text);
 report.cases['ED-17-independent-identity-sample-and-extra-masks']={
  passed:true,bothGroupsInitiallyPresent:true,retainedSampleOnDisable:true,identityAndExtraRemovedAtHandoff:true,partialHistoryKeptOnlyAuthorizedRows:true,
  firstAttachedCount:wired.images.length,secondAttachedCount:head.images.length
 };
 const p=await s.parentFixture();
 const former={...p,prompt:'S6 历史父作旧提示词必须省略',snapshot:{...p.snapshot,sourceId:s.source,identity:{referenceIds:[s.source]},prompt:'S6 历史父作旧提示词必须省略'}};
 await s.fixtureRows([{table:'creations',value:former}]);
 const image=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=3;c.height=4;c.getContext('2d').fillRect(0,0,3,4);return c.toDataURL('image/png');
 });
 const reference=await okay('asset.add',{dataUrl:image,name:'S6 合成的本次胸针参考',setDraft:false});
 const scope={kind:'localEdit',creationId:former.id,baseAssetId:former.assetId};
 const edit=await s.create('S6 局改父作精确读取',scope,former.assetId);
 const editView=(await s.byIntent(edit,{action:'insert',text:'S6 本次明确要换胸针'})).current;
 const choice={...s.initialChoice,controls:{...s.initialChoice.controls,modificationReferences:[{assetId:reference.id,instruction:'只参考胸针 ED11'}]}};
 const exact=await s.preview(await s.describe(edit,choice));
 assert.equal(exact.pre.dispatchable,true,exact.pre.reason);
 const snapshot=await records([{table:'jobs'}]);
 await s.fixtureRows([{table:'creations',value:{...former,assetId:s.source}}]);
 const rejected=await s.submit(exact);
 assert.equal(rejected.ok,false);
 assert.match(rejected.error,/SOURCE_STALE|STALE_PREFLIGHT|DENIED/);
 assert.deepEqual(await records([{table:'jobs'}]),snapshot);
 await s.fixtureRows([{table:'creations',value:former}]);
 const allowed=await s.preview(await s.describe(edit,choice));
 assert.deepEqual(allowed.intent.selection.orderedAssets.map(row=>row.assetId),[former.assetId,reference.id]);
 const edited=await s.submit(allowed);assert.equal(edited.ok,true,edited.error);
 const [out]=await s.terminal(edited.data.jobIds);assert.equal(out.status,'done');
 const capture=(await s.observed()).captures.find(row=>row.id===out.nativeId);
 assert.ok(capture.prompt.includes(editView.text));assert.ok(capture.prompt.includes('只参考胸针 ED11'));assert.ok(!capture.prompt.includes(former.prompt));
 const proof=await s.history(out.id,out.nativeId,['sentImages']);
 assert.deepEqual(proof.fields.sentImages.value.map(row=>row.assetId),[former.assetId,reference.id]);
 assert.equal(capture.images.length,2);
 report.cases['ED-11-one-current-base-plus-explicit-reference-and-stale-parent']={
  passed:true,oldParentPromptAndOldIdentityOmitted:true,operationRejectedWithChangedParent:rejected.error,onlyCurrentBaseAndExplicitReference:true,ordinals:proof.fields.sentImages.value.map(row=>row.ordinal)
 };
}
