import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {ChatGPTBridge} from '../src/background/chatgpt';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';
async function fixture(loading=false,target=async()=>''){const db=new Store('web-'+crypto.randomUUID()),tabs=new Map<number,any>(),created:any[]=[],updates:any[]=[];let count=0;const browser:any={runtime:{id:'ext'},tabs:{create:async(options:any)=>{created.push(options);const t={id:++count,active:options.active,...loading?{url:'',pendingUrl:options.url,status:'loading'}:{url:options.url,status:'complete'}};tabs.set(t.id,t);return t;},update:async(id:number,options:any)=>{updates.push({id,...options});Object.assign(tabs.get(id),options);return tabs.get(id);},get:async(id:number)=>{const t=tabs.get(id);if(!t)throw new Error('closed');return t;},sendMessage:async()=>({started:true})}};const bridge=new ChatGPTBridge(db,browser,target);const sender=(tabId=1)=>({id:'ext',frameId:0,documentId:'doc-'+tabId,url:tabs.get(tabId)?.url,tab:tabs.get(tabId)});return {db,tabs,created,updates,browser,bridge,sender,close:()=>db.close()};}

async function reverseDone(f:Awaited<ReturnType<typeof fixture>>,id:string){
 await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit',id},f.sender());
 f.tabs.get(1).url='https://chatgpt.com/c/studio-conversation';await f.bridge.handle({op:'web.sent',id},f.sender());
 await f.bridge.handle({op:'web.complete',id,text:'中文配方'},f.sender());
}

test('parallel jobs own distinct conversations and reuse an idle conversation after restart',async()=>{const f=await fixture();try{
 await Promise.all([f.bridge.submit('reverse-first','reverse','sample',[],'1:1'),f.bridge.submit('generate-second','generate','result',[],'1:1')]);
 assert.equal(f.created.length,2,'busy conversations need independent tabs');
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).id,'generate-second');
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender())).id,'reverse-first');
 await reverseDone(f,'reverse-first');
 const recovered=new ChatGPTBridge(f.db,f.browser);await recovered.submit('generate-third','generate','third',[],'1:1');
 const next=await recovered.handle({op:'web.claim'},f.sender());assert.equal(next.id,'generate-third');assert.equal(next.previousTaskId,'reverse-first');assert.match(next.prompt,/映作自动生成/);
 assert.equal(f.created.length,2);assert.equal((await recovered.query('generate-third')).serviceUrl,'https://chatgpt.com/c/studio-conversation');
 await assert.rejects(()=>recovered.handle({op:'web.commit',id:'reverse-first'},f.sender()),/不匹配/);
 assert.equal((await recovered.handle({op:'web.commit',id:'generate-third'},f.sender())).send,true);
 assert.equal((await recovered.handle({op:'web.commit',id:'generate-third'},f.sender())).send,false);
 assert.equal((await recovered.handle({op:'web.claim'},f.sender(2))).id,'generate-second');
 }finally{await f.close();}});

test('an idle conversation reopens its URL and an uncertain task does not hold other rooms',async()=>{const f=await fixture();try{
 await f.bridge.submit('first','reverse','sample',[],'1:1');await reverseDone(f,'first');f.tabs.delete(1);await f.bridge.forgetTab(1);
 await f.bridge.submit('second','generate','result',[],'1:1');assert.equal(f.created.length,2);assert.equal(f.created[1].url,'https://chatgpt.com/c/studio-conversation');assert.equal(f.created[1].active,false);
 await f.bridge.handle({op:'web.claim'},f.sender(2));await f.bridge.handle({op:'web.commit',id:'second'},f.sender(2));f.tabs.delete(2);
 assert.equal((await f.bridge.query('second')).state,'interrupted');await f.bridge.submit('third','generate','more',[],'1:1');
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(3))).id,'third');assert.equal(f.created.length,3);
 }finally{await f.close();}});

test('retry may recover only an identical owned unsent draft and keeps the attachment filenames stable',async()=>{const f=await fixture();try{
 const key=await f.bridge.upload(new Blob([Buffer.from(png,'base64')],{type:'image/png'}));
 const images=[{key,role:'source' as const}];await f.bridge.submit('draft-first','generate','same',images,'1:1');
 const first=await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.blocked',id:'draft-first',error:'not ready'},f.sender());
 await f.bridge.submit('draft-retry','generate','same',images,'1:1');const retry=await f.bridge.handle({op:'web.claim'},f.sender());
 assert.equal(retry.recoveryPrompt,first.prompt);assert.deepEqual(retry.images,first.images);assert.equal(f.created.length,1);
 await f.bridge.handle({op:'web.blocked',id:'draft-retry',error:'not ready'},f.sender());
 await f.bridge.submit('different','generate','different request',images,'1:1');assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).recoveryPrompt,undefined);assert.equal(f.created.length,2,'unrelated drafts are left intact');
 }finally{await f.close();}});

