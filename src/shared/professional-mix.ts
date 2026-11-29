import {blockRatio} from './camera-ratio';
import {blank,effective,layerContributes,preview,type Choice,type Fields,type Library} from './configurator';
import {describeProfessionalField} from './professional-directory';
import {draftSignature} from './draft-comparison';
import type {AgentPlan,Edit,MappedOwner,TransactionPreview} from './global-agent-g2';
import type {ParameterBlock} from './parameter-blocks';
import {photographyLibraries} from './parameter-catalog';
import {validatePhotography} from './photography-registry';
import {effectSceneIssue,VISUAL_EFFECTS_ID} from './visual-effects';
import {SCENE_ID,scenePoseIssue} from './scene-styling';
import {POSE_LIBRARY_ID} from './pose-expression';
import type {Template} from './types';

export interface ProfessionalMixSource {
 id:string;
 version:number;
 role:'main'|'auxiliary';
 targets?:readonly ProfessionalMixTarget[];
 strength?:number;
}
export interface ProfessionalMixTarget {owner:string;field:string;instanceId?:string}
export interface ProfessionalMixOwner {
 library:Library;
 version:number;
 locks:readonly string[];
 current?:Choice;
 editor?:Choice;
 compatible:boolean;
}
export interface ProfessionalMixContext {
 revision:number|null;
 scope:{kind:'workbench'}|{kind:'shot';planId:string;shotId:string};
 policy?:'locked'|'coordinated'|'free';
 sources:readonly {ref:ProfessionalMixSource;template?:Template}[];
 owners:ReadonlyMap<string,ProfessionalMixOwner>;
}
export type ProfessionalMixStatus='available'|'same'|'locked'|'conflict'|'unknown'|'unmapped'|'manual';
type SourceName={id:string;version:number;name:string;role:ProfessionalMixSource['role']};
export interface ProfessionalMixRow {
 key:string;
 target:ProfessionalMixTarget;
 label:string;
 current?:readonly string[];
 editor?:readonly string[];
 options:{id:string;label:string;sources:SourceName[]}[];
 status:ProfessionalMixStatus;
 selectedOption?:string;
 ownerVersion?:number;
 libraryVersion?:string;
 lockReason?:'owner'|'policy';
 derived?:'workbench-ratio';
}
export interface ProfessionalMixReview {
 revision:number|null;
 scope:ProfessionalMixContext['scope'];
 rows:ProfessionalMixRow[];
 diagnostics:{sourceId:string;reason:'stale-source'|'unmapped-strength'|'unmapped-target'|'ambiguous-layer'}[];
}
export type ProfessionalMixHandoff={source:{id:string;version:number};edits:Edit[]};
export type BoundProfessionalMixHandoff=ProfessionalMixHandoff&{expectedDraftRevision:number;creationKey:string;ownerVersions:Record<string,number>;
 observed:Record<string,{before:readonly string[];editorBefore:readonly string[];libraryVersion:string}>};
export const professionalMixReviewOperation='professionalMix.review' as const;
export interface ProfessionalMixRequest {
 sources:ProfessionalMixSource[];
 scope:ProfessionalMixContext['scope'];
 policy?:ProfessionalMixContext['policy'];
 selected?:string[];
 resolutions?:Record<string,string>;
 saveName?:string;
}
export interface ProfessionalMixReadback {
 view:ProfessionalMixReview;
 relations:ReturnType<typeof professionalRelations>;
 workbenchRatio?:Template['ratio'];
 handoff?:BoundProfessionalMixHandoff;
 draftForSave?:Template;
}

