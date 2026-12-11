import {blockRatio} from '../shared/camera-ratio';
import {bodyPresetOrigin} from '../shared/body-configuration';
import {draftSignature} from '../shared/draft-comparison';
import {reconcileImportedPalettes} from '../shared/color/photographic';
import type {StudioAsset} from '../shared/color/assets';
import {CandidatePalette} from './CandidatePalette';
import {StudioDialog,type StudioResult} from './color-studio/Studio';
import {applyColors,clearColor,colorTargets} from '../shared/color/mapping';
import {VariableHelp,LibraryHelp,PresetHelp,ParameterNotes,ParameterExplanationToggle,useParameterExplanations} from './ParameterHelp';
import {ParameterReference} from './ParameterReference';
import {referenceForPreset,professionalReferenceUrl} from './professional-reference-images';
import {matchesHelp} from '../shared/parameter-help';
import {effectSceneCandidates,effectSceneField,effectSceneTargetText,visualEffectTargetChanged,visualEffectUsesTarget,clearChangedVisualEffectTarget,makeVisualEffectBlock,previewVisualEffects,visualEffectEditorState,visualEffectFieldVisible,VISUAL_EFFECTS_ID,type EffectSceneSelection} from '../shared/visual-effects';
import {VisualEffectsGuide} from './VisualEffectsGuide';
import {PoseReferenceContext,type PoseReferenceProps} from './PoseReferenceContext';
import {POSE_LIBRARY_ID,clearChangedPoseTarget,pickPosePreset,poseTargetRequired,previewPose} from '../shared/pose-expression';
import {retainLockedFields} from '../shared/parameter-locks';

import {changeCoordinates} from '../shared/light-position';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {workspaceParameterLibraries,parameterGroups} from '../shared/parameter-catalog';
import {changeWardrobeField,makeWardrobeBlock,mergeWardrobePreset,previewWardrobe,wardrobeEditorState,wardrobeFieldVisible,wardrobeLibrary,wardrobeOptionVisible,WARDROBE_ID} from '../shared/wardrobe';
import {WardrobeOverview,WardrobeReferences} from './WardrobePreview';
import {blank,changeFoundation,customPresetGroups,defaultCustomPresetGroup,effective,fromPreset,initialConfig,original,preview,randomChoice,readLibrary,type Choice,type Fields,type Layer,type ConfigState,type Library,type Preset,type Variable} from '../shared/configurator';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {applyScenePreset,makeSceneBlock,previewScene,sceneEditorState,scenePoseIssue,sceneReferenceIssue,sceneTargetKeys,SCENE_ID,type SceneContext,type SceneTargetKey,type SceneTargets} from '../shared/scene-styling';
import {PoseSceneTargetPicker,ScenePlan,ScenePresetScope,SceneSources} from './SceneControls';
import {downloadBlob,rpc} from './api';
import {Field,Icon,Modal} from './common';

const cameraSections=[
 {title:'镜头与取景',hint:'焦距、景别与拍摄距离',icon:'crop',fields:['focal_length','shot_size','distance']},
 {title:'机位与视角',hint:'相机高度、方向与俯仰角度',icon:'settings',fields:['height','direction','tilt']},
 {title:'构图与成像',hint:'画面构图、景深与画幅比例',icon:'image',fields:['composition','depth_of_field','aspect_ratio']},
];
import {ParameterDataEditor} from './ParameterDataEditor';
import {activeField,referencesOf,selectAttribute,updateCover} from '../shared/configurator';
import {matchQualityDevice,qualityContextWarnings} from '../shared/image-quality';
import {applySuggestedFields,compileFaceAdjustment,FACE_ID,faceBlockForIdentity} from '../shared/face-morphology';
import type {Values} from '../shared/configurator';
import {adoptedSkinMakeup,chooseMakeupPreset,makeupLibraryId,type MakeupPresetScope} from '../shared/makeup-styling';
import {makeupReferences} from './makeup-references';
import {isExtensionOwner,verifyExtensionContext,type ExtensionContext,type ExtensionReview} from '../shared/content-extension-review';
import type {Template} from '../shared/types';
import {ContentExtensionReview} from './ContentExtensionReview';

