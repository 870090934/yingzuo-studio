# 功能迁移全量映射

旧为 `82ec1f7`，A 为 #115 联合候选，B 为 #116 规格。每行的「新版」是建议位置。「原有」表示在现装源码中有可定位入口，「候选」表示另一个固定工程有证据，「规格」表示产品行为仍待实现或联验。所有验收条目均待迁移实现后运行，历史验证见[来源索引](sources.md)。决策栏适用于同一对象、用途、权限和版本。

| ID | 现有功能／隐藏入口 | 真实数据或执行链与证据 | 新版位置及处置 | 缺口／至少复验 |
| --- | --- | --- | --- | --- |
| F01 | 启动、品牌返回、独立工作台、网页悬浮窗、全页打开 | 现装 App 的 standalone/token、overlay、content.*、当前 DraftStore；[W1](sources.md#w1) | B15 工作台与主导航，复用。保留独立/嵌入权限、拖动及收起 | 启动恢复不重派；嵌入权限、位置记忆、Chrome 重载恢复 |
| F02 | 恢复／新建，切换布局和窄窗的焦点 | App.refresh/Modal/单键 draft。现装无逐稿 ID 目录；[W1](sources.md#w1) | B15 二级栏，现有当前稿回读复用，逐稿目录、启动策略、首次引导新增 | 同图两草稿、刷新、撤权、迟到不跨稿，切换零入队 |
| F03 | 本地文件、粘贴、拖放、资产库取样片与移除；网页右键／悬浮／截图 | App.importImage/selectManualReference，ReferencePicker，content.capture/screenshot；asset.add、draft.save 两段，模式不同；[W2](sources.md#w2) | 素材栏与素材中心复用选择器和来源登记，按取样片、只看/只存、网页快捷保留作用域 | 四来源、部分上传、取消/迟到、截图区、主片替换下原加工绑定与手稿 |
| F04 | 样片参考勾选；画面配方底部折叠「样片传入设置」 | 现装两个 UI 读同一 inputs.source；旧 mode 与显式掩码可不同；[W2](sources.md#w2) [专项](duplicate-controls.md#样片双开关) | B15 素材主入口归一，显示本次传图与数量。Settings 快捷默认独立 | 双向点选、相反 mode、无图/多样片、各通道、旧冻结重试 |
| F05 | 可追加样片、提示词中的样片编号、附加图缩略图与移除 | sourceId/extraSourceIds，生成的图片用途序号由 domain 编译；加工只取主样片；[W2](sources.md#w2) | 素材栏保留顺序，执行预览复用实际有序角色 | 部分选用、省略附图、重复、1 张与多张、排号与真实上传一致 |
| F06 | 拆解／白模／线稿：历史下拉、添加／更换／预览、资产详情设参考 | GenerationReferences、ReferencePicker、preparationReferences、DraftStore 当前绑定；[W2](sources.md#w2) | 共用素材浏览与选择。参照原来源和精确加工绑定，显式参加发送 | 已选旧图不顶替等待中本轮输出，手选才解除该槽绑定；线稿容量 |
| F07 | 整体反推通道／模型，含跟随生图、Codex、网页、Gemini 4 Neon | quick.reverseProvider，makeSnapshot/reverseModel，JobManager.runReverse；[W3](sources.md#w3) | 加工设置保留独立路由和冻结，生图底栏能提示关联，模板不写通道 | 更换生图模型不覆盖显式反推路由；跟随后锁定实际提交参数 |
| F08 | 反推配方下拉、默认方案、变量、齿轮管理／编辑／新建 | Templates kind=reverse、reverseTemplateId、variables、版本、reversePrompt；[W3](sources.md#w3) | 加工入口可共用反推模板库；本次／快捷默认分清，保持旧配置 | 换配方、默认、变量、版本与旧任务快照，保存分类结果不更改旧默认 |
| F09 | 反推方式原版／专业参数；独立主样片按钮、任务详情手动 owner | prefs.reverseMode，professionalReverse.preview/apply，源与人物保护；[W3](sources.md#w3) | 保留原整体与专业两路径。专业建议可定位同一配置器与正式采用界面 | 默认原版，专业只发主图一次，手动只打开，过期和被保护字段不写 |
| F10 | 输出反推、拆解、白模、线稿；顶部／快捷区／默认设置勾选 | PreparationControls、normalizeOutputs、job.prepare；本次、网页按钮与默认各自范围；[W4](sources.md#w4) | 素材／底栏显示一组本次加工选项。Settings 沿用控件编辑快捷默认 | 不因去重遗漏线稿。空选、确认输出、生成与一键、精确依赖和断连核对 |
| F11 | 分类反推唯一参考入口；配置器「按此配置反推」；四来源和高级覆盖 | A CategoryReversePanel，categoryReverse.request；scope、批/子/轨/attempt、配方冻结；[A1](sources.md#a1) | B07 用同一面板。普通入口与预选入口共用实现，旧整体反推独立可用 | 仅整体零分类，图成文字失败刷新仅补文字，明确保存本地图；付费通道未映射则阻断 |
| F12 | 分类结果查看/复制、三段追溯、入库／引用／参数采用、撤销 | A purpose 投影，discover-actions → preview/confirm/query/undo；输出号+修订；[A1](sources.md#a1) | B07/B11 统一详情与审核表，分类页与资产详情共用 trace，三动作各自选择 | 旧缺段未知；图引用不勾发送，同键组整撤，撤权和迟到读，旧备份可读 |
| F13 | 色卡显示、默认参与和本次勾选、收藏／粘贴／调色入口 | paletteMode/defaultPalette、inputs.usePalette；色值入正文是独立输入；[W5](sources.md#w5) | 素材/专业色彩继续分清显示偏好、色值采用与真实图片附件 | 样片图片关而色卡开，证实只发获准色卡文字；旧模式和默认不串 |
| F14 | 配色工作室、资产详情打开与独立页；摄影色彩配置器 | App.openColor/StudioDialog 与独立 color 入口，Designer/Photo/ParameterColor 各主管，colorRevision 与草稿守卫；[W5](sources.md#w5) | B01/B15 共享同一工作室、来源与配方选择。摄影色彩专业采用保持原 owner | 多开路径回原触发点；分析、色卡、单模块和方案撤销独立，历史不漂移 |
| F15 | 画面结构分析：结果后提示、任务详情、结构面板可选分析记录 | Job.analysis，优先当前来源、可回落最新其它样片的结果，专用收录；[W14](sources.md#w14) | 共用结果检视并标原样片与 Job，保留与色卡、单一构图和 A 分类的区别 | 无结果、跨源回落、旧缺字段、VIKO 同原任务分项与单项收录 |
| F16 | 人物卡管理、主卡、缩略图粉框、同框附加人、身份保护 | Characters/card 版本，referenceAssetIds、inputs.identity/additionalCardIds，identitySnapshot；[W6](sources.md#w6) | 顶栏人物卡、素材参与勾选、配置中身份保护，按语义分控件 | 无卡、明确空、选定视角/版本、同框、单主体分镜门禁、局改不补回身份 |
| F17 | 人物卡独立正侧背预审、面部形态、作品局部面部 | A1/B1 和既有 Face owner、候选引用与实际采用分开；[W6](sources.md#w6) | 集中到真实人物卡和受限原 owner，候选图维持隔离 | 临时图不进原卡、历史或备份；写入前核同一对象、版本、许可 |
| F18 | 明确保留、添加/管理标签、人物／参考来源、锁定 | PreserveEditor 和 preserveFrom 文本来源、各 owner 锁与实例键；[W7](sources.md#w7) | 创作编辑保留意图与标签，专业差异显示锁；B18 一致性为第三概念 | 同名不同来源、未用身份、候选冲突，锁与意图无法互相解锁或替代 |
| F19 | 固定附加提示词、填写／编辑、单次加入 | prefs.generationExtraPrompt 与 inputs.useExtraPrompt 分开保存；[W8](sources.md#w8) | B15 创作编辑右侧列独立块，设置保留默认文案 | 空值、关闭、正文清空、独立参数，原冻结包含实际已选版本 |
| F20 | 主正文、使用反推/编辑配方、未勾提示、「使用此提示词」 | App 读写 inputs.recipe；makeSnapshot、renderGenerationPrompt、jobScene 查 mask；[W8](sources.md#w8) [专项](duplicate-controls.md#配方使用开关) | B15 共用正文和辅助操作。自动派生仅在满足条件的新稿考虑 | 非空排除、空白、清空后异步结果跨重开、旧禁用稿与冻结重试 |
| F21 | 本次生图配方下拉、配方库、存为生图配方、附带主面板提示词 | Templates kind=generation，generationRecipeId/recipe/includePanelPrompt，template 版本；[W8](sources.md#w8) | B02/B09/B10 复用目录入口，模板选择、另存、是否附带正文分别表达 | 四组合+已存模板，主面板冲突时模板优先，旧参数未被静默替换 |
| F22 | 反推历史载入、专业反推正文预览与采用、整体分类原文与副本 | App.loadPrompt 可能换源，专业采用同源草稿 CAS，A 原文和版本分离；[W3](sources.md#w3) [A1](sources.md#a1) | B15 查看与明确载入、替换分开。B11 预览正文和受影响的引用 | 跨源、晚回执、手稿保护；复用差异显示但保留真实原写入和角色 |
| F23 | 局部修改参考、每张用途、本次保留与修改、保存为默认快捷 | ModificationEditor/modifications/references、App.saveRequirements；[W7](sources.md#w7) | 创作编辑与设置共用编辑器，局改以作品为唯一底图的空间保留 | 今次与默认、100 张拒绝、角色与字节顺序、旧作品参数不补到局改 |
| F24 | 多版本、普通系列、已编辑分镜、全套／只拍本镜、多次出现数量 | batch/count、StoryboardPlan、shotId、JobManager 单图每镜；[W9](sources.md#w9) | B15 底栏归一等效入口，B18 系列承载与多选范围分开 | 两处控件写同一组、切换保草稿、稳定镜号、计划/本次/候选三数量 |
| F25 | 画幅、张数、生图模型通道，底栏和专业区显示 | App controls / ProviderSwitch，owner 派生优先、本机 PB、native 限制；[W9](sources.md#w9) | B15 底栏单一当前编辑，设置供默认，预算为冻结前的明确只读命令 | 相机派生比、分镜画幅、受限模型输入、悬浮默认和旧请求回退 |
| F26 | 确认输出、生成、一键生成、Look 确认、艺术范围确认 | App.submit/JobManager.prepare/create，精确本轮依赖；[W4](sources.md#w4) | B15 原入口共用能力和反馈。动作显示各自前置，当前确认继续原契约 | 预览零任务，新旧一键、分镜一键门禁、只重试原对象、不可绕过锁/权利 |
| F27 | 六基础配置：镜头、摄影色彩、光影、肤质、身材、画质；身材模板 | VerticalConfigurator、原 library ID、参数保存与当次采用分开；[W10](sources.md#w10) | B01–B06 和专业中心复用配置器和真实字段表 | 宽窄回焦、默认值、收藏锁、旧 ID；灯重排/同名/删除、参数成组 |
| F28 | 妆造、服装配饰、姿态与表演、场景道具、视觉特效、艺术表现、面部形态 | 实际注册 owner 和原专用组件、参数块、目标/实例及绑定；[W10](sources.md#w10) | 专业库统一导航和说明。按实际 owner 保留模态、字段和权限 | 未映射仅建议，姿态锚、艺术范围、场景实体和效果同源；分镜省略 |
| F29 | 人像风格预览、采用项、来源、回执/撤销、备份、工作台生成 | PortraitLook open/inspect/写回、目录、快照冻结、LookFreezeDetails；[W10](sources.md#w10) | B02/B05/B11 复用真实目录、不同用途卡与共用差异组件，写入由 Look owner | 48+版式/图例、跨库只选支持项、多次回执、未知核对、历史保持冻结 |
| F30 | 专业内容包预检、手动老模板、内置卡、我的方案/导入导出 | A1 ParameterDataEditor、Templates、参数库保存/读取与模板版本；[W10](sources.md#w10) | B02/B09/B12 共用目录、来源与版本，候选/批准/采用分层 | 设计建议不当生产 ID，旧包/本库 CAS，模板不带引用权限，导入可核对 |
| F31 | 全库参数协同、混合、推荐、冲突、定位及说明 | 某些 Look/专业反推/Agent 已有字段差异；B03–06 跨 owner 通用能力为规格；[W10](sources.md#w10) [B1](sources.md#b1) | 共享只读投影和正式确认表。新混合语义按真实映射、实例和叶键设计 | 先证两入口同差异与零批准，冲突无隐式取舍，用户选定后重验 |
| F32 | 作品与任务：工作台侧栏、移动视图、任务中心、任务／资产详情 | StudioRail/Queue/JobDetail/Assets，state.jobs/Creation；[W11](sources.md#w11) | 第五栏与作品检视共享对象 ID、列表和详情承载 | 筛选与活动计数分离，隐藏不取消，空状态、估算、进度更新焦点 |
| F33 | 核对、取消、重试、换通道、隐藏/恢复、成片回收 | JobManager 原 nativeId；finishInner 解码写 Creation，回收幂等，未知先查；[W11](sources.md#w11) | 第五栏复用原任务动作和权限，计划卡可定位原 Job | 同号未知/原页断连、撤销取消竞争，不能以新任务或隐藏代替核对 |
| F34 | 全屏预览、继续创作／修改这张、原图/历史参考、作品记录与下载 | AssetDetail/Continue/JobDetail 与快照和父关系，actualReferenceIds 源于选图；[W11](sources.md#w11) | B08/B15 第五栏共享历史。对照、网格和缩放重用真实图，新增显示态 | 授权不足、非成片、局改底图、断引用、同 attempt 发图证据缺项 |
| F35 | 在途保存方案、成片提取及恢复、版本封面、组合方案调用 | 既有模板和冻结可读。B08–10、B12 新预览/谱系/用途；[B1](sources.md#b1) | 工作台二级栏及详情可调用同一预览。原草稿、模板、合成方案不互相覆盖 | 授权范围、旧无字段、备份闭包、不能从恢复批准模型调用 |
| F36 | 创作助手、本地规则、限域搜索、两库真实配置预检与采用 | 正常独立工作台 WorkbenchCreativeAgent、installed-agent、原 G2 事务；[W12](sources.md#w12) | B13–16 导演承载。建议面板与会话卡复用同一计划 ID/版本与差异服务 | 同案两入口等效，点击建议/浏览零写，受信确认、过期、撤权、未知查原号 |
| F37 | Codex 文字咨询、独立官方登录、缺桥/权限/超时 | #113 已装；agent.codexConsult 第一次只传输入框文字，默认本地规则，Native 已隔离验证；[W12](sources.md#w12) | 保留助手通道选择与账户状态的限定投影，B14 扩展需重新授权 | 独立文案、双击、未知不重发，无资产/历史/草稿窜入，原真实试点范围仅文字 |
| F38 | 提示词与参考预算、G3/G4 单镜授权与任务反馈 | agent.budget 正常 App；G3 授权/取消/原号仅隔离证据，生产远端阻断；[W12](sources.md#w12) | B15 底栏、B18 逐镜及 G2/G3 分层。预算复用真实编译、授权另有宿主 | 预算未知及变化、阶段、已用单位与外部计费，禁止隐式通道切换和多次派发 |
| F39 | 导演上下文、会话/项目、持久对话、全局搜索与通知 | 现版 scope 限域、会话内存及局部过滤，缺工作台持久项目和全局索引；[W12](sources.md#w12) [B1](sources.md#b1) | B13–16 可显示已映射元数据。新增项目、@、搜索/通知须有独立真实数据来源 | 重名、权限撤回、固定上下文窗口、历史未可读、只读零服务外发 |
| F40 | 外部素材目录与专业入口、图片显示/加入/发送 | 上游 PoseWear 为固定研究。现装 ReferencePicker 只认四通用槽；[B2](sources.md#b2) | B17 接内置／我的／外部，按类别读同一目录，未映射仅证据 | 逐图许可/视角和真实字节、取消无孤儿、撤权、过期、去重，禁止新身份默认 |
| F41 | Series Studio、作品发起系列、逐镜锚点与正式片、策略和稳定锁 | 原 StoryboardPlan、JobManager、Creation 可复用。B18 多轨与选片不在现装；[W9](sources.md#w9) [B1](sources.md#b1) | 在工作台、素材与作品详情复用原系列入口。新增正式片、依赖、共享/序列版本 | 单镜、多镜、旧普通系列、未批准 P04；多候选/锚点/费用能力缺证阻断 |
| F42 | 设置、默认快捷、连接、备份、旧版恢复、固定网页项目／对话 | Settings/Preferences/backup，网页通道对话池；[W13](sources.md#w13) | 顶部设置共享入口。默认和当次分开，网页项目与本地 B16 项目分开 | 快照不被设置倒灌，迁移/回退/丢字段看见，旧 ZIP 与归档存储不复活权限 |
| F43 | 全局布局与侧栏可收起，专业顶栏、编辑/作品最大化 | 现装 App/StudioRail/Modal；#114 是 PoseWear 交互研究；[W1](sources.md#w1) [B2](sources.md#b2) | B15 同一状态的常规五栏与各专业空间，新版顶栏合用原入口 | 多宽、键盘、焦点、真实路由返回，未保存缓冲、开关不写/不取消 |
| F44 | 底栏反推加工快捷及 VIKO 结果 | B 定稿前补充。旧路可存同 Job 正文+结构；#115 整体候选只保存正文；[W14](sources.md#w14) | 底栏只展开原 #115，不另派发。保留结构原执行/历史与完整正文，单项收录继续原词条契约 | 核 VIKO 实际模板版本、历史原序列及缺项；批量和 owner 未实现 |
| F45 | 明确保留两组标签，自定义目录／启用、同框与多参考 | 工作台两组共享布尔选择和标签值；[W15](sources.md#w15) | 随来源摘要与按需展开复用 PreserveEditor，继续原冻结和冲突；逐图为新增 | 启停、增删改、同名、旧冻结、逐尝试正文和用途。禁止将组级展示写成逐图配置 |

矩阵覆盖负责人主清单、开关与选择器、底栏快捷与 VIKO、明确保留，以及 #115 A01–A08 和 #116 B01–B18 的迁移面。历史工程和规格的固定范围见[来源索引](sources.md#pr-沿革与复用范围)。
