import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {store} from '../src/background/store';
import {native} from '../src/background/native';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';
const local:any={prefs:structuredClone(DEFAULT_PREFS)},session:any={};let listener:any,captureReply:any;const events:any[]=[];
const storage=(data:any)=>({get:async(key:string|string[])=>Object.fromEntries((Array.isArray(key)?key:[key]).map(k=>[k,structuredClone(data[k])])),set:async(p:any)=>Object.assign(data,structuredClone(p)),remove:async(key:string)=>{delete data[key];}});
(globalThis as any).chrome={windows:{getAll:async()=>[]},runtime:{id:'testextension',getURL:(p:string)=>'chrome-extension://testextension/'+p,getManifest:()=>({version:'test'}),sendMessage:async(m:any)=>{events.push(m);return m.event==='quick-capture-settings'?structuredClone(captureReply):undefined},onMessage:{addListener:(f:any)=>listener=f}},storage:{local:storage(local),session:storage(session)},tabs:{query:async()=>[],sendMessage:async()=>{},onRemoved:{addListener:()=>{}},onActivated:{addListener:()=>{}},onUpdated:{addListener:()=>{}}},action:{onClicked:{addListener:()=>{}}}};
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close(){}});(globalThis as any).OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
native.upload=async()=>await new Promise<string>(()=>{});
await import('../src/background/index');
const page={id:'testextension',url:'https://example.test',frameId:0,tab:{id:200,url:'https://example.test'}};
const send=(op:string,p:any={},s:any={id:'testextension',url:'chrome-extension://testextension/index.html',frameId:0})=>new Promise<any>(resolve=>listener({portraitStudio:1,op,...p},s,resolve));
async function selectFailedWhite(sourceId:string|undefined,jobId:string){
 assert.ok(sourceId,'该加工任务应有实际来源');
 // A source change intentionally clears earlier preparation bindings.
 assert.equal((await send('draft.save',{sourceId,prompt:'manual'})).ok,true);
 assert.equal((await send('draft.save',{...local.draft,preparationJobs:{white:jobId}})).ok,true);
 assert.equal(local.draft.preparationJobs?.white,jobId);
}
test('hover preparation uses reverse controls and ignores invalid generation-only refs',async()=>{
 captureReply={portraitStudio:1,quickCapture:true,ok:true,settings:{outputs:['white'],inputs:{source:false,recipe:true,identity:false,decompose:true,white:true,decomposeId:'old',whiteId:'old'},modificationReferences:[{assetId:'missing',instruction:''}]}};
 const before=new Set((await store.all('jobs')).map(j=>j.id));const response=await send('content.capture',{action:'prepare',outputs:['decompose'],workbenchAvailable:true,dataUrl:'data:image/png;base64,'+PNG},page);assert.equal(response.ok,true);const jobs=(await store.all('jobs')).filter(j=>!before.has(j.id));assert.equal(jobs.length,1);assert.equal(jobs[0].kind,'decompose');assert.equal(events.filter(e=>e.event==='quick-capture-settings').at(-1).kind,'reverse');assert.equal(jobs[0].snapshot.inputs,undefined);assert.deepEqual(local.draft.preparationJobs,{decompose:jobs[0].id});
});
test('hover pipeline strips old derived IDs and recipe and freezes live controls before image download',async()=>{
 await store.saveAsset({id:'face',kind:'source',name:'face',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['face']),thumb:new Blob(['face'])});await store.put('cards',{id:'card',name:'before',tags:[],description:'before',sourceIds:['face'],mainSourceId:'face',versions:[],createdAt:1,updatedAt:1});
 captureReply={portraitStudio:1,quickCapture:true,ok:true,settings:{characterId:'card',inputs:{source:false,recipe:true,identity:true,decompose:false,white:true,decomposeId:'old-board',whiteId:'old-white'},prompt:'OLD RECIPE',outputs:['reverse'],count:1}};
 let release!:(r:Response)=>void,hit!:()=>void;const started=new Promise<void>(r=>hit=r),oldFetch=globalThis.fetch;globalThis.fetch=(async()=>{hit();return new Promise<Response>(r=>release=r);}) as typeof fetch;
 const before=new Set((await store.all('jobs')).map(j=>j.id));const pending=send('content.capture',{action:'pipeline',outputs:['white'],workbenchAvailable:true,url:'https://example.test/image.png'},page);
 await started;const card=(await store.get('cards','card'))!;await store.put('cards',{...card,name:'after',description:'after'});release(new Response(new Blob([Buffer.from(PNG,'base64')],{type:'image/png'}),{headers:{'content-type':'image/png'}}));const response=await pending;globalThis.fetch=oldFetch;assert.equal(response.ok,true);
 const jobs=(await store.all('jobs')).filter(j=>!before.has(j.id));assert.equal(jobs.length,2);const final=jobs.find(j=>j.kind==='generate')!;assert.equal(final.snapshot.identity?.name,'before');assert.equal(final.snapshot.inputs?.recipe,false);assert.equal(final.snapshot.inputs?.whiteId,undefined);assert.equal(final.snapshot.inputs?.decomposeId,undefined);assert.equal(final.snapshot.prompt,'');assert.equal(events.filter(e=>e.event==='quick-capture-settings').at(-1).kind,'quick');assert.equal(local.draft.preparationJobs.white,jobs.find(j=>j.kind==='white')!.id);
});
test('hover one-click freezes the one selected whole recipe and the checked extra for the final image',async()=>{
 const recipe={...DEFAULT_TEMPLATES[0],id:'hover-scene',kind:'generation' as const,name:'网页整套',instruction:'暮色海边的整套画面',version:3,isDefault:false};
 await store.put('templates',recipe);
 const originalPrefs=structuredClone(local.prefs),previousReply=captureReply;
 try{
  local.prefs={...originalPrefs,generationExtraPrompt:'保留纸面纹理'};
  captureReply={portraitStudio:1,quickCapture:true,ok:true,settings:{inputs:{source:false,recipe:true,identity:false,decompose:false,white:false,generationRecipeId:recipe.id,useExtraPrompt:true,includePanelPrompt:true},panelPrompt:'眼平机位',prompt:'旧的手写草稿',count:1}};
  const before=new Set((await store.all('jobs')).map(j=>j.id));
  const response=await send('content.capture',{action:'pipeline',outputs:['reverse'],workbenchAvailable:true,dataUrl:'data:image/png;base64,'+PNG},page);
  assert.equal(response.ok,true,response.error);
  const recent=(await store.all('jobs')).filter(j=>!before.has(j.id));
  const final=recent.find(j=>j.kind==='generate')!.snapshot,reverse=recent.find(j=>j.kind==='reverse')!.snapshot;
  assert.deepEqual(final.generationRecipe,{id:recipe.id,name:recipe.name,version:3});
  assert.equal(final.prompt,recipe.instruction);
  assert.equal(final.panelPrompt,'眼平机位');assert.equal(reverse.panelPrompt,undefined);
  assert.equal(final.generationExtraPrompt,'保留纸面纹理');
  assert.equal(reverse.generationRecipe,undefined);
  assert.equal(reverse.generationExtraPrompt,undefined);
 }finally{local.prefs=originalPrefs;captureReply=previousReply;}
});
test('job.prepare is extension-only and selected derived images protect assets from purge',async()=>{
 const source=(await store.all('assets')).find(a=>a.id!=='face')!;
 const response=await send('job.prepare',{request:{kind:'generate',sourceId:source.id},outputs:['white'],generateAfter:false});assert.equal(response.ok,true);assert.equal(response.data[0].kind,'white');assert.equal((await send('job.prepare',{request:{kind:'generate',sourceId:source.id},outputs:['white'],generateAfter:false},page)).ok,false);
 await store.saveAsset({id:'derived-only',kind:'result',name:'white',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['x'])});
 // Switching samples clears old preparation bindings. Select the sample first, then bind this result.
 assert.equal((await send('draft.save',{sourceId:source.id})).ok,true);
 const saved=await send('draft.save',{sourceId:source.id,inputs:{source:false,recipe:false,identity:false,decompose:false,white:true,whiteId:'derived-only'}});
 assert.equal(saved.ok,true);assert.equal(local.draft.inputs.whiteId,'derived-only');
 assert.equal((await send('asset.update',{ids:['derived-only'],patch:{deletedAt:2}})).ok,true);
 const purge=await send('asset.purge',{id:'derived-only'});assert.equal(purge.ok,false);assert.match(purge.error,/引用/);
});
test('regenerating a saved preparation retains its preparation job kind and original raw source',async()=>{
 const prep=(await store.all('jobs')).find(j=>j.kind==='white')!;
 await store.put('creations',{id:'white-creation',assetId:'derived-only',jobId:prep.id,createdAt:1,prompt:'',snapshot:prep.snapshot,actualReferenceIds:[prep.snapshot.sourceId!]});
 const response=await send('job.regenerate',{creationId:'white-creation'});assert.equal(response.ok,true);assert.equal(response.data[0].kind,'white');assert.equal(response.data[0].snapshot.sourceId,prep.snapshot.sourceId);
});
test('pending durable dependencies protect prepared outputs before final snapshot binding',async()=>{
 const prep=(await store.all('jobs')).find(j=>j.kind==='white')!;await store.saveAsset({id:'unbound-result',kind:'result',name:'white',mime:'image/png',width:1,height:1,size:1,createdAt:1,deletedAt:2,favorite:false,tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['x'])});
 await store.put('jobs',{...prep,id:'protected-prep',status:'done',resultIds:['unbound-result']});await store.put('jobs',{...prep,id:'protected-final',kind:'generate',status:'failed',dependencies:[{kind:'white',jobId:'protected-prep'}],dependenciesResolved:false,snapshot:{...prep.snapshot,preparation:undefined,inputs:{source:false,recipe:false,identity:false,decompose:false,white:true}},resultIds:[]});
 const response=await send('asset.purge',{id:'unbound-result'});assert.equal(response.ok,false);assert.match(response.error,/引用/);
});
test('draft RPC persists reverse prompt provenance and capture retains untagged manual text',async()=>{
 const previous=await store.asset('face');assert.ok(previous);
 await store.saveAsset({...previous,id:'old-manual'});
 assert.equal((await send('draft.save',{sourceId:'old-manual',prompt:'MY MANUAL RECIPE'})).ok,true);const response=await send('asset.add',{dataUrl:'data:image/png;base64,'+PNG});assert.equal(response.ok,true);assert.equal(local.draft.prompt,'MY MANUAL RECIPE');
 await send('draft.save',{sourceId:response.data.id,prompt:'AUTO RECIPE',promptSourceId:response.data.id});assert.equal(local.draft.promptSourceId,response.data.id);
});
test('prepare RPC persists the exact returned image jobs against the unchanged current draft',async()=>{
 const source=(await store.all('assets')).find(a=>a.id!=='face'&&a.id!=='derived-only'&&a.id!=='unbound-result')!;await send('draft.save',{sourceId:source.id,prompt:'keep manual'});
 const response=await send('job.prepare',{request:{kind:'generate',sourceId:source.id,forceNew:true},outputs:['decompose','white'],generateAfter:false});assert.equal(response.ok,true);assert.deepEqual(local.draft.preparationJobs,{decompose:response.data.find((j:any)=>j.kind==='decompose').id,white:response.data.find((j:any)=>j.kind==='white').id});assert.equal(local.draft.prompt,'keep manual');
 const before=structuredClone(local.draft);await send('draft.save',{...before,preparationJobs:{white:'manual-binding'}});assert.equal(local.draft.preparationJobs.white,'manual-binding');
});
test('prepare RPC cannot overwrite a draft edited while the batch is being recorded',async()=>{
 const sourceId=local.draft.sourceId;await send('draft.save',{sourceId,prompt:'before create',preparationJobs:{white:'keep-binding'}});
 const write=store.write.bind(store);let release!:()=>void,hit!:()=>void;const started=new Promise<void>(r=>hit=r),blocked=new Promise<void>(r=>release=r);let hold=true;
 store.write=async operations=>{if(hold&&operations.some(op=>'value'in op&&op.table==='jobs'&&(op.value as any)?.kind==='white')){hold=false;hit();await blocked;}return write(operations);};
 try{const pending=send('job.prepare',{request:{kind:'generate',sourceId,forceNew:true},outputs:['white'],generateAfter:false});await started;await send('draft.save',{sourceId,prompt:'edited during create',preparationJobs:{white:'keep-binding'}});release();const response=await pending;assert.equal(response.ok,true);assert.equal(local.draft.prompt,'edited during create');assert.deepEqual(local.draft.preparationJobs,{white:'keep-binding'});}finally{release();store.write=write;}
});

