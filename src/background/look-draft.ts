import {guardOrdinaryReferenceAssets} from './asset-access';
import {categoryReferenceGuards,type CategoryImageMeta} from './category-reverse-actions';
import type {Store} from './store';
import {effective,type Choice} from '../shared/configurator';
import type {SavedParameters} from '../shared/parameter-catalog';
import {readOwners,recoverChoice} from './look-owners';
import {preferencesWithDefaults} from './preferences';
import {referenceCollectionName} from '../shared/asset-collections';
import {referenceAssetLibraries} from '../shared/preparation';
import {referenceSlots,referenceIdsForSlot} from '../shared/workbench-reference';
import {draftSignature} from '../shared/draft-comparison';
import type {CreateRequest,Preferences,WorkbenchDraft} from '../shared/types';
import type {Context,Inspection,Operation,Origin,Outcome,Owner,Receipt} from '../shared/portrait-look';
import type {ParameterBlock} from '../shared/parameter-blocks';

export const lookDraftId='portraitLook:workbench:v2';
export function referenceDraftVersion(ledger:Ledger|undefined,legacyRevision?:string){
 return ledger?JSON.stringify([ledger.creationKey,ledger.epoch,ledger.revision]):'legacy:'+(legacyRevision??'');
}
export const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
export type LocalValues={draft:WorkbenchDraft; prefs:Preferences; colorRevision:string;
 firstReferenceRatioDefault?:{previous:Preferences['quick']['ratio']}};