type Saved={id:string;version:number;config:ConfigState};
type Props={initialId:string;startNewPreset?:boolean;newPresetGroup?:string;locate?:{fieldId?:string;presetId?:string};templates?:readonly Template[];activeBlocks?:ParameterBlock[];temporary?:boolean;makeupSection?:Exclude<MakeupPresetScope,'all'>;applyLabel?:string;suggestedParameters?:Values;faceIdentityProtected?:boolean;wardrobeSourceReady?:boolean;poseReference?:PoseReferenceProps;sceneContext?:SceneContext;onRemoveScene?:()=>Promise<void>;renderCategoryReverse?:(categories:readonly string[])=>ReactNode;notify:(text:string,error?:boolean)=>void;onApply:(block:ParameterBlock,append:boolean,sceneSelection?:EffectSceneSelection)=>Promise<void>|void};
let pendingSave=Promise.resolve();
const categories=(l:Library,p:Preset)=>(l.source_library_id??l.library_id)==='photographic_color'&&p.category==='photography'?'真实摄影':(l.source_library_id??l.library_id)==='photographic_color'&&p.category==='art_color'?'艺术美学':p.category||(p.custom?'我的预设':l.name);
function cleanChoice(lib:Library,c:Choice):Choice{
 const out=blank();if(c.adoptedPalette)out.adoptedPalette=structuredClone(c.adoptedPalette);if(c.gradingRecipe&&lib.variables.some(v=>v.id==='grading'))out.gradingRecipe=structuredClone(c.gradingRecipe);if(c.colors)out.colors=Object.fromEntries(Object.entries(c.colors).filter(([id])=>lib.variables.some(v=>v.id===id)));if(c.supplement)out.supplement=c.supplement;
 for(const v of lib.variables){
  if(Object.hasOwn(c.selections,v.id))out.selections[v.id]=c.selections[v.id].filter(id=>id===original||v.options.some(o=>o.id===id));
  if(v.allow_custom&&Object.hasOwn(c.custom_values,v.id))out.custom_values[v.id]=c.custom_values[v.id];
 }
 if(c.layers)out.layers=c.layers.map(l=>({...cleanChoice(lib,l),instanceId:l.instanceId,enabled:l.enabled}));
 return out;
}
export function VerticalConfigurator({initialId,startNewPreset,newPresetGroup,locate,templates,activeBlocks=[],temporary=false,makeupSection,applyLabel,suggestedParameters,faceIdentityProtected,wardrobeSourceReady,poseReference,sceneContext,onRemoveScene,renderCategoryReverse,notify,onApply}:Props){
 const [id,setId]=useState(initialId),[ready,setReady]=useState(false),[loadError,setLoadError]=useState('');
 const previewedLocation=useRef<string|undefined>(undefined);
 const [records,setRecords]=useState<Record<string,ConfigState>>({});const versions=useRef<Record<string,number>>({});
 const [sessionPreview,setSessionPreview]=useState<{owner:string;settings:Pick<ConfigState,'choice'|'preset'|'compact'|'lockedVariables'>}>();
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[stars,setStars]=useState(false);
 const [extensionOpen,setExtensionOpen]=useState(false);
 const [categoryReverseSelection,setCategoryReverseSelection]=useState<readonly string[]>();
 const moreCommands=useRef<HTMLElement>(null);
 const activeExtensionContext=useRef<ExtensionContext>(null);
 const [makeupScope,setMakeupScope]=useState<MakeupPresetScope>('all');
 const [sceneScope,setSceneScope]=useState('');
 const adoptedScene=activeBlocks.find(block=>block.id===SCENE_ID);
 const adoptedEffectRef=useRef(activeBlocks.find(block=>block.id===VISUAL_EFFECTS_ID));
 const originalBinding=temporary?undefined:adoptedEffectRef.current?.effectSceneBinding;
 const [bindEffect,setBindEffect]=useState(!!originalBinding);
 const [effectHost,setEffectHost]=useState<(Pick<EffectSceneSelection,'field'|'anchorId'>&{instanceId?:string})|undefined>(originalBinding);
 const [effectScope,setEffectScope]=useState(originalBinding?.localScope??'');
 const adoptedPose=activeBlocks.find(block=>block.id===POSE_LIBRARY_ID);
 const [sceneDraft,setSceneDraft]=useState(()=>adoptedScene?.scene
  ?sceneEditorState(adoptedScene.scene):wardrobeSettings(initialConfig(workspaceParameterLibraries[SCENE_ID])));
 const [poseTargets,setPoseTargets]=useState<SceneTargets>(()=>adoptedPose?.poseSceneTargets??{});
 const adoptedPoseRef=useRef(adoptedPose);
 const [name,setName]=useState(''),[cat,setCat]=useState(''),[presetImage,setPresetImage]=useState('');
 const [saveOpen,setSaveOpen]=useState(false),[saving,setSaving]=useState(false);
 const [createPreset,setCreatePreset]=useState(false);
 const nameInput=useRef<HTMLInputElement>(null);
 const navigation=useRef<HTMLElement>(null);
 const presetHeading=useRef<HTMLHeadingElement>(null);
 const presetList=useRef<HTMLDivElement>(null);
 const parameterHeading=useRef<HTMLHeadingElement>(null);
 const previewHeading=useRef<HTMLHeadingElement>(null);

 function jumpTo(heading:HTMLHeadingElement|null){
  if(!heading||!navigation.current)return;
  const scroller=heading.closest<HTMLElement>('.modal-body');
  if(scroller){
   const offset=heading.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
   const padding=Number.parseFloat(getComputedStyle(scroller).paddingTop);
   scroller.scrollTop+=offset-padding-navigation.current.offsetHeight-8;
  }else{
   heading.scrollIntoView({block:'start'});
  }
  heading.focus({preventScroll:true});
 }
 useEffect(()=>{if(saveOpen){nameInput.current?.focus();nameInput.current?.select();}},[saveOpen]);
 const [showHelp,setShowHelp]=useState(false);
 const [explain,setExplain]=useParameterExplanations();

 const picker=useRef<HTMLInputElement>(null);
 useEffect(()=>{let live=true;pendingSave.then(()=>rpc<(Saved&{definition?:'bundled'})[]>('parameters.list',{compact:true})).then(rows=>{
  if(!live)return;const data:Record<string,ConfigState>={};
  for(const row of rows){
   data[row.id]=row.definition==='bundled'?{...row.config,library:workspaceParameterLibraries[row.id]}:row.config;
   versions.current[row.id]=row.version;
  }
  if(temporary){
   const library=data[initialId]?.library;
   const editing=initialId===VISUAL_EFFECTS_ID?visualEffectEditorState(activeBlocks.find(block=>block.id===initialId)):{choice:blank(),preset:''};
   data[initialId]={...initialConfig(library??workspaceParameterLibraries[initialId]),library,...editing};
  }
  const frozenEffect=adoptedEffectRef.current;
  if(!temporary&&frozenEffect?.effectSceneBinding){
   data[VISUAL_EFFECTS_ID]={...(data[VISUAL_EFFECTS_ID]??initialConfig(workspaceParameterLibraries[VISUAL_EFFECTS_ID])),
    ...visualEffectEditorState(frozenEffect)};
  }
  const frozenPose=adoptedPoseRef.current;
  if(frozenPose?.poseSceneTargets&&frozenPose.lookChoice){
   data[POSE_LIBRARY_ID]={...(data[POSE_LIBRARY_ID]??initialConfig(workspaceParameterLibraries[POSE_LIBRARY_ID])),choice:frozenPose.lookChoice,preset:''};
  }
  setRecords(data);setReady(true);
 }).catch(e=>live&&setLoadError(e.message));return ()=>{live=false;};},[initialId,temporary]);
 const lib=records[id]?.library??workspaceParameterLibraries[id];
 const wardrobeMode=(lib.source_library_id??id)===WARDROBE_ID;
 const adoptedWardrobe=activeBlocks.find(block=>block.id===WARDROBE_ID);
 const [wardrobeDraft,setWardrobeDraft]=useState(()=>adoptedWardrobe?.wardrobe
  ?wardrobeEditorState(adoptedWardrobe.wardrobe):wardrobeSettings(initialConfig(workspaceParameterLibraries[WARDROBE_ID])));
 const savedState=records[id]??initialConfig(lib);
 const sceneMode=id===SCENE_ID;
 const baseState=sceneMode?{...savedState,...wardrobeSettings(sceneDraft)}:
  wardrobeMode?{...savedState,...wardrobeSettings(wardrobeDraft)}:savedState;
 const faceLibrary=(lib.source_library_id??id)===FACE_ID;
 const protectedFace=faceLibrary&&faceIdentityProtected;
 const adoptedFace=faceLibrary?activeBlocks.find(block=>block.id===FACE_ID):undefined;
 const state=sessionPreview?.owner===id?{...baseState,...sessionPreview.settings}
  :protectedFace&&id===FACE_ID&&adoptedFace?.lookChoice?{...baseState,choice:adoptedFace.lookChoice,preset:adoptedFace.presetOrigin?.id??''}:baseState;
 const [colorTarget,setColorTarget]=useState<string>(),[colorUndo,setColorUndo]=useState<{before:Choice;after:Choice;id:string}>();
 const poseLibrary=(lib.source_library_id??id)===POSE_LIBRARY_ID;
 const visualEffectsMode=(lib.source_library_id??id)===VISUAL_EFFECTS_ID;
 const adoptedEffect=visualEffectsMode?activeBlocks.find(block=>block.id===VISUAL_EFFECTS_ID):undefined;
 const lightingLayers=lib.repeat?.kind==='lighting';
 const choice=useMemo(()=>lightingLayers&&state.choice.layers?.some(layer=>!layer.instanceId)
  ?{...state.choice,layers:state.choice.layers.map(layer=>layer.instanceId?layer:{...layer,instanceId:crypto.randomUUID()})}
  :state.choice,[lightingLayers,state.choice]);
 const values=effective(lib,choice);
 const posePreview=poseLibrary?previewPose(lib,choice,state.compact,poseReference?.context):undefined;
 const sceneBindingAvailable=visualEffectsMode&&!temporary&&effectSceneField(choice);
 const candidateHosts=sceneBindingAvailable?effectSceneCandidates(choice,adoptedScene?.scene):[];
 const activeHost=bindEffect&&effectHost&&candidateHosts.find(anchor=>
  anchor.id===effectHost.anchorId&&anchor.field===effectHost.field&&
  adoptedScene?.scene?.hostInstances?.find(host=>host.anchorId===anchor.id&&host.field===anchor.field)?.instanceId===effectHost.instanceId);
 const boundTarget=activeHost?effectSceneTargetText(activeHost,effectScope):undefined;
 const result=sceneMode?previewScene(choice,state.compact):wardrobeMode?previewWardrobe(choice,state.compact):posePreview??(visualEffectsMode?previewVisualEffects(choice,state.compact,boundTarget):preview(lib,choice,state.compact,state.lockedVariables));
 const faceAdjustment=faceLibrary?compileFaceAdjustment(lib,choice,state.compact):undefined;
 const canApply=!!result.text&&!result.missing.length&&(!protectedFace||!!faceAdjustment);
 if(sceneBindingAvailable&&bindEffect&&!activeHost){
  result.text='';
  result.missing=result.missing.filter(item=>item!=='请写明现有对象或本次获准部位');
  result.missing.push(effectHost?'绑定的场景物件已不适用。请重新选择或切回文字':'请选择已采用的场景物件，或使用文字描述');
 }
 const activePoseTargets:SceneTargets=posePreview?Object.fromEntries(sceneTargetKeys.flatMap(key=>{
  const binding=poseTargets[key];return binding&&poseTargetRequired(key,posePreview.codes)&&posePreview.choice.custom_values[key]?.trim()?[[key,binding]]:[];
 })):{};
 const sceneIssue=sceneMode&&sceneContext?sceneReferenceIssue(choice,sceneContext):undefined;
 const poseSceneError=poseLibrary?scenePoseIssue(activePoseTargets,adoptedScene?.scene?.choice,result.codes):undefined;
 if(sceneIssue||poseSceneError)result.missing.push((sceneIssue??poseSceneError)!);
 const scenePoseWarning=sceneMode?scenePoseIssue(adoptedPose?.poseSceneTargets,choice,adoptedPose?.optionIds??[]):undefined;
 const colorLibrary=(lib.source_library_id??id)==='photographic_color';
 const qualityLibrary=(lib.source_library_id??id)==='image_quality';
 const makeupLibrary=(lib.source_library_id??id)===makeupLibraryId;
 const simpleLabels=faceLibrary||makeupLibrary||wardrobeMode||sceneMode||visualEffectsMode;
 const activeSkin=makeupLibrary?activeBlocks.find(block=>block.id==='skin_surface'):undefined;
 const skinMakeup=activeSkin&&adoptedSkinMakeup(workspaceParameterLibraries.skin_surface,activeSkin);
 const extensionAvailable=ready&&!temporary&&isExtensionOwner(id)&&id===lib.library_id&&!!records[id];
 const extensionContext=extensionAvailable?{
  owner:id,version:versions.current[id]??0,library:lib,config:{...savedState,choice},
  makeupScope:makeupLibrary?makeupSection??makeupScope:undefined,
  poseContext:poseLibrary?poseReference?.context:undefined,
  hasBoundSupport:poseLibrary?!!poseTargets.support_target:undefined
 }:undefined;
 useLayoutEffect(()=>{
  activeExtensionContext.current=extensionOpen?extensionContext??null:null;
  return ()=>{activeExtensionContext.current=null;};
 },[extensionOpen,extensionContext]);
 const activeMakeup=makeupLibrary?activeBlocks.find(block=>block.id===makeupLibraryId):undefined;
 if(qualityLibrary)result.issues.push(...qualityContextWarnings(result.codes,activeBlocks));
 const helpProps={lib,notify,save:temporary?undefined:(library:Library)=>update({library:readLibrary(library)})};
 const selected=lib.presets.find(p=>p.id===state.preset);
 const targets=colorTargets(lib,choice,state.lockedVariables);
 function acceptStudio(v:StudioResult){
  let next:Choice;
  if(v.kind==='recipe'){
   if(!qualityLibrary||state.lockedVariables?.some(k=>k==='grading'||k.startsWith('grading_')))return;
   next=structuredClone(choice);next.gradingRecipe=structuredClone(v.recipe);next.selections.grading=[];next.custom_values.grading=v.text;
   clearColor(next,'grading');
  }else{
   const picks=v.kind==='single'?{[colorTarget!]:v.id}:v.picks;
   next=applyColors(lib,choice,state.lockedVariables??[],v.palette,picks);
   if(qualityLibrary)delete next.gradingRecipe;
  }
  setColorUndo({before:choice,after:next,id});update({choice:next,preset:''});setColorTarget(undefined);
 }
 function persist(key:string,next:ConfigState){
  const saving=pendingSave.then(async()=>{versions.current[key]=await rpc<number>('parameters.save',{id:key,version:versions.current[key]??0,config:next});});
  pendingSave=saving.catch(()=>{});
  return saving;
 }
 async function adoptExtension(review:ExtensionReview){
  // Compare the preview capture after earlier saves complete. Never replace it with the latest version.
  const operation=pendingSave.then(async()=>{
   const current=activeExtensionContext.current;
   if(!current)throw Error('配置器已关闭，请重新预检');
   verifyExtensionContext(review,{...current,version:versions.current[current.owner]??0});
   const record=await rpc<Saved>('parameters.save',{id:review.owner,version:review.capturedVersion,config:review.next,readBack:true});
   if(record.id!==review.owner||record.version!==review.capturedVersion+1||draftSignature(record.config)!==draftSignature(review.next))
    throw Error('配置器保存回执不可用，请重新打开配置器核对');
   versions.current[record.id]=record.version;
   setRecords(previous=>({...previous,[record.id]:record.config}));
   return record.version;
  });
  pendingSave=operation.then(()=>{},()=>{});
  return operation;
 }
 function updateAt(key:string,next:ConfigState){
  setRecords(all=>({...all,[key]:next}));
  if(!temporary)void persist(key,next).catch(e=>notify('保存参数失败：'+e.message,true));
 }
 function wardrobeSettings(next:Pick<ConfigState,'choice'|'lockedVariables'|'compact'|'preset'>){
  const {choice,lockedVariables=[],compact,preset}=next;
  return {choice,lockedVariables,compact,preset};
 }
 function globalSettings(next:ConfigState):ConfigState{
  if(sceneMode)return {...next,...sceneEditorState(),library:next.library??lib};
  return wardrobeMode?{...next,...wardrobeEditorState(),library:next.library??lib}:next;
 }
 function update(patch:Partial<ConfigState>,previewOnly=false){
  const next={...state,choice,...patch};
  if(previewOnly||protectedFace){
   setSessionPreview({owner:id,settings:wardrobeSettings(next)});
   if(patch.library||patch.favorites||patch.cards!==undefined){
    const {library,favorites,cards}=next;
    const previous={...baseState,library,favorites,cards};
    if(patch.library){
     previous.choice=cleanChoice(patch.library,baseState.choice);
     previous.preset=patch.library.presets.some(preset=>preset.id===baseState.preset)?baseState.preset:'';
     previous.lockedVariables=baseState.lockedVariables?.filter(key=>patch.library!.variables.some(field=>field.id===key));
    }
    updateAt(id,globalSettings(previous));
   }
   return;
  }
  if(sessionPreview?.owner===id)setSessionPreview(undefined);
  if(sceneMode){
   setSceneDraft(wardrobeSettings(next));
   if(patch.library||patch.favorites||patch.cards!==undefined)updateAt(id,globalSettings(next));
   return;
  }
  if(!wardrobeMode){updateAt(id,next);return;}
  setWardrobeDraft(wardrobeSettings(next));
  if(patch.library||patch.favorites||patch.cards!==undefined)updateAt(id,globalSettings(next));
 }
 function switchTo(key:string){setSaveOpen(false);setSessionPreview(undefined);setId(key);setShowHelp(false);setQuery('');setCategory('');setStars(false);setMakeupScope('all');setSceneScope('');setName('');setCat('');setPresetImage('');}
 function pick(p:Preset,previewOnly=false){
  try{
   if(sceneMode){
    if(sceneScope&&state.lockedVariables?.includes(sceneScope))throw Error('此项已锁定，解锁后可载入对应参数');
    if(sceneScope&&!Object.hasOwn(p.selections,sceneScope)&&!Object.hasOwn(p.custom_values,sceneScope))throw Error('此预设没有定义所选参数');
    setSaveOpen(false);update({choice:applyScenePreset(p,state,sceneScope||undefined),preset:sceneScope?'':p.id},previewOnly);
    return;
   }
   const incoming=makeupLibrary?chooseMakeupPreset(lib,choice,p,makeupSection??makeupScope):fromPreset(p);
   if(temporary)delete incoming.supplement;
   const next=wardrobeMode?mergeWardrobePreset(choice,incoming,state.lockedVariables??[]):poseLibrary?pickPosePreset(lib,choice,p,state.lockedVariables):retainLockedFields(lib,choice,incoming,state.lockedVariables);
   if(visualEffectsMode){
    if(lockedVisualEffectTarget(next))throw Error('切换到另一效果或作用区前，请解锁并重新确认对象');
    clearChangedVisualEffectTarget(incoming,next,state.lockedVariables);
    if(!state.lockedVariables?.includes('target'))resetEffectScene();
   }
   if(poseLibrary)setPoseTargets(previous=>Object.fromEntries(Object.entries(previous).filter(([key])=>
    state.lockedVariables?.includes(key)||next.custom_values[key]===choice.custom_values[key]&&!Object.hasOwn(p.custom_values,key))));
   setSaveOpen(false);update({choice:next,preset:p.id},previewOnly);setName(p.name);setCat(p.category??'');setPresetImage(p.preview_image??'');
  }catch(e){notify((e as Error).message,true);}
 }
 function resetEffectScene(){
  setBindEffect(false);setEffectHost(undefined);setEffectScope('');
 }
 function lockedVisualEffectTarget(next:Choice){
  return state.lockedVariables?.includes('target')&&visualEffectTargetChanged(choice,next)&&
   (!!effectHost&&bindEffect||!!choice.custom_values.target?.trim()&&visualEffectUsesTarget(next));
 }
 function setField(v:Variable,ids:string[],custom?:string,sceneBinding?:SceneTargets[SceneTargetKey]){
  if(wardrobeMode){
   try{update({choice:changeWardrobeField(choice,v,ids,custom,state.lockedVariables??[])});}
   catch(e){notify((e as Error).message,true);}
   return;
  }
  const next=changeFoundation(lib,choice,v,ids,selected);
  clearColor(next,v.id);if(v.id==='grading'||v.parent_variable==='grading')delete next.gradingRecipe;
  next.selections[v.id]=ids;
  if(custom===undefined)delete next.custom_values[v.id];else next.custom_values[v.id]=custom;
  if(poseLibrary){
   clearChangedPoseTarget(choice,next,v.id,state.lockedVariables);
   setPoseTargets(previous=>Object.fromEntries(sceneTargetKeys.flatMap(key=>{
    const binding=key===v.id?sceneBinding:previous[key];
    return binding&&(key===v.id||next.custom_values[key]===choice.custom_values[key])?[[key,binding]]:[];
   })));
  }
  if(visualEffectsMode){
   if(lockedVisualEffectTarget(next)){
    notify('切换到另一效果或作用区前，请解锁并重新确认对象',true);return;
   }
   clearChangedVisualEffectTarget(choice,next,state.lockedVariables);
   if(visualEffectTargetChanged(choice,next)&&!state.lockedVariables?.includes('target'))resetEffectScene();
  }
  if(qualityLibrary&&v.id==='device'&&ids.length===1)matchQualityDevice(lib,next,ids[0],state.lockedVariables??[]);
  try{update({choice:retainLockedFields(lib,choice,next,state.lockedVariables),...(qualityLibrary&&!selected?.custom?{preset:''}:{})});}
  catch(e){notify((e as Error).message,true);}
 }
 function openSave(asNew=false,group?:string){
  if(saveOpen&&createPreset===asNew){nameInput.current?.focus();return;}
  setCreatePreset(asNew);
  setName(selected?.custom&&!asNew?selected.name:selected?selected.name+' · 我的组合':'我的'+lib.name.replace(/参数库$/,'')+'组合');
  setCat(selected?.custom&&!asNew?selected.category??defaultCustomPresetGroup:group??defaultCustomPresetGroup);
  setPresetImage(selected?.custom?selected.preview_image??'':'');setSaveOpen(true);
  if(saveOpen){nameInput.current?.focus();nameInput.current?.select();}
 }
 async function savePreset(asNew:boolean){
  const title=name.trim();if(!title||saving)return;
  const edit=selected?.custom&&!asNew?selected:undefined;
  const p:Preset={...edit,...(selected?.candidate_palette?{candidate_palette:structuredClone(selected.candidate_palette)}:{}),...fromPreset(choice),adoptedPalette:choice.adoptedPalette,id:edit?.id??'P-'+crypto.randomUUID(),name:title,
   category:cat.trim()||defaultCustomPresetGroup,preview_image:selected?.custom?selected.preview_image:undefined,reference_images:selected?.custom?selected.reference_images:undefined,custom:true};
  updateCover(p,presetImage.trim());
  setSaving(true);
  try{
   const library=readLibrary({...lib,presets:[p,...lib.presets.filter(x=>x.id!==p.id)]});
   const next={...state,choice,library,preset:p.id,favorites:[...new Set([...state.favorites,p.id])]};
   const settings=globalSettings(next);
   await persist(id,settings);setRecords(all=>({...all,[id]:settings}));
   if(wardrobeMode)setWardrobeDraft(wardrobeSettings(next));
   if(sceneMode)setSceneDraft(wardrobeSettings(next));
   if(sessionPreview?.owner===id)setSessionPreview({owner:id,settings:wardrobeSettings(next)});
   setQuery('');setCategory('');setStars(true);setSaveOpen(false);
   notify('已保存到收藏：'+title);
  }catch(e){notify('组合保存失败：'+(e as Error).message,true);}
  finally{setSaving(false);}
 }
 function deletePreset(){
  if(!selected?.custom||!window.confirm('删除自定义预设「'+selected.name+'」？'))return;setSaveOpen(false);
  update({library:{...lib,presets:lib.presets.filter(p=>p.id!==selected.id),default_preset:lib.default_preset===selected.id?undefined:lib.default_preset},favorites:state.favorites.filter(x=>x!==selected.id),preset:''});setName('');
 }
 async function importFile(file:File){
  try{const library=readLibrary(JSON.parse(await file.text()));if([WARDROBE_ID,SCENE_ID,VISUAL_EFFECTS_ID].includes(library.source_library_id??library.library_id))throw Error('此专业库的自定义组合请通过工作台备份恢复');if(workspaceParameterLibraries[library.library_id]||records[library.library_id]){
    if(!window.confirm('该编号已存在。将导入为独立副本，保留原库及其中的自定义配置。继续？'))return;
    library.source_library_id??=library.library_id;
    library.library_id='lib-'+crypto.randomUUID();library.name+='（导入副本）';
   }
   if(library.presets.some(p=>p.adoptedPalette)){
    const converted=reconcileImportedPalettes(library,await rpc<StudioAsset[]>('studio.colors.list'));
    if(converted)notify(converted+' 套预设的外部色板已保留为候选色，请确认采用');
   }
   updateAt(library.library_id,{...initialConfig(library),library});switchTo(library.library_id);notify('已导入「'+library.name+'」');
  }catch(e){notify('导入失败：'+(e as Error).message,true);}
 }
 async function apply(append:boolean){
  if(saving||!canApply)return;
  try{
   if(sceneMode){
    setSaving(true);
    await onApply(makeSceneBlock(state),false);
    return;
   }
   if(wardrobeMode){
    setSaving(true);
    await onApply(makeWardrobeBlock(choice,state.compact,state.lockedVariables??[],state.preset),false);
    return;
   }
   if(visualEffectsMode){
    const selection=boundTarget&&activeHost&&sceneBindingAvailable?
     {anchorId:activeHost.id,field:sceneBindingAvailable,localScope:effectScope,compact:state.compact}:undefined;
    setSaving(true);await onApply(makeVisualEffectBlock(choice,state.compact,boundTarget),false,selection);return;
   }
   if(result.issues.length&&!window.confirm(result.issues.join('\n')+'\n仍使用这组参数？'))return;
   const blockId=lib.source_library_id??id;
   const options=new Set(lib.variables.flatMap(v=>v.options.map(o=>o.id)));
   const optionIds=result.codes.map(code=>code.split('·').at(-1)!).filter(code=>options.has(code));
   const presetOrigin=blockId==='female_body'?bodyPresetOrigin(lib,choice,selected):undefined;
   setSaving(true);await onApply({...(presetOrigin?{presetOrigin}:{}),...(['lighting','female_body','skin_surface','image_quality',FACE_ID,POSE_LIBRARY_ID].includes(blockId)?{lookChoice:posePreview?.choice??structuredClone(choice)}:{}),...(faceAdjustment!==undefined?{faceAdjustment}:{}),...(choice.gradingRecipe?{gradingRecipe:choice.gradingRecipe}:{}),...(poseLibrary&&Object.keys(activePoseTargets).length?{poseSceneTargets:activePoseTargets}:{}),id:blockId,name:lib.name,text:result.text,...(colorLibrary?{libraryVersion:lib.version,presetId:state.preset||undefined}:{}),ratio:blockRatio(lib,choice),...(choice.adoptedPalette?{adoptedPalette:structuredClone(choice.adoptedPalette)}:{}),...(['camera_variation','lighting','photographic_color','female_body',makeupLibraryId,FACE_ID,POSE_LIBRARY_ID].includes(blockId)?{optionIds:[...new Set(optionIds)]}:{})},append);
  }catch(e){notify((e as Error).message,true);}finally{setSaving(false);}
 }
 function replaceLayer(index:number,layer:Layer){
  const layers=[...choice.layers??[]];layers[index]=layer;
  try{update({choice:retainLockedFields(lib,choice,{...choice,layers},state.lockedVariables)});}
  catch(e){notify((e as Error).message,true);}
 }
 function changeLayers(index:number,action:'copy'|'up'|'down'|'remove'){
  const layers=[...choice.layers??[]];
  if(action==='copy'){const copy=structuredClone(layers[index]);copy.instanceId=crypto.randomUUID();for(const b of Object.values(copy.colors??{}))b.target_id=copy.instanceId;layers.splice(index+1,0,copy);}
  else if(action==='remove')layers.splice(index,1);
  else {const to=index+(action==='up'?-1:1);[layers[index],layers[to]]=[layers[to],layers[index]];}
  update({choice:{...choice,layers}});
 }
 function renderVariable(v:Variable,index:number|undefined,layerIndex?:number){
  const layer=layerIndex===undefined?undefined:choice.layers?.[layerIndex]??{...blank(),enabled:true};
  const current:Fields=layer??choice;
  const assign=(v:Variable,ids:string[],custom?:string)=>{
   if(!layer||layerIndex===undefined){setField(v,ids,custom);return;}
   if(lib.repeat?.kind==='lighting'&&v.id==='coordinate'&&ids[0]?.startsWith('CO_')){replaceLayer(layerIndex,changeCoordinates(choice,layer,ids[0]));return;}
   const next=structuredClone(layer);clearColor(next,v.id);if(v.id==='LC'&&!ids.includes('LC13'))delete next.custom_values.rgb;if(v.id==='LK'&&(ids.length||custom?.trim())&&next.colors?.rgb){if(state.lockedVariables?.some(id=>id==='LC'||id==='rgb')){notify('RGB 灯色已锁定',true);return;}delete next.colors.rgb;delete next.custom_values.rgb;delete next.custom_values.LC;next.selections.LC=[];}next.selections[v.id]=ids;
   if(custom===undefined)delete next.custom_values[v.id];else next.custom_values[v.id]=custom;
   replaceLayer(layerIndex,next);
  };
  const ids=(layer?.selections??values)[v.id]??[],custom=Object.hasOwn(current.custom_values,v.id),multi=v.selection_type==='multi',mode=custom?'custom':ids.includes(original)?original:multi&&ids.length?'selected':ids[0]??'';
  const info=<VariableHelp {...helpProps} v={v} ids={ids}/>;

  const numeric=v.number;
  const input=numeric?<input key={String(layerIndex)+v.id+String(current.custom_values[v.id]??'')} aria-label={v.name+'数值'} type="number" min={numeric.min} max={numeric.max} step={numeric.step} defaultValue={current.custom_values[v.id]??''} onBlur={e=>{
   if(!e.target.validity.valid){notify(v.name+'的范围为 '+numeric.min+' 至 '+numeric.max,true);e.target.value=current.custom_values[v.id]??'';return;}
   if(e.target.value!==(current.custom_values[v.id]??''))assign(v,[],e.target.value||undefined);
  }} placeholder={numeric.min+' 至 '+numeric.max+' '+numeric.unit}/>:null;
  const optionItems=wardrobeMode?v.options.filter(o=>wardrobeOptionVisible(choice,v,o.id)):v.options;
  const free=!v.options.length&&(v.text_only||numeric);
  const locked=state.lockedVariables?.includes(v.id);
  const parentLocked=!!v.parent_variable&&state.lockedVariables?.includes(v.parent_variable);
  return <div className="vc-control" key={layerIndex??v.id}>
  {layer&&<span className="vc-layer-name">{lib.repeat!.label} {layerIndex!+1}{!layer.enabled?' · 已停用':''}</span>}
  <div className="vc-line"><h3>{!simpleLabels&&index!==undefined&&id!=='camera_variation'&&<small>{String(index+1).padStart(2,'0')}</small>} {v.name}{v.required?' *':''}</h3>
  <p className="pc-control-content">{v.control_content}</p>
  <fieldset disabled={locked||parentLocked||layer?.enabled===false||(!!layer&&!!lockedLighting)}>
  {poseLibrary&&sceneTargetKeys.includes(v.id as SceneTargetKey)&&<PoseSceneTargetPicker choice={adoptedScene?.scene?.choice} target={v.id as SceneTargetKey} codes={result.codes}
    binding={poseTargets[v.id as SceneTargetKey]} onSelect={object=>setField(v,[],object?object.id+' '+object.name+(object.point?'（'+object.point+'）':''):'',object&&{id:object.id,name:object.name})}/>}
  {sceneBindingAvailable&&v.id==='target'&&<>
   <Field label="特效目标方式"><select value={bindEffect?'scene':'text'} onChange={e=>{
    assign(v,[],undefined);
    if(e.target.value==='scene'){setBindEffect(true);setEffectHost(undefined);setEffectScope('');}
    else resetEffectScene();
   }}><option value="text">文字描述</option><option value="scene">绑定已采用场景物件</option></select></Field>
   {bindEffect&&<>
    <Field label="已采用场景物件"><select value={activeHost?activeHost.id:''} onChange={e=>{
     const anchor=candidateHosts.find(item=>item.id===e.target.value);
     setEffectHost(anchor?{anchorId:anchor.id,field:sceneBindingAvailable,instanceId:adoptedScene?.scene?.hostInstances?.find(host=>
      host.anchorId===anchor.id&&host.field===anchor.field)?.instanceId}:undefined);
    }}><option value="">选择物件</option>{candidateHosts.map(anchor=><option key={anchor.id} value={anchor.id}>{anchor.name} · {anchor.position}</option>)}</select></Field>
    <Field label="物件内作用范围"><input value={effectScope} maxLength={240} onChange={e=>setEffectScope(e.target.value)}/></Field>
   </>}
  </>}
  {free?(sceneBindingAvailable&&v.id==='target'&&bindEffect?null:input??<input aria-label={v.name} value={current.custom_values[v.id]??''} onChange={e=>assign(v,[],e.target.value)} maxLength={visualEffectsMode?240:undefined} placeholder={poseLibrary?'写明既有物件和实际接触点':undefined}/>):<select aria-label={v.name} value={mode} onChange={e=>{
   const value=e.target.value;if(value==='custom')assign(v,[],'');else if(value==='selected')assign(v,v.options.slice(0,1).map(o=>o.id));else assign(v,value?[value]:[]);
  }}><option value="">不指定</option><option value={original}>沿用原设定</option>{multi?<option value="selected">选择属性</option>:optionItems.map(o=><option key={o.id} value={o.id}>{simpleLabels?o.name:o.id+' ｜ '+o.name}</option>)}{v.allow_custom&&<option value="custom">自定义</option>}</select>}
  {!free&&custom&&numeric&&input}
  {custom&&lib.repeat?.kind==='skin'&&v.id==='area'&&<input aria-label="调节区域覆盖比例" type="range" min="1" max="100" defaultValue={current.custom_values.area||50} key={current.custom_values.area??''} onPointerUp={e=>assign(v,[],e.currentTarget.value)} onKeyUp={e=>assign(v,[],e.currentTarget.value)}/>}{!free&&custom&&!numeric&&<textarea aria-label={v.name+'自定义内容'} value={current.custom_values[v.id]} onChange={e=>assign(v,[],e.target.value)} placeholder="输入此项提示词" maxLength={visualEffectsMode?240:wardrobeMode||sceneMode?800:undefined} rows={2}/>}
  {multi&&!custom&&mode!==original&&<div className="pc-chips">{v.options.map(o=><label title={o.description||o.prompt} key={o.id}><input type="checkbox" checked={ids.includes(o.id)} onChange={e=>{
   assign(v,selectAttribute(v,ids,o,e.target.checked));
  }}/>{o.id} ｜ {o.name}</label>)}</div>}
  </fieldset>
  <button type="button" className="vc-lock text-button" aria-label={'锁定'+v.name} aria-pressed={!!locked} onClick={()=>update({lockedVariables:locked?state.lockedVariables?.filter(k=>k!==v.id):[...state.lockedVariables??[],v.id]})}>{locked?'已锁定':'锁定'}</button></div>
  {((v.id==='LC'||v.id==='material'&&lib.repeat?.kind==='skin')&&layerIndex!==undefined||v.id==='grading'&&qualityLibrary)&&<div className="actions">{targets.filter(t=>layerIndex===undefined||t.index===layerIndex).map(t=><button type="button" className="button small" disabled={t.locked} key={t.target_id} onClick={()=>setColorTarget(t.target_id)}><i style={{background:/^#[0-9a-f]{6}$/i.test(t.before)?t.before:'#b99eaa',width:14,height:14,borderRadius:4}}/>{t.label} · 编辑色盘</button>)}</div>}
  {explain&&<ParameterNotes v={v} ids={custom?[]:ids}/>}
  {!custom&&v.options.filter(o=>ids.includes(o.id)).flatMap(o=>referencesOf(o).map((image,i)=><ParameterReference key={o.id+i+image.src.slice(-32)} src={image.src} name={o.name}/>))}
  {info}
  </div>;
 }

 const lockedLighting=lib.repeat?.kind==='lighting'&&!choice.custom_values.LM?.trim()&&values.LM?.includes('LM10');

 const newPresetOpened=useRef(false);
 useEffect(()=>{
  if(!startNewPreset||!ready||temporary||newPresetOpened.current||(visualEffectsMode&&!result.text))return;
  newPresetOpened.current=true;
  openSave(true,id===initialId?newPresetGroup:undefined);
 },[startNewPreset,ready,temporary,visualEffectsMode,result.text,id,initialId,newPresetGroup]);
 const previousSuggestion=useRef<Values|undefined>(undefined);
 useEffect(()=>{
  if(!ready||!suggestedParameters||previousSuggestion.current===suggestedParameters)return;
  previousSuggestion.current=suggestedParameters;
  try{update({choice:applySuggestedFields(lib,choice,suggestedParameters,state.lockedVariables),preset:''});}
  catch(error){notify((error as Error).message,true);}
 },[ready,suggestedParameters]);
 useLayoutEffect(()=>{
  if(!ready)return;
  const requested=id===initialId?locate?.presetId:undefined;
  const showStarter=!requested&&!temporary&&!startNewPreset&&(faceLibrary||makeupLibrary)&&!makeupSection&&
   (versions.current[id]??0)<=1&&!state.preset&&!result.text&&!activeBlocks.some(block=>block.id===id);
  const preset=requested?lib.presets.find(row=>row.id===requested):showStarter?lib.presets.find(row=>!row.custom):undefined;
  if(!preset)return;
  const key=id+':'+preset.id;
  if(previewedLocation.current===key)return;
  previewedLocation.current=key;
  pick(preset,true);
 },[ready,id,initialId,locate?.presetId]);
 const [faceQuery,setFaceQuery]=useState('');
 const [closedGroups,setClosedGroups]=useState<string[]>([]);
 useLayoutEffect(()=>{
  if(!ready||id!=='camera_variation'||!state.preset||!window.matchMedia('(min-width:971px) and (min-height:680px)').matches)return;
  const list=presetList.current;
  const item=list?.querySelector('[aria-current="true"]');
  if(!list||!item)return;
  const viewport=list.getBoundingClientRect(),bounds=item.getBoundingClientRect();
  if(bounds.top<viewport.top)list.scrollTop+=bounds.top-viewport.top;
  else if(bounds.bottom>viewport.bottom)list.scrollTop+=bounds.bottom-viewport.bottom;
 },[ready,id,state.preset]);
 useLayoutEffect(()=>{
  if(!locate||!ready||id!==initialId||!navigation.current)return;
  const scope=navigation.current.closest('dialog')??navigation.current.parentElement;
  const field=locate.fieldId&&CSS.escape(locate.fieldId);
  const preset=locate.presetId&&CSS.escape(locate.presetId);
  const row=field?scope?.querySelector<HTMLElement>(`[data-variable="${field}"]`):undefined;
  const target=row?.querySelector<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),textarea:not(:disabled)')
    ??(preset?scope?.querySelector<HTMLElement>(`[data-professional-preset="${preset}"]`):undefined);
  (target??(preset?presetHeading.current:parameterHeading.current))?.focus();
 },[ready,id,initialId,locate]);
 if(!ready)return <div className="vc-loading"><p role={loadError?'alert':'status'}>{loadError||'正在读取参数库…'}</p></div>;
 const layoutRows=parameterGroups(lib).filter(({variable})=>(!makeupSection||(makeupSection==='hair')===variable.id.startsWith('hair_'))&&(!faceLibrary||!faceQuery.trim()||matchesHelp(variable,faceQuery)||variable.options.some(o=>matchesHelp(o,faceQuery))));
 const groups=new Map<string,typeof layoutRows>();
 const cameraLayout=id==='camera_variation';
 for(const row of layoutRows){
  const key=cameraLayout?(cameraSections.find(section=>section.fields.includes(row.variable.id))?.title??'自定义参数'):
   colorLibrary||simpleLabels||poseLibrary?(row.variable.group??'其他参数'):'';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(row);
 }
 const fieldGroups=cameraLayout
  ? [...cameraSections.map(section=>section.title),'自定义参数'].flatMap(title=>groups.has(title)?[[title,groups.get(title)!] as const]:[])
  : [...groups];
 const libraries={...workspaceParameterLibraries,...Object.fromEntries(Object.entries(records).filter(([,v])=>v.library).map(([k,v])=>[k,v.library!]))};
 const referenceIdentity={owner:lib.library_id,libraryVersion:lib.version};
 const illustration=selected&&referenceForPreset(referenceIdentity,selected);
 const draftEffectPreview=visualEffectsMode&&result.missing.length
  ?preview(lib,choice,state.compact,state.lockedVariables):undefined;
 const promptPreview=protectedFace?faceBlockForIdentity({id:FACE_ID,name:lib.name,text:result.text},faceAdjustment).text:
  result.text||draftEffectPreview?.text||'';
 const illustrationUrl=illustration&&professionalReferenceUrl(illustration.owner,illustration.presetId);
 if(extensionOpen&&extensionContext)return <ContentExtensionReview context={extensionContext} templates={templates}
  onSave={adoptExtension} onClose={()=>{setExtensionOpen(false);requestAnimationFrame(()=>moreCommands.current?.focus());}}/>;
 const categoryByOwner:Record<string,readonly string[]>={
  [WARDROBE_ID]:['wardrobe'],[POSE_LIBRARY_ID]:['pose'],[SCENE_ID]:['scene'],
  lighting:['lighting'],camera_variation:['composition'],
  [makeupLibraryId]:(makeupSection??makeupScope)==='all'?[]:[makeupSection??makeupScope],
 };
 const suggestedCategories=categoryByOwner[id];
 return <div className="pc-workspace vc-workspace" data-camera-layout={cameraLayout||undefined} inert={saving} aria-busy={saving}>
 {colorTarget&&<StudioDialog targets={targets} focusTarget={colorTarget} allowRecipe={qualityLibrary&&!state.lockedVariables?.some(k=>k==='grading'||k.startsWith('grading_'))} initialRecipe={choice.gradingRecipe} initialPalette={(choice.layers?.find(l=>l.instanceId===colorTarget)?.colors?.rgb??Object.values(choice.colors??{})[0])?.palette} onApply={acceptStudio} onClose={()=>setColorTarget(undefined)}/>}
 <header className="pc-toolbar"><div className="vc-library-switch"><Icon name="settings"/><select aria-label="参数库" value={id} disabled={temporary} onChange={e=>switchTo(e.target.value)}>{Object.values(libraries).map(l=><option key={l.library_id} value={l.library_id}>{l.name}</option>)}</select></div><div className="actions">
 <ParameterExplanationToggle value={explain} onChange={setExplain} label="显示参数讲解"/>
 <button className="text-button" onClick={()=>{
  if(wardrobeMode)setWardrobeDraft(wardrobeEditorState(adoptedWardrobe?.wardrobe));
  else if(visualEffectsMode){
   const restored=visualEffectEditorState(adoptedEffect);
   const next=retainLockedFields(lib,choice,restored.choice,state.lockedVariables);
   if(lockedVisualEffectTarget(next)){
    notify('恢复另一效果或作用区前，请先解锁对象',true);return;
   }
   clearChangedVisualEffectTarget(restored.choice,next,state.lockedVariables);
   if(!state.lockedVariables?.includes('target')){
    resetEffectScene();
    if(originalBinding){setBindEffect(true);setEffectHost(originalBinding);setEffectScope(originalBinding.localScope??'');}
   }
   update({...restored,choice:next});
  }
  else if(sceneMode)setSceneDraft(sceneEditorState(adoptedScene?.scene));
  else{if(poseLibrary)setPoseTargets({});const initial=initialConfig(lib);update({choice:temporary?blank():initial.choice,preset:temporary?'':initial.preset,lockedVariables:[]});}
  setSaveOpen(false);setName('');
 }}>{wardrobeMode||sceneMode||adoptedEffect?'恢复本次已应用设定':visualEffectsMode?'清空未锁定项':'全部重置'}</button>
 {renderCategoryReverse&&suggestedCategories&&<button type="button" className="button small" aria-haspopup="dialog"
  onClick={()=>setCategoryReverseSelection(suggestedCategories)}>按此配置反推</button>}
 <button type="button" className="button small" aria-expanded={showHelp} onClick={()=>setShowHelp(open=>!open)}>{showHelp?'关闭参数帮助':'参数帮助'}</button>
 {!faceLibrary&&!makeupSection&&!wardrobeMode&&!poseLibrary&&!sceneMode&&!visualEffectsMode&&<button className="button small" onClick={()=>{
  try{setSaveOpen(false);let c=randomChoice(lib);for(let i=0;i<24&&preview(lib,c).issues.length;i++)c=randomChoice(lib);update({choice:retainLockedFields(lib,choice,c,state.lockedVariables),preset:''});setName('');}
  catch(e){notify((e as Error).message,true);}
 }}>随机组合</button>}
 {!temporary&&!wardrobeMode&&!sceneMode&&!visualEffectsMode&&<details className="vc-more">
 <summary ref={moreCommands}>更多</summary>
 <div className="vc-more-items"><button type="button" onClick={()=>picker.current?.click()}>导入 JSON</button><input ref={picker} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void importFile(f);e.target.value='';}}/>
 {extensionAvailable&&<button type="button" onClick={()=>setExtensionOpen(true)}>检查内容包</button>}
 <button type="button" onClick={()=>downloadBlob(new Blob([JSON.stringify(lib,null,2)],{type:'application/json'}),lib.name+'.json')}>导出 JSON</button></div>
 </details>}</div></header>
 <nav ref={navigation} className="vc-navigation" aria-label="配置器区域导航">
  <button className="button small" type="button" onClick={()=>jumpTo(presetHeading.current)}>预设目录</button>
  <button className="button small" type="button" onClick={()=>jumpTo(parameterHeading.current)}>参数配置</button>
  <button className="button small" type="button" onClick={()=>jumpTo(previewHeading.current)}>正文预览</button>
 </nav>
 <div className="vc-columns"><aside className="vc-sidebar" aria-label="预设管理">
 <h3 className="vc-preset-heading vc-section-heading" ref={presetHeading} tabIndex={-1}>组合方案与预设</h3>
 <div className="vc-sidebar-scroll">
 {protectedFace&&<p className="requirements-note">以当前人物卡为基准。应用后，仅调整指定的面部部位，保留其余五官和人物辨识度。</p>}
 <div className="vc-preset">{sceneMode&&<ScenePresetScope lib={lib} value={sceneScope} onChange={setSceneScope}/>}{makeupLibrary&&!makeupSection&&<Field label="预设载入范围"><select aria-label="预设载入范围" value={makeupScope} onChange={e=>setMakeupScope(e.target.value as MakeupPresetScope)}>
  <option value="all">整套妆造</option><option value="makeup">只载入妆容</option><option value="hair">只载入发型与发色</option>
 </select></Field>}<Field label="快捷组合预设"><select aria-label="快捷组合预设" value={state.preset} onChange={e=>{const p=lib.presets.find(p=>p.id===e.target.value);if(p)pick(p);}}>
 <option value="" disabled>自定义组合</option>{lib.presets.map(p=><option key={p.id} value={p.id}>{simpleLabels?p.name:p.id+' ｜ '+p.name}{p.label_zh&&p.name!==p.label_zh?' · '+p.label_zh:''}</option>)}</select></Field>
 {colorLibrary&&<CandidatePalette key={id+state.preset} name={selected?.name??lib.name} colors={selected?.candidate_palette??[]} adopted={choice.adoptedPalette} busy={saving} onBusy={setSaving} onChange={adoptedPalette=>update({choice:{...choice,adoptedPalette}})} notify={notify}/>}
 {selected?.core_combination&&<p className="pc-control-content">{colorLibrary&&selected.color_intent_zh?selected.color_intent_zh:selected.core_combination}</p>}
 {wardrobeMode&&selected&&<WardrobeReferences preset={selected}/>}
 {visualEffectsMode&&<VisualEffectsGuide preset={selected}/>}
 {wardrobeMode&&!!choice.selections.wa_reference?.length&&!wardrobeSourceReady&&<p className="pc-warning">还原已有服装时，请在工作台勾选服装参考或写明衣装事实。</p>}
 {selected&&referencesOf(selected).map((image,i)=><ParameterReference key={id+selected.id+i+image.src.slice(-32)} src={image.src} name={selected.name}/>)}
 {makeupLibrary&&selected&&makeupReferences[selected.id]&&!referencesOf(selected).length&&<div className="quiet-note">
  <p>完整真人样片待补</p>
  {(makeupReferences[selected.id]??[]).map(ref=><p key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.name}</a></p>)}
 </div>}</div>
 <section className="pc-presets"><div className="pc-heading"><h3>组合预设</h3><button className="text-button" onClick={()=>update({cards:!state.cards})}>{state.cards?'列表视图':'卡片视图'}</button></div>
 <input aria-label="搜索预设" placeholder="搜索名称或编号" value={query} onChange={e=>setQuery(e.target.value)}/><div className="actions"><select aria-label="预设分类" value={category} onChange={e=>setCategory(e.target.value)}><option value="">全部分类</option>{[...new Set(lib.presets.map(p=>categories(lib,p)))].map(s=><option key={s}>{s}</option>)}</select><label><input type="checkbox" checked={stars} onChange={e=>setStars(e.target.checked)}/>收藏</label></div>
 <div ref={presetList} className={'pc-preset-list '+(state.cards?'cards':'')}>{lib.presets.filter(p=>(!stars||state.favorites.includes(p.id))&&(!category||categories(lib,p)===category)&&(matchesHelp(p,query)||[p.label_zh,p.label_en].some(t=>t?.toLowerCase().includes(query.trim().toLowerCase())))).map(p=>{
 const reference=referenceForPreset(referenceIdentity,p);
 const cover=p.preview_image||(reference&&professionalReferenceUrl(reference.owner,p.id,'thumb'));
 return <div className={'pc-preset '+(state.preset===p.id?'selected':'')} key={p.id}>
 <button className="pc-preset-pick" aria-current={state.preset===p.id||undefined} data-professional-preset={p.id} onClick={()=>pick(p)}>
  <span className={reference?'vc-preset-symbol vc-professional-cover':'vc-preset-symbol'} aria-hidden="true">{cover?<img src={cover} alt="" loading="lazy"/>:<Icon name="image" size={19}/>}</span>
  <span className="vc-preset-text">{!simpleLabels&&<small>{p.id}</small>}<strong>{p.name}</strong>{p.core_combination&&(cameraLayout||state.preset===p.id||state.cards)&&<small className="pc-core" title={p.core_combination}>{p.core_combination}</small>}</span>
 </button><button className="text-button" aria-label={'收藏 '+p.name} aria-pressed={state.favorites.includes(p.id)} onClick={()=>update({favorites:state.favorites.includes(p.id)?state.favorites.filter(x=>x!==p.id):[...state.favorites,p.id]})}>{state.favorites.includes(p.id)?'★':'☆'}</button></div>;})}</div>
 {illustration&&illustrationUrl&&<figure className="vc-professional-figure">
  <ParameterReference key={illustration.presetId} src={illustrationUrl} name={illustration.name}/>
  <figcaption><strong>{illustration.name} · {illustration.presetId}</strong><p>{illustration.caption}</p></figcaption>
 </figure>}
 {selected&&<PresetHelp key={selected.id} {...helpProps} id={selected.id}/>}</section>
 </div>
 {!temporary&&<button className="button vc-new-preset" disabled={visualEffectsMode&&!result.text} type="button" onClick={()=>openSave(true)}><Icon name="plus" size={16}/>新建组合预设</button>}
 </aside>
 <section className="vc-middle" aria-label="参数编辑"><div className="pc-heading"><h3 className="vc-section-heading" ref={parameterHeading} tabIndex={-1}>参数配置</h3><small className="vc-current-preset">{selected?'当前组合 · '+selected.name:'自定义组合'}</small></div>
 {makeupLibrary&&!temporary&&<div className="quiet-note">
  <strong>全脸底妆由肤质参数控制</strong>
  <p>{skinMakeup?`本次底妆质感 · ${skinMakeup}`:activeSkin?'当前已采用肤质参数，底妆细节见该模块正文。':'本次未采用肤质参数中的底妆设置。'}</p>
  {activeSkin&&!skinMakeup&&<details><summary>查看本次肤质正文</summary><textarea aria-label="本次肤质正文" rows={4} readOnly value={activeSkin.text}/></details>}
 </div>}
 {wardrobeMode&&adoptedWardrobe?.wardrobe?.version!==wardrobeLibrary.version&&adoptedWardrobe&&<details>
  <summary>当前已应用的服饰正文</summary>
  <p>此记录使用旧版或其他版本，保留原文。应用新组合会替换当前服饰方案。</p>
  <textarea readOnly aria-label="已应用的原服饰正文" value={adoptedWardrobe.text}/>
 </details>}
 {showHelp&&<LibraryHelp key={'help:'+id} {...helpProps}/>}
 {visualEffectsMode&&<div className="quiet-note"><p>作用范围和人物保护会写入提示词，实际边界由图像模型解释。</p><p>需要让环境介质参与布光时，可在光影方案单独选体积光束或薄雾扩散。</p></div>}
 {sceneMode&&sceneContext&&<SceneSources context={sceneContext} adopted={!!adoptedScene} onRemove={onRemoveScene}/>}
 {sceneMode&&<ScenePlan choice={choice}/>}
 {poseLibrary&&poseReference&&<PoseReferenceContext {...poseReference} active={activeBlocks.find(block=>block.id===POSE_LIBRARY_ID)}/>}
 {lib.repeat&&<section className="vc-layers"><h3>{lib.repeat.kind==='skin'?'体表材质层':'光源列表'}</h3>
 {lockedLighting&&<p>已锁定原图光影。切换照明模式后可调整灯具。</p>}
 {(choice.layers??[]).map((l,i)=><div key={lightingLayers?l.instanceId:i} className="actions vc-layer-actions"><strong>{lib.repeat!.label} {i+1}</strong>
 <label><input type="checkbox" disabled={!!lockedLighting} checked={l.enabled} onChange={e=>replaceLayer(i,{...l,enabled:e.target.checked})}/>启用</label>
 <button onClick={()=>changeLayers(i,'up')} disabled={!!lockedLighting||!i}>上移</button><button onClick={()=>changeLayers(i,'down')} disabled={!!lockedLighting||i===(choice.layers?.length??0)-1}>下移</button><button disabled={!!lockedLighting} onClick={()=>changeLayers(i,'copy')}>复制</button><button disabled={!!lockedLighting} onClick={()=>changeLayers(i,'remove')}>移除</button></div>)}
 <button className="button small" disabled={!!lockedLighting} onClick={()=>update({choice:{...choice,layers:[...choice.layers??[],{...blank(),enabled:true,...(lightingLayers?{instanceId:crypto.randomUUID()}: {})}]}})}>添加{lib.repeat.label}</button>
 </section>}
 {faceLibrary&&<Field label="搜索面部参数"><input value={faceQuery} onChange={e=>setFaceQuery(e.target.value)} placeholder="可搜索部位、定义或选项"/></Field>}
 <fieldset className="face-config-fields">
 <section className="vc-fields" aria-label="参数配置">{fieldGroups.map(([title,rows])=>{
  const cameraSection=cameraLayout?cameraSections.find(section=>section.title===title):undefined;
  return <div key={title} className="vc-variable-group">
  {title&&<h4>{faceLibrary?<button type="button" className="text-button" aria-expanded={!closedGroups.includes(title)} onClick={()=>setClosedGroups(current=>current.includes(title)?current.filter(key=>key!==title):[...current,title])}>{closedGroups.includes(title)?'▸ ':'▾ '}{title}</button>:<>{cameraSection&&<Icon name={cameraSection.icon} size={18}/>}<span>{title}</span>{cameraSection&&<small>{cameraSection.hint}</small>}</>}</h4>}
  {(title.startsWith('G02')||title.startsWith('H02'))&&<small>仅记录策略选择，跨模块写回及外部执行尚未开放。</small>}
  {(!faceLibrary||!closedGroups.includes(title)||!!faceQuery.trim())&&rows.map(({variable,auxiliary})=>
  <section key={id+':'+variable.id} className="vc-variable" data-variable={variable.id}>
  {[variable,...auxiliary].filter(v=>wardrobeMode?wardrobeFieldVisible(choice,v):activeField(v,values,choice.custom_values)&&(!visualEffectsMode||visualEffectFieldVisible(choice,v.id))&&(!poseLibrary||!v.text_only||poseTargetRequired(v.id,result.codes))).map(v=><div key={v.id} className={v===variable?'vc-primary-field':'vc-aux-field'}>
   {lib.repeat&&v.scope===lib.repeat.scope?Array.from({length:Math.max(1,choice.layers?.length??0)},(_,i)=>renderVariable(v,v===variable?layoutRows.findIndex(row=>row.variable===variable):undefined,i)):renderVariable(v,!poseLibrary&&!wardrobeMode&&v===variable?layoutRows.findIndex(row=>row.variable===variable):undefined)}
  </div>)}
  </section>)}</div>;
 })}</section></fieldset>
 {!temporary&&!wardrobeMode&&!sceneMode&&!visualEffectsMode&&<ParameterDataEditor key={id} lib={lib} notify={notify} onSave={library=>update({library,choice:cleanChoice(library,choice),lockedVariables:state.lockedVariables?.filter(key=>library.variables.some(v=>v.id===key))})}/>}
 </section>
 <section className="pc-preview"><h3 className="vc-section-heading" ref={previewHeading} tabIndex={-1}>提示词预览</h3>
 <div className="vc-preview-scroll"><div className="pc-modes">{[false,true].map(short=><button key={String(short)} aria-pressed={state.compact===short} onClick={()=>update({compact:short})}>{short?'精简':'完整'}</button>)}</div>
 {!temporary&&!visualEffectsMode&&<Field label="自定义补充要求"><textarea rows={2} value={choice.supplement??''} placeholder={makeupLibrary?'仅填写本次妆发部位的要求':protectedFace?'填写需要相对原人物调整的部位':'填写本次组合的额外要求'} maxLength={wardrobeMode||sceneMode||faceLibrary?2400:undefined} onChange={e=>update({choice:{...choice,supplement:e.target.value}})}/></Field>}
 {adoptedEffect&&<details><summary>本次已采用的特效正文</summary><textarea aria-label="已采用的特效正文" rows={5} readOnly value={adoptedEffect.text}/></details>}
 {activeMakeup&&<details><summary>工作台当前采用的正文</summary><textarea aria-label="当前采用妆造正文" rows={5} readOnly value={activeMakeup.text}/></details>}
 {colorUndo?.id===id&&choice===colorUndo.after&&<button className="text-button" onClick={()=>{update({choice:colorUndo.before});setColorUndo(undefined);}}>撤销色彩应用</button>}{wardrobeMode?<WardrobeOverview choice={choice}/>:colorLibrary||makeupLibrary||sceneMode||visualEffectsMode?<details><summary>已选参数编号 · {(draftEffectPreview?.codes??result.codes).length}</summary><small className="pc-codes">{(draftEffectPreview?.codes??result.codes).join(' · ')}</small></details>:<small className="pc-codes"> {(poseLibrary?result.codes.map(code=>lib.variables.flatMap(v=>v.options).find(option=>option.id===code)?.name??code):result.codes).join(' · ')||'尚未选择参数'}</small>}
 {draftEffectPreview?.text&&<p className="requirements-note">草稿预览 · 补齐下方要求后可复制正式提示词或应用。</p>}
 <textarea aria-label="参数提示词预览" rows={11} readOnly value={promptPreview}/>
 {scenePoseWarning&&<p role="status" className="pc-warning">{scenePoseWarning}。应用场景后，生成前需处理此依赖。</p>}
 {result.issues.map(m=><p className="pc-warning" key={m}>{m}</p>)}{result.missing.length>0&&<p className="pc-warning" role={poseLibrary||sceneMode||visualEffectsMode?'status':undefined}>{poseLibrary||sceneMode||visualEffectsMode?result.missing.join('。'):'请填写'+result.missing.join('、')}</p>}
 {saveOpen&&<form className="pc-save pc-save-combination" onSubmit={e=>{e.preventDefault();void savePreset(createPreset);}}>
 <Field label="组合名称"><input ref={nameInput} required value={name} onChange={e=>setName(e.target.value)}/></Field>
 <div className="actions"><button className="button small" type="submit" disabled={!name.trim()||saving}>{selected?.custom&&!createPreset?'更新收藏':'保存到收藏'}</button>
 {selected?.custom&&!createPreset&&<button type="button" disabled={!name.trim()||saving} onClick={()=>void savePreset(true)}>另存为新组合</button>}
 <button type="button" onClick={()=>setSaveOpen(false)}>取消</button></div>
 <Field label="分类"><input value={cat} onChange={e=>setCat(e.target.value)} list="vc-custom-preset-groups"/>
  <datalist id="vc-custom-preset-groups">{customPresetGroups(state,lib).map(group=><option key={group} value={group}/>)}</datalist>
 </Field>
 <details><summary>更多选项</summary>
 <Field label="预览图地址（可选）"><input value={presetImage} onChange={e=>setPresetImage(e.target.value)}/></Field>
 {selected?.custom&&!createPreset&&<button type="button" onClick={deletePreset}>删除这个组合</button>}</details></form>}

 {blockRatio(lib,choice)&&<small className="pc-codes">生图画幅 · {blockRatio(lib,choice)==='auto'?'按镜头提示词取景，实际尺寸由模型决定':blockRatio(lib,choice)}</small>}
 </div>
 <div className="vc-preview-actions">
 <div className="actions"><button className="button small" disabled={!promptPreview||!!draftEffectPreview} onClick={()=>navigator.clipboard.writeText(promptPreview).then(()=>notify('已复制提示词'),e=>notify(e.message,true))}><Icon name="copy" size={16}/>复制提示词</button>
 {!temporary&&<button className="button small" disabled={visualEffectsMode&&!result.text} onClick={()=>openSave()}>保存组合</button>}</div>
 <div className="pc-apply"><button className="primary" disabled={saving||!canApply} onClick={()=>apply(false)}>{applyLabel??(temporary?'用于这次局部修改':'应用到本次生图')}</button>{!colorLibrary&&!simpleLabels&&!poseLibrary&&!temporary&&!protectedFace&&<button className="button" disabled={!canApply} onClick={()=>apply(true)}>追加到主提示词</button>}</div>
 </div>
 </section></div>
 <footer className="vc-status"><Icon name="info" size={16}/><span>已选 {result.codes.length} 个选项</span><span>{selected?'当前组合 · '+selected.name:'自定义组合'}</span></footer>
 {categoryReverseSelection&&renderCategoryReverse&&<Modal title="分类反推" wide onClose={()=>setCategoryReverseSelection(undefined)}>
  {renderCategoryReverse(categoryReverseSelection)}
 </Modal>}
 </div>;
}
