import {WorkbenchGroup} from './workbench-group';
import {readProfessionalMix} from './professional-mix';
import {ArchivedReferencesError,isArchivedReferenceList} from '../shared/archived-references';
import {professionalMixReviewOperation} from '../shared/professional-mix';
import {workspaceParameterLibraries} from '../shared/parameter-catalog';
import {preparationChoices} from './preparation-routing';
import {changeFunctionSettings,readSettingsReceipt} from './function-settings';
import {EVOLINK_MODELS,evolinkOptions,probeEvolink} from '../shared/evolink';
import {confirmCharacterVersion,saveCharacterWithSources} from './character-source-write';
import {checkTemplateSave,writeTemplateSave} from './template-save';
import {templateSaveDigest,validTemplateSaveKey} from '../shared/template-save';
import {templateContentHash} from './p06-recipe-source';
import {draftSignature} from '../shared/draft-comparison';
import {seriesFinalRequest} from './series-final';
import {seriesFinalOperation} from '../shared/series-final';
import {imageFunctions,isImageFunction,strictImageOptions,readFunctionDefaults,readPreparationRoutes} from '../shared/function-bindings';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {modificationReferenceLibrary} from '../shared/preparation';
import {capturedReferenceLibraries,capturedReferenceLibrary} from '../shared/reference-capture';
import {referenceCollectionIndex,registeredReferenceCollections,projectAssetCollections} from '../shared/asset-collections';
import {guardOrdinaryReferenceAssets,readAssetImage,updateAssetMetadata} from './asset-access';
import {saveSourceAsset} from './asset-intake';
import {prepareAssetPurge} from './asset-retention';
import {ProfessionalReverseAdoption} from './professional-reverse-adoption';
import {readDirectorCatalog} from './director-profiles';
import {jobProgress,type JobStageUpdate} from '../shared/progress';
import {directorDefinitionKey} from '../shared/director-profiles';
import {createCodexConsult} from './codex-consult';
import {nameAssetFromImage} from './vision-naming';
import {directorReasoningModels,isGeminiCliModel} from '../shared/director-models';
import {DraftExecution} from './draft-execution';
import {executionAdapter} from './p06-execution-adapter';
import {readExecutionEvidence} from './p06-history';
import {DraftTargets} from './draft-targets';
import {DraftAdvisory} from './p06-advisory';
import {LocalAssetWorkbench} from './local-asset-workbench';
import {SeriesExport} from './series-export';
import {SeriesDependencies,SeriesDependencyError} from './series-dependencies';
import {seriesDependencyOperation} from '../shared/series-dependencies';
import {seriesExportOperation} from '../shared/series-export';
import {CreationRestore,CreationRestoreError} from './creation-restore';
import {professionalDirectoryChanged,professionalNavigationOperation} from '../shared/professional-navigation';
import {professionalFavoriteRequest,professionalNavigationRequest,professionalPresetGroupRequest} from './professional-navigation';
import {compileQuickCombination,mergeQuickCombination} from './professional-combo';
import {quickCombinationOperation} from '../shared/professional-combo';
import {quickRecipeKinds,readQuickRecipeChanges} from '../shared/quick-recipes';
import {directorWorkspaceRequest} from './director-workspace';
import {directorWorkspaceOperation} from '../shared/director-workspace';
import {directorChatOperation} from '../shared/director-chat';
import {directorConfigOperation} from '../shared/director-config';
import {directorConfigRequest,readDirectorConfigView} from './director-config';
import {createDirectorImportSync} from './director-import-sync';
import {compactDirectorPrompt} from './director-compaction';
import {createDirectorBusiness} from './director-business';
import {directorExecutionActions} from './director-business-execution';
import {createDirectorChat} from './director-chat';
import {createDirectorImages} from './director-images';
import type {DirectorReferenceTarget} from '../shared/director-image';
import {createInstalledAgent,isTrustedAgentPage} from './installed-agent';
import {createNavigationReader,isNavigationRoute,visibleWorkbenchAssets} from './navigation-view';
import {textRecipeExport} from '../shared/text-recipe-export';
import {addQuickAssetReferences} from '../shared/quick-asset-references';
import {categoryRecipeById} from '../shared/category-reverse-recipes';
import type {CategoryBatchChange} from '../shared/category-reverse-host';
import {CategoryOperationRejected,CategoryReverseHost} from './category-reverse-runtime';
import {assetRelationsOperation} from '../shared/asset-relations';
import {readAssetRelations} from './asset-relations';
import {startStructureAnalysis} from './structure-analysis';
import {structureAnalysisStart} from '../shared/structure-analysis';
import {categoryReverseAdapter} from './category-reverse-adapter';
import {CategoryOverall} from './category-reverse-overall';
import {CategoryReverseActions,canViewCategoryMaterialAsset,categoryMaterialTrace,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import {projectCategoryTrace} from '../shared/category-reverse-preview';
import {snapshotArtNeedsApproval} from '../shared/art-style/recipe';
import {faceDesignSource} from '../shared/face-morphology';
import {planLookGeneration} from './look-generation';
import {inspectFrozenBudget} from './prompt-budget';
import {same,LookDraft,lookDraftId,referenceDraftVersion,type Ledger} from './look-draft';
import {LookWriter} from './look-write';
import {createLookAPI} from './portrait-look';
import {readLookContext} from './look-context';
import {adoptionGuard,hasLocalAdoption,requireLocalAdoption} from './color-studio';
import {validateAdoption} from '../shared/color/photographic';
import {checkPhotographyBatch,checkModule,type ModuleSelection} from '../shared/photography-registry';
import {checkCurrentPhotography,listParameterLibraries} from './parameter-upgrade';
import {validateChoice} from '../shared/configurator';
import {retainLockedFields} from '../shared/parameter-locks';
import {photographyLibraries,validateSavedParameters} from '../shared/parameter-catalog';
import {prefix as colorPrefix,encodeAsset,validateAsset,type StudioAsset} from '../shared/color/assets';
import {listColors,migrateFavorites,saveColor} from './color-studio';
import {sourcePalette} from './palette';
import {EvolinkBridge} from './evolink';
import {store} from './store';
import {native} from './native';
import {JobManager} from './jobs';
import {transfers} from './transfers';
import {base64ToBytes,blobFromDataUrl,bytesToBase64,fetchImage} from './images';
import {cleanPrefs,exportBackup,importBackup,readBackup} from './backup';
import {uid,validateTemplate,ACTIVE_STATUSES,identitySnapshot,makeSnapshot} from '../shared/domain';
import {normalizePreserveSelection} from '../shared/requirements';
import {OverlayStateStore} from './overlay';
import {LegacyDraftCopy} from './legacy-draft-copy';
import {DraftStore,historicalVisualJob,savedDraftInputs} from './draft';
import {referenceInputs,selectedWorkbenchCardIds} from '../shared/workbench-reference';
import {currentCaptureOptions} from './quick-capture';
import {ChatGPTBridge} from './chatgpt';
import {preferencesWithDefaults,applyRequestedEvolinkDefault} from './preferences';
import {markedWebEntry} from '../shared/web-task';
import {generationInputMasks,normalizeGenerationInputs,normalizeOutputs,otherReferenceName,referenceAssetLibraries} from '../shared/preparation';
import type {PreparationPlan} from '../shared/preparation-snapshot';
import type {OverlayPatch} from '../shared/overlay';
import type {AppState,AssetMeta,CharacterCard,Preferences,Template,CreateRequest,WorkbenchDraft} from '../shared/types';
class SwitchNotCommitted extends Error {readonly code='SWITCH_NOT_COMMITTED';}
class PreparationRejected extends Error {readonly code='PREPARATION_REJECTED';}
const workbench=new LookDraft(store,chrome.storage.local);
const professionalGroups=new WorkbenchGroup(store);
const seriesDependencies=new SeriesDependencies(store,async()=> (await workbench.get('draft')).draft?.storyboard);
const seriesExport=new SeriesExport(store,async()=> (await workbench.get(['draft'])).draft?.storyboard);
const consultCodex=createCodexConsult(native,async()=>{
 const catalog=await readDirectorCatalog(store),roleKey=directorDefinitionKey(catalog);
 return {roleKey,revision:catalog.revision,model:roleKey?catalog.modelsByVersion?.[roleKey]?.reasoning??null:null};
});
const installedAgent=createInstalledAgent(store,()=>workbench.get(['draft','prefs']),{
 async probeReasoning(model){
  const result=await native.request('director.probe',{model},150000);
  return result?.model===model&&result.isolatedText===true;
 },
 async probeExecution(){return (await probeEvolink(()=>native.request('evolink.status',{},150000))).connected;},
 async advice(model,text,workflow){
  const result=await native.request('director.advice',{model,text,workflow},150000);
  return result?.advice;
 },
 async ask(model,text){
  const reply=await native.request('director.ask',{model,text},150000);
  if(typeof reply?.text!=='string'||!reply.text.trim()||reply.text.length>32000)throw Error('缺少有效的文字答复');
  return reply.text;
 }
});
const lookWriter=new LookWriter(workbench);
async function prefs():Promise<Preferences>{return preferencesWithDefaults((await workbench.get('prefs')).prefs as Partial<Preferences> | undefined);}
async function savePrefs(p:Preferences|((current:Preferences)=>Preferences)){
 const saved=await drafts.serialize(async()=>{
  const previous=await prefs(),next=cleanPrefs(typeof p==='function'?p(previous):p);
  const switched=previous.quick.characterId!==next.quick.characterId;
  await workbench.set({prefs:next,...(switched?{colorRevision:crypto.randomUUID()}:{})});
  return next;
 });
 for(const tab of await chrome.tabs.query({}))if(tab.id)void chrome.tabs.sendMessage(tab.id,{portraitStudio:1,event:'settings'}).catch(()=>{});
 return saved;
}
function setDefaultTemplate(p:Preferences,t:Template){
 if(t.kind==='body')p.quick.inputs={...generationInputMasks(p.quick.inputs,p.quick.mode),bodyTemplateId:t.id};
 else if(t.kind==='generation')p.quick.inputs={...generationInputMasks(p.quick.inputs,p.quick.mode),recipe:true,generationRecipeId:t.id};
 else if(t.kind==='reverse')p.quick.reverseTemplateId=t.id;
 else p.defaultContinueId=t.id;
}
function paletteGuards(rows:Pick<ModuleSelection,'choice'>[]=[]){
 return rows.flatMap(row=>row.choice?.adoptedPalette?[adoptionGuard(row.choice.adoptedPalette)]:[]);
}
const web=new ChatGPTBridge(store,chrome,async()=>(await prefs()).chatgptProjectUrl,async()=>(await prefs()).chatgptConversationUrl);
const jobs=new JobManager(store,native,prefs,web,new EvolinkBridge(native));
const portraitLook=createLookAPI(()=>readLookContext(store,workbench));
const tokens=new Map<number,string>();
const overlays=new OverlayStateStore(chrome.storage.local,chrome.storage.session);
const drafts=new DraftStore(workbench);
const directorLocal=async()=>{
 const local=await workbench.get(['draft','prefs','colorRevision']);
 return {draft:local.draft as WorkbenchDraft|undefined,prefs:preferencesWithDefaults(local.prefs),colorRevision:local.colorRevision as string|undefined};
};
const directorBusiness=createDirectorBusiness(store,directorLocal,drafts,broadcast,
 directorExecutionActions(store,directorLocal,jobs,enqueueCurrent,drafts,broadcast));
const directorImages=createDirectorImages(store,jobs,drafts,directorLocal,broadcast);
const directorChat=createDirectorChat(store,directorLocal,native,directorBusiness,directorImages);
const draftTargets=new DraftTargets(store,()=>workbench.initialLedger(),executionAdapter);
const creationRestore=new CreationRestore(store,draftTargets);
const localAssetWorkbench=new LocalAssetWorkbench(store);
const draftAdvisory=new DraftAdvisory(draftTargets);
const draftExecution=new DraftExecution(store,draftTargets,jobs,executionAdapter);
const legacyDraftCopy=new LegacyDraftCopy(store,workbench,async()=>(await chrome.storage.local.get('draft')).draft as WorkbenchDraft|undefined);
const professionalReverse=new ProfessionalReverseAdoption(workbench);
function enqueueCurrent<T>(requests:CreateRequest[],run:()=>Promise<T>,preparation=false){
  if(!requests.length)return run(); // A preparation-only job never consumes a Look or locks the editor.
  return drafts.serialize(async()=>{
   for(const request of requests){
    await workbench.guardGeneration(request,preparation);
    if(request.storyboard)await seriesDependencies.assertDispatch(request.storyboard,request.storyboardShotIds);
   }
   return run();
  });
}
async function preparationDraftTarget(){
 const ledger=await workbench.current();
 const legacy=ledger?undefined:await chrome.storage.local.get(['draft','prefs','referenceDraftRevision']) as
  Partial<{draft:WorkbenchDraft;prefs:Preferences;referenceDraftRevision:string}>|undefined;
 const state=ledger??legacy;
 return {draft:state?.draft??{},characterId:state?.prefs?.quick?.characterId??'',
  referenceVersion:referenceDraftVersion(ledger,legacy?.referenceDraftRevision)};
}
let workbenchRead:Promise<AppState>|undefined;
let changeTimer:ReturnType<typeof setTimeout>|undefined;
let catalogueChanged=false;
async function broadcast(scope:'draft'|'catalogue'='catalogue'){
 workbenchRead=undefined;
 catalogueChanged ||= scope==='catalogue';
 if(changeTimer!==undefined)return;
 changeTimer=setTimeout(()=>{
  changeTimer=undefined;
  const scope=catalogueChanged?'catalogue':'draft';
  catalogueChanged=false;
  void chrome.runtime.sendMessage({portraitStudio:1,event:'changed',scope}).catch(()=>{});
 },35);
}
function broadcastProfessionalDirectory(){
 void chrome.runtime.sendMessage({portraitStudio:1,event:professionalDirectoryChanged}).catch(()=>{});
}
native.onChange=()=>void broadcast();jobs.onChange=()=>void broadcast();
jobs.onResultSaved=assetId=>{
 void prefs().then(p=>{
  if(p.autoVisionNaming?.enabled===false)return;
  const model=p.autoVisionNaming?.model??'gemini-4-neon-low';
  return nameAssetFromImage(store,native,assetId,{model,force:false,onUpdated:()=>void broadcast()});
 }).catch(()=>{/* Best-effort async naming never affects completed results */});
};
jobs.onProgress=job=>{
 workbenchRead=undefined;
 const update:JobStageUpdate={id:job.id,status:job.status,stage:job.stage,updatedAt:job.updatedAt};
 void chrome.runtime.sendMessage({portraitStudio:1,event:'job-stage',update,progress:jobProgress(job)}).catch(()=>{});
};
web.onChange=()=>void broadcast();
web.onSettled=id=>{void store.all('jobs').then(list=>Promise.allSettled(list.filter(j=>j.snapshot.provider==='chatgpt'&&j.status==='interrupted'&&(j.nativeId===id||j.nativeReverseId===id)).map(j=>jobs.reconcile(j.id))));};
const ready=(async()=>{
 await applyRequestedEvolinkDefault(chrome.storage.local);
 await store.seed();
 await workbench.recover();
 await workbench.applyFirstReferenceRatioDefault();
 await jobs.recover();
})();
const directorImportSync=createDirectorImportSync(store,native,broadcast);
const pullDirectorImport=(force=false)=>directorImportSync(force).catch(()=>{});
const directorImportAlarm='director-config-inbox';
async function startDirectorImports(){
 await ready;
 await chrome.alarms.create(directorImportAlarm,{periodInMinutes:1});
 await pullDirectorImport(true);
}
chrome.runtime.onStartup?.addListener(()=>void startDirectorImports().catch(()=>{}));
chrome.runtime.onInstalled?.addListener(()=>void startDirectorImports().catch(()=>{}));
chrome.alarms?.onAlarm.addListener(alarm=>{if(alarm.name===directorImportAlarm)void ready.then(()=>pullDirectorImport(true)).catch(()=>{});});
async function readWorkbenchContext(){
 const ledger=await workbench.current();
 const values:Partial<Pick<AppState,'prefs'|'draft'|'colorRevision'>> & {referenceDraftRevision?:string}=ledger??await chrome.storage.local.get(['draft','colorRevision','prefs','referenceDraftRevision'])??{};
 const prefs=preferencesWithDefaults(values.prefs);
 if(prefs.referenceLibraries)prefs.referenceLibraries=registeredReferenceCollections(prefs.referenceLibraries);
 return {prefs,draft:values.draft??{},colorRevision:typeof values.colorRevision==='string'?values.colorRevision:'',
  referenceDraftVersion:referenceDraftVersion(ledger,values.referenceDraftRevision),
  lookGeneration:{supported:true as const,active:Object.values(ledger?.keys??{}).some(k=>k.origin?.kind==='look')}};
}
const readNavigation=createNavigationReader(store,readWorkbenchContext);
async function getState():Promise<AppState>{
 const [assets,cards,templates,records,creations,context]=await Promise.all([
  store.view('assets'),store.view('cards'),store.view('templates'),store.all('jobs'),store.view('creations'),readWorkbenchContext(),
 ]);
 // Historical views show unknown references without changing the stored archive.
 const history=creations.map(creation=>{
  if(isArchivedReferenceList(creation.actualReferenceIds))return creation;
  const {actualReferenceIds,...rest}=creation;
  return rest;
 });
 const inputs=context.draft.inputs??context.prefs.quick.inputs;
 const referenceIds=new Set([context.draft.sourceId,inputs?.depthId,inputs?.sketchId,inputs?.whiteId,inputs?.decomposeId,...inputs?.extraSourceIds??[],
  ...inputs?.extraWhiteIds??[],...inputs?.extraDecomposeIds??[],...(inputs?.otherReferences??[]).flatMap(row=>row.assetIds)]);
 const aliases=referenceCollectionIndex(context.prefs.referenceLibraries);
 const projectCollection=(asset:AssetMeta)=>projectAssetCollections(asset,aliases);
 const draftReferenceAssets=assets.filter(asset=>asset.directorDraftImage&&asset.deletedAt===undefined&&referenceIds.has(asset.id)).map(projectCollection);
 return {...context,draftReferenceAssets,assets:(await visibleAssets(assets)).map(projectCollection),cards,templates,
  jobs:records.map(historicalVisualJob),creations:history,connection:native.connection};
}
function readWorkbenchState(){
 if(workbenchRead)return workbenchRead;
 const request=getState();
 workbenchRead=request;
 const clear=()=>{if(workbenchRead===request)workbenchRead=undefined;};
 request.then(clear,clear);
 return request;
}
const visibleAssets=(assets:AssetMeta[])=>visibleWorkbenchAssets(store,assets);
async function add(blob:Blob,name:string,sourceUrl?:string,pageUrl?:string,setDraft=true,collection?:string){
 if(setDraft)collection??=referenceAssetLibraries.source;
 const id=await saveSourceAsset(store,blob,name,{sourceUrl,pageUrl,...(collection?{collection}:{})});
 if(setDraft)await drafts.save({sourceId:id});
 await broadcast();
 return id;
}
async function contentSettings(sender:chrome.runtime.MessageSender){const automatic=sender.tab?.id&&(await web.ownsTab(sender.tab.id,sender.url)||markedWebEntry(sender.url??''));const p=await prefs();const card=await store.get('cards',p.quick.characterId);let site='';try{site=new URL(sender.tab?.url??sender.url??'').hostname;}catch{}return {referenceLibraries:capturedReferenceLibraries(p.referenceLibraries),outputs:normalizeOutputs(p.quick.outputs),inputs:generationInputMasks(p.quick.inputs,p.quick.mode),disabled:p.disabledSites.includes(site),characterName:card&&!card.deletedAt?card.name:'未选择人物',site,overlay:{...await overlays.get(sender.tab?.windowId??0),mode:'minimized',...(automatic?{enabled:false}:{})}};}
async function tabToken(tabId:number){const cached=tokens.get(tabId);if(cached)return cached;const saved=(await chrome.storage.session.get(`token-${tabId}`))[`token-${tabId}`] as string|undefined;const existing=tokens.get(tabId);if(existing)return existing;const token=saved??uid();tokens.set(tabId,token);await chrome.storage.session.set({[`token-${tabId}`]:token});return token;}
function supportsOverlay(url=''){try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&u.hostname!=='chromewebstore.google.com'&&!(u.hostname==='chrome.google.com'&&u.pathname.startsWith('/webstore'));}catch{return false;}}
async function updateOverlay(windowId:number,patch:OverlayPatch){
 const overlay=await overlays.update(windowId,patch);
 if(patch.layout==='wide'){const p=await prefs();if(!p.panels.gallery||!p.panels.queue){await savePrefs({...p,panels:{gallery:true,queue:true}});await broadcast();}}
 await Promise.allSettled((await chrome.tabs.query({windowId})).filter(t=>t.id!==undefined&&supportsOverlay(t.url)).map(t=>chrome.tabs.sendMessage(t.id!,{portraitStudio:1,event:'overlay',overlay})));
 return overlay;
}
async function sendOverlay(tabId:number,message:Record<string,unknown>){try{await chrome.tabs.sendMessage(tabId,{portraitStudio:1,...message});}catch{await chrome.scripting.executeScript({target:{tabId},files:['content.js']});await chrome.tabs.sendMessage(tabId,{portraitStudio:1,...message});}}
const studioURL=()=>chrome.runtime.getURL('index.html?standalone=1');
async function studioWindow(){
 const {studioPopupId}=await chrome.storage.session.get('studioPopupId');
 const windows=await chrome.windows.getAll({windowTypes:['popup'],populate:true});
 const url=studioURL(),saved=windows.find(win=>win.id===studioPopupId);
 // Chrome can omit Tab.url and pendingUrl without the tabs permission.
 if(saved&&(!saved.tabs?.some(tab=>tab.url||tab.pendingUrl)||saved.tabs.some(tab=>tab.url===url||tab.pendingUrl===url)))return saved;
 let found=windows.find(win=>win.tabs?.some(tab=>tab.url===url||tab.pendingUrl===url));
 if(!found&&chrome.runtime.getContexts){
  const contexts=await chrome.runtime.getContexts({contextTypes:[chrome.runtime.ContextType.TAB],documentUrls:[url]});
  found=windows.find(win=>contexts.some(ctx=>ctx.windowId===win.id&&ctx.frameId===0));
 }
 if(found?.id!==undefined)await chrome.storage.session.set({studioPopupId:found.id});
 return found;
}
let openingStudio:Promise<void>|undefined;
async function openStudio(origin?:chrome.tabs.Tab){
 if(origin?.windowId!==undefined&&supportsOverlay(origin.url))await chrome.storage.session.set({studioSourceWindow:origin.windowId});
 if(openingStudio)return openingStudio;
 openingStudio=(async()=>{
  const existing=await studioWindow();
  if(existing?.id!==undefined){
   if(existing.state==='minimized')await chrome.windows.update(existing.id,{state:'normal'});
   await chrome.windows.update(existing.id,{focused:true});return;
  }
  const created=await chrome.windows.create({url:studioURL(),type:'popup',width:1280,height:850,focused:true});
  if(created?.id!==undefined)await chrome.storage.session.set({studioPopupId:created.id});
 })().finally(()=>{openingStudio=undefined;});
 return openingStudio;
}
async function followTab(tab:chrome.tabs.Tab|undefined){if(!tab?.id||!supportsOverlay(tab.url)||await web.ownsTab(tab.id,tab.url)||markedWebEntry(tab.url??''))return;const overlay=await overlays.get(tab.windowId);if(overlay.enabled)await sendOverlay(tab.id,{event:'overlay',overlay:{...overlay,mode:'minimized'}});}
chrome.action.onClicked.addListener(tab=>openStudio(tab));
chrome.tabs.onActivated?.addListener(async info=>{try{await followTab(await chrome.tabs.get(info.tabId));}catch{/* Closed or restricted tabs have no injectable surface. */}});
chrome.tabs.onUpdated?.addListener(async(_id,change,tab)=>{if(change.status==='complete'&&tab.active)try{await followTab(tab);}catch{/* Manual toolbar remains available. */}});
chrome.tabs.onRemoved.addListener(id=>{tokens.delete(id);void web.forgetTab(id);void chrome.storage.session.remove(`token-${id}`);});
async function authorized(message:any,sender:chrome.runtime.MessageSender):Promise<boolean>{
 if(sender.id!==chrome.runtime.id)return false;
 if(String(message.op).startsWith('content.'))return Boolean(sender.tab?.id)&&/^https?:/.test(sender.url??'');
 if(!sender.url?.startsWith(chrome.runtime.getURL('index.html')))return false;
 const token=new URL(sender.url).searchParams.get('token');if(!token)return sender.frameId===0&&!new URL(sender.url).searchParams.has('embedded');
 const tabId=sender.tab?.id;if(!tabId)return false;const expected=tokens.get(tabId)??(await chrome.storage.session.get(`token-${tabId}`))[`token-${tabId}`];return token===expected;
}
let studioOpening:Promise<void>|undefined;
chrome.windows?.onRemoved?.addListener(id=>{
 studioOpening=(studioOpening??Promise.resolve()).catch(()=>{}).then(async()=>{
  const current=await chrome.storage.session.get('colorStudioWindow');
  if(current.colorStudioWindow===id)await chrome.storage.session.remove(['colorStudioWindow','colorStudioTab','colorStudioIncoming']);
 });
});
async function showColorStudio(sourceId?:string){
 const url=new URL(chrome.runtime.getURL('index.html'));url.searchParams.set('tool','color-studio');if(sourceId)url.searchParams.set('source',sourceId);
 const {colorStudioWindow:previous,colorStudioTab:previousTab}=await chrome.storage.session.get(['colorStudioWindow','colorStudioTab']);
 const windows=await chrome.windows.getAll({populate:true,windowTypes:['popup']});
 const matches=(s?:string)=>{if(!s)return false;try{const t=new URL(s);return t.origin===url.origin&&t.pathname===url.pathname&&t.searchParams.get('tool')==='color-studio';}catch{return false;}};
 const contexts=await chrome.runtime.getContexts({contextTypes:['TAB']});
 const owned=new Set(contexts.filter(c=>matches(c.documentUrl)).map(c=>c.tabId));
 const existing=windows.filter(w=>w.tabs?.some(t=>matches(t.url)||matches(t.pendingUrl)||owned.has(t.id!)||(w.id===previous&&t.id===previousTab&&!t.url&&!t.pendingUrl&&t.status==='loading'))).sort((a,b)=>Number(b.id===previous)-Number(a.id===previous))[0];
 if(existing?.id!==undefined){
  if(existing.state==='minimized')await chrome.windows.update(existing.id,{state:'normal'});
  await chrome.windows.update(existing.id,{focused:true});await chrome.storage.session.set({colorStudioWindow:existing.id,colorStudioTab:existing.tabs?.[0]?.id,...(sourceId?{colorStudioIncoming:{sourceId,at:Date.now(),request:crypto.randomUUID()}}:{})});return;
 }
 const win=await chrome.windows.create({url:url.href,type:'popup',width:1230,height:840});if(win?.id!==undefined)await chrome.storage.session.set({colorStudioWindow:win.id,colorStudioTab:win.tabs?.[0]?.id,colorStudioIncoming:{sourceId,at:Date.now(),request:crypto.randomUUID()}});
}
const changedCategoryBatches=new Map<string,CategoryBatchChange>();
let categoryBatchTimer:ReturnType<typeof setTimeout>|undefined;
function announceCategoryBatch(change:CategoryBatchChange){
 const prior=changedCategoryBatches.get(change.batchId);
 changedCategoryBatches.set(change.batchId,prior?.created?prior:change);
 if(categoryBatchTimer!==undefined)return;
 categoryBatchTimer=setTimeout(()=>{
  categoryBatchTimer=undefined;
  const batches=[...changedCategoryBatches.values()];
  changedCategoryBatches.clear();
  void chrome.runtime.sendMessage({portraitStudio:1,event:'category-batches-changed',batches}).catch(()=>{});
 },55);
}
const categoryReverseHost=new CategoryReverseHost(store,prefs,categoryReverseAdapter,broadcast,undefined,announceCategoryBatch);
const categoryOverall=new CategoryOverall(store,draftTargets,(id,checks)=>categoryReverseHost.getOutput(id,checks));
const categoryActions=new CategoryReverseActions(workbench,(id,checks)=>categoryReverseHost.getOutput(id,checks));
const referencePickers=new Map<string,{documentId:string;id:string}>();
const referenceWindow=(sender:chrome.runtime.MessageSender)=>String(sender.tab?.id??'extension')+':'+String(sender.frameId??0);
chrome.tabs.onRemoved.addListener(tabId=>{
 for(const key of referencePickers.keys())if(key.startsWith(String(tabId)+':'))referencePickers.delete(key);
});
function checkPicker(sender:chrome.runtime.MessageSender,id:unknown){
 const current=referencePickers.get(referenceWindow(sender));
 if(!current||current.documentId!==sender.documentId||current.id!==id)throw Error('参考选择窗口已关闭或更换，请重新选择');
}
async function handler(m:any,sender:chrome.runtime.MessageSender):Promise<any>{
 if(m.op==='creation.restore'){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台核对作品恢复');
  const document=sender.documentId!,visit=draftTargets.capture(document);
  await ready;
  const result=await creationRestore.handle(m.request,document,visit);
  if(m.request.op==='confirm'||m.request.op==='recipe-save')await broadcast().catch(()=>undefined);
  return result;
 }
 const overallVisit=m.op==='categoryReverse.request'&&isTrustedAgentPage(sender)&&['preview-apply-overall','preview-undo-overall','apply-overall','undo-overall'].includes(m.request?.op)?draftTargets.capture(String(sender.documentId??sender.tab?.id)):undefined;
 if(m.op==='draft.advisory'||m.op==='agent.p06'){
  if(!isTrustedAgentPage(sender))throw Error('DENIED');
  const document=sender.documentId!,q=m.request;
  if(typeof m.sessionId!=='string'||Object.keys(m).some(k=>!['op','portraitStudio','sessionId','request'].includes(k)))throw Error('INVALID_REQUEST');
  if(m.op==='agent.p06')return draftAdvisory.tool(document,m.sessionId,q);
  if(q?.op==='revoke'){draftAdvisory.revoke(document,m.sessionId);return true;}
  const authority=installedAgent.draftAuthority(m.sessionId,sender);
  if(q?.op==='grant')return draftAdvisory.grant(document,authority,q.target,q.paragraphIds,q.readText,q.suggest);
  if(q?.op==='prepare')return draftAdvisory.prepare(document,m.sessionId,q.target,q.changeId,q.changes,q.undoOperationId);
  throw Error('INVALID_REQUEST');
 }
 if(m.op==='readEvidence'){
  if(!isTrustedAgentPage(sender))throw Error('DENIED');
  await ready;return readExecutionEvidence(store,executionAdapter,m.request);
 }
 const executionRead=['cancelExecutionPreview','describeExecution','previewExecution','checkExecution','readCurrentEvidence'];
 const executionSubmit=(m.op==='job.create'||m.op==='job.prepare')&&['executionBinding','selection','action'].some(k=>Object.hasOwn(m,k));
 if(executionRead.includes(m.op)||executionSubmit){
  if(!isTrustedAgentPage(sender))throw Error('DENIED');
  const document=sender.documentId!,visit=draftTargets.capture(document);
  await ready;visit();
  if(m.op==='cancelExecutionPreview'){draftExecution.cancel(m.operationId,m.executionBinding,document);return true;}
  if(m.op==='describeExecution')return draftExecution.describe(m.target,m.choice,document,visit);
  if(m.op==='readCurrentEvidence'){
   const v=await draftTargets.inspectSelected(m.target,document,visit);
   if(v.draftRevision!==m.target.draftRevision)throw Error('STALE_DRAFT');
   const out=await draftTargets.output(m.target,document,visit);
   return {projection:'currentOnly',original:v.text,composed:out.compiled,preflight:out.outputs.map(row=>row.budget),frozen:null,sent:{state:'unknown'}};
  }
  if(m.op==='checkExecution')return draftExecution.check(m.operationId,m.target,document,visit);
  const intent={operationId:m.operationId,draftId:m.draftId,scope:m.scope,expectedRevision:m.expectedRevision,action:m.action,selection:m.selection};
  if(m.op==='previewExecution')return draftExecution.preview(intent,document,visit,m.controls);
  const allowed=['portraitStudio','op','executionBinding',...Object.keys(intent),...(m.op==='job.prepare'?['generateAfter']:[])];
  if(Object.keys(m).some(k=>!allowed.includes(k))||!m.executionBinding||
    (m.op==='job.create'?m.action!=='generate':!['prepare','pipeline'].includes(m.action)||m.generateAfter!==(m.action==='pipeline')))throw Error('INVALID_REQUEST');
  return draftExecution.submit(intent,m.executionBinding,document,visit);
 }
 if((m.op==='job.prepare'||m.op==='job.create'&&!m.target)&&sender.documentId&&draftTargets.hasSelection(sender.documentId))throw Error('EXECUTION_BINDING_REQUIRED');
 const targetedFields=['target','draftId','draftTarget','scope','expectedRevision','operationId'];
 if(m.op==='draft.target'||(m.op==='draft.save'||m.op==='job.create')&&targetedFields.some(k=>Object.hasOwn(m,k)||m.request&&Object.hasOwn(m.request,k))){
  if(!isTrustedAgentPage(sender))throw Error('DENIED');
  const document=sender.documentId!;
  if(m.op==='draft.target'&&m.request?.op==='close'){draftAdvisory.revoke(document);return draftTargets.close(document);}
  const visit=m.op==='draft.target'&&m.request?.op==='read'?draftTargets.beginRead(m.request.target,document):draftTargets.capture(document);
  await ready;
  if(m.op==='draft.target'){
   const q=m.request;
   switch(q?.op){
    case 'cancelPreview':draftTargets.cancelPreview(document,q.previewId);return true;
    case 'list':return draftTargets.list();
    case 'create':
     if(Object.keys(q).some(key=>!['op','operationId','name','scope','sourceId'].includes(key)))throw Error('INVALID_CREATE');
     return drafts.serialize(()=>draftTargets.create(q.operationId,q.name,q.scope,q.sourceId,visit));
    case 'read':return draftTargets.read(q.target,document,visit);
    case 'output':return draftTargets.output(q.target,document,visit);
    case 'preview':return draftTargets.preview(q.target,q.change,document,visit);
    case 'check':return draftTargets.check(q.operationId,q.target);
    default:throw Error('INVALID_REQUEST');
   }
  }
  const t=m.target;
  if(!t||!Number.isSafeInteger(t.draftRevision)||t.draftRevision<0||Object.keys(t).sort().join(',')!=='draftId,draftRevision,scope')throw Error('SCOPE_MISMATCH');
  if(m.op==='draft.save'){
   if(Object.keys(m).some(k=>!['portraitStudio','op','target','previewId','previewDigest','operationId'].includes(k)))throw Error('INVALID_REQUEST');
   const receipt=await draftTargets.confirm(t,m.previewId,m.previewDigest,m.operationId,document,visit);
   if(receipt.changed)void chrome.runtime.sendMessage({portraitStudio:1,event:'draft-target-changed'}).catch(()=>{});
   return receipt;
  }
  if(m.request?.kind!=='reverse'||Object.keys(m.request).length!==1||Object.keys(m).some(k=>!['portraitStudio','op','target','request','operationId'].includes(k)))throw Error('INVALID_REQUEST');
  return enqueueCurrent([m.request],()=>draftTargets.reverse(t,m.operationId,document,jobs,visit));
 }
 await ready;if(String(m.op).startsWith('web.'))return web.handle(m,sender);if(!await authorized(m,sender))throw new Error('请求来源无效');
 if(m.op==='categoryReverse.request'){
  if(!isTrustedAgentPage(sender))throw Error('分类反推需要在独立工作台中打开');
  const req=m.request;
  if(typeof req?.op!=='string')throw Error('缺少分类反推操作');
  const scope='categoryReverse:'+chrome.runtime.id;
  const document=String(sender.documentId??sender.tab?.id);
  if(req.op==='invalidate-actions'){categoryActions.invalidate(document,req.intentId);return true;}
  if(req.op==='body-read')return categoryReverseHost.readBody(req.identity,req.purpose);
  if(req.op==='discover-actions')return categoryActions.discover(req.outputId,req.outputRevision);
  if(req.op==='preview-actions')return categoryActions.preview(req.rows,scope,document,req.intentId);
  if(req.op==='preview-undo-actions')return categoryActions.previewUndo(req.receiptId,req.actionIds,scope,document,req.intentId);
  if(req.op==='confirm-actions'||req.op==='undo-actions'){
   let receipt;
   try{receipt=req.op==='confirm-actions'?await categoryActions.confirm(req,scope,true,document):await categoryActions.undo(req,scope,true,document);}
   catch(error){
    if(await categoryActions.hasReceipt(req.operationId))throw error;
    throw new CategoryOperationRejected(error instanceof Error?error.message:'处置事务中断');
   }
   await broadcast();return receipt;
  }
  if(req.op==='asset-trace'){
   const asset=await store.get('assets',req.assetId) as CategoryImageMeta|undefined;
   if(!asset||asset.deletedAt||!asset.categoryReverseMaterial)return null;
   if(!await canViewCategoryMaterialAsset(store,asset))throw Error('该素材不可读取');
   const material=(await store.get('meta',asset.categoryReverseMaterial.key))!.value as CategoryMaterial;
   const purpose=req.purpose??'view';if(!['view','copy','save-with-asset'].includes(purpose))throw Error('追溯用途无效');
   const parts=await categoryMaterialTrace(store,material,purpose);
   if(purpose==='copy')for(const key of Object.keys(parts) as (keyof typeof parts)[])if(key!==req.segment)delete parts[key];
   const output=await categoryReverseHost.getOutput(material.outputId);
   const trace=projectCategoryTrace(output?.trace??null,material.outputId,material.outputRevision,purpose).map(r=>{
    const recorded=parts[r.key];
    const visible=recorded&&output&&output.attemptId===material.attemptId&&output.callId===material.callId&&
      output.outputSetId===material.outputSetId&&output.sourceId===material.sourceId&&output.sourceRevision===material.sourceRevision&&
      output.track===material.track&&r.text===recorded?recorded:undefined;
    return {...r,status:visible?'available':material.trace?.[r.key]||r.status==='available'?'restricted':r.status,text:visible};
   });
   return {outputId:material.outputId,outputRevision:material.outputRevision,sourceAssetId:material.sourceId,trace};
  }
  if(req.op.endsWith('-overall')){
   const result=await categoryOverall.handle(req,document,overallVisit);
   if(req.op==='apply-overall'||req.op==='undo-overall'){await broadcast();void chrome.runtime.sendMessage({portraitStudio:1,event:'draft-target-changed'}).catch(()=>{});}
   return result;
  }
  if(req.op==='query-operation'){
   if(req.resultRevision!==undefined||req.identity)return categoryOverall.query(req.operationId,req,document);
   const actions=await categoryActions.query(req.operationId,scope,req.sourceAssetId);if(actions)return actions;
   const result=await categoryOverall.query(req.operationId,req,document);if(result)return result;
  }
  const result=await categoryReverseHost.handle(req,String(sender.documentId??sender.tab?.id));
  if(req.op==='output-read'&&!req.segment&&!req.purpose&&result&&'categoryId' in result&&result.categoryId==='overall'){
   return {...result,editedCopies:await categoryOverall.listVersions(req.outputId)};
  }
  return result;
 }
 if(m.op===seriesDependencyOperation){
  if(!isTrustedAgentPage(sender)||!sender.documentId)throw Error('请从独立工作台管理镜头依赖');
  return drafts.serialize(()=>seriesDependencies.handle(m.request,sender.documentId!));
 }
 if(m.op===seriesExportOperation){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台导出组照');
  return seriesExport.handle(m.request,sender.documentId!);
 }
 if(m.op==='assetWorkbench.request'){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台操作本地素材');
  return localAssetWorkbench.handle(sender.documentId!,m.request);
 }
 if(m.op===professionalNavigationOperation){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台读取专业目录');
  if(m.request?.op==='favorite'){
   const result=await drafts.serialize(()=>professionalFavoriteRequest(store,m.request));
   broadcastProfessionalDirectory();return result;
  }
  if(m.request?.op==='preset-group.create'||m.request?.op==='preset-group.assign'){
   const result=await drafts.serialize(()=>professionalPresetGroupRequest(store,m.request));
   broadcastProfessionalDirectory();return result;
  }
  return professionalNavigationRequest(store,m.request);
 }
 if(m.op===quickCombinationOperation){
  if(!isTrustedAgentPage(sender)||!m.expectedDraft||typeof m.expectedDraft!=='object'||
     typeof m.expectedCharacter!=='string'||typeof m.expectedReferenceVersion!=='string')
   throw Error('请从独立工作台应用快捷组合');
  const {blocks,guards}=await compileQuickCombination(store,m.picks);
  const live=await workbench.get(['draft','prefs','colorRevision']);
  const preferences=preferencesWithDefaults(live.prefs),quick=preferences.quick;
  const draft=(live.draft??{}) as import('../shared/types').WorkbenchDraft;
  if((draft.batch??quick.batch)==='series')throw Error('请切到普通单张创作后快速应用');
  const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode);
  if(!draft.inputs&&!quick.characterId)inputs.identity=false;
  const parameters=mergeQuickCombination(inputs.parameters,blocks);
  const color=blocks.some(block=>block.id==='photographic_color')?{expectedRevision:live.colorRevision??'',apply:true}:undefined;
  const result=await drafts.save({...draft,inputs:{...inputs,parameters}},m.expectedDraft,color,m.expectedCharacter,
   undefined,m.expectedReferenceVersion,undefined,guards);
  if(!result.saved)throw Error('当前草稿已变化，请重新应用组合');
  await broadcast();return result;
 }
 if(m.op===directorChatOperation){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台使用导演对话');
  if(m.request?.op==='send'||m.request?.op==='settings')await pullDirectorImport();
  const result=await directorChat(m.request,message=>handler({portraitStudio:1,...message},sender));
  if(['send','edit','regenerate','image-replace','image-control','approve-action','undo-action','stop'].includes(m.request?.op)){
   const id=(result as {conversation?:{id:string}}|undefined)?.conversation?.id;
   if(id)void chrome.runtime.sendMessage({portraitStudio:1,event:'director-chat-changed',id}).catch(()=>{});
  }
  return result;
 }
 if(m.op===directorConfigOperation){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台管理导演配置');
  if(m.request?.op==='tools')return directorBusiness.registeredTools();
  if(m.request?.op==='read')await pullDirectorImport();
  return directorConfigRequest(store,m.request);
 }
 if(m.op===directorWorkspaceOperation){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台操作导演项目');
  const result=await directorWorkspaceRequest(store,m.request);
  if(!['list','read','check'].includes(m.request?.op))
   void chrome.runtime.sendMessage({portraitStudio:1,event:'director-chat-changed'}).catch(()=>{});
  return result;
 }
 if(m.op==='professionalMix.group'){
  if(!isTrustedAgentPage(sender)||!sender.documentId)throw Error('请在独立工作台核对组合差异');
  const result=await professionalGroups.handle(sender.documentId,m.request);
  if(m.request?.op==='confirm'&&result&&typeof result==='object'&&'state' in result&&result.state==='recorded')await broadcast().catch(()=>undefined);
  return result;
 }
 if(m.op===professionalMixReviewOperation){
  if(!isTrustedAgentPage(sender)||Object.keys(m).some(k=>!['portraitStudio','op','request'].includes(k)))
   throw Error('请从独立工作台核对专业混合');
  return readProfessionalMix(store,m.request,new Set(Object.keys(workspaceParameterLibraries)));
 }
 if(String(m.op).startsWith('professionalMix.ratio.')){
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台核对画幅');
  const result=await installedAgent.handle(m,sender);
  if(['professionalMix.ratio.confirm','professionalMix.ratio.undoConfirm'].includes(m.op)&&result&&typeof result==='object'&&'ok' in result&&result.ok)await broadcast();
  return result;
 }
 if(String(m.op).startsWith('agent.')){
  if(!isTrustedAgentPage(sender))throw Error('创作助手需要在独立工作台中打开');
  if(m.op==='agent.codexConsult')return consultCodex(m);
  if(m.op==='agent.compactPrompt'){
   const {config}=await readDirectorConfigView(store);
   const latest=await directorLocal();
   if(typeof m.text!=='string'||(latest.draft?.prompt??'')!==m.text)
    throw Error('草稿已变化，请重新点击自动精简');
   const ledger=await workbench.current();
   const frozen=Object.values(ledger?.keys??{}).some(entry=>entry.origin?.kind==='look');
   return compactDirectorPrompt(native,config.settings,m.text,m.request,
    frozen?undefined:request=>jobs.previewBudget(request));
  }
  if(m.op==='agent.budget'){
   if(m.request?.operation==='edit')return jobs.previewBudget(m.request);
   const look=await planLookGeneration(workbench,m.request);
   return look?[await inspectFrozenBudget(store,look.snapshot)]:jobs.previewBudget(m.request);
  }
  const result=await installedAgent.handle(m,sender,draftAdvisory);
  if((m.op==='agent.confirm'||m.op==='agent.undoConfirm')&&result&&typeof result==='object'&&'ok' in result&&result.ok)await broadcast();
  return result;
 }
 switch(m.op){
 case seriesFinalOperation:{
  if(!isTrustedAgentPage(sender)||new URL(sender.url!).searchParams.get('standalone')!=='1')
   throw Error('请从独立工作台的作品页核对正式片');
  const result=await seriesFinalRequest(store,m.request);
  if(m.request.op==='select')await broadcast();
  return result;
 }
 case 'portraitLook.history':case 'portraitLook.check':case 'portraitLook.dispatch':case 'portraitLook.open':case 'portraitLook.inspect':{
  if(m.schema===2){
   if(m.op==='portraitLook.history')return lookWriter.history(m.creationKey);
   if(m.op==='portraitLook.check')return lookWriter.check(m.creationKey,m.requestId,m.settleMissing===true);
   return drafts.serialize(async()=>{
    if(m.op==='portraitLook.open')return lookWriter.open();
    if(m.op==='portraitLook.inspect')return lookWriter.inspect(m.choice);
    const outcome=await lookWriter.dispatch(m.operation);
    if(outcome.state==='applied'||outcome.state==='undone')await broadcast();
    return outcome;
   });
  }
  if(m.op==='portraitLook.history'||m.op==='portraitLook.check'||m.op==='portraitLook.dispatch')throw Error('写操作需要接口版本 2');
  if(m.schema!==1)throw Error('不支持的人像风格接口版本');
  if(m.op==='portraitLook.open')return portraitLook.open();
  return portraitLook.inspect(m.choice);
 }
 case 'structure.collect':{
  if(typeof m.label!=='string'||typeof m.value!=='string'||!m.value.trim()||m.value.length>48000)throw new Error('请选择有效的结构描述');
  const p=await prefs(),others=(p.structureNotes??[]).filter(item=>item.label!==m.label||item.value!==m.value);
  p.structureNotes=m.enabled===true?[...others,{label:m.label,value:m.value}]:others;
  await savePrefs(p);await broadcast();return true;
 }
 case 'palette.favorite':{
  const colors=await sourcePalette(store,m.id),p=await prefs(),key=JSON.stringify(colors);
  const others=(p.favoritePalettes??[]).filter(item=>JSON.stringify(item)!==key);
  p.favoritePalettes=m.enabled===true?[...others,colors]:others;
  await savePrefs(p);await broadcast();return true;
 }
 case 'asset.palette':return sourcePalette(store,m.id);
 case 'state':if(isTrustedAgentPage(sender))void pullDirectorImport();return readWorkbenchState();
 case 'workbench.navigation':{
  if(!isTrustedAgentPage(sender)||!isNavigationRoute(m.route))throw Error('工作台视图不可用');
  void pullDirectorImport();
  return readNavigation(m.route);
 }
 case 'studio.colors.open':studioOpening=(studioOpening??Promise.resolve()).catch(()=>{}).then(()=>showColorStudio(typeof m.sourceId==='string'?m.sourceId:undefined));await studioOpening;return true;
 case 'studio.colors.originals':{const originals={...((await store.get('meta','colorStudio:v2:before-migration'))?.value as Record<string,unknown>??{})};for(const row of await store.all('meta'))if(row.id.startsWith('colorStudio:v2:legacy:'))originals[row.id.slice('colorStudio:v2:legacy:'.length)]=(row.value as {original:unknown}).original;return Object.values(originals);}
 case 'studio.colors.sources':{const creations=new Map((await store.all('creations')).map(c=>[c.id,c]));return (await visibleAssets(await store.all('assets'))).filter(a=>!a.deletedAt&&!isClassifiedAsset(a)).map(a=>({id:a.id,name:a.name,createdAt:a.createdAt,collection:a.collection,tags:a.tags,character:creations.get(a.creationId??'')?.snapshot.identity?.name}));}
 case 'studio.colors.checkAdoption':await requireLocalAdoption(store,m.adoptedPalette);return true;
 case 'studio.colors.matchesAdoption':validateAdoption(m.adoptedPalette);return hasLocalAdoption(store,m.adoptedPalette);
 case 'studio.colors.list':await migrateFavorites(store,(await prefs()).favoritePalettes??[]);return listColors(store);
 case 'studio.colors.save':return saveColor(store,m.asset);
 case 'studio.colors.import':{if(!Array.isArray(m.assets)||m.assets.length>1000)throw Error('色彩资产列表无效');const ops=m.assets.map((raw:StudioAsset)=>{const a=validateAsset({...raw,id:uid(),revision:1});return {table:'meta' as const,value:{id:colorPrefix+a.id,value:encodeAsset(a)}};});await store.write(ops);return true;}
 case 'studio.colors.delete':return store.deleteColorRevision(m.id,m.revision);
 case 'parameters.list':return drafts.serialize(()=>listParameterLibraries(store,m.compact===true,broadcastProfessionalDirectory));
 case 'parameters.applyChoices':{
  const changes=m.changes as {id:string;version:number;libraryVersion:string;choice:import('../shared/configurator').Choice;preset:string}[];
  checkPhotographyBatch(changes,photographyLibraries);
  const ops:Parameters<typeof store.write>[0]=paletteGuards(changes);
  for(const row of changes)ops.push({table:'meta',id:'parameter-library:'+row.id,update:current=>{
   const record=current?.value as import('../shared/parameter-catalog').SavedParameters|undefined;
   if(!record||record.version!==row.version)throw Error('配置器已变更，请重新预览');
   const lib=record.config.library??photographyLibraries[row.id];checkModule(row,lib);const choice=retainLockedFields(lib,record.config.choice,row.choice,record.config.lockedVariables);
   const next={...record,version:record.version+1,config:{...record.config,preset:row.preset,choice}};validateSavedParameters(next);return {...current,value:next};
  }});
  await drafts.serialize(()=>store.write(ops));await broadcast();return true;
 }
 case 'parameters.save':{
  if(typeof m.id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(m.id)||!m.config?.choice)throw Error('参数配置无效');
  validateSavedParameters({id:m.id,version:m.version,config:m.config});
  const key='parameter-library:'+m.id;
  const saved=await drafts.serialize(()=>store.mutate('meta',key,current=>{
   const version=(current?.value as {version:number}|undefined)?.version??0;
   if(version!==m.version)throw Error('此参数库已在其他窗口修改，请重新打开后再编辑');
   return {id:key,value:{id:m.id,version:version+1,config:m.config}};
  }));await broadcast();
  // Opt-in readback comes from the same committed mutation; ordinary saves still return the version.
  return m.readBack===true?saved.value:(saved.value as {version:number}).version;
 }
 case 'job.openWeb':{const j=await store.get('jobs',m.id);const id=j?.nativeId??j?.nativeReverseId;if(j?.snapshot.provider!=='chatgpt'||!id)throw new Error('这条任务尚未打开 ChatGPT 网页');return web.open(id,j.serviceUrl);}
 case 'status':return native.status();
 case 'functionBindings.recipes':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台读取配方');
  return preparationChoices(await store.all('templates'),m.stage);
 }
 case 'functionBindings.describe':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台读取功能绑定');
  const p=await prefs();
  return {schema:1,connectionId:'evolink',models:EVOLINK_MODELS,functions:imageFunctions,
   defaults:readFunctionDefaults(p.functionDefaults??{revision:0,images:{}}),capabilityDefault:evolinkOptions(p.evolink),
   durableSettingsReceipt:!!await workbench.current(),reverseModel:'gemini-4-neon',probeOp:'evolink.status',quote:null};
 }
 case 'functionBindings.probe':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台显式检查连接');
  if(m.functionId!=='reverse'&&!isImageFunction(m.functionId))throw Error('未登记的检查功能');
  if(Object.keys(m).some(k=>!['portraitStudio','op','functionId'].includes(k)))throw Error('连接检查不接受附加参数');
  const status=await probeEvolink(()=>native.request('evolink.status',{},150000));
  return {schema:1,functionId:m.functionId,connectionId:'evolink',accountStatus:status.connected?'reachable':'unavailable',
   ...(m.functionId==='reverse'?{keyConfigured:status.reverseKeyConfigured??null}:{}),modelExecution:'unverified',quote:null};
 }
 case 'evolink.status':return probeEvolink(()=>native.request('evolink.status',{},150000));
 case 'gemini.status':return native.request('gemini.status',{},15000).catch(()=>({connected:false,error:'本机连接器未就绪'}));
 case 'asset.visionName':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台执行 AI 看图命名');
  if(typeof m.id!=='string'||!m.id)throw Error('素材 ID 无效');
  const p=await prefs();
  const model=isGeminiCliModel(m.model)?m.model:(p.autoVisionNaming?.model??'gemini-4-neon-low');
  return nameAssetFromImage(store,native,m.id,{model,force:m.force===true,onUpdated:()=>void broadcast()});
 }
 case 'recipe.distill':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台提炼生图配方');
  if(typeof m.prompt!=='string'||!m.prompt.trim())throw Error('请提供要提炼的原成片提示词');
  const p=await prefs();
  const preferred=p.autoVisionNaming?.model;
  const model=(preferred&&directorReasoningModels.includes(preferred as any))?preferred:'gemini-4-neon-medium';
  const header=[
   '请将以下写实人像摄影提示词提炼为一套「可跨人物、跨服装复用的写实摄影质感配方」。',
   '要求：',
   '1. 剥离具体的人物五官外貌、具体服装款式、具体姿势动作和无关背景细节；',
   '2. 精准保留并结构化整理：皮肤质感与毛孔纹理、布光结构与光比、相机焦段与景深、曝光与色彩影调、画面胶片/数字质感；',
   '3. 直接输出可直接用于生图的中文配方正文，不要输出多余开场白或解释。',
   '',
   '【原成片提示词】',
  ].join('\n');
  const maxBody=Math.max(200,3900-header.length);
  const text=`${header}\n${m.prompt.trim().slice(0,maxBody)}`;
  return native.request<{text?:string}>('director.ask',{model,text},90000);
 }
 case 'open.full':case 'content.showStudio':await openStudio(sender.tab);return true;
 case 'overlay.close':if(sender.tab?.id)await updateOverlay(sender.tab.windowId??0,{enabled:true,mode:'minimized'});return true;
 case 'content.settings':return contentSettings(sender);
 case 'content.open':return {token:await tabToken(sender.tab!.id!),overlay:await overlays.get(sender.tab?.windowId??0)};
 case 'content.overlay':return updateOverlay(sender.tab?.windowId??0,m.patch??{});
 case 'content.disable':{const p=await prefs();const s=await contentSettings(sender);p.disabledSites=[...new Set([...p.disabledSites,s.site])];await savePrefs(p);return true;}
 case 'content.capture':{const settings=await contentSettings(sender);if(settings.disabled)throw new Error('此站点的图片入口已关闭');let frozen;let plan:PreparationPlan|undefined;let request:CreateRequest|undefined;
  if(!['prepare','pipeline','collect','add-reference','reverse','quick'].includes(m.action))throw Error('未登记的图片操作');
  if(m.action==='add-reference'){
   const collection=capturedReferenceLibrary(m.collection,(await prefs()).referenceLibraries);
   const blob=m.dataUrl?blobFromDataUrl(m.dataUrl):await fetchImage(m.url);
   return {sourceId:await add(blob,m.name||'网页参考图',m.url,sender.tab?.url,false,collection),collection};
  }
  const standalone=m.action!=='collect'&&!!(await studioWindow());
  const target=standalone?'standalone':await tabToken(sender.tab!.id!);
  const available=standalone||m.workbenchAvailable===true;
  if(m.action==='prepare'||m.action==='pipeline'){
   const current=await currentCaptureOptions(target,m.action==='prepare'?'reverse':'quick',available),p=await prefs(),outputs=normalizeOutputs(m.outputs??current.outputs??p.quick.outputs);
   const inputs=generationInputMasks(current.inputs??p.quick.inputs,current.mode??p.quick.mode);
   if(!inputs.generationRecipeId)inputs.recipe=outputs.includes('reverse');
   if(current.inputs===undefined&&!current.characterId&&!p.quick.characterId)inputs.identity=false;
   let prompt=current.prompt;
   if(m.action==='pipeline'&&inputs.includePanelPrompt&&!available)prompt=((await workbench.get('draft')).draft as WorkbenchDraft|undefined)?.prompt;
   request={...current,kind:'generate',sourceId:'awaiting-capture',inputs,prompt};plan=await jobs.freezePreparation(request,outputs,m.action==='pipeline');
  }
  if(m.action==='reverse'||m.action==='quick'){const current=await currentCaptureOptions(target,m.action,available);const [cards,templates,p,creations]=await Promise.all([store.all('cards'),store.all('templates'),prefs(),store.all('creations')]);request={...current,kind:m.action,sourceId:'awaiting-capture'};frozen=makeSnapshot(request,cards,templates,p,creations);}
  if(request&&(m.action==='quick'||m.action==='pipeline'))await workbench.guardGeneration(request,m.action==='pipeline');
  const blob=m.dataUrl?blobFromDataUrl(m.dataUrl):await fetchImage(m.url);const id=await add(blob,m.name||'网页样片',m.url,sender.tab?.url,m.action!=='collect');if(m.action==='collect'){await store.mutate('assets',id,a=>({...a!,favorite:true}));await broadcast();}if(frozen){const snapshot={...frozen,sourceId:id,initialSourceId:id};await enqueueCurrent(m.action==='quick'?[request!]:[],()=>jobs.createCaptured({kind:m.action,sourceId:id},snapshot));}if(plan){for(const prep of plan.preparations){prep.snapshot.sourceId=id;prep.snapshot.initialSourceId=id;}if(plan.generation){plan.generation.sourceId=id;plan.generation.initialSourceId=id;}const expected=(await workbench.get('draft')).draft??{};const capturePlan=plan;const prepared=await enqueueCurrent(m.action==='pipeline'?[request!]:[],()=>jobs.prepare({...request!,sourceId:id},capturePlan.outputs,m.action==='pipeline',capturePlan),true);if(await drafts.bindPreparationJobs(id,prepared,expected))await broadcast();}return {sourceId:id};}
 case 'content.screenshot':{
  const tab=sender.tab;if(!tab?.id)throw new Error('找不到截图页面');const live=await chrome.tabs.get(tab.id);if(!live.active)throw new Error('请保持截图页面在前台');
  const r=m.rect;if(!r||![r.x,r.y,r.width,r.height,m.viewportWidth,m.viewportHeight].every(Number.isFinite)||r.width<8||r.height<8||r.x<0||r.y<0||r.x+r.width>m.viewportWidth+1||r.y+r.height>m.viewportHeight+1)throw new Error('截图选区无效');
  const screen=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});const bitmap=await createImageBitmap(blobFromDataUrl(screen));const sx=bitmap.width/m.viewportWidth,sy=bitmap.height/m.viewportHeight;const canvas=new OffscreenCanvas(Math.round(r.width*sx),Math.round(r.height*sy));canvas.getContext('2d')!.drawImage(bitmap,r.x*sx,r.y*sy,r.width*sx,r.height*sy,0,0,canvas.width,canvas.height);bitmap.close();return {sourceId:await add(await canvas.convertToBlob({type:'image/png'}),'网页截图',undefined,tab.url)};
 }
 case 'screenshot.start':{
  let tab=sender.tab;if(!tab||sender.url===studioURL()||tab.url?.startsWith('chrome-extension:')){const {studioSourceWindow}=await chrome.storage.session.get('studioSourceWindow');
    const sourceWindow=typeof studioSourceWindow==='number'?await chrome.windows.get(studioSourceWindow).catch(()=>undefined):undefined;
    const browser=sourceWindow??await chrome.windows.getLastFocused({windowTypes:['normal']});
    if(browser?.id!==undefined){[tab]=await chrome.tabs.query({active:true,windowId:browser.id});if(tab&&supportsOverlay(tab.url))await chrome.windows.update(browser.id,{focused:true});}}
  if(!tab?.id||!/^https?:/.test(tab.url??''))throw new Error('请在网页上点击插件图标，再使用截图选区');await sendOverlay(tab.id,{event:'screenshot'});return true;
 }
 case 'asset.saveDirectorReference':{
  if(!isTrustedAgentPage(sender)||!m.target||typeof m.target!=='object'||typeof m.id!=='string')
   throw Error('请从工作台的参考素材区保存图片');
  return directorImages.saveCurrent(m.target as DirectorReferenceTarget,m.id);
 }
 case 'asset.referenceLibrary.create':{
  if(!isTrustedAgentPage(sender))throw Error('请在独立工作台新建参考资产库');
  const name=otherReferenceName(m.name);
  const result=await savePrefs(current=>{
   const names=registeredReferenceCollections([...current.referenceLibraries??[],name]);
   if(names.length>100)throw Error('最多可建立 100 个参考资产库');
   return {...current,referenceLibraries:names};
  });await broadcast();return result.referenceLibraries;
 }
 case 'asset.add':{
  let collection:string|undefined;
  if(m.referenceLibrary!==undefined){
   if(m.setDraft!==false)throw Error('请在参考选图库内导入');
   const name=otherReferenceName(m.referenceLibrary);
   const standard=Object.values<string>(referenceAssetLibraries).includes(name)||name===modificationReferenceLibrary;
   if(standard)collection=name;
   else if(isTrustedAgentPage(sender))collection=referenceCollectionIndex((await prefs()).referenceLibraries).get(name);
   if(!collection)throw Error('该参考资产库尚未建立');
  }
  return {id:await add(blobFromDataUrl(m.dataUrl),m.name||'本地样片',undefined,undefined,m.setDraft!==false,collection)};
 }
 case assetRelationsOperation:{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台查看关联素材');
  const rows=await readAssetRelations(store,m.id);
  const overall=await categoryReverseHost.relatedOverall(m.id).catch(()=>[]);
  return [...rows,...overall].sort((a,b)=>b.occurredAt-a.occurredAt||a.related.id.localeCompare(b.related.id));
 }
 case 'asset.get':return readAssetImage(store,m.id,m.thumbnail?'thumbnail':
  m.thumbnail===false&&isTrustedAgentPage(sender)?'detail':'preview');
 case 'asset.colorSource':return readAssetImage(store,m.id,'color-source');
 case 'asset.download':return readAssetImage(store,m.id,'download');
 case 'draft.legacy.inspect':
 case 'draft.legacy.saveCopy':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台查看旧稿');
  return m.op==='draft.legacy.inspect'?legacyDraftCopy.inspect():drafts.serialize(()=>legacyDraftCopy.save(m.expectedDigest,m.expectedRevision,m.text));
 }
 case 'draft.reference.open':
 case 'draft.reference.close':{
  if(!sender.documentId||typeof m.id!=='string'||!/^[0-9a-f-]{36}$/i.test(m.id))throw Error('参考选择窗口无效');
  const key=referenceWindow(sender),current=referencePickers.get(key);
  if(m.op==='draft.reference.open')referencePickers.set(key,{documentId:sender.documentId,id:m.id});
  else if(current?.documentId===sender.documentId&&current.id===m.id)referencePickers.delete(key);
  return true;
 }
 case 'draft.save':{
  const validatePicker=m.referencePickerId===undefined?undefined:()=>checkPicker(sender,m.referencePickerId);
  validatePicker?.();
  const result=await drafts.save({sourceId:m.sourceId,prompt:m.prompt,promptEdited:m.promptEdited,promptSourceId:m.promptSourceId,inputs:m.inputs,outputs:m.outputs,preparationJobs:m.preparationJobs,storyboard:m.storyboard,batch:m.batch},m.expectedDraft,typeof m.expectedColorRevision==='string'?{expectedRevision:m.expectedColorRevision,apply:m.colorAction==='apply'}:undefined,m.expectedCharacter,m.specialistAdoption,m.expectedReferenceVersion,validatePicker);if(result.saved)await broadcast('draft');return result;}
 case 'asset.quickApply':{
  const ids=m.ids;
  if(!isTrustedAgentPage(sender)||!Array.isArray(ids)||!ids.length||ids.length>99||
     new Set(ids).size!==ids.length||ids.some((id:unknown)=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id)))
   throw Error('请选择 1–99 张图片');
  const state=await readWorkbenchState();
  if(m.expectedReferenceVersion!==undefined&&m.expectedReferenceVersion!==state.referenceDraftVersion)
   throw Error('工作台参考已更新，请重新核对后应用。');
  const {draft,count,destinations}=addQuickAssetReferences(state,ids);
  const result=await drafts.save(draft,state.draft,undefined,state.prefs.quick.characterId,undefined,state.referenceDraftVersion);
  if(!result.saved)throw Error('工作台草稿已变化，请重新应用。');
  await broadcast('draft');
  return {count,destinations};
 }
 case 'asset.recycleMany':{
  if(!isTrustedAgentPage(sender)||!Array.isArray(m.ids)||!m.ids.length||m.ids.length>100||
     new Set(m.ids).size!==m.ids.length||m.ids.some((id:unknown)=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id)))
   throw Error('请选择 1–100 张可删除的图片');
  const now=Date.now();
  await drafts.serialize(()=>store.write([...guardOrdinaryReferenceAssets(m.ids),
   ...m.ids.map((id:string)=>({table:'assets' as const,id,update:(row:AssetMeta|undefined)=>({...row!,deletedAt:now})}))]));
  await broadcast();return true;
 }
 case 'asset.update':{
  await drafts.serialize(()=>updateAssetMetadata(store,m.ids,m.patch));
  await broadcast();
  return true;
 }
 case 'asset.purge':{
  await drafts.serialize(async()=>{
   const draft=(await workbench.get('draft')).draft;
   await store.write(await prepareAssetPurge(store,m.id,{draft,prefs:await prefs()}));
  });
  await broadcast();return true;
 }
 case 'card.applySelection':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台选择人物卡');
  const {ids,expectedIds}=m;
  const validIds=(list:unknown):list is string[]=>Array.isArray(list)&&list.length<=99&&
   new Set(list).size===list.length&&list.every(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id));
  if(!validIds(ids)||!validIds(expectedIds))throw Error('人物卡选择无效');
  await drafts.serialize(async()=>{
   const stored=(await workbench.get('draft')).draft as WorkbenchDraft|undefined;
   const preferences=await prefs(),state={draft:stored??{},prefs:preferences};
   if(draftSignature(selectedWorkbenchCardIds(state))!==draftSignature(expectedIds))
    throw Error('其他窗口已修改人物卡，请重新打开后选择');
   const cards=new Map((await store.getMany('cards',ids)).map(card=>[card.id,card]));
   const guards:Parameters<typeof store.write>[0]=ids.map(id=>{
    const card=cards.get(id);
    if(!card||card.deletedAt)throw Error('所选人物卡已不可用，请重新选择');
    try{identitySnapshot(card);}catch(error){throw Error(card.name+'：'+(error as Error).message);}
    return {table:'cards',id,update:current=>{
     if(!current||current.deletedAt||current.updatedAt!==card.updatedAt)throw Error('人物卡已变化，请重新选择');
    }};
   });
   const [characterId='',...additionalCardIds]=ids,identity=ids.length>0;
   const inputs={...referenceInputs(state),identity,additionalCardIds:additionalCardIds.length?additionalCardIds:undefined};
   const quick={...preferences.quick,characterId,inputs:normalizeGenerationInputs({
    ...preferences.quick.inputs,identity,additionalCardIds:additionalCardIds.length?additionalCardIds:undefined,
   },preferences.quick.mode)};
   await workbench.setDraftIfCurrent({draft:savedDraftInputs(stored,inputs),prefs:{...preferences,quick},
    ...(characterId!==preferences.quick.characterId?{colorRevision:crypto.randomUUID()}:{}),
   },stored,preferences.quick.characterId,undefined,undefined,guards);
  });
  await broadcast('draft');
  return true;
 }
 case 'card.save':{
  const v=m.card;if(typeof v?.name!=='string'||!v.name.trim()||!Array.isArray(v.sourceIds)||v.sourceIds.length<1||v.sourceIds.length>5||new Set(v.sourceIds).size!==v.sourceIds.length||!v.sourceIds.includes(v.mainSourceId))throw new Error('请填写人物名称，上传1–5张照片并选择主参考');
  for(const id of v.sourceIds)if(!await store.get('images',id))throw new Error('源照片不存在');const old=v.id?await store.get('cards',v.id):undefined;
  if(v.referenceAssetIds!==undefined){const allowed=new Set([...v.sourceIds,...old?.versions.filter(x=>x.confirmed).map(x=>x.assetId)??[]]);if(!Array.isArray(v.referenceAssetIds)||v.referenceAssetIds.length>5||new Set(v.referenceAssetIds).size!==v.referenceAssetIds.length||v.referenceAssetIds.some((id:unknown)=>typeof id!=='string'||!allowed.has(id)))throw new Error('人物参考选择无效，请选择已保存原照或已确认三视图，最多5张');}
  let faceDesign:CharacterCard['faceDesign'];
  if(m.faceDesignAssetId!==undefined){
   if(v.id||v.sourceIds.length!==1||v.mainSourceId!==m.faceDesignAssetId)throw Error('选中的候选需作为新人物卡唯一主原照');
   const asset=await store.get('assets',v.mainSourceId);
   const creation=asset?.creationId&&await store.get('creations',asset.creationId);
   if(asset?.kind!=='result'||asset.deletedAt||!creation||creation.snapshot.preparation||creation.assetId!==asset.id)throw Error('这张候选作品已不可用，请重新选择');
   faceDesign=faceDesignSource(creation);
  }
  const c:CharacterCard={...(faceDesign?{faceDesign}:{}),id:old?.id??uid(),name:v.name.trim().slice(0,80),tags:Array.isArray(v.tags)?v.tags.filter((s:unknown)=>typeof s==='string').slice(0,20):[],description:String(v.description??'').slice(0,4000),sourceIds:v.sourceIds,mainSourceId:v.mainSourceId,versions:old?.versions??[],activeVersionId:old?.activeVersionId,referenceAssetIds:v.referenceAssetIds===undefined?old?.referenceAssetIds:[...v.referenceAssetIds],createdAt:old?.createdAt??Date.now(),updatedAt:Date.now()};const saved=await saveCharacterWithSources(store,c.id,c.sourceIds,current=>{
   if(m.expectedUpdatedAt!==undefined&&(!current||current.deletedAt||current.updatedAt!==m.expectedUpdatedAt))
    throw Error('人物卡已在其他窗口更新，请重新打开后再选用');
   const origin=c.faceDesign??current?.faceDesign;
   return {...c,...(origin&&c.sourceIds.includes(origin.assetId)?{faceDesign:origin}:{}),versions:current?.versions??[],activeVersionId:current?.activeVersionId,referenceAssetIds:v.referenceAssetIds===undefined?current?.referenceAssetIds:c.referenceAssetIds};
  });await broadcast();return saved;
 }
 case 'card.confirm':{
  const confirmed=await confirmCharacterVersion(store,m.id,m.versionId,m.expected);
  await broadcast();return confirmed;
 }
 case 'card.trash':{const c=await store.get('cards',m.id);if(c){c.deletedAt=m.restore?undefined:Date.now();await store.put('cards',c);const p=await prefs();if(!m.restore&&p.quick.characterId===c.id){p.quick.characterId='';await savePrefs(p);}}await broadcast();return true;}
 case 'template.checkSave':{
  if(!isTrustedAgentPage(sender))throw Error('请在独立工作台核对方案保存原号');
  return checkTemplateSave(store,m.key);
 }
 case 'template.exportText':{
  if(!isTrustedAgentPage(sender))throw Error('请在独立工作台导出文字配方');
  return textRecipeExport(await store.all('templates'));
 }
 case 'template.saveExact':
 case 'template.save':{
  const exact=m.op==='template.saveExact';
  if(exact&&!isTrustedAgentPage(sender))throw Error('请在独立工作台保存方案');
  try{
  if(exact){
   if(!validTemplateSaveKey(m.key)||!['generation','body'].includes(m.template?.kind)||
      (m.derivedFrom&&(m.template.id||Object.keys(m.derivedFrom).length!==4||m.derivedFrom.kind!==m.template.kind||typeof m.derivedFrom.id!=='string'||
        !Number.isSafeInteger(m.derivedFrom.version)||m.derivedFrom.version<1||!/^[a-f0-9]{64}$/.test(m.derivedFrom.digest)))||
      m.key.digest!==await templateSaveDigest(m.template,m.derivedFrom,m.clearPreparationRoutes===true))throw Error('方案保存身份或内容摘要不匹配');
   const prior=await checkTemplateSave(store,m.key);
   if(prior)return {state:'recorded',receipt:prior};
  }
  const v=m.template as Template;validateTemplate(v.photography?{...v,photography:undefined}:v);
  const moduleGuards=await checkCurrentPhotography(store,v),old=v.id?await store.get('templates',v.id):undefined;
  const t:Template={id:old?.id??uid(),kind:v.kind,name:v.name.trim().slice(0,80),category:String(v.category??'自定义').slice(0,60),description:String(v.description??'').slice(0,1000),instruction:v.instruction,preserve:v.preserve.map(String).slice(0,30),change:v.change.map(String).slice(0,30),variables:v.variables.map(x=>x.type!==undefined?structuredClone(x):({key:String(x.key).slice(0,80),required:!!x.required,defaultValue:String(x.defaultValue??'').slice(0,4000)})).slice(0,30),mode:v.mode,count:v.count,ratio:v.ratio,batch:v.batch??'variants',identityStrategy:v.identityStrategy,version:(old?.version??0)+1,sortOrder:old?.sortOrder??Date.now(),isDefault:!!v.isDefault,createdAt:old?.createdAt??Date.now(),updatedAt:Date.now()};
  if(v.coverAssetId!==undefined){
   if(typeof v.coverAssetId==='string'&&v.coverAssetId.trim()){
    const cover=await store.get('assets',v.coverAssetId.trim());
    if(!cover||cover.deletedAt||isClassifiedAsset(cover))throw Error('所选配方封面图片不可用');
    t.coverAssetId=cover.id;
   }
  }else if(old?.coverAssetId){
   t.coverAssetId=old.coverAssetId;
  }
  if(v.preparationRoutes!==undefined||m.clearPreparationRoutes===true){
   if(!isTrustedAgentPage(sender)||v.kind!=='generation'||m.clearPreparationRoutes===true&&v.preparationRoutes!==undefined)
    throw Error('请在独立工作台明确设置或清除加工模型绑定');
   if(v.preparationRoutes!==undefined)t.preparationRoutes=readPreparationRoutes(v.preparationRoutes);
  }else if(old?.preparationRoutes)t.preparationRoutes=old.preparationRoutes;
  if(v.photography)t.photography=structuredClone(v.photography);
  if(v.preserveFrom!==undefined){t.preserveFrom=normalizePreserveSelection(v.preserveFrom);t.preserve=[...t.preserveFrom.identity,...t.preserveFrom.reference];}
  if(old&&old.kind!==v.kind)throw new Error('方案类型已变化，请重新打开');
  if(t.kind==='generation'||t.kind==='body'){
   const guards=[...moduleGuards,...paletteGuards(t.photography?.modules)];
   const writes:Parameters<typeof store.write>[0]=[...guards,{table:'templates',id:t.id,update:(previous:Template|undefined)=>{
    if(v.id&&(!previous||previous.deletedAt||previous.version!==v.version))throw new Error(`这套${t.kind==='body'?'身材模板':'生图配方'}已在其他窗口更改，请重新打开或另存一套`);
    t.isDefault=previous?.isDefault??false;t.sortOrder=previous?.sortOrder??t.sortOrder;
    return t;
   }}];
   if(exact){
    const receipt=await writeTemplateSave(store,m.key,t,writes,m.derivedFrom);
    await broadcast().catch(()=>undefined);
    return {state:'recorded',receipt};
   }
   await store.write(writes);
   await broadcast();return t;
  }
  if(old?.isDefault&&!t.isDefault){const p=await prefs();if(t.kind==='reverse'&&p.quick.reverseTemplateId===t.id){p.quick.reverseTemplateId='';p.quick.variables={};}if(t.kind==='continue'&&p.defaultContinueId===t.id)p.defaultContinueId='';await savePrefs(p);}
  if(t.isDefault){for(const other of await store.all('templates'))if(other.kind===t.kind&&other.isDefault&&other.id!==t.id)await store.put('templates',{...other,isDefault:false});const p=await prefs();setDefaultTemplate(p,t);await savePrefs(p);}await store.put('templates',t);await broadcast();return t;
  }catch(error){
   if(exact)return {state:'rejected',reason:error instanceof Error?error.message:'方案保存事务未完成'};
   throw error;
  }
 }
 case 'template.default':{
  const t=await store.get('templates',m.id);if(!t||t.deletedAt)throw new Error('找不到方案');
  const guards=[...await checkCurrentPhotography(store,t),...paletteGuards(t.photography?.modules)];
  const siblings=[t,...(await store.all('templates')).filter(other=>other.id!==t.id&&other.kind===t.kind)];
  await store.write([...guards,...siblings.map(other=>({table:'templates' as const,id:other.id,update:(current:Template|undefined)=>{
   if(other.id===t.id&&(!current||current.deletedAt||current.version!==t.version))throw Error('方案已变化，请重新选择');
   return current&&{...current,isDefault:current.id===t.id};
  }}))]);
  const p=await prefs();setDefaultTemplate(p,t);await savePrefs(p);await broadcast();return true;
 }
 case 'template.move':{const list=(await store.all('templates')).filter(t=>!t.deletedAt).sort((a,b)=>a.sortOrder-b.sortOrder);const t=list.find(t=>t.id===m.id);if(!t)return false;const own=list.filter(x=>x.kind===t.kind);const i=own.findIndex(x=>x.id===t.id),to=i+(m.direction===-1?-1:1);if(to>=0&&to<own.length){[own[i],own[to]]=[own[to],own[i]];await store.write(own.map((value,sortOrder)=>({table:'templates',value:{...value,sortOrder}})));}await broadcast();return true;}
 case 'template.quickConfigure':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台应用快速配置');
  const choices=readQuickRecipeChanges(m.choices);
  await drafts.serialize(async()=>{
   const current=await workbench.get(['draft','prefs']);
   const before:WorkbenchDraft=current.draft??{};
   const preferences=preferencesWithDefaults(current.prefs);
   if(!m.expectedDraft||typeof m.expectedReferenceVersion!=='string'||draftSignature(before)!==draftSignature(m.expectedDraft)||
      choices.reverse&&preferences.quick.reverseTemplateId!==m.expectedReverse)throw Error('草稿或反推配方已变化，请重新打开快速配置');
   const inputs=normalizeGenerationInputs(before.inputs??preferences.quick.inputs,preferences.quick.mode);
   if(!before.inputs&&!preferences.quick.characterId)inputs.identity=false;
   const after={...before,inputs};
   const guards:Parameters<typeof store.write>[0]=[];
   let recipe:{id:string;version:number;digest:string}|undefined,newPrefs:Preferences|undefined;
   for(const kind of quickRecipeKinds){
    const choice=choices[kind];
    if(!choice)continue;
    const identity=choice.enabled||kind==='reverse'?choice.template:undefined;
    const template=identity?await store.get('templates',identity.id):undefined;
    if(identity&&(!template||template.deletedAt||template.version!==identity.version||template.kind!==kind))
     throw Error('配方版本已变化，请重新选择');
    if(template){
     validateTemplate(template.photography?{...template,photography:undefined}:template);
     guards.push({table:'templates',id:template.id,update:(row:Template|undefined)=>{
      if(draftSignature(row)!==draftSignature(template))throw Error('配方版本已变化，请重新选择');
     }});
    }
    if(kind==='generation'){
     if(template){
      inputs.generationRecipeId=template.id;
      inputs.recipe=true;
      guards.push(...await checkCurrentPhotography(store,template));
      const override=inputs.parameters?.find(block=>block.id==='photographic_color');
      if(override?.adoptedPalette)guards.push(adoptionGuard(override.adoptedPalette));
      else if(!override)guards.push(...paletteGuards(template.photography?.modules??[]));
      recipe={id:template.id,version:template.version,digest:await templateContentHash(template)};
     }else if(inputs.generationRecipeId){
      inputs.recipe=inputs.recipe&&inputs.includePanelPrompt===true;
      delete inputs.generationRecipeId;
      delete inputs.includePanelPrompt;
     }
    }else if(kind==='body'){
     if(template){
      inputs.bodyTemplateId=template.id;
      if(inputs.parameters?.some(block=>block.id==='female_body'))inputs.parameters=inputs.parameters.filter(block=>block.id!=='female_body');
     }else delete inputs.bodyTemplateId;
    }else{
     const outputs=normalizeOutputs(before.outputs??preferences.quick.outputs).filter(kind=>kind!=='reverse');
     after.outputs=choice.enabled?['reverse',...outputs]:outputs;
     if(template&&template.id!==preferences.quick.reverseTemplateId)newPrefs=cleanPrefs({...preferences,
      quick:{...preferences.quick,reverseTemplateId:template.id,variables:Object.fromEntries(template.variables.map(field=>[field.key,field.defaultValue]))}});
    }
   }
   const verified=await preparationDraftTarget();
   // Starting the ledger changes the reference token. Validate the original token before adopting a recipe.
   if(verified.referenceVersion!==m.expectedReferenceVersion||draftSignature(verified.draft)!==draftSignature(before))
    throw Error('草稿已变化，请重新打开快速配置');
   if(recipe)await workbench.start();
   const target=recipe?await preparationDraftTarget():verified;
   await workbench.set({draft:after,...(newPrefs?{prefs:newPrefs}:{})},guards,
    {draft:recipe?before:current.draft,character:verified.characterId,referenceVersion:target.referenceVersion},recipe,[],undefined,true);
  });
  await broadcast('draft');
  return true;
 }
 case 'template.adoptExact':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台确认方案');
  const target=m.identity;
  if(!target||!['generation','body'].includes(target.kind)||!Number.isSafeInteger(target.version)||!m.expectedDraft)throw Error('方案采用信息不完整');
  const draft=await drafts.serialize(async()=>{
   const current=await workbench.get(['draft','prefs']);
   const before:WorkbenchDraft=current.draft??{};
   if(draftSignature(before)!==draftSignature(m.expectedDraft))throw Error('草稿已变化，请重新核对');
   const template=await store.get('templates',target.id);
   if(!template||template.deletedAt||template.version!==target.version||template.kind!==target.kind)throw Error('方案版本已变化，请重新选择');
   const preferences=preferencesWithDefaults(current.prefs);
   const inputs=normalizeGenerationInputs(before.inputs??preferences.quick.inputs,preferences.quick.mode);
   if(!before.inputs&&!preferences.quick.characterId)inputs.identity=false;
   if(template.kind==='body'){
    if(inputs.parameters?.some(b=>b.id==='female_body'))throw Error('请先在原身材配置器核对并解除当前身材配置');
    inputs.bodyTemplateId=template.id;
   }else{
    inputs.generationRecipeId=template.id;
    inputs.recipe=true;
   }
   const after={...before,inputs};
   const guards:Parameters<typeof store.write>[0]=[{table:'templates',id:template.id,update:(row:Template|undefined)=>{
    if(!row||draftSignature(row)!==draftSignature(template))throw Error('方案版本已变化，请重新选择');
   }}];
   const override=inputs.parameters?.find(b=>b.id==='photographic_color');
   if(template.kind==='generation'){
    if(override?.adoptedPalette)guards.push(adoptionGuard(override.adoptedPalette));
    else guards.push(...paletteGuards(template.photography?.modules??[]));
   }
   await workbench.start();
   await workbench.set({draft:after},guards,{draft:before},template.kind==='generation'?{id:template.id,version:template.version,digest:await templateContentHash(template)}:undefined);
   return after;
  });
  await broadcast('draft');return draft;
 }
 case 'template.delete':{const t=await store.get('templates',m.id);if(t){t.deletedAt=Date.now();t.isDefault=false;await store.put('templates',t);const p=await prefs();const next=(await store.all('templates')).find(x=>x.kind===t.kind&&!x.deletedAt);if(p.quick.reverseTemplateId===t.id)p.quick.reverseTemplateId=next?.id??'';if(p.defaultContinueId===t.id)p.defaultContinueId=next?.id??'';if(p.quick.inputs?.bodyTemplateId===t.id)delete p.quick.inputs.bodyTemplateId;if(p.quick.inputs?.generationRecipeId===t.id){delete p.quick.inputs.generationRecipeId;p.quick.inputs.recipe=false;}await savePrefs(p);}await broadcast();return true;}
 case 'functionBindings.check':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台核对原设置');
  return readSettingsReceipt(workbench,m.operationId);
 }
 case 'functionBindings.undo':
 case 'functionBindings.save':{
  if(m.operationId!==undefined||m.op==='functionBindings.undo'){
   if(!isTrustedAgentPage(sender))throw Error('请从独立工作台确认设置');
   const base={operationId:m.operationId,expectedRevision:m.expectedRevision};
   const command=m.op==='functionBindings.undo'?{...base,undoOf:m.undoOf}:{...base,functionId:m.functionId,options:m.options};
   const receipt=await drafts.serialize(()=>changeFunctionSettings(workbench,command));
   await broadcast();return receipt;
  }
  const key:unknown=m.functionId;
  if(!isImageFunction(key))throw Error('未登记的生图功能');
  const options=m.options===null?null:strictImageOptions(m.options);
  const saved=await savePrefs(current=>{
   const before=current.functionDefaults??{revision:0,images:{}};
   if(before.revision!==m.expectedRevision)throw Error('功能绑定已更新，请重新核对');
   const images={...before.images};
   if(options)images[key]=options;else delete images[key];
   return {...current,functionDefaults:{revision:before.revision+1,images}};
  });
  await broadcast();return saved.functionDefaults;
 }
 case 'prefs.save':{
  const patch=m.prefs??{};
  if('functionDefaults' in patch)throw Error('请使用功能绑定设置');
  if('categoryRecipeOverrides' in patch)throw Error('请按分支保存分类反推配方');
  const p=await savePrefs(current=>({...current,...patch,
    ...(patch.preparationPrompts&&typeof patch.preparationPrompts==='object'&&!Array.isArray(patch.preparationPrompts)
      ?{preparationPrompts:{...current.preparationPrompts,...patch.preparationPrompts}}:{}),
    ...(patch.categoryReversePrompts?{categoryReversePrompts:{...current.categoryReversePrompts,...patch.categoryReversePrompts}}:{}),
    quick:{...current.quick,...patch.quick},panels:{...current.panels,...patch.panels},
  }));
  await broadcast();return p;
 }
 case 'categoryRecipe.save':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台编辑分类反推配方');
  const recipe=categoryRecipeById.get(m.id);
  const body=m.reset===true?recipe?.instruction:m.text;
  if(!recipe||typeof body!=='string'||!body.trim()||body.length>24000||
   !Number.isSafeInteger(m.expectedRevision)||m.expectedRevision<0)throw Error('分支配方正文或版本无效');
  const result=await savePrefs(current=>{
   const revision=current.categoryRecipeOverrides?.[recipe.id]?.revision??0;
   if(revision!==m.expectedRevision)throw Error('配方已在其他窗口修改，请重新打开后编辑');
   return {...current,categoryRecipeOverrides:{...current.categoryRecipeOverrides,[recipe.id]:{text:body,revision:revision+1}}};
  });
  await broadcast();
  return result.categoryRecipeOverrides![recipe.id];
 }
 case 'portraitLook.generationPreview':{
  if(m.schema!==1)throw Error('人像风格生成接口版本不可用');
  return drafts.serialize(async()=>(await planLookGeneration(workbench,m.request))?.preview??null);
 }
 case 'professionalReverse.preview':return drafts.serialize(()=>professionalReverse.preview({jobId:m.jobId,selected:m.selected}));
 case 'professionalReverse.apply':{
  const result=await drafts.serialize(()=>professionalReverse.confirm({jobId:m.jobId,selected:m.selected,token:m.token}));
  await broadcast();return result;
 }
 case 'storyboard.preview':return drafts.serialize(async()=>{
  await workbench.guardGeneration(m.request,false);
  return jobs.storyboardPreview(m.request);
 });
 case structureAnalysisStart:{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台输出画面结构分析');
  return startStructureAnalysis(store,jobs,await prefs(),m.request);
 }
 case 'job.create':{
  if(m.lookBinding!==undefined)return drafts.serialize(async()=>{
   const plan=await planLookGeneration(workbench,m.request);
   if(!plan||!same(plan.preview.binding,m.lookBinding))throw Error('生成预览已失效，请按当前工作台重新预览');
   return jobs.create(m.request,plan.snapshot,plan.guards);
  });
  return enqueueCurrent([m.request],()=>jobs.create(m.request));
 }
 case 'job.editMany':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台批量修改作品');
  return enqueueCurrent(Array.isArray(m.requests)?m.requests:[],()=>jobs.editMany(m.requests));
 }
 case 'job.continueMany':return enqueueCurrent(m.requests,()=>jobs.continueMany(m.requests));
 case 'job.previewPreparation':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台预检阶段路由');
  const target=await preparationDraftTarget();
  if(typeof m.expectedReferenceVersion==='string'&&(m.expectedReferenceVersion!==target.referenceVersion||target.draft.sourceId!==m.request.sourceId))
   throw Error('加工预览所属草稿已变化，请重新核对');
  return jobs.previewPreparation(m.request,normalizeOutputs(m.outputs),m.generateAfter===true,m.routing??{},m.registeredFlow);
 }
 case 'job.checkPreparation':{
  if(!isTrustedAgentPage(sender))throw Error('请从独立工作台核对原操作');
  const receipt=await jobs.preparationReceipt(m.operationId);
  return receipt?{operationId:receipt.operationId,previewDigest:receipt.previewDigest,jobIds:receipt.jobIds}:null;
 }
 case 'job.prepare':{
  const outputs=normalizeOutputs(m.outputs),generate=m.generateAfter===true;
  const requests=generate?[m.request]:[];
  if(m.routing!==undefined||m.previewDigest!==undefined||m.operationId!==undefined||m.registeredFlow!==undefined){
   if(!isTrustedAgentPage(sender))throw Error('请从独立工作台确认阶段路由');
   try{
    const review={routing:m.routing,previewDigest:m.previewDigest,operationId:m.operationId,
     ...(m.registeredFlow!==undefined?{registeredFlow:m.registeredFlow}:{})};
    const prepare=()=>jobs.prepare(m.request,outputs,generate,undefined,m.declaration,review);
    if(typeof m.expectedReferenceVersion!=='string')return await enqueueCurrent(requests,prepare,true);
    let origin:Awaited<ReturnType<typeof preparationDraftTarget>>|undefined;
    const confirm=async()=>{
     if(await jobs.preparationReceipt(m.operationId))return prepare();
     const target=await preparationDraftTarget();
     if(target.referenceVersion!==m.expectedReferenceVersion||target.characterId!==m.expectedCharacter||target.draft.sourceId!==m.request.sourceId)
      throw Error('加工确认所属草稿已变化，请重新核对');
     origin=target;
     return jobs.prepare(m.request,outputs,generate,undefined,m.declaration,review,undefined,[{table:'meta',id:lookDraftId,update:row=>{
      const current=row?.value as Ledger|undefined;
      if(current?referenceDraftVersion(current)!==target.referenceVersion:!target.referenceVersion.startsWith('legacy:'))
       throw Error('加工确认所属草稿已变化，请重新核对');
     }}]);
    };
    const prepared=await (requests.length?enqueueCurrent(requests,confirm,true):drafts.serialize(confirm));
    if(origin){
     try{
      if(await drafts.bindPreparationJobs(m.request.sourceId,prepared,origin.draft,origin.referenceVersion,origin.characterId))
       await broadcast();
     }catch(error){
      // The operation receipt already exists. A concurrent edit can refuse the optional draft attachment.
      console.warn('加工任务已记录，草稿引用未绑定',error instanceof Error?error.message:'草稿已变化');
     }
    }
    return prepared;
   }catch(error){
    if(m.registeredFlow!==undefined&&!(await jobs.preparationReceipt(m.operationId)))throw new PreparationRejected(error instanceof Error?error.message:'加工预检已失效');
    throw error;
   }
  }
  const expected=(await workbench.get('draft')).draft??{};
  const prepared=await enqueueCurrent(requests,()=>jobs.prepare(m.request,outputs,generate,undefined,m.declaration),true);
  if(await drafts.bindPreparationJobs(m.request.sourceId,prepared,expected))await broadcast();
  return prepared;
 }
 case 'job.regenerate':{
  const c=await store.get('creations',m.creationId);if(!c)throw new Error('找不到原作品');
  const snapshot=structuredClone(c.snapshot);
  if(snapshotArtNeedsApproval(snapshot))throw Error('需要重新确认艺术转译范围，请在工作台或「修改这张」里采用并提交');
  if(snapshot.storyboard)return jobs.create({kind:'generate',forceNew:true},{...snapshot,parentCreationId:c.id});
  if(snapshot.frozenLook)return jobs.create({kind:'generate',forceNew:true},snapshot);
  // Older reverse-then-generate jobs retained the unused generic recipe in their metadata.
  if(snapshot.template?.photography&&!snapshot.generationRecipe){
   const parent=await store.get('jobs',c.jobId);
   if(parent?.dependenciesResolved&&parent.dependencies?.some(d=>d.kind==='reverse'))delete snapshot.template.photography;
  }
  return jobs.create({kind:snapshot.preparation?.kind??'generate',forceNew:true},{...snapshot,count:1,batch:'variants',prompt:c.prompt,parentCreationId:c.id});
 }
 case 'job.cancel':await jobs.cancel(m.id,m.expectedAttempt);return true;
 case 'job.retry':await jobs.retry(m.id);return true;
 case 'job.checkSwitch':return jobs.checkSwitch(m.id,m.expectedAttempt,m.provider);
 case 'job.switchProvider':{
  const expected:WorkbenchDraft=(await workbench.get('draft')).draft??{};const replacements=await jobs.switchProvider(m.id,m.provider,m.expectedAttempt).catch(async error=>{
   if(m.expectedAttempt!==undefined&&(await jobs.checkSwitch(m.id,m.expectedAttempt,m.provider)).state==='unknown')
    throw new SwitchNotCommitted(error instanceof Error?error.message:'本次换通道未提交');
   throw error;
  });
  const bound=replacements.filter(job=>(job.kind==='decompose'||job.kind==='white'||job.kind==='sketch')&&job.retryOf===m.id&&expected.preparationJobs?.[job.kind]===m.id);
  if(bound.length&&expected.sourceId&&await drafts.bindPreparationJobs(expected.sourceId,bound,expected))await broadcast();
  return replacements;
 }
 case 'job.reconcile':await jobs.reconcile(m.id,m.expectedAttempt);return true;
 case 'job.hide':{await store.mutate('jobs',m.id,j=>{if(!j)throw new Error('找不到任务');return {...j,hidden:!j.hidden};});await broadcast();return true;}
 case 'backup.export':{const bytes=await exportBackup(store,await prefs(),m.scope);return transfers.begin(bytes.length,bytes);}
 case 'backup.uploadBegin':return transfers.begin(m.size);
 case 'backup.uploadChunk':return transfers.upload(m.token,m.offset,m.data);
 case 'backup.downloadChunk':return transfers.download(m.token,m.offset);
 case 'backup.release':transfers.release(m.token);return true;
 case 'backup.inspect':{const r=await readBackup(transfers.completed(m.token));return {assets:r.manifest.assets.length,cards:r.manifest.cards.length,templates:r.manifest.templates.length,jobs:r.manifest.jobs.length,hasLookDraft:!!r.manifest.portraitLookDraft,lookDraftRestoreBlockedReason:r.manifest.portraitLookDraft?await workbench.restoreBlockedReason():undefined};}
 case 'backup.import':{if((await store.all('jobs')).some(j=>ACTIVE_STATUSES.has(j.status)))throw new Error('请等待当前任务结束，再导入备份');const r=await drafts.serialize(async()=>{
   if(m.restoreLookDraft){const reason=await workbench.restoreBlockedReason();if(reason)throw Error(reason);}
   return importBackup(store,transfers.completed(m.token),m.policy,m.restoreLookDraft===true);
  });if(m.restorePreferences)await savePrefs(r.prefs);transfers.release(m.token);await broadcast();return r.counts;}
 case 'diagnostics':{if(!(await prefs()).maintenance)throw new Error('请先启用本机维护模式');return {schema:1,extensionVersion:chrome.runtime.getManifest().version,webQueue:await web.diagnostics(),connection:await native.status().catch(()=>({connected:false})),native:await native.request('diagnostics').catch(()=>({unavailable:true})),counts:{assets:(await store.all('assets')).length,cards:(await store.all('cards')).length,jobs:(await store.all('jobs')).length}};}
 default:throw new Error('不支持的操作');
 }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(m?.portraitStudio!==1||!m.op)return;
 void handler(m,sender).then(data=>reply({ok:true,data}),error=>{
  if(error instanceof SeriesDependencyError||error instanceof CreationRestoreError||error instanceof ArchivedReferencesError||error instanceof CategoryOperationRejected||error instanceof PreparationRejected||error instanceof SwitchNotCommitted){
   reply({ok:false,error:error.message,errorCode:error.code});
  }else{
   reply({ok:false,error:String(error?.message??error)});
  }
 });
 return true;
});
