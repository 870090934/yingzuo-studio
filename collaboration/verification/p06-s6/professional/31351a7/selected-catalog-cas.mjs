import {randomUUID} from 'node:crypto';
import {prepareS5} from '../../../p06-s5/scope/s5-execution-live.mjs';

// Hold only the final effective-input digest in the isolated worker.
// The competing catalog update commits through a separate IndexedDB transaction.
async function duringConfirmation(worker, session, ticket, change) {
  await worker.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    let release;
    const blocked = new Promise(resolve => { release = resolve; });
    const barrier = {reached:false, release, restore:() => { crypto.subtle.digest = digest; }};
    globalThis.professionalCasBarrier = barrier;
    crypto.subtle.digest = async (algorithm, bytes) => {
      if (!barrier.reached && new TextDecoder().decode(bytes).startsWith('effective-v1\0')) {
        barrier.reached = true;
        await blocked;
      }
      return digest(algorithm,bytes);
    };
  });
  const pending = session.submit(ticket);
  try {
    await session.wait(() => worker.evaluate(() => globalThis.professionalCasBarrier.reached),'确认读取完成，尚未入队');
    await change();
  } finally {
    await worker.evaluate(() => {
      globalThis.professionalCasBarrier.release();
      globalThis.professionalCasBarrier.restore();
    });
  }
  return pending;
}

export async function verify(runtime) {
  const {worker,assert,report,records} = runtime;
  const s = await prepareS5(runtime);
  const one = async (table,key) => (await records([{table,key}]))[0];
  const draft = await s.create('专业库并发确认');
  await s.byIntent(draft,{action:'insert',text:'按已选人物与光向保留原稿。'});
  const parent = await s.parentFixture();
  const local = await s.create('局部修改父作',{kind:'localEdit',creationId:parent.id,baseAssetId:parent.assetId},parent.assetId);
  await s.byIntent(local,{action:'insert',text:'修改背景窗帘。'});
  for (const kind of ['selected-card','selected-template','selected-parent','unrelated-catalogs']) {
    const target = kind === 'selected-parent' ? local : draft;
    await s.draftRegion(target);
    const choice = kind === 'selected-template' ? {...s.initialChoice,action:'prepare',outputs:['reverse']} : s.initialChoice;
    const described = await s.describe(target,choice);
    const ticket = await s.preview(described);
    assert.equal(ticket.pre.dispatchable,true);
    const req = described.selection.request;
    const card = await one('cards',s.card.id);
    assert.ok(card);
    if (kind === 'selected-card') {
      assert.equal(req.inputs.identity,true);
      assert.equal(req.characterId,card.id);
    }
    const beforeJobs = (await s.jobs()).length;
    const beforeCaptures = (await s.observed()).captures.length;
    const beforeDraft = await s.modelRecord(target);
    const result = await duringConfirmation(worker,s,ticket,async () => {
      let rows;
      if (kind === 'selected-card') {
        rows = [{table:'cards',value:{...card,name:card.name+' 修订',updatedAt:card.updatedAt+1}}];
      } else if (kind === 'selected-template') {
        const tpl = await one('templates',req.reverseTemplateId);
        assert.ok(tpl);
        rows = [{table:'templates',value:{...tpl,version:tpl.version+1,instruction:tpl.instruction+' 合成修订'}}];
      } else if (kind === 'selected-parent') {
        rows = [{table:'creations',value:{...parent,prompt:'原父作品有新的合成修订'}}];
      } else {
        const [templates] = await records([{table:'templates'}]);
        assert.ok(templates.length);
        rows = [['cards',card],['templates',templates[0]],['creations',parent]].map(([table,row]) => ({
          table,value:{...row,id:randomUUID()},
        }));
      }
      await s.fixtureRows(rows);
    });
    assert.deepEqual(await s.modelRecord(target),beforeDraft);
    if (kind === 'unrelated-catalogs') {
      assert.equal(result.ok,true,result.error);
      const [job] = await s.terminal(result.data.jobIds);
      assert.equal(job.status,'done');
      assert.equal((await s.jobs()).length,beforeJobs+1);
      assert.equal((await s.observed()).captures.length,beforeCaptures+1);
      assert.equal((await s.original(ticket.intent.operationId,target)).state,'recorded');
    } else {
      assert.equal(result.ok,false);
      assert.match(result.error,/STALE_PREFLIGHT/);
      assert.equal((await s.jobs()).length,beforeJobs);
      assert.equal((await s.observed()).captures.length,beforeCaptures);
      assert.equal((await s.original(ticket.intent.operationId,target)).state,'unknown');
    }
    report.cases[kind] = {passed:true,changedDuringConfirmation:true,reply:result.ok?'recorded':result.error,
      draftUnchanged:true,addedJobs:(await s.jobs()).length-beforeJobs,
      addedCaptures:(await s.observed()).captures.length-beforeCaptures};
  }
}
