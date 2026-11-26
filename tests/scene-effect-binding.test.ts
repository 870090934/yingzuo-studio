import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {exportBackup,importBackup} from '../src/background/backup';
import {DraftStore} from '../src/background/draft';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {LookDraft} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import {fromPreset,initialConfig} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationPrompt,makeSnapshot,makeStoryboardSnapshots,snapshotReferences} from '../src/shared/domain';
import {parameterBlocks,type ParameterBlock} from '../src/shared/parameter-blocks';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {makeSceneBlock,reconcileSceneHosts,sceneLibrary,SCENE_ID} from '../src/shared/scene-styling';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import {adoptEffectScene,effectSceneCandidates,makeVisualEffectBlock,VISUAL_EFFECTS_ID,visualEffectsLibrary,type EffectSceneSelection} from '../src/shared/visual-effects';
import type {Creation,CreateRequest,WorkbenchDraft} from '../src/shared/types';

const request:CreateRequest={kind:'generate',provider:'codex',mode:'prompt',prompt:'同一合成人物与服装',
 inputs:{source:false,identity:false,recipe:true,white:false,decompose:false}};
const snapshot=(parameters:ParameterBlock[])=>makeSnapshot({...request,inputs:{...request.inputs!,parameters}},[],[],DEFAULT_PREFS,[]);
const sceneBlock=(preset:string)=>{
 const choice=fromPreset(sceneLibrary.presets.find(p=>p.id===preset)!);
 return makeSceneBlock({...initialConfig(sceneLibrary),choice,preset});
};
const effectChoice=(effect:string)=>fromPreset(visualEffectsLibrary.presets.find(p=>p.selections.effect[0]===effect)!);
const windowPick:EffectSceneSelection={field:'opening',anchorId:'W01',compact:false,localScope:'窗框内侧下半部'};
const previewBlock=(effect:string,selection:EffectSceneSelection)=>{
 return makeVisualEffectBlock(effectChoice(effect),selection.compact,'待确认物件');
};
function pair(scene=sceneBlock('SCP_PINK'),selection=windowPick,effect='window_mist'){
 const adopted={...scene,scene:reconcileSceneHosts(scene.scene!)};
 return [adopted,adoptEffectScene(previewBlock(effect,selection),adopted.scene,selection)] as const;
}

test('available effects resolve only the chosen window or mirror and compile constrained full and compact requests',()=>{
 for(const compact of [false,true]){
  for(const [preset,effect,field,slot,anchorIds,name] of [
   ['SCP_PINK','window_mist','opening','opening',['W01','W02'],'超大白窗'],
   ['SCP_FITTING','reflection_mismatch','reflection','reflection',['M01','M04'],'矩形穿衣镜'],
  ] as const){
   const base=sceneBlock(preset);
   for(const id of anchorIds){
    const choice=fromPreset(base.scene!.choice);choice.selections[slot]=['SC_'+id];
    const scene=makeSceneBlock({...initialConfig(sceneLibrary),choice});
    const [hostLayer,bound]=pair(scene,{field,anchorId:id,compact,localScope:'内侧下半部'},effect);
    assert.equal(bound.effectSceneBinding?.anchorId,id);
    assert.equal(bound.lookChoice?.custom_values.target,undefined);
    const result=snapshot([hostLayer,bound]);
    const prompt=generationPrompt(result);
    if(id===anchorIds[0])assert.ok(prompt.includes(name));
    assert.match(prompt,/内侧下半部[\s\S]*脸、?手[\s\S]*已绑定物件入镜且可见/);
    assert.doesNotMatch(prompt,/待确认物件|蒙版/);
    assert.deepEqual(snapshotReferences(result),[]);
   }
  }
 }
 for(const [preset,effect,field,ids] of [
  ['SCP_PINK','window_mist','opening',['O04','O05']],
  ['SCP_FITTING','reflection_mismatch','reflection',['M02','M03']],
 ] as const){
  for(const id of ids){
   const scene=sceneBlock(preset).scene!;
   scene.choice.selections[field]=['SC_'+id];
   assert.deepEqual(effectSceneCandidates(effectChoice(effect),scene),[]);
  }
 }
 const [scene,effect]=pair();
 assert.throws(()=>parameterBlocks([{...effect,effectSceneBinding:{...effect.effectSceneBinding,instanceId:'W01'}}]),/绑定无效/);
 assert.throws(()=>parameterBlocks([{...effect,id:'unrelated'}]),/参数不匹配/);
 assert.throws(()=>snapshot([scene,{...effect,lookChoice:{...effect.lookChoice!,custom_values:{target:'W01 左窗'}}}]),/参数不匹配/);
});

