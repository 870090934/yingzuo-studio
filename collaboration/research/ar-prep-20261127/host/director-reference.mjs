// Offline reference only. host.current() supplies an already scoped, disposable projection.
// A production RPC, grant service, transport, proposal store and apply path are outside this module.
import {workspaceParameterLibraries} from '../../../../src/shared/parameter-catalog.ts';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {draftSignature} from '../../../../src/shared/draft-comparison.ts';

// Match the host's digest of the actual definition, including user-edited options.
export function definitionBinding(lib){
 return {version:lib.version,digest:createHash('sha256').update(draftSignature(lib)).digest('hex')};
}

const ops=new Set(['describe_context','search_professional_library','describe_selected_assets','describe_storyboard','validate_candidate_readonly']);
const schema={
 describe_context:['requestedOwners','shotId'],search_professional_library:['owner','query'],
 describe_selected_assets:['assetRole'],describe_storyboard:['planRef'],validate_candidate_readonly:['proposal']
};
function shape(input,required,optional=[]){
 return input!==null&&typeof input==='object'&&!Array.isArray(input)&&required.every(k=>Object.hasOwn(input,k))&&
  Object.keys(input).every(k=>required.includes(k)||optional.includes(k));
}
const unavailable=reason=>({status:'BLOCKED_MAPPING',reason});
export function directorReader(host){
 return async function read(op,request){
  if(!ops.has(op)||!shape(request,['scopeRef'],schema[op]))return unavailable('unsupported_request');
  // The transport principal and grant belong to the host closure, not to model-supplied arguments.
  const scope=host.current(request.scopeRef);
  if(!scope||!scope.operations.includes(op))return unavailable('scope_unavailable');
  const owned=id=>scope.owners.includes(id)&&Object.hasOwn(workspaceParameterLibraries,id);
  if(op==='describe_context'){
   const owners=request.requestedOwners??[];
   if(!Array.isArray(owners)||!owners.every(owned)||request.shotId!==scope.shotId)return unavailable('outside_projection');
   return {status:'observed',shotId:scope.shotId,versions:structuredClone(scope.versions),
    fields:structuredClone(scope.fields.filter(f=>owners.includes(f.owner)))};
  }
  if(op==='search_professional_library'){
   if(!owned(request.owner)||typeof request.query!=='string'||!request.query.trim())return unavailable('owner_or_query');
   const lib=workspaceParameterLibraries[request.owner];
   // The study resolves only the exact packaged revision. Custom or archived library retrieval is separate.
   if(!isDeepStrictEqual(scope.builtinBindings[request.owner],definitionBinding(lib)))return unavailable('owner_revision_missing');
   const rows=lib.variables.flatMap(v=>v.options.filter(o=>[o.id,o.name].some(s=>s.includes(request.query)))
    .map(o=>({variable:v.id,id:o.id,name:o.name,description:o.description??''})));
   return {status:'observed',owner:request.owner,version:lib.version,options:rows.slice(0,20),more:rows.length>20};
  }
  if(op==='describe_selected_assets'){
   if(typeof request.assetRole!=='string')return unavailable('missing_role');
   const assets=[];
   for(const a of scope.selected.filter(a=>a.role===request.assetRole)){
    const meta=await host.readMetadata(a.id);
    if(!meta||meta.deletedAt||String(meta.createdAt)!==a.revision)return unavailable('stale_asset');
    assets.push({id:a.id,revision:a.revision,role:a.role,purpose:a.purpose,index:a.index});
   }
   if(!isDeepStrictEqual(host.current(request.scopeRef),scope))return unavailable('scope_changed');
   return {status:'observed',assets};
  }
  if(op==='describe_storyboard'){
   return scope.board&&request.planRef===scope.board.id?{status:'observed',plan:structuredClone(scope.board)}:unavailable('outside_plan');
  }
  const p=request.proposal;
  if(!shape(p,['proposalId','sourceScope','owner','variableId','shotId','instanceId','before','after','versionBindings','intent','expectedEffect','evidence','unknowns','requiredConfirmations'])||
   !['proposalId','intent','expectedEffect'].every(k=>typeof p[k]==='string'&&p[k].trim())||
   !['evidence','unknowns','requiredConfirmations'].every(k=>Array.isArray(p[k])&&p[k].every(s=>typeof s==='string'))||
   !p.evidence.length||!p.requiredConfirmations.length)return unavailable('invalid_proposal');
  if(p.sourceScope!==scope.ref||p.shotId!==scope.shotId||!isDeepStrictEqual(p.versionBindings,scope.versions))return unavailable('stale_or_foreign_scope');
  const field=scope.fields.find(f=>f.owner===p.owner&&f.variableId===p.variableId&&f.instanceId===p.instanceId);
  if(!owned(p.owner)||!field||!isDeepStrictEqual(field.value,p.before))return unavailable('unknown_address_or_value');
  if(field.locked)return {status:'locked',canPresentForAdoption:false};
  const lib=workspaceParameterLibraries[p.owner],v=lib.variables.find(v=>v.id===field.variableId);
  if(!isDeepStrictEqual(scope.builtinBindings[p.owner],definitionBinding(lib))||!v||!v.options.some(o=>o.id===p.after))return unavailable('requires_original_owner');
  // Typed RGB, repeats and compound/derived changes require an owner preview; never label these as executable here.
  if(v.scope||lib.repeat||p.instanceId!==null)return unavailable('requires_original_owner');
  return {status:'valid_for_owner_preview_only',address:{owner:p.owner,variableId:p.variableId,shotId:p.shotId},
   before:p.before,after:p.after,requiredConfirmations:structuredClone(p.requiredConfirmations)};
 };
}

// Receives a NORMALIZED synthetic event; no SDK clients, sockets, credentials or fallback handlers.
// Transport-envelope validation (including event origin/session association) would belong to each adapter.
export async function interpretReply(session,event,read){
 if(session.state!=='connected')return {status:'unavailable',retry:false};
 if(event.session!==session.id||event.channel!==session.channel)return unavailable('foreign_reply');
 if(event.type==='disconnect'||event.type==='cancel')return {status:'stopped',retry:false};
 if(event.type==='refusal'||event.type==='incomplete')return {status:event.type};
 if(event.type!=='complete'||typeof event.text!=='string')return unavailable('unexpected_event');
 if(session.channel==='web')return {status:'text_only',text:event.text};
 if(session.channel!=='api'&&session.channel!=='codex')return unavailable('unknown_channel');
 let proposal;try{proposal=JSON.parse(event.text)}catch{return unavailable('invalid_json')}
 return read('validate_candidate_readonly',{scopeRef:session.scopeRef,proposal});
}