export interface OwnerPatch {owner:Owner; before:ParameterBlock|null; after:ParameterBlock|null}
export interface Entry {
 confirmed:Pick<Inspection,'full'|'short'|'attachments'>&{basis:string;ratio:Inspection['taskRatio'];ownerRefs:Context['owners']};
 receipt:Receipt; patches:OwnerPatch[]; ratioBefore?:Preferences['quick']['ratio'];
 ownerVersions:string; contextEpoch:string;
}
const workerEpoch=crypto.randomUUID();
interface Intent {creationKey:string;requestId:string;action:Operation['action'];signature:string;worker:string}
export interface Ledger extends LocalValues {
 schema:2; creationKey:string; revision:number; epoch:string; promptEditRevision?:number;
 adoptedRecipe?:{id:string;version:number;digest:string;generation:number};
 // Revision watermark permits conservative reads after older writers update the ledger.
 paragraphSourceWrites?:{revision:number;lighting:number;camera_variation:number};
 additionalParagraphSourceWrites?:{revision:number;owners:Record<string,number>};
 paragraphAdvice?:{owner:string;field:string;instanceId?:string;optionId:string;operationId:string;receiptKey:string;planId:string;planRevision:number;generation:number}[];
 journal:Entry[]; pending:Intent[]; results:{signature:string;outcome:Outcome}[];
 keys:Record<string,{generation:string; origin:Origin|null; owner:Owner}>;
}
const paragraphOwners=['lighting','camera_variation'] as const;
export type ParagraphOwner=string;
export function paragraphSourceRevision(ledger:Ledger,owner:ParagraphOwner){
  const writes=ledger.paragraphSourceWrites;
  if(writes?.revision!==ledger.revision)return ledger.revision;
  const generation=owner==='lighting'||owner==='camera_variation'?writes[owner]:ledger.additionalParagraphSourceWrites?.revision===ledger.revision?ledger.additionalParagraphSourceWrites.owners[owner]:undefined;
  return typeof generation==='number'&&Number.isSafeInteger(generation)&&generation>=0&&generation<=ledger.revision?generation:ledger.revision;
}
// Called on the candidate ledger before committing a change to the authoritative workbench.
export function advanceLedgerRevision(old:Ledger,next:Ledger,reassigned:readonly Owner[]=[]){
  next.revision=old.revision+1;
  const switched=old.creationKey!==next.creationKey||old.epoch!==next.epoch||
    old.draft.sourceId!==next.draft.sourceId||old.prefs.quick.characterId!==next.prefs.quick.characterId;
  if(switched||old.draft.inputs?.generationRecipeId!==next.draft.inputs?.generationRecipeId)delete next.adoptedRecipe;
  const writes:NonNullable<Ledger['paragraphSourceWrites']>={revision:next.revision,lighting:0,camera_variation:0};
  const others=new Map<string,number>();
  const owners=new Set<string>([...paragraphOwners,...effectiveBlocks(old).map(b=>b.id),...effectiveBlocks(next).map(b=>b.id),...Object.keys(old.additionalParagraphSourceWrites?.owners??{})]);
  for(const owner of owners){
    const block=(state:Ledger)=>state.draft.inputs?.parameters?.find(item=>item.id===owner);
    const generation=switched||reassigned.some(id=>id===owner)||!same(block(old),block(next))?next.revision:paragraphSourceRevision(old,owner);
    if(owner==='lighting'||owner==='camera_variation')writes[owner]=generation;
    else others.set(owner,generation);
  }
  if(others.size)next.additionalParagraphSourceWrites={revision:next.revision,owners:Object.fromEntries(others)};
  next.paragraphSourceWrites=writes;
  if(next.paragraphAdvice){
   const keep=next.paragraphAdvice.filter(a=>!switched&&a.generation===paragraphSourceRevision(next,a.owner));
   if(keep.length)next.paragraphAdvice=keep;else delete next.paragraphAdvice;
  }
}
type Legacy={get(key:string|string[]):Promise<Record<string,any>>;set(values:Record<string,unknown>):Promise<unknown>};
export function effectiveBlocks(value:LocalValues){
 return (value.draft.inputs??value.prefs.quick.inputs)?.parameters??[];
}
export function fieldValue(choice:Choice,values:Record<string,string[]>,variable:string){
 return [values[variable]??[],choice.custom_values[variable]??null,choice.colors?.[variable]??null];
}
export function storedOutcome(s:Ledger,op:Pick<Operation,'creationKey'|'requestId'>){
 return s.results.find(r=>r.outcome.creationKey===op.creationKey&&r.outcome.requestId===op.requestId);
}
// A reference already present in one slot is still a new attachment in a different slot.
function changedReferenceDestinations(before:WorkbenchDraft|undefined,after:WorkbenchDraft,fromPicker:boolean){
 const additions=new Map<string,Set<string|undefined>>();
 function compare(previous:(string|undefined)[],next:(string|undefined)[],collection?:string){
  for(const id of next){
   if(!id||previous.includes(id))continue;
   if(!additions.has(id))additions.set(id,new Set());
   additions.get(id)!.add(collection);
  }
 }
 compare([before?.sourceId],[after.sourceId]);
 compare(before?.inputs?.extraSourceIds??[],after.inputs?.extraSourceIds??[]);
 for(const slot of referenceSlots){
  if(!after.inputs)continue;
  const prior=before?.inputs,enable=fromPicker&&after.inputs[slot]&&!prior?.[slot];
  compare(prior&&!enable?referenceIdsForSlot(prior,slot):[],referenceIdsForSlot(after.inputs,slot),referenceAssetLibraries[slot]);
 }
 for(const group of after.inputs?.otherReferences??[]){
  const former=before?.inputs?.otherReferences?.find(item=>item.name===group.name);
  compare(group.enabled&&!former?.enabled?[]:former?.assetIds??[],group.assetIds,referenceCollectionName(group.name));
 }
 // A previous binding can also be selected again to enable sending from the ordinary picker.
 if(fromPicker&&after.inputs?.source&&!before?.inputs?.source)compare([],[after.sourceId,...after.inputs.extraSourceIds??[]]);
 return additions;
}
// All extension windows use the background writer. Existing profiles migrate on first B use.
export class LookDraft {
 constructor(readonly db:Store,private legacy:Legacy,private readonly worker=workerEpoch){}
 async current(){return (await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;}
 async restoreBlockedReason():Promise<string|undefined>{
  if(await this.current())return '已有权威草稿，无法覆盖。请在空资料中恢复';
  if(Object.values((await this.legacy.get('draft')).draft??{}).some(Boolean))return '恢复人像风格草稿需要空工作台';
 }
 async recover(){
  const s=await this.current();if(!s?.pending?.some(p=>p.worker!==this.worker))return s;
  return (await this.db.mutate('meta',lookDraftId,row=>{
   const state=row!.value as Ledger;
   for(const p of state.pending.filter(p=>p.worker!==this.worker)){
    state.results.push({signature:p.signature,outcome:{creationKey:p.creationKey,requestId:p.requestId,state:'expired',
     reason:{code:'STALE_PLAN',message:'上次工作进程已停止，该操作未提交，请重新预览',keys:[]}}});
   }
   state.pending=state.pending.filter(p=>p.worker===this.worker);return row!;
  })).value as Ledger;
 }
 async initialLedger():Promise<Ledger>{
  const old=await this.legacy.get(['draft','prefs','colorRevision','firstReferenceRatioDefault']);
  const seed:Ledger={schema:2,creationKey:crypto.randomUUID(),epoch:crypto.randomUUID(),revision:0,
   prefs:preferencesWithDefaults(old.prefs),draft:old.draft??{},colorRevision:old.colorRevision??'',journal:[],pending:[],results:[],keys:{},
   ...(old.firstReferenceRatioDefault?{firstReferenceRatioDefault:old.firstReferenceRatioDefault}:{})};
  return seed;
 }
 async applyFirstReferenceRatioDefault(){
  const current=await this.get(['prefs','firstReferenceRatioDefault']);
  if(current.firstReferenceRatioDefault)return;
  const prefs=current.prefs as Preferences|undefined;
  const previous=prefs?.quick?.ratio??'auto';
  await this.set({firstReferenceRatioDefault:{previous},
   ...(prefs?.quick&&previous!=='auto'?{prefs:{...prefs,quick:{...prefs.quick,ratio:'auto'}}}:{})});
 }
 async start(){
  const existing=await this.recover();if(existing)return existing;
  const seed=await this.initialLedger();
  return (await this.db.mutate('meta',lookDraftId,row=>row??{id:lookDraftId,value:seed})).value as Ledger;
 }
 // A terminal negative receipt occupies the same request key as a normal dispatch.
 // register and settlement both compare and change the ledger in a readwrite transaction.
 async settleMissing(creationKey:string,requestId:string):Promise<Outcome>{
  const base={creationKey,requestId};
  let outcome:Outcome={...base,state:'blocked',reason:{code:'STALE_CONTEXT',message:'当前资料无法确认该创作的原操作',keys:[]}};
  await this.db.write([{table:'meta',id:lookDraftId,update:row=>{
   const state=row?.value as Ledger|undefined;if(!state)return;
   const previous=storedOutcome(state,base);
   if(previous){outcome=previous.outcome;return;}
   if(state.creationKey!==creationKey)return;
   if(state.pending?.some(p=>p.creationKey===creationKey&&p.requestId===requestId)){
    outcome={...base,state:'unknown',pending:true,reason:{code:'RESULT_UNKNOWN',message:'后台已登记原操作，请稍后核对',keys:[]}};return;
   }
   outcome={...base,state:'expired',reason:{code:'REQUEST_NOT_RECEIVED',message:'原请求未登记，编号已封存。可以重新预览并采用。',keys:[]}};
   state.results.push({signature:'not-received',outcome});return row;
  }}]);
  return outcome;
 }
 async register(op:Operation,signature:string){
  await this.start();
  let claimed=false;
  const row=await this.db.mutate('meta',lookDraftId,row=>{
   const state=row!.value as Ledger;state.pending??=[];
   if(!storedOutcome(state,op)&&!state.pending.some(p=>p.requestId===op.requestId&&p.creationKey===op.creationKey)){
    state.pending.push({worker:this.worker,signature,action:op.action,creationKey:op.creationKey,requestId:op.requestId});claimed=true;
   }
   return row!;
  });
  return {state:row.value as Ledger,claimed};
 }
 async get(keys:string|string[]):Promise<Record<string,any>>{
  const s=await this.current();if(!s)return this.legacy.get(keys);
  return Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,s[k as keyof LocalValues]]));
 }
 async setDraftIfCurrent(patch:Partial<LocalValues>,draft:WorkbenchDraft|undefined,character?:string,referenceVersion?:string,validatePicker?:()=>void,guards:Parameters<Store['write']>[0]=[]){
  const changes=patch.draft?changedReferenceDestinations(draft,patch.draft,referenceVersion!==undefined):new Map<string,Set<string|undefined>>();
  const refs=[...changes.keys()],approvedClassifiedIds=new Set<string>();
  const candidates=new Map<string,string>();
  for(const [id,destinations] of changes){
   const [collection]=destinations;
   if(destinations.size===1&&collection)candidates.set(id,collection);
  }
  for(const asset of await this.db.getMany('assets',candidates.keys()) as CategoryImageMeta[]){
   if(!asset.categoryReverseMaterial)continue;
   const proof=await categoryReferenceGuards(this.db,asset,candidates.get(asset.id)!);
   if(!proof)continue;
   guards=[...guards,...proof];
   approvedClassifiedIds.add(asset.id);
  }
  let savedVersion:string|undefined;
  await this.set(patch,guards,{draft,character,referenceVersion,validatePicker},undefined,refs,version=>{savedVersion=version;},true,approvedClassifiedIds);
  return savedVersion;
 }
 async set(patch:Partial<LocalValues>, guards:Parameters<Store['write']>[0]=[],
     expected?:{draft:WorkbenchDraft|undefined;character?:string;referenceVersion?:string;validatePicker?:()=>void},recipe?:{id:string;version:number;digest:string},referenceIds:readonly string[]=[],onReferenceSaved?:(version:string)=>void,guardLegacyDraft=false,approvedClassifiedIds?:ReadonlySet<string>){
  const verifyExpected=(draft:WorkbenchDraft|undefined,prefs:Preferences|undefined,referenceVersion:string)=>{
   if(!expected)return;
   expected.validatePicker?.();
   if(expected.referenceVersion!==undefined&&expected.referenceVersion!==referenceVersion)throw Error('参考选择所属草稿已变化，请重新打开选择窗口');
   if(!same(draft,expected.draft)||expected.character!==undefined&&(prefs?.quick?.characterId??'')!==expected.character)
    throw Error('草稿或人物已变化，请重新打开专业配置');
  };
  const observed=await this.current();
  if(!observed){
   if(guards.length&&(!expected||!guardLegacyDraft))throw Error('草稿已变化，请重新预览');
   if(expected||patch.draft!==undefined){
    // The original storage backend shares DraftStore's writer queue with recycling and purge.
    // Check both asset and image rows before the final legacy CAS without migrating the draft.
    const live=await this.legacy.get(['draft','prefs','referenceDraftRevision']);
    if(referenceIds.length||guards.length){
     await this.db.write([...guards,...guardOrdinaryReferenceAssets(referenceIds,approvedClassifiedIds),{table:'meta',id:lookDraftId,update:row=>{
      if(row)throw Error('参考选择所属草稿已变化，请重新选择');
     }}]);
    }
    verifyExpected(live.draft,live.prefs,referenceDraftVersion(undefined,live.referenceDraftRevision));
    // The single-key legacy draft has no ledger revision. Track new edits outside the old record.
    if(patch.draft!==undefined&&!same(live.draft,patch.draft)){
     const revision=crypto.randomUUID();
     await this.legacy.set({...patch,referenceDraftRevision:revision});
     onReferenceSaved?.(referenceDraftVersion(undefined,revision));return;
    }
    await this.legacy.set(patch);
    onReferenceSaved?.(referenceDraftVersion(undefined,live.referenceDraftRevision));return;
   }
   await this.legacy.set(patch);return;
  }
  const changedBlocks=!same(effectiveBlocks(observed),effectiveBlocks({...observed,...patch}));
  const libraries=changedBlocks?await readOwners(async id=>(await this.db.get('meta','parameter-library:'+id))?.value as SavedParameters|undefined):undefined;
  let savedVersion:string|undefined;
  const update=(row:{id:string;value:unknown}|undefined)=>{
   const old=row!.value as Ledger;
   verifyExpected(old.draft,old.prefs,referenceDraftVersion(old));
   if(observed.creationKey!==old.creationKey||observed.revision!==old.revision)throw Error('草稿已变化，请读取新版本');
   const next={...old,...patch};
   const sameRecipe=!recipe||(old.adoptedRecipe?.id===recipe.id&&old.adoptedRecipe.version===recipe.version&&old.adoptedRecipe.digest===recipe.digest);
   if(sameRecipe&&Object.entries(patch).every(([key,value])=>same(old[key as keyof LocalValues],value))){savedVersion=referenceDraftVersion(old);return row!;}
   const switched=old.draft.sourceId!==next.draft.sourceId||old.prefs.quick.characterId!==next.prefs.quick.characterId;
   if(switched)next.epoch=crypto.randomUUID();
   advanceLedgerRevision(old,next);
   if(recipe){
    if(recipe.id!==next.draft.inputs?.generationRecipeId||!next.draft.inputs.recipe)throw Error('配方目标已变化');
    next.adoptedRecipe={...recipe,generation:next.revision};
   }
   if(old.draft.sourceId!==next.draft.sourceId||old.draft.prompt!==next.draft.prompt||old.draft.promptSourceId!==next.draft.promptSourceId){
    next.promptEditRevision=next.revision;
   }
   for(const [key,item] of Object.entries(next.keys)){
    const find=(s:Ledger)=>effectiveBlocks(s).find(b=>b.id===item.owner);
    let changed=!same(find(old),find(next));
    const variable=JSON.parse(key).at(-1);
    if(changed&&libraries&&find(old)&&find(next)){
     const data=libraries[item.owner],a=recoverChoice(data,find(old)),b=recoverChoice(data,find(next));
     if(a&&b)changed=variable==='task.ratio'?find(old)?.ratio!==find(next)?.ratio:
      !same(fieldValue(a,effective(data.lib,a),variable),fieldValue(b,effective(data.lib,b),variable));
    }
    // An explicit S02 adoption can replace a source with an identical value.
    const colorReapplied=item.owner==='photographic_color'&&!switched&&old.colorRevision!==next.colorRevision&&
     same(find(old),find(next));
    if(changed||colorReapplied||(variable==='task.ratio'&&old.prefs.quick.ratio!==next.prefs.quick.ratio)){
      next.keys[key]={owner:item.owner,origin:null,generation:String(next.revision)};
    }
   }
   savedVersion=referenceDraftVersion(next);
   return {id:lookDraftId,value:next};
  };
  if(guards.length||referenceIds.length)await this.db.write([...guards,...guardOrdinaryReferenceAssets(referenceIds,approvedClassifiedIds),{table:'meta',id:lookDraftId,update}]);
  else await this.db.mutate('meta',lookDraftId,update);
  if(savedVersion)onReferenceSaved?.(savedVersion);
 }
 async guardGeneration(request?:CreateRequest,preparation=false){
  if(request?.parentCreationId&&(await this.db.get('creations',request.parentCreationId))?.snapshot.frozenLook&&request.operation!=='edit')
   throw Error('继续使用历史人像风格需在工作台重新预览；复用原快照可选择再生成');
  const state=await this.current();if(!state)return;
  const active=Object.entries(state.keys).filter(([,item])=>item.origin?.kind==='look');
  if(!active.length)return;
  const blocked=()=>{throw Error('本次请求使用已采用的人像风格，请在工作台选择普通单张「生成」并确认冻结预览。');};
  if(!request)return blocked();
  if(request.operation==='edit'||!['generate','quick'].includes(request.kind))return;
  // Ordinary generation uses explicit request inputs. Preparation can inherit quick.inputs.
  const blocks=(request.inputs??(preparation?state.prefs.quick.inputs:undefined))?.parameters??[];
  for(const [key,item] of active){
   const block=blocks.find(b=>b.id===item.owner);if(!block)continue;
   const origin=item.origin;if(origin?.kind!=='look')continue;
   const write=state.journal.find(e=>e.receipt.id===origin.receiptId)?.receipt.writes.find(w=>w.difference.effectiveKey===key);
   if(write?.difference.source==='derived')continue;
   const ids=write?.difference.after?.optionIds??[];
   if(ids.some(id=>block.optionIds?.includes(id))||effectiveBlocks(state).some(b=>b.id===block.id&&b.text===block.text))blocked();
  }
  // A supplied ratio (including an independently chosen 3:4), a template ratio,
  // or a parent's frozen ratio takes precedence over the workbench default.
  if(request.ratio||request.parentCreationId||blocks.some(b=>b.ratio)||request.templateOverride?.ratio)return;
  if(request.templateId&&(await this.db.get('templates',request.templateId))?.ratio)return;
  if(active.some(([key])=>JSON.parse(key).at(-1)==='task.ratio'))blocked();
 }
}
