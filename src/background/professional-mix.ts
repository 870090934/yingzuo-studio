import {draftSignature} from '../shared/draft-comparison';
import {photographyLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {professionalMixHandoff,professionalMixTemplate,professionalRelations,reviewProfessionalMix,
 type ProfessionalMixOwner,type ProfessionalMixReadback,type ProfessionalMixRequest,type ProfessionalMixTarget} from '../shared/professional-mix';
import type {Template} from '../shared/types';
import {effectiveBlocks,lookDraftId,type Ledger} from './look-draft';
import {recoverChoice} from './look-owners';
import type {Store} from './store';

const ids=['camera_variation','lighting'] as const;
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
const key=(value:unknown):value is string=>typeof value==='string'&&/^[\w/-]{1,303}$/.test(value);
const bad=()=>Error('专业混合的来源、版本或作用范围无效');
function get<T>(store:IDBObjectStore,id:string):Promise<T|undefined>{
 return new Promise((resolve,reject)=>{const req=store.get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
function target(value:ProfessionalMixTarget){
 if(!value||!validId(value.owner)||!validId(value.field)||value.instanceId!==undefined&&!validId(value.instanceId))throw bad();
 return {owner:value.owner,field:value.field,...(value.instanceId?{instanceId:value.instanceId}:{})};
}
function requestFrom(input:unknown):ProfessionalMixRequest{
 const value=input as ProfessionalMixRequest;
 if(!value||!Array.isArray(value.sources)||!value.sources.length||value.sources.length>8)throw bad();
 if(value.sources.filter(source=>source?.role==='main').length!==1)throw bad();
 const sources=value.sources.map(source=>{
  if(!source||!validId(source.id)||!Number.isSafeInteger(source.version)||source.version<1||
     !['main','auxiliary'].includes(source.role)||source.strength!==undefined&&!Number.isFinite(source.strength)||
     source.targets!==undefined&&(!Array.isArray(source.targets)||source.targets.length>64))throw bad();
  return {id:source.id,version:source.version,role:source.role,strength:source.strength,targets:source.targets?.map(target)};
 });
 const scope=value.scope;
 if(!scope||!(scope.kind==='workbench'||scope.kind==='shot'&&validId(scope.planId)&&validId(scope.shotId)))throw bad();
 if(value.policy!==undefined&&!['locked','coordinated','free'].includes(value.policy))throw bad();
 if(value.selected!==undefined&&(!Array.isArray(value.selected)||value.selected.length>64||!value.selected.every(key)))throw bad();
 if(value.resolutions!==undefined&&(!value.resolutions||typeof value.resolutions!=='object'||Array.isArray(value.resolutions)||
    Object.keys(value.resolutions).length>64||Object.entries(value.resolutions).some(([row,option])=>!key(row)||!validId(option))))throw bad();
 if(value.saveName!==undefined&&(typeof value.saveName!=='string'||value.saveName.length>80))throw bad();
 return {...value,sources,scope:scope.kind==='workbench'?{kind:'workbench'}:{kind:'shot',planId:scope.planId,shotId:scope.shotId}};
}

/** Registration is owned by the trusted standalone workbench host. */
export async function readProfessionalMix(db:Store,input:unknown,allowedOwners:ReadonlySet<string>):Promise<ProfessionalMixReadback>{
 const request=requestFrom(input);
 const connection=await db.open();
 const tx=connection.transaction(['meta','templates'],'readonly'),meta=tx.objectStore('meta'),templates=tx.objectStore('templates');
 const [ledgerRow,ownerRows,sourceRows]=await Promise.all([
  get<{value:Ledger}>(meta,lookDraftId),
  Promise.all(ids.filter(id=>allowedOwners.has(id)).map(async id=>[id,await get<{value:SavedParameters}>(meta,'parameter-library:'+id)] as const)),
  Promise.all(request.sources.map(ref=>get<Template>(templates,ref.id))),
 ]);
 const ledger=ledgerRow?.value?.schema===2?ledgerRow.value:undefined;
 if(request.scope.kind==='shot'){
  const {planId,shotId}=request.scope,board=ledger?.draft.storyboard;
  if(board?.id!==planId||!board.shots.some(shot=>shot.id===shotId))throw Error('镜头或分镜版本已变化，请重新预览');
 }
 const current=ledger?effectiveBlocks(ledger):[];
 const owners=new Map<string,ProfessionalMixOwner>();
 for(const [id,row] of ownerRows){
  const record=row?.value;
  if(!record||record.id!==id)continue;
  try{validateSavedParameters(record);}catch{continue;}
  const lib=record.config.library??photographyLibraries[id],locks=record.config.lockedVariables??[];
  const currentChoice=ledger&&recoverChoice({lib,locks,saved:record.config.choice},current.find(block=>block.id===id));
  const compatible=draftSignature(lib)===draftSignature(photographyLibraries[id])&&
   !ledger?.pending.length&&!Object.values(ledger?.keys??{}).some(binding=>binding.owner===id);
  owners.set(id,{library:lib,version:record.version,locks,current:currentChoice,editor:record.config.choice,compatible});
 }
 const sources=request.sources.map((ref,index)=>{
  const template=sourceRows[index];
  const permitted=template?.photography?.modules.filter(module=>allowedOwners.has(module.id));
  return {ref,template:template?.photography&&permitted?.length?{...template,photography:{...template.photography,modules:permitted}}:undefined};
 });
 const view=reviewProfessionalMix({scope:request.scope,policy:request.policy,revision:ledger?.revision??null,sources,owners},request.resolutions);
 const keys=request.selected??[];
 const handoff=ledger&&!ledger.draft.storyboard?professionalMixHandoff(view,keys):undefined;
 const draftForSave=request.saveName===undefined?undefined:professionalMixTemplate(view,keys,request.saveName);
 return {view,relations:request.scope.kind==='workbench'?professionalRelations(current,allowedOwners):[],
  workbenchRatio:request.scope.kind==='workbench'&&allowedOwners.has('camera_variation')?ledger?.prefs.quick.ratio:undefined,
  handoff:handoff&&ledger?{...handoff,expectedDraftRevision:ledger.revision,creationKey:ledger.creationKey,
   ownerVersions:Object.fromEntries(handoff.edits.map(edit=>[edit.owner,owners.get(edit.owner)!.version])),
   observed:Object.fromEntries(view.rows.filter(row=>keys.includes(row.key)).map(row=>[row.key,{before:row.current!,editorBefore:row.editor!,libraryVersion:row.libraryVersion!}]))}:undefined,draftForSave};
}
