import {activeField,blank,effective,original,preview,validateChoice,type Choice,type Fields,type Library} from '../shared/configurator';
import {blockRatio} from '../shared/camera-ratio';
import {gradingDescription} from '../shared/color/grading';
import {designDescription} from '../shared/color/creation';
import {workspaceParameterLibraries,validateSavedParameters,type SavedParameters} from '../shared/parameter-catalog';
import {parameterBlocks,type ParameterBlock} from '../shared/parameter-blocks';
import {ART_STYLE_ID} from '../shared/art-style/catalog';
import {artNeedsApproval,previewArtStyle} from '../shared/art-style/recipe';
import {SCENE_ID,previewScene} from '../shared/scene-styling';
import {WARDROBE_ID,wardrobeLibrary,previewWardrobe} from '../shared/wardrobe';
import {POSE_LIBRARY_ID,previewPose} from '../shared/pose-expression';
import {VISUAL_EFFECTS_ID,previewVisualEffects} from '../shared/visual-effects';
import type {DraftScope} from '../shared/draft-target';
import {draftSignature} from '../shared/draft-comparison';
import type {DraftTarget} from '../shared/draft-target';
import {resolveRecipeContent,type ContentBinding} from '../shared/recipe-precedence';

// Only the background adapter constructs these rows, after reading the actual adoption,
// receipt, owner and scope. No RPC accepts contributions from an extension page or agent.
export interface ProfessionalSource {
  kind:'professional'|'recipe'|'reverse'|'adoptedAdvice';
  owner:string;
  objectId:string;
  version:string|number;
  contributionKey:string;
  receiptId?:string;
}
export interface ProfessionalClaim {
  target:DraftTarget;
  owner:string;
  field:string;
  instanceId?:string;
  subjectRevision?:string;
  purpose:string;
  valueKey:string;
  level:ContentBinding['level'];
  source:ProfessionalSource;
  forbidden?:boolean;
}

export interface ResolvedProfessionalField {
  key:string;
  decision:ReturnType<typeof resolveRecipeContent>;
  // Includes suppressed and conflicting values for a useful read-only diff.
  claims:ProfessionalClaim[];
  effectiveSources:ProfessionalSource[];
}

export function resolveProfessionalClaims(target:DraftTarget, claims:readonly ProfessionalClaim[]):ResolvedProfessionalField[] {
  const groups=new Map<string,Map<string,ProfessionalClaim>>();
  for(const claim of claims){
    if(draftSignature(claim.target)!==draftSignature(target))throw Error('SCOPE_MISMATCH');
    const source=claim.source;
    if(!source.objectId||!source.contributionKey||source.owner!==claim.owner||
      (typeof source.version==='number'?!Number.isSafeInteger(source.version)||source.version<0:!source.version)||
      (source.kind==='adoptedAdvice'&&!source.receiptId)||!claim.owner||!claim.field||!claim.purpose||!claim.valueKey)
      throw Error('SOURCE_UNMAPPED');
    const key=draftSignature([target,claim.purpose,claim.owner,claim.instanceId??null,claim.subjectRevision??null,claim.field])!;
    const sources=groups.get(key)??new Map<string,ProfessionalClaim>();
    const identity=draftSignature([source.kind,source.owner,source.objectId,source.contributionKey,source.receiptId??null])!;
    const previous=sources.get(identity);
    if(previous&&draftSignature(previous)!==draftSignature(claim))throw Error('SOURCE_STALE');
    sources.set(identity,claim);
    groups.set(key,sources);
  }
  return Array.from(groups,([key,sources])=>{
    const rows=[...sources.values()];
    const decision=resolveRecipeContent(rows.map(row=>({level:row.level,value:row.valueKey,forbidden:row.forbidden})));
    return {key,decision,claims:rows,effectiveSources:decision.state==='selected'
      ? rows.filter(row=>row.valueKey===decision.value).map(row=>row.source):[]};
  });
}

