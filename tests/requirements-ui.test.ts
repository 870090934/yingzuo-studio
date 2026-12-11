import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import type {AppState,Creation,Job,Template} from '../src/shared/types';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {blank} from '../src/shared/configurator';
import {palette,swatch} from '../src/shared/color/color';

async function waitForUiState(predicate:()=>boolean,description:string){
 const deadline=Date.now()+3000;
 while(!predicate()){
  if(Date.now()>=deadline)assert.fail(description);
  await new Promise(resolve=>setTimeout(resolve,10));
 }
}

async function page(body:string,initialState:unknown={},url='https://extension.test/'){
 // Evaluate only this repository's React components in an in-memory DOM. No browser, website or model is used.
 const code=(await build({stdin:{contents:`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';${body}`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"test"'}})).outputFiles[0].text;
 const w=new Window({url,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const intervals=new Map<ReturnType<typeof w.setInterval>,number>();const nativeInterval=w.setInterval.bind(w),nativeClearInterval=w.clearInterval.bind(w);Object.assign(w,{setInterval:(callback:()=>void,delay:number)=>{const id=nativeInterval(callback,delay);intervals.set(id,delay);return id;},clearInterval:(id:ReturnType<typeof w.setInterval>)=>{intervals.delete(id);nativeClearInterval(id);}});
 const calls:any[]=[];const listeners=new Set<(m:any,s?:any,r?:(v:any)=>void)=>void>();let state=initialState;let uploadGate:Promise<void>|undefined;let releaseUpload:undefined|(()=>void);let jobGate:Promise<void>|undefined;let releaseJob:undefined|(()=>void);let jobResponse:unknown[]=[];
 Object.assign(w,{console,structuredClone,__state:initialState,chrome:{runtime:{id:'unit-test',getManifest:()=>({version:'test'}),onMessage:{addListener:(fn:any)=>listeners.add(fn),removeListener:(fn:any)=>listeners.delete(fn)},sendMessage:async(message:any)=>{calls.push(JSON.parse(JSON.stringify(message)));if(message.op==='state')return {ok:true,data:state};if(message.op==='parameters.list')return {ok:true,data:[]};if(message.op==='studio.colors.matchesAdoption')return {ok:true,data:false};if(message.op==='asset.add'){await uploadGate;const id='uploaded-'+calls.filter(c=>c.op==='asset.add').length;const current=state as AppState;if(current.assets)state={...current,assets:[...current.assets,{id,name:message.name,kind:'source',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:''}]};return {ok:true,data:{id}};}if(message.op==='asset.palette')return {ok:true,data:[{hex:'#773344',role:'主色',percent:100}]};if(message.op==='asset.get')return {ok:true,data:{url:'data:image/png;base64,AA=='}};if(message.op==='prefs.save'&&(state as AppState).prefs){
 const current=state as AppState,patch=message.prefs??{};
 const saved={...current.prefs,...patch,quick:{...current.prefs.quick,...patch.quick},panels:{...current.prefs.panels,...patch.panels}};
 state={...current,prefs:saved};
 for(const listener of listeners)listener({portraitStudio:1,event:'changed'});
 return {ok:true,data:saved};
}if(message.op==='card.applySelection'){
 const current=state as AppState;
 const [characterId='',...additionalCardIds]=message.ids as string[];
 const identity=!!characterId;
 const inputs={source:true,recipe:true,decompose:false,white:false,...current.draft.inputs,identity,additionalCardIds};
 state={...current,draft:{...current.draft,inputs},prefs:{...current.prefs,quick:{...current.prefs.quick,characterId}}};
 return {ok:true,data:true};
}if(message.op==='template.save'&&['generation','body'].includes(message.template?.kind)){const current=state as AppState;const template={...message.template,id:message.template.id||'saved-scene',version:message.template.version+1};state={...current,templates:[...current.templates.filter(t=>t.id!==template.id),template]};return {ok:true,data:template};}if(message.op==='draft.save'){const current=state as AppState;if(current.draft){state={...current,draft:{sourceId:message.sourceId,prompt:message.prompt,...(message.promptSourceId?{promptSourceId:message.promptSourceId}:{}),...(message.inputs?{inputs:message.inputs}:{}),...(message.outputs?{outputs:message.outputs}:{}),...(message.preparationJobs?{preparationJobs:message.preparationJobs}:{})}};for(const listener of listeners)listener({portraitStudio:1,event:'changed'});}return {ok:true,data:{}};}if(message.op==='job.create'||message.op==='job.prepare'){await jobGate;return {ok:true,data:jobResponse};}if(message.op==='card.save')return {ok:true,data:message.card};if(message.op==='card.confirm'){const card=(state as AppState).cards.find(item=>item.id===message.id)!;const version=card.versions.find(item=>item.id===message.versionId)!;return {ok:true,data:{...card,versions:card.versions.map(item=>item.id===version.id?{...item,confirmed:true}:item),activeVersionId:version.id,referenceAssetIds:[version.assetId]}};}if(message.op==='template.save')return {ok:true,data:{...message.template,id:message.template.id||'saved',version:2}};return {ok:true,data:{}};}}}});
 w.document.body.innerHTML='<div id="root"></div>';w.eval(code);
 const settle=async()=>{await new Promise(r=>setTimeout(r,20));};await settle();await settle();
 const query=(selector:string)=>{const element=w.document.querySelector(selector);assert.ok(element,`Missing element: ${selector}`);return element as any;};
 const input=async(selector:string,value:string)=>{const el=query(selector);const proto=el.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));await settle();};
 const click=async(selector:string)=>{
  await waitForUiState(()=>!!w.document.querySelector(selector),'Missing element: '+selector);
  query(selector).click();await settle();
 };
 const select=async(selector:string,value:string)=>{const el=query(selector);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));await settle();};
 const attach=async(selector:string='input[type="file"]')=>{const picker=query(selector);Object.defineProperty(picker,'files',{configurable:true,value:[new w.File(['unit-test-image'],'附件.png',{type:'image/png'})]});picker.dispatchEvent(new w.Event('change',{bubbles:true}));await settle();await settle();};
 return {w,calls,query,input,click,select,attach,settle,intervalDelays:()=>[...intervals.values()],requestCapture:(kind='quick',sender={id:'unit-test'},target='this-page')=>{let response:any;for(const listener of listeners)listener({portraitStudio:1,event:'quick-capture-settings',kind,target},sender,value=>{response=value;});return response;},holdUpload:()=>{uploadGate=new Promise<void>(resolve=>{releaseUpload=resolve;});},releaseUpload:()=>releaseUpload?.(),holdJob:()=>{jobGate=new Promise<void>(resolve=>{releaseJob=resolve;});},releaseJob:()=>releaseJob?.(),setJobResponse:(value:unknown[])=>{jobResponse=value;},value:()=>JSON.parse(query('output').textContent),changed:async(next:unknown)=>{state=next;for(const listener of listeners)listener({portraitStudio:1,event:'changed'});await settle();},close:()=>w.happyDOM.close()};
}
const preserveHarness=`import {PreserveEditor} from './src/ui/PreserveEditor';function Fixture(){const [value,setValue]=useState({identity:['人物'],reference:[]});const [options,setOptions]=useState({identity:['人物','发型'],reference:['服装']});return <><PreserveEditor value={value} options={options} onChange={setValue} onOptionsChange={setOptions}/><output>{JSON.stringify({value,options})}</output></>;}createRoot(document.getElementById('root')!).render(<Fixture/>);`;
const modificationHarness=(base:string[]=[])=>`import {ModificationEditor} from './src/ui/ModificationEditor';function Fixture(){const [text,setText]=useState('');const [refs,setRefs]=useState([]);const [uploading,setUploading]=useState(false);return <><ModificationEditor modifications={text} references={refs} onChange={setText} onReferencesChange={setRefs} baseReferenceIds={${JSON.stringify(base)}} mode="reference" onUploadingChange={setUploading}/><output>{JSON.stringify({text,refs,uploading})}</output></>;}createRoot(document.getElementById('root')!).render(<Fixture/>);`;

test('imported historical JSON stays read-only until the user adopts its palette and saves a new recipe',async()=>{
 const {palette,swatch}=await import('../src/shared/color/color');
 const {blank}=await import('../src/shared/configurator');
 const {builtinLibraries}=await import('../src/shared/parameter-catalog');
 const lib=builtinLibraries.photographic_color,colors=palette([swatch('#884422')]);
 const row={id:lib.library_id,libraryVersion:lib.version,preset:'',choice:{...blank(),adoptedPalette:{assetId:'gone',revision:7,palette:colors}},text:'旧模块文字  保留空格'};
 const template:Template={...DEFAULT_TEMPLATES[0],kind:'generation',name:'历史方案',instruction:'原文\n  第二行',photography:{schema:1,modules:[row]}};
 const p=await page(`import {Templates} from './src/ui/Templates';createRoot(document.getElementById('root')).render(<Templates state={window.__state} notify={s=>window.__notice=s} onUseRecipe={async()=>{window.__used=true;}}/>);`,{templates:[]});
 try{
  const rt=(p.w as any).chrome.runtime,send=rt.sendMessage,writes:any[]=[];
  rt.sendMessage=async(m:any)=>{
   if(m.op==='studio.colors.matchesAdoption')return {ok:true,data:m.adoptedPalette.assetId!=='gone'};
   if(m.op==='studio.colors.save'){writes.push(m);return {ok:true,data:{...m.asset,revision:1}};}
   return send(m);
  };
  const file=new p.w.File([JSON.stringify({format:'portrait-studio-template',schema:1,template})],'历史.json',{type:'application/json'});
  const picker=p.query('input[type="file"]');Object.defineProperty(picker,'files',{value:[file]});picker.dispatchEvent(new p.w.Event('change',{bubbles:true}));await p.settle();
  const view=p.query('[aria-label="历史方案只读预览"]');
  assert.match(view.textContent,/待复核/);assert.match(view.textContent,/#884422.*权重 1/);
  assert.deepEqual([...view.querySelectorAll('textarea')].map((el:any)=>[el.value,el.readOnly]),[[template.instruction,true],[row.text,true]]);
  assert.doesNotMatch(view.textContent,/保存并使用|保存配方/);assert.equal(writes.length,0);assert.equal(p.calls.some(c=>c.op==='template.save'),false);
  view.querySelector('fieldset button').click();await p.settle();
  assert.equal(writes.length,1);assert.equal(p.query('[aria-label="生图配方正文"]').value,template.instruction);
  assert.equal(p.calls.some(c=>c.op==='template.save'),false);
  const button=[...p.w.document.querySelectorAll('button')].find(b=>b.textContent==='保存配方')!;
  button.click();await p.settle();const saved=p.calls.find(c=>c.op==='template.save')!.template;
  assert.equal(saved.id,'');assert.equal(saved.instruction,template.instruction);assert.equal(saved.photography.modules[0].choice.adoptedPalette.assetId,writes[0].asset.id);assert.equal((p.w as any).__used,undefined);
 }finally{await p.close();}
});

function addPreparationAsset(state:AppState,kind:'decompose'|'white',id:string,sourceId='previous-source'){
 const creation:Creation={...structuredClone(state.creations[0]),id:`creation-${id}`,assetId:id,jobId:`job-${id}`,createdAt:10};
 creation.snapshot.sourceId=sourceId;creation.snapshot.preparation={kind,instruction:'测试加工指令',version:1,referencePolicy:'source-only'};
 state.creations.push(creation);state.assets.push({...state.assets[0],id,creationId:creation.id,kind:'result',name:id,createdAt:10});
}

test('optional character does not block prompt sample white or decompose generation and rechecking restores its tags',async()=>{
 for(const kind of ['prompt','source','decompose','white'] as const){
  const state=stateFixture();state.draft.inputs={source:kind==='source',recipe:kind==='prompt',identity:true,decompose:kind==='decompose',white:kind==='white',decomposeId:'coat',whiteId:'coat'};
  const p=await page(appHarness,state);try{
   await waitForUiState(()=>!!p.w.document.querySelector('[aria-label="使用人物卡"]'),'人物卡选择控件未挂载');
   await p.click('[aria-label="使用人物卡"]');assert.equal(p.query('[aria-label="生成"]').disabled,false);
   const column=p.query('[aria-label="人物卡保留：发型"]').closest('fieldset');assert.equal(column.disabled,true);assert.match(column.textContent,/暂不参与/);
   await p.click('[aria-label="生成"]');const req=p.calls.filter(c=>c.op==='job.create').at(-1)?.request;assert.ok(req);assert.equal(req.inputs.identity,false);assert.deepEqual(req.preserveFrom.identity,[]);assert.deepEqual(req.preserveFrom.reference,['构图']);
   await p.click('[aria-label="使用人物卡"]');assert.equal(column.disabled,false);assert.equal(p.query('[aria-label="人物卡保留：发型"]').getAttribute('aria-pressed'),'true');
  }finally{await p.close();}
 }
});

test('choosing no character updates both the current selection and hover defaults without removing saved preservation',async()=>{
 const state=stateFixture();state.prefs.quick.inputs={source:false,recipe:false,identity:true,decompose:true,white:true};state.draft.inputs={source:true,recipe:true,identity:true,decompose:false,white:false};const p=await page(appHarness,state);try{
  await p.select('[aria-label="当前人物卡"]','');await p.settle();
  const saved=p.calls.filter(c=>c.op==='prefs.save').at(-1);assert.equal(saved.prefs.quick.characterId,'');assert.equal(saved.prefs.quick.inputs.identity,false);
  assert.deepEqual(saved.prefs.quick.inputs,{...state.prefs.quick.inputs,identity:false});
  assert.equal(p.query('[aria-label="使用人物卡"]').checked,false);assert.equal(p.query('[aria-label="一键生成"]').disabled,false);
  await p.click('[aria-label="一键生成"]');const req=p.calls.filter(c=>c.op==='job.prepare').at(-1)?.request;assert.ok(req);assert.equal(req.inputs.identity,false);assert.deepEqual(req.preserveFrom.identity,[]);
  assert.equal(req.inputs.source,true);assert.equal(req.inputs.white,false);assert.equal(req.inputs.decompose,false);
  assert.equal(p.query('[aria-label="人物卡保留：发型"]').getAttribute('aria-pressed'),'true');
 }finally{await p.close();}
});

test('editing a manual recipe selects it and an explicit later opt-out stays respected',async()=>{
 const state=stateFixture();state.draft.inputs={source:false,recipe:false,identity:true,decompose:false,white:false};
 const p=await page(appHarness,state);try{
  assert.match(p.query('.recipe-reference-toggle').textContent,/不参与生成/);
  await p.input('[aria-label="创作提示词"]','蓝色方块放在黄色桌面上');
  assert.equal(p.query('[aria-label="使用反推配方"]').checked,true);
  await p.click('[aria-label="生成"]');let req=p.calls.filter(c=>c.op==='job.create').at(-1)?.request;
  assert.equal(req?.prompt,'蓝色方块放在黄色桌面上');assert.equal(req?.inputs.recipe,true);
  await p.click('[aria-label="使用反推配方"]');await p.click('[aria-label="生成"]');
  req=p.calls.filter(c=>c.op==='job.create').at(-1)?.request;assert.equal(req?.inputs.recipe,false);
  assert.match(p.query('.recipe-reference-toggle').textContent,/不参与生成/);
 }finally{await p.close();}
});

test('reference picker routes upload paste and drop to the selected slot without generating',async()=>{
 for(const [slot,label,method] of [['source','样片','upload'],['decompose','拆解','paste'],['white','白模','drop']] as const){
  const state=stateFixture();state.draft.outputs=['reverse'];state.draft.inputs={source:false,recipe:false,identity:true,decompose:false,white:false};
  state.draft.preparationJobs={decompose:'pending-board',white:'pending-white'};
  const p=await page(appHarness,state);try{
   await p.click(`[aria-label="添加${label}参考"]`);assert.match(p.query('.modal h2').textContent,new RegExp(label+'参考'));
   if(method==='upload')await p.attach('.reference-picker input[type="file"]');
   else{
    const file=new p.w.File(['fixture-image'],`${label}.png`,{type:'image/png'});const e=new p.w.Event(method==='paste'?'paste':'drop',{bubbles:true,cancelable:true});
    Object.defineProperty(e,method==='paste'?'clipboardData':'dataTransfer',{value:{files:[file]}});
    (method==='paste'?p.w:p.query('.reference-dropzone')).dispatchEvent(e);await p.settle();await p.settle();await p.settle();
    assert.equal(e.defaultPrevented,true);
   }
   const saved=p.calls.filter(c=>c.op==='draft.save').at(-1);assert.ok(saved);assert.equal(saved.inputs[slot],true);
   assert.equal(saved.prompt,'本次画面要求');assert.equal(saved.inputs.recipe,false);assert.equal(saved.inputs.identity,true);assert.deepEqual(saved.outputs,['reverse']);
   if(slot==='source'){assert.equal(saved.sourceId,'source');assert.deepEqual(saved.inputs.extraSourceIds,['uploaded-1']);assert.equal(saved.preparationJobs.white,'pending-white');}
   else{assert.equal(saved.sourceId,'source');assert.equal(saved.inputs[`${slot}Id`],'uploaded-1');assert.equal(saved.preparationJobs[slot],undefined);assert.equal(saved.preparationJobs[slot==='white'?'decompose':'white'],slot==='white'?'pending-board':'pending-white');}
   assert.equal(p.calls.filter(c=>c.op==='asset.add').length,1);assert.equal(p.calls.find(c=>c.op==='asset.add').setDraft,false);
   assert.equal(p.w.document.querySelector('.reference-picker'),null);assert.equal(p.calls.some(c=>c.op==='job.create'||c.op==='job.prepare'),false);
   await p.click('[aria-label="生成"]');const req=p.calls.find(c=>c.op==='job.create')?.request;assert.ok(req);assert.equal(req.inputs[slot],true);
   if(slot!=='source')assert.equal(req.inputs[`${slot}Id`],'uploaded-1');
  }finally{await p.close();}
 }
});

test('reference picker can paste from its button or choose an ordinary asset as a derived reference',async()=>{
 const state=stateFixture();state.draft.inputs={source:false,recipe:true,identity:true,decompose:false,white:false};
 const p=await page(appHarness,state);try{
  await p.click('[aria-label="添加白模参考"]');Object.defineProperty(p.w.navigator,'clipboard',{configurable:true,value:{read:async()=>[{types:['image/png'],getType:async()=>new p.w.Blob(['clipboard'],{type:'image/png'})}]}});
  await p.click('[aria-label="粘贴白模参考"]');await p.settle();await p.settle();
  assert.equal(p.query('[aria-label="使用白模参考"]').checked,true);assert.equal(p.query('[aria-label="选择白模参考"]').value,'uploaded-1');
  await p.click('[aria-label="添加拆解参考"]');
  assert.equal(p.query('[aria-label="只看拆解参考库"]').checked,true);
  assert.equal(p.w.document.querySelector('[aria-label="选作拆解参考：coat"]'),null);
  await p.click('[aria-label="只看拆解参考库"]');
  await p.click('[aria-label="选作拆解参考：coat"]');await p.settle();
  const saved=p.calls.filter(c=>c.op==='draft.save').at(-1);assert.equal(saved.inputs.decomposeId,'coat');assert.equal(saved.inputs.decompose,true);assert.equal(saved.inputs.whiteId,'uploaded-1');assert.equal(saved.inputs.white,true);assert.equal(saved.sourceId,'source');
 }finally{await p.close();}
});

test('closing the reference picker during upload never assigns a late image or another slot',async()=>{
 const state=stateFixture();const p=await page(appHarness,state);try{
  await p.click('[aria-label="添加白模参考"]');p.holdUpload();await p.attach('.reference-picker input[type="file"]');
  await p.click('.modal [aria-label="关闭"]');await p.click('[aria-label="添加拆解参考"]');p.releaseUpload();await p.settle();await p.settle();
  assert.equal(p.calls.some(c=>c.op==='draft.save'),false);assert.equal(p.query('[aria-label="使用白模参考"]').checked,false);assert.equal(p.query('[aria-label="使用拆解参考"]').checked,false);
  assert.match(p.query('.modal h2').textContent,/拆解参考/);
 }finally{await p.close();}
});

test('reference picker rejects multiple images, preserves text paste and ignores repeated pastes during import',async()=>{
 const p=await page(appHarness,stateFixture());try{
  await p.click('[aria-label="添加线稿参考"]');
  const paste=(files:any[])=>{const event=new p.w.Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{files}});p.w.dispatchEvent(event);return event;};
  assert.equal(paste([]).defaultPrevented,false);
  const file=new p.w.File(['image'],'静物.png',{type:'image/png'});
  paste([file,file]);await p.settle();assert.match(p.query('.reference-picker [role="alert"]').textContent,/只选择一张/);
  assert.equal(p.calls.some(c=>c.op==='asset.add'||c.op==='draft.save'),false);
  Object.defineProperty(p.w.navigator,'clipboard',{configurable:true,value:{read:async()=>{throw new Error('denied');}}});
  await p.click('[aria-label="粘贴线稿参考"]');assert.match(p.query('.reference-picker [role="alert"]').textContent,/Ctrl\+V/);
  p.holdUpload();paste([file]);paste([file]);
  await waitForUiState(()=>p.calls.some(c=>c.op==='asset.add'),'Paste upload did not reach the asset store');
  assert.equal(p.calls.filter(c=>c.op==='asset.add').length,1);
  p.releaseUpload();
  await waitForUiState(()=>!!p.query('[aria-label="使用线稿参考"]').checked,'Pasted sketch did not become active');
  assert.equal(p.calls.some(c=>c.op==='job.create'||c.op==='job.prepare'),false);
 }finally{p.releaseUpload();await p.close();}
});

test('EvoLink choice and model controls save validated options and generate directly without quote approval',async()=>{
 const state=stateFixture(),p=await page(appHarness,state);try{
  const readback=async()=>{state.prefs.quick.provider='evolink';state.prefs.evolink=p.calls.filter(c=>c.op==='prefs.save'&&c.prefs.evolink).at(-1).prefs.evolink;await p.changed(state);};
  const evo=Array.from(p.w.document.querySelectorAll('[aria-label="生成通道"] button')).find(b=>b.textContent==='EvoLink API')!;assert.ok(evo);(evo as any).click();await p.settle();
  assert.equal(p.calls.find(c=>c.op==='prefs.save'&&c.prefs.quick?.provider==='evolink')?.prefs.quick.provider,'evolink');
  assert.equal(p.query('[aria-label="EvoLink 生图模型"]').value,'doubao-seedream-5.5');
  assert.deepEqual(Array.from(p.query('[aria-label="EvoLink 分辨率"]').options).map((o:any)=>o.value),['1K','1.5K','2K']);
  assert.equal(p.w.document.querySelector('[aria-label="EvoLink 质量"]'),null);
  await p.select('[aria-label="EvoLink 分辨率"]','1.5K');await readback();
  await p.select('[aria-label="EvoLink 生图模型"]','gpt-image-2');await readback();
  assert.equal(p.query('[aria-label="EvoLink 分辨率"]').value,'1K');
  assert.ok(p.w.document.querySelector('[aria-label="EvoLink 质量"]'));
  await p.select('[aria-label="EvoLink 生图模型"]','doubao-seedream-4.5');
  await readback();
  assert.deepEqual(p.calls.filter(c=>c.op==='prefs.save'&&c.prefs.evolink).at(-1).prefs.evolink,{model:'doubao-seedream-4.5',resolution:'2K',quality:'medium'});
  await p.click('[aria-label="生成"]');assert.equal(p.calls.find(c=>c.op==='job.create')?.request.provider,'evolink');assert.equal(p.w.document.querySelector('[role="alertdialog"]'),null);
 }finally{await p.close();}
});

test('EvoLink receipt appears in details and failed jobs can explicitly switch to the API',async()=>{
 const state=stateFixture();const job=detailJob(state,{status:'failed'});state.jobs=[job];
 const p=await page(`import {Queue} from './src/ui/Queue';createRoot(document.getElementById('root')).render(<Queue state={window.__state} notify={()=>{}} onAsset={()=>{}} onPrompt={()=>{}} onJob={()=>{}}/>);`,state);
 try{const button=Array.from(p.w.document.querySelectorAll('button')).find(b=>b.textContent==='换用EvoLink API重试')!;assert.ok(button);button.click();await p.settle();assert.deepEqual(p.calls.find(c=>c.op==='job.switchProvider'),{portraitStudio:1,op:'job.switchProvider',id:job.id,provider:'evolink',expectedAttempt:null});}finally{await p.close();}
 job.snapshot={...job.snapshot,provider:'evolink',evolink:{model:'gpt-image-2',resolution:'2K',quality:'high'}};job.evolinkReceipt={taskId:'task-test',chargedCredits:1.3};
 const detail=await page(`import {JobDetail} from './src/ui/JobDetail';createRoot(document.getElementById('root')).render(<JobDetail state={window.__state} jobId={window.__state.jobs[0].id} notify={()=>{}} onAsset={()=>{}}/>);`,state);
 try{assert.match(detail.w.document.body.textContent,/GPT Image 2.*2K.*精细/);assert.match(detail.w.document.body.textContent,/1.3 积分（已结算）/);}finally{await detail.close();}
});

test('prepared image details in gallery and library assign and check the correct reference without replacing the sample',async()=>{
 for(const kind of ['white','decompose'] as const)for(const entry of ['gallery','library'] as const){
  const state=stateFixture();const other=kind==='white'?'decompose':'white';const label=kind==='white'?'白模':'拆解';const id=`saved-${kind}`;
  addPreparationAsset(state,kind,id);addPreparationAsset(state,other,'other-reference');
  state.draft.outputs=['reverse'];state.draft.promptSourceId='source';state.draft.preparationJobs={[kind]:'pending-new',[other]:'other-pending'};
  state.draft.inputs={source:false,recipe:true,identity:true,decompose:other==='decompose',white:other==='white',[`${other}Id`]:'other-reference'};
  const pending=detailJob(state,{id:'pending-new',kind,status:'generating',resultIds:[]});state.jobs=[pending];
  const p=await page(appHarness,state);try{
   if(entry==='library')await p.click('[title="打开资产库"]');
   const tile=entry==='gallery'?'.gallery-image':'.asset-tile .image-button';const image=p.query(`${tile} [alt="${id}"], ${tile} [aria-label="${id}"]`);image.closest('button').click();await p.settle();
   await p.click(`[aria-label="用作${label}参考"]`);assert.equal(p.w.document.querySelector('.asset-detail'),null);
   const saved=p.calls.filter(c=>c.op==='draft.save').at(-1);assert.ok(saved);
   assert.equal(saved.sourceId,'source');assert.equal(saved.prompt,'本次画面要求');assert.equal(saved.promptSourceId,'source');assert.deepEqual(saved.outputs,['reverse']);
   assert.deepEqual(saved.inputs,{...state.draft.inputs,[kind]:true,[`${kind}Id`]:id});assert.deepEqual(saved.preparationJobs,{[other]:'other-pending'});
   assert.equal(p.query(`[aria-label="使用${label}参考"]`).checked,true);assert.equal(p.query(`[aria-label="选择${label}参考"]`).value,id);
   assert.equal(p.query('[aria-label="当前人物卡"]').value,'current-card');assert.equal(p.calls.some(c=>c.op==='job.create'||c.op==='job.prepare'),false);
   // A late completion from the replaced automatic binding must not overwrite the manual selection.
   const updated=structuredClone(state);updated.draft={sourceId:saved.sourceId,prompt:saved.prompt,promptSourceId:saved.promptSourceId,inputs:saved.inputs,outputs:saved.outputs,preparationJobs:saved.preparationJobs};
   updated.jobs=[{...pending,status:'done',resultIds:['late-result']}];addPreparationAsset(updated,kind,'late-result','source');await p.changed(updated);await p.settle();
   assert.equal(p.query(`[aria-label="选择${label}参考"]`).value,id);
   // Leave the other pending slot unchecked; its saved selection should remain available.
   await p.click(`[aria-label="使用${other==='white'?'白模':'拆解'}参考"]`);await p.click('[aria-label="生成"]');
   const req=p.calls.find(c=>c.op==='job.create')?.request;assert.ok(req);assert.equal(req.inputs[`${kind}Id`],id);assert.equal(req.inputs[kind],true);assert.equal(req.inputs.source,false);assert.equal(req.sourceId,'source');assert.equal(req.characterId,'current-card');
  }finally{await p.close();}
 }
});

test('white or decompose reference enables direct generation with an empty checked recipe and preserves later written text',async()=>{
 for(const kind of ['white','decompose'] as const){
  const state=stateFixture(),label=kind==='white'?'白模':'拆解',id=`saved-${kind}`;addPreparationAsset(state,kind,id);
  state.draft.prompt='';state.draft.inputs={source:false,recipe:true,identity:true,decompose:false,white:false};
  const p=await page(appHarness,state);try{
   assert.equal(p.query('[aria-label="生成"]').disabled,true);
   await p.select(`[aria-label="选择${label}参考"]`,id);await p.click(`[aria-label="使用${label}参考"]`);
   assert.equal(p.query('[aria-label="生成"]').disabled,false);assert.equal(p.query('[aria-label="使用反推配方"]').checked,true);
   assert.match(p.query('.recipe-reference-toggle').textContent,/空配方，按图片参考生成/);assert.equal(p.query('[aria-label="创作提示词"]').value,'');
   await p.click('[aria-label="生成"]');let req=p.calls.filter(c=>c.op==='job.create').at(-1)?.request;assert.ok(req);
   assert.equal(req.prompt,'');assert.equal(req.inputs[kind],true);assert.equal(req.inputs[`${kind}Id`],id);assert.equal(req.inputs.source,false);assert.equal(req.characterId,'current-card');assert.equal(p.calls.some(c=>c.op==='job.prepare'),false);
   await p.input('[aria-label="创作提示词"]','后来填写的场景要求');await p.click('[aria-label="生成"]');req=p.calls.filter(c=>c.op==='job.create').at(-1).request;assert.equal(req.prompt,'后来填写的场景要求');assert.equal(req.inputs.recipe,true);
   await p.input('[aria-label="创作提示词"]','');await p.click(`[aria-label="使用${label}参考"]`);assert.equal(p.query('[aria-label="生成"]').disabled,true);
  }finally{await p.close();}
 }
});

test('oneclick can prepare only a white or decompose image and generate without writing a recipe',async()=>{
 for(const [kind,label] of [['white','白模'],['decompose','拆解']] as const){
  const state=stateFixture();state.draft.prompt='';state.draft.outputs=[kind];state.draft.inputs={source:false,recipe:true,identity:true,decompose:false,white:false};
  const p=await page(appHarness,state);try{
   await waitForUiState(()=>!!p.w.document.querySelector('[aria-label="生成"]'),'The workbench did not finish mounting');
   assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,false);
   assert.equal(p.query(`[aria-label="输出${label}"]`).checked,true);await p.click('[aria-label="一键生成"]');
   const call=p.calls.find(c=>c.op==='job.prepare');assert.ok(call);assert.deepEqual(call.outputs,[kind]);assert.equal(call.generateAfter,true);assert.equal(call.request.prompt,'');assert.equal(call.request.inputs.recipe,true);
  }finally{await p.close();}
 }
});

