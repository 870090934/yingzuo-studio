import {createHash,randomUUID} from 'node:crypto';

// Loaded by the common isolated-extension harness. Observe real RPCs without answering them.
export async function verify({assert,report,page,okay,command,read,records,binding}) {
  const discussion = process.env.P06_TEST_DISCUSSION === '1';
  page.setDefaultTimeout(7500);
  const button=name=>page.getByRole('button',{name,exact:true}).first();
  const snapshot=async()=>createHash('sha256').update(JSON.stringify(
    await records(['meta','jobs','assets'].map(table=>({table}))))).digest('hex');
  const text=discussion?'主体与背景保留清楚的层次。':'只改变背景窗帘的褶皱密度，保留主体光向。';
  const draft=await command('create',{operationId:randomUUID(),name:'岗位合成稿',scope:{kind:'single'}});
  for(const [index,entry] of ['与导演讨论创作草稿','查看创作草稿建议'].entries()) {
    const result=report.cases[entry]={};
    await page.reload();
    await page.evaluate(()=>{
      const original=chrome.runtime.sendMessage.bind(chrome.runtime);
      window.professionalTrace=[];
      chrome.runtime.sendMessage=async function(...args){
        const response=await original(...args);
        const m=args[0];
        if(['draft.advisory','agent.p06','agent.read','agent.discuss','draft.save'].includes(m.op)||(m.op==='draft.target'&&m.request?.op==='check')) {
          window.professionalTrace.push({op:m.op,request:m.request,operationId:m.operationId,sessionId:m.sessionId,data:response.data});
        }
        if(window.dropNextDraftReply&&m.op==='draft.save'&&response.ok){
          window.dropNextDraftReply=false;
          throw new Error('合成传输故障：已提交，回执待核');
        }
        return response;
      };
    });
    await button('展开创作助手').click();
    await button(entry).click();
    await page.getByLabel('打开草稿').selectOption(draft.draftId);
    const panel=page.getByRole('region',{name:'导演草稿协作'});
    const b=name=>panel.getByRole('button',{name,exact:true});
    const trace=()=>page.evaluate(()=>window.professionalTrace);
    const original=binding(await read(draft));
    const tool=async(sessionId,op,params,t=original)=>{
      if(!discussion)return okay('agent.p06',{sessionId,request:{...t,op,...params}});
      const response=await okay('agent.read',{sessionId,request:{...t,tool:op,...params}});
      assert.equal(response.ok,true);
      return response.data;
    };
    await b('授权当前稿与范围').click();
    await b('撤回本稿授权').waitFor();
    let grant=(await trace()).filter(x=>x.request?.op==='grant').at(-1);
    assert.deepEqual(grant.data.tools.map(t=>t.op),['p06.readDraft']);
    const changes=[{kind:'freeText',source:{kind:'manual'},text}];
    assert.equal((await tool(grant.sessionId,'p06.propose',{changes})).status,'unavailable');
    await b('撤回本稿授权').click();
    await b('授权当前稿与范围').waitFor();
    assert.equal((await tool(grant.sessionId,'p06.readDraft',{view:'outline'})).status,'unavailable');
    result.readOnlyAndRevocation=true;
    await panel.getByLabel('允许读取所选段正文').check();
    await panel.getByLabel('允许建议和差异预览').check();
    await b('授权当前稿与范围').click();await b('读取已授权段落').click();
    grant=(await trace()).filter(x=>x.request?.op==='grant').at(-1);
    assert.equal(grant.data.tools.length,4);
    const before=await snapshot();
    if(discussion){
      const question='请根据本稿给一条构图建议';
      assert.equal(await panel.getByLabel('本地建议正文').inputValue(),'');
      await panel.getByLabel('本稿咨询问题').fill(question);
      await b('请导演分析本稿').click();
      await b('选择此项并核对采用').waitFor();
      const suggestion=(await trace()).find(x=>x.op==='agent.discuss').data.data.draftAdvice;
      assert.deepEqual(suggestion.changes,changes);
      assert.equal(await panel.getByLabel('本地建议正文').inputValue(),'');
      result.fromDirectorDiscussion=true;
    }else{
      await panel.getByLabel('本地建议正文').fill(text);
      await b('预览本稿建议差异').click();
    }
    await b('选择此项并核对采用').click();await button('取消修改').click();
    assert.equal(await snapshot(),before);
    const callsAtPreview=await trace();
    const preview=discussion?callsAtPreview.find(x=>x.request?.tool==='p06.preview').data.data:
      callsAtPreview.find(x=>x.request?.op==='p06.preview').data;
    const diff=preview.deltas[0];
    assert.equal(diff.previousValue,'');assert.equal(diff.nextValue,text);assert.equal(diff.selectable,true);
    result.diff={old:diff.previousValue,next:diff.nextValue,selectable:diff.selectable};result.cancelZeroWrites=true;
    if(index===0)continue;
    await b('选择此项并核对采用').click();
    await page.evaluate(()=>{window.dropNextDraftReply=true;});
    await button('确认修改').click();await button('核对原操作').click();
    await page.getByText(/已核对原操作/).first().waitFor();
    const changed=await read(draft);assert.equal(changed.text,text);
    const id=changed.lastChange.operationId;
    const calls=await trace();
    assert.equal(calls.filter(x=>x.op==='draft.save').length,1);
    assert.ok(calls.some(x=>x.op==='draft.target'&&x.request.operationId===id&&x.data?.state==='recorded'));
    result.lostAcknowledgmentRecoveredByOriginalId=true;
    const lookup=(opId,t)=>tool(grant.sessionId,'p06.checkOperation',{operationId:opId},t);
    const hashAfterConfirm=await snapshot();
    assert.equal((await lookup(id,original)).outcome,'applied');
    assert.equal((await lookup(id,original)).outcome,'applied');
    assert.equal(await snapshot(),hashAfterConfirm);
    await b('核对撤销本次导演采用').click();await button('确认修改').click();
    await page.waitForFunction(()=>document.querySelectorAll('textarea')&&Array.from(document.querySelectorAll('textarea')).some(e=>e.parentElement?.textContent.startsWith('草稿正文')&&e.value===''));
    const undone=await read(draft);assert.equal(undone.text,'');
    const undo=(await trace()).filter(x=>x.op==='draft.save'&&x.data?.kind==='undo').at(-1);
    assert.ok(undo?.operationId);
    assert.equal((await lookup(undo.operationId,binding(undone))).outcome,'undone');
    assert.equal((await lookup(randomUUID(),binding(undone))).status,'unavailable');
    result.confirmRevision=changed.draftRevision;result.undoRevision=undone.draftRevision;
    result.originalOperationId=id;result.undoOperationId=undo.operationId;result.repeatedCheckZeroWrites=true;
    await b('撤回本稿授权').click();await b('授权当前稿与范围').click();
    await b('撤回本稿授权').waitFor();
    const fresh=(await trace()).filter(x=>x.request?.op==='grant').at(-1);
    assert.equal(fresh.sessionId,grant.sessionId);
    const beforeRead=await snapshot();
    for(const operationId of [id,undo.operationId]){
      const reply=await tool(fresh.sessionId,'p06.checkOperation',{operationId},binding(undone));
      assert.deepEqual(reply,{op:'p06.checkOperation',status:'unavailable',reason:'UNKNOWN'});
    }
    assert.equal(await snapshot(),beforeRead);
    result.regrantNoPriorReceipts=true;
  }
  assert.deepEqual(Object.values(report.cases)[0].diff,Object.values(report.cases)[1].diff);
  assert.equal((await records([{table:'jobs'}]))[0].length,0);
}
