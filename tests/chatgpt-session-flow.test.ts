import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import sharp from 'sharp';
import {Store} from '../src/background/store';
import {ChatGPTBridge} from '../src/background/chatgpt';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';

const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
// A local page fixture exercises our real content script, bridge, queue and album.
// It is deliberately not evidence of ChatGPT's current live DOM or a real model call.
test('offline project quick flow reuses its conversation, uploads every frozen input, and saves only the current result',async()=>{
 const db=new Store('session-flow-'+crypto.randomUUID()),tabs=new Map<number,any>();
 let w:Window|undefined,listener:any,tabCount=0,clock=Date.now();const messages:any[]=[],sent:{text:string;files:string[]}[]=[],pendingFiles:string[]=[];
 const result=await sharp({create:{width:512,height:512,channels:3,background:'blue'}}).png().toBuffer();
 const browser:any={runtime:{id:'ext'},tabs:{
  create:async({url,active}:any)=>{assert.equal(active,false);const tab={id:++tabCount,url,status:'complete'};tabs.set(tab.id,tab);return tab;},
  update:async(id:number,options:any)=>Object.assign(tabs.get(id),options),get:async(id:number)=>tabs.get(id),
  sendMessage:async(_id:number,message:any)=>listener?.(message,{id:'ext'},()=>{})
 }};
 const project='https://chatgpt.com/g/g-p-cb691f9363d5723809da02f68cf78781/project';
 const conversation='/g/g-p-cb691f9363d5723809da02f68cf78781-ying-zuo/c/dd82566f-5722-cd7f-4e76-10826fe73de0';
 const bridge=new ChatGPTBridge(db,browser,async()=>project),manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS,bridge);
 (globalThis as any).createImageBitmap=async()=>({width:512,height:512,close:()=>{}});
 (globalThis as any).OffscreenCanvas=class{getContext(){return {drawImage:()=>{}}}async convertToBlob(){return new Blob([result],{type:'image/png'})}};
 const bytesById=new Map<string,Buffer>();
 for(const [id,color] of [['sample','red'],['identity-front','green'],['identity-side','yellow'],['unselected','purple']]){
  const bytes=await sharp({create:{width:2,height:2,channels:3,background:color}}).png().toBuffer();bytesById.set(id,bytes);
  await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:2,height:2,size:bytes.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([bytes],{type:'image/png'}),thumb:new Blob([bytes],{type:'image/png'})});
 }
 await db.put('cards',{id:'card',name:'测试人物',tags:[],description:'',sourceIds:['identity-front','identity-side','unselected'],referenceAssetIds:['identity-front','identity-side'],mainSourceId:'identity-front',versions:[],createdAt:1,updatedAt:1});
 for(const template of DEFAULT_TEMPLATES)await db.put('templates',template);
 const [job]=await manager.create({kind:'quick',provider:'chatgpt',mode:'reference',sourceId:'sample',characterId:'card',preserveFrom:{identity:['人物','发型','发色'],reference:['服装']}});
 try{
  for(let i=0;i<100&&!tabs.size;i++)await tick();assert.equal(tabs.size,1);assert.ok(tabs.get(1).url.startsWith(project+'#yingzuo='));
  w=new Window({url:tabs.get(1).url,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
  const page=w,realTimeout=page.setTimeout.bind(page);page.Date.now=()=>clock;page.setTimeout=((fn:()=>void,ms:number)=>realTimeout(()=>{clock+=Number.isFinite(ms)?ms:0;fn();},Math.min(ms||0,2))) as any;
  Object.assign(page,{console,AbortSignal,fetch:async()=>new Response(result,{headers:{'content-type':'image/png'}}),chrome:{runtime:{id:'ext',onMessage:{addListener:(fn:any)=>listener=fn},sendMessage:async(m:any)=>{
   messages.push(m);try{return {ok:true,data:await bridge.handle(m,{id:'ext',frameId:0,documentId:'fixture-document',url:page.location.href,tab:tabs.get(1)})};}catch(e){return {ok:false,error:(e as Error).message};}
  }}}});
  // No filename labels, and a single-file picker. Each uploaded thumbnail is acknowledged separately.
  page.document.body.innerHTML='<main><form><textarea id="prompt-textarea"></textarea><input type="file" accept="image/*"><div class="attachments"></div><button type="button" aria-label="发送消息">发送</button></form></main>';
  const editor=page.document.querySelector('textarea')!,input=page.document.querySelector('input')!;
  input.addEventListener('change',async()=>{
   assert.equal(input.files?.length,1,'files must be uploaded separately when the picker is single-file');
   const file=input.files![0],bytes=Buffer.from(await file.arrayBuffer());
   const assetId=[...bytesById].find(([,value])=>value.equals(bytes))?.[0];assert.ok(assetId,'attachment bytes must come from the frozen snapshot');pendingFiles.push(assetId);
   const image=page.document.createElement('img');image.src='blob:https://chatgpt.com/'+file.name;image.alt='已上传的图片';Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:128},naturalHeight:{value:128}});page.document.querySelector('.attachments')!.append(image);
  });
  page.document.querySelector('button')!.addEventListener('click',()=>{
   sent.push({text:editor.value,files:pendingFiles.splice(0)});
   const user=page.document.createElement('article');user.setAttribute('data-message-author-role','user');user.textContent=editor.value;
   editor.value='';page.document.querySelector('.attachments')!.replaceChildren();
   const reply=page.document.createElement('article');reply.innerHTML=sent.length===1?'<div data-message-author-role="assistant">保留服装，棚拍写真配方</div><button aria-label="复制"></button>':'<div data-message-author-role="assistant"><img alt="已创建图片" src="https://chatgpt.com/fixture-current.png"></div><button aria-label="复制"></button>';
   const image=reply.querySelector('img');if(image)Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:512},naturalHeight:{value:512}});
   if(sent.length===1){
    const fixture=page.document.createElement('template');fixture.innerHTML=readFileSync(new URL('./fixtures/chatgpt-reverse-2026-11-01.html',import.meta.url),'utf8');
    const turn=fixture.content.querySelector('[data-turn-key]')!;
    turn.querySelector('[data-chatgpt-search-unit-key="fixture:user"] p')!.textContent=user.textContent;
    turn.querySelector('[data-chatgpt-search-unit-key="fixture:assistant"] p')!.textContent='保留服装，棚拍写真配方';
    page.document.querySelector('main')!.append(turn);
   }else page.document.querySelector('main')!.append(user,reply);
   page.history.pushState({},'',conversation);tabs.get(1).url=page.location.href;
  });
  const code=(await build({entryPoints:['src/content/chatgpt.ts'],bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].text;page.eval(code);
  let saved;for(let i=0;i<650;i++){saved=await db.get('jobs',job.id);if(['done','failed','interrupted'].includes(saved!.status))break;await tick();}
  assert.equal(saved?.status,'done',JSON.stringify({stage:saved?.stage,error:saved?.error,messages:messages.map(m=>[m.op,m.error])}));
  assert.equal(tabCount,1);assert.equal(sent.length,2);assert.deepEqual(sent.map(turn=>turn.files),[['sample'],['sample','identity-front','identity-side']]);assert.equal(saved!.serviceUrl,'https://chatgpt.com'+conversation);
  assert.match(sent[1].text,/发型/);assert.match(sent[1].text,/发色/);assert.match(sent[1].text,/服装/);assert.equal(messages.filter(m=>m.op==='web.commit').length,2);
  const creations=await db.all('creations');assert.equal(creations.length,1);assert.deepEqual(creations[0].actualReferenceIds,['sample','identity-front','identity-side']);
  const asset=await db.asset(saved!.resultIds[0]);assert.deepEqual(Buffer.from(await asset!.blob.arrayBuffer()),result);assert.equal((await sharp(Buffer.from(await asset!.blob.arrayBuffer())).metadata()).width,512);
  // Replaying the completed worker wake must never duplicate a send or an album entry.
  listener({portraitStudio:1,event:'web-wake'},{id:'ext'},()=>{});await tick();assert.equal(sent.length,2);assert.equal((await db.all('creations')).length,1);
 }finally{if(w)await w.happyDOM.close();await db.close();}
});
