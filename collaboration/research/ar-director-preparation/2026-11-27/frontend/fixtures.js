// Display projection of #80's text-only research briefs. Values, permissions and statuses are synthetic.
const researchCases = [
  {
    "id": "AR01",
    "title": "雨夜便利店直闪",
    "intent": "雨夜便利店，韩系冷感，近轴直闪，一位略疲惫的人物，竖幅 3:4。",
    "locks": [
      "已选人的身份、基础肤色及衣装"
    ],
    "shots": [
      {
        "id": "AR01-S01",
        "purpose": "主肖像",
        "camera": "35mm 中近景，镜头与人物同高",
        "focus": "闪光前后景衰减与原衣纹理"
      }
    ],
    "differences": [
      {
        "id": "focal",
        "owner": "camera_variation",
        "title": "雨夜镜头焦距",
        "before": "焦距未指定",
        "after": "35mm（F08）",
        "reason": "让人物与店内货架同时进入近景。",
        "effect": "保留环境距离感。",
        "condition": "室内已有近轴闪光，只调整取景建议。",
        "field": "focal_length",
        "source": "PR #80 · 738c03c · 四例.json · F03-01",
        "status": "ready"
      },
      {
        "id": "highlight",
        "owner": "image_quality",
        "title": "高光处理",
        "before": "沿用默认",
        "after": "数码高光截断（HI05）",
        "reason": "参考研究案例的数码成像取舍。",
        "effect": "供核对高亮截断观感。",
        "condition": "须结合设备、曝光及灯位；人物肤色与柜灯应分别核对。",
        "field": "highlights",
        "source": "PR #80 · 738c03c · 四例.json · F03-01",
        "status": "ready"
      },
      {
        "id": "lighting-manual",
        "owner": "lighting",
        "title": "确认闪光与柜灯",
        "before": "现场灯位未确认",
        "after": "分别核对近轴闪光与后方柜灯",
        "reason": "当前资料没有已绑定的灯实例。",
        "effect": "保留前后景明暗层次。",
        "condition": "请在原光影配置器定位实际灯层。",
        "field": "—",
        "source": "PR #80 · 738c03c · 四例.json",
        "status": "manual"
      },
      {
        "id": "aspect-locked",
        "owner": "camera_variation",
        "title": "人物与造型",
        "before": "当前人物与原衣已保护",
        "after": "沿用已保护内容",
        "reason": "本轮建议只调整摄影取景。",
        "effect": "保持身份与造型连续。",
        "condition": "宿主独立校验锁。",
        "field": "—",
        "source": "PR #80 · 738c03c · 四例.json",
        "status": "locked"
      }
    ]
  },
  {
    "id": "AR02",
    "title": "巨窗粉房九镜",
    "intent": "粉房只有一张沙发和一扇巨窗。保持同一房间、同一人和衣装，让柔梦感随空白面积增加而变得不安。",
    "locks": [
      "同一人物与既定衣装",
      "窗框、沙发、地墙交线的相对位置"
    ],
    "shots": [
      {
        "id": "AR02-S01",
        "purpose": "建立空间",
        "camera": "远景正对墙角",
        "focus": "窗和沙发的比例"
      },
      {
        "id": "AR02-S02",
        "purpose": "确认窗位",
        "camera": "从房门低机位远摄",
        "focus": "窗与地板的高度"
      },
      {
        "id": "AR02-S03",
        "purpose": "建立人物",
        "camera": "平视中景",
        "focus": "肤色和墙面反射"
      },
      {
        "id": "AR02-S04",
        "purpose": "接近座位",
        "camera": "从窗向门侧拍",
        "focus": "手与靠背接触"
      },
      {
        "id": "AR02-S05",
        "purpose": "落座",
        "camera": "正面全身",
        "focus": "足底与坐垫高度"
      },
      {
        "id": "AR02-S06",
        "purpose": "停顿",
        "camera": "侧面近景",
        "focus": "窗光在面部的宽度"
      },
      {
        "id": "AR02-S07",
        "purpose": "负空间",
        "camera": "从门框向内取远景",
        "focus": "空白墙与人体的比例"
      },
      {
        "id": "AR02-S08",
        "purpose": "反望",
        "camera": "沙发端平视中景",
        "focus": "目光与窗的位置"
      },
      {
        "id": "AR02-S09",
        "purpose": "离场前",
        "camera": "同首镜远景",
        "focus": "空间锚点首尾对应"
      }
    ],
    "differences": [
      {
        "id": "composition",
        "owner": "camera_variation",
        "title": "负空间构图",
        "before": "现有构图沿用",
        "after": "环境主导构图（C14）",
        "reason": "用窗与沙发保留可读尺度。",
        "effect": "同一人显得更孤立。",
        "condition": "仅当前镜头，系列共享事实保持。",
        "field": "composition",
        "source": "PR #80 · 738c03c · 四例.json · F05-01",
        "status": "ready"
      },
      {
        "id": "support",
        "owner": "pose_expression",
        "title": "沙发接触支撑",
        "before": "旧支撑实例已移除（合成）",
        "after": "重新选择真实支撑",
        "reason": "模拟宿主确认结构化引用失效。",
        "effect": "有合法支撑后再评估坐姿。",
        "condition": "返回原姿态与场景配置器；自由文字里的沙发不是实例引用。",
        "field": "—",
        "source": "PR #80 · 738c03c · 四例.json · #77 PF08",
        "status": "blocked"
      }
    ]
  },
  {
    "id": "AR03",
    "title": "商业棚拍六镜",
    "intent": "同一套雕塑廓形服装做六镜商品摄影，用同料在柔光与硬光下的差别说明裁片和材质。",
    "locks": [
      "同一裁片轮廓、扣位、衣料固有色",
      "所有镜头保持相同服装修订"
    ],
    "shots": [
      {
        "id": "AR03-S01",
        "purpose": "主轮廓",
        "camera": "正面全身",
        "focus": "肩线与衣摆"
      },
      {
        "id": "AR03-S02",
        "purpose": "侧廓形",
        "camera": "侧面全身",
        "focus": "后片和前片叠合"
      },
      {
        "id": "AR03-S03",
        "purpose": "柔光织面",
        "camera": "平视中近景",
        "focus": "面料连续明暗",
        "lightContrast": "CR02"
      },
      {
        "id": "AR03-S04",
        "purpose": "硬光织面",
        "camera": "与上一镜同机位",
        "focus": "同一区域的投影边缘",
        "lightContrast": "CR03"
      },
      {
        "id": "AR03-S05",
        "purpose": "柔光细节",
        "camera": "近摄同一接缝",
        "focus": "走线与反射带",
        "lightContrast": "CR02"
      },
      {
        "id": "AR03-S06",
        "purpose": "硬光细节",
        "camera": "同上一镜固定机位",
        "focus": "硬光掠过纤维的局部对比",
        "lightContrast": "CR03"
      }
    ],
    "differences": [
      {
        "id": "sharpness",
        "owner": "image_quality",
        "title": "统一锐度",
        "before": "沿用默认",
        "after": "自然光学锐度（SH03）",
        "reason": "同衣装对比应保持画质基准。",
        "effect": "接缝与边缘的清晰度更一致。",
        "condition": "示意采用仅绑定当前镜头。",
        "field": "sharpness",
        "source": "PR #80 · 738c03c · 四例.json · F01-01",
        "status": "ready"
      },
      {
        "id": "light-contrast",
        "owner": "lighting",
        "title": "同机位光比对照",
        "before": "沿用该镜当前光比",
        "after": "按当前镜头选择 CR02 或 CR03",
        "reason": "同一机位的明暗对照分配到独立镜头。",
        "effect": "供比较衣料明暗分布。",
        "condition": "本字段只控制人物光比；光源软硬需在原光影配置器核对。",
        "field": "CR",
        "source": "PR #80 · 738c03c · 四例.json · F01-04 / F01-05",
        "status": "ready"
      },
      {
        "id": "rgb-protected",
        "owner": "lighting",
        "title": "主灯 RGB 实值",
        "before": "RGB #3162C4（已锁）",
        "after": "候选 RGB #F3B36B",
        "reason": "稳定实例已经锁色，待保留原值。",
        "effect": "此行只作差异核对。",
        "condition": "重排后仍用同一灯层实例定位。",
        "field": "rgb",
        "source": "合成值 · #86 M13 稳定灯实例",
        "status": "locked",
        "instance": "synthetic-light-A"
      }
    ]
  },
  {
    "id": "AR04",
    "title": "指定角色正侧背",
    "intent": "给指定真人角色拍正、侧、背三镜。双层袖口及主体左胸徽章来自本例委托；背部缺资料时记为未知。",
    "locks": [
      "当前人物/卡修订",
      "双层袖口",
      "主体左胸一枚徽章及既定道具数量"
    ],
    "shots": [
      {
        "id": "AR04-S01",
        "purpose": "正面",
        "camera": "平视全身正面",
        "focus": "主体左胸徽章与双层袖口"
      },
      {
        "id": "AR04-S02",
        "purpose": "侧面",
        "camera": "同机距主体左侧面",
        "focus": "袖口叠层及徽章侧向遮挡"
      },
      {
        "id": "AR04-S03",
        "purpose": "背面",
        "camera": "同机距背面",
        "focus": "袖口和已确认的背部轮廓"
      }
    ],
    "differences": [
      {
        "id": "full-body",
        "owner": "camera_variation",
        "title": "全身景别",
        "before": "基准景别未指定",
        "after": "标准全身景（S05）",
        "reason": "留出袖口、衣摆与鞋履用于对照。",
        "effect": "正、侧、背分别在同一尺度下核对。",
        "condition": "三镜仍独立，采用仅作用于当前镜头。",
        "field": "shot_size",
        "source": "PR #80 · 738c03c · 四例.json · F07-01",
        "status": "ready"
      },
      {
        "id": "rear-reference",
        "owner": "wardrobe_styling",
        "title": "背部与徽章",
        "before": "未提供已选背部资料",
        "after": "可保留为未知",
        "reason": "当前镜头能区分遮挡与移除。",
        "effect": "背面不会为可见性而移动左胸徽章。",
        "condition": "未选参考不显示、不自动补选。",
        "field": "—",
        "source": "PR #80 · 738c03c · 四例.json",
        "status": "unknown"
      },
      {
        "id": "independent-fact",
        "owner": "unknown",
        "title": "持物意见",
        "before": "无新道具授权",
        "after": "询问动作与时点",
        "reason": "自由文字有歧义，可由用户澄清。",
        "effect": "保留已确认的角色事实。",
        "condition": "此建议不影响原工作台操作。",
        "field": "—",
        "source": "#77 PF10 · #84 V1.1",
        "status": "manual"
      }
    ]
  }
];
