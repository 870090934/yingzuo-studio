import assert from 'node:assert/strict';
import {applyCreativeColor} from '../../../../../src/shared/color/creation';
import {palette,swatch} from '../../../../../src/shared/color/color';
import {applyColors,colorTargets} from '../../../../../src/shared/color/mapping';
import {initialConfig,preview,validateChoice} from '../../../../../src/shared/configurator';
import {DEFAULT_PREFS,NATURAL_BODY_TEMPLATE} from '../../../../../src/shared/defaults';
import {generationPrompt,makeSnapshot,makeStoryboardSnapshots,snapshotReferences} from '../../../../../src/shared/domain';
import {photographyLibraries,workspaceParameterLibraries} from '../../../../../src/shared/parameter-catalog';
import {retainLockedFields} from '../../../../../src/shared/parameter-locks';
import {validatePhotography,type ModuleSelection} from '../../../../../src/shared/photography-registry';
import {newStoryboard,storyboardPresets} from '../../../../../src/shared/storyboard-presets';
import {FACE_ID,KEEP_FACE} from '../../../../../src/shared/face-morphology';
import {makeWardrobeBlock,wardrobeLibrary} from '../../../../../src/shared/wardrobe';
import type {CharacterCard,Creation,CreateRequest,GenerationInputs,Template} from '../../../../../src/shared/types';

const results:unknown[]=[];
const record=(caseId:string,observed:unknown)=>results.push({caseId,observed});
const prefs=structuredClone(DEFAULT_PREFS);
const rows=Object.values(photographyLibraries).map(library=>{
 const {preset,choice}=initialConfig(library);
 return {id:library.library_id,libraryVersion:library.version,preset,choice,text:preview(library,choice).text};
});
validatePhotography({schema:1,modules:rows});
const additions=['makeup_styling','pose_expression'].map(id=>{
 const lib=workspaceParameterLibraries[id];
 const {preset,choice}=initialConfig(lib);
 return {id,libraryVersion:lib.version,preset,choice};
});
assert.throws(()=>validatePhotography({schema:1,modules:[...rows,...additions]}),/未知或重复模块/);
assert.throws(()=>validatePhotography({schema:1,modules:[{...rows[0],libraryVersion:'legacy-test'}]}),/版本已变化/);
record('M01',{owners:rows.map(row=>row.id),eightOwnersRejected:true,oldLibraryRevisionRejected:true,
 savedRowFields:Object.keys(rows[0]).sort()});

const light=photographyLibraries.lighting;
const lightChoice=structuredClone(initialConfig(light).choice);
assert(lightChoice.layers&&lightChoice.layers.length>=2);
const [first,second]=lightChoice.layers;
first.instanceId='lamp-A';second.instanceId='lamp-B';
first.custom_values.LK='4200';delete first.selections.LK;
const p=palette([swatch('#3162C4')]);
const picks={'lamp-A':p.colors[0].id};
const rgb=applyColors(light,lightChoice,[],p,picks);
validateChoice(light,rgb);
assert.equal(rgb.layers![0].instanceId,'lamp-A');
assert.deepEqual(rgb.layers![0].selections.LC,['LC13']);
assert.equal(rgb.layers![0].custom_values.LK,undefined);
assert.equal(rgb.layers![0].selections.LK,undefined);
assert.deepEqual(rgb.layers![1],second);
assert.deepEqual(applyColors(light,lightChoice,['LK'],p,picks),lightChoice);
record('M07',{sameTarget:'lamp-A',newMode:'LC13',kelvinCleared:true,neighborUnchanged:true,kelvinLockProtects:true});

const reordered=structuredClone(lightChoice);
[reordered.layers![0],reordered.layers![1]]=[reordered.layers![1],reordered.layers![0]];
const correct=applyColors(light,reordered,[],p,picks);
assert.equal(correct.layers![1].colors?.rgb?.target_id,'lamp-A');
assert.deepEqual(correct.layers![0],reordered.layers![0]);
const renamed=structuredClone(lightChoice);
renamed.layers![0].instanceId='lamp-C';
assert(!colorTargets(light,renamed).some(target=>target.target_id==='lamp-A'));
assert.deepEqual(applyColors(light,renamed,[],p,picks),renamed);
const merged=retainLockedFields(light,rgb,reordered,['LC']);
assert.equal(merged.layers![0].instanceId,'lamp-B');
assert.equal(merged.layers![0].colors?.rgb?.target_id,'lamp-A');
validateChoice(light,merged);
record('M13',{directMapFollowsId:true,missingTargetNoChange:true,lockedCombinationAfterReorder:{
 receivingLayer:merged.layers![0].instanceId,storedBindingTarget:merged.layers![0].colors?.rgb?.target_id,
 acceptedByChoiceValidator:true}});

const card:CharacterCard={id:'synthetic-person',name:'合成人物测试卡',description:'独立人物输入',
 tags:[],sourceIds:['synthetic-face'],mainSourceId:'synthetic-face',referenceAssetIds:['synthetic-face'],
 versions:[],createdAt:1,updatedAt:1};
const wardrobe=makeWardrobeBlock(wardrobeLibrary.presets.find(preset=>preset.id==='WA_P_SATIN')!,true,['wa_dress_color'],'WA_P_SATIN');
const existingInputs:GenerationInputs={source:true,identity:true,recipe:true,decompose:false,white:false,
 parameters:[wardrobe,
  {id:'makeup_styling',name:'原妆造',text:'原妆造锚点'},
  {id:'skin_surface',name:'原肤质',text:'受保护的原肤质'}]};