test('reference selectors offer saved preparation images across samples without automatically choosing one',async()=>{
 const state=stateFixture();addPreparationAsset(state,'white','history-white');addPreparationAsset(state,'decompose','history-board');addPreparationAsset(state,'white','deleted-white');state.assets.find(a=>a.id==='deleted-white')!.deletedAt=20;
 state.jobs=[detailJob(state,{id:'legacy-board-job',kind:'decompose',status:'done',resultIds:['legacy-board']}),detailJob(state,{id:'pending-board-job',kind:'decompose',status:'generating',resultIds:['unfinished-board']})];
 state.jobs[0].snapshot.sourceId='other-source';state.assets.push(...['legacy-board','unfinished-board'].map(id=>({...state.assets[0],id,name:id})));
 const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="选择白模参考"]').value,'');assert.equal(p.query('[aria-label="使用白模参考"]').checked,false);
  const options=(kind:string)=>Array.from(p.query(`[aria-label="选择${kind}参考"]`).options).map((o:any)=>o.value);
  assert.deepEqual(options('白模'),['','history-white']);assert.deepEqual(new Set(options('拆解')),new Set(['','history-board','legacy-board']));
  await p.select('[aria-label="选择白模参考"]','history-white');assert.equal(p.query('[aria-label="使用白模参考"]').disabled,false);await p.click('[aria-label="使用白模参考"]');
  await p.click('[aria-label="生成"]');const req=p.calls.find(c=>c.op==='job.create')?.request;assert.equal(req?.inputs.whiteId,'history-white');assert.equal(req?.inputs.white,true);
 }finally{await p.close();}
});

test('preparation detail actions use saved output metadata and exclude ordinary or deleted images',async()=>{
 for(const scenario of ['ordinary','legacy-white','deleted-white'] as const){
  const state=stateFixture();if(scenario!=='ordinary'){state.jobs=[detailJob(state,{kind:'white',status:'done',resultIds:['result']})];if(scenario==='deleted-white')state.assets.find(asset=>asset.id==='result')!.deletedAt=20;}
  const p=await page(`import {AssetDetail} from './src/ui/Assets';function Fixture(){const [chosen,setChosen]=useState(null);return <><AssetDetail state={window.__state} assetId="result" notify={()=>{}} onContinue={()=>{}} onStartSeries={()=>{}} onUseSource={()=>{}} onUseReference={async(id,kind)=>setChosen({id,kind})} onSelect={()=>{}}/><output>{JSON.stringify(chosen)}</output></>;}createRoot(document.getElementById('root')!).render(<Fixture/>);`,state);try{
   if(scenario==='legacy-white'){await p.click('[aria-label="用作白模参考"]');assert.deepEqual(p.value(),{id:'result',kind:'white'});}else assert.equal(p.w.document.querySelector('[aria-label="用作白模参考"], [aria-label="用作拆解参考"]'),null);
   assert.equal([...p.w.document.querySelectorAll('button')].some(button=>button.textContent==='用这张图拍一套'),scenario==='ordinary');
  }finally{await p.close();}
 }
});

test('preparation selection confirms only chosen outputs; oneclick carries selected preparation dependencies',async()=>{
 const p=await page(appHarness,stateFixture());try{
  await p.click('[aria-label="输出反推"]');await p.click('[aria-label="输出拆解"]');await p.click('[aria-label="输出白模"]');
  assert.equal(p.calls.some(c=>c.op==='job.prepare'),false);await p.click('[aria-label="确认输出"]');
  let call=p.calls.find(c=>c.op==='job.prepare');assert.ok(call);assert.deepEqual(call.outputs,['decompose','white']);assert.equal(call.generateAfter,false);
  await p.click('[aria-label="一键生成"]');call=p.calls.filter(c=>c.op==='job.prepare').at(-1);assert.equal(call.generateAfter,true);assert.deepEqual(call.outputs,['decompose','white']);
 }finally{await p.close();}
});