test('new background tab can have no committed URL while ChatGPT is loading and must not fail before its first claim',async()=>{const f=await fixture(true);try{
 await f.bridge.submit('loading-job','generate','blue ball',[],'1:1');
 const loading=await f.bridge.query('loading-job');assert.equal(loading.state,'queued',loading.error??'');assert.match(loading.stage,/加载/);assert.equal(f.created[0].active,false);assert.ok(f.updates.every(update=>update.active!==true));
 const tab=f.tabs.get(1);tab.url=tab.pendingUrl;delete tab.pendingUrl;tab.status='complete';
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender())).id,'loading-job');assert.equal((await f.bridge.query('loading-job')).state,'queued');
 }finally{await f.close();}});

test('pending navigation to a different site is rejected even if the previous committed URL belongs to the job',async()=>{const f=await fixture();try{
 await f.bridge.submit('leaving-job','generate','ball',[],'1:1');const tab=f.tabs.get(1);tab.pendingUrl='https://example.com/';tab.status='loading';
 const result=await f.bridge.query('leaving-job');assert.equal(result.state,'failed');assert.match(result.error!,/切换|离开/);
 }finally{await f.close();}});

test('a same-document conversation URL transition gets time for the authenticated sent message',async()=>{const f=await fixture();try{
 await f.bridge.submit('navigation-job','generate','ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());
 f.tabs.get(1).url='https://chatgpt.com/c/new-conversation';assert.equal((await f.bridge.query('navigation-job')).state,'running');
 await assert.rejects(()=>f.bridge.handle({op:'web.sent'},{...f.sender(),documentId:'different-document'}),/来源/);
 await f.bridge.handle({op:'web.sent'},f.sender());assert.equal((await f.bridge.query('navigation-job')).serviceUrl,'https://chatgpt.com/c/new-conversation');
 }finally{await f.close();}});

test('an authenticated owned document may remove the initial fragment without becoming an unrelated chat',async()=>{const f=await fixture();try{
 await f.bridge.submit('fragment-job','generate','ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());f.tabs.get(1).url='https://chatgpt.com/';assert.equal((await f.bridge.handle({op:'web.claim'},f.sender())).id,'fragment-job');assert.equal((await f.bridge.query('fragment-job')).state,'queued');
 await assert.rejects(()=>f.bridge.handle({op:'web.claim'},{...f.sender(),documentId:'another-document'}),/来源/);
 await assert.rejects(()=>f.bridge.handle({op:'web.claim'},{...f.sender(),url:'https://chatgpt.com/c/unrelated'}),/来源/);
 await assert.rejects(()=>f.bridge.handle({op:'web.claim'},{...f.sender(),url:'https://chatgpt.com/#yingzuo=other'}),/来源/);
 }finally{await f.close();}});
test('website tasks only use a new owned tab and durable commit prevents a second send after restart',async()=>{const f=await fixture();try{
 await f.bridge.submit('job-a','generate','blue ball',[],'1:1');const first=await f.bridge.handle({op:'web.claim'},f.sender());assert.match(first.prompt,/blue ball/);assert.equal(first.phase,'prepared');
 await assert.rejects(()=>f.bridge.handle({op:'web.claim'},{...f.sender(),frameId:2}),/来源/);await assert.rejects(()=>f.bridge.handle({op:'web.claim'},{...f.sender(),url:'https://evil.test'}),/来源/);
 const a=await f.bridge.handle({op:'web.commit',id:'job-a'},f.sender());assert.equal(a.send,true);assert.equal((await f.bridge.handle({op:'web.commit',id:'job-a'},f.sender())).send,false);
 const recovered=new ChatGPTBridge(f.db,f.browser);assert.equal((await recovered.handle({op:'web.claim'},f.sender())).phase,'submitting');assert.equal((await recovered.handle({op:'web.commit',id:'job-a'},f.sender())).send,false);await f.bridge.submit('job-a','generate','different',[],'1:1');assert.equal(f.tabs.size,1);
 }finally{await f.close();}});
test('website completion requires real validated image bytes, rejects another task image and never considers text success',async()=>{const f=await fixture();try{
 await f.bridge.submit('job-a','generate','blue ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit',id:'job-a'},f.sender());await f.bridge.handle({op:'web.sent',id:'job-a'},f.sender());
 await assert.rejects(()=>f.bridge.handle({op:'web.complete',id:'job-a',outputs:[],text:'done'},f.sender()),/图片/);
 await assert.rejects(()=>f.bridge.handle({op:'web.image',id:'job-a',key:'foreign',offset:0},f.sender()),/图片/);
 await assert.rejects(()=>f.bridge.handle({op:'web.output',id:'job-a',slot:0,offset:0,total:4,data:Buffer.from('oops').toString('base64')},f.sender()),/图片/);
 const output=await f.bridge.handle({op:'web.output',id:'job-a',slot:1,offset:0,total:Buffer.from(png,'base64').length,data:png},f.sender());assert.ok(output.key);
 await f.bridge.handle({op:'web.complete',id:'job-a',outputs:[output.key]},f.sender());const done=await f.bridge.query('job-a');assert.equal(done.state,'done');assert.equal((await f.bridge.download(done.outputs![0])).size,Buffer.from(png,'base64').length);
 }finally{await f.close();}});
test('closing a submitted tab leaves an uncertain task and the same job cannot open or submit again',async()=>{const f=await fixture();try{await f.bridge.submit('job-a','generate','ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit',id:'job-a'},f.sender());f.tabs.delete(1);assert.equal((await f.bridge.query('job-a')).state,'interrupted');await f.bridge.submit('job-a','generate','ball',[],'1:1');assert.equal(f.tabs.size,0);}finally{await f.close();}});

