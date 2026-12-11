import {reviewDirectorSuggestion,type ReviewedSuggestion} from '../src/shared/global-agent-professional/suggestion-preview';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createG2Fixture} from '../collaboration/verification/global-agent-g2-host/fixture';
import {readProfessionalMix} from '../src/background/professional-mix';
import {createInstalledAgent} from '../src/background/installed-agent';
import {lookDraftId,type Ledger} from '../src/background/look-draft';
import {compileOwner} from '../src/background/look-owners';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {photographyLibraries,type SavedParameters} from '../src/shared/parameter-catalog';
import {fromPreset,type Choice} from '../src/shared/configurator';
import {assertProfessionalMixPreview,professionalMixExclusions,professionalRelations} from '../src/shared/professional-mix';
import {validateTemplate} from '../src/shared/domain';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import {POSE_LIBRARY_ID} from '../src/shared/pose-expression';
import {SCENE_ID} from '../src/shared/scene-styling';
import type {Template} from '../src/shared/types';
import type {InstalledAgentOpen} from '../src/shared/installed-agent';
import type {DirectorUndoPreview,DirectorUndoReceipt,TransactionPreview,TransactionReceipt,TxResult} from '../src/shared/global-agent-g2';

const CAMERA='camera_variation',LIGHT='lighting',RATIO=CAMERA+'/aspect_ratio',FOCAL=CAMERA+'/focal_length',CONTRAST=LIGHT+'/CR';
const owners=new Set([CAMERA,LIGHT,SCENE_ID,POSE_LIBRARY_ID]);
const scope={kind:'workbench'} as const;
const main={id:'main',version:3,role:'main'} as const;
const aux={id:'aux',version:3,role:'auxiliary'} as const;
const choose=(selections:Choice['selections']):Choice=>({selections,custom_values:{}});
const ext='abcdefghijklmnopabcdefghijklmnop';
Object.assign(globalThis,{chrome:{runtime:{id:ext}}});
const sender=(tab=1)=>({id:ext,url:'chrome-extension://'+ext+'/index.html?standalone=1',documentId:'doc-'+tab,
  tab:{id:tab,windowId:tab},frameId:0}) as chrome.runtime.MessageSender;
function source(id:string,files:Record<string,Choice>):Template{
 return {...DEFAULT_TEMPLATES[0],id,name:id,kind:'generation',version:3,photography:{schema:1,
  modules:Object.entries(files).map(([owner,choice])=>({id:owner,libraryVersion:photographyLibraries[owner].version,preset:'',choice}))}};
}
function unwrap<T>(value:TxResult<T>){
 assert.ok(value.ok,JSON.stringify(value));return value.value;
}
async function setup(){
 const f=await createG2Fixture();
 await f.store.put('templates',source(main.id,{[CAMERA]:choose({aspect_ratio:['R02'],focal_length:['F02']}),[LIGHT]:choose({CR:['CR03']})}));
 await f.store.put('templates',source(aux.id,{[CAMERA]:choose({aspect_ratio:['R02'],focal_length:['F05']})}));
 const read=(input:Record<string,unknown>={},allowed=owners)=>readProfessionalMix(f.store,{sources:[main,aux],scope,...input},allowed);
 return {...f,read};
}

test('P04-01/02 B03-01/02/03 and B11-03 mix read uses only original read-only tables, groups provenance and reports unresolved fields',async()=>{
 const f=await setup();
 try{
  const before={meta:await f.store.all('meta'),templates:await f.store.all('templates'),creations:await f.store.all('creations')};
  const observed:string[]=[];
  const original=IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction=function(tables,mode,options){
   if(this.name===f.db.name)observed.push(JSON.stringify([tables,mode]));
   return original.call(this,tables,mode,options);
  };
  let view;
  try{view=await f.read();}finally{IDBDatabase.prototype.transaction=original;}
  assert.deepEqual(observed,['[["meta","templates"],"readonly"]']);
  assert.equal(view.workbenchRatio,'1:1');
  const ratio=view.view.rows.find(row=>row.key===RATIO)!;
  assert.deepEqual(ratio.options.map(option=>[option.id,option.sources.map(origin=>origin.id)]),[['R02',['main','aux']]]);
  assert.equal(view.view.rows.find(row=>row.key===FOCAL)?.status,'conflict');
  const repeated=await f.read({sources:[main,{...main,role:'auxiliary'}]});
  assert.equal(repeated.view.rows.find(row=>row.key===RATIO)?.options[0].sources.length,1);
  const limited=await f.read({sources:[{...main,targets:[{owner:CAMERA,field:'focal_length'}]},{...aux,strength:.5}]});
  assert.deepEqual(limited.view.rows.map(row=>row.key),[FOCAL]);
  assert.ok(limited.view.diagnostics.some(note=>note.reason==='unmapped-strength'));
  assert.equal((await f.read({sources:[{...main,version:2}]})).view.rows.length,0);
  const restricted=await f.read({},new Set([CAMERA]));
  assert.ok(restricted.view.rows.every(row=>row.target.owner===CAMERA));
  assert.deepEqual(await f.store.all('meta'),before.meta);
  assert.deepEqual(await f.store.all('templates'),before.templates);
  assert.deepEqual(await f.store.all('creations'),before.creations);
  assert.deepEqual(await f.store.all('jobs'),[]);
 }finally{await f.store.close();}
});

