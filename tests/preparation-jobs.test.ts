import {preparationRecipe} from '../src/shared/preparation-recipe';
import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager} from '../src/background/jobs';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {NativeClient} from '../src/background/native';
import {snapshotReferences} from '../src/shared/domain';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close(){}});
(globalThis as any).OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<200;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('Expected state not reached');};
const deferred=()=>{let resolve!:(v:any)=>void;const promise=new Promise<any>(r=>resolve=r);return {promise,resolve};};
const done={state:'done',outputs:[{key:'out',mime:'image/png',size:PNG.length}]};
async function fixture(){const db=new Store('preparation-'+crypto.randomUUID());await db.seed();for(const id of ['source','face','old-board','old-white'])await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id]),thumb:new Blob(['thumb'])});await db.put('cards',{id:'card',name:'Original card',tags:[],description:'Frozen identity',sourceIds:['face'],mainSourceId:'face',versions:[],createdAt:1,updatedAt:1});return db;}
const mask={source:false,recipe:false,identity:true,decompose:false,white:false};
test('all final channels submit the selected whole recipe and fixed addition once after preparation, even when edited while queued',async()=>{
 for(const provider of ['codex','chatgpt','evolink'] as const){
  const db=await fixture(),calls:any[]=[],reverse=deferred();
  const prefs={...structuredClone(DEFAULT_PREFS),generationExtraPrompt:'冻结的固定附加词'};
  const recipe={...(await db.all('templates'))[0],id:'set-one',kind:'generation' as const,name:'第一套',instruction:'整套开始\n使用黑白胶片',version:3};
  await db.put('templates',recipe);
  const body=(await db.get('templates','body-natural'))!;
  const bridge={upload:async()=> 'reference',submit:async(...args:any[])=>{calls.push(args);},query:async(id:string)=>calls.find(c=>c[0]===id)?.[1]==='reverse'?reverse.promise:done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
  const manager=new JobManager(db,bridge,async()=>prefs,bridge,bridge);
  try{
   const jobs=await manager.prepare({kind:'generate',provider,sourceId:'source',prompt:'彩色，手持相机',inputs:{...mask,identity:false,recipe:true,bodyTemplateId:body.id,generationRecipeId:recipe.id,includePanelPrompt:true,useExtraPrompt:true}},['reverse','decompose','white'],true);
   const final=jobs.find(j=>j.kind==='generate')!;
   await db.put('templates',{...recipe,instruction:'后来编辑的正文',version:4});prefs.generationExtraPrompt='后来编辑的附加词';
   await db.put('templates',{...body,version:2,instruction:'后来编辑的身材'});
   reverse.resolve({state:'done',text:'反推生成的另一套配方'});await until(async()=>(await db.get('jobs',final.id))?.status==='done');
   const job=(await db.get('jobs',final.id))!,submitted=calls.find(c=>c[0]===job.nativeId);
   assert.equal(calls.length,4);assert.equal(job.snapshot.prompt,recipe.instruction);assert.equal(job.snapshot.generationRecipe?.version,3);
   for(const prompt of [submitted[2],job.effectivePrompt,(await db.all('creations')).find(c=>c.jobId===job.id)!.effectivePrompt]){
    assert.equal(prompt.split(body.instruction).length,2);assert.equal(job.snapshot.bodyTemplate?.version,1);
    assert.equal(prompt.split(recipe.instruction).length,2);assert.equal(prompt.split('冻结的固定附加词').length,2);
    assert.equal(prompt.split('彩色，手持相机').length,2);assert.match(prompt,/所选生图配方优先于主面板提示词/);
    assert.ok(prompt.indexOf('彩色，手持相机')<prompt.indexOf(recipe.instruction));assert.doesNotMatch(prompt,/反推生成的另一套配方|后来编辑/);
   }
   for(const c of calls.filter(c=>c!==submitted))assert.doesNotMatch(c[2],/整套开始|冻结的固定附加词|彩色，手持相机|身材模板|人物身材自然匀称/);
  }finally{reverse.resolve({state:'done',text:'已完成'});await db.close();}
 }
});

test('optional character excludes its images and instructions from every provider submission and saved creation',async()=>{
 for(const provider of ['codex','chatgpt','evolink'] as const)for(const kind of ['prompt','source','white','decompose'] as const){
  const db=await fixture(),calls:any[]=[],uploads:string[]=[];
  const connection={upload:async(b:Blob)=>{const key=await b.text();uploads.push(key);return key;},submit:async(...args:any[])=>{calls.push(args)},query:async()=>done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
  const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.preserveFrom={identity:['人物','发型'],reference:[]};
  const manager=new JobManager(db,connection,async()=>prefs,connection,connection);
  try{
   const id=kind==='white'?'old-white':kind==='decompose'?'old-board':kind==='source'?'source':undefined;
   const [job]=await manager.create({kind:'generate',provider,sourceId:'source',characterId:'card',prompt:kind==='prompt'?'蓝色立方体放在桌面上':'',inputs:{...mask,identity:false,source:kind==='source',recipe:kind==='prompt',white:kind==='white',decompose:kind==='decompose',whiteId:'old-white',decomposeId:'old-board'}});
   await until(async()=>(await db.get('jobs',job.id))?.status==='done');assert.equal(calls.length,1);assert.deepEqual(uploads,id?[id]:[]);assert.deepEqual(calls[0][3],id?[{key:id,role:'source'}]:[]);
   assert.match(calls[0][2],/本次不使用人物卡/);assert.doesNotMatch(calls[0][2],/Frozen identity|人物卡身份优先|严格取自第\d+张人物参考/);
   const [creation]=await db.all('creations');assert.equal(creation.snapshot.identity,undefined);assert.deepEqual(creation.snapshot.preserveFrom?.identity,[]);assert.deepEqual(creation.actualReferenceIds,id?[id]:[]);assert.deepEqual(prefs.quick.preserveFrom.identity,['人物','发型']);
  }finally{await db.close();}
 }
});

test('optional character oneclick carries no card from reverse through the completed final',async()=>{
 const db=await fixture(),calls:any[]=[],uploads:string[]=[];const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.preserveFrom={identity:['人物','发型'],reference:[]};
 const connection={upload:async(b:Blob)=>{const key=await b.text();uploads.push(key);return key;},submit:async(...args:any[])=>{calls.push(args)},query:async(id:string)=>calls.find(c=>c[0]===id)?.[1]==='reverse'?{state:'done',text:'桌面上的蓝色立方体'}:done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,connection,async()=>prefs);
 try{
  const jobs=await manager.prepare({kind:'generate',sourceId:'source',characterId:'card',inputs:{...mask,identity:false}},['reverse'],true);const final=jobs.find(job=>job.kind==='generate')!;
  await until(async()=>(await db.get('jobs',final.id))?.status==='done');assert.equal(calls.length,2);assert.deepEqual(uploads,['source']);assert.deepEqual(calls[1][3],[]);assert.match(calls[1][2],/桌面上的蓝色立方体/);
  for(const call of calls){assert.match(call[2],/本次不使用人物卡/);assert.doesNotMatch(call[2],/Frozen identity|人物卡待选择|已选人物卡/);}
  assert.equal((await db.get('jobs',final.id))!.snapshot.identity,undefined);assert.deepEqual((await db.all('creations'))[0].actualReferenceIds,[]);
 }finally{await db.close();}
});

test('ordinary imported images can be white or decompose references with empty recipe through all providers',async()=>{
 for(const provider of ['codex','chatgpt','evolink'] as const)for(const kind of ['white','decompose'] as const){
  const db=await fixture(),nativeCalls:any[]=[],webCalls:any[]=[],apiCalls:any[]=[];
  const connection=(calls:any[])=>({upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async()=>done,download:async()=>new Blob([PNG],{type:'image/png'})}) as unknown as NativeClient;
  const manager=new JobManager(db,connection(nativeCalls),async()=>DEFAULT_PREFS,connection(webCalls),connection(apiCalls));
  try{
   const id=kind==='white'?'old-white':'old-board';const [job]=await manager.create({kind:'generate',provider,sourceId:'source',characterId:'card',prompt:'',inputs:{...mask,recipe:true,[kind]:true,[`${kind}Id`]:id}});
   await until(async()=>(await db.get('jobs',job.id))?.status==='done');const calls=provider==='codex'?nativeCalls:provider==='chatgpt'?webCalls:apiCalls;assert.equal(calls.length,1);assert.equal(nativeCalls.length+webCalls.length+apiCalls.length,1);
   assert.equal(calls[0][1],'generate');assert.deepEqual(calls[0][3],[{key:id,role:'source'},{key:'face',role:'identity'}]);assert.match(calls[0][2],/成片要求：[\s\S]*单张真人摄影/);assert.doesNotMatch(calls[0][2],/画面配方：/);
   const completed=(await db.get('jobs',job.id))!;assert.equal(completed.resultIds.length,1);assert.match(completed.effectivePrompt!,/成片要求：/);
   const [creation]=await db.all('creations');assert.deepEqual(creation.actualReferenceIds,[id,'face']);assert.ok(await db.get('images',completed.resultIds[0]));
  }finally{await db.close();}
 }
});

test('oneclick without reverse waits for the chosen new image before submitting a promptless final',async()=>{
 for(const kind of ['white','decompose'] as const){
  const db=await fixture(),calls:any[]=[],wait=deferred();const prefs={...DEFAULT_PREFS,preparationPrompts:{white:'WHITE ONLY INSTRUCTION',decompose:'BOARD ONLY INSTRUCTION'}};
  const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async(id:string)=>id===calls[0]?.[0]?wait.promise:done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
  const manager=new JobManager(db,bridge,async()=>prefs);
  try{
   const jobs=await manager.prepare({kind:'generate',sourceId:'source',characterId:'card',prompt:'',inputs:{...mask,recipe:true}},[kind],true);const prep=jobs.find(j=>j.kind===kind)!,final=jobs.find(j=>j.kind==='generate')!;
   await until(async()=>calls.length===1);assert.equal((await db.get('jobs',final.id))?.nativeId,undefined);assert.deepEqual(final.dependencies,[{kind,jobId:prep.id}]);
   wait.resolve(done);await until(async()=>(await db.get('jobs',final.id))?.status==='done');assert.equal(calls.length,2);
   const saved=(await db.get('jobs',prep.id))!.resultIds[0],completed=(await db.get('jobs',final.id))!;assert.deepEqual(snapshotReferences(completed.snapshot),[saved,'face']);assert.equal(completed.dependenciesResolved,true);
   assert.match(calls[1][2],/成片要求：/);assert.doesNotMatch(calls[1][2],/WHITE ONLY INSTRUCTION|BOARD ONLY INSTRUCTION|画面配方：/);
  }finally{wait.resolve(done);await db.close();}
 }
});

test('all seven pure preparation combinations make exactly selected independent tasks from raw source only',async()=>{
 for(let bits=1;bits<8;bits++){
  const db=await fixture(),calls:any[]=[];const prefs:any=structuredClone(DEFAULT_PREFS);prefs.preparationPrompts={decompose:'CUSTOM BOARD',white:'CUSTOM WHITE'};
  const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async(id:string)=>calls.find(c=>c[0]===id)?.[1]==='reverse'?{state:'done',text:'new recipe'}:done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
  const manager:any=new JobManager(db,bridge,async()=>prefs);assert.equal(typeof manager.prepare,'function');
  const outputs=['reverse','decompose','white'].filter((_,i)=>bits&(1<<i));const jobs=await manager.prepare({kind:'generate',sourceId:'source',characterId:'missing',prompt:'OLD FINAL',count:6,modificationReferences:[{assetId:'missing',instruction:''}]},outputs,false);
  prefs.preparationPrompts.white='CHANGED';
  await until(async()=>(await db.all('jobs')).every(j=>j.status==='done'));assert.deepEqual(jobs.map((j:any)=>j.kind),outputs);assert.equal(calls.length,outputs.length);
  for(const job of await db.all('jobs')){assert.deepEqual(snapshotReferences(job.snapshot),['source']);assert.equal(job.snapshot.identity,undefined);assert.equal(job.snapshot.count,1);assert.equal(job.snapshot.preparation?.referencePolicy,'source-only');const call=calls.find(c=>c[0]===(job.nativeId??job.nativeReverseId));assert.deepEqual(call[3],[{key:'source',role:'source'}]);if(job.kind==='white'){assert.equal(call[4],'auto');assert.match(call[2],/CUSTOM WHITE/);assert.doesNotMatch(call[2],/CHANGED|OLD FINAL/);}if(job.kind==='decompose')assert.equal(call[4],'3:4');}
  assert.equal((await db.all('creations')).length,outputs.filter(o=>o!=='reverse').length);
  for(const job of await db.all('jobs'))if(job.kind==='white'||job.kind==='decompose'){
   assert.equal((await db.get('assets',job.resultIds[0]))?.collection,job.kind==='white'?'白模参考':'拆解参考');
  }
  await db.close();
 }
});
test('oneclick waits for all new results, replaces stale refs and freezes identity and defaults before any call',async()=>{
 const db=await fixture(),calls:any[]=[];const waits=new Map<string,ReturnType<typeof deferred>>();const prefs:any=structuredClone(DEFAULT_PREFS);prefs.preparationPrompts={decompose:'BOARD INSTRUCTION',white:'WHITE INSTRUCTION'};
 const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args);waits.set(args[0],deferred());},query:async(id:string)=>waits.get(id)!.promise,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const manager:any=new JobManager(db,bridge,async()=>prefs);assert.equal(typeof manager.prepare,'function');
 const req={kind:'generate',sourceId:'source',characterId:'card',prompt:'OLD RECIPE',count:2,inputs:{...mask,decomposeId:'old-board',whiteId:'old-white'}};
 const [a,b]=await Promise.all([manager.prepare(req,['reverse','decompose','white'],true),manager.prepare(req,['reverse','decompose','white'],true)]);assert.deepEqual(a.map((j:any)=>j.id),b.map((j:any)=>j.id));
 const finals=a.filter((j:any)=>j.kind==='generate');assert.equal(finals.length,2);assert.equal(finals[0].dependencies.length,3);
 await until(async()=>calls.length===3);assert.equal(calls.filter(c=>c[1]==='reverse').length,1);
 const card=(await db.get('cards','card'))!;await db.put('cards',{...card,name:'CHANGED CARD',description:'CHANGED DESC'});
 const prep=(await db.all('jobs')).filter(j=>j.kind!=='generate');
 for(const job of prep.filter(j=>j.kind!=='white'))waits.get((job.nativeId??job.nativeReverseId)!)!.resolve(job.kind==='reverse'?{state:'done',text:'FRESH RECIPE'}:done);
 await until(async()=>(await db.all('jobs')).filter(j=>j.status==='done').length===2);assert.equal(calls.length,3);
 const white=(await db.all('jobs')).find(j=>j.kind==='white')!;waits.get(white.nativeId!)!.resolve(done);
 await until(async()=>calls.length===5);
 await db.put('cards',card);const repeated=await manager.prepare(req,['reverse','decompose','white'],true);assert.deepEqual(repeated.map((j:any)=>j.id).sort(),a.map((j:any)=>j.id).sort());assert.equal((await db.all('jobs')).length,5);
 for(const final of (await db.all('jobs')).filter(j=>j.kind==='generate')){assert.equal(final.dependenciesResolved,true);assert.equal(final.snapshot.identity?.name,'Original card');assert.equal(final.snapshot.inputs?.recipe,true);assert.equal(final.snapshot.inputs?.decompose,true);assert.equal(final.snapshot.inputs?.white,true);const ids=snapshotReferences(final.snapshot);assert.equal(ids.length,3);assert(!ids.includes('source'));assert(!ids.includes('old-board'));assert(!ids.includes('old-white'));const call=calls.find(c=>c[0]===final.nativeId)!;assert.match(call[2],/FRESH RECIPE/);assert.doesNotMatch(call[2],/OLD RECIPE|BOARD INSTRUCTION|WHITE INSTRUCTION|CHANGED DESC/);assert.deepEqual(call[3].map((r:any)=>r.role),['source','source','identity']);waits.get(final.nativeId!)!.resolve(done);}
 await until(async()=>(await db.all('jobs')).every(j=>j.status==='done'));assert.equal((await db.all('creations')).length,4);await db.close();
});
for(const state of ['failed','cancelled','interrupted'] as const)test(`a ${state} preparation stops downstream explicitly without consuming previous images`,async()=>{
 const db=await fixture(),calls:any[]=[];const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async()=>({state,error:state==='interrupted'?'port disconnected':'known failure'}),cancel:async()=>({state:'cancelled'})} as unknown as NativeClient;
 const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS);assert.equal(typeof manager.prepare,'function');const jobs=await manager.prepare({kind:'generate',sourceId:'source',characterId:'card',inputs:{...mask,white:true,whiteId:'old-white'}},['white'],true);const final=jobs.find((j:any)=>j.kind==='generate');
 await until(async()=>(await db.get('jobs',final.id))?.status==='failed');const stopped=(await db.get('jobs',final.id))!;assert.match(stopped.error!,/白模/);assert.equal(stopped.nativeId,undefined);assert.equal(calls.length,1);assert.equal(stopped.snapshot.inputs?.whiteId,undefined);await assert.rejects(()=>manager.retry(final.id),/加工|白模|依赖/);assert.equal(calls.length,1);if(state==='interrupted'){const repeated=await manager.prepare({kind:'generate',sourceId:'source',characterId:'card',inputs:{...mask,white:true,whiteId:'old-white'}},['white'],true);assert.deepEqual(repeated.map((j:any)=>j.id).sort(),jobs.map((j:any)=>j.id).sort());assert.equal(calls.length,1);}await db.close();
});
test('invalid final image budget and missing refs reject the complete pipeline before creating preparation jobs',async()=>{
 const db=await fixture();const manager:any=new JobManager(db,{} as NativeClient,async()=>DEFAULT_PREFS);assert.equal(typeof manager.prepare,'function');
 await assert.rejects(()=>manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false},modificationReferences:Array.from({length:98},(_,i)=>({assetId:'m-'+i,instruction:'detail'}))},['decompose','white'],true),/99/);
 await assert.rejects(()=>manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false},modificationReferences:[{assetId:'missing',instruction:'detail'}]},['white'],true),/参考图片已丢失/);
 assert.equal((await db.all('jobs')).length,0);await db.close();
});

