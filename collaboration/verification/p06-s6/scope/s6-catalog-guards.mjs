import {prepareS5} from '../../p06-s5/scope/s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,worker,okay,records}=runtime;
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  const draft=await s.create('S6 本次采用的模板和人物');
  await s.byIntent(draft,{action:'insert',text:'S6 执行护栏只比较真实登记的对象'});
  const initial=(await okay('state')).templates.find(row=>row.kind==='reverse'&&!row.deletedAt);
  assert.ok(initial);
  const selected=await okay('template.save',{template:{
    ...initial,id:undefined,name:'S6 当前反推模板',isDefault:false,
  }});
  await okay('prefs.save',{prefs:{quick:{reverseTemplateId:selected.id}}});
  const choice={action:'prepare',outputs:['reverse'],shotIds:[],controls:{ratio:'1:1',count:1}};
  async function prepare() {
    const ticket=await s.preview(await s.describe(draft,choice));
    assert.equal(ticket.pre.dispatchable,true);
    assert.equal(ticket.intent.selection.request.reverseTemplateId,selected.id);
    return ticket;
  }
  async function transact(ticket,change) {
    await worker.evaluate(()=>{
      const original=crypto.subtle.digest.bind(crypto.subtle);
      let release;
      const wait=new Promise(resolve=>{release=resolve;});
      globalThis.s6CatalogGuard={reached:false,release,restore:()=>{crypto.subtle.digest=original;}};
      crypto.subtle.digest=async (algorithm,input)=>{
        if(!globalThis.s6CatalogGuard.reached&&new TextDecoder().decode(input).startsWith('effective-v1\0')){
          globalThis.s6CatalogGuard.reached=true;
          await wait;
        }
        return original(algorithm,input);
      };
    });
    const confirmation=s.submit(ticket);
    try {
      await s.wait(()=>worker.evaluate(()=>globalThis.s6CatalogGuard.reached),'确认已读取实际目录并开始比对摘要');
      await change();
    } finally {
      await worker.evaluate(()=>{
        globalThis.s6CatalogGuard.release();
        globalThis.s6CatalogGuard.restore();
      });
    }
    return confirmation;
  }

  const unrelatedTicket=await prepare();
  const first=await transact(unrelatedTicket,async()=>{
    const otherTemplate=await okay('template.save',{template:{
      ...initial,id:undefined,name:'S6 未选反推模板',isDefault:false,
    }});
    const otherCard=await okay('card.save',{
      card:{name:'S6 未选人物卡',sourceIds:[s.other],mainSourceId:s.other},
    });
    assert.notEqual(otherTemplate.id,selected.id);
    assert.notEqual(otherCard.id,s.card.id);
  });
  assert.equal(first.ok,true,first.error);
  const [completed]=await s.terminal(first.data.jobIds);
  assert.equal(completed.status,'done',completed.error);
  assert.deepEqual(await s.original(unrelatedTicket.intent.operationId,draft),{state:'recorded',receipt:first.data});

  const selectedTicket=await prepare();
  const watched=[{table:'jobs'},{table:'meta',key:'p06:execution:'+selectedTicket.intent.operationId}];
  const before=await records(watched);
  const stale=await transact(selectedTicket,async()=>{
    const changed=await okay('template.save',{template:{...selected,instruction:selected.instruction+'\nS6 合成模板修订'}});
    assert.equal(changed.id,selected.id);
    assert.equal(changed.version,selected.version+1);
  });
  const result=report.cases['ED-13-16-20-catalog-guards-use-selected-records-only']={
    passed:false,unrelatedTemplateAndCardDidNotInvalidate:true,selectedTemplateConfirmation:stale.ok?'accepted':stale.error,
    originalJobId:completed.id,
  };
  assert.equal(stale.ok,false);
  assert.match(stale.error,/STALE_PREFLIGHT|SOURCE_STALE/);
  assert.deepEqual(await records(watched),before);
  assert.deepEqual(await s.original(selectedTicket.intent.operationId,draft),{state:'unknown'});

  const identityTicket=await s.preview(await s.describe(draft));
  assert.equal(identityTicket.pre.dispatchable,true);
  assert.equal(identityTicket.intent.selection.request.characterId,s.card.id);
  assert.ok(identityTicket.intent.selection.orderedAssets.some(image=>image.assetId===s.other));
  const identityWatched=[{table:'jobs'},{table:'meta',key:'p06:execution:'+identityTicket.intent.operationId}];
  const beforeIdentity=await records(identityWatched);
  const staleIdentity=await transact(identityTicket,async()=>{
    const changed=await okay('card.save',{card:{
      ...s.card,sourceIds:[s.source],mainSourceId:s.source,
    }});
    assert.equal(changed.id,s.card.id);
    assert.deepEqual(changed.sourceIds,[s.source]);
  });
  result.selectedCardConfirmation=staleIdentity.ok?'accepted':staleIdentity.error;
  assert.equal(staleIdentity.ok,false);
  assert.match(staleIdentity.error,/STALE_PREFLIGHT|SOURCE_STALE/);
  assert.deepEqual(await records(identityWatched),beforeIdentity);
  assert.deepEqual(await s.original(identityTicket.intent.operationId,draft),{state:'unknown'});
  assert.equal((await s.observed()).captures.length,1);
  result.passed=true;
  result.actualDispatches=1;
}
