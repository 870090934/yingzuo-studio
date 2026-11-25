import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import {readWebResult,findComposer,composerProblem,hasAttachments,webProblem,sendButton,stopButton,uploadInputs,taskTurn,historyReady,existingHistorySnapshot} from '../src/content/chatgpt-dom';
const doc=(html:string)=>{const w=new Window({url:'https://chatgpt.com/'});w.document.body.innerHTML=html;return w;};
const currentComposer=readFileSync(new URL('./fixtures/chatgpt-composer-2026-10-31.html',import.meta.url),'utf8');
const observedPage=readFileSync(new URL('./fixtures/chatgpt-web-2026-10-31.html',import.meta.url),'utf8');
const observedReverse=readFileSync(new URL('./fixtures/chatgpt-reverse-2026-11-01.html',import.meta.url),'utf8');

test('observed completed reverse turn accepts its trailing action row without harvesting the user attachment',()=>{
 const w=doc(observedReverse);try{
  assert.equal(w.document.querySelectorAll('.turn-action-controls').length,2,'the observed group has separate user and assistant action rows');
  const image=w.document.querySelector('img')!;Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:512},naturalHeight:{value:512}});
  assert.deepEqual(readWebResult(w.document as any,'current','reverse'),{text:'蓝色立方体位于左侧，橙色球体位于右侧。',images:[]});
  assert.equal(readWebResult(w.document as any,'current','generate'),null,'the input is never a generated result');
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','streaming');
  assert.equal(readWebResult(w.document as any,'current','reverse'),null);
 }finally{w.happyDOM.close();}
});

test('a grouped completion action must follow the reply and belong only to the exact completed task turn',()=>{
 const w=doc(observedReverse);try{
  const group=w.document.querySelector('[data-talvt-turn-state]')!,actions=group.querySelector('button[aria-label="复制"]')!.closest('.turn-action-controls')!;
  group.prepend(actions);assert.equal(readWebResult(w.document as any,'current','reverse'),null,'an earlier action cannot prove this reply completed');
  group.append(actions);group.append(actions.cloneNode(true));assert.equal(readWebResult(w.document as any,'current','reverse'),null,'ambiguous action rows are rejected');
  group.lastElementChild!.remove();actions.remove();
  w.document.querySelector('main')!.append(actions);assert.equal(readWebResult(w.document as any,'current','reverse'),null,'an action outside the turn cannot settle it');
  w.document.querySelector('[data-chatgpt-search-unit-key="fixture:user"]')!.append(actions);assert.equal(readWebResult(w.document as any,'current','reverse'),null,'a user copy action cannot prove an assistant reply completed');
  actions.remove();group.append(actions);
  w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<article data-message-author-role="user">new manual turn</article>');
  assert.equal(readWebResult(w.document as any,'current','reverse'),null,'manual activity retains the original ownership guard');
 }finally{w.happyDOM.close();}
});

test('a trailing copy action cannot settle an unfinished or image-bearing assistant as a text-only reply',()=>{
 const w=doc(observedReverse);try{
  const assistant=w.document.querySelector('[data-chatgpt-search-unit-key="fixture:assistant"]')!;
  assistant.insertAdjacentHTML('beforeend','<div aria-busy="true"></div>');assert.equal(readWebResult(w.document as any,'current','reverse'),null);
  assistant.lastElementChild!.remove();
  assistant.insertAdjacentHTML('beforeend','<img alt="已生成图像 1" src="https://chatgpt.com/fixture-output.png">');
  assert.equal(readWebResult(w.document as any,'current','reverse'),null,'wait for an unready generated image instead of treating the answer as text');
 }finally{w.happyDOM.close();}
});

