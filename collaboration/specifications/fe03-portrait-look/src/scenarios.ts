import type {CreationView, LookCard, RowState} from './view';

export const catalog: readonly LookCard[] = [
  {id:'PS18',title:'夜间直闪 CCD',category:'摄影方案',visual:'night',
    description:'近轴直闪提亮人物，街景退入暗部。轻微数码高光截断保留小相机夜拍的质感。',
    referenceCaption:'近轴直闪 · 合成光色示意',
    referenceNotes:['亮前景与暗环境分离','亮部截断保留主体轮廓']},
  {id:'ST-COSPLAY',title:'指定妆服 Cosplay',category:'摄影方案',visual:'costume',
    description:'用侧前柔光照出衣襟和袖口。主幅与近景分别核对原造型及配饰位置。',
    referenceCaption:'侧前柔光 · 合成光色示意',
    referenceNotes:['留出燕尾外套的轮廓','近景显出袖口与左襟胸针']},
  {id:'PS43',title:'古典油画肖像',category:'局部技法',visual:'oil',
    description:'先建立侧光明暗分区，再在许可的局部查看薄层罩染。全身构图可以保留摄影表现。',
    referenceCaption:'侧光与罩染 · 合成光色示意',
    referenceNotes:['亮面与阴影分区','薄层罩染仅对应许可部位']},
  {id:'PS13',title:'千禧相册贴纸肖像',category:'相册版式',visual:'album',
    description:'用相纸边沿和贴片叠压安排已选照片。可独立查看版式与拍摄方案。',
    referenceCaption:'相纸边与贴片 · 合成材质示意',
    referenceNotes:['相纸边沿清晰可辨','贴片层级高于底纸']}
];

export const creations = [
  {key:'street', label:'夜间街角'},
  {key:'costume', label:'指定妆服'}
] as const;

export const contexts: Record<string, CreationView> = {
  street:{name:'夜间街角',person:'林舟 · 合成人物',identityScope:'面部身份结构',
    shot:'镜头 01 · 环境人像',
    references:[{name:'街角样片',use:'只取构图'},{name:'人物卡',use:'只取基础脸型与五官比例'}],
    protection:'保留脸型、五官比例与背景灰蓝。'},
  costume:{name:'指定妆服',person:'江禾 · 合成人物',identityScope:'面部身份结构',
    shot:'镜头 02 · 主幅',
    references:[{name:'动作样片',use:'仅使用抬腕'},{name:'当前造型',use:'已确认妆服与道具'}],
    protection:'保留原眼妆、头饰原位、燕尾外套、双层袖口、左襟圆胸针、折叠扇与右手持握。'}
};

export interface DemoEntry {label:string; full:string; short:string;}
export interface DemoOption {
  id:string; field:string; owner:string; label:string; target:string;
  action:'set'|'remove'|'reconfirm';
  example?:DemoEntry;
  state?:Exclude<RowState,'available'|'adopted'>;
  reason:string;
}
export const seedEntries: Record<string,DemoEntry> = {
  highlight:{label:'柔和滚降',full:'高光柔和滚降。',short:'高光柔和。'},
  texture:{label:'旧背景网点',full:'背景保留旧网点层。',short:'旧背景网点。'},
  composition:{label:'只取街角构图',full:'街角样片仅用于人物与背景的相对构图。',short:'样片仅取构图。'}
};

export const suggestions: Record<string,readonly DemoOption[]> = {
  PS18:[
    {id:'flash',field:'light',label:'光源',owner:'光影',target:'当前镜头 · 人物与环境',action:'set',
      example:{label:'近轴相机直闪',full:'近轴相机直闪，前景人物明亮，环境光退暗。',short:'近轴直闪，环境退暗。'},
      reason:'由光影模块提供光源建议。'},
    {id:'clamp',field:'highlight',label:'高光响应',owner:'画质',target:'当前镜头 · 全幅',action:'set',
      example:{label:'数码高光截断',full:'明亮反光轻微截断，保留主体轮廓。',short:'数码高光轻截断。'},
      reason:'调整高光响应，光源仍归光影模块。'},
    {id:'remove-dot',field:'texture',label:'旧背景网点',owner:'局部技法',target:'当前镜头 · 背景',action:'remove',
      reason:'当前方案建议移除此旧层。'},
    {id:'reconfirm-frame',field:'composition',label:'样片用途',owner:'参考用途',target:'当前镜头 · 已选参考',action:'reconfirm',
      reason:'参考用途保持原值，需确认本次继续使用。'},
    {id:'warm',field:'background',label:'背景色调',owner:'摄影色彩',target:'当前镜头 · 背景',action:'set',
      example:{label:'冷青',full:'背景偏冷青。',short:'冷青背景。'},state:'locked',reason:'当前创作要求保留背景灰蓝。'},
    {id:'overexpose',field:'highlight',label:'直闪过曝备选',owner:'画质',target:'当前镜头 · 同一高光属性',action:'set',
      example:{label:'直闪过曝',full:'过曝响应。',short:'过曝。'},state:'conflict',reason:'与数码高光截断竞争，待确认兼容选项。'},
    {id:'pose',field:'pose',label:'仅参考抬腕',owner:'参考用途',target:'当前镜头 · 姿态',action:'set',
      example:{label:'仅沿用抬腕',full:'参考只用于抬腕。',short:'只取抬腕。'},state:'unsupported',
      reason:'当前模拟通道缺少限姿态的附件能力。'}
  ],
  'ST-COSPLAY':[
    {id:'soft-light',field:'light',label:'光源',owner:'光影',target:'当前镜头 · 衣装纹样',action:'set',
      example:{label:'侧前方柔光',full:'侧前方柔光显出衣襟纹样与袖口层次。',short:'侧前柔光显出衣襟。'},
      reason:'保留衣装和配饰，让纹样可读。'},
    {id:'portrait-lens',field:'lens',label:'焦距',owner:'镜头',target:'当前镜头 · 取景',action:'set',
      example:{label:'85 mm',full:'85 mm 头肩景，供近景核对原妆和胸针。',short:'85 mm 头肩景。'},reason:'增加一个近景取景建议。'},
    {id:'sleeves',field:'wardrobe',label:'袖口',owner:'妆服保护',target:'当前人物 · 袖口',action:'set',
      example:{label:'样片短袖',full:'换成样片短袖。',short:'短袖。'},state:'locked',reason:'指定双层袖口已锁定，动作样片权限只覆盖抬腕。'}
  ],
  PS43:[
    {id:'side-light',field:'light',label:'光源',owner:'光影',target:'当前镜头 · 人物及环境',action:'set',
      example:{label:'单侧明暗分区',full:'侧光划分亮面和阴影，保留暗部层次。',short:'侧光明暗分区。'},reason:'先核对明暗划分。'},
    {id:'glaze',field:'collar',label:'薄层罩染',owner:'局部技法',target:'当前人物 · 衣领',action:'set',
      example:{label:'薄层罩染',full:'衣领施薄层罩染。',short:'衣领罩染。'},state:'permission',reason:'需要当前人物、镜头与衣领的明确许可。'}
  ],
  PS13:[
    {id:'border',field:'album',label:'贴片层级',owner:'相册输出',target:'成片 · 相册',action:'set',
      example:{label:'相纸边与贴片',full:'保留相纸边沿与贴片叠压。',short:'相纸边及贴片。'},state:'unsupported',
      reason:'当前演示未接入相册输出版式。'}
  ]
};
