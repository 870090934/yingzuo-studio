import type {CategoryAction,CategoryActionConfirmation,CategoryActionDiscovery,CategoryActionEffect,CategoryActionPreview,CategoryActionReceipt,CategoryActionRow} from '../shared/category-reverse-actions';
import type {CategoryRecipeStamp} from '../shared/category-reverse-recipes';
import {categoryIdentity,matchesCategoryIdentity,type CategoryOutputIdentity} from '../shared/category-reverse-actions';
import {effective} from '../shared/configurator';
import {categoryReferenceLibraries} from '../shared/category-reverse-config';
import type {Asset,AssetMeta,WorkbenchDraft} from '../shared/types';
import {makeAsset,sha256} from './images';
import {digest,recoverChoice} from './look-owners';
import {lookDraftId,same,type Ledger,type LookDraft} from './look-draft';
import {applyCategoryFields,applyCategorySlot,assertCategorySlotWritable,categoryInputs,categorySlotValue,categoryTargetRevision,categoryTraceSegments,discoverCategoryTargets,readCategoryTargets,type CategoryOutput,type CategoryGrantScope,type CategoryTracePurpose,type CategoryTraceRights,type CategoryTraceText,type Checks,type Targets,type Slot} from './category-reverse-actions-targets';
import type {Store} from './store';

export type {CategoryOutput,CategoryGrantScope} from './category-reverse-actions-targets';
export type OverallPurpose='view'|'copy'|'save-copy'|'adopt';
export interface OverallRight {identity:CategoryOutputIdentity;resultRevision:number;recipeId:string;recipeRevision:number;digest:string;purposes:OverallPurpose[]}
export type CategoryOutputGrant={overallRights?:OverallRight[];outputId:string;outputRevision:number;sourceId:string;sourceRevision:string|number;grantRevision:number;scopes:CategoryGrantScope[];expiresAt?:number;revoked?:boolean;traceRights?:CategoryTraceRights;bodyRights?:{identity:CategoryOutputIdentity;digest:string;purposes:CategoryTracePurpose[]}};
export const categoryGrantId=(id:string)=>'category-reverse:grant:'+id;
export const categoryCatalogPrefix='category-reverse:material:';
const operationKey=(id:string)=>'category-reverse:operation:'+id;
const useKey=(id:string)=>'category-reverse:approval:'+id;
const undoneKey=(id:string,gid:string)=>'category-reverse:undone:'+id+':'+gid;
const actionKinds:CategoryAction[]=['saveAsset','referenceImage','adoptParameters'];
const rights:Record<CategoryAction,CategoryGrantScope>={saveAsset:'catalogSave',referenceImage:'currentReference',adoptParameters:'parameterAdopt'};
const slotNames={decompose:'元素拆解',white:'白模',sketch:'线稿',depth:'深度图',wardrobe:'服装',hair:'发型',makeup:'妆容',pose:'姿态',scene:'场景',prop:'道具',lighting:'光影',composition:'构图'} as const;
const categories=new Set(Object.keys(slotNames));
type Config={isOfflineFixture?:boolean;prepareImage?:(blob:Blob,name:string)=>Promise<Asset>;now?:()=>number};
export interface CategoryMaterial {
 outputId:string;outputRevision:number;outputSetId:string;track:'image'|'text';categoryId:string;sourceId:string;sourceRevision:string|number;
 callId:string;attemptId:string;createdAt?:number;digest:string;assetId?:string;originalText?:string;listed:boolean;revision:number;grantRevision:number;
 fixture?:true;fixtureGrants?:CategoryGrantScope[];archiveOrigin?:{outputId:string;sourceId:string;assetId?:string};
 trace?:CategoryTraceText;traceDigest?:string;preset?:CategoryRecipeStamp;
}
export interface CategoryImageMeta extends AssetMeta {categoryReverseMaterial?:{key:string;referenceOnly:boolean}}
export const isCategoryReferenceOnly=(asset:AssetMeta)=>((asset as CategoryImageMeta).categoryReverseMaterial?.referenceOnly===true);
type Value=string|string[]|boolean|undefined;
type Kind='catalog'|'reference'|'parameter';
type Group={id:string;kind:Kind;target:string;key?:string;before:Value;after:Value;actionIds:string[];outputs:string[];materialKey?:string};
type OutputView={item:CategoryOutput;scopes:CategoryGrantScope[];grantRevision:number;grantStamp:unknown;sourceStamp:unknown;
 trace:CategoryTraceText;outputDigest:string;
 key:string;material?:CategoryMaterial;assetId?:string;fixture:boolean;checks:Checks};
type Plan={kind:'confirm'|'undo';rows:CategoryActionEffect[];groups:Group[];checks:Checks;writes:Checks;
 draft?:WorkbenchDraft;ledger?:Ledger;materialRevisions:Record<string,number>;beforeDraft?:WorkbenchDraft;binding:unknown;outputVersions:Record<string,number>;undoOf?:string};
type Stored={identities?:Record<string,CategoryOutputIdentity>;scope:string;signature:string;receipt:CategoryActionReceipt;groups:Group[];ledger?:{key:string;revision:number};
 beforeDraft?:WorkbenchDraft;materialRevisions:Record<string,number>;outputVersions:Record<string,number>};
