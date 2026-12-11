import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import type {AppState} from '../src/shared/types';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {DraftStore} from '../src/background/draft';

function fixture():AppState{
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.preserveFrom={identity:['发型'],reference:['构图']};prefs.quick.modifications='已保存要求';
 return {assets:['source','other-source','portrait','original'].map(id=>({id,name:id,kind:'source',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:''})),cards:[{id:'card',name:'测试人物',description:'',tags:[],sourceIds:['original'],mainSourceId:'original',activeVersionId:'v1',versions:[{id:'v1',assetId:'portrait',createdAt:1,confirmed:true}],createdAt:1,updatedAt:1}],templates:structuredClone(DEFAULT_TEMPLATES),jobs:[],creations:[],prefs,connection:{connected:true,loggedIn:true},draft:{sourceId:'source',prompt:'原有配方'}};
}
const appBody=`import {App} from './src/ui/App';createRoot(document.getElementById('root')!).render(<App/>);`;
async function page(options:{embedded?:boolean;state?:AppState;failure?:string;manifestFailure?:boolean;body?:string}={}){
 // Only repository React code executes in this in-memory DOM; no browser, user image or model is used.
 const code=(await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';${options.body??appBody}`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"test"'}})).outputFiles[0].text;
 const w=new Window({url:`https://extension.test/${options.embedded?'?embedded=1':''}`,width:440,height:768,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 let state=structuredClone(options.state??fixture());const calls:any[]=[];const order:string[]=[];const messages:{data:any;target:string}[]=[];const listeners=new Set<(message:any)=>void>();const failures=new Map<string,string>();let manifestFailure=!!options.manifestFailure;let jobGate:Promise<void>|undefined,releaseJob:(()=>void)|undefined,draftGate:Promise<void>|undefined,releaseDraft:(()=>void)|undefined;
 const parent={postMessage:(data:any,target:string)=>{order.push('parent:'+data.action);messages.push({data:JSON.parse(JSON.stringify(data)),target});}};Object.defineProperty(w,'parent',{configurable:true,value:parent});
 const drafts=new DraftStore({get:async()=>({draft:structuredClone(state.draft)}),set:async value=>{state={...state,draft:structuredClone(value.draft as AppState['draft'])};}});
 Object.assign(w,{console,structuredClone,chrome:{runtime:{id:'unit-test',getManifest:()=>{if(manifestFailure)throw new Error('Extension context invalidated.');return {version:'1.2.3'};},onMessage:{addListener:(listener:any)=>listeners.add(listener),removeListener:(listener:any)=>listeners.delete(listener)},sendMessage:async(message:any)=>{order.push('rpc:'+message.op);calls.push(JSON.parse(JSON.stringify(message)));const failure=failures.get(message.op)??options.failure;if(failure)throw new Error(failure);if(message.op==='state')return {ok:true,data:structuredClone(state)};if(message.op==='job.create'||message.op==='job.prepare'){await jobGate;return {ok:true,data:[]};}if(message.op==='asset.get')return {ok:true,data:{url:'data:image/png;base64,AA=='}};if(message.op==='draft.save'){
  await draftGate;const result=await drafts.save(message,message.expectedDraft);
  if(result.saved)for(const listener of listeners)listener({portraitStudio:1,event:'changed'});return {ok:true,data:structuredClone(result)};
 }return {ok:true,data:{}};}}}});
 w.document.body.innerHTML='<div id="root"></div>';w.eval(code);const settle=async(ms=25)=>{await new Promise(resolve=>setTimeout(resolve,ms));};
 const readySelector=options.body?'#root > *':options.failure?'[aria-label="最小化为悬浮按钮（任务继续运行）"]':'[aria-label="创作提示词"]';
 for(let attempt=0;attempt<80&&!w.document.querySelector(readySelector);attempt++)await settle(25);
 await settle();
 const query=(selector:string)=>{const element=w.document.querySelector(selector);assert.ok(element,`Missing element: ${selector}`);return element as any;};
 const input=async(selector:string,value:string)=>{const element=query(selector);const proto=element.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(element,value);element.dispatchEvent(new w.Event('input',{bubbles:true}));await settle();};
 const click=async(selector:string)=>{query(selector).click();await settle();};
 const hostMessage=async(action:string,origin='https://photos.test',source:any=parent)=>{w.dispatchEvent(new w.MessageEvent('message',{data:{portraitStudioOverlay:1,action},source,origin}));await settle();await settle();};
 return {w,calls,order,messages,parent,query,input,click,settle,hostMessage,read:()=>structuredClone(state),replace:(next:AppState)=>{state=structuredClone(next);},broadcast:async()=>{for(const listener of listeners)listener({portraitStudio:1,event:'changed'});await settle();await settle();},fail:(op:string,error:string)=>failures.set(op,error),invalidateManifest:()=>{manifestFailure=true;},holdJob:()=>{jobGate=new Promise<void>(resolve=>{releaseJob=resolve;});},releaseJob:()=>releaseJob?.(),holdDraft:()=>{draftGate=new Promise<void>(resolve=>{releaseDraft=resolve;});},releaseDraft:()=>{draftGate=undefined;releaseDraft?.();},close:()=>w.happyDOM.close()};
}

test('embedded minimize posts immediately while busy and never waits for a failed draft save',async()=>{
 const p=await page({embedded:true});try{
  await p.input('[aria-label="创作提示词"]','尚未保存的配方');p.holdJob();await p.click('[aria-label="一键生成"]');p.fail('draft.save','Extension context invalidated.');
  await p.click('[aria-label="最小化为悬浮按钮（任务继续运行）"]');assert.deepEqual(p.messages.at(-1),{data:{portraitStudioOverlay:1,action:'minimize'},target:'*'});assert.ok(p.calls.some(call=>call.op==='overlay.close'));assert.equal(p.query('[aria-label="最小化为悬浮按钮（任务继续运行）"]').disabled,false);
  assert.ok(p.order.indexOf('parent:minimize')<p.order.indexOf('rpc:overlay.close'));assert.equal(p.calls.filter(call=>call.op==='job.prepare').length,1);
 }finally{p.releaseJob();await p.close();}
});

test('startup runtime failure remains minimizable and uses the refresh-page message',async()=>{
 const p=await page({embedded:true,failure:'Extension context invalidated.',manifestFailure:true});try{assert.match(p.w.document.body.textContent,/扩展已更新，请刷新当前网页后重新打开映作/);await p.click('[aria-label="最小化为悬浮按钮（任务继续运行）"]');assert.equal(p.messages.at(-1)?.data.action,'minimize');}finally{await p.close();}
});

test('standalone minimize collapses immediately even during another submission',async()=>{
 const p=await page();try{p.holdJob();await p.click('[aria-label="一键生成"]');await p.click('[aria-label="最小化为悬浮按钮（任务继续运行）"]');assert.ok(p.w.document.querySelector('.collapsed-workbench'));assert.equal(p.messages.length,0);}finally{p.releaseJob();await p.close();}
});

test('runtime errors are normalized selectively and cached version survives context invalidation',async()=>{
 const p=await page({body:`import {rpc,extensionVersion} from './src/ui/api';window.__version=extensionVersion;window.__rpc=rpc;createRoot(document.getElementById('root')!).render(<output>{extensionVersion()}</output>);`});try{
  assert.equal(p.query('output').textContent,'1.2.3');p.invalidateManifest();assert.equal((p.w as any).__version(),'1.2.3');
  p.fail('broken','Extension context invalidated.');await assert.rejects((p.w as any).__rpc('broken'),/扩展已更新，请刷新当前网页后重新打开映作/);
  p.fail('actual','图片已经不存在');await assert.rejects((p.w as any).__rpc('actual'),/图片已经不存在/);
 }finally{await p.close();}
});

test('prompt autosaves after 300 ms with a baseline and clean blur or minimize never writes stale text',async()=>{
 const p=await page({embedded:true});try{
  const originalTimer=p.w.setTimeout.bind(p.w);
  let scheduledSave:(()=>void)|undefined;
  let heldTimer:ReturnType<typeof p.w.setTimeout>|undefined;
  p.w.setTimeout=((callback:(...args:any[])=>void,delay?:number,...args:any[])=>{
   if(delay!==300)return originalTimer(callback,delay,...args);
   scheduledSave=()=>callback(...args);
   heldTimer=originalTimer(()=>{},3600000);
   return heldTimer;
  }) as typeof p.w.setTimeout;
  await p.input('[aria-label="创作提示词"]','新的本地配方');
  assert.ok(scheduledSave,'Edited draft did not schedule its 300ms auto-save');
  assert.equal(p.calls.filter(call=>call.op==='draft.save').length,0);
  p.w.setTimeout=originalTimer;
  if(heldTimer!==undefined)p.w.clearTimeout(heldTimer);
  scheduledSave();
  await p.settle();
  const saved=p.calls.filter(call=>call.op==='draft.save');assert.equal(saved.length,1);assert.deepEqual(saved[0].expectedDraft,{sourceId:'source',prompt:'原有配方'});assert.equal(p.read().draft.prompt,'新的本地配方');
  const next=p.read();next.draft={sourceId:'other-source',prompt:'另一个网页的新配方'};p.replace(next);await p.hostMessage('suspend');p.query('[aria-label="创作提示词"]').dispatchEvent(new p.w.FocusEvent('focusout',{bubbles:true}));await p.click('[aria-label="最小化为悬浮按钮（任务继续运行）"]');assert.equal(p.calls.filter(call=>call.op==='draft.save').length,1);assert.equal(p.read().draft.prompt,'另一个网页的新配方');
  await p.hostMessage('resume');assert.equal(p.query('[aria-label="创作提示词"]').value,'另一个网页的新配方');
 }finally{await p.close();}
});

test('CAS conflict preserves unsaved local recipe and requirements while resume reads newer backend data',async()=>{
 const p=await page({embedded:true});try{
  // Keep the local write in flight until the competing window has actually saved.
  p.holdDraft();await p.input('[aria-label="创作提示词"]','本地未保存配方');await p.input('[aria-label="希望修改"]','本地未保存要求');const next=p.read();next.draft.prompt='其他网页已保存配方';next.prefs.quick.modifications='其他网页已保存要求';p.replace(next);p.releaseDraft();
  await p.hostMessage('suspend');assert.equal(p.read().draft.prompt,'其他网页已保存配方');assert.equal(p.query('[aria-label="创作提示词"]').value,'本地未保存配方');await p.hostMessage('resume');assert.equal(p.query('[aria-label="创作提示词"]').value,'本地未保存配方');assert.equal(p.query('[aria-label="希望修改"]').value,'本地未保存要求');assert.match(p.query('.draft-sync-notice').textContent,/其他网页|其他窗口/);
  await p.click('[aria-label="载入最新草稿"]');assert.equal(p.query('[aria-label="创作提示词"]').value,'其他网页已保存配方');assert.equal(p.query('[aria-label="希望修改"]').value,'本地未保存要求');
 }finally{await p.close();}
});

test('clean resume refreshes saved quick requirements and ignores untrusted parent-display messages',async()=>{
 const p=await page({embedded:true});try{
  const next=p.read();next.draft.prompt='后台新配方';next.prefs.quick.modifications='后台新要求';p.replace(next);
  await p.hostMessage('resume','https://photos.test',p.w);assert.equal(p.query('[aria-label="创作提示词"]').value,'原有配方');await p.hostMessage('resume','chrome-extension://untrusted');assert.equal(p.query('[aria-label="创作提示词"]').value,'原有配方');
  await p.hostMessage('resume');assert.equal(p.query('[aria-label="创作提示词"]').value,'后台新配方');assert.equal(p.query('[aria-label="希望修改"]').value,'后台新要求');assert.equal(p.w.innerWidth,440);assert.equal(p.w.document.querySelectorAll('.workbench-bar button.creation-action').length,3);
 }finally{await p.close();}
});

test('pagehide flushes a dirty prompt and a subsequent focus loads the latest clean draft',async()=>{
 const p=await page({embedded:true});try{await p.input('[aria-label="创作提示词"]','离页前配方');p.w.dispatchEvent(new p.w.Event('pagehide'));await p.settle();await p.settle();assert.equal(p.read().draft.prompt,'离页前配方');const next=p.read();next.draft.prompt='返回前的最新配方';p.replace(next);p.w.dispatchEvent(new p.w.FocusEvent('focus'));await p.settle();await p.settle();assert.equal(p.query('[aria-label="创作提示词"]').value,'返回前的最新配方');}finally{await p.close();}
});

test('typing while a draft save is in flight keeps the latest text and advances the next CAS baseline',async()=>{
 const p=await page({embedded:true});try{
  p.holdDraft();await p.input('[aria-label="创作提示词"]','第一段');await p.settle(320);assert.equal(p.calls.filter(call=>call.op==='draft.save').length,1);await p.input('[aria-label="创作提示词"]','第二段仍在编辑');p.releaseDraft();await p.settle(400);await p.settle();
  const saves=p.calls.filter(call=>call.op==='draft.save');assert.equal(saves.length,2);assert.deepEqual(saves[1].expectedDraft,{sourceId:'source',prompt:'第一段',promptEdited:true,inputs:saves[0].inputs});assert.equal(saves[0].inputs.recipe,true);assert.equal(p.read().draft.prompt,'第二段仍在编辑');assert.equal(p.query('[aria-label="创作提示词"]').value,'第二段仍在编辑');
 }finally{p.releaseDraft();await p.close();}
});

test('choosing the local recipe resolves a conflict explicitly and later autosaves against the accepted recipe',async()=>{
 const p=await page({embedded:true});try{
  await p.input('[aria-label="创作提示词"]','要保留的本地配方');const next=p.read();next.draft={sourceId:'other-source',prompt:'别处的新配方'};p.replace(next);await p.hostMessage('suspend');await p.hostMessage('resume');await p.click('[aria-label="使用本地配方"]');
  assert.deepEqual(p.calls.filter(call=>call.op==='draft.save').at(-1).expectedDraft,{sourceId:'other-source',prompt:'别处的新配方'});assert.equal(p.read().draft.prompt,'要保留的本地配方');assert.equal(p.read().draft.sourceId,'source');assert.equal(p.w.document.querySelector('.draft-sync-notice'),null);
  const baseline=JSON.parse(JSON.stringify(p.read().draft));await p.input('[aria-label="创作提示词"]','继续编辑本地配方');await p.settle(320);assert.deepEqual(p.calls.filter(call=>call.op==='draft.save').at(-1).expectedDraft,baseline);assert.equal(p.read().draft.inputs?.recipe,true);
 }finally{await p.close();}
});

test('resuming reads the latest source before processing a suspended reverse result',async()=>{
 const state=fixture();state.draft.prompt='';state.jobs=[{id:'reverse-in-progress',groupId:'g',kind:'reverse',status:'reversing',stage:'正在反推',snapshot:{sourceId:'source',mode:'reference',ratio:'3:4',count:1,batch:'variants',preserve:[],variables:{},prompt:''},index:0,createdAt:1,updatedAt:1,resultIds:[]}];
 const p=await page({embedded:true,state});try{
  await p.hostMessage('suspend');const next=p.read();next.draft={sourceId:'other-source',prompt:'新网页的当前配方'};next.jobs[0]={...next.jobs[0],status:'done',reversePrompt:'旧样片的迟到反推',updatedAt:2};p.replace(next);await p.hostMessage('resume');
  assert.equal(p.query('[aria-label="创作提示词"]').value,'新网页的当前配方');assert.equal(p.read().draft.sourceId,'other-source');assert.equal(p.calls.filter(call=>call.op==='draft.save').length,0);
 }finally{await p.close();}
});

test('opening Settings after manifest invalidation keeps its version footer and minimize action usable',async()=>{
 const p=await page({embedded:true});try{p.invalidateManifest();await p.click('.main-nav button:last-child');assert.match(p.query('.settings-version').textContent,/1\.2\.3/);assert.ok(p.w.document.querySelector('[aria-label="最小化为悬浮按钮（任务继续运行）"]'));}finally{await p.close();}
});
