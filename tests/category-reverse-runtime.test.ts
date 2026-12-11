import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {preferencesWithDefaults} from '../src/background/preferences';
import {CategoryReverseHost} from '../src/background/category-reverse-runtime';
import {DraftTargets} from '../src/background/draft-targets';
import {categoryIdentity} from '../src/shared/category-reverse-actions';
import {CategoryOverall} from '../src/background/category-reverse-overall';
import {LookDraft} from '../src/background/look-draft';
import {categoryReverseAdapter as adapter} from '../scripts/fixtures/category-reverse-adapter';
import type {CategorySelection} from '../src/shared/category-reverse-host';
import type {ClassifiedAdapter} from '../src/background/category-reverse-adapter';
import {CATEGORY_GROUPS} from '../src/shared/category-reverse-preview';

import {categoryRecipeById,categoryRecipes,isStructuralCategory} from '../src/shared/category-reverse-recipes';
import {DEFAULT_PREPARATION_PROMPTS} from '../src/shared/preparation';
import {processingInstruction} from '../src/shared/preparation-snapshot';
import {readAssetRelations} from '../src/background/asset-relations';
import type {Asset,Creation,Snapshot} from '../src/shared/types';
import {removeWorkbenchReference} from '../src/ui/frontend-first/live-reference';
import type {AppState} from '../src/shared/types';

async function setup(transport:ClassifiedAdapter|undefined=adapter){
 const db=new Store(crypto.randomUUID());await db.seed();
 const blob=new Blob([new Uint8Array([1,2,3])],{type:'image/png'});
 await db.saveAsset({id:'s',blob,thumb:blob,kind:'source',name:'合成样片',mime:blob.type,width:1,height:1,size:blob.size,createdAt:1,favorite:false,tags:[],collection:''});
 const host=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),transport);
 const recipe=(await db.all('templates')).find(t=>t.kind==='reverse')!;
 const selection:CategorySelection={sourceAssetId:'s',categories:[],globalMode:'both',overrides:{},includeOverallPrompt:true,selectedRecipe:{recipeId:recipe.id,revision:recipe.version}};
 return {db,host,selection};
}

test('核对分类提交区分未创建、正在写入和已提交，同一操作不会再次派发',async t=>{
 const {db,host,selection}=await setup();
 t.after(()=>db.close());
 const op={op:'reconcile-dispatch',operationId:'wardrobe-submit',sourceAssetId:'s'} as const;
 assert.deepEqual(await host.handle(op),{state:'not-committed'});
 const preview=await host.preview(selection);
 const write=db.write.bind(db);
 let enter!:()=>void,release!:()=>void;
 const entered=new Promise<void>(resolve=>{enter=resolve;});
 const barrier=new Promise<void>(resolve=>{release=resolve;});
 db.write=async(operations,...rest)=>{
  if(operations.some(change=>change.id==='categoryReverse:v1:operation:'+op.operationId)){
   enter();
   await barrier;
  }
  return write(operations,...rest);
 };
 const request={op:'start',previewId:preview.previewId,previewDigest:preview.previewDigest,operationId:op.operationId} as const;
 const submission=host.handle(request);
 await entered;
 try{assert.deepEqual(await host.handle(op),{state:'dispatching'});}
 finally{release();}
 const committed=await submission;
 assert.deepEqual(await host.handle(op),{state:'committed',batch:committed});
 assert.deepEqual(await host.handle({...op,sourceAssetId:'other-source'}),{state:'unavailable'});
 assert.deepEqual(await host.handle(request),committed);
});
test('单批次通知在写入后发出，带来源校验的读回不扫描历史',async t=>{
 const {db,selection}=await setup();
 t.after(()=>db.close());
 const committed:Promise<number|undefined>[]=[];
 const host=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),adapter,undefined,undefined,change=>{
  committed.push(db.get('meta','categoryReverse:v1:batch:'+change.batchId).then(row=>
   (row?.value as {batch?:{revision?:number}}|undefined)?.batch?.revision));
 });
 const preview=await host.preview(selection);
 const batch=await host.start(preview.previewId,preview.previewDigest,'single-read');
 assert.ok(committed.length>=2);
 assert.equal((await Promise.all(committed)).at(-1),batch.revision);
 assert.ok(batch.revision!>1);
 db.all=async()=>{throw Error('单批次读取不应扫描实体表');};
 const request={op:'batch-read',sourceAssetId:'s',batchId:batch.batchId} as const;
 assert.deepEqual(await host.handle(request),batch);
 await assert.rejects(host.handle({...request,sourceAssetId:'other'}),/批次不属于此来源/);
 await db.mutate('assets','s',row=>({...row!,deletedAt:Date.now()}));
 await assert.rejects(host.handle(request),/来源/);
});

