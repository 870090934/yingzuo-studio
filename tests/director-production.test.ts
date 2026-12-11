import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {Store} from '../src/background/store';
import {DraftStore} from '../src/background/draft';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {createDirectorBusiness} from '../src/background/director-business';
import {directorExecutionActions} from '../src/background/director-business-execution';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {emptyStoryboardShot,type StoryboardPlan} from '../src/shared/storyboard';
import {makeSnapshot,makeStoryboardSnapshots} from '../src/shared/domain';
import type {AssetMeta,CreateRequest,Job,NativeImage,Template,WorkbenchDraft} from '../src/shared/types';

async function fixture(pauseQueue=false){
 const db=new Store('director-production-'+crypto.randomUUID());
 const prefs=structuredClone(DEFAULT_PREFS);
 prefs.quick={...prefs.quick,provider:'evolink',reverseProvider:'evolink',mode:'prompt',count:2};
 let draft:WorkbenchDraft={prompt:'旧版冷色窗光',batch:'variants',inputs:{identity:false,source:false,recipe:true,decompose:false,white:false}};
 let colorRevision:string|undefined;
 const read=async()=>({draft:structuredClone(draft),prefs:structuredClone(prefs),colorRevision});
 const drafts=new DraftStore({get:read,set:async patch=>{
  if(patch.draft)draft=structuredClone(patch.draft as WorkbenchDraft);
  if(typeof patch.colorRevision==='string')colorRevision=patch.colorRevision;
 }});
 const submissions:{id:string;prompt:string;kind:string;images:NativeImage[]}[]=[];
 const uploads:Blob[]=[];
 const completed=new Map<string,Awaited<ReturnType<JobBridge['submit']>>>();
 const bridge:JobBridge={
  upload:async blob=>{uploads.push(blob);return String(uploads.length).padStart(64,'0');},
  async download(){throw Error('不得下载离线任务的结果');},
  async cancel(){throw Error('不得取消离线任务');},
  async query(id){const result=completed.get(id);if(!result)throw Error('任务没有提交');return result;},
  async submit(id:string,kind:'reverse'|'generate',prompt:string,images:NativeImage[]){
   submissions.push({id,prompt,kind,images});
   const result={id,kind,state:'failed' as const,stage:'离线',error:'离线通道边界，无模型调用',outputs:[],createdAt:Date.now(),updatedAt:Date.now()};
   completed.set(id,result);
   return result;
  },
 };
 const jobs=new JobManager(db,bridge,async()=>prefs,undefined,undefined);
 const queue=async(_:CreateRequest[],run:()=>Promise<Job[]>)=>{
  if(pauseQueue)throw Error('队列未写入');
  return drafts.serialize(run);
 };
 const notify=async()=>{};
 const controller=()=>createDirectorBusiness(db,read,drafts,notify,directorExecutionActions(db,read,jobs,queue,drafts,notify));
 const business=controller(),scope={projectId:null,conversationId:'conversation'};
 const context={scope,turnId:crypto.randomUUID(),allowWorkbench:true,check(){},rpc:async()=>{throw Error('Unexpected RPC');}};
 const preview=async(tool:string,args:unknown)=>(await business.invoke(tool,args,context) as {actionId:string}).actionId;
 const state=await read();
 return {db,prefs,drafts,business,scope,context,preview,read,controller,submissions,uploads,state};
}

test('one execution card freezes the new prompt, confirms once and uses Codex without changing workbench provider defaults',async()=>{
 const f=await fixture();
 try{
  const id=await f.preview('prepare_task',{operation:'generate',count:1,changes:{prompt:'暖色窗光和银色静物'}});
  const preview=(await f.business.list(f.scope))[0];
  assert.equal(preview.title,'创作执行单');
  assert.match(preview.changes[0].after,/旧版冷色窗光/);
  assert.match(preview.changes[0].after,/暖色窗光和银色静物/);
  assert.match(preview.changes[0].after,/"通道": "codex"/);
  assert.equal((await f.read()).draft.prompt,'旧版冷色窗光');
  assert.deepEqual(await f.db.all('jobs'),[]);
  await assert.rejects(f.business.confirm(f.scope,id,['dispatch']),/预算/);
  const committed=await f.business.confirm(f.scope,id,['dispatch'],0);
  assert.equal(committed.status,'recorded',committed.blocked??'确认应写入队列');
  const [job]=await f.db.all('jobs');
  assert.equal(job.snapshot.provider,'codex');
  assert.equal(job.snapshot.count,1);
  assert.equal((await f.read()).draft.prompt,'暖色窗光和银色静物');
  assert.equal((await f.read()).prefs.quick.provider,'evolink');
  await assert.rejects(f.business.confirm(f.scope,id,['dispatch'],0),/无法执行/);
  for(let i=0;i<100&&(await f.db.get('jobs',job.id))?.status!=='failed';i++)await wait(10);
  assert.equal(f.submissions.length,1);
  assert.match(f.submissions[0].prompt,/暖色窗光和银色静物/);
 }finally{await f.db.close();}
});

