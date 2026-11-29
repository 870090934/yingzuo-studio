import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createG2Fixture} from '../collaboration/verification/global-agent-g2-host/fixture';
import {sourceProjection} from '../src/background/p06-source-projection';
import {lookDraftId,type Ledger} from '../src/background/look-draft';
import {compileOwner} from '../src/background/look-owners';
import {fromPreset} from '../src/shared/configurator';
import {photographyLibraries,type SavedParameters} from '../src/shared/parameter-catalog';
import {applyColors} from '../src/shared/color/mapping';
import {palette,swatch} from '../src/shared/color/color';
import type {TxResult} from '../src/shared/global-agent-g2';

const ck='parameter-library:camera_variation',lk='parameter-library:lighting';
type Fixture=Awaited<ReturnType<typeof createG2Fixture>>;
function unwrap<T>(r:TxResult<T>){assert.ok(r.ok,JSON.stringify(r));return r.value;}
function denied<T>(r:TxResult<T>,reason:string){assert.equal(r.ok,false);assert.equal(r.reason,reason);}
async function read<T>(f:Fixture,key:string){return (await f.store.get('meta',key))!.value as T;}
function mutate<T>(f:Fixture,key:string,fn:(t:T)=>void){return f.store.mutate('meta',key,row=>{fn(row!.value as T);return row!;});}
test('GA15/23/24 confirmed batch is atomic, read back and discoverable after reopening; concurrent duplicate sends get one receipt',async()=>{
 const f=await createG2Fixture(),host=f.host(),preview=unwrap(await host.preview(f.plan));
 assert.deepEqual(preview.rows[0].ratio,{before:'1:1',after:'3:4'});
 const op={token:preview.token,operationId:'one'};denied(await host.apply(op),'DENIED');
 assert.equal(unwrap(await host.check('one')),null);
 f.approve(op);const [first,duplicate]=await Promise.all([host.apply(op),host.apply(op)]);
 const receipt=unwrap(first);assert.deepEqual(receipt,unwrap(duplicate));
 assert.equal(receipt.committedDraftRevision,4);assert.deepEqual(receipt.ownerRevisions,{camera_variation:3,lighting:3});
 const d=await read<Ledger>(f,lookDraftId);
 const projection=await sourceProjection(f.store,d,{draftId:'example',scope:{kind:'single'}},d.draft.inputs!.parameters!.find(b=>b.id==='lighting')!,[]);
 const cr=projection.fields.find(field=>field.key==='CR');
 assert.deepEqual(cr?.contributors.map(c=>[c.kind,c.value,c.receiptId]),[['professional','CR03',undefined],['adoptedAdvice','CR03','one']]);
 assert.equal(d.prefs.quick.ratio,'3:4');assert.equal(d.draft.prompt,'保留我的原文');
 assert.deepEqual(d.draft.inputs!.parameters!.map(b=>[b.id,b.optionIds]),[['camera_variation',['R02']],['lighting',['CR03']]]);
 assert.deepEqual((await read<SavedParameters>(f,ck)).config.choice.selections.aspect_ratio,['R02']);
 assert.deepEqual((await read<SavedParameters>(f,lk)).config.choice.selections.CR,['CR03']);
 // A lost transport response is recovered from a new reader without issuing another apply.
 const {createAgentTransactions}=await import('../src/background/global-agent-g2');
 await f.store.close();const fresh=createAgentTransactions(await f.store.open(),()=>f.auth,()=>undefined,()=>100);
 assert.deepEqual(unwrap(await fresh.check('one')),receipt);
});
test('GA16/20 omitted unsupported owner stays untouched; an included unsupported target rejects whole preview',async()=>{
 const f=await createG2Fixture(),h=f.host();
 const plan={...f.plan,edits:[...f.plan.edits,{id:'remote',owner:'other-store',field:'new',optionId:'x'}]};
 const before=await f.store.all('meta');denied(await h.preview(plan),'BLOCKED_MAPPING');assert.deepEqual(await f.store.all('meta'),before);
 denied(await h.preview(plan,['typo']),'CONFLICT');
 const preview=unwrap(await h.preview(plan,['remote','contrast']));const op={token:preview.token,operationId:'subset'};
 f.approve(op);assert.deepEqual(unwrap(await h.apply(op)).excluded,['remote','contrast']);
 assert.equal((await read<SavedParameters>(f,lk)).version,2);
 assert.deepEqual((await read<Ledger>(f,lookDraftId)).paragraphSourceWrites,{revision:4,lighting:3,camera_variation:4});
 const undo={token:unwrap(await h.previewUndo(op.operationId)).token,operationId:'undo-subset'};
 f.approve(undo);unwrap(await h.undo(op.operationId,undo));
 assert.deepEqual((await read<Ledger>(f,lookDraftId)).paragraphSourceWrites,{revision:5,lighting:3,camera_variation:5});
});
test('GA17/19 all targets and authorization rechecked at commit, reject without overwriting another window',async()=>{
 const f=await createG2Fixture(),h=f.host(),p=unwrap(await h.preview(f.plan));
 const op={token:p.token,operationId:'locks'};f.approve(op);
 await mutate<SavedParameters>(f,lk,v=>{v.config.lockedVariables=['CR'];v.version++;});
 const before=await f.store.all('meta');denied(await h.apply(op),'STALE');assert.deepEqual(await f.store.all('meta'),before);
 denied(await h.preview(f.plan),'LOCKED');
 await mutate<SavedParameters>(f,lk,v=>{v.config.lockedVariables=[];v.version++;});
 const next=unwrap(await h.preview(f.plan));const fresh={token:next.token,operationId:'edit'};f.approve(fresh);
 await mutate<Ledger>(f,lookDraftId,d=>{d.revision++;d.draft.prompt='其他窗口的新编辑';});
 denied(await h.apply(fresh),'STALE');assert.equal((await read<Ledger>(f,lookDraftId)).draft.prompt,'其他窗口的新编辑');
 const authorization={token:unwrap(await h.preview(f.plan)).token,operationId:'revoked'};f.approve(authorization);
 f.auth.scopeRevision++;denied(await h.apply(authorization),'STALE');
 assert.equal(unwrap(await h.check('edit')),null);
});
test('GA18 layer edits follow a stable ID despite opposite editor/draft ordering and preserve locked RGB',async()=>{
 const f=await createG2Fixture(),h=f.host(),lib=photographyLibraries.lighting;
 const choice=fromPreset(lib.presets.find(p=>(p.layers?.length??0)>=2)!);
 const [a,b]=choice.layers!;a.instanceId='A';b.instanceId='B';choice.layers=[a,b];a.enabled=b.enabled=true;
 const colors=palette([swatch('#3162C4')]);
 const editor=applyColors(lib,choice,[],colors,{A:colors.colors[0].id}),active=structuredClone(editor);
 active.layers!.reverse();
 await mutate<SavedParameters>(f,lk,r=>{r.config.choice=editor;r.config.lockedVariables=['rgb'];});
 await mutate<Ledger>(f,lookDraftId,r=>{r.draft.inputs!.parameters=[compileOwner({lib,locks:['rgb']},active,false).block];});
 const plan={...f.plan,edits:[{id:'hardness',owner:'lighting',field:'LH',instanceId:'A',optionId:'LH05'}]};
 denied(await h.preview({...plan,edits:[{...plan.edits[0],instanceId:'C'}]}),'BLOCKED_MAPPING');
 for(const side of ['editor','active']){
  const blocked=structuredClone(side==='editor'?editor:active);
  blocked.selections.LM=['LM10'];delete blocked.custom_values.LM;
  if(side==='editor')await mutate<SavedParameters>(f,lk,r=>{r.config.choice=blocked;});
  else await mutate<Ledger>(f,lookDraftId,r=>{r.draft.inputs!.parameters=[compileOwner({lib,locks:['rgb']},blocked,false).block];});
  const baseline=await f.store.all('meta');denied(await h.preview(plan),'BLOCKED_MAPPING');
  assert.deepEqual(await f.store.all('meta'),baseline);
  if(side==='editor')await mutate<SavedParameters>(f,lk,r=>{r.config.choice=editor;});
  else await mutate<Ledger>(f,lookDraftId,r=>{r.draft.inputs!.parameters=[compileOwner({lib,locks:['rgb']},active,false).block];});
 }
 const op={token:unwrap(await h.preview(plan)).token,operationId:'lamps'};f.approve(op);unwrap(await h.apply(op));
 const ed=(await read<SavedParameters>(f,lk)).config.choice.layers!,ad=(await read<Ledger>(f,lookDraftId)).draft.inputs!.parameters![0].lookChoice!.layers!;
 assert.deepEqual(ed.map(x=>x.instanceId),['A','B']);assert.deepEqual(ad.map(x=>x.instanceId),['B','A']);
 for(const row of [ed,ad]){
  assert.equal(row.find(l=>l.instanceId==='A')?.custom_values.rgb,'#3162C4');
  assert.equal(row.find(l=>l.instanceId==='A')?.colors?.rgb.target_id,'A');
  assert.deepEqual(row.find(l=>l.instanceId==='A')?.selections.LH,['LH05']);
  assert.deepEqual(row.find(l=>l.instanceId==='B'),editor.layers![1]);
 }
});
test('GA21/22 actual IDB abort after first queued put leaves all rows and concurrent edits intact',async()=>{
 const f=await createG2Fixture(),h=f.host(),p=unwrap(await h.preview(f.plan));
 const op={token:p.token,operationId:'abort'};f.approve(op);
 const before=await f.store.all('meta'),put=IDBObjectStore.prototype.put;let writes=0;
 IDBObjectStore.prototype.put=function(...args){if(++writes===2)throw Error('simulated storage fault');return put.apply(this,args);};
 try{denied(await h.apply(op),'INTERRUPTED');}finally{IDBObjectStore.prototype.put=put;}
 assert.equal(writes,2);assert.deepEqual(await f.store.all('meta'),before);
 await mutate<Ledger>(f,lookDraftId,r=>{r.revision++;r.draft.prompt='后续编辑';});
 assert.equal(unwrap(await h.check(op.operationId)),null);denied(await h.apply(op),'STALE');
 assert.equal((await read<Ledger>(f,lookDraftId)).draft.prompt,'后续编辑');
});
test('GA15/21 trusted approval withdrawn during the local transaction aborts all writes',async()=>{
 const f=await createG2Fixture(),h=f.host(),p=unwrap(await h.preview(f.plan));
 const op={token:p.token,operationId:'withdrawn'};f.approve(op);
 const before=await f.store.all('meta'),put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(...args){const r=put.apply(this,args);f.approve(undefined);return r;};
 try{denied(await h.apply(op),'DENIED');}finally{IDBObjectStore.prototype.put=put;}
 assert.deepEqual(await f.store.all('meta'),before);assert.equal(unwrap(await h.check(op.operationId)),null);
});
test('GA25 real optical conflict yields a warning, never a synthetic semantic lock',async()=>{
 const f=await createG2Fixture(),h=f.host(),lib=photographyLibraries.camera_variation;
 const choice={selections:{distance:['D09'],shot_size:['S11'],focal_length:['F10']},custom_values:{}};
 await mutate<Ledger>(f,lookDraftId,r=>{r.draft.inputs!.parameters=[compileOwner({lib,locks:[]},choice,false).block];});
 const p={...f.plan,edits:[{id:'wide',owner:'camera_variation',field:'focal_length',optionId:'F01'}]};
 const preview=unwrap(await h.preview(p));assert.ok(preview.warnings.some(w=>w.includes('超广角')));
 const op={operationId:'ack',token:preview.token};f.approve(op);const receipt=unwrap(await h.apply(op));
 assert.deepEqual(receipt.warnings,preview.warnings);
});
test('GA23/25 operation ID cannot bind to another preview; handwritten art direction remains verbatim',async()=>{
 const f=await createG2Fixture(),h=f.host();
 await mutate<Ledger>(f,lookDraftId,r=>{r.draft.prompt='保持自然，不要因为自由文字改变工作台的锁';});
 const first={token:unwrap(await h.preview(f.plan)).token,operationId:'stable'};f.approve(first);unwrap(await h.apply(first));
 const next={token:unwrap(await h.preview(f.plan,['frame'])).token,operationId:'stable'};f.approve(next);denied(await h.apply(next),'CONFLICT');
 assert.equal((await read<Ledger>(f,lookDraftId)).draft.prompt,'保持自然，不要因为自由文字改变工作台的锁');
});

