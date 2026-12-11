import {assertStoryboardEdit,readStoryboardPlan} from '../shared/storyboard';
import {draftSignature} from '../shared/draft-comparison';
import {parseVisualResult} from '../shared/visual-analysis';
import type {GenerationInputs,Job,WorkbenchDraft as Draft} from '../shared/types';
import {normalizeGenerationInputs,normalizeOutputs,normalizePreparationJobs} from '../shared/preparation';
import {SCENE_ID,reconcileSceneHosts} from '../shared/scene-styling';
import {adoptEffectScene,readEffectSceneSelection,VISUAL_EFFECTS_ID,type EffectSceneSelection} from '../shared/visual-effects';

import type {Store} from './store';
type DraftGuards=Parameters<Store['write']>[0];

type StorageArea={
 get:(key:string)=>Promise<Record<string,any>>;
 set:(value:Record<string,unknown>)=>Promise<unknown>;
 setDraftIfCurrent?:(patch:{draft:Draft;colorRevision?:string},draft:Draft|undefined,character?:string,referenceVersion?:string,validatePicker?:()=>void,guards?:DraftGuards)=>Promise<void|string>;
};
type SpecialistAdoption={kind:'scene'}|{kind:'sceneEffect';selection:EffectSceneSelection};

function readSpecialistAdoption(value:unknown):SpecialistAdoption|undefined{
 if(value===undefined)return;
 const item=value as Partial<{kind:string;selection:unknown}>|null;
 if(item?.kind==='scene')return {kind:'scene'};
 if(item?.kind==='sceneEffect')return {kind:'sceneEffect',selection:readEffectSceneSelection(item.selection)};
 throw Error('专业参数采用无效');
}

function applySceneReference(current:Draft,next:Draft,adoption?:SpecialistAdoption){
 const previous=current.inputs?.parameters??[], incoming=next.inputs?.parameters??[];
 const oldScene=previous.find(b=>b.id===SCENE_ID);
 const scene=incoming.find(b=>b.id===SCENE_ID);
 const effect=incoming.find(b=>b.id===VISUAL_EFFECTS_ID);
 const oldEffect=previous.find(b=>b.id===VISUAL_EFFECTS_ID);
 if(adoption?.kind==='scene'){
  if(!scene?.scene)throw Error('请先采用有效的场景参数');
  const adopted={...scene,scene:reconcileSceneHosts(scene.scene,oldScene?.scene)};
  next.inputs!.parameters=incoming.map(b=>b===scene?adopted:b);
 }else if(adoption?.kind==='sceneEffect'){
  if(!scene?.scene||!effect||draftSignature(scene)!==draftSignature(oldScene))throw Error('请重新确认当前采用的场景');
  const adopted={...scene,scene:reconcileSceneHosts(scene.scene,oldScene?.scene)};
  const bound=adoptEffectScene(effect,adopted.scene,adoption.selection);
  next.inputs!.parameters=incoming.map(b=>b===scene?adopted:b===effect?bound:b);
 }else if(scene?.scene?.hostInstances!==undefined&&draftSignature(scene)!==draftSignature(oldScene)){
  throw Error('请在场景配置器明确采用场景物件');
 }
 if(adoption?.kind!=='sceneEffect'&&effect?.effectSceneBinding&&draftSignature(effect)!==draftSignature(oldEffect))
  throw Error('请在视觉特效配置器明确采用场景绑定');
}
const normalize=(d:Draft|undefined):Draft=>({...(d?.promptEdited===true?{promptEdited:true}:{}),...(d?.storyboard===undefined?{}:{storyboard:readStoryboardPlan(d.storyboard)}),...(d?.batch==='series'||d?.batch==='variants'?{batch:d.batch}:{}),sourceId:typeof d?.sourceId==='string'&&d.sourceId?d.sourceId:undefined,prompt:typeof d?.prompt==='string'?d.prompt.slice(0,48000):undefined,...(typeof d?.promptSourceId==='string'&&d.promptSourceId?{promptSourceId:d.promptSourceId}:{}),...(d?.inputs===undefined?{}:{inputs:normalizeGenerationInputs(d.inputs)}),...(d?.outputs===undefined?{}:{outputs:normalizeOutputs(d.outputs)}),...(d?.preparationJobs===undefined?{}:{preparationJobs:normalizePreparationJobs(d.preparationJobs)})});
export function copyableLegacyDraft(value:unknown):value is Draft {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return false;
 const d=value as Draft;
 try{
  if(d.inputs!==undefined)normalizeGenerationInputs(d.inputs);
  if(d.outputs!==undefined)normalizeOutputs(d.outputs);
  if(d.preparationJobs!==undefined)normalizePreparationJobs(d.preparationJobs);
  if(d.storyboard!==undefined)readStoryboardPlan(d.storyboard);
 }catch{return false;}
 return compatibleDraftFields(d);
}

