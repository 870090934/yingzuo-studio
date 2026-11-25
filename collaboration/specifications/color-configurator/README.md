# ColorConfigurator · S01 工程勘察与接入设计

[Issue #3](https://github.com/870090934/yingzuo-studio/issues/3) · [勘察基线 dev@00e0693](https://github.com/870090934/yingzuo-studio/commit/00e0693a92cf5d80bb85cbe62ac6d7d3536c346e) · 产品版本 0.1.57 / R03 · 状态：待独立审查。实施顺序、测试和确认项见[交付计划](./实施与验收.md)。

**建议将专业摄影色彩作为第六套参数库。** 用户在构思照片时可以指定「蓝灰背景占主导、服装以少量暖橙作点缀，让人物从背景中分离」。这组要求即使没有样片也能生成可审阅的文字。具体蓝色取哪一个色值，由色彩工作室选取；若要改变实体灯、白平衡或阴影分级，则转到对应参数的所有者，预览并确认写回。调色预览与模型出图是不同的验收对象。

## 1. 已核实的接入点

| 用户动作 | 已有实现 | 接入决定 |
| --- | --- | --- |
| 在主面板打开参数库、选预设、锁定变量、查看结果 | [App.tsx](../../../src/ui/App.tsx) 目前有五个显式入口；[VerticalConfigurator.tsx](../../../src/ui/VerticalConfigurator.tsx) 管理当前库、预设、逐项锁定、收藏、导入导出和应用；[vertical-configurator.css](../../../src/ui/vertical-configurator.css) 宽屏列宽为 20/51/29，窄屏单列 | 从同一处传新库 ID。左栏预设，中栏依库顺序展开控件，右栏预览；沿用顶部讲解开关和现有操作。无需为色彩另起窗口。 |
| 配置、解释、参考示意、文本预览 | [parameter-catalog.ts](../../../src/shared/parameter-catalog.ts) 注册五库；[configurator.ts](../../../src/shared/configurator.ts) 提供 readLibrary、Choice、fromPreset、preview、validateChoice；[ParameterHelp](../../../src/ui/ParameterHelp.tsx)、[ParameterReference](../../../src/ui/ParameterReference.tsx)、[ParameterDataEditor](../../../src/ui/ParameterDataEditor.tsx) 用于说明、示意图与数据编辑 | 正式选项来自经确认的 JSON。完整取 prompt，精简优先取 short_prompt；未选跳过，自定义文字保留。库说明、方案说明与示意图 metadata 只供界面使用。preset 是参数组合，palette 是颜色资产，两种收藏继续各自管理。 |
| 选色、从样片提取或载入已有色板 | [StudioDialog / Studio](../../../src/ui/color-studio/Studio.tsx)、[ParameterColor](../../../src/ui/color-studio/ParameterColor.tsx)、[SourcePicker](../../../src/ui/color-studio/SourcePicker.tsx) 和 [Assets](../../../src/ui/Assets.tsx)；[color.ts](../../../src/shared/color/color.ts)、[perceptual.ts](../../../src/shared/color/perceptual.ts)、[grading.ts](../../../src/shared/color/grading.ts) 分别处理色值、感知色与摄影调色 | 单色调用已有目标选色，完整配色调用工作室并显式采用。共用原设计色板、转换、配色预设、取色、像素分析、LUT 和资产库。图片分析的 sourcePercent 是观测量；weight 是设计主次，EV 是光量，分级强度是处理量，四者分别保存。 |
| 单模块保存或跨模块套用 | [parameter-upgrade.ts](../../../src/background/parameter-upgrade.ts) 在 meta 中读取或初始化 parameter-library 记录；[后台 RPC](../../../src/background/index.ts) 的 parameters.save 检查记录版本，parameters.applyChoices 在事务内按版本及锁定写回；[parameter-locks.ts](../../../src/shared/parameter-locks.ts) 提供 retainLockedFields | 用既有保存、收藏和冲突反馈。跨模块方案走 [LinkPanel](../../../src/ui/color-studio/LinkPanel.tsx) 的 photography.modules 和 template.save；新库要同时通过方案与批量写回校验，详见实施计划。 |
| 本次生图或追加文字 | [CreationBar](../../../src/ui/color-studio/CreationBar.tsx) 发起预览与确认；[creation.ts](../../../src/shared/color/creation.ts) 的 applyCreativeColor 分结构化替换与追加两路；App.commitColor 检查上下文并通过 draft.save 比较 expectedDraft | 普通 VerticalConfigurator.onApply 当前另有自己的追加与应用分支。建议色彩配置器复用受上下文保护的写回路径，再复用通用参数块进入生成；不能假设所有配置器今天都走 commitColor。 |

产品规则依据 [PRODUCT_SPEC](../../PRODUCT_SPEC.md)、[V2 架构](../Yingzuo_ColorStudio_v2/architecture.md)、[V2 提示词规范](../Yingzuo_ColorStudio_v2/prompt_generation_spec.md)、[R02 创作联动](../ColorStudio_R02/workflow.md)及[R02 验收](../ColorStudio_R02/acceptance.md)。V2 建议的目录与接口以当前提交实际实现为准。

## 2. 参数所有权及冲突处理

下表中的现有 ID 来自实际参数库及 [mapping.ts](../../../src/shared/color/mapping.ts)。色彩配置器拥有跨画面的设计意图。技术参数继续由原模块拥有。

| 属性或冲突示例 | 权威来源 | 应用规则 |
| --- | --- | --- |
| 主辅色关系、设计比例、冷暖叙事、主体与背景色彩分离 | ColorConfigurator 负责关系与空间用途；Color Studio 的 design_palette 持有用户采用的具体色块、用途和权重 | 已有色板负责描述颜色和比例，新模块只补「在何处、形成什么关系」。同一比例不同值列出冲突，用户选一个来源；像素占比不自动覆盖设计比例。 |
| 「背景偏蓝」和「背景灯发蓝」 | 前者属于背景对象或构图意图；后者属于 lighting 独立光源的 LC、rgb、LK 等 | 没有指定灯时，只描述背景色。显式写灯时用 colorTargets/applyColors，按灯实例定位并校验模式、启用状态和锁定；RGB、色温切换沿用已有规则，不从 HEX 推灯强度。 |
| 服装固有色、材质覆盖色、人物基础肤色 | 指名服装或道具可由新模块描述；skin_surface.material_color 属于有效材质层，color、undertone 为肤质参数；人物身份来自冻结的人物卡 | 「暖橙点缀」不改皮肤或面部身份；材质写回须明确对象、材质层和权限。无可写目标、禁用或锁定时只提示；不得退化为全身染色。 |
| 全局画面偏暖、明度／彩度关系与白平衡、曝光、对比 | 新模块描述相对观感。image_quality 下 white_balance、white_balance_kelvin、white_balance_tint、color_science、exposure、saturation、contrast 为技术所有者 | 例如「暖主体与冷背景」可以与中性白平衡共存；「全局提高饱和度」与已选低饱和成像设定需要用户抉择。无代换依据时保留原设置，不换算为 K 值、曝光量或曲线。 |
| 分区染色、分离色调、LUT 或完整调色配方 | 工作室负责像素处理，image_quality.grading 及 grading_{shadow,midtone,highlight}_hue 等负责参数，独立应用还可有 color_grading 块 | 只按用户所选目标和映射模式写回；仅色相时保留亮度与强度。完整配方与单区设置沿用 LinkPanel 的互斥与锁定判断。同一调色含义只能有一个输出者。 |
| 色彩风格、明确保留与修改 | 新模块仅管色彩观感；人物卡、保留标签、主配方及明确修改仍适用各自规则 | 保留发色时，风格词不能更换发色；局部改服装须指向服装。ArtStyle / ArtDirection 的画法、题材和整体美术指导另行立项。 |

**去重应在应用前完成。** 当前 preview 的文本去重局限于单库；generationPrompt 会逐个输出已选参数块。applyCreativeColor 能按块 ID 替换并检查部分完全相同的文本，无法判断跨库同义描述。建议按「语义属性＋作用对象／实例＋层级」比较候选与本次已选设置。同键同值留一份，同键异值显示来源与差异。锁定禁止写回；用户决定保留原值或明确解除锁定。对于没有字段来源的旧文本，只能展示原文供取舍。S02 先使用没有技术字段重叠的意图；遇冲突允许返回编辑或取消相应整块，避免静默删句、改写手写词。摄影方案可同时携带 instruction 和 modules；套用时同一方案文本与其结构化展开也须择一路输出。

## 3. 拟议参数分类与编号

以下为待确认的数据契约，仓库尚无专业色彩参数库。建议库 ID 为 `photographic_color`。变量用稳定英文键，选项预留 `PC_<组>_<序号>`，预设预留 `PC_PRE_<序号>`；编号不随标签翻译、排序或删除重用。导入时按 readLibrary 校验库内唯一性，跨库引用带库 ID。本轮未分配正式选项或预设。

| 层级 | 拟议变量 | 描述和边界 |
| --- | --- | --- |
| 画面设计 direction | palette_relation、visual_share、spatial_distribution | 配色关系、主辅点缀、色彩出现的区域。已采用色板则复用其具体色值和权重。 |
| 画面设计 direction | warm_cool_relation、value_chroma、contrast_relation、subject_separation、color_mood | 主体与环境的冷暖、明度和彩度差、相邻区域或全局的对比、轮廓分离及色彩风格。区别有彩度差的分离和实际双色布光。 |
| 固有色 object | object_role | 用户点名的对象与设计角色；具体材质覆盖对接已有肤质目标。 |
| 光源色 light | light_relation | 描述希望看到的光色关系，精确颜色、灯位与 EV 委托独立灯实例。 |
| 成像色 camera | capture_intent | 描述摄影成像意图；需具体白平衡或色彩科学时选用画质配置器。 |
| 后期 grading | grade_intent | 描述分级目标，用户可另选现有分级或 Recipe；无 LUT 描述时不虚构其可生成效果。 |

## 4. 从选择到生图的两条路径

1. **配置与预览。** 读取库和 ConfigState，以 Choice 保存选择、手动值和锁定。用 preview 产生完整或精简文字。预设调用只改变允许修改的字段。采用色板时保存显式选择的快照或已有块；预览图、取色样片与生图附件分开。
2. **应用到本次草稿。** 新库输出普通 ParameterBlock，其 id 为新库 ID，name/text 来自库和本次预览。取消不写。确认时重读草稿和人物、校验版本、只替换同 ID 块。若改选「追加主提示词」，移除同源结构块并保留已有手写内容，同一内容只追加一次。当前 [parameter-blocks.ts](../../../src/shared/parameter-blocks.ts) 仅允许 design_palette 带 designPalette，只有 image_quality / color_grading 能带 gradingRecipe；S02 不把这些对象塞进新块。
3. **保存和套用方案。** 保存当前参数组合走模块自定义预设；跨模块走现有生图配方中的 photography 快照。载入先选模块、比较库版本、显示差异并保留锁定项。保存到方案库、配置器状态回写以及写入当前生图草稿是三次独立意图。
4. **实际提交。** [preparation.ts](../../../src/shared/preparation.ts) 校验显式输入，[domain.ts](../../../src/shared/domain.ts) 的 makeSnapshot 冻结本次参数，snapshotReferences 只枚举本次授权的视觉输入，generationPrompt 渲染快照中的色彩文字。[jobs.ts](../../../src/background/jobs.ts) 由同一成片提示词进入 Codex、ChatGPT 网页或 EvoLink 封装。任务创建后更改配色、人物卡或方案不能改变原任务与重试内容。

| 创作入口 | S02 应可检验的行为 |
| --- | --- |
| 文生图 | 手写「雨后的街道」并加冷暖关系，最终请求含主题与一次关系描述，附件数为零。仅有色彩没有主题时提示补充主体，见实施计划。 |
| 图生图、反推＋人物卡 | 参考图和人物卡编号及顺序按显式输入；即使色板源自另一张图，也不会添加该图。单独反推不带生成参数；一键流程仅最终成片阶段使用色彩。开／关人物卡分别验证，双色关系不改人物身份。 |
| 继续创作、拍一套、指定修改 | [inheritance.ts](../../../src/shared/color/inheritance.ts) 目前只识别已有配色、配方或显式映射片段，[Continue.tsx](../../../src/ui/Continue.tsx) 按勾选组传入。新块不能指望自动分层继承。S02 的系列任务验证同一已选意图配不同镜头；局部修改沿用编辑专用提示词，只改点名对象。新增「按层继承新模块」留待结构化数据可追溯后实施。 |
