import photographicColor from './parameter-libraries/photographic-color.json';
import lighting from './parameter-libraries/lighting.json';
import skin from './parameter-libraries/skin.json';
import body from './parameter-libraries/female-body.json';
import camera from './parameter-libraries/camera.json';
import quality from './parameter-libraries/image-quality.json';
import makeup from './parameter-libraries/makeup-styling.json';
import faceMorphology from './parameter-libraries/face-morphology.json';
import {wardrobeLibrary} from './wardrobe';
import {visualEffectsLibrary} from './visual-effects';
import {sceneLibrary} from './scene-styling';
import poseExpression from './parameter-libraries/pose-expression.json';
import {readLibrary,validCustomPresetGroup,validateChoice,type ConfigState,type Library,type Rule} from './configurator';

const cameraRules:Rule[]=[];
function combinations(groups:string[][],message:string){
 let rows:string[][]=[[]];
 for(const group of groups)rows=rows.flatMap(row=>group.map(id=>[...row,id]));
 cameraRules.push(...rows.map(all=>({all,message})));
}
combinations([['H01','H02'],['T06']],'低机位与垂直顶拍可能难以同时实现。');
combinations([['F01','F02','F03','F04','F17'],['D09','D10','D11','D12'],['S11','S12','S13','S14']],'超广角远距离与近景可能需要额外裁切。');
combinations([['F14','F15','F16'],['D01','D02'],['S04','S05']],'长焦极近距离与全身景的取景范围可能冲突。');
function categorize<T extends {id:string}>(items:T[],groups:Record<string,string[]>){
 return items.map(p=>({...p,category:Object.entries(groups).find(([,ids])=>ids.includes(p.id))?.[0]??'基础造型'}));
}
const bodies=categorize(body.presets,{'运动体态':['BODY09','BODY10','BODY15','BODY16','BODY17','BODY18'],'高挑与娇小':['BODY11','BODY12','BODY13','BODY14','BODY20'],'曲线造型':['BODY01','BODY02','BODY04','BODY08','BODY19']});
const shots=categorize(camera.presets,{'环境与空间':['CAM01','CAM02','CAM15','CAM18'],'人像与纪实':['CAM03','CAM04','CAM05','CAM06','CAM07','CAM08','CAM13','CAM14'],'机位与构图':['CAM09','CAM10','CAM11','CAM12','CAM16','CAM17']});
const originalPhotography=[readLibrary(lighting),readLibrary(skin),readLibrary({...body,presets:bodies,default_preset:'BODY01'}),readLibrary({...camera,presets:shots,validation_rules:cameraRules}),readLibrary(quality),readLibrary(photographicColor)];
export const photographyLibraries:Record<string,Library>=Object.fromEntries(originalPhotography.map(lib=>[lib.library_id,lib]));
export const photographyConfiguratorIds=new Set(Object.keys(photographyLibraries));
export const builtinLibraries:Record<string,Library>={...photographyLibraries,[makeup.library_id]:readLibrary(makeup),[poseExpression.library_id]:readLibrary(poseExpression)};

// Manual specialist configurations are available in the workbench independently of Photography/Look owners.
export const workspaceParameterLibraries={...builtinLibraries,[faceMorphology.library_id]:readLibrary(faceMorphology),[wardrobeLibrary.library_id]:wardrobeLibrary,[sceneLibrary.library_id]:sceneLibrary,[visualEffectsLibrary.library_id]:visualEffectsLibrary};

export interface SavedParameters {id:string;version:number;config:ConfigState}
// Adapter fields implement package rules and keep their saved IDs without adding numbered groups.
const auxiliaryParents:Record<string,Record<string,string>>={
 skin_surface:{custom_region:'location',material_color:'material'},
 lighting:{background_ev:'BG',subject_heading:'LM',camera_heading:'LM',coordinate:'LA',rgb:'LC',saturation:'LC',target:'LR'}
};
export function parameterGroups(lib:Library){
 const parents=auxiliaryParents[lib.source_library_id??lib.library_id]??{};
 const ids=new Set(lib.variables.map(v=>v.id));
 const parent=(v:Library['variables'][number])=>v.parent_variable??parents[v.id];
 return lib.variables.filter(v=>!ids.has(parent(v))).map(variable=>({
  variable,auxiliary:lib.variables.filter(v=>parent(v)===variable.id)
 }));
}
export function validateSavedParameters(record:SavedParameters){
 const {id,version,config}=record;
 if(!Number.isSafeInteger(version)||version<0||!config||!Array.isArray(config.favorites)||!config.favorites.every(s=>typeof s==='string')||typeof config.compact!=='boolean'||typeof config.cards!=='boolean'||typeof config.preset!=='string')throw Error('参数配置记录无效');
 const lib=config.library?readLibrary(config.library):workspaceParameterLibraries[id];
 if(!lib||lib.library_id!==id)throw Error('参数库编号无效');
 if(config.presetGroups!==undefined&&(!Array.isArray(config.presetGroups)||config.presetGroups.length>100||
   !config.presetGroups.every(validCustomPresetGroup)||new Set(config.presetGroups).size!==config.presetGroups.length))throw Error('预设子栏目记录无效');
 if(config.lockedVariables!==undefined&&(!Array.isArray(config.lockedVariables)||!config.lockedVariables.every(key=>lib.variables.some(v=>v.id===key))))throw Error('参数锁定记录无效');
 validateChoice(lib,config.choice);
}
