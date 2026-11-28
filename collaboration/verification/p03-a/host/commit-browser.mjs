export async function verify({page,worker,okay,rpc,records,report,assert}){
  const call=request=>okay('categoryReverse.request',{request});
  const names=['assets','cards','creations','images','jobs','meta','templates'];
  const images=await page.evaluate(()=>['#456789','#746359','#478962'].map(color=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=4;
    const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,4,4);return canvas.toDataURL();
  }));
  const ids=[];
  for(const [i,dataUrl] of images.entries())ids.push((await okay('asset.add',{name:'事务合成参考'+i,dataUrl,setDraft:false})).id);
  const [sourceId,parentId,otherId]=ids;
  const [source,parent,templates]=await records([{table:'assets',key:sourceId},{table:'assets',key:parentId},{table:'templates'}]);
  const recipe=templates.find(t=>t.kind==='reverse'&&!t.deletedAt);
  const marker={key:'category-reverse:material:commit-fixture:1',referenceOnly:false};
  const origin={outputId:'commit-fixture',outputRevision:1,sourceId:parentId,sourceRevision:parent.createdAt};
  const grantId='category-reverse:grant:commit-fixture';
  const grant={id:grantId,value:{...origin,grantRevision:1,scopes:['localPreview','modelSend']}};
  const put=rows=>page.evaluate(async rows=>{
    const open=indexedDB.open('portrait-studio-v1');
    const db=await new Promise(resolve=>{open.onsuccess=()=>resolve(open.result);});
    try{
      await new Promise((resolve,reject)=>{
        const tx=db.transaction([...new Set(rows.map(r=>r.table))],'readwrite');
        for(const r of rows){
          if(r.copyImageFrom){
            const s=tx.objectStore('images'),get=s.get(r.copyImageFrom);
            get.onsuccess=()=>s.put({...get.result,id:r.id});
          }else tx.objectStore(r.table).put(r.value);
        }
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      });
    }finally{db.close();}
  },rows);
  await put([{table:'assets',value:{...source,categoryReverseMaterial:marker}},
    {table:'meta',value:{id:marker.key,value:{...origin,assetId:sourceId,listed:true,revision:1,grantRevision:1,track:'image'}}},
    {table:'meta',value:grant}]);
  const selection={op:'preview',sourceAssetId:sourceId,categories:[],overrides:{},globalMode:'both',includeOverallPrompt:true,
    selectedRecipe:{recipeId:recipe.id,revision:recipe.version}};
  for(const change of ['revoke','parentBytes','unrelated']){
    const preview=await call(selection);assert.equal(preview.canDispatch,true);
    await worker.evaluate(()=>{
      const previous=crypto.subtle.digest.bind(crypto.subtle);
      globalThis.releaseConfirmation=undefined;
      crypto.subtle.digest=(alg,bytes)=>{
        const result=previous(alg,bytes),str=new TextDecoder().decode(bytes);
        if(str.includes('"quotes"')&&str.includes('"selection"')){
          crypto.subtle.digest=previous;
          return new Promise((resolve,reject)=>{globalThis.releaseConfirmation=()=>result.then(resolve,reject);});
        }
        return result;
      };
    });
    const operationId='host-confirm-'+change;
    const confirmation=rpc('categoryReverse.request',{request:{op:'start',previewDigest:preview.previewDigest,previewId:preview.previewId,operationId}});
    let held=false;
    for(let i=0;i<100&&!held;i++){
      held=await worker.evaluate(()=>typeof globalThis.releaseConfirmation==='function');
      if(!held)await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(held,true);
    if(change==='revoke')await put([{table:'meta',value:{id:grantId,value:{...grant.value,revoked:true}}}]);
    if(change==='parentBytes')await put([{table:'images',id:parentId,copyImageFrom:otherId}]);
    if(change==='unrelated')await put([{table:'templates',value:{...recipe,id:'irrelevant-template'}}]);
    const snapshot=()=>records(names.map(table=>({table})));
    const before=await snapshot();
    await worker.evaluate(()=>globalThis.releaseConfirmation());
    const result=await confirmation;
    assert.equal(result.ok,change==='unrelated');
    const receipt=await call({op:'query-operation',operationId});
    if(change==='unrelated')assert.deepEqual(result.data.children.map(c=>c.attempts.map(a=>a.track)),[['text']]);
    else{assert.deepEqual(await snapshot(),before);assert.equal(receipt,null);}
    report.cases[change]={approvedBeforeChange:true,ok:result.ok,error:result.error,receipt};
    if(change==='revoke')await put([{table:'meta',value:grant}]);
  }
}
