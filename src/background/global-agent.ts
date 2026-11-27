import type {AgentSession, AssetSummary, Capability, Discussion, DiscussionInput, DiscussionPlan, Page,
 ReadOutputs, ReadRequest, ReadResult, Status, VersionRef} from '../shared/global-agent';
import {globalAgentVersion} from '../shared/global-agent';
import {ART_STYLE_ID, ART_STYLE_VERSION, artOptions} from '../shared/art-style/catalog';
import {workspaceParameterLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import type {Library} from '../shared/configurator';
import type {AssetMeta, CharacterCard, Creation, Job} from '../shared/types';
import {effectiveBlocks, lookDraftId, type Ledger} from './look-draft';
import {digest} from './look-owners';

export interface AgentScope {
 sessionId:string; workspaceId:string; revision:number; expiresAt:number;
 owners:readonly string[]; artVocabulary?:boolean; draft?:VersionRef; storyboard?:VersionRef; shotIds:readonly string[];
 assets:{selected:readonly string[];catalogue:boolean;syntheticExport:readonly VersionRef[]};
 cardIds?:readonly string[]; jobIds:readonly string[]; history:readonly VersionRef[]; plan?:DiscussionPlan;
}
export interface AgentReader {
 asset(id:string):Promise<AssetMeta|undefined>;
 card?(id:string):Promise<CharacterCard|undefined>;
 scanAssets(visit:(asset:AssetMeta)=>boolean):Promise<void>;
 saved(owner:string):Promise<SavedParameters|undefined>;
 ledger():Promise<Ledger|undefined>;
 job(id:string):Promise<Job|undefined>;
 creation(id:string):Promise<Creation|undefined>;
}
/** Requires an already-open workspace DB. Cannot open/upgrade a database, seed, settle or enqueue. */
export function readonlyAgentReader(db:IDBDatabase):AgentReader {
 function get<T>(table:string,id:string):Promise<T|undefined>{
  return new Promise((resolve,reject)=>{
   const request=db.transaction(table,'readonly').objectStore(table).get(id);
   request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
  });
 }
 return {
  asset:id=>get('assets',id),card:id=>get('cards',id),job:id=>get('jobs',id),creation:id=>get('creations',id),
  saved:async owner=>(await get<{value:SavedParameters}>('meta','parameter-library:'+owner))?.value,
  ledger:async ()=>(await get<{value:Ledger}>('meta',lookDraftId))?.value,
  scanAssets:visit=>new Promise((resolve,reject)=>{
   const request=db.transaction('assets','readonly').objectStore('assets').openCursor();
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{try {
    const cursor=request.result;
    if(cursor&&visit(cursor.value))cursor.continue();else resolve();
   }catch(error){reject(error);}};
  })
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
export async function assetSummary(asset:AssetMeta):Promise<AssetSummary>{
 // No mutable metadata revision in the asset table. This digest only identifies the metadata view.
 const {id,name,kind}=asset;
 return {id,name,kind,revision:await digest([id,name,kind,asset.tags,asset.createdAt,asset.width,asset.height,asset.size])};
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
 search_assets:['selected image IDs or local catalogue grant','metadata view digest'],
 read_asset:['local image scope + explicit exact export reference for synthetic export','metadata view digest'],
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
 libraries:Record<string,Library>=workspaceParameterLibraries,clock:()=>number=Date.now):AgentSession{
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
   case 'search_assets':{
    const q=needle(r.query),n=pageNumber(r.page),matches:AssetMeta[]=[];let count=0;
    const visit=(a:AssetMeta)=>{
     current(revision);
     if(a.deletedAt===undefined&&(!r.types||r.types.includes(a.kind))&&[a.id,a.name,...a.tags,a.kind].some(v=>v.toLowerCase().includes(q))){
      if(count++>=n*pageSize)matches.push(a);
     }
     return matches.length<=pageSize;
    };
    if(s.assets.catalogue)await db.scanAssets(visit);
    else for(const id of [...new Set(s.assets.selected)].sort()){const a=await db.asset(id);if(a&&!visit(a))break;}
    return {items:await Promise.all(matches.slice(0,pageSize).map(assetSummary)),nextPage:matches.length>pageSize?n+1:null};
   }
   case 'read_asset':{
    if(r.purpose!=='inspect'&&r.purpose!=='synthetic-export')refuse('DENIED');
    if(!s.assets.catalogue&&!s.assets.selected.includes(r.assetRef.id))refuse('DENIED');
    if(r.purpose==='synthetic-export'&&!s.assets.syntheticExport.some(a=>same(a,r.assetRef)))refuse('DENIED');
    const a=await db.asset(r.assetRef.id);if(!a||a.deletedAt!==undefined)refuse('DENIED');
    const result=await assetSummary(a);if(!same(result,r.assetRef))refuse('STALE');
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
  discuss(input){let rev=-1;try{
   const s=scope();rev=s.revision;return {sessionId,scopeRevision:rev,ok:true,data:discussText(input,s.plan)};
  }catch(error){return failure(error,rev);}}
 };
}
