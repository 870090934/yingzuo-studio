import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ART_STYLE_ID,artFamilies,artPreset,artPresets,artVariables,type ArtMode} from '../src/shared/art-style/catalog';
import {artApprovalKey,artSemanticTarget,artTargets,makeArtStyleBlock,newArtChoice,previewArtStyle,type ArtTarget} from '../src/shared/art-style/recipe';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {artEditContext,artSnapshotContext,generationPrompt,identitySnapshot,makeSnapshot,snapshotReferences} from '../src/shared/domain';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {CharacterCard,Creation,CreateRequest} from '../src/shared/types';

const bg={kind:'background'} as const, full={kind:'full'} as const, ornament={kind:'ornament'} as const;
const choice=(id:string, mode:ArtMode, target:ArtTarget=bg)=>newArtChoice(artPreset(id)!,mode,target);
const person:CharacterCard={id:'person',name:'测试人像',description:'人物卡描述不能传到编辑任务',tags:[],sourceIds:['face','unused'],
 mainSourceId:'face',referenceAssetIds:['face'],versions:[],createdAt:1,updatedAt:1};
const base:CreateRequest={kind:'generate',mode:'reference',sourceId:'source',characterId:'person',prompt:'原构图与青灰的摄影场景',
 inputs:{source:true,identity:true,recipe:true,decompose:false,white:false}};
const snapshot=(request:CreateRequest, entry=person, creations:Creation[]=[])=>makeSnapshot(request,[entry],[],DEFAULT_PREFS,creations);
const withChoice=(value:ReturnType<typeof choice>):CreateRequest=>({...base,inputs:{...base.inputs!,parameters:[makeArtStyleBlock(value)]}});

test('the library supplies 12 editable plans across eight families and retains V01–V34',()=>{
 assert.equal(artPresets.length,12);
 assert.equal(new Set(artPresets.map(item=>item.id)).size,12);
 assert.equal(new Set(artPresets.map(item=>item.family)).size,Object.keys(artFamilies).length);
 assert.deepEqual(Object.keys(artVariables),Array.from({length:34},(_,i)=>'V'+String(i+1).padStart(2,'0')));
 for(const preset of artPresets){
  for(const mode of preset.modes){
   const target=mode==='full'?full:mode==='local'?artSemanticTarget('右边窗台',{baseId:'source'})!:bg;
   assert.ok(makeArtStyleBlock(newArtChoice(preset,mode,target)).text);
  }
 }
});

test('background screen ink and tone dots vary independently and do not modify actual attachments',()=>{
 const configured=choice('screenprint','background');
 const initial=previewArtStyle(configured);
 assert.match(initial.full,/平整丝印墨层/);
 assert.match(initial.short,/网点/);
 configured.primary.picks.V25=null;
 const request=withChoice(configured);
 const task=snapshot(request);
 const text=generationPrompt(task);
 assert.match(text,/青灰的摄影场景/);
 assert.match(text,/背景表面.*平整丝印墨层/);
 assert.match(text,/所有人物继续保持原摄影质感/);
 assert.doesNotMatch(text,/网点/);
 assert.deepEqual(snapshotReferences(task),['source','face']);
 assert.deepEqual(parameterBlocks(request.inputs!.parameters),request.inputs!.parameters);
 assert.throws(()=>parameterBlocks([{...request.inputs!.parameters![0],text:'伪造正文'}]),/不一致/);
});

test('separate regions mix, conflicting same keys require a winner, and deleting that winner requires a new decision',()=>{
 const mixed=choice('watercolor','overlay');
 mixed.auxiliaries.aux1={preset:'nouveau',target:ornament,picks:{}};
 assert.match(previewArtStyle(mixed).full,/透明水彩叠洗/);
 assert.match(previewArtStyle(mixed).short,/图面独立装饰层.*植物/);
 mixed.fusion='property-borrow';
 assert.doesNotMatch(previewArtStyle(mixed).full,/植物/);
 mixed.auxiliaries.aux1.picks.V15='curves';
 assert.match(previewArtStyle(mixed).full,/植物/);

 const conflict=choice('glazing','full',full);
 conflict.auxiliaries.aux1={preset:'impasto',target:full,picks:{}};
 let result=previewArtStyle(conflict);
 const row=result.rows.find(item=>item.variable==='V24')!;
 assert.equal(result.full,'');
 conflict.winners[row.key]='aux1';
 result=previewArtStyle(conflict);
 assert.match(result.full,/颜料笔脊/);
 assert.doesNotMatch(result.full,/薄层罩染/);
 conflict.locks[row.key]='impasto';
 delete conflict.auxiliaries.aux1;
 assert.equal(previewArtStyle(conflict).short,'');
 delete conflict.winners[row.key];
 delete conflict.locks[row.key];
 assert.match(previewArtStyle(conflict).full,/薄层罩染/);
});