export interface P06Field {
  key:string;
  value:string;
  kind:'native'|'discrete'|'continuous'|'semantic'|'processing'|'explanation';
  optionIds?:string[];
  instanceId?:string;
  locked?:boolean;
}
export interface P06BlockProjection {
  owner:string;
  status:'mapped'|'opaque'|'omitted';
  text:string;
  fields:P06Field[];
  reason?:string;
  libraryVersion?:string;
}
type OwnerRendering = Pick<ReturnType<typeof preview>,'codes'|'text'|'missing'>;

function recognizedFields(lib:Library,choice:Choice,codes:readonly string[],locks:readonly string[],block:ParameterBlock) {
  const rows:P06Field[]=[];
  const collect=(part:Fields,prefix:string,instanceId?:string)=>{
    const values=effective(lib,part);
    for(const v of lib.variables){
      if(!activeField(v,values,part.custom_values))continue;
      if(lib.repeat&&(v.scope===lib.repeat.scope)!==Boolean(prefix))continue;
      const selected=values[v.id]??[];
      const custom=part.custom_values[v.id];
      const optionIds=v.options.filter(o=>selected.includes(o.id)&&codes.includes(prefix+o.id)).map(o=>o.id);
      let value:string;
      let kind:P06Field['kind']='discrete';
      if(custom?.trim()&&codes.includes(prefix+v.name+'·自定义')){
        if(part.colors?.[v.id])value=draftSignature(part.colors[v.id])!;
        else if(v.number)value=String(Number(custom));
        else value=JSON.stringify({custom});
        kind=v.number?'continuous':'semantic';
      }else if(selected.includes(original)&&codes.includes(prefix+v.name+'·原设定')){
        value=original;
      }else if(optionIds.length){
        value=optionIds.length===1?optionIds[0]:JSON.stringify(optionIds);
      }else continue;
      if(block.id==='camera_variation'&&v.id==='aspect_ratio'&&block.ratio)kind='native';
      if(optionIds.length&&optionIds.every(id=>v.options.find(o=>o.id===id)?.emit_prompt===false))kind='explanation';
      if(block.id==='image_quality'&&v.id==='grading'&&choice.gradingRecipe)kind='processing';
      rows.push({key:v.id,value,kind,...(optionIds.length?{optionIds}:{}),...(instanceId?{instanceId}:{}),
        ...(locks.includes(v.id)||!!v.parent_variable&&locks.includes(v.parent_variable)?{locked:true}:{})});
    }
  };
  collect(choice,'',block.bodySubject?draftSignature([block.bodySubject.cardId,block.bodySubject.revision]):undefined);
  const identities=new Set<string>();
  for(const [index,layer] of (choice.layers??[]).entries()){
    const prefix=lib.repeat!.label+(index+1)+'·';
    if(!layer.enabled||!codes.some(code=>code.startsWith(prefix)))continue;
    if(!layer.instanceId||identities.has(layer.instanceId))throw Error('有效层缺少唯一实例标识');
    identities.add(layer.instanceId);
    collect(layer,prefix,layer.instanceId);
  }
  return rows;
}