test('removal rejects only a participating structured binding; no legacy inference or automatic reattachment',()=>{
 const [scene,bound]=pair();
 const residual=sceneBlock('SCP_PINK');delete residual.scene!.choice.selections.opening;
 const missing={...residual,scene:reconcileSceneHosts(residual.scene!,scene.scene)};
 const renewed={...scene,scene:reconcileSceneHosts(scene.scene!,missing.scene)};
 assert.notEqual(renewed.scene.hostInstances?.find(h=>h.anchorId==='W01')?.instanceId,bound.effectSceneBinding?.instanceId);
 for(const invalid of [[bound],[missing,bound],[renewed,bound]]){
  assert.throws(()=>snapshot(invalid),/重新选择物件/);
  assert.throws(()=>makeSnapshot({...request,kind:'quick',inputs:{...request.inputs!,parameters:invalid}},[],[],DEFAULT_PREFS,[]),/重新选择物件/);
 }
 const free=effectChoice('window_mist');free.custom_values.target='W01 左窗既有的文字目标';
 const unbound=makeVisualEffectBlock(free,false);
 assert.match(generationPrompt(snapshot([missing,unbound])),/W01 左窗既有的文字目标/);
 assert.doesNotMatch(generationPrompt(snapshot([missing])),/视觉特效/);
 assert.match(generationPrompt(snapshot([renewed,adoptEffectScene(previewBlock('window_mist',windowPick),renewed.scene,windowPick)])),/下半部/);
 const pipeline={...request,sourceId:'fixture',inputs:{...request.inputs!,parameters:[missing,bound]}};
 assert.throws(()=>preparationPlan(pipeline,['white'],true,[],[],DEFAULT_PREFS,[]),/重新选择物件/);
 assert.equal(preparationPlan(pipeline,['white'],false,[],[],DEFAULT_PREFS,[]).generation,undefined);
});

test('explicit adoption through the real draft store atomically allocates ids; stale writes retire nothing',async()=>{
 const db=new Store('effect-draft-'+crypto.randomUUID());
 const scene=sceneBlock('SCP_PINK'),staged=previewBlock('window_mist',windowPick);
 const initial:WorkbenchDraft={prompt:request.prompt,inputs:{...request.inputs!,parameters:[scene]}};
 const legacy={get:async()=>({draft:initial,prefs:DEFAULT_PREFS,colorRevision:'color'}),set:async()=>{throw Error('missing ledger');}};
 const repo=new LookDraft(db,legacy);await repo.start();
 const peer=new DraftStore(repo),drafts=new DraftStore(repo);
 const original=(await repo.get('draft')).draft;
 assert.equal(original.inputs.parameters[0].scene.hostInstances,undefined);
 const candidate={...original,inputs:{...original.inputs,parameters:[scene,staged]}};
 const adoption={kind:'sceneEffect',selection:windowPick};
 const reject={...windowPick,anchorId:'W02'};
 await assert.rejects(()=>drafts.save(candidate,original,undefined,undefined,{kind:'sceneEffect',selection:reject}),/场景物件已变化/);
 assert.deepEqual((await repo.get('draft')).draft,original);
 const [first,second]=await Promise.allSettled([drafts,peer].map(store=>store.save(candidate,original,undefined,undefined,adoption)));
 const written=[first,second].filter(item=>item.status==='fulfilled'&&item.value.saved);
 assert.equal(written.length,1);
 const saved=(await repo.get('draft')).draft;
 const [host,bound]=saved.inputs.parameters as ParameterBlock[];
 assert.equal(host.scene!.hostInstances!.find(h=>h.anchorId==='W01')!.instanceId,bound.effectSceneBinding!.instanceId);
 const oldId=bound.effectSceneBinding!.instanceId;
 const empty={...saved,inputs:{...saved.inputs,parameters:[bound]}};
 assert.equal((await drafts.save(empty,saved)).saved,true);
 const removed=(await repo.get('draft')).draft;
 await assert.rejects(()=>drafts.save(saved,removed),/明确采用场景物件/);
 assert.equal((await drafts.save(saved,removed,undefined,undefined,{kind:'scene'})).saved,true);
 const restored=(await repo.get('draft')).draft.inputs.parameters as ParameterBlock[];
 assert.notEqual(restored[0].scene!.hostInstances!.find(h=>h.anchorId==='W01')!.instanceId,oldId);
 assert.equal(restored[1].effectSceneBinding!.instanceId,oldId);
 assert.throws(()=>snapshot(restored),/重新选择物件/);
 await db.close();
});

const board=()=>newStoryboard(storyboardPresets.find(p=>p.id==='window-light-3')!);
const inSeries=(parameters:ParameterBlock[],storyboard=board()):CreateRequest=>({...request,batch:'series',storyboard,
 inputs:{...request.inputs!,parameters}});