test('generation respects unchecked recipe and sample while selected derived images have independent previews',async()=>{
 const state=stateFixture();(state.draft as any).inputs={source:true,recipe:true,identity:true,decompose:true,white:false,decomposeId:'board'};
 state.assets.push({...state.assets[0],id:'board',name:'拆解参考'});const p=await page(appHarness,state);try{
  await p.click('[aria-label="使用样片参考"]');await p.click('[aria-label="使用反推配方"]');
  assert.match(p.query('.mode-options .selected').textContent,/不传样片原图/);
  const before=p.query('[aria-label="使用拆解参考"]').checked;await p.click('[aria-label="预览拆解参考"]');assert.equal(p.query('[aria-label="使用拆解参考"]').checked,before);await p.click('[aria-label="关闭图片预览"]');
  await p.click('[aria-label="生成"]');const req=p.calls.find(c=>c.op==='job.create')?.request;assert.ok(req);assert.equal(req.inputs.source,false);assert.equal(req.inputs.recipe,false);assert.equal(req.inputs.decompose,true);assert.equal(req.inputs.decomposeId,'board');
 }finally{await p.close();}
});

test('new bound results fill only matching sample slots and source replacement clears old selections',async()=>{
 const state=stateFixture();state.draft.preparationJobs={decompose:'decompose-new'};state.draft.promptSourceId='source';const pending=detailJob(state,{kind:'decompose',status:'generating',id:'decompose-new',stage:'制作拆解',resultIds:[]});pending.snapshot.sourceId='source';state.jobs=[pending];const p=await page(appHarness,state);try{
  const ready=structuredClone(state);ready.jobs[0]={...pending,status:'done',resultIds:['new-board']};ready.assets.push({...state.assets[0],id:'new-board',name:'本次拆解'});await p.changed(ready);await p.settle();
  assert.equal(p.query('[aria-label="选择拆解参考"]').value,'new-board');assert.equal(p.query('[aria-label="使用拆解参考"]').checked,false);await p.click('[aria-label="使用拆解参考"]');
  await p.attach('.source-toolbar input[type="file"]');assert.equal(p.query('[aria-label="选择拆解参考"]').value,'new-board');await p.click('[aria-label="移除本次样片"]');assert.equal(p.query('[aria-label="选择拆解参考"]').value,'');assert.equal(p.query('[aria-label="使用拆解参考"]').checked,false);assert.equal(p.query('[aria-label="创作提示词"]').value,'');
  await p.changed({...ready,draft:{sourceId:'uploaded-1',prompt:''}});assert.equal(p.query('[aria-label="选择拆解参考"]').value,'');
 }finally{await p.close();}
});

test('manual recipe survives a new sample and clears its old automatic provenance',async()=>{
 const state=stateFixture();(state.draft as any).promptSourceId='source';const p=await page(appHarness,state);try{
  await p.input('[aria-label="创作提示词"]','我手写的通用摄影要求');await p.attach('.source-toolbar input[type="file"]');
  assert.equal(p.query('[aria-label="创作提示词"]').value,'我手写的通用摄影要求');const saved=p.calls.filter(c=>c.op==='draft.save').at(-1);assert.equal(saved.promptSourceId,undefined);
 }finally{await p.close();}
});

test('reopening fills only the exact bound output and a failed binding never falls back to old success',async()=>{
 const state=stateFixture();state.draft.preparationJobs={white:'finished-while-closed'};const ready=detailJob(state,{id:'finished-while-closed',kind:'white',status:'done',createdAt:10,resultIds:['new-white']});ready.snapshot.sourceId='source';state.jobs=[ready];state.assets.push({...state.assets[0],id:'new-white',name:'已完成白模'});
 let p=await page(appHarness,state);try{await p.settle();assert.equal(p.query('[aria-label="选择白模参考"]').value,'new-white',JSON.stringify(p.calls.filter(c=>c.op==='draft.save')));assert.equal(p.query('[aria-label="使用白模参考"]').checked,false);}finally{await p.close();}
 state.draft.preparationJobs={white:'newer-failed'};state.jobs.push({...ready,id:'newer-failed',createdAt:20,status:'failed',resultIds:[]});p=await page(appHarness,state);try{await waitForUiState(()=>!!p.w.document.querySelector('[aria-label="选择白模参考"]'),'重新打开工作台后应挂载白模选择器');assert.equal(p.query('[aria-label="选择白模参考"]').value,'');assert.equal(p.query('[aria-label="使用白模参考"]').disabled,true);}finally{await p.close();}
 delete state.draft.preparationJobs;p=await page(appHarness,state);try{await p.settle();assert.equal(p.query('[aria-label="选择白模参考"]').value,'');}finally{await p.close();}
});

test('completion respects manual reference choice and does not recheck an unchecked reference',async()=>{
 const state=stateFixture();state.draft.preparationJobs={white:'white-pending'};state.draft.inputs={source:true,recipe:true,identity:true,decompose:false,white:true,whiteId:'old-white'};
 const pending=detailJob(state,{id:'white-pending',kind:'white',status:'generating',resultIds:[]});pending.snapshot.sourceId='source';state.jobs=[pending];state.assets.push({...state.assets[0],id:'old-white',name:'旧白模'},{...state.assets[0],id:'new-white',name:'新白模'});
 let p=await page(appHarness,state);try{await p.click('[aria-label="使用白模参考"]');await p.changed({...state,jobs:[{...pending,status:'done',resultIds:['new-white']}]});await p.settle();assert.equal(p.query('[aria-label="选择白模参考"]').value,'new-white');assert.equal(p.query('[aria-label="使用白模参考"]').checked,false);}finally{await p.close();}
 p=await page(appHarness,state);try{await p.select('[aria-label="选择白模参考"]','');await p.changed({...state,jobs:[{...pending,status:'done',resultIds:['new-white']}]});await p.settle();assert.equal(p.query('[aria-label="选择白模参考"]').value,'');}finally{await p.close();}
});

test('empty preparation selection disables confirm and oneclick while ordinary generation remains available',async()=>{
 const p=await page(appHarness,stateFixture());try{await p.click('[aria-label="输出反推"]');assert.equal(p.query('[aria-label="确认输出"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,true);assert.equal(p.query('[aria-label="生成"]').disabled,false);}finally{await p.close();}
});

test('selected old output cannot bypass a pending or failed replacement, but explicit manual choice can',async()=>{
 for(const status of ['generating','failed','cancelled','interrupted'] as const){
  const state=stateFixture();state.draft.prompt='';state.draft.preparationJobs={white:'replacement'};state.draft.outputs=['white'];state.draft.inputs={source:true,recipe:true,identity:true,decompose:false,white:true,whiteId:'old-white'};
  const pending=detailJob(state,{id:'replacement',kind:'white',status,resultIds:[]});pending.snapshot.sourceId='source';state.jobs=[pending];state.assets.push({...state.assets[0],id:'old-white',name:'旧白模'});
  const p=await page(appHarness,state);try{
   assert.equal(p.query('[aria-label="生成"]').disabled,true,status);await p.click('[aria-label="生成"]');assert.equal(p.calls.some(c=>c.op==='job.create'),false);assert.match(p.query('.dock-action-feedback').textContent,/白模/);
   assert.equal(p.query('[aria-label="一键生成"]').disabled,false,'oneclick creates its own exact replacement');
   await p.select('[aria-label="选择白模参考"]','old-white');assert.equal(p.query('[aria-label="生成"]').disabled,false,'manual choice releases the automatic binding');
   await p.click('[aria-label="生成"]');assert.equal(p.calls.find(c=>c.op==='job.create').request.inputs.whiteId,'old-white');
  }finally{await p.close();}
 }
});

test('switching a bound preparation provider adopts its new job ID and completed result',async()=>{
 const state=stateFixture();state.draft.preparationJobs={white:'failed-white'};state.draft.inputs={source:true,recipe:true,identity:true,decompose:false,white:true,whiteId:'old-white'};
 const failed=detailJob(state,{id:'failed-white',kind:'white',status:'failed',resultIds:[]});failed.snapshot.sourceId='source';state.jobs=[failed];state.assets.push({...state.assets[0],id:'old-white',name:'旧白模'});
 const p=await page(appHarness,state);try{
  const updated=structuredClone(state);updated.draft.preparationJobs={white:'retry-white'};updated.jobs.push({...failed,id:'retry-white',retryOf:failed.id,status:'done',resultIds:['new-white']});updated.assets.push({...state.assets[0],id:'new-white',name:'重试白模'});await p.changed(updated);await p.settle();
  assert.equal(p.query('[aria-label="选择白模参考"]').value,'new-white');assert.equal(p.query('[aria-label="使用白模参考"]').checked,true);assert.equal(p.query('[aria-label="生成"]').disabled,false);
 }finally{await p.close();}
});

test('removing a sample clears its automatic recipe but preserves explicitly edited text',async()=>{
 for(const manual of [false,true]){
  const state=stateFixture();state.draft.promptSourceId='source';const p=await page(appHarness,state);try{
   if(manual)await p.input('[aria-label="创作提示词"]','手写摄影要求');
   await p.click('[aria-label="移除本次样片"]');assert.equal(p.query('[aria-label="创作提示词"]').value,manual?'手写摄影要求':'');
   await p.attach('.source-toolbar input[type="file"]');assert.equal(p.query('[aria-label="创作提示词"]').value,manual?'手写摄影要求':'');
  }finally{await p.close();}
 }
});

test('selected missing reference can be unchecked and changed output choices are not shown as saved defaults',async()=>{
 const state=stateFixture();state.draft.inputs={source:true,recipe:true,identity:true,decompose:true,decomposeId:'missing',white:false};const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="使用拆解参考"]').disabled,false);await p.click('[aria-label="使用拆解参考"]');assert.equal(p.query('[aria-label="使用拆解参考"]').checked,false);assert.equal(p.query('[aria-label="使用拆解参考"]').disabled,true);
  await p.click('[aria-label="输出拆解"]');assert.match(p.query('.requirements-save [role="status"]').textContent,/未保存为默认/);await p.click('[aria-label="保存保留与修改快捷设置"]');
  const saveStatus=p.query('.requirements-save [role="status"]');
  // Preference and debounced draft acknowledgements can arrive on separate renders.
  const deadline=Date.now()+1500;
  while(!saveStatus.textContent.startsWith('已保存为默认')&&Date.now()<deadline)await p.settle();
  assert.match(saveStatus.textContent,/^已保存为默认/);
 }finally{await p.close();}
});

test('fixed preparation prompts edit independently and restoring defaults does not submit a job',async()=>{
 const state=stateFixture();const p=await page(`import {PreparationSettings} from './src/ui/PreparationSettings';createRoot(document.getElementById('root')!).render(<PreparationSettings prefs={window.__state.prefs} notify={()=>{}}/>);`,state);try{
  const white=p.query('[aria-label="白模固定提示词"]').value;await p.input('[aria-label="拆解固定提示词"]','只拆解本图可见服装和配饰');await p.click('[aria-label="保存拆解与白模提示词"]');let saved=p.calls.filter(c=>c.op==='prefs.save').at(-1).prefs;assert.equal(saved.preparationPrompts.decompose,'只拆解本图可见服装和配饰');assert.equal(saved.preparationPrompts.white,white);assert.deepEqual(Object.keys(saved),['preparationPrompts']);
  await p.click('[aria-label="恢复默认拆解提示词"]');assert.match(p.query('[aria-label="拆解固定提示词"]').value,/通用角色装饰性元素拆解提示词/);assert.equal(p.calls.some(c=>c.op==='job.create'||c.op==='job.prepare'),false);
 }finally{await p.close();}
});

test('preserve tags support controlled add, rename, delete and toggle in separate sources',async()=>{
 const p=await page(preserveHarness);try{
  await p.input('[aria-label="新增人物卡保留标签"]','  眼睛  ');await p.click('[aria-label="添加人物卡保留标签"]');
  assert.deepEqual(p.value().value.identity,['人物','眼睛']);assert.deepEqual(p.value().options.identity,['人物','发型','眼睛']);
  await p.click('[aria-label="人物卡保留：眼睛"]');assert.deepEqual(p.value().value.identity,['人物']);
  await p.click('[aria-label="人物卡保留：眼睛"]');await p.click('[aria-label="重命名人物卡标签：眼睛"]');
  await p.input('[aria-label="人物卡标签新名称"]','眼神');await p.click('[aria-label="保存人物卡标签名称"]');
  assert.deepEqual(p.value().value.identity,['人物','眼神']);assert.ok(!p.value().options.identity.includes('眼睛'));
  await p.click('[aria-label="删除人物卡标签：眼神"]');assert.deepEqual(p.value().value.identity,['人物']);assert.ok(!p.value().options.identity.includes('眼神'));
  await p.input('[aria-label="新增参考图保留标签"]','背景');p.query('[aria-label="新增参考图保留标签"]').dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await p.settle();
  assert.deepEqual(p.value().value.reference,['背景']);assert.equal(p.w.document.querySelectorAll('button button').length,0);
 }finally{await p.close();}
});

test('preserve add ignores IME Enter and reports empty or duplicate names',async()=>{
 const p=await page(preserveHarness);try{
  await p.input('[aria-label="新增人物卡保留标签"]','发色');p.query('[aria-label="新增人物卡保留标签"]').dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true}));await p.settle();
  assert.deepEqual(p.value().options.identity,['人物','发型']);
  p.query('[aria-label="新增人物卡保留标签"]').dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await p.settle();assert.ok(p.value().value.identity.includes('发色'));
  await p.input('[aria-label="新增人物卡保留标签"]','发色');await p.click('[aria-label="添加人物卡保留标签"]');assert.match(p.query('[role="alert"]').textContent,/已存在/);
  await p.input('[aria-label="新增人物卡保留标签"]','  ');await p.click('[aria-label="添加人物卡保留标签"]');assert.match(p.query('[role="alert"]').textContent,/名称/);
 }finally{await p.close();}
});

test('same tag selected from two sources is visible as a conflict without moving either selection',async()=>{
 const p=await page(preserveHarness);try{await p.input('[aria-label="新增参考图保留标签"]','人物');await p.click('[aria-label="添加参考图保留标签"]');assert.deepEqual(p.value().value,{identity:['人物'],reference:['人物']});assert.match(p.query('[role="alert"]').textContent,/人物.*(两|来源|同时)/);}finally{await p.close();}
});

test('modification text and uploaded attachment instructions propagate and removing only detaches',async()=>{
 const p=await page(modificationHarness(['source','identity','portrait']));try{
  await p.input('[aria-label="希望修改"]','只把头发改成粉红色');assert.equal(p.value().text,'只把头发改成粉红色');
  const file=new p.w.File(['unit-test-image'],'眼镜.png',{type:'image/png'});const picker=p.query('input[type="file"]');Object.defineProperty(picker,'files',{configurable:true,value:[file]});picker.dispatchEvent(new p.w.Event('change',{bubbles:true}));await p.settle();await p.settle();
  assert.equal(p.calls.find(c=>c.op==='asset.add').setDraft,false);assert.deepEqual(p.value().refs,[{assetId:'uploaded-1',instruction:''}]);assert.equal(p.value().uploading,false);
  await p.input('[aria-label="修改参考图 1 用途"]','仅参考黑框眼镜，不改变人物');assert.equal(p.value().refs[0].instruction,'仅参考黑框眼镜，不改变人物');
  assert.equal(p.query('[aria-label="希望修改"]').maxLength,8000);assert.equal(p.query('[aria-label="修改参考图 1 用途"]').maxLength,1000);
  await p.click('[aria-label="移除修改参考图 1"]');assert.deepEqual(p.value().refs,[]);assert.equal(p.calls.some(c=>/asset\.(delete|purge|update)/.test(c.op)),false);
 }finally{await p.close();}
});

test('modification editor shows the 99-image limit and rejects the hundredth input before uploading',async()=>{
 const p=await page(modificationHarness(Array.from({length:98},(_,i)=>'base-'+i)));try{
  assert.match(p.query('[data-testid="visual-budget"]').textContent,/98\s*\/\s*99/);assert.equal(p.query('[aria-label="上传修改参考图"]').disabled,false);
  await p.attach();assert.match(p.query('[data-testid="visual-budget"]').textContent,/99\s*\/\s*99/);assert.equal(p.query('[aria-label="上传修改参考图"]').disabled,true);
  const picker=p.query('input[type="file"]');Object.defineProperty(picker,'files',{configurable:true,value:[new p.w.File(['x'],'x.png',{type:'image/png'})]});picker.dispatchEvent(new p.w.Event('change',{bubbles:true}));await p.settle();assert.equal(p.calls.filter(c=>c.op==='asset.add').length,1);assert.match(p.query('[role="alert"]').textContent,/99/);
 }finally{await p.close();}
});