test('preparation reports its actual step and expires without sending if the worker stops',async()=>{const f=await fixture();try{
 await f.bridge.submit('stalled-job','generate','ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.stage',step:'attachments'},f.sender());assert.match((await f.bridge.query('stalled-job')).stage,/上传.*参考图片/);
 await assert.rejects(()=>f.bridge.handle({op:'web.stage',step:'arbitrary'},f.sender()),/阶段/);
 const record=(await f.db.get('meta','web-task-stalled-job'))!;(record.value as any).progressAt=Date.now()-180001;await f.db.put('meta',record);
 const result=await f.bridge.query('stalled-job');assert.equal(result.state,'failed');assert.match(result.error!,/上传.*本轮未发送/);assert.equal((await f.bridge.handle({op:'web.commit'},f.sender())).send,false);
 assert.equal(f.created.length,1);assert.ok(f.updates.some(update=>update.autoDiscardable===false));assert.ok(f.updates.some(update=>update.autoDiscardable===true));
 }finally{await f.close();}});

test('an unclaimed loading page times out clearly instead of waiting forever or reporting navigation',async()=>{const f=await fixture(true);try{
 await f.bridge.submit('not-claimed','generate','ball',[],'1:1');const record=(await f.db.get('meta','web-task-not-claimed'))!;(record.value as any).activatedAt=Date.now()-90001;await f.db.put('meta',record);
 const result=await f.bridge.query('not-claimed');assert.equal(result.state,'failed');assert.match(result.error!,/加载或脚本接单未完成/);assert.doesNotMatch(result.error!,/网页已切换/);
 }finally{await f.close();}});

test('explicit open rebinds an owned submitted conversation for readback only and imported URLs stay unassigned',async()=>{const f=await fixture();try{
 await f.bridge.submit('inspect-job','generate','ball',[],'1:1');assert.ok(f.updates.every(update=>update.active!==true));await f.bridge.open('inspect-job');assert.equal(f.created.length,1);assert.equal(f.updates.at(-1).active,true);
 await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());f.tabs.get(1).url='https://chatgpt.com/c/inspect-conversation';await f.bridge.handle({op:'web.sent'},f.sender());f.tabs.delete(1);
 await f.bridge.open('inspect-job');assert.equal(f.created.length,2);assert.equal(f.created[1].url,'https://chatgpt.com/c/inspect-conversation');assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).phase,'submitted');assert.equal((await f.bridge.handle({op:'web.commit',id:'inspect-job'},f.sender(2))).send,false);const stored=(await f.db.get('meta','web-task-inspect-job'))!.value as any;assert.equal(stored.phase,'submitted');
 await f.bridge.open('imported-job','https://chatgpt.com/c/imported-conversation');assert.equal(f.created.length,3);assert.equal(await f.bridge.handle({op:'web.claim'},f.sender(3)),null);await assert.rejects(()=>f.bridge.open('imported-job','https://example.com/'),/原任务网页/);
 }finally{await f.close();}});

test('a commit racing with cancellation is serialized and cannot become a silently cancelled submitted request',async()=>{const f=await fixture();try{
 await f.bridge.submit('cancel-race','generate','ball',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());
 const commit=f.bridge.handle({op:'web.commit',id:'cancel-race'},f.sender());
 const cancel=f.bridge.cancel('cancel-race');
 assert.equal((await commit).send,true);
 await assert.rejects(()=>cancel,/停止|核对/);
 assert.equal((await f.bridge.query('cancel-race')).state,'running');
 }finally{await f.close();}});

