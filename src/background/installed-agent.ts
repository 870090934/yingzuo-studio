import {readDirectorCatalog,changeDirectorCatalog} from './director-profiles';
import {directorDefinitionKey,directorKey,directorFacets,initialDirectorCatalog,type DirectorCatalog} from '../shared/director-profiles';
import rolePackage from '../shared/global-agent-professional/role-package.json';
import {directorReasoningModels,unboundDirectorModels,type DirectorModels,type DirectorReasoningModel} from '../shared/director-models';
import {EVOLINK_MODELS} from '../shared/evolink';
import {preparationChoices} from './preparation-routing';
import {preparationImageStages} from '../shared/function-bindings';
import {directorProfessionalContract,buildDirectorAdvisoryInstructions,type DirectorWorkflow} from '../shared/global-agent-professional/professional-contract';
import {matchesDirectorSchema} from '../shared/director-schema';
import {reviewDirectorSuggestion,type SuggestionReviewInput} from '../shared/global-agent-professional/suggestion-preview';
import type {DirectorAdvice} from '../shared/installed-agent';
import {readProfessionalMix} from './professional-mix';
import {professionalMixExclusions} from '../shared/professional-mix';
import type {DraftAdvisory} from './p06-advisory';
import {draftToolNames} from '../shared/p06-advisory';
import type {Store} from './store';
import {createAgentSession,readonlyAgentReader,type AgentScope} from './global-agent';
import {createAgentTransactions} from './global-agent-g2';
import {lookDraftId,type Ledger} from './look-draft';
import {identitySnapshot} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs} from '../shared/preparation';
import {photographyLibraries,workspaceParameterLibraries} from '../shared/parameter-catalog';
import {validatePhotography} from '../shared/photography-registry';
import type {CharacterCard,Preferences,Template,WorkbenchDraft} from '../shared/types';
import type {AgentPlan,Edit,PlanApproval} from '../shared/global-agent-g2';
import type {AgentSession} from '../shared/global-agent';
import {layerContributes,type Fields} from '../shared/configurator';
import type {InstalledAgentOpen,ModelEvidence} from '../shared/installed-agent';