function stateFixture():AppState{
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='current-card';prefs.quick.preserveFrom={identity:['发型'],reference:['构图']};prefs.quick.modifications='快捷旧要求';prefs.quick.modificationReferences=[];prefs.quick.variables={keep:'existing-variable'};
 const template:Template={...structuredClone(DEFAULT_TEMPLATES.find(t=>t.kind==='continue')!),id:'continue-fixture',name:'延续主题',instruction:'延续当前主题。',preserve:[],change:[],variables:[],count:1,batch:'variants'};prefs.defaultContinueId=template.id;
 const creation:Creation={id:'creation',assetId:'result',jobId:'previous-job',createdAt:1,prompt:'旧画面要求',effectivePrompt:'实际完整工具指令',actualReferenceIds:['source','old-identity','old-portrait','coat'],snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'旧画面要求',sourceId:'source',initialSourceId:'source',identity:{cardId:'historical-card',name:'原作品人物',versionId:'old-version',referenceIds:['old-identity','old-portrait'],description:''},variables:{},preserve:['发型','服装','姿势'],preserveFrom:{identity:['发型'],reference:['服装','姿势']},modifications:'保留原有黑框眼镜',modificationReferences:[{assetId:'coat',instruction:'只参考外套款式'}]}};
 const ids=['source','result','current-source','current-portrait','old-identity','old-portrait','coat'];
 return {assets:ids.map(id=>({id,name:id,kind:id==='result'?'result':'source',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',...(id==='result'?{creationId:'creation'}:{})})),cards:[{id:'current-card',name:'全局当前人物',tags:[],description:'',sourceIds:['current-source'],mainSourceId:'current-source',activeVersionId:'current-version',versions:[{id:'current-version',assetId:'current-portrait',createdAt:1,confirmed:true}],createdAt:1,updatedAt:1}],templates:[structuredClone(DEFAULT_TEMPLATES[0]),template],jobs:[],creations:[creation],prefs,connection:{connected:true,loggedIn:true},draft:{sourceId:'source',prompt:'本次画面要求'}};
}
const appHarness=`import {App} from './src/ui/App';createRoot(document.getElementById('root')!).render(<App/>);`;

test('Codex consultation is opt-in and sends only the current question once, leaving local rules intact',async()=>{
 const p=await page(appHarness,stateFixture());
 const calls:Record<string,unknown>[]=[];
 let resolveReply:(value:unknown)=>void=()=>{};
 try{
  const rt=(p.w as any).chrome.runtime,send=rt.sendMessage;
  rt.sendMessage=async(m:Record<string,unknown>)=>{
   if(m.op==='agent.open')return {ok:true,data:{sessionId:'local-only-session',scopeRevision:1,capability:'local-rules',unsupported:[],canApply:false}};
   if(m.op==='agent.discuss')return {ok:true,data:{ok:true,sessionId:'local-only-session',scopeRevision:1,
    data:{intent:'advice',state:'DISCUSSING'}}};
   if(m.op==='agent.codexConsult'){
    calls.push({...m});
    return new Promise(resolve=>{resolveReply=resolve;});
   }
   return send(m);
  };
  const findButton=(text:string)=>{
   const button=Array.from(p.w.document.querySelectorAll('button')).find(item=>item.textContent===text);
   assert.ok(button,text);
   return button;
  };
  findButton('展开创作助手').click();
  await p.settle();await p.settle();
  assert.match(p.query('.creative-agent-scope').textContent,/本地规则/);
  await p.input('.creative-agent-composer textarea','仅在本地规则对话中的文字');
  findButton('发送').click();
  await p.settle();
  assert.match(p.query('.creative-agent-history').textContent,/仅在本地规则对话中的文字/);
  assert.equal(calls.length,0);
  const opener=findButton('Codex 文字咨询');
  opener.focus();opener.click();await p.settle();
  assert.equal(p.query('dialog h2').textContent,'Codex 文字咨询');
  assert.equal(p.query('dialog textarea').maxLength,4000);
  assert.equal(p.query('dialog textarea').value,'');
  const form=p.query('dialog form');
  const submit=()=>form.dispatchEvent(new p.w.Event('submit',{bubbles:true,cancelable:true}));
  await p.input('dialog textarea',' \n ');
  submit();await p.settle();assert.equal(calls.length,0);
  await p.input('dialog textarea','😀'.repeat(2000)+'字');
  submit();await p.settle();assert.equal(calls.length,0);
  const question='  使用侧光时，如何保留暗部层次？\n只回答一个建议。  ';
  await p.input('dialog textarea',question);
  const paste=new p.w.Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{files:[new p.w.File(['data'],'合成图.png',{type:'image/png'})]}});
  p.query('dialog textarea').dispatchEvent(paste);
  submit();submit();await p.settle();
  assert.deepEqual(calls,[{portraitStudio:1,op:'agent.codexConsult',text:question}]);
  assert.equal(p.calls.some(call=>call.op==='asset.add'),false);
  assert.match(p.query('dialog [role="status"]').textContent,/正在等待 Codex/);
  await p.click('dialog .modal-head button');
  assert.equal(p.w.document.activeElement,opener);
  opener.click();await p.settle();
  assert.equal(findButton('发送给 Codex').getAttribute('aria-disabled'),'true');
  resolveReply({ok:true,data:{text:'先控制主光和补光的光比。\n保留暗部纹理。'}});
  await p.settle();
  assert.equal(p.query('dialog section h3').textContent,'Codex 回复');
  assert.match(p.query('dialog section').textContent,/先控制主光和补光的光比/);
  assert.equal(p.query('dialog textarea').value,'');
  const failure='  手动核对失败场景  ';
  await p.input('dialog textarea',failure);
  for(const [error,publicReason] of [
   ['文字咨询需要 Codex 已登录 ChatGPT 帐户。',/登录映作文字咨询/],
   ['Codex 会附带个人指令文件，问题尚未发送。请在映作专用 Codex 目录登录 ChatGPT 后再咨询。',/问题尚未发送.*登录映作文字咨询/],
   ['不支持此本机操作。',/连接器尚不支持/],
   ['Codex 连接中断，未自动重发。',/连接已断开.*未自动重发/],
   ['已有一次 Codex 咨询正在等待回答。',/已有一次.*在途/],
   ['隔离候选未接模型通道，任务未发送。',/隔离候选.*尚未提交/],
   ['连接器响应超时，任务状态需核对',/已超时.*未自动重发/],
   ['Codex 连接中断，未自动重发。 [上游诊断原文]',/未收到可核实.*未自动重发/],
  ] as const){
   const previous:number=calls.length;
   p.query('dialog form').dispatchEvent(new p.w.Event('submit',{bubbles:true,cancelable:true}));
   await p.settle();
   resolveReply({ok:false,error});
   await p.settle();await p.settle();
   assert.equal(calls.length,previous+1);
   const message=p.query('dialog [role="alert"]').textContent;
   assert.match(message,publicReason);
   assert.doesNotMatch(message,/上游诊断原文/);
   assert.equal(p.query('dialog textarea').value,failure);
   assert.equal(p.w.document.querySelector('dialog section h3'),null);
  }
  await p.click('dialog .modal-head button');
  assert.match(p.query('.creative-agent-history').textContent,/仅在本地规则对话中的文字/);
 }finally{resolveReply({ok:false});await p.close();}
});

test('selecting a saved photography recipe checks the effective palette from the workbench and the library',async()=>{
 const {palette,swatch}=await import('../src/shared/color/color');
 const {builtinLibraries}=await import('../src/shared/parameter-catalog');
 const {blank}=await import('../src/shared/configurator');
 const lib=builtinLibraries.photographic_color,adoptedPalette={assetId:'archived',revision:1,palette:palette([swatch('#332211')])};
 const row={id:lib.library_id,libraryVersion:lib.version,preset:'',choice:{...blank(),adoptedPalette},text:'历史色彩'};
 const recipe:Template={...DEFAULT_TEMPLATES[0],id:'archived-recipe',kind:'generation',instruction:row.text,photography:{schema:1,modules:[row]}};
 for(const explicit of [false,true]){
  const state=stateFixture();state.templates.push(recipe);
  state.draft.inputs={identity:false,source:false,recipe:true,decompose:false,white:false,...(explicit?{parameters:[{id:'photographic_color',name:'当前摄影色彩',text:'当前冷色',adoptedPalette:{...adoptedPalette,assetId:'current'}}]}:{})};
  const p=await page(appHarness,state);
  try{
   const rt=(p.w as any).chrome.runtime,send=rt.sendMessage,checked:string[]=[];
   rt.sendMessage=async(m:any)=>{
    if(m.op==='studio.colors.checkAdoption'||m.op==='studio.colors.matchesAdoption'){
     checked.push(m.adoptedPalette.assetId);return {ok:true,data:m.adoptedPalette.assetId==='current'};
    }
    return send(m);
   };
   const selector='[aria-label="本次生图配方"]';
   await waitForUiState(()=>!!p.w.document.querySelector(selector),'工作台未完成载入本次生图配方');
   await p.select(selector,recipe.id);assert.equal(p.query(selector).value,explicit?recipe.id:'');
   if(explicit)await p.select(selector,'');
   [...p.w.document.querySelectorAll('button')].find(b=>b.textContent==='配方库')!.click();await p.settle();
   [...p.w.document.querySelectorAll('button')].find(b=>b.textContent==='使用这套')!.click();await p.settle();
   assert.equal(p.query(selector).value,explicit?recipe.id:'');
   assert.deepEqual(checked,explicit?['current','current']:['archived','archived']);
  }finally{await p.close();}
 }
});

test('body template can be selected alone, switched, and removed without changing the panel text',async()=>{
 const state=stateFixture();state.prefs.quick.modifications='';state.prefs.quick.preserveFrom={identity:[],reference:[]};
 state.draft.inputs={source:false,identity:false,recipe:false,decompose:false,white:false};
 const body={...DEFAULT_TEMPLATES[0],kind:'body' as const,id:'body-a',name:'自然站姿身材'};
 state.templates.push(body,{...body,id:'body-b',name:'运动体型'});
 const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="本次身材模板"]').value,'');
  for(const id of ['body-a','body-b']){
   await p.select('[aria-label="本次身材模板"]',id);
   await p.click('[aria-label="生成"]');
   const request=p.calls.filter(c=>c.op==='job.create').at(-1).request;
   assert.equal(request.inputs.bodyTemplateId,id);assert.equal(request.inputs.recipe,false);
  }
  await p.select('[aria-label="本次身材模板"]','');
  assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.equal(p.query('[aria-label="创作提示词"]').value,'本次画面要求');
 }finally{await p.close();}
});
test('saving and using a body template from the library keeps the current image recipe selected',async()=>{
 const state=stateFixture(),recipe={...DEFAULT_TEMPLATES[0],kind:'generation' as const,id:'scene-a'};
 state.templates.push(recipe);
 const p=await page(appHarness,state);try{
  await p.select('[aria-label="本次生图配方"]',recipe.id);
  await p.click('[aria-label="打开身材模板库"]');
  await p.click('.toolbar button.primary');
  await p.input('[aria-label="身材模板名称"]','运动体型');await p.input('[aria-label="身材模板正文"]','匀称的运动体型');
  await p.click('.generation-recipe-editor button.primary');
  assert.equal(p.calls.find(c=>c.op==='template.save').template.kind,'body');
  assert.equal(p.query('[aria-label="本次身材模板"]').value,'saved-scene');
  assert.equal(p.query('[aria-label="本次生图配方"]').value,recipe.id);
 }finally{await p.close();}
});
test('workbench saves one additional prompt, switches whole recipes and returns to the editable draft',async()=>{
 const state=stateFixture();state.prefs.quick.modifications='';state.prefs.quick.preserveFrom={identity:[],reference:[]};
 state.draft.inputs={source:false,identity:false,recipe:true,decompose:false,white:false};
 const a={...DEFAULT_TEMPLATES[0],id:'night',name:'整套夜景',kind:'generation' as const,instruction:'完整夜景正文'};
 const b={...a,id:'day',name:'整套日景',instruction:'完整日景正文'};state.templates.push(a,b);
 const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="使用生图附加提示词"]').checked,false);
  await p.click('[aria-label="使用生图附加提示词"]');await p.input('[aria-label="生图附加提示词正文"]',' 单独保存的附加词 ');
  await p.click('.generation-extra-editor button[type="submit"]');assert.equal(p.query('[aria-label="使用生图附加提示词"]').checked,true);
  for(const selected of [a,b]){
   await p.select('[aria-label="本次生图配方"]',selected.id);
   await p.click('[aria-label="生成"]');
   // The workbench remains busy until the post-submit refresh completes.
   const readySelector='[aria-label="使用生图附加提示词"]';
   for(let tick=0;p.query(readySelector).disabled&&tick<200;tick++)await new Promise(resolve=>setTimeout(resolve,10));
   assert.equal(p.query(readySelector).disabled,false);
   const req=p.calls.filter(c=>c.op==='job.create').at(-1).request;
   assert.equal(req.inputs.generationRecipeId,selected.id);assert.equal(req.inputs.useExtraPrompt,true);assert.equal(req.prompt,'');
   assert.equal(p.query('[aria-label="创作提示词"]').value,'本次画面要求');
  }
  await p.click('[aria-label="使用生图附加提示词"]');
  await p.select('[aria-label="本次生图配方"]','');await p.click('[aria-label="生成"]');
  const manual=p.calls.filter(c=>c.op==='job.create').at(-1).request;assert.equal(manual.prompt,'本次画面要求');assert.equal(manual.inputs.generationRecipeId,undefined);assert.equal(manual.inputs.useExtraPrompt,undefined);
  const editExtra='[aria-label="编辑生图附加提示词"]';
  for(let tick=0;p.query(editExtra).disabled&&tick<200;tick++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(p.query(editExtra).disabled,false);
  await p.click(editExtra);assert.equal(p.query('[aria-label="生图附加提示词正文"]').value,'单独保存的附加词');
 }finally{await p.close();}
});
test('checkbox attaches the latest panel text for generation and one-click without replacing the selected recipe',async()=>{
 const state=stateFixture();
 const a={...DEFAULT_TEMPLATES[0],kind:'generation' as const,id:'a',name:'黑白摄影',instruction:'黑白胶片'};
 state.templates.push(a,{...a,id:'b',name:'纪实摄影'});
 const p=await page(appHarness,state);try{
  await p.select('[aria-label="本次生图配方"]','a');await p.click('[aria-label="附带主面板提示词"]');
  assert.equal(p.w.document.querySelector('dialog[open]'),null);
  await p.input('[aria-label="创作提示词"]','彩色，手持相机');assert.equal(p.query('[aria-label="本次生图配方"]').value,'a');
  await p.select('[aria-label="本次生图配方"]','b');
  for(const [label,op] of [['生成','job.create'],['一键生成','job.prepare']]){
   await p.click('[aria-label="'+label+'"]');const req=p.calls.filter(c=>c.op===op).at(-1).request;
   assert.equal(req.inputs.generationRecipeId,'b');assert.equal(req.inputs.includePanelPrompt,true);assert.equal(req.prompt,'彩色，手持相机');
  }
  const sendButton=()=>p.query('[aria-label="生成"]');
  const checkbox=()=>p.query('[aria-label="附带主面板提示词"]');
  const sent=()=>p.calls.filter(c=>c.op==='job.create');
  const previousCount=sent().length;
  await waitForUiState(()=>!checkbox().disabled&&!sendButton().disabled,'上次加工应释放工作台');
  await p.click('[aria-label="附带主面板提示词"]');
  await waitForUiState(()=>!checkbox().checked&&!sendButton().disabled,'取消附带后可再次生成');
  await p.click('[aria-label="生成"]');
  await waitForUiState(()=>sent().length>previousCount,'应收到此次生成请求');
  assert.equal(sent().length,previousCount+1);
  assert.equal(sent().at(-1).request.prompt,'');
  assert.equal(p.query('[aria-label="创作提示词"]').value,'彩色，手持相机');
 }finally{await p.close();}
});
test('saving the editor text as a complete recipe selects its saved record and leaves the draft intact',async()=>{
 const p=await page(appHarness,stateFixture());try{
  const save=p.query('.recipe-heading .text-button');assert.equal(save.textContent,'存为生图配方');save.click();await p.settle();
  assert.equal(p.query('[aria-label="生图配方正文"]').value,'本次画面要求');
  await p.input('[aria-label="生图配方名称"]','日景全套');
  await p.input('[aria-label="生图配方正文"]','完整段一\n完整段二');
  await p.click('.generation-recipe-editor button.primary');
  assert.equal(p.query('[aria-label="本次生图配方"]').value,'saved-scene');assert.equal(p.query('[aria-label="创作提示词"]').value,'本次画面要求');
  assert.equal(p.calls.find(c=>c.op==='template.save').template.instruction,'完整段一\n完整段二');
 }finally{await p.close();}
});
test('asset details return to the same scrolled filtered grid with Back, Close or Escape',async()=>{
 const state=stateFixture();state.assets=Array.from({length:96},(_,i)=>({...state.assets[0],id:'photo-'+i,name:'历史照片 '+i,createdAt:i}));state.creations=[];state.draft={prompt:''};
 const p=await page(appHarness,state);try{
  await p.click('[title="打开资产库"]');await p.input('[aria-label="搜索资产"]','历史照片');
  await p.select('[aria-label="图片类型"]','source');
  const grid=p.query('.asset-grid'),body=p.query('dialog .modal-body'),tile=p.query('[data-asset-id="photo-8"] .image-button');
  await p.click('[data-asset-id="photo-8"] .asset-select input');
  for(const exit of ['back','close','escape']){
   body.scrollTop=870;tile.click();await p.settle();assert.ok(p.query('.asset-detail'));assert.equal(body.scrollTop,0);
   if(exit==='back')await p.click('.detail-back');
   else if(exit==='close')await p.click('dialog .modal-head [aria-label="关闭"]');
   else{p.query('dialog').dispatchEvent(new p.w.Event('cancel',{cancelable:true}));await p.settle();}
   assert.equal(p.w.document.querySelector('.asset-detail'),null);assert.equal(p.query('.asset-grid'),grid);
   assert.equal(body.scrollTop,870);assert.equal(p.query('[aria-label="搜索资产"]').value,'历史照片');
   assert.equal(p.query('[aria-label="图片类型"]').value,'source');assert.equal(p.query('[data-asset-id="photo-8"] .asset-select input').checked,true);assert.equal(p.w.document.activeElement,tile);
  }
 }finally{await p.close();}
});

test('new sample and mode changes do not implicitly select a missing character card',async()=>{
 const state=stateFixture();state.cards=[];state.prefs.quick.characterId='';state.prefs.quick.preserveFrom={identity:[],reference:[]};const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="使用人物卡"]').checked,false);
  await p.attach('.source-toolbar input[type="file"]');assert.equal(p.query('[aria-label="使用人物卡"]').checked,false);
  await p.click('.mode-options button:first-child');assert.equal(p.query('[aria-label="使用人物卡"]').checked,false);
  await p.click('[aria-label="一键生成"]');const call=p.calls.find(c=>c.op==='job.prepare');assert.ok(call);assert.equal(call.request.inputs.identity,false);
 }finally{await p.close();}
});

