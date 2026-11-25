import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import {existingHistorySnapshot} from '../src/content/chatgpt-dom';
const tick=()=>new Promise(r=>setTimeout(r,5));
const code=build({entryPoints:['src/content/chatgpt.ts'],bundle:true,write:false,format:'iife',platform:'browser'}).then(r=>r.outputFiles[0].text);
const bytes=Buffer.from('fixture bytes, not a real model input');
async function fixture(options:{url?:string;missingSecond?:boolean;interfere?:boolean;historyInterference?:boolean;voice?:boolean;externalInput?:boolean;noInput?:boolean;mime?:string;accept?:string;removePickerDuringStage?:boolean;cleanupInterference?:boolean;removeInterference?:boolean;stuckRemoval?:boolean;pendingRemoval?:boolean;markdown?:boolean}={}){
 const w=new Window({url:options.url??'https://chatgpt.com/#yingzuo=fixture',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
 let clock=Date.now(),listener:any,uploads=0,sends=0,assignment:any;const messages:any[]=[],removed:string[]=[],inputValues:string[]=[],editCommands:string[]=[];
 const nativeTimeout=w.setTimeout.bind(w);w.Date.now=()=>clock;w.setTimeout=((fn:()=>void,ms:number)=>nativeTimeout(()=>{clock+=ms||0;fn();},0)) as any;
 const picker=`<input type="file" accept="${options.accept??'image/*'}" ${options.externalInput?'form="composer"':''}>`;
 w.document.body.innerHTML=`<main><form id="composer">${options.markdown?'<div data-composer-markdown role="textbox" contenteditable="true"></div>':'<textarea id="prompt-textarea"></textarea>'}${!options.noInput&&!options.externalInput?picker:''}<div class="attachments"></div><button type="button" aria-label="${options.voice?'开始语音':'发送消息'}"></button></form>${!options.noInput&&options.externalInput?picker:''}</main>`;
 const editor=w.document.querySelector('textarea,[contenteditable]')! as any,button=w.document.querySelector('button')!;
 const text=()=>options.markdown?editor.innerText:editor.value;
 const setText=(value:string)=>{if(options.markdown)editor.textContent=value;else editor.value=value;};
 editor.addEventListener('input',()=>inputValues.push(text()));
 if(options.markdown)(w.document as any).execCommand=(command:string,_ui:boolean,value:string)=>{
  // HappyDOM has no editing engine: require the same selected/focused editor as a browser command.
  assert.ok(w.document.activeElement===editor);const range=w.getSelection()!.getRangeAt(0);assert.ok(range.startContainer===editor&&range.endContainer===editor);
  assert.ok(command==='insertText'||command==='delete');editCommands.push(command);setText(command==='delete'?'':value);editor.dispatchEvent(new w.Event('input',{bubbles:true}));return true;
 };
 const addAttachment=(name:string,removable=true)=>{
  const chip=w.document.createElement('div'),image=w.document.createElement('img');image.src='blob:https://chatgpt.com/'+name;image.alt='已上传的图片';Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:128},naturalHeight:{value:128}});chip.append(image);
  if(removable){const remove=w.document.createElement('button');remove.type='button';remove.setAttribute('aria-label','移除图片');remove.addEventListener('click',()=>{removed.push(name);if(!options.stuckRemoval)chip.remove();if(options.pendingRemoval){const busy=w.document.createElement('span');busy.setAttribute('role','progressbar');w.document.querySelector('.attachments')!.append(busy);w.setTimeout(()=>busy.remove(),1000);}if(options.removeInterference)setText('new draft typed during cleanup');});chip.append(remove);}
  w.document.querySelector('.attachments')!.append(chip);return chip;
 };
 Object.assign(w,{chrome:{runtime:{id:'ext',onMessage:{addListener:(fn:any)=>listener=fn},sendMessage:async(m:any)=>{
  messages.push(m);
  if(m.op==='web.claim')return {ok:true,data:assignment};
  if(m.op==='web.image')return {ok:true,data:{data:bytes.toString('base64'),next:bytes.length,total:bytes.length,mime:options.mime??'image/png'}};
  if(m.op==='web.stage'&&m.step==='cleanup'&&options.cleanupInterference)setText('new draft typed during cleanup');
  if(m.op==='web.stage'&&m.step==='attachments'&&options.removePickerDuringStage)w.document.querySelector('input')?.remove();
  if(m.op==='web.commit'){if(options.interfere)editor.value='my new draft';if(options.historyInterference)w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<article data-message-author-role="user">manual question</article><article data-message-author-role="assistant">manual answer</article>');return {ok:true,data:{send:true}};}
  if(m.op==='web.complete')assignment=undefined;
  return {ok:true,data:true};
 }}}});
 w.document.querySelector('input')?.addEventListener('change',()=>{uploads++;if(options.missingSecond&&uploads===2)return;addAttachment('upload-'+uploads);});
 button.addEventListener('click',()=>{sends++;const user=w.document.createElement('article');user.setAttribute('data-message-author-role','user');user.textContent=text();setText('');w.document.querySelector('.attachments')!.replaceChildren();const reply=w.document.createElement('article');reply.innerHTML='<div data-message-author-role="assistant">done recipe</div><button aria-label="复制"></button>';w.document.querySelector('main')!.append(user,reply);});
 const setAssignment=(id:string,recoveryPrompt?:string,previousTaskId?:string)=>assignment={id,kind:'reverse',phase:'prepared',prompt:'recipe [映作任务 '+id+']',images:[{key:'one',name:'映作-1-one.png'},{key:'two',name:'映作-2-two.png'}],recoveryPrompt,previousTaskId,initialConversationUrl:undefined as string|undefined};
 return {w,editor,button,messages,setAssignment,addAttachment,removed,inputValues,editCommands,setText,text,get uploads(){return uploads;},get sends(){return sends;},start:async()=>w.eval(await code),wake:()=>listener({portraitStudio:1,event:'web-wake'},{id:'ext'},()=>{}),settle:async(op:string,count=1)=>{for(let i=0;i<500&&messages.filter(m=>m.op===op).length<count;i++)await tick();assert.ok(messages.filter(m=>m.op===op).length>=count,JSON.stringify(messages.map(m=>[m.op,m.error])));}};
}

