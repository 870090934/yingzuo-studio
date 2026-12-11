import test from 'node:test';
import assert from 'node:assert/strict';
import {projectProfessionalBlock,replaceProfessionalLeaf,resolveProfessionalClaims,type ProfessionalClaim} from '../src/background/p06-professional';
import {compileOwner} from '../src/background/look-owners';
import {blank,fromPreset,type Choice} from '../src/shared/configurator';
import {workspaceParameterLibraries as libs} from '../src/shared/parameter-catalog';
import {previewPose} from '../src/shared/pose-expression';
import {makeSceneBlock} from '../src/shared/scene-styling';
import {makeWardrobeBlock} from '../src/shared/wardrobe';
import {makeVisualEffectBlock} from '../src/shared/visual-effects';
import {makeArtStyleBlock,newArtChoice} from '../src/shared/art-style/recipe';
import {artPreset} from '../src/shared/art-style/catalog';
import {neutralRecipe,gradingDescription} from '../src/shared/color/grading';
import {designDescription} from '../src/shared/color/creation';
import {palette,swatch} from '../src/shared/color/color';
import type {DraftTarget} from '../src/shared/draft-target';

const scope={kind:'single'} as const;
const target:DraftTarget={draftId:'test-draft',scope};
function ownerBlock(owner:string,choice:Choice,compact=false){
  return compileOwner({lib:libs[owner],locks:[]},choice,compact).block;
}
function claim(id:string,valueKey:string,advice=false):ProfessionalClaim{
  return {target,owner:'lighting',field:'CR',purpose:'parameterSection',valueKey,level:'professional-or-manual',
    source:{kind:advice?'adoptedAdvice':'professional',owner:'lighting',objectId:id,version:7,
      contributionKey:'lighting.CR.global',...(advice?{receiptId:id}:{})}};
}