test('workbench starts from saved input masks and exposes the same masks to hover capture',async()=>{
 const state=stateFixture();state.prefs.quick.inputs={source:false,recipe:false,identity:true,decompose:true,white:false};const p=await page(appHarness,state,'https://extension.test/?embedded=1&token=this-page');try{
  assert.equal(p.query('[aria-label="使用样片参考"]').checked,false);assert.equal(p.query('[aria-label="使用反推配方"]').checked,false);assert.equal(p.query('[aria-label="使用拆解参考"]').checked,true);
  assert.deepEqual(JSON.parse(JSON.stringify(p.requestCapture().settings.inputs)),state.prefs.quick.inputs);
 }finally{await p.close();}
});

const settingsHarness=`import {Settings} from './src/ui/Settings';createRoot(document.getElementById('root')!).render(<Settings state={window.__state} notify={()=>{}} onRefresh={async()=>{}}/>);`;

test('settings show and save the explicitly selected conversation together with its project',async()=>{
 const state=stateFixture();state.prefs.chatgptProjectUrl='https://chatgpt.com/g/g-p-8a83665f3798727f14f92ad0e6c99fda/project';state.prefs.chatgptConversationUrl='https://chatgpt.com/g/g-p-8a83665f3798727f14f92ad0e6c99fda/c/one';
 const p=await page(settingsHarness,state);try{
  assert.equal(p.query('[aria-label="固定复用对话"]').value,state.prefs.chatgptConversationUrl);
  assert.match(p.w.document.body.textContent,/固定对话.*排队/);assert.equal(p.calls.filter(c=>c.op==='prefs.save').length,0);
  await p.input('[aria-label="固定复用对话"]','https://chatgpt.com/g/g-p-8a83665f3798727f14f92ad0e6c99fda/c/two');
  assert.equal(p.query('[aria-label="验证双图通道"]').disabled,true,'must save the selected route before testing');
  await p.click('[aria-label="保存生成对话"]');
  assert.deepEqual(p.calls.find(c=>c.op==='prefs.save').prefs,{chatgptProjectUrl:state.prefs.chatgptProjectUrl,chatgptConversationUrl:'https://chatgpt.com/g/g-p-8a83665f3798727f14f92ad0e6c99fda/c/two'});
 }finally{await p.close();}
});
test('web channel check needs an explicit click, uploads two neutral images and queues one real task without changing user defaults',async()=>{
 const state=stateFixture(),p=await page(settingsHarness,state);try{
  assert.equal(p.calls.length,0,'opening settings must not start an image task');
  p.setJobResponse([{id:'check-job',status:'queued',snapshot:{provider:'chatgpt'},resultIds:[]}]);p.holdUpload();
  await p.click('[aria-label="验证双图通道"]');await p.click('[aria-label="验证双图通道"]');
  assert.equal(p.calls.filter(c=>c.op==='asset.add').length,1,'rapid clicks do not create another check');
  assert.equal(p.calls.filter(c=>c.op==='job.create').length,0,'both pictures are required before creating the task');
  p.releaseUpload();await p.settle();await p.settle();
  const assets=p.calls.filter(c=>c.op==='asset.add');assert.equal(assets.length,2);assert.ok(assets.every(c=>c.setDraft===false&&c.dataUrl.startsWith('data:image/png;base64,')));assert.notEqual(assets[0].dataUrl,assets[1].dataUrl);
  const jobs=p.calls.filter(c=>c.op==='job.create');assert.equal(jobs.length,1);
  assert.equal(jobs[0].request.provider,'chatgpt');assert.equal(jobs[0].request.sourceId,'uploaded-1');assert.equal(jobs[0].request.characterId,'');assert.equal(jobs[0].request.count,1);assert.equal(jobs[0].request.ratio,'4:3');
  assert.deepEqual(jobs[0].request.preserveFrom,{identity:[],reference:[]});assert.equal(jobs[0].request.modifications,'');assert.deepEqual(jobs[0].request.variables,{});assert.equal(jobs[0].request.modificationReferences.length,1);assert.equal(jobs[0].request.modificationReferences[0].assetId,'uploaded-2');
  assert.equal(p.calls.some(c=>['prefs.save','draft.save','card.save'].includes(c.op)),false);
  assert.equal(p.query('[aria-label="验证双图通道"]').disabled,true,'accepted task is still pending, not a completed capability check');
  assert.doesNotMatch(p.query('[data-testid="web-channel-check-status"]').textContent,/已回收|通过/);
 }finally{await p.close();}
});

test('hover capture reads unsaved current preservation and controls without copying the old prompt or changing global defaults',async()=>{
 const state=stateFixture();state.prefs.quick.preserveFrom={identity:['人物'],reference:[]};const p=await page(appHarness,state,'https://extension.test/?embedded=1&token=this-page');try{
  await p.click('[aria-label="人物卡保留：发型"]');await p.click('[aria-label="人物卡保留：发色"]');await p.input('[aria-label="希望修改"]','只增加眼镜');
  const result=p.requestCapture();assert.equal(result?.ok,true);assert.deepEqual(JSON.parse(JSON.stringify(result.settings.preserveFrom)),{identity:['人物','发型','发色'],reference:[]});assert.equal(result.settings.modifications,'只增加眼镜');assert.equal(result.settings.prompt,undefined);assert.equal(result.settings.characterId,'current-card');
  assert.equal(p.calls.some(call=>call.op==='prefs.save'),false);assert.equal(p.requestCapture('quick',{id:'untrusted'}),undefined);assert.equal(p.requestCapture('quick',{id:'unit-test'},'other-page'),undefined);
  p.holdUpload();await p.attach('.modification-editor input[type="file"]');assert.equal(p.requestCapture()?.ok,false);assert.match(p.requestCapture().error,/上传/);assert.equal(p.requestCapture('reverse')?.ok,true);p.releaseUpload();await p.settle();await p.settle();
 }finally{await p.close();}
});

function detailJob(state:AppState,extra:Partial<Job>={}):Job{return {id:'detail-job',groupId:'detail-group',kind:'generate',status:'failed',stage:'执行失败',snapshot:structuredClone(state.creations[0].snapshot),index:0,createdAt:1,updatedAt:2000,startedAt:1000,finishedAt:2000,resultIds:[],error:'服务端未完成图片生成：测试失败原因',effectivePrompt:'本次保存的完整生图指令',...extra};}

test('bottom dock selects the website provider and failed task can switch without copying current controls into its retry',async()=>{
 const state=stateFixture();state.jobs=[detailJob(state)];const p=await page(appHarness,state);try{
  assert.equal(p.query('#image-options .provider-switch button').getAttribute('aria-pressed'),'true');await p.click('#image-options .provider-switch button:nth-child(2)');assert.equal(p.query('#image-options .provider-switch button:nth-child(2)').getAttribute('aria-pressed'),'true');
  const saved=p.calls.find(c=>c.op==='prefs.save');assert.deepEqual(saved.prefs,{quick:{provider:'chatgpt'}});await p.click('[aria-label="生成"]');assert.equal(p.calls.find(c=>c.op==='job.create').request.provider,'chatgpt');
  await p.click('.studio-task-toggle');
  await p.click('.queue-panel .switch-provider-retry');const retry=p.calls.find(c=>c.op==='job.switchProvider');assert.deepEqual(retry,{portraitStudio:1,op:'job.switchProvider',id:'detail-job',expectedAttempt:null,provider:'chatgpt'});
 }finally{await p.close();}
});

test('website task page opens only on an explicit queue or detail click without submitting or retrying',async()=>{
 const state=stateFixture();const job=detailJob(state,{nativeId:'web-remote'});job.snapshot.provider='chatgpt';state.jobs=[job];const p=await page(appHarness,state);try{
  assert.equal(p.calls.filter(call=>call.op==='job.openWeb').length,0);
  await p.click('.studio-task-toggle');
  const queueButton=[...p.w.document.querySelectorAll('button')].find(button=>button.closest('.queue-panel .job-card')&&button.textContent==='查看任务网页');assert.ok(queueButton);queueButton.click();await p.settle();assert.equal(p.calls.filter(call=>call.op==='job.openWeb').length,1);
  await p.click('.queue-panel .job-thumbnail-button');const detailButton=[...p.w.document.querySelectorAll('button')].find(button=>button.closest('.job-detail')&&button.textContent==='查看任务网页');assert.ok(detailButton);detailButton.click();await p.settle();
  const calls=p.calls.filter(call=>call.op==='job.openWeb');assert.equal(calls.length,2);assert.ok(calls.every(call=>call.id===job.id));assert.equal(p.calls.filter(call=>['job.create','job.retry','job.switchProvider'].includes(call.op)).length,0);
 }finally{await p.close();}
});

for(const center of [false,true])test(`queue ${center?'center':'sidebar'} thumbnail opens failed task snapshot and full image without resubmitting`,async()=>{
 const state=stateFixture();state.jobs=[detailJob(state)];const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  if(center)await p.click('.queue-panel .panel-footer');
  await p.click(`${center?'.modal':'.queue-panel'} .job-card.failed .job-thumbnail-button`);
  assert.equal(p.query('.modal-head h2').textContent,'任务详情');const detail=p.query('.job-detail');
  assert.match(detail.textContent,/测试失败原因/);assert.match(detail.textContent,/原作品人物/);assert.doesNotMatch(detail.textContent,/全局当前人物/);
  assert.match(detail.textContent,/旧画面要求/);assert.match(detail.textContent,/本次保存的完整生图指令/);assert.match(detail.textContent,/只参考外套款式/);
  assert.equal(p.query('.job-detail .detail-image').getAttribute('data-preview-asset'),'source');
  assert.ok(p.calls.some(call=>call.op==='asset.get'&&call.id==='source'&&call.thumbnail===false));
  await p.click('.job-detail [aria-label="查看人物参考 1"]');await p.settle();assert.equal(p.query('.job-detail .detail-image').getAttribute('data-preview-asset'),'old-identity');
  await p.click('.job-detail [aria-label="放大当前图片"]');await p.settle();assert.ok(p.w.document.querySelector('.image-preview'));
  assert.equal(p.calls.some(call=>/^job\.(create|retry|regenerate|reconcile)/.test(call.op)),false);
 }finally{await p.close();}
});

test('open task detail follows live completion, opens album details and returns to the same task',async()=>{
 const state=stateFixture();state.jobs=[detailJob(state,{status:'generating',stage:'生成中',error:undefined,finishedAt:undefined})];const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  await p.click('.queue-panel .job-detail-link');assert.match(p.query('.job-detail-status').textContent,/生成中/);
  const changed=structuredClone(state);changed.jobs[0]={...changed.jobs[0],status:'done',stage:'生成完成',resultIds:['result'],finishedAt:3000};await p.changed(changed);await p.settle();
  assert.match(p.query('.job-detail-status').textContent,/已完成/);assert.equal(p.query('.job-detail .detail-image').getAttribute('data-preview-asset'),'result');
  await p.click('.job-detail [aria-label="查看当前图片资料"]');assert.equal(p.query('.modal-head h2').textContent,'作品与创作记录');assert.match(p.query('.asset-detail').textContent,/实际完整工具指令/);
  await p.click('[aria-label="返回任务详情"]');assert.equal(p.query('.modal-head h2').textContent,'任务详情');assert.match(p.query('.job-detail-status').textContent,/已完成/);
  assert.equal(p.calls.some(call=>/^job\.(create|retry|regenerate|reconcile)/.test(call.op)),false);
 }finally{await p.close();}
});

test('task details remain available for text-only jobs and missing source images',async()=>{
 const state=stateFixture();state.jobs=[detailJob(state,{snapshot:{...state.creations[0].snapshot,sourceId:undefined,identity:undefined,modificationReferences:[],mode:'prompt'},effectivePrompt:undefined})];const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  await p.click('.queue-panel .job-detail-link');assert.match(p.query('.job-detail').textContent,/这次任务没有图片记录/);assert.match(p.query('.job-detail').textContent,/旧画面要求/);
  const changed=structuredClone(state);changed.jobs[0].snapshot.sourceId='missing-source';await p.changed(changed);await p.settle();assert.match(p.query('.job-detail').textContent,/图片已不在资料库中/);assert.match(p.query('.job-detail').textContent,/测试失败原因/);
 }finally{await p.close();}
});

for(const kind of ['prompt','reverse','edit'] as const)test(`task ${kind} details distinguish reference roles without replaying unrelated settings`,async()=>{
 const state=stateFixture();const job=detailJob(state);job.snapshot.mode=kind==='prompt'?'prompt':'reference';if(kind==='reverse')job.kind='reverse';if(kind==='edit')job.snapshot.operation='edit';state.jobs=[job];
 const p=await page(appHarness,state);try{
  await waitForUiState(()=>!!p.w.document.querySelector('.studio-task-toggle'),'等待工作台挂载原任务入口');
  await p.click('.studio-task-toggle');
  await p.click('.queue-panel .job-detail-link');const detail=p.query('.job-detail');const refs=Array.from(detail.querySelectorAll('.job-reference-list [data-preview-asset]')).map((el:any)=>el.getAttribute('data-preview-asset'));
  if(kind==='prompt'){assert.match(detail.textContent,/样片（不传入生图）/);assert.deepEqual(refs,['source','old-identity','old-portrait','coat']);}
  if(kind==='reverse'){assert.deepEqual(refs,['source']);assert.doesNotMatch(detail.textContent,/保留原有黑框眼镜|人物参考 1|生图指令/);}
  if(kind==='edit'){assert.deepEqual(refs,['source','coat']);assert.match(detail.textContent,/当前底图/);assert.doesNotMatch(detail.textContent,/人物参考 1/);}
 }finally{await p.close();}
});

test('Settings saves only its visible defaults without overwriting preservation or modification preferences',async()=>{
 const state=stateFixture();state.prefs.quick.modificationReferences=[{assetId:'coat',instruction:'外套'}];
 const p=await page(`import {Settings} from './src/ui/Settings';createRoot(document.getElementById('root')!).render(<Settings state={window.__state} notify={()=>{}} onRefresh={async()=>{}}/>);`,state);try{
  const save=[...p.w.document.querySelectorAll('button')].find(button=>button.textContent==='保存快捷默认')!;assert.ok(save);save.click();await p.settle();
  const saved=p.calls.filter(c=>c.op==='prefs.save').at(-1).prefs.quick;
  assert.deepEqual(Object.keys(saved).sort(),['batch','characterId','count','inputs','mode','outputs','ratio','reverseTemplateId','variables']);
  assert.equal(saved.characterId,'current-card');assert.equal(saved.modifications,undefined);assert.equal(saved.preserveFrom,undefined);assert.equal(saved.modificationReferences,undefined);
  await p.select('select:has(option[value="prompt"])','prompt');save.click();await p.settle();const changed=p.calls.filter(c=>c.op==='prefs.save').at(-1).prefs.quick;assert.equal(changed.mode,'prompt');assert.equal(changed.inputs.source,false);
 }finally{await p.close();}
});
const continueHarness=(modify=false)=>`import {Continue} from './src/ui/Continue';createRoot(document.getElementById('root')!).render(<Continue state={window.__state} creation={window.__state.creations[0]} modify={${modify}} notify={(message,error)=>{window.__notice={message,error};}} onClose={()=>{window.__closed=true;}}/>);`;

test('Continue can pass the former five-image boundary while retaining the requested output count',async()=>{
 const state=stateFixture();const p=await page(continueHarness(),state);try{
  for(let i=1;i<=3;i++){await p.attach('.modification-editor input[type="file"]');await p.input(`[aria-label="修改参考图 ${i} 用途"]`,'服装细节 '+i);}
  assert.match(p.query('[data-testid="visual-budget"]').textContent,/6\s*\/\s*99/);assert.equal(p.query('[aria-label="开始继续创作"]').disabled,false);
  await p.click('[aria-label="开始继续创作"]');const request=p.calls.filter(c=>c.op==='job.create').at(-1).request;assert.equal(request.count,1);assert.equal(request.modificationReferences.length,3);assert.equal(request.parentCreationId,'creation');
 }finally{await p.close();}
});

test('App saves only requirement preferences, keeps in-progress edits through changed events and submits current values',async()=>{
 const state=stateFixture();const p=await page(appHarness,state);try{
  await p.input('[aria-label="希望修改"]','戴黑框眼镜');await p.input('[aria-label="新增人物卡保留标签"]','瞳色');await p.click('[aria-label="添加人物卡保留标签"]');
  assert.match(p.query('.requirements-save [role="status"]').textContent,/未保存/);
  await p.click('[aria-label="保存保留与修改快捷设置"]');const saved=p.calls.filter(c=>c.op==='prefs.save').at(-1).prefs.quick;
  assert.deepEqual(Object.keys(saved).sort(),['inputs','modificationReferences','modifications','outputs','preserveFrom','preserveOptions']);assert.equal(saved.modifications,'戴黑框眼镜');assert.ok(saved.preserveOptions.identity.includes('瞳色'));assert.match(p.query('.requirements-save [role="status"]').textContent,/已保存/);
  await p.input('[aria-label="希望修改"]','粉红发色');const changed=structuredClone(state);changed.prefs.quick.modifications='后台旧值';await p.changed(changed);assert.equal(p.query('[aria-label="希望修改"]').value,'粉红发色');
  await p.click('.generate-button');const request=p.calls.filter(c=>c.op==='job.create').at(-1).request;assert.equal(request.modifications,'粉红发色');assert.deepEqual(request.preserveFrom,{identity:['发型','瞳色'],reference:['构图']});assert.equal(request.prompt,'本次画面要求');
  await p.click('[aria-label="确认输出"]');const preparation=p.calls.filter(c=>c.op==='job.prepare').at(-1);assert.deepEqual(preparation.outputs,['reverse']);assert.equal(preparation.generateAfter,false);const reverse=preparation.request;assert.equal(reverse.modifications,undefined);assert.equal(reverse.modificationReferences,undefined);assert.deepEqual(reverse.preserveFrom,request.preserveFrom);
 }finally{await p.close();}
});