test('protected target blocks adoption and strength cannot expand a background to the subject',()=>{
 const guarded=choice('watercolor','background');
 guarded.primary.picks.V34='high';
 assert.match(makeArtStyleBlock(guarded).text,/仅在背景表面/);
 guarded.protect.push('background');
 assert.throws(()=>makeArtStyleBlock(guarded),/受保护/);
});

test('full conversion needs an exact current selection and a new character invalidates the prior approval',()=>{
 const whole=choice('impasto','full',full);
 const request=withChoice(whole);
 const context=artSnapshotContext(snapshot(base));
 const approval=artApprovalKey(whole,context);
 assert.throws(()=>snapshot(request),/需要从工作台确认/);
 const accepted=snapshot({...request,artStyleApproval:approval});
 assert.match(generationPrompt(accepted),/转译已确认的整幅图面/);
 assert.throws(()=>snapshot({...request,artStyleApproval:approval},{...person,description:'新人物资料'}),/需要从工作台确认/);
 assert.throws(()=>snapshot({...request,sourceId:'new-scene',artStyleApproval:approval}),/需要从工作台确认/);
 assert.equal(Object.hasOwn(accepted,'artStyleApproval'),false);
});

test('person and free semantic object targets reject stale binding even after a previously valid confirmation',()=>{
 const context=artSnapshotContext(snapshot(base));
 const target=artTargets(context).find(target=>target.kind==='person'&&target.leaf==='clothing')!;
 const graph=choice('graphite','local',target);
 const request=withChoice(graph);
 assert.match(generationPrompt(snapshot({...request,artStyleApproval:artApprovalKey(graph,context)})),/测试人像的服装与配饰.*石墨/);
 assert.throws(()=>snapshot({...request,artStyleApproval:artApprovalKey(graph,context)},{...person,description:'变化了'}),/重新选择作用区/);
 const area=choice('gongbi','local',artSemanticTarget('底图已有折扇扇面',context)!);
 assert.throws(()=>snapshot(withChoice(area)),/需要从工作台确认/);
 assert.throws(()=>snapshot({...withChoice(area),sourceId:'new',artStyleApproval:artApprovalKey(area,context)}),/重新选择作用区/);
});

test('existing work art edit uses one current image and explicit edit references, without old prompt or person attachment',()=>{
 const draft=snapshot(base);
 const creation={id:'creation',assetId:'result',snapshot:draft,prompt:'历史摄影配方标记',actualReferenceIds:['source','face']} as Creation;
 const art=choice('gongbi','local',artSemanticTarget('折扇扇面',artEditContext(creation))!);
 const request:CreateRequest={kind:'generate',operation:'edit',parentCreationId:creation.id,editArtStyle:makeArtStyleBlock(art),
  artStyleApproval:artApprovalKey(art,artEditContext(creation)),modificationReferences:[{assetId:'ref-edit',instruction:'已选描绘参考'}]};
 const task=snapshot(request,person,[creation]);
 assert.equal(task.editArtStyle?.id,ART_STYLE_ID);
 assert.deepEqual(snapshotReferences(task),['result','ref-edit']);
 assert.match(generationPrompt(task),/仅在折扇扇面.*工笔/);
 assert.doesNotMatch(generationPrompt(task),/人物卡描述不能传到编辑任务|历史摄影配方标记/);
 assert.throws(()=>snapshot({...request,operation:'create'},person,[creation]),/仅可用于当前底图编辑/);
});

test('ordinary background and art-free generation requests stay independent',()=>{
 const bgTask=snapshot(withChoice(choice('screenprint','background')));
 const ordinary=snapshot(base);
 assert.deepEqual(snapshotReferences(bgTask),snapshotReferences(ordinary));
 assert.match(generationPrompt(bgTask),/艺术表现/);
 assert.doesNotMatch(generationPrompt(ordinary),/艺术表现/);
});
