import {randomUUID} from 'node:crypto';

export async function verify(runtime){
 const {assert,page,openWorkbench,rpc,okay,command,read,binding,report,records}=runtime;
 const {makeFixtures}=await import(process.env.S4_FIXTURES_URL);
 const f=await makeFixtures(runtime);
 const snapshot=()=>records(['meta','assets','jobs','creations'].map(table=>({table})));
 const trusted=(sessionId,request,tab)=>rpc('draft.advisory',{sessionId,request},tab);
 const call=(sessionId,request,tab)=>rpc('agent.p06',{sessionId,request},tab);
 const inspect=async(sessionId,v,view,extra={},tab)=>call(sessionId,{op:'p06.readDraft',...binding(v),view,...extra},tab);
 const run=async(name,fn)=>{
  try{report.cases[name]={passed:true,...await fn()};}
  catch(e){report.cases[name]={passed:false,error:e.message,stack:e.stack.split('\n').slice(1,5)};}
 };
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.s4AuditCalls=[];
  chrome.runtime.sendMessage=async (...args)=>{
   const result=await send(...args),m=args[0];
   if(m?.portraitStudio===1&&(/^(agent\.|draft\.)/.test(m.op)))globalThis.s4AuditCalls.push({m,result});
   if(globalThis.s4DropNextConfirm&&m?.op==='draft.save'&&m.previewId&&result.ok){
    globalThis.s4DropNextConfirm=false;
    throw Error('离线探针丢弃已提交的回应');
   }
   return result;
  };
 });
 const trace=()=>page.evaluate(()=>globalThis.s4AuditCalls);
 const last=async(test)=>(await trace()).findLast(test);
 const button=(label,tab=page)=>tab.getByRole('button',{name:label,exact:true}).first();
 const closeDialog=async()=>{await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'创作草稿',exact:true}).waitFor({state:'hidden'});};
 await run('S4-dual-entry-cancel-confirm-undo-original-id',async()=>{
  const draft=await f.create('独审 S4 双入口空稿');
  const marker='主体与背景保留清楚的层次。';
  const region=page.getByRole('region',{name:'草稿与作用域'});
  const panel=region.getByRole('region',{name:'导演草稿协作'});
  await button('展开创作助手').click();
  await button('与导演讨论创作草稿').waitFor();
  const opened=await last(x=>x.m.op==='agent.open'&&x.result.ok);
  assert.ok(opened);
  const sessionId=opened.result.data.sessionId;
  const prepareIn=async entry=>{
   await button(entry).click();
   await f.draftRegion(draft,page);
   const view=await read(draft);
   await panel.getByLabel('允许读取所选段正文').check();
   await panel.getByLabel('允许建议和差异预览').check();
   await panel.getByRole('button',{name:'授权当前稿与范围',exact:true}).click();
   await panel.getByRole('button',{name:'读取已授权段落',exact:true}).click();
   await panel.getByLabel('本稿咨询问题').fill('请给本稿一条主体背景构图建议');
   await panel.getByRole('button',{name:'请导演分析本稿',exact:true}).click();
   await panel.getByRole('button',{name:'选择此项并核对采用',exact:true}).waitFor();
   const reply=await last(x=>x.m.op==='agent.read'&&x.m.request.tool==='p06.preview');
   assert.equal(reply.m.sessionId,sessionId);
   const discussion=await last(x=>x.m.op==='agent.discuss'&&x.m.sessionId===sessionId);
   assert.equal(discussion.result.data.data.draftAdvice.changes[0].text,marker);
   assert.ok(discussion.result.data.data.draftAdvice.summary.includes(marker));
   assert.ok(!discussion.m.userText.includes(marker));
   const result=reply.result.data.data;
   assert.equal(result.status,'preview');
   assert.ok(!Object.hasOwn(result,'previewId'));
   assert.equal(result.deltas[0].nextValue,marker);
   return {view,delta:result.deltas};
  };
  const baseline=await snapshot();
  const talk=await prepareIn('与导演讨论创作草稿');
  assert.deepEqual(await snapshot(),baseline);
  await panel.getByRole('button',{name:'选择此项并核对采用',exact:true}).click();
  await button('取消修改').waitFor();
  const first=await last(x=>x.m.op==='draft.advisory'&&x.m.request.op==='prepare');
  assert.equal(first.result.ok,true,first.result.error);
  await button('取消修改').click();
  const cancelled=await last(x=>x.m.op==='draft.target'&&x.m.request.op==='cancelPreview');
  for(let i=0;!cancelled&&i<10;i++)await new Promise(r=>setTimeout(r,100));
  const cancelledReply=await last(x=>x.m.op==='draft.target'&&x.m.request.op==='cancelPreview');
  assert.ok(cancelledReply?.result.ok);
  const skipped=await f.submit(talk.view,first.result.data,page,randomUUID());
  assert.equal(skipped.ok,false);
  assert.match(skipped.error,/STALE_PREVIEW/);
  assert.deepEqual(await snapshot(),baseline);
  await closeDialog();

  const suggestion=await prepareIn('查看创作草稿建议');
  assert.deepEqual(suggestion.delta,talk.delta);
  assert.deepEqual(await snapshot(),baseline);
  await panel.getByRole('button',{name:'选择此项并核对采用',exact:true}).click();
  await page.evaluate(()=>{globalThis.s4DropNextConfirm=true});
  await button('确认修改').click();
  await button('核对原操作').waitFor();
  const adoption=await last(x=>x.m.op==='draft.save'&&x.result.ok);
  const savedWithReplyLost=await f.modelRecord(draft);
  assert.equal(savedWithReplyLost.revision,adoption.result.data.draftRevision);
  await button('核对原操作').click();
  await panel.getByRole('button',{name:'核对撤销本次导演采用',exact:true}).waitFor();
  assert.equal((await trace()).filter(x=>x.m.op==='draft.save'&&x.m.operationId===adoption.m.operationId).length,1);
  assert.equal(adoption.result.data.kind,'confirm');
  const operationId=adoption.m.operationId;
  const adopted=await read(draft);
  assert.equal(adopted.text,marker);
  assert.equal(adopted.editor.paragraphs.filter(p=>p.currentText===marker).length,1);
  const stored=(await records([{table:'meta',key:'p06:s1:op:'+operationId}]))[0];
  assert.equal(stored.value.adviceSessionId,sessionId);
  const recovered=await call(sessionId,{op:'p06.checkOperation',...binding(suggestion.view),operationId});
  assert.equal(recovered.data?.status,'recorded');
  assert.equal(recovered.data.currentRevision,adopted.draftRevision);
  assert.equal(recovered.data.outcome,'applied');
  const dup=await rpc('draft.save',{target:adoption.m.target,previewId:adoption.m.previewId,
   previewDigest:adoption.m.previewDigest,operationId});assert.deepEqual(dup,adoption.result);

  await panel.getByRole('button',{name:'核对撤销本次导演采用',exact:true}).click();
  await button('确认修改').click();
  let undone;
  for(let i=0;i<50;i++){
   undone=await read(draft);if(undone.text==='')break;
   await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(undone.text,'');
  const undo=await last(x=>x.m.op==='draft.save'&&x.result.ok&&x.result.data.kind==='undo');
  assert.equal(undo.result.data.originalOperationId,operationId);
  const recovery=await call(sessionId,{op:'p06.checkOperation',...binding(undone),operationId:undo.m.operationId});
  assert.equal(recovery.data?.outcome,'undone');
  assert.equal((await okay('state')).jobs.length,0);
  const restoredReceipt={op:'p06.checkOperation',...binding(undone),operationId:operationId};
  assert.equal((await trusted(sessionId,{op:'revoke'})).ok,true);
  const revoked=await call(sessionId,restoredReceipt);
  assert.equal(revoked.data.status,'unavailable');
  assert.equal((await trusted(sessionId,{op:'grant',target:binding(undone),paragraphIds:[],readText:true,suggest:true})).ok,true);
  const afterRegrant=await call(sessionId,restoredReceipt);
  const afterRegrantUndo=await trusted(sessionId,{op:'prepare',target:binding(undone),undoOperationId:operationId});
  const grantRecovery={revoked:revoked.data,afterRegrant:afterRegrant.data,undoUnderDifferentGrant:afterRegrantUndo.ok?'UNEXPECTED_PREPARE':afterRegrantUndo.error};
  const uiTrace=(await trace()).map(c=>c.m.op);
  const invokedActualDirector=uiTrace.some(op=>op==='agent.reason'||op==='agent.discuss'||op==='agent.consult'||op==='director.draft');
  await closeDialog();
  return {lossRecoveredByNormalOriginalOperationButton:true,oneSendBeforeRetryCheck:true,grantRecovery,sameSession:true,cancellationBlocked:skipped.error,identicalDiff:true,oldRevisionRecovered:true,idempotentReplay:true,
   adoptedOnce:true,exactUndo:true,actualDirectorInvocation:invokedActualDirector,traceOps:[...new Set(uiTrace)],registeredOriginalReadTools:opened.result.data.role?.readTools??[]};
 });
 await run('S4-selective-authorization-and-revision',async()=>{
  const a=await f.create('独审同名稿');
  const b=await f.create('独审同名稿');
  const a1=(await f.byIntent(a,{action:'insert',text:'明确授权旧正文 READ01'})).current;
  const a2=(await f.byIntent(a,{action:'insert',text:'本稿未授权的合成段 READ02'})).current;
  const b1=(await f.byIntent(b,{action:'insert',text:'另稿同图同名 READ03'})).current;
  const right=await openWorkbench();
  try{
   const av=await read(a),ar=av.editor.paragraphs[0],hidden=av.editor.paragraphs[1],wrong=b1.editor.paragraphs[0];
   assert.equal(a1.editor.paragraphs[0].paragraphId,ar.paragraphId);
   const aSession=(await okay('agent.open')).sessionId;
   const bSession=(await okay('agent.open',{},right)).sessionId;
   const before=await snapshot();
   const grant=await trusted(aSession,{op:'grant',target:binding(av),paragraphIds:[ar.paragraphId],readText:true,suggest:false});
   assert.equal(grant.ok,true,grant.error);
   assert.deepEqual(grant.data.tools.map(t=>t.op),['p06.readDraft']);
   const allowed=await inspect(aSession,av,'paragraph',{paragraphId:ar.paragraphId});
   assert.equal(allowed.data.projection.paragraph.text,ar.currentText);
   const outline=await inspect(aSession,av,'outline');
   assert.deepEqual(outline.data.projection.paragraphs.map(p=>p.paragraphId),[ar.paragraphId]);
   assert.ok(!JSON.stringify(outline).includes(ar.currentText));
   for(const denied of [
    await inspect(aSession,av,'paragraph',{paragraphId:hidden.paragraphId}),
    await inspect(aSession,b1,'paragraph',{paragraphId:wrong.paragraphId}),
    await inspect(bSession,av,'paragraph',{paragraphId:ar.paragraphId}),
    await inspect(aSession,av,'paragraph',{paragraphId:ar.paragraphId},right),
   ])assert.deepEqual(denied.data,{op:'p06.readDraft',status:'unavailable',reason:'UNAVAILABLE'});
   assert.deepEqual(await snapshot(),before);
   const current=(await f.byIntent(a,{action:'edit',paragraphId:ar.paragraphId,expectedRevision:ar.paragraphRevision,
    text:'授权后另一窗口替换为未确认正文 READ04'},right)).current;
   const old=await inspect(aSession,av,'paragraph',{paragraphId:ar.paragraphId});
   assert.equal(old.data.status,'unavailable');
   const newRead=await inspect(aSession,current,'paragraph',{paragraphId:ar.paragraphId});
   assert.equal((await trusted(aSession,{op:'revoke'})).ok,true);
   assert.equal((await inspect(aSession,current,'paragraph',{paragraphId:ar.paragraphId})).data.status,'unavailable');
   return {onlySelectedVisible:true,otherSessionAndSameNameRejected:true,oldRequest:old.data.reason,
    afterForeignEditWithoutNewGrant:{status:newRead.data?.status,returnedNewMarker:newRead.data?.projection?.paragraph?.text?.includes('READ04')??false},
    noImagesReturned:true};
  }finally{await right.close();}
 });
 await run('S4-original-role-registration-and-local-dialogue',async()=>{
  const host=await f.create('独审导演实际角色链');
  const v=(await f.byIntent(host,{action:'insert',text:'原角色授权样本文字 GENUINE_ROLE_72'})).current;
  const both=(await f.byIntent(host,{action:'insert',text:'本稿未授权的合成段 ROLE_PRIVATE_80'})).current;
  const original=await okay('agent.open');
  const sessionId=original.sessionId;
  const paragraph=both.editor.paragraphs[0];
  const discover=()=>rpc('agent.read',{sessionId,request:{tool:'list_capabilities'}});
  const ask=()=>rpc('agent.discuss',{sessionId,userText:'请根据当前已授权的草稿段落，复述用户在该段写的内容。'});
  assert.ok(!JSON.stringify(await discover()).includes('p06.readDraft'));
  assert.ok(!JSON.stringify(await ask()).includes('GENUINE_ROLE_72'));
  const grant=await trusted(sessionId,{op:'grant',target:binding(both),paragraphIds:[paragraph.paragraphId],readText:true,suggest:true});
  assert.equal(grant.ok,true,grant.error);
  assert.equal(grant.data.tools.length,4);
  const direct=await inspect(sessionId,both,'paragraph',{paragraphId:paragraph.paragraphId});
  assert.equal(direct.data.projection.paragraph.text,paragraph.currentText);
  const summary=await rpc('agent.read',{sessionId,request:{tool:'list_capabilities'}});
  const registered=JSON.stringify(summary.data).includes('p06.readDraft');
  const viaOriginalRole=await rpc('agent.read',{sessionId,request:{tool:'p06.readDraft',...binding(both),view:'paragraph',paragraphId:paragraph.paragraphId}});
  const discussion=await rpc('agent.discuss',{sessionId,userText:'请根据当前已授权的草稿段落，复述用户在该段写的内容。'});
  assert.equal(registered,true);
  assert.equal(viaOriginalRole.data.data.projection.paragraph.text,paragraph.currentText);
  assert.ok(JSON.stringify(discussion.data).includes('GENUINE_ROLE_72'));
  assert.ok(!JSON.stringify(discussion.data).includes('ROLE_PRIVATE_80'));
  assert.equal((await trusted(sessionId,{op:'revoke'})).ok,true);
  assert.ok(!JSON.stringify(await discover()).includes('p06.readDraft'));
  assert.ok(!JSON.stringify(await ask()).includes('GENUINE_ROLE_72'));
  assert.equal((await okay('state')).jobs.length,0);
  return {beforeGrantNoDisclosure:true,afterRevokeNoDisclosure:true,hiddenSiblingNoDisclosure:true,grantReturnsCurrentP06Tools:true,dedicatedHostCanRead:true,originalRoleReceivesP06RegisteredTools:registered,
   originalRoleToolResult:viaOriginalRole.data??{ok:viaOriginalRole.ok,error:viaOriginalRole.error},
   originalRoleDialogueAcknowledged:discussion.data?.ok??false,
   originalDialogueUsedAuthorizedMarker:JSON.stringify(discussion.data).includes('GENUINE_ROLE_72'),
   originalDialogueShape:discussion.data?Object.keys(discussion.data):[]};
 });
 await run('S4-original-receipt-after-independent-draft-change',async()=>{
  const wrongDraft=await f.create('独审原号不可转用');
  const draft=await f.create('独审原号复核后继编辑');
  const first=await read(draft);
  const sessionId=(await okay('agent.open')).sessionId;
  const opened=await trusted(sessionId,{op:'grant',target:binding(first),paragraphIds:[],readText:true,suggest:true});
  assert.equal(opened.ok,true,opened.error);
  const changes=[{kind:'freeText',source:{kind:'manual'},text:'合成已确认须持久留证 OPR01'}];
  const proposal=await call(sessionId,{op:'p06.propose',...binding(first),changes});
  assert.equal(proposal.data.status,'advisory');
  const prepared=await trusted(sessionId,{op:'prepare',target:binding(first),changeId:'change-1',changes});
  assert.equal(prepared.ok,true,prepared.error);
  const operationId=randomUUID();
  const committed=await f.submit(first,prepared.data,page,operationId);
  assert.equal(committed.ok,true,committed.error);
  const roleCheck=async(tab,target,id)=>rpc('agent.read',{sessionId,request:{tool:'p06.checkOperation',...target,operationId:id}},tab);
  const readByOriginalBinding=async()=>({data:(await roleCheck(page,binding(first),operationId)).data.data});
  assert.equal((await readByOriginalBinding()).data.status,'recorded');
  const right=await openWorkbench();
  try{
   const other=await f.byIntent(draft,{action:'insert',text:'合成同稿另一窗口手稿 OPR02'},right);
   assert.ok(other.current.text.includes('OPR02'));
   const beforeChecks=await snapshot();
   const byAgent=await readByOriginalBinding();
   assert.deepEqual(Object.keys(byAgent.data).sort(),['op','status','draftId','draftRevision','scope','operationId','currentRevision','outcome'].sort());
   assert.equal(byAgent.data.status,'recorded');
   assert.equal(byAgent.data.currentRevision,other.current.draftRevision);
   assert.equal(byAgent.data.draftRevision,first.draftRevision);
   assert.equal(byAgent.data.operationId,operationId);
   const discover=await rpc('agent.read',{sessionId,request:{tool:'list_capabilities'}});
   assert.deepEqual(discover.data.data.filter(x=>x.owner==='P06').map(x=>x.capabilityId),['p06.checkOperation']);
   const newerText=await rpc('agent.read',{sessionId,request:{tool:'p06.readDraft',...binding(other.current),view:'paragraph',paragraphId:other.current.editor.paragraphs.at(-1).paragraphId}});
   assert.equal(newerText.data.data.reason,'STALE_DRAFT');assert.ok(!JSON.stringify(newerText).includes('OPR02'));
   assert.equal((await roleCheck(page,binding(first),randomUUID())).data.data.reason,'UNKNOWN');
   const mismatched=wrongDraft;
   const mismatchRead=await read(mismatched,right);
   assert.equal((await roleCheck(page,binding(mismatchRead),operationId)).data.data.reason,'UNAVAILABLE');
   const wrongWindow=await roleCheck(right,binding(first),operationId);
   assert.ok(!JSON.stringify(wrongWindow).includes('"recorded"'));
   const byHuman=await rpc('draft.target',{request:{op:'check',target:{draftId:other.current.draftId,scope:other.current.scope},operationId}});
   assert.equal(byHuman.data.state,'recorded');
   assert.deepEqual(await snapshot(),beforeChecks);
   assert.equal((await trusted(sessionId,{op:'revoke'})).ok,true);
   assert.equal((await readByOriginalBinding()).data.reason,'UNAVAILABLE');
   assert.equal((await trusted(sessionId,{op:'grant',target:binding(other.current),paragraphIds:[],readText:true,suggest:true})).ok,true);
   assert.equal((await readByOriginalBinding()).data.reason,'UNKNOWN');
   assert.equal((await okay('state')).jobs.length,0);
   return {originalReceiptBeforeForeignEdit:'recorded',otherWindowRevision:other.current.draftRevision,
    originalReceiptAfterForeignEditByAgent:byAgent.data,originalReceiptAfterForeignEditByHuman:byHuman.data.state,
    affectedOperationMatches:byHuman.data.receipt.operationId===operationId,receiptOnlyAfterRevision:true,unknownAndWrongTargetAndOtherWindowRejected:true,oldReceiptUnusableAfterRegrant:true,zeroWritesWhileChecking:true};
  }finally{await right.close();}
 });
 assert.deepEqual((await okay('state')).jobs,[]);
 assert.deepEqual(report.externalRequests,[]);
 assert.deepEqual(report.pageErrors,[]);
}
