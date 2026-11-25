import type {Store} from './store';
import {effective,type Choice} from '../shared/configurator';
import type {SavedParameters} from '../shared/parameter-catalog';
import {readOwners,recoverChoice} from './look-owners';
import {preferencesWithDefaults} from './preferences';
import {draftSignature} from '../shared/draft-comparison';
import type {Preferences,WorkbenchDraft} from '../shared/types';
import type {Context,Inspection,Operation,Origin,Outcome,Owner,Receipt} from '../shared/portrait-look';
import type {ParameterBlock} from '../shared/parameter-blocks';

export const lookDraftId='portraitLook:workbench:v2';
export const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
export type LocalValues={draft:WorkbenchDraft; prefs:Preferences; colorRevision:string};
export interface OwnerPatch {owner:Owner; before:ParameterBlock|null; after:ParameterBlock|null}
export interface Entry {
 confirmed:Pick<Inspection,'full'|'short'|'attachments'>&{basis:string;ratio:Inspection['taskRatio'];ownerRefs:Context['owners']};
 receipt:Receipt; patches:OwnerPatch[]; ratioBefore?:Preferences['quick']['ratio'];
 ownerVersions:string; contextEpoch:string;
}
const workerEpoch=crypto.randomUUID();
interface Intent {creationKey:string;requestId:string;action:Operation['action'];signature:string;worker:string}
export interface Ledger extends LocalValues {
 schema:2; creationKey:string; revision:number; epoch:string;
 journal:Entry[]; pending:Intent[]; results:{signature:string;outcome:Outcome}[];
 keys:Record<string,{generation:string; origin:Origin|null; owner:Owner}>;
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
// All extension windows use the background writer. Existing profiles migrate on first B use.
export class LookDraft {
 constructor(readonly db:Store,private legacy:Legacy,private readonly worker=workerEpoch){}
 async current(){return (await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;}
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
 async start(){
  const existing=await this.recover();if(existing)return existing;
  const old=await this.legacy.get(['draft','prefs','colorRevision']);
  const seed:Ledger={schema:2,creationKey:crypto.randomUUID(),epoch:crypto.randomUUID(),revision:0,
   prefs:preferencesWithDefaults(old.prefs),draft:old.draft??{},colorRevision:old.colorRevision??'',journal:[],pending:[],results:[],keys:{}};
  return (await this.db.mutate('meta',lookDraftId,row=>row??{id:lookDraftId,value:seed})).value as Ledger;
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
 async set(patch:Partial<LocalValues>){
  const observed=await this.current();
  if(!observed){await this.legacy.set(patch);return;}
  const changedBlocks=!same(effectiveBlocks(observed),effectiveBlocks({...observed,...patch}));
  const libraries=changedBlocks?await readOwners(async id=>(await this.db.get('meta','parameter-library:'+id))?.value as SavedParameters|undefined):undefined;
  await this.db.mutate('meta',lookDraftId,row=>{
   const old=row!.value as Ledger;
   if(observed.creationKey!==old.creationKey||observed.revision!==old.revision)throw Error('草稿已变化，请读取新版本');
   const next={...old,...patch};
   if(Object.entries(patch).every(([key,value])=>same(old[key as keyof LocalValues],value)))return row!;
   const switched=old.draft.sourceId!==next.draft.sourceId||old.prefs.quick.characterId!==next.prefs.quick.characterId;
   if(switched)next.epoch=crypto.randomUUID();
   ++next.revision;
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
   return {id:lookDraftId,value:next};
  });
 }
 async guardGeneration(){
  const state=await this.current();
  if(state&&Object.values(state.keys).some(item=>item.origin?.kind==='look'))throw Error('当前草稿已采用人像风格，带 Look 的生成将在冻结接口开放后可用。');
 }
}
