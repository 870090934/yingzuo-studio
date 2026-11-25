import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import sharp from 'sharp';
import {Store} from '../src/background/store';
import {ChatGPTBridge} from '../src/background/chatgpt';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {readWebResult} from '../src/content/chatgpt-dom';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
const tick=()=>new Promise(r=>setTimeout(r,10));
const currentComposer=readFileSync(new URL('./fixtures/chatgpt-composer-2026-10-31.html',import.meta.url),'utf8');
const observedPage=readFileSync(new URL('./fixtures/chatgpt-web-2026-10-31.html',import.meta.url),'utf8');
for(const layout of ['legacy textarea','supplied markdown editor','observed grouped turns','selected existing conversation'])test(`offline DOM transport with ${layout} submits once, returns image bytes and stores the same task in the album`,async()=>{
 // Local fixtures only: no real browser, ChatGPT request, account data or model call.
 const db=new Store('web-flow-'+crypto.randomUUID()),tabs=new Map<number,any>();let tabReady=false,sends=0;
 const browser:any={runtime:{id:'ext'},tabs:{create:async({url,active}:any)=>{assert.equal(active,false);const tab={id:1,url:'',pendingUrl:url,status:'loading'};tabs.set(1,tab);tabReady=true;return tab;},update:async(id:number,options:any)=>Object.assign(tabs.get(id),options),get:async()=>tabs.get(1),sendMessage:async()=>({})}};
 const fixed=layout==='selected existing conversation',fixedUrl='https://chatgpt.com/c/parallel-one';
 const bridge=new ChatGPTBridge(db,browser,async()=>'',async()=>fixed?fixedUrl:''),manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS,bridge);
 (globalThis as any).createImageBitmap=async()=>({width:1,height:1,close:()=>{}});(globalThis as any).OffscreenCanvas=class{getContext(){return {drawImage:()=>{}}}async convertToBlob(){return new Blob([PNG],{type:'image/png'})}};
 for(const [id,color] of [['sample','red'],['identity','green']]){const bytes=await sharp({create:{width:2,height:2,channels:3,background:color}}).png().toBuffer();await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:2,height:2,size:bytes.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([bytes],{type:'image/png'}),thumb:new Blob([bytes],{type:'image/png'})});}
 await db.put('cards',{id:'card',name:'测试角色',tags:[],description:'',sourceIds:['identity'],mainSourceId:'identity',versions:[],createdAt:1,updatedAt:1});
 const [job]=await manager.create({provider:'chatgpt',kind:'generate',mode:'reference',sourceId:'sample',characterId:'card',prompt:'一颗蓝色陶瓷球',preserveFrom:{identity:['发型','发色'],reference:['背景']}});for(let i=0;i<100&&!tabReady;i++)await tick();assert.ok(tabReady);
 const queued=await db.get('jobs',job.id);assert.equal((await bridge.query(queued!.nativeId!)).state,'queued');const taskTab=tabs.get(1);taskTab.url=taskTab.pendingUrl;delete taskTab.pendingUrl;taskTab.status='complete';
 const w=new Window({url:taskTab.url,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});let clock=Date.now();const nativeTimeout=w.setTimeout.bind(w);w.Date.now=()=>clock;w.setTimeout=((fn:()=>void,ms:number)=>nativeTimeout(()=>{clock+=Number.isFinite(ms)?ms:0;fn();},Math.min(ms||0,2))) as any;
 const messages:any[]=[];const sender=()=>({id:'ext',frameId:0,documentId:'doc1',url:w.location.href,tab:{id:1,url:w.location.href}});
 Object.assign(w,{console,chrome:{runtime:{id:'ext',sendMessage:async(m:any)=>{messages.push(m);try{return {ok:true,data:await bridge.handle(m,sender() as chrome.runtime.MessageSender)};}catch(error){return {ok:false,error:(error as Error).message};}},onMessage:{addListener:()=>{}}}},fetch:async(url:string,options:any)=>{if(new URL(url).origin!==w.location.origin&&options.credentials!=='omit')throw new Error('CDN fixture rejects cross-origin credentialed downloads');return new Response(PNG,{headers:{'content-type':'image/png'}});},AbortSignal});
 const observed=layout==='observed grouped turns'||fixed,markdown=layout!=='legacy textarea';
 w.document.body.innerHTML=`<main><form>${markdown?'<textarea id="prompt-textarea" style="display:none"></textarea>'+currentComposer:'<textarea id="prompt-textarea"></textarea>'}<input type="file" accept="image/png" multiple><button type="button" data-testid="send-button">发送</button></form></main>`;
 let observedTurn='';
 if(observed){w.document.body.innerHTML=observedPage;const turn=w.document.querySelector('[data-turn-key]')!;observedTurn=turn.outerHTML;if(fixed){turn.setAttribute('data-turn-key','previous-turn');turn.querySelector('[data-conversation-role="user"]')!.parentElement!.querySelector('p')!.textContent='以前手动发送的普通测试';}else turn.remove();}
 const editor=w.document.querySelector(markdown?'[data-composer-markdown]':'textarea')!;const editCommands:string[]=[];
 if(fixed)editor.textContent='上一轮未发送的提示词';
 if(markdown){
  // HappyDOM has no native editing engine. Simulate editing only after verifying
  // focus and the selected range; this is not a live ProseMirror/ChatGPT test.
  (w.document as any).execCommand=(command:string,_ui:boolean,value:string)=>{
   assert.ok(command==='delete'||command==='insertText');editCommands.push(command);assert.ok(w.document.activeElement===editor);
   const range=w.getSelection()!.getRangeAt(0);assert.ok(range.startContainer===editor&&range.endContainer===editor);
   editor.textContent=command==='delete'?'':value;editor.dispatchEvent(new w.Event('input',{bubbles:true}));return true;
  };
 }
 const attachmentNames:string[]=[];
 const picker=w.document.querySelector(observed?'input[aria-label="添加照片"]':'input')!;
 for(const input of w.document.querySelectorAll('input[type="file"]'))input.addEventListener('change',()=>{
  assert.ok(input===picker,'only the owned photo picker receives files');
  for(const file of (input as any).files){
   attachmentNames.push(file.name);const label=w.document.createElement('span');label.title=file.name;w.document.querySelector('form')!.append(label);
   if(observed){
    const image=w.document.createElement('img');image.src=`blob:https://chatgpt.com/input-${attachmentNames.length}`;image.alt=file.name;Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:512},naturalHeight:{value:512}});w.document.querySelector('form')!.append(image);
    const busy=w.document.createElement('div');busy.setAttribute('role','progressbar');w.document.querySelector('form')!.append(busy);nativeTimeout(()=>busy.remove(),5);
   }
  }
 });
 w.document.querySelector('form button')!.addEventListener('click',()=>{
  sends++;assert.equal(attachmentNames.length,2,'both uploads must finish before sending');assert.equal(w.document.querySelectorAll('form [role="progressbar"]').length,0);
  const prompt=markdown?(editor as any).innerText:(editor as any).value;if(!fixed)w.history.pushState({},'','/c/fixture-conversation');tabs.get(1).url=w.location.href;
  if(observed){
   w.document.querySelector('main')!.insertAdjacentHTML('beforeend',observedTurn);
   const turn=[...w.document.querySelectorAll('[data-turn-key]')].at(-1)!;turn.setAttribute('data-turn-key','current-turn');turn.querySelector('[data-conversation-role="user"]')!.parentElement!.querySelector('p')!.textContent=prompt;
   for(const image of w.document.querySelectorAll('[data-turn-key] img'))Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:1024},naturalHeight:{value:1024}});
  }else{
   const user=w.document.createElement('article');user.innerHTML='<div data-message-author-role="user"></div>';user.firstElementChild!.textContent=prompt;w.document.querySelector('main')!.append(user);const assistant=w.document.createElement('article');assistant.innerHTML=`<div data-message-author-role="assistant"><img alt="Generated image" src="${markdown?'https://files.oaiusercontent.com':'https://chatgpt.com'}/fixture-result.png"></div><button data-testid="copy-turn-action-button">复制</button>`;const image=assistant.querySelector('img')!;Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:1024},naturalHeight:{value:1024}});w.document.querySelector('main')!.append(assistant);
  }
 });
 try{const code=(await build({entryPoints:['src/content/chatgpt.ts'],bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].text;w.eval(code);
  let saved;for(let i=0;i<500;i++){saved=await db.get('jobs',job.id);if(['done','failed','interrupted'].includes(saved!.status))break;await tick();}
  assert.equal(saved?.status,'done',JSON.stringify({saved,messages:messages.map(m=>[m.op,m.error]),result:readWebResult(w.document as any,saved!.nativeId!,'generate'),dom:w.document.querySelector('main')?.innerHTML}));assert.equal(sends,1);assert.equal(attachmentNames.length,2);assert.match(attachmentNames[0],/^映作-1-/);assert.match(attachmentNames[1],/^映作-2-/);assert.deepEqual(saved?.snapshot.preserveFrom,{identity:['发型','发色'],reference:['背景']});assert.equal(messages.filter(m=>m.op==='web.commit').length,1);assert.equal((await db.all('creations')).length,1);assert.equal(saved?.snapshot.provider,'chatgpt');assert.equal(saved?.serviceUrl,fixed?fixedUrl:'https://chatgpt.com/c/fixture-conversation');
  if(fixed)assert.deepEqual(editCommands,['delete','insertText']);
  const asset=await db.asset(saved!.resultIds[0]);assert.deepEqual(Buffer.from(await asset!.blob.arrayBuffer()),PNG);assert.equal(asset?.kind,'result');assert.match((await db.all('creations'))[0].effectivePrompt!,/一颗蓝色陶瓷球/);
 }finally{await w.happyDOM.close();await db.close();}
});