const supported:Record<MappedOwner,readonly string[]>={camera_variation:['aspect_ratio','focal_length'],lighting:['CR','LH']};
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
export const professionalMixKey=(target:ProfessionalMixTarget)=>[target.owner,target.instanceId,target.field].filter(Boolean).join('/');
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
function fieldAt(library:Library,choice:Choice|undefined,target:ProfessionalMixTarget):Fields|undefined{
 if(!choice||!target.instanceId)return choice;
 const matches=choice.layers?.filter(layer=>layer.instanceId===target.instanceId);
 return matches?.length===1&&layerContributes(library,choice,matches[0])&&matches[0].selections.LS?.length?matches[0]:undefined;
}
function canMap(target:ProfessionalMixTarget){
 return Object.hasOwn(supported,target.owner)&&supported[target.owner as MappedOwner].includes(target.field)&&
  (target.field==='LH'?!!target.instanceId:target.instanceId===undefined);
}

export function reviewProfessionalMix(context:ProfessionalMixContext,resolutions:Readonly<Record<string,string>>={}):ProfessionalMixReview{
 const grouped=new Map<string,{target:ProfessionalMixTarget;choices:Map<string,SourceName[]>}>();
 const diagnostics:ProfessionalMixReview['diagnostics']=[];
 const note=(sourceId:string,reason:ProfessionalMixReview['diagnostics'][number]['reason'])=>{
  if(!diagnostics.some(item=>item.sourceId===sourceId&&item.reason===reason))diagnostics.push({sourceId,reason});
 };
 const ordered=[...context.sources].sort((a,b)=>Number(a.ref.role!=='main')-Number(b.ref.role!=='main')||compare(a.ref.id,b.ref.id));
 for(const {ref,template} of ordered){
  if(!template?.photography||template.kind!=='generation'||template.deletedAt!==undefined||
     template.id!==ref.id||template.version!==ref.version){
   note(ref.id,'stale-source');continue;
  }
  try{validatePhotography(template.photography);}catch{note(ref.id,'stale-source');continue;}
  if(ref.strength!==undefined){note(ref.id,'unmapped-strength');continue;}
  const covered=new Set((ref.targets??[]).map(professionalMixKey));
  const found=new Set<string>();
  for(const module of template.photography.modules){
   const layers=module.choice.layers??[],layerIds=layers.map(layer=>layer.instanceId);
   function add(fields:Fields,instanceId?:string){
    for(const field of new Set([...Object.keys(fields.selections),...Object.keys(fields.custom_values),...Object.keys(fields.colors??{})])){
     const target={owner:module.id,field,...(instanceId?{instanceId}:{})},key=professionalMixKey(target);
     const values=fields.selections[field]??[];
     if(ref.targets&&!covered.has(key))continue;
     if(!values.length&&!fields.custom_values[field]&&!fields.colors?.[field])continue;
     if(!canMap(target)||values.length!==1||values[0]==='@original'||fields.custom_values[field]||fields.colors?.[field]){
      note(ref.id,'unmapped-target');continue;
     }
     const entry=grouped.get(key)??{target,choices:new Map<string,SourceName[]>()};
     const origins=entry.choices.get(values[0])??[];
     if(!origins.some(origin=>origin.id===ref.id&&origin.version===ref.version))
      origins.push({id:ref.id,version:ref.version,name:template!.name,role:ref.role});
     entry.choices.set(values[0],origins);
     grouped.set(key,entry);
     found.add(key);
    }
   }
   add(module.choice);
   const repeated=new Set(layerIds).size!==layerIds.length;
   if(layers.some(layer=>layer.enabled)&&(!layers.every(layer=>layer.instanceId)||repeated))note(ref.id,'ambiguous-layer');
   for(const layer of layers)if(layerContributes(photographyLibraries[module.id],module.choice,layer)&&layer.selections.LS?.length&&layer.instanceId&&layerIds.filter(id=>id===layer.instanceId).length===1)
    add(layer,layer.instanceId);
   if(module.choice.supplement||module.choice.adoptedPalette||module.choice.gradingRecipe)note(ref.id,'unmapped-target');
  }
  if(ref.targets?.some(target=>!found.has(professionalMixKey(target))))note(ref.id,'unmapped-target');
 }
 const rows=[...grouped].sort(([a],[b])=>compare(a,b)).map(([key,{target,choices}]):ProfessionalMixRow=>{
  const owner=context.owners.get(target.owner);
  const library=owner?.library??photographyLibraries[target.owner];
  const variable=library?.variables.find(item=>item.id===target.field);
  const definition=library&&describeProfessionalField(library,target.field);
  const active=context.scope.kind==='workbench'?owner&&fieldAt(owner.library,owner.current,target):undefined;
  const editor=context.scope.kind==='workbench'?owner&&fieldAt(owner.library,owner.editor,target):undefined;
  const current=active&&owner?effective(owner.library,active)[target.field]??[]:undefined;
  const editorValue=editor&&owner?effective(owner.library,editor)[target.field]??[]:undefined;
  const options=[...choices].map(([id,sources])=>({id,label:variable?.options.find(option=>option.id===id)?.name??id,sources}));
  const selectedOption=options.length===1?options[0].id:options.find(option=>option.id===resolutions[key])?.id;
  let status:ProfessionalMixStatus='available';
  let lockReason:ProfessionalMixRow['lockReason'];
  if(context.scope.kind!=='workbench'||owner&&!owner.compatible||!definition||definition.selection!=='single'||
     options.some(option=>!definition.optionIds.includes(option.id)))status='unmapped';
  else if(!active||!editor||!owner)status='unknown';
  else if(owner.locks.includes(target.field)||definition.parent&&owner.locks.includes(definition.parent)){status='locked';lockReason='owner';}
  else if(active.custom_values[target.field]||editor.custom_values[target.field]||active.colors?.[target.field]||editor.colors?.[target.field])status='manual';
  else if(!selectedOption)status='conflict';
  else if(same(current,[selectedOption])&&same(editorValue,[selectedOption]))status='same';
  else if(context.policy==='locked'){status='locked';lockReason='policy';}
  return {key,target,label:variable?.name??target.field,current,editor:editorValue,options,status,selectedOption,
   ownerVersion:owner?.version,libraryVersion:definition?.libraryVersion,lockReason,...(target.field==='aspect_ratio'?{derived:'workbench-ratio' as const}:{})};
 });
 diagnostics.sort((a,b)=>compare(a.sourceId,b.sourceId)||compare(a.reason,b.reason));
 return {revision:context.revision,scope:context.scope,rows,diagnostics};
}

