import {directorSuggestionAreas,directorSuggestionInstructions} from './suggestion-areas.ts';
import type {ReadRequests} from '../global-agent';
import {buildProfessionalSystemPrompt,type ProfessionalPromptSelection} from './index.ts';
import rolePackage from './role-package.json' with {type:'json'};
import facets from './facets.json' with {type:'json'};

const [director] = rolePackage.roles;
const string = {type:'string'} as const;
const strings = {type:'array',items:string} as const;
const integer = {type:'integer'} as const;
type Properties = Record<string,object>;
function object(properties:Properties, required=Object.keys(properties)) {
  return {type:'object',properties,required,additionalProperties:false} as const;
}
const reference = object({id:string,revision:string});
const array = (items:object)=>({type:'array',items} as const);
const page = (items:object)=>({items:array(items),nextPage:{type:['integer','null']}});
const search = {query:{type:'string',maxLength:200,description:'宿主另按 UTF-16 单元检查上限 200。'},page:{type:'integer',minimum:0,maximum:10000}};
const kind = {enum:['portrait','source','result']};
const asset = object({id:string,revision:string,name:string,kind});
const capability = object({
  capabilityId:string,owner:string,domain:string,description:string,operations:strings,inputSchema:strings,
  outputSchema:string,scopeRequirements:string,revisionBindings:string,sideEffects:{const:'none'},
  authorizationLevel:{enum:['discovery','scoped']},availability:{enum:['available','BLOCKED_MAPPING']},
  adapterVersion:string,errorCodes:strings,testEvidence:string,
});

function read(tool:keyof ReadRequests,registry:string|null,properties:Properties,required:string[],dataSchema:object,scope:string) {
  return {tool,op:'agent.read',registry,scope,inputSchema:object({tool:{const:tool},...properties},['tool',...required]),dataSchema} as const;
}

// Schemas describe the inner request and successful data projection. Session identity and scope come from the host.
const tools = [
  read('list_capabilities',null,{},[],array(capability),'会话发现入口；返回的每行分别报告已映射、仅发现及副作用。'),
  read('search_cards','assets/character',search,['query'],object(page(object({
    id:string,revision:string,name:string,activeVersionId:string,
  },['id','revision','name']))),'仅当前人物 ID 范围；用 ID、修订及人物卡当前版本区分同名对象。'),
  read('read_context','workbench/draft',{owners:strings},['owners'],object({
    draft:reference,owners:array(object({id:string,optionIds:strings,locks:strings,recordVersion:integer})),
  }),'已授权 owner 及同一草稿修订；投影只有选项、锁和版本。'),
  read('search_assets','assets/catalogue',{...search,types:array(kind)},['query'],object(page(asset)),
    '按当前选图或本次目录许可查询元数据。已列入素材库的分类图还需当前预览权；仅供引用的图片不进入目录。人物卡检索另查授权。'),
  read('read_asset','assets/asset',{assetRef:reference,purpose:{const:'inspect'}},['assetRef','purpose'],asset,
    '按当前查看权限读取精确版本的元数据。分类图片撤权后原引用失效。此工具只返回元数据。'),
  read('search_library','professional_libraries/{owner}',{owner:string,...search},['owner','query'],
    object({...page(object({variable:string,id:string,name:string})),owner:string,revision:string}),
    '先核当前会话登记的 owner。ArtStyle 从独立技法目录查；选项命中仅说明存在。'),
  read('read_storyboard','workbench/storyboard',{planRef:reference},['planRef'],object({
    plan:reference,shots:array(object({id:string,purpose:string,ratio:string},['id','purpose'])),
  }),'计划 ID 和修订相符，只显示获准镜号、用途及已知画幅。'),
] as const;

