export async function verify({assert,page,worker,okay,command,records,report}) {
 page.setDefaultTimeout(10000);
 const dataUrl=await page.evaluate(()=>Object.assign(document.createElement('canvas'),{width:8,height:8}).toDataURL('image/png'));
 const {id:sourceId}=await okay('asset.add',{dataUrl,name:'跨稿同一合成样片',setDraft:true});
 const scope={kind:'single'};
 const draft=await command('create',{operationId:crypto.randomUUID(),name:'隔离反推原稿',scope,sourceId});
 await page.reload();
 const textbox=page.getByRole('textbox',{name:'创作提示词',exact:true}).first();
 await textbox.waitFor();
 const before=(await okay('state')).draft;
 assert.equal(await textbox.inputValue(),'');
 const jobId='scoped-'+crypto.randomUUID();
 const at=Date.now(),snapshot={mode:'reference',sourceId,ratio:'3:4',count:1,batch:'variants',
  prompt:'',variables:{},preserve:[]};
 const job={id:jobId,groupId:'scope-proof',kind:'reverse',status:'done',stage:'已完成',index:0,createdAt:at,
  updatedAt:at,snapshot,resultIds:[],reversePrompt:'仅属于原稿的合成反推正文',
  draftTarget:{draftId:draft.draftId,scope,draftRevision:draft.draftRevision},draftOperationId:'original-scoped-operation'};
 await worker.evaluate(async job=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('portrait-studio-v1');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  try {
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('jobs','readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('jobs').put(job);
   });
  } finally {db.close();}
 },job);
 await page.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage=async (request,...args)=>{
   const response=await original(request,...args);
   if(request.op==='state')window.reverseScopeObserved=response.data?.jobs.map(job=>job.id)??[];
   return response;
  };
  window.dispatchEvent(new Event('focus'));
 });
 await page.waitForFunction(id=>window.reverseScopeObserved?.includes(id),jobId);
 await textbox.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await textbox.inputValue(),'');
 assert.equal(await page.getByText('已有反推结果',{exact:true}).count(),0);
 assert.deepEqual((await okay('state')).draft,before);
 assert.deepEqual((await records([{table:'jobs',key:jobId}]))[0],job);
 report.cases.scopedReverse={jobId,sourceId,originalDraftId:draft.draftId,
  separateDraftUsingSameSource:true,lateReplyObservedByStateRefresh:true,zeroWriteToActiveWorkbench:true,
  noLegacyPromptBadge:true,originalJobRetained:true};
}
