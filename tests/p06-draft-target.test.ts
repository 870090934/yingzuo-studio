import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {DraftTargets} from '../src/background/draft-targets';
import {LookDraft,lookDraftId,type Ledger} from '../src/background/look-draft';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {DraftChange,DraftBinding,DraftScope} from '../src/shared/draft-target';
import type {Creation,NativeJob} from '../src/shared/types';

const single={kind:'single'} as const;
const bind=(v:DraftBinding):DraftBinding=>({draftId:v.draftId,draftRevision:v.draftRevision,scope:v.scope});
async function fixture(){
 const db=new Store('p06s1-'+crypto.randomUUID());
 const board=newStoryboard(storyboardPresets[0]);
 const workbench=new LookDraft(db,{get:async()=>({draft:{sourceId:'img',storyboard:board}}),set:async()=>{throw Error('legacy write');}});
 const service=new DraftTargets(db,()=>workbench.initialLedger());
 const blob=new Blob(['synthetic'],{type:'image/png'});
 await db.saveAsset({id:'img',name:'合成',kind:'source',mime:blob.type,width:1,height:1,size:blob.size,createdAt:1,tags:[],collection:'',favorite:false,blob,thumb:blob});
 const create=(name:string,scope:DraftScope=single)=>service.create(crypto.randomUUID(),name,scope,'img');
 async function edit(v:DraftBinding,change:DraftChange,document='window-a'){
  const target=bind(v);const p=await service.preview(target,change,document);
  return service.confirm(target,p.previewId,p.previewDigest,crypto.randomUUID(),document);
 }
 return {db,board,workbench,service,create,edit};
}

test('ED-01/14 同图两稿、双窗 CAS、原号重放和后继撤销保护',async()=>{
 const {db,service,create,edit}=await fixture();
 const a=await create('甲'),b=await create('乙');assert.notEqual(a.draftId,b.draftId);
 const t=bind(await service.read(a,'window-a'));
 await service.read(a,'window-b');const change={kind:'text',text:'逐字\n保留'} as const;
 const [p,q]=await Promise.all([service.preview(t,change,'window-a'),service.preview(t,change,'window-b')]);
 const [left,right]=await Promise.allSettled([service.confirm(t,p.previewId,p.previewDigest,'first','window-a'),service.confirm(t,q.previewId,q.previewDigest,'second','window-b')]);
 assert.equal([left,right].filter(r=>r.status==='fulfilled').length,1);
 const winner=left.status==='fulfilled'?left.value:right.status==='fulfilled'?right.value:assert.fail();
 const winning=winner.operationId==='first'?p:q;
 assert.deepEqual(await service.confirm(t,winning.previewId,winning.previewDigest,winner.operationId,winner.operationId==='first'?'window-a':'window-b'),winner);
 await assert.rejects(service.confirm(t,winning.previewId,'different',winner.operationId,'window-a'),/OPERATION_MISMATCH/);
 assert.deepEqual(await service.check(winner.operationId,b),await service.check('not-observed',b));
 assert.equal((await service.read(b)).text,'');
 const a1=await service.read(a,'window-a');
 const noop=await edit(a1,change);assert.equal(noop.changed,false);assert.equal(noop.draftRevision,1);
 await assert.rejects(edit(a1,{kind:'undo',originalOperationId:noop.operationId}),/UNDO_UNAVAILABLE/);
 const lock=await edit(a1,{kind:'lock',locked:true});
 await assert.rejects(edit(lock,{kind:'undo',originalOperationId:winner.operationId}),/LOCKED/);
 const unlocked=await edit(lock,{kind:'undo',originalOperationId:lock.operationId});
 const undo=await edit(unlocked,{kind:'undo',originalOperationId:winner.operationId});assert.equal((await service.read(a)).text,'');
 await assert.rejects(edit(undo,{kind:'undo',originalOperationId:winner.operationId}),/SUCCESSOR/);
 const locked=await edit(undo,{kind:'lock',locked:true});const manual=await edit(locked,{kind:'text',text:'锁内显式手改'});assert.equal((await service.read(a)).locked,true);
 await assert.rejects(edit(manual,{kind:'undo',originalOperationId:manual.operationId}),/LOCKED/);
 const reopened=await edit(manual,{kind:'lock',locked:false});
 const write1=await edit(reopened,change);const write2=await edit(write1,{kind:'text',text:'other'});const write3=await edit(write2,change);
 await assert.rejects(edit(write3,{kind:'undo',originalOperationId:write1.operationId}),/SUCCESSOR/);
 await db.close();
});

