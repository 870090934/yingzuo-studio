// Run with the repository's tsx. Inputs are synthetic and use the pinned production registry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT_PREFS} from '../../../src/shared/defaults';
import {makeSnapshot,generationPrompt,snapshotReferences,makeStoryboardSnapshots} from '../../../src/shared/domain';
import {workspaceParameterLibraries as libs} from '../../../src/shared/parameter-catalog';
import {blank,fromPreset,preview,validateChoice} from '../../../src/shared/configurator';
import {makeWardrobeBlock,mergeWardrobePreset,wardrobeLibrary} from '../../../src/shared/wardrobe';
import {makeSceneBlock,sceneAnchors} from '../../../src/shared/scene-styling';
import {makeVisualEffectBlock} from '../../../src/shared/visual-effects';
import {artPreset} from '../../../src/shared/art-style/catalog';
import {newArtChoice,makeArtStyleBlock} from '../../../src/shared/art-style/recipe';
import {newStoryboard,storyboardPresets} from '../../../src/shared/storyboard-presets';
import type {CharacterCard,CreateRequest} from '../../../src/shared/types';
import type {ParameterBlock} from '../../../src/shared/parameter-blocks';

const out:Record<string,{status:string,actual:unknown,detail?:string}>={};
function run(id:string,fn:(record:(v:unknown)=>void)=>void){
 let actual:unknown=null;
 try{fn(v=>{actual=v});out[id]={status:'PASS',actual}}
 catch(err){out[id]={status:'FAIL',actual,detail:String(err)}}
}
const card:CharacterCard={id:'A',name:'合成人物A',description:'',mainSourceId:'face-A',sourceIds:['face-A','unused'],referenceAssetIds:['face-A'],tags:[],versions:[],createdAt:1,updatedAt:1};
const base:CreateRequest={kind:'generate',mode:'prompt',prompt:'本轮合成棚拍',characterId:card.id,sourceId:'off-sample',
 inputs:{source:false,identity:true,recipe:true,white:false,decompose:false},preserveFrom:{identity:['人物'],reference:[]}};
