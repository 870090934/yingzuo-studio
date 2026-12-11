import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/background/store';
import { LookDraft,lookDraftId } from '../src/background/look-draft';
import { planLookGeneration,verifyFrozenSend,frozenImageBlobs } from '../src/background/look-generation';
import { LookWriter } from '../src/background/look-write';
import { DraftStore } from '../src/background/draft';
import { exportBackup,importBackup } from '../src/background/backup';
import { readLookContext } from '../src/background/look-context';
import { compileOwner, recoverChoice,digest,legacyLook } from '../src/background/look-owners';
import { generationPrompt } from '../src/shared/domain';
import { builtinLibraries } from '../src/shared/parameter-catalog';
import { initialConfig } from '../src/shared/configurator';
import { DEFAULT_PREFS } from '../src/shared/defaults';
import type { Mode,Owner } from '../src/shared/portrait-look';

async function fixture(){
 const db=new Store('look-b-'+crypto.randomUUID()),prefs=structuredClone(DEFAULT_PREFS);
 Object.assign(prefs.quick,{characterId:'alice',ratio:'1:1',count:1,batch:'variants',mode:'prompt'});
 const legacy={prefs,draft:{prompt:'保留这段手写文字',inputs:{identity:true,source:false,recipe:true,white:false,decompose:false,
  parameters:[{id:'lighting',name:'已有灯光',text:'保持现有灯光'}]}},colorRevision:'old'};
 const local={get:async()=>structuredClone(legacy),set:async()=>{throw Error('旧资料应保持完好');}};
 await db.put('cards',{id:'alice',name:'合成人物',createdAt:1,updatedAt:2,versions:[],tags:[],description:'',sourceIds:['photo'],mainSourceId:'photo'});
 await db.saveAsset({id:'photo',name:'参考',kind:'portrait',createdAt:1,width:1,height:1,size:1,mime:'image/png',collection:'',favorite:false,tags:[],
  blob:new Blob(['1']),thumb:new Blob(['1'])});
 const repo=new LookDraft(db,local),api=new LookWriter(repo),directory=await api.open();
 const base={creationKey:directory.creationKey,look:legacyLook(directory.context.owners),mode:'full' as Mode,picked:[] as string[]};
 async function select(owner:Owner,client=api){
  const browse=await client.inspect(base),row=browse.differences.find(r=>r.owner===owner&&r.source==='selection')!;
  const view=await client.inspect({...base,picked:[row.id]});
  assert.ok(view.approval,view.stopReason?.message??'缺少可采用预览');
  return {creationKey:base.creationKey,requestId:crypto.randomUUID(),action:'apply' as const,approval:view.approval};
 }
 return {db,local,repo,api,base,select,legacy};
}
test('the new automatic framing default updates both storage modes once and preserves later manual choices',async t=>{
 const db=new Store('automatic-framing-'+crypto.randomUUID());
 t.after(()=>db.close());
 const preferences=structuredClone(DEFAULT_PREFS);
 preferences.quick.ratio='16:9';
 preferences.quick.count=2;
 const original={prefs:preferences,draft:{prompt:'保留当前创作'}};
 const legacy:Record<string,unknown>=structuredClone(original);
 const storage={get:async()=>structuredClone(legacy),set:async (values:Record<string,unknown>)=>Object.assign(legacy,structuredClone(values))};
 const repo=new LookDraft(db,storage);
 await repo.applyFirstReferenceRatioDefault();
 assert.deepEqual(legacy.draft,original.draft);
 assert.deepEqual(legacy.prefs,{...preferences,quick:{...preferences.quick,ratio:'auto'}});
 assert.deepEqual(legacy.firstReferenceRatioDefault,{previous:'16:9'});
 await repo.start();
 await repo.set({prefs:{...preferences,quick:{...preferences.quick,ratio:'4:3'}}});
 const reopened=new LookDraft(db,storage);
 await reopened.applyFirstReferenceRatioDefault();
 assert.equal((await reopened.current())?.prefs.quick.ratio,'4:3');
 const {firstReferenceRatioDefault:_old,...prior}=(await reopened.current())!;
 const oldLedger={...prior,prefs:preferences};
 await db.put('meta',{id:lookDraftId,value:oldLedger});
 await reopened.applyFirstReferenceRatioDefault();
 const updated=await reopened.current();
 assert.deepEqual(updated?.draft,oldLedger.draft);
 assert.deepEqual(updated?.journal,oldLedger.journal);
 assert.deepEqual(updated?.prefs,{...oldLedger.prefs,quick:{...oldLedger.prefs.quick,ratio:'auto'}});
 assert.deepEqual(updated?.firstReferenceRatioDefault,{previous:'16:9'});
});

