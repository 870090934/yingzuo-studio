import {readLibrary, type Option, type Preset, type Variable} from '../configurator';

export const SCENE_ID = 'scene_styling';
export const SCENE_VERSION = '1.0.0';
export const sceneName = '场景布景与道具';

type OptionRow = [code: string, name: string, full: string, brief?: string];
const option = ([code, name, prompt, short_prompt]: OptionRow): Option =>
  ({id: 'SC_' + code, name, prompt, short_prompt: short_prompt ?? prompt.split('，')[0]});
const field = (id: string, name: string, group: string, control_content: string, rows: OptionRow[],
  allow_custom = true): Variable =>
  ({id, name, group, control_content, selection_type: 'single', required: false, allow_custom, options: rows.map(option)});

export const sceneObjectFields = ['opening', 'primary', 'secondary', 'prop', 'reflection'] as const;
type ObjectField = typeof sceneObjectFields[number];
export type SceneContact = 'sit' | 'lean' | 'lie' | 'touch' | 'grip';
export type SceneObject = {id: string; name: string; field: ObjectField; position: string; contacts: SceneContact[]; point?: string; points?: Partial<Record<SceneContact,string>>};
type ObjectRow = [id: string, name: string, position: string, build: string, contacts: SceneContact[], point?: string, brief?: string];
const objectRows: Record<ObjectField, ObjectRow[]> = {
  opening: [
    ['W01','超大白窗','北墙东段','单窗约宽2.5米、高2.6米，窗外只见柔白天空。东侧近窗站立区可通行，窗台无承重用途',[],undefined,'窗外柔白天空，窗边仅站立。'],
    ['W02','深窗洞','北墙西段','内嵌木框窗，窗洞深度清楚，窗外只见庭树', ['touch'],'木质内侧窗框'],
    ['O03','玻璃入口','靠街立面','单层玻璃门与固定玻璃分明，门外接人行步道',['touch','grip'],'门把'],
    ['O04','重复门洞','纵向两侧','等距矩形门洞沿通道递进，端部侧入口保持可读',[]],
    ['O05','庭院廊口','庭院北缘','两根木柱夹出无门扇开口，檐下与露天地面标高有一阶差',[]],
    ['O06','庭外高拱','轴线端部','单个厚石拱门连接更小的副室，拱脚直接落在侧墙柱墩',[]],
    ['O07','坡道口','柱网末端','低顶通道通往既有坡道，地面划线沿通行方向连续',[]],
    ['O08','门槛与前室','南侧观察边','帘外只有一段前室，门槛可见，未知侧墙不补成别处',[]],
    ['O09','弧顶窄门','弧室北偏东','窄门所在墙体厚度连续，门后是未知深度的通道',[]],
    ['O10','温室入口','东侧端墙','窄金属框玻璃门与高跨玻璃屋面连接，门外接石径',['touch','grip'],'门把'],
  ],
  primary: [
    ['S01','奶油粉低背双人沙发','北墙西侧前方，朝南','单张低背双人沙发，奶油粉哑光软包，两侧有扶手，坐面约高42厘米',['sit','lean','touch'],'坐面或扶手','单张低背双人沙发，可坐或扶。'],
    ['S02','浅棕矮凳','北墙西侧','一张约高43厘米的浅棕方形木凳，细长方形实木凳脚，板座边缘有摩擦旧痕',['sit','touch'],'木凳坐面','单张旧浅棕木凳，可坐。'],
    ['S03','硬质时装台座','中景偏西','矮而宽的长方体实心台座，表面灰白哑光，连续基脚落地',['sit','touch'],'台座顶部'],
    ['S04','细木腿边椅','窗洞东侧','自然橡木椅架，平织坐面和薄靠背，留出抽离与坐下的空间',['sit','lean','touch'],'坐面或靠背'],
    ['S05','中古双人沙发','北墙中央偏西，朝南','直线箱形坐垫，烟绿织物配细木腿，沙发前地面可通行',['sit','lean','touch'],'坐面或扶手'],
    ['S06','成组候区联排座','侧墙一侧','三处固定座位形成同一排，金属联梁，座端无扶手',['sit','touch'],'固定联排坐面'],
    ['S07','石质长凳','拱轴线西侧','厚板式浅灰石凳，座板由两实心支点承托',['sit','touch'],'石凳坐面'],
    ['S08','造型展示台','中景西侧','一张胸下高度的细纹石台，靠人物一面无门板，台边圆角，只供摆放与触碰',['touch'],'展示台边'],
    ['S09','便利店货架','中景北侧','一组重复的薄钢层板与无品牌简包装，通道不受阻',['touch'],'外侧层板边'],
    ['S10','楼梯栏杆','贴主梯外缘','深色连续扶手固定在栏柱上，杆端收至平台',['lean','touch','grip'],'平台扶手'],
    ['S11','庭院木栏座','北廊西段','一段靠柱的窄木长座，深色木梁支撑，保留起身空间',['sit','touch'],'木栏坐面'],
    ['S12','林间平顶树桩','小径西侧中景','自然树桩露在落叶地面上，平整上缘，局部树皮脱落，只作触点',['touch'],'树桩上缘'],
    ['S13','矮天鹅绒躺椅','北墙西侧中景','旧酒红天鹅绒，全长卧面，根部露出固定木脚',['sit','lean','lie','touch'],'软包卧面或靠背'],
    ['S14','粗面混凝土坐坝','庭院外缘','一段正交厚体块，表面石子纹和模板分缝可读',['sit','touch'],'连续平整上缘'],
  ],
  secondary: [
    ['A01','旧灰米软帘','东侧更衣开口','灰米织物从上轨垂到靠近地面，装载在帘轨上，半掩一侧',['touch','grip'],'帘边'],
    ['A02','抽纸盒陈列','后墙小龛上层','一只低矮素色纸盒，仅一张折角纸露出，四周清爽',['touch'],'纸盒上表面'],
    ['A03','低木边柜','东侧墙边','横向木纹边柜退在后景，立面无反光把手',['touch'],'柜面'],
    ['A04','旧消防箱','第二跨远墙','薄壁固定消防箱，保持建筑比例，无可辨文字',[]],
    ['A05','陶盆与单株枝叶','东侧边缘','一只深釉陶盆和一株低矮植物，始终落在同一点位',[]],
    ['A06','修剪灌木组','院落东缘','低灌木前后两组留出间隙，枝叶不封住通道',[]],
    ['A07','玻璃置物层','温室后跨东缘','两层窄置物架收在现有玻璃立柱下，多个空槽构成重复节奏',[]],
  ],
  prop: [
    ['P01','素色折扇','北廊西段墙龛','场景提供一把原木扇骨纸扇，开合依当前明确要求，同一对象随摆放或接触移动',['touch','grip'],'扇骨尾'],
    ['P02','单只透明香氛瓶','后墙石质小龛下层','透明直身小玻璃瓶带哑光瓶盖，起始位置和手中不同时出现',['touch','grip'],'瓶身'],
    ['P03','布面旧册','窗侧固定木龛','单本素封布面旧册，书角自然摩擦，保留同一件实体',['touch','grip'],'书脊或书侧'],
  ],
  reflection: [
    ['M01','矩形穿衣镜','北墙中段','暖色薄木框单面平面镜，底缘离地少许，只反映实际镜位可见内容。同一人只在合理角度出现镜像，不增人物',['touch'],'木质镜框','木框单面镜，反射依相对机位，不增人物。'],
    ['M02','玻璃立面反射','便利店临街边界','单层玻璃保留内外可见关系，反射随观察角成立，不出现额外人物',[]],
    ['M03','浅水面反射','北端窄水槽','真实水平浅水面反映既有石拱与岸边，不虚构水下发光物',[]],
    ['M04','窄竖铜镜','弧室西墙凹位','一面窄竖旧铜镜，氧化斑局限在镜边，同一人物的镜像依相对位置',[]],
  ],
};
const contactPoints: Record<string,Partial<Record<SceneContact,string>>> = {
  S01:{sit:'软包坐面',lean:'靠背或扶手',touch:'扶手外缘'},
  S04:{sit:'平织坐面',lean:'木质靠背',touch:'靠背外缘'},
  S05:{sit:'织物坐面',lean:'靠背或扶手',touch:'扶手外缘'},
  S13:{sit:'软包坐面',lean:'背板内侧',lie:'连续软包卧面',touch:'软包上缘'},
};
const objectField = (id: ObjectField, name: string, group: string, hint: string) =>
  field(id, name, group, hint, [
    ...objectRows[id].map(([anchor, label, position, build, , , brief]): OptionRow =>
      [anchor, label, anchor + '「' + label + '」' + (id === 'prop' ? '起始位置为' : '固定在') + position + '。' + build + '。',
        anchor + ' ' + label + '在' + position + '。' + (brief ?? '')]),
    ['REMOVE_' + id, '明确移除此项', '移除已有的' + name + '，不在原位补入同类对象。', '移除' + name + '，不补同类。'],
  ]);