function freeze(blocks:ParameterBlock[],person=card){
 return makeSnapshot({...base,inputs:{...base.inputs!,parameters:blocks}},[person],[],DEFAULT_PREFS,[]);
}
function field(id:string,sel:Record<string,string[]>,short=false):ParameterBlock{
 const lib=libs[id],choice={...blank(),selections:sel};
 validateChoice(lib,choice);const p=preview(lib,choice,short);
 assert.ok(p.text&&p.codes.length);return {id,name:lib.name,text:p.text,optionIds:p.codes};
}
const wardrobeChoice={...blank(),selections:{wa_dress:['WA_DRESS_ROMANCE'],wa_dress_trim:['WA_DRESS_TRIM_CUFF'],wa_chest:['WA_CHEST_ROUND']}};
const locks=['wa_chest','wa_dress_trim'];
const clothes=()=>makeWardrobeBlock(wardrobeChoice,false,locks,'');
const art=()=>makeArtStyleBlock(newArtChoice(artPreset('screenprint')!,'background',{kind:'background'}));
function effect(key:string,target?:string){
 const choice=fromPreset(libs.visual_effects.presets.find(p=>p.selections.effect.includes(key))!);
 if(target)choice.custom_values.target=target;
 return makeVisualEffectBlock(choice,false);
}
function scene(key:string){
 return fromPreset(libs.scene_styling.presets.find(p=>p.id==='SCP_'+key)!);
}
const sblock=(choice:ReturnType<typeof scene>)=>makeSceneBlock({choice,preset:'',compact:false,lockedVariables:[]});
function capture(s:ReturnType<typeof freeze>){return {attachments:snapshotReferences(s),identity:s.identity?.cardId,blocks:s.inputs?.parameters?.map(b=>[b.id,b.optionIds]),prompt:generationPrompt(s)}}
for(const [id,slot,code] of [['A01','eyeliner','MU_LINER_UP'],['A02','hair_form','HA_FORM_BOB']]){
 run(id,record=>{
  const before=freeze([]),block=field('makeup_styling',{[slot]:[code]}),after=freeze([block]);
  record(capture(after));assert.deepEqual(after.identity,before.identity);assert.deepEqual(snapshotReferences(after),['face-A']);
  assert.deepEqual(after.inputs?.parameters?.map(b=>b.optionIds),[[code]]);assert.ok(generationPrompt(after).includes(block.text));
 });
}
run('A03',record=>{
 const skin=field('skin_surface',{texture:['TX03']});
 const s=freeze([skin],{...card,description:'旧卡肤色必须为深铜色，肤质必须重度磨皮。'});
 const c=capture(s);record(c);assert.ok(c.prompt.includes(skin.text));assert.ok(!c.prompt.includes('肤质必须重度磨皮'),'未勾选的旧卡描述进入最终正文');
});
run('A04',record=>{const c=capture(freeze([clothes()]));record(c);assert.deepEqual(c.attachments,['face-A']);assert.ok(c.prompt.includes(clothes().text));});
run('A05',record=>{
 const p=field('pose_expression',{base:['PE_BASE_TURN']}),w=clothes(),old=freeze([w]),c=capture(freeze([w,p]));
 record(c);assert.deepEqual(c.blocks?.[0],capture(old).blocks?.[0]);assert.deepEqual(w.wardrobe?.locks,locks);assert.ok(w.optionIds?.includes('WA_DRESS_TRIM_CUFF'));assert.match(c.prompt,/两圈袖口及各自接缝/);assert.match(c.prompt,/胸针/);assert.ok(c.prompt.includes(p.text));
});
for(const [id,scheme,attr,anchor,slot,variable,code] of [
 ['A06','PINK','primary','S01','support_target','base','PE_BASE_SIT'],
 ['A07','COURT','prop','P01','right_hand_target','right_hand','PE_R_HAND_GRIP']]){
 run(id,record=>{
  const choice=scene(scheme),obj=sceneAnchors(choice).find(o=>o.id===anchor)!;
  const pose={...field('pose_expression',{[variable]:[code]}),poseSceneTargets:{[slot]:{id:obj.id,name:obj.name}}};
  const valid=generationPrompt(freeze([sblock(choice),pose]));choice.selections[attr]=[];
  let reason='';try{generationPrompt(freeze([sblock(choice),pose]))}catch(err){reason=String(err)}
  record({bound:obj.name,code,validBefore:valid.includes(pose.text),afterRemoval:reason});
  assert.match(reason,/已不在当前场景/);
 });
}
run('A08',record=>{
 const b=field('female_body',{legs:['LG10'],physics:['PH09']});const camera=field('camera_variation',{shot_size:['S11']});
 const c=capture(freeze([camera,b]));record(c);assert.ok(c.prompt.includes(camera.text)&&c.prompt.includes(b.text));assert.match(c.prompt,/不拉伸主体/);assert.match(c.prompt,/身材指本次选定的身材设定/);
});
run('A11',record=>{
 const l=field('lighting',{EL:['EL02']}),opts={iso:['IS08'],noise:['DN05'],grain:['FG07'],denoise:['NR05']},q=field('image_quality',opts);
 const c=capture(freeze([l,q])),issues=preview(libs.image_quality,{...blank(),selections:opts}).issues;record({...c,issues});for(const b of [l,q])assert.equal(c.prompt.split(b.text).length,2);assert.ok(issues.length,'强降噪与强烈高感噪点均输出，缺少组合提示');
});
run('A13',record=>{
 const c=capture(freeze([art()]));record(c);assert.deepEqual(c.attachments,['face-A']);assert.match(c.prompt,/背景表面/);assert.match(c.prompt,/所有人物继续保持原摄影质感/);
});
for(const [id,scheme,attr,anchor,fx] of [['A14','PINK','opening','W01','window_mist'],['A15','FITTING','reflection','M01','reflection_mismatch']]){
 run(id,record=>{const choice=scene(scheme),obj=sceneAnchors(choice).find(o=>o.id===anchor)!;
  const target=anchor+' '+obj.name,visual=effect(fx,target);assert.ok(generationPrompt(freeze([sblock(choice),visual])).includes(target));
  choice.selections[attr]=[];assert.ok(!sceneAnchors(choice).some(o=>o.id===anchor));
  let sent='',error='';try{sent=generationPrompt(freeze([sblock(choice),visual]))}catch(err){error=String(err)}
  record({absent:anchor,remaining:sceneAnchors(choice).map(o=>o.id),target,finalPrompt:sent,error});assert.ok(error||!sent.includes(target),'已删除场景物件仍出现在特效正文');
 });
}
const plan=()=>newStoryboard(storyboardPresets.find(p=>p.id==='pink-room-9')!);
const shots=(b:ReturnType<typeof plan>)=>makeStoryboardSnapshots({...base,batch:'series',storyboard:b,inputs:{...base.inputs!,source:true}},[card],[],DEFAULT_PREFS,[]);
run('A16',record=>{const b=plan();b.shots[2].performance='仅第三镜转向左肩';const s=shots(b);record(s.map(x=>({id:x.storyboard?.shot.id,who:x.identity?.cardId,refs:snapshotReferences(x)})));assert.equal(s.length,9);for(const [i,x] of s.entries()){assert.deepEqual(x.identity,s[0].identity);assert.equal(generationPrompt(x).includes('仅第三镜转向左肩'),i===2);}});
run('A17',record=>{const b=plan();b.shots[2].omit=['source'];const refs=shots(b).map(snapshotReferences);record(refs);for(const [i,r] of refs.entries())assert.deepEqual(r,i===2?['face-A']:['off-sample','face-A']);});
run('A18',record=>{const b=plan(),frozen=shots(b),old=frozen.map(x=>x.storyboard!.shot.id);b.shots.reverse();const current=shots(b).map(x=>x.storyboard!.shot.id);record({old,current});assert.deepEqual(current,[...old].reverse());assert.deepEqual(frozen.map(x=>x.storyboard!.shot.id),old);});
run('A23',record=>{
 const choice=mergeWardrobePreset(wardrobeChoice,fromPreset(wardrobeLibrary.presets[0]),locks);
 assert.deepEqual(choice.selections.wa_chest,['WA_CHEST_ROUND']);
 const w=makeWardrobeBlock(choice,false,locks,''),lip=field('makeup_styling',{lip_color:['MU_LIPS_BRICK']});
 const c=capture(freeze([w,lip]));record(c);assert.ok(c.prompt.includes(w.text));assert.match(c.prompt,/胸针/);assert.ok(c.prompt.includes(lip.text));
});
run('A24',record=>{const fx=effect('ground_mist'),ink=art();const c=capture(freeze([fx,ink]));record(c);assert.ok(c.prompt.includes(fx.text)&&c.prompt.includes(ink.text));assert.deepEqual(c.attachments,['face-A']);});
run('A30',record=>{const original=freeze([]);const parent={id:'work',assetId:'origin-frame',jobId:'parent',createdAt:1,snapshot:original,prompt:'旧原文',actualReferenceIds:['face-A']};
 const s=makeSnapshot({kind:'generate',operation:'edit',parentCreationId:'work',faceEdit:{subject:'唯一人物',changes:[{field:'cupid_bow',direction:'soften',strength:'medium'}]},modifications:''},[card],[],DEFAULT_PREFS,[parent]);const c=capture(s);record(c);assert.deepEqual(c.attachments,['origin-frame']);assert.deepEqual(s.identity,original.identity);assert.match(c.prompt,/保留口宽、唇体量、嘴角表情/);
});
import {initialConfig} from '../../../src/shared/configurator';
import {applyColors,colorTargets} from '../../../src/shared/color/mapping';
import {palette,swatch} from '../../../src/shared/color/color';
import {compileOwner} from '../../../src/background/look-owners';
import {retainLockedFields} from '../../../src/shared/parameter-locks';