test('initial adoption requires settled recognized history and detects subsequent manual messages',()=>{
 const w=doc(observedPage);try{
  const before=existingHistorySnapshot(w.document as any);assert.equal(typeof before,'string');
  assert.equal(historyReady(w.document as any),false,'ordinary unassigned history is still rejected');
  assert.equal(readWebResult(w.document as any,'new-task','generate'),null,'older output cannot satisfy the new task');
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','streaming');
  assert.equal(existingHistorySnapshot(w.document as any),undefined);
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','complete');
  w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<div data-talvt-turn-state="complete"><section><h4 data-conversation-role="user">你说：</h4>another question</section><section><h4 data-conversation-role="assistant">ChatGPT说：</h4>answer</section></div>');
  assert.notEqual(existingHistorySnapshot(w.document as any),before);
  w.document.querySelector('main')!.innerHTML='<h4 data-conversation-role="user">Unknown structure</h4>';
  assert.equal(existingHistorySnapshot(w.document as any),undefined);
  w.document.querySelector('main')!.innerHTML='';assert.equal(existingHistorySnapshot(w.document as any),undefined,'wait for saved history rather than treating loading as ready');
 }finally{w.happyDOM.close();}
});

test('observed composer selects the image picker among four controls and recognizes short action labels',()=>{
 const w=doc(observedPage);try{
  assert.equal(sendButton(w.document as any)?.getAttribute('aria-label'),'发送');
  assert.deepEqual(uploadInputs(w.document as any,{name:'reference.png',type:'image/png'}).map(input=>input.getAttribute('aria-label')),['添加照片']);
  w.document.querySelector('form')!.insertAdjacentHTML('beforeend','<input type="file" aria-label="添加照片" accept="image/*" multiple>');
  assert.equal(uploadInputs(w.document as any,{name:'reference.png',type:'image/png'}).length,2,'duplicate photo pickers must remain ambiguous');
  w.document.querySelector('button[aria-label="发送"]')!.setAttribute('aria-label','开始语音');
  assert.equal(sendButton(w.document as any),null);
  w.document.querySelector('form')!.insertAdjacentHTML('beforeend','<button aria-label="停止"></button>');
  assert.ok(stopButton(w.document as any));
  assert.equal(historyReady(w.document as any,'current'),false);
 }finally{w.happyDOM.close();}
});

test('observed grouped turn harvests only its assistant image, never either uploaded reference',()=>{
 const w=doc(observedPage);try{
  for(const image of w.document.querySelectorAll('img'))Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:512},naturalHeight:{value:512}});
  assert.ok(taskTurn(w.document as any,'current'));
  assert.equal(historyReady(w.document as any),false,'existing user messages cannot be treated as an empty conversation');
  assert.equal(historyReady(w.document as any,'current'),true);
  assert.deepEqual(readWebResult(w.document as any,'current','generate')?.images,['blob:https://chatgpt.com/fixture-result']);
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','streaming');
  assert.equal(readWebResult(w.document as any,'current','generate'),null);
  assert.equal(historyReady(w.document as any,'current'),false);
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','complete');
  w.document.querySelector('[data-testid="generated-image-gallery"]')!.remove();
  assert.equal(readWebResult(w.document as any,'current','generate'),null,'input images remain but are never returned');
 }finally{w.happyDOM.close();}
});

test('new headings respect later manual turns, duplicate task markers and unrecognized history',()=>{
 const w=doc(observedPage);try{
  w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<div data-talvt-turn-state="complete"><div><h4 data-conversation-role="user">你说：</h4><p>手动消息</p></div></div>');
  assert.equal(taskTurn(w.document as any,'current'),null);
  w.document.querySelector('main > div:last-child p')!.textContent='[映作任务 current]';
  assert.equal(taskTurn(w.document as any,'current'),null);
  w.document.querySelector('main')!.innerHTML='<section><h4 data-conversation-role="user">你说：</h4><p>未知布局</p></section>';
  assert.equal(historyReady(w.document as any),false,'an unrecognized message layout must not be treated as an empty conversation');
 }finally{w.happyDOM.close();}
});

