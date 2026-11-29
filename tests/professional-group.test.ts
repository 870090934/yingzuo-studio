import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createG2Fixture} from '../collaboration/verification/global-agent-g2-host/fixture';
import {createProfessionalGroupHost,type GroupConfirmation,type GroupGrant} from '../src/background/professional-group';
import {effectiveBlocks,lookDraftId,type Ledger} from '../src/background/look-draft';
import {DraftTargets} from '../src/background/draft-targets';
import {compileOwner} from '../src/background/look-owners';
import {fromPreset} from '../src/shared/configurator';
import {professionalMixKey} from '../src/shared/professional-mix';
import type {SavedParameters} from '../src/shared/parameter-catalog';
import {sourceProjection} from '../src/background/p06-source-projection';
import {photographyLibraries} from '../src/shared/parameter-catalog';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {GroupRequest,GroupTicket} from '../src/shared/professional-group';
import type {Template} from '../src/shared/types';

const camera={owner:'camera_variation',field:'aspect_ratio'},light={owner:'lighting',field:'CR'};
const A='camera_variation/aspect_ratio',B='lighting/CR';
async function setup(){
 const f=await createG2Fixture();
 const g:GroupGrant={workspaceId:'w',actorId:'test',visitId:'doc',scopeRevision:1,creationKey:f.auth.creationKey,
  owners:[camera.owner,light.owner],sourceIds:['main','aux'],purposes:['read','apply','undo'],expiresAt:1000};
 const q:GroupRequest={scope:'single',creationKey:g.creationKey,draftRevision:3,selected:[A,B],sources:[
  {id:'main',version:3,role:'main',targets:[camera,light]},{id:'aux',version:3,role:'auxiliary',targets:[camera]}]};
 for(const s of q.sources){
  const t:Template={...DEFAULT_TEMPLATES[0],id:s.id,name:s.id,version:3,kind:'generation',photography:{schema:1,modules:s.targets!.map(target=>({
   id:target.owner,libraryVersion:photographyLibraries[target.owner].version,preset:'',choice:{custom_values:{},
   selections:{[target.field]:[target.owner===camera.owner?'R02':'CR03']}}}))}};
  await f.store.put('templates',t);
 }
 let approval:GroupConfirmation|undefined;
 const host=()=>createProfessionalGroupHost(f.store,()=>g,()=>approval,()=>100);
 const h=host();
 function confirm(p:GroupTicket,operationId:string){approval={action:p.action,token:p.token,intentDigest:p.intentDigest,operationId};return h.confirm(approval);}
 const ledger=async()=>(await f.store.get('meta',lookDraftId))!.value as Ledger;
 const read=()=>f.store.all('meta');
 const projection=async()=>{
  const l=await ledger(),block=effectiveBlocks(l).find(b=>b.id===camera.owner)!;
  const map=await sourceProjection(f.store,l,{draftId:'test',scope:{kind:'single'}},block,[]);
  return map.fields.find(field=>field.key===camera.field)!.contributors.map(c=>c.objectId);
 };
 return {...f,g,q,h,host,confirm,ledger,read,projection,replay:()=>h.confirm(approval!)};
}
test('two-owner group uses original sources, one commit, exact durable receipt and scoped source withdrawal',async()=>{
 const f=await setup();try{
  const before=await f.read(),old=await f.ledger(),p=await f.h.planGroup(f.q);
  assert.deepEqual(await f.read(),before);
  assert.deepEqual(p.effects.find(e=>e.id===A)?.sources.map(s=>s.id),['main','aux']);
  const receipt=await f.confirm(p,'original');
  assert.deepEqual(await f.replay(),receipt);
  f.g.visitId='reopen';assert.deepEqual(await f.host().check('original',p.intentDigest),receipt);
  assert.equal((await f.ledger()).prefs.quick.ratio,'3:4');
  assert.deepEqual(await f.projection(),[old.creationKey,'main','aux']);
  const undo=(effectId:string,sourceIds:string[])=>f.h.planUndo('original',p.intentDigest,[{effectId,sourceIds}]);
  const drop=await undo(A,['main']);await f.confirm(drop,'withdraw-main');
  assert.deepEqual(await f.projection(),[old.creationKey,'aux']);
  assert.equal(effectiveBlocks(await f.ledger()).filter(b=>b.id===camera.owner).length,1);
  await assert.rejects(undo(A,['main']),/DEPENDENCY/);
  await f.store.mutate('meta',lookDraftId,row=>{(row!.value as Ledger).draft.prompt='独立手改';return row!;});
  await f.confirm(await undo(A,['aux']),'withdraw-last');
  assert.equal((await f.ledger()).prefs.quick.ratio,old.prefs.quick.ratio);
  assert.deepEqual(effectiveBlocks(await f.ledger()).map(b=>b.id),['lighting']);
  await f.confirm(await undo(B,['main']),'light-back');
  assert.deepEqual((await f.ledger()).draft,{...old.draft,prompt:'独立手改'});
  assert.deepEqual(await f.store.all('jobs'),[]);
 }finally{await f.store.close();}
});
test('photo source, grant, owner revision, group scope, explicit strength and P06 draft independently block writing',async()=>{
 const f=await setup();try{
  const before=await f.read();
  for(const q of [{...f.q,scope:'seriesShot'},{...f.q,sources:[{...f.q.sources[0],strength:.4},f.q.sources[1]]}]){
   await assert.rejects(f.h.planGroup(q as GroupRequest));assert.deepEqual(await f.read(),before);
  }
  const p=await f.h.planGroup(f.q);f.g.scopeRevision++;
  await assert.rejects(f.confirm(p,'visit'),/DENIED/);f.g.scopeRevision--;
  await f.store.mutate('templates','aux',t=>({...t!,name:'同版本内容更新'}));
  await assert.rejects(f.confirm(p,'stale'),/STALE/);assert.deepEqual(await f.read(),before);
  const p2=await f.h.planGroup(f.q);
  await f.store.put('meta',{id:'p06:s1:draft:bound',value:{scope:{kind:'single'},cells:{}}});
  await assert.rejects(f.confirm(p2,'p06'),/DEPENDENCY/);await f.store.remove('meta','p06:s1:draft:bound');
  await f.confirm(p2,'original');
  await f.store.mutate('meta','parameter-library:camera_variation',row=>{row!.value={...(row!.value as object),version:4};return row!;});
  const changed=await f.read();
  await assert.rejects(f.h.planUndo('original',p2.intentDigest,[{effectId:A,sourceIds:['main']}]),/STALE/);
  assert.deepEqual(await f.read(),changed);
  f.g.sourceIds=['main'];await assert.rejects(f.h.check('original',p2.intentDigest),/DENIED/);
 }finally{await f.store.close();}
});
test('second owner and receipt errors abort both writes; cancelled ticket cannot be consumed',async()=>{
 const f=await setup();try{
  const before=await f.read(),p=await f.h.planGroup(f.q);
  for(const method of ['put','add'] as const){
   const native=IDBObjectStore.prototype[method];
   IDBObjectStore.prototype[method]=function(value,key){
    if(value.id==='parameter-library:lighting'||String(value.id).startsWith('professional-group:operation:'))throw Error('deliberate-abort');
    return native.call(this,value,key);
   };
   try{await assert.rejects(f.confirm(p,'rollback'),/deliberate-abort|ROLLED_BACK/);}
   finally{IDBObjectStore.prototype[method]=native;}
   assert.deepEqual(await f.read(),before);assert.equal(await f.h.check('rollback',p.intentDigest),null);
  }
  f.h.cancel(p.token);await assert.rejects(f.confirm(p,'cancelled'),/DENIED/);
 }finally{await f.store.close();}
});

