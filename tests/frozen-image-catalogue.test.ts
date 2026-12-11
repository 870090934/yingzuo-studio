import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Window} from 'happy-dom';

const catalogue=readFileSync(new URL('../src/ui/frontend-first/live-catalogue.js',import.meta.url),'utf8');

test('workbench restarts incomplete reference thumbnails on a new catalogue response with the same media',async()=>{
  const win=new Window({url:'https://yingzuo.invalid/#workbench',
    settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  const outbound:Record<string,unknown>[]=[];
  const parent={postMessage(message:Record<string,unknown>){outbound.push(message);}};
  Object.defineProperty(win,'parent',{value:parent});
  win.document.body.innerHTML='<div id="root"><section data-zone="references"></section><section data-zone="works"></section></div>';
  const person={id:'portrait',name:'人物照片',width:800,height:600};
  const sample={id:'sample',name:'新采用的样片',width:800,height:600};
  const workbench={people:[{id:'person',name:'测试人物卡',primary:person,count:1}],identityEnabled:true,
    references:[{key:'source',enabled:false,images:[sample]}],otherReferences:[],gallery:[],task:{count:0,attention:0}};
  function receive(data:Record<string,unknown>){
    const event=new win.MessageEvent('message',{data,origin:win.location.origin});
    Object.defineProperty(event,'source',{value:parent});win.dispatchEvent(event);
  }
  function respond(){
    const request=outbound.filter(message=>message.type==='yingzuo:catalogue').at(-1)?.request;
    receive({type:'yingzuo:catalogue-result',route:'workbench',request,workbench});
  }
  const lastImage=(id:string)=>outbound.filter(message=>message.type==='yingzuo:catalogue-image'&&message.id===id).at(-1)?.request;
  try{
    win.eval(catalogue);
    respond();
    const original=[lastImage(person.id),lastImage(sample.id)];
    assert.ok(original.every(Number.isSafeInteger));
    receive({type:'yingzuo:catalogue-changed'});
    // The host drops outstanding image replies from the old catalogue when the refreshed catalogue is issued.
    respond();
    for(const [index,id] of [person.id,sample.id].entries()){
      const request=lastImage(id);
      assert.notEqual(request,original[index],id);
      receive({type:'yingzuo:catalogue-image-result',request:original[index],url:'data:image/png;base64,AA=='});
      const slot=win.document.querySelector('[data-yz-preview-id="'+id+'"]');
      assert.ok(slot);
      assert.equal(slot.querySelector('img'),null);
      receive({type:'yingzuo:catalogue-image-result',request,url:'data:image/png;base64,AA=='});
      assert.ok(slot.querySelector('img[src]'));
    }
    const count=outbound.filter(message=>message.type==='yingzuo:catalogue-image').length;
    receive({type:'yingzuo:catalogue-changed'});
    respond();
    assert.equal(outbound.filter(message=>message.type==='yingzuo:catalogue-image').length,count);
    assert.equal(win.document.querySelectorAll('.yz-live-reference img[src]').length,2);
    const current={id:'job-progress',stage:'初始阶段',updatedAt:1,progress:{value:10,label:'约 10%'}};
    const next=outbound.filter(message=>message.type==='yingzuo:catalogue').at(-1)?.request;
    receive({type:'yingzuo:catalogue-result',route:'workbench',request:next,workbench:{...workbench,task:{count:1,current}}});
    const action=win.document.querySelector('button[title="查看当前任务"]');
    const earlier=outbound.length;
    receive({type:'yingzuo:job-stage',update:{id:current.id,stage:'更新阶段',updatedAt:2},progress:{value:30,label:'约 30%'}});
    assert.equal(win.document.querySelector('button[title="查看当前任务"]'),action);
    assert.equal(action?.textContent,'更新阶段');
    assert.equal(outbound.length,earlier);
    assert.equal(win.document.querySelectorAll('.yz-live-reference img[src]').length,2);
  }finally{await win.close();}
});

test('image catalogue reconciles metadata and filter membership without rebuilding loaded cards',async()=>{
  const win=new Window({url:'https://yingzuo.invalid/#assets',
    settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  const outbound:Record<string,unknown>[]=[];
  const parent={postMessage(message:Record<string,unknown>){outbound.push(message);}};
  let intersect:(target:Element)=>void=()=>{};
  Object.defineProperty(win,'parent',{value:parent});
  Object.defineProperty(win,'IntersectionObserver',{value:class{
    constructor(callback:(entries:{target:Element;isIntersecting:boolean}[])=>void){
      intersect=target=>callback([{target,isIntersecting:true}]);
    }
    observe(){}
    unobserve(){}
    disconnect(){}
  }});
  const asset=(id:string,name:string,createdAt:number)=>({
    id,name,createdAt,kind:'result',width:640,height:480,size:1024,tags:[],favorite:true,deleted:false,restricted:false,
  });
  const first=asset('first','第一张',2),second=asset('second','第二张',1);
  function receive(data:Record<string,unknown>){
    const event=new win.MessageEvent('message',{data,origin:win.location.origin});
    Object.defineProperty(event,'source',{value:parent});
    win.dispatchEvent(event);
  }
  function respond(rows:Record<string,unknown>[]){
    const request=outbound.filter(item=>item.type==='yingzuo:catalogue').at(-1)?.request;
    receive({type:'yingzuo:catalogue-result',route:'assets',request,rows});
  }
  function image(id:string){
    const target=win.document.querySelector('[data-work-image="'+id+'"]');
    assert.ok(target);
    intersect(target as unknown as Element);
    const request=outbound.filter(item=>item.type==='yingzuo:catalogue-image'&&item.id===id).at(-1)?.request;
    receive({type:'yingzuo:catalogue-image-result',request,url:'data:image/png;base64,AA=='});
    const loaded=target.querySelector('img[src]');
    assert.ok(loaded);
    return loaded;
  }
  function findButton(label:string){
    const button=[...win.document.querySelectorAll('button')]
      .find(item=>item.textContent===label||item.getAttribute('aria-label')===label);
    assert.ok(button,label);
    return button;
  }
  try{
    win.eval(catalogue);
    respond([first,second]);
    const grid=win.document.querySelector('.yz-works-grid');
    const inspector=win.document.querySelector('[data-yz-work-inspector]');
    const originalFirst=image(first.id),originalSecond=image(second.id);
    const heart=findButton('取消收藏 第一张');
    heart.focus();
    heart.click();
    const favorite=outbound.at(-1);
    assert.equal(favorite?.type,'yingzuo:asset-favorite');
    assert.equal(favorite?.favorite,false);
    receive({type:'yingzuo:catalogue-changed'});
    respond([{...first,favorite:false,collection:'近期作品',tags:['合成']},second]);
    receive({type:'yingzuo:asset-favorite-result',request:favorite?.request});
    assert.equal(win.document.querySelector('.yz-works-grid'),grid);
    assert.equal(win.document.querySelector('[data-yz-work-inspector]'),inspector);
    assert.ok(originalFirst.isConnected&&originalSecond.isConnected);
    assert.equal(win.document.activeElement,heart);
    assert.equal(findButton('收藏 第一张'),heart);
    assert.equal(heart.getAttribute('aria-pressed'),'false');
    assert.ok(findButton('近期作品'));

    findButton('我的收藏').click();
    const filteredSecond=image(second.id);
    receive({type:'yingzuo:catalogue-changed'});
    respond([first,second]);
    assert.ok(filteredSecond.isConnected);
    assert.ok(win.document.querySelector('[data-work-row="first"]'));
    receive({type:'yingzuo:catalogue-changed'});
    respond([{...first,favorite:false},second]);
    assert.ok(filteredSecond.isConnected);
    assert.equal(win.document.querySelector('[data-work-row="first"]'),null);
  }finally{
    await win.close();
  }
});
