import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DraftExecution,type ExecChoice} from '../src/background/draft-execution';
import {DraftTargets} from '../src/background/draft-targets';
import {LookDraft,lookDraftId} from '../src/background/look-draft';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {executionDigest} from '../src/shared/p06-execution';
import {executionImageGuard} from '../src/background/p06-dispatch';
import {readExecutionEvidence} from '../src/background/p06-history';
import {historyFields,type ExecutionAdapter} from '../src/background/p06-execution-adapter';
import type {NativeJob} from '../src/shared/types';
import samples from '../collaboration/experience/packages/p06-draft/host/wire-examples.json';

test('raw-v1 is wire compatible and preserves absence, false, order and empty strings',async()=>{
 const b=(samples.find(i=>i.id==='prepare-ticket')?.value as any)?.result?.basis;
 assert.ok(b);assert.equal(await executionDigest('raw-v1',b.selection.request),b.requestDigest);
 assert.notEqual(await executionDigest('raw-v1',{}),await executionDigest('raw-v1',{source:false}));
 assert.notEqual(await executionDigest('raw-v1',[null,'']),await executionDigest('raw-v1',['',null]));
});
async function setup(){
 const db=new Store('p06-ex-'+crypto.randomUUID()),prefs=structuredClone(DEFAULT_PREFS);
 await db.seed();
 const blob=new Blob(['synthetic'],{type:'image/png'});
 await db.saveAsset({id:'img',kind:'source',name:'合成',mime:blob.type,width:1,height:1,size:blob.size,createdAt:1,tags:[],collection:'',favorite:false,blob,thumb:blob});
 const draft={sourceId:'img',inputs:{source:true,identity:false,recipe:true,decompose:false,white:false}};
 const work=new LookDraft(db,{get:async()=>({draft,prefs}),set:async()=>{}});
 await db.put('meta',{id:lookDraftId,value:await work.initialLedger()});
 const requests:NativeJob[]=[];
 const bridge:JobBridge={upload:async()=>'image',download:async()=>blob,cancel:async id=>({id,kind:'generate',state:'cancelled',stage:'',createdAt:0}),
  submit:async(id,kind,prompt,refs)=>{const j:NativeJob={id,kind,state:'done',stage:'',createdAt:0,text:'合成反推',inputRoles:refs};requests.push(j);return j;},
  query:async id=>requests.find(j=>j.id===id)!};
 const policy:ExecutionAdapter={domain:'mock',revision:1,bridge,model:s=>'local-'+s,allow:()=>true,
  history:()=>({fields:historyFields,ordinal:true,count:true,role:true,coverage:true,evidenceRef:true,images:()=>true})};
 const targets=new DraftTargets(db,()=>work.initialLedger(),policy);
 const created=await targets.create('new','合成',{kind:'single'},'img');
 const doc='test-tab',visit=()=>targets.capture(doc);
 const {draftId,scope,draftRevision}=await targets.read(created,doc);const old={draftId,scope,draftRevision};
 const p=await targets.preview(old,{kind:'text',text:'合成微光'},doc);
 const changed=await targets.confirm(old,p.previewId,p.previewDigest,'text',doc);
 const target={draftId:changed.draftId,scope:changed.scope,draftRevision:changed.draftRevision};
 const jobs=new JobManager(db,bridge,async()=>prefs,undefined,undefined,policy);
 const ex=new DraftExecution(db,targets,jobs,policy);
 async function preview(id:string,choice:ExecChoice={action:'generate',outputs:[],shotIds:[]}){
  const selection=await ex.describe(target,choice,doc,visit());
  const i={operationId:id,draftId:target.draftId,scope:target.scope,expectedRevision:target.draftRevision,action:choice.action,selection};
  const r=await ex.preview(i,doc,visit(),choice.controls);assert.ok(r.dispatchable);return {i,key:r.basis.key};
 }
 return {ex,db,doc,target,targets,jobs,preview,visit,requests,policy};
}
test('same target revision with changed ratio or changed source bytes cannot consume a ticket',async()=>{
 const {ex,db,doc,preview,visit}=await setup();
 const {i,key}=await preview('ratio');
 await assert.rejects(ex.submit({...i,selection:{...i.selection,request:{...i.selection.request,ratio:'1:1'}}},key,doc,visit()),/STALE_PREFLIGHT/);
 const row=(await db.get('images','img'))!;await db.put('images',{...row,blob:new Blob(['replacement'])});
 await assert.rejects(ex.submit(i,key,doc,visit()),/STALE_PREFLIGHT/);
 assert.deepEqual(await db.all('jobs'),[]);
});
test('receipt commits with the queue, replay creates no second job, preparation runs only its selected stage',async()=>{
 const {ex,db,doc,preview,visit,requests,target,policy}=await setup();
 const {i,key}=await preview('reverse-only',{action:'prepare',outputs:['reverse'],shotIds:[]});
 const r=await ex.submit(i,key,doc,visit());
 assert.deepEqual(await ex.submit(i,key,doc,visit()),r);assert.equal(r.jobIds.length,1);
 for(let n=0;n<100&&(await db.get('jobs',r.jobIds[0]))?.status!=='done';n++)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(requests.length,1);assert.equal(requests[0].kind,'reverse');
 assert.deepEqual(await ex.check('reverse-only',target,doc,visit()),{state:'recorded',receipt:r});
 const projected=await readExecutionEvidence(db,policy,{jobId:r.jobIds[0],fields:['sentText','sentImages']});
 assert.equal(projected.fields.sentImages.state,'known');
 const mismatch=await readExecutionEvidence(db,policy,{jobId:r.jobIds[0],attemptId:'wrong',fields:['sentText']});
 assert.equal(mismatch.fields.sentText.state,'unrecorded');
});
test('receipt reads use current history rights and retain the original execution revision',async()=>{
 const {ex,db,doc,targets,jobs,preview,visit,target,policy}=await setup();
 const original=await preview('confirmed',{action:'prepare',outputs:['reverse'],shotIds:[]});
 const receipt=await ex.submit(original.i,original.key,doc,visit());
 const updatedPolicy={...policy,revision:2};
 const updated=new DraftExecution(db,targets,jobs,updatedPolicy);
 assert.deepEqual(await updated.check('confirmed',target,doc,visit()),{state:'recorded',receipt});
 assert.deepEqual(await updated.submit(original.i,original.key,doc,visit()),receipt);
 const restricted=new DraftExecution(db,targets,jobs,{...updatedPolicy,history:()=>undefined});
 assert.deepEqual(await restricted.check('confirmed',target,doc,visit()),{state:'unknown'});
 assert.equal((await db.all('jobs')).length,1);
});
test('a completed preparation reverse can be explicitly adopted only by its original draft',async()=>{
 const {ex,db,doc,target,targets,preview,visit,policy}=await setup();
 const ticket=await preview('capture',{action:'prepare',outputs:['reverse'],shotIds:[]});
 const receipt=await ex.submit(ticket.i,ticket.key,doc,visit());
 const [jobId]=receipt.jobIds;
 for(let n=0;n<100&&(await db.get('jobs',jobId))?.status!=='done';n++)await new Promise(resolve=>setTimeout(resolve,10));
 const other=await targets.create('other','乙',{kind:'single'},'img');
 const neighbor=await targets.read(other,doc);
 await assert.rejects(targets.preview({draftId:neighbor.draftId,draftRevision:neighbor.draftRevision,scope:neighbor.scope},{kind:'adopt',jobId},doc),/SOURCE_STALE/);
 assert.equal((await targets.read(target,doc)).text,'合成微光');
 const plan=await targets.preview(target,{kind:'adopt',jobId},doc);
 const history=policy.history;
 policy.history=()=>undefined;
 await assert.rejects(targets.confirm(target,plan.previewId,plan.previewDigest,'withheld',doc),/DENIED/);
 policy.history=history;
 const fresh=await targets.preview(target,{kind:'adopt',jobId},doc);
 await targets.confirm(target,fresh.previewId,fresh.previewDigest,'accepted',doc);
 assert.equal((await targets.read(target,doc)).text,'合成反推');
});
test('completing an independent creation during a single-shot confirmation preserves the valid intent',async()=>{
 const {ex,db,doc,preview,visit}=await setup();
 const {i,key}=await preview('single-reference',{action:'prepare',outputs:['reverse'],shotIds:[]});
 const write=db.write.bind(db);
 let added=false;
 db.write=async(ops,opts)=>{
  if(!added&&ops.some(op=>op.table==='jobs')){
   added=true;
   await write([{table:'creations',value:{id:'other-work',assetId:'other-image',jobId:'another-job'}},
    {table:'templates',value:{id:'unrelated-template',version:1}},
    {table:'cards',value:{id:'unrelated-card',updatedAt:1}}]);
  }
  return write(ops,opts);
 };
 assert.equal((await ex.submit(i,key,doc,visit())).jobIds.length,1);
 assert.equal(added,true);
});
test('a selected recipe updated during enqueue still invalidates the confirmation',async()=>{
 const {ex,db,doc,preview,visit}=await setup();
 const {i,key}=await preview('selected-recipe',{action:'prepare',outputs:['reverse'],shotIds:[]});
 const template=await db.get('templates',i.selection.request.reverseTemplateId!);
 assert.ok(template);
 const write=db.write.bind(db);
 let replaced=false;
 db.write=async(ops,opts)=>{
  if(!replaced&&ops.some(op=>op.table==='jobs')){
   replaced=true;
   await write([{table:'templates',value:{...template,version:template.version+1}}]);
  }
  return write(ops,opts);
 };
 await assert.rejects(ex.submit(i,key,doc,visit()),/STALE_PREFLIGHT/);
 assert.equal(replaced,true);
 assert.equal((await db.all('jobs')).length,0);
});
test('canceling the preview invalidates the host ticket and leaves the queue empty',async()=>{
 const {ex,db,doc,preview,visit}=await setup();
 const {i,key}=await preview('cancel');ex.cancel(i.operationId,key,doc);
 await assert.rejects(ex.submit(i,key,doc,visit()),/STALE_PREFLIGHT/);
 assert.equal((await db.all('jobs')).length,0);
});
test('a later preflight in the same document supersedes a different pending operation',async()=>{
 const {ex,doc,preview,visit}=await setup();
 const first=await preview('older'),second=await preview('newer');
 await assert.rejects(ex.submit(first.i,first.key,doc,visit()),/STALE_PREFLIGHT/);
 ex.cancel(first.i.operationId,first.key,doc);
 assert.equal((await ex.submit(second.i,second.key,doc,visit())).jobIds.length,1);
});
test('authority changed during an asynchronous row comparison rolls back all writes',async()=>{
 const db=new Store('late-authority-'+crypto.randomUUID());
 let permitted=true,started!:()=>void,resume!:()=>void;
 const entered=new Promise<void>(r=>started=r),held=new Promise<void>(r=>resume=r);
 const work=db.write([{table:'meta',id:'authority',verifyContent:async()=>{started();await held;}},
  {table:'meta',value:{id:'receipt',value:1},beforeCommit:()=>{if(!permitted)throw Error('DENIED');}}],true);
 await entered;permitted=false;resume();await assert.rejects(work,/DENIED/);
 assert.equal(await db.get('meta','receipt'),undefined);await db.close();
});
test('in-transaction byte mismatch rolls back the receipt and the job',async()=>{
 const {db}=await setup();
 await assert.rejects(db.write([executionImageGuard('img','wrong'),{table:'meta',value:{id:'must-rollback',value:1}}],true),/SOURCE_STALE/);
 assert.equal(await db.get('meta','must-rollback'),undefined);
});