test('stable enabled lamp layer is independently mapped; LM10 in the current editor closes the path',async()=>{
 const f=await setup();try{
  const lib=photographyLibraries.lighting;
  const lamps=fromPreset(lib.presets.find(p=>p.layers&&p.layers.length>=2)!);
  const [first,second]=lamps.layers!;first.instanceId='key';second.instanceId='fill';first.enabled=second.enabled=true;
  first.selections.LH=['LH01'];
  const block=compileOwner({lib,locks:[]},lamps,false).block;
  await f.store.mutate('meta',lookDraftId,row=>{(row!.value as Ledger).draft.inputs!.parameters=[block];return row!;});
  const updateLamp=(value:typeof lamps)=>f.store.mutate('meta','parameter-library:lighting',row=>{
   (row!.value as SavedParameters).config.choice=value;return row!;});
  await updateLamp(lamps);
  const proposed=structuredClone(lamps);proposed.layers![0].selections.LH=['LH04'];
  await f.store.mutate('templates','main',row=>{
   row!.photography!.modules.find(m=>m.id==='lighting')!.choice=proposed;return row!;});
  const target={owner:'lighting',field:'LH',instanceId:'key'},key=professionalMixKey(target);
  f.q.sources[0].targets=[camera,target];f.q.selected=[A,key];
  const preview=await f.h.planGroup(f.q);
  assert.equal(preview.changes.find(c=>c.effectId===key)?.instanceId,'key');
  const hidden=structuredClone(lamps);hidden.selections.LM=['LM10'];await updateLamp(hidden);
  await assert.rejects(f.confirm(preview,'old-lamp'),/STALE/);
  await assert.rejects(f.h.planGroup(f.q));
  await updateLamp(lamps);
  const applied=await f.confirm(await f.h.planGroup(f.q),'lamp');
  const view=effectiveBlocks(await f.ledger()).find(b=>b.id==='lighting')!;
  assert.deepEqual(view.lookChoice!.layers![0].selections.LH,['LH04']);
  assert.deepEqual(view.lookChoice!.layers![1],second);
  await f.confirm(await f.h.planUndo('lamp',applied.intentDigest,[{effectId:key,sourceIds:['main']}]),'lamp-undo');
  assert.deepEqual(effectiveBlocks(await f.ledger()).find(b=>b.id==='lighting'),block);
 }finally{await f.store.close();}
});
test('original operation survives competing sessions and reply loss; subsequent card changes invalidate confirmation',async()=>{
 const f=await setup();try{
  const p=await f.h.planGroup(f.q),competitor=await f.h.planGroup(f.q);
  await f.confirm(p,'same-op');
  await assert.rejects(f.confirm(competitor,'same-op'),/CONFLICT/);
  await assert.rejects(f.confirm(competitor,'another-op'),/STALE/);
  f.g.visitId='other-doc';
  assert.equal((await f.host().check('same-op',p.intentDigest))?.operationId,'same-op');
  const changed=await f.read();
  await f.store.mutate('meta',lookDraftId,row=>{(row!.value as Ledger).prefs.quick.characterId='new-card';return row!;});
  await assert.rejects(f.h.planUndo('same-op',p.intentDigest,[{effectId:B,sourceIds:['main']}]),/STALE/);
  assert.equal((await f.read()).length,changed.length);
 }finally{await f.store.close();}
});
test('asynchronous duplicate receipt constraint rolls back staged ledger, provenance and owners',async()=>{
 const f=await setup();try{
  const p=await f.h.planGroup(f.q),before=await f.read(),add=IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add=function(value,key){
   if(String(value.id).startsWith('professional-group:operation:'))add.call(this,value,key);
   return add.call(this,value,key);
  };
  try{await assert.rejects(f.confirm(p,'duplicate'),/ROLLED_BACK/);}finally{IDBObjectStore.prototype.add=add;}
  assert.deepEqual(await f.read(),before);assert.equal(await f.host().check('duplicate',p.intentDigest),null);
 }finally{await f.store.close();}
});

