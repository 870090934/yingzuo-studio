import {TargetDraftEditor} from './TargetDraftEditor';
import {LegacyDraftCopyActions} from './LegacyDraftCopyActions';
import {preparationRecipe} from '../shared/preparation-recipe';
import {RecipeAdoptionReview} from './experience/RecipeAdoptionReview';
import {PromptLoadReview,type PromptLoadMode} from './experience/PromptLoadReview';
import {selectWorkbenchView} from './workbench-view';
import {StoryboardEditor} from './Storyboard';
import {SeriesFromAsset} from './SeriesFromAsset';
import type {ShotBudget} from '../shared/prompt-budget';
import {PromptBudgetPanel} from './global-creative-agent/PromptBudgetPanel';
import {WorkbenchCreativeAgent} from './global-creative-agent/WorkbenchCreativeAgent';
import {readStoryboardPlan,type StoryboardPlan,type StoryboardPreview} from '../shared/storyboard';
import {draftSignature} from '../shared/draft-comparison';
import type {LookGenerationPreview} from '../shared/portrait-look';
import {LookFreezeDetails} from './portrait-look/LookFreezeDetails';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {effectSceneIssue,VISUAL_EFFECTS_ID,type EffectSceneSelection} from '../shared/visual-effects';
import {ART_STYLE_ID} from '../shared/art-style/catalog';
import {artApprovalKey,artChoices,artContextIssue,artNeedsApproval,artTargetLabel,type ArtContext} from '../shared/art-style/recipe';
import {ArtStyleEditor} from './ArtStyleEditor';
import {WARDROBE_ID} from '../shared/wardrobe';
import type {DragEvent} from 'react';
import {ProfessionalTrialPreview,type ProfessionalTrialVisit} from './experience/ProfessionalTrialPreview';
import {ExperienceSearch,ExperienceNotices,ExperienceEditor,ExperienceWorks,ExperienceLibraries,ExperienceShell,type ExperienceCommand,type ExperienceShellProps,type ExperienceTheme} from './experience';
import {experienceLayoutPreferences,readGenerationShortcut,readDisplayTheme,saveDisplayPreference} from './experience-display';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {AppState,Batch,CreateRequest,Creation,Job,Mode,ModificationReference,PreserveSelection,Provider,Ratio,Template,GenerationInputs,PreparationKind,WorkbenchDraft} from '../shared/types';
import {colorOnlyRecipe,ACTIVE_STATUSES,identitySnapshot,renderTemplate,resolvePhotographyColor,validateTemplate} from '../shared/domain';
import {AssetImage,ImageButton,Field,Icon,ImagePicker,Modal} from './common';
import {dateLabel,extensionVersion,getState,normalizeRuntimeError,rpc,upload} from './api';
import {Characters} from './Characters';
import {unmatchedPaletteModules,validateCurrentTemplate} from './template-file';
import {Templates,blankTemplate} from './Templates';
import {Assets,AssetDetail} from './Assets';
import {Continue} from './Continue';
import {Queue} from './Queue';
import {RecentWorks,TaskSummary} from './StudioRail';
import {JobDetail} from './JobDetail';
import {DEFAULT_EVOLINK,EVOLINK_MODELS} from '../shared/evolink';
import {ProviderSwitch,providerName} from './ProviderSwitch';
import {Settings} from './Settings';
import {EvolinkSettings} from './EvolinkSettings';
import {shouldOpenDraftStartup} from './draft-startup';
import {CountSelect,RatioSelect,VariableFields,variableDefaults} from './Controls';
import {effectivePreserveSelection,emptyPreserveSelection,modificationText,normalizeModificationReferences,normalizePreserveSelection} from '../shared/requirements';
import {PreserveEditor,preserveError,preserveOptionsFor} from './PreserveEditor';
import {ModificationEditor,modificationError} from './ModificationEditor';
import {ImagePreviewProvider} from './ImagePreview';
import {hasSelectedPreparationImage,normalizeGenerationInputs,normalizeOutputs,normalizePreparationJobs,generationInputMasks} from '../shared/preparation';
import {PreparationControls} from './PreparationControls';
import {professionalJob,professionalResult,startProfessionalReverse,type ReverseMode} from './professional-reverse/client';
import {paletteText} from '../shared/color/perceptual';
import {applyCreativeColor} from '../shared/color/creation';
import type {CreationHost} from './color-studio/CreationBar';
import {StudioDialog} from './color-studio/Studio';
import {PalettePanel,StructurePanel} from './VisualAnalysis';
import {GenerationReferences} from './GenerationReferences';
import {CategoryReversePanel} from './category-reverse/CategoryReversePanel';
import {GenerationExtraPromptEditor} from './GenerationExtraPromptEditor';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {preparationReferences,type ImagePreparationKind} from './preparationReferences';
import {ReferencePicker,referenceLabels,type ReferenceSlot} from './ReferencePicker';
import {PortraitLookReadOnly} from './portrait-look/PortraitLookReadOnly';
import {portraitLookWorkspace,portraitLookWrites} from './portrait-look/write-client';

type JobOrigin={id:string;fromQueue?:boolean};
import {VerticalConfigurator} from './VerticalConfigurator';
import {FACE_ID,KEEP_FACE} from '../shared/face-morphology';
import {makeupLibraryId} from '../shared/makeup-styling';
import {POSE_LIBRARY_ID,poseLockIssue,poseReferenceIssue} from '../shared/pose-expression';
import {SCENE_ID,sceneName,scenePoseIssue,sceneReferenceIssue} from '../shared/scene-styling';
type AssetReturn={kind:'assets';select?:boolean;view?:string}|{kind:'asset';id:string;fromJob?:JobOrigin};
type DialogState={kind:'target-draft';advice?:{sessionId:string;entry:string}}|{kind:'load-prompt';job:Job;expected:WorkbenchDraft}|{kind:'series-source';assetId:string;back?:AssetReturn}|{kind:'category-reverse'}|{kind:'prompt-budget'}|{kind:'storyboard'}|{kind:'portrait-look'}|{kind:'parameters';id:string;expected:string;fromJob?:JobOrigin}|{kind:'structure';id?:string;fromJob?:JobOrigin}|{kind:'extra-prompt';enableOnSave:boolean}|{kind:'characters'}|{kind:'search'}|{kind:'notices'}|{kind:'templates';inspection?:Pick<Template,'id'|'kind'|'version'>;initialKind?:Template['kind'];template?:Template}|{kind:'assets';select?:boolean;view?:string}|{kind:'reference';slot:ReferenceSlot;origin:ReferenceOrigin}|{kind:'settings'}|{kind:'api-config'}|{kind:'queue'}|({kind:'job'}&JobOrigin)|{kind:'asset';id:string;fromJob?:JobOrigin}|{kind:'continue';creation:Creation;modify?:boolean;startSeries?:boolean;back?:AssetReturn};
type Toast={id:number;text:string;error:boolean};
type WorkbenchAction='prepare'|'generate'|'pipeline';
type DraftValue=WorkbenchDraft & {prompt:string};
type ReferenceTicket={id:string;ready:Promise<void>};
type ReferenceOrigin={ticket?:ReferenceTicket;draft:DraftValue;version:string;character:string;inputs:GenerationInputs;edit:number};
type RequirementValues={preserveFrom:PreserveSelection;preserveOptions:PreserveSelection;modifications:string;modificationReferences:ModificationReference[]};
type ControlValues={provider:Provider;mode:Mode;ratio:Ratio;count:number;batch:Batch;variables:Record<string,string>};
const normalizeDraft=(draft:AppState['draft']):DraftValue=>({...(draft.storyboard?{storyboard:readStoryboardPlan(draft.storyboard)}:{}),...(draft.batch?{batch:draft.batch}:{}),sourceId:draft.sourceId||undefined,...(draft.promptEdited?{promptEdited:true}:{}),prompt:draft.prompt||'',...(draft.promptSourceId?{promptSourceId:draft.promptSourceId}:{}),...(draft.inputs?{inputs:normalizeGenerationInputs(draft.inputs)}:{}),...(draft.outputs?{outputs:normalizeOutputs(draft.outputs)}:{}),...(draft.preparationJobs?{preparationJobs:normalizePreparationJobs(draft.preparationJobs)}:{})});
const sameDraft=(a:DraftValue|undefined,b:DraftValue|undefined)=>!!a&&!!b&&draftSignature(a)===draftSignature(b);
const embedded=new URLSearchParams(location.search).get('embedded')==='1';
const standalone=new URLSearchParams(location.search).get('standalone')==='1'&&window.top===window;
const agentStandalone=window.top===window&&!embedded&&!new URLSearchParams(location.search).has('token');
const experienceWindow=standalone&&agentStandalone&&location.protocol==='chrome-extension:'&&location.hostname===globalThis.chrome?.runtime?.id;
const workbenchTarget=standalone?'standalone':new URLSearchParams(location.search).get('token');
type ColorUndoEntry={before?:ParameterBlock;after:ParameterBlock;source?:string;character:string;colorRevision:string};
function colorUndoConflict(entry:ColorUndoEntry,draft:WorkbenchDraft,character:string,colorRevision?:string){
 if(entry.colorRevision!==colorRevision)return '摄影色彩的撤销记录已过期';
 if((draft.sourceId||undefined)!==entry.source||character!==entry.character)return '创作人物或样片已切换';
 const active=draft.inputs?.parameters?.find(block=>block.id==='photographic_color');
 if(!active)return '当前草稿已移除摄影色彩';
 if(draftSignature(active)!==draftSignature(entry.after))return '当前草稿已替换摄影色彩';
}
function inputSelection(value:GenerationInputs|undefined,mode:Mode,state?:AppState):GenerationInputs{const configured=value??state?.prefs.quick.inputs;const inputs=normalizeGenerationInputs(configured,mode);if(!value&&!state?.prefs.quick.characterId)inputs.identity=false;return inputs;}
function baseReferences(state:AppState,mode:Mode,quick=false):string[]{const inputs=inputSelection(state.draft.inputs,mode,state);const card=state.cards.find(item=>item.id===state.prefs.quick.characterId&&!item.deletedAt);let identityIds:string[]=[];try{if(card&&inputs.identity)identityIds=[...identitySnapshot(card).referenceIds,...(inputs.additionalCardIds??[]).filter(id=>id!==card.id).flatMap(id=>{const extra=state.cards.find(c=>c.id===id&&!c.deletedAt);return extra?identitySnapshot(extra).referenceIds:[];})];}catch{/* Invalid cards are reported by job.create. */}return [...(inputs.source?(state.draft.sourceId?[state.draft.sourceId,...inputs.extraSourceIds??[]]:quick?['quick-source']:[]):[]),...(inputs.decompose&&inputs.decomposeId?[inputs.decomposeId,...inputs.extraDecomposeIds??[]]:[]),...(inputs.white&&inputs.whiteId?[inputs.whiteId,...inputs.extraWhiteIds??[]]:[]),...(inputs.sketch&&inputs.sketchId?[inputs.sketchId]:[]),...identityIds];}

