import {verify as verifyOverall} from '../../p03-d1/host/整体事务.mjs';

export async function verify(context){
  await verifyOverall(context);
  const {assert,report,okay,rpc,records}=context;
  const {identity,receipt,otherDraft}=report.cases.overall;
  const tables=['assets','images','cards','creations','jobs','meta','templates'].map(table=>({table}));
  const view=()=>okay('categoryReverse.request',{request:{op:'read-overall',identity,resultRevision:2,purpose:'view'}});
  const first=await view();
  await okay('asset.update',{ids:[identity.sourceId],patch:{deletedAt:true}});
  const recycled=await records(tables);
  const purge=await rpc('asset.purge',{id:identity.sourceId});
  assert.equal(purge.ok,false);
  const denied=await rpc('categoryReverse.request',{request:{op:'read-overall',identity,resultRevision:2,purpose:'view'}});
  assert.equal(denied.ok,false);
  assert.deepEqual(await records(tables),recycled);
  await okay('asset.update',{ids:[identity.sourceId],patch:{deletedAt:false}});
  assert.deepEqual(await view(),first);
  const target=await okay('draft.target',{request:{op:'read',target:{draftId:otherDraft,scope:{kind:'single'}}}});
  assert.equal(target.draftRevision,0);
  assert.equal(target.text,'');
  report.cases.sharedSource={sourceId:identity.sourceId,batch:report.cases.overall.batch,originalAttempt:identity.attemptId,
    adoptedDraft:receipt.target.draftId,otherDraft,otherRevision:target.draftRevision,purgeReason:purge.error,
    readWhileRecycled:denied.error,restoredVersion:2,additionalWritesOnDenied:false};
}