function projectionFromLibrary(block:ParameterBlock,lib:Library,saved?:SavedParameters):P06Field[] {
  const locks=block.wardrobe?.locks??block.scene?.locks??saved?.config.lockedVariables??[];
  const adopted=block.wardrobe?.choice??block.scene?.choice??block.lookChoice;
  if(block.wardrobe&&block.wardrobe.version!==wardrobeLibrary.version)throw Error('服装库采用版本已变化');
  if(block.libraryVersion&&block.libraryVersion!==lib.version)throw Error('专业库采用版本已变化');
  if(block.name!==lib.name)throw Error('参数库名称与采用记录不符');
  if(block.id===WARDROBE_ID&&!block.wardrobe||block.id===SCENE_ID&&!block.scene||
    block.id===VISUAL_EFFECTS_ID&&(!adopted||block.effectSceneBinding)||block.poseSceneTargets)
    throw Error('须由原配置器核对专属来源或场景绑定');
  if(block.id==='female_body'&&!block.bodySubject)throw Error('缺少已确认的身材适用人物');
  const rebuilt=blank();
  for(const v of lib.variables){
    const ids=v.options.filter(o=>block.optionIds?.includes(o.id)).map(o=>o.id);
    if(ids.length)rebuilt.selections[v.id]=ids;
  }
  if(block.adoptedPalette)rebuilt.adoptedPalette=block.adoptedPalette;
  if(block.gradingRecipe)rebuilt.gradingRecipe=block.gradingRecipe;
  // A saved editor selection alone is not proof of adoption.
  if(!adopted&&!block.optionIds?.length)throw Error('旧正文缺少可核实的已采用选项');
  const candidates=adopted?[adopted]:[rebuilt,...(saved?[saved.config.choice]:[])];
  const alternatives=new Map<string,P06Field[]>();
  for(const choice of candidates){
    validateChoice(lib,choice);
    if(draftSignature(choice.gradingRecipe)!==draftSignature(block.gradingRecipe)||
      draftSignature(choice.adoptedPalette)!==draftSignature(block.adoptedPalette)||blockRatio(lib,choice)!==block.ratio)continue;
    for(const compact of block.wardrobe?[block.wardrobe.compact]:block.scene?[block.scene.compact]:[false,true]){
      let rendered:OwnerRendering;
      switch(block.id){
        case WARDROBE_ID: rendered=previewWardrobe(choice,compact);break;
        case SCENE_ID: rendered=previewScene(choice,compact);break;
        case VISUAL_EFFECTS_ID: rendered=previewVisualEffects(choice,compact);break;
        case POSE_LIBRARY_ID: rendered=previewPose(lib,choice,compact);break;
        default: rendered=preview(lib,choice,compact,locks);
      }
      if(rendered.text!==block.text||rendered.missing.length)continue;
      const fields=recognizedFields(lib,choice,rendered.codes,locks,block);
      if(block.optionIds){
        const valid=new Set(lib.variables.flatMap(v=>v.options.map(o=>o.id)));
        const ids=[...new Set(rendered.codes.map(code=>code.split('·').at(-1)!).filter(code=>valid.has(code)))];
        if(draftSignature(ids)!==draftSignature(block.optionIds))continue;
      }
      if(fields.length)alternatives.set(draftSignature(fields)!,fields);
    }
  }
  if(alternatives.size!==1)throw Error('已采用块无法与唯一一组原库选项和正文对应');
  return [...alternatives.values()][0];
}

/** Pure display projection of a block already read by the host from this target.
 * The original owner still checks identity, scene bindings and use permission at output time. */
