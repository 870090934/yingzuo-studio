import {createHash,randomUUID} from 'node:crypto';
const prefix='p06:execution:';
const missing=new Set(['DENIED','UNMAPPED','STALE_PREFLIGHT','STALE_DRAFT','EXECUTION_BINDING_REQUIRED','SCOPE_MISMATCH','INVALID_REQUEST']);
const ordered=(a,b)=>{const x=[...a].map(c=>c.codePointAt(0)),y=[...b].map(c=>c.codePointAt(0));for(let i=0;i<Math.min(x.length,y.length);i++){if(x[i]!==y[i])return x[i]-y[i];}return x.length-y.length;};
function canonical(v){
 if(typeof v==='number'){const buffer=Buffer.alloc(8);buffer.writeDoubleBE(v||0);return ['n',buffer.toString('hex')];}
 if(Array.isArray(v))return ['a',v.map(canonical)];
 if(v!==null&&typeof v==='object')return ['o',Object.keys(v).sort(ordered).map(key=>[key,canonical(v[key])])];
 return v;
}
const expectedDigest=(domain,v)=>createHash('sha256').update(domain).update('\0').update(Buffer.from(JSON.stringify(canonical(v)),'utf-8')).digest('hex');
export async function verify(h){
 const {assert,rpc,okay,read,record,records,page,worker,openWorkbench,report,binding}=h;
 const {makeFixtures}=await import(process.env.S5_FIXTURES_URL);
 const f=await makeFixtures(h);
 await okay('portraitLook.open',{schema:2});
 const ledger=(await okay('state')).draft;
 const saved=await okay('draft.save',{...ledger,sourceId:f.source,inputs:{...ledger.inputs,identity:false,source:true,decompose:false,white:false,sketch:false,useExtraPrompt:false,recipe:true,includePanelPrompt:true},expectedDraft:ledger});
 assert.equal(saved.saved,true);
 const transport=async function(){return worker.evaluate(()=>globalThis.independentS5?.trace??[]);};
 const requests=async()=> (await transport()).filter(row=>row.call==='submit');
 const jobRows=async()=> (await records([{table:'jobs'}]))[0];
 const denied=async(op,input,tab)=>{const response=await rpc(op,input,tab);assert.equal(response.ok,false,JSON.stringify(response.data));assert.ok(missing.has(response.error),response.error);return response.error;};
 const location=v=>({draftId:v.draftId,expectedRevision:v.draftRevision,scope:v.scope});
 const make=async(v,action,flags={},tab)=>{
  const choice={action,outputs:[],shotIds:[],controls:{provider:'codex',ratio:'1:1',count:1},...flags};
  const selection=await okay('describeExecution',{target:binding(v),choice},tab);
  const intent={...location(v),action,selection,operationId:randomUUID()};
  return {intent,choice,preview:await okay('previewExecution',{...intent,controls:choice.controls},tab)};
 };
 const send=({intent,preview},additions={},tab)=>rpc(intent.action==='generate'?'job.create':'job.prepare',
  {...intent,...(intent.action==='generate'?{}:{generateAfter:intent.action==='pipeline'}),executionBinding:preview.basis?.key,...additions},tab);
 const currentDraft=await f.create('S5 独立带票稿');
 const authored='合成独立长正文 S5-ORIGINAL 只在启用时出站';
 const written=(await f.byIntent(currentDraft,{action:'insert',text:authored})).current;
 await f.draftRegion(currentDraft,page);
 const v=await read(currentDraft);
 async function checkNoMutation(fn){
  const before=await jobRows(),calls=await requests();
  const answer=await fn();
  assert.deepEqual(await jobRows(),before);assert.deepEqual(await requests(),calls);
  return answer;
 }
 const first=await checkNoMutation(()=>make(v,'generate'));
 assert.equal(first.preview.dispatchable,true,first.preview.reason);
 assert.equal(first.preview.basis.requestDigest,expectedDigest('raw-v1',first.intent.selection.request));
 const basis=first.preview.basis,{key,...without}=basis;
 assert.equal(key.bindingDigest,expectedDigest('binding-v1',{...without,bindingId:key.bindingId}));
 assert.ok(JSON.stringify(first.intent.selection).includes('S5-ORIGINAL'));
 const next=await checkNoMutation(()=>make(v,'generate',{controls:{provider:'codex',ratio:'3:4',count:1}}));
 assert.notEqual(first.preview.basis.requestDigest,next.preview.basis.requestDigest);
 assert.notEqual(first.preview.basis.effectiveRequestDigest,next.preview.basis.effectiveRequestDigest);
 const stale=await checkNoMutation(async()=>{
  const altered=structuredClone(first.intent.selection);altered.request.ratio='3:4';
  return denied('job.create',{...first.intent,selection:altered,executionBinding:key});
 });
 const currentRead=await okay('readCurrentEvidence',{target:binding(v)});
 assert.equal(currentRead.original,authored);assert.equal(currentRead.sent.state,'unknown');
 assert.equal(currentRead.frozen,null);
 report.cases['ED-08-10-13-canonical-digest-and-no-write-preflight']={passed:true,staleAltered:stale,rawDigest:first.preview.basis.requestDigest,effectiveDigest:first.preview.basis.effectiveRequestDigest,ratioDigestChanged:true,bindingDigestIndependentlyRecomputed:true,jobAndBridgeUnchanged:true};
 const committed=await send(next);assert.equal(committed.ok,true,committed.error);
 const [jobId]=committed.data.jobIds;
 let rows;
 for(let i=0;i<60;i++){rows=await jobRows();if(rows.find(x=>x.id===jobId)?.status==='done')break;await new Promise(r=>setTimeout(r,125));}
 const job=rows.find(x=>x.id===jobId);assert.equal(job.status,'done',JSON.stringify(job));
 const sent=(await requests()).filter(x=>x.id===job.nativeId);
 assert.equal(sent.length,1);assert.equal(sent[0].ratio,'3:4');assert.ok(sent[0].prompt.includes('S5-ORIGINAL'));
 assert.equal(sent[0].prompt,job.execution.frozen.text);
 assert.deepEqual(sent[0].images.map(x=>x.key),job.execution.frozen.images.map(x=>x.bytesSha256));
 const receipt=(await records([{table:'meta',key:prefix+next.intent.operationId}]))[0].value.receipt;
 assert.deepEqual(receipt,committed.data);
 const tab=await openWorkbench();
 try{
  const newer=(await f.byIntent(currentDraft,{action:'insert',text:'别窗后继当前正文 S5-LATER'},tab)).current;
  const original=await okay('checkExecution',{target:{draftId:v.draftId,scope:v.scope},operationId:next.intent.operationId});
  assert.deepEqual(original,{state:'recorded',receipt});
  const replay=await send(next);assert.deepEqual(replay,committed);
  assert.equal((await requests()).filter(x=>x.id===job.nativeId).length,1);
  const history=await okay('readEvidence',{request:{jobId,attemptId:job.nativeId,fields:['frozenOrigin','frozenText','frozenImages','sentText','sentImages']}});
  assert.equal(history.fields.frozenText.value,sent[0].prompt);
  assert.equal(history.fields.sentText.value,sent[0].prompt);
  assert.equal(history.fields.frozenOrigin.value.draftRevision,v.draftRevision);
  assert.ok(!JSON.stringify(history).includes('S5-LATER'));
  assert.ok(history.fields.sentImages.value.every(x=>!Object.hasOwn(x,'bytesSha256')));
  report.cases['ED-13-16-17-original-receipt-and-captured-handoff']={passed:true,receipt:original,jobId,attemptId:job.nativeId,currentRevision:newer.draftRevision,oneHandoff:true,orderedBytesMatched:true,history};
  const pendingOld=await make(await read(currentDraft),'generate');
  assert.equal(pendingOld.preview.basis.authorityRevision,1);
  await worker.evaluate(()=>globalThis.independentS5.revision++);
  const deniedOld=await send(pendingOld);assert.deepEqual(deniedOld,{ok:false,error:'STALE_PREFLIGHT'});
  const policy=await worker.evaluate(()=>globalThis.independentS5.revision);assert.equal(policy,2);
  const revisedView=await read(currentDraft);
  const revisedPreview=await make(revisedView,'generate');
  assert.equal(revisedPreview.preview.basis.authorityRevision,2);
  const sameReceipt=await okay('checkExecution',{target:{draftId:v.draftId,scope:v.scope},operationId:next.intent.operationId});
  const sameHistory=await okay('readEvidence',{request:{jobId,attemptId:job.nativeId,fields:['jobIdentity','frozenText','sentText']}});
  assert.equal(sameHistory.fields.jobIdentity.value,jobId);
  assert.equal(sameHistory.fields.sentText.value,sent[0].prompt);
  assert.equal((await requests()).filter(x=>x.id===job.nativeId).length,1);
  assert.deepEqual(sameReceipt,{state:'recorded',receipt});
  const idempotent=await send(next);assert.deepEqual(idempotent,committed);
  const current=await read(currentDraft);
  const lookup=()=>okay('checkExecution',{target:{draftId:current.draftId,scope:current.scope},operationId:next.intent.operationId});
  await worker.evaluate(()=>{globalThis.independentS5.denyStages=['generate'];});
  assert.deepEqual(await lookup(),{state:'recorded',receipt});
  await worker.evaluate(()=>{globalThis.independentS5.authorizedJobIds=[];});
  assert.deepEqual(await lookup(),{state:'unknown'});
  const historyDenied=await rpc('readEvidence',{request:{jobId,attemptId:job.nativeId,fields:['jobIdentity']}});
  assert.deepEqual(historyDenied,{ok:false,error:'DENIED'});
  await worker.evaluate(()=>{globalThis.independentS5.authorizedJobIds=null;});
  assert.deepEqual(await lookup(),{state:'recorded',receipt});
  assert.equal((await requests()).filter(x=>x.id===job.nativeId).length,1);
  assert.equal((await jobRows()).filter(x=>x.kind==='generate').length,1);
  report.cases['ED-13-20-original-receipt-after-new-execution-policy']={
    passed:true,previousUncommittedTicketRejected:deniedOld.error,replayReadSameReceipt:true,readonlyReceiptSurvivedExecutionDisable:true,revokedReadingReturnedUnknown:true,satisfied:sameReceipt.state==='recorded'&&sameReceipt.receipt.operationId===next.intent.operationId,
    originalPolicy:next.preview.basis.authorityRevision,currentPolicy:policy,jobIdentityStillAllowed:true,
    capturedHistoryStillAllowed:true,actualOriginalReceiptState:sameReceipt.state,noAdditionalDispatch:true
  };
 }finally{await tab.close();}
 assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);
}
