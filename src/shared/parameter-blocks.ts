import {ART_STYLE_ID} from './art-style/catalog';
import {makeArtStyleBlock,readArtAdoption,type ArtAdoption} from './art-style/recipe';
import type {Choice} from './configurator';
import {readSceneAdoption,readSceneTargets,SCENE_ID,type SceneAdoption,type SceneTargets} from './scene-styling';
import {POSE_LIBRARY_ID} from './pose-expression';
import {effectSceneField,readEffectSceneBinding,VISUAL_EFFECTS_ID,type EffectSceneBinding} from './visual-effects';
import {readWardrobeAdoption,WARDROBE_ID,type WardrobeAdoption} from './wardrobe';
import {validateAdoption,type AdoptedPalette} from './color/photographic';
import {readPalette,type Palette} from './color/color';
import {validateRecipe,type Recipe} from './color/grading';
import {FACE_ID,quickCombinationOwners,type ProfessionalPresetOrigin} from './professional-combo';
const presetOriginOwners=new Set<string>([...quickCombinationOwners,'female_body']);
export interface ParameterBlock{ presetOrigin?:ProfessionalPresetOrigin; id:string; name:string; text:string; lookChoice?:Choice; faceAdjustment?:string; artStyle?:ArtAdoption; wardrobe?:WardrobeAdoption; scene?:SceneAdoption; effectSceneBinding?:EffectSceneBinding; poseSceneTargets?:SceneTargets; bodySubject?:{cardId:string;revision:string}; optionIds?:string[];libraryVersion?:string;presetId?:string;adoptedPalette?:AdoptedPalette;gradingRecipe?:Recipe;designPalette?:Palette; ratio?:'1:1'|'3:4'|'4:3'|'9:16'|'16:9'|'auto' }
export function parameterBlocks(value:unknown):ParameterBlock[]|undefined{
 if(value===undefined)return;
 if(!Array.isArray(value))throw Error('参数配置无效');
 const seen=new Set();
 return value.length?value.map(b=>{
  if(!b||typeof b.id!=='string'||!/^[\w-]{1,100}$/.test(b.id)||seen.has(b.id)||typeof b.name!=='string'||!b.name.trim()||typeof b.text!=='string'||!b.text.trim()||b.text.length>24000)throw Error('参数配置无效或提示词过长');
  const origin=b.presetOrigin;
  if(origin!==undefined&&(!presetOriginOwners.has(b.id)||!origin||Object.keys(origin).length!==3||
    typeof origin.id!=='string'||!/^[\w-]{1,100}$/.test(origin.id)||
    typeof origin.name!=='string'||!origin.name.trim()||origin.name.length>300||
    typeof origin.libraryVersion!=='string'||!origin.libraryVersion.trim()||origin.libraryVersion.length>100))
   throw Error('专业预设来源无效');
  if(b.ratio!==undefined&&(!['3:4','4:3','1:1','16:9','9:16','auto'].includes(b.ratio)||b.id!=='camera_variation'))throw Error('镜头画幅无效');
  if(b.optionIds!==undefined&&(!Array.isArray(b.optionIds)||!b.optionIds.every((id:unknown)=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id))))throw Error('参数选项编号无效');
  if(b.gradingRecipe&&(!['image_quality','color_grading'].includes(b.id)||!validateRecipe(b.gradingRecipe)))throw Error('调色配方无效');
  if(b.designPalette&&(b.id!=='design_palette'||!readPalette(b.designPalette).colors.some(c=>c.weight>0)))throw Error('设计配色无效');
  if(b.adoptedPalette!==undefined&&b.id!=='photographic_color')throw Error('参数色板来源无效');
  for(const key of ['libraryVersion','presetId'])if(b[key]!==undefined&&(b.id!=='photographic_color'||typeof b[key]!=='string'||!b[key].length||b[key].length>100))throw Error('摄影色彩来源无效');
  if(b.lookChoice!==undefined&&(!b.lookChoice||typeof b.lookChoice!=='object'||!b.lookChoice.selections||!b.lookChoice.custom_values||JSON.stringify(b.lookChoice).length>200000))throw Error('参数选择记录无效');
  if(b.faceAdjustment!==undefined&&(b.id!==FACE_ID||typeof b.faceAdjustment!=='string'||b.faceAdjustment.length>24000))throw Error('面部调整正文无效');
  if(b.bodySubject&&(b.id!=='female_body'||typeof b.bodySubject.cardId!=='string'||!b.bodySubject.cardId||typeof b.bodySubject.revision!=='string'||!b.bodySubject.revision))throw Error('身材参数适用人物无效');
  const effectSceneBinding=b.effectSceneBinding===undefined?undefined:readEffectSceneBinding(b.effectSceneBinding);
  if(effectSceneBinding&&(b.id!==VISUAL_EFFECTS_ID||!b.lookChoice||effectSceneField(b.lookChoice)!==effectSceneBinding.field||
    Object.hasOwn(b.lookChoice.custom_values,'target')||Object.hasOwn(b.lookChoice.selections,'target')))throw Error('场景绑定与视觉特效参数不匹配');
  if(b.artStyle!==undefined||b.id===ART_STYLE_ID){
   if(b.id!==ART_STYLE_ID||b.artStyle===undefined)throw Error('艺术表现采用记录与参数库不匹配');
   const artStyle=readArtAdoption(b.artStyle);
   const normalized=makeArtStyleBlock(artStyle.choice);
   if(b.text!==normalized.text||b.name!==normalized.name)throw Error('艺术表现正文与结构记录不一致');
   seen.add(b.id);
   return normalized;
  }
  if(b.wardrobe!==undefined&&b.id!==WARDROBE_ID)throw Error('服装采用记录与参数库不匹配');
  const wardrobe=b.wardrobe===undefined?undefined:readWardrobeAdoption(b.wardrobe);
  if(b.scene!==undefined&&b.id!==SCENE_ID)throw Error('场景采用记录与参数库不匹配');
  if(b.poseSceneTargets!==undefined&&b.id!==POSE_LIBRARY_ID)throw Error('场景引用只可用于姿态参数块');
  const scene=b.scene===undefined?undefined:readSceneAdoption(b.scene);
  const poseSceneTargets=b.poseSceneTargets===undefined?undefined:readSceneTargets(b.poseSceneTargets);
  seen.add(b.id);return {...(origin?{presetOrigin:{id:origin.id,name:origin.name,libraryVersion:origin.libraryVersion}}:{}),...(scene?{scene}:{}),...(effectSceneBinding?{effectSceneBinding}:{}),...(poseSceneTargets?{poseSceneTargets}:{}),...(wardrobe?{wardrobe}:{}),...(b.bodySubject?{bodySubject:{cardId:b.bodySubject.cardId,revision:b.bodySubject.revision}}:{}),...(b.lookChoice?{lookChoice:structuredClone(b.lookChoice)}:{}),...(b.faceAdjustment!==undefined?{faceAdjustment:b.faceAdjustment.trim()}:{}),...(b.libraryVersion?{libraryVersion:b.libraryVersion}:{}),...(b.presetId?{presetId:b.presetId}:{}),...(b.adoptedPalette!==undefined?{adoptedPalette:validateAdoption(b.adoptedPalette)}:{}),...(b.designPalette?{designPalette:readPalette(b.designPalette)}:{}),...(b.gradingRecipe?{gradingRecipe:structuredClone(b.gradingRecipe)}:{}),id:b.id,name:b.name,text:b.text,...(b.optionIds?{optionIds:[...new Set<string>(b.optionIds)]}:{}),...(b.ratio?{ratio:b.ratio}:{})};
 }):undefined;
}
