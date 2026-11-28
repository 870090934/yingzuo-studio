export async function verify({page,worker,okay,rpc,records,report,assert}){
 const uid=()=>crypto.randomUUID();
 const host=request=>okay('categoryReverse.request',{request}),raw=request=>rpc('categoryReverse.request',{request});
 const draft=(op,fields={})=>okay('draft.target',{request:{op,...fields}});
 const tables=['assets','images','cards','creations','jobs','meta','templates'].map(table=>({table}));
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=4;return c.toDataURL();});
 const {id:sourceAssetId}=await okay('asset.add',{dataUrl:png,name:'整体结果合成样片',setDraft:false});
 const st=await okay('state'),recipe=st.templates.find(t=>t.kind==='reverse'&&!t.deletedAt);
 const baseline=await records(tables);
 const p=await host({op:'preview',sourceAssetId,categories:[],globalMode:'text',overrides:{},includeOverallPrompt:true,selectedRecipe:{recipeId:recipe.id,revision:recipe.version}});
 assert.deepEqual(await records(tables),baseline);
 if(process.env.P03C_ORIGINAL==='1'){assert.equal(p.canDispatch,false);report.cases.stock={freeChannelUnavailable:true};return;}
 const batch=await host({op:'start',previewId:p.previewId,previewDigest:p.previewDigest,operationId:uid()});
 const a=batch.children[0].attempts[0];
 const {identity}=await host({op:'output-read',sourceAssetId,outputRevision:1,outputId:a.outputId});
 const source={identity,resultRevision:1},fresh=await records(tables),original=await host({...source,op:'read-overall',purpose:'view'});
 assert.deepEqual(Object.keys(original),['text']);assert.deepEqual(await records(tables),fresh);
 const saved=await host({...source,op:'save-overall',operationId:uid(),baseResultRevision:1,editedText:'独立副本与手写核对'});
 assert.equal(saved.resultRevision,2);assert.equal(saved.text,undefined);
 const one=await draft('create',{operationId:uid(),name:'同名稿',sourceId:sourceAssetId,scope:{kind:'single'}});
 const two=await draft('create',{operationId:uid(),name:'同名稿',sourceId:sourceAssetId,scope:{kind:'single'}});
 const bind=r=>({draftId:r.draftId,draftRevision:r.draftRevision,scope:r.scope}), t=bind(one);
 await draft('read',{target:{draftId:t.draftId,scope:t.scope}});
 const req={identity,resultRevision:2,target:t,intentId:String(Date.now())};
 const pre=await host({...req,op:'preview-apply-overall'}),op=uid(),confirm={...req,op:'apply-overall',operationId:op,previewDigest:pre.previewDigest};
 const before=await records(tables);
 await worker.evaluate(id=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(row,...args){
  const result=put.call(this,row,...args);if(this.name==='meta'&&row?.id==='categoryReverse:overall:operation:'+id){IDBObjectStore.prototype.put=put;result.addEventListener('success',()=>this.transaction.abort(),{once:true});}return result;};},op);
 const rejected=await raw(confirm);assert.equal(rejected.errorCode,'CATEGORY_NOT_COMMITTED');
 assert.deepEqual(await records(tables),before);
 const np=await host({...req,op:'preview-apply-overall'}),c={...confirm,operationId:uid(),previewDigest:np.previewDigest};
 const receipt=await host(c),committed=await records(tables);
 assert.deepEqual(await host(c),receipt);assert.deepEqual(await records(tables),committed);
 assert.deepEqual(await host({...req,op:'query-operation',operationId:c.operationId}),receipt);
 assert.equal(await host({...req,sourceAssetId:'other',op:'query-operation',operationId:c.operationId}),null);
 const u={...req,target:receipt.target,applyReceiptId:receipt.receiptId};
 const up=await host({...u,op:'preview-undo-overall'});
 await host({...u,op:'undo-overall',operationId:uid(),previewDigest:up.previewDigest});
 const after=await draft('read',{target:{draftId:t.draftId,scope:t.scope}});
 const other=await draft('read',{target:{draftId:two.draftId,scope:two.scope}});
 assert.equal(after.text,pre.before);assert.equal(other.draftRevision,0);assert.equal(other.text,'');
 report.cases.overall={batch:batch.batchId,identity,receipt,otherDraft:two.draftId,rollback:rejected.errorCode,checks:['single version','same-source independent drafts','transaction abort','replay and check','wrong source denied','exact undo']};
}