export function projectProfessionalBlock(block:ParameterBlock,scope:DraftScope,saved?:SavedParameters):P06BlockProjection {
  const base={owner:block.id,text:block.text,fields:[]};
  if(scope.kind==='localEdit')return {...base,status:'omitted',reason:'局改只读当前作品和本次明确修改'};
  try{
    const checked=parameterBlocks([block])![0];
    if(checked.id==='color_grading'||checked.id==='design_palette'){
      const modes=['自然语言','技术','混合'] as const;
      const recipe=checked.gradingRecipe,palette=checked.designPalette;
      if(!modes.some(mode=>(recipe?gradingDescription(recipe,mode):palette?designDescription(palette,mode):undefined)===block.text))
        throw Error('色彩工作室采用数据与正文不符');
      // Preserve the original processor and its LUT/mask/pixel data outside the field projection.
      if(recipe){
        const fields:P06Field[]=[];
        if(!recipe.disabled?.includes('base'))for(const key of ['temperature','tint','saturation','vibrance','warmth'] as const){
          if(recipe[key]===undefined||key==='warmth'&&recipe.algorithmVersion!=='srgb-display-2')continue;
          fields.push({key,value:String(recipe[key]),kind:'processing'});
        }
        for(const key of ['wheels','curves','hsl','select','protect'] as const){
          if(!recipe.disabled?.includes(key))fields.push({key,value:draftSignature(recipe[key])!,kind:'processing'});
        }
        if(!recipe.disabled?.includes('wheels'))for(const key of ['blend','balance'] as const)
          fields.push({key,value:String(recipe[key]),kind:'processing'});
        if(recipe.lut&&!recipe.disabled?.includes('lut'))fields.push({key:'lutStrength',value:String(recipe.lutStrength),kind:'processing'});
        return {...base,status:fields.length?'mapped':'opaque',fields,reason:'调色参数由原图像处理器解释；LUT 样本不进入段落字段'};
      }
      if(palette)return {...base,status:'mapped',fields:[{key:'colors',value:draftSignature(palette.colors.filter(c=>c.weight>0).map(c=>[c.hex,c.role,c.weight,c.alpha??1]))!,kind:'semantic'}]};
    }
    if(checked.id===ART_STYLE_ID){
      const adopted=checked.artStyle!;
      if(artNeedsApproval(adopted.choice))return {...base,status:'opaque',reason:'原艺术表现入口需复核当前对象与区域授权'};
      const {rows}=previewArtStyle(adopted.choice);
      return {...base,status:'mapped',libraryVersion:adopted.version,fields:rows.map(row=>({
        key:row.variable,value:row.value!,kind:'discrete',optionIds:[row.value!],
        instanceId:'id' in row.target?draftSignature([row.target.kind,row.target.id,row.target.revision,row.target.leaf])!:row.target.kind,
        ...(adopted.choice.locks[row.key]?{locked:true}:{})}))};
    }
    if(saved){validateSavedParameters(saved);if(saved.id!==block.id)throw Error('专业库记录与采用归属不一致');}
    if(!Object.hasOwn(workspaceParameterLibraries,block.id))return {...base,status:'opaque',reason:'没有可核对的专业库字段映射'};
    const lib=saved?.config.library??workspaceParameterLibraries[block.id];
    return {...base,status:'mapped',libraryVersion:lib.version,fields:projectionFromLibrary(checked,lib,saved)};
  }catch(error){
    return {...base,status:'opaque',reason:error instanceof Error?error.message:'专业采用记录不可核对'};
  }
}

/** Keep the owner template around a single edited option. A caller can keep an
 * unrepresentable edit on screen, but must not feed it back as a parameter block. */
export function replaceProfessionalLeaf(block:ParameterBlock,edited:string,scope:DraftScope,saved?:SavedParameters):string|undefined {
  if(block.id!=='lighting'||scope.kind==='localEdit'||!edited.trim())return;
  const choice=block.lookChoice;
  if(!choice||choice.supplement?.trim()||choice.layers?.length||Object.keys(choice.custom_values).length||
    Object.keys(choice.colors??{}).length||Object.values(choice.selections).filter(ids=>ids.length).length!==1)return;
  const projection=projectProfessionalBlock(block,scope,saved);
  if(projection.status!=='mapped'||projection.fields.length!==1)return;
  const [field]=projection.fields;
  if(field.locked||field.kind!=='discrete'||field.instanceId||field.optionIds?.length!==1)return;
  const library=saved?.config.library??workspaceParameterLibraries.lighting;
  const variable=library.variables.find(v=>v.id===field.key);
  const option=variable?.options.find(o=>o.id===field.optionIds![0]);
  if(!option||!variable)return;
  const {prefix,suffix}=library.template;
  const start=(prefix?prefix+'\n':'')+variable.name+'：';
  const end=suffix?'\n'+suffix:'';
  const wraps=(text:string)=>text.startsWith(start)&&text.endsWith(end);
  if(![option.prompt,option.short_prompt].some(value=>value&&!/[\r\n]/.test(value)&&block.text===start+value+end))return;
  if(wraps(edited)){
    const value=edited.slice(start.length,end?edited.length-end.length:undefined);
    return value.trim()&&!/[\r\n]/.test(value)?edited:undefined;
  }
  // The editor may supply just the replacement sentence. Partial or damaged
  // templates and multi-line free text cannot be attributed to one leaf.
  if(/[\r\n]/.test(edited)||edited.startsWith(start)||suffix&&edited.includes(suffix)||prefix&&edited.includes(prefix))return;
  return start+edited+end;
}
