import {outputUrl,webMarker} from '../shared/web-task';
export const normalized=(text:string)=>text.replace(/[\s\u200b]+/g,'');
function rendered(element:Element,includeTransparent=false):boolean{
 if(element.closest('[hidden],[aria-hidden="true"],[inert]'))return false;
 const view=element.ownerDocument.defaultView;if(!view)return false;
 for(let node:Element|null=element;node;node=node.parentElement){
  const style=view.getComputedStyle(node);
  if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||style.contentVisibility==='hidden'||!includeTransparent&&style.opacity==='0')return false;
 }
 return true;
}
function visible(element:Element):boolean{return rendered(element);}
function editable(element:HTMLElement):boolean{
 if(!visible(element)||element.closest('[aria-disabled="true"],[aria-readonly="true"]'))return false;
 if(element.tagName==='TEXTAREA')return !element.matches(':disabled')&&!element.closest('fieldset[disabled]')&&!(element as HTMLTextAreaElement).readOnly;
 const value=element.getAttribute('contenteditable')?.toLowerCase();
 return value===''||value==='true'||value==='plaintext-only';
}
function inspectComposer(doc:Document){
 // Resolve only known composer markers, never unrelated text boxes elsewhere on the page.
 const markers=[...doc.querySelectorAll<HTMLElement>('#prompt-textarea,[data-testid="prompt-textarea"],[data-composer-markdown][role="textbox"]')];
 const shown=markers.filter(visible),candidates=new Set<HTMLElement>();
 for(const marker of shown){
  if(editable(marker))candidates.add(marker);
  else for(const child of marker.querySelectorAll<HTMLElement>('textarea,[contenteditable]'))if(editable(child))candidates.add(child);
 }
 return {markers:markers.length,shown:shown.length,candidates:[...candidates]};
}
export function findComposer(doc:Document):HTMLElement|null{const {candidates}=inspectComposer(doc);return candidates.length===1?candidates[0]:null;}
export function composerProblem(doc:Document):string{
 const state=inspectComposer(doc);
 const reason=state.candidates.length>1?'检测到多个可编辑的 ChatGPT 输入框':!state.markers?'未找到 ChatGPT 输入框':!state.shown?'ChatGPT 输入框当前不可见':!state.candidates.length?'ChatGPT 输入框尚不可编辑':'未能及时确认 ChatGPT 输入框';
 return `${reason}；本轮未发送，请打开任务网页检查`;
}
const SEND='button[data-testid="send-button"],button[aria-label="Send prompt"],button[aria-label="Send message"],button[aria-label="发送提示"],button[aria-label="发送提示词"],button[aria-label="发送消息"],button[aria-label="发送"]';
const MESSAGE='[data-message-author-role],h4[data-conversation-role]';
export function composerScope(doc:Document):HTMLElement|null{
 const editor=findComposer(doc);if(!editor)return null;
 const form=editor.closest('form');if(form&&!form.querySelector(MESSAGE))return form;
 for(let node=editor.parentElement;node&&node!==doc.body&&node.tagName!=='MAIN';node=node.parentElement){
  if(node.querySelector(MESSAGE))break;
  if(node.querySelector(SEND+',button[aria-label="开始语音"],button[aria-label="Start voice mode"],input[type="file"]'))return node;
 }
 return editor.parentElement?.tagName==='MAIN'?null:editor.parentElement;
}
export function uploadInputs(doc:Document,file:Pick<File,'name'|'type'>):HTMLInputElement[]{
 const editor=findComposer(doc),scope=composerScope(doc);if(!editor||!scope)return [];
 const form=editor.closest('form'),candidates=new Set(scope.querySelectorAll<HTMLInputElement>('input[type="file"]'));
 // A picker may live outside the form subtree, but only an explicit form association proves ownership.
 if(form)for(const input of doc.querySelectorAll<HTMLInputElement>('input[type="file"][form]'))if(input.form===form)candidates.add(input);
 const matching=[...candidates].filter(input=>{
  if(input.hasAttribute('capture')||input.disabled||input.matches(':disabled')||input.closest('fieldset[disabled],[inert]')||input.getAttribute('aria-disabled')==='true')return false;
  if(input.form&&input.form!==form)return false;
  if(input.hasAttribute('form')&&(!form||input.getAttribute('form')!==form.id||doc.getElementById(form.id)!==form))return false;
  const accepts=input.accept.toLowerCase().split(',').map(value=>value.trim()).filter(Boolean),name=file.name.toLowerCase(),mime=file.type.toLowerCase();
  return !accepts.length||accepts.some(value=>value.startsWith('.')?name.endsWith(value):value===mime||value==='image/*'&&mime.startsWith('image/'));
 });
 // The current composer has camera, media, photo and generic-file controls together.
 // Prefer its explicitly named image-only picker; never guess among duplicate controls.
 const photos=form?.hasAttribute('data-chatgpt-composer')?matching.filter(input=>input.multiple&&input.accept.trim().toLowerCase()==='image/*'&&['添加照片','Add photos'].includes(input.getAttribute('aria-label')??'')):[];
 return photos.length?photos:matching;
}
export function sendButton(doc:Document):HTMLButtonElement|null{const scope=composerScope(doc);if(!scope)return null;const buttons=[...scope.querySelectorAll<HTMLButtonElement>(SEND)].filter(visible);return buttons.length===1?buttons[0]:null;}
export function stopButton(doc:Document){return [...doc.querySelectorAll<HTMLButtonElement>('main button[data-testid="stop-button"],main button[aria-label="Stop generating"],main button[aria-label="停止生成"],main button[aria-label="停止"]')].find(visible)??null;}
function messages(doc:Document,role:'user'|'assistant'):HTMLElement[]{
 const nodes=[...doc.querySelectorAll<HTMLElement>(`main [data-message-author-role="${role}"]`)];
 for(const heading of doc.querySelectorAll<HTMLElement>(`main h4[data-conversation-role="${role}"]`)){
  if(nodes.some(node=>node.contains(heading)))continue;
  const turn=heading.closest('[data-talvt-turn-state]');let node=heading.parentElement;
  if(!turn||!node||node===turn)continue;
  // New turns group user attachments and assistant output together. Keep the largest
  // single-message subtree, stopping BEFORE the shared parent to avoid harvesting inputs.
  if(node.querySelectorAll(MESSAGE).length!==1)continue;
  while(node.parentElement&&node.parentElement!==turn&&node.parentElement.querySelectorAll(MESSAGE).length===1)node=node.parentElement;
  nodes.push(node);
 }
 return nodes.sort((a,b)=>a===b?0:a.compareDocumentPosition(b)&4?-1:1);
}
export function userTurns(doc:Document){return messages(doc,'user');}
function knownUsers(doc:Document,users:HTMLElement[]){return [...doc.querySelectorAll('main h4[data-conversation-role="user"]')].every(heading=>users.some(user=>user.contains(heading)));}
function completedTurn(node:Element){const turn=node.closest('[data-talvt-turn-state]');return !turn||turn.getAttribute('data-talvt-turn-state')==='complete';}
export function taskTurn(doc:Document,id:string):HTMLElement|null{const users=userTurns(doc),matches=users.filter(node=>node.textContent?.includes(webMarker(id)));return knownUsers(doc,users)&&matches.length===1&&matches[0]===users.at(-1)?matches[0]:null;}
export function historyReady(doc:Document,previousTaskId?:string):boolean{
 if(stopButton(doc))return false;
 const users=userTurns(doc);if(!knownUsers(doc,users))return false;
 const previous=previousTaskId?taskTurn(doc,previousTaskId):null;
 return previousTaskId?!!previous&&completedTurn(previous):users.length===0;
}
/** Local-only baseline for FIRST use of an explicitly selected existing conversation.
 * Never substitutes for the previous task marker after this room has submitted a task. */
