import {test} from 'node:test';import assert from 'node:assert/strict';import {Window} from 'happy-dom';import {build} from 'esbuild';
const code=(await build({entryPoints:['src/content/index.ts'],bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].text;
async function page(options:{trustedTypes?:boolean}={}){
 // Only evaluate this repository's compiled content script. No web content or remote scripts run.
 const w=new Window({url:'https://example.test/gallery',width:1200,height:900,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});const d=w.document;let root:any;let layers:any[]=[];let listener:(m:any)=>void=()=>{};
 const attach=w.Element.prototype.attachShadow;w.Element.prototype.attachShadow=function(options:any){const r=attach.call(this,options);root=r;return r;};
 const calls:any[]=[];Object.assign(w,{chrome:{runtime:{id:'test',getURL:(s:string)=>'chrome-extension://test/'+s,sendMessage:async(message:any)=>{calls.push(JSON.parse(JSON.stringify(message)));return {ok:true,data:{disabled:false,characterName:'人物一',token:'test'}};},onMessage:{addListener:(fn:any)=>listener=fn}}}});
 Object.defineProperty(d,'elementsFromPoint',{value:()=>layers});
 // Simulate a page that rejects string HTML assignments, without weakening its policy.
 const htmlDescriptor=Object.getOwnPropertyDescriptor(w.Element.prototype,'innerHTML')!;
 if(options.trustedTypes)Object.defineProperty(w.Element.prototype,'innerHTML',{configurable:true,get:htmlDescriptor.get,set(){throw new TypeError("This document requires 'TrustedHTML' assignment.");}});
 let startupError:unknown;try{w.eval(code);}catch(error){startupError=error;}finally{if(options.trustedTypes)Object.defineProperty(w.Element.prototype,'innerHTML',htmlDescriptor);}await Promise.resolve();
 const rect=new w.DOMRect(20,20,300,400);
 const img=d.createElement('img');img.src='https://example.test/photo.jpg';img.width=300;img.height=400;img.getBoundingClientRect=()=>rect;d.body.append(img);
 const dispatch=(target:any,stack:any[],type='pointerover',init:Record<string,unknown>={})=>{layers=stack;const e=new w.PointerEvent(type,{bubbles:true,composed:true,clientX:100,clientY:120,...init});target.dispatchEvent(e);
  // Browsers clear an event's path after dispatch; Happy DOM currently retains it.
  Object.defineProperty(e,'composedPath',{value:()=>[]});};
 const settle=()=>new Promise(r=>setTimeout(r,25));
 const point=async(target:any,stack:any[],type='pointerover',init:Record<string,unknown>={})=>{dispatch(target,stack,type,init);await settle();};
 return{w,d,img,root,rect,point,dispatch,settle,startupError,calls,open:()=>listener({portraitStudio:1,event:'open',token:'test'}),close:()=>w.happyDOM.close()};
}
test('hover short controls select preparation without submitting, then confirm and oneclick carry the same selection',async()=>{const p=await page();try{
 await p.point(p.img,[p.img]);const click=async(label:string)=>{const b=p.root.querySelector(`[aria-label="${label}"]`);assert.ok(b,label);const e=new p.w.MouseEvent('click',{bubbles:true});Object.defineProperty(e,'isTrusted',{value:true});b.dispatchEvent(e);await p.settle();};
 assert.deepEqual([...p.root.querySelectorAll('[aria-pressed]')].map((b:any)=>b.textContent),['推','拆','模','线']);
 await click('反推');assert.equal(p.root.querySelector('[aria-label="确认输出"]').disabled,true);assert.equal(p.root.querySelector('[aria-label="一键生成"]').disabled,true);await click('拆解');await click('白模');assert.equal(p.calls.filter(c=>c.op==='content.capture').length,0);
 await click('确认输出');assert.deepEqual(p.calls.find(c=>c.op==='content.capture').outputs,['decompose','white']);assert.equal(p.calls.find(c=>c.op==='content.capture').action,'prepare');
 await p.point(p.img,[p.img]);await click('一键生成');const latest=p.calls.filter(c=>c.op==='content.capture').at(-1);assert.equal(latest.action,'pipeline');assert.deepEqual(latest.outputs,['decompose','white']);
}finally{await p.close();}});
test('strict HTML policy does not prevent hover controls from starting',async()=>{const p=await page({trustedTypes:true});try{assert.equal(p.startupError,undefined);await p.point(p.img,[p.img]);assert.equal(p.root.querySelector('.hover').style.display,'flex');assert.equal(p.root.querySelector('.drag-handle').textContent,'⠿映作工作台拖动移动');}finally{await p.close();}});
test('nested generated image beneath a pointer cover is found at the cursor',async()=>{const p=await page();try{const card=p.d.createElement('button'),wrapper=p.d.createElement('div'),inner=p.d.createElement('div'),cover=p.d.createElement('span');card.append(wrapper,cover);wrapper.append(inner);inner.append(p.img);p.img.style.pointerEvents='none';for(const node of [card,wrapper,inner,cover])node.getBoundingClientRect=()=>p.rect;p.d.body.append(card);await p.point(cover,[cover,card]);assert.equal(p.root.querySelector('.hover').style.display,'flex');await p.point(card,[card],'pointermove',{clientX:350,clientY:500});assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('uploaded 80px image thumbnail has hover controls while tiny icons do not',async()=>{const p=await page();try{p.img.getBoundingClientRect=()=>new p.w.DOMRect(20,20,80,80);await p.point(p.img,[p.img],'pointerover',{clientX:50,clientY:50});assert.equal(p.root.querySelector('.hover').style.display,'flex');p.img.getBoundingClientRect=()=>new p.w.DOMRect(20,20,32,32);await p.point(p.img,[p.img],'pointermove',{clientX:30,clientY:30});assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('a covered neighboring image is never selected outside its rectangle',async()=>{const p=await page();try{const card=p.d.createElement('button'),wrapper=p.d.createElement('div');card.getBoundingClientRect=()=>new p.w.DOMRect(20,20,600,400);wrapper.append(p.img);card.append(wrapper);p.d.body.append(card);await p.point(card,[card],'pointerover',{clientX:500,clientY:120});assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('disabling hover after context invalidation shows refresh guidance without an unhandled rejection',async()=>{const p=await page();try{await p.point(p.img,[p.img]);(p.w as any).chrome.runtime.sendMessage=()=>{throw new Error('Extension context invalidated.');};const click=new p.w.MouseEvent('click',{bubbles:true});Object.defineProperty(click,'isTrusted',{value:true});p.root.querySelector('.hover button:last-child').dispatchEvent(click);await p.settle();assert.match(p.root.textContent,/扩展已更新，请刷新当前网页/);}finally{await p.close();}});
test('normal image hover shows capture controls',async()=>{const p=await page();try{await p.point(p.img,[p.img]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('image hover works through a transparent cover element',async()=>{const p=await page();try{const cover=p.d.createElement('a');p.d.body.append(cover);await p.point(cover,[cover,p.img]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('opening the workbench does not disable other exposed webpage images',async()=>{const p=await page();try{p.open();await p.point(p.img,[p.img]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('CSS background photos can be captured',async()=>{const p=await page();try{const photo=p.d.createElement('div');photo.style.backgroundImage='url("https://example.test/background.webp")';photo.getBoundingClientRect=()=>p.rect;p.d.body.append(photo);await p.point(photo,[photo]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('rendered size determines whether an image is large enough',async()=>{const p=await page();try{p.img.width=40;p.img.height=40;await p.point(p.img,[p.img]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('moving on the same image restores the toolbar after scroll',async()=>{const p=await page();try{await p.point(p.img,[p.img]);p.w.dispatchEvent(new p.w.Event('scroll'));await p.point(p.img,[p.img],'pointermove');assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});
test('image containers with pointer-events disabled on the image still show controls',async()=>{const p=await page();try{const cover=p.d.createElement('div');cover.getBoundingClientRect=()=>p.rect;p.d.body.append(cover);cover.append(p.img);p.img.style.pointerEvents='none';await p.point(cover,[cover]);assert.equal(p.root.querySelector('.hover').style.display,'flex');}finally{await p.close();}});

test('leaving an image for blank page space hides the toolbar',async()=>{const p=await page();try{await p.point(p.img,[p.img]);await p.point(p.d.body,[p.d.body],'pointermove',{clientX:700,clientY:700});assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('leaving the document hides the toolbar without another pointer move',async()=>{const p=await page();try{await p.point(p.img,[p.img]);await p.point(p.img,[],'pointerout',{relatedTarget:null});assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('losing window focus hides the toolbar',async()=>{const p=await page();try{await p.point(p.img,[p.img]);p.w.dispatchEvent(new p.w.Event('blur'));assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('entering the workbench iframe hides the webpage toolbar',async()=>{const p=await page();try{p.open();await p.point(p.img,[p.img]);await p.point(p.root.querySelector('.frame'),[p.root.host]);assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('toolbar buttons remain visible outside the image after the event path expires',async()=>{const p=await page();try{p.img.getBoundingClientRect=()=>new p.w.DOMRect(20,20,120,400);await p.point(p.img,[p.img]);const hover=p.root.querySelector('.hover');await p.point(hover.querySelector('button'),[p.root.host],'pointermove',{clientX:250,clientY:45});assert.equal(hover.style.display,'flex');}finally{await p.close();}});
test('leaving the toolbar itself hides it without another document event',async()=>{const p=await page();try{await p.point(p.img,[p.img]);const hover=p.root.querySelector('.hover');await p.point(hover,[],'pointerleave',{bubbles:false,composed:false,relatedTarget:p.d.body,clientX:700,clientY:700});assert.equal(hover.style.display,'none');}finally{await p.close();}});
test('an image move queued before leaving the window cannot reopen the toolbar',async()=>{const p=await page();try{await p.point(p.img,[p.img]);p.dispatch(p.img,[p.img],'pointermove');p.dispatch(p.img,[],'pointerout',{relatedTarget:null});await p.settle();assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('scroll cancels a pending hover update',async()=>{const p=await page();try{await p.point(p.img,[p.img]);p.dispatch(p.img,[p.img],'pointermove');p.w.dispatchEvent(new p.w.Event('scroll'));await p.settle();assert.equal(p.root.querySelector('.hover').style.display,'none');}finally{await p.close();}});
test('hover adds the selected picture to a reference collection without opening generation',async()=>{
 const p=await page();
 try{
  await p.point(p.img,[p.img]);
  const click=async(b:any)=>{const e=new p.w.MouseEvent('click',{bubbles:true});Object.defineProperty(e,'isTrusted',{value:true});b.dispatchEvent(e);await p.settle();};
  const add=[...p.root.querySelectorAll('.hover button')].find(b=>b.textContent==='添加');
  await click(add);
  assert.equal(add.getAttribute('aria-expanded'),'true');
  const menu=p.root.querySelector('.capture-libraries');
  assert.equal(menu.hidden,false);
  const refs=[...menu.querySelectorAll('button')];
  for(const name of ['样片参考','白模参考','线稿参考','拆解参考','服装参考','光影参考','构图参考'])
   assert.ok(refs.some(b=>b.textContent===name),name);
  assert.equal(p.calls.some(c=>c.op==='content.capture'),false);
  await click(refs.find(b=>b.textContent==='服装参考'));
  const added=p.calls.filter(c=>c.op==='content.capture');
  assert.equal(added.length,1);
  assert.deepEqual([added[0].action,added[0].collection,added[0].url],['add-reference','服装参考',p.img.src]);
  assert.equal(p.calls.some(c=>c.op==='content.showStudio'),false);
  assert.equal(menu.hidden,true);
 }finally{await p.close();}
});