test('recovering an interrupted conversation cannot steal another parallel assignment',async()=>{const f=await fixture();try{
 await f.bridge.submit('recover-first','reverse','sample',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());
 f.tabs.get(1).url='https://chatgpt.com/c/recover-conversation';await f.bridge.handle({op:'web.sent'},f.sender());f.tabs.delete(1);await f.bridge.forgetTab(1);
 assert.equal((await f.bridge.query('recover-first')).state,'interrupted');await f.bridge.submit('recover-next','generate','result',[],'1:1');
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).id,'recover-next');
 await f.bridge.open('recover-first');const assignment=await f.bridge.handle({op:'web.claim'},f.sender(3));assert.equal(assignment.id,'recover-first');assert.equal(assignment.phase,'submitted');
 await f.bridge.handle({op:'web.sent'},f.sender(3));await f.bridge.handle({op:'web.complete',text:'restored recipe'},f.sender(3));
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).id,'recover-next');
 await f.bridge.submit('after-recovery','generate','result',[],'1:1');assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(3))).previousTaskId,'recover-first');assert.equal(f.created.length,3);
 }finally{await f.close();}});

test('concurrent room allocation has no fixed cap and cancellation affects only its own room',async()=>{const f=await fixture();try{
 await Promise.all(Array.from({length:8},(_,i)=>f.bridge.submit('parallel-'+i,'generate','ball '+i,[],'1:1')));
 assert.equal(f.created.length,8);
 for(let i=0;i<8;i++){assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(i+1))).id,'parallel-'+i);await f.bridge.handle({op:'web.commit'},f.sender(i+1));}
 const stopped:number[]=[];f.browser.tabs.sendMessage=async(id:number,message:any)=>{if(message.event==='web-cancel')stopped.push(id);return {stopped:true,sent:true};};
 await f.bridge.cancel('parallel-3');assert.deepEqual(stopped,[4]);
 for(let i=0;i<8;i++)assert.equal((await f.bridge.query('parallel-'+i)).state,i===3?'cancelled':'running');
 }finally{await f.close();}});

const project='https://chatgpt.com/g/g-p-cb691f9363d5723809da02f68cf78781/project';
const projectChat='https://chatgpt.com/g/g-p-cb691f9363d5723809da02f68cf78781-ying-zuo/c/dd82566f-5722-cd7f-4e76-10826fe73de0';

test('polling a waiting successor expires an abandoned unsent predecessor after a background restart',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('abandoned-prepared','reverse','sample',[],'1:1');
 await bridge.handle({op:'web.claim'},f.sender());
 const old=(await f.db.get('meta','web-task-abandoned-prepared'))!.value as any;
 old.progressAt=Date.now()-181000;await f.db.put('meta',{id:'web-task-abandoned-prepared',value:old});
 // No caller polls the original after restart; only the newly queued job is running.
 const restarted=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await restarted.submit('new-waiter','generate','next',[],'1:1');
 await restarted.query('new-waiter');
 assert.equal(((await f.db.get('meta','web-task-abandoned-prepared'))!.value as any).job.state,'failed','the waiting poll must expire the abandoned predecessor itself');
 assert.equal((await restarted.handle({op:'web.claim'},f.sender())).id,'new-waiter','successor must not stay behind an expired prepared task');
 assert.equal(f.created.length,1);assert.equal((await restarted.handle({op:'web.commit',id:'new-waiter'},f.sender())).send,true);
}finally{await f.close();}});

test('a waiting successor checks a lost submitted predecessor but cannot release or resend it',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('lost-submitted','reverse','sample',[],'1:1');await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 f.tabs.delete(1);await bridge.forgetTab(1);
 const restarted=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await restarted.submit('blocked-next','generate','next',[],'1:1');
 const waiting=await restarted.query('blocked-next');
 assert.match(waiting.stage,/核对/,'ordinary polling must inspect the actual blocker, not display stale running forever');
 assert.equal((waiting as any).waitingForTaskId,'lost-submitted');
 assert.equal(waiting.state,'queued');assert.equal(f.created.length,1,'ordinary polling cannot create a new tab or a replacement submission');
 assert.equal((await restarted.query('lost-submitted')).state,'interrupted');
 const pool=(await f.db.get('meta','web-sessions'))!.value as any;assert.equal(pool.sessions[0].activeId,'lost-submitted');
}finally{await f.close();}});

