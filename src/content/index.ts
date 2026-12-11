import {FloatingWorkbench} from './overlay';
import type {PreparationKind} from '../shared/types';
import {capturedReferenceLibraries} from '../shared/reference-capture';
(() => {
 if((globalThis as any).__portraitStudioLoaded)return;(globalThis as any).__portraitStudioLoaded=true;
 const host=document.createElement('div');host.style.cssText='all:initial;position:fixed;z-index:2147483646;left:0;top:0;pointer-events:none';document.documentElement.append(host);const root=host.attachShadow({mode:'closed'});
 const style=document.createElement('style');style.textContent=`*{box-sizing:border-box}.hover{position:fixed;display:none;gap:5px;padding:6px;background:#fff;border:1px solid #e8dce2;border-radius:12px;box-shadow:0 8px 28px #2b12292b;pointer-events:auto;font:12px 'Microsoft YaHei',sans-serif}.hover button{border:0;border-radius:7px;padding:8px 10px;background:#f5f2f3;color:#3b2735;font:inherit;cursor:pointer;white-space:nowrap}.hover button.hot{background:#ef386b;color:white}.hover button:disabled{opacity:.55}.toast{position:fixed;bottom:26px;left:50vw;transform:translateX(-50%);max-width:80vw;padding:12px 18px;background:#332b35;color:white;border-radius:12px;font:13px 'Microsoft YaHei',sans-serif;pointer-events:none}.capture{position:fixed;inset:0;background:#20152733;cursor:crosshair;pointer-events:auto;touch-action:none}.selection{position:absolute;border:2px solid #ef386b;box-shadow:0 0 0 9999px #20152755;background:transparent}.hint{position:absolute;top:18px;left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:10px;background:#fff;color:#332b35;font:14px 'Microsoft YaHei',sans-serif}`;root.append(style);
 const hover=document.createElement('div');hover.className='hover';hover.style.zIndex='2';root.append(hover);let image:{element:Element;url:string;name:string}|undefined;let disabled=false;let characterName='未选择人物';let activeCapture=false;
 type PointerSample={clientX:number;clientY:number;path:EventTarget[]};
 let hoverTick=0;let pendingPointer:PointerSample|undefined;
 function cancelHoverUpdate(){if(hoverTick)cancelAnimationFrame(hoverTick);hoverTick=0;pendingPointer=undefined;}
 function hideHover(){cancelHoverUpdate();image=undefined;closeLibraryMenu();hover.style.display='none';}
 const staleMessage='扩展已更新，请刷新当前网页后重新打开映作';
 const rpc=async(op:string,args:Record<string,unknown>={})=>{try{if(!chrome.runtime?.id)throw new Error(staleMessage);const r=await chrome.runtime.sendMessage({portraitStudio:1,op,...args});if(!r?.ok)throw new Error(r?.error||'请求失败，请刷新网页后重试');return r.data;}catch(reason){const message=reason&&typeof reason==='object'&&'message' in reason?String(reason.message):String(reason);throw new Error(/extension context invalidated|context.*invalidated/i.test(message)?staleMessage:message);}};
 const toast=(text:string)=>{const el=document.createElement('div');el.className='toast';el.textContent=text;root.append(el);setTimeout(()=>el.remove(),4500);};
 const floating=new FloatingWorkbench(root,rpc,toast,hideHover);
 const show=(token?:string,overlay?:any)=>floating.show(token,overlay);
 let outputs:PreparationKind[]=['reverse'];let selectionDirty=false;
 async function refreshSettings(){try{const s=await rpc('content.settings');disabled=s.disabled;characterName=s.characterName;renderReferenceChoices(s.referenceLibraries);quick.title=`按勾选加工后，结合${characterName==='未选择人物'?'当前参考':`「${characterName}」`}自动生成`;if(!selectionDirty&&Array.isArray(s.outputs))outputs=(['reverse','decompose','white','sketch'] as PreparationKind[]).filter(kind=>s.outputs.includes(kind));syncChoices();if(disabled)hideHover();floating.apply(s.overlay);}catch{}}
 const button=(text:string,action:(e:MouseEvent)=>void,hot=false,parent:HTMLElement=hover)=>{const b=document.createElement('button');b.textContent=text;b.type='button';if(hot)b.className='hot';b.addEventListener('click',e=>{if(e.isTrusted){e.preventDefault();e.stopPropagation();action(e);}});parent.append(b);return b;};
 let captureInFlight=false;
 async function capture(action:'prepare'|'pipeline'|'collect'|'add-reference',collection?:string){
  const selected=image;if(!selected?.url||captureInFlight)return;const url=selected.url;
  captureInFlight=true;closeLibraryMenu();for(const b of hover.querySelectorAll('button'))b.disabled=true;
  const selectedOutputs=[...outputs];
  try{let dataUrl:string|undefined;if(url.startsWith('data:'))dataUrl=url;else if(url.startsWith('blob:')){const blob=await(await fetch(url)).blob();if(blob.size>20*1024*1024)throw new Error('图片超过20MB，请使用截图');dataUrl=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result as string);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});}
   await rpc('content.capture',{url,dataUrl,name:selected.name||'网页样片',action,
    ...(collection?{collection}:{}),outputs:selectedOutputs,workbenchAvailable:floating.workbenchAvailable});
   if(action==='collect')toast('已收藏到素材库');
   else if(action==='add-reference')toast('已收录到「'+collection+'」');
   else await rpc('content.showStudio');
  }catch(e){toast((e as Error).message);}finally{captureInFlight=false;for(const b of hover.querySelectorAll('button'))b.disabled=false;syncChoices();}
 }
 const choices=new Map<PreparationKind,HTMLButtonElement>();
 for(const [kind,short,label] of [['reverse','推','反推'],['decompose','拆','拆解'],['white','模','白模'],['sketch','线','姿态线稿']] as const){const b=button(short,()=>{selectionDirty=true;outputs=outputs.includes(kind)?outputs.filter(v=>v!==kind):(['reverse','decompose','white','sketch'] as PreparationKind[]).filter(v=>v===kind||outputs.includes(v));syncChoices();});b.setAttribute('aria-label',label);b.title=`${label} · ${kind==='reverse'?'输出提示词':'输出参考图'}，勾选后确认`;b.className='choice';choices.set(kind,b);}
 const confirm=button('确认输出',()=>void capture('prepare'));confirm.setAttribute('aria-label','确认输出');confirm.title='只输出勾选的反推、拆解、白模或线稿';
 const quick=button('一键生成',()=>void capture('pipeline'),true);quick.setAttribute('aria-label','一键生成');
 button('收藏',()=>void capture('collect'));
 const addReference=button('添加',()=>{
  if(!image)return;
  if(!libraryMenu.hidden){closeLibraryMenu();return;}
  libraryMenu.hidden=false;
  addReference.setAttribute('aria-expanded','true');
  const bottom=hover.getBoundingClientRect().bottom;
  libraryMenu.classList.toggle('above',bottom+libraryMenu.offsetHeight>innerHeight-8&&
   hover.getBoundingClientRect().top>libraryMenu.offsetHeight);
 });
 addReference.setAttribute('aria-expanded','false');
 addReference.setAttribute('aria-controls','yz-capture-libraries');
 addReference.title='收录到指定参考库';
 const libraryMenu=document.createElement('div');libraryMenu.id='yz-capture-libraries';
 libraryMenu.className='capture-libraries';libraryMenu.hidden=true;
 libraryMenu.setAttribute('role','group');libraryMenu.setAttribute('aria-label','选择要收录的参考类型');
 let collectionSignature='';
 function renderReferenceChoices(value:unknown){
  const names=Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'&&item.length<=40):capturedReferenceLibraries();
  const signature=JSON.stringify(names);
  if(signature===collectionSignature)return;
  collectionSignature=signature;
  libraryMenu.replaceChildren();
  for(const collection of names)button(collection,()=>void capture('add-reference',collection),false,libraryMenu);
 }
 renderReferenceChoices(undefined);
 hover.append(libraryMenu);
 function closeLibraryMenu(){libraryMenu.hidden=true;addReference.setAttribute('aria-expanded','false');}
 hover.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!libraryMenu.hidden){event.stopPropagation();closeLibraryMenu();addReference.focus();}
 });
 button('×',()=>{void rpc('content.disable').then(()=>{disabled=true;hideHover();toast('本站图片入口已关闭，可在工作台设置中恢复');}).catch(reason=>toast(reason.message));});
 function syncChoices(){for(const [kind,b] of choices)b.setAttribute('aria-pressed',String(outputs.includes(kind)));confirm.disabled=quick.disabled=captureInFlight||!outputs.length;quick.title=outputs.length?'按勾选的输出制作参考，再自动生成成片':'先勾选推、拆、模或线';}
 const choiceStyle=document.createElement('style');choiceStyle.textContent='.hover{flex-wrap:wrap;max-width:calc(100vw - 16px)}.hover .choice{min-width:30px;padding:8px;border:1px solid transparent}.hover .choice[aria-pressed="true"]{color:#d92c60;background:#fff0f5;border-color:#f6a4bf}.hover button:focus-visible{outline:2px solid #d92c60;outline-offset:1px}.capture-libraries{position:absolute;z-index:3;top:100%;right:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;padding:8px;background:white;border:1px solid #e8dce2;border-radius:10px;box-shadow:0 8px 28px #2b12292b;max-height:55vh;overflow:auto}.capture-libraries[hidden]{display:none}.capture-libraries.above{top:auto;bottom:100%}.capture-libraries button{text-align:left}.capture-libraries button:hover{color:#d92c60;background:#fff0f5}';root.append(choiceStyle);syncChoices();
 function pickImage(e:PointerSample){
  const candidates=[...e.path.filter((x):x is Element=>x instanceof Element),...document.elementsFromPoint(e.clientX,e.clientY)];const seen=new Set<Element>();
  for(const element of candidates){if(seen.has(element)||element===host||element===document.body||element===document.documentElement)continue;seen.add(element);const rect=element.getBoundingClientRect();if(rect.width<64||rect.height<64||e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)continue;
   // Generated images can sit several wrappers below a hit-tested cover. Every
   // descendant is still checked against the cursor before it can be selected.
   if(!(element instanceof HTMLImageElement))candidates.push(...element.querySelectorAll('img'));
   let url='',name='网页样片';if(element instanceof HTMLImageElement){url=element.currentSrc||element.src;name=element.alt.slice(0,120)||name;}else{const value=getComputedStyle(element).backgroundImage;const match=/url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)/i.exec(value);url=match?.[1]||match?.[2]||match?.[3]||'';name=element.getAttribute('aria-label')?.slice(0,120)||name;}
   if(url&&/^(https?:|data:image\/|blob:)/i.test(url))return {element,url,name};
  }
 }
 function updateHover(e:PointerSample){
  if(disabled||activeCapture||!host.isConnected)return;
  const selected=pickImage(e);if(!selected){hideHover();return;}image=selected;
  const rect=selected.element.getBoundingClientRect();hover.style.display='flex';const bounds=hover.getBoundingClientRect();hover.style.left=`${Math.max(8,Math.min(innerWidth-bounds.width-8,rect.left+8))}px`;hover.style.top=`${Math.max(8,Math.min(innerHeight-bounds.height-8,rect.top+8))}px`;
 }
 function trackPointer(e:PointerEvent,defer=false){
  // Event paths expire after dispatch. Keep a synchronous sample, never the Event.
  const sample={clientX:e.clientX,clientY:e.clientY,path:e.composedPath()};
  if(sample.path.includes(host)){cancelHoverUpdate();return;}
  if(!defer){cancelHoverUpdate();updateHover(sample);return;}
  pendingPointer=sample;if(!hoverTick)hoverTick=requestAnimationFrame(()=>{hoverTick=0;const latest=pendingPointer;pendingPointer=undefined;if(latest)updateHover(latest);});
 }
 document.addEventListener('pointerover',e=>trackPointer(e),true);
 document.addEventListener('pointermove',e=>trackPointer(e,true),true);
 // Closed-shadow events look like the same host outside. Distinguish our toolbar
 // from the workbench inside the root, including buttons overhanging a small photo.
 const insideRoot=(e:Event)=>{if(e.composedPath().includes(hover))cancelHoverUpdate();else hideHover();};
 root.addEventListener('pointerover',insideRoot,true);root.addEventListener('pointermove',insideRoot,true);
 hover.addEventListener('pointerleave',hideHover);
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget)hideHover();},true);
 document.addEventListener('pointercancel',hideHover,true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hideHover();});
 window.addEventListener('blur',hideHover);
 window.addEventListener('scroll',hideHover,{passive:true,capture:true});
 document.addEventListener('pointerdown',e=>{if(e.target!==host)hideHover();},true);
 async function screenshot(){
  if(activeCapture)return;activeCapture=true;floating.setCapturing(true);hideHover();
  const overlay=document.createElement('div');overlay.className='capture';const hint=document.createElement('div');hint.className='hint';hint.textContent='拖动选取图片区域 · Esc 取消';overlay.append(hint);root.append(overlay);let start:{x:number;y:number}|undefined;let box:HTMLDivElement|undefined;
  const cleanup=()=>{activeCapture=false;overlay.remove();document.removeEventListener('keydown',escape,true);floating.setCapturing(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cleanup();}};document.addEventListener('keydown',escape,true);
  overlay.addEventListener('pointerdown',e=>{if(!e.isTrusted||e.button!==0)return;start={x:e.clientX,y:e.clientY};overlay.setPointerCapture(e.pointerId);hint.hidden=true;box=document.createElement('div');box.className='selection';overlay.append(box);});
  overlay.addEventListener('pointermove',e=>{if(!start||!box)return;Object.assign(box.style,{left:`${Math.min(start.x,e.clientX)}px`,top:`${Math.min(start.y,e.clientY)}px`,width:`${Math.abs(e.clientX-start.x)}px`,height:`${Math.abs(e.clientY-start.y)}px`});});
  overlay.addEventListener('pointerup',async e=>{if(!start)return;const rect={x:Math.max(0,Math.min(start.x,e.clientX)),y:Math.max(0,Math.min(start.y,e.clientY)),width:Math.abs(e.clientX-start.x),height:Math.abs(e.clientY-start.y)};rect.width=Math.min(rect.width,innerWidth-rect.x);rect.height=Math.min(rect.height,innerHeight-rect.y);overlay.remove();document.removeEventListener('keydown',escape,true);if(rect.width<8||rect.height<8){cleanup();return;}try{await new Promise(r=>setTimeout(r,160));await rpc('content.screenshot',{rect,viewportWidth:innerWidth,viewportHeight:innerHeight});await rpc('content.showStudio');}catch(err){toast((err as Error).message);}finally{activeCapture=false;floating.setCapturing(false);}});
 }
 chrome.runtime.onMessage.addListener(m=>{if(m?.portraitStudio!==1)return;if(m.event==='open')show(m.token,m.overlay);if(m.event==='close')floating.minimize();if(m.event==='overlay')floating.apply(m.overlay);if(m.event==='screenshot')void screenshot();if(m.event==='settings')void refreshSettings();});
 window.addEventListener('focus',()=>void refreshSettings());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshSettings();});void refreshSettings();
})();