test('P04-03 B04-01 B05-02 B06-01 scopes locks, stable light instances, saved recipe material and linked source',async()=>{
 const f=await setup();
 try{
  const choice=fromPreset(photographyLibraries[LIGHT].presets.find(row=>row.layers&&row.layers.length>=2)!);
  const [a,b]=choice.layers!;
  a.instanceId='a';b.instanceId='b';a.enabled=b.enabled=true;
  await f.store.mutate('meta','parameter-library:'+LIGHT,row=>{
   const record=row!.value as SavedParameters;
   record.config.choice=choice;record.config.lockedVariables=['CR'];return row!;
  });
  await f.store.mutate('meta',lookDraftId,row=>{
   const draft=row!.value as Ledger;
   draft.draft.inputs={...draft.prefs.quick.inputs!,parameters:[compileOwner({lib:photographyLibraries[LIGHT],locks:['CR']},choice,false).block,
    {id:POSE_LIBRARY_ID,name:'姿态',text:'既有姿态',optionIds:['PE_BASE_SIT'],poseSceneTargets:{support_target:{id:'S01',name:'沙发'}}}]};
   return row!;
  });
  const wanted=structuredClone(choice);
  wanted.layers![0].selections.LH=['LH04'];wanted.layers![1].selections.LH=['LH05'];
  await f.store.put('templates',source('light-pair',{[LIGHT]:wanted}));
  const mix=await f.read({sources:[{id:'light-pair',version:3,role:'main'}]});
  assert.deepEqual(mix.view.rows.filter(row=>row.target.field==='LH').map(row=>row.target.instanceId),['a','b']);
  assert.equal((await f.read({policy:'free'})).view.rows.find(row=>row.key===CONTRAST)?.status,'locked');
  assert.equal((await f.read({policy:'locked'})).view.rows.find(row=>row.key===RATIO)?.lockReason,'policy');
  assert.equal(mix.relations.length,1);
  assert.match(mix.relations[0].sources[0].issue??'',/已不在当前场景/);
  assert.deepEqual(professionalRelations([{id:POSE_LIBRARY_ID,name:'姿态',text:'无绑定'}],owners),[]);
  const unresolved=await f.read({selected:[RATIO,CONTRAST]});
  assert.equal(unresolved.handoff,undefined);
  const options=await f.read({selected:[RATIO,FOCAL],resolutions:{[FOCAL]:'F05'},saveName:'精确选择'});
  assert.deepEqual(options.draftForSave?.photography?.modules[0].choice.selections,{aspect_ratio:['R02'],focal_length:['F05']});
  validateTemplate(options.draftForSave!);
  assert.equal(options.draftForSave?.ratio,'3:4');
  const origins=options.draftForSave!.description.split('\n');
  assert.ok(origins.some(line=>line.includes('aspect_ratio = R02')&&line.includes('主 main · v3')&&line.includes('辅 aux · v3')));
  assert.ok(origins.some(line=>line.includes('focal_length = F05')&&line.includes('辅 aux · v3')&&!line.includes('主 main')));
  assert.ok(!options.draftForSave!.instruction.includes('aux · v3'));

  assert.equal(options.draftForSave?.id,'');
  assert.equal(await f.store.get('templates',''),undefined);
  const plan=newStoryboard(storyboardPresets[0]);
  await f.store.mutate('meta',lookDraftId,row=>{(row!.value as Ledger).draft.storyboard=plan;return row!;});
  const shot=await f.read({scope:{kind:'shot',planId:plan.id,shotId:plan.shots[0].id},selected:[RATIO]});
  assert.equal(shot.handoff,undefined);assert.ok(shot.view.rows.every(row=>row.status==='unmapped'&&row.current===undefined));
 }finally{await f.store.close();}
});