test('只选整体复用原配方；双窗异号单次批准；重新打开保存及精确撤销',async()=>{
 const {db,host,selection}=await setup(),p=await host.preview(selection);assert.equal(p.totalCost,1);
 const race=await Promise.allSettled(['window1','window2'].map(op=>host.start(p.previewId,p.previewDigest,op)));
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 const accepted=race.find(r=>r.status==='fulfilled')!;const batch=accepted.value;
 assert.deepEqual(batch.children.map(c=>c.categoryId),['overall']);const a=batch.children[0].attempts[0];assert.equal(a.state,'succeeded');
 const output=await host.getOutput(a.outputId!);assert.equal(output?.text,'单图合成验收，人物面向窗边。');
 assert.equal((await db.all('jobs')).length,0);assert.equal((await db.all('assets')).length,1);
 const workbench=new LookDraft(db,{get:async()=>({draft:{sourceId:'s',prompt:'手写原文'}}),set:async()=>{throw Error('禁止旧草稿双写');}});await workbench.start();
 const drafts=new DraftTargets(db,()=>workbench.initialLedger());
 const created=await drafts.create('make','P06',{kind:'single'},'s');
 const target={draftId:created.draftId,scope:created.scope,draftRevision:created.draftRevision};
 await drafts.read(target,'page');
 const handler=new CategoryOverall(db,drafts,(id,guards)=>host.getOutput(id,guards));
 const identity=categoryIdentity(output!),from={identity,resultRevision:1};
 const saved=await handler.handle({...from,op:'save-overall',operationId:'copy',baseResultRevision:1,editedText:'编辑后的副本'},'page');
 assert.equal('resultRevision' in saved&&saved.resultRevision,2);
 await assert.rejects(handler.handle({identity,resultRevision:2,op:'read-overall',purpose:'copy'},'page'));
 assert.deepEqual(await handler.handle({...from,op:'read-overall',purpose:'copy'},'page'),{text:output!.text});
 assert.equal((await workbench.current())!.draft.prompt,'手写原文');
 const selected={identity,resultRevision:2,target,intentId:'1'};
 const pp=await handler.handle({...selected,op:'preview-apply-overall'},'page');assert.ok('previewDigest' in pp&&pp.previewDigest);
 const req={...selected,op:'apply-overall' as const,previewDigest:pp.previewDigest,operationId:'use'};
 await assert.rejects(handler.handle(req,'other'));
 const receipt=await handler.handle(req,'page');assert.ok('receiptId' in receipt&&receipt.receiptId&&receipt.target);
 assert.equal((await drafts.read(target,'page')).text,'编辑后的副本');
 const reopened=new CategoryOverall(db,drafts,(id,guards)=>host.getOutput(id,guards));assert.deepEqual(await reopened.handle(req,'page'),receipt);
 const u={...selected,intentId:'2',target:receipt.target,applyReceiptId:receipt.receiptId};
 const undo=await reopened.handle({...u,op:'preview-undo-overall'},'page');assert.ok('previewDigest' in undo&&undo.previewDigest);
 await reopened.handle({...u,op:'undo-overall',operationId:'undo',previewDigest:undo.previewDigest},'page');
 assert.equal((await drafts.read(target,'page')).text,'');
 assert.equal((await workbench.current())!.draft.prompt,'手写原文');
 await assert.rejects(reopened.handle({...u,op:'preview-undo-overall'},'page'));

});
test('整体副本单版核权，重复同号原子收敛；回执不带正文且不跨版跨源',async()=>{
 const {db,host,selection}=await setup();
 const plan=await host.preview(selection),batch=await host.start(plan.previewId,plan.previewDigest,'start');
 const id=batch.children[0].attempts[0].outputId!,o=await host.getOutput(id);assert.ok(o);
 const overall=new CategoryOverall(db,new DraftTargets(db,async()=>{throw Error();}),(id,g)=>host.getOutput(id,g));
 const identity=categoryIdentity(o);
 const save={op:'save-overall' as const,identity,resultRevision:1,baseResultRevision:1,operationId:'one',editedText:o.text!};
 const both=await Promise.all([overall.handle(save,'one'),overall.handle(save,'two')]);
 assert.deepEqual(both[0],both[1]);assert.equal('text' in both[0],false);
 assert.deepEqual(await overall.listVersions(id),[{revision:2}]);
 await assert.rejects(overall.handle({...save,operationId:'other'},'peer'),/副本版本/);
 assert.equal(await overall.query('one',{identity,resultRevision:1}),null);
 assert.equal(await overall.query('one',{identity,resultRevision:2,sourceAssetId:'other'}),null);
 const read=(resultRevision:number,purpose:'view'|'copy')=>overall.handle({op:'read-overall',identity,resultRevision,purpose},'one');
 await assert.rejects(read(2,'copy'));
 const gid='category-reverse:grant:'+id;
 await db.mutate('meta',gid,row=>{
  const g=row!.value as import('../src/background/category-reverse-actions').CategoryOutputGrant;
  return {id:gid,value:{...g,overallRights:g.overallRights!.map(r=>({...r,purposes:r.resultRevision===2?['copy']:['view']}))}};
 });
 assert.deepEqual(await read(2,'copy'),{text:o.text});await assert.rejects(read(1,'copy'));await assert.rejects(read(2,'view'));
 const view=await host.handle({op:'output-read',outputId:id,outputRevision:1,sourceAssetId:'s',purpose:'view'});
 assert.ok(view&&'trace' in view);assert.equal(view.text,undefined);
});