test('B: migrate old workbench, camera and color apply, edit text, exact undo, restart and restore offline',async()=>{
 const {repo,api,base,select,db,local,legacy}=await fixture();
 const camera=await select('camera_variation'),a=await api.dispatch(camera);
 assert.equal(a.state,'applied');assert.equal((await repo.get('prefs')).prefs.quick.ratio,'3:4');
 const afterCamera=(await repo.current())!;
 assert.deepEqual(afterCamera.paragraphSourceWrites,{revision:1,lighting:0,camera_variation:1});
 const color=await select('photographic_color'),b=await api.dispatch(color);assert.ok(b.state==='applied');
 assert.deepEqual((await repo.current())!.paragraphSourceWrites,{revision:2,lighting:0,camera_variation:1});
 const drafts=new DraftStore(repo),before=(await repo.current())!.draft;
 assert.equal((await drafts.save({...before,prompt:'撤销等待期间的新文字'},before)).saved,true);
 const undo={action:'undo' as const,creationKey:base.creationKey,requestId:'undo-color',receiptId:b.receiptId};
 const c=await api.dispatch(undo);assert.equal(c.state,'undone');
 const s=(await repo.current())!;
 assert.deepEqual(s.paragraphSourceWrites,{revision:s.revision,lighting:0,camera_variation:1});
 assert.equal(s.prefs.quick.ratio,'3:4');assert.equal(s.draft.prompt,'撤销等待期间的新文字');
 assert.deepEqual(s.draft.inputs?.parameters?.map(b=>b.id),['lighting','camera_variation']);
 assert.deepEqual(s.draft.inputs?.parameters?.[0],legacy.draft.inputs.parameters[0]);
 assert.deepEqual(s.journal.map(e=>e.receipt.writes.length),[2,1,1]);assert.equal(legacy.prefs.quick.ratio,'1:1');
 await assert.rejects(()=>repo.guardGeneration(),/冻结/);
 const backup=await exportBackup(db,s.prefs);
 await db.close();const restarted=new LookWriter(new LookDraft(db,local));
 assert.equal((await restarted.open()).creationKey,base.creationKey);assert.deepEqual(await restarted.check(base.creationKey,'undo-color'),c);
 assert.deepEqual(await restarted.dispatch(color),b);
 const target=new Store('restore-'+crypto.randomUUID());const result=await importBackup(target,backup,'keep',true);
 assert.equal(result.counts.lookDraft,1);
 const restoredRepo=new LookDraft(target,local),restored=new LookWriter(restoredRepo);
 assert.equal((await restored.open()).creationKey,base.creationKey);
 const recovered=(await restoredRepo.current())!;
 assert.deepEqual(recovered.paragraphSourceWrites,{revision:recovered.revision,lighting:recovered.revision,camera_variation:recovered.revision});
 assert.deepEqual(await restored.check(base.creationKey,camera.requestId),a);
 assert.deepEqual((await restoredRepo.current())!.draft,JSON.parse(JSON.stringify(s.draft)));
 assert.equal((await restored.inspect(base)).receipts.some(r=>r.canUndo),false);
 await assert.rejects(()=>importBackup(target,backup,'keep',true),/已有权威草稿/);
});
test('B: same operation across two writers is idempotent; different payload and stale preview refuse',async()=>{
 const {repo,api,base,select}=await fixture(),other=new LookWriter(repo);
 const first=await select('camera_variation'),stale=await select('photographic_color',other);
 const results=await Promise.all([api.dispatch(first),api.dispatch(first)]);
 assert.equal(results[0].state,'applied');assert.deepEqual(results[0],results[1]);
 const denied=await other.dispatch(stale);assert.equal(denied.state,'blocked');assert.deepEqual(await other.check(base.creationKey,stale.requestId),denied);
 const mismatch=await other.dispatch({...stale,requestId:first.requestId});assert.ok(mismatch.state==='blocked'&&mismatch.reason.code==='REQUEST_MISMATCH');
 assert.equal((await repo.current())!.journal.length,1);
 const pending=await select('photographic_color'),restart=new LookWriter(repo);
 assert.equal((await restart.dispatch(pending)).state,'expired');assert.equal((await restart.check(base.creationKey,'never-submitted')).state,'unknown');
});
test('B: undo only confirmed Camera keys after a different Camera field was edited',async()=>{
 const {repo,api,select,db,base}=await fixture(),a=await api.dispatch(await select('camera_variation'));
 assert.ok(a.state==='applied');const state=(await repo.current())!,h=await readLookContext(db,repo,state);
 const cam=state.draft.inputs!.parameters!.find(b=>b.id==='camera_variation')!;
 const choice=recoverChoice(h.libraries.camera_variation,cam)!;
 const lens=h.libraries.camera_variation.lib.variables.find(v=>v.options.some(o=>o.id==='F04'))!;
 choice.selections[lens.id]=['F04'];
 const edited=compileOwner(h.libraries.camera_variation,choice,false).block,draft=structuredClone(state.draft);
 draft.inputs!.parameters=draft.inputs!.parameters!.map(b=>b.id===cam.id?edited:b);
 await new DraftStore(repo).save(draft,state.draft);
 const undo=await api.dispatch({action:'undo',requestId:'undo',creationKey:base.creationKey,receiptId:a.receiptId});
 assert.equal(undo.state,'undone');const final=(await repo.current())!;
 assert.equal(final.prefs.quick.ratio,'1:1');
 assert.deepEqual(final.draft.inputs!.parameters!.find(b=>b.id===cam.id)?.optionIds,['F04']);
 await repo.guardGeneration();
});
test('B: selected mode matches persisted compiler output; preserve preset origin and reject unknown legacy preset',async()=>{
 const {repo,api,db,base}=await fixture(),s=(await repo.current())!,host=await readLookContext(db,repo,s);
 const c=host.libraries.photographic_color,look=host.entries[0].modules.photographic_color!;
 const original={...compileOwner(c,look,false).block,presetId:c.lib.presets[0].id};
 const draft=structuredClone(s.draft);draft.inputs!.parameters!.push(original);await new DraftStore(repo).save(draft,s.draft);
 const browse=await api.inspect(base),color=browse.differences.find(r=>r.owner==='photographic_color')!;
 const plan=await api.inspect({...base,mode:'short',picked:[color.id]});assert.ok(plan.approval);
 assert.equal((await api.dispatch({creationKey:base.creationKey,requestId:'compact',action:'apply',approval:plan.approval})).state,'applied');
 const current=(await repo.current())!,after=await readLookContext(db,repo,current);
 assert.equal(generationPrompt(after.snapshot!),plan.short);
 assert.equal(current.draft.inputs!.parameters!.at(-1)!.presetId,original.presetId);
 const invalid=structuredClone(current.draft);invalid.inputs!.parameters!.at(-1)!.presetId='missing';
 await new DraftStore(repo).save(invalid,current.draft);
 assert.equal((await api.inspect(base)).stopReason?.code,'REBUILD_OWNER');
});
test('black and white sensor and color science both respect the current subject colour lock',async()=>{
 const {api,repo,base}=await fixture(),s=(await repo.current())!,prefs=structuredClone(s.prefs);
 const look=(await api.open()).looks.find(l=>l.id==='PL-F03-06')!;
 const choice={...base,look};
 prefs.quick.preserveFrom={identity:[],reference:[]};await repo.set({prefs});
 for(const row of (await api.inspect(choice)).differences.filter(r=>r.after?.optionIds?.some(k=>['CS14','SE07'].includes(k)))){
  assert.equal(row.state,'available');
 }
 prefs.quick.preserveFrom={identity:['肤色'],reference:[]};await repo.set({prefs});
 for(const mode of ['full','short'] as const){
  const rows=(await api.inspect({...choice,mode})).differences.filter(r=>r.after?.optionIds?.some(k=>['CS14','SE07'].includes(k)));
  assert.equal(rows.length,2);
  for(const row of rows){assert.equal(row.state,'conflict');assert.equal((await api.inspect({...choice,mode,picked:[row.id]})).approval,undefined);}
 }
});
test('B: explicit reference color protection blocks the global hue change',async()=>{
 const {repo,api,base}=await fixture(),s=(await repo.current())!,prefs=structuredClone(s.prefs);
 prefs.quick.preserveFrom={identity:['肤色'],reference:[]};await repo.set({prefs});
 const view=await api.inspect(base),color=view.differences.find(r=>r.owner==='photographic_color')!;
 assert.equal(color.state,'locked');assert.equal((await api.inspect({...base,picked:[color.id]})).approval,undefined);
});
test('B: worker ended after durable registration and before commit; recovery proves the operation expired',async()=>{
 const {repo,api,db,local,base,select}=await fixture(),op=await select('camera_variation');
 const original=(await repo.current())!.draft;
 assert.equal((await repo.register(op,await digest(op))).claimed,true);
 const pending=await api.check(base.creationKey,op.requestId);assert.ok(pending.state==='unknown'&&pending.pending);
 assert.deepEqual((await api.open()).pending,[{creationKey:base.creationKey,requestId:op.requestId,action:'apply'}]);
 const fresh=new LookDraft(db,local,crypto.randomUUID()),after=new LookWriter(fresh);
 assert.deepEqual((await after.open()).pending,[]);
 assert.equal((await after.check(base.creationKey,op.requestId)).state,'expired');
 assert.equal((await after.dispatch(op)).state,'expired');
 assert.deepEqual((await fresh.current())!.draft,original);
 assert.equal((await fresh.current())!.journal.length,0);
});
test('B: simultaneous independent windows commit once on the same revision',async()=>{
 const {repo,api,select}=await fixture(),other=new LookWriter(repo);
 const a=await select('camera_variation'),b=await select('photographic_color',other);
 const result=await Promise.all([api.dispatch(a),other.dispatch(b)]);
 assert.deepEqual(result.map(r=>r.state).sort(),['applied','blocked']);
 assert.equal((await repo.current())!.journal.length,1);
});
test('B: S02 reapply identical data, source ABA and neutral prompt conflict invalidate permissions',async()=>{
 const {repo,api,base,select}=await fixture(),color=await api.dispatch(await select('photographic_color'));
 assert.ok(color.state==='applied');
 const s=(await repo.current())!,drafts=new DraftStore(repo);
 await drafts.save(s.draft,s.draft,{expectedRevision:s.colorRevision,apply:true});
 const undo=(id:string,receiptId:string)=>api.dispatch({action:'undo',creationKey:base.creationKey,requestId:id,receiptId});
 assert.equal((await undo('u1',color.receiptId)).state,'blocked');
 const a=await api.dispatch(await select('camera_variation'));assert.ok(a.state==='applied');
 await drafts.save({sourceId:'photo'});await drafts.save({...s.draft,prompt:'保持中性色彩'});
 assert.equal((await undo('u2',a.receiptId)).state,'blocked');
 const browse=await api.inspect(base),row=browse.differences.find(r=>r.owner==='photographic_color')!;
 const blocked=await api.inspect({...base,picked:[row.id]});
 assert.equal(blocked.stopReason?.code,'CONFLICT');assert.equal(blocked.approval,undefined);
});