test('P04-04 / B11-04 the isolated mix hands exact selected fields to the existing trusted adoption, CAS, receipt and undo',async()=>{
 const f=await setup();
 try{
  const installed=createInstalledAgent(f.store);
  const call=async<T>(op:string,fields:Record<string,unknown>,tab=1)=>installed.handle({op:'agent.'+op,...fields},sender(tab)) as Promise<T>;
  const prepared=(await f.read({selected:[RATIO]})).handoff!;
  const [first,second]=await Promise.all([call<InstalledAgentOpen>('open',{planId:prepared.source.id}),
   call<InstalledAgentOpen>('open',{planId:prepared.source.id},2)]);
  assert.ok(first.plan&&second.plan);
  const excluded=professionalMixExclusions(prepared,first.plan);
  assert.deepEqual(excluded,[FOCAL,CONTRAST]);
  const preview=unwrap(await call<TxResult<TransactionPreview>>('preview',{sessionId:first.sessionId,excluded}));
  const other=unwrap(await call<TxResult<TransactionPreview>>('preview',{sessionId:second.sessionId,excluded},2));
  assertProfessionalMixPreview(prepared,preview);
  for(const area of ['profession','plan']){
   const candidate:ReviewedSuggestion={candidateId:'synthetic-suggestion',revision:2,suggestionIndex:0,
    suggestion:{target:area,change:'采用已选择方案的画幅',criterion:'核对人物取景边界'}};
   const selected={kind:'professional',selection:structuredClone(candidate),handoff:prepared,preview} as const;
   const reviewed=reviewDirectorSuggestion(candidate,selected);
   assert.equal(reviewed.state,'owner-preview');assert.deepEqual(reviewed.differences[0].after,['R02']);
   assert.ok(!JSON.stringify(reviewed).includes(preview.token));
   assert.equal(reviewDirectorSuggestion({...candidate,revision:3},selected).state,'advice');
   assert.equal(reviewDirectorSuggestion(candidate,{...selected,preview:{...preview,draftRevision:preview.draftRevision+1}}).state,'advice');
   for(const target of ['reference','generation_options','editor','local_edit','旧目标']){
    const other={...candidate,suggestion:{...candidate.suggestion,target}};
    const unmapped=reviewDirectorSuggestion(other,{...selected,selection:other});
    assert.equal(unmapped.state,'advice');assert.deepEqual(unmapped.differences,[]);assert.deepEqual(unmapped.suggestion,other.suggestion);
   }
  }
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,rows:preview.rows.map(row=>({...row,after:['R03']}))}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,rows:preview.rows.map(row=>({...row,libraryVersion:'old'}))}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,creationKey:undefined}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,creationKey:'another-workbench'}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,draftRevision:preview.draftRevision+1}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,rows:preview.rows.map(row=>({...row,ownerRevision:row.ownerRevision+1}))}),/已变化/);
  assert.throws(()=>assertProfessionalMixPreview(prepared,{...preview,rows:preview.rows.map(row=>({...row,editorBefore:['R03']}))}),/已变化/);
  const input={sessionId:first.sessionId,token:preview.token,operationId:'mix-apply'};
  const receipt=unwrap(await call<TxResult<TransactionReceipt>>('confirm',input));
  assert.equal(receipt.rows.length,1);
  assert.deepEqual(unwrap(await call<TxResult<TransactionReceipt>>('confirm',input)),receipt);
  assert.deepEqual(await call<TxResult<TransactionReceipt>>('confirm',{sessionId:second.sessionId,token:other.token,operationId:'another'},2),
   {ok:false,reason:'STALE'});
  const applied=(await f.store.get('meta',lookDraftId))!.value as Ledger;
  assert.equal(applied.draft.prompt,'保留我的原文');
  assert.equal(applied.prefs.quick.ratio,'3:4');
  assert.deepEqual(applied.draft.inputs?.parameters?.map(block=>block.id),[CAMERA]);
  const start={sessionId:first.sessionId,originalOperationId:receipt.operationId};
  const undo=unwrap(await call<TxResult<DirectorUndoPreview>>('undoPreview',start));
  const result=unwrap(await call<TxResult<DirectorUndoReceipt>>('undoConfirm',{...start,token:undo.token,operationId:'mix-undo'}));
  assert.equal(result.originalOperationId,receipt.operationId);
  const restored=(await f.store.get('meta',lookDraftId))!.value as Ledger;
  assert.equal(restored.prefs.quick.ratio,'1:1');
  assert.equal(restored.draft.prompt,'保留我的原文');
  assert.deepEqual(await f.store.all('jobs'),[]);
 }finally{await f.store.close();}
});