test('图成功文字失败，刷新/丢回包仅查原号，两份重试预览只产生一个新文字调用',async()=>{
 const {db,host,selection}=await setup(),p=await host.preview({...selection,categories:['wardrobe'],includeOverallPrompt:false});assert.equal(p.totalCost,2);
 const started=await host.start(p.previewId,p.previewDigest,'start1'),c=started.children[0],image=c.attempts.find(a=>a.track==='image')!,text=c.attempts.find(a=>a.track==='text')!;
 assert.equal(image.state,'succeeded');assert.equal(text.state,'failed');assert.equal(text.charged,1);
 const reopened=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),adapter);
 assert.deepEqual(await reopened.handle({op:'query-operation',operationId:'start1'}),{operationId:'start1',batchId:started.batchId});
 assert.deepEqual(await reopened.start(p.previewId,p.previewDigest,'start1'),started);
 const rq={op:'preview-retry-one' as const,batchId:started.batchId,childId:c.childId,previousAttemptId:text.attemptId,callId:text.callId,track:'text' as const};
 const r1=await reopened.previewRetry(rq),r2=await reopened.previewRetry(rq);
 assert.equal(r1.totalCost,1);
 const retry={op:'retry-one' as const,batchId:started.batchId,track:'text' as const,childId:c.childId,previousAttemptId:text.attemptId,callId:text.callId,previewDigest:r1.previewDigest,operationId:'retry1'};
 const final=await reopened.retry(retry);
 await assert.rejects(reopened.retry({...retry,previewDigest:r2.previewDigest,operationId:'other'}));
 assert.deepEqual(final.children[0].attempts.filter(a=>a.track==='image'),[image]);
 assert.equal(final.children[0].attempts.at(-1)!.state,'succeeded');assert.equal(final.children[0].attempts.reduce((s,a)=>s+a.charged!,0),3);
 assert.deepEqual(await reopened.retry(retry),final);
 assert.equal((await db.all('assets')).length,1);
});
test('未映射生产通道、过期来源、交接未知均不能新派发',async()=>{
 const {db,host,selection}=await setup(),plain=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined));
 assert.equal((await plain.preview(selection)).canDispatch,false);
 const unknown=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),{...adapter,execute:async()=>{throw Error('断开');}});
 const p=await unknown.preview(selection),batch=await unknown.start(p.previewId,p.previewDigest,'unknown');
 const c=batch.children[0],a=c.attempts[0];assert.equal(a.state,'pendingCheck');assert.equal(a.charged,null);
 await assert.rejects(unknown.previewRetry({batchId:batch.batchId,childId:c.childId,previousAttemptId:a.attemptId,callId:a.callId,track:a.track}));
 const old=await host.preview(selection);await db.mutate('assets','s',row=>({...row!,deletedAt:1}));
 await assert.rejects(host.start(old.previewId,old.previewDigest,'stale'));
 assert.equal(await host.handle({op:'query-operation',operationId:'stale'}),null);
});
test('未知交接仅按原尝试查回；追溯按用途返回，撤回授权后旧正文不可读',async()=>{
 let calls=0,lookups:string[]=[];
 const {db,selection,host}=await setup({...adapter,execute:async()=>{++calls;throw Error('模拟丢失回包');},lookup:async id=>{
  lookups.push(id);return {state:'succeeded',charged:1,submittedPrompt:'本地捕获的发送正文',raw:JSON.stringify({prompt:'本次结果',sections:[{label:'用途',value:'离线'}]})};
 }});
 const p=await host.preview(selection),batch=await host.start(p.previewId,p.previewDigest,'lost'),c=batch.children[0],a=c.attempts[0];
 const req={op:'check' as const,batchId:batch.batchId,childId:c.childId,attemptId:a.attemptId};
 const checked=await host.handle(req);assert.ok(checked&&'children' in checked);
 const id=checked.children[0].attempts[0].outputId!;await host.handle(req);
 assert.equal(calls,1);assert.deepEqual(lookups,[a.attemptId]);
 const change=(revoke=false)=>db.mutate('meta','category-reverse:grant:'+id,row=>{
  const value=row!.value as Record<string,unknown>;return {...row!,value:{...value,grantRevision:2,revoked:revoke,traceRights:{submittedPrompt:['view']}}};
 });
 await change();
 const read={op:'output-read' as const,sourceAssetId:'s',outputId:id,outputRevision:1};
 const view=await host.handle({...read,purpose:'view'});assert.ok(view&&'trace' in view&&view.trace);assert.equal(view.trace[1].text,'本地捕获的发送正文');
 const copy=await host.handle({...read,purpose:'copy'});assert.ok(copy&&'trace' in copy&&copy.trace);assert.equal(copy.trace[1].status,'restricted');assert.equal(copy.trace[1].text,undefined);
 await change(true);await assert.rejects(host.handle(read),/不可读取/);
});
test('十类三种模式的真实宿主调度、单项回执、独立计量与来源',async()=>{
 const {host,selection}=await setup();
 for(const item of CATEGORY_GROUPS.flatMap(group=>group.items.map(i=>i.id)).filter(id=>id!=='depth')){
  for(const mode of ['text','image','both'] as const){
   const preview=await host.preview({...selection,categories:[item],globalMode:mode,includeOverallPrompt:false});
   assert.equal(preview.canDispatch,true);
   const batch=await host.start(preview.previewId,preview.previewDigest,item+'-'+mode);
   assert.equal(batch.children.length,1);
   const child=batch.children[0],tracks=mode==='both'?['image','text']:[mode];
   assert.deepEqual(child.attempts.map(a=>a.track),tracks);
   for(const a of child.attempts){
    assert.equal(a.charged,1);
    if(item==='wardrobe'&&a.track==='text'){assert.equal(a.state,'failed');assert.equal(a.outputId,undefined);continue;}
    assert.equal(a.state,'succeeded');const output=await host.getOutput(a.outputId!);
    assert.ok(output);assert.equal(output.sourceId,'s');assert.equal(output.attemptId,a.attemptId);
    assert.equal(output.outputSetId,child.outputSetId);assert.ok(a.track==='text'?output.text:output.image?.size);
   }
  }
 }
});

test('面板选项返回原值后，已发和在途的旧预检都不能重新批准',async()=>{
 const {db,host,selection}=await setup(),scope='document-a';
 const epoch=Date.now(),oldId=String(epoch),newId=String(epoch+1),pendingId=String(epoch+2);
 const old=await host.preview(selection,scope,oldId);
 await host.handle({op:'invalidate-preview',intentId:oldId},scope);
 const latest=await host.preview(selection,scope,newId);
 await assert.rejects(host.preview(selection,scope,oldId),/重新预检/);
 await host.handle({op:'invalidate-preview',intentId:oldId},scope);
 await assert.rejects(host.start(old.previewId,old.previewDigest,'stale',scope));
 await assert.rejects(host.start(latest.previewId,latest.previewDigest,'foreign','document-b'));
 let release!:()=>void,signal!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const entered=new Promise<void>(resolve=>{signal=resolve;});
 const delayed=new CategoryReverseHost(db,async()=>{signal();await gate;return preferencesWithDefaults(undefined);},adapter);
 const pending=delayed.preview(selection,scope,pendingId);
 await entered;
 await delayed.handle({op:'invalidate-preview',intentId:pendingId},scope);
 release();
 await assert.rejects(pending,/重新预检/);
 const neverArrived=String(epoch+3);
 await delayed.handle({op:'invalidate-preview',intentId:neverArrived},scope);
 await assert.rejects(delayed.preview(selection,scope,neverArrived),/重新预检/);
 assert.equal(await host.handle({op:'query-operation',operationId:'stale'}),null);
 const batch=await host.start(latest.previewId,latest.previewDigest,'current',scope);
 assert.deepEqual(batch.children.map(child=>child.categoryId),['overall']);
});
test('只读历史保留缺追溯的旧结果；移除实际源图后不能再读',async()=>{
 const {db,host,selection}=await setup(),preview=await host.preview(selection);
 const batch=await host.start(preview.previewId,preview.previewDigest,'original');
 const id=batch.children[0].attempts[0].outputId!;
 const history=await host.handle({op:'history',sourceAssetId:'s'});
 assert.ok(history&&'batches' in history);
 assert.deepEqual(history.batches,[batch]);assert.deepEqual(history.jobs,[]);
 const key='categoryReverse:v1:output:'+id;
 await db.mutate('meta',key,row=>{const value={...row!.value as Record<string,unknown>};delete value.trace;return {id:key,value};});
 const request={op:'output-read' as const,outputId:id,outputRevision:1,sourceAssetId:'s'};
 const result=await host.handle(request);
 assert.ok(result&&'trace' in result);assert.equal(result.text,undefined);
 const viewed=await host.handle({...request,purpose:'view'});assert.ok(viewed&&'trace' in viewed&&viewed.text===undefined);
 const read=new CategoryOverall(db,new DraftTargets(db,async()=>{throw Error();}),(id,g)=>host.getOutput(id,g));
 assert.ok('identity' in result&&await read.handle({op:'read-overall',identity:result.identity!,resultRevision:1,purpose:'view'},'legacy'));
 assert.deepEqual(result.trace!.map(part=>part.status),Array(3).fill('legacy-missing'));
 await db.write([{table:'images',id:'s'}]);
 await assert.rejects(host.handle({op:'history',sourceAssetId:'s'}),/来源/);
 await assert.rejects(host.handle(request));
});

