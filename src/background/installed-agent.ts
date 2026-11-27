import {readDirectorCatalog,changeDirectorCatalog} from './director-profiles';
import {directorKey,directorFacets} from '../shared/director-profiles';
import rolePackage from '../shared/global-agent-professional/role-package.json';
import type {Store} from './store';
import {createAgentSession,readonlyAgentReader,type AgentScope} from './global-agent';
import {createAgentTransactions} from './global-agent-g2';
import {lookDraftId,type Ledger} from './look-draft';
import {identitySnapshot} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs} from '../shared/preparation';
import {workspaceParameterLibraries} from '../shared/parameter-catalog';
import {validatePhotography} from '../shared/photography-registry';
import type {CharacterCard,Preferences,Template,WorkbenchDraft} from '../shared/types';
import type {AgentPlan,Edit,PlanApproval} from '../shared/global-agent-g2';
import type {AgentSession} from '../shared/global-agent';
import type {Fields} from '../shared/configurator';
import type {InstalledAgentOpen} from '../shared/installed-agent';

const owners=['camera_variation','lighting'];
const ttl=15*60*1000;
type LocalDraft={prefs?:Preferences;draft?:WorkbenchDraft};
type Reader=()=>Promise<LocalDraft>;
type Context=Awaited<ReturnType<typeof project>>;
type Session={
 id:string; key:string; expires:number; scope:AgentScope; state:Context; g1:AgentSession;
 tx?:ReturnType<typeof createAgentTransactions>; undoOps:Map<string,string>; approval?:PlanApproval; tokens:Set<string>; ops:Map<string,string>; valid:boolean;
 catalog:boolean; planId?:string;
};

export function isTrustedAgentPage(sender:chrome.runtime.MessageSender):boolean{
 let url:URL;
 try{url=new URL(sender.url??'about:blank');}catch{return false;}
 return sender.id===chrome.runtime.id&&url.protocol==='chrome-extension:'&&url.host===chrome.runtime.id&&
   url.pathname==='/index.html'&&!url.searchParams.has('embedded')&&!url.searchParams.has('tool')&&!url.searchParams.has('token')&&
   sender.frameId===0&&!!sender.documentId&&Number.isInteger(sender.tab?.id)&&Number.isInteger(sender.tab?.windowId);
}
function documentKey(sender:chrome.runtime.MessageSender){
 if(!isTrustedAgentPage(sender))throw Error('此操作需要从映作独立工作台打开');
 return JSON.stringify([sender.tab!.windowId,sender.tab!.id,sender.documentId]);
}

function mapPlan(template:Template){
 if(template.deletedAt!==undefined||template.kind!=='generation'||!template.photography)return;
 try{validatePhotography(template.photography);}catch{return;}
 const edits:Edit[]=[],unsupported:string[]=[];
 for(const module of template.photography.modules){
  function add(fields:Fields,allowed:string[],instanceId?:string){
   for(const field of new Set([...Object.keys(fields.selections),...Object.keys(fields.custom_values),...Object.keys(fields.colors??{})])){
    const options=fields.selections[field]??[];
    if(!options.length&&!fields.custom_values[field]&&!fields.colors?.[field])continue;
    if(!allowed.includes(field)||fields.custom_values[field]||fields.colors?.[field]||options.length!==1||options[0]==='@original'){
     unsupported.push([module.id,instanceId,field].filter(Boolean).join('/'));continue;
    }
    edits.push({id:[module.id,instanceId,field].filter(Boolean).join('/'),owner:module.id,field,optionId:options[0],...(instanceId?{instanceId}:{})});
   }
  }
  add(module.choice,module.id==='camera_variation'?['aspect_ratio','focal_length']:module.id==='lighting'?['CR']:[]);
  for(const layer of module.choice.layers??[])if(layer.enabled){
   if(module.id==='lighting'&&layer.instanceId)add(layer,['LH'],layer.instanceId);
   else unsupported.push(module.id+'/layer');
  }
  if(module.choice.supplement||module.choice.adoptedPalette||module.choice.gradingRecipe)unsupported.push(module.id+'/supplement');
 }
 return {plan:{id:template.id,revision:template.version,edits} satisfies AgentPlan,unsupported};
}