test('BC: end a never-delivered request, reject late delivery and resume with a new request after restart',async()=>{
 const {api,db,repo,local,select,base}=await fixture(),op=await select('camera_variation');
 const check=()=>api.check(base.creationKey,op.requestId);
 const first=await check();assert.ok(first.state==='unknown'&&!first.pending);
 const rev=(await repo.current())!.revision;
 assert.equal((await api.check('another',op.requestId,true)).state,'blocked');
 const ended=await api.check(base.creationKey,op.requestId,true);
 assert.ok(ended.state==='expired'&&ended.reason.code==='REQUEST_NOT_RECEIVED');
 assert.deepEqual(await api.dispatch(op),ended);
 assert.deepEqual(await api.check(base.creationKey,op.requestId,true),ended);
 const before=await repo.current();assert.equal(before!.revision,rev);assert.equal(before!.journal.length,0);
 const next=await api.dispatch(await select('camera_variation'));assert.equal(next.state,'applied');
 // The workspace key survives a subject switch. Recovery still identifies the original person.
 const updated=(await repo.current())!;
 await repo.set({prefs:{...updated.prefs,quick:{...updated.prefs.quick,characterId:'another-subject'}}});
 await db.close();const restart=new LookWriter(new LookDraft(db,local));
 assert.deepEqual(await restart.check(base.creationKey,op.requestId),ended);
 assert.deepEqual(await restart.dispatch(op),ended);
 const history=await restart.history(base.creationKey);
 assert.deepEqual(history.receipts.map(r=>r.id),[next.state==='applied'&&next.receiptId]);
 assert.equal(history.receipts[0].subject,'合成人物');assert.equal(history.receipts[0].canUndo,false);
});
test('BC: two windows race to register or close a missing request; an already registered operation stays pending',async()=>{
 const {select,repo,api,base}=await fixture(),other=new LookWriter(repo);
 const op=await select('camera_variation');
 const [out,settled]=await Promise.all([api.dispatch(op),other.check(base.creationKey,op.requestId,true)]);
 const final=await other.check(base.creationKey,op.requestId);
 assert.deepEqual(out,final);
 assert.ok(out.state==='applied'||(out.state==='expired'&&out.reason.code==='REQUEST_NOT_RECEIVED'));
 if(settled.state!=='unknown')assert.deepEqual(settled,final);
 assert.equal((await repo.current())!.journal.length,out.state==='applied'?1:0);
 const pending=await select('photographic_color');await repo.register(pending,await digest(pending));
 const wait=await api.check(base.creationKey,pending.requestId,true);
 assert.ok(wait.state==='unknown'&&wait.pending);assert.equal((await repo.current())!.pending.length,1);
});
test('BC: authoritative history survives a retired suggestion, unavailable library, and subject switch',async()=>{
 const {select,repo,api,db,base}=await fixture();
 const applied=await api.dispatch(await select('camera_variation'));assert.ok(applied.state==='applied');
 const original=(await api.history(base.creationKey)).receipts[0];assert.equal(original.canUndo,true);
 const lib=JSON.parse(JSON.stringify(builtinLibraries.camera_variation).replaceAll('"R02"','"R02_custom"'));
 const config=initialConfig(lib);config.library=lib;
 await db.put('meta',{id:'parameter-library:camera_variation',value:{id:'camera_variation',version:1,config}});
 assert.equal((await api.open()).looks.length,49);
 assert.equal((await api.inspect(base)).stopReason?.code,'STALE_PLAN');
 assert.deepEqual((await api.history(base.creationKey)).receipts,[{...original,canUndo:false}]);
 const s=(await repo.current())!;await repo.set({prefs:{...s.prefs,quick:{...s.prefs.quick,characterId:''}}});
 await db.put('meta',{id:'parameter-library:camera_variation',value:{invalid:true}});
 assert.deepEqual((await api.history(base.creationKey)).receipts,[{...original,canUndo:false}]);
 await assert.rejects(()=>api.history('another'));
});
test('BC: ordinary requests and continuation can use independent inputs while current Look remains gated',async()=>{
 const {api,repo,select}=await fixture();
 await api.dispatch(await select('camera_variation'));await api.dispatch(await select('photographic_color'));
 const current=(await repo.current())!, inputs=current.draft.inputs!;
 for(const ratio of ['1:1','3:4'] as const)await repo.guardGeneration({kind:'generate',ratio,prompt:'独立拍摄'});
 await repo.guardGeneration({kind:'generate',parentCreationId:'history'});
 await repo.guardGeneration({kind:'generate',operation:'edit',parentCreationId:'history',inputs});
 await repo.guardGeneration({kind:'character'});await repo.guardGeneration({kind:'reverse'});
 await assert.rejects(()=>repo.guardGeneration({kind:'generate'}),/冻结/);
 for(const block of inputs.parameters!.filter(b=>['camera_variation','photographic_color'].includes(b.id))){
  await assert.rejects(()=>repo.guardGeneration({kind:'generate',ratio:'1:1',inputs:{...inputs,parameters:[block]}}),/冻结/);
 }
 await repo.set({prefs:{...current.prefs,quick:{...current.prefs.quick,inputs}}});
 await assert.rejects(()=>repo.guardGeneration({kind:'generate',ratio:'1:1'},true),/冻结/);
});
test('BC: restore eligibility is read-only and separates empty, legacy and authoritative targets',async()=>{
 const db=new Store('look-bc-target-'+crypto.randomUUID());
 const empty=new LookDraft(db,{get:async()=>({draft:{}}),set:async()=>{}});
 assert.equal(await empty.restoreBlockedReason(),undefined);assert.equal(await empty.current(),undefined);
 const legacy=new LookDraft(db,{get:async()=>({draft:{prompt:'已有手写正文'}}),set:async()=>{}});
 assert.match(await legacy.restoreBlockedReason()??'',/空工作台/);
 await empty.start();assert.match(await legacy.restoreBlockedReason()??'',/已有权威草稿/);
});