test('批准入库在原事务重核选定配方、原图和来源；无关模板写入不阻断',async()=>{
 for(const change of ['recipe','image','recycle','unrelated'] as const){
  const {db,host,selection}=await setup(),ticket=await host.preview(selection);
  const recipe=(await db.get('templates',selection.selectedRecipe!.recipeId))!;
  const write=db.write.bind(db);
  let intercept=true;
  db.write=async(ops,...rest)=>{
   if(intercept&&ops.some(op=>op.id?.startsWith('categoryReverse:v1:used:'))){
    intercept=false;
    if(change==='recipe')await write([{table:'templates',value:{...recipe,version:recipe.version+1}}]);
    if(change==='image')await write([{table:'images',value:{...(await db.get('images','s')),id:'s',blob:new Blob(['new'])}}]);
    if(change==='recycle')await db.mutate('assets','s',asset=>({...asset!,deletedAt:42}));
    if(change==='unrelated')await write([{table:'templates',value:{...recipe,id:'other-template'}}]);
   }
   return write(ops,...rest);
  };
  const start=host.start(ticket.previewId,ticket.previewDigest,change);
  if(change==='unrelated'){assert.equal((await start).children.length,1);continue;}
  await assert.rejects(start,/重新预检/);
  assert.equal(await host.handle({op:'query-operation',operationId:change}),null);
  assert.ok(!(await db.all('meta')).some(row=>row.id.startsWith('categoryReverse:v1:')));
 }
});

test('原批准绑定五项身份与文档；废弃旧意图、错坐标和变价都不落尝试',async()=>{
 let quote:number|null=1;
 const {db,host,selection}=await setup({...adapter,quote:()=>quote});
 const p=await host.preview({...selection,categories:['wardrobe'],includeOverallPrompt:false});
 const batch=await host.start(p.previewId,p.previewDigest,'initial'),child=batch.children[0],a=child.attempts.find(x=>x.track==='text')!;
 const target={batchId:batch.batchId,childId:child.childId,callId:a.callId,previousAttemptId:a.attemptId,track:a.track};
 const n=Date.now(),scope='document/retry';
 const old=await host.previewRetry(target,scope,String(n));
 const confirm={op:'retry-one' as const,...target,previewDigest:old.previewDigest,operationId:'wrong'};
 await assert.rejects(host.retry(confirm,'other'));
 for(const field of ['batchId','childId','callId','previousAttemptId','track'] as const){
  const wrong={...target,[field]:field==='track'?'image':'unused'};
  await assert.rejects(host.previewRetry(wrong));
  await assert.rejects(host.retry({...confirm,...wrong},scope));
 }
 await host.handle({op:'invalidate-retry-preview',intentId:String(n)},'document');
 await assert.rejects(host.retry(confirm,scope));
 const newer=await host.previewRetry(target,scope,String(n+1));
 await assert.rejects(host.retry(confirm,scope));
 quote=2;await assert.rejects(host.retry({...confirm,previewDigest:newer.previewDigest},scope));
 for(const value of [null,-1,Infinity,NaN]){quote=value;await assert.rejects(host.previewRetry(target));}
 assert.equal(await host.handle({op:'query-operation',operationId:'wrong'}),null);
 assert.equal(((await db.get('meta','categoryReverse:v1:batch:'+batch.batchId))!.value as {batch:typeof batch}).batch.children[0].attempts.length,2);
});

test('交接待核对与取消请求均非终态；原号结算不重发，缺失用量和确认零分别持久化',async()=>{
 let executions=0,lookups=0,settled=false;
 const {db,host,selection}=await setup({...adapter,execute:async()=>{
  executions++;
  return executions===1?{state:'pendingCheck',charged:null}:{state:'failed'};
 },lookup:async()=>{lookups++;return settled?{state:'cancelled',charged:0}:undefined;}});
 const p=await host.preview({...selection,categories:['wardrobe'],globalMode:'text',includeOverallPrompt:false});
 const batch=await host.start(p.previewId,p.previewDigest,'queued'),child=batch.children[0],a=child.attempts[0];
 const pointer={batchId:batch.batchId,childId:child.childId,attemptId:a.attemptId};
 const target={batchId:batch.batchId,childId:child.childId,previousAttemptId:a.attemptId,callId:a.callId,track:a.track};
 const cancel=await host.handle({op:'cancel',...pointer});assert.ok(cancel&&'children' in cancel);
 assert.deepEqual(cancel.children[0].attempts[0],{...a,cancelRequested:true});
 await assert.rejects(host.previewRetry(target));await host.handle({op:'check',...pointer});
 assert.equal(lookups,1);assert.equal(executions,1);settled=true;
 const result=await host.handle({op:'check',...pointer});assert.ok(result&&'children' in result);
 assert.equal(result.children[0].attempts[0].state,'cancelled');assert.equal(result.children[0].attempts[0].measurement,'confirmed');
 assert.equal(result.children[0].attempts[0].charged,0);
 const rp=await host.previewRetry(target),req={op:'retry-one' as const,...target,operationId:'retry',previewDigest:rp.previewDigest};
 const retried=await host.retry(req);assert.equal(retried.children[0].attempts[1].measurement,'missing');
 assert.deepEqual(await host.retry(req),retried);assert.equal(executions,2);
 assert.equal(await host.handle({op:'query-operation',operationId:'retry',sourceAssetId:'other'}),null);
 assert.equal((await db.all('jobs')).length,0);
});

