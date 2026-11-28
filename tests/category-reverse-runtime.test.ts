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

async function setup(transport:ClassifiedAdapter|undefined=adapter){
 const db=new Store(crypto.randomUUID());await db.seed();
 const blob=new Blob([new Uint8Array([1,2,3])],{type:'image/png'});
 await db.saveAsset({id:'s',blob,thumb:blob,kind:'source',name:'合成样片',mime:blob.type,width:1,height:1,size:blob.size,createdAt:1,favorite:false,tags:[],collection:''});
 const host=new CategoryReverseHost(db,async()=>preferencesWithDefaults(undefined),transport);
 const recipe=(await db.all('templates')).find(t=>t.kind==='reverse')!;
 const selection:CategorySelection={sourceAssetId:'s',categories:[],globalMode:'both',overrides:{},includeOverallPrompt:true,selectedRecipe:{recipeId:recipe.id,revision:recipe.version}};
 return {db,host,selection};
}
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
 for(const item of CATEGORY_GROUPS.flatMap(group=>group.items.map(i=>i.id))){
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