test('new text-only assistant completion excludes role heading and waits for the turn to complete',()=>{
 const w=doc(observedPage);try{
  const assistant=w.document.querySelector('[data-conversation-role="assistant"]')!.parentElement!;
  assistant.innerHTML='<div data-chatgpt-search-unit-key="fixture:assistant"><h4 data-conversation-role="assistant">ChatGPT说：</h4><p>本轮静物配方</p></div><button aria-label="复制"></button>';
  assert.equal(readWebResult(w.document as any,'current','reverse')?.text,'本轮静物配方');
  w.document.querySelector('[data-talvt-turn-state]')!.setAttribute('data-talvt-turn-state','streaming');
  assert.equal(readWebResult(w.document as any,'current','reverse'),null);
 }finally{w.happyDOM.close();}
});

test('upload controls require composer ownership, an enabled input and a matching accepted file type',()=>{
 const w=doc('<main><form id="composer">'+currentComposer+'<input id="image" type="file" accept=".PNG"><input id="audio" type="file" accept="audio/*"><input id="foreign" type="file" form="other"><fieldset disabled><input id="disabled" type="file"></fieldset></form><form id="other"></form><input id="associated" type="file" form="composer" accept="image/png"><input id="unowned" type="file" accept="image/*"></main>');try{
  assert.deepEqual(uploadInputs(w.document as any,{name:'reference.png',type:'image/png'}).map(input=>input.id),['image','associated']);
  w.document.querySelector('#associated')!.setAttribute('disabled','');
  assert.deepEqual(uploadInputs(w.document as any,{name:'reference.png',type:'image/png'}).map(input=>input.id),['image']);
  assert.deepEqual(uploadInputs(w.document as any,{name:'reference.webp',type:'image/webp'}),[]);
 }finally{w.happyDOM.close();}
});

test('attachment names inside the prompt or historical replies do not prove an upload',()=>{
 const w=doc('<main><article data-message-author-role="assistant"><span title="映作-2-file.png"></span></article><form><div id="prompt-textarea" contenteditable="true">请使用 映作-1-file.png</div><span title="映作-2-file.png"></span></form></main>');try{
  assert.equal(hasAttachments(w.document as any,['映作-1-file.png']),false);
  assert.equal(hasAttachments(w.document as any,['映作-2-file.png']),true);
 }finally{w.happyDOM.close();}
});

test('a form-less composer scopes the send button to its own container',()=>{
 const w=doc('<main><article data-message-author-role="assistant"><button aria-label="发送消息">unrelated</button></article><section><div><div id="prompt-textarea" contenteditable="true"></div></div><button aria-label="发送消息">send</button></section></main>');try{
  assert.ok(sendButton(w.document as any)===w.document.querySelector('section button'));
 }finally{w.happyDOM.close();}
});

test('the current reply may contain an image segment followed by text and an explicit original download link',()=>{
 const w=doc('<main><article data-message-author-role="user">[映作任务 current]</article><article><div data-message-author-role="assistant"><a href="https://chatgpt.com/fixture-original.png" download="original.png"><img alt="Generated image" src="https://chatgpt.com/fixture-preview.png"></a></div></article><article><div data-message-author-role="assistant">完成</div><button aria-label="复制"></button></article></main>');try{
  Object.defineProperties(w.document.querySelector('img')!,{complete:{value:true},naturalWidth:{value:512},naturalHeight:{value:512}});
  assert.deepEqual(readWebResult(w.document as any,'current','generate')?.images,['https://chatgpt.com/fixture-original.png']);
  w.document.querySelector('a')!.href='https://unrelated.test/file.png';assert.deepEqual(readWebResult(w.document as any,'current','generate')?.images,['https://chatgpt.com/fixture-preview.png']);
 }finally{w.happyDOM.close();}
});

