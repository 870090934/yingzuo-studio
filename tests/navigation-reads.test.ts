import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createNavigationReader} from '../src/background/navigation-view';
import {preferencesWithDefaults} from '../src/background/preferences';
import {Store} from '../src/background/store';

test('导航按页面读取，工作台只按 ID 读取素材且任务索引随写入失效',async t=>{
 const db=new Store(crypto.randomUUID());
 t.after(()=>db.close());
 await db.seed();
 for(const id of ['selected','unrelated']){
  const blob=new Blob(['fixture'],{type:'image/png'});
  await db.saveAsset({id,blob,thumb:blob,name:id,kind:'source',createdAt:1,
   mime:blob.type,width:3,height:4,size:blob.size,tags:[],favorite:false,collection:''});
 }
 const scans:string[]=[];
 const all=db.all.bind(db);
 db.all=table=>{scans.push(table);return all(table);};
 const read=createNavigationReader(db,async()=>({draft:{sourceId:'selected'},prefs:preferencesWithDefaults(undefined)}));
 await read('professional');
 assert.deepEqual(scans,[]);
 const recipes=await read('recipes');
 assert.ok('rows' in recipes&&recipes.rows&&recipes.rows.length>0);
 assert.deepEqual(scans.splice(0),['templates']);
 const initial=await read('workbench');
 assert.ok('workbench' in initial);
 assert.deepEqual(initial.workbench.references[0].images.map(image=>image.id),['selected']);
 assert.equal(initial.workbench.task.count,0);
 assert.deepEqual(scans.splice(0).sort(),['creations','jobs']);
 await read('workbench');
 assert.deepEqual(scans,[]);
 await db.put('jobs',{
  id:'new-job',groupId:'group',index:0,status:'generating',kind:'generate',createdAt:1,updatedAt:1,stage:'执行中',
  snapshot:{provider:'codex',mode:'prompt',ratio:'3:4',batch:'variants',count:1,prompt:'',variables:{},preserve:[]},
  resultIds:[],
 });
 const updated=await read('workbench');
 assert.ok('workbench' in updated);
 assert.equal(updated.workbench.task.current?.id,'new-job');
 assert.deepEqual(scans.splice(0),['jobs']);
 const assets=await read('assets');
 assert.ok('rows' in assets);
 assert.equal(assets.rows?.length,2);
 assert.deepEqual(scans,['assets']);
});
