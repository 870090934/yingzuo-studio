import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

const absent='S5 已排除的原文 ED08';
const initial='S5 已冻结的原文 ED13';
const updated='S5 冻结之后才保存的原文 ED13';
const extra='S5 已明确选择的固定附加词 ED17';
const allHistory=['jobIdentity','attemptIdentity','frozenOrigin','frozenText','frozenImages','sentText','sentImages'];

export async function prepareS5(runtime) {
  const { assert, worker, okay, rpc, read, binding, target, records }=runtime;
  const fixtures=await makeFixtures(runtime);
  const { source, other }=fixtures;
  const card=await okay('card.save',{card:{name:'S5 合成人物卡',sourceIds:[other],mainSourceId:other}});
  await okay('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',ratio:'1:1',count:1,
    preserveFrom:{identity:['五官'],reference:['服装','构图']}},generationExtraPrompt:extra}});
  await okay('portraitLook.open',{schema:2});
  const workbench=async ()=>(await okay('state')).draft;
  const setInputs=async changes=>{
    const old=await workbench();
    const saved=await okay('draft.save',{...old,sourceId:source,expectedDraft:old,
      inputs:{...old.inputs,source:true,identity:true,recipe:true,useExtraPrompt:true,decompose:false,white:false,sketch:false,...changes}});
    assert.equal(saved.saved,true);
  };
  await setInputs({});
  const fixtureBridge=await worker.evaluate(()=>Boolean(globalThis.p06S5Test));
  const observed=()=>worker.evaluate(()=>globalThis.p06S5Test?{
    captures:globalThis.p06S5Test.captures,queries:globalThis.p06S5Test.queries,
    canceled:globalThis.p06S5Test.canceled,uploaded:globalThis.p06S5Test.uploaded,
  }:null);
  const updateSwitch=(key,value)=>worker.evaluate(([key,value])=>{globalThis.p06S5Test.switches[key]=value;},[key,value]);
  const setAsset=(list,id,on)=>worker.evaluate(([list,id,on])=>{
    const selected=globalThis.p06S5Test[list];
    if(on)selected.add(id);else selected.delete(id);
  },[list,id,on]);
  const jobs=async ids=>{
    const rows=(await okay('state')).jobs;
    return ids?ids.map(id=>rows.find(row=>row.id===id)):rows;
  };
  const wait=async (fn,label)=>{
    for(let i=0;i<75;i++){
      const result=await fn();
      if(result)return result;
      await delay(200);
    }
    throw Error('等待 '+label+' 超时');
  };
  const terminal=ids=>wait(async()=>{
    const found=await jobs(ids);
    return found.every(j=>j&&['done','failed','interrupted','cancelled'].includes(j.status))?found:undefined;
  },'原任务状态结束');
  const initialChoice={action:'generate',outputs:[],shotIds:[],controls:{ratio:'1:1',count:1}};
  async function describe(draft,choice=initialChoice,tab){
    const view=await read(draft,tab);
    const selection=await okay('describeExecution',{target:binding(view),choice},tab);
    return {view,choice,selection};
  }
  async function preview(described,operationId=randomUUID(),tab){
    const {view,choice,selection}=described;
    const intent={draftId:view.draftId,expectedRevision:view.draftRevision,scope:view.scope,
      operationId,action:choice.action,selection};
    const pre=await okay('previewExecution',{...intent,controls:choice.controls},tab);
    return {...described,pre,intent};
  }
  const submit=(ticket,additional={},tab)=>rpc(ticket.intent.action==='generate'?'job.create':'job.prepare',{
    ...ticket.intent,executionBinding:ticket.pre.basis?.key,
    ...(ticket.intent.action==='generate'?{}:{generateAfter:ticket.intent.action==='pipeline'}),...additional,
  },tab);
  const history=(jobId,attemptId,fields=allHistory)=>okay('readEvidence',{
    request:{jobId,...(attemptId?{attemptId}:{}),fields},
  });
  const original=(op,draft,tab)=>okay('checkExecution',{operationId:op,target:target(draft)},tab);
  const checkpoint=()=>records(['jobs','meta','creations','assets'].map(table=>({table})));
  return {...fixtures,card,setInputs,fixtureBridge,observed,updateSwitch,setAsset,jobs,terminal,wait,
    describe,preview,submit,history,original,checkpoint,initialChoice};
}