async function project(db:Store,legacy:Reader,requestedPlan?:string){
 const ledger=(await db.get('meta',lookDraftId))?.value as Ledger|undefined;
 const {draft={},prefs}=ledger?.schema===2?ledger:await legacy();
 const quick=prefs?.quick,inputs=normalizeGenerationInputs(draft.inputs??quick?.inputs,quick?.mode);
 const cards:CharacterCard[]=[];
 if(inputs.identity)for(const id of new Set([quick?.characterId,...inputs.additionalCardIds??[]])){
  const card=id?await db.get('cards',id):undefined;
  if(card&&card.deletedAt===undefined)cards.push(card);
 }
 const imageIds=[...(inputs.source&&draft.sourceId?[draft.sourceId,...inputs.extraSourceIds??[]]:[]),
  ...(inputs.decompose&&inputs.decomposeId?[inputs.decomposeId,...inputs.extraDecomposeIds??[]]:[]),
  ...(inputs.white&&inputs.whiteId?[inputs.whiteId,...inputs.extraWhiteIds??[]]:[]),
  ...(inputs.sketch&&inputs.sketchId?[inputs.sketchId]:[])];
 for(const card of cards){try{imageIds.push(...identitySnapshot(card).referenceIds);}catch{/* No usable identity reference. */}}
 const planId=requestedPlan??(inputs.recipe?inputs.generationRecipeId:undefined);
 const template=planId?await db.get('templates',planId):undefined;
 const mapped=template&&mapPlan(template);
 const cardVersions=cards.map(c=>({id:c.id,updatedAt:c.updatedAt}));
 const source=draftSignature([ledger?.creationKey,ledger?.epoch,quick?.characterId,draft.sourceId,inputs.identity,cardVersions,imageIds,template,draft.storyboard]);
 const signature=draftSignature([source,ledger?.revision,draft,quick]);
 return {ledger,template,mapped,draft,selected:[...new Set(imageIds)],cardVersions,source,signature};
}