test('unsent timeout and cancellation notify queue recovery with their terminal states',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat),settled:string[]=[];
 (bridge as any).onSettled=(id:string)=>settled.push(id);
 await bridge.submit('timeout-owner','reverse','sample',[],'1:1');
 const old=(await f.db.get('meta','web-task-timeout-owner'))!.value as any;old.activatedAt=Date.now()-91000;await f.db.put('meta',{id:'web-task-timeout-owner',value:old});
 await bridge.submit('cancel-owner','generate','next',[],'1:1');await bridge.query('cancel-owner');
 await bridge.cancel('cancel-owner');
 assert.deepEqual(settled,['timeout-owner','cancel-owner'],'non-success terminal states must also repair interrupted workbench records');
}finally{await f.close();}});

test('queue diagnostics identify the occupying and waiting records without prompt image or conversation contents',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('diagnostic-owner','reverse','private prompt for diagnostic test',[],'1:1');await bridge.submit('diagnostic-waiter','generate','next private prompt',[],'1:1');
 const report=await (bridge as any).diagnostics();
 assert.equal(report.sessions[0].activeTaskId,'diagnostic-owner');assert.deepEqual(report.sessions[0].queuedTaskIds,['diagnostic-waiter']);
 assert.equal(report.tasks.find((t:any)=>t.id==='diagnostic-owner').phase,'prepared');
 const serialized=JSON.stringify(report);assert.doesNotMatch(serialized,/private prompt|chatgpt\.com|映作自动生成|images|data:/);
}finally{await f.close();}});

test('cancelling fixed-room queued work skips it and cancelling the active job releases the same conversation',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat),stopped:string[]=[];
 f.browser.tabs.sendMessage=async(_tab:number,message:any)=>{if(message.event==='web-cancel')stopped.push(message.id);return {stopped:true,sent:true};};
 await bridge.submit('active-fixed','generate','first',[],'1:1');await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 await bridge.submit('cancel-waiting','generate','second',[],'1:1');await bridge.submit('keep-waiting','generate','third',[],'1:1');
 assert.equal((await bridge.cancel('cancel-waiting')).state,'cancelled');assert.deepEqual(stopped,[],'cancelling queued work must not stop the active webpage');
 assert.equal((await bridge.query('active-fixed')).state,'running');assert.equal((await bridge.query('keep-waiting')).state,'queued');
 assert.equal((await bridge.cancel('active-fixed')).state,'cancelled');assert.deepEqual(stopped,['active-fixed']);
 await bridge.query('keep-waiting');const next=await bridge.handle({op:'web.claim'},f.sender());
 assert.equal(next.id,'keep-waiting');assert.equal(next.previousTaskId,'active-fixed');assert.equal(f.created.length,1);
 assert.equal((await bridge.query('cancel-waiting')).state,'cancelled');
}finally{await f.close();}});

test('explicit parallel-one target opens that conversation and queues work there without creating another conversation',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('fixed-first','reverse','sample',[],'1:1');
 assert.equal(f.created[0].url,projectChat);assert.equal(f.created[0].active,false);
 const first=await bridge.handle({op:'web.claim'},f.sender());assert.equal(first.initialConversationUrl,projectChat);assert.equal(first.previousTaskId,undefined);
 await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 await bridge.submit('fixed-second','generate','result',[],'1:1');
 assert.equal(f.created.length,1);assert.equal((await bridge.handle({op:'web.claim'},f.sender())).id,'fixed-first');
 assert.match((await bridge.query('fixed-second')).stage,/上一任务/);
 await bridge.handle({op:'web.complete',text:'recipe'},f.sender());
 // A new document in the same explicitly assigned conversation is legitimate for a NEW task.
 await bridge.query('fixed-second');const next=await bridge.handle({op:'web.claim'},{...f.sender(),documentId:'new-document'});
 assert.equal(next.id,'fixed-second');assert.equal(next.previousTaskId,'fixed-first');assert.equal(next.initialConversationUrl,undefined);assert.equal(f.created.length,1);
 await assert.rejects(()=>bridge.handle({op:'web.stage',step:'editor'},f.sender()),/来源/);
 await assert.rejects(()=>bridge.handle({op:'web.claim'},{...f.sender(),url:projectChat.replace('dd82566f-5722-cd7f-4e76-10826fe73de0','different-chat')}),/来源/);
}finally{await f.close();}});

test('selected conversation retains an uncertain task and never falls back to a new chat',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('uncertain-fixed','generate','sample',[],'1:1');await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());
 f.tabs.delete(1);assert.equal((await bridge.query('uncertain-fixed')).state,'interrupted');
 const restarted=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await restarted.submit('waiting-fixed','generate','next',[],'1:1');assert.match((await restarted.query('waiting-fixed')).stage,/核对/);assert.equal(f.created.length,1);
}finally{await f.close();}});

