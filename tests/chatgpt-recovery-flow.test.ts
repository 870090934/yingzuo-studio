import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import {Store} from '../src/background/store';
import {ChatGPTBridge} from '../src/background/chatgpt';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {ACTIVE_STATUSES,makeSnapshot} from '../src/shared/domain';

const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<500;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}assert.fail('recovery did not reach its expected state');};

test('a restarted queue settles an abandoned unsent owner, then cancellation leaves no active count or occupied room',async()=>{
 const db=new Store('abandoned-owner-'+crypto.randomUUID());await db.seed();const tabs=new Map<number,any>(),sent:any[]=[];let nextTab=0;
 const browser:any={runtime:{id:'ext'},tabs:{create:async(options:any)=>{const tab={id:++nextTab,status:'complete',...options};tabs.set(tab.id,tab);return tab;},get:async(id:number)=>tabs.get(id),update:async(id:number,options:any)=>Object.assign(tabs.get(id),options),sendMessage:async(_id:number,message:any)=>{sent.push(message);return {};}}};
 const bridge=new ChatGPTBridge(db,browser,async()=>'',async()=>'https://chatgpt.com/c/restarted-queue');
 await bridge.submit('abandoned-remote','generate','old ordinary geometry',[],'1:1');
 const task=(await db.get('meta','web-task-abandoned-remote'))!.value as any;task.activatedAt=Date.now()-91000;await db.put('meta',{id:'web-task-abandoned-remote',value:task});
 const snapshot=makeSnapshot({kind:'generate',provider:'chatgpt',mode:'prompt',prompt:'old ordinary geometry'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 await db.put('jobs',{id:'old-workbench-job',groupId:'old',kind:'generate',status:'interrupted',stage:'上次执行已中断，请核对结果',snapshot,index:0,createdAt:1,updatedAt:1,resultIds:[],nativeId:'abandoned-remote'});
 const manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS,bridge);
 bridge.onSettled=id=>{void db.all('jobs').then(jobs=>Promise.allSettled(jobs.filter(j=>j.status==='interrupted'&&(j.nativeId===id||j.nativeReverseId===id)).map(j=>manager.reconcile(j.id))));};
 let newId:string|undefined;
 try{
  const [next]=await manager.create({kind:'generate',provider:'chatgpt',mode:'prompt',prompt:'new ordinary geometry'});newId=next.id;
  await until(async()=>(await db.get('jobs','old-workbench-job'))?.status==='failed'&&!!(await db.get('jobs',next.id))?.nativeId);
  const current=(await db.get('jobs',next.id))!;assert.equal(((await db.get('meta','web-sessions'))!.value as any).sessions[0].activeId,current.nativeId);
  await manager.cancel(next.id);assert.equal((await db.get('jobs',next.id))?.status,'cancelled');
  assert.equal((await db.all('jobs')).filter(j=>ACTIVE_STATUSES.has(j.status)).length,0);
  assert.equal(((await db.get('meta','web-sessions'))!.value as any).sessions[0].activeId,undefined);
  assert.equal(tabs.size,1);assert.ok(sent.every(m=>m.event==='web-wake'),'recovery does not upload, send or click in the remote conversation');
 }finally{if(newId)await manager.cancel(newId);await new Promise(r=>setTimeout(r,1300));await db.close();}
});

for(const interruption of ['closed tab','disconnected content script'])test(`offline ${interruption} recovery reads the original reply and allows cancelling its queued successor without any resend`,async()=>{
 // Local DOM and in-memory storage only; no real ChatGPT call or account access.
 const db=new Store('closed-recovery-'+crypto.randomUUID());await db.seed();
 const tabs=new Map<number,any>(),created:any[]=[],messages:any[]=[];const url='https://chatgpt.com/c/fixed-recovery';let tabId=0,w:Window|undefined,disconnected=false;
 const browser:any={runtime:{id:'ext'},tabs:{create:async(options:any)=>{created.push(options);const tab={id:++tabId,status:'complete',...options};tabs.set(tab.id,tab);return tab;},get:async(id:number)=>{if(!tabs.has(id))throw Error('closed');return tabs.get(id);},update:async(id:number,options:any)=>Object.assign(tabs.get(id),options),sendMessage:async(id:number)=>{if(id===1&&disconnected)throw Error('Receiving end does not exist.');return {started:true};}}};
 const bridge=new ChatGPTBridge(db,browser,async()=>'',async()=>url),manager=new JobManager(db,{} as JobBridge,async()=>DEFAULT_PREFS,bridge);
 bridge.onSettled=id=>{void db.all('jobs').then(jobs=>Promise.all(jobs.filter(j=>j.status==='interrupted'&&(j.nativeId===id||j.nativeReverseId===id)).map(j=>manager.reconcile(j.id))));};
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
 await db.saveAsset({id:'sample',kind:'source',name:'sample',mime:'image/png',width:1,height:1,size:png.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([png],{type:'image/png'}),thumb:new Blob([png],{type:'image/png'})});
 const [original]=await manager.create({kind:'reverse',provider:'chatgpt',sourceId:'sample'});let queuedId:string|undefined,nextId:string|undefined;
 try{
  await until(async()=>tabs.size===1&&!!(await db.get('jobs',original.id))?.nativeReverseId);
  const remoteId=(await db.get('jobs',original.id))!.nativeReverseId!;
  const sender=(id=1)=>({id:'ext',frameId:0,documentId:'doc-'+id,url,tab:tabs.get(id)});
  await bridge.handle({op:'web.claim'},sender());await bridge.handle({op:'web.commit'},sender());await bridge.handle({op:'web.sent'},sender());
  if(interruption==='closed tab'){
   tabs.delete(1);await bridge.forgetTab(1);await until(async()=>(await db.get('jobs',original.id))?.status==='interrupted');
  }else disconnected=true;
  const [queued]=await manager.create({kind:'generate',provider:'chatgpt',mode:'prompt',prompt:'ordinary geometry'});queuedId=queued.id;
  await until(async()=>!!(await db.get('jobs',queued.id))?.waitingForService);await manager.reconcile(queued.id);
  assert.equal(created.length,2);assert.equal(created[1].url,url);assert.equal(created[1].active,false);
  if(disconnected){assert.equal(tabs.get(1)?.url,url,'the old page is left untouched');assert.equal(await bridge.ownsTab(1),false);}
  w=new Window({url,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
  const page=w,timeout=page.setTimeout.bind(page);let clock=Date.now();page.Date.now=()=>clock;page.setTimeout=((fn:()=>void,ms:number)=>timeout(()=>{clock+=ms||0;fn();},Math.min(ms||0,2))) as any;
  page.document.body.innerHTML=readFileSync(new URL('./fixtures/chatgpt-reverse-2026-11-01.html',import.meta.url),'utf8').replace('[映作任务 current]',`[映作任务 ${remoteId}]`);
  page.document.querySelector('main')!.insertAdjacentHTML('beforeend','<form><textarea id="prompt-textarea">用户自己的草稿</textarea><button type="button" data-testid="send-button">发送</button></form>');
  let sends=0;page.document.querySelector('form button')!.addEventListener('click',()=>sends++);
  Object.assign(page,{chrome:{runtime:{id:'ext',onMessage:{addListener:()=>{}},sendMessage:async(m:any)=>{messages.push(m);try{return {ok:true,data:await bridge.handle(m,sender(2))};}catch(e){return {ok:false,error:(e as Error).message};}}}}});
  const code=await build({entryPoints:['src/content/chatgpt.ts'],bundle:true,write:false,format:'iife',platform:'browser'});page.eval(code.outputFiles[0].text);
  try{await until(async()=>(await db.get('jobs',original.id))?.status==='done');}catch(error){const job=await db.get('jobs',original.id);assert.fail(JSON.stringify({messages:messages.map(m=>[m.op,m.error]),status:job?.status,stage:job?.stage,error:String(error)}));}
  assert.equal((await db.get('jobs',original.id))?.reversePrompt,'蓝色立方体位于左侧，橙色球体位于右侧。');
  assert.equal(sends,0);assert.ok(!messages.some(m=>m.op==='web.commit'||m.op==='web.image'));assert.equal(page.document.querySelector('textarea')!.value,'用户自己的草稿');
  await until(async()=>{
   const current=await db.get('jobs',queued.id);
   if(!current?.nativeId)return false;
   await bridge.query(current.nativeId);
   return ((await db.get('meta','web-sessions'))!.value as any).sessions[0].activeId===current.nativeId;
  });
  await manager.cancel(queued.id);assert.equal((await db.get('jobs',queued.id))?.status,'cancelled');assert.equal(created.length,2);
  assert.equal(((await db.get('meta','web-sessions'))!.value as any).sessions[0].activeId,undefined);
  const [next]=await manager.create({kind:'generate',provider:'chatgpt',mode:'prompt',prompt:'new ordinary cube after cancellation'});nextId=next.id;
  await until(async()=>{
   const current=await db.get('jobs',next.id);
   return !!current?.nativeId&&((await db.get('meta','web-sessions'))!.value as any).sessions[0].activeId===current.nativeId;
  });
  await manager.cancel(next.id);
  assert.equal((await db.all('jobs')).filter(j=>ACTIVE_STATUSES.has(j.status)).length,0);
  assert.equal(created.length,2,'the next task reuses the existing conversation');assert.equal(sends,0);
 }finally{
  if(queuedId)await manager.cancel(queuedId);if(nextId)await manager.cancel(nextId);await manager.cancel(original.id);await w?.happyDOM.close();await new Promise(r=>setTimeout(r,1300));await db.close();
 }
});