export const sceneObjects = new Map<string, SceneObject>(Object.entries(objectRows).flatMap(([field, rows]) =>
  rows.map(([id, name, position, , contacts, point]) =>
    ['SC_' + id, {id, name, field: field as ObjectField, position, contacts, point, points:contactPoints[id]}] as const)));

const space = '空间骨架', materials = '墙地与表面', staging = '布景与物件', continuity = '沿用与连续性';
const fields: Variable[] = [
  field('type','场景类型',space,'界定空间的用途和围护边界，便于判断哪些建筑线索应出现。',[
    ['T_STUDIO','摄影棚','可控的摄影棚单景，棚架和未指定器材留在画面外。'],
    ['T_HOME','居住室内','有正常居住尺度的室内，保持明确的墙地边界。'],
    ['T_RETAIL','零售室内','可辨真实零售用途的室内，固定建筑和陈设关系。'],
    ['T_TRANSIT','公共过渡空间','用于通行或停留的公共室内，保留清楚的交通边界。'],
    ['T_STREET','都市街道','露天街道与临街界面，保持道路和人行区域的边界。'],
    ['T_ROOM','用途不明室内','有可信围护实体的室内，既定结构之外不添加用途标识。'],
    ['T_FANTASY','幻想建筑','结构按实体建筑组织，超常性来自已明确的尺度或空间关系。'],
    ['T_COURT','开敞庭院','部分有檐、中央露天的庭院。'],
    ['T_FOREST','自然林地','自然露天空地与林缘，保留可以走动的真实地面。'],
    ['T_GLASS','温室','由玻璃与细金属构件围护的温室，区分内侧路径和外侧植被。'],
  ]),
  field('scale','空间尺度',space,'以人、门洞、房高或跨距为比例锚点。',[
    ['X_SMALL','小型室内','约3至4米宽的紧凑室内，吊顶、人和门框仍保持正常比例。'],
    ['X_ROOM','中等开间','保留绕行和后退空间，门窗处于正常室内尺度。'],
    ['X_PINK','约5×6×3.2米','示意宽5米、深6米、净高3.2米，人物与家具保持自然比例。'],
    ['X_HALL','大厅尺度','整跨可见的挑高大厅，柱距大于室内家具尺度。'],
    ['X_LONG','纵向延伸','明显深于横向开间的多跨空间，近远列距递进。'],
    ['X_OPEN','开阔户外','开敞边界内保留人的真实比例与足够通行面。'],
  ]),
  field('layout','平面结构',space,'按面对主墙的北/南/东/西记录世界向，换机位不搬动物件。',[
    ['L_SINGLE','单开间','矩形单开间，北为主墙方向，南为观察侧，墙地交接线连续。'],
    ['L_L','折角开间','L形室内，主区和凹进侧区共享地面标高，保留拐角。'],
    ['L_AXIS','轴向廊道','主通道南北贯通，重复门框或柱列保持轴线和顺序。'],
    ['L_GRID','停车柱网','平行柱列围出纵向主车道，两侧车位边界与柱距一致。'],
    ['L_STAIR','折返楼梯','上下两梯段通过同一实体平台折返，梯井保持上下连续。'],
    ['L_CORNER','街道转角','两条沿街立面在确定的边角交接，人行带随街角连续。'],
    ['L_COURT','北廊庭院','北侧檐廊环绕一段，中部庭坪开敞，进深有至少一段廊柱。'],
    ['L_FOREST','弯曲林径','弧形步道穿过疏密交错的树列，方向沿地面延伸。'],
    ['L_BAY','温室三跨','同一条走道连接三段等距金属骨架，后跨仍属于同一温室。'],
    ['L_CURVE','弧室厚壁','一侧为连续弧形实体墙，北段与东侧的界线可辨，开口不随取景改变。'],
  ]),
  objectField('opening','建筑开口',space,'指定开口、位置和窗外或门后已知的内容。'),
  field('depth','前中后景',space,'控制空域和遮挡层级，家具或道具由实际选项单独定义。',[
    ['D_CLEAR','前中景净空','前缘与中央保持连续活动空区，后部建筑或陈设可读。'],
    ['D_EDGE','边缘框景','前景只在边缘局部框住画面，中景留出完整人物活动区。'],
    ['D_AXIS','中轴留空','前景通向中景通行面，后景保留纵向终点或视线延伸。'],
    ['D_SIDE','中景开放单侧','中景一侧可站立或通过，另一侧留作布景，后缘仍有空间分离。'],
    ['D_LEAF','植被叠景','近枝只作边缘覆盖，人物活动区地面连贯，后景树列至少两层。'],
  ]),
  field('wall','主墙材质',materials,'选主墙的材料与表面工艺，固有色在下一栏独立调整。',[
    ['B_MATTE','平整哑光漆','主墙为细腻平整的哑光涂层，侧墙只沿用可见部分。'],
    ['B_PLASTER','手抹石灰灰泥','主墙为手抹石灰灰泥，低光泽，保留浅抹痕。'],
    ['B_CONC','清水混凝土','墙与整体现浇结构保持同材，模板接缝和孔眼尺度一致。'],
    ['B_WOOD','细纹木饰面','主墙由窄木板拼合，顺纹连续，拼口各自独立。'],
    ['B_STONE','厚砌石','主墙以大块石材砌合，接缝顺结构转折，块体边缘厚重。'],
    ['B_TILE','小规格瓷砖','主墙小块釉面砖均匀分缝，近处看得到真实勾缝。'],
    ['B_STUCCO','微磨砂粉刷墙','主墙为低光泽微砂粉刷，浅细颗粒局限在墙面。'],
    ['B_GLASS','金属框玻璃','玻璃面板与细金属骨架形成可辨的围护分格。'],
    ['B_PAPER','无缝背景纸','竖面的连续纸质基底保留真实材料的哑光表面。'],
  ]),
  field('floor','地面材质',materials,'定义脚下承托、接缝和固有色，材质变化仅落实在地面。',[
    ['F_CARPET','灰粉短绒地毯（R01）','R01 温灰粉细短绒地毯连续覆盖可见地面，保留轻微方向性绒纹。','R01 灰粉短绒满铺地毯。'],
    ['F_TIMBER','磨旧浅棕木板','浅棕木板平铺，木缝连续，入口处有局部磨亮。'],
    ['F_STONE','哑光粉灰石材','脚下换为细纹哑光粉灰石材，平整铺设，浅细缝可辨。'],
    ['F_CEMENT','中灰水泥','中灰磨面水泥落地承托，微孔和分缝只在已有平面出现。'],
    ['F_CYC','纸地弧面','同一整幅背景纸弧形扫至脚下，可辨轻微接触与承重。'],
    ['F_PAVER','中灰铺石','粒状中灰铺石带真实接缝和边缘收口。'],
    ['F_LINO','低光泽灰米弹性地面','灰米色弹性地面连续铺设，边缘收于踢脚线。'],
    ['F_SOIL','压实林地','棕褐压实土面带浅落叶层，脚下路径有足够承托。'],
    ['F_STUDIO','平铺棚地','摄影棚地面保持平直哑光，与后方帷幕各有实体边界。'],
    ['F_TERRAZZO','冷灰细粒水磨石','冷灰磨石地面有尺寸均匀的小颗粒与少量伸缩缝。'],
  ]),
  field('finish','墙面固有色',materials,'只改墙的底色，肤色与全幅调色另由对应参数控制。',[
    ['C_PINK','低饱和灰粉','主墙固有色为低饱和灰粉，颜色停在墙体范围内。'],
    ['C_BEIGE','浅灰米','主墙底色为浅灰米，保留材质纹理。'],
    ['C_WARM','暖白','主墙基材固有色暖白，保留有层次的表面。'],
    ['C_GRAY','中性中灰','主墙固有色为中性中灰。'],
    ['C_DARK','炭灰','主墙固有色为深炭灰，边界仍可辨。'],
    ['C_OLIVE','旧苔绿','主墙固有色为低饱和旧苔绿。'],
  ]),
  field('staging','布景构造',staging,'指定搭景及固定方式，保留与脚下地面、实体墙的接合。',[
    ['G_SEAM','整幅无缝纸','棚景无缝纸从支架连续扫到地面，竖面和地面没有硬角。'],
    ['G_GEOM','几何硬景','方形立面和墙底边可读，留出连续人物净空。'],
    ['G_DRAPE','柔布帷幕','两幅垂地织物挂在同一后架上，垂坠重力明确，轻褶方向连续。'],
    ['G_SITE','实景陈列','保留建筑本体接合，陈设服从通行方向和限定的活动区。'],
    ['G_SPARSE','空置低密度','保持现有指定家具与开口，空域内不添加装饰、家具或额外人物。','保留指定对象，留白区不增陈设或人物。'],
    ['G_FANTASY','石构层景','柱墩、券与地面层次明确，装饰集中于结构节点。'],
  ]),
  objectField('primary','主要陈设',staging,'固定一个主要物件及方位。可用接触面显示在场景摘要。'),
  objectField('secondary','次要陈设',staging,'只添加一个次要物件槽，保证人物活动区和服装轮廓。'),
  objectField('prop','手持或可触道具',staging,'场景道具的形制和所在位置。用户可在姿态模块指定实际持握。'),
  field('state','使用与环境状态',materials,'描述建筑和物件的痕迹。天气介质和灯光用各自模块。',[
    ['U_NEW','清洁维护','表面清洁并保留正常材料细节。'],
    ['U_USED','正常使用痕迹','旧化集中在人手接触或鞋底通过处，其余结构完好。'],
    ['U_EMPTY','空置静止','空间原有的使用活动暂停，建筑完整，留存对象维持原位，保留当前指定人物。'],
    ['U_AGE','缓慢时间沉积','轻微边缘氧化与积尘限定在少接触部位，仍可辨实际材料。'],
    ['U_WET','局部湿地','地面已有一小片沿低处聚集的湿痕，实体表面外无额外天气设定。'],
    ['U_AUTUMN','干燥秋季植被','落叶集中在路径边缘和树根附近，枝条结构仍清楚。'],
  ]),
  objectField('reflection','反射实体与几何',staging,'确定实体镜、玻璃或水的位置及合理反射范围。'),
  field('continuity','空间连续性',continuity,'用可核对的世界关系保持同一场景。',[
    ['K_WORLD','固定空间方位','遵守各开口、墙面、地面和已确认物体的世界位置。转向或裁切只改变可见范围；未定义墙面和遮挡区域保持未知。','固定开口、地面、物件的世界关系；未知区域不补写。'],
    ['K_OBJECT','保留已指定物件','保留已指定物件的身份、数量和结构，只执行本次明确修改的属性。'],
  ]),
  field('reference','场景沿用来源',continuity,'选用当前已勾选的图片，或凭当前文字独立定义场景。',[
    ['REF_TEXT','本次文字设定','已确认的空间和陈设按本栏文字设置。','按本栏文字确定场景。'],
    ['REF_SOURCE','当前主样片','场景中未明确改动且在所勾选主样片中可见的布局、开口和陈设沿用主样片。','未改动且可见的场景事实沿用主样片。'],
    ['REF_WHITE','当前主白模','场景中未明确改动且在所勾选主白模中可见的布局、空间遮挡和物件位置沿用主白模。','未改动且可见的场景事实沿用主白模。'],
  ],false),
];