test('单轨重试提交在同一事务拒绝已消费配方或来源变化，其他配方编辑不影响原轨',async()=>{
 for(const change of ['selected','source','unrelated']){
  let calls=0;
  const {db,host,selection}=await setup({...adapter,execute:async()=>{calls++;return {state:'failed',charged:1};}});
  const p=await host.preview(selection),batch=await host.start(p.previewId,p.previewDigest,'first');
  const child=batch.children[0],previous=child.attempts[0];
  const target={batchId:batch.batchId,childId:child.childId,callId:previous.callId,previousAttemptId:previous.attemptId,track:previous.track};
  const rp=await host.previewRetry(target),write=db.write.bind(db);
  const recipe=(await db.get('templates',selection.selectedRecipe!.recipeId))!;
  let injected=false;
  db.write=async(ops,...rest)=>{
   if(!injected&&ops.some(o=>o.id?.startsWith('categoryReverse:v1:used:'))){
    injected=true;
    if(change==='source')await db.mutate('assets','s',row=>({...row!,deletedAt:42}));
    else await write([{table:'templates',value:{...recipe,id:change==='selected'?recipe.id:'other',version:recipe.version+1}}]);
   }
   return write(ops,...rest);
  };
  const submit=host.retry({op:'retry-one',...target,previewDigest:rp.previewDigest,operationId:'retry'});
  if(change==='unrelated'){assert.equal((await submit).children[0].attempts.length,2);assert.equal(calls,2);}
  else{await assert.rejects(submit);assert.equal(calls,1);assert.equal(await db.get('meta','categoryReverse:v1:operation:retry'),undefined);}
  assert.equal(injected,true);
 }
});

test('原号或输出事务中止后保留真实交接状态，原尝试核回结果仅写一次',async()=>{
 for(const phase of ['operation','output']){
  let sent=0;
  const {db,host,selection}=await setup({...adapter,
   execute:async(...args)=>{sent++;return adapter.execute(...args);},
   lookup:async()=>({state:'succeeded',charged:1,raw:JSON.stringify({prompt:'按原尝试查回',sections:[{label:'用途',value:'测试'}]})})
  });
  const p=await host.preview(selection),write=db.write.bind(db);
  let interrupted=false;
  db.write=async(ops,...rest)=>{
   const matches=ops.some(o=>phase==='operation'?o.id?.startsWith('categoryReverse:v1:operation:'):(o.value as {id?:string})?.id?.startsWith('categoryReverse:v1:output:'));
   if(matches&&!interrupted){
    interrupted=true;
    return write([...ops,{table:'meta',id:'abort-test',beforeCommit:()=>{throw Error('合成事务中止');},update:()=>undefined}],...rest);
   }
   return write(ops,...rest);
  };
  await assert.rejects(host.handle({op:'start',previewId:p.previewId,previewDigest:p.previewDigest,operationId:'op'}));
  const rows=await db.all('meta');
  assert.equal(interrupted,true);
  assert.equal(rows.filter(r=>r.id.startsWith('categoryReverse:v1:output:')||r.id.startsWith('category-reverse:grant:')).length,0);
  if(phase==='operation'){
   assert.equal(sent,0);assert.equal(rows.filter(r=>r.id.startsWith('categoryReverse:v1:')).length,0);continue;
  }
  assert.equal(sent,1);
  const recovered=await host.start(p.previewId,p.previewDigest,'op');
  const child=recovered.children[0],a=child.attempts[0];
  assert.equal(a.state,'running');assert.equal(a.charged,null);
  const check={op:'check' as const,batchId:recovered.batchId,childId:child.childId,attemptId:a.attemptId};
  await host.handle(check);await host.handle(check);
  const after=await db.all('meta');
  assert.equal(sent,1);assert.equal(after.filter(r=>r.id.startsWith('categoryReverse:v1:output:')).length,1);
 }
});

test('分类正文复制只发确切版本的正文，独立于追溯、查看和归档用途',async t=>{
 const {db,host,selection}=await setup();t.after(()=>db.close());
 const p=await host.preview({...selection,includeOverallPrompt:false,categories:['makeup'],globalMode:'text'});
 const batch=await host.start(p.previewId,p.previewDigest,'category-body');
 const outputId=batch.children[0].attempts[0].outputId!;
 const read={op:'output-read' as const,outputId,outputRevision:1,sourceAssetId:'s'};
 const view=await host.handle(read);
 assert.ok(view&&'identity' in view&&view.identity&&view.text);
 const identity=view.identity;
 assert.deepEqual(await host.readBody(identity,'copy'),{text:view.text});
 for(const [key,value] of Object.entries(identity)){
  await assert.rejects(host.readBody({...identity,[key]:typeof value==='string'?'other':2},'copy'));
 }
 const key='category-reverse:grant:'+outputId;
 await db.mutate('meta',key,current=>{
  const grant=current!.value as import('../src/background/category-reverse-actions').CategoryOutputGrant;
  return {id:key,value:{...grant,bodyRights:{...grant.bodyRights!,purposes:['view']}}};
 });
 await assert.rejects(host.readBody(identity,'copy'));
 const part=await host.handle({...read,identity,purpose:'copy',segment:'originalInstruction'});
 assert.ok(part&&'trace' in part&&part.trace);
 assert.deepEqual(part.trace.filter(s=>s.text).map(s=>s.key),['originalInstruction']);
 assert.equal(part.text,undefined);
});