test('offline worker reports the composer timeout before filling, uploading or committing a task',async()=>{
 const w=new Window({url:'https://chatgpt.com/#yingzuo=missing-composer',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
 let clock=Date.now();const nativeTimeout=w.setTimeout.bind(w);w.Date.now=()=>clock;
 w.setTimeout=((fn:()=>void,ms:number)=>nativeTimeout(()=>{clock+=Number.isFinite(ms)?ms:0;fn();},Math.min(ms||0,2))) as any;
 const messages:any[]=[];
 Object.assign(w,{chrome:{runtime:{id:'ext',sendMessage:async(m:any)=>{messages.push(m);return {ok:true,data:m.op==='web.claim'?{id:'missing-composer',kind:'generate',phase:'prepared',prompt:'must not be written',images:[{key:'input',name:'reference.png'}]}:undefined};},onMessage:{addListener:()=>{}}}}});
 w.document.body.innerHTML='<main><form><div role="textbox" contenteditable="true">unrelated draft</div><button type="button" data-testid="send-button">发送</button></form></main>';
 let sends=0;w.document.querySelector('button')!.addEventListener('click',()=>sends++);
 try{
  const code=(await build({entryPoints:['src/content/chatgpt.ts'],bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].text;w.eval(code);
  for(let i=0;i<100&&!messages.some(m=>m.op==='web.blocked');i++)await tick();
  assert.match(messages.find(m=>m.op==='web.blocked')?.error??'',/未找到 ChatGPT 输入框.*本轮未发送/);
  assert.equal(sends,0);assert.equal(w.document.querySelector('[contenteditable]')!.textContent,'unrelated draft');
  assert.deepEqual(messages.map(m=>m.op),['web.claim','web.stage','web.blocked']);
 }finally{await w.happyDOM.close();}
});