test('queue rejection restores the previous draft, and independent edit undo is recoverable after controller restart',async()=>{
 const f=await fixture(true);
 try{
  const execution=await f.preview('prepare_task',{operation:'generate',changes:{prompt:'新草稿'}});
  const rejected=await f.business.confirm(f.scope,execution,['dispatch'],0);
  assert.match(rejected.blocked??'',/已恢复原草稿/);
  assert.deepEqual((await f.read()).draft,f.state.draft);
  assert.deepEqual(await f.db.all('jobs'),[]);
  const edit=await f.preview('prompt_change',{text:'可撤销的改动'});
  assert.equal((await f.business.confirm(f.scope,edit,['prompt'])).status,'recorded');
  const reopened=f.controller();
  assert.equal((await reopened.list(f.scope)).find(row=>row.id===edit)?.canUndo,true);
  assert.equal((await reopened.confirm(f.scope,edit,[],undefined,true)).status,'undone');
  assert.deepEqual((await f.read()).draft,f.state.draft);
 }finally{await f.db.close();}
});

test('classified reverse uses the original preview and commit with both routes explicitly bound to Codex',async()=>{
 const f=await fixture();
 try{
  const operations:Record<string,any>[]=[];
  const context={...f.context,rpc:async(message:Record<string,any>)=>{
   operations.push(message);
   if(message.request.op==='preview')return {previewId:'test',previewDigest:'exact',canDispatch:true,codexOnly:true,issues:[],rows:[],totalCost:null};
   if(message.request.op==='start')return {batchId:'result'};
   throw Error('Unexpected RPC');
  }};
  const result=await f.business.invoke('category_task',{sourceId:'image',categories:['lighting'],mode:'text'},context) as {actionId:string};
  assert.deepEqual(operations[0].request.models,{text:'codex',image:'codex'});
  assert.equal(operations.length,1);
  assert.equal((await f.business.confirm(f.scope,result.actionId,['category'],0)).status,'recorded');
  assert.equal(operations[1].request.previewDigest,'exact');
 }finally{await f.db.close();}
});

test('failed-shot preflight keeps successful and unresolved shots outside the retry batch',async()=>{
 const f=await fixture();
 try{
  const plan:StoryboardPlan={schema:1,id:'plan',revision:2,brief:{name:'窗边组照',theme:'同一组光线',
   facts:{light:{text:'都是冷色窗光',locked:true}},ratioLocked:false},
   shots:['success','failed','unknown'].map((id,index)=>({...emptyStoryboardShot(),id,purpose:id,camera:['环境远景','半身中景','手部近景'][index]}))};
  const before=(await f.read()).draft;
  await f.drafts.save({...before,batch:'series',storyboard:plan},before);
  const snapshots=makeStoryboardSnapshots({kind:'generate',provider:'codex',mode:'prompt',batch:'series',prompt:before.prompt,inputs:before.inputs,
   storyboard:plan,storyboardShotIds:plan.shots.map(shot=>shot.id)},[],[],f.prefs,[]);
  for(const [index,status] of (['done','failed','interrupted'] as const).entries()){
   await f.db.put('jobs',{id:'old-'+index,groupId:'older',kind:'generate',status,stage:'离线',createdAt:1,updatedAt:1,
    snapshot:snapshots[index],index,resultIds:status==='done'?['previous-success']:[]});
  }
  await assert.rejects(f.preview('prepare_task',{operation:'generate',retryGroupId:'older',shotIds:['unknown']}),/已确认失败/);
  await assert.rejects(f.preview('prepare_task',{operation:'generate',retryGroupId:'older',shotIds:['success']}),/已确认失败/);
  const id=await f.preview('prepare_task',{operation:'generate',retryGroupId:'older'});
  assert.equal((await f.business.confirm(f.scope,id,['dispatch'],0)).status,'recorded');
  const fresh=(await f.db.all('jobs')).filter(job=>job.groupId!=='older');
  assert.deepEqual(fresh.map(job=>job.snapshot.storyboard?.shot.id),['failed']);
  assert.equal((await f.db.get('jobs','old-0'))?.status,'done');
  assert.equal((await f.db.get('jobs','old-2'))?.status,'interrupted');
  for(let i=0;i<100&&(await f.db.get('jobs',fresh[0].id))?.status!=='failed';i++)await wait(10);
 }finally{await f.db.close();}
});