test('production routes separate text and image, automatically archive results and read lineage in both directions',async()=>{
 const {db}=await setup();
 const executed:import('../src/background/category-reverse-adapter').ClassifiedCall[]=[];
 const transport:ClassifiedAdapter={...adapter,id:'native-production',quote:()=>null,async execute(call,blob,index,id){
  executed.push(call);
  return adapter.execute(call,blob,index,id);
 }};
 const prefs=preferencesWithDefaults({categoryReversePrompts:{wardrobe:{text:'仅记录服装的可见线迹与版型。',image:'生成服装结构示意。'}}});
 const thumb=new Blob(['offline thumbnail'],{type:'image/webp'});
 const prepare=async(blob:Blob,name:string):Promise<Asset>=>({id:'temp',name,blob,thumb,kind:'source',mime:blob.type,
  width:1,height:1,size:blob.size,createdAt:20,favorite:false,tags:[],collection:''});
 const host=new CategoryReverseHost(db,async()=>prefs,transport,undefined,prepare);
 const selection:CategorySelection={sourceAssetId:'s',categories:['white','wardrobe'],globalMode:'both',overrides:{},
  includeOverallPrompt:false,models:{text:'gemini-4-neon',image:'gpt-image-2'}};
 const p=await host.preview(selection);
 assert.equal(p.canDispatch,true);
 assert.equal(p.totalCost,null);
 assert.equal(p.codexOnly,undefined);
 const codex=await host.preview({...selection,models:{text:'codex',image:'codex'}});
 assert.equal(codex.canDispatch,true);
 assert.equal(codex.codexOnly,true);
 assert.equal(codex.totalCost,null);
 assert.equal(executed.length,0);
 assert.equal(p.rows.find(row=>row.id==='white')?.plannedCalls,1);
 const batch=await host.start(p.previewId,p.previewDigest,'production-operation');
 assert.equal((await host.start(p.previewId,p.previewDigest,'production-operation')).batchId,batch.batchId);
 let assets=await db.all('assets');
 for(let i=0;i<100&&assets.length!==3;i++){
  await new Promise(resolve=>setTimeout(resolve,10));
  assets=await db.all('assets');
 }
 assert.deepEqual(assets.filter(asset=>asset.id!=='s').map(asset=>asset.collection).sort(),['服装参考','白模参考']);
 const produced=(await readAssetRelations(db,'s')).find(row=>row.related.kind==='asset'&&row.task?.kind==='category');
 assert.ok(produced?.task?.kind==='category'&&produced.task.outputId);
 const read={op:'output-read',sourceAssetId:'s',outputId:produced.task.outputId,outputRevision:1} as const;
 const small=await host.handle({...read,image:'thumbnail'});
 const full=await host.handle(read);
 assert.ok(small&&'imageUrl' in small&&full&&'imageUrl' in full);
 assert.equal(small.imageUrl,'data:image/webp;base64,'+Buffer.from('offline thumbnail').toString('base64'));
 assert.match(full.imageUrl??'',/^data:image\/png;base64,/);
 assert.equal(small.trace,undefined);
 await assert.rejects(host.handle({...read,sourceAssetId:'unrelated',image:'thumbnail'}),/不可读取/);
 assert.equal(executed.length,3);
 const text=executed.find(call=>call.track==='text')!;
 assert.match(text.instruction,/仅记录服装的可见线迹与版型/);
 assert.equal(text.route?.provider,'evolink');
 assert.equal(executed.find(call=>call.track==='image')?.route?.options?.model,'gpt-image-2');
 const image=assets.find(asset=>asset.collection==='白模参考')!;
 const incoming=await readAssetRelations(db,image.id);
 assert.deepEqual(incoming.map(row=>[row.related.id,row.direction,row.purpose]),[['s','input','分类反推 · 白模']]);
 const outgoing=await readAssetRelations(db,'s');
 assert.ok(outgoing.some(row=>row.related.id===image.id&&row.direction==='output'));
 const snapshot={sourceId:'s',provider:'codex',mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'示例',
  variables:{},preserve:[],inputs:{source:false,recipe:true,identity:false,decompose:false,white:true,whiteId:image.id}} satisfies Snapshot;
 const work={...await prepare(image.mime==='image/png'?new Blob(['test'],{type:'image/png'}):new Blob(['test'],{type:'image/webp'}),'工作样例'),id:'work'};
 await db.saveAsset(work);
 await db.put('creations',{id:'work-record',assetId:work.id,createdAt:30,jobId:'job-a',prompt:'示例',snapshot,actualReferenceIds:[image.id]} satisfies Creation);
 const both=await readAssetRelations(db,image.id);
 assert.ok(both.some(row=>row.purpose==='白模参考'&&row.related.id==='work'&&row.direction==='output'));
 assert.ok(!(await readAssetRelations(db,'s')).some(row=>row.related.id==='work'));
});
test('the inline cross unbinds exactly one saved photo and invalidates the processing result binding',()=>{
 const state={prefs:preferencesWithDefaults(undefined),draft:{sourceId:'s',prompt:'手写',
  inputs:{source:true,recipe:true,identity:false,white:true,whiteId:'w1',extraWhiteIds:['w2'],decompose:false},
  preparationJobs:{white:'previous-job'}}} as AppState;
 const result=removeWorkbenchReference(state,{key:'white',assetId:'w1'});
 assert.equal(result.inputs?.whiteId,'w2');
 assert.equal(result.inputs?.white,true);
 assert.equal(result.preparationJobs?.white,undefined);
 assert.equal(result.prompt,'手写');
 assert.throws(()=>removeWorkbenchReference(state,{key:'white',assetId:'unrelated'}),/已变化/);
});


test('分类反推涵盖四大类十一项；每个分类仅有一个默认图片分支',()=>{
 const images=categoryRecipes.filter(recipe=>recipe.output==='image');
 const texts=categoryRecipes.filter(recipe=>recipe.output==='text');
 assert.equal(images.length,29);
 assert.equal(texts.length,8);
 assert.equal(new Set(categoryRecipes.map(recipe=>recipe.id)).size,37);
 for(const group of CATEGORY_GROUPS)for(const category of group.items){
  assert.equal(images.filter(recipe=>recipe.category===category.id&&recipe.group===group.label&&recipe.default).length,1);
  assert.equal(texts.filter(recipe=>recipe.category===category.id&&recipe.group===group.label&&recipe.default).length,
   isStructuralCategory(category.id)?0:1);
 }
});

