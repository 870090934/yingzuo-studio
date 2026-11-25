import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {build} from 'esbuild';

async function page({failure=false,embedded=false}={}){
 const code=(await build({stdin:{contents:`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {AssetImage,ImageButton,Modal} from './src/ui/common';import {ImagePreviewProvider} from './src/ui/ImagePreview';function Fixture(){const [selected,setSelected]=useState(true);return <ImagePreviewProvider><Modal title="人物卡" onClose={()=>window.__parentClosed++}><ImageButton className="reference" aria-pressed={selected} onClick={()=>{window.__singles++;setSelected(!selected);}}><AssetImage id="portrait" alt="人物原照"/></ImageButton><ImageButton className="pending" disabled onClick={()=>window.__singles++}><AssetImage id="pending" alt="待确认三视图"/></ImageButton><AssetImage id="source" alt="修改参考图"/><output>{String(selected)}</output></Modal></ImagePreviewProvider>;}createRoot(document.getElementById('root')).render(<Fixture/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'}})).outputFiles[0].text;
 // Execute only repository UI code in memory. All image responses are synthetic.
 const w=new Window({url:'https://extension.test/'+(embedded?'?embedded=1':''),width:1200,height:900,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}}),calls:any[]=[],messages:any[]=[];
 let failed=failure;Object.defineProperty(w,'parent',{value:{postMessage:(message:any)=>messages.push(JSON.parse(JSON.stringify(message)))},configurable:true});
 Object.assign(w,{console,__singles:0,__parentClosed:0,chrome:{runtime:{id:'test',sendMessage:async(message:any)=>{calls.push(message);if(failed&&message.thumbnail===false)return {ok:false,error:'原图暂时无法读取'};return {ok:true,data:{url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+tm1sAAAAASUVORK5CYII='}};}}}});
 w.document.body.innerHTML='<div id="root"></div>';w.eval(code);const settle=(ms=25)=>new Promise(resolve=>setTimeout(resolve,ms));await settle();await settle();
 const query=(selector:string)=>{const element=w.document.querySelector(selector);assert(element,`Missing: ${selector}`);return element as any;};
 const double=async(selector:string)=>{const target=query(selector);for(const detail of [1,2])target.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,detail}));target.dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true,cancelable:true,detail:2}));await settle();await settle();};
 const load=async()=>{const element=query('.image-preview-stage>img');Object.defineProperties(element,{naturalWidth:{configurable:true,value:2400},naturalHeight:{configurable:true,value:1600}});element.dispatchEvent(new w.Event('load'));await settle();};
 return {w,calls,messages,settle,query,double,load,recover:()=>{failed=false;},close:()=>w.happyDOM.close()};
}

test('double-click opens original image without toggling selected character reference or replacing its editor',async()=>{
 const p=await page({embedded:true});try{
  const originalDialog=p.query('.modal');await p.double('.reference img');await p.settle(370);
  assert.equal((p.w as any).__singles,0);assert.equal(p.query('output').textContent,'true');assert.equal(p.query('.modal'),originalDialog);assert.equal(p.query('.image-preview').open,true);
  assert(p.calls.some(call=>call.op==='asset.get'&&call.id==='portrait'&&call.thumbnail===false));assert(!p.calls.some(call=>call.op==='job.create'||call.op==='card.save'));
  assert.deepEqual(p.messages[0],{portraitStudioOverlay:1,action:'preview-open'});
  p.query('.image-preview').dispatchEvent(new p.w.Event('cancel',{cancelable:true}));await p.settle();
  assert.equal(p.w.document.querySelector('.image-preview'),null);assert.equal(originalDialog.open,true);assert.equal((p.w as any).__parentClosed,0);assert.equal(p.w.document.activeElement,p.query('.reference'));
  assert.deepEqual(p.messages.at(-1),{portraitStudioOverlay:1,action:'preview-close'});
 }finally{await p.close();}
});

test('single-click still toggles once; keyboard action is immediate; pending images can be previewed without selecting',async()=>{
 const p=await page();try{
  p.query('.reference img').dispatchEvent(new p.w.MouseEvent('click',{bubbles:true,detail:1}));await p.settle(380);assert.equal(p.query('output').textContent,'false');assert.equal((p.w as any).__singles,1);
  p.query('.reference').click();await p.settle();assert.equal(p.query('output').textContent,'true');assert.equal((p.w as any).__singles,2);
  await p.double('.pending img');assert.equal(p.query('.image-preview').open,true);assert.equal((p.w as any).__singles,2);assert(p.calls.some(call=>call.id==='pending'&&call.thumbnail===false));
 }finally{await p.close();}
});

test('preview initially shows the complete image, then only wheel and drag change its scale and position',async()=>{
 const p=await page();try{
  const reference=p.query('img[alt="修改参考图"]');reference.dispatchEvent(new p.w.KeyboardEvent('keydown',{bubbles:true,key:'Enter'}));await p.settle();await p.load();
  const img=p.query('.image-preview-stage>img'),stage=p.query('.image-preview-stage');assert(Number.parseFloat(img.style.width)<=1200);
  assert.equal(p.w.document.querySelectorAll('.image-preview button').length,1);
  const wheel=new p.w.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-1000});Object.defineProperties(wheel,{clientX:{value:600},clientY:{value:395}});stage.dispatchEvent(wheel);await p.settle();assert(wheel.defaultPrevented);assert(Number.parseFloat(img.style.width)>2400);
  stage.dispatchEvent(new p.w.PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,clientX:300,clientY:300}));stage.dispatchEvent(new p.w.PointerEvent('pointermove',{bubbles:true,pointerId:1,clientX:500,clientY:400}));await p.settle();assert.match(img.style.transform,/translate\(200px, 100px\)/);
  stage.dispatchEvent(new p.w.PointerEvent('pointerup',{bubbles:true,pointerId:1}));const before={width:img.style.width,transform:img.style.transform};stage.dispatchEvent(new p.w.MouseEvent('dblclick',{bubbles:true,detail:2}));await p.settle();assert.deepEqual({width:img.style.width,transform:img.style.transform},before);
  p.query('[aria-label="关闭图片预览"]').click();await p.settle();assert.equal(p.w.document.activeElement,reference);assert.equal(p.w.document.querySelector('.image-preview'),null);
 }finally{await p.close();}
});

test('failed original image shows a retry and stays closable without losing underlying selection',async()=>{
 const p=await page({failure:true});try{
  await p.double('.reference img');assert.match(p.query('.image-preview [role="alert"]').textContent,/原图暂时无法读取/);assert.equal(p.query('.image-preview-stage').classList.contains('ready'),false);
  p.recover();p.query('.image-preview-status button').click();await p.settle();await p.load();assert.equal(p.query('.image-preview-stage').classList.contains('ready'),true);assert.equal(p.query('output').textContent,'true');
  p.query('[aria-label="关闭图片预览"]').click();await p.settle();assert.equal(p.w.document.querySelector('.image-preview'),null);
 }finally{await p.close();}
});