test('switchProvider rebinds only the exact failed preparation selected by the unchanged draft',async()=>{
 const prep=(await store.all('jobs')).find(j=>j.kind==='white')!;const failed={...prep,id:'switch-white',status:'failed' as const,nativeId:undefined,nativeReverseId:undefined,snapshot:{...prep.snapshot,provider:'chatgpt' as const}};await store.put('jobs',failed);
 await selectFailedWhite(failed.snapshot.sourceId,failed.id);
 const response=await send('job.switchProvider',{id:failed.id,provider:'codex'});assert.equal(response.ok,true);assert.equal(local.draft.preparationJobs.white,response.data[0].id);assert.equal(local.draft.prompt,'manual');
 const other={...failed,id:'unselected-white'};await store.put('jobs',other);const before=structuredClone(local.draft);
 const unselected=await send('job.switchProvider',{id:other.id,provider:'codex'});assert.equal(unselected.ok,true);assert.deepEqual(local.draft,before);
});

test('switchProvider cannot replace a reference manually changed during the retry request',async()=>{
 const prep=(await store.all('jobs')).find(j=>j.kind==='white')!;
 const other=await store.asset('face');assert.ok(other);await store.saveAsset({...other,id:'another-source'});
 for(const changeSource of [false,true]){
  const failed={...prep,id:`racing-white-${changeSource}`,status:'failed' as const,nativeId:undefined,nativeReverseId:undefined,snapshot:{...prep.snapshot,provider:'chatgpt' as const}};await store.put('jobs',failed);
  await selectFailedWhite(failed.snapshot.sourceId,failed.id);
  const write=store.write.bind(store);let release!:()=>void,hit!:()=>void;const started=new Promise<void>(r=>hit=r),blocked=new Promise<void>(r=>release=r);
  store.write=async operations=>{if(operations.some(op=>'value'in op&&op.table==='jobs'&&(op.value as any)?.retryOf===failed.id)){hit();await blocked;}return write(operations);};
  try{
   const pending=send('job.switchProvider',{id:failed.id,provider:'codex'});await started;
   await send('draft.save',{sourceId:changeSource?'another-source':failed.snapshot.sourceId,prompt:'edited during retry',preparationJobs:{white:'manual-new-binding'}});const changed=structuredClone(local.draft);
   release();assert.equal((await pending).ok,true);assert.deepEqual(local.draft,changed);
  }finally{release();store.write=write;}
 }
});