test('D: bind saved workbench inputs and current card revision; reject stale queue transaction',async()=>{
 const {repo,api,select,db}=await fixture();
 await api.dispatch(await select('camera_variation'));
 const s=(await repo.current())!,req={kind:'generate' as const,prompt:s.draft.prompt,inputs:s.draft.inputs};
 const plan=await planLookGeneration(repo,req);assert.ok(plan);
 assert.equal(plan.preview.frozen.full,generationPrompt(plan.snapshot));
 assert.equal(plan.preview.frozen.adopted.length,2);
 await assert.rejects(()=>planLookGeneration(repo,{...req,inputs:{...req.inputs!,parameters:[]}}),/变化/);
 await assert.rejects(()=>planLookGeneration(repo,{...req,count:2}),/普通单张/);
 await assert.rejects(()=>planLookGeneration(repo,{...req,batch:'series'}),/普通单张/);
 const card=(await db.get('cards','alice'))!;await db.put('cards',{...card,updatedAt:card.updatedAt+1});
 await assert.rejects(()=>db.write([...plan.guards,{table:'meta',value:{id:'unexpected-job',value:1}}]),/变化/);
 assert.equal(await db.get('meta','unexpected-job'),undefined);
 await assert.rejects(()=>planLookGeneration(repo,req),/变化/);
});
test('D: alternate channel and attachment order cannot silently change a frozen send',async()=>{
 const {repo,api,select,db}=await fixture();await api.dispatch(await select('photographic_color'));
 const s=(await repo.current())!,plan=await planLookGeneration(repo,{kind:'generate',inputs:s.draft.inputs,prompt:s.draft.prompt});
 assert.ok(plan);const frozen=plan.preview.frozen;
 const alternate=await planLookGeneration(repo,{kind:'generate',inputs:s.draft.inputs,prompt:s.draft.prompt,ratio:'16:9'});
 assert.equal(alternate?.preview.frozen.ratio,'16:9');
 assert.match(alternate!.preview.frozen.short,/16:9/);
 const photo=(await db.get('assets','photo'))!;
 await db.put('assets',{...photo,width:900,height:1600});
 const automatic=await planLookGeneration(repo,{kind:'generate',inputs:s.draft.inputs,prompt:s.draft.prompt,ratio:'auto'});
 assert.equal(automatic?.snapshot.ratio,'9:16');
 assert.equal(automatic?.preview.frozen.ratio,'9:16');
 assert.match(automatic!.preview.frozen.short,/目标画幅：9:16/);
 await verifyFrozenSend(automatic!.snapshot,automatic!.preview.frozen.selectedText);
 assert.deepEqual(frozen.attachments.map(a=>a.asset.id),['photo']);
 await verifyFrozenSend(plan.snapshot,frozen.selectedText);
 await assert.rejects(()=>verifyFrozenSend({...plan.snapshot,provider:'evolink'},frozen.selectedText),/不一致/);
 await assert.rejects(()=>verifyFrozenSend({...plan.snapshot,identity:{...plan.snapshot.identity!,referenceIds:[]}},frozen.selectedText),/不一致/);
 await assert.rejects(()=>verifyFrozenSend(plan.snapshot,frozen.selectedText+'改动'),/不一致/);
 assert.equal((await frozenImageBlobs(db,frozen)).length,1);
 const image=(await db.get('images','photo'))!;
 await db.put('images',{...image,blob:new Blob(['different bytes'])});
 await assert.rejects(()=>frozenImageBlobs(db,frozen),/已变更/);
});

