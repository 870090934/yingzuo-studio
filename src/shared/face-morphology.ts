import {parameterBlocks,type ParameterBlock} from './parameter-blocks';
import type {Creation,Snapshot} from './types';
import {fromPreset,preview,readLibrary,type Choice,type Library,type Values} from './configurator';
import {retainLockedFields} from './parameter-locks';
import {FACE_ID} from './professional-combo';
import suggestions from './parameter-libraries/face-morphology-links.json';
import faceDefinition from './parameter-libraries/face-morphology.json';

export {FACE_ID} from './professional-combo';
export const FACE_CANDIDATE_ID='face_candidate';
export const KEEP_FACE='沿用本次实际选中的人物身份参考，保留基础脸型、五官结构、正侧轮廓与自然识别特征。妆发、表情、镜头和照明按本次已采用的条件执行。';
const candidateDirection='设计一位成年虚构人物，仅生成一张可作为原照的独立写真。正脸或轻微四分之三角度，双眼及全脸轮廓清楚，表情自然平静，照明均匀可读，背景简洁，正常人像透视。已选参考只按明确注明的用途取材，脸部身份独立设计。';
export const faceCandidateBlock:ParameterBlock={id:FACE_CANDIDATE_ID,name:'人物卡候选原照',text:candidateDirection};
export function isFaceCandidate(s:Snapshot):boolean{
 return s.operation!=='edit'&&s.inputs?.identity===false&&!!s.inputs.parameters?.some(block=>block.id===FACE_CANDIDATE_ID);
}
export function compileFaceAdjustment(library:Library,choice:Choice,compact=false):string{
 const supplement=choice.supplement?.trim();
 const {text}=preview({...library,template:{prefix:'',suffix:''}},{...choice,supplement:undefined},compact);
 const fields=text.split('\n').filter(line=>line&&!line.endsWith('：沿用原设定')).join('\n');
 return [fields,supplement].filter(Boolean).join('\n\n');
}

let originalLibrary:Library|undefined;
export function adoptedFaceAdjustment(block:ParameterBlock):string{
 if(block.faceAdjustment!==undefined)return block.faceAdjustment;
 if(!block.optionIds?.length)return '';
 const library=originalLibrary??=readLibrary(faceDefinition);
 const ids=new Set(block.optionIds);
 const selections=Object.fromEntries(library.variables.map(field=>[
  field.id,field.options.filter(option=>ids.has(option.id)).map(option=>option.id),
 ]).filter(([,options])=>options.length));
 return compileFaceAdjustment(library,{selections,custom_values:{}});
}

export function faceBlockForIdentity(block:ParameterBlock,adjustment=''):ParameterBlock{
 if(adjustment)return {...block,text:'以本次人物卡为身份基准，仅对下列部位做相对调整。把各参数当作对原人物的调整方向，保留可辨识的相似度和未指定的面部结构。若有多张人物卡，这些面部调整只用于人物1。\n'+adjustment};
 return {id:FACE_ID,name:block.name,text:KEEP_FACE};
}
export const faceStylingSuggestions=suggestions;
export function applySuggestedFields(lib:Library,choice:Choice,selections:Values,locked:string[]=[]):Choice{
 const next=fromPreset(choice);
 for(const [key,ids] of Object.entries(selections)){
  const field=lib.variables.find(v=>v.id===key);
  if(!field||!ids.length||ids.some(id=>!field.options.some(o=>o.id===id)))throw Error('搭配建议参数已不可用，请直接选用库中参数');
  next.selections[key]=[...ids];
  delete next.custom_values[key];
  if(next.colors)delete next.colors[key];
 }
 return retainLockedFields(lib,choice,next,locked);
}
export function combineMakeupBlocks(blocks:ParameterBlock[]):ParameterBlock|undefined{
 if(!blocks.length)return;
 const lines=new Set(blocks.flatMap(block=>block.text.split('\n')));
 return {id:'makeup_styling',name:blocks[0].name,text:[...lines].join('\n'),
  optionIds:[...new Set(blocks.flatMap(block=>block.optionIds??[]))]};
}

const designIds=new Set([FACE_ID,'makeup_styling','skin_surface']);
function designParameters(blocks:ParameterBlock[]):ParameterBlock[]{
 return blocks.filter(b=>designIds.has(b.id)).map(({id,name,text,optionIds})=>({id,name,text,...(optionIds?{optionIds:[...optionIds]}:{})}));
}
export type FaceDesignSource={assetId:string;creationId:string;parameters:ParameterBlock[]};
export function faceDesignSource(creation:Creation):FaceDesignSource{
 return {assetId:creation.assetId,creationId:creation.id,parameters:designParameters(creation.snapshot.inputs?.parameters??[])};
}
export function readFaceDesignSource(value:unknown,sources:string[]):FaceDesignSource{
 const row=value as Partial<FaceDesignSource>|null;
 if(!row||typeof row.assetId!=='string'||!sources.includes(row.assetId)||typeof row.creationId!=='string'||!/^[-\w]{1,100}$/.test(row.creationId)||!Array.isArray(row.parameters)||row.parameters.length>designIds.size)throw Error('面部设计来源记录无效');
 const blocks=parameterBlocks(row.parameters)??[];
 if(blocks.some(b=>!designIds.has(b.id)))throw Error('面部设计来源包含无关参数');
 return {assetId:row.assetId,creationId:row.creationId,parameters:designParameters(blocks)};
}

