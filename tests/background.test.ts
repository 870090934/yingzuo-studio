import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {store} from '../src/background/store';
import {native} from '../src/background/native';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';
let listener:(m:any,s:any,r:(v:any)=>void)=>unknown;
let activated:(info:any)=>Promise<void>,updated:(id:number,info:any,tab:any)=>Promise<void>,action:(tab:any)=>Promise<void>;
const tabs:any[]=[],tabMessages:any[]=[],injections:any[]=[],created:any[]=[];let missingContent=false;let captureReply:any;
const local:Record<string,any>={prefs:structuredClone(DEFAULT_PREFS)},session:Record<string,any>={};
const storage=(data:Record<string,any>)=>({get:async(key:string|string[])=>Object.fromEntries((Array.isArray(key)?key:[key]).map(k=>[k,structuredClone(data[k])])),set:async(p:any)=>Object.assign(data,structuredClone(p)),remove:async(key:string)=>{delete data[key];}});
const popups:any[]=[],windowChanges:any[]=[];
(globalThis as any).chrome={windows:{getAll:async()=>popups,get:async(id:number)=>({id}),create:async(p:any)=>{created.push(p);const win={id:88,state:'normal',tabs:[{url:p.url}]};popups.push(win);return win;},update:async(id:number,patch:any)=>windowChanges.push({id,...patch})},runtime:{id:'testextension',getURL:(p:string)=>'chrome-extension://testextension/'+p,getManifest:()=>({version:'test'}),sendMessage:async(m:any)=>m.event==='quick-capture-settings'?structuredClone(captureReply):undefined,onMessage:{addListener:(f:any)=>listener=f}},storage:{local:storage(local),session:storage(session)},tabs:{query:async(q:any)=>tabs.filter(t=>q.windowId===undefined||t.windowId===q.windowId),get:async(id:number)=>tabs.find(t=>t.id===id),create:async(p:any)=>created.push(p),sendMessage:async(id:number,m:any)=>{tabMessages.push({id,...m});if(missingContent)throw new Error('No receiver');},onRemoved:{addListener:()=>{}},onActivated:{addListener:(f:any)=>activated=f},onUpdated:{addListener:(f:any)=>updated=f}},scripting:{executeScript:async(p:any)=>{injections.push(p);missingContent=false;}},action:{onClicked:{addListener:(f:any)=>action=f}}};
(globalThis as any).createImageBitmap=async()=>({width:1,height:1,close:()=>{}});
(globalThis as any).OffscreenCanvas=class{constructor(public width:number,public height:number){}getContext(){return {drawImage:()=>{}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
native.upload=async()=>await new Promise<string>(()=>{});
await import('../src/background/index');
const send=(op:string,p:any={},s:any={id:'testextension',url:'chrome-extension://testextension/index.html',frameId:0})=>new Promise<any>(resolve=>listener({portraitStudio:1,op,...p},s,resolve));
test('public embedded pages require the matching tab token',async()=>{
 const rogue={id:'testextension',url:'chrome-extension://testextension/index.html?embedded=1',frameId:2,tab:{id:7,url:'https://example.test'}};
 assert.equal((await send('prefs.save',{prefs:{maintenance:true}},rogue)).ok,false);assert.equal(local.prefs.maintenance,false);
 session['token-7']='expected';assert.equal((await send('prefs.save',{prefs:{maintenance:true}},{...rogue,url:rogue.url+'&token=wrong'})).ok,false);
 assert.equal((await send('state',{}, {...rogue,url:rogue.url+'&token=expected'})).ok,true);
});
test('hover request freezes identity before a slow image download',async()=>{
 await send('state');
 for(const id of ['a','b']){await store.saveAsset({id:'photo-'+id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id],{type:'image/png'}),thumb:new Blob([id],{type:'image/webp'})});await store.put('cards',{id:'card-'+id,name:id,tags:[],description:'',sourceIds:['photo-'+id],mainSourceId:'photo-'+id,versions:[],createdAt:1,updatedAt:1});}
 local.prefs.quick.characterId='card-a';let release!:(r:Response)=>void;let started!:()=>void;const hit=new Promise<void>(r=>started=r);
 const oldFetch=globalThis.fetch;globalThis.fetch=(async()=>{started();return new Promise<Response>(r=>release=r);}) as typeof fetch;
 const pending=send('content.capture',{url:'https://example.test/sample.png',action:'quick'},{id:'testextension',url:'https://example.test',frameId:0,tab:{id:8,url:'https://example.test'}});
 await hit;local.prefs.quick.characterId='card-b';release(new Response(new Blob([Buffer.from(PNG,'base64')],{type:'image/png'}),{headers:{'content-type':'image/png'}}));const result=await pending;globalThis.fetch=oldFetch;assert.equal(result.ok,true);const [job]=await store.all('jobs');assert.equal(job.snapshot.identity?.cardId,'card-a');assert.equal(job.snapshot.identity?.referenceIds[0],'photo-a');
});
test('concurrent first opens get the same authorized tab token',async()=>{
 const sender={id:'testextension',url:'https://example.test',frameId:0,tab:{id:99,url:'https://example.test'}};const [a,b]=await Promise.all([send('content.open',{},sender),send('content.open',{},sender)]);assert.equal(a.data.token,b.data.token);assert.equal((await send('state',{}, {...sender,frameId:1,url:'chrome-extension://testextension/index.html?embedded=1&token='+a.data.token})).ok,true);
});

test('hover uses the same-page live selection, freezes it and refuses an unresponsive open workbench',async()=>{
 const sender={id:'testextension',url:'https://example.test',frameId:0,tab:{id:81,url:'https://example.test'}};
 local.prefs.quick.characterId='card-b';local.prefs.quick.preserveFrom={identity:['人物'],reference:[]};
 captureReply={portraitStudio:1,quickCapture:true,ok:true,settings:{characterId:'card-a',preserveFrom:{identity:['人物','发型','发色'],reference:['服装']},mode:'reference',count:1,ratio:'1:1',batch:'variants',modifications:'本次眼镜要求',modificationReferences:[],variables:{},prompt:'不能带入旧配方',parentCreationId:'不能借此覆盖创作来源'}};
 const before=new Set((await store.all('jobs')).map(j=>j.id));
 try{
  const result=await send('content.capture',{action:'quick',workbenchAvailable:true,dataUrl:'data:image/png;base64,'+PNG},sender);assert.equal(result.ok,true);
  const job=(await store.all('jobs')).find(j=>!before.has(j.id))!;assert.deepEqual(job.snapshot.preserveFrom,{identity:['人物','发型','发色'],reference:['服装']});assert.equal(job.snapshot.identity?.cardId,'card-a');assert.equal(job.snapshot.ratio,'1:1');assert.equal(job.snapshot.prompt,'');assert.equal(job.snapshot.parentCreationId,undefined);assert.equal(local.prefs.quick.preserveFrom.identity.length,1);
  const count=(await store.all('jobs')).length;captureReply=undefined;
  const missing=await send('content.capture',{action:'quick',workbenchAvailable:true,dataUrl:'data:image/png;base64,'+PNG},sender);assert.equal(missing.ok,false);assert.match(missing.error,/工作台.*(响应|就绪)/);assert.equal((await store.all('jobs')).length,count);
  captureReply={portraitStudio:1,quickCapture:true,ok:false,error:'修改参考图正在上传'};const uploading=await send('content.capture',{action:'quick',workbenchAvailable:true,dataUrl:'data:image/png;base64,'+PNG},sender);assert.equal(uploading.ok,false);assert.match(uploading.error,/上传/);assert.equal((await store.all('jobs')).length,count);
 }finally{captureReply=undefined;}
});
test('collect marks favorites without replacing the current draft',async()=>{
 local.draft={sourceId:'keep',prompt:'keep'};const result=await send('content.capture',{action:'collect',dataUrl:'data:image/png;base64,'+PNG},{id:'testextension',url:'https://example.test',frameId:0,tab:{id:3,url:'https://example.test'}});assert.equal(result.ok,true);assert.equal((await store.get('assets',result.data.sourceId))?.favorite,true);assert.deepEqual(local.draft,{sourceId:'keep',prompt:'keep'});
});
test('unsetting a template default also clears the corresponding preference',async()=>{
 const t=(await store.all('templates')).find(t=>t.kind==='reverse'&&t.isDefault)!;const r=await send('template.save',{template:{...t,isDefault:false}});assert.equal(r.ok,true);assert.equal(local.prefs.quick.reverseTemplateId,'');
});

test('saved template retains separate preservation sources',async()=>{const t=(await store.all('templates')).find(t=>t.kind==='continue')!;const preserveFrom={identity:['发型'],reference:['服装']};const r=await send('template.save',{template:{...t,id:'',name:'来源模板',preserve:['发型','服装'],change:[],preserveFrom}});assert.equal(r.ok,true);assert.deepEqual(r.data.preserveFrom,preserveFrom);});
test('current modification reference is protected from permanent asset deletion',async()=>{await store.saveAsset({id:'active-glasses',kind:'source',name:'眼镜',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',deletedAt:Date.now(),blob:new Blob(['x']),thumb:new Blob(['t'])});assert.equal((await send('prefs.save',{prefs:{quick:{modificationReferences:[{assetId:'active-glasses',instruction:'眼镜款式'}]}}})).ok,true);const result=await send('asset.purge',{id:'active-glasses'});assert.equal(result.ok,false);assert.match(result.error,/引用/);assert(await store.get('images','active-glasses'));});
test('card reference selections can exclude the original without deleting it',async()=>{const c=(await store.get('cards','card-a'))!;const result=await send('card.save',{card:{...c,referenceAssetIds:[]}});assert.equal(result.ok,true);assert.deepEqual(result.data.referenceAssetIds,[]);assert.deepEqual(result.data.sourceIds,['photo-a']);assert(await store.get('images','photo-a'));});

test('activated and newly completed ordinary tabs restore the window floating state',async()=>{
 const first={id:70,windowId:5,url:'https://example.test/one',active:true},second={id:71,windowId:5,url:'https://example.test/two',active:true};tabs.push(first,second);
 const sender={id:'testextension',url:first.url,frameId:0,tab:first};
 assert.equal((await send('content.overlay',{patch:{enabled:true,mode:'minimized',launcher:{x:.25,y:.75}}},sender)).ok,true);
 await activated({tabId:71,windowId:5});assert.equal(tabMessages.at(-1).id,71);assert.equal(tabMessages.at(-1).overlay.mode,'minimized');assert.deepEqual(tabMessages.at(-1).overlay.launcher,{x:.25,y:.75});
 missingContent=true;await updated(71,{status:'complete'},second);assert.equal(injections.at(-1).target.tabId,71);assert.equal(tabMessages.at(-1).event,'overlay');
 const settings=await send('content.settings',{}, {...sender,url:second.url,tab:second});assert.equal(settings.data.overlay.enabled,true);
});
test('Chrome internal pages and the extension store never receive injection; toolbar opens full workbench',async()=>{
 const internal={id:72,windowId:5,url:'chrome://newtab',active:true};tabs.push(internal);const previous=injections.length;
 await activated({tabId:72,windowId:5});await updated(72,{status:'complete'},internal);await action(internal);assert.equal(injections.length,previous);assert.equal(created.at(-1).url,'chrome-extension://testextension/index.html?standalone=1');assert.equal(created.at(-1).type,'popup');const count=created.length;
 const storeTab={...internal,id:73,url:'https://chromewebstore.google.com/detail/example'};tabs.push(storeTab);await action(storeTab);assert.equal(injections.length,previous);assert.equal(created.length,count);assert.deepEqual(windowChanges.at(-1),{id:88,focused:true});const sourceTab={...internal,id:74,url:'https://example.test/source',windowId:11};tabs.push(sourceTab);
 await action(sourceTab);assert.equal(session.studioSourceWindow,11);
 const capture=await send('screenshot.start',{},{id:'testextension',frameId:0,url:'chrome-extension://testextension/index.html?standalone=1',tab:{id:89,windowId:88}});
 assert.equal(capture.ok,true);assert.deepEqual(windowChanges.at(-1),{id:11,focused:true});assert.equal(tabMessages.at(-1).id,74);assert.equal(tabMessages.at(-1).event,'screenshot');popups.length=0;
});
test('toolbar and floating button share a minimized popup when Chrome redacts tab URLs, including after worker memory is lost',async()=>{
 const origin={id:74,windowId:11,url:'https://example.test/source',active:true};
 const sender={id:'testextension',url:origin.url,frameId:0,tab:origin};
 popups.length=0;delete session.studioPopupId;const before=created.length;
 await Promise.all([action(origin),send('content.showStudio',{},sender)]);
 assert.equal(created.length,before+1);assert.equal(session.studioPopupId,88);
 popups[0].tabs=[{id:89}];popups[0].state='minimized';
 await action(origin);assert.equal(created.length,before+1);
 assert.deepEqual(windowChanges.slice(-2),[{id:88,state:'normal'},{id:88,focused:true}]);
 delete session.studioPopupId;
 const runtime=(globalThis as any).chrome.runtime;runtime.ContextType={TAB:'TAB'};
 runtime.getContexts=async(filter:any)=>{assert.deepEqual(filter.documentUrls,[runtime.getURL('index.html?standalone=1')]);return [{windowId:88,frameId:0}];};
 assert.equal((await send('content.showStudio',{},sender)).ok,true);
 assert.equal(session.studioPopupId,88);assert.equal(created.length,before+1);
 popups.length=0;runtime.getContexts=async()=>[];await action(origin);assert.equal(created.length,before+2);
 popups.length=0;delete runtime.getContexts;delete session.studioPopupId;
});
test('draft compare-and-save protects a newer source from delayed blur in an older tab',async()=>{
 const source=(await store.all('assets')).find(asset=>!asset.deletedAt);assert.ok(source);
 const image=await store.asset(source.id);assert.ok(image);await store.saveAsset({...image,id:'latest'});
 assert.equal((await send('draft.save',{sourceId:'latest',prompt:'new'})).ok,true);const result=await send('draft.save',{sourceId:'old',prompt:'stale',expectedDraft:{sourceId:'old',prompt:'previous'}});assert.equal(result.ok,true);assert.equal(result.data.saved,false);assert.equal(local.draft.prompt,'new');
 const saved=await send('draft.save',{sourceId:'latest',prompt:'edited',expectedDraft:{sourceId:'latest',prompt:'new'}});assert.equal(saved.data.saved,true);assert.equal(local.draft.prompt,'edited');
});

test('explicit wide layout restores both original side panels without changing the draft',async()=>{
 local.prefs.panels={gallery:false,queue:false};const draft={sourceId:'keep-source',prompt:'未修改的配方'};local.draft={...draft};
 const sender={id:'testextension',url:'https://example.test',frameId:0,tab:{id:80,windowId:8,url:'https://example.test'}};
 const result=await send('content.overlay',{patch:{layout:'wide'}},sender);assert.equal(result.ok,true);assert.equal(result.data.layout,'wide');assert.deepEqual(local.prefs.panels,{gallery:true,queue:true});assert.deepEqual(local.draft,draft);
});

test('compact configurator reads preserve revisions and keep a customized definition',async()=>{
 const {workspaceParameterLibraries}=await import('../src/shared/parameter-catalog');
 const before=await send('parameters.list');
 const compact=await send('parameters.list',{compact:true});
 assert.ok(before.ok&&compact.ok);
 assert.ok(compact.data.some((row:{definition?:string})=>row.definition==='bundled'));
 assert.deepEqual(compact.data.map(({definition,...row}:import('../src/shared/parameter-catalog').SavedParameters&{definition?:'bundled'})=>
  definition==='bundled'?{...row,config:{...row.config,library:workspaceParameterLibraries[row.id]}}:row),before.data);
 const original=before.data.find((row:{id:string})=>row.id==='camera_variation');
 const library={...original.config.library,name:'自定义镜头定义'};
 const modified=await send('parameters.save',{id:original.id,version:original.version,config:{...original.config,library}});
 assert.ok(modified.ok);
 const next=await send('parameters.list',{compact:true});
 const custom=next.data.find((row:{id:string})=>row.id===original.id);
 assert.equal(custom.definition,undefined);
 assert.equal(custom.version,modified.data);
 assert.deepEqual(custom.config.library,library);
 assert.ok((await send('parameters.save',{id:original.id,version:custom.version,config:original.config})).ok);
});

test('photography plan writes all modules atomically and rejects stale or invalid choices',async()=>{
 const {photographyLibraries,workspaceParameterLibraries}=await import('../src/shared/parameter-catalog');
 const {initialConfig}=await import('../src/shared/configurator');
 const list=async()=>{const response=await send('parameters.list');assert.ok(response.ok);return response.data as import('../src/shared/parameter-catalog').SavedParameters[];};
 const initial=await list(),records=initial.filter(r=>Object.hasOwn(photographyLibraries,r.id));
 assert.equal(records.length,6);
 const changes=records.map(r=>({id:r.id,version:r.version,libraryVersion:(r.config.library??photographyLibraries[r.id]).version,choice:r.config.choice,preset:r.config.preset}));
 const sendPlan=(batch:typeof changes)=>send('parameters.applyChoices',{changes:batch});
 for(const id of ['makeup_styling','wardrobe_styling']){
  const lib=workspaceParameterLibraries[id],record=initial.find(item=>item.id===id);
  const {choice,preset}=record?.config??initialConfig(lib);
  const specialist={id,version:record?.version??0,libraryVersion:lib.version,choice,preset};
  for(const batch of [[specialist],[changes[0],specialist]]){
   const refused=await sendPlan(batch);
   assert.equal(refused.ok,false);
   assert.match(refused.error,/未知或重复模块/);
   assert.deepEqual(await list(),initial);
  }
 }
 for(const second of [{...changes[1],version:changes[1].version+1},{...changes[1],libraryVersion:'obsolete'},{...changes[1],choice:{selections:{unknown:['bad']},custom_values:{}}}]){
  assert.equal((await sendPlan([changes[0],second])).ok,false);assert.deepEqual(await list(),initial);
 }
 assert.ok((await sendPlan(changes)).ok);
 const after=await list();for(const change of changes)assert.equal(after.find(r=>r.id===change.id)?.version,change.version+1);
 assert.equal((await sendPlan(changes)).ok,false);assert.deepEqual(await list(),after);
});

test('fresh use of a foreign or outdated photography palette stops before queuing a generation',async()=>{
 const {blank}=await import('../src/shared/configurator');
 const {builtinLibraries}=await import('../src/shared/parameter-catalog');
 const {palette,swatch}=await import('../src/shared/color/color');
 const {makeAsset}=await import('../src/shared/color/assets');
 const l=builtinLibraries.photographic_color,p=palette([swatch('#FACE05')]);
 const asset=(await send('studio.colors.save',{asset:makeAsset('测试色板',{kind:'palette',palette:p})})).data;
 const valid={assetId:asset.id,revision:asset.revision,palette:asset.data.palette};
 assert.ok((await send('studio.colors.checkAdoption',{adoptedPalette:valid})).ok);
 for(const adopted of [{...valid,assetId:'external-palette'},{...valid,revision:valid.revision+1}]){
  assert.equal((await send('studio.colors.checkAdoption',{adoptedPalette:adopted})).ok,false);
  assert.equal((await send('studio.colors.matchesAdoption',{adoptedPalette:adopted})).data,false);
  const choice={...blank(),adoptedPalette:adopted},row={id:l.library_id,libraryVersion:l.version,preset:'',choice,text:'已采用色板'};
  const template={...DEFAULT_TEMPLATES[0],kind:'generation' as const,id:'',isDefault:false,name:'导入方案',instruction:row.text,photography:{schema:1 as const,modules:[row]}};
  const historical={...template,id:crypto.randomUUID(),version:1};
  await store.put('templates',historical); // Pre-existing archives retain the frozen content.
  const beforeTemplates=await store.all('templates');
  for(const draft of [template,historical]){
   const saved=await send('template.save',{template:draft});
   assert.equal(saved.ok,false);assert.match(saved.error,/色板|色库/);
  }
  assert.equal((await send('template.default',{id:historical.id})).ok,false);
  assert.deepEqual(await store.all('templates'),beforeTemplates);
  const before=(await store.all('jobs')).length;
  const result=await send('job.create',{request:{kind:'generate',mode:'prompt',prompt:'桌面上的玻璃杯',inputs:{identity:false,source:false,recipe:true,generationRecipeId:historical.id,includePanelPrompt:true}}});
  assert.equal(result.ok,false);assert.match(result.error,/色板|色库/);assert.equal((await store.all('jobs')).length,before);
 }
});

test('regenerate an older resolved reverse group without reactivating the color metadata it replaced',async()=>{
 const {palette,swatch}=await import('../src/shared/color/color');
 const {blank}=await import('../src/shared/configurator');
 const {builtinLibraries}=await import('../src/shared/parameter-catalog');
 const l=builtinLibraries.photographic_color,adoptedPalette={assetId:'deleted-palette',revision:1,palette:palette([swatch('#456789')])};
 const template={...DEFAULT_TEMPLATES[0],kind:'generation' as const,instruction:'旧色板',photography:{schema:1 as const,
  modules:[{id:l.library_id,libraryVersion:l.version,preset:'',choice:{...blank(),adoptedPalette},text:'旧色板'}]}};
 const snapshot:import('../src/shared/types').Snapshot={mode:'prompt',count:1,batch:'variants',ratio:'3:4',prompt:'反推得到的蓝杯子',variables:{},preserve:[],template};
 const origin:import('../src/shared/types').Job={id:'legacy-reversed',kind:'generate',groupId:'legacy',index:0,createdAt:1,updatedAt:1,
  status:'done',stage:'完成',snapshot,dependenciesResolved:true,dependencies:[{kind:'reverse',jobId:'legacy-reverse-source'}],resultIds:['legacy-image']};
 const creation={id:'legacy-creation',assetId:'legacy-image',jobId:origin.id,snapshot,prompt:snapshot.prompt,actualReferenceIds:[],createdAt:1};
 await store.put('jobs',origin);await store.put('creations',creation);
 const result=await send('job.regenerate',{creationId:creation.id});
 assert.ok(result.ok,result.error);assert.equal(result.data[0].snapshot.prompt,creation.prompt);
 assert.equal(result.data[0].snapshot.template.photography,undefined);
 assert.deepEqual((await store.get('creations',creation.id))!.snapshot,creation.snapshot);
 await store.put('jobs',{...origin,dependencies:[{kind:'white',jobId:'white-source'}]});
 const stale=await send('job.regenerate',{creationId:creation.id});
 assert.equal(stale.ok,false);assert.match(stale.error,/采用版本/);
});

test('archived photography with mismatched modules is rejected on the save and set-default RPC paths',async()=>{
 const {blank}=await import('../src/shared/configurator');
 const {builtinLibraries}=await import('../src/shared/parameter-catalog');
 const library=builtinLibraries.camera_variation;
 const template={...DEFAULT_TEMPLATES[0],id:crypto.randomUUID(),kind:'generation' as const,name:'待复核摄影配方',isDefault:false,
  photography:{schema:1 as const,modules:[{id:library.library_id,libraryVersion:'retired',preset:'',choice:blank()}]}};
 await store.put('templates',template);
 try{
  const keep=(await send('state')).data.prefs.quick.inputs?.generationRecipeId;
  for(const result of [await send('template.save',{template}),await send('template.default',{id:template.id})]){
   assert.equal(result.ok,false);
   assert.match(result.error,/版本/);
  }
  assert.deepEqual(await store.get('templates',template.id),template);
  assert.equal((await send('state')).data.prefs.quick.inputs?.generationRecipeId,keep);
 }finally{await store.remove('templates',template.id);}
});

test('FE03 v1 transport exposes only open and inspect and reads selected saved workbench context',async()=>{
 const previous=structuredClone(local),prefs=structuredClone(DEFAULT_PREFS);
 Object.assign(prefs.quick,{characterId:'look-person',mode:'prompt',ratio:'1:1',count:1,batch:'variants',preserveFrom:{identity:['人物'],reference:[]}});
 local.prefs=prefs;local.draft={prompt:'测试肖像',inputs:{source:false,recipe:true,identity:true,decompose:false,white:false}};
 await store.put('assets',{id:'look-source',kind:'portrait',name:'合成素材',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:''});
 await store.put('cards',{id:'look-person',name:'验收',tags:[],description:'',sourceIds:['look-source'],mainSourceId:'look-source',versions:[],createdAt:1,updatedAt:1});
 try{
  const open=await send('portraitLook.open',{schema:1});assert.equal(open.ok,true);
  assert.equal(open.data.stopReason,undefined);assert.deepEqual(open.data.operations,['open','inspect']);
  const choice={creationKey:open.data.creationKey,look:open.data.looks[0],mode:'full',picked:[]};
  const inspect=await send('portraitLook.inspect',{schema:1,choice});
  assert.equal(inspect.data.bodyState,'current');assert.equal(inspect.data.taskRatio,'1:1');assert.equal(inspect.data.attachments[0].asset.id,'look-source');
  for(const op of ['portraitLook.dispatch','portraitLook.check'])assert.equal((await send(op,{schema:1})).ok,false);
  assert.equal((await send('portraitLook.open',{schema:0})).ok,false);
 }finally{Object.assign(local,previous);await store.remove('assets','look-source');await store.remove('cards','look-person');}
});


test('P09 exact save binds the original request, returns its receipt after an unknown reply, and guards a copied parent',async()=>{
 const {templateSaveDigest}=await import('../src/shared/template-save');
 const {templateContentHash}=await import('../src/background/p06-recipe-source');
 const ctx={id:'testextension',url:'chrome-extension://testextension/index.html',frameId:0,documentId:'journal-doc',tab:{id:3,windowId:1}};
 const form={...structuredClone(DEFAULT_TEMPLATES[0]),kind:'generation' as const,variables:[{key:'soft',type:'boolean' as const,defaultValue:'false',required:true}],instruction:'合成光影 {{soft}}',id:'',version:0,name:'合成原号方案'};
 const key={operationId:crypto.randomUUID(),digest:await templateSaveDigest(form)};
 await send('state',{},ctx);
 const before=(await store.all('templates')).length;
 const request={key,template:form};
 const [one,two]=await Promise.all([send('template.saveExact',request,ctx),send('template.saveExact',request,ctx)]);
 assert.equal(one.data.state,'recorded',one.data.reason);assert.deepEqual(two,one);
 assert.equal((await store.all('templates')).length,before+1);
 const receipt=one.data.receipt;
 assert.deepEqual((await send('template.checkSave',{key},ctx)).data,receipt);
 const other={...form,name:'另一份内容'};
 assert.equal((await send('template.saveExact',{template:other,key:{...key,digest:await templateSaveDigest(other)}},ctx)).data.state,'rejected');
 assert.equal((await send('template.checkSave',{key},{...ctx,frameId:1})).ok,false);
 const parent=(await store.get('templates',receipt.stored.id))!;
 assert.deepEqual(parent.variables,form.variables);
 const derivedFrom={...receipt.stored,digest:await templateContentHash(parent)};
 const copy={template:form,derivedFrom,key:{operationId:crypto.randomUUID(),digest:await templateSaveDigest(form,derivedFrom)}};
 const copied=await send('template.saveExact',copy,ctx);
 assert.deepEqual(copied.data.receipt.derivedFrom,derivedFrom);
 assert.notEqual(copied.data.receipt.stored.id,parent.id);
 const updated={...parent,name:'原方案第二版'};
 const update=await send('template.saveExact',{template:updated,key:{operationId:crypto.randomUUID(),digest:await templateSaveDigest(updated)}},ctx);
 assert.equal(update.data.receipt.stored.version,2);
 const stale={...copy,key:{...copy.key,operationId:crypto.randomUUID()}};
 assert.equal((await send('template.saveExact',stale,ctx)).data.state,'rejected');
 assert.equal((await send('template.checkSave',{key:stale.key},ctx)).data,null);
 assert.equal((await store.all('templates')).length,before+2);
});

test('director workspace exposes local project scope only to the standalone workbench',async()=>{
 const sender={id:'testextension',url:'chrome-extension://testextension/index.html',frameId:0,documentId:'project-doc',tab:{id:7,windowId:1}};
 const request={op:'create-project',operationId:crypto.randomUUID(),name:'合成本地项目'};
 assert.equal((await send('director.workspace',{request},{...sender,frameId:1})).ok,false);
 const before=await send('director.workspace',{request:{op:'list',projectId:null}},sender);
 const saved=await send('director.workspace',{request},sender);
 assert.equal(saved.ok,true,saved.error);
 assert.deepEqual(await send('director.workspace',{request},sender),saved);
 const after=await send('director.workspace',{request:{op:'list',projectId:null}},sender);
 assert.equal(after.data.projects.length,before.data.projects.length+1);
});
test('hover reference collection stores the current image and its source without mutating draft or jobs',async()=>{
 const sender={id:'testextension',url:'https://example.test/references',frameId:0,tab:{id:3,url:'https://example.test/references'}};
 const before=(await send('state')).data;
 const body={action:'add-reference',url:'https://example.test/coat.png',dataUrl:'data:image/png;base64,'+PNG,name:'外套'};
 const bad=await send('content.capture',{...body,collection:'未登记分类'},sender);
 assert.equal(bad.ok,false);
 assert.equal((await store.all('assets')).length,before.assets.length);
 const result=await send('content.capture',{...body,collection:'服装参考'},sender);
 assert.equal(result.ok,true,result.error);
 const asset=await store.get('assets',result.data.sourceId);
 assert.equal(asset?.collection,'服装参考');assert.equal(asset?.name,'外套');
 assert.equal(asset?.sourceUrl,body.url);assert.equal(asset?.pageUrl,sender.url);
 assert.equal(asset?.favorite,false);
 const after=(await send('state')).data;
 assert.deepEqual(after.draft,before.draft);
 assert.equal(after.jobs.length,before.jobs.length);
});
test('saved clothing collections share a single library label without rewriting legacy assets',async()=>{
 const old='legacy-clothing-fixture',fresh='current-clothing-fixture';
 for(const [id,collection] of [[old,'服装'],[fresh,'服装参考']])
  await store.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,
   tags:[],collection,directorReferenceCollections:['服装','服装参考'],blob:new Blob(['x']),thumb:new Blob(['t'])});
 assert.equal((await send('prefs.save',{prefs:{referenceLibraries:['服装','服装参考','个人集合']}})).ok,true);
 const result=(await send('state')).data;
 assert.deepEqual(result.prefs.referenceLibraries,['服装参考','个人集合参考']);
 for(const id of [old,fresh]){
  const item=result.assets.find((asset:{id:string})=>asset.id===id);
  assert.equal(item.collection,'服装参考');
  assert.deepEqual(item.directorReferenceCollections,['服装参考']);
 }
 assert.equal((await store.get('assets',old))?.collection,'服装');
});
test('a registered custom reference library unifies historical names, receives uploads, and appears on the hover menu',async()=>{
 const custom='发光材质',canonical=custom+'参考';
 const legacy='custom-library-legacy-fixture';
 await store.saveAsset({id:legacy,kind:'source',name:'旧材质图片',mime:'image/png',width:1,height:1,size:1,createdAt:1,
  favorite:false,tags:[],collection:custom,blob:new Blob(['x']),thumb:new Blob(['t'])});
 const extension={id:'testextension',url:'chrome-extension://testextension/index.html?standalone=1',frameId:0,documentId:'other-library',tab:{id:43,windowId:4}};
 assert.equal((await send('asset.referenceLibrary.create',{name:custom},extension)).ok,true);
 assert.equal((await send('asset.referenceLibrary.create',{name:canonical},extension)).ok,true);
 const state=(await send('state')).data;
 assert.equal(state.prefs.referenceLibraries.filter((item:string)=>item===canonical).length,1);
 assert.equal(state.assets.find((asset:{id:string})=>asset.id===legacy).collection,canonical);
 assert.equal((await store.get('assets',legacy))?.collection,custom);
 const page={id:'testextension',url:'https://example.test/gallery',frameId:0,tab:{id:40,url:'https://example.test/gallery'}};
 const dataUrl='data:image/png;base64,'+PNG;
 const settings=await send('content.settings',{},page);
 assert.ok(settings.data.referenceLibraries.includes(canonical));
 const upload=await send('asset.add',{referenceLibrary:custom,setDraft:false,dataUrl,name:'材质上传'},extension);
 assert.equal(upload.ok,true,upload.error);
 assert.equal((await store.get('assets',upload.data.id))?.collection,canonical);
 const captured=await send('content.capture',{action:'add-reference',collection:canonical,dataUrl,name:'网页材质'},page);
 assert.equal(captured.ok,true,captured.error);
 assert.equal((await store.get('assets',captured.data.sourceId))?.collection,canonical);
});