test('cancelling an uploading preparation stops its waiting final immediately without waiting for upload',async()=>{
 const db=await fixture(),upload=deferred(),calls:any[]=[];
 const bridge={upload:async()=>upload.promise,submit:async(...args:any[])=>{calls.push(args)},query:async()=>({state:'failed',error:'closed'})} as unknown as NativeClient;
 const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const jobs=await manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false}},['white'],true),prep=jobs.find((j:any)=>j.kind==='white'),final=jobs.find((j:any)=>j.kind==='generate');
 await until(async()=>(await db.get('jobs',prep.id))?.status==='loading');await manager.cancel(prep.id);
 try{await until(async()=>(await db.get('jobs',final.id))?.status==='failed');assert.equal(calls.length,0);}finally{upload.resolve('source');await new Promise(r=>setTimeout(r,30));await db.close();}
});
test('explicit retries reuse dependencies and concurrent final retries submit once after fresh result succeeds',async()=>{
 const db=await fixture(),calls:any[]=[];let prepFailed=true;const finalWait=deferred();
 const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async(id:string)=>{const call=calls.find(c=>c[0]===id);return call?.[2].includes('CUSTOM WHITE')?(prepFailed?{state:'failed',error:'known failure'}:done):finalWait.promise;},download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const prefs={...DEFAULT_PREFS,preparationPrompts:{white:'CUSTOM WHITE',decompose:'CUSTOM BOARD'}};
 const manager:any=new JobManager(db,bridge,async()=>prefs);const jobs=await manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false}},['white'],true),prep=jobs.find((j:any)=>j.kind==='white'),final=jobs.find((j:any)=>j.kind==='generate');
 await until(async()=>(await db.get('jobs',final.id))?.status==='failed');
 // The failed remote remains failed; only the explicit retry receives a new ID.
 const originalId=(await db.get('jobs',prep.id))!.nativeId!;const originalQuery=bridge.query;bridge.query=async(id:string)=>id===originalId?{state:'failed',error:'known failure'} as any:originalQuery(id);
 prepFailed=false;await manager.retry(prep.id);await until(async()=>(await db.get('jobs',prep.id))?.status==='done');assert.equal((await db.get('jobs',final.id))?.status,'failed');
 await Promise.all([manager.retry(final.id),manager.retry(final.id)]);await until(async()=>calls.length===3);await new Promise(r=>setTimeout(r,30));assert.equal(calls.length,3);const updated=(await db.get('jobs',final.id))!;assert.equal(updated.dependencies![0].jobId,prep.id);assert.equal(updated.snapshot.inputs!.whiteId,(await db.get('jobs',prep.id))!.resultIds[0]);finalWait.resolve(done);await until(async()=>(await db.get('jobs',final.id))?.status==='done');await db.close();
});
test('restart marks a waiting final stopped while preserving the submitted prep ID for reconciliation',async()=>{
 const db=await fixture();const prep:any={id:'recover-prep',groupId:'recover-group',kind:'white',status:'generating',stage:'working',snapshot:{mode:'reference',sourceId:'source',initialSourceId:'source',ratio:'auto',count:1,batch:'variants',prompt:'',variables:{},preserve:[],preparation:{kind:'white',instruction:'frozen',version:1,referencePolicy:'source-only'}},nativeId:'same-remote',index:0,createdAt:1,updatedAt:1,resultIds:[]};
 const final:any={...prep,id:'recover-final',kind:'generate',nativeId:undefined,status:'queued',snapshot:{...prep.snapshot,preparation:undefined,inputs:{...mask,identity:false,white:true}},dependencies:[{kind:'white',jobId:prep.id}],dependenciesResolved:false};await db.put('jobs',prep);await db.put('jobs',final);
 let submits=0;const bridge={upload:async(b:Blob)=>b.text(),submit:async()=>{submits++},query:async()=>done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 await manager.recover();assert.equal((await db.get('jobs',final.id))?.status,'failed');assert.equal((await db.get('jobs',prep.id))?.nativeId,'same-remote');await manager.reconcile(prep.id);assert.equal(submits,0);assert.equal((await db.get('jobs',prep.id))?.status,'done');assert.equal((await db.get('jobs',final.id))?.status,'failed');await manager.retry(final.id);await until(async()=>(await db.get('jobs',final.id))?.status==='done');assert.equal(submits,1);await db.close();
});
test('switching an unresolved final to another provider keeps dependency gating instead of sending missing refs',async()=>{
 const db=await fixture();let webSubmits=0;const bridge={upload:async()=>'',submit:async()=>{},query:async()=>({state:'failed',error:'known failure'})} as unknown as NativeClient;
 const web={...bridge,submit:async()=>{webSubmits++}} as unknown as NativeClient;const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS,web);
 const jobs=await manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false}},['white'],true),final=jobs.find((j:any)=>j.kind==='generate');await until(async()=>(await db.get('jobs',final.id))?.status==='failed');const [switched]=await manager.switchProvider(final.id,'chatgpt');
 assert.deepEqual(switched.dependencies,final.dependencies);await until(async()=>(await db.get('jobs',switched.id))?.status==='failed');assert.equal(webSubmits,0);await db.close();
});
test('switching a failed preparation retargets only unconsumed dependents and final retry uses its new saved image',async()=>{
 const db=await fixture();const finalWait=deferred();let normalSubmits=0,webSubmits=0;
 const bridge={upload:async(b:Blob)=>b.text(),submit:async()=>{normalSubmits++},query:async()=>normalSubmits===1?{state:'failed',error:'known failure'}:finalWait.promise,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const web={upload:async(b:Blob)=>b.text(),submit:async()=>{webSubmits++},query:async()=>done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS,web);
 const jobs=await manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false}},['white'],true),prep=jobs.find((j:any)=>j.kind==='white'),final=jobs.find((j:any)=>j.kind==='generate');await until(async()=>(await db.get('jobs',final.id))?.status==='failed');const [replacement]=await manager.switchProvider(prep.id,'chatgpt');
 await until(async()=>(await db.get('jobs',replacement.id))?.status==='done');assert.equal(webSubmits,1);assert.equal((await db.get('jobs',final.id))?.dependencies![0].jobId,replacement.id);assert.equal((await db.get('jobs',final.id))?.status,'failed');
 await manager.retry(final.id);await until(async()=>normalSubmits===2);assert.equal((await db.get('jobs',final.id))?.snapshot.inputs?.whiteId,(await db.get('jobs',replacement.id))?.resultIds[0]);finalWait.resolve(done);await until(async()=>(await db.get('jobs',final.id))?.status==='done');await db.close();
});
test('a cancellation begun before dependency binding cannot overwrite the newly bound snapshot',async()=>{
 const db=await fixture(),prepWait=deferred(),finalWait=deferred(),cancelRead=deferred(),releaseCancel=deferred();const calls:any[]=[];
 const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async(id:string)=>id===calls[0]?.[0]?prepWait.promise:finalWait.promise,cancel:async()=>{finalWait.resolve({state:'cancelled'});return {state:'cancelled'};},download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const jobs=await manager.prepare({kind:'generate',sourceId:'source',inputs:{...mask,identity:false}},['white'],true),prep=jobs.find((j:any)=>j.kind==='white'),final=jobs.find((j:any)=>j.kind==='generate');await until(async()=>calls.length===1);
 const get=db.get.bind(db);let hold=true;(db as any).get=async(table:string,id:string)=>{const value=await (get as any)(table,id);if(hold&&table==='jobs'&&id===final.id){hold=false;cancelRead.resolve(true);await releaseCancel.promise;}return value;};
 const cancelling=manager.cancel(final.id);await cancelRead.promise;prepWait.resolve(done);await until(async()=>(await db.get('jobs',prep.id))?.status==='done');await until(async()=>(await db.get('jobs',final.id))?.dependenciesResolved===true);releaseCancel.resolve(true);await cancelling;
 const stopped=(await db.get('jobs',final.id))!;try{assert.equal(stopped.dependenciesResolved,true);assert.equal(stopped.snapshot.inputs?.whiteId,(await db.get('jobs',prep.id))!.resultIds[0]);}finally{finalWait.resolve({state:'cancelled'});await new Promise(r=>setTimeout(r,30));await db.close();}
});
for(const kind of ['reverse','white'] as const)test(`reconciling invalid ${kind} output leaves a failed preparation and stops its final`,async()=>{
 const db=await fixture(),base:any={id:'invalid-'+kind,groupId:'invalid',kind,status:'interrupted',stage:'unknown',snapshot:{mode:'reference',sourceId:'source',initialSourceId:'source',ratio:'auto',count:1,batch:'variants',prompt:'',variables:{},preserve:[],preparation:{kind,instruction:'frozen',version:1,referencePolicy:'source-only'}},nativeId:kind==='white'?'remote':undefined,nativeReverseId:kind==='reverse'?'remote':undefined,index:0,createdAt:1,updatedAt:1,resultIds:[]};
 const final:any={...base,id:'invalid-final',kind:'generate',status:'queued',nativeId:undefined,nativeReverseId:undefined,snapshot:{...base.snapshot,preparation:undefined,inputs:{...mask,identity:false,white:kind==='white',recipe:kind==='reverse'}},dependencies:[{kind,jobId:base.id}],dependenciesResolved:false};await db.put('jobs',base);await db.put('jobs',final);
 const bridge={query:async()=>kind==='reverse'?{state:'done',text:'   '}:{state:'done',outputs:[{key:'bad',mime:'image/png',size:4}]},download:async()=>new Blob(['bad'],{type:'image/png'})} as unknown as NativeClient;const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 await manager.reconcile(base.id);await until(async()=>(await db.get('jobs',final.id))?.status==='failed');assert.equal((await db.get('jobs',base.id))?.status,'failed');await db.close();
});
test('repeated assets in different selected roles retain positional identity and source labels',async()=>{
 const db=await fixture(),calls:any[]=[];const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async()=>({state:'failed',error:'known failure'})} as unknown as NativeClient;const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const [job]=await manager.create({kind:'generate',sourceId:'source',characterId:'card',inputs:{source:true,recipe:false,identity:true,decompose:true,white:true,decomposeId:'face',whiteId:'source'},modificationReferences:[{assetId:'source',instruction:'detail'}]});await until(async()=>(await db.get('jobs',job.id))?.status==='failed');assert.deepEqual(calls[0][3],[{key:'source',role:'source'},{key:'face',role:'source'},{key:'source',role:'source'},{key:'face',role:'identity'},{key:'source',role:'source'}]);await db.close();
});
for(const action of ['retry','switch'] as const)test(`a confirmed invalid preparation output can explicitly ${action} without an orphaned active state`,async()=>{
 const db=await fixture(),calls:string[]=[];let firstId='';
 const bridge={upload:async(b:Blob)=>b.text(),submit:async(id:string)=>{calls.push(id);firstId||=id},query:async(id:string)=>({...done,outputs:[{key:id===firstId?'bad':'out',mime:'image/png',size:PNG.length}]}),download:async(output:any)=>output.key==='bad'?new Blob(['bad'],{type:'image/png'}):new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const web={...bridge,query:async()=>done} as unknown as NativeClient;const manager:any=new JobManager(db,bridge,async()=>DEFAULT_PREFS,web);const [prep]=await manager.prepare({kind:'generate',sourceId:'source'},['white'],false);await until(async()=>(await db.get('jobs',prep.id))?.status==='failed');
 let next=prep;if(action==='retry')await manager.retry(prep.id);else [next]=await manager.switchProvider(prep.id,'chatgpt');await until(async()=>(await db.get('jobs',next.id))?.status==='done');assert.equal(calls.length,2);assert.equal((await db.all('jobs')).some(j=>['queued','loading','generating','reversing'].includes(j.status)),false);await db.close();
});
test('recipe-disabled final series sends distinct shot instructions without leaked recipe text',async()=>{
 const db=await fixture(),calls:any[]=[];const bridge={upload:async(b:Blob)=>b.text(),submit:async(...args:any[])=>{calls.push(args)},query:async()=>({state:'failed',error:'known failure'})} as unknown as NativeClient;const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const jobs=await manager.create({kind:'generate',sourceId:'source',inputs:{...mask,source:true,identity:false},prompt:'PRIVATE RECIPE',count:3,batch:'series'});await until(async()=>(await db.all('jobs')).every(j=>j.status==='failed'));assert.equal(calls.length,3);for(const job of jobs){const current=(await db.get('jobs',job.id))!;const call=calls.find(c=>c[0]===current.nativeId);assert.match(call[2],new RegExp('组照第'+(job.index+1)+'/3张'));assert.doesNotMatch(call[2],/PRIVATE RECIPE/);}assert.equal(new Set(calls.map(c=>c[2])).size,3);await db.close();
});

test('structured reverse and silhouette use only the primary sample; all final channels receive ordered references for distinct people',async()=>{
 for(const provider of ['codex','chatgpt','evolink'] as const){
  const db=await fixture(),calls:{id:string;kind:string;prompt:string;images:{key:string;role:string}[]}[]=[];
  const primary=(await db.get('cards','card'))!;
  for(const id of ['extra-source','extra-board','extra-white','face-two','styling']){
   const asset=await db.asset('source');await db.saveAsset({...asset!,id,blob:new Blob([id])});
  }
  await db.put('cards',{...primary,id:'card-two',name:'乙',mainSourceId:'face-two',referenceAssetIds:['face-two'],sourceIds:['face-two']});
  const response=JSON.stringify({prompt:'两个人站在花园。',sections:[{label:'图像类型',value:'真人摄影'}],variant:'两人回望。'});
  const bridge={upload:(b:Blob)=>b.text(),submit:async(id:string,kind:string,prompt:string,images:{key:string;role:string}[])=>{calls.push({id,kind,prompt,images});},
   query:async(id:string)=>calls.find(c=>c.id===id)?.kind==='reverse'?{state:'done',text:response}:done,
   download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
  const manager=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),bridge,bridge);
  try{
   const jobs=await manager.prepare({kind:'generate',sourceId:'source',provider,reverseTemplateId:'reverse-visual-structure',characterId:'card',
    inputs:{source:true,recipe:true,identity:true,decompose:true,white:true,decomposeId:'old-board',whiteId:'old-white',
     extraSourceIds:['extra-source'],extraDecomposeIds:['extra-board'],extraWhiteIds:['extra-white'],additionalCardIds:['card-two'],
     otherReferences:[{name:'造型',enabled:true,assetIds:['styling']}] }},['reverse','sketch'],true);
   const result=jobs.find(j=>j.kind==='generate')!;
   await until(async()=> (await db.get('jobs',result.id))?.status==='done');
   const reverse=calls.find(c=>c.kind==='reverse')!,sketch=calls.find(c=>c.prompt.includes('黑白漫画轮廓线稿'))!,final=calls.find(c=>c.prompt.includes('多人同框'))!;
   assert.deepEqual(reverse.images.map(v=>v.key),['source']);assert.match(reverse.prompt,/只返回一个 JSON 对象/);
   assert.deepEqual(sketch.images.map(v=>v.key),['source']);assert.match(sketch.prompt,/不要骨架线/);
   const sketchJob=(await db.get('jobs',jobs.find(j=>j.kind==='sketch')!.id))!;
   assert.equal((await db.get('assets',sketchJob.resultIds[0]))?.collection,'线稿参考');
   const record=await db.get('jobs',jobs.find(j=>j.kind==='reverse')!.id);assert.equal(record?.reversePrompt,'两个人站在花园。');assert.equal(record.analysis?.sections[0].label,'图像类型');
   assert.deepEqual(final.images.slice(0,6).map(v=>v.key),['source','extra-source','old-board','extra-board','old-white','extra-white']);
   assert.deepEqual(final.images.map(v=>v.role),[...Array(7).fill('source'),'identity','identity','source']);
   assert.deepEqual(final.images.slice(-3).map(v=>v.key),['face','face-two','styling']);
   assert.match(final.prompt,/第10张图仅用于参考「造型」/);
   assert.match(final.prompt,/人物2「乙」/);assert.match(final.prompt,/两个人站在花园/);assert.doesNotMatch(final.prompt,/"sections"/);
  }finally{await db.close();}
 }
});