test('App uses the selected character reference policy for its budget and blocks submission while uploading or missing attachment purpose',async()=>{
 const state=stateFixture();const p=await page(appHarness,state);try{
  assert.match(p.query('[data-testid="visual-budget"]').textContent,/2\s*\/\s*99/);p.holdUpload();await p.attach('.modification-editor input[type="file"]');assert.equal(p.query('.generate-button').disabled,true);assert.equal(p.query('[aria-label="确认输出"]').disabled,false);await p.click('[aria-label="确认输出"]');assert.deepEqual(p.calls.filter(call=>call.op==='job.prepare').at(-1).outputs,['reverse']);
  p.releaseUpload();await p.settle();assert.equal(p.query('.generate-button').disabled,true);assert.match(p.query('.modification-editor [role="alert"]').textContent,/用途/);
  await p.input('[aria-label="修改参考图 1 用途"]','仅参考眼镜');assert.equal(p.query('.generate-button').disabled,false);await p.click('.generate-button');assert.deepEqual(p.calls.filter(c=>c.op==='job.create').at(-1).request.modificationReferences,[{assetId:'uploaded-1',instruction:'仅参考眼镜'}]);
 }finally{p.releaseUpload();await p.close();}
});

test('Continue inherits historical preservation, clears old modification commands and saves source-aware template without attachments',async()=>{
 const state=stateFixture();state.templates.push({...state.templates[1],id:'new-template',name:'改姿势',preserve:['背景'],preserveFrom:{identity:[],reference:['背景']},change:['姿势']});const p=await page(continueHarness(),state);try{
  assert.equal(p.query('[aria-label="希望修改"]').value,'');assert.equal(p.w.document.querySelector('[aria-label="修改参考图 1 用途"]'),null);assert.match(p.query('[data-testid="visual-budget"]').textContent,/3\s*\/\s*99/);
  await p.select('[aria-label="继续创作方案"]','new-template');assert.equal(p.query('[aria-label="参考图保留：姿势"]').getAttribute('aria-pressed'),'false');assert.equal(p.query('[aria-label="参考图保留：背景"]').getAttribute('aria-pressed'),'true');
  const editButton=[...p.w.document.querySelectorAll('button')].find(button=>button.textContent.includes('临时调整方案'))!;editButton.click();await p.settle();const saveButton=[...p.w.document.querySelectorAll('button')].find(button=>button.textContent.includes('更新当前模板'))!;saveButton.click();await p.settle();const saved=p.calls.filter(c=>c.op==='template.save').at(-1).template;
  assert.deepEqual(saved.preserveFrom,{identity:['发型'],reference:['服装','背景']});assert.deepEqual(saved.preserve,['发型','服装','背景']);assert.equal('modificationReferences' in saved,false);
  await p.click('[aria-label="开始继续创作"]');const request=p.calls.filter(c=>c.op==='job.create').at(-1).request;assert.equal(request.parentCreationId,'creation');assert.equal(request.characterId,undefined);assert.equal(request.modifications,'');assert.deepEqual(request.modificationReferences,[]);assert.deepEqual(request.preserveFrom,saved.preserveFrom);
 }finally{await p.close();}
});

test('modify this picture starts clean and submits a local edit using only current instructions and current attachments',async()=>{
 const state=stateFixture();const p=await page(continueHarness(true),state);try{
  assert.equal(p.query('[aria-label="希望修改"]').value,'');assert.equal(p.w.document.querySelector('.preserve-editor'),null);assert.equal(p.w.document.querySelector('.modification-reference'),null);assert.match(p.query('[data-testid="visual-budget"]').textContent,/1\s*\/\s*99/);
  await p.input('[aria-label="希望修改"]','只将头发染成粉红色');await p.click('[aria-label="生成局部修改版本"]');const request=p.calls.filter(c=>c.op==='job.create').at(-1).request;
  assert.equal(request.operation,'edit');assert.equal(request.referenceChoice,'current');assert.equal(request.mode,'reference');assert.equal(request.prompt,'');assert.equal(request.modifications,'只将头发染成粉红色');assert.deepEqual(request.modificationReferences,[]);assert.deepEqual(request.preserveFrom,{identity:[],reference:[]});assert.equal(request.templateOverride,undefined);
 }finally{await p.close();}
});

test('asset details distinguish modification references and show their purposes plus effective tool prompt',async()=>{
 const p=await page(`import {AssetDetail} from './src/ui/Assets';createRoot(document.getElementById('root')!).render(<AssetDetail state={window.__state} assetId="result" notify={()=>{}} onContinue={()=>{}} onUseSource={()=>{}} onSelect={()=>{}}/>);`,stateFixture());try{
  assert.equal(p.query('.prompt-record').textContent,'实际完整工具指令');assert.match(p.query('.metadata').textContent,/保留人物卡发型/);assert.match(p.query('.metadata').textContent,/保留参考图服装、姿势/);assert.ok(p.w.document.querySelector('.reference-strip [title="修改参考"]'));assert.match(p.query('.modification-record-references').textContent,/只参考外套款式/);
 }finally{await p.close();}
});

test('character photo pink-frame toggles persist participation without removing originals',async()=>{
 const p=await page(`import {Characters} from './src/ui/Characters';createRoot(document.getElementById('root')!).render(<Characters state={window.__state} notify={()=>{}} onClose={()=>{}}/>);`,stateFixture());try{
  await p.click('.character-tile .image-button');assert.equal(p.w.document.querySelector('[aria-label="创作时使用的人物参考"]'),null);assert.match(p.query('.card-editor').textContent,/再次点击.*取消|再点.*取消/);
  assert.equal(p.query('[aria-label="参与创作：原照 1"]').getAttribute('aria-pressed'),'false');assert.equal(p.query('[aria-label="参与创作：三视图 1"]').getAttribute('aria-pressed'),'true');
  await p.click('[aria-label="参与创作：原照 1"]');assert.equal(p.query('[aria-label="参与创作：原照 1"]').getAttribute('aria-pressed'),'true');
  await p.click('[aria-label="参与创作：原照 1"]');assert.equal(p.query('[aria-label="参与创作：原照 1"]').getAttribute('aria-pressed'),'false');
  const save=[...p.w.document.querySelectorAll('button')].find(button=>button.textContent==='保存人物卡')!;save.click();await p.settle();let card=p.calls.filter(c=>c.op==='card.save').at(-1).card;assert.deepEqual(card.referenceAssetIds,['current-portrait']);assert.deepEqual(card.sourceIds,['current-source']);assert.equal(card.mainSourceId,'current-source');assert.match(p.query('.source-caption').textContent,/主原照/);
  await p.click('[aria-label="参与创作：三视图 1"]');save.click();await p.settle();card=p.calls.filter(c=>c.op==='card.save').at(-1).card;assert.deepEqual(card.referenceAssetIds,[]);assert.deepEqual(card.sourceIds,['current-source']);assert.equal(card.versions.length,1);assert.equal(p.calls.some(c=>/asset\.(delete|purge)/.test(c.op)),false);
 }finally{await p.close();}
});

test('template editor preserves source groups when renaming and removing saved preservation tags',async()=>{
 const state=stateFixture();state.templates[1].preserveFrom={identity:['发型'],reference:['背景']};state.templates[1].preserve=['发型','背景'];
 const p=await page(`import {Templates} from './src/ui/Templates';createRoot(document.getElementById('root')!).render(<Templates state={window.__state} initialTemplate={window.__state.templates[1]} notify={()=>{}}/>);`,state);try{
  await p.click('[aria-label="重命名人物卡标签：发型"]');await p.input('[aria-label="人物卡标签新名称"]','刘海');await p.click('[aria-label="保存人物卡标签名称"]');await p.click('[aria-label="删除参考图标签：背景"]');
  await p.click('.template-editor .sticky-actions .primary');const template=p.calls.filter(c=>c.op==='template.save').at(-1).template;assert.deepEqual(template.preserveFrom,{identity:['刘海'],reference:[]});assert.deepEqual(template.preserve,['刘海']);
 }finally{await p.close();}
});

test('unconfirmed portraits require separate preview and confirmation selects only that portrait',async()=>{
 const state=stateFixture();state.cards[0].referenceAssetIds=['current-source','current-portrait'];state.cards[0].versions.push({id:'pending',assetId:'pending-portrait',confirmed:false,createdAt:2});
 state.assets.push({...state.assets.find(asset=>asset.id==='current-portrait')!,id:'pending-portrait',kind:'portrait'});
 const p=await page(`import {Characters} from './src/ui/Characters';createRoot(document.getElementById('root')!).render(<Characters state={window.__state} notify={()=>{}} onClose={()=>{}}/>);`,state);try{
  await p.click('.character-tile .image-button');assert.equal(p.query('[aria-label="参与创作：三视图 2"]').disabled,true);assert.equal(p.query('[aria-label="预览三视图 2"]').disabled,false);
  await p.click('[aria-label="预览三视图 2"]');assert.ok(p.w.document.querySelector('.version-preview'));await p.click('.version-preview .primary');
  assert.equal(p.query('[aria-label="参与创作：三视图 2"]').getAttribute('aria-pressed'),'true');assert.equal(p.query('[aria-label="参与创作：原照 1"]').getAttribute('aria-pressed'),'false');assert.equal(p.query('[aria-label="参与创作：三视图 1"]').getAttribute('aria-pressed'),'false');assert.equal(p.w.document.querySelectorAll('button button').length,0);
 }finally{await p.close();}
});

test('removing an original removes it from participation while preserving remaining source and portrait selection',async()=>{
 const state=stateFixture();state.cards[0].sourceIds.push('second-source');state.cards[0].referenceAssetIds=['current-source','current-portrait'];
 const p=await page(`import {Characters} from './src/ui/Characters';createRoot(document.getElementById('root')!).render(<Characters state={window.__state} notify={()=>{}} onClose={()=>{}}/>);`,state);try{
  await p.click('.character-tile .image-button');await p.click('[aria-label="移除原照 1"]');const save=[...p.w.document.querySelectorAll('button')].find(button=>button.textContent==='保存人物卡')!;save.click();await p.settle();const card=p.calls.filter(c=>c.op==='card.save').at(-1).card;
  assert.deepEqual(card.sourceIds,['second-source']);assert.equal(card.mainSourceId,'second-source');assert.deepEqual(card.referenceAssetIds,['current-portrait']);
 }finally{await p.close();}
});

test('legacy creation details retain readable source groups and fall back to their recorded prompt',async()=>{
 const state=stateFixture();delete state.creations[0].effectivePrompt;delete state.creations[0].snapshot.preserveFrom;state.creations[0].snapshot.preserve=['人物','发型','服装'];
 const p=await page(`import {AssetDetail} from './src/ui/Assets';createRoot(document.getElementById('root')!).render(<AssetDetail state={window.__state} assetId="result" notify={()=>{}} onContinue={()=>{}} onUseSource={()=>{}} onSelect={()=>{}}/>);`,state);try{assert.match(p.query('.metadata').textContent,/保留人物卡人物、发型/);assert.match(p.query('.metadata').textContent,/保留参考图服装/);assert.equal(p.query('.prompt-record').textContent,'旧画面要求');}finally{await p.close();}
});

test('confirm, generate and oneclick have distinct semantics and pending reverse never reuses old recipe',async()=>{
 const p=await page(appHarness,stateFixture());try{
  await waitForUiState(()=>p.w.document.querySelectorAll('.workbench-bar button.creation-action').length===3,'三条原执行入口应完成挂载');
  assert.equal(p.w.document.querySelectorAll('.workbench-bar button.creation-action').length,3);
  await p.click('[aria-label="确认输出"]');let call=p.calls.filter(c=>c.op==='job.prepare').at(-1);assert.equal(call.generateAfter,false);assert.deepEqual(call.outputs,['reverse']);assert.equal(call.request.prompt,'');assert.equal(call.request.modificationReferences,undefined);
  await p.input('[aria-label="创作提示词"]','用户手动编辑的画面配方');await p.click('[aria-label="生成"]');const request=p.calls.filter(call=>call.op==='job.create').at(-1).request;assert.equal(request.kind,'generate');assert.equal(request.prompt,'用户手动编辑的画面配方');
  await waitForUiState(()=>!p.query('[aria-label="一键生成"]').disabled,'上一项提交应已完成');
  await p.click('[aria-label="一键生成"]');
  await waitForUiState(()=>p.calls.filter(c=>c.op==='job.prepare').length===2,'一键生成应发出本次准备请求');
  call=p.calls.filter(c=>c.op==='job.prepare').at(-1);assert.equal(call.generateAfter,true);assert.equal(call.request.prompt,'');
  await p.input('[aria-label="创作提示词"]','');assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,false);
 }finally{await p.close();}
});

test('pure reverse remains available with missing modification purpose, excess generation references and no selected character image',async()=>{
 const state=stateFixture();state.draft.prompt='';state.cards[0].referenceAssetIds=[];state.prefs.quick.modificationReferences=Array.from({length:99},(_,index)=>({assetId:'detail-'+index,instruction:''}));
 const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="确认输出"]').disabled,false);assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,true);
  await p.click('[aria-label="确认输出"]');const request=p.calls.filter(call=>call.op==='job.prepare').at(-1).request;assert.equal(request.modificationReferences,undefined);assert.equal(request.modifications,undefined);
 }finally{await p.close();}
});

