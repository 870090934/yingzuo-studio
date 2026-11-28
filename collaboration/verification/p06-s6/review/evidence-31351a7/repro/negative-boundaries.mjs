import {randomUUID} from 'node:crypto';
const fields=['jobIdentity','attemptIdentity','frozenOrigin','frozenText','frozenImages','sentText','sentImages'];
export async function verify(h){
 const {assert,page,worker,okay,rpc,report,records,read,binding,openWorkbench}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL); const f=await makeFixtures(h);
 await okay('portraitLook.open',{schema:2});
 const {draft:ledger}=await okay('state');
 const hand=await okay('draft.save',{...ledger,sourceId:f.source,inputs:{...ledger.inputs,identity:false,source:true,recipe:true,includePanelPrompt:true,useExtraPrompt:false},expectedDraft:ledger});
 assert.equal(hand.saved,true);
 const jobs=async()=> (await records([{table:'jobs'}]))[0];
 const transport=async()=>worker.evaluate(()=>globalThis.independentS5.trace.filter(x=>x.call==='submit'));
 const init=async(id,extra={})=>worker.evaluate(([id,values])=>{const s=globalThis.independentS5;Object.assign(s,values);s.marker=id;},[id,extra]);
 const run=async(name,fn)=>{try{report.cases[name]={passed:true,...await fn()};}catch(e){report.cases[name]={passed:false,error:e.message,stack:e.stack.split('\n').slice(1,6)};}};
 async function build(v,choice,tab){
  const op=randomUUID(),controls={provider:'codex',ratio:'1:1',count:1};
  const selection=await okay('describeExecution',{target:binding(v),choice:{controls,action:'generate',outputs:[],shotIds:[],...choice}},tab);
  const i={draftId:v.draftId,expectedRevision:v.draftRevision,scope:v.scope,operationId:op,selection,action:choice.action??'generate'};
  const r=await okay('previewExecution',{...i,controls},tab);
  assert.equal(r.dispatchable,true,r.reason);return {...i,executionBinding:r.basis.key};
 }
 async function finish(ids){
  let byId;for(let i=0;i<80;i++){byId=(await jobs()).filter(x=>ids.includes(x.id));if(byId.length===ids.length&&byId.every(row=>['done','failed','interrupted','cancelled'].includes(row.status)))return byId;await new Promise(r=>setTimeout(r,100));}assert.fail(JSON.stringify(byId));
 }
 const selectTarget=async(name,scope,source)=>{const d=await f.create(name,scope,source);await read(d);return d;};
 await run('ED-08-exclusion-survives-preflight-freeze-and-handoff',async()=>{
  const d=await selectTarget('S5 排除正文');
  const inserted=(await f.byIntent(d,{action:'insert',text:'仅原稿保留的独立标记 S5-DO-NOT-SEND'})).current;
  const p=inserted.editor.paragraphs[0];
  await f.byIntent(d,{action:'insert',text:'仍参与的独立标记 S5-ALLOW'});
  const opt=(await f.byIntent(d,{action:'participate',paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision,value:false})).current;
  assert.ok(opt.editor.paragraphs.some(r=>r.currentText.includes('S5-DO-NOT-SEND')));
  const i=await build(opt,{});
  assert.ok(!JSON.stringify(i.selection).includes('S5-DO-NOT-SEND'));
  const result=await okay('job.create',i);const [job]=await finish(result.jobIds);assert.equal(job.status,'done');
  const out=(await transport()).find(x=>x.id===job.nativeId);assert.ok(out.prompt.includes('S5-ALLOW'));assert.ok(!out.prompt.includes('S5-DO-NOT-SEND'));
  return {keptInOriginal:true,neverEnteredIntentFreezeOrSend:true,consumedOneOriginalJob:result.jobIds.length===1};
 });
 await run('ED-13-17-receipt-metadata-must-be-proven-per-layer',async()=>{
  const d=await selectTarget('S5 历史元数据分层');
  const v=(await f.byIntent(d,{action:'insert',text:'合成分层历史 S5-HISTORY'})).current;
  await init('missing evidence',{mode:'missing-evidence'});
  const r=await okay('job.create',await build(v,{}));
  const [job]=await finish(r.jobIds);assert.equal(job.status,'done');
  const project=()=>okay('readEvidence',{request:{jobId:job.id,attemptId:job.nativeId,fields}});
  const missing=await project();
  assert.equal(missing.fields.frozenImages.state,'known');
  assert.equal(missing.fields.sentImages.state,'unrecorded');
  assert.equal(missing.fields.frozenImages.value[0].assetId,f.source);
  await init('metadata disabled',{mode:'complete',metadata:{ordinal:false,role:true,count:true,coverage:true}});
  const noOrdinal=await project();assert.deepEqual(noOrdinal.fields.frozenImages,{state:'denied'});assert.deepEqual(noOrdinal.fields.sentImages,{state:'denied'});
  assert.ok(!JSON.stringify(noOrdinal).includes('bytesSha256'));
  await init('frozen only',{metadata:true,evidenceRef:false});
  const noEvidence=await project();assert.equal(noEvidence.fields.frozenImages.state,'known');assert.deepEqual(noEvidence.fields.sentImages,{state:'denied'});
  await init('no access',{authorizedJobIds:['other-fixed-synthetic-job'],evidenceRef:true});
  const denied=await rpc('readEvidence',{request:{jobId:job.id,fields}});assert.deepEqual(denied,{ok:false,error:'DENIED'});
  await init('reset permissions',{authorizedJobIds:null});
  return {realFrozenMissingActualAttachmentEvidence:true,metadataIndependent:true,sendLayerRequiresEvidenceRef:true,deniedJobNoFields:true};
 });
 await run('ED-11-current-work-only-local-edit-bottom-image',async()=>{
  const parent=await f.parentFixture();
  const d=await selectTarget('S5 局改唯一底图',{kind:'localEdit',creationId:parent.id,baseAssetId:parent.assetId},parent.assetId);
  const v=(await f.byIntent(d,{action:'insert',text:'本次局改合成指令 S5-NEW-EDIT'})).current;
  const i=await build(v,{});
  assert.deepEqual(i.selection.orderedAssets.map(x=>x.assetId),[parent.assetId]);
  assert.equal(i.selection.request.modifications,v.text);
  const r=await okay('job.create',i);
  const [job]=await finish(r.jobIds);assert.equal(job.status,'done');
  const out=(await transport()).find(x=>x.id===job.nativeId);
  assert.equal(out.images.length,1);assert.ok(out.prompt.includes('S5-NEW-EDIT'));assert.ok(!out.prompt.includes(parent.prompt));
  return {firstAndOnlyImage:parent.assetId,oldParentPromptNotHandedOff:true,prompt:out.prompt,sourceSha:out.images[0].key};
 });
 await run('ED-10-16-stable-series-subset-and-original-pipeline-block',async()=>{
  await f.savePlan(f.plan);
  const s={kind:'seriesGlobal',planId:f.plan.id,planRevision:f.plan.revision};
  const d=await selectTarget('S5 稳定系列',s);
  const a=(await f.byIntent(d,{action:'insert',text:'合成全局系列标记 S5-GLOBAL'})).current;
  const denied=await rpc('describeExecution',{target:binding(a),choice:{action:'pipeline',outputs:['reverse'],shotIds:['shot-c','shot-b']}});
  assert.deepEqual(denied,{ok:false,error:'UNMAPPED'});
  const first=await build(a,{shotIds:['shot-c','shot-b']});
  await f.savePlan({...f.plan,revision:2,shots:[f.plan.shots[2],f.plan.shots[0],f.plan.shots[1]]});
  const before=await jobs();const rejected=await rpc('job.create',first);assert.equal(rejected.ok,false);
  assert.deepEqual(await jobs(),before);assert.ok(['SOURCE_STALE','STALE_PREFLIGHT','SCOPE_MISMATCH'].includes(rejected.error),rejected.error);
  const latest=await read({draftId:d.draftId,scope:{...s,planRevision:2}});
  const current=await build(latest,{shotIds:['shot-b','shot-c']});
  const committed=await okay('job.create',current);const created=await finish(committed.jobIds);
  assert.deepEqual(created.sort((a,b)=>a.index-b.index).map(j=>j.draftTarget.scope.shotId),['shot-b','shot-c']);
  assert.ok(created.every(j=>j.draftTarget.scope.planRevision===2&&j.status==='done'));
  return {orderedRealStableIds:['shot-b','shot-c'],staleOldPlanRejected:rejected.error,seriesPipelineRejected:denied.error};
 });
}
