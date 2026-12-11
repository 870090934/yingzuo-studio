import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs} from '../shared/preparation';
import {identitySnapshot} from '../shared/domain';
import {validateSavedParameters,workspaceParameterLibraries,type SavedParameters} from '../shared/parameter-catalog';
import type {DirectorChatStart,DirectorContextRow,DirectorContextSnapshot} from '../shared/director-chat';
import type {Preferences,WorkbenchDraft} from '../shared/types';
import {projectProfessionalBlock} from './p06-professional';
import {chatBindingKey,readDirectorChatDetail,type DirectorChatContext} from './director-chat-context';
import type {Store} from './store';

type Local={draft?:WorkbenchDraft;prefs?:Preferences};
type View=DirectorChatStart['view'];
type State={db:Store;local:Local;context:DirectorChatContext;view:View};
type Observation={id:string;name:string;value:unknown};
export type DirectorContextSource={id:string;name:string;read(state:State):Observation[]|Promise<Observation[]>};

const digest=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
const live=({local:{draft,prefs}}:State)=>normalizeGenerationInputs(draft?.inputs??prefs?.quick?.inputs,prefs?.quick?.mode);
async function savedProfessionalRows(db:Store){
 const database=await db.open(),prefix='parameter-library:';
 const records=await new Promise<{id:string;value:unknown}[]>((resolve,reject)=>{
  const request=database.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(prefix,prefix+'￿'));
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
 const saved=new Map<string,SavedParameters>();
 for(const record of records){
  const row=record.value as SavedParameters;
  try{if(record.id===prefix+row.id){validateSavedParameters(row);saved.set(row.id,row);}}
  catch{/* A stale or malformed local definition cannot label an adopted value. */}
 }
 return saved;
}
const sources:readonly DirectorContextSource[]=[
 {id:'references',name:'参考素材',read:state=>state.context.adopted.filter(row=>row.kind==='asset'&&row.selected===true).map(row=>({
  id:row.id,name:row.name,value:{用途:row.roles,生成勾选:row.selected,当前查看:row.focused,版本:row.revision,发送权限:row.canAttach===true}}))},
 {id:'characters',name:'人物卡',async read(state){
  const inputs=live(state),ids=new Set([state.local.prefs?.quick?.characterId,...inputs.additionalCardIds??[]]);
  const result:Observation[]=[];
  for(const id of ids){
   if(!id)continue;
   const card=await state.db.get('cards',id);
   if(!card||card.deletedAt!==undefined)continue;
   let identity;
   try{identity=identitySnapshot(card);}catch{/* Missing selections have no effective image set. */}
   result.push({id:card.id,name:card.name,value:{版本:card.updatedAt,用于生成:inputs.identity,描述:inputs.identity?card.description:undefined,
    确认版本:inputs.identity?identity?.versionId:undefined,选中图片:inputs.identity?identity?.referenceIds:undefined,保留:inputs.identity?state.local.prefs?.quick?.preserveFrom?.identity:undefined}});
  }
  return result;
 }},
 {id:'professional',name:'专业配置',async read(state){
  const rows:Observation[]=[];
  const blocks=live(state).parameters??[];
  const saved=await savedProfessionalRows(state.db);
  const registered={...workspaceParameterLibraries};
  for(const [id,item] of saved)if(item.config.library)registered[id]=item.config.library;
  for(const [id,lib] of Object.entries(registered)){
   rows.push({id:id+'-state',name:lib.name+' · 采用状态',value:{生效:blocks.some(block=>block.id===id)?'已采用':'未采用',编辑器锁字段:saved.get(id)?.config.lockedVariables,库版本:lib.version}});
  }
  for(const block of blocks){
   const lib=Object.hasOwn(registered,block.id)?registered[block.id]:undefined;
   const record=saved.get(block.id);
   const resolved=projectProfessionalBlock(block,{kind:'single'},record);
   const projection=resolved.status==='mapped'||!record?resolved:projectProfessionalBlock(block,{kind:'single'});
   rows.push({id:block.id,name:block.name,value:{方案:block.presetOrigin??block.presetId,配置版本:block.libraryVersion??projection.libraryVersion,
    画幅:block.ratio,适用锚点:block.bodySubject??block.effectSceneBinding,已采用正文:block.text,字段证据:projection.status,
    说明:projection.reason,主辅: block.artStyle?.choice,区域约束:block.wardrobe??block.scene??block.poseSceneTargets}});
   const fieldLibrary=projection===resolved?lib:workspaceParameterLibraries[block.id];
   for(const field of projection.fields){
    const variable=fieldLibrary?.variables.find(item=>item.id===field.key);
    const options=field.optionIds?.map(id=>variable?.options.find(item=>item.id===id)?.name??id);
    rows.push({id:JSON.stringify([block.id,field.key,field.instanceId??'']),name:block.name+' · '+(variable?.name??field.key),
     value:{选项:options,业务值:field.value,单位:variable?.number?.unit,范围:variable?.number,实例:field.instanceId,
      锁定:field.locked,说明:variable?.description??variable?.control_content,生效条件:variable?.parent_variable}});
   }
  }
  return rows;
 }},
 {id:'editor',name:'创作编辑',read({local:{draft}}){
  return [{id:'draft',name:'当前提示词',value:{正文:draft?.prompt??'',来源:draft?.promptSourceId,手工编辑:draft?.promptEdited===true}}];
 }},
 {id:'execution',name:'本次执行配置',read(state){
  const {draft,prefs}=state.local,inputs=live(state),quick=prefs?.quick;
  const rows=Object.entries({生成通道:quick?.provider,模式:quick?.mode,画幅:quick?.ratio,数量:quick?.count,批次:draft?.batch??quick?.batch,
   生图配方启用:inputs.recipe,人物启用:inputs.identity,样片启用:inputs.source,白模启用:inputs.white,拆解启用:inputs.decompose,线稿启用:inputs.sketch,深度图启用:inputs.depth,
   加工输出:draft?.outputs??quick?.outputs,执行变量:quick?.variables,保留项:quick?.preserveFrom??quick?.preserveOptions,
   固定附加正文:inputs.useExtraPrompt||prefs?.generationExtraPromptAutomatic?prefs?.generationExtraPrompt:undefined,
   生图配方ID:inputs.generationRecipeId,身材配方ID:inputs.bodyTemplateId,反推配方ID:quick?.reverseTemplateId,修改要求:quick?.modifications})
   .filter(([,value])=>value!==undefined);
  return rows.map(([name,value])=>({id:name,name,value}));
 }},
 {id:'templates',name:'当前方案',read:state=>state.context.adopted.filter(row=>row.kind==='template').map(row=>({
  id:row.id,name:row.name,value:{版本:row.revision,用途:row.description,正文:row.detail}}))},
 {id:'storyboard',name:'系列分镜',read({local:{draft},view}){
  const plan=draft?.storyboard;
  if(!plan||draft?.batch!=='series')return [];
  const shots=view?.planId===plan.id?view.shotIds?.filter(id=>plan.shots.some(shot=>shot.id===id)):undefined;
  return [{id:'plan',name:plan.brief.name||'当前分镜计划',value:{计划:plan.id,修订:plan.revision,简报:plan.brief,当前选镜:shots}},
   ...plan.shots.map((shot,index)=>({id:shot.id,name:'镜头 '+(index+1),value:shot}))];
 }},
 {id:'creation',name:'当前查看作品的冻结归档',async read(state){
  if(!state.view?.assetId)return [];
  const row=state.context.directory.get(chatBindingKey({kind:'asset',id:state.view.assetId}));
  if(!row?.focused||row.selected!==true)return [];
  const value=await readDirectorChatDetail(state.db,row);
  return value?[{id:row.id,name:row.name,value}]:[];
 }},
];

export async function captureDirectorContext(state:State,registered:readonly DirectorContextSource[]=sources):Promise<DirectorContextSnapshot>{
 const rows:DirectorContextRow[]=[];
 const seen=new Set<string>();
 for(const source of registered){
  for(const entry of await source.read(state)){
   const id=JSON.stringify([source.id,entry.id]);
   if(seen.has(id))throw Error('导演上下文来源包含重复对象');
   seen.add(id);
   const value=typeof entry.value==='string'?entry.value:draftSignature(entry.value)??'未知';
   rows.push({id,module:source.name,name:entry.name,revision:await digest(value),value});
  }
 }
 rows.sort((a,b)=>a.id.localeCompare(b.id));
 return {version:await digest(draftSignature(rows.map(({id,name,revision})=>[id,name,revision]))!),rows};
}

export function compareDirectorContext(current:DirectorContextSnapshot,prior:DirectorContextSnapshot|undefined){
 if(!prior)return {当前状态:current.version,说明:'本会话没有可靠的上次工作台记录，修改前的值未知。',变更:null};
 const before=new Map(prior.rows.map(row=>[row.id,row]));
 const after=new Map(current.rows.map(row=>[row.id,row]));
 const 变更=[...new Set([...before.keys(),...after.keys()])].flatMap(id=>{
  const old=before.get(id),now=after.get(id);
  if(old?.revision===now?.revision&&old?.name===now?.name)return [];
  if(!now&&old&&(old.module==='参考素材'||old.module==='当前查看作品的冻结归档')){
   return [{id:'removed:'+old.module,模块:old.module,名称:'已取消勾选的素材',变更:'移除',原值:null,当前值:null}];
  }
  return [{id,模块:now?.module??old?.module,名称:now?.name??old?.name,变更:old&&now?'修改':now?'新增':'移除',
   原值:old?.value??null,当前值:now?.value??null}];
 });
 return {当前状态:current.version,上次会话状态:prior.version,变更};
}