test('uploading a source enables reverse and quick without a recipe and source-upload busy state blocks all actions',async()=>{
 const state=stateFixture();state.draft={prompt:''};const p=await page(appHarness,state);try{
  assert.equal(p.query('[aria-label="确认输出"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,true);
  p.holdUpload();await p.attach('.source-toolbar input[type="file"]');assert.equal(p.query('[aria-label="确认输出"]').disabled,true);assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.equal(p.query('[aria-label="一键生成"]').disabled,true);
  p.releaseUpload();await p.settle();await p.settle();assert.equal(p.query('[aria-label="确认输出"]').disabled,false);assert.equal(p.query('[aria-label="一键生成"]').disabled,false);assert.equal(p.query('[aria-label="生成"]').disabled,true);
  await p.click('[aria-label="确认输出"]');const call=p.calls.filter(call=>call.op==='job.prepare').at(-1);assert.equal(call.request.sourceId,'uploaded-1');assert.deepEqual(call.outputs,['reverse']);
 }finally{p.releaseUpload();await p.close();}
});

test('quick permits no character while an explicitly selected missing card and missing reverse variables still explain their requirements',async()=>{
 const state=stateFixture();state.prefs.quick.characterId='';const p=await page(appHarness,state);try{assert.equal(p.query('[aria-label="一键生成"]').disabled,false);assert.equal(p.query('[aria-label="使用人物卡"]').checked,false);assert.equal(p.query('[aria-label="确认输出"]').disabled,false);assert.equal(p.query('[aria-label="生成"]').disabled,false);await p.click('[aria-label="使用人物卡"]');assert.equal(p.query('[aria-label="生成"]').disabled,true);assert.match(p.query('.dock-action-feedback').textContent,/请先选择人物卡/);}finally{await p.close();}
 const variableState=stateFixture();variableState.templates[0].instruction='分析{{细节}}';variableState.templates[0].variables=[{key:'细节',required:true,defaultValue:''}];const q=await page(appHarness,variableState);try{assert.equal(q.query('[aria-label="确认输出"]').disabled,true);assert.equal(q.query('[aria-label="一键生成"]').disabled,true);assert.equal(q.query('[aria-label="生成"]').disabled,false);assert.match(q.query('.dock-action-feedback').textContent,/细节/);}finally{await q.close();}
});

test('double clicking an action submits once and queued quick results cannot overwrite edits made while submitting',async()=>{
 const state=stateFixture();state.draft.prompt='';const pending={id:'queued-quick',groupId:'g',kind:'quick',status:'queued',stage:'排队中',snapshot:{...state.creations[0].snapshot,sourceId:'source'},index:0,createdAt:1,updatedAt:1,resultIds:[]};
 const p=await page(appHarness,state);try{
  p.setJobResponse([pending]);p.holdJob();const quick=p.query('[aria-label="一键生成"]');quick.click();quick.click();await p.settle();assert.equal(p.calls.filter(call=>call.op==='job.prepare').length,1);assert.equal(p.query('[aria-label="确认输出"]').disabled,true);assert.equal(p.query('[aria-label="生成"]').disabled,true);
  await p.input('[aria-label="创作提示词"]','提交期间的新编辑');p.releaseJob();await p.settle();await p.settle();const complete={...state,jobs:[{...pending,status:'done',reversePrompt:'迟到的自动反推配方',updatedAt:2}]};await p.changed(complete);await p.settle();assert.equal(p.query('[aria-label="创作提示词"]').value,'提交期间的新编辑');assert.match(p.w.document.body.textContent,/保留你的编辑/);
 }finally{p.releaseJob();await p.close();}
});

test('a reverse result automatically loads when its source and local prompt revision are unchanged',async()=>{
 const state=stateFixture();state.draft.prompt='';const pending={id:'queued-reverse',groupId:'g',kind:'reverse',status:'queued',stage:'排队中',snapshot:{...state.creations[0].snapshot,sourceId:'source'},index:0,createdAt:1,updatedAt:1,resultIds:[]};const p=await page(appHarness,state);try{
  await waitForUiState(()=>!!p.w.document.querySelector('[aria-label="确认输出"]'),'等待工作台就绪');
  p.setJobResponse([pending]);await p.click('[aria-label="确认输出"]');
  await waitForUiState(()=>p.calls.some(call=>call.op==='job.prepare')&&!p.query('[aria-label="确认输出"]').disabled,'等待原加工请求返回');
  await p.changed({...state,jobs:[{...pending,status:'done',reversePrompt:'新的反推配方',updatedAt:2}]});
  await waitForUiState(()=>p.query('[aria-label="创作提示词"]').value==='新的反推配方'&&
   p.calls.some(call=>call.op==='draft.save'&&call.prompt==='新的反推配方'),'等待当前反推结果回显并完成草稿保存');
  assert.equal(p.query('[aria-label="创作提示词"]').value,'新的反推配方');assert.equal(p.query('[aria-label="生成"]').disabled,false);assert.ok(p.calls.some(call=>call.op==='draft.save'&&call.prompt==='新的反推配方'));
 }finally{await p.close();}
});

test('paste, screenshot updates and asset selection all feed the same independent reverse entry',async()=>{
 const state=stateFixture();state.draft={prompt:''};const p=await page(appHarness,state);try{
  Object.defineProperty(p.w.navigator,'clipboard',{configurable:true,value:{read:async()=>[{types:['image/png'],getType:async()=>new p.w.Blob(['fixture'],{type:'image/png'})}]}});
  await p.click('.source-toolbar [title="从剪贴板粘贴图片"]');await p.settle();assert.equal(p.query('[aria-label="确认输出"]').disabled,false);await p.click('[aria-label="确认输出"]');assert.equal(p.calls.filter(call=>call.op==='job.prepare').at(-1).request.sourceId,'uploaded-1');
  await p.changed(state);await p.click('[aria-label="截图样片"]');assert.ok(p.calls.some(call=>call.op==='screenshot.start'));const screenshot=structuredClone(state);screenshot.draft.sourceId='source';await p.changed(screenshot);await p.click('[aria-label="确认输出"]');assert.equal(p.calls.filter(call=>call.op==='job.prepare').at(-1).request.sourceId,'source');
  await p.changed(state);await p.click('.source-toolbar [title="从资产库选样片"]');await p.click('.asset-caption .button');await p.settle();assert.equal(p.query('[aria-label="确认输出"]').disabled,false);await p.click('[aria-label="确认输出"]');assert.equal(p.calls.filter(call=>call.op==='job.prepare').at(-1).request.sourceId,'source');
 }finally{await p.close();}
});

test('a result for a replaced source never replaces the current recipe',async()=>{
 const state=stateFixture();state.draft.prompt='当前配方';const pending={id:'old-source-reverse',groupId:'g',kind:'reverse',status:'queued',stage:'排队中',snapshot:{...state.creations[0].snapshot,sourceId:'source'},index:0,createdAt:1,updatedAt:1,resultIds:[]};const p=await page(appHarness,state);try{
  p.setJobResponse([pending]);await p.click('[aria-label="确认输出"]');await p.changed({...state,draft:{sourceId:'coat',prompt:'当前配方'},jobs:[{...pending,status:'done',reversePrompt:'旧样片配方',updatedAt:2}]});await p.settle();assert.equal(p.query('[aria-label="创作提示词"]').value,'当前配方');
 }finally{await p.close();}
});

test('per-picture progress is explicitly estimated and its one-second timer stops at terminal states',async()=>{
 const state=stateFixture();const now=Date.now();const job={id:'in-progress',groupId:'g',kind:'generate',status:'generating',stage:'图像工具正在生成',snapshot:state.creations[0].snapshot,index:0,createdAt:now-65000,updatedAt:now-30000,startedAt:now-60000,phaseStartedAt:now-30000,progressPhase:'generating',resultIds:[]} as Job;state.jobs=[job];
 const p=await page(`import {JobProgress} from './src/ui/JobProgress';function Fixture(){const [job,setJob]=useState(window.__state.jobs[0]);window.__setJob=setJob;return <JobProgress job={job}/>;}createRoot(document.getElementById('root')!).render(<Fixture/>);`,state);try{
  await waitForUiState(()=>p.intervalDelays().includes(1000),'活跃任务的计时器未启动');
  const bar=p.query('[role="progressbar"]');assert.match(p.query('.job-progress').textContent,/约\s*\d+%（估算）/);assert.ok(Number(bar.getAttribute('aria-valuenow'))>0&&Number(bar.getAttribute('aria-valuenow'))<100);assert.deepEqual(p.intervalDelays(),[1000]);
  for(const status of ['failed','cancelled','interrupted'] as const){(p.w as any).__setJob({...job,status,updatedAt:now});
   await waitForUiState(()=>!!p.w.document.querySelector('.job-progress.'+status)&&p.intervalDelays().length===0,'终态未渲染或计时器未清理：'+status);
   assert.equal(p.intervalDelays().length,0);assert.ok(Number(p.query('[role="progressbar"]').getAttribute('aria-valuenow'))<100);}
  (p.w as any).__setJob({...job,status:'done',resultIds:['result'],updatedAt:now});
  await waitForUiState(()=>!!p.w.document.querySelector('.job-progress.done'),'已完成任务未渲染');assert.equal(p.query('[role="progressbar"]').getAttribute('aria-valuenow'),'100');assert.match(p.query('.job-progress').textContent,/100%/);assert.doesNotMatch(p.query('.job-progress').textContent,/估算/);
 }finally{await p.close();}
});

test('queue keeps real waiting stages beside independent estimated bars and indicates parallel execution',async()=>{
 const state=stateFixture();const now=Date.now();state.jobs=[{id:'shared-reverse',groupId:'g',kind:'quick',status:'loading',stage:'等待同组共享反推结果',snapshot:{...state.creations[0].snapshot,count:2},index:0,createdAt:now-10000,updatedAt:now,startedAt:now-10000,resultIds:[]},{id:'service-queue',groupId:'g',kind:'generate',status:'generating',stage:'服务端排队中',snapshot:{...state.creations[0].snapshot,count:2},index:1,createdAt:now-10000,updatedAt:now,startedAt:now-10000,resultIds:[]}] as Job[];
 const p=await page(`import {Queue} from './src/ui/Queue';createRoot(document.getElementById('root')!).render(<Queue state={window.__state} notify={()=>{}} onAsset={()=>{}} onPrompt={()=>{}} onJob={()=>{}}/>);`,state);try{assert.match(p.query('.queue-execution-note').textContent,/并行执行/);assert.equal(p.w.document.querySelectorAll('[role="progressbar"]').length,2);assert.match(p.w.document.body.textContent,/等待同组共享反推结果/);assert.match(p.w.document.body.textContent,/服务端排队中/);assert.match(p.w.document.body.textContent,/估算/);}finally{await p.close();}
});

test('a waiting web job can reconcile its predecessor and an interrupted job can still be cancelled',async()=>{
 const state=stateFixture(),base={groupId:'g',kind:'generate' as const,snapshot:{...state.creations[0].snapshot,provider:'chatgpt' as const},index:0,createdAt:1,updatedAt:1,resultIds:[],nativeId:'web-task'};
 state.jobs=[{...base,id:'waiting',status:'generating',waitingForService:true,stage:'服务端等待：等待此专用对话的上一任务完成'},{...base,id:'uncertain',status:'interrupted',stage:'取消结果未知，请重新核对'}];
 const p=await page(`import {Queue} from './src/ui/Queue';createRoot(document.getElementById('root')!).render(<Queue state={window.__state} notify={()=>{}} onAsset={()=>{}} onPrompt={()=>{}} onJob={()=>{}}/>);`,state);
 try{
  const reconcile=Array.from(p.w.document.querySelectorAll('.job-card.generating button')).find(el=>el.textContent==='核对前一任务');assert.ok(reconcile,'waiting task needs a way to read the blocking original turn');reconcile.dispatchEvent(new p.w.MouseEvent('click',{bubbles:true}));await p.settle();
  assert.ok(p.calls.some(c=>c.op==='job.reconcile'&&c.id==='waiting'));
  const cancel=Array.from(p.w.document.querySelectorAll('.job-card.interrupted button')).find(el=>el.textContent==='取消');assert.ok(cancel,'uncertain status must not remove the cancel action');cancel.dispatchEvent(new p.w.MouseEvent('click',{bubbles:true}));await p.settle();
  assert.ok(p.calls.some(c=>c.op==='job.cancel'&&c.id==='uncertain'));assert.ok(!p.calls.some(c=>c.op==='job.retry'||c.op==='job.create'));
 }finally{await p.close();}
});

test('sidebar lets unfinished tasks be hidden and restored while keeping their count and a visible route back',async()=>{
 const state=stateFixture(),base={groupId:'visibility',kind:'generate' as const,stage:'状态测试',snapshot:state.creations[0].snapshot,index:0,updatedAt:1,resultIds:[]};
 state.jobs=[{...base,id:'history',status:'done',createdAt:500},{...base,id:'hidden-running',status:'generating',createdAt:1,hidden:true},{...base,id:'hidden-waiting',status:'queued',createdAt:2,hidden:true},{...base,id:'hidden-blocker',status:'interrupted',createdAt:3,hidden:true},{...base,id:'hidden-done',status:'done',createdAt:600,hidden:true}];
 const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  assert.equal(p.query('.queue-panel .panel-heading .count-pill').textContent,'2');
  assert.deepEqual(Array.from(p.w.document.querySelectorAll('.queue-panel .job-card')).map(el=>el.className),['job-card done'],'the ordinary sidebar honors the user hide choice');
  assert.match(p.query('.queue-hidden-notice').textContent,/2 个进行中/);assert.match(p.query('.queue-hidden-notice').textContent,/1 个待核对/);
  await p.click('[aria-label="查看已隐藏的进行中任务"]');
  assert.deepEqual(Array.from(p.w.document.querySelectorAll('.queue-panel .job-card')).map(el=>el.className),['job-card queued','job-card generating']);
  assert.equal(p.query('.job-card.generating [aria-label="恢复显示"]').disabled,false);await p.click('.job-card.generating [aria-label="恢复显示"]');
  assert.ok(p.calls.some(c=>c.op==='job.hide'&&c.id==='hidden-running'));
  const restored={...state,jobs:state.jobs.map(j=>j.id==='hidden-running'?{...j,hidden:false}:j)};await p.changed(restored);
  assert.equal(p.query('.job-card.generating [aria-label="隐藏此任务（不会取消）"]').disabled,false);await p.click('.job-card.generating [aria-label="隐藏此任务（不会取消）"]');
  assert.equal(p.calls.filter(c=>c.op==='job.hide'&&c.id==='hidden-running').length,2);
  await p.changed(state);assert.equal(p.query('.queue-panel .panel-heading .count-pill').textContent,'2','hiding does not cancel or change the active count');
  await p.click('[aria-label="查看已隐藏的待核对任务"]');
  assert.equal(p.query('.job-card.interrupted [aria-label="恢复显示"]').disabled,false);await p.click('.job-card.interrupted [aria-label="恢复显示"]');
  assert.ok(p.calls.some(c=>c.op==='job.hide'&&c.id==='hidden-blocker'));
  assert.ok(!p.calls.some(c=>c.op==='job.cancel'||c.op==='job.retry'||c.op==='job.create'),'visibility controls must never submit or cancel a task');
 }finally{await p.close();}
});

test('waiting card opens the exact occupying task and allows cancelling it from its details',async()=>{
 const state=stateFixture(),base={groupId:'blocker',kind:'generate' as const,snapshot:{...state.creations[0].snapshot,provider:'chatgpt' as const},index:0,createdAt:1,updatedAt:1,resultIds:[]};
 state.jobs=[{...base,id:'queued-view',status:'generating',waitingForService:true,waitingForTaskId:'owner-remote',stage:'等待上一任务',nativeId:'waiting-remote'},{...base,id:'occupying-job',status:'interrupted',stage:'占用者的原状态',nativeId:'owner-remote'}] as Job[];
 const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  await p.click('.queue-panel .job-blocker-link');assert.match(p.query('.job-detail-status').textContent,/占用者的原状态/);
  await p.click('.job-detail [aria-label="取消此任务"]');
  assert.ok(p.calls.some(c=>c.op==='job.cancel'&&c.id==='occupying-job'));assert.ok(!p.calls.some(c=>c.op==='job.create'||c.op==='job.retry'));
 }finally{await p.close();}
});

test('sidebar active filter returns to the top and new work is visible without jumping on each progress update',async()=>{
 const state=stateFixture(),base={groupId:'filter',kind:'generate' as const,stage:'状态测试',snapshot:state.creations[0].snapshot,index:0,createdAt:1,updatedAt:1,resultIds:[]};
 state.jobs=[{...base,id:'running',status:'generating'},{...base,id:'old-done',status:'done'}];
 const p=await page(appHarness,state);try{
  await p.click('.studio-task-toggle');
  const scroller=p.query('.queue-scroll');scroller.scrollTop=800;
  await p.click('.queue-filter-active');assert.equal(scroller.scrollTop,0);assert.equal(p.w.document.querySelectorAll('.queue-panel .job-card').length,1);
  scroller.scrollTop=150;
  const next={...state,jobs:[...state.jobs,{...base,id:'new-queued',createdAt:2,status:'queued' as const}]};await p.changed(next);await p.settle();assert.equal(scroller.scrollTop,0);assert.equal(p.w.document.querySelectorAll('.queue-panel .job-card').length,2);
  scroller.scrollTop=80;await p.changed({...next,jobs:next.jobs.map(j=>({...j,updatedAt:800,stage:'更新的进度'}))});await p.settle();assert.equal(scroller.scrollTop,80,'progress updates do not steal the reader scroll position');
 }finally{await p.close();}
});

for(const all of [false,true])test(`queue ${all?'center':'sidebar'} puts active jobs first and moves an old retry to the top without progress reshuffling`,async()=>{
 const state=stateFixture();const base={groupId:'queue-test',kind:'generate',stage:'测试任务',snapshot:state.creations[0].snapshot,index:0,updatedAt:1,resultIds:[]};
 const job=(id:string,status:Job['status'],createdAt:number,extra:object={})=>({...base,id,status,createdAt,snapshot:{...base.snapshot,prompt:id,identity:{...base.snapshot.identity,name:id}},...extra}) as Job;
 const failed=job('old-failure','failed',1);state.jobs=[failed,job('recent-done','done',500),job('older-running','generating',20,{startedAt:200}),job('new-queued','queued',300,{queuedAt:300}),job('hidden-running','generating',400,{hidden:true,queuedAt:400})];
 const p=await page(`import {Queue} from './src/ui/Queue';function Fixture(){const [jobs,setJobs]=useState(window.__state.jobs);window.__setQueueJobs=setJobs;return <div className="${all?'modal-body':'queue-scroll'}"><Queue state={{...window.__state,jobs}} all={${all}} notify={()=>{}} onAsset={()=>{}} onPrompt={()=>{}} onJob={()=>{}}/></div>;}createRoot(document.getElementById('root')!).render(<Fixture/>);`,state);
 const order=()=>Array.from(p.w.document.querySelectorAll('.job-title strong')).map(el=>el.textContent);
 try{
  assert.deepEqual(order(),all?['hidden-running','new-queued','older-running','recent-done','old-failure']:['new-queued','older-running','recent-done','old-failure']);
  if(all){Array.from(p.w.document.querySelectorAll('button')).find(el=>el.textContent?.startsWith('需处理'))!.click();await p.settle();assert.deepEqual(order(),['old-failure']);}
  const scroll=p.query(all?'.modal-body':'.queue-scroll');scroll.scrollTop=700;
  const card=Array.from(p.w.document.querySelectorAll('.job-card')).find(el=>el.querySelector('.job-title strong')?.textContent==='old-failure')!;
  Array.from(card.querySelectorAll('button')).find(el=>el.textContent==='重试')!.click();await p.settle();assert.ok(p.calls.some(call=>call.op==='job.retry'&&call.id==='old-failure'));
  const retried=state.jobs.map(j=>j.id===failed.id?{...j,status:'queued',queuedAt:1000,updatedAt:1000}:j);(p.w as any).__setQueueJobs(retried);await p.settle();
  assert.equal(order()[0],'old-failure');assert.equal(scroll.scrollTop,0);
  (p.w as any).__setQueueJobs(retried.map(j=>j.id===failed.id?{...j,status:'generating',startedAt:1200}:j.id==='older-running'?{...j,updatedAt:999999,phaseStartedAt:999999}:j));await p.settle();assert.equal(order()[0],'old-failure');
  (p.w as any).__setQueueJobs(retried.map(j=>j.id===failed.id?{...j,status:'done'}:j));await p.settle();assert.equal(order()[0],all?'hidden-running':'new-queued');assert.equal(order().indexOf('old-failure'),all?3:2);
 }finally{await p.close();}
});

test('workbench combines checked library images per role and independent character cards in one final request',async()=>{
 const state=stateFixture();const extra={...structuredClone(state.cards[0]),id:'second-card',name:'第二位'};
 state.cards.push(extra);const p=await page(appHarness,state);
 try{
  for(const label of ['样片','拆解','白模']){
   await p.click('[aria-label="添加'+label+'参考"]');
   if(label!=='样片')await p.click('[aria-label="只看'+label+'参考库"]');
   await p.click('[aria-label="同时选用 coat"]');await p.click('[aria-label="同时选用 result"]');
   await p.click(label==='样片'?'.modal [aria-label="关闭"]':'.reference-picker>button');await p.settle();
  }
  await p.click('[aria-label="同框人物：第二位"]');await p.click('[aria-label="生成"]');
  const req=p.calls.filter(c=>c.op==='job.create').at(-1)?.request;assert.ok(req);
  assert.equal(req.sourceId,'source');assert.deepEqual(req.inputs.extraSourceIds,['coat','result']);
  for(const kind of ['white','decompose'])assert.equal(req.inputs[kind+'Id'],'coat');
  assert.deepEqual(req.inputs.extraWhiteIds,['result']);assert.deepEqual(req.inputs.extraDecomposeIds,['result']);
  assert.deepEqual(req.inputs.additionalCardIds,['second-card']);
 }finally{await p.close();}
});