test('a real P06 single draft for the same photo blocks the write; unrelated draft and card rows remain independent',async()=>{
 const f=await setup();try{
  const image=new Blob(['local-test'],{type:'image/png'});
  for(const id of ['photo','other'])await f.store.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:image.size,
   createdAt:1,favorite:false,tags:[],collection:'test',blob:image,thumb:image});
  const card={id:'card',name:'test',tags:[],description:'',sourceIds:['photo'],mainSourceId:'photo',versions:[],createdAt:1,updatedAt:1};
  await f.store.put('cards',card);
  await f.store.mutate('meta',lookDraftId,row=>{const l=row!.value as Ledger;l.draft.sourceId='photo';l.prefs.quick.characterId=card.id;return row!;});
  const drafts=new DraftTargets(f.store,f.ledger);
  await drafts.create('new-unrelated','other',{kind:'single'},'other');
  const p=await f.h.planGroup(f.q);
  await f.store.put('cards',{...card,id:'unrelated',updatedAt:40});
  await f.store.put('cards',{...card,updatedAt:2});
  const base=await f.read();
  await assert.rejects(f.confirm(p,'old-card'),/STALE/);assert.deepEqual(await f.read(),base);
  const fresh=await f.h.planGroup(f.q);
  await drafts.create('new-relevant','shared source',{kind:'single'},'photo');
  const after=await f.read();await assert.rejects(f.confirm(fresh,'late-draft'),/DEPENDENCY/);
  assert.deepEqual(await f.read(),after);
 }finally{await f.store.close();}
});
test('removing the last inherited owner restores absence and keeps a disjoint successor',async()=>{
 const f=await setup();try{
  await f.store.mutate('meta',lookDraftId,row=>{delete (row!.value as Ledger).draft.inputs;return row!;});
  const p=await f.h.planGroup(f.q);await f.confirm(p,'both');
  const light=await f.h.planUndo('both',p.intentDigest,[{effectId:B,sourceIds:['main']}]);
  assert.deepEqual(light.changes[0].after,p.effects.find(e=>e.id===B)!.before);
  await f.confirm(light,'one');
  await f.store.mutate('meta','parameter-library:lighting',row=>{const r=row!.value as SavedParameters;r.version++;return row!;});
  const undo=await f.h.planUndo('both',p.intentDigest,[{effectId:A,sourceIds:['main','aux']}]);
  await f.confirm(undo,'two');
  assert.equal(Object.hasOwn((await f.ledger()).draft,'inputs'),false);
  assert.equal(((await f.store.get('meta','parameter-library:lighting'))!.value as SavedParameters).version,5);
 }finally{await f.store.close();}
});