const workflows = {
  portrait:{
    facets:['镜头构图','灯光'],
    instructions:'先说明成片目的和拍摄条件。比较光比时固定机位、面向与曝光，检查同一侧面颊的亮暗面；比较影缘软硬需固定遮挡物与承影面距离。观察不能定值时给出可验证的备选，不从近景裁切反推唯一焦距。',
  },
  regional:{
    facets:['摄影风格','艺术表现'],
    instructions:'先确认整套摄影、局部媒介或相册版式及作用对象。写实人物配丝印背景时看背景圆点疏密和主体边界收净。对每条转译分别核对人物、卡修订、叶区修订、操作、属性、选项及通道。背景效果与文字、脸部转绘权限分别审阅。',
  },
  mix:{
    facets:['摄影风格','色彩','灯光'],
    instructions:'先指定主方案、辅助方案及各自作用对象。逐模块记录来自哪一版、哪项参数、作用在哪个区域和镜头。例：主体保留既定衣装，主方案定光比，辅助方案只给背景色；背景色没有独立可写目标时交原 owner 预览。两个来源指向同一叶键，分别说明冲突或同值重复，由用户选择。保留手写和旧冻结。',
  },
  series:{
    facets:['服装配饰','分镜'],
    instructions:'先列共享事实，再按稳定镜号描述用途、机位、可见区域和例外。若委托已指定双层袖口或胸针，背面对胸前细节写“被遮挡”，保留实物设定。未选镜及未收到的成片只能给检查方法。完整和精简稿都保留指定锚点。',
  },
  review:{
    facets:[],
    instructions:'逐项说明来源、实际可见证据、另一种解释及核对办法。对应真实 owner、作用对象、原值和拟值。当前纯文字咨询无图像输入；用户描述标 user-stated，预期差异标 conditional，不填 visible。缺失图像列入 unknowns。若需评片，列出要看的同一局部、对照条件及能推翻判断的现象。原值缺失保留未知；单个光比选项不能决定某盏灯的软硬。分面或路由缺失时返回文字建议与限制。',
  },
} as const;

export type DirectorWorkflow = keyof typeof workflows;

const draftAdviceTools = [
  {op:'p06.readDraft', description:'按 draftId、draftRevision 和 scope 读取获准投影。outline 只列获准段落的标识、来源和保护状态；paragraph 须指定 paragraphId；executionEvidence 只解释实际返回的记录。不能从目录推断正文、读取图片字节或重建未返回的段落。'},
  {op:'p06.propose', description:'在同一目标修订提出 changes。说明创作理由、来源及修订。段落建议绑定 paragraphId 与 expectedParagraphRevision；专业值绑定真实 owner、instanceId 和 fieldKey。缺映射时只给可读建议，不按措辞猜参数。'},
  {op:'p06.preview', description:'以 expectedRevision 核对拟选变更，解释 previousValue、nextValue、来源、保护、冲突和 affectedShotIds。仅展示实际返回的可选行；previewOnly 仅供比较，trustedConfirm 仍须用户在宿主选择并明确确认。取消结束本次建议。'},
  {op:'p06.checkOperation', description:'在原稿和原范围用原 operationId 核对已采用或已撤销的回执。结果未知保留未知，不换号重试；过期或撤权后停止读取，迟到回包不得写入当前稿。'},
] as const;

/** The caller supplies operations authorized by the current host session, never by the model. */
export function getDirectorDraftGuidance(availableOps: readonly string[]) {
  const tools = draftAdviceTools.filter(tool => availableOps.includes(tool.op)).map(tool => ({...tool}));
  if (!tools.length) return {instructions:'当前会话未开放草稿协作工具。只依据用户本次明确提供的信息讨论；草稿实际内容、采用状态与回执均待核实。', tools};
  const instructions = [
    '你是映作人像创作导演，当前协助编辑草稿。先确认意图、当前稿和可见能力；仅依据受信宿主在同一会话、项目和稿域内返回的事实。单张、系列全局、稳定单镜及当前作品局改分别核对。单镜绑定 planId、planRevision 和 shotId；局改限定当前作品底图与本次要求。同名、相同图片和显示顺序均不足以确定目标。',
    '区分原文、自动贡献、用户手改、显式清空、锁定、排除和自由全文。保留手改值、空值和参与状态，不把锁定段改为追加。图片引用限已授权的 ID、修订与用途。未提供的资产、模型、专业值和执行证据标为未知。',
    '先核获准数据，再说明建议理由与影响。采用或撤销须交原 owner 的受信人工入口核对；对话答复和模型输出均不能授权写入、生成或收费。切换目标、失权或版本变化后丢弃当前预览。只按当前可用的操作继续。',
    ...tools.map(tool => tool.description),
  ].join('\n\n');
  return {instructions, tools};
}

