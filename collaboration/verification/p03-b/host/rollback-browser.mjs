export async function verify({page,worker,okay,rpc,records,report,assert}){
 const host=request=>okay('categoryReverse.request',{request});
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=4;return c.toDataURL();});
 const {id:sourceAssetId}=await okay('asset.add',{dataUrl:image,name:'事务中止合成输入',setDraft:false});
 for(const phase of ['operation','output']){
  const preview=await host({op:'preview',sourceAssetId,categories:['hair'],globalMode:'text',overrides:{},includeOverallPrompt:false});
  assert.equal(preview.canDispatch,true);
  const operationId=crypto.randomUUID();
  await worker.evaluate(({phase,operationId})=>{
   const original=IDBObjectStore.prototype.put;
   self.p03AbortCount=0;
   IDBObjectStore.prototype.put=function(value,...rest){
    const request=original.call(this,value,...rest);
    const matches=this.name==='meta'&&(phase==='operation'?value?.id==='categoryReverse:v1:operation:'+operationId:
      value?.id?.startsWith('categoryReverse:v1:output:'));
    if(matches){
     IDBObjectStore.prototype.put=original;
     request.addEventListener('success',()=>{self.p03AbortCount++;this.transaction.abort();},{once:true});
    }
    return request;
   };
  },{phase,operationId});
  const tables=['assets','images','cards','creations','jobs','meta','templates'].map(table=>({table}));
  const before=await records(tables);
  const request={op:'start',operationId,previewId:preview.previewId,previewDigest:preview.previewDigest};
  const reply=await rpc('categoryReverse.request',{request});
  assert.equal(reply.ok,false);assert.equal(await worker.evaluate(()=>self.p03AbortCount),1);
  const receipt=await host({op:'query-operation',sourceAssetId,operationId});
  if(phase==='operation'){
   assert.equal(reply.errorCode,'CATEGORY_NOT_COMMITTED');
   assert.equal(receipt,null);assert.deepEqual(await records(tables),before);
   report.cases.operation={reply,receipt,sevenTablesEqual:true};
  }else{
   assert.notEqual(reply.errorCode,'CATEGORY_NOT_COMMITTED');assert.equal(receipt.operationId,operationId);
   const [batch]=await host({op:'list',sourceAssetId});
   assert.equal(receipt.batchId,batch.batchId);
   const [child]=batch.children,[attempt]=child.attempts;
   assert.equal(attempt.state,'running');assert.equal(attempt.charged,null);assert.equal(attempt.outputId,undefined);
   const saved=await records(tables);
   assert.equal(saved[5].filter(row=>/^(categoryReverse:v1:output:|category-reverse:grant:)/.test(row.id)).length,0);
   assert.deepEqual(await host(request),batch);
   assert.deepEqual(await host({op:'check',batchId:batch.batchId,childId:child.childId,attemptId:attempt.attemptId}),batch);
   assert.deepEqual(await records(tables),saved);
   report.cases.output={reply,receipt,attempt,orphanOutputs:0,orphanGrants:0,afterReplayUnchanged:true};
  }
 }
}
