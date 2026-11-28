import {prepareS5} from './s6-current-helper.mjs';

export async function verify(runtime){
 const {assert,report,worker,openWorkbench,okay,records}=runtime;
 const s=await prepareS5(runtime);
 const a=await s.create('S6 真实采用库项的事务');
 await s.byIntent(a,{action:'insert',text:'独立执行合成卡和反推方案 S6-EXACT-CATALOG'});
 const b=await openWorkbench();
 try {
  const before=await okay('state');
  const seed=before.templates.find(t=>t.kind==='reverse'&&t.isDefault)??before.templates.find(t=>t.kind==='reverse');
  assert.ok(seed);
  const chosen=await okay('template.save',{template:{...seed,id:'',isDefault:false,name:'S6 精确使用的反推方案',instruction:'S6 受信加工原模板正文'}},b);
  await okay('prefs.save',{prefs:{quick:{...before.prefs.quick,reverseTemplateId:chosen.id}}},b);
  const choice={...s.initialChoice,action:'prepare',outputs:['reverse']};
  const pre=async(c=s.initialChoice)=>{
   const p=await s.preview(await s.describe(a,c));
   assert.equal(p.pre.dispatchable,true,p.pre.reason);return p;
  };
  async function whileConfirming(p,editCatalog){
   await worker.evaluate(()=>{
    const original=crypto.subtle.digest.bind(crypto.subtle);
    let release;const stop=new Promise(r=>{release=r;});
    globalThis.s6Catalog={hit:false,release,restore:()=>{crypto.subtle.digest=original;}};
    crypto.subtle.digest=async (algorithm,bytes)=>{
     const input=new TextDecoder().decode(bytes);
     if(input.startsWith('effective-v1\0')&&!globalThis.s6Catalog.hit){globalThis.s6Catalog.hit=true;await stop;}
     return original(algorithm,bytes);
    };
   });
   const pending=s.submit(p);
   let changed;
   try {
    await s.wait(()=>worker.evaluate(()=>globalThis.s6Catalog.hit),'确认已读取并锁定本次目录值');
    changed=await editCatalog();
   } finally {await worker.evaluate(()=>{globalThis.s6Catalog.release();globalThis.s6Catalog.restore();});}
   return {result:await pending,changed};
  }
  const first=await pre();
  const unchanged=await whileConfirming(first,async()=>{
   const c=await okay('card.save',{card:{name:'不会进入本次请求的人物',sourceIds:[s.source],mainSourceId:s.source}},b);
   const t=await okay('template.save',{template:{...seed,id:'',isDefault:false,name:'与本次无关的反推方案'}},b);
   assert.notEqual(c.id,s.card.id);assert.notEqual(t.id,chosen.id);
   return [c.id,t.id];
  });
  assert.equal(unchanged.result.ok,true,unchanged.result.error);
  assert.equal((await s.terminal(unchanged.result.data.jobIds))[0].status,'done');
  const [firstCapture]=(await s.observed()).captures;
  assert.equal(firstCapture.kind,'generate');
  assert.equal((await s.observed()).captures.length,1);

  const cardTicket=await pre();
  assert.equal(cardTicket.intent.selection.request.characterId,s.card.id);
  assert.equal(cardTicket.intent.selection.masks.identity,true);
  const guardedCard=await whileConfirming(cardTicket,async()=>okay('card.save',{
    card:{...s.card,description:'仅改已使用卡的受信描述 S6-CHOOSE-CHANGE'}
  },b));
  assert.equal(guardedCard.changed.id,s.card.id);
  assert.equal(guardedCard.result.ok,false);assert.equal(guardedCard.result.error,'STALE_PREFLIGHT');
  assert.deepEqual(await s.original(cardTicket.intent.operationId,a),{state:'unknown'});
  assert.equal((await s.jobs()).length,1);assert.equal((await s.observed()).captures.length,1);

  const templateTicket=await pre(choice);
  assert.equal(templateTicket.intent.selection.request.reverseTemplateId,chosen.id);
  const guardedTemplate=await whileConfirming(templateTicket,async()=>okay('template.save',{
    template:{...chosen,instruction:'被当前预检使用的同一方案正文修订 S6-CHOOSE-CHANGE'}
  },b));
  assert.equal(guardedTemplate.changed.id,chosen.id);assert.equal(guardedTemplate.changed.version,chosen.version+1);
  assert.equal(guardedTemplate.result.ok,false);assert.equal(guardedTemplate.result.error,'STALE_PREFLIGHT');
  assert.deepEqual(await s.original(templateTicket.intent.operationId,a),{state:'unknown'});
  assert.equal((await s.jobs()).length,1);assert.equal((await s.observed()).captures.length,1);
  const fresh=await pre(choice);
  const second=await s.submit(fresh);assert.equal(second.ok,true,second.error);
  assert.equal((await s.terminal(second.data.jobIds))[0].status,'done');
  assert.deepEqual((await s.observed()).captures.map(r=>r.kind),['generate','reverse']);
  report.cases['ED-13-16-20-catalog-readset-protects-only-selected-rows']={
   passed:true,independentlySavedUnrelatedRows:unchanged.changed,
   unrelatedWritesKeptConfirmation:true,selectedCardRejected:guardedCard.result.error,
   selectedTemplateRejected:guardedTemplate.result.error,noPartialWritesOnReject:true,
   reapprovedUpdatedTemplateDispatchedOnce:true,
  };
 } finally {await b.close();}
}
