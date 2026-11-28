import { randomUUID } from 'node:crypto';
import { makeFixtures } from '../scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, records, read, rpc, command, binding, target } = runtime;
  const f = await makeFixtures(runtime);
  const portrait = (verb, fields = {}) => okay('portraitLook.' + verb, {schema:2, ...fields});
  await portrait('open');
  const card = await okay('card.save', {card:{name:'专业复核合成人物',sourceIds:[f.source],mainSourceId:f.source}});
  await okay('prefs.save',{prefs:{quick:{characterId:card.id,mode:'prompt',ratio:'1:1',count:1,batch:'variants'}}});
  const {draft} = await okay('state');
  const marker = '逐源核对_右侧窄轮廓光';
  const saved = await okay('draft.save', {...draft, sourceId:f.source, promptSourceId:f.source,
    prompt:'合成写真方案',promptEdited:true,expectedDraft:draft,
    inputs:{...draft.inputs,identity:true,source:true,recipe:true,white:false,decompose:false,
      parameters:[{id:'lighting',name:'合成光影',text:marker}]}});
  assert.equal(saved.saved,true);
  const ledger = async () => (await records([{table:'meta',key:'portraitLook:workbench:v2'}]))[0].value;
  const block = (l,key) => l.draft.inputs.parameters.find(b=>b.id===key);
  const row = (view,key) => view.editor.paragraphs.find(p=>p.source.contributionKey===key);
  const ref = p => ({paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision});
  async function output(v) {
    const selected=await read(v);
    return rpc('draft.target',{request:{op:'output',target:binding(selected)}});
  }
  const failures = [];
  async function record(key,probe) {
    try { report.cases[key]={passed:true,...await probe()}; }
    catch(e) { report.cases[key]={passed:false,error:e.message,at:e.stack};failures.push(key); }
  }
  async function apply(owner) {
    const home=await portrait('open');
    const revision=['1',...['camera_variation','photographic_color'].map(k=>home.context.owners.find(o=>o.owner===k).libraryDigest)].join('.');
    const choice={creationKey:home.creationKey,look:{id:'integration-camera-color',revision},mode:'full',picked:[]};
    const list=await portrait('inspect',{choice});
    const selection=list.differences.find(r=>r.owner===owner && r.source==='selection');
    assert.ok(selection,JSON.stringify(list.stopReason??list.differences));
    const permitted=await portrait('inspect',{choice:{...choice,picked:[selection.id]}});
    assert.ok(permitted.approval,JSON.stringify(permitted.stopReason));
    const receipt=await portrait('dispatch',{operation:{action:'apply',requestId:randomUUID(),
      creationKey:home.creationKey,approval:permitted.approval}});
    assert.equal(receipt.state,'applied',JSON.stringify(receipt.reason));
    const l=await ledger();
    const owners=[...new Set(l.journal.at(-1).patches.map(p=>p.owner))];
    assert.deepEqual(owners,[owner]);
    return {receiptId:receipt.receiptId,creationKey:home.creationKey,owners,lookRevision:revision};
  }
  async function undoLook(applied) {
    const r=await portrait('dispatch',{operation:{action:'undo',creationKey:applied.creationKey,
      requestId:randomUUID(),receiptId:applied.receiptId}});
    assert.equal(r.state,'undone',JSON.stringify(r.reason));
    return r.state;
  }
  async function synced(name) {
    const d=await f.create(name);
    return (await f.byIntent(d,{action:'sync'})).current;
  }
  async function removed(name,key) {
    const v=await synced(name);
    const op=await f.byIntent(v,{action:'remove',...ref(row(v,key))});
    return {draft:v,change:{kind:'undo',originalOperationId:op.result.operationId}};
  }
  async function confirmFreshUndo(sample,key,expected) {
    const v=await read(sample.draft);
    assert.equal(row(v,key).state,'removed');
    const p=await f.previewChange(v,sample.change);
    const r=await f.submit(v,p);
    assert.equal(r.ok,true,r.error);
    const restored=row(await read(v),key);
    assert.equal(restored.state,'active');
    assert.deepEqual(restored.source,expected);
    return r.data.operationId;
  }
  await record('P1-03_正式摄影色彩采用与撤销',async()=>{
    const active=await synced('持续参与的独立光影');
    const a=await removed('摄影色彩采用后的新撤销','lighting');
    const b=await removed('摄影色彩撤销后的新撤销','lighting');
    const first=await ledger(), original=row(active,'lighting'), initial=(await output(active));
    assert.equal(initial.ok,true,initial.error);assert.match(initial.data.compiled,new RegExp(marker));
    const checked=async(sample)=>{
      const l=await ledger();
      assert.equal(l.creationKey,first.creationKey);
      const current=await read(active);assert.deepEqual(current.editor,active.editor);
      const fresh=await output(current);
      const rollback=await f.rawPreview(await read(sample.draft),sample.change);
      assert.deepEqual({output:fresh.error??fresh.ok,newUndo:rollback.error??rollback.ok},
        {output:true,newUndo:true},'无关摄影色彩写入后的活动光影与新撤销');
      assert.match(fresh.data.compiled,new RegExp(marker));
      assert.equal(l.paragraphSourceWrites.revision,l.revision);
      for(const k of ['lighting','camera_variation'])assert.equal(l.paragraphSourceWrites[k],first.paragraphSourceWrites[k]);
      assert.deepEqual(block(l,'lighting'),block(first,'lighting'));
      return l;
    };
    const color=await apply('photographic_color');
    const applied=await checked(a);
    assert.ok(block(applied,'photographic_color'));
    const afterApply=await confirmFreshUndo(a,'lighting',original.source);
    const undone=await undoLook(color);
    const last=await checked(b);assert.deepEqual(block(last,'photographic_color'),block(first,'photographic_color'));
    const afterUndo=await confirmFreshUndo(b,'lighting',original.source);
    assert.ok(first.revision<applied.revision && applied.revision<last.revision);
    return {selected:color.owners,lookRevision:color.lookRevision,receiptId:color.receiptId,undoState:undone,
      watermarks:[first,applied,last].map(l=>l.paragraphSourceWrites),confirmedParagraphUndoIds:[afterApply,afterUndo]};
  });
  await record('P1-03_正式镜头撤回再同值采用',async()=>{
    const original=await apply('camera_variation');
    const first=await ledger();
    const active=await synced('镜头持续来源对照');
    const camera=row(active,'camera_variation');assert.ok(camera);
    const base=await output(active);assert.equal(base.ok,true,base.error);assert.ok(base.data.compiled.includes(camera.currentText));
    const sample=await removed('退役镜头的恢复与撤销','camera_variation');
    const v=await read(sample.draft), oldRow=row(v,'camera_variation');
    const restore=f.intent({action:'restore',...ref(oldRow)});
    const held=[await f.previewChange(v,restore),await f.previewChange(v,sample.change)];
    const before=await f.modelRecord(v);
    await undoLook(original);
    const middle=await ledger();assert.equal(block(middle,'camera_variation'),undefined);
    const during=await output(active);assert.equal(during.ok,false);assert.equal(during.error,'SOURCE_UNMAPPED');
    const again=await apply('camera_variation');
    const last=await ledger();assert.deepEqual(block(first,'camera_variation'),block(last,'camera_variation'));
    assert.equal(first.creationKey,last.creationKey);
    const marks=[first,middle,last].map(x=>x.paragraphSourceWrites);
    assert.ok(marks[0].camera_variation<marks[1].camera_variation && marks[1].camera_variation<marks[2].camera_variation);
    assert.equal(marks[0].lighting,marks[2].lighting);
    const staleActive=await output(active);assert.equal(staleActive.ok,false);assert.equal(staleActive.error,'SOURCE_STALE');
    const refusals=[];
    await read(v);
    for(const p of held) {
      const id=randomUUID(),r=await f.submit(v,p,undefined,id);
      assert.equal(r.ok,false);assert.match(r.error,/^(SOURCE_STALE|STALE_PREVIEW)$/);
      assert.deepEqual(await command('check',{operationId:id,target:target(v)}),{state:'unknown'});
      refusals.push(r.error);
    }
    const staleUndo=await f.rawPreview(v,sample.change);assert.equal(staleUndo.ok,false);assert.equal(staleUndo.error,'SOURCE_STALE');
    assert.deepEqual(await f.modelRecord(v),before);
    const renewed=await f.change(v,restore);
    const p=row(renewed.current,'camera_variation');assert.equal(p.state,'active');assert.equal(p.paragraphId,oldRow.paragraphId);
    assert.equal(p.source.version,oldRow.source.version);assert.equal(p.source.generation,marks[2].camera_variation);
    const out=await output(renewed.current);assert.equal(out.ok,true,out.error);assert.ok(out.data.compiled.includes(p.currentText));
    return {selected:original.owners,receiptIds:[original.receiptId,again.receiptId],sameBlock:true,watermarks:marks,
      withdrawnOutput:during.error,readoptedOldOutput:staleActive.error,oldConfirmations:refusals,freshUndo:staleUndo.error,
      refusedWrites:0,freshRestoreGeneration:p.source.generation};
  });
  assert.deepEqual(failures,[]);
}