test('work lineage reads the relationship owner and keeps unrelated results and version mismatches out',async()=>{
 const f=await fixture();
 try{
  const identity={width:1,height:1,createdAt:2,mime:'image/png',size:1,tags:[],favorite:false,collection:''};
  const asset:AssetMeta={...identity,id:'work',name:'试拍成片',kind:'result',creationId:'creation'};
  const reference:AssetMeta={...identity,id:'ref',name:'主样片',kind:'source'};
  await f.db.put('assets',asset);
  await f.db.put('assets',reference);
  await f.db.put('creations',{id:'creation',assetId:asset.id,jobId:'job',createdAt:2,prompt:'归档',effectivePrompt:'实际执行：用窗光',
   actualReferenceIds:['ref'],snapshot:{provider:'codex',ratio:'3:4',mode:'reference',batch:'variants',count:1,prompt:'归档',sourceId:'ref',variables:{},preserve:[]}});
  await assert.rejects(f.business.invoke('work_lineage',{assetId:'work',revision:'1'},f.context),/版本/);
  const result=await f.business.invoke('work_lineage',{assetId:'work',revision:'2',detail:true},f.context) as {
   effectivePrompt:string;references:{name:string;usage:string;direction:string;evidence:string}[];visualEvidence:string};
  assert.equal(result.effectivePrompt,'实际执行：用窗光');
  assert.deepEqual(result.references.map(row=>[row.name,row.usage,row.direction,row.evidence]),[['主样片','样片参考','input','recorded']]);
  assert.match(result.visualEvidence,/需附上/);
 }finally{await f.db.close();}
});


function quickFixtureTemplate(kind:Template['kind'],id:string,name:string,instruction:string,version=1):Template{
 return {kind,id,name,instruction,version,description:'测试条目',category:'自定义',
  preserve:[],change:[],variables:[],mode:'prompt',count:1,ratio:'3:4',identityStrategy:'inherit',
  sortOrder:0,createdAt:1,updatedAt:1,isDefault:false};
}