test('explicit reconciliation of a waiting job restores its submitted predecessor in the same background conversation',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('lost-predecessor','reverse','sample',[],'1:1');
 await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 await bridge.submit('waiting-successor','generate','next',[],'1:1');f.tabs.delete(1);await bridge.forgetTab(1);
 assert.equal((await bridge.query('lost-predecessor')).state,'interrupted');
 const recovered=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 const waiting=await recovered.query('waiting-successor',true);
 assert.equal(f.created.length,2,'reconciliation must read the closed predecessor, not just its cached status');
 assert.equal(f.created[1].url,projectChat);assert.equal(f.created[1].active,false);
 assert.equal(waiting.state,'queued');
 const assignment=await recovered.handle({op:'web.claim'},f.sender(2));assert.equal(assignment.id,'lost-predecessor');assert.equal(assignment.phase,'submitted');
 assert.equal((await recovered.handle({op:'web.commit',id:'lost-predecessor'},f.sender(2))).send,false,'readback must never resend');
 await recovered.handle({op:'web.sent',id:'lost-predecessor'},f.sender(2));await recovered.handle({op:'web.complete',id:'lost-predecessor',text:'recovered original result'},f.sender(2));
 await recovered.query('waiting-successor');assert.equal((await recovered.handle({op:'web.claim'},f.sender(2))).id,'waiting-successor');assert.equal(f.created.length,2);
}finally{await f.close();}});

for(const failure of ['missing receiver','empty acknowledgement','unresponsive receiver'])test(`explicit reconciliation recovers an open disconnected predecessor: ${failure}`,{timeout:10000},async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('disconnected-predecessor','reverse','sample',[],'1:1');
 await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 await bridge.submit('disconnected-successor','generate','next',[],'1:1');
 const oldTab=f.tabs.get(1),oldSender=f.sender();oldTab.userDraft='leave this draft untouched';
 f.browser.tabs.sendMessage=async(id:number)=>{
  if(id!==1)return {started:true};
  if(failure==='missing receiver')throw Error('Could not establish connection. Receiving end does not exist.');
  if(failure==='empty acknowledgement')return {};
  return new Promise(()=>{});
 };
 await bridge.query('disconnected-successor');assert.equal(f.created.length,1,'ordinary polling cannot create recovery tabs');
 const waiting=await bridge.query('disconnected-successor',true);
 assert.equal(f.created.length,2,'a matching URL alone does not prove the task script is connected');
 assert.deepEqual(f.created[1],{url:projectChat,active:false});assert.equal(waiting.state,'queued');
 assert.equal(f.tabs.get(1),oldTab);assert.equal(oldTab.url,projectChat);assert.equal(oldTab.userDraft,'leave this draft untouched');
 assert.equal(await bridge.ownsTab(1),false);assert.equal(await bridge.ownsTab(2,projectChat),true);
 const assignment=await bridge.handle({op:'web.claim'},f.sender(2));
 assert.equal(assignment.id,'disconnected-predecessor');assert.equal(assignment.phase,'submitted');
 assert.equal((await bridge.handle({op:'web.commit',id:assignment.id},f.sender(2))).send,false);
 await assert.rejects(()=>bridge.handle({op:'web.complete',id:assignment.id,text:'late old reply'},oldSender),/不属于/);
 await bridge.query('disconnected-successor',true);assert.equal(f.created.length,2,'a healthy replacement must be reused');
 await bridge.handle({op:'web.sent',id:assignment.id},f.sender(2));
 await bridge.handle({op:'web.complete',id:assignment.id,text:'original reply recovered'},f.sender(2));
 await bridge.query('disconnected-successor');assert.equal((await bridge.handle({op:'web.claim'},f.sender(2))).id,'disconnected-successor');
 assert.equal(f.created.length,2);assert.ok(f.updates.every(update=>!update.url&&update.active!==true));
}finally{await f.close();}});

test('reconciliation waits for a loading original tab and ordinary open preserves an unsent draft',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('loading-recovery','reverse','sample',[],'1:1');
 f.browser.tabs.sendMessage=async()=>{throw Error('No receiver');};
 await bridge.open('loading-recovery');assert.equal(f.created.length,1,'opening an unsent task must not reassign it');
 await bridge.handle({op:'web.claim'},f.sender());await bridge.handle({op:'web.commit'},f.sender());await bridge.handle({op:'web.sent'},f.sender());
 const tab=f.tabs.get(1);tab.status='loading';tab.pendingUrl=projectChat;
 await bridge.query('loading-recovery',true);assert.equal(f.created.length,1,'loading is not a stale content-script connection');
 tab.status='complete';delete tab.pendingUrl;f.browser.tabs.sendMessage=async()=>({started:true});
 await bridge.query('loading-recovery',true);assert.equal(f.created.length,1,'a responsive original tab is retained');
 assert.equal((await bridge.handle({op:'web.claim'},f.sender())).phase,'submitted');
}finally{await f.close();}});