test('director undo restores exactly the approved batch with new revisions and a queryable receipt',async()=>{
 const f=await createG2Fixture(),h=f.host();
 const oldDraft=await read<Ledger>(f,lookDraftId),oldCamera=await read<SavedParameters>(f,ck),oldLighting=await read<SavedParameters>(f,lk);
 const apply={token:unwrap(await h.preview(f.plan)).token,operationId:'apply-director'};
 f.approve(apply);const applied=unwrap(await h.apply(apply));
 const preview=unwrap(await h.previewUndo(apply.operationId));assert.deepEqual(preview.applied,applied);
 const approval={token:preview.token,operationId:'undo-director'};
 denied(await h.undo(apply.operationId,approval),'DENIED');
 f.approve(approval);const undone=unwrap(await h.undo(apply.operationId,approval));
 assert.deepEqual(unwrap(await h.checkUndo(approval.operationId)),undone);
 assert.deepEqual(unwrap(await h.undo(apply.operationId,approval)),undone);
 const draft=await read<Ledger>(f,lookDraftId);assert.deepEqual(draft,{...oldDraft,revision:oldDraft.revision+2,
  paragraphSourceWrites:{revision:oldDraft.revision+2,lighting:oldDraft.revision+2,camera_variation:oldDraft.revision+2}});
 for(const [key,old] of [[ck,oldCamera],[lk,oldLighting]] as const)
  assert.deepEqual(await read<SavedParameters>(f,key),{...old,version:old.version+2});
 denied(await h.previewUndo(apply.operationId),'STALE');
});
test('director undo refuses another window edit, a changed lock or a revoked approval without writes',async()=>{
 for(const fault of ['draft','lock','scope','approval']){
  const f=await createG2Fixture(),h=f.host(),apply={token:unwrap(await h.preview(f.plan)).token,operationId:'apply'};
  f.approve(apply);unwrap(await h.apply(apply));
  const undo={token:unwrap(await h.previewUndo(apply.operationId)).token,operationId:'undo'};f.approve(undo);
  if(fault==='draft')await mutate<Ledger>(f,lookDraftId,d=>{d.revision++;d.draft.prompt='新正文';});
  if(fault==='lock')await mutate<SavedParameters>(f,lk,r=>{r.config.lockedVariables=['CR'];r.version++;});
  if(fault==='scope')f.auth.scopeRevision++;
  if(fault==='approval')f.approve(undefined);
  const before=await f.store.all('meta');denied(await h.undo(apply.operationId,undo),fault==='approval'?'DENIED':'STALE');
  assert.deepEqual(await f.store.all('meta'),before);
 }
});
