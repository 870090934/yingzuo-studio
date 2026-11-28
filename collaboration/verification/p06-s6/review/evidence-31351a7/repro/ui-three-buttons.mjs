export async function verify(h){
 const {assert,page,worker,okay,report,records,read}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL);
 const f=await makeFixtures(h);
 await okay('portraitLook.open',{schema:2});
 const ledger=(await okay('state')).draft;
 assert.equal((await okay('draft.save',{...ledger,sourceId:f.source,inputs:{...ledger.inputs,identity:false,source:true,decompose:false,white:false,sketch:false,useExtraPrompt:false,recipe:true,includePanelPrompt:true},expectedDraft:ledger})).saved,true);
 const draft=await f.create('S5 原工作台三按钮');
 await f.byIntent(draft,{action:'insert',text:'独立实测，合成的产品按钮 S5-UI'});
 const region=await f.draftRegion(draft,page);
 await region.getByText('草稿执行与历史',{exact:true}).click();
 const button=name=>region.getByRole('button',{name,exact:true});
 const diff=region.getByRole('region',{name:'执行预检'});
 const snapshot=async()=> (await records([{table:'jobs'}]))[0];
 const calls=async()=>worker.evaluate(()=>globalThis.independentS5.trace.filter(x=>x.call==='submit'));
 function sameIds(rows,ids){return rows.filter(row=>ids.includes(row.id)).sort((a,b)=>a.index-b.index||a.id.localeCompare(b.id));}
 async function stable(ids){
  let rows;
  for(let i=0;i<90;i++){rows=sameIds(await snapshot(),ids);if(rows.length===ids.length&&rows.every(x=>['done','failed','cancelled','interrupted'].includes(x.status)))return rows;await new Promise(r=>setTimeout(r,110));}
  assert.fail(JSON.stringify(rows));
 }
 await page.evaluate(()=>{
  const real=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.auditS5UI={calls:[],drop:false};
  chrome.runtime.sendMessage=async(...args)=>{
   const res=await real(...args),msg=args[0];
   if(['job.create','job.prepare','describeExecution','previewExecution','checkExecution','readEvidence'].includes(msg.op)){
    globalThis.auditS5UI.calls.push({msg,res});
    if(globalThis.auditS5UI.drop&&msg.op==='job.create'&&msg.executionBinding&&res.ok){globalThis.auditS5UI.drop=false;throw Error('离线探针移除后台真实确认后回包');}
   }
   return res;
  };
 });
 const trace=()=>page.evaluate(()=>globalThis.auditS5UI.calls);
 const recordsFor=name=>trace().then(list=>list.filter(x=>x.msg.action===name&&['job.create','job.prepare'].includes(x.msg.op)));
 const zeroBefore=await snapshot(),zeroWire=await calls();
 await button('预检确认输出').click();await diff.waitFor();
 assert.deepEqual(await snapshot(),zeroBefore);assert.deepEqual(await calls(),zeroWire);
 await button('取消执行').click();await diff.waitFor({state:'hidden'});
 assert.deepEqual(await snapshot(),zeroBefore);assert.deepEqual(await calls(),zeroWire);
 await button('预检确认输出').click();await diff.waitFor();
 await button('确认执行本次预检').click();
 let prepared;
 for(let i=0;i<60;i++){prepared=(await recordsFor('prepare')).at(-1);if(prepared)break;await new Promise(r=>setTimeout(r,100));}
 assert.ok(prepared?.res.ok,prepared?.res.error);
 assert.equal(prepared.msg.op,'job.prepare');assert.equal(prepared.msg.generateAfter,false);
 const prepJobs=await stable(prepared.res.data.jobIds);
 const prepCalls=await calls();
 assert.ok(prepJobs.every(x=>x.kind==='reverse'&&x.status==='done'),JSON.stringify(prepJobs));
 assert.equal(prepJobs.length,1);assert.equal(prepCalls.length,1);assert.equal(prepCalls[0].kind,'reverse');
 await button('预检生成').click();await diff.waitFor();
 await page.evaluate(()=>globalThis.auditS5UI.drop=true);
 await button('确认执行本次预检').click();await button('核对原执行号').waitFor();
 await button('核对原执行号').click();await button('核对原执行号').waitFor({state:'hidden'});
 const direct=(await recordsFor('generate')).at(-1);
 assert.ok(direct?.res.ok);assert.equal((await recordsFor('generate')).length,1);
 assert.equal(direct.msg.op,'job.create');
 const directJobs=await stable(direct.res.data.jobIds);
 assert.equal(directJobs.length,1);assert.equal(directJobs[0].status,'done',JSON.stringify(directJobs[0]));
 assert.equal((await calls()).length,2);
 await button('查看执行记录 '+directJobs[0].id).click();
 await region.locator('pre').filter({hasText:'historyOnly'}).waitFor();
 const directId=directJobs[0].id;
 report.cases['ED-16-20-original-buttons-and-receipt-recovery']={passed:true,
  preparationJobIds:prepared.res.data.jobIds,onlyPrepareCalls:prepCalls.map(p=>p.kind),
  direct:{job:directId,operationId:direct.res.data.operationId,attempt:directJobs[0].nativeId,originalTasks:1},
  cancelledWithoutWrites:true,readActualHistoryFromUi:true};
 await button('预检一键生成').click();await diff.waitFor();
 await button('确认执行本次预检').click();
 let pipeline;
 for(let i=0;i<60;i++){pipeline=(await recordsFor('pipeline')).at(-1);if(pipeline)break;await new Promise(r=>setTimeout(r,100));}
 assert.ok(pipeline?.res.ok,pipeline?.res.error);
 assert.equal(pipeline.msg.op,'job.prepare');assert.equal(pipeline.msg.generateAfter,true);
 const pipelineJobs=await stable(pipeline.res.data.jobIds);
 const upstream=pipelineJobs.find(j=>j.kind==='reverse'), downstream=pipelineJobs.find(j=>j.kind==='generate');
 assert.ok(upstream&&downstream);
 assert.deepEqual(downstream.dependencies.map(x=>x.jobId),[upstream.id]);
 assert.notEqual(upstream.id,prepJobs[0].id);
 assert.ok(downstream.dependenciesResolved,JSON.stringify(downstream));
 assert.equal(downstream.status,'done',JSON.stringify(downstream));
 assert.equal((await calls()).length,4);
 report.cases['ED-16-pipeline-exact-new-dependency']={passed:true,
  originalOperation:pipeline.res.data.operationId,dependency:upstream.id,downstream:downstream.id,
  actualCalls:(await calls()).map(c=>c.kind),resolvedSameDependency:true};
 assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);
}
