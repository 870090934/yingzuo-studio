# ArtStyle V3 研究与集成交付

产品规范以本目录的 [人像艺术表现专业深化指导 V3.0](https://github.com/870090934/yingzuo-studio/blob/2ad0b45a88b4ca89d92ef2998a69148969aa8d16/collaboration/specifications/s03-art-direction/v3/ArtStyle-人像艺术表现专业深化指导-V3.0.md) 为准。本文件记录首版的专业取舍、运行接口和验证。主路径是工作台的「艺术表现」和作品详情「修改这张 → 选择艺术表现」。浏览、改值、预览属于编辑会话，点击「采用艺术表现」才提交草稿。背景及图面技法适合先用低或中等强度。绑定人物、用户命名的底图区域或全幅方案，生成前会显示实际作用范围并等待该次确认。

## 固定来源

| 用途 | 固定版本 |
| --- | --- |
| 策划与生产指导 | [PR #60 · 2ad0b45a88b4ca89d92ef2998a69148969aa8d16](https://github.com/870090934/yingzuo-studio/pull/60) |
| 现行集成基线 | [v0.1.63 · 77b7426e6e87de874b55924a9fe6a77134c88783](https://github.com/870090934/yingzuo-studio/tree/77b7426e6e87de874b55924a9fe6a77134c88783) |
| S03 旧 AS01–AS48、分面和变量 | [V2 · 647074df7ad59f1e47136a9b0687ad5beed92222](https://github.com/870090934/yingzuo-studio/tree/647074df7ad59f1e47136a9b0687ad5beed92222/collaboration/specifications/s03-art-direction) |
| 八套 D1 专业条目和对照实验 | [D1 r3 · c2b2d5a6208a90cf69677a815eef9eeb4389a8a8](https://github.com/870090934/yingzuo-studio/tree/c2b2d5a6208a90cf69677a815eef9eeb4389a8a8/collaboration/specifications/s03-art-direction/d1-content) |
| D1 属性裁决和 E01 离线工程 | [D1 · ec6053fd46be75c6bec06ba4e148fc126cb7bf32](https://github.com/870090934/yingzuo-studio/tree/ec6053fd46be75c6bec06ba4e148fc126cb7bf32/src/shared/art-style) |

旧 AS 编号和八套 D1 历史原件在固定分支保全。V3.0 指导第 07 节逐条记录 AS01–AS48 的归属。生产预设用独立稳定 ID，其中 AS13 派生出装饰技法，AS25 派生出保留摄影配色的背景刀线。原 AS13、AS37 的版面与文案夹具继续作为历史研究，AS01 的摄影角色继续作为未转译区域基础表现。首版移植 D1 的逐键候选选择函数，保留同值合并、明确赢家、锁定值优先和对象失配失效等设计。D1 实验夹具、模拟授权和离线分派器各自留在原链路。

## 八大家族的摄影应用研究

| 家族 | 可见判据与近邻 | 最小对照 | 人像与区域 |
| --- | --- | --- | --- |
| 西方绘画 | 透明水彩靠薄色层、留纸与颜料边界。厚涂看颜料脊，罩染看底层体积和透底；水粉以平哑覆盖区分透明洗染。 | 同一背景比较湿边和干边；同一具象原图比较厚涂与罩染。 | 背景水彩保护发丝和服装轮廓；油画整图保五官、剪裁和姿态。 |
| 东方绘画 | 工笔分染看墨线转折与结构性色层。白描主要由墨线轻重、转折、疏密组织形体。写意的干湿和用笔可接着研究。 | 同一扇面比较线宽变化、分染；保留色锁时白描叠加保留摄影底色。 | 限已确认扇面、背景或图面独立层；手部接触点沿现有姿态。 |
| 素描与线绘 | 石墨以排线叠密和基底纸齿塑造调子，炭笔块面适合对照擦抹与粉性；钢笔可形成干净深线束。 | 同一表面比较顺形、同向平行、交叉排线，保轮廓和露底。 | 首版可转译非人物区、有效场景对象和明确的人物服装、头发、手部。 |
| 版画与印刷 | 丝印墨层给平整色块，半色调的点径或密度组织明暗。木刻主要用留墨实块与刻去留白组织正负形。 | 去掉网点保留墨面；同样配色切换细刀、宽刀。 | 验证背景清晰与主体连续摄影；保 V3 场景、色彩和画质所定义的事实。 |
| 漫画与插画 | 赛璐璐分色在固有色上使用少量明确阴影块，并以描线组织轮廓。平涂与墨线可作为单独贡献。 | 同一背景比较赛璐璐色阶和水彩湿边；缩略图看形体可辨，全图看层级。 | 保人物轮廓、角色身份和道具，阴影源以当前摄影光线为参考。 |
| 装饰与图案 | 新艺术植物曲线可看连接及回转；几何装饰适合看重复单元和间隔。连续复接纹样与边缘饰线各有用法。 | 比较稀疏卷线和均匀重复；提高线宽后装饰仍停在图面边缘。 | 明确为图面装饰。真实家具、墙饰、衣物纹样仍遵循各专业所有者。 |
| 拼贴与综合媒介 | 纸张裁口、纤维、接缝和叠置形成可辨材料层，摄影蒙太奇进一步改变照片碎片的空间组织。 | 比较剪口、撕口与透明叠接；分别观察材料边界和底层透出。 | 优先图面/背景，保留脸、手、服装与真实空间接触关系。 |
| 实验性艺术表现 | 物影印相外观利用清晰遮光轮廓与半透影像。图底变化需有可辨独立画面机制。 | 同一背景比较窄软边与硬边，主体仍为摄影。 | 外观模拟只在目标表面或独立叠层，空间异常和场内光效沿既有模块。 |

- 透明水彩和油画的材料依据来自 The Met 的保全文献。用于首版的湿／干边和油彩层厚属图面意图。[水彩技法](https://www.metmuseum.org/perspectives/materials-and-techniques-drawing-watercolor) [油画技法](https://www.metmuseum.org/essays/painting-in-oil-in-the-low-countries-and-its-spread-to-southern-europe)
- 工笔分染与白描的交集、石墨排线和纸齿分别参照 VSC 及 The Met 馆藏说明。[VSC 工笔](https://vibeshot.club/lexicon/concept/gongbi) [VSC 白描](https://vibeshot.club/lexicon/concept/baimiao) [The Met 中国绘画](https://www.metmuseum.org/exhibitions/listings/2008/anatomy-of-a-masterpiece/photo-gallery) [The Met 石墨](https://www.metmuseum.org/perspectives/materials-and-techniques-drawing-graphite)
- 丝印、木刻的工艺定义用 The Met，点径与明暗区分用 VSC。[The Met 丝网印刷](https://www.metmuseum.org/perspectives/materials-and-techniques-printmaking-screenprint) [The Met 木刻](https://www.metmuseum.org/perspectives/materials-and-techniques-printmaking-woodcut) [VSC 半色调网点](https://vibeshot.club/lexicon/concept/halftone)
- 漫画的线稿与覆层研究参考馆藏，赛璐璐视觉语法用 VSC。[美国国会图书馆漫画原稿](https://www.loc.gov/exhibitions/comic-art/exhibition-items/) [VSC 赛璐璐上色](https://vibeshot.club/lexicon/concept/cel-shading)
- 图面装饰以曲线、单元和循环节奏组织。拼贴及印相追踪到馆藏工艺名和 VSC 概念。[VSC 新艺术插画](https://vibeshot.club/lexicon/concept/art-nouveau-illustration) [V&A 纹样重复](https://www.vam.ac.uk/articles/william-morris-and-wallpaper-design) [VSC 纸张拼贴](https://vibeshot.club/lexicon/concept/paper-collage) [MoMA 材料词汇](https://www.moma.org/interactives/objectphoto/materials/glossary.html) [VSC 物影摄影](https://vibeshot.club/lexicon/concept/photogram)

上述参考保留出处和自主归纳。馆藏版权元数据、VSC 展示权与分发权适用各自记录。产品方案和测试不使用馆藏或 VSC 媒体作附件。

## 首批正式配置

| ID | 名称、来源 | 重点控制 |
| --- | --- | --- |
| screenprint | 写实人物与背景丝印 · AS07 | 平整墨层、细/粗/按明暗变化的网点；网点可独立移除 |
| watercolor | 局部透明水彩 · AS19 | 薄色层、载体、湿/干边、露纸亮部 |
| woodcut | 背景木刻刀线 · AS25 派生 | 留墨与负形、细刀/宽刀、强度 |
| impasto | 油画厚涂转译 · AS21 | 画布、原结构、沿形笔脊／短促刮刀 |
| glazing | 薄层罩染转译 · AS22 | 底层仍透出、具象体积、强度 |
| gongbi | 东方工笔分染 | 细绢外观、精细墨线、逐层分染；线宽可独立编辑 |
| baimiao | 白描线性叠加 | 墨线、转折轻重、连续或断续、不另加底色 |
| graphite | 石墨局部转译 · AS31 | 顺形、平行、交叉排线和纸齿 |
| collage | 摄影剪纸拼贴 · AS43 | 纸层、几何、遮挡或半透、裁口或撕边 |
| nouveau | 新艺术装饰线 · AS13 派生 | 母题、线宽和节奏、图面边缘 |
| cel | 赛璐璐局部平涂 · AS35 | 色面归并、清晰线、原光方向下的少量硬边阴影 |
| photogram | 背景物影印相外观 · AS05 | 正负形、边缘软硬、平面层次 |

## 数据与行为

- 基础坐标保留 V01–V34。V01–V02 作为研究索引，V03 通过应用模式说明转译方式，V10 是保护控制，V30–V33 为主辅、融合和对象结构，V34 为可选强度。其余已有输出键从预设按需显示。V09 局部变形、V27 图文关系、V28 文案许可保留历史编号；首版只编译无新增文案约束和形体保留。
- 主项可启用零至两个辅项。按区分配在各区域独立落键。工艺叠加保留现有底层，辅项贡献适用叠层工艺。属性借用的辅项默认空贡献，由用户点选。相同目标的异值键需要选择一个来源；锁定值缺失或已选赢家消失时，保留可见冲突，等待用户调整。完整与精简使用同一有效键集。
- 背景、图面装饰和全幅具有稳定语义。对象采用当前 Scene 确认对象和选择修订，人物采用已选身份版本、图像选择和具体叶区。已存在于样片或作品的非人物自定义区域可以按本次底图绑定。全幅和人物授权在真实提交入口核验选定计划和当前上下文；采用记录、导入和阅读归档不能提供本次授权。任务排队后使用冻结快照及原队列取消机制。
- 新生成使用已有参数块、工作台并发保存和任务队列。现有工作的修改使用当前作品为唯一底图，附本次明确选择的修改图。艺术研究资料和示例图保持在库外。任务和作品详情显示冻结的范围、技法与实际正文。备份保留结构和已冻结文本，来自备份的敏感转译旧任务只能核对历史请求。
- 生图、反推、一键生成沿原通道。ArtStyle 不签发颜色、妆服、姿态、灯光或拍摄限制，也不写 PortraitLook owner。跨模块冲突在作用范围及实际正文中处理。既有分镜可冻结工作台已采用的背景/图面技法，尚无逐镜 ArtStyle 编辑和继承开关；需要专门范围确认的方案走单图入口。
- 首版作用区通过用户确认、稳定引用及提示词表达。模型没有返回可验证蒙版时，无法承诺区外像素严格一致。E11 成片需后续使用有权素材按同题对照评审。

## 开发入口与验证

- `src/shared/art-style/` 保存行业变量、12 套方案、D1 候选裁决和双正文编译。
- `src/shared/parameter-blocks.ts` 和 `src/shared/domain.ts` 提供结构验证、目标核验、新生成与编辑任务快照。
- `src/ui/ArtStyleEditor.tsx`、`src/ui/App.tsx` 与 `src/ui/Continue.tsx` 提供 UI、普通草稿采用和作品局部修改。
- `tests/art-style-v3.test.ts` 检查预设目录、保留摄影、冲突、锁定、授权失配、双正文和附件边界。
- `scripts/verify-art-style.cjs` 从隔离 Chromium 通过已打包扩展捕获最终 Native Messaging 请求。测试对端生成合成回执并模拟保存阶段，截图及请求证据不含个人数据。运行方式与其他隔离 Chromium 验证一致，需指定已安装的 `PLAYWRIGHT_CORE` 和 `CHROMIUM_PATH`。

## 总控交接格式

- 项目交付：ArtStyle V3 首版，12 套，4 模式，8 家族。
- PR：`[ArtStyle V3] 人像艺术表现配置器、技法研究与工作台接入`
- 固定交付：`仓库/PR + 完整 40 位 head SHA + 固定文档路径 + 工程基线 SHA + 验证证据 + 已知限制`。
- 集成：目标 `codex/portrait-look-installable`。主开发可独立回退本功能提交。保持现有扩展 ID、Native Messaging 和用户资料。首次联合验收核对功能入口、两种生成路径、实装版本并反馈图像质量。