export async function verify(runtime) {
  const {assert,report,page,worker,okay,rpc,read,binding,records,openWorkbench}=runtime;
  const s=await prepareS5(runtime);
  const {source,other,create,byIntent,change,setInputs,fixtureBridge,observed,updateSwitch,setAsset,jobs,terminal,wait,
    describe,preview,submit,history,original,checkpoint,initialChoice}=s;
  const pending=[];
  const run=async (name,fn)=>{
    try { report.cases[name]={passed:true,...await fn()}; }
    catch (error) {
      pending.push(name);
      report.cases[name]={passed:false,error:error.message,
        at:error.stack?.split('\n').filter(row=>/at .*s5-/.test(row)).slice(0,5)};
    }
  };
  const assertDone=(row,message)=>assert.equal(row.status,'done',message??JSON.stringify({status:row.status,error:row.error,kind:row.kind}));
  const permit=ticket=>{
    assert.equal(ticket.pre.dispatchable,true,JSON.stringify(ticket.pre));
    assert.equal(ticket.pre.basis.stages.every(stage=>stage.fee.kind==='free'),true);
    assert.equal(ticket.pre.basis.authorityDomain,'p06-s5-offline-capture');
  };

  if(!fixtureBridge){
    const draft=await create('S5 正式包确无隔离执行通道');
    await byIntent(draft,{action:'insert',text:initial});
    const before=await checkpoint();
    const ticket=await preview(await describe(draft));
    assert.equal(ticket.pre.dispatchable,false);
    assert.equal(ticket.pre.basis,undefined);
    const legacy=await rpc('job.create',{request:{kind:'generate',sourceId:source,prompt:initial}});
    assert.deepEqual(legacy,{ok:false,error:'EXECUTION_BINDING_REQUIRED'});
    assert.deepEqual(await checkpoint(),before);
    report.cases['ED-16-production-has-no-implicit-authorized-route']={passed:true,noTicket:true,
      legacyBypassRejected:true,noNewJob:true,reason:ticket.pre.reason};
    return;
  }

  await run('ED-08-13-17-excluded-text-frozen-request-and-original-receipt',async()=>{
    const draft=await create('S5 冻结与原号');
    await byIntent(draft,{action:'insert',text:initial});
    const two=(await byIntent(draft,{action:'insert',text:absent})).current;
    const excluded=two.editor.paragraphs.find(row=>row.currentText===absent);
    await byIntent(draft,{action:'participate',paragraphId:excluded.paragraphId,
      expectedRevision:excluded.paragraphRevision,value:false});
    const before=await checkpoint();
    const countBefore=(await observed()).captures.length;
    const ticket=await preview(await describe(draft));
    permit(ticket);
    const older=ticket.pre.basis;
    assert.equal(older.selection.request.prompt,initial);
    assert.equal(older.selection.masks.useExtraPrompt,true);
    assert.equal(older.selection.masks.identity,true);
    assert.equal(older.selection.orderedAssets.length,2);
    const current=await okay('readCurrentEvidence',{target:binding(ticket.view)});
    assert.equal(current.projection,'currentOnly');
    assert.equal(current.frozen,null);
    assert.deepEqual(current.sent,{state:'unknown'});
    assert.match(current.composed,new RegExp(initial));
    assert.ok(!current.composed.includes(absent));
    assert.deepEqual(await checkpoint(),before);

    await updateSwitch('holdUpload',true);
    const last=await submit(ticket);
    assert.equal(last.ok,true,last.error);
    const receipt=last.data;
    assert.equal(receipt.operationId,ticket.intent.operationId);
    assert.equal(receipt.frozenDraftRevision,ticket.view.draftRevision);
    try {
      await wait(async()=> (await observed()).uploaded.length>0,'隔离通道取得冻结图片字节');
      assert.equal((await observed()).captures.length,countBefore);
      const now=await read(draft);
      const originalParagraph=now.editor.paragraphs.find(row=>row.currentText===initial);
      const newView=(await byIntent(draft,{action:'edit',paragraphId:originalParagraph.paragraphId,
        expectedRevision:originalParagraph.paragraphRevision,text:updated})).current;
      const newer=await okay('readCurrentEvidence',{target:binding(newView)});
      assert.ok(newer.original.includes(updated));
      assert.ok(newer.original.includes(absent), 'Excluded text stays in the original draft');
      assert.ok(!newer.composed.includes(absent), 'Excluded text stays out of composition');
      assert.ok(newer.composed.includes(updated));
      assert.deepEqual(await original(ticket.intent.operationId,draft),{state:'recorded',receipt});
      const replay=await submit(ticket);
      assert.deepEqual(replay,{ok:true,data:receipt});
      assert.equal((await jobs(receipt.jobIds)).length,1);
    } finally { await worker.evaluate(()=>globalThis.p06S5Test.releaseUpload()); }
    const [finished]=await terminal(receipt.jobIds);
    assertDone(finished);
    const captured=(await observed()).captures.at(-1);
    assert.equal(captured.id,finished.nativeId);
    assert.equal(captured.kind,'generate');
    assert.equal(captured.ratio,'1:1');
    assert.match(captured.prompt,new RegExp(initial));
    assert.match(captured.prompt,new RegExp(extra));
    assert.match(captured.prompt,/保留人物卡：五官/);
    assert.match(captured.prompt,/保留参考图：服装、构图/);
    for(const marker of [absent,updated])assert.ok(!captured.prompt.includes(marker));
    assert.equal(captured.images.length,2);
    const settled=await history(finished.id,finished.nativeId);
    assert.equal(settled.projection,'historyOnly');
    assert.equal(settled.fields.frozenText.value,captured.prompt);
    assert.equal(settled.fields.sentText.value,captured.prompt);
    assert.equal(settled.fields.frozenOrigin.value.draftRevision,ticket.view.draftRevision);
    assert.equal(settled.fields.sentImages.state,'known');
    assert.equal(settled.fields.sentImages.value.length,captured.images.length);
    const evidence=settled.fields.sentImages.value;
    assert.deepEqual(evidence.map(i=>i.assetId).sort(),[source,other].sort());
    const wrong=await history(finished.id,randomUUID(),['sentText','sentImages','attemptIdentity']);
    assert.deepEqual(wrong.fields,{sentText:{state:'unrecorded'},sentImages:{state:'unrecorded'},attemptIdentity:{state:'unrecorded'}});
    await setAsset('hiddenSentIds',other,true);
    const partial=await history(finished.id,finished.nativeId,['frozenImages','sentImages']);
    assert.equal(partial.fields.frozenImages.state,'known');
    assert.equal(partial.fields.sentImages.state,'partial');
    assert.deepEqual(partial.fields.sentImages.value.map(row=>row.assetId),[source]);
    assert.ok(!JSON.stringify(partial.fields.sentImages).includes(other));
    await updateSwitch('hideMetadata',true);
    try {
      const hidden=await history(finished.id,finished.nativeId,['sentImages']);
      assert.deepEqual(hidden.fields,{sentImages:{state:'denied'}});
    } finally { await setAsset('hiddenSentIds',other,false);await updateSwitch('hideMetadata',false); }
    assert.equal((await observed()).captures.length,countBefore+1);
    return {oneHandoff:true,excludedTextOmitted:true,originalReceiptRecovered:true,retainedOldFrozenRevision:true,
      configuredMasksObserved:true,independentHistoryRights:true,wrongAttemptUnknown:true};
  });

  await run('ED-13-16-preflight-change-and-dispatch-guards',async()=>{
    const draft=await create('S5 票据版本与更改');
    await byIntent(draft,{action:'insert',text:'S5 预检保持稿'});
    const initialJobCount=(await jobs()).length;
    const sentBefore=(await observed()).captures.length;
    const old=await preview(await describe(draft));
    permit(old);
    const altered=structuredClone(old.intent.selection);
    altered.request.ratio='4:3';
    assert.deepEqual(await submit(old,{selection:altered}),{ok:false,error:'STALE_PREFLIGHT'});
    const newer=await preview(await describe(draft,{...initialChoice,controls:{ratio:'4:3',count:1}}),old.intent.operationId);
    permit(newer);
    assert.notEqual(newer.pre.basis.requestDigest,old.pre.basis.requestDigest);
    assert.notEqual(newer.pre.basis.effectiveRequestDigest,old.pre.basis.effectiveRequestDigest);
    assert.deepEqual(await submit(old),{ok:false,error:'STALE_PREFLIGHT'});
    const crossWindow=await openWorkbench();
    try{
      await read(draft,crossWindow);
      assert.deepEqual(await submit(newer,{},crossWindow),{ok:false,error:'STALE_PREFLIGHT'});
    }finally{await crossWindow.close();}
    await setAsset('deniedAssetIds',source,true);
    try {
      const rejected=await submit(newer);
      assert.equal(rejected.ok,false);
      assert.match(rejected.error,/DENIED|STALE_PREFLIGHT/);
      const blocked=await preview(await describe(draft));
      assert.equal(blocked.pre.dispatchable,false);
    } finally { await setAsset('deniedAssetIds',source,false); }
    assert.equal((await jobs()).length,initialJobCount);
    assert.equal((await observed()).captures.length,sentBefore);
    return {oldTicketRejected:true,ratioDiffersInBothDigests:true,wrongWindowDenied:true,withdrawnAssetDenied:true,zeroNewJobs:true};
  });

  assert.deepEqual(pending,[]);
}
