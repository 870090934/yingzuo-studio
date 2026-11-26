import type {NativeImage,NativeJob} from '../shared/types';
import {chatUrl,conversationUrl,normalizeProjectUrl,normalizeConversationUrl,projectId,sameChatPage,webPrompt,webMarker,type WebTask,type WebSession,type WebPool} from '../shared/web-task';
import {Store} from './store';
import {normalizeImage} from './image-format';
import {base64ToBytes,bytesToBase64,sha256} from './images';
const LIMIT=20*1024*1024,CHUNK=192*1024;
const POOL='web-sessions';
const terminal=(t:WebTask)=>['done','failed','cancelled'].includes(t.job.state);
/** DOM transport in a task-owned Chrome tab. No account tokens or private API endpoints. */
export class ChatGPTBridge {
 private locks=new Map<string,Promise<unknown>>();
 onChange:(id:string)=>void=()=>{};
 onSettled:(id:string)=>void=()=>{};
 constructor(private db:Store,private browser:typeof chrome=chrome,private projectTarget:()=>Promise<string|undefined>=async()=>undefined,private conversationTarget:()=>Promise<string|undefined>=async()=>undefined){}
 private async locked<T>(id:string,fn:()=>Promise<T>):Promise<T>{const work=(this.locks.get(id)??Promise.resolve()).catch(()=>{}).then(fn);this.locks.set(id,work);try{return await work;}finally{if(this.locks.get(id)===work)this.locks.delete(id);}}
 private async task(id:string){return (await this.db.get('meta','web-task-'+id))?.value as WebTask|undefined;}
 private async pool():Promise<WebPool>{
  const saved=(await this.db.get('meta',POOL))?.value as WebPool|undefined;if(saved?.version===1)return saved;
  // Preserve the old record for rollback; active tasks retain their original room and submission phase.
  const legacy=(await this.db.get('meta','web-session'))?.value as WebSession|undefined;
  return {version:1,sessions:legacy?[legacy]:[]};
 }
 private async session(id:string){return (await this.pool()).sessions.find(session=>session.id===id);}
 private async saveSession(session:WebSession,ops:Parameters<Store['write']>[0]=[]){
  const pool=await this.pool(),index=pool.sessions.findIndex(item=>item.id===session.id);
  if(index<0)pool.sessions.push(session);else pool.sessions[index]=session;
  await this.db.write([...ops,{table:'meta',value:{id:POOL,value:pool}}]);
 }
 private sameDraft(a:WebTask,b:WebTask){return a.prompt.replace(webMarker(a.job.id),'')===b.prompt.replace(webMarker(b.job.id),'')&&JSON.stringify(a.images)===JSON.stringify(b.images);}
 private async save(t:WebTask){
  if(terminal(t))t.job.waitingForTaskId=undefined;
  const session=t.sessionId?await this.session(t.sessionId):undefined,ops:Parameters<Store['write']>[0]=[{table:'meta',value:{id:'web-task-'+t.job.id,value:t}}];
  if(session?.id===t.sessionId&&session?.activeId===t.job.id){
   if(t.job.serviceUrl)session.url=t.job.serviceUrl;
   if(t.documentId)session.documentId=t.documentId;
   if(terminal(t)){
    session.activeId=undefined;
    if(t.sentAt){session.lastTurnId=t.job.id;session.draftId=undefined;}
    else if(t.claimedAt)session.draftId=t.job.id;
   }
   await this.saveSession(session,ops);
  }else{
   await this.db.write(ops);
  }
  this.onChange(t.job.id);if(terminal(t))this.onSettled(t.job.id);
  if(t.tabId&&terminal(t))await this.browser.tabs.update(t.tabId,{autoDiscardable:true}).catch(()=>{});
 }
 /** Storage allocation is serialized; generation in distinct rooms is concurrent. */
 private async advance(sessionId:string){
  const session=await this.session(sessionId);if(!session||session.activeId)return;
  let t:WebTask|undefined;
  while(session.queue.length){const candidate=await this.task(session.queue.shift()!);if(candidate&&!terminal(candidate)){t=candidate;break;}}
  if(!t){await this.saveSession(session);return;}
  session.activeId=t.job.id;t.activatedAt=Date.now();t.previousTaskId=session.lastTurnId;t.job.serviceUrl=session.url;t.job.waitingForTaskId=undefined;
  t.initialConversationUrl=session.explicit&&!session.lastTurnId?session.url:undefined;
  const draft=session.draftId?await this.task(session.draftId):undefined;
  if(draft&&this.sameDraft(draft,t))t.recoveryPrompt=draft.prompt;
  await this.saveSession(session,[{table:'meta',value:{id:'web-task-'+t.job.id,value:t}}]);
  try{
   let tab:chrome.tabs.Tab|undefined;
   if(session.tabId)try{tab=await this.browser.tabs.get(session.tabId);}catch{/* Only an idle session can reopen the saved conversation. */}
   if(tab){
    const url=tab.pendingUrl||tab.url||'';
    // Keep same-document binding while the first blank chat has removed its initial hash.
    t.documentId=session.url?undefined:session.documentId;
    if(!this.matches(t,url)&&url&&url!=='about:blank')throw new Error('专用对话已切换，请返回映作任务网页后重试');
    // A NEW task may bind the current document of its exact conversation after a reload.
    // Existing/submitting tasks retain their document binding and are never reset here.
    if(session.url)session.documentId=undefined;
   }else{tab=await this.browser.tabs.create({url:session.url??(session.projectUrl||'https://chatgpt.com/')+'#yingzuo='+encodeURIComponent(session.id),active:false});session.documentId=undefined;}
   if(!tab.id)throw new Error('未能打开 ChatGPT 网页');
   t.tabId=tab.id;session.tabId=tab.id;t.documentId=session.documentId;
   await this.saveSession(session,[{table:'meta',value:{id:'web-tab-'+tab.id,value:t.job.id}},{table:'meta',value:{id:'web-task-'+t.job.id,value:t}}]);
   this.onChange(t.job.id);await this.browser.tabs.update(tab.id,{autoDiscardable:false}).catch(()=>{});
   void this.browser.tabs.sendMessage(tab.id,{portraitStudio:1,event:'web-wake'}).catch(()=>{});
  }catch(error){t.job.state='failed';t.phase='finished';t.job.error='未提交：'+(error as Error).message;t.job.stage='专用对话尚未就绪';await this.save(t);}
 }
 private async blob(key:string){return (await this.db.get('meta','web-blob-'+key))?.value as Blob|undefined;}
 /** Read-only, content-free evidence for the maintenance panel. */
 async diagnostics(){return this.locked(POOL,async()=>{
  const pool=await this.pool(),workbench=(await this.db.all('jobs')).filter(j=>!['done','failed','cancelled'].includes(j.status));
  const ids=new Set(pool.sessions.flatMap(room=>[room.activeId,...room.queue]).filter((id):id is string=>!!id));
  for(const j of workbench)if(j.snapshot.provider==='chatgpt')for(const id of [j.nativeId,j.nativeReverseId])if(id)ids.add(id);
  const tasks=await Promise.all([...ids].map(async id=>{const t=await this.task(id);return {id,missing:!t,state:t?.job.state,phase:t?.phase,activatedAt:t?.activatedAt,claimedAt:t?.claimedAt,progressAt:t?.progressAt,tabId:t?.tabId,waitingForTaskId:t?.job.waitingForTaskId};}));
  return {checkedAt:Date.now(),sessions:pool.sessions.map(room=>({id:room.id,activeTaskId:room.activeId,queuedTaskIds:room.queue,tabId:room.tabId,hasConversation:!!room.url})),tasks,workbench:workbench.map(j=>({id:j.id,status:j.status,hidden:!!j.hidden,provider:j.snapshot.provider??'codex',nativeId:j.nativeId,nativeReverseId:j.nativeReverseId,waitingForTaskId:j.waitingForTaskId,waitingForService:!!j.waitingForService}))};
 });}
 async ownsTab(id:number,url?:string){const key=(await this.db.get('meta','web-tab-'+id))?.value;if(typeof key!=='string')return false;const t=await this.task(key);return !!t&&(!url||this.matches(t,url));}
 async forgetTab(id:number){return this.locked(POOL,async()=>{const pool=await this.pool();for(const session of pool.sessions)if(session.tabId===id){session.tabId=undefined;session.documentId=undefined;}await this.db.write([{table:'meta',id:'web-tab-'+id},{table:'meta',value:{id:POOL,value:pool}}]);});}
 readonly prepareUpload=normalizeImage;
 async upload(blob:Blob){blob=await normalizeImage(blob);const key=await sha256(new Uint8Array(await blob.arrayBuffer()));await this.db.put('meta',{id:'web-blob-'+key,value:blob});return key;}
 async download(output:{key:string;mime:string;size:number}){const blob=await this.blob(output.key);if(!blob||blob.size!==output.size||await sha256(new Uint8Array(await blob.arrayBuffer()))!==output.key)throw new Error('ChatGPT 返回图片校验失败');return blob;}
 async submit(id:string,kind:'reverse'|'generate',prompt:string,images:NativeImage[],ratio:string,_options?:import('../shared/evolink').EvolinkOptions,reverseMode?:'professional'):Promise<NativeJob>{return this.locked(POOL,async()=>{
  const existing=await this.task(id);if(existing)return existing.job;
  if(!/^[a-zA-Z0-9-]{1,100}$/.test(id)||!['reverse','generate'].includes(kind)||images.length>99)throw new Error('网页任务参数无效');
  for(const image of images)if(!await this.blob(image.key))throw new Error('网页任务图片未就绪');
  const target=normalizeProjectUrl(await this.projectTarget()),fixed=normalizeConversationUrl(await this.conversationTarget(),target),pool=await this.pool();
  const t:WebTask={job:{id,kind,state:'queued',stage:'等待映作专用对话',createdAt:Date.now()},phase:'prepared',prompt:webPrompt({id,kind,prompt,ratio,reverseMode}),images,ratio,createdAt:Date.now(),projectUrl:target||undefined};
  let session:WebSession|undefined;
  if(fixed){
   const matching=pool.sessions.filter(room=>room.url&&sameChatPage(room.url,fixed));
   if(matching.length>1)throw new Error('所选对话存在重复任务绑定，请先核对原任务');
   session=matching[0]??{id,name:'映作固定对话',url:fixed,queue:[],projectUrl:target||undefined};
   session.explicit=true;
  }else{
   const idle=pool.sessions.filter(room=>!room.explicit&&!room.activeId&&!room.queue.length&&(target?projectId(room.projectUrl??'')===projectId(target):!room.projectUrl));
   for(const room of idle){const draft=room.draftId?await this.task(room.draftId):undefined;if(draft&&this.sameDraft(draft,t)){session=room;break;}}
   session??=idle.find(room=>!room.draftId);
   session??={id,name:`映作自动生成 ${pool.sessions.length+1}`,queue:[],projectUrl:target||undefined};
  }
  t.sessionId=session.id;session.queue.push(id);await this.saveSession(session,[{table:'meta',value:{id:'web-task-'+id,value:t}}]);
  await this.advance(session.id);return (await this.task(id))!.job;
 });}
 async open(id:string,savedUrl?:string){return this.locked(POOL,()=>this.openInner(id,savedUrl,true));}
 private async wakeForReadback(tabId:number){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   // The content listener acknowledges immediately, before its queued claim RPC.
   // A matching URL can outlive that listener after the extension is reloaded.
   const reply=await Promise.race([
    this.browser.tabs.sendMessage(tabId,{portraitStudio:1,event:'web-wake'}),
    new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),2000);})
   ]);
   return reply?.started===true;
  }catch{return false;}finally{if(timer!==undefined)clearTimeout(timer);}
 }
 private async openInner(id:string,savedUrl?:string,active=false){
  const t=await this.task(id);
  const session=t?.sessionId?await this.session(t.sessionId):undefined;
  const resume=t&&!terminal(t)&&['submitting','submitted'].includes(t.phase)&&(!t.sessionId||session?.activeId===t.job.id);
  if(t?.tabId)try{
   const tab=await this.browser.tabs.get(t.tabId);
   if(this.matches(t,tab.pendingUrl||tab.url||'')){
    if(active)await this.browser.tabs.update(t.tabId,{active:true});
    if(!resume||tab.pendingUrl||tab.status==='loading'){
     void this.browser.tabs.sendMessage(t.tabId,{portraitStudio:1,event:'web-wake'}).catch(()=>{});return true;
    }
    if(await this.wakeForReadback(t.tabId))return true;
    // Keep the disconnected tab (and any user draft). Rebind only the original
    // submitted turn in a fresh document of the same saved conversation below.
   }
  }catch{/* Reopen only the recorded conversation, never a new submission. */}
  const url=conversationUrl(t?.job.serviceUrl??savedUrl??'',t?.projectUrl);
  if(url){
   const tab=await this.browser.tabs.create({url,active});
   if(resume&&tab.id){
    const oldTab=t.tabId;t.tabId=tab.id;t.documentId=undefined;
    const ops:Parameters<Store['write']>[0]=[{table:'meta',value:{id:'web-task-'+id,value:t}},{table:'meta',value:{id:'web-tab-'+tab.id,value:id}}];
    if(session){session.tabId=tab.id;session.documentId=undefined;await this.saveSession(session,ops);}else await this.db.write(ops);
    if(oldTab)await this.db.remove('meta','web-tab-'+oldTab);
    await this.browser.tabs.update(tab.id,{autoDiscardable:false}).catch(()=>{});
    void this.browser.tabs.sendMessage(tab.id,{portraitStudio:1,event:'web-wake'}).catch(()=>{});
   }
   return true;
  }
  throw new Error('原任务网页已关闭或切换；尚未取得对话地址，请返回队列查看任务状态');
  }
 private matches(t:WebTask,url:string){if(!chatUrl(url))return false;const u=new URL(url);return t.job.serviceUrl?sameChatPage(url,t.job.serviceUrl):sameChatPage(url,t.projectUrl||'https://chatgpt.com/')&&(u.hash==='#yingzuo='+encodeURIComponent(t.sessionId??t.job.id)||!u.hash&&!!t.documentId);}
 private async stage(t:WebTask,value:string,waitingForTaskId?:string){if(t.job.stage!==value||t.job.waitingForTaskId!==waitingForTaskId){t.job.stage=value;t.job.waitingForTaskId=waitingForTaskId;await this.save(t);}}
 async query(id:string,recover=false):Promise<NativeJob>{return this.locked(POOL,()=>this.queryInner(id,recover));}
 private async queryInner(id:string,recover=false):Promise<NativeJob>{
  let t=await this.task(id);if(!t)throw new Error('网页原任务记录缺失，结果待核对，请检查原 ChatGPT 对话');if(terminal(t))return t.job;
   if(recover){
    const session=t.sessionId?await this.session(t.sessionId):undefined;
    const target=!t.activatedAt&&session?.activeId?await this.task(session.activeId):t;
    // Explicit reconciliation may restore only an already submitted original turn.
    // Keep its phase and task marker: the content script reads back, never resends.
    if(target&&!terminal(target)&&['submitting','submitted'].includes(target.phase)&&conversationUrl(target.job.serviceUrl??'',target.projectUrl)){await this.openInner(target.job.id);t=(await this.task(id))!;}
   }
  if(t.sessionId&&!t.activatedAt){
   const session=await this.session(t.sessionId),active=session?.activeId?await this.task(session.activeId):undefined;
   // After a worker restart the original JobManager loop may no longer exist.
   // Inspect the actual owner so its unsent timeout / lost tab can settle; checking
   // only this waiting record leaves the room occupied forever. Stay inside the
   // existing pool lock, and never create a tab during ordinary polling.
   if(active&&active.job.id!==id&&active.activatedAt)await this.queryInner(active.job.id);
   await this.advance(t.sessionId);t=(await this.task(id))!;if(terminal(t))return t.job;
   if(!t.activatedAt){const room=await this.session(t.sessionId!),owner=room?.activeId?await this.task(room.activeId):undefined;await this.stage(t,owner?.job.state==='interrupted'?'此专用对话的上一任务需先核对':'等待此专用对话的上一任务完成',room?.activeId);return t.job;}
  }
  try{
   // tabs.create resolves before navigation commits: url may be empty/about:blank while pendingUrl is valid.
   const tab=await this.browser.tabs.get(t.tabId!),url=tab?.pendingUrl||tab?.url||'';
   if(t.phase==='prepared'&&Date.now()-(t.progressAt??t.activatedAt??t.createdAt)>(t.claimedAt?180000:90000))throw new Error(t.claimedAt?'ChatGPT 网页准备未完成：'+t.job.stage+'；本轮未发送，请查看任务网页':'ChatGPT 网页加载或脚本接单未完成；本轮未发送，请查看任务网页后重试');
   if(!this.matches(t,url)){
    if(!url||url==='about:blank'){
     if(t.phase!=='prepared'||t.documentId)throw new Error('原任务网页已离开，结果待核对');
     await this.stage(t,'ChatGPT 网页加载中');return t.job;
    }
    // A URL change can reach tabs.get before web.sent. Only the bound document may confirm its conversation.
    if(t.documentId&&!t.job.serviceUrl&&['submitting','submitted'].includes(t.phase)&&conversationUrl(url,t.projectUrl)){
     if(t.navigationAt===undefined){t.navigationAt=Date.now();await this.save(t);}
     if(Date.now()-t.navigationAt<15000)return t.job;
    }
    throw new Error('原任务网页已切换，请打开任务对话核对');
   }
   if(tab.pendingUrl||tab.status==='loading'){if(t.phase==='prepared'&&!t.claimedAt)await this.stage(t,'ChatGPT 网页加载中');return t.job;}
   if(!t.claimedAt)await this.stage(t,'网页已打开，等待映作接单');
   void this.browser.tabs.sendMessage(t.tabId!,{portraitStudio:1,event:'web-wake'}).catch(()=>{});
  }catch(error){t.job.state=t.phase==='prepared'?'failed':'interrupted';t.job.stage=t.phase==='prepared'?'网页未提交':'网页结果待核对';t.job.error=(error as Error).message;if(t.phase==='prepared')t.phase='finished';await this.save(t);}
  return t.job;
 }
 async cancel(id:string):Promise<NativeJob>{return this.locked(POOL,async()=>{
  const t=await this.task(id);if(!t)throw new Error('原网页任务缺失，取消结果待核对');if(terminal(t))return t.job;
  if(t.phase!=='prepared'){
   const tab=await this.browser.tabs.get(t.tabId!).catch(()=>undefined);if(!tab?.url||!this.matches(t,tab.pendingUrl||tab.url))throw new Error('原网页不可用，取消结果待核对');
   const result=await this.browser.tabs.sendMessage(t.tabId!,{portraitStudio:1,event:'web-cancel',id});if(!result?.stopped)throw new Error('网页未确认停止，取消结果待核对');
   if(result.sent)t.sentAt??=Date.now();
  }else if(t.tabId&&t.claimedAt){await this.browser.tabs.sendMessage(t.tabId,{portraitStudio:1,event:'web-cancel',id}).catch(()=>{});}
  t.job.state='cancelled';t.job.stage='已停止网页任务';t.phase='finished';await this.save(t);return t.job;
 });}
 async handle(m:any,sender:chrome.runtime.MessageSender):Promise<any>{
  if(sender.id!==this.browser.runtime.id||sender.frameId!==0||!sender.tab?.id||!sender.url||!chatUrl(sender.url))throw new Error('网页任务来源无效');
  return this.locked(POOL,async()=>{
   const id=(await this.db.get('meta','web-tab-'+sender.tab!.id))?.value;if(typeof id!=='string'){if(m.op==='web.claim')return null;throw new Error('网页不属于映作任务');}
   const t=await this.task(id);if(!t||t.tabId!==sender.tab!.id||(m.id&&m.id!==id))throw new Error('网页任务不匹配');
   // A same-document navigation from the owned blank chat can acquire its conversation URL.
   const conversation=conversationUrl(sender.url!,t.projectUrl);
   if(!this.matches(t,sender.url!)&&!(t.documentId&&sender.documentId===t.documentId&&t.phase!=='prepared'&&conversation&&!t.job.serviceUrl))throw new Error('网页任务来源已改变');
   if(conversation)t.job.serviceUrl=conversation;
   if(m.op==='web.claim'){if(['done','failed','cancelled'].includes(t.job.state))return null;if(t.phase==='prepared'&&t.documentId&&t.documentId!==sender.documentId)throw new Error('网页文档来源已改变，未提交的任务请返回队列重试');t.documentId=sender.documentId;if(t.claimedAt===undefined){t.claimedAt=Date.now();t.progressAt=t.claimedAt;if(t.phase==='prepared')t.job.stage='已连接 ChatGPT 网页，等待输入区';}await this.save(t);const images=await Promise.all(t.images.map(async(image,index)=>({key:image.key,name:`映作-${index+1}-${(t.sessionId?image.key:id).slice(0,8)}.${(await this.blob(image.key))?.type==='image/jpeg'?'jpg':(await this.blob(image.key))?.type==='image/webp'?'webp':'png'}`})));return {id,kind:t.job.kind,phase:t.phase,prompt:t.prompt,images,previousTaskId:t.previousTaskId,recoveryPrompt:t.recoveryPrompt,initialConversationUrl:t.initialConversationUrl};}
   if(!t.documentId||sender.documentId!==t.documentId)throw new Error('网页任务文档来源无效');
   if(['done','cancelled','failed'].includes(t.job.state)){if(m.op==='web.commit')return {send:false};if(m.op==='web.complete'&&t.job.state==='done')return t.job;throw new Error('网页任务已经停止');}
   if(m.op==='web.stage'){
    const identity=t.images.filter(image=>image.role==='identity').length;
    if(m.current!==undefined&&(!Number.isInteger(m.current)||m.current<1||m.current>t.images.length))throw new Error('图片上传进度无效');
    if(m.transport!==undefined&&!['file-input','paste'].includes(m.transport))throw new Error('图片上传方式无效');
    const stages:Record<string,string>={editor:'等待 ChatGPT 输入区',cleanup:'正在清理未发送的文字和旧附件',prompt:'正在填写提示词','image-read':`正在读取 ${m.current?`${m.current} / `:''}${t.images.length} 张参考图片`,attachments:`正在上传 ${m.current?`${m.current} / `:''}${t.images.length} 张参考图片${identity?`（人物参考 ${identity} 张）`:t.job.kind==='reverse'?'（本阶段只分析样片）':''}${m.transport?m.transport==='file-input'?' · 文件上传':' · 网页粘贴':''}`,ready:'等待附件和发送按钮就绪'};
    if(t.phase!=='prepared'||!Object.hasOwn(stages,m.step))throw new Error('网页准备阶段无效');t.progressAt=Date.now();t.job.stage=stages[m.step];await this.save(t);return true;
   }
   if(m.op==='web.commit'){if(t.phase!=='prepared')return {send:false};t.phase='submitting';t.navigationAt=undefined;t.job.state='running';t.job.stage='正在提交 ChatGPT 网页';await this.save(t);return {send:true};}
   if(m.op==='web.sent'){if(!['submitting','submitted'].includes(t.phase))throw new Error('网页任务尚未提交');t.phase='submitted';t.sentAt??=Date.now();t.job.state='running';t.job.stage=t.job.kind==='reverse'?'ChatGPT 正在反推图片':'ChatGPT 正在生成图片';await this.save(t);return true;}
   if(m.op==='web.blocked'){t.job.state=t.phase==='prepared'?'failed':'interrupted';t.job.stage=t.phase==='prepared'?'网页未提交':'网页结果待核对';t.job.error=String(m.error||'请查看 ChatGPT 任务网页').slice(0,500);if(t.phase==='prepared')t.phase='finished';await this.save(t);return true;}
   if(m.op==='web.noImage'){if(t.phase!=='submitted'||typeof m.text!=='string'||!m.text.trim())throw new Error('网页回复尚未确认');t.job.state='failed';t.phase='finished';t.job.stage='ChatGPT 本轮未返回图片';t.job.error=m.text.slice(0,800);await this.save(t);return true;}
   if(m.op==='web.image'){if(!t.images.some(image=>image.key===m.key))throw new Error('此图片不属于当前任务');const blob=await this.blob(m.key);if(!blob||!Number.isInteger(m.offset)||m.offset<0||m.offset>=blob.size)throw new Error('图片读取位置无效');const bytes=new Uint8Array(await blob.slice(m.offset,m.offset+CHUNK).arrayBuffer());return {data:bytesToBase64(bytes),next:m.offset+bytes.length,total:blob.size,mime:blob.type};}
   if(m.op==='web.output'){
    if(!['submitted','submitting'].includes(t.phase)||t.job.kind!=='generate')throw new Error('任务未进入图片接收阶段');
    if(!Number.isInteger(m.slot)||m.slot<0||m.slot>=4||!Number.isInteger(m.total)||m.total<1||m.total>LIMIT||!Number.isInteger(m.offset)||m.offset<0||typeof m.data!=='string'||m.data.length>CHUNK/3*4+4)throw new Error('返回图片分块无效');
    const key=`web-output-${id}-${m.slot}`,old=m.reset===true&&m.offset===0?undefined:(await this.db.get('meta',key))?.value as Blob|undefined,part=base64ToBytes(m.data);if((old?.size??0)!==m.offset||!part.length||m.offset+part.length>m.total)throw new Error('图片分块顺序无效');const blob=new Blob([...(old?[old]:[]),part as BlobPart]);
    await this.db.put('meta',{id:key,value:blob});if(blob.size!==m.total)return {received:blob.size};
    const normalized=await normalizeImage(blob),hash=await this.upload(normalized);if(t.images.some(image=>image.key===hash))throw new Error('返回的是输入参考图片，尚未确认生成结果');t.uploadedKeys=[...new Set([...(t.uploadedKeys??[]),hash])];await this.db.remove('meta',key);await this.save(t);return {received:blob.size,key:hash};
   }
   if(m.op==='web.complete'){
    if(!['submitted','submitting'].includes(t.phase))throw new Error('任务尚未提交');
    if(t.job.kind==='reverse'){if(typeof m.text!=='string'||!m.text.trim()||m.text.length>48000)throw new Error('网页反推文本无效');t.job.text=m.text.trim();}
    else{if(!Array.isArray(m.outputs)||!m.outputs.length||m.outputs.length>4||new Set(m.outputs).size!==m.outputs.length||m.outputs.some((key:string)=>!t.uploadedKeys?.includes(key)))throw new Error('尚未收到这次任务的有效图片');t.job.outputs=[];for(const key of m.outputs){const blob=await this.blob(key);if(!blob)throw new Error('网页返回图片已丢失');t.job.outputs.push({key,size:blob.size,mime:blob.type});}}
    t.job.state='done';t.job.stage='ChatGPT 网页完成，正在收回结果';t.job.finishedAt=Date.now();t.job.error=undefined;t.phase='finished';await this.save(t);return t.job;
   }
   throw new Error('不支持的网页任务操作');
  });
 }
}