test('declared preparation stages execute on the registered adapter and reject stale or unknown plans before dispatch',async()=>{
 const db=await fixture();
 const prefs=structuredClone(DEFAULT_PREFS);
 const sent:string[]=[];
 const bridge={upload:async()=>'image',download:async()=>new Blob([PNG],{type:'image/png'}),
  submit:async(id:string,kind:string)=>{sent.push(kind);},
  query:async()=>({...done,text:'合成反推正文'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>prefs);
 try{
  const request={kind:'generate' as const,provider:'codex' as const,sourceId:'source',reverseTemplateId:'reverse-photo'};
  const outputs=['reverse','sketch'] as const;
  const declaration=await preparationRecipe([...outputs],false,request.reverseTemplateId,await db.all('templates'),prefs);
  for(const invalid of [{...declaration,adapter:'unknown'},{...declaration,steps:[]}]){
   await assert.rejects(manager.prepare(request,[...outputs],false,undefined,invalid),/配方/);
  }
  const template=(await db.get('templates','reverse-photo'))!;
  await db.put('templates',{...template,name:template.name+'（同修订更名）'});
  await assert.rejects(manager.prepare(request,[...outputs],false,undefined,declaration),/配方/);
  await db.put('templates',{...template,version:template.version+1});
  await assert.rejects(manager.prepare(request,[...outputs],false,undefined,declaration),/配方/);
  assert.deepEqual(await db.all('jobs'),[]);assert.deepEqual(sent,[]);
  const fresh=await preparationRecipe([...outputs],false,request.reverseTemplateId,await db.all('templates'),prefs);
  const jobs=await manager.prepare(request,[...outputs],false,undefined,fresh);
  assert.equal(jobs.length,2);for(const j of jobs)assert.deepEqual(j.snapshot.preparationRecipe,fresh);
  await until(async()=>(await db.all('jobs')).every(j=>j.status==='done'));
  assert.deepEqual(sent.sort(),['generate','reverse']);
 }finally{await db.close();}
});

test('reviewed preparation freezes only the selected model overrides and consumes the exact saved revision',async()=>{
 const db=await fixture(),prefs=structuredClone(DEFAULT_PREFS);
 await db.mutate('images','source',row=>({...row!,blob:new Blob([PNG],{type:'image/png'})}));
 const gpt={model:'gpt-image-2',resolution:'4K',quality:'high'} as const;
 const seed={model:'doubao-seedream-4.5',resolution:'2K',quality:'low'} as const;
 const base=(await db.get('templates','reverse-photo'))!;
 const recipe={...base,id:'model-set',kind:'generation' as const,version:2,preparationRoutes:{default:seed,stages:{white:gpt}}};
 await db.put('templates',recipe);
 prefs.functionDefaults={revision:5,images:{sketch:gpt}};
 const calls:unknown[][]=[];
 const bridge={upload:async()=>'image',download:async()=>new Blob([PNG],{type:'image/png'}),
   submit:async(...args:unknown[])=>{calls.push(args);},query:async()=>done} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>prefs,bridge,bridge);
 const q={kind:'generate' as const,sourceId:'source',provider:'evolink' as const};
 const stages=['decompose','white','sketch'] as const;
 const routing={recipe:{id:recipe.id,version:2},stages:{sketch:{...gpt,resolution:'2K' as const}}};
 const preview=(routes:unknown,request=q)=>manager.previewPreparation(request,[...stages],false,routes);
 try{
  const basis=structuredClone(prefs);
  const reverse={...q,reverseTemplateId:'reverse-visual-structure',variables:{'精度':'高','变体':''}};
  await assert.rejects(manager.previewPreparation({...reverse,evolink:gpt},['reverse'],false,{}),/图片模型/);
  const summary=await manager.previewPreparation(reverse,['reverse'],false,{});
  assert.equal(summary.rows[0].output,'prompt+sections');
  assert.deepEqual(summary.rows[0].variables?.map(v=>[v.key,v.value,v.from]),[['精度','高','explicit'],['变体','','explicit']]);
  const defaults=await manager.previewPreparation({...reverse,variables:undefined},['reverse'],false,{});
  assert.deepEqual(defaults.rows[0].variables?.map(v=>v.from),['default','default']);
  const inherited=await preview({});
  assert.deepEqual(inherited.rows.map(r=>r.binding?.level),['capability-default','capability-default','function-default']);
  await assert.rejects(preview(routing),/2000/);
  prefs.preparationPrompts={...prefs.preparationPrompts!,decompose:'提取服装细节'};
  basis.preparationPrompts=structuredClone(prefs.preparationPrompts);
  const plan=await preview(routing);
  assert.deepEqual(plan.rows.map(r=>r.binding?.level),['recipe','recipe-stage','explicit-stage']);
  assert.equal((await preview(routing)).previewDigest,plan.previewDigest);
  for(const invalid of [{stages:{generate:gpt}},{recipe:{id:recipe.id,version:1}},{stages:{white:{...gpt,apiKey:'test'}}},
    {stages:{reverse:gpt}},{stages:{white:{...gpt,model:'doubao-seedream-5.5'}}}]){
    await assert.rejects(preview(invalid));
  }
  await assert.rejects(manager.previewPreparation({...q,variables:{undeclared:'x'}},[...stages],false,{}),/变量/);
  await assert.rejects(manager.previewPreparation({...q,provider:'codex'},[...stages],false,routing),/通道/);
  await assert.rejects(manager.previewPreparation({...q,evolink:seed},[...stages],false,routing),/明确选择/);
  await db.put('templates',{...recipe,version:3});
  await assert.rejects(manager.prepare(q,[...stages],false,undefined,plan.declaration,{operationId:"test-intent",routing,previewDigest:plan.previewDigest}),/变化/);
  await db.put('templates',recipe);
  await assert.rejects(manager.prepare(q,[...stages],false,undefined,plan.declaration,{operationId:"test-intent",routing:{},previewDigest:plan.previewDigest}),/预检/);
  assert.deepEqual(await db.all('jobs'),[]);assert.deepEqual(calls,[]);assert.deepEqual(prefs,basis);
  const jobs=await manager.prepare(q,[...stages],false,undefined,plan.declaration,{operationId:"test-intent",routing,previewDigest:plan.previewDigest});
  await db.put('templates',{...recipe,version:3,preparationRoutes:{default:gpt}});
  await until(async()=>(await db.all('jobs')).every(j=>['failed','done','interrupted'].includes(j.status)));
  assert.deepEqual((await db.all('jobs')).map(j=>j.error).filter(Boolean),[]);
  assert.equal(calls.length,3);
  for(const job of jobs){
   const stored=(await db.get('jobs',job.id))!;
   const row=plan.rows.find(r=>r.stage===job.kind)!;
   assert.deepEqual(stored.snapshot.functionBinding,row.binding);
   assert.deepEqual(calls.find(args=>args[0]===stored.nativeId)?.[5],row.options);
  }
  const reopened=new JobManager(db,bridge,async()=>prefs,bridge,bridge);
  assert.deepEqual((await reopened.preparationReceipt('test-intent'))?.jobIds,jobs.map(j=>j.id));
  const replay=await reopened.prepare(q,[...stages],false,undefined,plan.declaration,{operationId:'test-intent',routing,previewDigest:plan.previewDigest});
  assert.deepEqual(replay.map(j=>j.id),jobs.map(j=>j.id));
  await assert.rejects(reopened.prepare(q,['white'],false,undefined,plan.declaration,{operationId:'test-intent',routing,previewDigest:plan.previewDigest}),/不同/);
  assert.equal((await db.all('jobs')).length,3);assert.equal(calls.length,3);
  assert.deepEqual(prefs,basis);
 }finally{await db.close();}
});

test('registered preparation uses real dependency job IDs, frozen output types and a durable operation receipt',async()=>{
 const db=await fixture(),calls:any[]=[];
 const bridge={upload:async()=> 'reference',submit:async(...args:any[])=>{calls.push(args);},query:async(id:string)=>calls.find(c=>c[0]===id)?.[1]==='reverse'?{state:'done',text:'合成输出'}:done,download:async()=>new Blob([PNG],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),bridge,bridge);
 const base=(await db.get('templates','reverse-photo'))!;
 const typed={...base,id:'typed-reverse',instruction:'count={{count}} enabled={{enabled}}',variables:[
  {key:'count',type:'integer' as const,required:true,defaultValue:'1'},
  {key:'enabled',type:'boolean' as const,required:true,defaultValue:'true'}]};
 await db.put('templates',typed);
 const request={kind:'generate' as const,sourceId:'source',provider:'codex' as const,reverseTemplateId:typed.id,
  variables:{count:0,enabled:false},inputs:{...mask,identity:false,recipe:true}};
 try{
  await db.put('images',{id:'source',blob:new Blob([PNG],{type:'image/png'}),thumb:new Blob([PNG],{type:'image/png'})});
  const outputs=['reverse','white'] as const;
  const preflight=await manager.previewPreparation(request,[...outputs],true,{},true);
  const graph=preflight.registeredFlow!;
  assert.deepEqual(preflight.rows[0].variables?.map(v=>[v.key,v.value,v.from]),[['count',0,'explicit'],['enabled',false,'explicit']]);
  assert.deepEqual(graph.variables.map(v=>[v.type,v.default]),[['integer',1],['boolean',true]]);
  await assert.rejects(manager.previewPreparation({...request,variables:{...request.variables,count:0.5}},[...outputs],true,{},true),/变量/);
  assert.deepEqual(graph.flow.steps.map(s=>s.stepId),['reverse','white','generate']);
  const input={operationId:'registered-job',previewDigest:preflight.previewDigest,routing:{},registeredFlow:graph};
  for(const mutation of [(g:typeof graph)=>{g.flow.steps[0].outputs[0].type='image';},(g:typeof graph)=>{g.flow.steps[2].dependsOn=[];},(g:typeof graph)=>{g.flow.steps[0].dependsOn=['reverse'];}]){
   const changed=structuredClone(graph);mutation(changed);
   await assert.rejects(manager.prepare(request,[...outputs],true,undefined,preflight.declaration,{...input,registeredFlow:changed}));
   assert.equal(await manager.preparationReceipt(input.operationId),undefined);
  }
  const image=(await db.get('images','source'))!;
  await db.put('images',{...image,blob:new Blob([PNG,'changed'],{type:'image/png'})});
  await assert.rejects(manager.prepare(request,[...outputs],true,undefined,preflight.declaration,input),/变化/);
  assert.deepEqual(await db.all('jobs'),[]);assert.deepEqual(calls,[]);
  await db.put('images',image);
  const jobs=await manager.prepare(request,[...outputs],true,undefined,preflight.declaration,input);
  const reverse=jobs.find(j=>j.kind==='reverse')!;
  assert.deepEqual(reverse.snapshot.typedVariables?.map(v=>v.value),[0,false]);
  assert.match(reverse.snapshot.preparation!.instruction,/count=0 enabled=false/);
  const final=jobs.find(j=>j.kind==='generate')!;
  assert.deepEqual(final.dependencies?.map(d=>d.jobId),jobs.filter(j=>j.kind!=='generate').map(j=>j.id));
  await until(async()=>(await db.get('jobs',final.id))?.status==='done');
  assert.deepEqual((await db.get('jobs',final.id))?.snapshot.registeredPreparation,graph);
  const reopened=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),bridge,bridge);
  assert.deepEqual((await reopened.preparationReceipt(input.operationId))?.jobIds,jobs.map(j=>j.id));
  assert.deepEqual((await reopened.prepare(request,[...outputs],true,undefined,preflight.declaration,input)).map(j=>j.id),jobs.map(j=>j.id));
  assert.equal(calls.length,jobs.length);
 }finally{await db.close();}
});