export function App(){return <ImagePreviewProvider><Workbench/></ImagePreviewProvider>;}
function Workbench(){
 const [directAdoption,setDirectAdoption]=useState<{target:Template;draft:WorkbenchDraft}>();
 const [professionalTrial,setProfessionalTrial]=useState<(ProfessionalTrialVisit&{origin:HTMLElement})>();
 const [pageEntry,setPageEntry]=useState<ExperienceShellProps['pageEntry']>();
 const [experienceAsset,setExperienceAsset]=useState<string>();
 const [generationShortcut,setGenerationShortcut]=useState(readGenerationShortcut);
 const [experienceTheme,setExperienceTheme]=useState<ExperienceTheme>(readDisplayTheme);
 const [reverseSource,setReverseSource]=useState<string>();
 const [artReview,setArtReview]=useState<{kind:WorkbenchAction;shotIds?:readonly string[];approval:string;targets:string[]}>();
 const [reviewStages,setReviewStages]=useState(false);
 const [stageReview,setStageReview]=useState<{kind:'prepare'|'pipeline';request:CreateRequest;outputs:PreparationKind[];context:string;
  info:Awaited<ReturnType<import('../background/jobs').JobManager['previewPreparation']>>}>();
 const [stageOperation,setStageOperation]=useState(()=>{try{return window.sessionStorage.getItem('yz:reviewed-preparation')??'';}catch{return '';}});
 const [lookReview,setLookReview]=useState<{request:CreateRequest;view:LookGenerationPreview}>();
 const [provider,setProvider]=useState<Provider>('codex');const [state,setState]=useState<AppState>();const [loadError,setLoadError]=useState('');const [dialog,setDialog]=useState<DialogState|undefined>(()=>experienceWindow&&shouldOpenDraftStartup()?{kind:'target-draft'}:undefined);const [toasts,setToasts]=useState<Toast[]>([]);const [prompt,setPrompt]=useState('');const [mode,setMode]=useState<Mode>('reference');const [ratio,setRatio]=useState<Ratio>('3:4');const [count,setCount]=useState(1);const [batch,setBatch]=useState<Batch>('variants');const [variables,setVariables]=useState<Record<string,string>>({});const [preserveFrom,setPreserveFrom]=useState<PreserveSelection>(emptyPreserveSelection);const [preserveOptions,setPreserveOptions]=useState<PreserveSelection>(()=>preserveOptionsFor(emptyPreserveSelection()));const [modifications,setModifications]=useState('');const [modificationReferences,setModificationReferences]=useState<ModificationReference[]>([]);const [modificationUploading,setModificationUploading]=useState(false);const [savedRequirements,setSavedRequirements]=useState('');const [busy,setBusy]=useState('');const [dragging,setDragging]=useState(false);const [collapsed,setCollapsed]=useState(false);const [galleryFavorites,setGalleryFavorites]=useState(false);const [queueExpanded,setQueueExpanded]=useState(false);const [queueFilter,setQueueFilter]=useState<'all'|'attention'>('all');const [mobilePanel,setMobilePanel]=useState<'gallery'|'queue'>();
 const requirements={preserveFrom,preserveOptions,modifications:modifications.trim(),modificationReferences:modificationReferences.map(reference=>({...reference,instruction:reference.instruction.trim()}))};const requirementsKey=JSON.stringify(requirements);
 const [photographicUndo,setPhotographicUndo]=useState<ColorUndoEntry>();
 const undoToken=useRef<symbol|undefined>(undefined),undoWriting=useRef(false);
 const localEdit=useRef(0),localColorEdit=useRef(0);
 const [colorSession,setColorSession]=useState<{sourceId?:string;extract?:boolean;scheme?:string;page:'配色设计'|'图片分析'|'摄影调色'}>();
 const [savedSelections,setSavedSelections]=useState('');const [draftSaveStatus,setDraftSaveStatus]=useState('草稿已保存');const [draftConflict,setDraftConflict]=useState(false);const [viewActive,setViewActive]=useState(true);const viewEpoch=useRef(0);
 // The editor displays missing text as empty. Exact adoption must retain the original stored shape for CAS.
 const persistedDraft=useRef<WorkbenchDraft|undefined>(undefined);
 const localDraft=useRef<DraftValue>({prompt:''});const confirmedDraft=useRef<DraftValue|undefined>(undefined);const remoteDraft=useRef<DraftValue|undefined>(undefined);const writingDraft=useRef<DraftValue|undefined>(undefined);const draftDirty=useRef(false);const conflictRef=useRef(false);const suspended=useRef(false);const saveTimer=useRef<number|undefined>(undefined);const saveChain=useRef<Promise<boolean>>(Promise.resolve(true));
 const requirementsRef=useRef<RequirementValues>(requirements);requirementsRef.current=requirements;const requirementsDirty=useRef(false);const requirementsBaseline=useRef('');
 const controlsRef=useRef<ControlValues>({provider,mode,ratio,count,batch,variables});controlsRef.current={provider,mode,ratio,count,batch,variables};const controlsDirty=useRef(false);const controlsBaseline=useRef('');
 const derivedSeen=useRef(new Set<string>());
 const modificationUploadingRef=useRef(modificationUploading);modificationUploadingRef.current=modificationUploading;
 const stateRef=useRef<AppState|undefined>(undefined);stateRef.current=state;const promptRef=useRef(prompt);promptRef.current=prompt;const initialized=useRef(false);const revision=useRef(0);const reverseSeen=useRef(new Set<string>());const reverseStarted=useRef(new Map<string,number>());const firstJobs=useRef(true);const requestId=useRef(0);const textarea=useRef<HTMLTextAreaElement>(null);const toastTimers=useRef<number[]>([]);const serial=useRef(0);const busyRef=useRef('');
 const notify=useCallback((text:string,error=false)=>{const id=++serial.current;setToasts(ts=>[...ts.slice(-3),{id,text,error}]);toastTimers.current.push(window.setTimeout(()=>setToasts(ts=>ts.filter(t=>t.id!==id)),error?9000:5000));},[]);
 const flushDraft=useCallback((allowSuspended=false):Promise<boolean>=>{
  if(saveTimer.current!==undefined){window.clearTimeout(saveTimer.current);saveTimer.current=undefined;}
  const pending=saveChain.current.catch(()=>false).then(async()=>{
   if(!initialized.current||!draftDirty.current)return true;
   if(undoWriting.current)return false;
   if(conflictRef.current||suspended.current&&!allowSuspended)return false;
   const candidate={...localDraft.current};const expected=confirmedDraft.current&&{...confirmedDraft.current};if(!expected)return false;writingDraft.current=candidate;setDraftSaveStatus('正在保存草稿…');
   try{const result=await rpc<{saved?:boolean;draft?:AppState['draft']}>('draft.save',{...candidate,expectedDraft:expected});const saved=normalizeDraft(result?.draft??candidate);remoteDraft.current=saved;
    if(result?.saved===false&&!sameDraft(localDraft.current,saved)){conflictRef.current=true;setDraftConflict(true);setDraftSaveStatus('本地配方未覆盖其他网页的新草稿');return false;}
    confirmedDraft.current=saved;draftDirty.current=!sameDraft(localDraft.current,saved);if(!draftDirty.current){conflictRef.current=false;setDraftConflict(false);setDraftSaveStatus('草稿已保存');}else{setDraftSaveStatus('本地配方待保存');if(!suspended.current)saveTimer.current=window.setTimeout(()=>void flushDraft().catch(()=>{}),300);}return true;
   }catch(reason){setDraftSaveStatus(normalizeRuntimeError(reason).message);throw reason;}finally{writingDraft.current=undefined;}
  });saveChain.current=pending;return pending;
 },[]);
 const changeLocalDraft=useCallback((next:DraftValue,autosave=true)=>{
  localEdit.current++;
  const sourceChanged=next.sourceId!==localDraft.current.sourceId;
  if(sourceChanged||draftSignature(next.inputs?.parameters?.find(b=>b.id==='photographic_color'))!==draftSignature(localDraft.current.inputs?.parameters?.find(b=>b.id==='photographic_color'))){
   localColorEdit.current++;setPhotographicUndo(undefined);
  }
  const draft=normalizeDraft(sourceChanged?{...next,promptEdited:undefined,preparationJobs:undefined,outputs:next.outputs??localDraft.current.outputs,inputs:{...inputSelection(next.inputs??localDraft.current.inputs,controlsRef.current.mode,stateRef.current),decompose:false,white:false,sketch:false,extraWhiteIds:undefined,extraDecomposeIds:undefined,decomposeId:undefined,whiteId:undefined,sketchId:undefined}}:next);if(localDraft.current.sourceId!==draft.sourceId||localDraft.current.prompt!==draft.prompt)revision.current++;localDraft.current=draft;promptRef.current=draft.prompt;setPrompt(draft.prompt);
  if(stateRef.current){const visible={...stateRef.current,draft:{...draft}};stateRef.current=visible;setState(visible);}
  if(sameDraft(draft,remoteDraft.current)){confirmedDraft.current=remoteDraft.current;conflictRef.current=false;setDraftConflict(false);}
  draftDirty.current=!sameDraft(draft,confirmedDraft.current);setDraftSaveStatus(draftDirty.current?'本地配方待保存':'草稿已保存');
  if(saveTimer.current!==undefined){window.clearTimeout(saveTimer.current);saveTimer.current=undefined;}
  if(autosave&&draftDirty.current&&!suspended.current&&!conflictRef.current)saveTimer.current=window.setTimeout(()=>void flushDraft().catch(()=>{}),300);
 },[flushDraft]);
 function changeRequirements(patch:Partial<RequirementValues>){const next={...requirementsRef.current,...patch};requirementsRef.current={...next,modifications:next.modifications.trim(),modificationReferences:next.modificationReferences.map(reference=>({...reference,instruction:reference.instruction.trim()}))};requirementsDirty.current=JSON.stringify(requirementsRef.current)!==requirementsBaseline.current;if(patch.preserveFrom)setPreserveFrom(patch.preserveFrom);if(patch.preserveOptions)setPreserveOptions(patch.preserveOptions);if(patch.modifications!==undefined)setModifications(patch.modifications);if(patch.modificationReferences)setModificationReferences(patch.modificationReferences);}
 function changeControls(patch:Partial<ControlValues>){const next={...controlsRef.current,...patch};controlsRef.current=next;controlsDirty.current=JSON.stringify(next)!==controlsBaseline.current;if(patch.provider)setProvider(patch.provider);if(patch.mode)setMode(patch.mode);if(patch.ratio)setRatio(patch.ratio);if(patch.count!==undefined)setCount(patch.count);if(patch.batch)setBatch(patch.batch);if(patch.variables)setVariables(patch.variables);if(patch.mode||patch.batch&&localDraft.current.storyboard)changeLocalDraft({...localDraft.current,...(patch.batch&&localDraft.current.storyboard?{batch:patch.batch}:{}),...(patch.mode?{inputs:{...inputSelection(localDraft.current.inputs,patch.mode,stateRef.current),source:patch.mode==='reference'}}:{})});}
 const adoptDraft=useCallback((draft:DraftValue)=>{if(initialized.current&&(localDraft.current.sourceId!==draft.sourceId||localDraft.current.prompt!==draft.prompt))revision.current++;localDraft.current=draft;confirmedDraft.current=draft;remoteDraft.current=draft;promptRef.current=draft.prompt;draftDirty.current=false;conflictRef.current=false;setDraftConflict(false);setPrompt(draft.prompt);setDraftSaveStatus('草稿已保存');},[]);
 const editingColor=useRef(false);editingColor.current=!!colorSession;
 const refresh=useCallback(async(syncDraft=false)=>{
  const request=++requestId.current;try{const next=await getState();if(request!==requestId.current)return;
   persistedDraft.current=next.draft;
   const incoming=normalizeDraft(next.draft);remoteDraft.current=incoming;
   const onlyBindingsChanged=sameDraft({...incoming,preparationJobs:localDraft.current.preparationJobs},localDraft.current);
   const samplesChanged=incoming.sourceId!==localDraft.current.sourceId||
    draftSignature(incoming.inputs?.extraSourceIds??[])!==draftSignature(localDraft.current.inputs?.extraSourceIds??[]);
   if(!undoWriting.current){
   if(!initialized.current||sameDraft(localDraft.current,incoming)||!draftDirty.current&&(syncDraft||editingColor.current||samplesChanged||onlyBindingsChanged||draftSignature(incoming.inputs?.parameters)!==draftSignature(localDraft.current.inputs?.parameters)))adoptDraft(incoming);
   else if(!sameDraft(incoming,confirmedDraft.current)&&!sameDraft(incoming,writingDraft.current)){if(draftDirty.current){conflictRef.current=true;setDraftConflict(true);setDraftSaveStatus('本地配方未覆盖其他网页的新草稿');}else revision.current++;}
   }
   const selection=normalizePreserveSelection(next.prefs.quick.preserveFrom);const options=preserveOptionsFor(selection,next.prefs.quick.preserveOptions);const text=modificationText(next.prefs.quick.modifications);const references=normalizeModificationReferences(next.prefs.quick.modificationReferences);const incomingRequirements={preserveFrom:selection,preserveOptions:options,modifications:text,modificationReferences:references};const key=JSON.stringify(incomingRequirements);
   requirementsBaseline.current=key;setSavedRequirements(key);setSavedSelections(JSON.stringify({inputs:generationInputMasks(inputSelection(undefined,next.prefs.quick.mode,next)),outputs:normalizeOutputs(next.prefs.quick.outputs)}));if(!initialized.current||!requirementsDirty.current||JSON.stringify(requirementsRef.current)===key){requirementsRef.current=incomingRequirements;requirementsDirty.current=false;setPreserveFrom(selection);setPreserveOptions(options);setModifications(text);setModificationReferences(references);}
   const template=next.templates.find(item=>item.id===next.prefs.quick.reverseTemplateId&&item.kind==='reverse'&&!item.deletedAt);const incomingControls={provider:next.prefs.quick.provider??'codex',mode:next.prefs.quick.mode,ratio:next.prefs.quick.ratio,count:next.prefs.quick.count,batch:incoming.batch??next.prefs.quick.batch,variables:variableDefaults(template,next.prefs.quick.variables)};const controlKey=JSON.stringify(incomingControls);controlsBaseline.current=controlKey;
   if(!initialized.current||!controlsDirty.current||JSON.stringify(controlsRef.current)===controlKey){controlsRef.current=incomingControls;controlsDirty.current=false;setProvider(incomingControls.provider);setMode(incomingControls.mode);setRatio(incomingControls.ratio);setCount(incomingControls.count);setBatch(incomingControls.batch);setVariables(incomingControls.variables);}
   initialized.current=true;const visible={...next,draft:{...localDraft.current}};stateRef.current=visible;setState(visible);setLoadError('');
  }catch(reason){if(request===requestId.current)setLoadError(normalizeRuntimeError(reason).message);}
 },[adoptDraft]);
 useEffect(()=>{document.documentElement.classList.toggle('embedded',embedded);void refresh();const listener=(message:{portraitStudio?:number;event?:string;kind?:string;target?:string},sender:chrome.runtime.MessageSender,reply:(value:unknown)=>void)=>{
  if(message?.portraitStudio!==1)return;
  if(message.event==='changed'){void refresh();return;}
  if(message.event!=='quick-capture-settings'||sender?.id!==globalThis.chrome?.runtime?.id||(!embedded&&!standalone)||!workbenchTarget||message.target!==workbenchTarget||!['quick','reverse'].includes(message.kind??''))return;
  const current=stateRef.current;const error=!initialized.current||!current?'工作台资料尚未就绪':busyRef.current?'当前工作台操作正在提交，请稍后重试':message.kind==='quick'&&modificationUploadingRef.current?'修改参考图正在上传，请稍后再生成':'';
  const captureInputs=generationInputMasks(inputSelection(localDraft.current.inputs,controlsRef.current.mode,current));
  reply(error?{portraitStudio:1,quickCapture:true,ok:false,error}:{portraitStudio:1,quickCapture:true,ok:true,settings:{...controlsRef.current,...requirementsRef.current,characterId:current!.prefs.quick.characterId,reverseTemplateId:current!.prefs.quick.reverseTemplateId,inputs:captureInputs,...(message.kind==='quick'&&captureInputs.includePanelPrompt?{panelPrompt:promptRef.current}:{}),outputs:normalizeOutputs(localDraft.current.outputs??current!.prefs.quick.outputs)}});
 };try{globalThis.chrome?.runtime?.onMessage?.addListener(listener);}catch(reason){setLoadError(normalizeRuntimeError(reason).message);}void rpc('status').then(()=>refresh()).catch(reason=>notify(normalizeRuntimeError(reason).message,true));return()=>{try{globalThis.chrome?.runtime?.onMessage?.removeListener(listener);}catch{/* Context may already be invalidated. */}for(const timer of toastTimers.current)clearTimeout(timer);if(saveTimer.current!==undefined)window.clearTimeout(saveTimer.current);};},[refresh,notify]);
 useEffect(()=>{
  const pause=()=>{viewEpoch.current++;suspended.current=true;setViewActive(false);void flushDraft(true).catch(()=>{});};
  const resume=()=>{const epoch=++viewEpoch.current;suspended.current=true;setViewActive(false);void refresh(true).finally(()=>{if(epoch===viewEpoch.current){suspended.current=false;setViewActive(true);if(draftDirty.current&&!conflictRef.current)saveTimer.current=window.setTimeout(()=>void flushDraft().catch(()=>{}),300);}});};
  const hostMessage=(event:MessageEvent)=>{if(!embedded||event.source!==window.parent||!/^https?:\/\//i.test(event.origin)||event.data?.portraitStudioOverlay!==1)return;if(event.data.action==='suspend')pause();else if(event.data.action==='resume')resume();};
  const visibility=()=>{if(document.visibilityState==='hidden')pause();else resume();};
  window.addEventListener('message',hostMessage);window.addEventListener('pagehide',pause);window.addEventListener('focus',resume);document.addEventListener('visibilitychange',visibility);
  return()=>{window.removeEventListener('message',hostMessage);window.removeEventListener('pagehide',pause);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',visibility);};
 },[flushDraft,refresh]);
 const reverseTemplate=state?.templates.find(t=>t.id===state.prefs.quick.reverseTemplateId&&!t.deletedAt&&t.kind==='reverse');
 useEffect(()=>{if(!state||!viewActive||suspended.current)return;const relevant=state.jobs.filter(j=>!j.draftTarget&&(j.kind==='reverse'||j.kind==='quick')).sort((a,b)=>b.updatedAt-a.updatedAt);if(firstJobs.current){firstJobs.current=false;for(const job of relevant){if(job.reversePrompt||localDraft.current.promptEdited||localDraft.current.prompt&&!localDraft.current.promptSourceId)reverseSeen.current.add(job.id);else if(ACTIVE_STATUSES.has(job.status))reverseStarted.current.set(job.id,revision.current);}return;}
  if(busy==='prepare'||busy==='pipeline')return;
  let loaded=false;for(const job of relevant){if(reverseSeen.current.has(job.id))continue;if(!job.reversePrompt){if(!reverseStarted.current.has(job.id)&&ACTIVE_STATUSES.has(job.status))reverseStarted.current.set(job.id,revision.current);continue;}reverseSeen.current.add(job.id);if(!loaded&&!(experienceWindow&&localDraft.current.promptEdited)&&!(localDraft.current.inputs?.generationRecipeId&&promptRef.current.trim())&&!conflictRef.current&&job.snapshot.sourceId===localDraft.current.sourceId&&(reverseStarted.current.get(job.id)===revision.current||!reverseStarted.current.has(job.id)&&!localDraft.current.promptEdited&&!promptRef.current.trim()&&!draftDirty.current&&revision.current===0)){loaded=true;if(job.analysis)setDialog(current=>current??{kind:'structure',id:job.id});changeLocalDraft({...localDraft.current,prompt:job.reversePrompt,promptSourceId:job.snapshot.sourceId},false);notify('反推已完成，提示词已载入，可继续编辑');void flushDraft().catch(()=>{});}else if(job.snapshot.sourceId===localDraft.current.sourceId)notify('反推已完成；保留你的编辑，可在任务中载入新提示词');}
 },[state?.jobs,state?.draft.sourceId,notify,busy,viewActive,changeLocalDraft,flushDraft]);
 async function perform(name:string,fn:()=>Promise<unknown>,message?:string){if(busyRef.current){notify('当前操作正在提交，请稍候');return;}busyRef.current=name;setBusy(name);try{await fn();if(message)notify(message);}catch(e){notify((e as Error).message,true);}finally{busyRef.current='';setBusy('');}}
 async function saveDraft(...args:[]|[sourceId:string|undefined,value?:string,promptSourceId?:string]){if(args.length){const keep=args[0]===localDraft.current.sourceId||!localDraft.current.promptSourceId;changeLocalDraft({...localDraft.current,...(args[0]!==localDraft.current.sourceId?{inputs:{...currentInputs(),extraSourceIds:undefined}}:{}),sourceId:args[0],prompt:args[1]??(keep?promptRef.current:''),promptSourceId:args[2]??(keep?localDraft.current.promptSourceId:undefined)},false);}const saved=await flushDraft();if(args.length&&!saved)throw new Error('其他网页的草稿已更新，本地内容已保留，请先选择要使用的草稿');}
 async function appendSources(origin:ReferenceOrigin,added:string[]){
  const existing=origin.draft.sourceId?[origin.draft.sourceId,...origin.inputs.extraSourceIds??[]]:[];
  const ids=[...new Set([...existing,...added])];
  await writeReference(ids,'source',origin,()=>true,existing);
 }
 const importImage=useCallback(async(files:Blob[],name='粘贴的图片')=>{
  if(busyRef.current){notify('当前操作正在处理，请稍候');return;}
  busyRef.current='upload';setBusy('upload');
  try{
   const origin=await beginReference();
   const ids:string[]=[];
   for(const file of files)ids.push(await upload(file,file instanceof File?file.name:name,false));
   await appendSources(origin,ids);notify('样片已就位，可勾选反推、拆解、白模或线稿');
  }catch(e){notify((e as Error).message,true);}finally{busyRef.current='';setBusy('');}
 },[notify,refresh,flushDraft]);
 useEffect(()=>{const listener=(e:ClipboardEvent)=>{if(dialog)return;const files=Array.from(e.clipboardData?.files??[]).filter(f=>f.type.startsWith('image/'));if(files.length){e.preventDefault();if(busy){notify('图片正在处理，请稍候');return;}void importImage(files);}};window.addEventListener('paste',listener);return()=>window.removeEventListener('paste',listener);},[dialog,busy,importImage,notify]);
 async function pasteImage(){await perform('paste',async()=>{
  const [origin,items]=await Promise.all([beginReference(),navigator.clipboard.read()]);
  const ids:string[]=[];
  for(const item of items){
   const type=item.types.find(t=>t.startsWith('image/'));if(!type)continue;
   ids.push(await upload(await item.getType(type),'粘贴的图片',false));
  }
  if(!ids.length)throw Error('剪贴板里没有图片，可复制图片后再粘贴');
  await appendSources(origin,ids);notify('剪贴板样片已添加');
 });}
 async function selectSource(id:string,afterSelect?:()=>void){await perform('source',async()=>{await saveDraft(id);await refresh();setDialog(undefined);afterSelect?.();},'已选择样片，可确认输出或一键生成');}
 async function selectReference(id:string,kind:ImagePreparationKind){await perform('reference',async()=>{
  const current=stateRef.current;if(!current||!preparationReferences(current).some(item=>item.asset.id===id&&!isClassifiedAsset(item.asset)&&item.kind===kind))throw new Error('这张参考图已不可用，请重新选择');
  changeInputs({[kind]:true,[`${kind}Id` as const]:id});
  if(!await flushDraft())throw new Error('其他网页的草稿已更新，本地参考选择已保留，请先选择要使用的草稿');
  setDialog(undefined);
 },`已选作${kind==='decompose'?'拆解':kind==='white'?'白模':'线稿'}参考并勾选，可直接生成`);}
 function referenceOrigin():ReferenceOrigin{
  const state=stateRef.current!;
  return {draft:structuredClone(localDraft.current),version:state.referenceDraftVersion??'legacy:',
   character:state.prefs.quick.characterId??'',inputs:inputSelection(localDraft.current.inputs,controlsRef.current.mode,state),edit:localEdit.current};
 }
 async function beginReference(){
  const original=referenceOrigin();
  if(!draftDirty.current&&!writingDraft.current)return original;
  if(!await flushDraft())throw Error('请先核对当前草稿，再选择参考');
  await refresh(true);
  if(original.edit!==localEdit.current||!sameDraft(original.draft,localDraft.current))throw Error('参考选择所属草稿已变化，请重新选择');
  return referenceOrigin();
 }
 const pickerTicket=dialog?.kind==='reference'?dialog.origin.ticket:undefined;
 useEffect(()=>()=>{
  if(pickerTicket)void pickerTicket.ready.then(()=>rpc('draft.reference.close',{id:pickerTicket.id})).catch(()=>{});
 },[pickerTicket]);
 function showReference(slot:ReferenceSlot,origin:ReferenceOrigin){
  const id=crypto.randomUUID();
  const ready=rpc<void>('draft.reference.open',{id});
  void ready.catch(()=>{}); // Also observed by the selection and close handlers.
  setDialog({kind:'reference',slot,origin:{...origin,ticket:{id,ready}}});
 }
 function openReference(slot:ReferenceSlot){
  if(!draftDirty.current&&!writingDraft.current){
   showReference(slot,referenceOrigin());return;
  }
  void perform('reference-open',async()=>{
   showReference(slot,await beginReference());
  });
 }
 // Commit against the workbench that started the selection, including after upload and clipboard reads.
 async function writeReference(ids:string[],slot:ReferenceSlot,origin:ReferenceOrigin,isCurrent:()=>boolean,original?:string[],fromHistory=false){
   await origin.ticket?.ready;
   const current=await getState();
   if(!isCurrent())return;
   if(localEdit.current!==origin.edit||!sameDraft(localDraft.current,origin.draft)||!sameDraft(normalizeDraft(current.draft),origin.draft)||
      (current.referenceDraftVersion??'legacy:')!==origin.version||(current.prefs.quick.characterId??'')!==origin.character)
    throw Error('参考选择所属草稿已变化，请重新打开选择窗口');
   if(ids.some(key=>!current.assets.some(asset=>asset.id===key&&!asset.deletedAt&&!isClassifiedAsset(asset))))throw Error('这张参考图已不可用，请重新选择');
   const [id,...additional]=ids,inputs={...origin.inputs},next={...origin.draft,inputs};
   if(slot==='source'){
    const previous=next.sourceId?[next.sourceId,...inputs.extraSourceIds??[]]:[];
    if(original&&JSON.stringify(previous)!==JSON.stringify(original))throw Error('样片已变化，请重新打开选择窗口');
    if(next.sourceId!==id&&next.promptSourceId){next.prompt='';delete next.promptSourceId;}
    next.sourceId=id;inputs.source=!!id;inputs.extraSourceIds=additional;
   }else{
    const mainKey=`${slot}Id` as const,extraKey=slot==='white'?'extraWhiteIds':slot==='decompose'?'extraDecomposeIds':undefined;
    if(fromHistory){
     if(ids.length!==1||!preparationReferences(current).some(item=>item.asset.id===id&&item.kind===slot))throw Error('该加工结果的来源已变化，请重新选择');
     inputs[mainKey]=id;
     if(extraKey)inputs[extraKey]=inputs[extraKey]?.filter(key=>key!==id);
    }else{
     const [first,...rest]=extraKey?[...new Set([...(inputs[mainKey]?[inputs[mainKey]!]:[]),...inputs[extraKey]??[],...ids])]:ids;
     inputs[slot]=true;inputs[mainKey]=first;if(extraKey)inputs[extraKey]=rest;
    }
    if(next.preparationJobs){next.preparationJobs={...next.preparationJobs};delete next.preparationJobs[slot];}
   }
   const result=await rpc<{saved?:boolean}>('draft.save',{...next,expectedDraft:origin.draft,expectedReferenceVersion:origin.version,...(origin.ticket?{referencePickerId:origin.ticket.id}:{}),expectedCharacter:origin.character});
   if(result.saved===false)throw Error('参考选择所属草稿已变化，请重新打开选择窗口');
   await refresh(true);
 }
 async function selectManualReference(ids:string[],slot:ReferenceSlot,origin:ReferenceOrigin,isCurrent:()=>boolean,original?:string[],fromHistory=false,keepOpen=false){
  await perform('reference',async()=>{
   await writeReference(ids,slot,origin,isCurrent,original,fromHistory);
   if(!isCurrent())return;
   if(keepOpen){
    // A source checkbox explicitly commits and keeps this picker open for the next choice.
    setDialog(existing=>existing?.kind==='reference'&&existing.origin===origin?{...existing,origin:{...referenceOrigin(),ticket:origin.ticket}}:existing);
   }else{setDialog(undefined);notify(slot==='source'?'已保存样片选择':referenceLabels[slot]+'已选用');}
  });
 }
 function openColor(sourceId?:string,page:'配色设计'|'图片分析'|'摄影调色'='配色设计',extract=false){setColorSession(current=>current??{sourceId,page,extract});}
 function colorVersion(s:AppState,d:DraftValue){return draftSignature([d,s.colorRevision,s.prefs.quick.characterId,s.cards.filter(c=>c.id===s.prefs.quick.characterId||d.inputs?.additionalCardIds?.includes(c.id)).map(c=>[c.id,c.updatedAt,c.deletedAt]),s.templates.filter(t=>t.id===d.inputs?.generationRecipeId).map(t=>[t.id,t.version,t.deletedAt]),baseReferences({...s,draft:d},controlsRef.current.mode),controlsRef.current.mode])!;}
 const commitColor:CreationHost['commit']=async(block,append,expected)=>{
  if(undoToken.current)throw Error('摄影色彩正在撤销，请稍后再应用');
  if(!await flushDraft())throw Error('草稿已发生冲突，请先核对工作台草稿');
  const latest=await getState(),old=normalizeDraft(latest.draft);
  if(colorVersion(latest,old)!==expected||colorVersion(stateRef.current!,localDraft.current)!==expected)throw Error('人物或草稿已更新，请重新预览');
  const inputs=currentInputs(),previous=inputs.parameters?.find(b=>b.id===block.id);
  const next=applyCreativeColor(old,inputs,block,append);
  if(block.adoptedPalette)await rpc('studio.colors.checkAdoption',{adoptedPalette:block.adoptedPalette});
  const saved=await rpc<{saved:boolean;draft:WorkbenchDraft;colorRevision:string}>('draft.save',{...next,expectedDraft:old,expectedCharacter:latest.prefs.quick.characterId,...(block.id==='photographic_color'?{expectedColorRevision:latest.colorRevision??'',colorAction:'apply'}:{})});
  if(!saved.saved)throw Error('草稿版本已变化，请重新预览');
  if(block.id==='photographic_color'){
   const after=saved.draft.inputs?.parameters?.find(b=>b.id===block.id);
   if(!after||append)setPhotographicUndo(undefined);
   else if(draftSignature(previous)!==draftSignature(after))setPhotographicUndo({before:previous,after,source:saved.draft.sourceId||undefined,character:latest.prefs.quick.characterId,colorRevision:saved.colorRevision});
   else setPhotographicUndo(entry=>entry&&entry.colorRevision===latest.colorRevision?{...entry,colorRevision:saved.colorRevision}:undefined);
  }
  adoptDraft(normalizeDraft(saved.draft));await refresh();
 };
 async function commitSpecialistBlock(id:string,block:ParameterBlock|undefined,expected:string,sceneSelection?:EffectSceneSelection){
  if(!await flushDraft())throw Error('草稿已发生冲突，请先核对工作台草稿');
  const latest=await getState(),old=normalizeDraft(latest.draft);
  if(colorVersion(latest,old)!==expected||colorVersion(stateRef.current!,localDraft.current)!==expected)throw Error('人物或草稿已更新，请重新打开专业配置');
  const inputs=currentInputs(),parameters=(inputs.parameters??[]).filter(item=>item.id!==id);
  const specialistAdoption=sceneSelection?{kind:'sceneEffect',selection:sceneSelection}:block?.id===SCENE_ID?{kind:'scene'}:undefined;
  const saved=await rpc<{saved:boolean;draft:WorkbenchDraft}>('draft.save',{
   ...old, inputs:{...inputs,parameters:block?[...parameters,block]:parameters}, expectedDraft:old,
   expectedCharacter:latest.prefs.quick.characterId,...(specialistAdoption?{specialistAdoption}:{})
  });
  if(!saved.saved)throw Error('草稿版本已变化，请重新打开专业配置');
  adoptDraft(normalizeDraft(saved.draft));await refresh();
 }
 function openParameters(id:string,fromJob?:JobOrigin){
  if(stateRef.current)setDialog({kind:'parameters',id,expected:colorVersion(stateRef.current,localDraft.current),fromJob});
 }
 async function undoPhotographic(){
  const entry=photographicUndo;
  if(!entry||undoToken.current)return;
  const token=Symbol('photographic undo');
  undoToken.current=token;
  try{
   if(!await flushDraft())throw Error('草稿已变化，请先核对草稿');
   const latest=await getState(),old=normalizeDraft(latest.draft);
   const conflict=colorUndoConflict(entry,old,latest.prefs.quick.characterId,latest.colorRevision);
   if(conflict){setPhotographicUndo(undefined);notify(conflict+'，已保留当前草稿');return;}
   if(!sameDraft(old,confirmedDraft.current)||!sameDraft(old,localDraft.current))throw Error('草稿已更新，请核对后再撤销');
   const editAtStart=localEdit.current,colorAtStart=localColorEdit.current;
   const restore=(blocks:ParameterBlock[]=[])=>blocks.flatMap(b=>b.id!=='photographic_color'?[b]:entry.before?[entry.before]:[]);
   undoWriting.current=true;
   const result=await rpc<{saved:boolean;draft:WorkbenchDraft;colorRevision:string}>('draft.save',{
    ...old,inputs:{...old.inputs,parameters:restore(old.inputs?.parameters)},expectedDraft:old,
    expectedCharacter:entry.character,expectedColorRevision:entry.colorRevision,colorAction:'undo'
   });
   if(undoToken.current!==token)return;
   if(!result.saved){
    if(result.colorRevision!==entry.colorRevision)setPhotographicUndo(undefined);
    throw Error('草稿已在其他窗口更新，本次撤销未写入');
   }
   setPhotographicUndo(undefined);
   const saved=normalizeDraft(result.draft);
   confirmedDraft.current=saved;remoteDraft.current=saved;
   if(localEdit.current!==editAtStart&&localColorEdit.current!==colorAtStart){
    draftDirty.current=true;conflictRef.current=true;setDraftConflict(true);
    setDraftSaveStatus('本地色彩或样片已修改，请选择要保留的草稿');
    return;
   }
   // Rebase only the undone block. The composer and other inputs may have changed while awaiting the reply.
   const local=localDraft.current;
   const merged=normalizeDraft({...local,inputs:{...normalizeGenerationInputs(local.inputs),parameters:restore(local.inputs?.parameters)}});
   localDraft.current=merged;draftDirty.current=!sameDraft(merged,saved);
   setState(s=>s&&({...s,draft:merged,colorRevision:result.colorRevision}));
   setDraftSaveStatus(draftDirty.current?'本地配方待保存':'草稿已保存');
   notify('已撤销摄影色彩应用');
  }finally{
   if(undoToken.current===token){
    undoWriting.current=false;
    try{await refresh(true);
     if(draftDirty.current&&!conflictRef.current&&!suspended.current)await flushDraft();
    }finally{undoToken.current=undefined;}
   }
  }
 }
 function currentInputs():GenerationInputs{return inputSelection(localDraft.current.inputs,mode,stateRef.current);}
 function artContext(current:AppState,inputs=currentInputs()):ArtContext{
  const main=current.prefs.quick.characterId;
  const ids=inputs.identity&&main?[...new Set([main,...inputs.additionalCardIds??[]])]:[];
  const people=ids.flatMap(id=>{
   const card=current.cards.find(item=>item.id===id&&!item.deletedAt);
   try{return card?[identitySnapshot(card)]:[];}catch{return [];}
  });
  return {baseId:inputs.source?current.draft.sourceId:undefined,
   scene:inputs.parameters?.find(block=>block.id===SCENE_ID)?.scene,people};
 }
 async function useExactRecipe(identity:Pick<Template,'id'|'kind'|'version'>,expectedDraft:WorkbenchDraft){
  await prepareProfessionalDraft();
  const current=await getState();
  if(draftSignature(current.draft)!==draftSignature(expectedDraft)||!sameDraft(normalizeDraft(current.draft),localDraft.current))
   throw Error('工作台草稿已变化，请重新核对');
  const item=current.templates.find(t=>t.id===identity.id&&t.kind===identity.kind&&t.version===identity.version&&!t.deletedAt);
  if(!item)throw Error('方案版本已变化，请重新选择');
  if(item.kind==='generation'){
   if(item.photography)await validateCurrentTemplate(item);
   const override=currentInputs().parameters?.find(b=>b.id==='photographic_color');
   resolvePhotographyColor(item,!!override);
  }
  const edit=localEdit.current;
  const result=await rpc<WorkbenchDraft>('template.adoptExact',{identity,expectedDraft});
  if(edit===localEdit.current)adoptDraft(normalizeDraft(result));
  setDirectAdoption(undefined);setDialog(undefined);await refresh();
 }
 async function useSavedRecipe(id:string){
  await refresh();
  const selected=stateRef.current?.templates.find(t=>t.id===id&&t.kind==='generation'&&!t.deletedAt);
  if(!selected)throw new Error('生图配方已不可用，请重新选择');
  if(selected.photography)await validateCurrentTemplate(selected);
  const override=currentInputs().parameters?.find(b=>b.id==='photographic_color');
  resolvePhotographyColor(selected,!!override);
  if(override?.adoptedPalette)await rpc('studio.colors.checkAdoption',{adoptedPalette:override.adoptedPalette});
  if(!override&&(await unmatchedPaletteModules(selected)).length)throw Error('采用色板待复核，请在配方库查看历史快照并重新采用');
  changeInputs({recipe:true,generationRecipeId:id});setDialog(undefined);
 }
 async function useBodyTemplate(id:string){
  await refresh();
  if(!stateRef.current?.templates.some(t=>t.id===id&&t.kind==='body'&&!t.deletedAt))throw new Error('身材模板已不可用，请重新选择');
  changeInputs({bodyTemplateId:id});setDialog(undefined);
 }
 function selectReverseScheme(id:string){
  const template=stateRef.current?.templates.find(item=>item.id===id&&item.kind==='reverse'&&!item.deletedAt);
  if(!template)return;
  const nextVariables=variableDefaults(template);
  changeControls({variables:nextVariables});
  return perform('template',()=>rpc('prefs.save',{prefs:{quick:{reverseTemplateId:id,variables:nextVariables}}}));
 }
 function currentOutputs():PreparationKind[]{return normalizeOutputs(localDraft.current.outputs??stateRef.current?.prefs.quick.outputs);}
 async function saveGenerationExtraPrompt(text:string,enable:boolean){
  await perform('save-extra-prompt',async()=>{
   await rpc('prefs.save',{prefs:{generationExtraPrompt:text}});
   if(enable||(!text&&currentInputs().useExtraPrompt)){
    changeInputs({useExtraPrompt:!!text});
    if(!await flushDraft())throw new Error('附加提示词已保存，勾选状态遇到草稿冲突，请先选择要使用的草稿');
   }
   await refresh();
   setDialog(undefined);
  },text?'生图附加提示词已保存':'生图附加提示词已清空');
 }
 function changeInputs(patch:Partial<GenerationInputs>){
  if(patch.bodyTemplateId&&currentInputs().parameters?.some(b=>b.id==='female_body'))patch={...patch,parameters:currentInputs().parameters?.filter(b=>b.id!=='female_body')};
  const preparationJobs={...localDraft.current.preparationJobs};if('decomposeId' in patch)delete preparationJobs.decompose;if('whiteId' in patch)delete preparationJobs.white;if('sketchId' in patch)delete preparationJobs.sketch;changeLocalDraft({...localDraft.current,...(localDraft.current.preparationJobs?{preparationJobs}:{}),inputs:{...currentInputs(),...patch}});}
 async function selectCharacter(characterId:string,afterSelect?:()=>void){await perform('character',async()=>{
  const inputs={...generationInputMasks(stateRef.current?.prefs.quick.inputs,mode),identity:!!characterId};
  await rpc('prefs.save',{prefs:{quick:{characterId,inputs:generationInputMasks(inputs,mode)}}});
  changeInputs({identity:!!characterId,additionalCardIds:characterId?(currentInputs().additionalCardIds??[]).filter(id=>id!==characterId):[]});
  if(!await flushDraft())throw new Error('人物选择已保存；其他网页的草稿已更新，本地参考选择已保留，请先选择要使用的草稿');
  await refresh();afterSelect?.();
 });}
 function activeStoryboard(){return controlsRef.current.batch==='series'?localDraft.current.storyboard:undefined;}
 function openStoryboard(){
  changeControls({batch:'series'});
  setDialog({kind:'storyboard'});
 }
 function updateStoryboard(storyboard:StoryboardPlan){
  changeControls({batch:'series'});
  changeLocalDraft({...localDraft.current,storyboard,batch:'series'});
 }
 function actionError(kind:WorkbenchAction,current=stateRef.current,shotIds?:readonly string[]):string{
  if(!current)return '资料尚未载入';const outputs=currentOutputs();const inputs=currentInputs();
  if(current.lookGeneration?.active){
   if(kind==='pipeline')return '已采用人像风格，请用「生成」确认本次单张任务';
   if(kind==='generate'&&(count!==1||batch!=='variants'))return '人像风格仅支持单张生成，请选择 1 张和「多个版本」';
  }
  const plan=activeStoryboard();
  if(shotIds&&(!shotIds.length||!plan||shotIds.some(id=>!plan.shots.some(shot=>shot.id===id))))return '所选镜头已变化，请重新选择';
  if(kind==='pipeline'&&plan)return '分镜使用已就绪的参考。请先确认输出，再拍一套或只拍本镜。';
  if(kind!=='generate'){
   if(!outputs.length)return '先勾选反推、拆解、白模或线稿；已有参考可直接点生成';
   if(outputs.length&&!current.draft.sourceId)return '先添加一张样片，再制作参考';
   if(outputs.includes('reverse')){const template=current.templates.find(item=>item.id===current.prefs.quick.reverseTemplateId&&item.kind==='reverse'&&!item.deletedAt);if(!template)return '先选择有效的反推方案';try{validateTemplate(template);renderTemplate(template,variables);}catch(error){return (error as Error).message;}}
  }
  if(kind==='prepare')return '';
  const recipe=inputs.recipe&&inputs.generationRecipeId?current.templates.find(t=>t.kind==='generation'&&t.id===inputs.generationRecipeId&&!t.deletedAt):undefined;
  if(inputs.recipe&&inputs.generationRecipeId&&!recipe)return '所选生图配方已不可用，请重新选择';
  if(inputs.bodyTemplateId&&!current.templates.some(t=>t.id===inputs.bodyTemplateId&&t.kind==='body'&&!t.deletedAt))return '所选身材模板已不可用，请重新选择';
  const sceneText=recipe?.instruction??promptRef.current;
  const extraPrompt=inputs.useExtraPrompt?current.prefs.generationExtraPrompt?.trim():'';
  if(inputs.useExtraPrompt&&!extraPrompt)return '请填写生图附加提示词，或取消勾选';
  const preserveIssue=preserveError(effectivePreserveSelection(preserveFrom,inputs.identity));if(preserveIssue)return preserveIssue;
  if(!plan&&inputs.source&&!current.draft.sourceId)return '样片未就位，可添加样片或取消样片参考';
  for(const output of ['decompose','white','sketch'] as const){
   if(!inputs[output]||kind==='pipeline'&&outputs.includes(output)||plan&&plan.shots.filter(shot=>!shotIds||shotIds.includes(shot.id)).every(shot=>shot.omit.includes(output)))continue;
   const id=localDraft.current.preparationJobs?.[output];if(!id)continue;
   const label=output==='decompose'?'拆解':output==='white'?'白模':'线稿';const job=current.jobs.find(item=>item.id===id&&item.kind===output&&item.snapshot.sourceId===current.draft.sourceId);
   if(!job)return `${label}任务已丢失，请重新输出或手动选择参考`;
   if(job.status!=='done')return `${label}${job.status==='failed'?'输出失败':job.status==='cancelled'?'输出已取消':job.status==='interrupted'?'结果待核对':'制作中'}，请处理本次任务或手动选择参考`;
   const resultId=inputs[`${output}Id` as const];
   if(!resultId||!job.resultIds.includes(resultId)||!current.assets.some(asset=>asset.id===resultId&&!asset.deletedAt))return `本次${label}参考尚未就位，请重新输出或手动选择参考`;
  }
  const art=inputs.parameters?.find(block=>block.id===ART_STYLE_ID)?.artStyle;
  if(art){
   const issue=artContextIssue(art.choice,artContext(current,inputs));
   if(issue)return issue;
   if(plan&&artNeedsApproval(art.choice))return '需要确认范围的艺术转译请从单图工作台生成';
  }
  if(plan)return modificationUploading?'修改参考图上传中':'';
  if(inputs.decompose&&!inputs.decomposeId&&!(kind==='pipeline'&&outputs.includes('decompose')))return '先输出或选择拆解参考';
  if(inputs.white&&!inputs.whiteId&&!(kind==='pipeline'&&outputs.includes('white')))return '先输出或选择白模参考';
  if(inputs.sketch&&!inputs.sketchId&&!(kind==='pipeline'&&outputs.includes('sketch')))return '先输出或选择线稿参考';
  const scene=inputs.parameters?.find(block=>block.id===SCENE_ID)?.scene;
  if(scene){
   const upcoming=kind==='pipeline';
   const sceneInputs={...inputs,...(upcoming&&outputs.includes('white')?{white:true,whiteId:'awaiting-white'}:{}),
    ...(upcoming&&outputs.includes('reverse')&&!inputs.generationRecipeId?{recipe:true}:{})};
   const issue=sceneReferenceIssue(scene.choice,{inputs:sceneInputs,sourceId:current.draft.sourceId,
    hasRecipe:!!sceneText.trim()||upcoming&&outputs.includes('reverse'),preserve:preserveFrom});
   if(issue)return issue;
  }
  const effectIssue=effectSceneIssue(inputs.parameters?.find(block=>block.id===VISUAL_EFFECTS_ID),scene);
  if(effectIssue)return effectIssue;
  const poseBlock=inputs.parameters?.find(block=>block.id===POSE_LIBRARY_ID);
  if(poseBlock){
   const upcoming=kind==='pipeline';
   const poseInputs={...inputs,
    ...(upcoming&&outputs.includes('white')?{white:true,whiteId:'awaiting-white'}:{}),
    ...(upcoming&&outputs.includes('sketch')?{sketch:true,sketchId:'awaiting-sketch'}:{}),
    ...(upcoming&&outputs.includes('reverse')&&!inputs.generationRecipeId?{recipe:true}:{})};
   const reason=poseReferenceIssue(poseBlock.optionIds??[],{inputs:poseInputs,sourceId:current.draft.sourceId,
    hasRecipe:!!sceneText.trim()||upcoming&&outputs.includes('reverse'),preserve:preserveFrom})??poseLockIssue(poseBlock.lookChoice,preserveFrom)
    ??scenePoseIssue(poseBlock.poseSceneTargets,scene?.choice,poseBlock.optionIds??[]);
   if(reason)return reason;
  }
  const card=current.cards.find(item=>item.id===current.prefs.quick.characterId&&!item.deletedAt);
  if(inputs.identity&&!card)return '请先选择人物卡，或取消人物卡参考';
  if(inputs.recipe&&!sceneText.trim()&&!hasSelectedPreparationImage(inputs)&&!inputs.bodyTemplateId&&!inputs.parameters?.length&&!extraPrompt&&kind!=='pipeline')return '配方为空，可选择拆解、白模或线稿参考、先反推，或取消使用配方';
  if(inputs.identity&&card)try{identitySnapshot(card);for(const id of inputs.additionalCardIds??[]){const extra=current.cards.find(c=>c.id===id&&!c.deletedAt);if(!extra)return '附加人物卡已不可用，请重新选择';identitySnapshot(extra);}}catch(error){return (error as Error).message;}
  if(modificationUploading)return '修改参考图上传中；仍可先确认输出';
  const visual=baseReferences(current,mode);
  const upcomingInput=kind==='pipeline'&&outputs.some(output=>output!=='reverse'||!inputs.generationRecipeId);
  if(!visual.length&&colorOnlyRecipe(recipe)&&!(inputs.includePanelPrompt&&promptRef.current.trim())&&!inputs.bodyTemplateId&&!extraPrompt&&!modifications.trim()&&!upcomingInput)return '摄影色彩方案需要勾选主面板主体提示词或参考图';
  if(!visual.length&&inputs.parameters?.some(b=>b.id==='photographic_color')&&!(inputs.recipe&&sceneText.trim())&&!inputs.bodyTemplateId&&!extraPrompt&&!modifications.trim()&&!upcomingInput)return '请填写拍摄主体或勾选参考图';
  if(!visual.length&&!(inputs.recipe&&sceneText.trim())&&!inputs.bodyTemplateId&&!inputs.parameters?.length&&!extraPrompt&&!modifications.trim()&&!upcomingInput)return '至少选择一项有效参考或填写画面配方';
  return modificationError(modifications,modificationReferences,visual);
 }
 function workbenchRequest(kind:WorkbenchAction,current:AppState,shotIds?:readonly string[]):CreateRequest{
  const inputs=currentInputs(),activePreserve=effectivePreserveSelection(preserveFrom,inputs.identity);
  const usePanel=inputs.generationRecipeId?inputs.includePanelPrompt:kind!=='pipeline'||!currentOutputs().includes('reverse');
  const storyboard=kind==='generate'?activeStoryboard():undefined;
  return {provider,kind:'generate',sourceId:current.draft.sourceId,prompt:kind!=='prepare'&&usePanel?promptRef.current.trim():'',inputs,
   characterId:current.prefs.quick.characterId,mode,ratio,count,batch,reverseTemplateId:current.prefs.quick.reverseTemplateId,variables,
   preserve:[...new Set([...activePreserve.identity,...activePreserve.reference])],preserveFrom:activePreserve,
   ...(kind==='prepare'?{}:{modifications,modificationReferences}),
   ...(storyboard?{storyboard,storyboardShotIds:shotIds?[...shotIds]:undefined}:{})};
 }
 async function previewStoryboard(shotId:string){
  const current=stateRef.current;if(!current)throw Error('资料尚未载入');
  const error=actionError('generate',current,[shotId]);if(error)throw Error(error);
  const [preview]=await rpc<StoryboardPreview[]>('storyboard.preview',{request:workbenchRequest('generate',current,[shotId])});
  return preview;
 }
 async function prepareProfessionalDraft(){
  if(busyRef.current||!await flushDraft())throw Error('请先核对并保存当前工作台草稿。');
 }
 async function readPromptBudget(){
  await prepareProfessionalDraft();
  const current=stateRef.current;
  if(!current)throw Error('工作台资料尚未就绪。');
  const issue=actionError('generate',current);
  if(issue)throw Error(issue);
  return rpc<ShotBudget[]>('agent.budget',{request:workbenchRequest('generate',current)});
 }
 async function useProfessionalPrompt(job:Job,before:string){
  const {professionalResult:result}=professionalResult(job),sourceId=job.snapshot.sourceId;
  if(!result||!sourceId)throw Error('该任务的提示词已不可用。');
  await prepareProfessionalDraft();
  const edit=localEdit.current;
  const latest=await getState(),old=normalizeDraft(latest.draft);
  if(old.sourceId!==sourceId||!latest.assets.some(asset=>asset.id===sourceId&&!asset.deletedAt)||
   old.prompt!==before||!sameDraft(localDraft.current,old)){
   await refresh(true);
   throw Error('主样片或草稿已变化，请重新核对后载入。');
  }
  const saved=await rpc<{saved:boolean;draft:WorkbenchDraft}>('draft.save',{
   ...old,prompt:result.prompt,promptSourceId:sourceId,expectedDraft:old,
  });
  if(!saved.saved){
   await refresh(true);
   throw Error('草稿版本已变化，请重新核对后载入。');
  }
  if(edit===localEdit.current)adoptDraft(normalizeDraft(saved.draft));
  await refresh();
 }
 async function submitProfessionalReverse(sourceId:string){
  await perform('professional-reverse',async()=>{
   if(!await flushDraft())throw Error('其他网页的草稿已更新，请先选择要使用的草稿');
   const latest=await getState();
   if(latest.draft.sourceId!==sourceId||localDraft.current.sourceId!==sourceId||
    !latest.assets.some(asset=>asset.id===sourceId&&!asset.deletedAt))throw Error('主样片已变化，请重新选择。');
   const identity=currentInputs().identity;
   const preserve=effectivePreserveSelection(requirementsRef.current.preserveFrom,identity);
   const characterId=identity?latest.prefs.quick.characterId:undefined;
   const [job]=await startProfessionalReverse(sourceId,controlsRef.current.provider,preserve,characterId);
   if(!job)throw Error('未收到任务记录，请先到任务中心核对。');
   await refresh();
   setReverseSource(undefined);
   setDialog(current=>current??{kind:'job',id:job.id});
  });
 }
 async function submit(kind:WorkbenchAction,shotIds?:readonly string[],artApproval?:string){
  const expectedPlan=shotIds?activeStoryboard():undefined;
  await perform(kind,async()=>{
   if(!await flushDraft())throw new Error('其他网页的草稿已更新，请先选择要使用的草稿');
   const plan=activeStoryboard();
   if(expectedPlan&&(plan?.id!==expectedPlan.id||plan.revision!==expectedPlan.revision))throw Error('分镜版本已变化，请重新选镜');
   const current=stateRef.current;
   const error=actionError(kind,current,shotIds);
   if(error||!current)throw Error(error||'资料尚未载入');
   const submittedRevision=revision.current;
   const request=workbenchRequest(kind,current,shotIds);
   const art=kind==='prepare'?undefined:request.inputs?.parameters?.find(block=>block.id===ART_STYLE_ID)?.artStyle;
   if(art&&artNeedsApproval(art.choice)){
    const context=artContext(current,request.inputs);
    const approval=artApprovalKey(art.choice,context);
    if(approval!==artApproval){
     setArtReview({kind,shotIds,approval,targets:[...new Set(artChoices(art.choice).map(([,layer])=>artTargetLabel(layer.target)))]});return;
    }
    request.artStyleApproval=approval;
   }
   if(kind==='generate' &&current.lookGeneration?.active){
    const view=await rpc<LookGenerationPreview|null>('portraitLook.generationPreview',{schema:1,request});
    if(!view){await refresh(true);throw Error('人像风格草稿已变化，请重新点击生成');}
    setLookReview({request,view});return;
   }
   if(experienceWindow&&reviewStages&&kind!=='generate'){
    if(stageOperation)throw Error('请先核对此窗口的原加工操作号');
    const outputs=currentOutputs(),context=agentContextKey;
    const info=await rpc<NonNullable<typeof stageReview>['info']>('job.previewPreparation',{request,outputs,generateAfter:kind==='pipeline',routing:{},registeredFlow:true});
    if(!info.registeredFlow)throw Error('宿主未返回已登记的阶段流程');
    setStageReview({kind,request,outputs,context,info});return;
   }
   const jobs=await rpc<Job[]>(kind==='generate'?'job.create':'job.prepare',kind==='generate'?{request}:{request,outputs:currentOutputs(),generateAfter:kind==='pipeline',...(experienceWindow?{declaration:await preparationRecipe(currentOutputs(),kind==='pipeline',request.reverseTemplateId,current.templates,current.prefs)}:{})});
   for(const job of jobs)if(job.kind==='reverse'||job.kind==='quick')reverseStarted.current.set(job.id,submittedRevision);
   if(kind!=='generate')await refresh(true);
   void flushDraft().catch(()=>{});notify(kind==='prepare'?'所选输出已加入队列，完成后放入配方与参考栏位':kind==='pipeline'?'一键生成已加入队列，将等待本次输出后自动生成成片':request.storyboard?'本次对应 '+jobs.length+' 镜任务，可查看各镜进度':`已加入 ${jobs.length} 张创作任务`);
  });
 }
 async function confirmStages(){
  if(!stageReview||stageOperation)return;
  await perform('confirm-stages',async()=>{
   const {kind,request,outputs,info,context}=stageReview;
   const current=stateRef.current;
   if(!current||context!==agentContextKey||draftSignature(workbenchRequest(kind,current))!==draftSignature(request)||
      draftSignature(outputs)!==draftSignature(currentOutputs()))throw Error('工作台已变化，请重新核对阶段');
   const operationId=crypto.randomUUID();
   sessionStorage.setItem('yz:reviewed-preparation',operationId);setStageOperation(operationId);setStageReview(undefined);
   let result:Job[];
   try{
    result=await rpc<Job[]>('job.prepare',{request,outputs,generateAfter:kind==='pipeline',routing:{},operationId,
      registeredFlow:info.registeredFlow,declaration:info.declaration,previewDigest:info.previewDigest});
   }catch(error){
    if((error as {code?:string})?.code==='PREPARATION_REJECTED'){
     sessionStorage.removeItem('yz:reviewed-preparation');setStageOperation('');
    }
    throw error;
   }
   sessionStorage.removeItem('yz:reviewed-preparation');setStageOperation('');
   await refresh();notify('已确认 '+result.length+' 个阶段任务，原操作号 '+operationId);
  });
 }
 async function checkStageOperation(){
  await perform('check-stages',async()=>{
   const receipt=await rpc<{operationId:string;jobIds:string[]}|null>('job.checkPreparation',{operationId:stageOperation});
   if(!receipt){notify('尚未查到此原号的任务记录');return;}
   sessionStorage.removeItem('yz:reviewed-preparation');setStageOperation('');
   notify('原操作号 '+receipt.operationId+' · 任务 '+receipt.jobIds.join('、'));await refresh();
  });
 }
 async function confirmLookGeneration(){
  if(!lookReview)return;
  await perform('look-generate',async()=>{
   const {request,view}=lookReview;
   try{
    const jobs=await rpc<Job[]>('job.create',{request,lookBinding:view.binding});
    notify(`已加入 ${jobs.length} 张人像风格生成任务`);
   }finally{
    setLookReview(undefined);
    void refresh(true);
   }
  });
 }
 useEffect(()=>{
  if(!state||!viewActive||suspended.current||busy==='prepare'||busy==='pipeline')return;
  let next=inputSelection(localDraft.current.inputs,controlsRef.current.mode,state),changed=false;
  for(const kind of ['decompose','white','sketch'] as const){
   const job=state.jobs.find(item=>item.id===localDraft.current.preparationJobs?.[kind]&&item.kind===kind&&item.snapshot.sourceId===localDraft.current.sourceId);
   if(!job||derivedSeen.current.has(job.id))continue;
   if(job.status!=='done'||conflictRef.current)continue;if(!state.assets.some(asset=>asset.id===job.resultIds[0]&&!asset.deletedAt))continue;derivedSeen.current.add(job.id);
   const key=`${kind}Id` as const;
   if(next[key]!==job.resultIds[0]){next={...next,[key]:job.resultIds[0]};changed=true;}
  }
  if(changed){changeLocalDraft({...localDraft.current,inputs:next});notify('参考图已就位，可勾选后生成或先点击预览');}
 },[state?.jobs,state?.draft.preparationJobs,state?.draft.sourceId,state?.assets,busy,viewActive,changeLocalDraft,notify]);
 async function saveRequirements(){await perform('requirements',async()=>{const current=stateRef.current;if(!current)throw new Error('资料尚未载入');if(modificationUploading)throw new Error('修改参考图正在上传，请稍候');const error=preserveError(preserveFrom)||modificationError(modifications,modificationReferences,baseReferences(current,current.prefs.quick.mode,true));if(error)throw new Error(error);const selections={inputs:generationInputMasks(currentInputs(),mode),outputs:currentOutputs()};await rpc('prefs.save',{prefs:{quick:{...requirements,...selections}}});setSavedSelections(JSON.stringify(selections));requirementsBaseline.current=requirementsKey;requirementsDirty.current=JSON.stringify(requirementsRef.current)!==requirementsKey;setSavedRequirements(requirementsKey);},'保留与修改要求已保存，网页悬浮快捷生成将使用这些设置');}
 async function confirmPromptLoad(job:Job,expected:WorkbenchDraft,mode:PromptLoadMode){
  await prepareProfessionalDraft();
  const edit=localEdit.current,latest=await getState();
  const current=latest.jobs.find(j=>j.id===job.id);
  const old=normalizeDraft(latest.draft),sourceId=job.snapshot.sourceId;
  if(!current||current.updatedAt!==job.updatedAt||current.reversePrompt!==job.reversePrompt||
    !current.reversePrompt||current.snapshot.sourceId!==sourceId||!sameDraft(old,normalizeDraft(expected))||
    !sameDraft(old,localDraft.current)||sourceId&&!latest.assets.some(a=>a.id===sourceId&&!a.deletedAt))
   throw Error('原反推任务、样片或草稿已变化，请重新打开核对');
  if(mode==='append'&&old.sourceId!==sourceId)throw Error('追加需要同一张样片');
  const nextText=mode==='append'?[old.prompt,current.reversePrompt].filter(Boolean).join('\n\n'):current.reversePrompt;
  if(nextText.length>48000)throw Error('合并后正文超过 48000 字符，请先编辑');
  const saved=await rpc<{saved:boolean;draft:WorkbenchDraft}>('draft.save',{...old,sourceId,prompt:nextText,promptSourceId:mode==='append'?undefined:sourceId,promptEdited:true,expectedDraft:old});
  if(!saved.saved)throw Error('草稿已更新，请重新核对');
  if(edit===localEdit.current)adoptDraft(normalizeDraft(saved.draft));
  setDialog(undefined);await refresh();
 }
 function loadPrompt(job:Job){if(!job.reversePrompt)return;if(job.draftTarget){notify('请从原创作草稿核对并采用这次反推结果');return;}if(experienceWindow){setDialog({kind:'load-prompt',job:structuredClone(job),expected:structuredClone(localDraft.current)});return;}setDialog(undefined);void perform('prompt',async()=>{changeInputs(currentInputs().generationRecipeId?{recipe:true,includePanelPrompt:true}:{recipe:true});await saveDraft(job.snapshot.sourceId,job.reversePrompt,job.snapshot.sourceId);},'反推提示词已载入');textarea.current?.focus();}
 async function togglePanel(panel:'gallery'|'queue',close=false){if(!state)return;const narrow=window.matchMedia('(max-width: 900px)').matches;if(narrow&&!close){setMobilePanel(p=>p===panel?undefined:panel);if(!state.prefs.panels[panel])await rpc('prefs.save',{prefs:{panels:{[panel]:true}}});}else{if(close)setMobilePanel(undefined);await rpc('prefs.save',{prefs:{panels:{[panel]:close?false:!state.prefs.panels[panel]}}});}}
 function closeWorkbench(){if(standalone){void perform('minimize',async()=>{
  await flushDraft(true);const current=await chrome.windows.getCurrent();if(current.id!==undefined)await chrome.windows.update(current.id,{state:'minimized'});
 });return;}if(embedded){try{window.parent.postMessage({portraitStudioOverlay:1,action:'minimize'},'*');}catch{/* The runtime fallback can still minimize. */}void rpc('overlay.close').catch(()=>{});}else setCollapsed(true);viewEpoch.current++;suspended.current=true;setViewActive(false);void flushDraft(true).catch(()=>{});}
 async function resolveDraft(useLocal:boolean){try{const next=await getState();const incoming=normalizeDraft(next.draft);if(useLocal){confirmedDraft.current=incoming;remoteDraft.current=incoming;conflictRef.current=false;setDraftConflict(false);draftDirty.current=!sameDraft(localDraft.current,incoming);await flushDraft();}else adoptDraft(incoming);await refresh();}catch(reason){notify(normalizeRuntimeError(reason).message,true);}}
 const openContinue=(creation:Creation,modify=false)=>setDialog({kind:'continue',creation,modify});
 const openAsset=(id:string)=>setDialog({kind:'asset',id});
 function openAssetSeries(assetId:string,creation?:Creation){
  const back=dialog?.kind==='assets'||dialog?.kind==='asset'?dialog:undefined;
  if(creation?.assetId===assetId&&creation.snapshot&&!creation.snapshot.preparation){
   setDialog({kind:'continue',creation,startSeries:true,back});
   return;
  }
  setDialog({kind:'series-source',assetId,back});
 }
 const openJob=(id:string,fromQueue=false)=>setDialog({kind:'job',id,fromQueue});
 const toastRegion=<div className="toast-stack" aria-live="polite">{toasts.map(t=><div key={t.id} role={t.error?'alert':'status'} className={`toast ${t.error?'error':''}`}><Icon name={t.error?'info':'check'} size={17}/><span>{t.text}</span><button className="icon-button" aria-label="关闭提示" onClick={()=>setToasts(ts=>ts.filter(x=>x.id!==t.id))}><Icon name="close" size={14}/></button></div>)}</div>;
 const minimizeButton=<button className="icon-button minimize-workbench" aria-label={standalone?'最小化映作窗口':'最小化为悬浮按钮（任务继续运行）'} title={standalone?'最小化映作窗口':'最小化为悬浮按钮（任务继续运行）'} onClick={closeWorkbench}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>;
 const continuationWorks=useMemo(()=>{
  const ids=new Set(state?.creations.filter(c=>c.snapshot&&!c.snapshot.preparation).map(c=>c.id));
  return state?.assets.filter(a=>!a.deletedAt&&a.creationId&&ids.has(a.creationId)).sort((a,b)=>b.createdAt-a.createdAt)??[];
 },[state?.assets,state?.creations]);
 if(collapsed)return <div className="collapsed-workbench"><div className="brand-mark"><Icon name="spark" size={26}/></div><h1>映作</h1><p>{state?.jobs.some(job=>ACTIVE_STATUSES.has(job.status))?'创作任务继续运行':'你的创作桌已收起'}</p><button className="primary" onClick={()=>{setCollapsed(false);window.dispatchEvent(new Event('focus'));}}>返回工作台<Icon name="arrow"/></button>{toastRegion}</div>;
 if(!state)return <div className="startup">{minimizeButton}<div className="brand-mark"><Icon name="spark" size={26}/></div><span className="eyebrow">映作 · 人物卡创作工作台</span><h1>{loadError?'工作台暂未连接':'正在打开你的创作桌'}</h1><p>{loadError||'读取本机图片、人物卡和任务记录…'}</p>{loadError&&<button className="primary" onClick={()=>void refresh()}><Icon name="refresh"/>重新连接</button>}{toastRegion}</div>;
 const {currentCard,source,gallery,activeCount,latestReverse}=selectWorkbenchView(state,galleryFavorites);
 const showQueue=state.prefs.panels.queue&&(mobilePanel==='queue'||(mobilePanel!=='gallery'&&queueExpanded));
 function openRailQueue(filter:'all'|'attention'){setQueueFilter(filter);setQueueExpanded(true);if(mobilePanel)setMobilePanel('queue');}
 function closeRailQueue(){setQueueExpanded(false);if(mobilePanel)setMobilePanel(state?.prefs.panels.gallery?'gallery':undefined);}
 const generationRecipes=state.templates.filter(t=>t.kind==='generation'&&!t.deletedAt).sort((a,b)=>a.sortOrder-b.sortOrder);
 const bodyTemplates=state.templates.filter(t=>t.kind==='body'&&!t.deletedAt).sort((a,b)=>a.sortOrder-b.sortOrder);
 const selectedBodyId=currentInputs().bodyTemplateId;
 const selectedRecipeId=currentInputs().generationRecipeId;
 const selectedRecipe=generationRecipes.find(t=>t.id===selectedRecipeId);
 const sceneBody=selectedRecipeId?selectedRecipe?.instruction??'':prompt;
 const structureJobs=state.jobs.filter(job=>job.analysis?.sections?.length).sort((a,b)=>b.updatedAt-a.updatedAt);
 const preferredStructure=structureJobs.find(job=>source&&job.snapshot.sourceId===source.id)??structureJobs[0];
 const structureJob=dialog?.kind==='structure'?structureJobs.find(job=>job.id===dialog.id)??preferredStructure:undefined;
 const imageModelLabel=provider==='evolink'?EVOLINK_MODELS.find(model=>model.id===(state.prefs.evolink??DEFAULT_EVOLINK).model)?.label:providerName(provider);
 const reverseChannel=state.prefs.quick.reverseProvider??provider;
 const reverseMode=(state.prefs as AppState['prefs']&{reverseMode?:ReverseMode}).reverseMode??'legacy';
 const reverseSample=state.assets.find(asset=>asset.id===reverseSource&&!asset.deletedAt);
 const latestProfessional=state.jobs.filter(job=>professionalJob(job)&&job.snapshot.sourceId===source?.id)
  .sort((a,b)=>b.createdAt-a.createdAt)[0];
 const reverseReason=actionError('prepare',state),generateReason=actionError('generate',state),quickReason=actionError('pipeline',state);const issueGroups=new Map<string,string[]>();for(const [label,reason] of [['确认输出',reverseReason],['生成',generateReason],['一键生成',quickReason]])if(reason)issueGroups.set(reason,[...(issueGroups.get(reason)??[]),label]);const actionIssues=[...issueGroups].map(([reason,labels])=>`${labels.join(' / ')}：${reason}`);
 const agentContextKey=JSON.stringify([draftSignature(localDraft.current),state.prefs.quick.characterId,
  currentCard?.activeVersionId,currentCard?.updatedAt,selectedRecipe?.version,controlsRef.current,
  state.lookGeneration,requirementsKey,state.prefs.evolink,state.prefs.generationExtraPrompt,state.prefs.paletteMode]);

 function returnToProfessionalLibrary(){
  if(!professionalTrial)return;
  setPageEntry({page:'libraries',intent:'browse',focusOnEntry:professionalTrial.origin});
  setProfessionalTrial(undefined);
 }
 function openPickerPage(page:'characters'|'assets'){
  if(!experienceWindow){setDialog(page==='characters'?{kind:'characters'}:{kind:'assets',select:true});return;}
  if(page==='assets')setExperienceAsset(undefined);
  const origin=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setPageEntry({page,intent:'pickForWorkbench',origin});
 }
 const sampleDrop={
  onDragOver(event:DragEvent){event.preventDefault();setDragging(true);},
  onDragLeave(event:DragEvent){if(!event.currentTarget.contains(event.relatedTarget as Node))setDragging(false);},
  onDrop(event:DragEvent){
   event.preventDefault();setDragging(false);
   if(busy){notify('当前操作正在处理，请稍候');return;}
   const dropped=Array.from(event.dataTransfer.files);
   if(experienceWindow&&dropped.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type))){notify('请仅拖入 PNG、JPG 或 WebP 图片',true);return;}
   const files=dropped.filter(file=>file.type.startsWith('image/'));
   if(files.length)void importImage(files);else notify('请拖入 PNG、JPG 或 WebP 图片',true);
  },
 };
 const command=(run:()=>void,reason?:string):ExperienceCommand=>reason?{available:false,reason}:{available:true,run};
 const pending=busy?'当前操作正在处理':undefined;
 const libraryLinks=<>
  <button className="button small" disabled={!!busy} onClick={()=>setDialog({kind:'portrait-look'})}>人像风格预览</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('female_body')}>身材参数</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters(POSE_LIBRARY_ID)}>姿态与表演</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters(SCENE_ID)}>{sceneName}</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('camera_variation')}>镜头方案</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('lighting')}>光影方案</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('skin_surface')}>肤质参数</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters(makeupLibraryId)}>妆造方案</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters(FACE_ID)}>面部形态</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('photographic_color')}>摄影色彩</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters('image_quality')}>画质参数</button>
  <button className="button small" disabled={!!busy} onClick={()=>openParameters(ART_STYLE_ID)}>艺术表现</button>
 <button className="button small" disabled={!!busy} onClick={()=>openParameters(VISUAL_EFFECTS_ID)}>视觉特效</button>
 <button className="button small" disabled={!!busy} onClick={()=>openParameters(WARDROBE_ID)}>服装与配饰</button>
 </>;
 const directorContent=<>
  {agentStandalone?<WorkbenchCreativeAgent
  onDraftAdvice={(sessionId,entry)=>setDialog({kind:'target-draft',advice:{sessionId,entry}})}
  plans={generationRecipes.filter(template=>!!template.photography)}
  contextKey={agentContextKey} prepare={prepareProfessionalDraft}
  focusGeneration={()=>{
   const controls=document.getElementById('manual-generation-actions');
   const settings=controls?.closest('details');if(settings)settings.open=true;
   controls?.focus();
  }}/>:embedded&&
  <button className="button small workbench-creative-agent" type="button" onClick={()=>void perform('full',()=>rpc('open.full'))}>
   在独立工作台使用创作助手
  </button>}
 </>;
 const sourceControls=<>
 <div className="source-toolbar"><ImagePicker multiple disabled={!!busy} onFiles={files=>void importImage(files)}>上传样片</ImagePicker><button className="button" disabled={!!busy} onClick={()=>void pasteImage()} title="从剪贴板粘贴图片"><Icon name="copy" size={16}/><span>粘贴</span></button><button className="button" aria-label="截图样片" disabled={!!busy} onClick={()=>void perform('screenshot',async()=>{if(!await flushDraft())throw new Error('其他网页有新草稿，请先选择要使用的草稿');await rpc('screenshot.start');})}><Icon name="crop" size={16}/><span>截图</span></button><button className="button" disabled={!!busy} onClick={()=>openColor(source?.id)}>色彩工作室</button><button className="button palette-toggle" aria-pressed={!!state.prefs.paletteMode} disabled={!!busy} onClick={()=>void perform('palette-mode',()=>rpc('prefs.save',{prefs:{paletteMode:!state.prefs.paletteMode}}))}>样片色卡参考</button><button className="button" onClick={()=>openColor(source?.id)}>选用配色</button><button className="button" onClick={()=>setDialog({kind:'structure',id:preferredStructure?.id})}>画面结构分析</button><button className="icon-button" title="从资产库选样片" onClick={()=>openPickerPage('assets')}><Icon name="grid" size={17}/></button></div>
 {state.prefs.paletteMode&&source&&<PalettePanel id={source.id} prefs={state.prefs} override={currentInputs().usePalette} change={usePalette=>changeInputs({usePalette})} notify={notify}/>}
 {state.prefs.paletteMode&&!source&&<p className="muted" role="status">添加主样片后可查看色卡。</p>}
 </>;
 const recipeEditorContent=<>
 <div className="recipe-heading"><h2>画面配方<span>01</span></h2>
 {experienceWindow&&<label className="recipe-reference-toggle"><input type="checkbox" checked={selectedRecipeId?currentInputs().recipe&&!!currentInputs().includePanelPrompt:currentInputs().recipe} disabled={!!busy||!!selectedRecipeId&&!currentInputs().recipe} onChange={e=>changeInputs(selectedRecipeId?{includePanelPrompt:e.target.checked}:{recipe:e.target.checked})}/><span>参与生图</span></label>}<div className="actions"><button className="text-button" disabled={!prompt.trim()||!!busy} onClick={()=>setDialog({kind:'templates',initialKind:'generation',template:{...blankTemplate('generation'),instruction:prompt}})}>存为生图配方</button><button className="icon-button" title={reverseTemplate?.description||"管理反推方案"} aria-label="管理反推方案" onClick={()=>setDialog({kind:'templates',initialKind:'reverse'})}><Icon name="settings" size={16}/></button></div><div className="recipe-picker"><button className="text-button" disabled={!reverseTemplate} onClick={()=>reverseTemplate&&setDialog({kind:'templates',initialKind:'reverse',template:structuredClone(reverseTemplate)})}>编辑方案</button><button className="icon-button" title="新建反推方案" onClick={()=>setDialog({kind:'templates',initialKind:'reverse',template:blankTemplate('reverse')})}><Icon name="plus" size={17}/></button></div></div>
 <VariableFields template={reverseTemplate} values={variables} onChange={value=>changeControls({variables:value})}/>
 <div className="prompt-wrap"><textarea ref={textarea} className="prompt-editor" aria-label="创作提示词" placeholder={'把你想拍的画面写在这里。\n\n也可以添加样片，勾选「反推」并确认输出，让光线、构图和氛围变成可编辑的配方。'} value={prompt} maxLength={48000} onChange={e=>changeLocalDraft({...localDraft.current,prompt:e.target.value,promptEdited:true,promptSourceId:undefined,inputs:{...currentInputs(),...(e.target.value.trim()&&!selectedRecipeId&&(!experienceWindow||localDraft.current.inputs?.recipe!==false)?{recipe:true}:{})}})} onBlur={event=>{
  // A direct move to the copy action leaves the normal autosave timer in charge.
  // A second flush here can resize the scroll area between mousedown and click.
  if(event.relatedTarget instanceof HTMLElement&&event.relatedTarget.hasAttribute('data-save-legacy-copy'))return;
  void saveDraft().catch(()=>{});
 }}/><div className="prompt-footer"><span><i/>{source?'样片已就位':'支持拖入图片 · Ctrl+V 粘贴'}</span><div><span>{prompt.length.toLocaleString()} 字</span><button className="icon-button" title="复制提示词" disabled={!prompt} onClick={()=>void perform('copy',()=>navigator.clipboard.writeText(prompt),'提示词已复制')}><Icon name="copy" size={14}/></button></div></div></div>
 {experienceWindow&&<button className="text-button" type="button" onClick={()=>setDialog({kind:'target-draft'})}>创作草稿</button>}
 {experienceWindow&&<LegacyDraftCopyActions key={draftSignature(remoteDraft.current)} editedText={draftDirty.current&&!draftConflict&&remoteDraft.current&&localDraft.current.sourceId===remoteDraft.current.sourceId&&localDraft.current.promptEdited&&prompt!==remoteDraft.current.prompt?prompt:undefined}/>}
 {!experienceWindow&&(selectedRecipeId&&currentInputs().recipe?<label className="recipe-reference-toggle"><input type="checkbox" aria-label="附带主面板提示词" checked={!!currentInputs().includePanelPrompt} disabled={!!busy} onChange={e=>changeInputs({includePanelPrompt:e.target.checked})}/><span>附带主面板提示词</span><small>{prompt.trim()?'冲突时以所选配方为准':'主面板暂无文字'}</small></label>:<label className={`recipe-reference-toggle ${sceneBody.trim()&&!currentInputs().recipe?'recipe-excluded':''}`}><input type="checkbox" aria-label={selectedRecipeId?'使用所选生图配方':'使用反推配方'} checked={currentInputs().recipe} disabled={!!busy} onChange={e=>changeInputs({recipe:e.target.checked})}/><span>{selectedRecipeId?'使用所选生图配方':experienceWindow?'参与生图':'使用反推／编辑后的配方'}</span><small>{sceneBody.trim()?currentInputs().recipe?`${sceneBody.length} 字`:'未勾选，不参与生成':!generateReason&&hasSelectedPreparationImage(currentInputs())?'空配方，按图片参考生成':'尚无配方'}</small></label>)}
 
 {!!prompt.trim()&&(!currentInputs().recipe||!!selectedRecipeId&&!currentInputs().includePanelPrompt)&&<div className="prompt-selection-notice" role="status"><span>{currentInputs().recipe&&selectedRecipe?'本次使用「'+selectedRecipe.name+'」':'此提示词未勾选，不参与生成'}</span><button type="button" className="text-button" disabled={!!busy} onClick={()=>changeInputs(selectedRecipeId?{recipe:true,includePanelPrompt:true}:{recipe:true})}>{selectedRecipeId?'附带主面板提示词':'使用此提示词'}</button></div>}
 {currentInputs().source&&state.draft.sourceId&&<details className="sample-prompt-order"><summary>提示词中的样片编号</summary><ol>{[state.draft.sourceId,...currentInputs().extraSourceIds??[]].map((id,index)=><li key={id}>参考图片{index+1} · {state.assets.find(asset=>asset.id===id)?.name??'样片'}</li>)}</ol></details>}
 <div className="draft-save-state" role="status">{draftSaveStatus}{prompt.trim()&&<> · {localDraft.current.promptSourceId?'当前样片反推配方':'手写／编辑配方，更换样片时保留'}</>}</div>{draftConflict&&<div className="draft-sync-notice" role="status"><p>其他网页已更新草稿。本地配方和未保存要求仍在这里，请选择要继续使用的配方。</p><div className="actions"><button className="button small" aria-label="载入最新草稿" onClick={()=>void resolveDraft(false)}>载入最新草稿</button><button className="button small" aria-label="使用本地配方" onClick={()=>void resolveDraft(true)}>使用本地配方</button></div></div>}
 {latestReverse&&latestReverse.reversePrompt!==prompt&&<button className="reverse-result" onClick={()=>loadPrompt(latestReverse)}><Icon name="check" size={15}/><span>已有反推结果</span><strong>载入提示词<Icon name="arrow" size={13}/></strong></button>}
 
 {latestReverse?.analysis&&<button className="button small" onClick={()=>setDialog({kind:'structure',id:latestReverse.id})}><Icon name="grid" size={15}/>查看画面结构</button>}
 </>;
 const modificationEditorContent=<>
 <ModificationEditor modifications={modifications} references={modificationReferences} onChange={value=>changeRequirements({modifications:value})} onReferencesChange={value=>changeRequirements({modificationReferences:value})} baseReferenceIds={baseReferences(state,mode)} mode={mode} disabled={!!busy} onUploadingChange={setModificationUploading}/><div className="requirements-save"><span role="status">{savedRequirements===requirementsKey&&savedSelections===JSON.stringify({inputs:generationInputMasks(currentInputs(),mode),outputs:currentOutputs()})?'已保存为默认 · 当前网页快捷生成同步当前内容':'未保存为默认 · 当前网页快捷生成使用当前内容'}</span><button className="button small" aria-label="保存保留与修改快捷设置" disabled={!!busy||modificationUploading||!!preserveError(preserveFrom)||!!modificationError(modifications,modificationReferences,baseReferences(state,mode))} onClick={()=>void saveRequirements()}><Icon name="check" size={14}/>{busy==='requirements'?'保存中…':'保存为默认快捷设置'}</button></div>
 </>;
 const referenceInputs=<>
 <GenerationReferences unifiedHistory={experienceWindow} characterSelect={<div className="character-select"><Icon name="person" size={17}/><select aria-label="当前人物卡" value={state.prefs.quick.characterId} disabled={!!busy} onChange={e=>void selectCharacter(e.target.value)}><option value="">不使用人物卡</option>{state.cards.filter(c=>!c.deletedAt).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="text-button" onClick={()=>openPickerPage('characters')}>{currentCard?'管理':'新建人物卡'}</button></div>} state={state} value={currentInputs()} disabled={!!busy} onChange={patch=>experienceWindow&&typeof patch.source==='boolean'?changeControls({mode:patch.source?'reference':'prompt'}):changeInputs(patch)} onSource={()=>openReference('source')} onReference={openReference} onCharacters={()=>openPickerPage('characters')} onCategoryReverse={()=>setDialog({kind:'category-reverse'})} onRemoveSource={()=>void perform('remove-source',async()=>{
 const draft=localDraft.current,inputs=currentInputs(),[sourceId,...rest]=inputs.extraSourceIds??[];
 changeLocalDraft({...draft,sourceId,inputs:{...inputs,extraSourceIds:rest},prompt:draft.promptSourceId?'':draft.prompt,promptSourceId:undefined},false);
 if(!await flushDraft())throw new Error('其他网页的草稿已更新，请先选择草稿');
 })}/>
 </>;
 const seriesControls=<>
 <div className="middle-batch-settings">
  <Field label="生成张数">{activeStoryboard()?<span className="storyboard-count">{activeStoryboard()!.shots.length} 张</span>:<CountSelect value={count} onChange={value=>changeControls({count:value})}/>}</Field>
  <Field label="多图方式"><select value={batch} onChange={event=>changeControls({batch:event.target.value as Batch})}><option value="variants">多个版本</option><option value="series">拍一套 · 不同镜头</option></select></Field>
  <Field label="继续创作"><select aria-label="选择作品继续创作" value="" onChange={event=>{const parent=state.creations.find(record=>record.id===event.target.value);if(parent)openContinue(parent);}}><option value="">选择已有作品…</option>{continuationWorks.map(asset=><option key={asset.id} value={asset.creationId}>{asset.name} · {dateLabel(asset.createdAt)}</option>)}</select></Field>
 </div>
 <button className="button small storyboard-launch" disabled={!!busy} onClick={openStoryboard}>{activeStoryboard()?'编辑分镜 · '+activeStoryboard()!.shots.length+' 镜':'拍一套 · 编辑分镜'}</button>
 </>;
 const specialistControls=<>
 <div className="parameter-launch">
  {libraryLinks}
  {photographicUndo&&!colorUndoConflict(photographicUndo,state.draft,state.prefs.quick.characterId,state.colorRevision)&&<button className="text-button" onClick={()=>void undoPhotographic().catch(e=>notify(e.message,true))}>撤销摄影色彩应用</button>}
  {currentInputs().parameters?.map(b=><button key={b.id} className="text-button" aria-label={'移除'+b.name} disabled={[VISUAL_EFFECTS_ID,ART_STYLE_ID].includes(b.id)&&!!busy} onClick={()=>{
   if(![VISUAL_EFFECTS_ID,ART_STYLE_ID].includes(b.id)){changeInputs({parameters:currentInputs().parameters?.filter(x=>x.id!==b.id)});return;}
   const expected=colorVersion(stateRef.current!,localDraft.current);
   void perform('remove-specialist',async()=>{await commitSpecialistBlock(b.id,undefined,expected);notify('已移除本次'+b.name);});
  }}>{b.name} ×</button>)}
 </div>
 </>;
 const configDetails=<>
 {currentInputs().parameters?.filter(block=>block.id===SCENE_ID).map(block=><details key={block.id} className="quiet-note">
  <summary>本次场景正文</summary><textarea aria-label="工作台场景正文" rows={4} readOnly value={block.text}/>
 </details>)}
 {currentInputs().parameters?.filter(block=>block.id===FACE_ID).map(block=><details className="quiet-note" key={block.id}>
  <summary>{currentCard&&currentInputs().identity?'面部形态 · 保持原人物':'本次面部形态正文'}</summary><textarea readOnly rows={4} aria-label="本次面部形态正文" value={currentCard&&currentInputs().identity?KEEP_FACE:block.text}/>
 </details>)}
 {currentInputs().parameters?.filter(block=>block.id===makeupLibraryId).map(block=><details key={block.id} className="quiet-note">
  <summary>本次妆造正文</summary><textarea aria-label="工作台妆造正文" rows={4} readOnly value={block.text}/>
 </details>)}
 <PreserveEditor compact value={preserveFrom} options={preserveOptions} onChange={value=>changeRequirements({preserveFrom:value})} onOptionsChange={value=>changeRequirements({preserveOptions:value})} disabled={!!busy} mode={mode} identityEnabled={currentInputs().identity}/>
 <div className="generation-recipe-choice">
  <label>身材模板<select aria-label="本次身材模板" value={selectedBodyId??''} disabled={!!busy} onChange={e=>{const t=bodyTemplates.find(t=>t.id===e.target.value);if(experienceWindow&&t)setDirectAdoption({target:structuredClone(t),draft:structuredClone(persistedDraft.current??state.draft)});else changeInputs({bodyTemplateId:e.target.value||undefined});}}>
   <option value="">不使用身材模板</option>
   {selectedBodyId&&!bodyTemplates.some(t=>t.id===selectedBodyId)&&<option disabled value={selectedBodyId}>模板已删除，请重新选择</option>}
   {bodyTemplates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
  </select></label>
  <button className="text-button" disabled={!!busy} aria-label="打开身材模板库" onClick={()=>setDialog({kind:'templates',initialKind:'body'})}>身材模板库</button>
 </div>
 <div className="generation-extra-choice">
  <label className="recipe-reference-toggle">
   <input type="checkbox" aria-label="使用生图附加提示词" checked={!!currentInputs().useExtraPrompt} disabled={!!busy} onChange={event=>{
    if(event.target.checked&&!state.prefs.generationExtraPrompt)setDialog({kind:'extra-prompt',enableOnSave:true});
    else changeInputs({useExtraPrompt:event.target.checked});
   }}/>
   <span>固定附加提示词</span>
  </label>
  <button className="text-button" disabled={!!busy} aria-label="编辑生图附加提示词" onClick={()=>setDialog({kind:'extra-prompt',enableOnSave:false})}>{state.prefs.generationExtraPrompt?'编辑':'填写'}</button>
 </div>
 {!experienceWindow&&<details className="reference-mode-settings"><summary>样片传入设置</summary><div className="mode-options" role="group" aria-label="生图模式"><button className={!currentInputs().source?'selected':''} onClick={()=>changeControls({mode:'prompt'})}><span className="radio-mark"/><span><strong>不传样片原图</strong><small>使用下方勾选的配方与参考</small></span></button><button className={currentInputs().source?'selected':''} onClick={()=>changeControls({mode:'reference'})}><span className="radio-mark"/><span><strong>传入样片原图</strong><small>同时参考样片的画面</small></span></button></div></details>}
 </>;
 const recipeControls=<>
 <div className="bar-row bar-recipes">
 <div className="generation-recipe-choice">
  <label>生图配方<select aria-label="本次生图配方" value={selectedRecipeId??''} disabled={!!busy} onChange={e=>{const id=e.target.value,recipe=generationRecipes.find(t=>t.id===id);if(experienceWindow&&recipe)setDirectAdoption({target:structuredClone(recipe),draft:structuredClone(persistedDraft.current??state.draft)});else if(recipe?.photography)void perform('select-recipe',()=>useSavedRecipe(id));else changeInputs({recipe:true,generationRecipeId:id||undefined});}}>
   <option value="">当前反推／手写配方</option>
   {selectedRecipeId&&!selectedRecipe&&<option disabled value={selectedRecipeId}>配方已删除，请重新选择</option>}
   {generationRecipes.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}
  </select></label>
  {experienceWindow&&selectedRecipeId&&<label><input type="checkbox" checked={currentInputs().recipe} disabled={!!busy} onChange={e=>changeInputs({recipe:e.target.checked})}/>使用所选生图配方</label>}
  <button className="text-button" disabled={!!busy} onClick={()=>setDialog({kind:'templates',initialKind:'generation'})}>配方库</button>
 </div>
 
 <label className="bar-field">反推配方<select aria-label="反推方案" value={state.prefs.quick.reverseTemplateId} onChange={e=>void selectReverseScheme(e.target.value)}>{state.templates.filter(t=>!t.deletedAt&&t.kind==='reverse').sort((a,b)=>a.sortOrder-b.sortOrder).map(t=><option value={t.id} key={t.id}>{t.name}{t.isDefault?' · 默认':''}</option>)}</select></label>
 <button type="button" className="bar-status text-button" popoverTarget="action-status">{busy?'处理中':actionIssues.length?'操作提示 · '+actionIssues.length:'就绪'}</button>
 <div id="action-status" popover="auto" className="bar-popover"><div className="dock-action-feedback" id="workbench-action-feedback" role="status">{busy?<p>正在处理当前操作…</p>:actionIssues.length?actionIssues.map(issue=><p key={issue}>{issue}</p>):<p>确认输出只制作参考；一键生成等待本次输出后自动完成 {count} 张成片。</p>}</div></div>
 </div>
 <div className="professional-reverse-entry">
  <label>反推方式<select aria-label="反推方式" value={reverseMode} disabled={!!busy} onChange={event=>{
   const next=event.target.value as ReverseMode;
   void perform('reverse-mode',async()=>{
    await rpc('prefs.save',{prefs:{reverseMode:next}});
    await refresh();
   });
  }}><option value="legacy">原版反推</option><option value="professional">专业参数反推</option></select></label>
  {reverseMode==='professional'&&<>
   <button className="button small" disabled={!!busy||!source||!!source.deletedAt} onClick={()=>setReverseSource(source?.id)}>反推主样片…</button>
   {!source&&<small>添加主样片后可开始。</small>}
   <small className="muted">确认输出与一键生成沿用原版反推。</small>
  </>}
  {latestProfessional&&<button className="text-button" onClick={()=>openJob(latestProfessional.id)}>查看本图专业反推任务</button>}
 </div>
 </>;
 const outputControls=<>
 {experienceWindow&&<label><input type="checkbox" checked={reviewStages} onChange={event=>setReviewStages(event.target.checked)}/>提交加工前核对阶段与依赖</label>}
 {experienceWindow&&stageOperation&&<button className="button" onClick={()=>void checkStageOperation()}>核对原加工操作 {stageOperation}</button>}
 <PreparationControls apiReverse={reverseChannel==='evolink'} value={currentOutputs()} disabled={!!busy} onChange={outputs=>changeLocalDraft({...localDraft.current,outputs})}/>
 </>;
 const modelControls=<>
 {agentStandalone&&<button className="text-button" type="button" disabled={!!busy} onClick={()=>setDialog({kind:'prompt-budget'})}>
  核对提示词与参考预算
 </button>}
 <button className="bar-select model-trigger" type="button" popoverTarget="image-options"><span>生图模型</span> {imageModelLabel} ▾</button>
 <div className="bar-popover" id="image-options" popover="auto"><strong>生图模型与通道</strong><div className="preparation-dock-heading"><ProviderSwitch value={provider} evolink={state.prefs.evolink} onEvolinkChange={value=>void perform('evolink',()=>rpc('prefs.save',{prefs:{evolink:value}}))} disabled={!!busy} onChange={value=>{changeControls({provider:value});void perform('provider',()=>rpc('prefs.save',{prefs:{quick:{provider:value}}}));}}/></div>
 <button type="button" className="button small" onClick={event=>{event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();setDialog({kind:'api-config'});}}>API 快速配置</button>
 </div>
 <button className="bar-select format-trigger" type="button" popoverTarget="format-options" aria-label="画幅、张数与多图方式">{ratio==='auto'?'自动画幅':ratio} · {count} 张 ▾</button>
 <div className="bar-popover" id="format-options" popover="auto"><strong>画幅与张数</strong><div className="generation-settings"><Field label="画幅"><RatioSelect value={ratio} onChange={value=>changeControls({ratio:value})}/></Field><Field label="张数">{activeStoryboard()?<button className="button small" onClick={openStoryboard}>{activeStoryboard()!.shots.length} 镜 · 编辑分镜</button>:<CountSelect value={count} onChange={value=>changeControls({count:value})}/>}</Field><Field label="多图方式"><select value={batch} onChange={e=>changeControls({batch:e.target.value as Batch})}><option value="variants">多个版本</option><option value="series">拍一套</option></select></Field></div></div>
 <label className="reverse-model-field">反推模型<select aria-label="反推模型" disabled={!!busy} value={state.prefs.quick.reverseProvider??'auto'} onChange={e=>{const value=e.target.value;void perform('reverse-provider',()=>rpc('prefs.save',{prefs:{quick:{reverseProvider:value==='auto'?null:value}}}));}}>
  <option value="auto">跟随生图通道</option><option value="evolink">Gemini 4 Neon（EvoLink API）</option><option value="codex">Codex 默认模型</option><option value="chatgpt">ChatGPT 网页当前模型</option>
 </select></label>
 {state.lookGeneration?.active&&<small role="status">{generateReason||'当前草稿已采用人像风格 · 生成前确认实际正文、画幅和参考图'}</small>}
 </>;
 const worksContent=<>
  {mobilePanel&&<button className="text-button rail-mobile-close" onClick={()=>setMobilePanel(undefined)}>关闭侧栏</button>}
  {state.prefs.panels.queue&&<TaskSummary jobs={state.jobs} expanded={showQueue} onToggle={()=>showQueue?closeRailQueue():openRailQueue('all')} onAttention={()=>openRailQueue('attention')}/>}
  {showQueue?<section className="queue-panel rail-queue"><div className="panel-heading"><h2>任务队列{activeCount>0&&<span className="count-pill pink">{activeCount}</span>}</h2><button className="text-button" onClick={closeRailQueue}>收起队列</button></div>
   <div className="queue-scroll"><Queue key={queueFilter} initialFilter={queueFilter} state={state} notify={notify} onAsset={openAsset} onPrompt={loadPrompt} onJob={openJob}/></div>
   <button className="panel-footer" onClick={()=>setDialog({kind:'queue'})}><Icon name="queue" size={17}/>任务中心<Icon name="arrow" size={16}/></button></section>
   :(state.prefs.panels.gallery||mobilePanel==='gallery')&&<RecentWorks key={galleryFavorites?'favorites':'recent'} assets={gallery} favorites={galleryFavorites} onFavorites={()=>setGalleryFavorites(v=>!v)} onOpen={openAsset} onAssets={()=>experienceWindow?setPageEntry({page:'assets',intent:'browse',origin:document.activeElement as HTMLElement}):setDialog({kind:'assets'})}/>}
 </>;
 return <div className={`studio ${experienceWindow?'experience-host':''} ${embedded?'is-embedded':''}`}> {loadError&&<div className="connection-banner"><Icon name="info" size={16}/><span>{loadError}</span><button className="text-button" onClick={()=>void refresh()}>重试</button></div>}

 {experienceWindow?<ExperienceShell
  theme={{value:experienceTheme,set:value=>{setExperienceTheme(value);saveDisplayPreference('theme',value);}}}
  shortcuts={{generation:generationShortcut,setGeneration:value=>{setGenerationShortcut(value);saveDisplayPreference('generationShortcut',value);}}}
  layoutPreferences={experienceLayoutPreferences}
  surface={{title:'创作工作台',draftLabel:draftSaveStatus,mode:batch==='series'?'series':'single',
   modeChange:next=>changeControls({batch:next==='series'?'series':'variants'}),
   seriesTrack:seriesControls}}
  pageEntry={pageEntry} onPageChange={page=>setPageEntry(entry=>entry?.page===page?entry:undefined)}
  regions={{
   director:()=>({content:directorContent}),
   references:()=>({content:<div className="experience-references" {...sampleDrop}>{sourceControls}{referenceInputs}</div>}),
   config:()=>({content:<>{specialistControls}{configDetails}</>}),
   editor:context=>({content:<ExperienceEditor draft={state.draft} onReviewOwner={openParameters} expanded={context.expanded} recipe={recipeEditorContent} modification={modificationEditorContent} preview={command(()=>setDialog({kind:'prompt-budget'}),pending||generateReason)}/>}),
   works:context=>({content:<ExperienceWorks formalSelection expanded={context.expanded} assets={state.assets} gallery={gallery} creations={state.creations} jobs={state.jobs} draft={state.draft} onReviewOwner={openParameters} favorites={galleryFavorites}
    onFavorites={()=>setGalleryFavorites(v=>!v)} onOpenAsset={openAsset} onOpenJob={openJob}
    onOpenAssets={()=>setPageEntry({page:'assets',intent:'browse',origin:document.activeElement as HTMLElement})}
    onOpenQueue={()=>setDialog({kind:'queue'})} onAttention={()=>setQueueFilter('attention')}
    queue={<Queue key={queueFilter} initialFilter={queueFilter} state={state} notify={notify} onAsset={openAsset} onPrompt={loadPrompt} onJob={openJob}/>}/>}),
  }}
  pages={{
   libraries:context=><ExperienceLibraries onOpen={openParameters}
     onTrial={(target,origin)=>{setProfessionalTrial({target,contextKey:agentContextKey,origin});context.returnToWorkbench();}} onPortraitLook={()=>setDialog({kind:'portrait-look'})}
     onTemplates={()=>setDialog({kind:'templates'})} onReturn={context.returnToWorkbench} unavailableReason={pending}/>,
   characters:context=><><button type="button" className="button" onClick={context.returnToWorkbench}>返回工作台</button>
    <Characters state={state} notify={notify} onClose={context.returnToWorkbench}
     onPickForWorkbench={id=>selectCharacter(id,context.returnToWorkbench)}/></>,
   assets:context=><><button type="button" className="button" onClick={context.returnToWorkbench}>返回工作台</button>
    <Assets surface={context} state={state} notify={notify} onColor={openColor} onContinue={openContinue} onStartSeries={openAssetSeries} onReviewOwner={openParameters}
     selectionMode={context.entryIntent==='pickForWorkbench'} view={experienceAsset} onView={setExperienceAsset}
     onUseSource={id=>void selectSource(id,context.returnToWorkbench)} onUseReference={selectReference}/></>,
  }}
  tools={{search:command(()=>setDialog({kind:'search'})),notices:command(()=>setDialog({kind:'notices'})),settings:command(()=>setDialog({kind:'settings'})),minimize:minimizeButton}}
  dock={{scopeText:activeStoryboard()?activeStoryboard()!.shots.length+' 镜':count+' 张',
   generateLabel:activeStoryboard()?'拍一套 · '+activeStoryboard()!.shots.length+' 镜':'生成',
   controls:<details><summary>配方、参考与生成设置</summary>{recipeControls}{outputControls}
    <div id="manual-generation-actions" tabIndex={-1}>{modelControls}</div>
    {batch!=='series'&&seriesControls}</details>,
   execution:{prepare:command(()=>void submit('prepare'),pending||reverseReason),
    pipeline:command(()=>void submit('pipeline'),pending||quickReason),
    generate:command(()=>void submit('generate'),pending||generateReason)},
   tasks:command(()=>setDialog({kind:'queue'})),
   reverse:command(()=>setDialog({kind:'category-reverse'}),pending),
   preview:command(()=>setDialog({kind:'prompt-budget'}),pending),
  }}
 />:<>
<header className="studio-header"><button className="brand" onClick={()=>{setDialog(undefined);setMobilePanel(undefined);}} title="回到创作桌"><span className="brand-mark"><Icon name="spark" size={24}/></span><span><strong>映作<span className="brand-dot">.</span></strong><small>人物卡创作工作台</small></span></button><nav className="main-nav" aria-label="工作台导航"><button onClick={()=>setDialog({kind:'characters'})}><Icon name="person"/><span>人物卡</span></button><button onClick={()=>setDialog({kind:'templates'})}><Icon name="template"/><span>方案库</span></button><button onClick={()=>setDialog({kind:'assets'})}><Icon name="grid"/><span>资产</span></button><button onClick={()=>setDialog({kind:'settings'})}><Icon name="settings"/><span>设置</span></button></nav><div className="header-actions">{embedded&&<button className="icon-button" title="在独立窗口打开工作台" aria-label="在独立窗口打开工作台" onClick={()=>void perform('full',()=>rpc('open.full'))}><Icon name="external"/></button>}{minimizeButton}</div></header>
 <div className="mobile-toolbar"><button className="button small" onClick={()=>void togglePanel('gallery').catch(e=>notify(e.message,true))}><Icon name="image" size={16}/>相册 <span>{gallery.length}</span></button><span>CREATION DESK</span><button className="button small" onClick={()=>void togglePanel('queue').catch(e=>notify(e.message,true))}><Icon name="queue" size={16}/>队列 {activeCount>0&&<b>{activeCount}</b>}</button></div>
 <main className={`workspace studio-rail-layout ${!state.prefs.panels.gallery?'no-gallery':''} ${!state.prefs.panels.queue?'no-queue':''}`}>
 {mobilePanel&&<button className="drawer-backdrop" aria-label="关闭侧面板" onClick={()=>setMobilePanel(undefined)}/>}
 <section className={`panel creator-panel ${dragging?'is-dragging':''}`} {...sampleDrop}>
 {dragging&&<div className="drop-overlay"><Icon name="upload" size={36}/><strong>松手，把灵感放进来</strong><span>图片会成为本次样片参考</span></div>}
 <div className="creator-columns"><section className="creator-scroll" aria-label="创作编辑"><div className="editor-heading"><h2 className="creator-column-heading">创作编辑</h2><button className={`connection-strip ${state.connection.connected&&state.connection.loggedIn?'connected':''}`} onClick={()=>setDialog({kind:'settings'})}><span className="connection-emblem"><Icon name="spark" size={20}/></span><span><strong>{state.connection.connected?state.connection.loggedIn?'Codex 已连接':'连接器已连接':'连接本机 Codex'}</strong><small>{state.connection.connected?state.connection.loggedIn?'准备好了，开始你的下一张作品':'登录状态与能力记录请在设置中查看':state.connection.error||'打开设置，查看连接状态'}</small></span><span className="connection-led"/><Icon name="chevron" size={14}/></button>
 </div>{directorContent}{sourceControls}{recipeEditorContent}{modificationEditorContent}
 </section><section className="generate-dock creation-dock" aria-label="生成参考"><div className="editor-heading"><h2 className="creator-column-heading">生成参考</h2><div className="panel-toggles"><button className={`icon-button ${state.prefs.panels.gallery?'active':''}`} title="显示 / 收起相册" onClick={()=>void togglePanel('gallery').catch(e=>notify(e.message,true))}><Icon name="image" size={15}/></button><button className={`icon-button ${state.prefs.panels.queue?'active':''}`} title="显示 / 收起任务队列" onClick={()=>void togglePanel('queue').catch(e=>notify(e.message,true))}><Icon name="queue" size={15}/></button></div></div>
 {referenceInputs}{seriesControls}{specialistControls}{configDetails}
 </section></div><footer className="workbench-bar" aria-label="创作操作栏">
 {recipeControls}<div className="bar-row bar-prepare">{outputControls}<button className="creation-action reverse-action" aria-label="确认输出" aria-describedby="workbench-action-feedback" title={reverseReason||'只制作勾选的配方与参考图'} disabled={!!busy||!!reverseReason} onClick={()=>void submit('prepare')}><span><Icon name="check" size={17}/>确认输出</span></button></div>
  <div className="bar-row bar-generate" id="manual-generation-actions" tabIndex={-1} role="group" aria-label="创作功能">
 {modelControls}
 <div className="bar-buttons"> <button className="generate-button creation-action" aria-label={activeStoryboard()?'拍一套 · '+activeStoryboard()!.shots.length+' 镜':'生成'} aria-describedby="workbench-action-feedback" title={generateReason||'使用当前勾选的已就绪参考生成'} disabled={!!busy||!!generateReason} onClick={()=>void submit('generate')}><span><Icon name="spark" size={17}/>{activeStoryboard()?"拍一套 · "+activeStoryboard()!.shots.length+" 镜":"生成"}</span></button> <button className="creation-action quick-action" aria-label="一键生成" aria-describedby="workbench-action-feedback" title={quickReason||'先完成所选输出，再自动生成成片'} disabled={!!busy||!!quickReason} onClick={()=>void submit('pipeline')}><span><Icon name="arrow" size={17}/>一键生成</span></button></div>
 </div></footer>
 </section>
 {(state.prefs.panels.gallery||state.prefs.panels.queue||mobilePanel)&&<aside className={`panel studio-rail ${mobilePanel?'mobile-open':''}`} aria-label="作品与任务">
 {worksContent}
 </aside>}
 </main><div className="workspace-footnote"><span>映作 · 为同一个主角，留住不同的瞬间。</span><span>本机资料 · v{extensionVersion()}</span></div>
 </>}
 {colorSession&&<StudioDialog initialScheme={colorSession.scheme} extractOnLoad={colorSession.extract} sourceId={colorSession.sourceId} initialPage={colorSession.page} creation={{version:colorVersion(state,localDraft.current),caption:'当前创作 · '+(currentInputs().identity?state.cards.find(c=>c.id===state.prefs.quick.characterId)?.name||'无人物卡':'无人物卡')+' · 已选参考 '+baseReferences(state,mode).length+' 张 · '+(state.templates.find(t=>t.id===currentInputs().generationRecipeId)?.name||'当前画面配方'),commit:commitColor}} initialPalette={currentInputs().parameters?.find(b=>b.id==='design_palette')?.designPalette} initialRecipe={currentInputs().parameters?.find(b=>b.id==='color_grading')?.gradingRecipe} onClose={()=>setColorSession(undefined)}/>}
 {directAdoption&&<RecipeAdoptionReview target={directAdoption.target} current={directAdoption.target.kind==='body'?bodyTemplates.find(t=>t.id===selectedBodyId):selectedRecipe} onCancel={()=>setDirectAdoption(undefined)} onConfirm={()=>useExactRecipe(directAdoption.target,directAdoption.draft)}/>}
 {artReview&&<Modal title="确认本次艺术转译" onClose={()=>setArtReview(undefined)}>
  <p>本次采用的作用范围</p><ul>{artReview.targets.map(target=><li key={target}>{target}</li>)}</ul>
  <p>画材和技法可改变已选范围的外观。仍保留人物身份、五官结构、妆服形制和姿态。</p>
  <div className="actions"><button className="button" onClick={()=>setArtReview(undefined)}>返回</button>
   <button className="button primary" onClick={()=>{const review=artReview;setArtReview(undefined);void submit(review.kind,review.shotIds,review.approval);}}>确认转译并继续</button></div>
 </Modal>}
 {stageReview&&<Modal title="核对加工阶段" onClose={()=>setStageReview(undefined)}>
  <ol>{stageReview.info.registeredFlow?.flow.steps.map(step=><li key={step.stepId}>{step.stepId} · {step.outputs[0].type} · {step.dependsOn.length?'等待 '+step.dependsOn.join('、'):'使用原样片'}</li>)}</ol>
  {stageReview.info.rows.flatMap(row=>(row.variables??[]).map(v=>
    <p key={row.stage+'/'+v.key}>{v.key} · {('type' in v&&v.type)||'文字'} · {v.value===null?'未填写':String(v.value)}</p>))}
  <p>费用未核实。确认后按原工作台通道排队。</p>
  <button className="button" onClick={()=>setStageReview(undefined)}>取消</button>
  <button className="primary" disabled={!!busy||stageReview.context!==agentContextKey||!!stageOperation} onClick={()=>void confirmStages()}>确认本轮阶段</button>
 </Modal>}
 {lookReview&&<Modal title="确认人像风格生成" wide onClose={()=>{if(busyRef.current!=='look-generate')setLookReview(undefined);}}>
  <LookFreezeDetails frozen={lookReview.view.frozen} expanded/>
  <div className="actions sticky-actions">
   <button className="button" type="button" disabled={!!busy} onClick={()=>setLookReview(undefined)}>返回工作台</button>
   <button className="primary" type="button" disabled={!!busy} onClick={()=>void confirmLookGeneration()}>{busy==='look-generate'?'正在加入队列…':'确认生成'}</button>
  </div>
 </Modal>}
 {reverseSource&&<Modal title="专业参数反推" onClose={()=>{if(busyRef.current!=='professional-reverse')setReverseSource(undefined);}}>
  {reverseSample&&reverseSource===source?.id?<figure className="professional-reverse-source">
   <AssetImage id={reverseSample.id} full alt="本次反推的主样片"/>
   <figcaption><strong>{reverseSample.name}</strong><p>反推通道 {reverseChannel==='evolink'?'Gemini 4 Neon（EvoLink API）':providerName(reverseChannel)}</p>
    <p>本次只分析这张主样片。返回后可在任务详情查看证据并选择采用参数。</p></figcaption>
  </figure>:<p role="status">主样片已变化，请关闭后重新选择。</p>}
  <div className="actions">
   <button className="button" disabled={!!busy} onClick={()=>setReverseSource(undefined)}>取消</button>
   <button className="primary" disabled={!!busy||!reverseSample||reverseSource!==source?.id}
    onClick={()=>void submitProfessionalReverse(reverseSource)}>{busy==='professional-reverse'?'正在提交…':'开始反推'}</button>
  </div>
 </Modal>}
 {professionalTrial&&<Modal title="专业库试拍" onClose={returnToProfessionalLibrary}>
  <ProfessionalTrialPreview visit={professionalTrial} contextKey={agentContextKey} onReturn={returnToProfessionalLibrary}/>
 </Modal>}
 {dialog&&<Modal key={dialog.kind==='portrait-look'?'portrait-look':'workbench'} title={dialog.kind==='target-draft'?'创作草稿':dialog.kind==='load-prompt'?'核对反推正文':dialog.kind==='search'?'搜索本机资料':dialog.kind==='notices'?'任务通知':dialog.kind==='api-config'?'API 快速配置':dialog.kind==='category-reverse'?'分类反推':dialog.kind==='prompt-budget'?'提示词与参考预算':dialog.kind==='storyboard'||dialog.kind==='series-source'||dialog.kind==='continue'&&dialog.startSeries?'拍一套 · 静态摄影分镜':dialog.kind==='portrait-look'?'人像风格预览':dialog.kind==='parameters'?(dialog.id===ART_STYLE_ID?'艺术表现':'提示词参数配置器'):dialog.kind==='structure'?'画面结构分析':dialog.kind==='extra-prompt'?'固定附加提示词':dialog.kind==='reference'?`添加${referenceLabels[dialog.slot]}`:dialog.kind==='characters'?'人物卡':dialog.kind==='templates'?'方案库':dialog.kind==='assets'?(dialog.view?'作品与创作记录':'资产库'):dialog.kind==='settings'?'工作台设置':dialog.kind==='queue'?'任务中心':dialog.kind==='job'?'任务详情':dialog.kind==='continue'?dialog.modify?'修改这张':'继续创作':'作品与创作记录'} wide={dialog.kind!=='queue'&&dialog.kind!=='extra-prompt'} onClose={()=>{if(dialog.kind==='series-source'||dialog.kind==='continue'&&dialog.startSeries)setDialog(dialog.back);else if((dialog.kind==='structure'||dialog.kind==='parameters')&&dialog.fromJob)openJob(dialog.fromJob.id,dialog.fromJob.fromQueue);else if(dialog.kind==='assets'&&dialog.view)setDialog({...dialog,view:undefined});else if(dialog.kind!=='extra-prompt'||busyRef.current!=='save-extra-prompt')setDialog(undefined);}}>
  {dialog.kind==='search'?<ExperienceSearch assets={state.assets} templates={state.templates} onAsset={openAsset}
    onTemplate={inspection=>setDialog({kind:'templates',initialKind:inspection.kind,inspection})}/>:dialog.kind==='notices'?<ExperienceNotices jobs={state.jobs} onJob={openJob}/>:dialog.kind==='api-config'?<EvolinkSettings prefs={state.prefs} notify={notify}/>:dialog.kind==='series-source'?<SeriesFromAsset key={dialog.assetId} assetId={dialog.assetId} state={state}
   provider={provider} ratio={ratio} notify={notify} onJob={openJob} onClose={()=>setDialog(dialog.back)}/>:dialog.kind==='target-draft'?<TargetDraftEditor state={state} advice={dialog.advice}/>:dialog.kind==='category-reverse'?<CategoryReversePanel state={state} onDraftChanged={()=>void refresh(true)} onAssetsChanged={()=>void refresh()}/>:dialog.kind==='load-prompt'?<PromptLoadReview source={{jobId:dialog.job.id,sourceId:dialog.job.snapshot.sourceId,sourceName:state.assets.find(a=>a.id===dialog.job.snapshot.sourceId)?.name,updatedAt:dialog.job.updatedAt,text:dialog.job.reversePrompt??''}} current={{sourceId:dialog.expected.sourceId,text:dialog.expected.prompt??'',manuallyEdited:dialog.expected.promptEdited}} onCancel={()=>setDialog(undefined)} onConfirm={mode=>confirmPromptLoad(dialog.job,dialog.expected,mode)}/>:dialog.kind==='prompt-budget'?<PromptBudgetPanel revision={agentContextKey} read={readPromptBudget}/>:dialog.kind==='storyboard'?<>
   <StoryboardEditor authoritativePlan={experienceWindow} value={localDraft.current.storyboard} onChange={updateStoryboard} onPreview={previewStoryboard}
    onShoot={id=>void submit('generate',[id])} onShootSelected={ids=>void submit('generate',ids)} onJob={id=>openJob(id)} jobs={state.jobs} assets={state.assets} identityName={currentInputs().identity?currentCard?.name:undefined}
    hasAdoptedEffect={currentInputs().parameters?.some(block=>block.id===VISUAL_EFFECTS_ID)}
    activeRefs={(['source','decompose','white','sketch','modification'] as const).filter(r=>r==='modification'?modificationReferences.length:currentInputs()[r])}
    contextKey={draftSignature([currentInputs(),state.draft.sourceId,prompt,ratio,provider,state.prefs.quick.characterId,requirementsKey,state.lookGeneration?.active])??''} disabled={!!busy}/>
   {activeStoryboard()&&<div className="actions sticky-actions">
    <button className="primary" disabled={!!busy||!!generateReason} title={generateReason} onClick={()=>void submit('generate')}>拍一套 · {activeStoryboard()!.shots.length} 镜</button>
    <button className="button" onClick={()=>setDialog(undefined)}>返回工作台</button>
    <button className="text-button" disabled={!!busy} onClick={()=>{changeControls({batch:'variants'});setDialog(undefined);}}>暂时停用分镜</button>
   </div>}
  </>:dialog.kind==='portrait-look'?<PortraitLookReadOnly onOpenOwner={openParameters} service={portraitLookWorkspace} writes={portraitLookWrites} adopted={state.lookGeneration?.active} generationBlocker={generateReason}
  onDraftChanged={()=>void refresh(true)}
  unsynced={draftSaveStatus!=='草稿已保存'||controlsDirty.current||requirementsDirty.current}
  assetNames={new Map(state.assets.map(asset=>[asset.id,asset.name]))}/>:dialog.kind==='parameters'&&dialog.id===ART_STYLE_ID?
  <ArtStyleEditor adoption={currentInputs().parameters?.find(block=>block.id===ART_STYLE_ID)?.artStyle} context={artContext(state)}
   onApply={async block=>{await commitSpecialistBlock(ART_STYLE_ID,block,dialog.expected);notify('艺术表现已应用到本次生图');setDialog(undefined);}}
   onRemove={currentInputs().parameters?.some(block=>block.id===ART_STYLE_ID)?async()=>{
    await commitSpecialistBlock(ART_STYLE_ID,undefined,dialog.expected);notify('已移除本次艺术表现');setDialog(undefined);
   }:undefined}/>:dialog.kind==='parameters'?<VerticalConfigurator initialId={dialog.id} templates={state.templates} activeBlocks={currentInputs().parameters} faceIdentityProtected={!!currentCard&&currentInputs().identity} wardrobeSourceReady={!!(currentInputs().decompose&&currentInputs().decomposeId||currentInputs().source&&source||currentInputs().recipe&&sceneBody.trim())}
   renderCategoryReverse={categories=><CategoryReversePanel state={state} presetCategories={categories} onDraftChanged={()=>void refresh(true)} onAssetsChanged={()=>void refresh()}/>}
   sceneContext={{inputs:currentInputs(),sourceId:state.draft.sourceId,hasRecipe:!!sceneBody.trim(),preserve:preserveFrom}}
   onRemoveScene={async()=>{try{
    await commitSpecialistBlock(SCENE_ID,undefined,dialog.expected);notify('已移除本次场景布景与道具');setDialog(undefined);
   }catch(error){notify((error as Error).message,true);}}}
   poseReference={{context:{inputs:currentInputs(),sourceId:state.draft.sourceId,hasRecipe:!!sceneBody.trim(),preserve:preserveFrom},
   names:{source:state.assets.find(asset=>asset.id===state.draft.sourceId)?.name,
    white:state.assets.find(asset=>asset.id===currentInputs().whiteId)?.name,
    sketch:state.assets.find(asset=>asset.id===currentInputs().sketchId)?.name},
   onPick:openReference,
   onRemove:async()=>{try{
    changeInputs({parameters:currentInputs().parameters?.filter(block=>block.id!==POSE_LIBRARY_ID)});
    if(!await flushDraft())throw Error('草稿与其他窗口有冲突，请回到工作台选择草稿');
    notify('已移除本次姿态与表演');
   }catch(error){notify((error as Error).message,true);}}}} notify={notify} onApply={async(block,append,sceneSelection)=>{
   if(block.id===WARDROBE_ID||block.id===SCENE_ID||block.id===VISUAL_EFFECTS_ID){
    await commitSpecialistBlock(block.id,block,dialog.expected,sceneSelection);notify(block.name+'已应用到本次生图');setDialog(undefined);return;
   }
   if(block.id==='photographic_color'){
    await commitColor(block,append,dialog.expected);notify(append?'摄影色彩已追加到正文':'已应用摄影色彩');setDialog(undefined);return;
   }
   const inputs=currentInputs(),parameters=(inputs.parameters??[]).filter(x=>x.id!==block.id);
   if(append){const text=[promptRef.current,block.text].filter(Boolean).join('\n\n');if(text.length>48000)throw Error('追加后超过主提示词长度限制');changeLocalDraft({...localDraft.current,prompt:text,promptSourceId:undefined,inputs:{...inputs,parameters,recipe:true,...(inputs.generationRecipeId?{includePanelPrompt:true}:{})}});}
   else {
    const subject=block.id==='female_body'&&inputs.identity&&!inputs.additionalCardIds?.length
     ?state.cards.find(card=>card.id===state.prefs.quick.characterId):undefined;
    const applied=subject?{...block,bodySubject:{cardId:subject.id,revision:String(subject.updatedAt)}}:block;
    changeInputs({parameters:[...parameters,applied],...(block.id==='female_body'?{bodyTemplateId:undefined}:{})});
   }
   if(block.id===POSE_LIBRARY_ID&&!await flushDraft())throw Error('草稿与其他窗口有冲突，请回到工作台选择草稿');
   notify(append?'已追加到主提示词':'已应用到本次生图');setDialog(undefined);
  }}/>:dialog.kind==='structure'?<>{structureJob?<><label className="reverse-model-field">分析记录<select aria-label="分析记录" value={structureJob.id} onChange={e=>setDialog({...dialog,id:e.target.value})}>{structureJobs.map(job=><option key={job.id} value={job.id}>{state.assets.find(asset=>asset.id===job.snapshot.sourceId)?.name??'样片'} · {dateLabel(job.updatedAt)}</option>)}</select></label><StructurePanel prefs={state.prefs} notify={notify} analysis={structureJob.analysis}/></>:<><p role="status">还没有画面结构分析记录。上传样片，在「反推方案」里选择「画面结构反推」，勾选「反推」后点「确认输出」。完成后可在这里逐项查看。</p>{state.templates.some(template=>template.id==='reverse-visual-structure'&&!template.deletedAt)&&<button className="button" disabled={!!busy} onClick={()=>{void selectReverseScheme('reverse-visual-structure');setDialog(undefined);changeLocalDraft({...localDraft.current,outputs:[...new Set<PreparationKind>(['reverse',...currentOutputs()])]});}}>选用画面结构反推</button>}</>}</>:dialog.kind==='extra-prompt'?<GenerationExtraPromptEditor initialText={state.prefs.generationExtraPrompt??''} enableOnSave={dialog.enableOnSave} saving={busy==='save-extra-prompt'} onSave={text=>void saveGenerationExtraPrompt(text,dialog.enableOnSave)} onCancel={()=>setDialog(undefined)}/>:dialog.kind==='reference'?<ReferencePicker unifiedHistory={experienceWindow} key={dialog.slot} state={state} slot={dialog.slot} onToggleSource={id=>{
   const {origin}=dialog,previous=origin.draft.sourceId?[origin.draft.sourceId,...origin.inputs.extraSourceIds??[]]:[];
   void selectManualReference(previous.includes(id)?previous.filter(key=>key!==id):[...previous,id],'source',origin,()=>true,previous,false,true);
  }} onSelect={(ids,isCurrent,original,fromHistory)=>selectManualReference(ids,dialog.slot,dialog.origin,isCurrent,original,fromHistory)}/>:dialog.kind==='characters'?<Characters state={state} notify={notify} onClose={()=>setDialog(undefined)}/>:dialog.kind==='templates'?<Templates initialInspection={dialog.inspection} onScheme={id=>setColorSession({page:'配色设计',scheme:id})} state={state} notify={notify} initialKind={dialog.initialKind} initialTemplate={dialog.template} onUseRecipe={useSavedRecipe} onUseBody={useBodyTemplate} onUseExact={experienceWindow?useExactRecipe:undefined} persistedDraft={persistedDraft.current}/>:dialog.kind==='assets'?<Assets onColor={openColor} state={state} notify={notify} onContinue={openContinue} onStartSeries={openAssetSeries} onReviewOwner={openParameters} onUseSource={id=>void selectSource(id)} onUseReference={selectReference} selectionMode={dialog.select} view={dialog.view} onView={view=>setDialog({...dialog,view})}/>:dialog.kind==='settings'?<Settings state={state} notify={notify} onRefresh={refresh}/>:dialog.kind==='queue'?<Queue state={state} notify={notify} onAsset={openAsset} onPrompt={loadPrompt} onJob={id=>openJob(id,true)} all/>:dialog.kind==='job'?<><button className="text-button detail-back" onClick={()=>setDialog(dialog.fromQueue?{kind:'queue'}:undefined)}><Icon name="back"/>{dialog.fromQueue?'返回任务中心':'返回工作台'}</button><JobDetail onOpenProfessionalOwner={id=>openParameters(id,{id:dialog.id,fromQueue:dialog.fromQueue})} prepareProfessionalDraft={prepareProfessionalDraft} onProfessionalApplied={()=>refresh(true)} onUseProfessionalPrompt={useProfessionalPrompt} onStructure={()=>setDialog({kind:'structure',id:dialog.id,fromJob:{id:dialog.id,fromQueue:dialog.fromQueue}})} key={dialog.id} state={state} jobId={dialog.id} notify={notify} onAsset={id=>setDialog({kind:'asset',id,fromJob:{id:dialog.id,fromQueue:dialog.fromQueue}})}/></>:dialog.kind==='asset'?<>{dialog.fromJob&&<button className="text-button detail-back" aria-label="返回任务详情" onClick={()=>openJob(dialog.fromJob!.id,dialog.fromJob!.fromQueue)}><Icon name="back"/>返回任务详情</button>}<AssetDetail onColor={openColor} key={dialog.id} state={state} assetId={dialog.id} notify={notify} onContinue={openContinue} onStartSeries={openAssetSeries} onReviewOwner={openParameters} onUseSource={id=>void selectSource(id)} onUseReference={selectReference} onSelect={id=>setDialog({kind:'asset',id,fromJob:dialog.fromJob})}/></>:<Continue key={`${dialog.creation.id}-${dialog.modify}-${dialog.startSeries}`} state={state} creation={dialog.creation}
  modify={dialog.modify} startSeries={dialog.startSeries} notify={notify}
  onClose={()=>dialog.startSeries?setDialog(dialog.back):openAsset(dialog.creation.assetId)}/>}
  <div className="dialog-feedback">{toastRegion}</div>
 </Modal>}{!dialog&&toastRegion}
 </div>;
}