test('reused conversation reads only the latest exact task reply and rejects duplicate markers or manual turns',()=>{
 const w=doc('<main><article data-message-author-role="user">[映作任务 old]</article><article><div data-message-author-role="assistant">旧配方</div><button data-testid="copy-turn-action-button"></button></article><article data-message-author-role="user">[映作任务 current]</article><article><div data-message-author-role="assistant">本轮配方</div><button data-testid="copy-turn-action-button"></button></article></main>');try{
  assert.equal(readWebResult(w.document as any,'current','reverse')?.text,'本轮配方');assert.equal(readWebResult(w.document as any,'old','reverse'),null);
  w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<article data-message-author-role="user">手动消息</article>');assert.equal(readWebResult(w.document as any,'current','reverse'),null);
  w.document.querySelector('main')!.lastElementChild!.textContent='[映作任务 current]';assert.equal(readWebResult(w.document as any,'current','reverse'),null);
 }finally{w.happyDOM.close();}
});

test('the supplied voice button is never a send target even when the editor contains text',()=>{
 const w=doc('<main><form>'+currentComposer+'<button type="button" aria-label="开始语音" data-state="closed"><svg><use href="/cdn/assets/icons-665198d588c5d67e.svg#codex-icon-voice-regular-20"></use></svg></button></form></main>');try{
  w.document.querySelector('[contenteditable]')!.textContent='ready prompt';assert.equal(sendButton(w.document as any),null);
 }finally{w.happyDOM.close();}
});
test('the user-provided ChatGPT markdown composer is recognized without a legacy id or test marker',()=>{
 const w=doc(currentComposer);try{
  assert.ok(!w.document.querySelector('#prompt-textarea,[data-testid="prompt-textarea"]'));
  assert.ok(findComposer(w.document as any)===w.document.querySelector('[data-composer-markdown]'),'the supplied composer must be recognized');
  w.document.body.insertAdjacentHTML('beforeend','<div class="ProseMirror" contenteditable="true" role="textbox">unrelated</div>');
  assert.ok(findComposer(w.document as any)===w.document.querySelector('[data-composer-markdown]'),'generic ProseMirror editors must not create candidates');
  w.document.body.insertAdjacentHTML('beforeend',currentComposer);assert.ok(findComposer(w.document as any)===null,'two visible marked composers must stop submission');
 }finally{w.happyDOM.close();}
});
test('web result belongs only to the submitted task, excludes reference thumbnails and waits for streaming',()=>{
 const w=doc('<main><form><div id="prompt-textarea" contenteditable="true"></div></form><article><div data-message-author-role="user">[映作任务 abc]<img alt="Generated image" src="https://chatgpt.com/input.png"></div></article><article><div data-message-author-role="assistant"><img alt="Generated image" src="https://chatgpt.com/result.png"></div><button data-testid="copy-turn-action-button"></button></article></main>');try{
  for(const image of w.document.querySelectorAll('img'))Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:1024},naturalHeight:{value:1024}});
  const result=readWebResult(w.document as any,'abc','generate');assert.equal(result?.images[0],'https://chatgpt.com/result.png');assert.equal(result?.images.length,1);assert.equal(readWebResult(w.document as any,'other','generate'),null);
  w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<button data-testid="stop-button"></button>');assert.equal(readWebResult(w.document as any,'abc','generate'),null);
 }finally{w.happyDOM.close();}
});
test('another user turn, ambiguous composer, missing attachments and challenge stop automatic submission',()=>{
 const w=doc('<main><form><div id="prompt-textarea" contenteditable="true"></div><span title="映作-1-abc.png"></span></form><article data-message-author-role="user">[映作任务 abc]</article><article data-message-author-role="assistant">配方<button data-testid="copy-turn-action-button"></button></article><article data-message-author-role="user">别的操作</article></main>');try{
 assert.equal(readWebResult(w.document as any,'abc','reverse'),null);assert.ok(findComposer(w.document as any));assert.equal(hasAttachments(w.document as any,['映作-1-abc.png','映作-2-abc.png']),false);assert.equal(hasAttachments(w.document as any,['映作-1-abc.png']),true);
 w.document.querySelector('main')!.insertAdjacentHTML('beforeend','<textarea id="prompt-textarea"></textarea><iframe src="https://challenges.cloudflare.com/turnstile"></iframe>');assert.equal(findComposer(w.document as any),null);assert.match(webProblem(w.document as any),/验证/);
 }finally{w.happyDOM.close();}
});

