import type {ParameterBlock} from './parameter-blocks';
import type {PreserveSelection,Snapshot} from './types';
import {POSE_LIBRARY_ID,referencePoseLocked} from './pose-expression';
import {ART_STYLE_ID} from './art-style/catalog';
import {SCENE_ID} from './scene-styling';
import {FACE_ID,adoptedFaceAdjustment,faceBlockForIdentity} from './face-morphology';
import {makeupLibraryId} from './makeup-styling';
import {effectTextForScene} from './visual-effects';

export function ordinaryParameterSection(block:Pick<ParameterBlock,'name'|'text'>){
 return '\n\n'+block.name+'（本次指定的对应属性优先）：\n'+block.text;
}

export function generationConfigurationBlocks(blocks:readonly ParameterBlock[],hasIdentity:boolean,applyFaceAdjustment:boolean){
 return hasIdentity?blocks.map(block=>block.id===FACE_ID
  ?faceBlockForIdentity(block,applyFaceAdjustment?adoptedFaceAdjustment(block):'')
  :block):blocks;
}

export function configurationBodySection(body:Pick<NonNullable<Snapshot['bodyTemplate']>,'instruction'>|undefined){
 return body?`\n\n身材模板（体型与身体比例）：\n${body.instruction}\n仅将模板用于人物的身体轮廓与比例。这些属性与画面配方或图片示例冲突时采用身材模板，本次明确要求修改的属性仍以修改要求为准。面部身份、服装、姿势与构图沿用各自的来源。`:'';
}

export function appliedConfigurationPrompt(blocks:readonly ParameterBlock[]=[],preserve?:PreserveSelection,hasBodyTemplate=false,scopedIdentity=false,compact=false){
 const cameraAndBody=blocks.some(b=>b.id==='camera_variation')&&(hasBodyTemplate||blocks.some(b=>b.id==='female_body'));
 const text=blocks.map(block=>{
  const heading='\n\n'+block.name;
  if(block.id===POSE_LIBRARY_ID)
   return heading+'（仅限本次明确指定的姿态和表演属性）：\n'+block.text+(referencePoseLocked(preserve)
    ?'\n工作台已锁定参考姿势。按工作台的来源完整保留身体、头向、肢体、手势与接触，只执行与它们相容的视线及面部表演。'
    :'\n本栏明确指定的局部姿态或表演覆盖配方及已选图片中的同一属性，其余属性依各自有效来源；镜头方案、身材和人物卡各管自身属性。');
  if(block.id===SCENE_ID&&block.scene)
   return heading+'（仅定义明确采用的场景和道具事实）：\n'+block.text+'\n未设定的场景属性沿用其有效来源。已明确改变的场景属性只覆盖同一范围。物件方位以场景为准，人物身份和动作、妆服、照明、机位、色彩及特效各沿用自己的设定。身体或手部只接触已确认的对象，不为动作自行补入支撑物。';
  if(block.id===ART_STYLE_ID)return heading+'（仅改获准区域的表现媒介与技法）：\n'+block.text;
  if(scopedIdentity&&block.id===makeupLibraryId)
   return heading+'（仅应用明确采用的妆发细节）：\n'+block.text+'\n妆容影响外观与光影；解剖结构按人物卡与本次面部形态配置。';
  return compact?heading+'：\n'+block.text:ordinaryParameterSection(block);
 }).join('');
 const priority=compact&&blocks.length?'\n\n专业配置仅对本次指定的对应属性优先。':'';
 return priority+text+(cameraAndBody?'\n镜头方案中保持的身材指本次选定的身材设定。机位、景别与透视采用镜头方案。':'');
}

/** Draft readback uses the same compiler sections without requiring a valid submission. */
export function draftConfigurationPrompt(blocks:readonly ParameterBlock[],body:Parameters<typeof configurationBodySection>[0],preserve:PreserveSelection|undefined,hasIdentity:boolean){
 const scene=blocks.find(block=>block.id===SCENE_ID)?.scene;
 const resolved=blocks.map(block=>{
  if(!block.effectSceneBinding)return block;
  try{return {...block,text:effectTextForScene(block,scene)};}catch{return block;}
 });
 const scopedIdentity=hasIdentity&&resolved.some(block=>block.id===makeupLibraryId||block.id===FACE_ID&&adoptedFaceAdjustment(block));
 return configurationBodySection(body)+appliedConfigurationPrompt(generationConfigurationBlocks(resolved,hasIdentity,true),preserve,!!body,scopedIdentity);
}