test('2:3 stays a camera description, while the winning 3:4 changes and restores the actual output ratio',async()=>{
 const f=await setup();
 try{
  await f.store.mutate('templates','aux',row=>{
   const mod=row!.photography!.modules.find(m=>m.id==='camera_variation')!;
   mod.choice.selections.aspect_ratio=['R03'];
   return row!;
  });
  const before=await f.read(), oldRatio=(await f.ledger()).prefs.quick.ratio;
  await assert.rejects(f.h.planGroup({...f.q,resolutions:{[A]:'R03'}}),/BLOCKED_MAPPING/);
  assert.deepEqual(await f.read(),before);
  const preview=await f.h.planGroup({...f.q,resolutions:{[A]:'R02'}});
  const change=preview.changes.find(item=>item.effectId===A)!;
  assert.deepEqual(change.ratio,{before:oldRatio,after:'3:4'});
  assert.deepEqual(change.afterSources.map(item=>item.id),['main']);
  const receipt=await f.confirm(preview,'choose-main');
  assert.equal((await f.ledger()).prefs.quick.ratio,'3:4');
  const undo=await f.h.planUndo(receipt.operationId,receipt.intentDigest,[{effectId:A,sourceIds:['main']}]);
  await f.confirm(undo,'restore-ratio');
  assert.equal((await f.ledger()).prefs.quick.ratio,oldRatio);
 }finally{await f.store.close();}
});