test('composer accepts an editable div carrying the existing test marker and resolves its editable child',()=>{
 const w=doc('<main><form><div data-testid="prompt-textarea" role="textbox" contenteditable="true"></div></form></main>');try{
  assert.ok(findComposer(w.document as any)===w.document.querySelector('[contenteditable]'),'the editable div should be selected');
  w.document.querySelector('form')!.innerHTML='<div data-testid="prompt-textarea"><div role="textbox" contenteditable="true"><p><br></p></div></div>';
  assert.ok(findComposer(w.document as any)===w.document.querySelector('[contenteditable]'),'the editable child should be selected');
 }finally{w.happyDOM.close();}
});

test('composer ignores CSS-hidden legacy copies but still refuses two visible editors',()=>{
 const w=doc('<style>.legacy {display:none}.covered {visibility:hidden}</style><main><div class="legacy"><textarea id="prompt-textarea"></textarea></div><form><div id="prompt-textarea" contenteditable="true"></div></form></main>');try{
  const actual=w.document.querySelector('form [contenteditable]');assert.ok(findComposer(w.document as any)===actual,'display:none ancestor should be ignored');
  w.document.querySelector('.legacy')!.className='covered';assert.ok(findComposer(w.document as any)===actual,'visibility:hidden ancestor should be ignored');
  w.document.querySelector('.covered')!.className='';assert.equal(findComposer(w.document as any),null);
 }finally{w.happyDOM.close();}
});

test('composer rejects noneditable markers, disabled inputs and unrelated text boxes',()=>{
 for(const html of [
  '<div id="prompt-textarea">placeholder</div>',
  '<textarea data-testid="prompt-textarea" disabled></textarea>',
  '<textarea data-testid="prompt-textarea" readonly></textarea>',
  '<fieldset disabled><textarea id="prompt-textarea"></textarea></fieldset>',
  '<div id="prompt-textarea" contenteditable="false"></div>',
  '<div id="prompt-textarea" contenteditable="true" aria-readonly="true"></div>'
 ]){
  const w=doc(`<main><form>${html}<div role="textbox" contenteditable="true">unrelated</div></form></main>`);try{
   assert.ok(findComposer(w.document as any)===null,`must not select ${html}`);
  }finally{w.happyDOM.close();}
 }
});

test('nested known markers identify one editor, but multiple editable children remain ambiguous',()=>{
 const w=doc('<main><form><div data-testid="prompt-textarea"><div id="prompt-textarea" contenteditable="plaintext-only"></div></div></form></main>');try{
  assert.ok(findComposer(w.document as any)===w.document.querySelector('[contenteditable]'),'same editor must not be counted twice');
  w.document.querySelector('[data-testid]')!.insertAdjacentHTML('beforeend','<textarea></textarea>');
  assert.ok(findComposer(w.document as any)===null,'multiple editable children must not be guessed');
 }finally{w.happyDOM.close();}
});

test('composer timeout distinguishes missing, hidden, noneditable and ambiguous input without copying page content',()=>{
 for(const [html,reason] of [
  ['<div role="textbox" contenteditable="true">unrelated</div>','未找到'],
  ['<div hidden><textarea id="prompt-textarea"></textarea></div>','不可见'],
  ['<div inert><textarea id="prompt-textarea"></textarea></div>','不可见'],
  ['<textarea id="prompt-textarea" disabled></textarea>','尚不可编辑'],
  ['<textarea id="prompt-textarea"></textarea><div data-testid="prompt-textarea" contenteditable="true"></div>','多个']
 ]){
  const w=doc(`<main><form>${html}</form><p>private conversation</p></main>`);try{
   const problem=composerProblem(w.document as any);assert.ok(problem.includes(reason),problem);assert.match(problem,/本轮未发送/);assert.doesNotMatch(problem,/private conversation|unrelated/);
  }finally{w.happyDOM.close();}
 }
});
