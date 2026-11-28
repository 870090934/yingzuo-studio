import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

const labels={white:'白模',sketch:'线稿',wardrobe:'服装',hair:'发型',makeup:'妆容',pose:'姿态',scene:'场景',prop:'道具',lighting:'光影',composition:'构图'};
const sha=data=>createHash('sha256').update(data).digest('hex');
const jsonHash=data=>sha(JSON.stringify(data));
const file=path=>resolve(process.env.REVIEW_TREE,path);
const sourceJson=async path=>JSON.parse(await readFile(file(path),'utf8'));

export async function verify(runtime) {
  const {page,records,rpc,okay,assert,report}=runtime;
  const variant=process.env.P03B_VARIANT;
  assert.ok(['original','offline','retry-fails','pending-cancel'].includes(variant));
  report.buildVariant=variant;
  const {source,other,fixtureRows}=await makeFixtures(runtime);
  const state=await okay('state');
  const recipe=state.templates.find(t=>t.kind==='reverse'&&!t.deletedAt);
  const before=jsonHash(state.templates);
  await okay('draft.save',{...state.draft,expectedDraft:state.draft,sourceId:source});
  const model=await sourceJson('src/shared/category-reverse-professional.json');
  const {processors}=await sourceJson('collaboration/specifications/category-reverse-intake/v1/professional/templates.json');
  const {DEFAULT_PREPARATION_PROMPTS}=await import(pathToFileURL(file('src/shared/preparation-defaults.ts')).href);
  const {processingInstruction}=await import(pathToFileURL(file('src/shared/preparation-snapshot.ts')).href);
  const host=request=>okay('categoryReverse.request',{request});
  const reject=async request=>{
    const result=await rpc('categoryReverse.request',{request});
    assert.equal(result.ok,false,'应拒绝此请求 '+JSON.stringify(request));return result.error;
  };
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  const button=name=>panel.getByRole('button',{name,exact:true});
  async function open(){
    await page.reload();
    await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
    await button('使用当前样片').click();
    await page.evaluate(()=>{
      window.trackMessages=[];
      const send=chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage=async function(message,...args){
        const result=await send(message,...args);
        if(message.op==='categoryReverse.request')window.trackMessages.push({request:message.request,result});
        return result;
      };
    });
  }
  async function observe(op,action){
    const index=await page.evaluate(()=>window.trackMessages.length);
    await action();
    await page.waitForFunction(({index,op})=>window.trackMessages.slice(index).some(m=>m.request.op===op),{index,op});
    const m=await page.evaluate(({index,op})=>window.trackMessages.slice(index).find(m=>m.request.op===op),{index,op});
    assert.equal(m.result.ok,true,m.result.error);return {request:m.request,data:m.result.data};
  }
  const preflight=()=>observe('preview',()=>button('预检调用及费用').click());
  async function submit(){
    await button('核对离线任务').click();
    return observe('start',()=>page.getByRole('button',{name:'确认运行离线任务',exact:true}).click());
  }
  const row=async(kind,id)=>(await records([{table:'meta',key:'categoryReverse:v1:'+kind+':'+id}]))[0]?.value;
  async function archivedMeter(){
    const batchId='professional-old-meters';
    const entries=[
      ['hair',{},/未记录/],
      ['lighting',{measurement:'pending',charged:null},/待结算/],
      ['pose',{measurement:'confirmed',charged:1},/已记 1 本地合成单位/]
    ];
    const children=entries.map(([categoryId,charge])=>({categoryId,childId:'old-'+categoryId,
      outputSetId:'set-'+categoryId,attempts:[{track:'text',state:'failed',callId:'call-'+categoryId,
      attemptId:'attempt-'+categoryId,quoted:1,unit:'本地合成单位',...charge}]}));
    await fixtureRows([{table:'meta',value:{id:'categoryReverse:v1:batch:'+batchId,value:{
      batch:{batchId,sourceAssetId:other,createdAt:1,children},frozen:{}}}}]);
    await button('从资产库选择').click();
    await page.getByRole('dialog',{name:'选择分类反推来源'}).locator('[data-source-id="'+other+'"]').click();
    await button('分类素材').click();
    const visible={};
    for(const [id,,expected] of entries){
      const meter=panel.locator('[data-category="'+id+'"] [data-track="text"]');
      await meter.waitFor();const text=await meter.innerText();
      assert.match(text,expected);
      if(id!=='pose')assert.doesNotMatch(text,/已记\s*0|退款/);
      visible[id]=text;
    }
    assert.deepEqual((await row('batch',batchId)).batch.children,children);
    report.cases.archivedMeasurement={syntheticReadOnly:true,visible,identitiesPreserved:true};
  }
  const output=async a=>host({op:'output-read',outputId:a.outputId,outputRevision:1,sourceAssetId:source});
  async function checkText(c,a){
    const o=await output(a);
    const orig=await row('output',a.outputId);
    assert.equal(orig.sourceId,source);assert.equal(orig.outputSetId,c.outputSetId);
    assert.equal(orig.callId,a.callId);assert.equal(orig.attemptId,a.attemptId);assert.equal(orig.childId,c.childId);
    assert.equal(orig.track,'text');assert.equal(o.imageUrl,undefined);assert.equal(o.categoryId,c.categoryId);
    assert.equal(orig.attemptSource,'offline-synthetic');
    const example=processors.find(p=>p.categoryId===c.categoryId).textOutput.example;
    assert.equal(o.text,example.prompt);
    const segments=orig.trace.parts;
    assert.equal(segments.returnedDescription.attemptId,a.attemptId);
    assert.equal(segments.returnedDescription.disclosed.view,o.text);
    assert.notEqual(segments.submittedPrompt.disclosed.view,o.text);
    assert.deepEqual(orig.observations.map(v=>v.group),example.observations.map(v=>v.group));
    assert.ok(orig.observations.every(v=>v.group===model.categories[c.categoryId].group));
    return {outputId:o.outputId,bodySha256:sha(o.text),group:model.categories[c.categoryId].group,owner:model.categories[c.categoryId].owner};
  }
  async function checkImage(c,a){
    const o=await output(a),orig=await row('output',a.outputId);
    assert.equal(orig.sourceId,source);assert.equal(orig.sourceRevision.length,64);
    assert.equal(orig.track,'image');assert.equal(orig.childId,c.childId);assert.equal(orig.outputSetId,c.outputSetId);
    assert.equal(orig.attemptId,a.attemptId);assert.equal(orig.callId,a.callId);
    assert.equal(o.categoryId,c.categoryId);assert.equal(o.text,undefined);
    assert.match(o.imageUrl,/^data:image\/png;base64,/);
    const bytes=Buffer.from(o.imageUrl.split(',')[1],'base64');
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    return {outputId:o.outputId,revision:o.outputRevision,attemptId:a.attemptId,callId:a.callId,sourceRevision:orig.sourceRevision,sha256:sha(bytes),size:bytes.length};
  }
  await open();
  await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
  for(const name of Object.values(labels))await panel.getByRole('checkbox',{name,exact:true}).check();
  const preview=await preflight();
  assert.deepEqual(preview.request.categories,Object.keys(labels));assert.equal(preview.request.includeOverallPrompt,false);
  report.cases.matrixPreview={canDispatch:preview.data.canDispatch,rows:preview.data.rows,unit:preview.data.unit,totalCost:preview.data.totalCost};
  if(variant==='original'){
    assert.equal(preview.data.canDispatch,false);
    assert.equal(preview.data.totalCost,null);assert.equal(preview.data.unit,null);
    assert.ok(preview.data.rows.every(r=>r.plannedCalls===null&&!r.available));
    assert.equal(await button('核对离线任务').count(),0);
    assert.deepEqual(await host({op:'list',sourceAssetId:source}),[]);
    assert.equal(jsonHash((await okay('state')).templates),before);
    await archivedMeter();
    return;
  }
  assert.equal(preview.data.canDispatch,true);assert.equal(preview.data.unit,'本地合成单位');
  assert.equal(preview.data.totalCost,20);
  assert.ok(preview.data.rows.every(r=>r.mode==='both'&&r.plannedCalls===2));
  const started=await submit(),batch=started.data;
  assert.equal(batch.children.length,10);
  const initial=await row('batch',batch.batchId);
  assert.deepEqual(initial.frozen.selection.categories,Object.keys(labels));
  const seen=new Set(),images={},texts={},instructions={};
  for(const c of batch.children){
    assert.deepEqual(c.attempts.map(a=>a.track).sort(),['image','text']);
    for(const a of c.attempts){
      for(const id of [a.callId,a.attemptId]){assert.ok(!seen.has(id));seen.add(id);}
      assert.equal(a.unit,preview.data.unit);
      const call=initial.frozen.calls.find(f=>f.categoryId===c.categoryId&&f.track===a.track);
      assert.ok(call?.instruction);
      if(a.track==='image'){
        const expectation=model.categories[c.categoryId].image??processingInstruction(c.categoryId,state.prefs.preparationPrompts?.[c.categoryId]??DEFAULT_PREPARATION_PROMPTS[c.categoryId]);
        assert.equal(call.instruction,expectation);assert.equal(a.state,'succeeded');
        images[c.categoryId]=await checkImage(c,a);
      }else{
        assert.ok(call.instruction.startsWith(model.categories[c.categoryId].text));
        if(c.categoryId==='wardrobe'){assert.equal(a.state,variant==='pending-cancel'?'pendingCheck':'failed');assert.equal(a.outputId,undefined);}
        else {assert.equal(a.state,'succeeded');texts[c.categoryId]=await checkText(c,a);}
      }
      instructions[c.categoryId+':'+a.track]=sha(call.instruction);
    }
  }
  assert.equal(new Set(Object.values(images).map(o=>o.outputId)).size,10);
  assert.equal(new Set(batch.children.map(child=>child.outputSetId)).size,10);
  report.cases.firstBatch={operationId:started.request.operationId,batchId:batch.batchId,images,texts:{...texts},instructions,children:batch.children};
  const c=batch.children.find(c=>c.categoryId==='wardrobe');
  let failed=c.attempts.find(a=>a.track==='text');
  const picture=c.attempts.find(a=>a.track==='image');
  const target={batchId:batch.batchId,childId:c.childId,track:'image',previousAttemptId:picture.attemptId,callId:picture.callId};
  const denied=await reject({op:'preview-retry-one',...target});
  const textTarget={...target,track:'text',previousAttemptId:failed.attemptId,callId:failed.callId};
  if(variant==='pending-cancel'){
    const refusedPending=await reject({op:'preview-retry-one',...textTarget});
    const cancelRequest={op:'cancel',batchId:batch.batchId,childId:c.childId,attemptId:failed.attemptId};
    const pending=await host(cancelRequest);
    const afterIntent=pending.children.find(x=>x.childId===c.childId).attempts.find(x=>x.attemptId===failed.attemptId);
    assert.equal(afterIntent.state,'pendingCheck');assert.equal(afterIntent.cancelRequested,true);
    assert.equal(afterIntent.measurement,'pending');assert.equal(afterIntent.charged,null);
    assert.equal(afterIntent.charged,failed.charged);
    const checked=await host({...cancelRequest,op:'check'});
    failed=checked.children.find(x=>x.childId===c.childId).attempts.find(x=>x.attemptId===failed.attemptId);
    assert.equal(failed.state,'cancelled');assert.equal(failed.measurement,'confirmed');assert.equal(failed.charged,1);
    report.cases.cancel={refusedPending,afterIntent,confirmedByLookup:failed};
  }
  const rejectedIdentities={};
  for(const key of Object.keys(textTarget)){
    const wrong=key==='track'?'image':'p03b-other-original';
    rejectedIdentities[key]=await reject({op:'preview-retry-one',...textTarget,[key]:wrong});
  }
  await open();
  const article=panel.locator('[data-category="wardrobe"]');
  await article.getByRole('button',{name:'查看图片结果'}).click();
  await panel.locator('[data-output-id="'+picture.outputId+'"] img').waitFor();
  const previewRetry=await observe('preview-retry-one',()=>article.getByRole('button',{name:'预检重试文字'}).click());
  assert.equal(previewRetry.data.rows.length,1);assert.equal(previewRetry.data.rows[0].mode,'text');
  assert.equal(previewRetry.data.totalCost,1);assert.equal(previewRetry.data.unit,preview.data.unit);
  const retry=await observe('retry-one',()=>page.getByRole('button',{name:'确认仅重试文字',exact:true}).click());
  for(const [key,value] of Object.entries(textTarget)){
    assert.equal(previewRetry.request[key],value,key);assert.equal(retry.request[key],value,key);
  }
  assert.notEqual(retry.request.operationId,started.request.operationId);
  assert.equal(retry.request.previewDigest,previewRetry.data.previewDigest);
  assert.equal(retry.data.batchId,batch.batchId);
  const updated=retry.data.children.find(child=>child.childId===c.childId);
  const latest=updated.attempts.at(-1);
  assert.deepEqual(updated.attempts.filter(a=>a.track==='image'),[picture]);
  assert.deepEqual(updated.attempts.filter(a=>a.track==='text')[0],failed);
  assert.equal(updated.attempts.length,3);
  for(const other of batch.children.filter(item=>item.childId!==c.childId)){
    assert.deepEqual(retry.data.children.find(item=>item.childId===other.childId),other);
  }
  assert.equal(latest.track,'text');assert.equal(latest.state,variant==='retry-fails'?'failed':'succeeded');
  assert.ok(!seen.has(latest.attemptId));assert.ok(!seen.has(latest.callId));
  assert.equal(updated.outputSetId,c.outputSetId);
  assert.deepEqual(await checkImage(updated,picture),images.wardrobe);
  if(variant==='retry-fails'){
    assert.equal(latest.outputId,undefined);
    const allMeta=(await records([{table:'meta'}]))[0];
    const outputs=allMeta.filter(r=>r.id.startsWith('categoryReverse:v1:output:')&&r.value.childId===c.childId);
    assert.deepEqual(outputs.map(r=>r.value.outputId),[picture.outputId]);
  }else{
    texts.wardrobe=await checkText(updated,latest);
    assert.equal(Object.keys(texts).length,10);
  }
  const stored=await row('batch',batch.batchId);
  for(const request of [started.request,retry.request]){
    const looked=await host({op:'query-operation',operationId:request.operationId,sourceAssetId:source});
    assert.equal(looked.batchId,batch.batchId);assert.equal(looked.operationId,request.operationId);
  }
  const replay=await host(retry.request);
  assert.equal(replay.batchId,batch.batchId);
  assert.deepEqual(await row('batch',batch.batchId),stored);
  const metrics=updated.attempts.map(({attemptId,callId,track,state,measurement,quoted,charged,unit})=>({attemptId,callId,track,state,measurement,quoted,charged,unit}));
  assert.equal(new Set(metrics.map(a=>a.callId)).size,3);
  for(const a of metrics){
    assert.ok(['confirmed','pending','missing'].includes(a.measurement));
    assert.equal(a.quoted,1);assert.equal(a.unit,preview.data.unit);
    assert.equal(a.measurement,'confirmed');assert.equal(a.charged,1);
  }
  report.cases.retry={successRetryDenied:denied,rejectedIdentities,previewRequest:previewRetry.request,request:retry.request,
    metrics,unchangedImage:images.wardrobe,returnedText:texts.wardrobe??null,readOriginalAndReplayUnchanged:true};
  await open();
  await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await panel.getByRole('combobox',{name:'整体反推配方'}).selectOption(recipe.id);
  const only=await preflight();
  assert.deepEqual(only.request.categories,[]);assert.deepEqual(only.request.overrides,{});
  const overall=await submit(),[child]=overall.data.children;
  assert.notEqual(overall.data.batchId,batch.batchId);assert.equal(overall.data.children.length,1);assert.equal(child.categoryId,'overall');
  assert.equal(child.attempts.length,1);assert.equal(child.attempts[0].track,'text');
  const full=await output(child.attempts[0]);
  assert.ok(full.text);assert.equal(full.recipe.id,recipe.id);assert.equal(full.recipe.revision,recipe.version);
  const previousReceipt=await host({op:'query-operation',operationId:retry.request.operationId,sourceAssetId:source});
  const newReceipt=await host({op:'query-operation',operationId:overall.request.operationId,sourceAssetId:source});
  assert.equal(previousReceipt.batchId,batch.batchId);assert.equal(newReceipt.batchId,overall.data.batchId);
  assert.deepEqual(await row('batch',previousReceipt.batchId),stored);
  const all=stored.batch.children.flatMap(item=>item.attempts);
  const distinct=new Set(all.map(a=>a.callId));
  assert.equal(distinct.size,21);assert.equal(all.length,21);
  assert.ok(all.every(a=>a.measurement==='confirmed'&&a.unit===preview.data.unit));
  assert.equal(all.reduce((sum,a)=>sum+a.charged,0),21);
  const extra=child.attempts[0];
  assert.equal(extra.measurement,'confirmed');assert.equal(extra.charged,1);assert.ok(!distinct.has(extra.callId));
  report.cases.separateLedgers={firstBatch:previousReceipt.batchId,calls:21,confirmedUnits:21,
    overallBatch:newReceipt.batchId,overallCalls:1,overallConfirmedUnits:1,unit:preview.data.unit};
  assert.equal((await records([{table:'jobs'}]))[0].length,0);
  assert.equal(jsonHash((await okay('state')).templates),before);
  report.cases.overall={batchId:overall.data.batchId,operationId:overall.request.operationId,child,bodySha256:sha(full.text),
    recipe:full.recipe,ordinaryJobs:0,templateRowsSha256:before};
  await archivedMeter();
}