export function professionalMixRows(review:ProfessionalMixReview,view:'all'|'configured'|'changes'){
 return review.rows.filter(row=>view==='all'||(view==='configured'?!!row.current?.length||row.status==='manual':row.status!=='same'));
}

function selectedRows(review:ProfessionalMixReview,keys:readonly string[],allowSame=false){
 if(review.scope.kind!=='workbench'||!keys.length||new Set(keys).size!==keys.length||
    review.diagnostics.some(item=>item.reason==='stale-source'))return;
 const rows=review.rows.filter(row=>keys.includes(row.key));
 if(rows.length!==keys.length||rows.some(row=>!row.selectedOption||row.status!=='available'&&!(allowSame&&row.status==='same'))||
    new Set(rows.map(row=>row.target.owner)).size!==1)return;
 return rows;
}

export function professionalMixHandoff(review:ProfessionalMixReview,keys:readonly string[]):ProfessionalMixHandoff|undefined{
 const rows=selectedRows(review,keys);
 if(!rows)return;
 const sources=rows.map(row=>row.options.find(option=>option.id===row.selectedOption)!.sources);
 const first=sources[0].find(ref=>sources.every(items=>items.some(item=>item.id===ref.id&&item.version===ref.version)));
 if(!first)return;
 return {source:{id:first.id,version:first.version},edits:rows.map(row=>({id:row.key,...row.target,optionId:row.selectedOption!}))};
}

/** The original host supplies this plan after reopening the exact saved template. */
export function professionalMixExclusions(handoff:ProfessionalMixHandoff,actual:AgentPlan):string[]{
 if(handoff.source.id!==actual.id||handoff.source.version!==actual.revision||
    new Set(actual.edits.map(edit=>edit.id)).size!==actual.edits.length||
    handoff.edits.some(edit=>!actual.edits.some(row=>same(edit,row))))throw Error('专业候选已变化，请重新预览');
 return actual.edits.filter(edit=>!handoff.edits.some(selected=>selected.id===edit.id)).map(edit=>edit.id);
}

