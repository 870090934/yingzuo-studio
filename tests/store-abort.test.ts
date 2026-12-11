import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Store} from '../src/background/store';

test('an interrupted ordinary write reports the rollback and leaves the same input available to retry',async t=>{
 const store=new Store('ordinary-abort-'+crypto.randomUUID());
 t.after(()=>store.close());
 const put=IDBObjectStore.prototype.put;
 const hook=t.mock.method(IDBObjectStore.prototype,'put',function(this:IDBObjectStore,value:unknown){
  const request=put.call(this,value);
  if(this.name==='images'){
   const transaction=this.transaction;
   request.addEventListener('success',()=>transaction.abort(),{once:true});
  }
  return request;
 });
 const ops=[{table:'images' as const,value:{id:'photo',blob:new Blob(['original'])}},
  {table:'meta' as const,value:{id:'receipt',value:'accepted'}}];
 await assert.rejects(store.write(ops),/资料库事务中断/);
 assert.equal(await store.get('images','photo'),undefined);
 assert.equal(await store.get('meta','receipt'),undefined);
 hook.mock.restore();
 await store.write(ops);
 assert.equal(await (await store.get('images','photo'))?.blob.text(),'original');
 assert.equal((await store.get('meta','receipt'))?.value,'accepted');
});