test('a new task clears leftover unsent text before filling and sending both new references',async()=>{const f=await fixture();try{
 const a=f.setAssignment('clear-text');f.editor.value='上一任务没有发送出去的文字';await f.start();await f.settle('web.complete');
 assert.deepEqual(f.inputValues.slice(0,2),['',a.prompt]);assert.equal(f.uploads,2);assert.equal(f.sends,1);assert.equal(f.w.document.querySelector('[data-message-author-role="user"]')!.textContent,a.prompt);
}finally{await f.w.happyDOM.close();}});

test('cleanup removes only composer attachments and leaves conversation images and foreign controls alone',async()=>{const f=await fixture();try{
 f.setAssignment('clear-attachments');f.editor.value='old draft';f.addAttachment('old-one');f.addAttachment('old-two').querySelector('button')!.style.opacity='0';
 const foreign=f.w.document.createElement('section');foreign.innerHTML='<img src="https://example.com/history.png"><button aria-label="移除图片">unrelated</button>';f.w.document.body.append(foreign);let foreignClicks=0;foreign.querySelector('button')!.addEventListener('click',()=>foreignClicks++);
 await f.start();await f.settle('web.complete');assert.deepEqual(f.removed,['old-one','old-two']);assert.equal(f.uploads,2);assert.equal(f.sends,1);assert.equal(foreignClicks,0);assert.equal(foreign.querySelectorAll('img').length,1);
}finally{await f.w.happyDOM.close();}});

test('a nameless leftover attachment is cleared even when the old composer text is empty',async()=>{const f=await fixture();try{
 f.setAssignment('clear-only-image');f.addAttachment('unknown-old-image');await f.start();await f.settle('web.complete');assert.deepEqual(f.removed,['unknown-old-image']);assert.equal(f.uploads,2);assert.equal(f.sends,1);
}finally{await f.w.happyDOM.close();}});

test('cleanup waits for the final removal to settle before starting the new upload',async()=>{const f=await fixture({pendingRemoval:true});try{
 f.setAssignment('pending-remove');f.addAttachment('old-image');await f.start();await f.settle('web.complete');assert.deepEqual(f.removed,['old-image']);assert.equal(f.uploads,2);assert.equal(f.sends,1);
}finally{await f.w.happyDOM.close();}});

test('an attachment without a working removal control prevents new uploads and sending',async()=>{
 for(const stuck of [false,true]){const f=await fixture({stuckRemoval:stuck});try{
  f.setAssignment('cannot-clean');f.editor.value='old draft';f.addAttachment('old-image',stuck);await f.start();await f.settle('web.blocked');
  assert.match(f.messages.find(m=>m.op==='web.blocked').error,/旧附件.*清理.*本轮未发送/);assert.equal(f.uploads,0);assert.equal(f.sends,0);assert.equal(f.messages.filter(m=>m.op==='web.commit').length,0);assert.equal(f.removed.length,stuck?1:0);
 }finally{await f.w.happyDOM.close();}}
});

