import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Store} from '../src/background/store';
import {JobManager} from '../src/background/jobs';
import type {NativeClient} from '../src/background/native';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {snapshotReferences} from '../src/shared/domain';
import {validateRequest} from '../native/protocol';
import {exportBackup,importBackup} from '../src/background/backup';
import type {Creation} from '../src/shared/types';

for(const variant of [{mode:'prompt',operation:'create',attachments:97},{mode:'reference',operation:'create',attachments:96},{mode:'reference',operation:'edit',attachments:98}] as const)test(`${variant.operation} ${variant.mode} forwards all 99 image bytes in order and retains an upstream rejection`,async()=>{
 const db=new Store('visual-99-'+crypto.randomUUID()),restored=new Store('visual-restored-'+crypto.randomUUID());await db.seed();
 const modifications=Array.from({length:variant.attachments},(_,i)=>({assetId:'detail-'+i,instruction:'细节 '+i}));
 for(const id of ['sample','result','face','portrait',...modifications.map(r=>r.assetId)])await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:id.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id]),thumb:new Blob(['thumb'])});
 await db.put('cards',{id:'person',name:'旧人物',description:'',tags:[],sourceIds:['face'],mainSourceId:'face',versions:[{id:'v',assetId:'portrait',confirmed:true,createdAt:1}],createdAt:1,updatedAt:1});
 const parent:Creation={id:'parent',assetId:'result',jobId:'old',createdAt:1,prompt:'保留原有场景',actualReferenceIds:['sample','face','portrait'],snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'旧配方',sourceId:'sample',initialSourceId:'sample',identity:{cardId:'person',name:'旧人物',description:'',referenceIds:['face','portrait']},variables:{},preserve:[]}};await db.put('creations',parent);
 const bytes=new Map<string,string>(),calls:any[]=[];const rejection='上游图片数量限制：该模型拒绝了 99 张输入（模拟）';
 const bridge={upload:async(blob:Blob)=>{const text=await blob.text(),key=createHash('sha256').update(text).digest('hex');bytes.set(key,text);return key;},submit:async(...args:any[])=>{validateRequest({id:'test',op:'submit',jobId:args[0],kind:args[1],prompt:args[2],images:args[3],ratio:args[4]});calls.push(args);return{};},query:async()=>({state:'failed',error:rejection})} as unknown as NativeClient;
 try{
  const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [job]=await manager.create({kind:'generate',parentCreationId:'parent',mode:variant.mode,operation:variant.operation,prompt:'新画面',modifications:'本次修改',modificationReferences:modifications});
  for(let i=0;i<100;i++){if((await db.get('jobs',job.id))?.status==='failed')break;await new Promise(r=>setTimeout(r,10));}
  const saved=await db.get('jobs',job.id);assert.equal(saved?.status,'failed');assert.equal(saved?.error,rejection);assert.equal(calls.length,1);
  const actual=calls[0][3].map((image:{key:string})=>bytes.get(image.key));assert.equal(actual.length,99);assert.deepEqual(actual,snapshotReferences(job.snapshot));assert.equal(actual.at(-1),'detail-'+(variant.attachments-1));assert.equal(actual.includes('sample'),false);assert.equal(actual.includes('result'),variant.mode==='reference');assert.equal(actual.includes('face'),variant.operation!=='edit');
  const zip=await exportBackup(db,DEFAULT_PREFS);await importBackup(restored,zip,'copy');const restoredJob=(await restored.all('jobs'))[0];assert.deepEqual(restoredJob.snapshot.modificationReferences,modifications);assert.equal(snapshotReferences(restoredJob.snapshot).length,99);
 }finally{await db.close();await restored.close();}
});