type Pending={document:string;intent?:string;scope:string;kind:Plan['kind'];digest:string;expiresAt:number;rows?:CategoryActionRow[];receiptId?:string;actionIds?:string[]};
const stale=()=>Error('预览已失效，请重新发现目标并核对差异');
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const revisionValid=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
export const categoryMaterialKey=(id:string,revision:number)=>categoryCatalogPrefix+id+':'+revision;
export async function categoryAssetId(outputId:string,outputRevision:number){
 return 'classified-'+(await digest([outputId,outputRevision])).slice(0,44);
}
type OutputCoordinates=Pick<CategoryMaterial,'outputId'|'outputRevision'|'sourceId'|'sourceRevision'>;
const sourceRevisionValid=(value:unknown)=>revisionValid(value)||typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function currentGrant(grant:CategoryOutputGrant|undefined,item:OutputCoordinates,now:number){
 return !!grant&&grant.outputId===item.outputId&&grant.outputRevision===item.outputRevision&&
  grant.sourceId===item.sourceId&&grant.sourceRevision===item.sourceRevision&&revisionValid(grant.grantRevision)&&
  !grant.revoked&&(grant.expiresAt===undefined||grant.expiresAt>now)&&Array.isArray(grant.scopes);
}
async function matchesSource(db:Pick<Store,'get'>,item:OutputCoordinates,source:AssetMeta|undefined){
 if(!source||source.deletedAt)return false;
 const image=await db.get('images',item.sourceId);
 if(!image)return false;
 if(typeof item.sourceRevision==='number')return item.sourceRevision===source.createdAt;
 return sourceRevisionValid(item.sourceRevision)&&
  await sha256(new Uint8Array(await image.blob.arrayBuffer()))===item.sourceRevision;
}
async function materialGrant(db:Pick<Store,'get'>,item:CategoryMaterial,allowFixture=false){
 const id=categoryGrantId(item.outputId),row=await db.get('meta',id);
 const grant=row?.value as CategoryOutputGrant|undefined;
 const scopes=currentGrant(grant,item,Date.now())&&grant!.grantRevision>=item.grantRevision?grant!.scopes:
  allowFixture&&!row&&item.fixture===true?item.fixtureGrants:undefined;
 return {id,row,grant,scopes};
}
export async function categoryMaterialAllows(db:Pick<Store,'get'>,item:CategoryMaterial,scope:CategoryGrantScope,allowFixture=false){
 const {grant,scopes}=await materialGrant(db,item,allowFixture);
 if(item.archiveOrigin&&scope==='modelSend'&&(!grant||grant.grantRevision<=item.grantRevision))return false;
 return scopes?.includes(scope)===true&&await matchesSource(db,item,await db.get('assets',item.sourceId));
}
export async function readCategoryAssetAccess(db:Pick<Store,'get'>,asset:CategoryImageMeta,isOfflineFixture=false){
 const marker=asset.categoryReverseMaterial;
 if(!marker)return {referenceCollection:undefined};
 const row=await db.get('meta',marker.key);
 const item=row?.value as CategoryMaterial|undefined;
 if(!item||item.track!=='image'||item.assetId!==asset.id||marker.key!==categoryMaterialKey(item.outputId,item.outputRevision))return;
 const permission=await materialGrant(db,item,isOfflineFixture);
 if(!permission.scopes?.includes('localPreview'))return;
 const source=await db.get('assets',item.sourceId);
 if(!await matchesSource(db,item,source))return;
 const canReference=marker.referenceOnly===false&&item.listed&&!item.fixture&&!item.archiveOrigin&&item.preset?.usage!=='analysis_only'&&
  permission.scopes.includes('currentReference');
 const referenceCollection=canReference&&Object.hasOwn(categoryReferenceLibraries,item.categoryId)?categoryReferenceLibraries[item.categoryId]:undefined;
 return {referenceCollection,proof:{item,row,permission,source}};
}
export async function canViewCategoryMaterialAsset(db:Pick<Store,'get'>,asset:AssetMeta,isOfflineFixture=false){
 return !!await readCategoryAssetAccess(db,asset,isOfflineFixture);
}
export async function categoryMaterialTrace(db:Store,item:CategoryMaterial,purpose:CategoryTracePurpose):Promise<CategoryTraceText>{
 const scope=purpose==='save-with-asset'?'archiveExport':'localPreview';
 if(!item.trace||!await categoryMaterialAllows(db,item,scope))return {};
 const row=await db.get('meta',categoryGrantId(item.outputId));
 const grant=row?.value as CategoryOutputGrant|undefined;
 if(!currentGrant(grant,item,Date.now())||grant!.grantRevision<item.grantRevision||!grant!.scopes.includes(scope))return {};
 return Object.fromEntries(categoryTraceSegments.flatMap(segment=>{
  const allowed=grant!.traceRights?.[segment]?.includes(purpose),text=item.trace?.[segment];
  return allowed&&text?[[segment,text]]:[];
 }));
}
export function permitsBodyTrace(item:CategoryOutput,grant:CategoryOutputGrant,purpose:CategoryTracePurpose){
 const text=item.text;
 if(!text)return false;
 return categoryTraceSegments.every(key=>{
  const trace=item.trace,part=trace?.parts?.[key];
  if(!part)return true;
  const included=Object.values(part.disclosed??{}).filter((value):value is string=>typeof value==='string'&&!!value.trim()&&text.includes(value));
  return !included.length||!!(trace&&trace.outputId===item.outputId&&trace.outputRevision===item.outputRevision&&
    trace.attemptId===item.attemptId&&part.attemptId===item.attemptId&&part.status==='available'&&grant.traceRights?.[key]?.includes(purpose)&&included.every(marker=>part.disclosed?.[purpose]?.includes(marker)));
 });
}
function traceForSave(item:CategoryOutput,grant:CategoryOutputGrant|undefined):CategoryTraceText{
 const trace=item.trace;
 if(!trace||trace.outputId!==item.outputId||trace.outputRevision!==item.outputRevision||trace.attemptId!==item.attemptId)return {};
 return Object.fromEntries(categoryTraceSegments.flatMap(segment=>{
  const part=trace.parts[segment],text=part?.disclosed?.['save-with-asset'];
  return grant?.traceRights?.[segment]?.includes('save-with-asset')&&part?.attemptId===item.attemptId&&
   part.status==='available'&&typeof text==='string'&&text.trim()&&text.length<=48000?[[segment,text]]:[];
 }));
}
export async function categoryReferenceGuards(db:Pick<Store,'get'>,asset:CategoryImageMeta,collection:string){
 if(asset.deletedAt||!asset.categoryReverseMaterial)return;
 const access=await readCategoryAssetAccess(db,asset);
 if(!access?.proof||access.referenceCollection!==collection)return;
 const {item,row,source,permission}=access.proof;
 const stale=()=>Error('分类参考权限或来源已变化，请重新选择');
 const guards:Checks=[
  {table:'assets',id:asset.id,update:live=>{if(!same(live,asset))throw stale();}},
  {table:'meta',id:asset.categoryReverseMaterial.key,update:live=>{if(!same(live,row))throw stale();}},
  {table:'meta',id:permission.id,update:live=>{if(!same(live,permission.row))throw stale();},
   beforeCommit:()=>{if(!currentGrant(permission.grant,item,Date.now()))throw stale();}},
  {table:'assets',id:item.sourceId,update:live=>{if(!live||live.deletedAt||live.createdAt!==source!.createdAt)throw stale();}},
 ];
 return guards;
}