test('reviewed workbench preparation binds its actual reference and stale same-image approval cannot enqueue',async()=>{
 const sender={id:'testextension',url:'chrome-extension://testextension/index.html?standalone=1',frameId:0,
  documentId:'registered-stage-view',tab:{id:201,windowId:12}};
 const image=await send('asset.add',{dataUrl:'data:image/png;base64,'+PNG,name:'登记阶段样片'});
 assert.equal(image.ok,true);
 const sourceId=image.data.id;
 const read=()=>send('state',{},sender).then(result=>result.data);
 const first=await read();
 const request={kind:'generate',sourceId,forceNew:true};
 const options={request,outputs:['white'],generateAfter:false,routing:{},registeredFlow:true};
 const review=async(expectedReferenceVersion:string)=>{
  const preview=await send('job.previewPreparation',{...options,expectedReferenceVersion},sender);
  assert.equal(preview.ok,true,preview.error);
  return {request,outputs:options.outputs,generateAfter:false,routing:{},declaration:preview.data.declaration,
   previewDigest:preview.data.previewDigest,registeredFlow:preview.data.registeredFlow,expectedReferenceVersion,expectedCharacter:''};
 };
 const stale=await review(first.referenceDraftVersion);
 assert.equal((await send('draft.save',{sourceId,prompt:'新手稿'})).ok,true);
 const baseline=await store.all('jobs');
 const rejected=await send('job.prepare',{...stale,operationId:'old-reviewed-draft'},sender);
 assert.equal(rejected.ok,false);assert.equal(rejected.errorCode,'PREPARATION_REJECTED');
 assert.deepEqual(await store.all('jobs'),baseline);
 assert.equal((await send('job.checkPreparation',{operationId:'old-reviewed-draft'},sender)).data,null);
 const fresh=await review((await read()).referenceDraftVersion);
 const command={...fresh,operationId:'new-reviewed-draft'};
 const created=await send('job.prepare',command,sender);
 assert.equal(created.ok,true,created.error);
 const [job]=created.data;
 assert.equal((await read()).draft.preparationJobs.white,job.id);
 assert.equal((await send('draft.save',{sourceId,prompt:'后续手稿',preparationJobs:{white:'newer-binding'}})).ok,true);
 const replay=await send('job.prepare',command,sender);
 assert.equal(replay.ok,true,replay.error);
 assert.equal(replay.data[0].id,job.id);
 assert.equal((await read()).draft.preparationJobs.white,'newer-binding');
 assert.deepEqual((await send('job.checkPreparation',{operationId:command.operationId},sender)).data.jobIds,[job.id]);
});