test('深度图默认保留灰度相对深度配方，也可单独执行人体结构配方并入库',async t=>{
 const {db}=await setup();
 t.after(()=>db.close());
 const asset=(await db.get('assets','s'))!;
 const dimensions={width:640,height:960};
 let generatedDimensions={width:1024,height:1536};
 await db.put('assets',{...asset,...dimensions});
 const blob=new Blob(['offline stub'],{type:'image/png'});
 await db.saveAsset({...asset,id:'unused',name:'从未反推的来源',blob,thumb:blob});
 const executed:import('../src/background/category-reverse-adapter').ClassifiedCall[]=[];
 const host=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),{
  id:'native-production',unit:'offline-test',quote:()=>null,
  async execute(call){
   executed.push(call);
   return {state:'succeeded',image:blob,submittedPrompt:call.instruction};
  },
 },undefined,async(blob,name)=>({...asset,...generatedDimensions,id:'prepared',name,blob,thumb:blob}));
 const selection:CategorySelection={sourceAssetId:'s',categories:['depth'],globalMode:'text',
  overrides:{},includeOverallPrompt:false,recipePack:'1.0',models:{text:'codex',image:'codex'}};
 let preview=await host.preview({...selection,sourceAssetId:'unused',allowAutoAspect:true});
 assert.equal(preview.canDispatch,true,preview.issues.join(' '));
 assert.deepEqual(await host.handle({op:'recent-sources'}),[]);
 await db.put('assets',{...asset,width:736,height:1303});
 preview=await host.preview({...selection,allowAutoAspect:true});
 assert.equal(preview.canDispatch,true,preview.issues.join(' '));
 await db.put('assets',{...asset,...dimensions});
 preview=await host.preview(selection);
 assert.deepEqual(preview.rows.map(row=>[row.id,row.mode,row.plannedCalls]),[['depth','image',1]]);
 assert.equal(preview.canDispatch,true,preview.issues.join(' '));
 const batch=await host.start(preview.previewId,preview.previewDigest,'depth-map');
 for(let i=0;i<100;i++){
  const related=(await readAssetRelations(db,'s')).find(row=>row.purpose==='分类反推 · 深度图');
  if(related)break;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.equal(executed.length,1);
 assert.equal(executed[0].track,'image');
 assert.equal(executed[0].ratio,'2:3');
 assert.deepEqual(executed[0].sourceDimensions,dimensions);
 assert.equal(executed[0].instruction,categoryRecipeById.get('reverse.v1.depth.a')?.instruction);
 assert.match(executed[0].instruction,/近白远黑/);
 const related=(await readAssetRelations(db,'s')).find(row=>row.purpose==='分类反推 · 深度图');
 assert.ok(related);
 assert.equal(related.task?.id,batch.batchId);
 assert.equal((await db.get('assets',related.related.id))?.collection,'深度图参考');
 assert.deepEqual(await host.handle({op:'recent-sources'}),[{id:'s',usedAt:batch.createdAt}]);
 const structureRecipe=categoryRecipeById.get('reverse.v1.depth.b')!;
 assert.equal(structureRecipe.default,false);
 assert.equal(structureRecipe.usage,'reference');
 const structureSelection={...selection,imageRecipeIds:{depth:[structureRecipe.id]}};
 const structure=await host.preview(structureSelection);
 assert.equal(structure.canDispatch,true,structure.issues.join(' '));
 assert.deepEqual(structure.rows.map(row=>[row.id,row.mode,row.plannedCalls]),[['depth','image',1]]);
 const structureBatch=await host.start(structure.previewId,structure.previewDigest,'body-structure-depth-map');
 let structureResult;
 for(let i=0;i<100;i++){
  structureResult=(await readAssetRelations(db,'s')).find(row=>row.task?.id===structureBatch.batchId);
  if(structureResult)break;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.ok(structureResult);
 assert.equal(executed.length,2);
 assert.equal(executed[1].instruction,structureRecipe.instruction);
 assert.deepEqual(executed[1].sourceDimensions,dimensions);
 assert.equal((await db.get('assets',structureResult.related.id))?.collection,'深度图参考');
 generatedDimensions={width:1536,height:1024};
 const second=await host.preview(selection);
 const rejected=await host.start(second.previewId,second.previewDigest,'wrong-depth-aspect');
 type RecordedBatch=import('../src/shared/category-reverse-host').CategoryBatch;
 async function currentAttempt(){
  const batches=await host.handle({op:'list',sourceAssetId:'s'}) as RecordedBatch[];
  return batches.find(item=>item.batchId===rejected.batchId)?.children[0]?.attempts[0];
 }
 let attempt=await currentAttempt();
 for(let i=0;i<100&&attempt?.state!=='failed';i++){
  await new Promise(resolve=>setTimeout(resolve,10));
  attempt=await currentAttempt();
 }
 assert.equal(attempt?.state,'failed');
 assert.match(attempt.error??'',/1536 × 1024.*640 × 960.*比例不同/);
 assert.equal(attempt.outputId,undefined);
 assert.equal((await db.all('assets')).filter(item=>item.collection==='深度图参考').length,2);
 await db.put('assets',{...asset,deletedAt:Date.now()});
 assert.deepEqual(await host.handle({op:'recent-sources'}),[]);
});