export async function assertCategoryMaterialSend(db:Pick<Store,'get'>,assetIds:readonly string[],isOfflineFixture=false,referenceCollections?:ReadonlyMap<string,string>){
 for(const id of new Set(assetIds)){
  const asset=await db.get('assets',id) as CategoryImageMeta|undefined;
  const marker=asset?.categoryReverseMaterial;
  if(!marker)continue;
  // An archived result is reusable in its matching reference slot or group.
  const collection=referenceCollections?.get(id);
  if(collection&&assetIds.filter(key=>key===id).length===1&&await categoryReferenceGuards(db,asset,collection))continue;
  const material=(await db.get('meta',marker.key))?.value as CategoryMaterial|undefined;
  if(asset?.deletedAt||!material||material.assetId!==id||material.track!=='image'||
    marker.key!==categoryMaterialKey(material.outputId,material.outputRevision)||
    !await categoryMaterialAllows(db,material,'modelSend',isOfflineFixture))
   throw Error('分类参考缺少本次模型发送授权');
 }
}
const asValue=(v:Value)=>Array.isArray(v)?v.join('、'):typeof v==='boolean'?(v?'已入库':'未入库'):v;
function checkRow(row:CategoryActionRow){
 const s=row?.selections;
 const validTarget=(t:{targetId:string;targetRevision:number}|undefined)=>t&&validId(t.targetId)&&revisionValid(t.targetRevision);
 if(!row||!validId(row.outputId)||!validId(row.outputSetId)||!revisionValid(row.outputRevision)||!['text','image'].includes(row.track)||
    !s||Object.keys(s).length!==3||actionKinds.some(k=>typeof s[k]!=='boolean')||
    (s.referenceImage?row.track!=='image'||!validTarget(row.referenceTarget):row.referenceTarget!==undefined)||
    (s.adoptParameters?row.track!=='text'||!validTarget(row.parameterTarget)||!Array.isArray(row.parameterTarget!.keys)||
      !row.parameterTarget!.keys.length||row.parameterTarget!.keys.length>60||!row.parameterTarget!.keys.every(validId)||
      new Set(row.parameterTarget!.keys).size!==row.parameterTarget!.keys.length:row.parameterTarget!==undefined))
  throw Error('分类反推处置字段无效');
}

