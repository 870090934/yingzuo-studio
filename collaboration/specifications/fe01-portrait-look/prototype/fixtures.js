// 可分发的原创示意与合成夹具。标签仅供原型显示。
const opening = '夜间街角，人物靠近原背景。';
const baseContext = {
  person: '林舟 · 合成人物',
  identity: '面部身份结构',
  scene: '单张 · 夜间街角',
  reference: '街角样片 · 仅构图',
  opening,
  anchors: '保留脸型、五官比例及轮廓。锁定背景灰蓝。'
};

const row = (name, module, target, before, after, state, reason, full = '', short = '') =>
  ({name, module, target, before, after, state, reason, full, short});

const looks = [
  {
    id: 'PS18', title: '夜间直闪 CCD', type: '完整拍摄方案', visual: 'flash',
    description: '近轴直闪让前景明亮、环境退暗。用数码高光截断和轻颗粒表现小相机夜拍。',
    context: baseContext,
    rows: [
      row('光源', '光影', '当前镜头 · 人物及环境', '路灯环境光', '近轴相机直闪', 'available',
        '由光影控制光源。', '相机近轴直闪，前景明亮，环境光退暗。', '近轴直闪，环境退暗。'),
      row('高光响应', '画质', '当前镜头 · 全幅', '柔和滚降', '数码高光截断', 'available',
        '只调整成像响应。', '局部明亮反光轻微截断，保留主体轮廓。', '数码高光轻截断。'),
      row('焦距', '镜头', '当前镜头 · 构图', '50 mm', '35 mm', 'available',
        '仅改变取景视角。', '35 mm 视角，人物占幅保留街角环境。', '35 mm 环境人像。'),
      row('背景色调', '摄影色彩', '当前镜头 · 背景', '灰蓝', '冷青', 'locked',
        '本次背景已锁定为灰蓝。'),
      row('高光备选', '画质', '当前镜头 · 同一高光响应', '柔和滚降', '直闪过曝', 'conflict',
        '与数码高光截断竞争。这里只演示阻断，采用可分离的数码高光项。'),
      row('脸颊石墨排线', '局部技法', '当前镜头 · 林舟脸颊', '自然皮肤', '局部石墨排线', 'permission',
        '需要对当前人物、镜头和脸颊的单独许可；面部结构仍受保护。', '仅对已授权脸颊施加石墨短排线，保留五官比例。', '仅在获准脸颊做石墨短排线。'),
      row('姿态图约束', '参考用途', '当前镜头 · 姿态', '当前无姿态图', '仅沿用抬腕', 'unsupported',
        '当前演示通道缺少仅姿态用途的附件能力，继续使用已选来源。'),
    ]
  },
  {
    id: 'ST-COSPLAY', title: '指定妆服 Cosplay', type: '研究场景', visual: 'costume',
    description: '用主幅与近景分别读出服装廓形、袖口层次、左襟胸针和原眼妆。',
    context: {...baseContext, scene: '主幅 · 指定妆服', reference: '动作样片 · 仅抬腕',
      opening: '主幅 Cosplay 写真，沿用已确认的抬腕。', anchors: '保留原脸、原眼妆、头饰原位、燕尾外套原廓形、双层袖口、单枚圆胸针、胸针在左襟原位、折叠扇原形、A 右手持握。'},
    rows: [
      row('主光', '光影', '主幅 · 衣装纹样', '环境光', '侧前方柔光', 'available',
        '保留袖口与衣襟接缝。', '以侧前柔光照出衣襟纹样及袖口层次。', '侧前柔光照出衣襟与袖口。'),
      row('袖口', '妆服保护', '主幅 · 林舟袖口', '双层袖口', '替换为样片短袖', 'locked',
        '姿态样片仅允许抬腕，指定服装保持原形。')
    ]
  },
  {
    id: 'PS43', title: '古典油画肖像', type: '拍摄与局部技法', visual: 'paint',
    description: '先建立明暗结构。罩染和可见笔触只作用于明确获准的区域。',
    context: {...baseContext, scene: '单张 · 室内侧光', reference: '无辅助参考', opening: '室内侧光肖像，保有当前造型。', anchors: '保留面部身份结构、原妆和衣装形制。'},
    rows: [
      row('光比', '光影', '当前镜头 · 人物及环境', '低反差', '单侧明暗分区', 'available',
        '建立明暗层次并保留衣装形制。', '侧光将亮面和阴影分开，保留暗部层次。', '侧光明暗分区。'),
      row('衣领罩染', '局部技法', '当前镜头 · 林舟衣领', '原衣领', '薄层罩染', 'permission',
        '仅允许核对衣领表现。', '在已许可的衣领表面使用薄层罩染。', '仅在获准衣领罩染。')
    ]
  },
  {
    id: 'PS13', title: '千禧相册贴纸肖像', type: '相册输出版式', visual: 'album',
    description: '用相纸边与贴片叠压组织已选照片。版式和夜拍原片可独立查看。',
    context: {...baseContext, scene: '作品后期 · 相册', reference: '合成照片 · 待确认用途', opening: '对已选摄影成片查看相册版式说明。'},
    rows: [
      row('相册版式', '相册输出', '已选摄影成片', '单张照片', '相纸边与贴片叠压', 'unsupported',
        '此演示未接入相册输出版式编辑器。')
    ]
  }
];

const states = {
  available: '可采用', locked: '已锁定', conflict: '有冲突',
  permission: '需授权', unsupported: '缺少能力'
};