test('P04 mix ignores lamp fields suppressed in the source, current draft or editor',async()=>{
 const f=await setup();
 try{
  const lib=photographyLibraries[LIGHT];
  const active=fromPreset(lib.presets[0]);
  active.layers![0].instanceId='key-light';
  const target={owner:LIGHT,instanceId:'key-light',field:'LH'};
  const ref={id:'light-source',version:3,role:'main',targets:[target]};
  const locked=structuredClone(active);
  locked.selections.LM=['LM10'];
  const params=(choice:Choice)=>f.store.mutate('meta','parameter-library:'+LIGHT,row=>{
   (row!.value as SavedParameters).config.choice=choice;return row!;
  });
  const adopt=(choice:Choice)=>f.store.mutate('meta',lookDraftId,row=>{
   const ledger=row!.value as Ledger;
   ledger.draft.inputs={...ledger.prefs.quick.inputs!,parameters:[compileOwner({lib,locks:[]},choice,false).block]};return row!;
  });
  const read=()=>f.read({sources:[ref],selected:['lighting/key-light/LH']});
  await params(active);await adopt(active);
  await f.store.put('templates',source(ref.id,{[LIGHT]:locked}));
  let result=await read();
  assert.equal(result.view.rows.length,0);
  assert.ok(result.view.diagnostics.some(item=>item.reason==='unmapped-target'));
  const changed=structuredClone(active);
  changed.layers![0].selections.LH=['LH01'];
  await f.store.put('templates',source(ref.id,{[LIGHT]:changed}));
  assert.ok((await read()).handoff);
  for(const [saved,current] of [[locked,active],[active,locked]]){
   await params(saved);await adopt(current);
   result=await read();
   assert.equal(result.view.rows[0].status,'unknown');
   assert.equal(result.handoff,undefined);
  }
 }finally{await f.store.close();}
});

test('the template workbench ratio session preserves the director session and limits adoption and undo to the selected camera field',async()=>{
 const f=await setup();
 try{
  const installed=createInstalledAgent(f.store);
  const request=(op:string,args:Record<string,unknown>)=>installed.handle({op,...args},sender(1));
  const source=(await f.read({selected:[RATIO]})).handoff!;
  const director=await request('agent.open',{planId:source.source.id}) as InstalledAgentOpen;
  await assert.rejects(request('professionalMix.ratio.open',{planId:source.source.id,version:0}),/范围已变化/);
  const opened=await request('professionalMix.ratio.open',{planId:source.source.id,version:source.source.version}) as InstalledAgentOpen;
  assert.deepEqual(opened.plan?.edits.map(e=>e.id),[RATIO]);
  const scope={sessionId:opened.sessionId};
  const before=await f.store.all('meta');
  const run=<T>(op:string,args={})=>request('professionalMix.ratio.'+op,{...scope,...args}) as Promise<TxResult<T>>;
  const preview=unwrap(await run<TransactionPreview>('preview'));assertProfessionalMixPreview(source,preview);
  assert.deepEqual(before,await f.store.all('meta'));
  assert.equal((await request('agent.preview',{sessionId:director.sessionId,excluded:[FOCAL,CONTRAST]}) as TxResult<TransactionPreview>).ok,true);
  const input={token:preview.token,operationId:'ratio-only'};
  const applied=unwrap(await run<TransactionReceipt>('confirm',input));assert.deepEqual(applied.rows.map(r=>r.id),[RATIO]);
  assert.deepEqual(unwrap(await run('check',{operationId:input.operationId})),applied);
  const original={originalOperationId:input.operationId};
  const undo=unwrap(await run<DirectorUndoPreview>('undoPreview',original));
  unwrap(await run('undoConfirm',{...original,token:undo.token,operationId:'ratio-undo'}));
  const ledger=(await f.store.get('meta',lookDraftId))!.value as Ledger;
  assert.equal(ledger.prefs.quick.ratio,'1:1');assert.equal(ledger.draft.prompt,'保留我的原文');
 }finally{await f.store.close();}
});