test('ED-20 原号首次查询暂停，离开再返回不能签出任务或修改；同目标重读及原收据重放有效',async()=>{
 const {db,service,create}=await fixture();const a=await create('甲'),b=await create('乙');const target=bind(a);
 let submits=0;
 const result=(id:string):NativeJob=>({id,kind:'reverse',state:'done',stage:'完',createdAt:1,text:'合成'});
 const bridge:JobBridge={upload:async()=>'sha',download:async()=>new Blob(),cancel:async id=>result(id),submit:async id=>{submits++;return result(id);},query:async id=>result(id)};
 const jobs=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS));
 // Pause the first lookup of the exact original operation (before the action sees a missing receipt).
 async function intercept<T>(key:string,start:()=>Promise<T>,visit:()=>Promise<void>){
  const get=db.get.bind(db);let entered!:()=>void,resume!:()=>void;
  const paused=new Promise<void>(r=>entered=r),gate=new Promise<void>(r=>resume=r);
  db.get=async(table,id)=>{if(table==='meta'&&id==='p06:s1:op:'+key){db.get=get;entered();await gate;}return get(table,id);};
  const p=start();await paused;await visit();resume();return p;
 }
 const same=async()=>{await service.read(a,'tab');await service.read(a,'tab');};
 const away=async()=>{await service.read(b,'tab');await service.read(a,'tab');};
 await same();
 await assert.rejects(intercept('old-job',()=>service.reverse(target,'old-job','tab',jobs),away),/SCOPE_MISMATCH/);
 assert.deepEqual(await service.check('old-job',a),{state:'unknown'});assert.equal((await db.all('jobs')).length,0);
 const stale=await service.preview(target,{kind:'text',text:'过期不能写'},'tab');
 await assert.rejects(intercept('old-save',()=>service.confirm(target,stale.previewId,stale.previewDigest,'old-save','tab'),away),/SCOPE_MISMATCH/);
 assert.equal((await service.read(a)).draftRevision,0);
 const accepted=await intercept('new-job',()=>service.reverse(target,'new-job','tab',jobs),same);
 await service.read(b,'tab');assert.deepEqual(await service.reverse(target,'new-job','tab',jobs),accepted);
 await same();const p=await service.preview(target,{kind:'text',text:'真'},'tab');
 const receipt=await intercept('new-save',()=>service.confirm(target,p.previewId,p.previewDigest,'new-save','tab'),same);
 await service.read(b,'tab');assert.deepEqual(await service.confirm(target,p.previewId,p.previewDigest,'new-save','tab'),receipt);
 for(let i=0;i<100&&(await db.get('jobs',accepted.jobId!))?.status!=='done';i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(submits,1);assert.equal((await db.all('jobs')).length,1);await db.close();
});
test('ED-10 权威计划、换序、单镜继承和真实父作品',async()=>{
 const {db,board,service,create,edit}=await fixture();
 const global={kind:'seriesGlobal',planId:board.id,planRevision:board.revision} as const;
 await assert.rejects(create('错版',{...global,planRevision:999}),/SOURCE_STALE/);
 assert.equal(await db.get('meta',lookDraftId),undefined);
 const a=await create('系列',global);await service.read(a,'window-a');
 await edit(a,{kind:'text',text:'通用'});
 const shot=(index:number)=>({...global,kind:'seriesShot' as const,shotId:board.shots[index].id});
 const x=await service.read({...a,scope:shot(0)},'window-a');
 assert.equal(x.text,'通用');assert.equal(x.inherited,true);await edit(x,{kind:'text',text:''});
 const y=await service.read({...a,scope:shot(1)},'window-a');assert.equal(y.text,'通用');
 const yLock=await edit(y,{kind:'lock',locked:true});
 const g=await service.read(a,'window-a');await assert.rejects(edit(g,{kind:'text',text:'不应写'}),/LOCKED/);
 await db.mutate('meta',lookDraftId,row=>{const ledger=row!.value as Ledger;ledger.draft.storyboard={...board,revision:board.revision+1,shots:[...board.shots].reverse()};return row!;});
 await assert.rejects(service.read(yLock),/SOURCE_STALE/);
 const latest={...shot(0),planRevision:board.revision+1};const sorted=await service.read({...a,scope:latest});
 assert.equal(sorted.text,'');assert.equal(sorted.shots.at(-1),board.shots[0].id);
 await assert.rejects(service.read({...a,scope:{...latest,shotId:'missing'}}),/SCOPE_MISMATCH/);
 await assert.rejects(service.read({...a,scope:single}),/SCOPE_MISMATCH/);
 await db.put('creations',{id:'parent',assetId:'img',createdAt:1} as Creation);
 const local={kind:'localEdit',creationId:'parent',baseAssetId:'img'} as const;
 const c=await create('局改',local);await service.read(c,'window-a');
 await assert.rejects(service.read({...c,scope:{...local,creationId:'other'}}),/SCOPE_MISMATCH/);
 await db.remove('images','img');await assert.rejects(service.read(c),/DENIED/);
 await db.close();
});
test('ED-20 换离再回、授权失效、原生事务中断及重开查号',async()=>{
 const {db,service,create}=await fixture();const a=await create('甲'),b=await create('乙');const t=bind(a);
 await service.read(a,'tab');const p=await service.preview(t,{kind:'text',text:'延期'},'tab');
 await service.read(b,'tab');await service.read(a,'tab');
 await assert.rejects(service.confirm(t,p.previewId,p.previewDigest,'stale','tab'),/STALE_PREVIEW/);
 // A slow preview started on A must also expire if the user leaves and returns before it finishes reading.
 const get=db.get.bind(db);let entered!:()=>void,release!:()=>void;
 const paused=new Promise<void>(r=>entered=r),gate=new Promise<void>(r=>release=r);
 db.get=async(table,key)=>{db.get=get;entered();await gate;return get(table,key);};
 const slow=service.preview(t,{kind:'text',text:'旧窗口意图'},'tab');await paused;
 await service.read(b,'tab');await service.read(a,'tab');release();await assert.rejects(slow,/SCOPE_MISMATCH/);
 const q=await service.preview(t,{kind:'text',text:'中断'},'tab');
 const original=IDBObjectStore.prototype.put;let injected=false;
 IDBObjectStore.prototype.put=function(value,...args){
  const r=original.call(this,value,...args);
  if(this.name==='meta'&&value.id==='p06:s1:op:abort')r.addEventListener('success',()=>{injected=true;this.transaction.abort();},{once:true});return r;
 };
 try{await assert.rejects(service.confirm(t,q.previewId,q.previewDigest,'abort','tab'),/DRAFT_TRANSACTION_ROLLED_BACK/);}finally{IDBObjectStore.prototype.put=original;}
 assert.ok(injected);await db.close();assert.deepEqual(await service.check('abort',a),{state:'unknown'});assert.equal((await service.read(a)).draftRevision,0);
 await db.mutate('assets','img',r=>({...r!,deletedAt:2}));
 await assert.rejects(service.confirm(t,q.previewId,q.previewDigest,'revoked','tab'),/DENIED/);
 await assert.rejects(service.check('revoked',a),/DENIED/);await assert.rejects(service.check(a.operationId,a),/DENIED/);
 assert.equal(await db.get('meta','p06:s1:op:revoked'),undefined);await db.close();
});
test('ED-02 原 JobManager 一次提交、同图切稿后原作业回执仅能采用到原稿',async()=>{
 const {db,service,create,edit}=await fixture();await db.seed();
 const a=await create('原稿'),b=await create('同图稿');await service.read(a,'tab');
 let release!:()=>void;const wait=new Promise<void>(r=>release=r);let calls=0;
 const result=(id:string):NativeJob=>({id,kind:'reverse',state:'done',stage:'完成',createdAt:1,text:'合成核验正文'});
 const bridge:JobBridge={upload:async()=>'upload',download:async()=>new Blob(),cancel:async id=>result(id),submit:async id=>{calls++;await wait;return result(id);},query:async id=>result(id)};
 const jobs=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS));
 const r=await service.reverse(bind(a),'reverse-once','tab',jobs);
 await service.read(b,'tab');release();
 for(let n=0;n<200&&(await db.get('jobs',r.jobId!))?.status!=='done';n++)await new Promise(r=>setTimeout(r,10));
 assert.equal(calls,1);assert.deepEqual(await service.reverse(bind(a),'reverse-once','tab',jobs),r);
 assert.equal((await service.read(b)).history.length,0);assert.equal((await service.read(a)).history[0].jobId,r.jobId);
 await assert.rejects(edit(b,{kind:'adopt',jobId:r.jobId!},'tab'),/SOURCE_STALE/);
 await service.read(a,'tab');await edit(a,{kind:'adopt',jobId:r.jobId!},'tab');
 assert.equal((await service.read(a)).text,'合成核验正文');assert.equal((await service.read(b)).text,'');
 const old=await db.get('jobs',r.jobId!);await db.put('jobs',{...old!,id:'old',draftTarget:undefined,draftOperationId:undefined});
 await assert.rejects(edit(await service.read(b,'tab'),{kind:'adopt',jobId:'old'},'tab'),/SOURCE_STALE/);
 await db.close();
});