test('专业字段同源与异源合流，撤下一项、撤到零、同级冲突及保护优先',()=>{
  const a=claim('owner','CR02'),b=claim('confirmed-op','CR02',true);
  const [initial]=resolveProfessionalClaims(target,[a,a,b]);
  assert.equal(initial.effectiveSources.length,2);assert.equal(initial.decision.state,'selected');
  assert.equal(resolveProfessionalClaims(target,[b])[0].effectiveSources.length,1);
  assert.deepEqual(resolveProfessionalClaims(target,[]),[]);
  const conflict=resolveProfessionalClaims(target,[a,{...b,valueKey:'CR03'}])[0];
  assert.equal(conflict.decision.state,'choose');assert.deepEqual(conflict.effectiveSources,[]);
  const protectedDecision=resolveProfessionalClaims(target,[{...a,level:'protection'},{...b,valueKey:'CR03'}])[0];
  assert.equal(protectedDecision.decision.state,'selected');assert.deepEqual(protectedDecision.effectiveSources,[a.source]);
  assert.equal(resolveProfessionalClaims(target,[a,{...b,forbidden:true}])[0].decision.state,'blocked');
});
test('同值不能跨镜、跨稿、跨灯或借未确认回执',()=>{
  const a=claim('owner','CR02'),b=claim('advice','CR02',true);
  assert.throws(()=>resolveProfessionalClaims({draftId:'different',scope},[a]),/SCOPE_MISMATCH/);
  assert.throws(()=>resolveProfessionalClaims({...target,scope:{kind:'seriesShot',planId:'a',planRevision:1,shotId:'b'}},[a]),/SCOPE_MISMATCH/);
  assert.throws(()=>resolveProfessionalClaims(target,[{...b,source:{...b.source,receiptId:undefined}}]),/SOURCE_UNMAPPED/);
  assert.throws(()=>resolveProfessionalClaims(target,[a,{...a,source:{...a.source,version:8}}]),/SOURCE_STALE/);
  assert.equal(resolveProfessionalClaims(target,[{...a,instanceId:'left'},{...a,instanceId:'right'}]).length,2);
});
test('CR02 长短稿从同一选项投影；改文、旧自由块及局改不反解',()=>{
  const choice:Choice={...blank(),selections:{CR:['CR02']}};
  for(const compact of [false,true]){
    const block=ownerBlock('lighting',choice,compact),p=projectProfessionalBlock(block,scope);
    assert.equal(p.status,'mapped',p.reason??'');assert.equal(p.text,block.text);
    assert.deepEqual(p.fields,[{key:'CR',value:'CR02',kind:'discrete',optionIds:['CR02']}]);
    assert.equal(projectProfessionalBlock({...block,text:block.text+'私改'},scope).status,'opaque');
    assert.equal(projectProfessionalBlock({...block,lookChoice:undefined,optionIds:undefined},scope).status,'opaque');
    assert.equal(projectProfessionalBlock(block,{kind:'localEdit',creationId:'original',baseAssetId:'image'}).status,'omitted');
  }
});
test('原库画幅保留原生路由、单灯稳定实例和关闭层',()=>{
  const aspect=libs.camera_variation.variables.find(v=>v.id==='aspect_ratio')!.options[0].id;
  const c=ownerBlock('camera_variation',{...blank(),selections:{aspect_ratio:[aspect]}});
  assert.ok(c.ratio);assert.equal(projectProfessionalBlock(c,scope).fields.find(f=>f.key==='aspect_ratio')?.kind,'native');
  const layer={...blank(),enabled:true,instanceId:'light-r',selections:{LS:['LS03'],LH:['LH02']}};
  const lights=ownerBlock('lighting',{...blank(),layers:[{...layer,enabled:false,instanceId:'off'},layer]});
  const p=projectProfessionalBlock(lights,scope);assert.equal(p.status,'mapped',p.reason??'');
  assert.ok(p.fields.some(f=>f.key==='LH'&&f.instanceId==='light-r'));assert.ok(!p.fields.some(f=>f.instanceId==='off'));
  assert.equal(projectProfessionalBlock(ownerBlock('lighting',{...blank(),layers:[{...layer,instanceId:undefined}]}),scope).status,'opaque');
});
test('单叶手改保全完整/精简原包装；锁、多项、补充及破损包装分开拒绝',()=>{
  const lib=libs.lighting,choice={...blank(),selections:{CR:['CR02']}};
  const replacement='保留人物右颊暗部的层次。';
  for(const compact of [false,true]){
    const block=ownerBlock('lighting',choice,compact);
    const wrapped=replaceProfessionalLeaf(block,replacement,scope)!;
    assert.equal(wrapped,'人物光比：'+replacement+'\n'+lib.template.suffix);
    assert.equal(replaceProfessionalLeaf(block,wrapped,scope),wrapped);
    assert.equal(replaceProfessionalLeaf(block,'人物光比：'+replacement,scope),undefined);
    assert.equal(replaceProfessionalLeaf(block,replacement+'\n另加一句',scope),undefined);
    const locked={id:'lighting',version:8,config:{choice,preset:'',favorites:[],cards:false,compact,lockedVariables:['CR']}};
    assert.equal(replaceProfessionalLeaf(block,replacement,scope,locked),undefined);
  }
  const supplemented=ownerBlock('lighting',{...choice,supplement:'服装明暗以原图为准。'});
  assert.equal(replaceProfessionalLeaf(supplemented,replacement,scope),undefined);
  const second=lib.variables.find(v=>v.id==='SD')!.options[0].id;
  const multi=ownerBlock('lighting',{...choice,selections:{...choice.selections,SD:[second]}});
  assert.equal(replaceProfessionalLeaf(multi,replacement,scope),undefined);
});
for(const owner of ['skin_surface','image_quality','female_body','photographic_color','makeup_styling','face_morphology','pose_expression','wardrobe_styling','scene_styling','visual_effects']){
  test('配置器实际采用块 '+owner,()=>{
    const lib=libs[owner],preset=lib.presets[0];
    const choice=fromPreset(preset);
    if(owner==='visual_effects')choice.custom_values.target='当前布景左侧已指定的窗玻璃';
    if(choice.layers)choice.layers.forEach((layer,i)=>{layer.instanceId='original-layer-'+i;});
    const block=owner==='wardrobe_styling'?makeWardrobeBlock(choice,false,[],preset.id)
      :owner==='scene_styling'?makeSceneBlock({choice,compact:false,preset:preset.id})
      :owner==='visual_effects'?makeVisualEffectBlock(choice,false)
      :owner==='pose_expression'?{...ownerBlock(owner,choice),text:previewPose(lib,choice,false).text}
      :ownerBlock(owner,choice);
    if(owner==='female_body')Object.assign(block,{bodySubject:{cardId:'card',revision:'2'}});
    const p=projectProfessionalBlock(block,scope);
    assert.equal(p.status,'mapped',p.reason??'');assert.equal(p.text,block.text);assert.ok(p.fields.length>0);
    if(owner==='female_body')assert.ok(p.fields.every(f=>f.instanceId?.includes('card')));
    assert.equal(projectProfessionalBlock({...block,text:block.text+'改'},scope).status,'opaque');
  });
}
test('背景丝印只显示所选区；艺术整人物须走原授权',()=>{
  const c=newArtChoice(artPreset('screenprint')!,'background',{kind:'background'});
  const p=projectProfessionalBlock(makeArtStyleBlock(c),scope);
  assert.equal(p.status,'mapped');assert.ok(p.fields.every(f=>f.instanceId==='background'));
  const full=makeArtStyleBlock(newArtChoice(artPreset('impasto')!,'full',{kind:'full'}));
  assert.equal(projectProfessionalBlock(full,scope).status,'opaque');
});
test('图像处理数值与已采用色板保留各自用途',()=>{
  const r=neutralRecipe();r.temperature=0.35;
  const g=projectProfessionalBlock({id:'color_grading',name:'摄影调色',text:gradingDescription(r,'技术'),gradingRecipe:r},scope);
  assert.equal(g.fields.find(f=>f.key==='temperature')?.kind,'processing');
  assert.ok(!g.fields.some(f=>f.key==='lutStrength'));
  const p=palette([swatch('#3264a8')]);
  const b={id:'design_palette',name:p.name,designPalette:p,text:designDescription(p,'混合')};
  assert.equal(projectProfessionalBlock(b,scope).fields[0].kind,'semantic');
  assert.equal(projectProfessionalBlock({...b,text:'仅显示名称'},scope).status,'opaque');
});