function compatibleDraftFields(d:Draft){
 return (d.batch===undefined||d.batch==='variants'||d.batch==='series')&&
  (d.promptEdited===undefined||d.promptEdited===true)&&
  [d.sourceId,d.promptSourceId].every(id=>id===undefined||typeof id==='string')&&
  (!Object.hasOwn(d,'prompt')||typeof d.prompt==='string'||d.prompt===undefined);
}

const draftFields=new Set(['promptEdited','storyboard','batch','sourceId','prompt','promptSourceId','inputs','outputs','preparationJobs']);
const optionalInputLists=new Set(['inputs.parameters','inputs.extraSourceIds','inputs.extraWhiteIds',
 'inputs.extraDecomposeIds','inputs.additionalCardIds','inputs.otherReferences']);
const readonlyLegacy='原草稿含当前版本无法无损编辑的字段，已保留原件，仅可另存兼容副本';
function plain(value:unknown):value is Record<string,unknown>{
 return value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
}
// Keep the stored representation of unedited fields, including omitted masks.
// If an edited branch contains data the old normalizer cannot interpret, fail closed.
function editLegacyFields(raw:unknown,before:unknown,after:unknown,path=''):unknown {
 if(draftSignature(before)===draftSignature(after))return raw;
 if(plain(raw)&&plain(before)&&plain(after)){
  const result:Record<string,unknown>={...raw};
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
   if(draftSignature(before[key])===draftSignature(after[key]))continue;
   const value=editLegacyFields(raw[key],before[key],after[key],path?path+'.'+key:key);
   if(value===undefined)delete result[key];else result[key]=value;
  }
  return result;
 }
 // These validated lists are omitted by the editor when empty. Turning an empty list into a
 // selected list is lossless, while unknown fields and nonempty legacy arrays still need protection.
 if(before===undefined&&Array.isArray(raw)&&raw.length===0&&Array.isArray(after)&&optionalInputLists.has(path))return after;
 if(raw!==undefined&&draftSignature(raw)!==draftSignature(before))throw Error(readonlyLegacy);
 return after;
}
export function savedDraft(stored:Draft|undefined,next:Draft):Draft {
 if(stored===undefined)return next;
 if(!copyableLegacyDraft(stored)||Object.keys(stored).some(key=>!draftFields.has(key)))throw Error(readonlyLegacy);
 return editLegacyFields(stored,normalize(stored),next) as Draft;
}