export function existingHistorySnapshot(doc:Document):string|undefined{
 const users=userTurns(doc),assistants=messages(doc,'assistant'),last=users.at(-1);
 if(!last||!knownUsers(doc,users)||stopButton(doc))return;
 if(!assistants.some(node=>Boolean(last.compareDocumentPosition(node)&4)))return;
 const all=[...users,...assistants];
 if(all.some(node=>!completedTurn(node)||node.querySelector('[data-is-streaming="true"],[aria-busy="true"],[role="progressbar"]')))return;
 // Use message identity/content rather than DOM object identity: attachment uploads may re-render history.
 return JSON.stringify(all.map(node=>[node.closest('[data-turn-key]')?.getAttribute('data-turn-key')??'',node.textContent??'',
  [...node.querySelectorAll('img')].map(image=>image.currentSrc||image.src)]));
}
function attachmentLabels(doc:Document){
 const editor=findComposer(doc),scope=composerScope(doc);if(!scope||!editor)return '';
 const labels=[...scope.querySelectorAll('[title],[aria-label],[alt]')].filter(e=>!editor.contains(e)&&!e.contains(editor)&&visible(e)).map(e=>[e.getAttribute('title'),e.getAttribute('aria-label'),e.getAttribute('alt')].join(' '));
 const walker=doc.createTreeWalker(scope,4);let node:Node|null;
 while((node=walker.nextNode()))if(node.parentElement&&!editor.contains(node)&&visible(node.parentElement))labels.push(node.textContent??'');
 return labels.join('\n');
}
export function hasAttachments(doc:Document,names:string[]){const labels=attachmentLabels(doc);return !!composerScope(doc)&&names.every(name=>labels.includes(name));}
export function attachmentRemoveButtons(doc:Document):HTMLButtonElement[]{
 const scope=composerScope(doc),editor=findComposer(doc);if(!scope||!editor)return [];
 // Some attachment buttons become opaque only on hover. Still require an explicit
 // attachment-removal label inside the current composer, never a generic close icon.
 return [...scope.querySelectorAll<HTMLButtonElement>('button[aria-label]')].filter(button=>
  !editor.contains(button)&&rendered(button,true)&&/^(Remove (?:file|attachment|image)(?:\s|$)|(?:移除|删除)(?:文件|附件|图片))/i.test(button.getAttribute('aria-label')??''));
}
export function attachmentState(doc:Document){
 const scope=composerScope(doc),editor=findComposer(doc);
 const images=scope?[...scope.querySelectorAll<HTMLImageElement>('img')].filter(e=>!editor?.contains(e)&&visible(e)):[];
 const labels=attachmentLabels(doc);
 return {
  images,signatures:images.map(image=>image.currentSrc||image.src),
  loaded:images.every(image=>image.complete&&image.naturalWidth>0&&image.naturalHeight>0),
  busy:!!scope&&[...scope.querySelectorAll('[role="progressbar"],[aria-busy="true"]')].some(visible),
  present:images.length>0||/\.(?:png|jpe?g|webp|gif|pdf|avif)(?:\s|$)/i.test(labels)||attachmentRemoveButtons(doc).length>0
 };
}
export function webProblem(doc:Document):string{
 if(doc.querySelector('iframe[src*="challenges.cloudflare.com"],iframe[src*="recaptcha"],input[name="cf-turnstile-response"]'))return 'ChatGPT 要求完成网页验证，请在任务网页处理后核对';
 if(!findComposer(doc)&&[...doc.querySelectorAll('button,a')].some(e=>/^(Log in|Sign in|登录)$/.test(e.textContent?.trim()??'')))return '请先在这个 Chrome 中登录 ChatGPT，再重试';
 const alerts=[...doc.querySelectorAll('[role="alert"]')].filter(visible).map(e=>e.textContent).join('\n');
 if(/limit|quota|too many|try again later|达到.*限|次数|额度|稍后重试|upload failed|上传失败/i.test(alerts))return 'ChatGPT 网页提示：'+alerts.trim().slice(0,300);
 return '';
}
const COPY='[data-testid="copy-turn-action-button"],button[aria-label="Copy"],button[aria-label="复制"]';
function hasReplyCompletion(user:HTMLElement,assistant:HTMLElement,scope:HTMLElement):boolean{
 if(scope.querySelector(COPY))return true;
 // The current grouped layout places its action row AFTER both message bodies.
 // Use it only as completion evidence; never widen the text/image harvest to the
 // shared turn, which also contains the user's reference images and prompt.
 const group=assistant.closest<HTMLElement>('[data-talvt-turn-state="complete"]');
 if(!group?.contains(user)||group.querySelectorAll(MESSAGE).length!==2)return false;
 // A grouped turn can also have a user action row. Count only rows owned by
 // this assistant reply, so that the user's controls cannot mask its footer.
 const actions=[...group.querySelectorAll<HTMLElement>('.turn-action-controls')].filter(row=>
  row.closest('[data-talvt-turn-state]')===group&&!row.querySelector(MESSAGE)
  &&!user.contains(row)&&!assistant.contains(row)&&Boolean(assistant.compareDocumentPosition(row)&4)
  &&!!row.querySelector(COPY));
 return actions.length===1;
}
/** Only the assistant turn following this task's exact user marker can be harvested. */
export function readWebResult(doc:Document,id:string,kind:'reverse'|'generate'):{text:string;images:string[]}|null{
 const user=taskTurn(doc,id);if(!user||stopButton(doc)||!completedTurn(user))return null;
 const assistants=messages(doc,'assistant').filter(node=>Boolean(user.compareDocumentPosition(node)&4));if(!assistants.length||assistants.some(node=>!completedTurn(node)))return null;
 const turns=[...new Set(assistants.map(assistant=>{
  const article=assistant.closest('article');return article&&article.querySelectorAll(MESSAGE).length===1?article:assistant;
 }))];
 if(turns.some(turn=>turn.querySelector('[data-is-streaming="true"],[aria-busy="true"],[role="progressbar"]')))return null;
 const pictures=turns.flatMap(turn=>[...turn.querySelectorAll<HTMLImageElement>('img')]);
 const images=pictures.filter(image=>image.complete&&image.naturalWidth>=256&&image.naturalHeight>=256&&(/generated|生成|已创建/i.test(image.alt)||!!image.closest('[data-testid="image-generation-result"],[data-testid="image-output"]'))).map(image=>{
  // Prefer a real download link attached to this result. Never invent a sandbox path or private endpoint.
  const original=image.closest<HTMLAnchorElement>('a[download],a[aria-label="Download"],a[aria-label="下载图片"],a[aria-label="下载原图"]');
  return original&&outputUrl(original.href)?original.href:image.currentSrc||image.src;
 }).filter(outputUrl);
 if(kind==='generate')return images.length?{text:'',images:[...new Set(images)]}:null;
 const text=assistants.map(assistant=>{
  const copy=assistant.cloneNode(true) as HTMLElement;
  for(const chrome of copy.querySelectorAll('h4[data-conversation-role],button'))chrome.remove();
  return copy.innerText?.trim()||copy.textContent?.trim()||'';
 }).filter(Boolean).join('\n\n');
 // A still-loading or unrecognized large image must not be mistaken for a text-only answer.
 if(pictures.some(image=>image.naturalWidth>=256||/generated|生成|已创建/i.test(image.alt)))return null;
 return text&&hasReplyCompletion(user,assistants.at(-1)!,turns.at(-1)!)?{text,images:[]}:null;
}
