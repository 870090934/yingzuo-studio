// A real LookWriter on an isolated IndexedDB. Source r1 produces the receipt and backup before candidate code sees either.
import 'fake-indexeddb/auto';
import {guardCases,staleGenerationCAS} from './guard-cases.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Store} from '../../../src/background/store.ts';
import {LookDraft} from '../../../src/background/look-draft.ts';
import {LookWriter} from '../../../src/background/look-write.ts';
import {planLookGeneration,verifyFrozenSend,frozenImageBlobs} from '../../../src/background/look-generation.ts';
import {importBackup} from '../../../src/background/backup.ts';
const base='81fd564dfb815d5b5f3ecb886a67d74540bf3383';
const path=resolve('dist','b-e-r1',base);
mkdirSync(path,{recursive:true});
execFileSync('git',['archive','--format=tar','--output',join(path,'base.tar'),base,'src']);
execFileSync('tar',['-xf',join(path,'base.tar'),'-C',path]);
const old=async file=>import(pathToFileURL(join(path,'src',file+'.ts')).href);
const {LookWriter:R1Writer}=await old('background/look-write');
const {LookDraft:R1Draft}=await old('background/look-draft');
const {Store:R1Store}=await old('background/store');
const {exportBackup}=await old('background/backup');
const {planLookGeneration:planR1}=await old('background/look-generation');
const {DEFAULT_PREFS}=await old('shared/defaults');
const result=[];
for(const mode of (process.argv.includes('--both')?['full','short']:['full']))
for(const id of ['PL-F07-01','PL-F07-02','PS25','PS37','PS43','PS31']){
  const db=new R1Store('be-source-'+mode+'-'+id), restored=new Store('be-after-'+mode+'-'+id);
  try{
    const prefs=structuredClone(DEFAULT_PREFS);
    Object.assign(prefs.quick,{characterId:'character',ratio:'1:1',count:1,batch:'variants',mode:'prompt'});
    const legacy={prefs,draft:{prompt:'本镜保留左手持握与六角胸针。',inputs:{identity:true,source:false,recipe:true,white:false,decompose:false}},colorRevision:'original'};
    const local={get:async()=>structuredClone(legacy),set:async()=>{throw Error('Unexpected legacy write');}};
    await db.put('cards',{id:'character',name:'合成测试人物',createdAt:1,updatedAt:2,versions:[],tags:[],description:'',sourceIds:['ref'],mainSourceId:'ref'});
    const blob=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOor68HAAL+AX66JXAlAAAAAElFTkSuQmCC','base64')],{type:'image/png'});
    await db.saveAsset({id:'ref',kind:'portrait',name:'合成测试像素',mime:'image/png',width:1,height:1,size:blob.size,createdAt:1,collection:'',favorite:false,tags:[],blob,thumb:blob});
    const r1=new R1Draft(db,local), oldWriter=new R1Writer(r1);
    const directory=await oldWriter.open(), look=directory.looks.find(l=>l.id===id);
    const args={creationKey:directory.creationKey,look:{id,revision:look.revision},mode,picked:[]};
    const offered=await oldWriter.inspect(args);
    const row=offered.differences.find(r=>r.owner==='image_quality'&&r.source==='selection'&&!r.reason);
    assert.ok(row,'image-quality difference '+id);
    const confirmed=await oldWriter.inspect({...args,picked:[row.id]});
    assert.ok(confirmed.approval,JSON.stringify(confirmed.stopReason));
    const applied=await oldWriter.dispatch({creationKey:args.creationKey,action:'apply',approval:confirmed.approval,requestId:'apply-'+id});
    assert.equal(applied.state,'applied');
    const state=await r1.current(),request={kind:'generate',inputs:state.draft.inputs,prompt:state.draft.prompt};
    const original=await planR1(r1,request);
    assert.ok(original?.preview.frozen.selectedText.includes(legacy.draft.prompt));
    await db.put('jobs',{id:'old-job',groupId:'old-job',kind:'generate',status:'failed',stage:'synthetic',snapshot:original.snapshot,index:0,createdAt:1,updatedAt:1,resultIds:[]});
    const bytes=await exportBackup(db,prefs);
    await importBackup(restored,bytes,'keep',true);
    // A restart reopens the same persisted workbench; archive import has separate restore semantics.
    const reopened=new Store('be-source-'+mode+'-'+id);
    const repo=new LookDraft(reopened,local),writer=new LookWriter(repo),dir=await writer.open();
    const current=dir.looks.find(l=>l.id===id);
    const stale=await writer.inspect(args);
    const fresh=await writer.inspect({...args,look:{id,revision:current.revision}});
    const job=await restored.get('jobs','old-job'), frozen=original.preview.frozen;
    assert.deepEqual(JSON.parse(JSON.stringify(job.snapshot)),JSON.parse(JSON.stringify(original.snapshot)));
    await verifyFrozenSend(job.snapshot,frozen.selectedText);
    const restoredWriter=new LookWriter(new LookDraft(restored,local));
    const restoredReceipt=(await restoredWriter.history(args.creationKey)).receipts.find(r=>r.id===applied.receiptId);
    assert.equal(restoredReceipt.canUndo,false);
    const pictures=await frozenImageBlobs(restored,frozen);
    assert.equal(pictures.length,1);assert.deepEqual(frozen.attachments.map(a=>a.asset.id),['ref']);
    assert.deepEqual(Buffer.from(await pictures[0].arrayBuffer()),Buffer.from(await blob.arrayBuffer()));
    assert.deepEqual(fresh.stopReason,undefined);
    if(id!=='PS31')assert.equal(stale.approval,undefined);
    const negatives=(id!=='PS31'&&(process.argv.includes('--both')||id==='PL-F07-01'))?await guardCases({db:reopened,repo,writer,request,receiptId:applied.receiptId,oldApproval:confirmed.approval}):[];
    let active,concurrency='not-reached';
    try{
      const now=await planLookGeneration(repo,request);
      assert.ok(now);assert.equal(now.preview.frozen.selectedText,frozen.selectedText);
      for(const field of ['look','receiptIds','adopted','person','attachments','owners','full','short','selectedText','channelText']){
        assert.deepEqual(now.preview.frozen[field],frozen[field],field);
      }
      await staleGenerationCAS({db:reopened,repo,request});concurrency='stale-enqueue-rejected';
      active='original-receipt-usable';
    }catch(e){active=e.message;}
    const receipt=(await writer.history(args.creationKey)).receipts.find(r=>r.id===applied.receiptId);
    const undo=await writer.dispatch({creationKey:args.creationKey,action:'undo',receiptId:applied.receiptId,requestId:'undo-'+id});
    let secondUndo=null,idempotent=false;
    if(undo.state==='undone'){
      const sameRequest=await writer.dispatch({creationKey:args.creationKey,action:'undo',receiptId:applied.receiptId,requestId:'undo-'+id});
      assert.deepEqual(sameRequest,undo);
      const replayApply=await writer.dispatch({creationKey:args.creationKey,action:'apply',approval:confirmed.approval,requestId:'apply-'+id});
      assert.deepEqual(replayApply,applied);
      const h=await writer.history(args.creationKey);
      assert.equal(h.receipts.filter(r=>r.action==='undo'&&r.reverses===applied.receiptId).length,1);
      idempotent=true;
      const repeated=await writer.dispatch({creationKey:args.creationKey,action:'undo',receiptId:applied.receiptId,requestId:'second-undo-'+id});
      secondUndo=repeated.state;
      assert.equal(await planLookGeneration(repo,{...request,inputs:(await repo.current()).draft.inputs}),null);
    }
    result.push({id,mode,idempotent,negatives,concurrency,secondUndo,restoredCanUndo:restoredReceipt.canUndo,sourceRevision:look.revision,currentRevision:current.revision,oldPreview:stale.stopReason?.code??'ok',newPreview:fresh.stopReason?.code??'ok',
      frozenFromBackup:'matches snapshot, text and attachment bytes',activeDraft:active,oldReceiptCanUndo:receipt.canUndo,undoOutcome:undo.state,undoReason:undo.reason?.code??null});
    await reopened.close();
  }finally{await db.close();await restored.close();}
}
console.log(JSON.stringify(result,null,2));
for(const r of result){
  assert.equal(r.oldPreview,r.id==='PS31'?'ok':'STALE_PLAN');assert.equal(r.newPreview,'ok');
  assert.equal(r.activeDraft,'original-receipt-usable',r.id+' active draft');
  assert.equal(r.concurrency,'stale-enqueue-rejected');
  assert.ok(['blocked','expired'].includes(r.secondUndo));
  assert.ok(r.negatives.every(t=>t.pass),JSON.stringify(r.negatives.filter(t=>!t.pass)));
  assert.equal(r.oldReceiptCanUndo,true,r.id+' undo eligibility');assert.equal(r.undoOutcome,'undone');
}
