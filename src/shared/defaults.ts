import type { Preferences, Template } from './types';
import {DEFAULT_PREPARATION_PROMPTS,defaultGenerationInputs} from './preparation';
import {ANALYSIS_INSTRUCTION} from './visual-analysis';
const base = { preserve: [], change: [], variables: [], mode:'reference' as const, count:1, ratio:'3:4' as const, batch:'variants' as const, identityStrategy:'inherit' as const, version:1, isDefault:false, createdAt:0, updatedAt:0 };
export const NATURAL_BODY_TEMPLATE: Template = {
  ...base,id:'body-natural',kind:'body',name:'自然匀称',category:'身材',description:'',
  instruction:'人物身材自然匀称，肩、腰、胯的比例协调，四肢与躯干比例自然。保留真实的身体体量、关节结构和姿势产生的透视变化。',sortOrder:0,
};
export const VISUAL_TEMPLATE:Template={
 ...base,id:'reverse-visual-structure',kind:'reverse',name:'画面结构反推',category:'通用',description:'按图像类型提取画面证据，生成独立配方。',instruction:ANALYSIS_INSTRUCTION,sortOrder:2,
 variables:[{key:'精度',required:false,defaultValue:'标准'},{key:'变体',required:false,defaultValue:'关闭'}],
};
export const DEFAULT_TEMPLATES: Template[] = [
  {...base,id:'reverse-photo',kind:'reverse',name:'写真配方',category:'摄影',description:'拆解画面，区分人物与风格',instruction:'用中文写一段可直接生图的详细摄影提示词。依次描述服装、姿势、表情、场景、构图、机位、光线、色彩和摄影质感。不要识别人名，不要把样片人物的五官当作目标身份。不要添加未看见的事实。只输出配方正文。',isDefault:true,sortOrder:0},
  {...base,id:'reverse-detail',kind:'reverse',name:'细节拆解',category:'通用',description:'按画面要素分段分析',instruction:'详细拆解图像的主体、服装和材质、动作、环境、光线、镜头、色彩及画风。按这些要素用中文短段落输出，最后整合为一个生图提示词。将样片人物外貌与可复用画面要求分开，不猜测身份。',sortOrder:1},
  {...base,id:'continue-series',kind:'continue',name:'拍一套',category:'写真',description:'同一主题，改变动作与镜头',instruction:'延续当前作品的视觉主题、人物和服装，创作一组具有不同姿势、表情和摄影机位的照片。',preserve:['人物','服装','画风'],change:['姿势','表情','机位'],count:3,batch:'series',sortOrder:0,isDefault:true},
  {...base,id:'continue-scene',kind:'continue',name:'换个场景',category:'场景',description:'保留人物与穿搭，换一个环境',instruction:'保持人物身份与当前服装，将场景改为{{场景}}，自然调整光线与环境互动。',preserve:['人物','服装'],change:['场景','光线'],variables:[{key:'场景',required:true,defaultValue:''}],sortOrder:1},
  {...base,id:'continue-outfit',kind:'continue',name:'换套穿搭',category:'服装',description:'让同一个人尝试新的服装',instruction:'保持当前人物身份，将穿搭改为{{穿搭}}，服装贴合人体且材质真实。',preserve:['人物'],change:['服装'],variables:[{key:'穿搭',required:true,defaultValue:''}],sortOrder:2},
  {...base,id:'continue-camera',kind:'continue',name:'镜头变化',category:'摄影',description:'改变拍摄景别与视角',instruction:'保持人物、服装及环境，改为{{镜头}}拍摄，遵守自然的人体透视。',preserve:['人物','服装','场景'],change:['机位','构图'],variables:[{key:'镜头',required:true,defaultValue:'近景人像，眼平机位'}],sortOrder:3},
  NATURAL_BODY_TEMPLATE,VISUAL_TEMPLATE,
];
export const DEFAULT_PREFS: Preferences = {schema:1, quick:{characterId:'',reverseTemplateId:'reverse-photo',mode:'reference',ratio:'auto',count:1,batch:'variants',variables:{},inputs:defaultGenerationInputs(),outputs:['reverse']},preparationPrompts:{...DEFAULT_PREPARATION_PROMPTS}, maintenance:false,disabledSites:[],panels:{gallery:true,queue:true},defaultContinueId:'continue-series'};
export const CHARACTER_RECIPE = '生成同一人物的白底彩色三视图：正面、45度侧脸、90度侧脸，统一纯白衬衫，不要配饰、边框或文字。横向三联图，上半身构图，从左到右是正面、45度侧脸、90度侧脸；保持同一个人的五官、脸型、发型、肤色和年龄表现。统一人物比例、纯白背景与柔和光线。不要分隔线、标签、水印。使用所给源照作为视觉身份依据。目标画幅16:9，使用工具支持的接近横向尺寸，禁止通过拉伸人物凑比例。';
