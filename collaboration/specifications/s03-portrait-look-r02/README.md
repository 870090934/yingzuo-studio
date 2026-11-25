# PortraitLook · 跨模块实施契约与重放入口

最新两条同源行评见[相机保留与授权同步](R03-相机保留与授权同步.md)。上轮复审请从[最终两项 P1 的整改矩阵、反例及确定性重放](R03-最终两项复审.md)开始。上轮记录见[五项 P1 增量整改与重放](R03-增量复审.md)。旧审查矩阵和既有证据按原提交保留。

**当前审核版本为 R03。** [六项 P1、两项 P2 的整改矩阵及复现命令](R03-整改矩阵.md) · [旧版反例实测](audit/red.json) · [新版逐镜冻结、最终正文与附件](audit/green.json)。下文保留 R02 的设计背景与当时的证据范围；当前可执行协议及差异以 R03 为准。

**审查对象**是“同一张人像卡如何提出、裁决和冻结一组修改”。产品卡、模块编译器、用户确认和发送许可有四个独立的版本边界。一张纯摄影卡可以没有 ArtStyle，一条局部画法也不能代表整人换装。此目录是独立的设计与可执行参照，入口为 [离线重放](#复现)。当前工作台没有注册这个入口。

## 审核输入与结论追踪

| 输入与冻结点 | R02 裁决 | 复查入口 |
|---|---|---|
| [#21 独审三项 P1 · c2561ac](https://github.com/870090934/yingzuo-studio/pull/21#pullrequestreview-6060141728) | Look 有独立读模型、逐项建议、确认消息和回执。所有者提供实际语义和正文。人物／镜头／通道许可只由宿主签发。 | 下文的事务、逐键矩阵和保护表 |
| [#22 P0 · ce29a0a](../s03-portrait-look-p0/README.md) | 沿用 parameter-catalog、各库 preview、makeSnapshot、generationPrompt、snapshotReferences。在不可分的旧块上禁止伪造局部编辑。现有 expectedDraft 和 S02 colorRevision 只覆盖部分写入。 | [P0 源码探针](../s03-portrait-look-p0/baseline.test.ts)，[R02 重放](replay.test.mjs) |
| [#24 首轮独审 · 055a150](https://github.com/870090934/yingzuo-studio/pull/24#pullrequestreview-6060588258) 和 [内容增补 · 65ac97d](https://github.com/870090934/yingzuo-studio/tree/65ac97dc34253ac4dbd0bff80491c41d7854b12a/collaboration/specifications/s03-art-direction/portrait-first/research-first8/r02) | 原件、增补和独审分别标记。PS13 是相册输出，PS31 是局部技法，PS18 是拍摄。PS25／37／43 的未确认造型、全身衣物和新画法留在建议栏；图例计划及待批复用图无模型发送权。 | 目标映射、首批场景表；重放只使用固定库选项和合成身份 |
| [S02 · 7e9314b](https://github.com/870090934/yingzuo-studio/tree/7e9314bf03709e67e10840bdcd463c700659fbdc/src/shared)；[D1 · ec6053f](https://github.com/870090934/yingzuo-studio/blob/ec6053fd46be75c6bec06ba4e148fc126cb7bf32/scripts/art-style-e01/preview.mjs) | S02 的库和最终正文构造器从固定 Git 对象直接执行；D1 读取经过审核的 r3 选项与目标类型，本轮没有给 D1 新增选项。 | [运行器](replay.py)、[最终正文与附件证据](replay-evidence.json) |

R03 另核对了 [#24 增量独审 6060866297](https://github.com/870090934/yingzuo-studio/pull/24#pullrequestreview-6060866297) 及 [09076ee 内容勘误](https://github.com/870090934/yingzuo-studio/tree/09076ee39e859c7b19020ca947a12bb837d90efc/collaboration/specifications/s03-art-direction/portrait-first/research-first8/r02/delta-01)。最终研究输入固定为 `3f8535401c8d29a5f4bc64cc6a45514f9aae8c30`。从该提交读取 delta-01 衣装事实和 delta-02 独立批准账本。四阶段逐请求及逐坐标负例见 [重放证据](audit/research-check.json)，审核范围见[PR #24 最终独立复审](https://github.com/870090934/yingzuo-studio/pull/24#pullrequestreview-6061445842)。工程采用与冻结只解析已登记的 D1 技法，研究选项仅用于隔离谓词对照。

## 权威数据及所有者

| owner / libraryId | libraryVersion | 可建议的键及边界 |
|---|---|---|
| Camera / camera_variation | 1.0.0（规范化自 schema_version） | 机位、视点、景别、画幅；画幅会影响任务 ratio，要单列派生行。姿势仍归当前拍摄上下文。 |
| Body / female_body | 1.0.0 | 每位人物独立的已指定体态和比例。未知适用对象不提议；动到已选体型模板或衍生默认值需重审。 |
| Lighting / lighting | 1.0 | 实例化灯的方向、光质、发光色和强度；定位用稳定 lightId，序号只用于显示。 |
| ImageQuality / image_quality | 2.0 | 成像、白平衡、高光响应、镜头扩散和后期。后期里的色彩与表面修饰可能与其他所有者相交。 |
| Skin / skin_surface | 2.0 | 指定人物或特定材料层的反射、纹理和覆盖物。底妆单列；物体固有色与被灯照亮的颜色分开。 |
| S02 Color / photographic_color | 1.0.0-s02 | 对象间配色与色调。候选色板仍需人工采用，冻结 assetId、revision、角色和权重；灯光色温、相机白平衡均有自己的来源。没有 S02 能力时此项显示不可采用。 |
| ArtStyle / yingzuo-art-style | d1-647074d-r3 | 局部媒介、笔触、网点、层次等；遵守来源预设、属性、组合顺序与目标白名单，一主最多两辅。 |
| CreationContext / CharacterContext | 当前宿主对象与权限账本的修订 | 身份、服装、场景、姿态、参考图、逐镜目的和画法批准。Look 只保存引用；缺写适配器时展示原编辑器入口。 |

sourceCommit 标识代码及随附原始数据；libraryVersion 标识库发布版；userRevision 或内容哈希标识用户对同版库、词句或预设的覆盖；adapterVersion 标识模板及语义编译行为。四者分别比较。当前 dev 能力不足时，仅展示研究定义。正式运行仅接受宿主审核登记的定义及其冻结摘要，导入文件中的 approved 字样没有授权效力。

## 独立协议与数据流

下表是后续实现必须持久化或可验证重建的字段。数组成员有稳定 ID，引用均包含修订，散列采用固定规范化编码并区分缺省、空值和显式取消。

| 实体 | 字段与不变量 |
|---|---|
| LookDefinition | schemaVersion、lookId@revision、内容摘要、承诺层级（完整拍摄／局部效果／交付版式）、意图、必需／可选 owner、建议模板、来源及图例权利。无人物授权、无默认附件。 |
| OwnerSuggestion | rowId、owner、libraryId@version、sourceCommit、userRevision、adapterVersion、presetRef?、variableId／optionId 或原编辑器结构化值、targetRef、semanticProperty、phase、覆盖叶集合、dependencies、cause、原值和建议值。场景、服装、姿态和道具无可信写接口时为 manual-only；手写原文留在原编辑器。 |
| EffectiveKey | project/draft + stableShotId + targetInstanceId@rev + leafId@rev + layerId + semanticProperty。进入统一裁决时另算作用阶段及**实际影响对象集合**，避免两个 owner 用不同名字写同一个效果。光源的地址是灯，但作用包括被照亮的人。 |
| Baseline / Preview | 草稿序号、上下文代次、镜头修订、逐 owner 四种版本、人物实例／卡／服装版本、有序参考及权利修订、锁树、授权账本代次、通道。后台持有 previewId 与基线摘要，返回逐键 before、after、状态、理由、可替代项、长短预览、附件增减与编号。浏览或切换预设零写入。 |
| Confirmation | previewId、selectedRowIds、逐冲突选择的赢家／显式移除行、requestId。客户端不能提交自造许可、最终文案或补充附件。确认依赖闭包与派生行必须可见；新增影响回到预览。 |
| ApplyReceipt / UndoReceipt | 请求及其摘要、事务号、lookRef、草稿前后修订、contextEpoch、每个实际写入键的 before、after、新代次和最终所有者、冻结的模块及资产修订。撤销回执另含原回执 ID、只含目标键的反向补丁及新代次。 |
| TaskEnvelope | schemaVersion、requiredCapabilities、父档引用、lookRef、所采用键及来源、已有且保持有效的配置、选定模式、长短正文与各自有效键、人物／服装修订、有序附件用途与内容修订、通道、编译器修订、原文和最终发送正文摘要。旧 ParameterBlock 的 id/name/text 为投影；单独保存的 text 不足以重建逐键授权。 |

### 确认、并发、撤销及恢复

1. 读取所有者当前值、隐含默认、锁、图层及对象树，展开固定预设。逐项输出 eligible、unchanged、locked、conflict、needs-binding、needs-grant、manual-only 或 unsupported，注明目标与受影响键。缺少真实场景绑定时不得退化为全图。完整与精简模式共享已确认键集合，分别走所有者编译器。
2. 采用以**用户勾选的一组**为原子单位。先在副本应用、校验依赖／衍生键、被替换的既有键、词句覆盖范围、字符上限及两种编译结果。需移除已有不同所有者的键时，单列移除差异并显式确认；不能仅因新建议优先级较高而暗删。不可拆旧块阻断局部写，退回原模块重建后重新预览。只想采用一部分时，用户重选再确认。
3. 线性化点是后台单个权威事务内的“复核基线＋写全部键＋增加单调代次＋持久回执”。草稿、模块块与回执必须同属一个事务域；旧编辑器单库保存要先参与此域或发可校验的版本失效事件。跨存储拼串行 Promise 不具备该保证。若锁、同值资产版本、通道或草稿修订改变，则整组零写，返回 stale 和差异；不静默重试覆盖。相同请求及摘要重放原回执，复用键而载荷不同则拒绝。回执未知只按 requestId 查询。
4. 撤销比较上下文和每个受影响键的后继代次。删除再采用同值、换人换镜再切回均产生新代次；与该操作无关的键可以继续编辑。后台失败整组保留。前端对同一操作持一个 pending token，再比较本地编辑代次，成功只合并目标键补丁，保护等待期间手写原文。广播携带修订，迟到事件不能覆盖新修订。崩溃重启在权威日志中查已提交回执或确认无写入，禁止补发猜测的第二次写入。

## 成片语义裁决

先进行身份、授权、硬锁及对象解析，再比较不同模块在最终图像上的效果。全幅操作与任一受影响子区锁相交；旧编译器若不能准确表达排除区域则整项阻断。未审核词条、自由编辑过的模板和未覆盖的复合语义一律退回所有者复核。手写条件与生成块矛盾时显示原句并请用户处理，不改写原文。每个被采用的键都要追到最终词句。预设描述、配色名、图例标题和被排除的建议不能成为回填正文的来源。

| 实例 | 采用／阻断及长短模式检查 |
|---|---|
| 夜间 CCD ＋锁定背景青灰 | PC_PRE_PHOTO_019 的 PC_F02_TONAL_BLUE_VIOLET_PINK 改暗部、中间调和高光；IQ07 / IQ11 的 CS11 也改变全幅色相，均可能越过背景锁。选择 LIGHT18 的 LS04 和 IQ 的 SE03。HI06 含“直闪局部过曝”，与物理闪光重复；用户可改勾只描述数码高光截断的 HI05。两种最终正文均经 generationPrompt 核实。 |
| 已指定妆造 ＋ 美妆精修 | SKIN07 拆出 TX02 肤理与 MK05 缎面底妆。后者和 IQ 的 PP07 美妆精修在当前无法隔离原妆影响的情况下均阻断。TX02 和摄影色彩的 PC_H01_SKIN_POLICY_BASE 可同时采用。 |
| IQ 分级与摄影色彩 | CG02 冷青阴影与蓝灰／紫粉整体配色都改变同一镜头的暗部。两项同时确认失败，分别确认则只有对应所有者的词和回执。自定义 grading_shadow_hue 还须按影调区、色相和强度拆出依赖；无法核验的自定义调色曲线只允许原模块处理。 |
| 灯色、白平衡、成像曲线与空间气氛 | 发光色归 Lighting，捕获白平衡归 IQ，固有肤色归人物，后期色相归 S02／经确认的 IQ 分级。画面综合色差与像素对比曲线独立；若候选本身含同一种影调改变则需选择赢家。场景空气雾须明确物件／深度，IQ 扩散只作用于光学成像，不能自动补造雾。未实现可分语义的适配器只读。 |
| Sugar Rot 与饰件工艺 | PC_PRE_ART_002 只采用玫瑰灰粉时，最终两个模式均有对应色彩，均无糖霜裂纹、换妆或添道具指令。饰件薄釉是另一目标的独立技法，未绑定现有物件时不能执行。 |

## 人像、参考与新技法准入

人物、服装、道具、场景、姿态、镜头、技法的参考用途分别绑定。身份图固定到人物实例和当前卡版本；多人各自编号。Cosplay 原衣的廓形、纹章、领口及已选妆容默认受保护。另一套衣服即使出现在姿态参考里也不能成为服装来源；现行白模等聚合提示若无法只表达约定用途，需要有审核过的窄用途适配器才可发送。真实改衣另走原工作台“修改这张”，艺术表现不得替代该操作。

- 新选区先从**该镜头宿主对象树**解析 parent@rev/leaf@rev，并核对区域确属该实例。D1 的人物具体叶有效类型是 personRegion；物件具体叶保留 object 和 region 地址，类型仍为 object。objectRegion 不能笼统转成版面 region。禁止只按 V04/V05 变量级别放行或提升到整个人物／整个物件。
- 第二步核对固定 AS 来源能否贡献该选项，固定库内的 variableId、typedMeaning.property、targetTypes、约束和组合方式是否适配，再检查锁与当前授权。V04.photography 支持 person 不表示可以写任意 personRegion。当前 D1 V05.graphite 支持 personRegion；V05.screen-ink 可以在指定物件叶表达。新增 PS 候选需要独立审核的变量／选项／叶类型／语义值与换人、换镜负例。PS37 衣身和 PS25 饰面研究字段本身没有登记权。
- 可信 CharacterContext 签发的授权绑定 draft／epoch、shot@rev、逐人实例及卡和衣装修订、具体叶修订、操作／属性／选项、通道；授权应可撤销，缺字段拒绝。甲的外颊不能批准乙、另一镜头或另一个局部属性。独立的身份、服装、脸形或姿态改变始终不由画法授权批准。PS21 仅影响场景物的尺度；PS38 的色块转译也不得改变指定面部特征。
- 引用选中状态、用途、顺序、资产版本和当前通道授权逐项校验，并与 snapshotReferences 实际列表对账。仅有展示权的图例不能成为附件。冻结后由 V2 §7.2 裁决每次领取、附件上传及模型提交的交接；撤权若先完成则禁止交接，已经外发的动作记事实与幂等键，阻断尚未开始的动作。结果未知只查询原操作。

## 任务、历史和继续创作

后台排队时用同一有效键计划生成两个模式，冻结实际选择的模式、正文、人物、衣装、素材和编译器版本。派发读冻结正文而非最新全局模板，同时重验现时发送许可。改动正文、身份、目标或附件需要新的用户确认与任务；按旧 taskId 查询结果应与重发分开。纯反推、拆解和单图修改保留各自独立用途。

无 Look 字段的旧记录沿用原加载器。含未知 schema 或 requiredCapabilities 的档只读展示封存正文、媒体和回执，禁编辑重发；老版本若不能识别封套，导入前拦截，避免先经过字段过滤后伪装成可执行旧文件。有效旧拍摄快照也只读。继续创作在新草稿复制父作品绑定和已采用值作为可检视基线；不复制授权账本、撤销令牌、跨镜确认或图例发送权。库／资产找不到时提示具体引用，只有显式重绑才生成新版本。备份导入 keep/copy 时映射新副本 ID 并重校来源，不重写父任务。数据库迁移、旧客户端导入前拦截与回执持久恢复仍需工程验收。

## 产品复审的八类任务

| 场景 | 权限和可见验收 |
|---|---|
| 自然窗光日常 | 无 AS 也能成卡；窗方向与环境线索清楚，原人物肤色保留。 |
| 指定妆服 Cosplay | 姿态参考即使穿另一套衣服也只能贡献姿态；原纹章、领型、道具可辨。 |
| 夜间直闪 CCD | 物理直闪与成像截断各一条，暗背景与近主体分离。PS13 相册贴纸须单独明确选用。 |
| 双人角色关系 | 不同卡、不同服装及身份参考编号能一一对应，视线关系可验证。 |
| 真多镜系列 | 两镜分别确认；重排仅改变顺序，角色、作用区、拍摄尺度与视点各随稳定 shotId。用真实独立镜头验图。 |
| 人像与局部丝网印刷 | PS31 背景墨层与网点同时可辨，人物脸缘保留摄影。D1 提供技法先例。 |
| 瓷糖局部与整套造型 | 单选配色、选饰面、确认全幅拍摄分别标注交付范围；独立全身和近景核对。 |
| 受授权的人物转译 | PS37／43 按叶区验收，只有头发／外颊／衣领等各自获得批准后才表达对应画法。相同许可范围内作近邻比较。 |

### R02 历史测试及兼容重放

完整 Git 克隆需包含固定 S02 和 D1 对象，若为浅克隆，先获取相应 PR 的历史。Node 24、Python 3.12+，在本分支根目录安装锁文件依赖后运行：

```powershell
npm ci
node --import tsx --test collaboration/specifications/s03-portrait-look-p0/baseline.test.ts
python collaboration/specifications/s03-portrait-look-r02/replay.py
git diff --exit-code -- collaboration/specifications/s03-portrait-look-r02/replay-evidence.json
```

运行器从 Git 对象提取固定 src/shared 到临时目录并在退出时清理。证据包含实际 generationPrompt 正文、模块块、附件编号和角色映射；人物、参考 ID 和宿主权限均为合成数据。测试从原库遍历并核验真实预设成员，再分别调用所属库 preview 和快照函数。没有创建后台作业。

**本轮证据边界。** [8 组可执行回归](replay.test.mjs)覆盖上述两个主冲突、四库联编、同键选择、CAS、幂等与撤销、历史读取分类、多人／逐镜批准、附件名册与目标类型。事务为同步内存参照；未验证真实跨窗口持久事务、重启、远端派发、模型效果或 E11 盲审。模型保住哪一件戏服仍需真实成片确认。两镜记录是授权与正文重放，不能作为系列成片。首批白名单仅支持经过验证的选项；研究目录未接入运行。

**下一道准入门槛。** 原独立审核先分别复核 R02 运行语义和 #24 研究内容。随后才扩充适配器覆盖，接权威事务、导入能力门禁、分通道的取消／发送交接和真实多窗口回归。产品负责人另行确定八类任务的正式卡号，以及哪些只提供手动跳转。当前阶段没有最终 UI、目录注册或发布变更。
