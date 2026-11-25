import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/background/store';
import { LookDraft } from '../src/background/look-draft';
import { LookWriter } from '../src/background/look-write';
import { DraftStore } from '../src/background/draft';
import { exportBackup,importBackup } from '../src/background/backup';
import { readLookContext } from '../src/background/look-context';
import { compileOwner, recoverChoice,digest } from '../src/background/look-owners';
import { generationPrompt } from '../src/shared/domain';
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
 const base={creationKey:directory.creationKey,look:directory.looks[0],mode:'full' as Mode,picked:[] as string[]};
 async function select(owner:Owner,client=api){
  const browse=await client.inspect(base),row=browse.differences.find(r=>r.owner===owner&&r.source==='selection')!;
  const view=await client.inspect({...base,picked:[row.id]});
  assert.ok(view.approval,view.stopReason?.message??'缺少可采用预览');
  return {creationKey:base.creationKey,requestId:crypto.randomUUID(),action:'apply' as const,approval:view.approval};
 }
 return {db,local,repo,api,base,select,legacy};
}
test('B: migrate old workbench, camera and color apply, edit text, exact undo, restart and restore offline',async()=>{
 const {repo,api,base,select,db,local,legacy}=await fixture();
 const camera=await select('camera_variation'),a=await api.dispatch(camera);
 assert.equal(a.state,'applied');assert.equal((await repo.get('prefs')).prefs.quick.ratio,'3:4');
 const color=await select('photographic_color'),b=await api.dispatch(color);assert.ok(b.state==='applied');
 const drafts=new DraftStore(repo),before=(await repo.current())!.draft;
 assert.equal((await drafts.save({...before,prompt:'撤销等待期间的新文字'},before)).saved,true);
 const undo={action:'undo' as const,creationKey:base.creationKey,requestId:'undo-color',receiptId:b.receiptId};
 const c=await api.dispatch(undo);assert.equal(c.state,'undone');
 const s=(await repo.current())!;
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
 await drafts.save({sourceId:'other'});await drafts.save({...s.draft,prompt:'保持中性色彩'});
 assert.equal((await undo('u2',a.receiptId)).state,'blocked');
 const browse=await api.inspect(base),row=browse.differences.find(r=>r.owner==='photographic_color')!;
 const blocked=await api.inspect({...base,picked:[row.id]});
 assert.equal(blocked.stopReason?.code,'CONFLICT');assert.equal(blocked.approval,undefined);
});