test('quick configuration reads an unused body recipe by exact name and revision, and freezes the same body and attachment roles through queue and submit',async()=>{
 const f=await fixture();
 try{
  const body=quickFixtureTemplate('body','user-body','大雷','这是大雷配方正文。明确不同的测试比例标记。');
  const sameNameDifferentKind=quickFixtureTemplate('generation','other-kind','大雷','生图库同名正文',2);
  await f.db.put('templates',body);
  await f.db.put('templates',sameNameDifferentKind);
  for(const id of ['identity-photo','unused-sample','unused-card-photo']){
   const blob=new Blob([id],{type:'image/png'});
   await f.db.saveAsset({id,kind:'source',name:id,width:1,height:1,mime:blob.type,size:blob.size,createdAt:1,
    tags:[],collection:'',favorite:false,blob,thumb:blob});
  }
  await f.db.put('cards',{id:'character1',name:'测试人物',tags:[],description:'测试人物',sourceIds:['identity-photo','unused-card-photo'],
   mainSourceId:'identity-photo',referenceAssetIds:['identity-photo'],versions:[],createdAt:1,updatedAt:1});
  f.prefs.quick.characterId='character1';
  const original=(await f.read()).draft;
  const draft={...original,sourceId:'unused-sample',inputs:{...original.inputs!,identity:true,
   parameters:[{id:'female_body',name:'女性身材参数库',text:'BODY01 原身材描述标记'},
    {id:'image_quality',name:'相机成像与画质',text:'保留既有画质参数标记'}]}};
  assert.equal((await f.drafts.save(draft,original)).saved,true);
  const before=await f.read();
  const adopted=await f.business.invoke('workbench',{query:'大雷'},f.context) as {selected:unknown[]};
  assert.deepEqual(adopted.selected,[]);
  const result=await f.business.invoke('quick_recipe',{name:'大雷V1'},f.context) as {status:string;recipe:{id:string;kind:string;revision:string}};
  assert.equal(result.status,'found');
  assert.equal(result.recipe.id,body.id);
  const detail=await f.business.invoke('read_object',result.recipe,f.context) as {detail:string;templateKind:string};
  assert.equal(detail.detail,body.instruction);
  assert.equal(detail.templateKind,'body');
  assert.equal((await f.business.invoke('quick_recipe',{kind:'body',name:'大雷v2'},f.context) as {status:string}).status,'missing');
  await assert.rejects(f.business.invoke('read_object',{...result.recipe,revision:'2'},f.context),/配方版本已变化/);
  for(const [tool,args] of [['quick_recipe',{kind:'body',name:'大雷V1'}],['read_object',result.recipe],
   ['prepare_task',{operation:'generate',recipeOverrides:{body:result.recipe}}]] as const)
   await assert.rejects(f.business.invoke(tool,args,{...f.context,allowWorkbench:false}),/感知/);
  await f.db.put('templates',{...body,id:'duplicate'});
  assert.equal((await f.business.invoke('quick_recipe',{kind:'body',name:'大雷v1'},f.context) as {status:string}).status,'ambiguous');
  await f.db.put('templates',{...body,id:'duplicate',deletedAt:2});
  await assert.rejects(f.preview('prepare_task',{operation:'generate',recipeOverrides:{body:{id:'deleted',revision:'1'}}}),/找不到可用的身材配方/);
  const id=await f.preview('prepare_task',{operation:'generate',count:1,recipeOverrides:{body:result.recipe}});
  const card=(await f.business.list(f.scope)).find(row=>row.id===id)!;
  const decision=JSON.parse(card.changes[0].after);
  assert.deepEqual(decision.本次临时配方,[{类型:'身材配方',名称:'大雷',编号:'user-body',版本:1}]);
  assert.match(decision.计划[0].提示词[0],/这是大雷配方正文。明确不同的测试比例标记。/);
  assert.match(decision.计划[0].提示词[0],/保留既有画质参数标记/);
  assert.doesNotMatch(decision.计划[0].提示词[0],/BODY01|原身材描述标记|生图库同名正文/);
  assert.deepEqual(decision.计划[0].附件.map((item:{编号:string;通道角色:string;用途:string})=>[item.编号,item.通道角色,item.用途]),
   [['identity-photo','identity','人物身份参考']]);
  assert.deepEqual(await f.read(),before);
  assert.deepEqual(await f.db.all('jobs'),[]);
  const receipt=await f.business.confirm(f.scope,id,['dispatch'],0);
  assert.equal(receipt.status,'recorded',receipt.blocked??'预检未入队');
  const [jobId]=receipt.receipt!.jobIds!;
  for(let i=0;i<100&&(await f.db.get('jobs',jobId))?.status!=='failed';i++)await wait(10);
  assert.equal(f.submissions.length,1);
  assert.deepEqual(f.submissions[0].images.map(item=>item.role),['identity']);
  assert.deepEqual(await Promise.all(f.uploads.map(blob=>blob.text())),['identity-photo']);
  assert.equal(f.submissions[0].prompt,decision.计划[0].提示词[0]);
  const job=await f.db.get('jobs',jobId);
  assert.equal(job?.snapshot.bodyTemplate?.instruction,body.instruction);
  assert.equal(job?.snapshot.inputs?.parameters?.some(block=>block.id==='female_body'),false);
  assert.equal(job?.nativeId,f.submissions[0].id);
  const statuses=await f.business.tasks(f.scope,id,f.context.rpc) as {id:string;status:string;error:string}[];
  assert.deepEqual(statuses.map(row=>[row.id,row.status,row.error]),[[jobId,'failed','离线通道边界，无模型调用']]);
  assert.deepEqual(await f.read(),before);
 }finally{await f.db.close();}
});