test('各分类图片分支重复勾选只计划一次，原图比例分支自动适配非标准画幅',async t=>{
 const {db}=await setup();
 t.after(()=>db.close());
 const dimensions={width:2560,height:1369};
 await db.put('assets',{...(await db.get('assets','s'))!, ...dimensions});
 const calls:import('../src/background/category-reverse-adapter').ClassifiedCall[]=[];
 const host=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),{
  id:'native-production',unit:'offline-test',quote:call=>{calls.push(call);return null;},
  async execute(){throw Error('预检不该调用模型');},
 });
 const imageRecipes=categoryRecipes.filter(recipe=>recipe.output==='image');
 const categories=[...new Set(imageRecipes.map(recipe=>recipe.category))];
 const imageRecipeIds=Object.fromEntries(categories.map(category=>[category,
  imageRecipes.filter(recipe=>recipe.category===category).flatMap(recipe=>Array(4).fill(recipe.id)),
 ]));
 const preview=await host.preview({sourceAssetId:'s',categories,globalMode:'image',overrides:{},
  includeOverallPrompt:false,recipePack:'1.0',models:{text:'codex',image:'doubao-seedream-5.5'},
  imageRecipeIds});
 assert.equal(preview.canDispatch,true,preview.issues.join(' '));
 assert.equal(calls.length,imageRecipes.length);
 for(const recipe of imageRecipes){
  const call=calls.find(item=>item.preset?.id===recipe.id);
  assert.ok(call,recipe.name);
  assert.equal(call.route?.options?.model,'doubao-seedream-5.5');
  assert.equal(call.ratio,recipe.aspect==='source'?'16:9':recipe.aspect);
  assert.deepEqual(call.sourceDimensions,recipe.aspect==='source'?dimensions:undefined);
 }
});

test('R1.0 分支通过生产通道独立调度、精确重试，与原拆解提示词一并关联和归库',async t=>{
 const {db}=await setup();
 t.after(()=>db.close());
 const executed:import('../src/background/category-reverse-adapter').ClassifiedCall[]=[];
 const decompose='本机用户自定义的拆解配方正文';
 const branchText='已保存的灯光分析分支提示词';
 const prefs=preferencesWithDefaults({preparationPrompts:{...DEFAULT_PREPARATION_PROMPTS,decompose},categoryRecipeOverrides:{
  'reverse.v1.lighting.text':{text:branchText,revision:2},
 }});
 const imageBlob=new Blob(['fixture'],{type:'image/png'});
 const host=new CategoryReverseHost(db,async()=>prefs,{
  id:'native-production',unit:'offline-test',quote:()=>null,
  async execute(call,_,index){
   executed.push(call);
   if(call.preset?.id==='reverse.v1.white.b'&&index===1)return {state:'failed',error:'合成单轨失败'};
   return call.track==='text'?{state:'succeeded',raw:'柔和侧光，近侧明部平缓过渡。'}:{state:'succeeded',image:imageBlob};
  },
 },undefined,async(blob,name)=>({id:'tmp',name,blob,thumb:blob,kind:'source',mime:blob.type,width:1,height:1,
  size:blob.size,createdAt:2,favorite:false,tags:[],collection:''}));
 const selection:CategorySelection={sourceAssetId:'s',categories:['white','lighting'],globalMode:'both',overrides:{},
  includeOverallPrompt:false,includeElementBreakdown:true,recipePack:'1.0',models:{text:'codex',image:'codex'},
  imageRecipeIds:{white:['reverse.v1.white.a','reverse.v1.white.b'],lighting:['reverse.v1.lighting.c']}};
 await assert.rejects(host.preview({...selection,imageRecipeIds:{white:['reverse.v1.line.a']}}),/属于已选分类/);
 assert.equal((await host.preview({...selection,imageRecipeIds:{white:[]}})).canDispatch,false);
 const p=await host.preview(selection);
 assert.equal(p.canDispatch,true,p.issues.join(' '));
 assert.deepEqual(p.rows.map(row=>[row.id,row.plannedCalls]),[['white',2],['lighting',2],['decompose',1]]);
 const batch=await host.start(p.previewId,p.previewDigest,'packed-runtime');
 async function settled(count:number){
  for(let i=0;i<120;i++){
   const history=await host.handle({op:'list',sourceAssetId:'s'}) as import('../src/shared/category-reverse-host').CategoryBatch[];
   const rows=history[0]?.children.flatMap(child=>child.attempts)??[];
   if(rows.length===count&&rows.every(row=>row.state==='succeeded'||row.state==='failed'))return history[0];
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error('等待合成任务结束超时');
 }
 const completed=await settled(5);
 assert.equal(executed.find(call=>call.categoryId==='decompose')?.instruction,processingInstruction('decompose',decompose));
 assert.equal(executed.find(call=>call.categoryId==='decompose')?.ratio,'3:4');
 assert.equal(executed.find(call=>call.track==='text')?.instruction,branchText);
 assert.equal(executed.find(call=>call.preset?.id==='reverse.v1.white.b')?.ratio,'1:1');
 const child=completed.children.find(item=>item.branchId==='reverse.v1.white.b')!;
 const attempt=child.attempts[0];
 assert.equal(attempt.state,'failed');
 const retry={batchId:batch.batchId,childId:child.childId,previousAttemptId:attempt.attemptId,callId:attempt.callId,track:'image' as const};
 const retryPreview=await host.previewRetry(retry);
 await host.retry({...retry,op:'retry-one',previewDigest:retryPreview.previewDigest,operationId:'packed-retry'});
 await settled(6);
 const origin=await readAssetRelations(db,'s');
 assert.equal(origin.length,5);
 assert.equal(origin.filter(row=>row.related.kind==='categoryText').length,1);
 assert.ok(origin.some(row=>row.purpose==='元素拆解 · 拆解参考'&&row.task?.id===batch.batchId));
 assert.ok(origin.some(row=>row.detail?.includes('自定义 v2')));
 const image=origin.find(row=>row.purpose.includes('仅供分析'))!;
 assert.equal(image.task?.id,batch.batchId);
 const result=await readAssetRelations(db,image.related.id);
 assert.deepEqual(result.map(row=>[row.related.id,row.direction,row.detail]),[['s','input',image.detail]]);
 const analysisAttempt=completed.children.flatMap(item=>item.attempts).find(item=>item.preset?.usage==='analysis_only')!;
 assert.deepEqual((await host.getOutput(analysisAttempt.outputId!))?.grants,['localPreview','catalogSave','archiveExport']);
 const original=(await db.get('assets','s'))!;
 await db.put('assets',{...original,width:149,height:137});
 const adapted=await host.preview(selection);
 assert.equal(adapted.canDispatch,true,adapted.issues.join(' '));
});
