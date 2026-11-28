export async function verify({page,worker,okay,rpc,records,report,assert}){
 const host=request=>okay('categoryReverse.request',{request});
 const raw=request=>rpc('categoryReverse.request',{request});
 const dataUrl=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=4;return c.toDataURL();});
 const {id:sourceAssetId}=await okay('asset.add',{dataUrl,name:'分类处置事务合成样片',setDraft:false});
 const tables=['assets','images','cards','creations','jobs','meta','templates'].map(table=>({table}));
 const before=await records(tables);
 const preview=await host({op:'preview',sourceAssetId,categories:['makeup'],globalMode:'text',overrides:{},includeOverallPrompt:false});
 if(process.env.P03C_ORIGINAL==='1'){
  assert.equal(preview.canDispatch,false);assert.deepEqual(await records(tables),before);
  report.cases.stock={canDispatch:false,sevenTablesUnchanged:true};return;
 }
 assert.ok(preview.canDispatch);
 const batch=await host({op:'start',previewId:preview.previewId,previewDigest:preview.previewDigest,operationId:crypto.randomUUID()});
 const [attempt]=batch.children[0].attempts;
 const read=await host({op:'output-read',outputId:attempt.outputId,outputRevision:1,sourceAssetId});
 const identity=read.identity,selections={saveAsset:true,referenceImage:false,adoptParameters:false};
 const baseline=await records(tables);
 for(const [key,v] of Object.entries(identity)){
  const wrong={...identity,[key]:typeof v==='number'?v+1:key==='track'?'image':'different'};
  assert.equal((await raw({op:'preview-actions',rows:[{...wrong,selections}]})).ok,false);
 }
 assert.deepEqual(await records(tables),baseline);
 report.cases.identities={identity,wrongCoordinatesRejected:8};
 const p=await host({op:'preview-actions',rows:[{...identity,selections}]});
 assert.ok(p.canConfirm);
 const confirm={op:'confirm-actions',previewId:p.previewId,previewDigest:p.previewDigest,operationId:crypto.randomUUID()};
 await worker.evaluate(id=>{
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(row,...args){
   const req=put.call(this,row,...args);
   if(this.name==='meta'&&row?.id==='category-reverse:operation:'+id){
    IDBObjectStore.prototype.put=put;req.addEventListener('success',()=>this.transaction.abort(),{once:true});
   }return req;
  };
 },confirm.operationId);
 const rejected=await raw(confirm);assert.equal(rejected.errorCode,'CATEGORY_NOT_COMMITTED');
 assert.deepEqual(await records(tables),baseline);
 assert.equal(await host({op:'query-operation',sourceAssetId,operationId:confirm.operationId}),null);
 report.cases.rollback={rejected,sevenTablesUnchanged:true};
 const fresh=await host({op:'preview-actions',rows:[{...identity,selections}]});
 const next={...confirm,operationId:crypto.randomUUID(),previewId:fresh.previewId,previewDigest:fresh.previewDigest};
 const result=await host(next),saved=await records(tables);
 assert.deepEqual(await host(next),result);
 assert.deepEqual(await host({op:'query-operation',operationId:next.operationId,sourceAssetId}),result);
 assert.deepEqual(await records(tables),saved);
 report.cases.recovery={operationId:next.operationId,receiptId:result.receiptId,singleWrite:true};
 const body=await host({op:'body-read',identity,purpose:'copy'});assert.deepEqual(body,{text:read.text});
 report.cases.copy={selectedRevision:identity.outputRevision,returnedFields:Object.keys(body)};
}