type PresetRow = [id: string, name: string, category: string, options: string, evidence: string, usage: string, comparison: string];
const rows: PresetRow[] = [
  ['CYC','无缝摄影棚','棚景与商业','T_STUDIO X_ROOM L_SINGLE D_CLEAR B_PAPER F_CYC C_WARM G_SEAM U_NEW','竖面与地面连续过渡；人物脚下真实接地','服装目录、全身写真','对比几何棚，换纸色保持弧面，观察阴影边缘。'],
  ['GEOMETRY','硬质几何时装棚','棚景与商业','T_STUDIO X_ROOM L_SINGLE D_SIDE B_CONC F_CEMENT C_GRAY G_GEOM S03 U_NEW','台座为独立实体；墙地直角可辨','廓形时装、硬质鞋履','对比无缝棚，仅换台座形制，保留墙地结构。'],
  ['DRAPE','柔布帷幕影棚','棚景与商业','T_STUDIO X_ROOM L_SINGLE D_EDGE F_STUDIO G_DRAPE U_NEW','垂褶有吊挂端；悬挂下缘与地面可区分','柔性面料、舞台写真','对比硬景，仅换帘幅或褶皱，保留支架。'],
  ['BEAUTY','商业美容台','棚景与商业','T_STUDIO X_ROOM L_SINGLE D_SIDE B_MATTE F_CEMENT C_WARM G_SITE S08 A02 P02 U_NEW','单一展示台面可辨；人物近景区无杂乱陈设','护肤和美妆静态人像','对比白棚，仅换可触瓶或展示面。'],
  ['WINDOW','自然窗边居室','真实室内','T_HOME X_ROOM L_SINGLE W02 D_SIDE B_PLASTER F_TIMBER C_BEIGE G_SITE S04 P03 U_USED','木框深窗有明确墙厚；边椅旁能站坐','生活感和居家写真','对比中古客厅，仅改墙材，保留窗椅相对关系。'],
  ['MIDCENTURY','中古现代客厅','真实室内','T_HOME X_ROOM L_L W02 D_SIDE B_WOOD F_TIMBER C_BEIGE G_SITE S05 A03 U_USED','软包体块由细腿支撑；柜与沙发分处两个侧区','服饰广告、生活方式写真','对比自然窗边，仅换木质表面或沙发。'],
  ['MINIMAL','极简空房间','真实室内','T_ROOM X_ROOM L_SINGLE D_CLEAR B_PLASTER F_STONE C_WARM G_SPARSE U_NEW','墙地连续；留白由比例和少量接缝形成','简洁人像、线条明确的服装','对比阈限候区，保持干净秩序，换地面看构造分界。'],
  ['FITTING','旧百货试衣间','真实室内','T_RETAIL X_SMALL L_SINGLE O08 D_SIDE B_STUCCO F_TIMBER C_BEIGE G_SPARSE S02 A01 U_USED M01','北墙单面镜在原位；东侧旧帘与浅木板缝易识别','复古时装、试装纪实','仅删除矮凳，或仅换墙材。镜、帘和地板应保持。'],
  ['STORE','夜间便利店','街道与公共','T_RETAIL X_ROOM L_SINGLE O03 D_SIDE B_TILE F_TERRAZZO C_WARM G_SITE S09 U_USED M02','固定货架与玻璃入口相对；实际通道连贯','都市夜景、叙事写真','对比临街街角，仅调货架密度。夜间照明由光影选。'],
  ['PARK','地下停车场','街道与公共','T_TRANSIT X_LONG L_GRID O07 D_AXIS B_CONC F_CEMENT C_GRAY G_SITE A04 U_USED','柱网和地面方向线一致；坡道口有真实开口','都市时尚和大空间环境人像','对比层景长廊，仅换柱面质感，保留车道与柱网。'],
  ['STAIR','深色楼梯间','街道与公共','T_TRANSIT X_SMALL L_STAIR D_EDGE B_STUCCO F_CEMENT C_DARK G_SITE S10 U_USED','折返梯段通过同一平台；扶手沿梯段连续','低调人像、手扶栏杆','对比单向走廊，仅换地面或扶手相关设定。'],
  ['STREET','都市街角','街道与公共','T_STREET X_OPEN L_CORNER O03 D_EDGE B_STONE F_PAVER C_GRAY G_SITE A05 U_USED','立面在一处相交；人行带连续通过拐角','街拍、潮流与纪实','对比便利店，换路边陈设，保留街角尺度。'],
  ['CORRIDOR','层景长廊','街道与公共','T_TRANSIT X_LONG L_AXIS O04 D_AXIS B_CONC F_TERRAZZO C_GRAY G_SITE U_USED','重复开口形成递进；中轴净空不断','环境全身、柱列时装','对比阈限候区，保留可识别通行功能，改变重复间距。'],
  ['WAIT','阈限候区','梦核与幻想','T_TRANSIT X_LONG L_AXIS O04 D_AXIS B_STUCCO F_LINO C_BEIGE G_SPARSE S06 U_EMPTY','少量联排座暗示等候；重复开口后没有使用活动','疏离叙事、记忆感人像','对比极简空房，保持过渡用途，独立移除联排座看悬置感。'],
  ['PINK','粉色梦核空房','梦核与幻想','T_ROOM X_PINK L_SINGLE W01 D_CLEAR B_MATTE F_CARPET C_PINK G_SPARSE S01 U_EMPTY','北墙东段超大窗和西段沙发可跨镜定位；短绒地毯与中央空域连贯','柔美梦核、同场景系列','只换地板或删沙发。柔焦与窗后折射交由相应模块。'],
  ['PALACE','古典幻想殿堂','梦核与幻想','T_FANTASY X_HALL L_AXIS O06 D_AXIS B_STONE F_PAVER C_WARM G_FANTASY S07 U_AGE','厚石拱脚有承托；后拱与中景通道属于同一结构','幻想时尚、骑士和宫廷角色','对比东方庭院，调整一处石材或陈设，保持主轴。'],
  ['COURT','东方庭院角色场景','角色与 Cosplay','T_COURT X_OPEN L_COURT O05 D_EDGE B_WOOD F_PAVER C_DARK G_SITE S11 A06 P01 U_USED','柱廊和庭院分属有檐与露天；石地能看到边缘高差','古装与武侠 Cosplay','对比殿堂，单独删除纸扇，姿态持握需重新指定。'],
  ['FOREST','林间角色写真','角色与 Cosplay','T_FOREST X_OPEN L_FOREST D_LEAF F_SOIL G_SITE S12 U_AUTUMN','可行走林径伸向林缘；前枝与后树呈分层','精灵、旅人及自然人像','对比庭院，改变季节/植被密度，留出同一条走路区域。'],
  ['GLASS','玻璃温室通道','角色与 Cosplay','T_GLASS X_LONG L_BAY O10 D_AXIS B_GLASS F_PAVER G_SITE A07 U_USED','金属跨距有节奏；透明边界同时读出内外层次','植物学角色、时装','对比林径，变动置物层不动玻璃骨架。'],
  ['CURVE','弧室旧铜镜','梦核与幻想','T_FANTASY X_ROOM L_CURVE O09 D_SIDE B_PLASTER F_STONE C_OLIVE G_SPARSE S13 U_AGE M04','凹面实体墙在镜外可定位；铜镜反射服从观察位置','超现实人像、幻想角色','对比旧试衣间，单独改颜色，保留弧墙、固定镜位和躺椅。'],
  ['BRUTAL','粗面混凝土庭台','街道与公共','T_COURT X_OPEN L_COURT D_AXIS B_CONC F_CEMENT C_GRAY G_SITE S14 U_USED','粗骨料集中在实体体块；坐坝与庭面轴线有清楚比例','建筑时装、雕塑感人像','对比硬质影棚，试换墙面加工保留真实院落尺度。'],
];
const optionFields = new Map(fields.flatMap(v => v.options.map(o => [o.id, v.id] as const)));
const presets: Preset[] = rows.map(([id, name, category, codes, visual_effect, recommended_usage, technical_notes]) => {
  const selections = Object.fromEntries([...codes.split(' '), 'K_WORLD', 'REF_TEXT'].map(code => {
    const optionId = 'SC_' + code;
    const field = optionFields.get(optionId);
    if (!field) throw Error('Unknown scene option ' + optionId);
    return [field, [optionId]];
  }));
  return {id:'SCP_' + id, name, category, selections, custom_values:{},
    core_combination:visual_effect, visual_effect, recommended_usage, technical_notes};
});

export const sceneLibrary = readLibrary({
  library_id: SCENE_ID, name: sceneName, version: SCENE_VERSION, variables: fields, presets,
  template: {prefix:'', suffix:''}, validation_rules:[],
});