test('typing during cleanup is preserved and aborts preparation without uploading or sending',async()=>{
 for(const duringRemoval of [false,true]){const f=await fixture({cleanupInterference:!duringRemoval,removeInterference:duringRemoval});try{
  f.setAssignment('cleanup-edit');f.editor.value='old draft';f.addAttachment('old-image');await f.start();await f.settle('web.blocked');
  assert.equal(f.editor.value,'new draft typed during cleanup');assert.match(f.messages.find(m=>m.op==='web.blocked').error,/清理.*变化.*本轮未发送/);assert.equal(f.uploads,0);assert.equal(f.sends,0);
 }finally{await f.w.happyDOM.close();}}
});

test('markdown composer cleanup uses the editing engine delete before insertText',async()=>{const f=await fixture({markdown:true});try{
 const a=f.setAssignment('clear-markdown');f.setText('old unsent markdown');await f.start();await f.settle('web.complete');
 assert.deepEqual(f.editCommands,['delete','insertText']);assert.deepEqual(f.inputValues.slice(0,2),['',a.prompt]);assert.equal(f.sends,1);assert.equal(f.uploads,2);
}finally{await f.w.happyDOM.close();}});

test('reconciling an already submitted task does not clear or resend the current composer',async()=>{const f=await fixture();try{
 const a=f.setAssignment('already-sent');a.phase='submitted';f.editor.value='keep while only reading results';f.addAttachment('keep-image');
 f.w.document.querySelector('main')!.insertAdjacentHTML('beforeend',`<article data-message-author-role="user">${a.prompt}</article><article><div data-message-author-role="assistant">completed recipe</div><button aria-label="复制"></button></article>`);
 await f.start();await f.settle('web.complete');assert.equal(f.editor.value,'keep while only reading results');assert.deepEqual(f.removed,[]);assert.equal(f.w.document.querySelectorAll('.attachments img').length,1);assert.equal(f.uploads,0);assert.equal(f.sends,0);assert.equal(f.messages.filter(m=>m.op==='web.commit').length,0);
}finally{await f.w.happyDOM.close();}});

test('an upload input explicitly associated with the composer form works outside its DOM subtree',async()=>{const f=await fixture({externalInput:true});try{
 f.setAssignment('external-picker');
 const foreign=f.w.document.createElement('input');foreign.type='file';foreign.accept='image/*';f.w.document.body.append(foreign);let foreignUploads=0;foreign.addEventListener('change',()=>foreignUploads++);
 await f.start();await f.settle('web.complete');assert.equal(f.uploads,2);assert.equal(f.sends,1);assert.equal(foreignUploads,0);
}finally{await f.w.happyDOM.close();}});

test('extension-only JPEG and WebP accept lists are matched against the actual image file',async()=>{
 for(const [mime,extension] of [['image/jpeg','jpg'],['image/webp','webp']]){const f=await fixture({mime,accept:'.'+extension});try{
  const assignment=f.setAssignment('extension-picker');assignment.images.forEach((image:any)=>image.name=image.name.replace('.png','.'+extension));
  await f.start();await f.settle('web.complete');assert.equal(f.uploads,2);assert.equal(f.sends,1);
 }finally{await f.w.happyDOM.close();}}
});

test('an unacknowledged paste reports the image transport and zero received thumbnails without submitting',async()=>{const f=await fixture({noInput:true});try{
 f.setAssignment('paste-not-received');await f.start();await f.settle('web.blocked');
 const error=f.messages.find(m=>m.op==='web.blocked').error;
 assert.match(error,/网页粘贴/);assert.match(error,/已显示 0 张/);assert.match(error,/本轮未发送/);
 assert.equal(f.sends,0);assert.equal(f.messages.filter(m=>m.op==='web.commit').length,0);
 assert.ok(f.messages.some(m=>m.op==='web.stage'&&m.step==='image-read'));
}finally{await f.w.happyDOM.close();}});

test('a picker removed while recording upload progress is not populated or dispatched',async()=>{const f=await fixture({removePickerDuringStage:true});try{
 f.setAssignment('picker-removed');await f.start();await f.settle('web.blocked');
 assert.equal(f.uploads,0);assert.equal(f.sends,0);assert.match(f.messages.find(m=>m.op==='web.blocked').error,/上传入口已变化/);
}finally{await f.w.happyDOM.close();}});