test('three-view confirmation keeps the selected version and requires live ordinary image bytes',async()=>{
 const base=(await store.asset('face'))!;
 await store.saveAsset({...base,id:'g1-portrait-candidate',kind:'portrait'});
 const version={id:'g1-portrait-v1',assetId:'g1-portrait-candidate',createdAt:7,confirmed:false};
 const card={id:'g1-card',name:'合成人物',tags:[],description:'',sourceIds:['face'],mainSourceId:'face',
  createdAt:1,updatedAt:1,versions:[version],referenceAssetIds:['face']};
 await store.put('cards',card);
 const confirm=()=>send('card.confirm',{id:card.id,versionId:version.id});
 const bytes=await store.get('images',version.assetId);
 await store.remove('images',version.assetId);
 assert.equal((await confirm()).ok,false);assert.deepEqual(await store.get('cards',card.id),card);
 await store.put('images',bytes!);
 await store.mutate('assets',version.assetId,asset=>({...asset!,deletedAt:1}));
 assert.equal((await confirm()).ok,false);assert.deepEqual(await store.get('cards',card.id),card);
 await store.mutate('assets',version.assetId,asset=>({...asset!,deletedAt:undefined,kind:'source'}));
 assert.equal((await confirm()).ok,false);assert.deepEqual(await store.get('cards',card.id),card);
 await store.mutate('assets',version.assetId,asset=>({...asset!,kind:'portrait'}));
 const result=await confirm();
 assert.equal(result.ok,true,result.error);
 assert.equal(result.data.activeVersionId,version.id);
 assert.deepEqual(result.data.referenceAssetIds,[version.assetId]);
 assert.equal(result.data.versions[0].confirmed,true);
});