/** Check the actual host review before showing its final confirmation. */
export function assertProfessionalMixPreview(handoff:BoundProfessionalMixHandoff,preview:TransactionPreview&{creationKey?:string}){
 if(preview.planId!==handoff.source.id||preview.planRevision!==handoff.source.version||
    !preview.creationKey||preview.creationKey!==handoff.creationKey||
    preview.draftRevision!==handoff.expectedDraftRevision||preview.rows.length!==handoff.edits.length||
    handoff.edits.some(edit=>!preview.rows.some(row=>row.id===edit.id&&row.owner===edit.owner&&row.ownerRevision===handoff.ownerVersions[edit.owner]&&
     row.libraryVersion===handoff.observed[edit.id]?.libraryVersion&&row.field===edit.field&&row.instanceId===edit.instanceId&&row.optionId===edit.optionId&&same(row.after,[edit.optionId])&&
     same(row.before,handoff.observed[edit.id]?.before)&&same(row.editorBefore,handoff.observed[edit.id]?.editorBefore))))
  throw Error('草稿或采用范围已变化，请重新预览');
}

/** A new, unsaved original-format recipe. The original template writer owns authorization and commit. */
export function professionalMixTemplate(review:ProfessionalMixReview,keys:readonly string[],name:string):Template{
 const rows=selectedRows(review,keys,true),label=name.trim();
 if(!rows||rows.some(row=>row.target.instanceId)||!label||label.length>80)throw Error('当前所选不能另存为独立专业方案');
 const id=rows[0].target.owner;
 const library=photographyLibraries[id];
 const choice={...blank(),selections:Object.fromEntries(rows.map(row=>[row.target.field,[row.selectedOption!]]))};
 const {text}=preview(library,choice,false);
 if(!text.trim())throw Error('所选专业字段未形成可保存的方案');
 const photography={schema:1 as const,modules:[{id,libraryVersion:library.version,preset:'',choice,text}]};
 validatePhotography(photography);
 const origins=rows.map(row=>{
  const option=row.options.find(item=>item.id===row.selectedOption)!;
  const sources=option.sources.map(source=>(source.role==='main'?'主':'辅')+' '+source.id+' · v'+source.version);
  return row.target.field+' = '+option.id+'（'+option.label+'） ← '+sources.join('、');
 });
 return {id:'',kind:'generation',name:label,category:'专业混合',description:[library.name+' · '+library.version,...origins].join('\n'),instruction:text,
  preserve:[],change:[],variables:[],mode:'prompt',ratio:blockRatio(library,choice)??'auto',count:1,batch:'variants',identityStrategy:'none',
  version:0,sortOrder:0,isDefault:false,createdAt:0,updatedAt:0,photography};
}

export function professionalRelations(blocks:readonly ParameterBlock[],visibleOwners:ReadonlySet<string>){
 if(!visibleOwners.has(SCENE_ID))return [];
 const scene=blocks.find(block=>block.id===SCENE_ID)?.scene;
 const pose=visibleOwners.has(POSE_LIBRARY_ID)?blocks.find(block=>block.id===POSE_LIBRARY_ID):undefined;
 const effect=visibleOwners.has(VISUAL_EFFECTS_ID)?blocks.find(block=>block.id===VISUAL_EFFECTS_ID):undefined;
 const hits=[
  ...(pose?.poseSceneTargets?[{owner:pose.id,issue:scenePoseIssue(pose.poseSceneTargets,scene?.choice,pose.optionIds??[])}]:[]),
  ...(effect?.effectSceneBinding?[{owner:effect.id,issue:effectSceneIssue(effect,scene)}]:[]),
 ];
 return hits.length?[{owner:SCENE_ID,reason:'已采用的姿态或特效有场景物件绑定',sources:hits}]:[];
}