run('A09',record=>{
 const lib=libs.camera_variation,active={...blank(),selections:{aspect_ratio:['R02'],focal_length:['F10']}};
 const incoming={...blank(),selections:{shot_size:['S10'],focal_length:['F08']}};
 const locks=['aspect_ratio','focal_length'],selected=retainLockedFields(lib,active,incoming,locks);
 const cam=compileOwner({lib,locks},selected,false).block;
 const color=field('photographic_color',{PC_H01_SKIN_POLICY:['PC_H01_SKIN_POLICY_BASE']});
 const before=freeze([cam]),after=freeze([cam,color]);record({cam,after:capture(after),beforeRatio:before.ratio});
 assert.equal(cam.ratio,'3:4');assert.equal(after.ratio,cam.ratio);assert.deepEqual(selected.selections.focal_length,['F10']);
 assert.ok(generationPrompt(after).includes(color.text));assert.deepEqual(after.inputs?.parameters?.[0],before.inputs?.parameters?.[0]);
});
run('A10',record=>{
 const lib=libs.lighting,c=initialConfig(lib).choice,layer=c.layers![0];
 layer.selections.LK=['LK02'];const p=palette([swatch('#247ACC')]),t=colorTargets(lib,c)[0];
 const apply=(locks:string[])=>applyColors(lib,c,locks,p,{[t.target_id]:p.colors[0].id});
 const blocked=apply(['LK']),changed=apply([]),v=changed.layers![0];
 record({original:layer.selections,locked:blocked.layers![0].selections,changed:v.selections,rgb:v.custom_values.rgb,protectedTarget:colorTargets(lib,c,['LK'])[0].locked});
 assert.deepEqual(blocked,c);assert.equal(v.selections.LK,undefined);assert.deepEqual(v.selections.LC,['LC13']);assert.equal(v.custom_values.rgb,'#247ACC');assert.deepEqual(changed.layers![1],c.layers![1]);
});
run('A12',record=>{
 const lib=libs.photographic_color,c={...blank(),custom_values:{PC_A01_TONE:'背景专用青灰'},selections:{}};
 const color=compileOwner({lib,locks:['PC_A01_TONE']},c,false).block,ink=art(),s=freeze([color,ink]),v=capture(s);record(v);
 assert.ok(v.prompt.includes('背景专用青灰'));assert.ok(v.prompt.includes(color.text)&&v.prompt.includes(ink.text));assert.match(v.prompt,/所有人物继续保持原摄影质感/);
});


const path=join(dirname(fileURLToPath(import.meta.url)),'evidence','probe.json');
fs.writeFileSync(path,JSON.stringify(out,null,2)+'\n');
for(const [id,v] of Object.entries(out))console.log([id,v.status,v.detail].filter(Boolean).join(' '));
process.exitCode=Object.values(out).some(v=>v.status==='FAIL')?1:0;