test('explicit reconciliation never replaces a changed conversation or reopens an unsent task',async()=>{const f=await fixture();try{
 const bridge=new ChatGPTBridge(f.db,f.browser,async()=>project,async()=>projectChat);
 await bridge.submit('unsent-recovery','generate','sample',[],'1:1');f.tabs.delete(1);
 assert.equal((await bridge.query('unsent-recovery',true)).state,'failed');assert.equal(f.created.length,1);
 await bridge.submit('submitted-recovery','generate','sample',[],'1:1');await bridge.handle({op:'web.claim'},f.sender(2));await bridge.handle({op:'web.commit'},f.sender(2));await bridge.handle({op:'web.sent'},f.sender(2));
 f.tabs.get(2).url='https://chatgpt.com/c/unrelated-manual-chat';await bridge.query('submitted-recovery',true);
 assert.equal(f.created.length,3,'readback opens the recorded URL without changing the unrelated tab');
 assert.equal(f.tabs.get(2).url,'https://chatgpt.com/c/unrelated-manual-chat');assert.equal(f.created.at(-1).url,projectChat);assert.equal(f.created.at(-1).active,false);
 assert.equal((await bridge.handle({op:'web.claim'},f.sender(3))).phase,'submitted');
}finally{await f.close();}});

test('a project name alias does not block image bytes after the owned composer has been filled',async()=>{const f=await fixture(false,async()=>project);try{
 const key=await f.bridge.upload(new Blob([Buffer.from(png,'base64')],{type:'image/png'}));
 await f.bridge.submit('project-upload','generate','same task',[{key,role:'identity'}],'1:1');
 await f.bridge.handle({op:'web.claim'},f.sender());
 await f.bridge.handle({op:'web.stage',step:'prompt'},f.sender());
 f.tabs.get(1).url=project.replace('/project','-ying-zuo/project');
 assert.equal(await f.bridge.handle({op:'web.stage',step:'attachments',current:1},f.sender()),true);
 const part=await f.bridge.handle({op:'web.image',key,offset:0},f.sender());
 assert.ok(part.total>0);assert.equal(Buffer.from(part.data,'base64').length,part.next);
 assert.equal((await f.bridge.query('project-upload')).state,'queued');
 await assert.rejects(()=>f.bridge.handle({op:'web.image',key,offset:0},{...f.sender(),documentId:'different-document'}),/来源/);
 await assert.rejects(()=>f.bridge.handle({op:'web.image',key,offset:0},{...f.sender(),url:f.sender().url+'#yingzuo=another-task'}),/来源/);
 await assert.rejects(()=>f.bridge.handle({op:'web.image',key,offset:0},{...f.sender(),url:projectChat}),/来源/);
 await assert.rejects(()=>f.bridge.handle({op:'web.image',key,offset:0},{...f.sender(),url:project.replace('cb691f9363d5723809da02f68cf78781','8a83665f3798727f14f92ad0e6c99fda')}),/来源/);
 }finally{await f.close();}});

test('reuse matches the supplied parallel-one conversation by project and conversation IDs',async()=>{const f=await fixture(false,async()=>project);try{
 await f.bridge.submit('room-first','reverse','sample',[],'1:1');
 await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());
 f.tabs.get(1).url=projectChat;await f.bridge.handle({op:'web.sent'},f.sender());await f.bridge.handle({op:'web.complete',text:'recipe'},f.sender());
 f.tabs.get(1).url=projectChat.replace('-ying-zuo/c/','/c/');
 const next=await f.bridge.submit('room-reuse','generate','result',[],'1:1');
 assert.equal(next.state,'queued',next.error??'');assert.equal(f.created.length,1);
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender())).id,'room-reuse');
 await assert.rejects(()=>f.bridge.handle({op:'web.stage',step:'attachments'},{...f.sender(),url:f.sender().url.replace('dd82566f-5722-cd7f-4e76-10826fe73de0','different-conversation')}),/来源/);
 }finally{await f.close();}});
test('project rooms start at the supplied project entry and reuse only their matching project chat',async()=>{const f=await fixture(false,async()=>project);try{
 await Promise.all([f.bridge.submit('project-a','reverse','sample',[],'1:1'),f.bridge.submit('project-b','generate','second',[],'1:1')]);
 assert.ok(f.created.every(tab=>tab.url.startsWith(project+'#yingzuo=')));assert.equal(f.created.length,2);
 await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());
 f.tabs.get(1).url=projectChat;assert.equal((await f.bridge.query('project-a')).state,'running');await f.bridge.handle({op:'web.sent'},f.sender());await f.bridge.handle({op:'web.complete',text:'recipe'},f.sender());
 f.tabs.delete(1);await f.bridge.forgetTab(1);await f.bridge.submit('project-c','generate','third',[],'1:1');assert.equal(f.created.at(-1).url,projectChat);assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(3))).previousTaskId,'project-a');
 f.tabs.get(2).url='https://chatgpt.com/';await assert.rejects(()=>f.bridge.handle({op:'web.claim'},f.sender(2)),/来源/);assert.equal((await f.bridge.query('project-b')).state,'failed','must not silently fall back to a general chat');
 }finally{await f.close();}});