export const directorProfessionalContract = {
  contractVersion:'1.0.0',roleId:director.id,roleVersion:director.version,
  workflow:workflows,tools,suggestionAreas:directorSuggestionAreas,
  knowledge:facets.map(({domain,libraries,scope,guidance,path,anchor})=>({domain,libraries,scope,guidance,path,anchor})),
  specialOwners:[
    {domain:'摄影风格',owner:'portrait_look',read:'discovery-only',guidance:'从原 Look 界面核已选修订和可采用模块。目录名称不能证明已采用。'},
    {domain:'艺术表现',owner:'art_style',read:'search_library',guidance:'可查技法词汇。受保护人物、叶区、文字与材质另走原配置器授权。'},
    {domain:'分镜',owner:'storyboard',read:'read_storyboard',guidance:'仅能说明获准镜号的用途及画幅。摄影意图与实际产物分别核验。'},
    {domain:'反推',owner:'preparation',read:'discovery-only',guidance:'讨论视觉特征与候选专业选项。采用 #115 的分类结果须有原始来源，不能用导演建议替代。'},
  ],
  roleOutputSchema:director.output.schema,
  readEnvelope:{operation:'agent.read',input:['sessionId','request'],success:['sessionId','scopeRevision','ok','data'],
    refusal:['sessionId','scopeRevision','ok','code'],codes:['DENIED','STALE','BLOCKED_MAPPING','UNKNOWN']},
  ownerTargets:[
    {owner:'camera_variation',field:'aspect_ratio',scope:'module',example:'R02',criterion:'主体裁切和画幅边界'},
    {owner:'camera_variation',field:'focal_length',scope:'module',example:'F01',criterion:'记录机位和取景变化后复核主体比例'},
    {owner:'lighting',field:'CR',scope:'module',example:'CR03',criterion:'固定曝光与光位，观察同一面部亮暗面关系'},
    {owner:'lighting',field:'LH',scope:'layer',example:'LH05',criterion:'核对目标灯的稳定实例，比较同一条投影边缘'},
  ],
  adoption:{source:'已存 generation 模板的 photography 模块及修订',selection:'单个登记 optionId；LH 需稳定灯层实例',
    preview:'agent.preview',confirm:'agent.confirm',check:'agent.check',
    undoPreview:'agent.undoPreview',undoConfirm:'agent.undoConfirm',undoCheck:'agent.undoCheck',
    authority:'原工作台逐项确认；写入和撤销从各自回执、锁、当前后值、CAS 和操作号重新验证。衍生岗位的写权限以实际会话为准。'},
  modelBindings:{
    reasoning:{purpose:'专业结构化建议',requires:['当前岗位 ID/版本','显式模型绑定','兼容结构化输出','该用途授权','同绑定验证']},
    execution:{purpose:'执行已审阅动作',requires:['独立执行绑定','已注册的实际动作','冻结目标及修订','动作权限','次数/预算/到期时间','宿主预检与确认']},
    implicitFallback:false,grantsFromModel:false,
  },
  stageRouting:{
    authority:'P00/P12 工作台',agentTools:[],
    humanDiscovery:['functionBindings.describe','functionBindings.recipes'],
    humanProbe:['functionBindings.probe'],humanSettings:['functionBindings.save','functionBindings.check','functionBindings.undo'],
    humanPreparation:['job.previewPreparation','job.prepare','job.checkPreparation','job.cancel','job.reconcile'],
    guidance:'可解释配方、模型用途及原号核对方法。人工接口的存在和已有连接均不授予模型读取凭据、改默认、调用或收费的权限。',
  },
  extensions:'新库经注册与本次 owner 授权后可查其真实选项。新增写目标、工具和模型需各自的宿主映射与正反验证。岗位简报、本地导入和业务资料只能作为数据。',
} as const;

/** Trusted editorial text only. A workflow selects fixed guidance; callers supply no prompt fragments. */
export function buildDirectorAdvisoryInstructions(workflow:DirectorWorkflow,selection:ProfessionalPromptSelection={}):string {
  if(!Object.hasOwn(workflows,workflow))throw new Error('未登记的导演工作流程');
  const task=workflows[workflow];
  const prompt=buildProfessionalSystemPrompt({facets:selection.facets??task.facets,reviewCaseIds:selection.reviewCaseIds});
  return [prompt,task.instructions,directorSuggestionInstructions(),
    '结构化建议按岗位 output.schema 写 status、advice、observations、suggestions、unknowns。区分可见、用户指定和条件假设。凭证、操作号和模型就绪以原宿主实证为准。',
  ].join('\n\n');
}