test('character picker stages multiple cards across search and applies them in one workbench update',async()=>{
 const state=stateFixture();
 state.cards.push({...structuredClone(state.cards[0]),id:'second-card',name:'同框测试'});
 const p=await page(appHarness,state);
 try{
  const open=()=>Array.from(p.w.document.querySelectorAll('button')).find(el=>el.closest('.main-nav')&&el.textContent==='人物卡')!.click();
  const current='[aria-label="选用人物卡：全局当前人物"]';
  const second='[aria-label="选用人物卡：同框测试"]';
  open();await p.settle();
  assert.equal(p.query(current).checked,true);
  await p.input('[aria-label="搜索人物卡"]','同框');
  await p.click(second);
  await p.input('[aria-label="搜索人物卡"]','');
  assert.equal(p.query(current).checked,true);
  assert.equal(p.calls.some(call=>call.op==='card.applySelection'),false);
  p.query('.character-selection-bar button').click();
  await waitForUiState(()=>!p.w.document.querySelector('dialog'),'应用后应关闭人物卡选取');
  const writes=p.calls.filter(call=>call.op==='card.applySelection');
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].ids,['current-card','second-card']);
  assert.deepEqual(writes[0].expectedIds,['current-card']);
  assert.equal(p.query('[aria-label="创作提示词"]').value,state.draft.prompt);
  await p.click('[aria-label="生成"]');
  const request=p.calls.find(call=>call.op==='job.create')?.request;
  assert.equal(request?.characterId,'current-card');
  assert.deepEqual(request?.inputs.additionalCardIds,['second-card']);
 }finally{await p.close();}
});

test('structured result opens its own panel and only the recipe enters the editor',async()=>{
 const state=stateFixture();state.draft.prompt='';
 const job:Job={id:'structured',kind:'reverse',status:'reversing',stage:'反推中',groupId:'g',index:0,snapshot:state.creations[0].snapshot,createdAt:1,updatedAt:1,resultIds:[]};
 state.jobs=[job];const p=await page(appHarness,state);
 try{
  await p.changed({...state,jobs:[{...job,status:'done',reversePrompt:'复古室内肖像',analysis:{sections:[{label:'图像类型',value:'情境摄影'},{label:'光线',value:'暖侧光'}]}}]});
  await p.settle();await p.settle();assert.equal(p.query('[aria-label="创作提示词"]').value,'复古室内肖像',p.w.document.body.innerText.slice(-1400));
  assert.deepEqual(Array.from(p.w.document.querySelectorAll('dialog .structure-page dt')).map(el=>el.textContent),['图像类型','光线']);
 }finally{await p.close();}
});

test('workbench exposes reverse model, palette and structure history without requiring a selected source',async()=>{
 const state=stateFixture();const p=await page(appHarness,state);
 try{
  await p.select('[aria-label="反推模型"]','evolink');
  assert.match(p.query('[aria-label="输出反推"]').parentElement.textContent,/Gemini 4 Neon/);
  assert.ok(p.calls.some(call=>call.op==='prefs.save'&&call.prefs.quick.reverseProvider==='evolink'));
  await p.click('.palette-toggle');assert.equal(p.query('.palette-toggle').getAttribute('aria-pressed'),'true');
  await p.settle();assert.ok(p.w.document.querySelector('.visual-palette'),p.w.document.body.innerText.slice(0,1700));assert.match(p.query('.visual-palette').textContent,/#773344/);
  const open=()=>Array.from(p.w.document.querySelectorAll('button')).find(b=>b.textContent==='画面结构分析')!.click();
  open();await p.settle();assert.match(p.query('dialog').textContent,/还没有画面结构分析记录/);
  const historical={...detailJob(state),analysis:{sections:[{label:'图像类型',value:'海报'}]}};
  await p.changed({...state,draft:{prompt:''},jobs:[historical]});
  assert.equal(p.query('[aria-label="分析记录"]').value,historical.id);
  assert.match(p.query('dialog .structure-page').textContent,/海报/);
 }finally{await p.close();}
});

test('a reverse task that fails immediately remains accessible from the top of the active filter',async()=>{
 const state=stateFixture();const job=detailJob(state,{kind:'reverse',id:'fast-reverse',status:'reversing'});
 state.jobs=[job];const p=await page(appHarness,state);
 try{
  await p.click('.studio-task-toggle');
  await p.click('.queue-filter-active');
  await p.changed({...state,jobs:[{...job,status:'failed',stage:'API 提交准备失败',error:'连接器未读取 EVOLINK_API_KEY'}]});
  await waitForUiState(()=>!!p.w.document.querySelector('.queue-hidden-notice'),'当前筛选应提示已移出的任务');
  assert.match(p.query('.queue-hidden-notice').textContent,/EVOLINK_API_KEY/);
  await p.click('.queue-hidden-notice button');assert.match(p.query('.job-detail').textContent,/EVOLINK_API_KEY/);
 }finally{await p.close();}
});

test('sample picker reopens checked, removes and renumbers samples in click order, and can clear all',async()=>{
 const state=stateFixture();state.draft.inputs={source:true,recipe:true,identity:false,decompose:false,white:false,extraSourceIds:['result','coat']};
 const p=await page(appHarness,state);
 const check=(id:string)=>'[aria-label="同时选用 '+id+'"]';
 try{
  await p.click('[aria-label="添加样片参考"]');
  assert.equal(p.query(check('source')).checked,true);assert.match(p.query(check('coat')).parentElement.textContent,/参考图片3/);
  await p.click(check('source'));await p.click(check('old-identity'));assert.equal(p.w.document.querySelector('.source-selection-confirm'),null);await p.click('.modal [aria-label="关闭"]');await new Promise(resolve=>setTimeout(resolve,400));
  let saved=p.calls.filter(call=>call.op==='draft.save').at(-1);
  assert.equal(saved.sourceId,'result');assert.deepEqual(saved.inputs.extraSourceIds,['coat','old-identity']);assert.equal(saved.prompt,'本次画面要求');
  await p.click('[aria-label="添加样片参考"]');
  assert.equal(p.query(check('source')).checked,false);
  for(const [i,id] of ['result','coat','old-identity'].entries())assert.ok(p.query(check(id)).parentElement.textContent.includes('参考图片'+(i+1)));
  for(const id of ['result','coat','old-identity'])await p.click(check(id));
  assert.equal(p.w.document.querySelector('.source-selection-confirm'),null);await p.click('.modal [aria-label="关闭"]');await new Promise(resolve=>setTimeout(resolve,400));saved=p.calls.filter(call=>call.op==='draft.save').at(-1);
  assert.equal(saved.sourceId,undefined);assert.equal(saved.inputs.source,false);assert.equal(saved.prompt,'本次画面要求');
 }finally{await p.close();}
});

test('right rail keeps the latest hero, extends the thumbnail grid on scroll and shows current progress beside attention',async()=>{
 const state=stateFixture();
 state.assets=Array.from({length:45},(_,i)=>({...state.assets[0],id:'gallery-'+i,name:'作品'+i,createdAt:i,kind:'result' as const,...(i===44?{deletedAt:100}:{})}));
 state.jobs=[detailJob(state),detailJob(state,{id:'running',status:'generating',stage:'生成中',finishedAt:undefined})];
 const p=await page(appHarness,state);
 try{
  const photos=()=>Array.from(p.w.document.querySelectorAll('.rail-photo')).map(el=>el.getAttribute('aria-label'));
  await waitForUiState(()=>photos().length>0,'最近作品应完成首次挂载');
  assert.deepEqual(photos(),Array.from({length:19},(_,i)=>'查看作品：作品'+(43-i)));
  const scroll=p.query('.studio-recent-photos');
  assert.equal(scroll.firstElementChild.getAttribute('aria-label'),'查看作品：作品43');
  assert.equal(p.query('.studio-recent-grid').firstElementChild.getAttribute('aria-label'),'查看作品：作品42');
  scroll.dispatchEvent(new p.w.Event('scroll'));await p.settle();
  assert.equal(photos().length,37);
  scroll.dispatchEvent(new p.w.Event('scroll'));await p.settle();
  assert.equal(photos().at(-1),'查看作品：作品0');
  assert.ok(p.query('[aria-label="生成参考"] .preserve-editor'));
  assert.match(p.query('.studio-task-progress').textContent,/估算/);
  assert.ok(p.query('.studio-task-footer .studio-task-attention'));
  assert.equal(p.w.document.querySelector('.queue-scroll'),null);
  await p.click('.studio-task-attention');assert.ok(p.query('.job-card.failed'));
  await p.click('.studio-task-toggle');assert.equal(photos()[0],'查看作品：作品43');
  const next=structuredClone(state);next.jobs=[];next.assets.push({...state.assets[0],id:'fresh',name:'新作品',createdAt:200});await p.changed(next);
  assert.equal(p.w.document.querySelector('.studio-task-progress'),null);
  assert.deepEqual(photos().slice(0,2),['查看作品：新作品','查看作品：作品43']);
 }finally{await p.close();}
});

test('a completed reverse first observed after submission fills the matching untouched empty editor',async()=>{
 const state=stateFixture();state.draft.prompt='';
 const job:Job={id:'finished-first',groupId:'g',kind:'reverse',status:'done',stage:'反推完成',snapshot:{...state.creations[0].snapshot,sourceId:'source',provider:'evolink',reverseModel:'gemini-4-neon'},index:0,createdAt:1,updatedAt:2,resultIds:[],reversePrompt:'已完整接收的反推正文'};
 const p=await page(appHarness,state);
 try{
  await p.changed({...state,jobs:[job]});await p.settle();
  assert.equal(p.query('[aria-label="创作提示词"]').value,job.reversePrompt);
  assert.ok(p.calls.some(c=>c.op==='draft.save'&&c.prompt===job.reversePrompt));
 }finally{await p.close();}
});

test('middle panel count and batch mode share the dock state and open a continuation',async()=>{
 const p=await page(appHarness,stateFixture());
 try{
  await p.select('.middle-batch-settings select','3');
  assert.match(p.query('.format-trigger').textContent,/3 张/);
  await p.select('#format-options .field:nth-child(2) select','2');
  assert.equal(p.query('.middle-batch-settings select').value,'2');
  await p.select('.middle-batch-settings .field:nth-child(2) select','series');
  await p.click('[aria-label="生成"]');
  const message=p.calls.find(c=>c.op==='job.create');
  assert.equal(message.request.count,2);
  assert.equal(message.request.batch,'series');
  await p.select('[aria-label="选择作品继续创作"]','creation');
  assert.ok(p.query('[aria-label="开始继续创作"]'));
 }finally{await p.close();}
});

test('continuation submits separate counts and variables for each selected plan',async()=>{
 const s=stateFixture();
 s.templates.push({...s.templates[1],id:'extra',name:'换景方案',instruction:'移到{{场景}}',variables:[{key:'场景',required:true,defaultValue:''}],count:3,batch:'series'});
 const p=await page(continueHarness(),s);
 try{
  await p.click('.continue-extra-plan input[type="checkbox"]');
  await p.click('[aria-label="开始继续创作"]');
  assert.ok(!p.calls.some(c=>c.op.startsWith('job.')));
  await p.input('.continue-extra-plan .variable-fields input','木屋');
  await p.select('.continue-extra-plan select','4');
  assert.match(p.query('[aria-label="开始继续创作"]').textContent,/2 套方案 · 5 张/);
  await p.click('[aria-label="开始继续创作"]');
  const requests=p.calls.find(c=>c.op==='job.continueMany').requests;
  assert.deepEqual(requests.map((r:any)=>[r.templateId,r.count,r.batch,r.parentCreationId]),[['continue-fixture',1,'variants','creation'],['extra',4,'series','creation']]);
  assert.equal(requests[1].variables['场景'],'木屋');
 }finally{await p.close();}
});

test('parameter help toggles a single panel independently of the toolbar explanation switch',async()=>{
 const p=await page(`import {VerticalConfigurator} from './src/ui/VerticalConfigurator';createRoot(document.getElementById('root')!).render(<VerticalConfigurator initialId="camera_variation" notify={()=>{}} onApply={()=>{}}/>);`);
 try{
  const toggle='.pc-toolbar button[aria-expanded]',notes='.pc-toolbar input[role=switch]';
  await p.click(notes);
  assert.ok(p.w.document.querySelector('.vc-notes'));
  for(let i=0;i<6;i++){
   await p.click(toggle);
   assert.equal(p.w.document.querySelectorAll('.pc-library-help').length,(i+1)%2);
   assert.equal(p.query(toggle).getAttribute('aria-expanded'),String(i%2===0));
   assert.equal(p.w.document.querySelectorAll('.pc-admin').length,1);
   assert.equal(p.query(notes).checked,true);
  }
  await p.click(notes);
  assert.equal(p.w.document.querySelectorAll('.vc-notes').length,0);
 }finally{await p.close();}
});

test('historical JSON import exposes only read-only text when its local adoption is absent',async()=>{
 const state=stateFixture(),lib=builtinLibraries.photographic_color;
 const template={...state.templates[1],kind:'generation',name:'历史色彩方案',instruction:'冻结正文，照原样保留。',photography:{schema:1,modules:[{id:lib.library_id,libraryVersion:lib.version,preset:'',text:'冻结的色彩模块',choice:{...blank(),adoptedPalette:{assetId:'missing-synthetic',revision:1,palette:palette([swatch('#1F425A')])}}}]}};
 const p=await page(`import {Templates} from './src/ui/Templates';createRoot(document.getElementById('root')!).render(<Templates state={window.__state} initialKind="generation" notify={()=>{}} onUseRecipe={()=>{throw Error('只读方案不得应用')}}/>);`,state);
 try{
  const input=p.query('input[type="file"]');
  const file=new p.w.File([JSON.stringify({format:'portrait-studio-template',schema:1,template})],'历史方案.json',{type:'application/json'});
  Object.defineProperty(input,'files',{configurable:true,value:[file]});
  input.dispatchEvent(new p.w.Event('change',{bubbles:true}));await p.settle();await p.settle();
  assert.match(p.query('[role="status"]').textContent,/待复核/);
  const fields=[...p.w.document.querySelectorAll('textarea')];
  assert.deepEqual(fields.map(x=>x.value),[template.instruction,'冻结的色彩模块']);
  assert.ok(fields.every(x=>x.readOnly));
  assert.deepEqual([...p.w.document.querySelectorAll('button')].map(x=>x.textContent?.trim()),['返回方案库','确认按历史快照新建并采用色板']);
  assert.equal(p.calls.filter(c=>c.op==='studio.colors.matchesAdoption').length,1);
  assert.equal(p.calls.some(c=>c.op==='template.save'||c.op.startsWith('job.')),false);
 }finally{await p.close();}
});
test('reference picker unifies short and suffixed names for clothing and registered custom groups',async()=>{
 for(const group of ['服装','发光材质']){
  const library=group+'参考',state=stateFixture();
  state.prefs.referenceLibraries=group==='服装'?[]:[group];
  const source=state.assets[0];
  state.assets=[{...source,id:'old-reference',name:'旧图',collection:group},
   {...source,id:'new-reference',name:'新图',collection:library},
   {...source,id:'unrelated',name:'别的图片',collection:'另一库'}];
  const p=await page(
   "import {ReferencePicker} from './src/ui/ReferencePicker';createRoot(document.getElementById('root')!).render("+
   "<ReferencePicker state={window.__state} slot='other' immediate onToggle={async()=>{}} onSelect={async()=>{}} "+
   "other={{name:"+JSON.stringify(group)+",names:["+JSON.stringify(group)+"],hasLibrary:true,onChoose:()=>{},onCreate:async()=>{},onLibrary:async()=>{}}}/>);",state);
  try{
   assert.equal(p.query('[aria-label="当前参考分组"]').value,group);
   const scope='[aria-label="只看'+library+'库"]';
   assert.equal(p.query(scope).checked,true);
   assert.ok(p.query('[aria-label="选作'+group+'：旧图"]'));
   assert.ok(p.query('[aria-label="选作'+group+'：新图"]'));
   assert.equal(p.w.document.querySelector('[aria-label="选作'+group+'：别的图片"]'),null);
   assert.match(p.query('.reference-group-editor').textContent,new RegExp('「'+library+'」资产库'));
   await p.click(scope);
   assert.ok(p.query('[aria-label="选作'+group+'：别的图片"]'));
   await p.attach('.reference-picker input[type="file"]');
   assert.equal(p.calls.find(call=>call.op==='asset.add')?.referenceLibrary,library);
  }finally{await p.close();}
 }
});

test('reference picker shows all three clothing library images and reserves selection for eligible assets',async()=>{
 const state=stateFixture();
 const sample=state.assets[0];
 state.assets=[
  {...sample,id:'ordinary',name:'手工收录',collection:'服装'},
  {...sample,id:'classified-one',name:'完整穿搭三视图',collection:'服装参考',categoryReverseMaterial:{key:'classified-one',referenceOnly:false}},
  {...sample,id:'classified-two',name:'单品拆解板',collection:'',directorReferenceCollections:['服装参考'],categoryReverseMaterial:{key:'classified-two',referenceOnly:false}},
 ] as typeof state.assets;
 const p=await page(
  "import {ReferencePicker} from './src/ui/ReferencePicker';createRoot(document.getElementById('root')!).render("+
  "<ReferencePicker state={window.__state} slot='other' immediate onToggle={async id=>{window.__picked=id;}} onSelect={async()=>{}} "+
  "other={{name:'服装',names:['服装'],hasLibrary:true,onChoose:()=>{},onCreate:async()=>{},onLibrary:async()=>{}}}/>);",state);
 try{
  assert.equal(p.w.document.querySelectorAll('.reference-library-item').length,3);
  assert.equal(p.w.document.querySelectorAll('.reference-library-grid input[type=checkbox]').length,1);
  assert.equal(p.w.document.querySelectorAll('[data-reference-preview-only]').length,2);
  for(const title of ['完整穿搭三视图','单品拆解板']){
   const card=p.query('[aria-label="仅预览：'+title+'"] .reference-library-item');
   assert.match(card.textContent,/仅预览/);
   assert.equal(p.w.document.querySelector('[aria-label="选作服装：'+title+'"]'),null);
  }
  await p.click('[aria-label="选作服装：手工收录"]');
  assert.equal((p.w as unknown as {__picked?:string}).__picked,'ordinary');
 }finally{await p.close();}
});
