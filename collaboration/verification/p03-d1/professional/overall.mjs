import {createHash,randomUUID} from 'node:crypto';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function verify(runtime){
 const {page,okay,rpc,assert,report,records}=runtime;
 const {source,other,fixtureRows}=await makeFixtures(runtime);
 const meta=async id=>(await records([{table:'meta',key:id}]))[0]?.value;
 const host=request=>okay('categoryReverse.request',{request});
 const deny=async request=>{const r=await rpc('categoryReverse.request',{request});assert.equal(r.ok,false);assert.equal(r.data,undefined);return r.error;};
 const state=await okay('state'),recipe=state.templates.find(t=>t.id==='reverse-visual-structure');
 assert.equal(state.templates.length,8);assert.ok(recipe?.variables.length);
 const configs=await records([{table:'templates'}]);
 const fingerprints=configs[0].map(t=>({id:t.id,version:t.version,sha256:hash(t)}));
 const prompt='手写草稿，保持原文。';
 await okay('draft.save',{...state.draft,expectedDraft:state.draft,sourceId:source,prompt});
 await page.reload();await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true}),btn=name=>panel.getByRole('button',{name,exact:true});
 await btn('使用当前样片').click();await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
 await panel.getByRole('combobox',{name:'整体反推配方'}).selectOption(recipe.id);
 await btn('预检调用及费用').click();
 if(process.env.P03D_VARIANT==='original'){
  const p=await host({op:'preview',sourceAssetId:source,includeOverallPrompt:true,globalMode:'text',categories:[],overrides:{},selectedRecipe:{recipeId:recipe.id,revision:recipe.version,variables:{}}});
  assert.equal(p.canDispatch,false);assert.equal(p.totalCost,null);assert.equal(await btn('核对离线任务').count(),0);
  assert.equal((await host({op:'list',sourceAssetId:source})).length,0);
  assert.deepEqual(await records([{table:'templates'}]),configs);report.cases.original={dispatch:false,recipes:fingerprints};return;
 }
 await btn('核对离线任务').click();await page.getByRole('button',{name:'确认运行离线任务',exact:true}).click();
 await btn('查看文字结果').click();
 const [batch]=await host({op:'list',sourceAssetId:source});
 assert.equal(batch.children.length,1);
 const [child]=batch.children,[attempt]=child.attempts;
 assert.equal(child.categoryId,'overall');assert.equal(attempt.state,'succeeded');assert.equal(attempt.track,'text');
 const id=attempt.outputId;
 const frozen=(await meta('categoryReverse:v1:batch:'+batch.batchId)).frozen;
 const original=await meta('categoryReverse:v1:output:'+id);
 assert.deepEqual(frozen.selection.categories,[]);assert.deepEqual(frozen.selection.overrides,{});
 assert.equal(original.recipe.id,recipe.id);assert.equal(original.recipe.revision,recipe.version);
 assert.equal(original.attemptId,attempt.attemptId);assert.equal(original.sourceRevision,frozen.sourceRevision);
 const recordHash=hash(original);
 const query={op:'output-read',sourceAssetId:source,outputId:id,outputRevision:original.outputRevision};
 const opened=await host(query),identity=opened.identity;
 assert.equal(identity.outputSetId,child.outputSetId);
 await deny({...query,sourceAssetId:other});
 const originalTrace=opened.trace.find(p=>p.key==='originalInstruction');
 assert.equal(originalTrace.text,frozen.calls[0].instruction);
 assert.equal(opened.trace.find(p=>p.key==='submittedPrompt').text,frozen.calls[0].instruction);
 assert.equal(opened.trace.find(p=>p.key==='returnedDescription').text,undefined);
 const body=(rev,purpose)=>({op:'read-overall',identity,resultRevision:rev,purpose});
 const read=await host(body(1,'view'));assert.deepEqual(read,{text:original.text});
 const drafts=await records([{table:'jobs'}]);assert.equal(drafts[0].length,0);
 const edits=['本地编辑副本，仅改变眼神。',original.text];
 let prev=1;
 for(const text of edits){
  const result=await host({op:'save-overall',identity,outputId:id,resultRevision:prev,baseResultRevision:prev,editedText:text,operationId:randomUUID()});
  assert.equal(result.resultRevision,prev+1);assert.equal((await okay('state')).draft.prompt,prompt);prev++;
  const copyCheck=await rpc('categoryReverse.request',{request:body(prev,'copy')});
  (report.cases.afterSave??=[]).push({outputId:id,base:prev-1,created:prev,copyGranted:copyCheck.ok,returnedTextHash:copyCheck.data?.text?hash(copyCheck.data.text):null});
  assert.equal(copyCheck.ok,false,'单独另存不应授予该副本复制权');assert.equal(copyCheck.data,undefined);
 }
 const grantKey='category-reverse:grant:'+id;
 const current=await meta(grantKey);
 const setGrants=(bodyRows,traceRights=current.traceRights)=>fixtureRows([{table:'meta',value:{id:grantKey,value:{...current,grantRevision:current.grantRevision+1,overallRights:bodyRows,traceRights}}}]);
 const allow=(revision,text,purposes)=>({identity,resultRevision:revision,recipeId:recipe.id,recipeRevision:recipe.version,digest:hash(text),purposes});
 await setGrants([allow(1,original.text,['view']),allow(2,edits[0],['copy']),allow(3,edits[1],['view','copy'])],{
 originalInstruction:['view'],submittedPrompt:['copy'],returnedDescription:['save-with-asset']});
 const expected=[[1,'view',original.text],[2,'copy',edits[0]],[3,'view',edits[1]],[3,'copy',edits[1]]];
 for(const [rev,use,text] of expected)assert.deepEqual(await host(body(rev,use)),{text});
 for(const [rev,use] of [[1,'copy'],[2,'view'],[4,'copy']])await deny(body(rev,use));
 const traces={};
 for(const [purpose,permitted] of [['view','originalInstruction'],['copy','submittedPrompt'],['save-with-asset',null]]){
  traces[purpose]=[];
  for(const key of ['originalInstruction','submittedPrompt','returnedDescription']){
   const projected=await host({...query,identity,segment:key,purpose});
   const revealed=projected.trace.filter(p=>p.text);
   assert.deepEqual(revealed.map(p=>p.key),key===permitted?[key]:[]);
   if(revealed.length)traces[purpose].push(key);
   assert.equal(projected.text,undefined);
  }
 }
 assert.equal(hash(await meta('categoryReverse:v1:output:'+id)),recordHash);
 const outputKey='categoryReverse:v1:output:'+id;
 const marker='仅用于回放的返回描述 · 外袖窄亮边';
 const historical={...original,trace:{...original.trace,parts:{...original.trace.parts,returnedDescription:{
  status:'available',attemptId:original.attemptId,disclosed:{view:marker,copy:marker,'save-with-asset':marker}
 }}}};
 const putOutput=value=>fixtureRows([{table:'meta',value:{id:outputKey,value}}]);
 const given=[allow(1,original.text,['view','copy']),allow(2,edits[0],['view']),allow(3,edits[1],['view'])];
 const projected={};
 await putOutput(historical);
 try{
  for(const purpose of ['view','copy','save-with-asset']){
   await setGrants(given,{...current.traceRights,returnedDescription:[purpose]});
   projected[purpose]={};
   for(const use of ['view','copy','save-with-asset']){
    const slice=await host({...query,identity,segment:'returnedDescription',purpose:use});
    const parts=slice.trace.filter(p=>p.text);
    assert.deepEqual(parts.map(p=>p.text),use===purpose?[marker]:[]);assert.equal(slice.text,undefined);
    projected[purpose][use]=parts.length===1;
   }
  }
  for(const mismatch of [{recipeId:'another-template'},{recipeRevision:recipe.version+1}]){
   await setGrants([{...given[0],...mismatch}]);await deny(body(1,'copy'));
  }
 }finally{await putOutput(original);await fixtureRows([{table:'meta',value:{id:grantKey,value:current}}]);}
 report.cases.optionalResponse={historicalProjection:projected,missingInRealOfflineAdapter:true,wrongRecipeIdOrRevisionDenied:true};
 assert.equal(hash(await meta(outputKey)),recordHash);
 assert.deepEqual(await records([{table:'templates'}]),configs);
 assert.deepEqual(await records([{table:'jobs'}]),drafts);
 assert.equal((await host({op:'list',sourceAssetId:source})).length,1);
 report.cases.overall={source,identity,batch:batch.batchId,recipe:original.recipe,frozenSelection:frozen.selection,
 originalSha256:recordHash,returnedDescriptionStatus:opened.trace.find(p=>p.key==='returnedDescription').status,tracePurposes:traces,
 versionUse:expected.map(([revision,purpose,text])=>({revision,purpose,textHash:hash(text)})),originalEqualsThird:edits[1]===original.text,
 savedWithoutApplying:true,jobs:0,recipes:fingerprints};
}
