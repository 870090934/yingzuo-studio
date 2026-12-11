import type {AgentSession, AssetSummary, Capability, Discussion, DiscussionInput, DiscussionPlan, Page,
 ReadOutputs, ReadRequest, ReadResult, Status, VersionRef} from '../shared/global-agent';
import {globalAgentVersion} from '../shared/global-agent';
import {ART_STYLE_ID, ART_STYLE_VERSION, artOptions} from '../shared/art-style/catalog';
import {workspaceParameterLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import type {Library} from '../shared/configurator';
import type {AssetMeta, CharacterCard, Creation, Job} from '../shared/types';
import {effectiveBlocks, lookDraftId, type Ledger} from './look-draft';
import {digest} from './look-owners';
import {allowsAgentAssetMetadata,classificationMarker,type AgentAssetPurpose} from './asset-access';
import {draftSignature} from '../shared/draft-comparison';

export interface AgentScope {
 sessionId:string; workspaceId:string; revision:number; expiresAt:number;
 owners:readonly string[]; artVocabulary?:boolean; draft?:VersionRef; storyboard?:VersionRef; shotIds:readonly string[];
 assets:{selected:readonly string[];catalogue:boolean;syntheticExport:readonly VersionRef[]};
 cardIds?:readonly string[]; jobIds:readonly string[]; history:readonly VersionRef[]; plan?:DiscussionPlan;
}
export interface AgentReader {
 asset(id:string):Promise<AssetMeta|undefined>;
 card?(id:string):Promise<CharacterCard|undefined>;
 scanAssets(visit:(asset:AssetMeta)=>boolean|Promise<boolean>):Promise<void>;
 assetRows(ids:readonly string[],inspect?:boolean):Promise<(AssetMeta|undefined)[]>;
 allowsAsset?(asset:AssetMeta,purpose:AgentAssetPurpose):Promise<boolean>;
 saved(owner:string):Promise<SavedParameters|undefined>;
 ledger():Promise<Ledger|undefined>;
 job(id:string):Promise<Job|undefined>;
 creation(id:string):Promise<Creation|undefined>;
}
/** Requires an already-open workspace DB. Cannot open/upgrade a database, seed, settle or enqueue. */
export function readonlyAgentReader(db:IDBDatabase):AgentReader {
 function request<T>(op:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
   op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);
  });
 }
 function get<T>(table:string,id:string):Promise<T|undefined>{
  return request(db.transaction(table,'readonly').objectStore(table).get(id));
 }
 return {
  asset:id=>get('assets',id),card:id=>get('cards',id),job:id=>get('jobs',id),creation:id=>get('creations',id),
  assetRows(ids,inspect){
   if(!ids.length)return Promise.resolve([]);
   const tx=db.transaction(inspect?['assets','meta','images']:'assets','readonly');
   const read=<T>(table:string,id:string)=>request<T|undefined>(tx.objectStore(table).get(id));
   return Promise.all(ids.map(async id=>{
    const asset=await read<AssetMeta>('assets',id);
    if(!inspect||!asset)return asset;
    return await allowsAgentAssetMetadata({get:read},asset,'inspect')?asset:undefined;
   }));
  },
  allowsAsset:(asset,purpose)=>{
   const tx=db.transaction(['assets','meta','images'],'readonly');
   return allowsAgentAssetMetadata({get:(table,id)=>request(tx.objectStore(table).get(id))},asset,purpose);
  },
  saved:async owner=>(await get<{value:SavedParameters}>('meta','parameter-library:'+owner))?.value,
  ledger:async ()=>(await get<{value:Ledger}>('meta',lookDraftId))?.value,
  async scanAssets(visit){
   // Keep cursor-sized reads bounded without holding an IDB transaction open during permission checks.
   let start:string|undefined;
   const batchSize=48;
   for(;;){
    const assets=db.transaction('assets','readonly').objectStore('assets');
    const batch:AssetMeta[]=await request(assets.getAll(start===undefined?undefined:IDBKeyRange.lowerBound(start,true),batchSize));
    for(const asset of batch)if(!await visit(asset))return;
    if(batch.length<batchSize)return;
    start=batch[batch.length-1].id;
   }
  },
 };
}
const pageSize=24;
class Refusal extends Error {constructor(readonly code:Status){super(code);}}
function refuse(code:Status):never{throw new Refusal(code);}
function same(a:VersionRef|undefined,b:VersionRef){return !!a&&a.id===b.id&&a.revision===b.revision;}
function pageNumber(n:number|undefined){if(n===undefined)return 0;if(!Number.isSafeInteger(n)||n<0||n>10000)refuse('DENIED');return n;}
function page<T>(rows:T[],n:number):Page<T>{
 return {items:rows.slice(n*pageSize,(n+1)*pageSize),nextPage:rows.length>(n+1)*pageSize?n+1:null};
}
function needle(value:string){if(typeof value!=='string'||value.length>200)refuse('DENIED');return value.trim().toLowerCase();}
function metadataView(asset:AssetMeta){
 return [asset.id,asset.name,asset.kind,asset.tags,asset.createdAt,asset.width,asset.height,asset.size];
}
export async function assetSummary(asset:AssetMeta):Promise<AssetSummary>{
 // The metadata revision is not a permission token.
 const {id,name,kind}=asset;
 return {id,name,kind,revision:await digest(metadataView(asset))};
}
export interface LocalAgentSession extends AgentSession {
 readSyntheticAssetFrame(refs:readonly VersionRef[]):Promise<ReadResult<AssetSummary[]>>;
}
export async function creationRef(c:Creation):Promise<VersionRef>{
 return {id:c.id,revision:await digest([c.id,c.jobId,c.assetId,c.snapshot,c.actualReferenceIds,c.createdAt])};
}
type Tool=ReadRequest['tool'];
const shapes:Record<Tool,[string[],string]>={
 list_capabilities:[[],'Capability[]'], read_context:[['owners'],'DraftProjection'],
 search_cards:[['query','page?'],'Page<CardSummary>'],
 search_assets:[['query','types?','page?'],'Page<AssetSummary>'],read_asset:[['assetRef','purpose'],'AssetSummary'],
 search_library:[['owner','query','page?'],'LibraryPage'],read_storyboard:[['planRef'],'StoryboardProjection'],
 read_task:[['jobId'],'JobStatusProjection'],read_history:[['creationRef'],'FrozenCreationProjection']
};
const bindings:Record<Tool,readonly [string,string]>={
 list_capabilities:['workspace session','session / scope revision'],
 search_library:['registered owner allowlist','library version / saved record version'],
 read_context:['draft + owner allowlist','creationKey / draft revision / owner record version'],
 search_cards:['separate character ID allowlist','character.updatedAt / activeVersionId'],
 search_assets:['selected image IDs or local catalogue grant; listed classifications require live localPreview','metadata view digest'],
 read_asset:['scoped asset inspection; synthetic metadata export needs exact ordinary asset reference','metadata view digest and current authority'],
 read_storyboard:['draft + plan + permitted shot IDs','creationKey / draft revision / plan revision'],
 read_task:['visible local job ID allowlist','job.updatedAt'],
 read_history:['exact frozen creation reference','frozen snapshot digest']
};
function registry(libs:Record<string,Library>):Capability[]{
 const rows:Capability[]=[];
 function add(domain:string,owner:string,description:string,tool?:Tool){
  const [inputSchema,outputSchema]=tool?shapes[tool]:[[],'unavailable'];
  rows.push({capabilityId:domain+'/'+owner,owner,domain,description,
   operations:tool?['discover',tool]:['discover'],inputSchema,outputSchema,
   scopeRequirements:tool?bindings[tool][0]:'discover only',
   revisionBindings:tool?bindings[tool][1]:'no mapped read',sideEffects:'none',
   authorizationLevel:tool==='list_capabilities'?'discovery':'scoped',availability:tool?'available':'BLOCKED_MAPPING',
   adapterVersion:globalAgentVersion,errorCodes:['DENIED','STALE','BLOCKED_MAPPING','UNKNOWN'],testEvidence:'GA05/GA13'});
 }
 for(const library of Object.values(libs))add('professional_libraries',library.library_id,library.name,'search_library');
 add('professional_libraries',ART_STYLE_ID,'艺术表现技法目录','search_library');
 add('professional_libraries','portrait_look','摄影风格卡专用宿主；原 open 会建立采用账本');
 add('assets','catalogue','当前范围内的图片元数据','search_assets');
 add('assets','asset','固定版本的图片元数据','read_asset');
 add('assets','character','单独授权的人物卡目录，当前版本与同名消歧','search_cards');
 add('workbench','draft','已保存采用编号与字段锁','read_context');
 add('workbench','storyboard','授权镜头的策划摘要','read_storyboard');
 add('jobs','status','已知任务的本地状态','read_task');
 add('history','creation','冻结作品的画幅和张数','read_history');
 add('preparation','preparation','反推、拆解与白模作业');
 add('history','continue','继续创作与局部修改的执行授权');
 add('jobs','generate','生成、取消与远端核对');
 add('plans','saved','持久方案编辑与调用');
 add('help_settings','settings','帮助与设置管理');
 return rows;
}
function discussText(input:DiscussionInput,plan:DiscussionPlan|undefined):Discussion{
 if(typeof input.userText!=='string'||input.userText.length>12000)refuse('DENIED');
 const text=input.userText.replace(/“[^”]*”|「[^」]*」|"[^"]*"/g,'').trim();
 // Conservative synthetic adapter: interpret explicit imperatives only, never execute them.
 const clauses=text.split(/[，,。；;！!]/).filter(c=>c&&!/不[要用]|先别|无需|不要|别再/.test(c));
 const advice:Discussion={intent:'advice',state:'DISCUSSING'};
 if(/[？?]|如果|假如|只解释|先讨论|是什么意思/.test(text))return advice;
 if(clauses.some(c=>/^(?:按.{0,40}?(?:方案|套)|请|帮我|现在|直接)*\s*(?:直接)?(?:生成|出图|出片|出\s*[零一两二三四五六七八九十百\d]+\s*张)/.test(c)))
  return {intent:'needs_auth',state:'NEEDS_AUTH',...(plan?{plan:{...plan}}:{})};
 if(clauses.some(c=>/^(请|帮我|把|按|配置).{0,80}(?:配置好|配好|应用方案)|^配置好/.test(c))){
  const ambiguous=/另[一外]|其他|别的|新方案|新的一套|第[一二三四五六七八九十\d]+套|换一套/.test(text);
  const implicitCurrent=/^(?:请|帮我|请帮我)?(?:配置好|配好)[。！!\s]*$/.test(text);
  const pointsToCurrent=/(?:刚才|当前|刚讨论|这套|这版|上述|上面)/.test(text);
  return plan&&!ambiguous&&(implicitCurrent||pointsToCurrent)
   ?{intent:'apply_request',state:'PREVIEW_ONLY',plan:{...plan}}:{intent:'clarify_plan',state:'DISCUSSING'};
 }
 return advice;
}
export function createAgentSession(db:AgentReader,getScope:()=>AgentScope|undefined,
 libraries:Record<string,Library>=workspaceParameterLibraries,clock:()=>number=Date.now):LocalAgentSession{
 const initial=getScope();if(!initial)refuse('DENIED');
 const {sessionId,workspaceId}=initial;
 function scope(){
  const s=getScope();
  if(!s||s.workspaceId!==workspaceId||s.sessionId!==sessionId||!Number.isSafeInteger(s.revision)||!Number.isFinite(s.expiresAt)||s.expiresAt<=clock())refuse('DENIED');
  return s;
 }
 function current(revision:number){if(scope().revision!==revision)refuse('STALE');}
 function failure(error:unknown,revision:number){
  return {sessionId,scopeRevision:revision,ok:false as const,code:error instanceof Refusal?error.code:'UNKNOWN' as const};
 }
 async function saved(owner:string){
  const record=await db.saved(owner);
  if(record){if(record.id!==owner)refuse('BLOCKED_MAPPING');validateSavedParameters(record);}
  return record;
 }
 async function ledger(s:AgentScope){
  if(!s.draft)refuse('DENIED');
  const d=await db.ledger();if(!d||d.schema!==2)refuse('BLOCKED_MAPPING');
  if(!same(s.draft,{id:d.creationKey,revision:String(d.revision)}))refuse('STALE');
  return d;
 }
 function scoped(id:string,s:AgentScope){return s.assets.catalogue||s.assets.selected.includes(id);}
 function ordinaryVisible(asset:AssetMeta|undefined):asset is AssetMeta{
  return !!asset&&asset.deletedAt===undefined&&classificationMarker(asset)===undefined;
 }
 async function inspectable(asset:AssetMeta|undefined):Promise<boolean>{
  if(!asset||asset.deletedAt!==undefined)return false;
  return classificationMarker(asset)===undefined||await db.allowsAsset?.(asset,'inspect')===true;
 }
 function sameView(a:AssetMeta,b:AssetMeta){return draftSignature(metadataView(a))===draftSignature(metadataView(b));}
 async function searchAssets(r:Extract<ReadRequest,{tool:'search_assets'}>,s:AgentScope,revision:number){
  const q=needle(r.query),n=pageNumber(r.page),offset=n*pageSize;
  for(let attempt=0;attempt<2;attempt++){
   const matches:AssetMeta[]=[],earlierClassified:AssetMeta[]=[];
   let count=0;
   const visit=async(a:AssetMeta)=>{
    current(revision);
    if(r.types&&!r.types.includes(a.kind)||!await inspectable(a)||
       ![a.id,a.name,...a.tags,a.kind].some(v=>v.toLowerCase().includes(q)))return true;
    if(count++>=offset)matches.push(a);
    else if(classificationMarker(a)!==undefined)earlierClassified.push(a);
    return matches.length<=pageSize;
   };
   if(s.assets.catalogue)await db.scanAssets(visit);
   else for(const id of [...new Set(s.assets.selected)].sort()){
    const asset=await db.asset(id);if(asset&&!await visit(asset))break;
   }
   const items=await Promise.all(matches.slice(0,pageSize).map(assetSummary));
   const observed=[...earlierClassified,...matches];
   const inspect=observed.some(row=>classificationMarker(row)!==undefined);
   // Every visible page entry, skipped classification and look-ahead share the final authority snapshot.
   const now=await db.assetRows(observed.map(row=>row.id),inspect);
   if(now.every((asset,index)=>asset&&asset.deletedAt===undefined&&
      (inspect||ordinaryVisible(asset))&&sameView(observed[index],asset))){
    return {items,nextPage:matches.length>pageSize?n+1:null};
   }
  }
  // A changing authorization never contributes a cached hit or a next-page hint.
  return {items:[],nextPage:null};
 }
 async function syntheticFrame(refs:readonly VersionRef[],s:AgentScope){
  if(refs.some(ref=>!scoped(ref.id,s)||!s.assets.syntheticExport.some(a=>same(a,ref))))refuse('DENIED');
  const ids=refs.map(ref=>ref.id);
  const rows=await db.assetRows(ids);
  if(!rows.every(ordinaryVisible))refuse('DENIED');
  const views=await Promise.all(rows.map(assetSummary));
  // Re-read the complete frame in a single readonly transaction after hashing any summaries.
  const currentRows=await db.assetRows(ids);
  if(!currentRows.every(ordinaryVisible))refuse('DENIED');
  if(currentRows.some((row,index)=>!sameView(row,rows[index])||!same(views[index],refs[index])))refuse('STALE');
  return views;
 }
 async function run(r:ReadRequest,s:AgentScope,revision:number){
  switch(r.tool){
   case 'list_capabilities':return registry(libraries);
   case 'search_cards':{
    if(!s.cardIds)refuse('DENIED');
    if(!db.card)refuse('BLOCKED_MAPPING');
    const q=needle(r.query),n=pageNumber(r.page),rows=[];
    for(const id of [...new Set(s.cardIds)].sort()){
     current(revision);
     const c=await db.card(id);
     if(!c||c.deletedAt!==undefined||![c.id,c.name,...c.tags].some(v=>v.toLowerCase().includes(q)))continue;
     rows.push({id:c.id,name:c.name,revision:String(c.updatedAt),activeVersionId:c.activeVersionId});
     if(rows.length>(n+1)*pageSize)break;
    }
    return page(rows,n);
   }
   case 'search_library':{
    if(!s.owners.includes(r.owner)&&!(r.owner===ART_STYLE_ID&&s.artVocabulary))refuse('DENIED');
    const q=needle(r.query),n=pageNumber(r.page);
    let options:{variable:string;id:string;name:string}[],version:string;
    if(r.owner===ART_STYLE_ID){
     options=Object.entries(artOptions).flatMap(([variable,opts])=>Object.entries(opts).map(([id,name])=>({variable,id,name})));
     version=ART_STYLE_VERSION;
    }else{
     if(!Object.hasOwn(libraries,r.owner))refuse('BLOCKED_MAPPING');
     const rec=await saved(r.owner),lib=rec?.config.library??libraries[r.owner];
     options=lib.variables.flatMap(v=>v.options.map(o=>({variable:v.id,id:o.id,name:o.name})));
     version=lib.version+'@'+(rec?.version??0);
    }
    return {...page(options.filter(o=>[o.variable,o.id,o.name].some(v=>v.toLowerCase().includes(q))),n),owner:r.owner,revision:version};
   }
   case 'search_assets':return searchAssets(r,s,revision);
   case 'read_asset':{
    const ref=r.assetRef;
    if(!ref||typeof ref.id!=='string'||typeof ref.revision!=='string'||!scoped(ref.id,s))refuse('DENIED');
    if(r.purpose==='synthetic-export')return (await syntheticFrame([ref],s))[0];
    if(r.purpose!=='inspect')refuse('DENIED');
    const a=await db.asset(ref.id);
    if(!a||!await inspectable(a))refuse('DENIED');
    const result=await assetSummary(a);
    const inspect=classificationMarker(a)!==undefined;
    const [live]=await db.assetRows([ref.id],inspect);
    if(!live||live.deletedAt!==undefined||(!inspect&&!ordinaryVisible(live)))refuse('DENIED');
    if(!sameView(a,live)||!same(result,ref))refuse('STALE');
    return result;
   }
   case 'read_context':{
    if(!Array.isArray(r.owners)||r.owners.some(owner=>!s.owners.includes(owner)))refuse('DENIED');
    const d=await ledger(s);
    const blocks=effectiveBlocks(d);
    const owners=await Promise.all([...new Set(r.owners)].map(async id=>{
     if(!Object.hasOwn(libraries,id))refuse('BLOCKED_MAPPING');
     const rec=await saved(id),block=blocks.find(b=>b.id===id);
     if(block&&!block.optionIds)refuse('BLOCKED_MAPPING');
     return {id,optionIds:block?.optionIds??[],locks:rec?.config.lockedVariables??[],recordVersion:rec?.version??0};
    }));
    return {draft:s.draft!,owners};
   }
   case 'read_storyboard':{
    if(!same(s.storyboard,r.planRef))refuse('DENIED');
    const plan=(await ledger(s)).draft.storyboard;
    if(!plan||plan.id!==r.planRef.id||String(plan.revision)!==r.planRef.revision)refuse('STALE');
    return {plan:r.planRef,shots:plan.shots.filter(shot=>s.shotIds.includes(shot.id)).map(({id,purpose,ratio})=>({id,purpose,ratio}))};
   }
   case 'read_task':{
    if(!s.jobIds.includes(r.jobId))refuse('DENIED');
    const job=await db.job(r.jobId);if(!job||job.hidden)refuse('DENIED');
    return {id:job.id,status:job.status,updatedAt:job.updatedAt};
   }
   case 'read_history':{
    if(!s.history.some(ref=>same(ref,r.creationRef)))refuse('DENIED');
    const c=await db.creation(r.creationRef.id);if(!c||!same(await creationRef(c),r.creationRef))refuse('STALE');
    return {creation:r.creationRef,ratio:c.snapshot.ratio,count:c.snapshot.count};
   }
   default:refuse('BLOCKED_MAPPING');
  }
 }
 return {
  async read<R extends ReadRequest>(request:R):Promise<ReadResult<ReadOutputs[R['tool']]>>{
   let rev=-1;
   try{
    const s=scope();rev=s.revision;
    const data=await run(structuredClone(request),structuredClone(s),rev);current(rev);
    return {sessionId,scopeRevision:rev,ok:true,data:structuredClone(data) as ReadOutputs[R['tool']]};
   }catch(error){return failure(error,rev);}
  },
  async readSyntheticAssetFrame(refs){
   let rev=-1;
   try{
    const s=scope();rev=s.revision;
    const data=await syntheticFrame(structuredClone(refs),structuredClone(s));
    current(rev);
    return {sessionId,scopeRevision:rev,ok:true,data};
   }catch(error){return failure(error,rev);}
  },
  discuss(input){let rev=-1;try{
   const s=scope();rev=s.revision;return {sessionId,scopeRevision:rev,ok:true,data:discussText(input,s.plan)};
  }catch(error){return failure(error,rev);}}
 };
}
