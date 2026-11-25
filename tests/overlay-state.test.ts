import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OverlayStateStore} from '../src/background/overlay';
import {overlayGeometry,normalizedPosition} from '../src/shared/overlay';
import {DraftStore} from '../src/background/draft';

function area(){const data:Record<string,any>={};return {data,get:async(key:string)=>({[key]:structuredClone(data[key])}),set:async(value:Record<string,unknown>)=>{Object.assign(data,structuredClone(value));}};}
test('floating mode and positions survive new tabs, separate windows and service worker restart',async()=>{
 const local=area(),session=area();let store=new OverlayStateStore(local,session);
 assert.equal((await store.get(1)).enabled,false);
 await store.update(1,{enabled:true,mode:'expanded',launcher:{x:.2,y:.8}});
 assert.equal((await store.get(1)).mode,'expanded');
 assert.equal((await store.get(2)).mode,'expanded');
 await store.update(1,{mode:'minimized'});
 assert.equal((await store.get(2)).mode,'expanded','first inherited window state is independent of later writes');
 await store.update(1,{mode:'expanded'});
 await store.update(2,{mode:'minimized'});
 assert.equal((await store.get(1)).mode,'expanded');assert.equal((await store.get(2)).mode,'minimized');
 store=new OverlayStateStore(local,session);assert.deepEqual((await store.get(1)).launcher,{x:.2,y:.8});
 assert.equal((await store.get(3)).mode,'minimized');
});
test('simultaneous layout updates keep both controls and ignore unsupported fields',async()=>{
 const local=area(),session=area(),store=new OverlayStateStore(local,session);
 await Promise.all([store.update(4,{launcher:{x:.3,y:.4}}),store.update(4,{panel:{x:.6,y:.7}})]);
 const result=await store.get(4);assert.deepEqual(result.launcher,{x:.3,y:.4});assert.deepEqual(result.panel,{x:.6,y:.7});
 await assert.rejects(store.update(4,{mode:'eval'} as any));
 await assert.rejects(store.update(4,{panel:{x:Infinity,y:1}}));
 assert.equal('command' in await store.update(4,{command:'arbitrary'} as any),false);
});
test('compact panel and launcher stay visible on small viewports and invalid coordinates',()=>{
 const panel=overlayGeometry('panel',{x:1,y:0},1200,900);assert.equal(panel.width,440);assert.equal(panel.height,800);assert.equal(panel.left,752);
 const small=overlayGeometry('panel',{x:5,y:-7},320,460);assert.equal(small.left,8);assert.equal(small.top,8);assert.equal(small.width,304);assert.equal(small.height,444);
 const button=overlayGeometry('launcher',{x:1,y:1},320,460);assert.equal(button.left,256);assert.equal(button.top,396);
 assert.deepEqual(normalizedPosition('launcher',-100,10000,320,460),{x:0,y:1});
});
test('stale tab cannot overwrite a new draft and parallel saves compare atomically',async()=>{
 const local=area(),drafts=new DraftStore(local);await drafts.save({sourceId:'one',prompt:'initial'});
 const results=await Promise.all([drafts.save({sourceId:'one',prompt:'first'},{sourceId:'one',prompt:'initial'}),drafts.save({sourceId:'one',prompt:'stale'},{sourceId:'one',prompt:'initial'})]);
 assert.deepEqual(results.map(r=>r.saved),[true,false]);assert.equal(results[1].draft.prompt,'first');
 const selected=await drafts.save({sourceId:'two'});assert.equal(selected.saved,true);
 assert.equal((await drafts.save({sourceId:'one',prompt:'late blur'},{sourceId:'one',prompt:'first'})).saved,false);
 assert.equal(local.data.draft.sourceId,'two');
});

test('wide layout is stored independently of minimized mode and survives restart',async()=>{
 const local=area(),session=area();let store=new OverlayStateStore(local,session);
 assert.equal((await store.get(1)).layout,'compact');await store.update(1,{enabled:true,mode:'expanded',layout:'wide'});await store.update(1,{mode:'minimized'});
 store=new OverlayStateStore(local,session);assert.equal((await store.get(1)).layout,'wide');await store.update(1,{mode:'expanded'});assert.equal((await store.get(1)).layout,'wide');
 await assert.rejects(store.update(1,{layout:'unknown'} as any));
});