const owners=['camera_variation','lighting'];
const ttl=15*60*1000;
type LocalDraft={prefs?:Preferences;draft?:WorkbenchDraft};
type Reader=()=>Promise<LocalDraft>;
type Context=Awaited<ReturnType<typeof project>>;
export interface DirectorModelBridge {
 probeReasoning(model:DirectorReasoningModel):Promise<boolean>;
 probeExecution():Promise<boolean>;
 ask(model:DirectorReasoningModel,text:string):Promise<string>;
 advice?(model:DirectorReasoningModel,text:string,workflow:DirectorWorkflow):Promise<unknown>;
}
type Session={
 suggestions?:{candidateId:string;revision:number;rows:DirectorAdvice['suggestions']};
 id:string; key:string; expires:number; scope:AgentScope; state:Context; g1:AgentSession;
 tx?:ReturnType<typeof createAgentTransactions>; undoOps:Map<string,string>; approval?:PlanApproval; tokens:Set<string>; ops:Map<string,string>; valid:boolean;
 catalog:boolean; planId?:string; roleKey:string; roleRevision:number; facets?:string[]; models:DirectorModels; reads:Set<string>;
 evidence:{reasoning:ModelEvidence;execution:ModelEvidence};probes:Set<keyof DirectorModels>;observedReplies:Set<'text'|DirectorWorkflow>; question?:{token:string;text:string;workflow?:DirectorWorkflow;expires:number};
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
   if(module.id==='lighting'&&layer.instanceId&&layer.selections.LS?.length&&layerContributes(photographyLibraries.lighting,module.choice,layer))add(layer,['LH'],layer.instanceId);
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
  ...(inputs.sketch&&inputs.sketchId?[inputs.sketchId]:[]),...(inputs.depth&&inputs.depthId?[inputs.depthId]:[])];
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
export function createInstalledAgent(db:Store,legacy:Reader=async()=>({}),bridge?:DirectorModelBridge){
 const documents=new Map<string,Session>();
 const opening=new Map<string,string>();
 const active=(s:Session)=>s.valid&&s.expires>Date.now()&&documents.get(s.key)===s;
 async function open(key:string,message:any,ratioOnly=false):Promise<InstalledAgentOpen>{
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
   if(ratioOnly){
    const mapped=state.mapped;
    if(board||!mapped||!state.template||state.template.id!==message.planId||state.template.version!==message.version)throw Error('当前方案或工作台范围已变化，请重新核对画幅');
    const edits=mapped.plan.edits.filter(edit=>edit.owner==='camera_variation'&&edit.field==='aspect_ratio'&&!edit.instanceId);
    if(edits.length!==1)throw Error('当前方案没有唯一可采用的画幅');
    state.mapped={...mapped,plan:{...mapped.plan,edits}};
   }
   const plan=state.mapped?.plan;
   const scope:AgentScope={workspaceId:connection.name,sessionId:id,revision:1,expiresAt:expires,owners:Object.keys(workspaceParameterLibraries),artVocabulary:true,
    assets:{selected:state.selected,catalogue:catalog,syntheticExport:[]},cardIds:state.cardVersions.map(c=>c.id),jobIds:[],history:[],
    shotIds:board?.shots.map(shot=>shot.id)??[],...(board?{storyboard:{id:board.id,revision:String(board.revision)}}:{}),
    ...(ledger?{draft:{id:ledger.creationKey,revision:String(ledger.revision)}}:{}),...(plan?{plan:{id:plan.id,revision:plan.revision}}:{})};
   const roleKey=directorDefinitionKey(catalogState)!;
   const s:Session={roleKey,facets:custom?.facets,roleRevision:catalogState.revision,models:catalogState.modelsByVersion?.[roleKey]??unboundDirectorModels(),
    reads:new Set(),probes:new Set(),observedReplies:new Set(),evidence:{reasoning:'unchecked',execution:'unchecked'},id,key,expires,scope,state,catalog,planId:message.planId,valid:true,undoOps:new Map(),ops:new Map(),tokens:new Set(),g1:undefined!};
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
   const readTools=bindings.filter(tool=>tool.op==='agent.read'&&registered.has(tool.name)&&directorProfessionalContract.tools.some(t=>t.tool===tool.name)).map(tool=>tool.name);
   s.reads=new Set(readTools);
   const missingTools=bindings.filter(tool=>!readTools.includes(tool.name));
   const role={id:custom?.id??director.id,version:custom?String(custom.version):director.version,name:custom?.name??director.name,
    ...(custom?{brief:custom.brief,guidance:directorFacets.filter(f=>custom.facets.includes(f.id)).map(f=>f.guidance)}:{}),readTools,missingTools:missingTools.map(t=>t.name),
    ready:discovery.ok&&!missingTools.some(tool=>tool.required)};
   return {role,sessionId:id,scopeRevision:scope.revision,capability:'local-rules',generation:'BLOCKED_MAPPING',
    ...(plan?{plan,planName:state.template!.name}:{}),unsupported:state.mapped?.unsupported??[],canApply:!!s.tx};
  }finally{if(opening.get(key)===id)opening.delete(key);}
 }

 function draftAuthority(sessionId:string,sender:chrome.runtime.MessageSender){
  const s=documents.get(documentKey(sender));
  if(!s||s.id!==sessionId||!active(s))throw Error('DENIED');
  const check=()=>{if(!active(s))throw Error('DENIED');};
  const validate=(catalog:DirectorCatalog)=>{
   check();if(directorDefinitionKey(catalog)!==s.roleKey||catalog.revision!==s.roleRevision)throw Error('DENIED');
  };
  return {sessionId,check,verify:async()=>validate(await readDirectorCatalog(db)),
   guards:[{table:'meta' as const,id:'directorProfiles:v1',update:(row:{value:DirectorCatalog}|undefined)=>validate(row?.value??initialDirectorCatalog())}]};
 }
 return {draftAuthority,async handle(message:any,sender:chrome.runtime.MessageSender,draftTools?:DraftAdvisory){
  const document=documentKey(sender);
  const ratioOnly=typeof message.op==='string'&&message.op.startsWith('professionalMix.ratio.');
  const key=ratioOnly?document+'/professionalMix.ratio':document;
  const op=ratioOnly?'agent.'+message.op.slice('professionalMix.ratio.'.length):message.op;
  if(ratioOnly&&!['agent.open','agent.close','agent.preview','agent.confirm','agent.check','agent.undoPreview','agent.undoConfirm','agent.undoCheck'].includes(op))throw Error('当前画幅操作未登记');
  if(op==='agent.roles.list')return readDirectorCatalog(db);
  if(op==='agent.roles.change'){
   const result=await changeDirectorCatalog(db,message.command??{});
   for(const previous of documents.values())previous.valid=false;
   documents.clear();opening.clear();return result;
  }
  if(op==='agent.open')return open(key,message,ratioOnly);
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
  if(op==='agent.suggestions'){
   if(Object.keys(message).some(k=>!['portraitStudio','op','sessionId','request'].includes(k)))return denied('DENIED');
   const req=message.request,doc=sender.documentId!;
   if(!req||typeof req!=='object'||Array.isArray(req))return denied('DENIED');
   const authority=draftAuthority(s.id,sender);
   const checkDraft=draftTools?.suggestionAccess(doc,s.id);
   await authority.verify();
   const plan=s.state.mapped?.plan;
   if(req.op==='fromPlan'&&Object.keys(req).length===1){
    if(!s.tx||!plan?.edits.length)return denied('BLOCKED_MAPPING');
    s.suggestions={candidateId:crypto.randomUUID(),revision:1,rows:[{target:'plan',change:'核对当前摄影方案中要采用的字段。',criterion:'依据原配置器的当前值、目标值和方案修订逐项检查。'}]};
    return {ok:true};
   }
   if(req.op==='list'&&Object.keys(req).length===1){
    const target=await draftTools?.suggestionTarget(doc,s.id);
    await authority.verify();
    if(!await unchanged('signature'))return denied('STALE');
    if(target)checkDraft?.();
    return {ok:true,candidate:s.suggestions??null,fields:s.tx?plan?.edits??[]:[],draft:target??null};
   }
   const record=s.suggestions;
   if(!['review','prepareDraft'].includes(req.op)||Object.keys(req).some(k=>!['op','candidateId','revision','suggestionIndex','fieldId','draftSelection'].includes(k))||
    !record||req.candidateId!==record.candidateId||req.revision!==record.revision||!Number.isSafeInteger(req.suggestionIndex)||
    !record.rows[req.suggestionIndex]||(req.fieldId!==undefined&&typeof req.fieldId!=='string')||
    (req.fieldId!==undefined&&req.draftSelection!==undefined))return denied('DENIED');
   const candidate={candidateId:record.candidateId,revision:record.revision,suggestionIndex:req.suggestionIndex,suggestion:record.rows[req.suggestionIndex]};
   const area=candidate.suggestion.target;
   let input:SuggestionReviewInput|undefined;
   if((area==='profession'||area==='plan')&&req.fieldId&&s.tx&&plan&&plan.edits.some(e=>e.id===req.fieldId)){
    const mix=await readProfessionalMix(db,{sources:[{id:plan.id,version:plan.revision,role:'main'}],scope:{kind:'workbench'},selected:[req.fieldId]},new Set(owners));
    if(mix.handoff){
     const result=await s.tx.preview(plan,professionalMixExclusions(mix.handoff,plan));
     if(result.ok)input={kind:'professional',selection:candidate,handoff:mix.handoff,preview:result.value};
    }
   }
   if((area==='editor'||area==='local_edit')&&req.draftSelection&&draftTools&&checkDraft){
    checkDraft();
    const selected=req.draftSelection;
    const target=await draftTools.suggestionTarget(doc,s.id);
    if(target&&Object.keys(selected).every(k=>['binding','paragraphId'].includes(k))&&draftSignature(selected.binding)===draftSignature(target.binding)){
     const row=target.paragraphs.find(p=>p.paragraphId===selected.paragraphId);
     const text=candidate.suggestion.change;
     const requested=row?{kind:'paragraphText' as const,paragraphId:row.paragraphId,expectedParagraphRevision:row.paragraphRevision,source:row.source,text}:
      selected.paragraphId===null&&!target.paragraphs.length?{kind:'freeText' as const,source:{kind:'manual' as const},text}:undefined;
     if(requested){
      const preview=await draftTools.tool(doc,s.id,{op:'p06.preview',...target.binding,expectedRevision:target.binding.draftRevision,changes:[requested]});
      if(preview.status==='preview'&&'deltas' in preview&&preview.deltas&&preview.capability)
       input={kind:'draft',selection:candidate,binding:target.binding,requested,preview:{...target.binding,status:'preview',capability:preview.capability==='trustedConfirm'?'trustedConfirm':'previewOnly',deltas:preview.deltas}};
     }
    }
   }
   await authority.verify();
   if(!await unchanged('signature')||s.suggestions!==record)return denied('STALE');
   if(input?.kind==='draft')checkDraft!();
   const review=reviewDirectorSuggestion(candidate,input);
   if(req.op==='prepareDraft'){
    if(!draftTools||input?.kind!=='draft'||review.state!=='owner-preview'||review.owner!=='draft')return denied('DENIED');
    const {binding,requested}=input;
    const proposal=await draftTools.tool(doc,s.id,{op:'p06.propose',...binding,changes:[requested]});
    if(proposal.status!=='advisory'||s.suggestions!==record)return denied('STALE');
    checkDraft!();
    const prepared=await draftTools.prepare(doc,s.id,binding,review.differences[0].key,[requested],undefined,()=>{
     checkDraft!();if(s.suggestions!==record)throw Error('STALE_PREVIEW');
    });
    checkDraft!();
    if(s.suggestions!==record)return denied('STALE');
    return {ok:true,review,prepared};
   }
   return {ok:true,review};
  }
  if(typeof op==='string'&&op.startsWith('agent.models.')){
   const action=op.slice('agent.models.'.length);
   const inputs:Record<string,string[]>={discover:[],suggest:['stage'],professional:['workflow'],probe:['lane'],previewQuestion:['text','workflow'],confirmQuestion:['token']};
   if(!Object.hasOwn(inputs,action)||Object.keys(message).some(k=>!['portraitStudio','op','sessionId',...inputs[action]].includes(k)))return denied('DENIED');
   const roleUnchanged=async()=>{
    const c=await readDirectorCatalog(db);
    return active(s)&&directorDefinitionKey(c)===s.roleKey&&c.revision===s.roleRevision;
   };
   if(!await roleUnchanged())return denied('STALE');
   if(action==='discover')return {ok:true,roleKey:s.roleKey,revision:s.roleRevision,bindings:{...s.models},
    reasoningModels:[...directorReasoningModels],executionModels:EVOLINK_MODELS.map(m=>m.id),
    evidence:{...s.evidence},verifiedResponses:[...s.observedReplies],purposes:{read:[...s.reads],suggest:'local',apply:s.tx?'confirmed-plan':'unavailable',
    textQuestion:s.models.reasoning?'explicit-confirmation':'unbound',imageExecution:'BLOCKED_MAPPING'},quote:null};
   const workflow=message.workflow as DirectorWorkflow|undefined;
   if(workflow!==undefined&&(typeof workflow!=='string'||!Object.hasOwn(directorProfessionalContract.workflow,workflow)))return denied('DENIED');
   if(action==='professional'){
    if(!workflow)return denied('DENIED');
    const spec=directorProfessionalContract;
    return {ok:true,workflow,roleKey:s.roleKey,contractVersion:spec.contractVersion,
     instructions:buildDirectorAdvisoryInstructions(workflow,{facets:s.facets}),outputSchema:spec.roleOutputSchema,
     tools:spec.tools.filter(t=>s.reads.has(t.tool)),localTargets:s.tx?spec.ownerTargets:[],structuredRemote:!s.facets&&!!bridge?.advice,
     structuredStatus:s.facets||!bridge?.advice?'unmapped':!s.models.reasoning?'unbound':
      s.observedReplies.has(workflow)?'validated-reply':s.evidence.reasoning==='isolated-thread'?'isolated-thread':s.evidence.reasoning};
   }
   if(action==='suggest'){
    if(!preparationImageStages.some(stage=>stage===message.stage))return denied('BLOCKED_MAPPING');
    const choice=s.state.template&&preparationChoices([s.state.template],message.stage)[0];
    return {ok:true,kind:'suggestion',stage:message.stage,roleKey:s.roleKey,roleModel:s.models.execution,
     recipe:choice?{id:choice.id,version:choice.version,model:choice.options?.model??null,available:choice.available}:null,
     conflict:!!(choice?.options&&s.models.execution&&choice.options.model!==s.models.execution),
     executable:false,quote:null};
   }
   if(!bridge)return denied('BLOCKED_MAPPING');
   if(action==='probe'){
    const lane:unknown=message.lane;
    if(lane!=='reasoning'&&lane!=='execution')return denied('DENIED');
    const model=s.models[lane];if(!model)return denied('BLOCKED_MAPPING');
    if(s.probes.has(lane))return denied('DENIED');
    s.probes.add(lane);s.evidence[lane]='unchecked';
    if(lane==='reasoning'){delete s.question;delete s.suggestions;s.observedReplies.clear();}
    let reachable=false;
    try{reachable=lane==='reasoning'?await bridge.probeReasoning(s.models.reasoning!):await bridge.probeExecution();}catch{/* Public evidence only. */}finally{s.probes.delete(lane);}
    if(!await roleUnchanged()||!await unchanged('signature'))return denied('STALE');
    const status=reachable?(lane==='reasoning'?'isolated-thread':'account-reachable'):'unavailable';
    s.evidence[lane]=status;return {ok:true,lane,model,status,modelExecution:'unverified',quote:null};
   }
   const model=s.models.reasoning;
   if(!model||s.evidence.reasoning!=='isolated-thread')return denied('BLOCKED_MAPPING');
   if(action==='previewQuestion'){
    const text=message.text;
    if(typeof text!=='string'||!text.trim()||text.length>4000)return denied('DENIED');
    if(workflow&&(s.facets||!bridge.advice))return denied('BLOCKED_MAPPING');
    s.question={text,...(workflow?{workflow}:{}),token:crypto.randomUUID(),expires:Math.min(s.expires,Date.now()+60000)};
    return {ok:true,model,text,...(workflow?{workflow}:{}),token:s.question.token,expires:s.question.expires};
   }
   const question=s.question;
   if(!question||message.token!==question.token||question.expires<=Date.now())return denied('DENIED');
   delete s.question;
   // The native adapter checks the exact model again before sending this one explicit question.
   try{
    if(question.workflow){
     const advice=await bridge.advice!(model,question.text,question.workflow);
     if(!await roleUnchanged()||!await unchanged('signature'))return denied('STALE');
     if(!advice||!matchesDirectorSchema(advice,directorProfessionalContract.roleOutputSchema)||
        (advice as import('../shared/installed-agent').DirectorAdvice).observations.some(o=>o.basis==='visible'))return {ok:false,reason:'INVALID_OUTPUT'};
     s.suggestions={candidateId:crypto.randomUUID(),revision:1,rows:structuredClone((advice as DirectorAdvice).suggestions)};
     s.observedReplies.add(question.workflow);return {ok:true,model,workflow:question.workflow,advice};
    }
    const text=await bridge.ask(model,question.text);
    if(!await roleUnchanged()||!await unchanged('signature'))return denied('STALE');
    s.observedReplies.add('text');return {ok:true,model,text};
   }catch{return {ok:false,reason:'UNKNOWN'};}
  }
  if(op==='agent.read'||op==='agent.discuss'){
   const doc=sender.documentId!,req=message.request;
   const draftTool=req?.tool??req?.op;
   if(draftTools&&op==='agent.read'&&draftToolNames.some(name=>name===draftTool)){
    const {tool,...fields}=req;
    if(tool&&Object.hasOwn(fields,'op'))return denied('DENIED');
    const data=await draftTools.tool(doc,s.id,tool?{op:tool,...fields}:fields);
    return {ok:true,sessionId:s.id,scopeRevision:s.scope.revision,data};
   }
   if(draftTools&&op==='agent.discuss'&&typeof message.userText==='string'&&message.userText.length<=4000&&(message.draftIntent===true||/草稿|本稿|这段|本段|当前稿|所选段|当前段/.test(message.userText))){
    const advice=await draftTools.discuss(doc,s.id,message.userText);
    if(advice)return {ok:true,sessionId:s.id,scopeRevision:s.scope.revision,data:{intent:'advice',state:'DISCUSSING',draftAdvice:advice}};
   }
   if(op==='agent.read'){
    const tool=directorProfessionalContract.tools.find(t=>t.tool===message.request?.tool);
    if(!tool||!s.reads.has(tool.tool)||!matchesDirectorSchema(message.request,tool.inputSchema))return denied('DENIED');
   }
   const reply=op==='agent.read'?await s.g1.read(message.request):s.g1.discuss({userText:message.userText});
   if(draftTools&&op==='agent.read'&&req?.tool==='list_capabilities'&&reply.ok&&Array.isArray(reply.data)){
    const additions=await draftTools.capabilities(doc,s.id);
    const after=await current();
    if(!active(s)||after.signature!==s.state.signature)return denied('STALE');
    return {...reply,data:[...reply.data,...additions]};
   }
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