test('temporary image and reverse recipes share lookup, verified text, frozen submit and keep current configuration',async()=>{
 const f=await fixture();
 try{
  const image=quickFixtureTemplate('generation','recipe-v3','静物模板','生图库正文标记。',3);
  const reverse={...quickFixtureTemplate('reverse','reverse-v2','窗光反推','反推库正文，变量为{{陈设}}。',2),
   variables:[{key:'陈设',required:true,defaultValue:'反推模板的默认陈设'}]};
  for(const template of [image,reverse])await f.db.put('templates',template);
  const sample=new Blob(['reverse-source'],{type:'image/png'});
  await f.db.saveAsset({id:'sample',kind:'source',name:'当前样片',width:1,height:1,mime:sample.type,size:sample.size,createdAt:1,
   tags:[],collection:'',favorite:false,blob:sample,thumb:sample});
  const original=(await f.read()).draft;
  await f.drafts.save({...original,sourceId:'sample'},original);
  const before=await f.read();
  for(const [kind,template,operation] of [['generation',image,'generate'],['reverse',reverse,'reverse']] as const){
   const lookup=await f.business.invoke('quick_recipe',{kind,name:template.name+' · v'+template.version},f.context) as {status:string;recipe:{id:string;revision:string}};
   assert.equal(lookup.status,'found');
   assert.equal((await f.business.invoke('read_object',{kind:'template',id:lookup.recipe.id,revision:lookup.recipe.revision},f.context) as {detail:string}).detail,template.instruction);
   const id=await f.preview('prepare_task',{operation,count:1,recipeOverrides:{[kind]:lookup.recipe}});
   const candidate=(await f.business.list(f.scope)).find(row=>row.id===id)!;
   const expected=JSON.parse(candidate.changes[0].after).计划[0].提示词[0];
   assert.match(expected,kind==='reverse'?/反推模板的默认陈设/:/生图库正文标记/);
   const result=await f.business.confirm(f.scope,id,['dispatch'],0);
   assert.equal(result.status,'recorded',result.blocked??'预检未入队');
   const jobId=result.receipt!.jobIds![0];
   for(let i=0;i<100&&(await f.db.get('jobs',jobId))?.status!=='failed';i++)await wait(10);
   assert.equal(f.submissions.at(-1)?.prompt,expected);
  }
  assert.deepEqual(await f.read(),before);
 }finally{await f.db.close();}
});

test('recipe version is transactionally rechecked at confirmation and a duplicate queue rejection is distinguishable',async()=>{
 const f=await fixture();
 try{
  const body=quickFixtureTemplate('body','stable-body','测试身材','v1 正文');
  await f.db.put('templates',body);
  const ref={id:body.id,revision:'1'};
  const id=await f.preview('prepare_task',{operation:'generate',count:1,recipeOverrides:{body:ref}});
  await f.db.put('templates',{...body,version:2,instruction:'v2 正文'});
  const rejected=await f.business.confirm(f.scope,id,['dispatch'],0);
  assert.match(rejected.blocked??'',/任务未入队。配方或人物卡版本已变化/);
  assert.deepEqual(await f.db.all('jobs'),[]);
  assert.deepEqual(f.submissions,[]);
  const later=await f.preview('prepare_task',{operation:'generate',count:1});
  const {draft,prefs}=await f.read();
  const frozen=makeSnapshot({kind:'generate',provider:'codex',mode:'prompt',prompt:draft.prompt,inputs:draft.inputs,
   ratio:prefs.quick.ratio,count:1,batch:'variants'},[],[],prefs,[]);
  await f.db.put('jobs',{id:'existing',kind:'generate',status:'queued',stage:'原任务',snapshot:frozen,
   groupId:'existing-group',index:0,resultIds:[],createdAt:1,updatedAt:1});
  const duplicate=await f.business.confirm(f.scope,later,['dispatch'],0);
  assert.equal(duplicate.status,'rejected');
  assert.match(duplicate.blocked??'',/任务未入队。已有相同任务正在执行/);
  assert.deepEqual((await f.db.all('jobs')).map(job=>job.id),['existing']);
  assert.deepEqual(await f.read(),f.state);
 }finally{await f.db.close();}
});
