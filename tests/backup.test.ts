import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {unzipSync,zipSync} from 'fflate';
test('backup round trip preserves binary data and character versions',async()=>{
 const a=new Store('a-'+crypto.randomUUID()),b=new Store('b-'+crypto.randomUUID());await a.seed();
 await a.saveAsset({id:'photo',kind:'source',name:'中文原照',mime:'image/png',width:1,height:1,size:3,createdAt:1,favorite:true,tags:[],collection:'test',blob:new Blob(['abc'],{type:'image/png'}),thumb:new Blob(['thumb'],{type:'image/webp'})});
 await a.put('cards',{id:'person',name:'角色',tags:[],description:'',sourceIds:['photo'],mainSourceId:'photo',versions:[],createdAt:1,updatedAt:1});
 const bytes=await exportBackup(a,DEFAULT_PREFS);await importBackup(b,bytes,'copy');assert.equal(await (await b.asset('photo'))!.blob.text(),'abc');assert.equal((await b.get('cards','person'))!.mainSourceId,'photo');
 const again=await importBackup(b,bytes,'copy');assert.equal(again.counts.cards,1);assert.equal((await b.all('cards')).length,2);assert.equal(new Set((await b.all('cards')).map(c=>c.mainSourceId)).size,2);
 await a.close();await b.close();
});
test('corrupt image is rejected before any writes',async()=>{
 const a=new Store('c-'+crypto.randomUUID()),b=new Store('d-'+crypto.randomUUID());await a.seed();
 await a.saveAsset({id:'x',kind:'source',name:'x',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x'],{type:'image/png'}),thumb:new Blob(['t'],{type:'image/webp'})});
 const files=unzipSync(await exportBackup(a,DEFAULT_PREFS));files['images/x.bin']=new Uint8Array([99]);await assert.rejects(()=>importBackup(b,zipSync(files),'copy'),/校验失败/);assert.equal((await b.all('assets')).length,0);await a.close();await b.close();
});
test('unsupported schemas and injected paths fail validation',async()=>{
 await assert.rejects(()=>readBackup(zipSync({'../file':new Uint8Array(1)})),/路径无效/);
 await assert.rejects(()=>readBackup(zipSync({'manifest.json':new TextEncoder().encode('{"format":"portrait-studio","schema":2}')})),/版本1/);
});
test('restored pending jobs retain reconciliation IDs and copied groups get separate IDs',async()=>{
 const a=new Store('e-'+crypto.randomUUID()),b=new Store('f-'+crypto.randomUUID());await a.seed();const job={id:'j',groupId:'group',kind:'generate' as const,status:'generating' as const,stage:'生成中',snapshot:{mode:'prompt' as const,ratio:'1:1' as const,count:1,batch:'variants' as const,prompt:'red sphere',variables:{},preserve:[]},index:0,createdAt:1,updatedAt:1,resultIds:[],nativeId:'remote-1'};await a.put('jobs',job);
 const backup=await exportBackup(a,DEFAULT_PREFS);await importBackup(b,backup,'copy');const copy=(await b.all('jobs'))[0];assert.equal(copy.nativeId,'remote-1');assert.equal(copy.status,'interrupted');assert.notEqual(copy.groupId,'group');await a.close();await b.close();
});

test('modification attachment IDs are checked and remapped in snapshots and quick preferences',async()=>{
 const a=new Store('mods-a-'+crypto.randomUUID()),b=new Store('mods-b-'+crypto.randomUUID());await a.seed();await a.saveAsset({id:'glasses',kind:'source',name:'眼镜参考',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x'],{type:'image/png'}),thumb:new Blob(['t'],{type:'image/webp'})});
 const refs=[{assetId:'glasses',instruction:'使用这副眼镜'}];const snapshot={mode:'prompt' as const,ratio:'1:1' as const,count:1,batch:'variants' as const,prompt:'photo',variables:{},preserve:[],preserveFrom:{identity:[],reference:['背景']},modifications:'加上眼镜',modificationReferences:refs};await a.put('jobs',{id:'edit-job',groupId:'g',kind:'generate',status:'failed',stage:'测试',snapshot,index:0,createdAt:1,updatedAt:1,resultIds:[]});const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.modificationReferences=refs;
 const bytes=await exportBackup(a,prefs);await importBackup(b,bytes,'copy');const again=await importBackup(b,bytes,'copy');const copied=(await b.all('jobs')).find(j=>j.id!=='edit-job')!;assert.notEqual(copied.snapshot.modificationReferences![0].assetId,'glasses');assert.equal(again.prefs.quick.modificationReferences![0].assetId,copied.snapshot.modificationReferences![0].assetId);assert(await b.get('images',copied.snapshot.modificationReferences![0].assetId));
 const files=unzipSync(bytes);const manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));manifest.jobs[0].snapshot.modificationReferences[0].assetId='missing';files['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));await assert.rejects(()=>readBackup(zipSync(files)),/丢失的图片引用/);await a.close();await b.close();
});