test('missing the second reference never clicks send or commits a partial image request',async()=>{const f=await fixture({missingSecond:true});try{
 f.setAssignment('missing');await f.start();await f.settle('web.blocked');assert.match(f.messages.find(m=>m.op==='web.blocked').error,/第 2 \/ 2 张/);assert.equal(f.sends,0);assert.equal(f.messages.filter(m=>m.op==='web.commit').length,0);
}finally{await f.w.happyDOM.close();}});

test('a manual draft edit during durable commit prevents the send click',async()=>{const f=await fixture({interfere:true});try{
 f.setAssignment('interference');await f.start();await f.settle('web.blocked');assert.equal(f.sends,0);assert.equal(f.editor.value,'my new draft');assert.match(f.messages.find(m=>m.op==='web.blocked').error,/提交确认期间/);
}finally{await f.w.happyDOM.close();}});

test('a retry clears the previous complete upload and uploads this attempt exactly once without clicking voice',async()=>{const f=await fixture({voice:true});try{
 const first=f.setAssignment('old');await f.start();await f.settle('web.blocked');assert.match(f.messages.find(m=>m.op==='web.blocked').error,/发送按钮/);assert.equal(f.sends,0);assert.equal(f.uploads,2);
 f.button.setAttribute('aria-label','发送消息');f.setAssignment('new',first.prompt);f.wake();await f.settle('web.complete');assert.equal(f.sends,1);assert.equal(f.uploads,4);assert.deepEqual(f.removed,['upload-1','upload-2']);
}finally{await f.w.happyDOM.close();}});

test('a retry clears a partial upload and starts the two-reference upload from a clean composer',async()=>{const f=await fixture({missingSecond:true});try{
 const first=f.setAssignment('partial');await f.start();await f.settle('web.blocked');assert.equal(f.uploads,2);assert.equal(f.sends,0);
 f.setAssignment('partial-retry',first.prompt);f.wake();await f.settle('web.complete');assert.equal(f.uploads,4);assert.equal(f.sends,1);assert.deepEqual(f.removed,['upload-1']);
}finally{await f.w.happyDOM.close();}});

test('reopening a reusable conversation waits for its previous turn to load before editing',async()=>{const f=await fixture();try{
 f.setAssignment('after-load').previousTaskId='previous';await f.start();await tick();
 assert.equal(f.uploads,0);assert.equal(f.editor.value,'');assert.equal(f.messages.filter(m=>m.op==='web.blocked').length,0);
 const user=f.w.document.createElement('article');user.setAttribute('data-message-author-role','user');user.textContent='[映作任务 previous]';f.w.document.querySelector('main')!.append(user);
 await f.settle('web.complete');assert.equal(f.sends,1);assert.equal(f.uploads,2);
}finally{await f.w.happyDOM.close();}});

test('a conversation with a different latest turn is never edited or submitted',async()=>{const f=await fixture();try{
 f.setAssignment('unrelated-history').previousTaskId='previous';f.editor.value='user draft';
 const user=f.w.document.createElement('article');user.setAttribute('data-message-author-role','user');user.textContent='manual question';f.w.document.querySelector('main')!.append(user);
 await f.start();await f.settle('web.blocked');assert.equal(f.uploads,0);assert.equal(f.sends,0);assert.equal(f.editor.value,'user draft');
}finally{await f.w.happyDOM.close();}});

test('the explicitly selected existing conversation uploads both references and sends exactly once',async()=>{const f=await fixture({url:'https://chatgpt.com/c/parallel-one'});try{
 const a=f.setAssignment('adopt');a.initialConversationUrl=f.w.location.href;
 f.w.document.querySelector('main')!.insertAdjacentHTML('afterbegin','<section><article data-message-author-role="user">previous manual test</article><article data-message-author-role="assistant">previous response</article></section>');
 assert.equal(typeof existingHistorySnapshot(f.w.document as any),'string',f.w.document.body.innerHTML);
 await f.start();await f.settle('web.complete');assert.equal(f.uploads,2);assert.equal(f.sends,1);
}finally{await f.w.happyDOM.close();}});

test('a manual message during adoption commit stops submission without overwriting the history',async()=>{const f=await fixture({historyInterference:true,url:'https://chatgpt.com/c/parallel-one'});try{
 const a=f.setAssignment('adopt-interference');a.initialConversationUrl=f.w.location.href;
 f.w.document.querySelector('main')!.insertAdjacentHTML('afterbegin','<section><article data-message-author-role="user">previous test</article><article data-message-author-role="assistant">previous response</article></section>');
 await f.start();await f.settle('web.blocked');assert.equal(f.uploads,2);assert.equal(f.sends,0);assert.match(f.messages.find(m=>m.op==='web.blocked').error,/提交确认期间/);
}finally{await f.w.happyDOM.close();}});