test('project preference changes apply to new work without redirecting a submitted task',async()=>{let target='';const f=await fixture(false,async()=>target);try{
 await f.bridge.submit('old-room','reverse','sample',[],'1:1');await reverseDone(f,'old-room');
 target=project;await f.bridge.submit('new-project','reverse','sample',[],'1:1');assert.equal(f.created.length,2);assert.ok(f.created[1].url.startsWith(project));
 await f.bridge.handle({op:'web.claim'},f.sender(2));await f.bridge.handle({op:'web.commit'},f.sender(2));
 f.tabs.get(2).url='https://chatgpt.com/g/g-p-8a83665f3798727f14f92ad0e6c99fda-other/c/wrong';
 await assert.rejects(()=>f.bridge.handle({op:'web.sent'},f.sender(2)),/来源/);assert.equal((await f.bridge.query('new-project')).state,'interrupted');
 assert.equal((await f.bridge.query('old-room')).serviceUrl,'https://chatgpt.com/c/studio-conversation');
 }finally{await f.close();}});

test('legacy single-session state migrates without discarding or resubmitting active work',async()=>{const f=await fixture();try{
 await f.bridge.submit('legacy-first','reverse','sample',[],'1:1');await f.bridge.handle({op:'web.claim'},f.sender());await f.bridge.handle({op:'web.commit'},f.sender());
 const pool=(await f.db.get('meta','web-sessions'))!.value as any;
 await f.db.put('meta',{id:'web-session',value:pool.sessions[0]});await f.db.remove('meta','web-sessions');
 const recovered=new ChatGPTBridge(f.db,f.browser);await recovered.submit('new-parallel','generate','result',[],'1:1');
 assert.equal((await recovered.handle({op:'web.claim'},f.sender())).phase,'submitting');assert.equal((await recovered.handle({op:'web.commit'},f.sender())).send,false);assert.equal((await recovered.handle({op:'web.claim'},f.sender(2))).id,'new-parallel');
 assert.ok(await f.db.get('meta','web-session'),'legacy record retained for rollback');
 }finally{await f.close();}});

test('out-of-order parallel results stay bound to their own task and cannot be claimed by another room',async()=>{const f=await fixture();try{
 const sharp=(await import('sharp')).default;
 const other=(await sharp({create:{width:2,height:2,channels:3,background:'blue'}}).png().toBuffer()).toString('base64');
 await Promise.all([f.bridge.submit('image-a','generate','red',[],'1:1'),f.bridge.submit('image-b','generate','blue',[],'1:1')]);
 for(let i=1;i<=2;i++){await f.bridge.handle({op:'web.claim'},f.sender(i));await f.bridge.handle({op:'web.commit'},f.sender(i));f.tabs.get(i).url='https://chatgpt.com/c/image-'+i;await f.bridge.handle({op:'web.sent'},f.sender(i));}
 const blue=await f.bridge.handle({op:'web.output',slot:0,offset:0,total:Buffer.from(other,'base64').length,data:other},f.sender(2));
 await assert.rejects(()=>f.bridge.handle({op:'web.complete',outputs:[blue.key]},f.sender(1)),/本次|这次/);
 await f.bridge.handle({op:'web.complete',outputs:[blue.key]},f.sender(2));
 const red=await f.bridge.handle({op:'web.output',slot:0,offset:0,total:Buffer.from(png,'base64').length,data:png},f.sender(1));await f.bridge.handle({op:'web.complete',outputs:[red.key]},f.sender(1));
 assert.notEqual(red.key,blue.key);
 for(const [id,data] of [['image-a',png],['image-b',other]]){const job=await f.bridge.query(id);assert.equal(job.state,'done');assert.equal(Buffer.from(await (await f.bridge.download(job.outputs![0])).arrayBuffer()).toString('base64'),data);}
 await Promise.all([f.bridge.submit('reused-a','generate','red',[],'1:1'),f.bridge.submit('reused-b','generate','blue',[],'1:1')]);assert.equal(f.created.length,2);
 assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(1))).previousTaskId,'image-a');assert.equal((await f.bridge.handle({op:'web.claim'},f.sender(2))).previousTaskId,'image-b');
 }finally{await f.close();}});