export class CategoryReverseActions {
 private plans=new Map<string,Pending>();
 private intents=new Map<string,{sequence:number;active:boolean}>();
 invalidate(document:string,intent:string){
  const n=Number(intent),last=this.intents.get(document);
  if(!Number.isSafeInteger(n)||String(n)!==intent||Math.abs(n-this.now())>=300000||last&&last.sequence>n)return;
  this.intents.set(document,{sequence:n,active:false});
 }
 private begin(document:string,intent?:string){
  if(!intent)return;
  const now=this.now(),n=Number(intent);
  for(const [key,entry] of this.intents)if(now-entry.sequence>=300000)this.intents.delete(key);
  if(!Number.isSafeInteger(n)||String(n)!==intent||Math.abs(n-now)>=300000||n<=(this.intents.get(document)?.sequence??0))throw stale();
  this.intents.set(document,{sequence:n,active:true});
 }
 private active(document:string,intent?:string){
  const entry=this.intents.get(document);
  return !intent||entry?.active&&entry.sequence===Number(intent);
 }
 private now:()=>number;
 constructor(private workbench:LookDraft,private getOutput:(id:string,checks?:Checks)=>Promise<CategoryOutput|undefined|null>,private config:Config={}){
  this.now=config.now??Date.now;
 }
 private get db(){return this.workbench.db;}
 private check<K extends 'meta'|'assets'|'images'>(table:K,id:string,expected:unknown):Checks[number]{
  return {table,id,update:live=>{if(!same(live,expected))throw stale();}};
 }
 private async output(id:string,revision?:number):Promise<OutputView>{
  if(!validId(id)||revision!==undefined&&!revisionValid(revision))throw Error('分类结果编号无效');
  const authorityChecks:Checks=[];
  const item=await this.getOutput(id,authorityChecks);
  if(!item||item.outputId!==id||revision!==undefined&&item.outputRevision!==revision||
   !revisionValid(item.outputRevision)||!validId(item.outputSetId)||!validId(item.sourceId)||!sourceRevisionValid(item.sourceRevision)||!categories.has(item.categoryId)||
   (item.track==='text'?typeof item.text!=='string'||!item.text.trim()||item.text.length>12000:
    item.track!=='image'||!(item.image instanceof Blob)||!item.image.size))throw Error('分类结果不可用');
  const grantId=categoryGrantId(id);
  const [grantStamp,sourceStamp]=await Promise.all([this.db.get('meta',grantId),this.db.get('assets',item.sourceId)]);
  if(!sourceStamp||sourceStamp.deletedAt)throw Error('来源图片已失效');
  const fixture=this.config.isOfflineFixture===true&&item.attemptSource==='offline-synthetic';
  const grant=grantStamp?.value as CategoryOutputGrant|undefined;
  const live=currentGrant(grant,item,this.now());
  const fixtureGrant=fixture&&!grant&&revisionValid(item.grantRevision)&&Array.isArray(item.grants);
  const scopes=live?grant!.scopes:fixtureGrant?item.grants!:[];
  if(!await matchesSource(this.db,item,sourceStamp))throw stale();
  if(!scopes.includes('localPreview'))throw Error('无权读取此分类结果');
  const key=categoryMaterialKey(id,item.outputRevision);
  const existing=await this.db.get('meta',key);
  const material=existing?.value as CategoryMaterial|undefined;
  if(material&&(material.archiveOrigin||!matchesCategoryIdentity(material,item)||material.categoryId!==item.categoryId))throw stale();
  const assetId=item.track==='image'?await categoryAssetId(id,item.outputRevision):undefined;
  const classifiedAsset=assetId?await this.db.get('assets',assetId) as CategoryImageMeta|undefined:undefined;
  if(material&&assetId&&(!classifiedAsset||classifiedAsset.deletedAt||material.assetId!==assetId||
   classifiedAsset.categoryReverseMaterial?.key!==key||!await this.db.get('images',assetId)))
   throw Error('已存分类图片或来源关系已失效');
  const trace=traceForSave(item,live?grant:undefined);
  const outputDigest=await (item.track==='image'?sha256(new Uint8Array(await item.image!.arrayBuffer())):digest(item.text));
  if(material&&outputDigest!==material.digest)throw stale();
  return {item,scopes,grantRevision:live?grant!.grantRevision:fixtureGrant?item.grantRevision!:0,grantStamp,sourceStamp,key,material,assetId,fixture,trace,outputDigest,
   checks:[...authorityChecks,this.check('assets',item.sourceId,sourceStamp),this.check('meta',key,existing),
    ...(assetId?[this.check('assets',assetId,classifiedAsset)]:[]),{table:'meta',id:grantId,update:current=>{
    if(!same(current,grantStamp)||live&&grant?.expiresAt!==undefined&&grant.expiresAt<=this.now())throw stale();
   }}]};
 }
 private available(view:OutputView,state:Targets):CategoryActionDiscovery['actions']{
  const valid=(key:CategoryAction,check?:string)=>{
   const reason=!view.scopes.includes(rights[key])?'当前结果无此用途授权':check;
   return reason?{available:false,reason}:{available:true};
  };
  const saveAsset=valid('saveAsset',view.item.track==='text'&&view.item.bodyPurposes&&!view.item.bodyPurposes.includes('save-with-asset')?'该版分类正文未获随材保存权限':undefined),requiresSave=!view.material?.listed;
  const referenceImage=valid('referenceImage',!state.slot?'没有已验证的图片参考目标':
   requiresSave&&!saveAsset.available?'仅引用的图片宿主尚未接通':undefined);
  return {saveAsset,referenceImage:referenceImage.available&&requiresSave?{...referenceImage,requiresSave:true,reason:'此结果须先保存或同时选择保存素材'}:referenceImage,
   adoptParameters:valid('adoptParameters',!state.parameter?.keys.some(key=>!key.locked)?'没有可采用且未锁定的专业字段':undefined)};
 }
 async discover(outputId:string,outputRevision:number):Promise<CategoryActionDiscovery>{
  const view=await this.output(outputId,outputRevision);
  const state=await readCategoryTargets(this.workbench,view.item,await this.workbench.current());
  const targets=discoverCategoryTargets(state),actions=this.available(view,state);
  return {outputId,outputRevision,track:view.item.track,categoryId:view.item.categoryId,sourceName:view.item.sourceName,
   actions,referenceTargets:view.scopes.includes('currentReference')?targets.referenceTargets:[],
   parameterTargets:view.scopes.includes('parameterAdopt')?targets.parameterTargets:[]};
 }
 private choose(group:Group,effect:CategoryActionEffect,groups:Map<string,Group>,rows:CategoryActionEffect[]){
  const old=groups.get(group.id);
  if(old&&!same(old.after,group.after)){
   effect.status='conflict';effect.reason='多个输出拟改同一目标，请取舍后重新预览';
   for(const row of rows.filter(r=>old.actionIds.includes(r.actionId))){row.status='conflict';row.reason=effect.reason;}
   return;
  }
  const existing=old??group;
  existing.actionIds.push(effect.actionId);
  if(!existing.outputs.includes(effect.outputId))existing.outputs.push(effect.outputId);
  groups.set(group.id,existing);
  if(effect.status==='ready')effect.mutationGroupId=group.id;
 }
 private async planConfirm(request:CategoryActionRow[]):Promise<Plan>{
  if(!Array.isArray(request)||!request.length||request.length>80)throw Error('请选择有效的分类处置');
  request.forEach(checkRow);
  const ledger=await this.workbench.current(),draft=ledger?.draft??(await this.workbench.get('draft')).draft??{};
  const views=new Map<string,OutputView>(),targets=new Map<string,Targets>();
  const groups=new Map<string,Group>(),rows:CategoryActionEffect[]=[],checks:Checks=[],writes:Checks=[];
  const binding:unknown[]=[];
  const seen=new Set<string>();
  for(const row of request){
   if(!actionKinds.some(k=>row.selections[k]))continue;
   if(seen.has(row.outputId))throw Error('分类输出重复，请合并该项操作');
   seen.add(row.outputId);
   const view=await this.output(row.outputId,row.outputRevision);
   if(!matchesCategoryIdentity(row,view.item))throw stale();
   const state=await readCategoryTargets(this.workbench,view.item,ledger);
   views.set(row.outputId,view);targets.set(row.outputId,state);
   checks.push(...view.checks,...state.checks);
   binding.push([view.key,view.grantStamp,view.grantRevision,view.scopes,view.sourceStamp,view.item.callId,view.item.attemptId,
    view.outputDigest,view.trace,view.item.observations,state.parameter?.version,state.parameter?.locks,view.material]);
   for(const action of actionKinds){
    if(!row.selections[action])continue;
    const actionId=action+':'+row.outputId;
    const base:CategoryActionEffect={actionId,outputId:row.outputId,action,status:'ready'};
    if(!view.scopes.includes(rights[action])){rows.push({...base,status:'blocked',reason:'当前结果无此用途授权'});continue;}
    if(action==='saveAsset'){
     if(view.item.track==='text'&&view.item.bodyPurposes&&!view.item.bodyPurposes.includes('save-with-asset')){rows.push({...base,status:'blocked',reason:'该版分类正文未获随材保存权限'});continue;}
     const before=!!view.material?.listed;
     const effect={...base,before:asValue(before),after:asValue(true),status:before?'already-present' as const:'ready' as const};
     rows.push(effect);
     if(!before)this.choose({id:'catalog:'+view.key,kind:'catalog',target:view.key,before,after:true,actionIds:[],outputs:[],materialKey:view.key},effect,groups,rows);
    }else if(action==='referenceImage'){
     const slot=state.slot,t=row.referenceTarget!;
     const reason=!slot||t.targetId!==slot||t.targetRevision!==categoryTargetRevision(state)?'参考目标已变化，请重新发现':
      !view.material?.listed&&!row.selections.saveAsset?'须先保存素材或在本批明确选择保存':undefined;
     if(!slot||reason){rows.push({...base,status:'blocked',reason});continue;}
     const before=categorySlotValue(state,slot),after=view.assetId!;
     try{assertCategorySlotWritable(state,slot,after);}catch(e){rows.push({...base,status:'blocked',reason:(e as Error).message});continue;}
     const effect:CategoryActionEffect={...base,targetId:slot,targetRevision:t.targetRevision,before,after,status:before===after?'already-present':'ready'};
     rows.push(effect);
     this.choose({id:'reference:'+slot,kind:'reference',target:slot,before,after,actionIds:[],outputs:[]},effect,groups,rows);
    }else{
     const host=state.parameter,t=row.parameterTarget!;
     if(!host||t.targetId!==host.lib.library_id||t.targetRevision!==categoryTargetRevision(state)){
      rows.push({...base,status:'blocked',reason:'专业目标已变化或无可信映射'});continue;
     }
     const before=effective(host.lib,host.choice);
     for(const key of t.keys){
      const knob=host.keys.find(k=>k.key===key);
      const effect:CategoryActionEffect={...base,actionId:actionId+':'+key,targetId:t.targetId,targetRevision:t.targetRevision,key};
      if(!knob||knob.locked){rows.push({...effect,status:'blocked',reason:knob?.reason??'该键没有可信映射'});continue;}
      const from=before[key]??[],to=[knob.optionId];
      effect.before=asValue(from);effect.after=asValue(to);
      if(same(from,to))effect.status='already-present';
      rows.push(effect);
      const groupId='parameter:'+t.targetId+':'+key;
      this.choose({id:groupId,kind:'parameter',target:t.targetId,key,before:from,after:to,actionIds:[],outputs:[]},effect,groups,rows);
     }
    }
   }
  }
  // Attach distinct source contributions to one indivisible physical write.
  for(const group of groups.values())for(const row of rows.filter(r=>group.actionIds.includes(r.actionId)))
   if(row.status==='ready')row.contributingActionIds=group.actionIds.slice();
  const plan:Plan={kind:'confirm',rows,groups:[...groups.values()].filter(g=>!same(g.before,g.after)),checks,writes,ledger,materialRevisions:{},
   outputVersions:Object.fromEntries([...views].map(([id,v])=>[id,v.item.outputRevision])),beforeDraft:draft,binding:[binding,ledger?.creationKey,ledger?.revision]};
  if(rows.some(r=>r.status==='blocked'||r.status==='conflict')||!rows.length)return plan;
  try{
   plan.draft=this.patchDraft(ledger,draft,plan.groups,targets,false);
   const used=new Set(plan.groups.filter(g=>g.kind!=='parameter').flatMap(g=>g.outputs));
   for(const id of used){
    const view=views.get(id)!;
    const listed=view.material?.listed||plan.groups.some(g=>g.kind==='catalog'&&g.outputs.includes(id));
    if(!view.material||listed!==view.material.listed)await this.materialize(view,!!listed,plan);
   }
  }catch(e){for(const row of rows.filter(r=>r.status==='ready')){row.status='blocked';row.reason=(e as Error).message;}}
  return plan;
 }
 private patchDraft(ledger:Ledger|undefined,current:WorkbenchDraft,groups:Group[],targets:Map<string,Targets>,undo:boolean,old?:WorkbenchDraft){
  const changes=groups.filter(g=>g.kind!=='catalog');
  if(!changes.length)return;
  if(!ledger)throw Error('现有草稿不能原子保存该组合，请重新打开并核对');
  let draft=structuredClone(current);
  const parameters=new Map<string,Map<string,string[]>>();
  for(const group of changes){
   const state=targets.get(group.outputs[0])!;
   const value=undo?group.before:group.after;
   if(group.kind==='reference'){
    const slot=group.target as Slot;assertCategorySlotWritable(state,slot,value as string|undefined);
    draft=applyCategorySlot(draft,state,slot,value as string|undefined);
    if(slot!=='depth'&&undo&&old?.preparationJobs?.[slot])draft.preparationJobs={...draft.preparationJobs,[slot]:old.preparationJobs[slot]};
   }else{
    const values=parameters.get(group.target)??new Map<string,string[]>();
    values.set(group.key!,value as string[]);
    parameters.set(group.target,values);
   }
  }
  for(const [owner,fields] of parameters){
   const matching=changes.filter(g=>g.kind==='parameter'&&g.target===owner);
   const host=targets.get(matching[0].outputs[0])?.parameter;
   if(!host||[...fields.keys()].some(key=>!matching.some(g=>g.key===key&&g.outputs.every(id=>targets.get(id)?.parameter?.keys.some(k=>k.key===key&&!k.locked)))))
    throw Error('专业参数已锁定或作用域变化');
   const inputs=categoryInputs({ledger,draft,checks:[]});
   const previous=old?.inputs?.parameters?.find(b=>b.id===owner);
   const priorChoice=undo&&recoverChoice({lib:host.lib,locks:host.locks},previous);
   const restored=structuredClone(host.choice);
   for(const [key,value] of fields)restored.selections[key]=value;
   const withoutEmpty=(choice:typeof restored)=>Object.fromEntries(Object.entries(effective(host.lib,choice)).filter(([,ids])=>ids?.length));
   const allRestored=priorChoice&&same(withoutEmpty(restored),withoutEmpty(priorChoice))&&
    same(restored.custom_values,priorChoice.custom_values)&&same(restored.colors??{},priorChoice.colors??{});
   const block=allRestored?previous:applyCategoryFields(host,fields);
   const list=[...(inputs.parameters??[])];
   const index=list.findIndex(b=>b.id===owner);
   if(index>=0){if(block)list[index]=block;else list.splice(index,1);}else if(block)list.push(block);
   draft={...draft,inputs:{...inputs,parameters:list}};
  }
  if(undo&&old){
   const canonical=(d:WorkbenchDraft)=>{
    const inputs={...categoryInputs({ledger,draft:d,checks:[]})};
    if(!inputs.parameters?.length)delete inputs.parameters;
    return inputs;
   };
   if(same(canonical(draft),canonical(old))){
    if(old.inputs===undefined)delete draft.inputs;else draft.inputs=structuredClone(old.inputs);
   }
   if(!old.preparationJobs&&!Object.keys(draft.preparationJobs??{}).length)delete draft.preparationJobs;
  }
  return draft;
 }
 private async materialize(view:OutputView,listed:boolean,plan:Plan){
  const {item,key,material,assetId}=view;
  const asset=assetId?await this.db.get('assets',assetId):undefined;
  if(assetId)plan.checks.push(this.check('assets',assetId,asset));
  if(asset&&!material)throw Error('分类素材编号冲突');
  if(asset?.deletedAt)throw Error('分类素材已在回收站，请先核对');
  if(item.track==='image'&&assetId&&!asset){
   const create=this.config.prepareImage??makeAsset;
   const picture=await create(item.image!,slotNames[item.categoryId as keyof typeof slotNames]+'反推');
   const {blob,thumb,...metadata}=picture;
   const meta:CategoryImageMeta={...metadata,id:assetId,kind:'source',categoryReverseMaterial:{key,referenceOnly:!listed}};
   plan.writes.push({table:'assets',value:meta},{table:'images',value:{id:assetId,blob,thumb}});
  }else if(asset&&assetId){
   const meta:CategoryImageMeta={...asset,categoryReverseMaterial:{key,referenceOnly:!listed}};
   plan.writes.push({table:'assets',value:meta});
  }
  const {outputId,outputRevision,outputSetId,track,categoryId,sourceId,sourceRevision,callId,attemptId}=item;
  const traceFields=listed&&Object.keys(view.trace).length?{trace:view.trace,traceDigest:await digest(view.trace)}:{};
  const next:CategoryMaterial={outputId,outputRevision,outputSetId,track,categoryId,sourceId,sourceRevision,callId,attemptId,digest:view.outputDigest,assetId,...traceFields,
   ...(track==='text'?{originalText:item.text}:{}),listed,revision:(material?.revision??0)+1,grantRevision:view.grantRevision,
   ...(view.fixture?{fixture:true,fixtureGrants:[...view.scopes]}:{})};
  plan.writes.push({table:'meta',value:{id:key,value:next}});
  plan.materialRevisions[key]=next.revision;
 }
 private async planUndo(receiptId:string,actionIds:string[],scope:string):Promise<Plan>{
  if(!validId(receiptId)||!Array.isArray(actionIds)||!actionIds.length||actionIds.length>240||
   !actionIds.every(id=>typeof id==='string'&&id.length<=390)||new Set(actionIds).size!==actionIds.length)throw Error('撤销选择无效');
  const original=await this.findReceipt(receiptId);
  if(!original||original.scope!==scope||original.receipt.kind!=='confirm')throw Error('采用回执不可用');
  const rows=original.receipt.rows.filter(r=>actionIds.includes(r.actionId)).map(r=>({...r,before:r.after,after:r.before}));
  if(rows.length!==actionIds.length)throw Error('撤销动作不属于该回执');
  const ledger=await this.workbench.current(),draft=ledger?.draft??(await this.workbench.get('draft')).draft??{};
  const checks:Checks=[],writes:Checks=[],revisions:Record<string,number>={};
  const groups=original.groups.filter(g=>g.actionIds.some(id=>actionIds.includes(id)));
  const targets=new Map<string,Targets>();
  const views=new Map<string,OutputView>();
  for(const row of rows){
   if(row.status==='already-present'){row.status='blocked';row.reason='已存在没有写入，不可回滚别人的值';continue;}
   const group=groups.find(g=>g.actionIds.includes(row.actionId));
   if(!group||!group.actionIds.every(id=>actionIds.includes(id))){
    row.status='blocked';row.reason='需同时选择此变更组的全部贡献动作';continue;
   }
   const uk=undoneKey(receiptId,group.id);
   if(await this.db.get('meta',uk)){row.status='blocked';row.reason='本组已经撤销';continue;}
   try{
    const view=views.get(row.outputId)??await this.output(row.outputId,original.outputVersions[row.outputId]);
    if(original.identities&&!matchesCategoryIdentity(original.identities[row.outputId],view.item))throw stale();
    views.set(row.outputId,view);
    if(!view.scopes.includes(rights[row.action]))throw Error('当前用途已撤回');
    if(group.kind!=='catalog'&&(!original.ledger||!ledger||original.ledger.key!==ledger.creationKey||
       original.ledger.revision!==ledger.revision))throw Error('草稿已被再次编辑，原写入代次失效');
    if(group.kind==='catalog'&&(!view.material?.listed||view.material.revision!==original.materialRevisions[view.key]))
     throw Error('素材归档已被再次编辑');
    const state=await readCategoryTargets(this.workbench,view.item,ledger);
    targets.set(row.outputId,state);
    checks.push(...view.checks,...state.checks,this.check('meta',uk,undefined));
   }catch(e){row.status='blocked';row.reason=(e as Error).message;}
  }
  const plan:Plan={kind:'undo',rows,groups,checks,writes,ledger,materialRevisions:revisions,beforeDraft:draft,
   binding:[receiptId,actionIds,ledger?.creationKey,ledger?.revision,[...views.values()].map(v=>[v.grantStamp,v.grantRevision,v.scopes,v.outputDigest,v.trace,v.material])],
   outputVersions:original.outputVersions,undoOf:receiptId};
  if(rows.some(r=>r.status==='blocked'))return plan;
  try{
   plan.draft=this.patchDraft(ledger,draft,groups,targets,true,original.beforeDraft);
   for(const group of groups){
    writes.push({table:'meta',value:{id:undoneKey(receiptId,group.id),value:true}});
    if(group.kind==='catalog')await this.materialize(views.get(group.outputs[0])!,false,plan);
   }
  }catch(e){for(const row of rows){row.status='blocked';row.reason=(e as Error).message;}}
  return plan;
 }
 private signature(plan:Plan){return digest([plan.kind,plan.rows,plan.groups,plan.binding,plan.draft,plan.materialRevisions,plan.undoOf]);}
 private async previewPlan(plan:Plan,scope:string,payload:Pick<Pending,'rows'|'receiptId'|'actionIds'>,document:string,intent?:string):Promise<CategoryActionPreview>{
  if(!scope)throw Error('分类处置上下文不可用');
  const issues=[...new Set(plan.rows.flatMap(row=>row.reason?[row.reason]:[]))];
  const canConfirm=plan.rows.length>0&&!plan.rows.some(row=>row.status==='blocked'||row.status==='conflict');
  if(!canConfirm)return {rows:plan.rows,canConfirm,issues};
  const previewId=crypto.randomUUID(),previewDigest=await this.signature(plan);
  const now=this.now();
  for(const [id,p] of this.plans)if(p.expiresAt<=now)this.plans.delete(id);
  if(this.plans.size>=128)this.plans.delete(this.plans.keys().next().value!);
  if(!this.active(document,intent))throw stale();
  this.plans.set(previewId,{...structuredClone(payload),document,intent,scope,kind:plan.kind,digest:previewDigest,expiresAt:now+5*60_000});
  return {previewId,previewDigest,rows:plan.rows,canConfirm,issues};
 }
 async preview(rows:CategoryActionRow[],scope:string,document=scope,intent?:string){
  this.begin(document,intent);
  return this.previewPlan(await this.planConfirm(rows),scope,{rows},document,intent);
 }
 async previewUndo(receiptId:string,actionIds:string[],scope:string,document=scope,intent?:string){
  this.begin(document,intent);
  return this.previewPlan(await this.planUndo(receiptId,actionIds,scope),scope,{receiptId,actionIds},document,intent);
 }
 private async readOperation(id:string){return (await this.db.get('meta',operationKey(id)))?.value as Stored|undefined;}
 private async findReceipt(id:string){return (await this.db.get('meta','category-reverse:receipt:'+id))?.value as Stored|undefined;}
 async query(operationId:string,scope:string,sourceId?:string):Promise<CategoryActionReceipt|null>{
  if(!scope||!validId(operationId))throw Error('原操作编号无效');
  const found=await this.readOperation(operationId);
  if(!found||found.scope!==scope)return null;
  const receipt=structuredClone(found.receipt);
  for(const row of receipt.rows){
   try{
    const expected=found.identities?.[row.outputId];
    if(sourceId&&expected&&sourceId!==expected.sourceId)return null;
    const view=await this.output(row.outputId,found.outputVersions[row.outputId]);
    if(sourceId&&sourceId!==view.item.sourceId)return null;
    if(expected&&!matchesCategoryIdentity(expected,view.item)||!view.scopes.includes(rights[row.action]))throw stale();
   }
   catch{delete row.before;delete row.after;delete row.key;delete row.targetId;delete row.targetRevision;delete row.reason;}
  }
  return receipt;
 }
 async hasReceipt(operationId:string){
  return validId(operationId)&&!!await this.readOperation(operationId);
 }
 async confirm(req:CategoryActionConfirmation,scope:string,trustedApproved:boolean,document=scope){
  return this.commit(req,scope,trustedApproved,'confirm',document);
 }
 async undo(req:CategoryActionConfirmation&{receiptId:string},scope:string,trustedApproved:boolean,document=scope){
  return this.commit(req,scope,trustedApproved,'undo',document,req.receiptId);
 }
 private async commit(req:CategoryActionConfirmation,scope:string,ticket:boolean,kind:Plan['kind'],document:string,receiptId?:string){
  if(!scope||!validId(req?.operationId)||!validId(req.previewId)||!/^[a-f0-9]{64}$/.test(req.previewDigest)||
    kind==='undo'&&!validId(receiptId))throw Error('分类确认参数无效');
  const signature=await digest([kind,req.previewId,req.previewDigest,receiptId]);
  const replay=async()=>{
   const previous=await this.readOperation(req.operationId);
   if(!previous)return null;
   if(previous.scope!==scope||previous.signature!==signature)throw Error('操作编号已被其他确认使用');
   return this.query(req.operationId,scope);
  };
  const previous=await replay();
  if(previous)return previous;
  if(ticket!==true)throw Error('此操作需要在工作台明确确认');
  const pending=this.plans.get(req.previewId);
  if(!pending||pending.document!==document||!this.active(document,pending.intent)||pending.scope!==scope||pending.kind!==kind||pending.digest!==req.previewDigest||
   pending.expiresAt<=this.now()||pending.receiptId!==receiptId)throw stale();
  const plan=kind==='confirm'?await this.planConfirm(pending.rows!):await this.planUndo(receiptId!,pending.actionIds!,scope);
  if(await this.signature(plan)!==pending.digest||plan.rows.some(row=>row.status==='blocked'||row.status==='conflict'))throw stale();
  const receipt:CategoryActionReceipt={receiptId:crypto.randomUUID(),operationId:req.operationId,kind,rows:plan.rows};
  const changed=!!plan.draft&&!same(plan.draft,plan.beforeDraft);
  const identities=pending.rows?Object.fromEntries(pending.rows.filter(r=>actionKinds.some(k=>r.selections[k])).map(r=>[r.outputId,categoryIdentity(r)])):(await this.findReceipt(receiptId!))?.identities;
  const stored:Stored={identities,scope,signature,receipt,groups:plan.groups,beforeDraft:plan.beforeDraft,materialRevisions:plan.materialRevisions,outputVersions:plan.outputVersions,
   ledger:plan.ledger?{key:plan.ledger.creationKey,revision:plan.ledger.revision+(changed?1:0)}:undefined};
  const writes:Checks=[...plan.checks,...plan.writes,this.check('meta',useKey(req.previewId),undefined),
   this.check('meta',operationKey(req.operationId),undefined)];
  writes.push({table:'meta',id:useKey(req.previewId),update:()=>{},beforeCommit:()=>{if(!this.active(document,pending.intent)||pending.expiresAt<=this.now())throw stale();}});
  writes.push({table:'meta',value:{id:useKey(req.previewId),value:req.operationId}},
   {table:'meta',value:{id:operationKey(req.operationId),value:stored}},
   {table:'meta',value:{id:'category-reverse:receipt:'+receipt.receiptId,value:stored}});
  if(plan.ledger&&plan.draft){
   const ledger=plan.ledger;
   writes.push({table:'meta',id:lookDraftId,update:row=>{
     const live=row?.value as Ledger|undefined;
     if(!live||live.creationKey!==ledger.creationKey||live.revision!==ledger.revision||!same(live.draft,ledger.draft))throw stale();
   }});
  }
  try{
   if(plan.draft)await this.workbench.set({draft:plan.draft},writes);
   else await this.db.write(writes);
  }catch(e){const settled=await replay();if(settled)return settled;throw e;}
  this.plans.delete(req.previewId);
  return receipt;
 }
}