test('storyboard validates only participating shots and leaves whole-group preflight atomic',async()=>{
 const [scene,bound]=pair();
 const plan=board();
 plan.brief.facts.effect={text:'共享的特效',locked:false};
 const omitted=plan.shots[1];omitted.omitAdoptedEffect=true;
 plan.shots[0].camera='窗被窗帘遮挡，人物全身';
 const reordered=[plan.shots[2],omitted,plan.shots[0]];plan.shots=reordered;
 const all=makeStoryboardSnapshots(inSeries([scene,bound],plan),[],[],DEFAULT_PREFS,[]);
 assert.deepEqual(all.map(s=>s.storyboard!.shot.id),reordered.map(s=>s.id));
 assert.match(generationPrompt(all[2]),/已绑定物件入镜且可见[\s\S]*窗被窗帘遮挡/);
 const stale=inSeries([bound],plan);
 const db=new Store('effect-board-'+crypto.randomUUID());
 const bridge={submit:async()=>{throw Error('fixture must not send');}} as unknown as JobBridge;
 const jobs=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 await assert.rejects(()=>jobs.create(stale),/第 1 镜.*重新选择物件/);
 assert.equal((await db.all('jobs')).length,0);
 const selected={...stale,storyboardShotIds:[omitted.id]};
 const [single]=await jobs.storyboardPreview(selected);
 assert.equal(single.shotId,omitted.id);
 assert.doesNotMatch(single.full,/视觉特效绑定|已绑定物件/);
 plan.brief.facts.effect.locked=true;
 await assert.rejects(()=>jobs.storyboardPreview(selected),/第 2 镜.*不能取消全组已锁定/);
 await db.close();
});

test('frozen original and backup copy each keep their pair; cross-source combination with identical ids is rejected',async()=>{
 const [scene,bound]=pair();
 const db=new Store('effect-backup-'+crypto.randomUUID());
 const initial:Creation={id:'original',assetId:'base',jobId:'created-job',createdAt:1,prompt:'用户手写内容',
  actualReferenceIds:[],snapshot:snapshot([scene,bound])};
 await db.seed();
 await db.saveAsset({id:'base',kind:'source',name:'底图',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,
  tags:[],collection:'',blob:new Blob(['x']),thumb:new Blob(['t'])});
 await db.put('jobs',{id:'created-job',groupId:'created-group',kind:'generate',status:'done',stage:'完成',snapshot:initial.snapshot,index:0,createdAt:1,updatedAt:1,resultIds:['base']});
 await db.put('creations',initial);
 const backup=await exportBackup(db,DEFAULT_PREFS);
 await importBackup(db,backup,'copy');
 const copy=(await db.all('creations')).find(c=>c.id!==initial.id)!;
 assert.ok(copy);
 assert.notEqual(copy.assetId,initial.assetId);
 assert.deepEqual(copy.snapshot.inputs?.parameters,initial.snapshot.inputs?.parameters);
 for(const [parent,other] of [[initial,copy],[copy,initial]]){
  const [otherScene,otherEffect]=other.snapshot.inputs!.parameters!;
  const follow={...inSeries([]),parentCreationId:parent.id,inheritStoryboardParameters:true};
  assert.ok(makeStoryboardSnapshots(follow,[],[],DEFAULT_PREFS,[parent]).every(s=>!s.inputs?.parameters?.some(b=>b.effectSceneBinding||b.id===SCENE_ID)));
  const authorized={...follow,inheritSceneEffectBinding:true};
  assert.ok(makeStoryboardSnapshots(authorized,[],[],DEFAULT_PREFS,[parent]).every(s=>generationPrompt(s).includes('内侧下半部')));
  for(const own of [otherScene,otherEffect]){
   const mixed={...authorized,inputs:{...authorized.inputs!,parameters:[own]}};
   const bridge={submit:async()=>{throw Error('must not send');}} as unknown as JobBridge;
   const queue=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
   await assert.rejects(()=>queue.create(mixed),/来自不同的采用记录/);
   assert.equal((await db.all('jobs')).length,2);
  }
  const edit=makeSnapshot({...request,operation:'edit',parentCreationId:parent.id,modifications:'只调底图可见玻璃反射',
   modificationReferences:[{assetId:'selected',instruction:'仅参考反射外观'}]},[],[],DEFAULT_PREFS,[parent]);
  assert.deepEqual(snapshotReferences(edit),[parent.assetId,'selected']);
  assert.doesNotMatch(generationPrompt(edit),/内侧下半部|已绑定物件/);
 }
 await db.close();
});