/** In-memory proof of a live extension document. Resuming after a worker restart requires a new session. */
export function createInstalledAgent(db:Store,legacy:Reader=async()=>({})){
 const documents=new Map<string,Session>();
 const opening=new Map<string,string>();
 const active=(s:Session)=>s.valid&&s.expires>Date.now()&&documents.get(s.key)===s;
 async function open(key:string,message:any):Promise<InstalledAgentOpen>{
  const old=documents.get(key);if(old){old.valid=false;documents.delete(key);}
  for(const [k,s] of documents)if(!active(s))documents.delete(k);
  if(message.planId!==undefined&&(typeof message.planId!=='string'||message.planId.length>128))throw Error('方案编号无效');
  const id=crypto.randomUUID(),catalog=message.catalogue===true;
  opening.set(key,id);
  try{
   const [state,connection,catalogState]=await Promise.all([project(db,legacy,message.planId),db.open(),readDirectorCatalog(db)]);
   const custom=catalogState.versions.find(p=>directorKey(p)===catalogState.active);
   if(!catalogState.active||!custom&&catalogState.active!==rolePackage.roles[0].id)throw Error('本地导演已停用，请在岗位管理中启用');
   if(opening.get(key)!==id)throw Error('工作台会话已更换');
   const board=state.draft.storyboard,ledger=state.ledger,expires=Date.now()+ttl;
   const plan=state.mapped?.plan;
   const scope:AgentScope={workspaceId:connection.name,sessionId:id,revision:1,expiresAt:expires,owners:Object.keys(workspaceParameterLibraries),
    assets:{selected:state.selected,catalogue:catalog,syntheticExport:[]},cardIds:state.cardVersions.map(c=>c.id),jobIds:[],history:[],
    shotIds:board?.shots.map(shot=>shot.id)??[],...(board?{storyboard:{id:board.id,revision:String(board.revision)}}:{}),
    ...(ledger?{draft:{id:ledger.creationKey,revision:String(ledger.revision)}}:{}),...(plan?{plan:{id:plan.id,revision:plan.revision}}:{})};
   const s:Session={id,key,expires,scope,state,catalog,planId:message.planId,valid:true,undoOps:new Map(),ops:new Map(),tokens:new Set(),g1:undefined!};
   documents.set(key,s);
   s.g1=createAgentSession(readonlyAgentReader(connection),()=>active(s)?s.scope:undefined);
   if(!custom&&ledger&&plan?.edits.length&&state.template)s.tx=createAgentTransactions(connection,()=>active(s)?{
    workspaceId:scope.workspaceId,sessionId:id,scopeRevision:scope.revision,expiresAt:expires,
    creationKey:ledger.creationKey,owners,plan:{id:plan.id,revision:plan.revision}}:undefined,()=>s.approval,Date.now,
    {template:state.template,cards:state.cardVersions});
   const discovery=await s.g1.read({tool:'list_capabilities'});
   if(!active(s)||opening.get(key)!==id)throw Error('工作台会话已更换');
   const registered=new Set(discovery.ok?['list_capabilities',...discovery.data.filter(row=>row.availability==='available').flatMap(row=>row.operations)]:[]);
   const director=rolePackage.roles.find(role=>role.id==='portrait-director');
   if(!director||rolePackage.schemaVersion!==1)throw Error('导演岗位配置未就绪');
   const bindings=director.bindings.tools;
   const readTools=bindings.filter(tool=>tool.op==='agent.read'&&registered.has(tool.name)).map(tool=>tool.name);
   const missingTools=bindings.filter(tool=>!readTools.includes(tool.name));
   const role={id:custom?.id??director.id,version:custom?String(custom.version):director.version,name:custom?.name??director.name,
    ...(custom?{brief:custom.brief,guidance:directorFacets.filter(f=>custom.facets.includes(f.id)).map(f=>f.guidance)}:{}),readTools,missingTools:missingTools.map(t=>t.name),
    ready:discovery.ok&&!missingTools.some(tool=>tool.required)};
   return {role,sessionId:id,scopeRevision:scope.revision,capability:'local-rules',generation:'BLOCKED_MAPPING',
    ...(plan?{plan,planName:state.template!.name}:{}),unsupported:state.mapped?.unsupported??[],canApply:!!s.tx};
  }finally{if(opening.get(key)===id)opening.delete(key);}
 }

 return {async handle(message:any,sender:chrome.runtime.MessageSender){
  const key=documentKey(sender),op=message.op;
  if(op==='agent.roles.list')return readDirectorCatalog(db);
  if(op==='agent.roles.change'){
   const result=await changeDirectorCatalog(db,message.command??{});
   for(const previous of documents.values())previous.valid=false;
   documents.clear();opening.clear();return result;
  }
  if(op==='agent.open')return open(key,message);
  const s=documents.get(key);
  const denied=(reason:'DENIED'|'STALE'|'BLOCKED_MAPPING')=>op==='agent.read'||op==='agent.discuss'
   ?{ok:false,code:reason,sessionId:message.sessionId,scopeRevision:s?.scope.revision??0}:{ok:false,reason};
  if(!s||message.sessionId!==s.id||!active(s))return denied('DENIED');
  if(op==='agent.close'){s.valid=false;documents.delete(key);return true;}
  const current=()=>project(db,legacy,s.planId);
  const unchanged=async(field:'source'|'signature')=>{
   const latest=await current();return active(s)&&latest[field]===s.state[field];
  };
  const observed=await current();
  if(!active(s))return denied('DENIED');
  if(observed.source!==s.state.source)return denied('STALE');
  if(op==='agent.undoCheck'){
   if(!s.tx||!s.undoOps.has(message.operationId))return denied('DENIED');
   return s.tx.checkUndo(message.operationId);
  }
  if(op==='agent.undoPreview'||op==='agent.undoConfirm'){
   if(!s.tx||!s.ops.has(message.originalOperationId))return denied('DENIED');
   if(op==='agent.undoPreview')return s.tx.previewUndo(message.originalOperationId);
   if(typeof message.token!=='string'||typeof message.operationId!=='string'||!message.operationId.length||
      message.operationId.length>128||s.approval||s.ops.has(message.operationId))return denied('DENIED');
   const prior=s.undoOps.get(message.operationId);
   if(prior&&prior!==message.token)return denied('DENIED');
   const approval={token:message.token,operationId:message.operationId};s.approval=approval;
   try{
    const reply=await s.tx.undo(message.originalOperationId,approval);
    if(reply.ok)s.undoOps.set(approval.operationId,approval.token);
    return reply;
   }finally{s.approval=undefined;}
  }
  if(op==='agent.check'){
   if(!s.tx||!s.ops.has(message.operationId))return denied('DENIED');
   const reply=await s.tx.check(message.operationId);
   return await unchanged('source')?reply:denied('STALE');
  }
  if(op==='agent.confirm'&&s.ops.has(message.operationId)){
   if(s.ops.get(message.operationId)!==message.token||!s.tx)return denied('DENIED');
   const prior=await s.tx.check(message.operationId);
   if(prior.ok&&prior.value)return await unchanged('source')?prior:denied('STALE');
   return {ok:false,reason:'INTERRUPTED'};
  }
  if(observed.signature!==s.state.signature)return denied('STALE');
  if(op==='agent.read'||op==='agent.discuss'){
   const reply=op==='agent.read'?await s.g1.read(message.request):s.g1.discuss({userText:message.userText});
   const after=await current();return active(s)&&after.signature===s.state.signature?reply:denied('STALE');
  }
  if(!s.tx||!s.state.mapped||!['agent.preview','agent.confirm'].includes(op))return denied('BLOCKED_MAPPING');
  if(op==='agent.preview'){
   if(message.excluded!==undefined&&!Array.isArray(message.excluded))return denied('DENIED');
   const reply=await s.tx.preview(s.state.mapped.plan,message.excluded);
   if(!await unchanged('signature'))return denied('STALE');
   if(reply.ok){if(s.tokens.size>=32)s.tokens.delete(s.tokens.values().next().value!);s.tokens.add(reply.value.token);}
   return reply;
  }
  if(typeof message.token!=='string'||!s.tokens.has(message.token)||typeof message.operationId!=='string'||
     !message.operationId.length||message.operationId.length>128||s.approval)return denied('DENIED');
  const approval={token:message.token,operationId:message.operationId};s.approval=approval;s.tokens.delete(approval.token);
  s.ops.set(approval.operationId,approval.token);
  try{return await s.tx.apply(approval);}finally{s.approval=undefined;}
 }};
}
