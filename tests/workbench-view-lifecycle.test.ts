import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Window,type HTMLElement,type HTMLInputElement} from 'happy-dom';

const catalogue=readFileSync(new URL('../src/ui/frontend-first/live-catalogue.js',import.meta.url),'utf8');
const imageUrl='data:image/png;base64,AA==';
const image={id:'hair-result',name:'发型三视图',width:640,height:480,kind:'source',
 createdAt:1,collection:'发型参考',restricted:true,classifiedReferenceCollection:'发型参考',tags:[]};
function workbench(enabled=true,token='first'){
 return {referenceToken:token,people:[],identityEnabled:false,references:[{key:'source',enabled:false,images:[]}],
  otherReferences:[{name:'发型',enabled,images:[image]}],gallery:[],task:{count:0,attention:0}};
}
function fixture(){
 const win=new Window({url:'https://yingzuo.invalid/#workbench',
  settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
 const outbound:Record<string,unknown>[]=[];
 const parent={postMessage(message:Record<string,unknown>){outbound.push(message);}};
 Object.defineProperty(win,'parent',{value:parent});
 let intersect:(target:unknown)=>void=()=>{};
 Object.defineProperty(win,'IntersectionObserver',{value:class{
  constructor(callback:(entries:{target:unknown;isIntersecting:boolean}[])=>void){
   intersect=target=>callback([{target,isIntersecting:true}]);
  }
  observe(){}
  unobserve(){}
  disconnect(){}
 }});
 const resizeListeners=new Map<unknown,()=>void>();
 Object.defineProperty(win,'ResizeObserver',{value:class{
  private target?:unknown;
  constructor(private readonly run:()=>void){}
  observe(target:unknown){this.target=target;resizeListeners.set(target,this.run);}
  disconnect(){resizeListeners.delete(this.target);}
 }});
 win.document.body.innerHTML='<div id="root"><section data-zone="references"></section><section data-zone="works"></section></div>';
 function receive(data:Record<string,unknown>){
  const event=new win.MessageEvent('message',{data,origin:win.location.origin});
  Object.defineProperty(event,'source',{value:parent});win.dispatchEvent(event);
 }
 function messages(type:string){return outbound.filter(message=>message.type===type);}
 function respond(route:string,fields:Record<string,unknown>){
  receive({type:'yingzuo:catalogue-result',route,request:messages('yingzuo:catalogue').at(-1)?.request,...fields});
 }
 function loadImage(){
  const request=messages('yingzuo:catalogue-image').at(-1)?.request;
  assert.ok(request);
  receive({type:'yingzuo:catalogue-image-result',request,url:imageUrl});
 }
 function navigate(route:string){
  win.history.replaceState(null,'','#'+route);
  win.dispatchEvent(new win.Event('hashchange'));
 }
 win.eval(catalogue);
 return {win,receive,messages,respond,loadImage,navigate,intersect:(target:unknown)=>intersect(target),
  resize:(target:unknown)=>resizeListeners.get(target)?.()};
}

test('draft mask acknowledgement preserves thumbnails, focused switch and scroll and uses the new token for queued clicks',async()=>{
 const {win,receive,messages,respond,loadImage}=fixture();
 const doc=win.document;
 try{
  respond('workbench',{workbench:workbench()});loadImage();
  const scroll=doc.querySelector<HTMLElement>('.references-scroll')!;
  const thumb=scroll.querySelector('img[src]')!;
  const toggle=scroll.querySelector<HTMLInputElement>('input[aria-label="发型参与生图"]')!;
  assert.ok(thumb&&toggle);
  scroll.scrollTop=72;toggle.focus();
  const initialReads=messages('yingzuo:catalogue-image').length;
  toggle.click();toggle.click();
  const first=messages('yingzuo:reference-mask').at(-1)!;
  assert.deepEqual(structuredClone(first.action),{key:'other',group:'发型',checked:false});
  receive({type:'yingzuo:reference-mask-result',request:first.request,selection:{baseToken:'first',token:'second',
   identity:false,other:[{name:'发型',enabled:false}]}});
  const second=messages('yingzuo:reference-mask').at(-1)!;
  assert.equal(second.token,'second');
  assert.deepEqual(structuredClone(second.action),{key:'other',group:'发型',checked:true});
  receive({type:'yingzuo:reference-mask-result',request:second.request,selection:{baseToken:'second',token:'last',
   identity:false,other:[{name:'发型',enabled:true}]}});
  receive({type:'yingzuo:draft-changed'});respond('workbench',{workbench:workbench(true,'last')});
  assert.equal(toggle.checked,true);
  assert.equal(toggle.getAttribute('aria-busy'),null);
  assert.equal(doc.activeElement,toggle);
  assert.equal(scroll.scrollTop,72);
  assert.equal(scroll.querySelector('img[src]'),thumb);
  assert.equal(messages('yingzuo:catalogue-image').length,initialReads);
  toggle.click();
  receive({type:'yingzuo:reference-mask-result',request:messages('yingzuo:reference-mask').at(-1)?.request,reconcile:true});
  respond('workbench',{workbench:workbench(true,'external')});
  assert.equal(toggle.checked,true);
  assert.equal(doc.querySelector<HTMLElement>('.yz-reference-status')?.hidden,true);
  assert.equal(scroll.querySelector('img[src]'),thumb);
 }finally{await win.close();}
});

test('warm workbench and asset navigation reuses both DOM surfaces while real catalogue changes still expire protected images',async()=>{
 const {win,receive,messages,respond,loadImage,navigate,intersect,resize}=fixture();
 const doc=win.document;
 try{
  respond('workbench',{workbench:workbench()});loadImage();
  const refScroll=doc.querySelector<HTMLElement>('.references-scroll')!;
  refScroll.scrollTop=53;
  refScroll.dispatchEvent(new win.Event('scroll'));
  const refThumb=refScroll.querySelector('img[src]')!;
  assert.ok(refThumb);

  navigate('assets');respond('assets',{rows:[image]});
  const assetTile=doc.querySelector('[data-work-image="hair-result"]')!;
  assert.ok(assetTile);intersect(assetTile);loadImage();
  const assetThumb=assetTile.querySelector('img[src]')!;
  const grid=doc.querySelector('.yz-works-grid')!;
  const card=doc.querySelector<HTMLElement>('[data-work-row="hair-result"]')!;
  let gridWidth=400;
  Object.defineProperty(grid,'clientWidth',{get:()=>gridWidth});
  Object.defineProperty(card,'getBoundingClientRect',{value:()=>({height:gridWidth?180:0})});
  resize(grid);
  assert.equal(card.style.gridRowEnd,'span 188');
  const assetScroll=doc.querySelector<HTMLElement>('[aria-label="连续浏览图片"]')!;
  assetScroll.scrollTop=137;
  assetScroll.dispatchEvent(new win.Event('scroll'));
  const initialReads=messages('yingzuo:catalogue-image').length;
  const initialViews=messages('yingzuo:catalogue').length;
  receive({type:'yingzuo:draft-changed'});
  assert.equal(messages('yingzuo:catalogue').length,initialViews);

  for(let i=0;i<3;i++){
   navigate('workbench');
   gridWidth=0;resize(grid);
   assert.equal(card.style.gridRowEnd,'span 188');
   assert.equal(doc.querySelector('.references-scroll'),refScroll);
   respond('workbench',{workbench:workbench()});
   navigate('assets');
   gridWidth=400;resize(grid);
   assert.equal(doc.querySelector('[aria-label="连续浏览图片"]'),assetScroll);
   respond('assets',{rows:[image]});
   assert.equal(assetTile.querySelector('img[src]'),assetThumb);
   assert.equal(refScroll.querySelector('img[src]'),refThumb);
   assert.equal(refScroll.scrollTop,53);
   assert.equal(assetScroll.scrollTop,137);
  }
  assert.equal(messages('yingzuo:catalogue-image').length,initialReads);
  receive({type:'yingzuo:catalogue-changed'});
  assert.equal(assetThumb.isConnected,false);
  assert.equal(refThumb.isConnected,false);
  respond('assets',{rows:[]});
  navigate('workbench');respond('workbench',{workbench:workbench()});loadImage();
  assert.ok(doc.querySelector('.references-scroll img[src]'));
 }finally{await win.close();}
});
