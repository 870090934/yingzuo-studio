import {chatUrl,outputUrl,sameChatPage,type WebPhase} from '../shared/web-task';
import {attachmentRemoveButtons,attachmentState,composerScope,findComposer,composerProblem,hasAttachments,historyReady,existingHistorySnapshot,normalized,readWebResult,sendButton,stopButton,taskTurn,uploadInputs,webProblem} from './chatgpt-dom';
type Assignment={id:string;kind:'reverse'|'generate';phase:WebPhase;prompt:string;images:{key:string;name:string}[];previousTaskId?:string;recoveryPrompt?:string;initialConversationUrl?:string};
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let working=false,current:string|undefined,cancelled=false,clicked=false,wakePending=false;
async function rpc(op:string,params:Record<string,unknown>={}){const reply=await chrome.runtime.sendMessage({portraitStudio:1,op,...params});if(!reply?.ok)throw new Error(reply?.error||'映作连接已中断');return reply.data;}
async function until<T>(fn:()=>T|Promise<T>,timeout:number,reason:string|(()=>string)):Promise<NonNullable<T>>{const start=Date.now();while(Date.now()-start<timeout){if(cancelled)throw new Error('网页任务已停止');const problem=webProblem(document);if(problem)throw new Error(problem);const value=await fn();if(value)return value as NonNullable<T>;await pause(500);}throw new Error(typeof reason==='function'?reason():reason);}
async function imageFile(assignment:Assignment,image:Assignment['images'][number]){let offset=0,total=1,mime='image/png';const chunks:Uint8Array[]=[];while(offset<total){const r=await rpc('web.image',{id:assignment.id,key:image.key,offset});if(r.next<=offset||r.next>r.total||r.total>20*1024*1024)throw new Error('参考图片分块无效');const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));if(bytes.length!==r.next-offset)throw new Error('参考图片分块不完整');chunks.push(bytes);offset=r.next;total=r.total;mime=r.mime;}return new File(chunks as BlobPart[],image.name,{type:mime});}
function fill(editor:HTMLElement,value:string){editor.focus();if(editor instanceof HTMLTextAreaElement){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor,value);editor.dispatchEvent(new Event('input',{bubbles:true}));}else{const selection=getSelection(),range=document.createRange();range.selectNodeContents(editor);selection?.removeAllRanges();selection?.addRange(range);if(!document.execCommand(value?'insertText':'delete',false,value))throw new Error('网页输入区不支持自动填写，请检查任务网页');}if(normalized(editor instanceof HTMLTextAreaElement?editor.value:editor.innerText)!==normalized(value))throw new Error('网页提示词填写不完整，已停止提交');}
async function clearDraft(a:Assignment,editor:HTMLElement,historyUnchanged:()=>boolean){
 // The user dedicates these mapped conversations to generation. Clear their unsent
 // composer before a NEW attempt; submitted-task reconciliation never calls this.
 const text=()=>editor instanceof HTMLTextAreaElement?editor.value:editor.innerText;
 const expected=text(),scope=composerScope(document),initial=attachmentState(document),initialButtons=attachmentRemoveButtons(document);
 const check=()=>{if(cancelled)throw new Error('网页任务已停止');if(!scope||findComposer(document)!==editor||composerScope(document)!==scope||!historyUnchanged()||text()!==expected)throw new Error('清理期间检测到对话或输入区变化；本轮未发送');};
 await rpc('web.stage',{id:a.id,step:'cleanup'});check();
 if(JSON.stringify(attachmentState(document).signatures)!==JSON.stringify(initial.signatures)||attachmentRemoveButtons(document).length!==initialButtons.length)throw new Error('清理前检测到附件变化；本轮未发送');
 const deadline=Date.now()+90000,reason='旧附件未能清理；本轮未发送，请检查任务网页';
 while(attachmentState(document).present||attachmentState(document).busy){
  check();
  const button=await until(()=>{check();const state=attachmentState(document);if(!state.present&&!state.busy)return true;return attachmentRemoveButtons(document).find(candidate=>!candidate.disabled&&!candidate.matches(':disabled')&&candidate.getAttribute('aria-disabled')!=='true');},Math.min(10000,deadline-Date.now()),reason);
  if(button===true)break;
  check();const before=attachmentState(document),count=attachmentRemoveButtons(document).length;button.click();
  // Wait for the page to remove the attachment. Never discard DOM nodes by hand.
  await until(()=>{check();const state=attachmentState(document);return !state.present&&!state.busy||state.images.length<before.images.length||attachmentRemoveButtons(document).length<count;},Math.min(10000,deadline-Date.now()),reason);
 }
 check();if(expected)fill(editor,'');
 if(normalized(text())||attachmentState(document).present||attachmentState(document).busy)throw new Error('输入区未能清空；本轮未发送，请检查任务网页');
}
async function prepare(a:Assignment){
 await rpc('web.stage',{id:a.id,step:'editor'});
 const editor=await until(()=>findComposer(document),30000,()=>composerProblem(document));
 const editorText=()=>editor instanceof HTMLTextAreaElement?editor.value:editor.innerText;
 // A reopened chat can paint its composer before the saved conversation history arrives.
 let initialHistory:string|undefined;
 if(a.initialConversationUrl&&!a.previousTaskId){
  let stable:string|undefined,since=0;
  await until(()=>{
   if(!sameChatPage(location.href,a.initialConversationUrl!))throw new Error('所选对话地址已变化；本轮未发送');
   const snapshot=existingHistorySnapshot(document);
   if(snapshot===undefined||snapshot!==stable){stable=snapshot;since=Date.now();return false;}
   if(Date.now()-since<1500)return false;initialHistory=snapshot;return true;
  },30000,'所选对话的历史尚未载入或仍在生成；本轮未发送，请检查任务网页');
 }else await until(()=>historyReady(document,a.previousTaskId),30000,'专用对话与上一任务不一致或仍在生成；本轮未发送，请检查任务网页');
 const historyUnchanged=()=>initialHistory!==undefined?sameChatPage(location.href,a.initialConversationUrl!)&&existingHistorySnapshot(document)===initialHistory:historyReady(document,a.previousTaskId);
 if(findComposer(document)!==editor)throw new Error('对话载入时输入区已变化；本轮未发送，请检查任务网页');
 const names=a.images.map(image=>image.name);
 await clearDraft(a,editor,historyUnchanged);
 await rpc('web.stage',{id:a.id,step:'prompt'});
 if(cancelled||!historyUnchanged()||findComposer(document)!==editor||normalized(editorText())||attachmentState(document).present||attachmentState(document).busy)throw new Error('填写前检测到对话或草稿变化；本轮未发送');
 fill(editor,a.prompt);
 let signatures:string[]=[];
 if(a.images.length){
  for(const [index,image] of a.images.entries()){
   await rpc('web.stage',{id:a.id,step:'image-read',current:index+1});
   if(cancelled)throw new Error('网页任务已停止');
   let file:File;try{file=await imageFile(a,image);}catch(error){throw new Error(`第 ${index+1} / ${a.images.length} 张参考图片读取失败：${(error as Error).message}；本轮未发送`);}
   const transfer=new DataTransfer();transfer.items.add(file);
   if(cancelled)throw new Error('网页任务已停止');
   const scope=composerScope(document);if(!scope||findComposer(document)!==editor)throw new Error('上传前输入区已变化；本轮未发送');
   const inputs=uploadInputs(document,file);
   if(inputs.length>1)throw new Error('无法确认图片上传入口；本轮未发送，请检查任务网页');
   const transport=inputs[0]?'file-input':'paste';
   await rpc('web.stage',{id:a.id,step:'attachments',current:index+1,transport});
   if(cancelled||!historyUnchanged()||normalized(editorText())!==normalized(a.prompt)||findComposer(document)!==editor||composerScope(document)!==scope)throw new Error('上传前输入区已变化；本轮未发送');
   const currentInputs=uploadInputs(document,file);
   if(currentInputs.length!==inputs.length||currentInputs[0]!==inputs[0])throw new Error('图片上传入口已变化；本轮未发送，请检查任务网页');
   if(inputs[0]){inputs[0].files=transfer.files;inputs[0].dispatchEvent(new Event('change',{bubbles:true}));}
   else editor.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
   await until(()=>{
    const state=attachmentState(document);if(state.images.length>index+1)throw new Error('输入区出现额外图片；本轮未发送，请检查任务网页');
    return !state.busy&&state.loaded&&(hasAttachments(document,names.slice(0,index+1))||state.images.length===index+1&&state.signatures.slice(0,index).every((value,i)=>value===signatures[i]));
   },90000,()=>{const state=attachmentState(document);return `第 ${index+1} / ${a.images.length} 张参考图片未确认上传完成（${transport==='file-input'?'文件上传':'网页粘贴'}，已显示 ${state.images.length} 张${state.busy?'，网页仍在上传':!state.loaded?'，预览尚未加载':''}）；本轮未发送，请检查任务网页`;});
   signatures=attachmentState(document).signatures;
   // Clear only the file picker we populated. The visible uploaded attachment remains intact.
   if(inputs[0])inputs[0].value='';
  }
 }
 const attachmentsReady=()=>{const state=attachmentState(document);return !state.busy&&state.loaded&&state.images.length<=names.length&&(names.length===0?!state.present:hasAttachments(document,names)||state.images.length===names.length&&JSON.stringify(state.signatures)===JSON.stringify(signatures));};
 await rpc('web.stage',{id:a.id,step:'ready'});let readyAt=0;await until(()=>{
  const button=sendButton(document),ready=button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&attachmentsReady();
  if(!ready){readyAt=0;return false;}readyAt||=Date.now();return Date.now()-readyAt>2500;
 },90000,()=>!attachmentsReady()?'附件尚未全部就绪；本轮未发送，请检查任务网页':!sendButton(document)?'图片已上传，但无法确认发送按钮；本轮未发送，请检查任务网页':'图片已上传，但发送按钮尚不可用；本轮未发送，请检查任务网页');
 const unchanged=()=>findComposer(document)===editor&&historyUnchanged()&&normalized(editorText())===normalized(a.prompt)&&attachmentsReady();
 if(!unchanged())throw new Error('提交前检测到网页内容变化；本轮未发送');
 const button=sendButton(document);if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')throw new Error('网页发送按钮不可用，未提交');
 const commit=await rpc('web.commit',{id:a.id});if(!commit.send)return;
 // This click is never retried. Any lost acknowledgement requires inspecting the existing turn.
 if(cancelled||!unchanged()||sendButton(document)!==button||button.disabled)throw new Error('提交确认期间网页已变化，已停止；请核对原任务');
 clicked=true;button.click();
}
async function output(id:string,url:string,slot:number){
 if(!outputUrl(url))throw new Error('返回图片地址无效');
 // CDN links already carry the page's download location; do not send cross-origin cookies.
 const response=await fetch(url,{credentials:new URL(url).origin===location.origin?'same-origin':'omit',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw new Error('ChatGPT 图片下载未完成，请核对原任务');
 const blob=await response.blob();if(!blob.size||blob.size>20*1024*1024)throw new Error('网页返回图片为空或大于20MB');
 const bytes=new Uint8Array(await blob.arrayBuffer());let key='';
 for(let offset=0;offset<bytes.length;offset+=192*1024){const part=bytes.subarray(offset,offset+192*1024);let data='';for(let i=0;i<part.length;i+=32768)data+=String.fromCharCode(...part.subarray(i,i+32768));const r=await rpc('web.output',{id,slot,offset,total:bytes.length,data:btoa(data),reset:offset===0});key=r.key??key;}
 if(!key)throw new Error('网页图片回收未完成');return key;
}
async function run(){if(working||window!==window.top||!chatUrl(location.href))return;working=true;cancelled=false;let a:Assignment|undefined;
 try{a=await rpc('web.claim');if(!a)return;current=a.id;clicked=a.phase!=='prepared';if(a.phase==='prepared')await prepare(a);
  await until(()=>taskTurn(document,a!.id),30000,'未能确认网页已接收任务，结果待核对；请勿重复发送');await rpc('web.sent',{id:a.id});
  let stable='',since=0;const result=await until(()=>{const next=readWebResult(document,a!.id,a!.kind)??(a!.kind==='generate'?readWebResult(document,a!.id,'reverse'):null);if(!next){stable='';since=0;return null;}const signature=JSON.stringify(next);if(signature!==stable){stable=signature;since=Date.now();return null;}return Date.now()-since>=(next.images.length?10000:20000)?next:null;},20*60*1000,'网页暂未返回可确认的结果，请打开原对话核对；不会自动重发');
  if(a.kind==='generate'&&!result.images.length){await rpc('web.noImage',{id:a.id,text:result.text});return;}
  if(a.kind==='reverse')await rpc('web.complete',{id:a.id,text:result.text});else{const keys=[];for(const [slot,url] of result.images.entries()){if(slot>=4)throw new Error('网页返回图片数量异常，请在原对话核对');keys.push(await output(a.id,url,slot));}await rpc('web.complete',{id:a.id,outputs:keys});}
 }catch(error){if(a&&!cancelled)try{await rpc('web.blocked',{id:a.id,error:(error as Error).message});}catch{/* Keep the durable submitting state for reconciliation. */}}
 finally{working=false;current=undefined;if(wakePending){wakePending=false;window.setTimeout(()=>void run(),0);}}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{if(sender.id!==chrome.runtime.id||message?.portraitStudio!==1)return;if(message.event==='web-wake'){if(working)wakePending=true;else void run();reply({started:true});}
 if(message.event==='web-cancel'&&message.id===current){void(async()=>{if(!clicked){cancelled=true;reply({stopped:true,sent:false});return;}if(!taskTurn(document,current!)){reply({stopped:false});return;}const stop=stopButton(document);if(!stop){reply({stopped:false});return;}cancelled=true;stop.click();await pause(1000);reply({stopped:!stopButton(document),sent:true});})();return true;}
});
void run();