const draft={sourceId:'synthetic-sample',prompt:'用户手写正文',inputs:existingInputs};
const colored=applyCreativeColor(draft,existingInputs,{id:'design_palette',name:'测试配色',text:'采用色相实验方向',
 designPalette:p},false);
assert.equal(colored.prompt,draft.prompt);
assert.equal(colored.sourceId,draft.sourceId);
const {parameters,...colorMask}=colored.inputs!;
const {parameters:beforeParameters,...beforeMask}=draft.inputs;
assert.deepEqual(colorMask,beforeMask);
assert.deepEqual(parameters?.slice(0,-1),beforeParameters);
record('M03',{editedOwner:'design_palette',preserved:['wardrobe_styling','makeup_styling','skin_surface','source','identity','prompt']});
assert.deepEqual(parameters?.[0]?.wardrobe?.locks,['wa_dress_color']);
assert.deepEqual(parameters?.[0]?.wardrobe,wardrobe.wardrobe);
record('M04',{individualColorAdoptionPreservesLockedWardrobe:true,wardrobeCombinationOwnerRegistered:false});

const modules=rows.filter(row=>['camera_variation','lighting'].includes(row.id))
 .map((row,index):ModuleSelection=>({...row,text:index===0?'当前组合照明标记':'当前组合镜头标记'}));
const template:Template={...NATURAL_BODY_TEMPLATE,kind:'generation',id:'night-m-photo-recipe',
 name:'测试摄影组合',version:12,instruction:modules.map(row=>row.text).join('\n'),photography:{schema:1,modules}};
const request:CreateRequest={kind:'generate',provider:'codex',mode:'reference',sourceId:draft.sourceId,characterId:card.id,
 count:1,batch:'variants',prompt:draft.prompt,inputs:{...draft.inputs,generationRecipeId:template.id,includePanelPrompt:true}};
const single=makeSnapshot(request,[card],[template],prefs,[]);
const singlePrompt=generationPrompt(single);
assert.equal(single.generationRecipe?.version,12);
assert.deepEqual(snapshotReferences(single),['synthetic-sample','synthetic-face']);
assert.match(singlePrompt,/当前组合照明标记[\s\S]*当前组合镜头标记/);
assert.match(singlePrompt,/用户手写正文/);
assert.deepEqual(single.inputs?.parameters,existingInputs.parameters);
assert.throws(()=>makeSnapshot(request,[card],[],prefs,[]),/生图配方已不可用/);
record('M08',{frozenTemplateVersion:12,compiledRecipeAndHandwritten:true,photoModuleChoicesPromotedToDraftBlocks:false,
 independentReferenceOrder:snapshotReferences(single),missingRecipeRejected:true});

const plan=newStoryboard(storyboardPresets.find(row=>row.id==='window-light-3')!);
plan.shots[1].performance='第二镜独有动作标记';
plan.shots[1].omit=['source'];
const [a,b]=makeStoryboardSnapshots({...request,batch:'series',storyboard:plan},[card],[template],prefs,[]);
assert(a.storyboard?.shot.id!==b.storyboard?.shot.id);
assert.match(generationPrompt(b),/第二镜独有动作标记/);
assert.doesNotMatch(generationPrompt(a),/第二镜独有动作标记/);
assert.deepEqual(snapshotReferences(b),['synthetic-face']);
plan.shots[1].performance='另一次编辑';
assert.match(generationPrompt(b),/第二镜独有动作标记/);
assert.match(generationPrompt(b),/当前组合镜头标记/);
record('M09',{independentShots:plan.shots.length,keepsFrozenExceptionAndExplicitMask:true,sharesSelectedRecipeText:true});

const parent:Creation={id:'synthetic-parent',assetId:'synthetic-result',jobId:'synthetic-finished-job',createdAt:1,
 snapshot:single,prompt:single.prompt,actualReferenceIds:snapshotReferences(single)};
const parentBefore=JSON.stringify(parent);
const changedTemplate={...template,version:13,instruction:'新的工作台模板正文'};
const continued=makeSnapshot({kind:'generate',parentCreationId:parent.id,operation:'create',mode:'reference',
 referenceChoice:'current',characterId:'unrelated-person',prompt:'测试本次继续'},[],[changedTemplate],prefs,[parent]);
assert.equal(continued.identity?.cardId,card.id);
assert.equal(continued.generationRecipe,undefined);
assert.match(generationPrompt(continued),/当前组合照明标记/);
assert.doesNotMatch(generationPrompt(continued),/新的工作台模板正文/);
assert.equal(JSON.stringify(parent),parentBefore);
record('M10',{inheritsFrozenIdentity:true,usesHistoricalContext:true,reopensCombinationAsEditableModules:false,originalUntouched:true});

const guarded=makeSnapshot({...request,inputs:{...request.inputs!,
 bodyTemplateId:NATURAL_BODY_TEMPLATE.id,parameters:[...existingInputs.parameters!,
 {id:FACE_ID,name:'面部测试',text:'不得传递的面部几何替换测试标记'}]}},
 [card],[template,NATURAL_BODY_TEMPLATE],prefs,[]);
const guardedPrompt=generationPrompt(guarded);
assert(guardedPrompt.includes(KEEP_FACE));
assert(!guardedPrompt.includes('不得传递的面部几何替换测试标记'));
assert.equal(guarded.bodyTemplate?.instruction,NATURAL_BODY_TEMPLATE.instruction);
assert.equal(card.updatedAt,1);
record('M14',{frozenBodyTemplate:guarded.bodyTemplate?.version,keepsCardFace:true,cardUnchanged:true});

console.log(JSON.stringify({kind:'isolated_production_helpers',remoteModelRequests:0,results},null,2));