export function savedDraftInputs(stored:Draft|undefined,inputs:GenerationInputs):Draft {
 return savedDraft(stored,{...normalize(stored),inputs});
}
export class DraftStore{
 private pending:Promise<unknown>=Promise.resolve();
 constructor(private storage:StorageArea){}
 serialize<T>(work:()=>Promise<T>):Promise<T>{
  const result=this.pending.then(work);
  this.pending=result.catch(()=>{});
  return result;
 }
 restoreExact(previous:Draft,expected:Draft,character:string,check:()=>void){
  return this.serialize(async()=>{
   check();
   const live=(await this.storage.get('draft')).draft as Draft|undefined;
   const prefs=(await this.storage.get('prefs')).prefs;
   if(draftSignature(live)!==draftSignature(expected)||(prefs?.quick?.characterId??'')!==character)
    throw Error('草稿已变化，无法安全撤销');
   if(!compatibleDraftFields(previous))throw Error(readonlyLegacy);
   assertStoryboardEdit(expected.storyboard,previous.storyboard);
   const paletteBlock=(draft:Draft)=>draft.inputs?.parameters?.find(block=>block.id==='photographic_color');
   const changed=expected.sourceId!==previous.sourceId||draftSignature(paletteBlock(expected))!==draftSignature(paletteBlock(previous));
   const patch={draft:previous,...(changed?{colorRevision:crypto.randomUUID()}:{})};
   if(this.storage.setDraftIfCurrent)await this.storage.setDraftIfCurrent(patch,live,character,undefined,check);
   else{check();await this.storage.set(patch);}
  });
 }
 save(value:Draft,expected?:Draft,color?:{expectedRevision:string;apply:boolean},expectedCharacter?:string,specialistAdoption?:unknown,expectedReferenceVersion?:string,validatePicker?:()=>void,guards?:DraftGuards,options?:{keepIndependentPreparation?:true}){
  return this.serialize(async()=>{
   validatePicker?.();
   if(expectedReferenceVersion!==undefined&&(!expected||typeof expectedReferenceVersion!=='string'||!this.storage.setDraftIfCurrent))
    throw Error('参考选择缺少原草稿，请重新打开选择窗口');
   if(expectedCharacter!==undefined&&expectedCharacter!==((await this.storage.get('prefs')).prefs?.quick?.characterId??''))throw Error('当前人物已切换，请重新预览');
   const storedRevision=(await this.storage.get('colorRevision')).colorRevision;
   const colorRevision=typeof storedRevision==='string'?storedRevision:'';
   const stored=(await this.storage.get('draft')).draft as Draft|undefined;
   if(typeof value.prompt==='string'&&value.prompt.length>48000)throw Error('草稿正文超过 48,000 字符，原件已保留');
   const current=normalize(stored),next=normalize(value),adoption=readSpecialistAdoption(specialistAdoption);
   if(!compatibleDraftFields(value))throw Error(readonlyLegacy);
   if(stored&&!Object.hasOwn(stored,'prompt')&&next.prompt===''&&!value.promptEdited)delete next.prompt;
   if(adoption&&expected===undefined)throw Error('草稿版本缺失，请重新打开专业配置');
   if(color&&colorRevision!==color.expectedRevision)return {saved:false,draft:current,colorRevision};
   if(expectedReferenceVersion===undefined&&!adoption&&!color&&!guards?.length&&draftSignature(current)===draftSignature(next))return {saved:true,draft:stored??current,colorRevision};
   if(expected!==undefined){const base=normalize(expected);if((current.sourceId??'')!==(base.sourceId??'')||(current.prompt??'')!==(base.prompt??'')||current.promptEdited!==base.promptEdited||(current.promptSourceId??'')!==(base.promptSourceId??'')||draftSignature(current.inputs)!==draftSignature(base.inputs)||draftSignature(current.outputs)!==draftSignature(base.outputs)||draftSignature(current.preparationJobs)!==draftSignature(base.preparationJobs)||draftSignature(current.storyboard)!==draftSignature(base.storyboard)||current.batch!==base.batch)return {saved:false,draft:current,colorRevision};}
   if(expected===undefined&&value.storyboard===undefined)next.storyboard=current.storyboard;
   if(expected===undefined&&value.batch===undefined)next.batch=current.batch;
   assertStoryboardEdit(current.storyboard,next.storyboard);
   const sourceChanged=current.sourceId!==next.sourceId;
   if(!sourceChanged&&Object.keys(value).every(key=>key==='sourceId'))return {saved:true,draft:stored??current,colorRevision};
   if(!sourceChanged&&value.promptEdited===undefined&&current.promptEdited)next.promptEdited=true;
   if(sourceChanged)delete next.promptEdited;
   if(value.prompt===undefined&&(!sourceChanged||!current.promptSourceId)){next.prompt=current.prompt;next.promptSourceId=current.promptSourceId;}
   if(next.promptSourceId&&next.promptSourceId!==next.sourceId){delete next.prompt;delete next.promptSourceId;}
   if(sourceChanged){
    delete next.preparationJobs;
    const extras=next.inputs?.extraSourceIds;
    next.inputs??=current.inputs;if(next.inputs&&!extras)delete next.inputs.extraSourceIds;next.outputs??=current.outputs;
    // A newly attached first sample can coexist with independently selected references.
    const keepIndependent=options?.keepIndependentPreparation&&
     !current.sourceId&&!Object.keys(current.preparationJobs??{}).length;
    if(next.inputs&&!keepIndependent){delete next.inputs.extraDecomposeIds;delete next.inputs.extraWhiteIds;delete next.inputs.decomposeId;delete next.inputs.whiteId;delete next.inputs.sketchId;delete next.inputs.sketch;next.inputs.decompose=false;next.inputs.white=false;}
   }
   applySceneReference(current,next,adoption);
   const block=(draft:Draft)=>draft.inputs?.parameters?.find(b=>b.id==='photographic_color');
   const changed=sourceChanged||color?.apply||draftSignature(block(current))!==draftSignature(block(next));
   const revision=changed?crypto.randomUUID():colorRevision;
   const persisted=savedDraft(stored,next);
   const patch={draft:persisted,...(changed?{colorRevision:revision}:{})};
   let referenceDraftVersion:void|string=undefined;
   if(this.storage.setDraftIfCurrent)referenceDraftVersion=await this.storage.setDraftIfCurrent(patch,stored,expectedCharacter,expectedReferenceVersion,validatePicker,guards);
   else await this.storage.set(patch);
   return {saved:true,draft:persisted,colorRevision:revision,...(expectedReferenceVersion!==undefined&&referenceDraftVersion?{referenceDraftVersion}:{})};
  });
 }
 async bindPreparationJobs(sourceId:string,jobs:Pick<Job,'id'|'kind'|'snapshot'>[],expected:Draft,referenceVersion?:string,characterId?:string):Promise<boolean>{
  if(expected.sourceId!==sourceId)return false;
  const preparationJobs={...normalizePreparationJobs(expected.preparationJobs)};let matched=false;
  for(const job of jobs)if((job.kind==='decompose'||job.kind==='white'||job.kind==='sketch')&&job.snapshot.sourceId===sourceId){preparationJobs[job.kind]=job.id;matched=true;}
  if(!matched)return false;
  return (await this.save({...expected,preparationJobs},expected,undefined,characterId,undefined,referenceVersion)).saved;
 }
}

export function historicalVisualJob(job:Job):Job{
 if(job.snapshot.reverseMode||job.snapshot.professionalReverse||!job.reversePrompt||job.analysis)return job;
 const result=parseVisualResult(job.reversePrompt);
 return result?{...job,reversePrompt:result.prompt,analysis:result.analysis}:job;
}