test('six libraries opt in independently, keep a person-bound body block and undo without dropping the other owners',async()=>{
 const {repo,api,db}=await fixture(),directory=await api.open();
 const base={creationKey:directory.creationKey,look:directory.looks.find(l=>l.id==='PS01')!,picked:[],mode:'short' as const};
 const state=(await repo.current())!,host=await readLookContext(db,repo,state);
 const body=compileOwner(host.libraries.female_body,{selections:{physics:['PH01']},custom_values:{}},false).block;
 const draft=structuredClone(state.draft);draft.inputs!.parameters=[{...body,bodySubject:{cardId:'other',revision:'2'}}];
 const drafts=new DraftStore(repo);await drafts.save(draft,state.draft);
 const unavailable=(await api.inspect(base)).differences.find(d=>d.owner==='female_body')!;
 assert.equal(unavailable.state,'unsupported');
 assert.equal((await api.inspect({...base,picked:[unavailable.id]})).approval,undefined);
 const previous=structuredClone(draft);draft.inputs!.parameters![0].bodySubject={cardId:'alice',revision:'2'};
 await drafts.save(draft,previous);
 const appliedBody=structuredClone((await repo.current())!.draft.inputs!.parameters![0]);
 const first=await api.inspect(base),mains=first.differences.filter(row=>row.source==='selection');
 const apply=async(ids:string[])=>{
  const view=await api.inspect({...base,picked:ids});assert.ok(view.approval,view.stopReason?.message??"应生成确认回执");
  const out=await api.dispatch({creationKey:base.creationKey,requestId:crypto.randomUUID(),action:'apply',approval:view.approval!});
  assert.ok(out.state==='applied');return out.receiptId;
 };
 await apply(mains.filter(d=>d.owner!=='female_body').map(d=>d.id));
 const last=await apply(mains.filter(d=>d.owner==='female_body').map(d=>d.id));
 const edited=(await repo.current())!,inputs=edited.draft.inputs!;
 const plan=await planLookGeneration(repo,{kind:'generate',inputs,prompt:edited.draft.prompt});
 assert.ok(plan);assert.equal(new Set(plan.preview.frozen.adopted.map(v=>v.owner.owner)).size,6);
 assert.deepEqual(inputs.parameters!.find(b=>b.id==='female_body')?.optionIds,['PH01','PH08','PH09']);
 assert.deepEqual(plan.preview.frozen.attachments.map(a=>a.asset.id),['photo']);
 assert.equal(plan.preview.frozen.selectedText,generationPrompt(plan.snapshot));
 assert.equal((await api.dispatch({creationKey:base.creationKey,requestId:'undo-physics',action:'undo',receiptId:last})).state,'undone');
 const after=(await repo.current())!.draft.inputs!.parameters!;
 assert.deepEqual(after.find(b=>b.id==='female_body'),appliedBody);
 assert.equal(after.length,6);
});