export const faceEditFields={
 alar_width:{name:'鼻翼宽度',less:'收窄鼻翼外缘',more:'展宽鼻翼外缘',keep:'鼻根、鼻梁、鼻尖、人中及鼻孔自然形态'},
 bridge_width:{name:'鼻梁宽度',less:'收窄鼻背上段横向轮廓',more:'展宽鼻背上段横向轮廓',keep:'鼻根高度、鼻背投影、鼻尖、鼻翼与面中'},
 jaw_angle:{name:'下颌线转折',less:'柔化耳下至颏的下颌线转折',more:'增强耳下至颏的下颌线转折',keep:'总面长、颧宽、颏长、颏投影与颈部接合'},
 chin_length:{name:'颏端长度',less:'缩短下唇下方至颏端的可见距离',more:'延长下唇下方至颏端的可见距离',keep:'颏端侧面投影、口周、颧部和颈部接合'},
 eyelid_fold:{name:'上睑褶皱',less:'减弱原上睑褶皱的可见程度',more:'增强原上睑褶皱的可见程度',keep:'眼裂、眼距、开合、视线和眼妆'},
 eye_length:{name:'眼裂横向长度',less:'收短内外眼角间的眼裂',more:'加长内外眼角间的眼裂',keep:'眼球、眼距、睑褶、开合、原视线和眼妆'},
 cupid_bow:{name:'上唇峰轮廓',less:'柔化上唇中央双峰的转折',more:'加强上唇中央双峰的转折',keep:'口宽、唇体量、嘴角表情、唇色与唇质'},
 cheek_volume:{name:'面颊体积',less:'减少颧下至口侧的可见软组织体积',more:'增加颧下至口侧的可见软组织体积',keep:'颧部、下颌、肤色、肌理和腮红'}
} as const;
export type FaceEditField=keyof typeof faceEditFields;
export const faceEditStrengths={light:'轻微',medium:'适度',strong:'明显'} as const;
export type FaceEditDirection='less'|'more'|'soften'|'define';
export type FaceEditChange={field:FaceEditField;direction:FaceEditDirection;strength:keyof typeof faceEditStrengths};
export function faceEditDirections(field:FaceEditField):{value:FaceEditDirection;label:string}[]{
 const labels=faceEditFields[field];
 return field==='cupid_bow'?[{value:'soften',label:labels.less},{value:'define',label:labels.more}]:[{value:'less',label:labels.less},{value:'more',label:labels.more}];
}
export function faceEditDirectionText(change:FaceEditChange):string{
 return faceEditDirections(change.field).find(row=>row.value===change.direction)?.label??faceEditFields[change.field][change.direction==='more'?'more':'less'];
}
export type FaceEdit={subject:string;changes:FaceEditChange[]};
export function readFaceEdit(value:unknown):FaceEdit|undefined{
 if(value===undefined)return;
 const row=value as Partial<FaceEdit>|null;
 if(!row||typeof row.subject!=='string'||!row.subject.trim()||row.subject.length>100||/[\r\n]/.test(row.subject)||!Array.isArray(row.changes)||row.changes.length<1||row.changes.length>4)throw Error('局部面部调整需要一个明确人物及 1–4 个部位');
 const checked=new Set<FaceEditField>();
 const changes=row.changes.map(change=>{
  if(!change||!Object.hasOwn(faceEditFields,change.field)||checked.has(change.field)||!faceEditDirections(change.field).some(row=>row.value===change.direction)&&!(change.field==='cupid_bow'&&['less','more'].includes(change.direction))||!Object.hasOwn(faceEditStrengths,change.strength))throw Error('面部调整部位、方向或幅度无效');
  checked.add(change.field);
  return {field:change.field,direction:change.direction,strength:change.strength};
 });
 return {subject:row.subject.trim(),changes};
}
export function faceEditText(edit:FaceEdit):string{
 const selected=new Set(edit.changes.map(c=>c.field));
 const sibling:Record<string,FaceEditField>={'鼻梁':'bridge_width','鼻翼':'alar_width','眼裂':'eye_length','睑褶':'eyelid_fold','颏长':'chin_length','下颌':'jaw_angle'};
 const rows=edit.changes.map(change=>{
  const field=faceEditFields[change.field];
  const keep=field.keep.split('、').filter(v=>!selected.has(sibling[v]));
  return field.name+'：'+faceEditStrengths[change.strength]+faceEditDirectionText(change)+'。'+(keep.length?'在其余保护范围内保留'+keep.join('、')+'。':'');
 });
 return '本次仅对底图中「'+edit.subject+'」的下列面部结构做有限变化。该描述只用于定位目标。有多张脸且无法唯一定位时，保留所有人物的原结构。其余人物及未选面部结构保持原样。相邻妆面、发型与肤质默认保留，本次明确点名的外观变化按其各自范围执行。\n'+rows.join('\n');
}
