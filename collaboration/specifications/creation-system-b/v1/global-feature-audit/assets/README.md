# 全局迁移审核｜资产、人物、权利、参考与冻结

本分片供负责人确认后更新设计。包含 34 条旧功能、隐藏入口、实际数据与请求、新位置、证据和回归建议。它与全局导航和前端分片合并阅读。新位置是对固定规格的映射建议。没有启动界面改版、安装、调用模型或采集个人资料。

[负责人清单](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795788163791959) · [本岗逐项矩阵](matrix.csv) · [#116 实施准备包](../../README.md)

## 版本与证据

| 证据层 | 固定坐标 | 证明范围 |
| --- | --- | --- |
| 用户截图 | 负责人登记为 0.1.67.3 | 供定位可见入口。截图里的按钮版本不能证明当前安装或隐藏功能。 |
| 0.1.67.3 隔离候选及旧程序副本 | 源码 [be00b1de](https://github.com/870090934/yingzuo-studio/tree/be00b1de1f8f886dd028edd428b466ad9422ba78)，[#104 证据 e26dca58](https://github.com/870090934/yingzuo-studio/tree/e26dca58fbcbbf079b0b5e48c70d8588b1f55efa/collaboration/verification/first-install-candidate) | 本机候选 manifest 明确是 0.1.67.3，旧安装副本同版本。候选启动器、数据隔离、ZIP 新旧回退及 A1/B1 验证归这次候选。不能以此声称截图来自同一测试浏览器。 |
| 现用程序和源码对照 | 已装基线 [82ec1f7c](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)，[#113 安装回执](https://github.com/870090934/yingzuo-studio/pull/113) | 本轮直接读 `D:/YingzuoStudio/runtime/installed/extension/manifest.json`，版本 0.1.67.4、Manifest V3、worker `background.js`。manifest SHA-256 `6e67c68120ddc63d9530759339f2810098a76771ff00ef646e80755a3d8f1e21`；worker SHA-256 `790dc96e30948a7cf005a7f781b5f2c6eca7bcc365a5ced2090079f4470ef1e4`。基线源码按该固定对象定位。#113 报告 49 个程序文件安装核验。个人 Chrome 当前标签实际加载版本不由本次磁盘读回代表。 |
| A 线 #115 | 采用合同 [92c80263](https://github.com/870090934/yingzuo-studio/tree/92c80263e280354f0f4edff02f02c6fe0e065a25/collaboration/specifications/category-reverse-intake/v1)，隔离工程 `995d39cb90b8c38b671df6196be4d47d9259954b`，远端证据 [8bf95ec5](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560/collaboration/verification/category-reverse-integration) | A8bf 指此证据。类型、构建、串行 746/746、隔离 Chromium 实际工作台和 IndexedDB 已验证。仅隔离合成执行器，生产远端分类适配器尚无。该证据确认当时现用安装 49 文件未变。旧规范 README 的「暂停」是早期文本，以固定工程及运行回执登记后续状态。 |
| B 线 #116 | 本岗对照包 [020ec2a0](https://github.com/870090934/yingzuo-studio/tree/020ec2a00ba83037f5ae34a4646d953f2e9593d2/collaboration/specifications/creation-system-b/v1)，外部资产审阅版 `b1f6fddbe531da146e00e63079f4fd81f483175d`，B17 增量 `4b1eba4ab12c7c6908790911bbf93e1029c4c07d` | B01–B18 均按固定稿读，当前 CSV 125 条产品验收全部 `NOT_RUN`。合成重放、Schema 检查或前置研究各自记证据。#114 PoseWear 只读，源站响应头与外部图授权/真实冻结分别登记。 |

矩阵里「已装源码」表示按现用源码查到已有入口及宿主，现用版本已从安装目录确认。个别功能的当前个人浏览器交互需另做验收。「A 隔离验证」仅指已有固定离线证据。「B 规格」或「待映射」需要经过对应批准和工程复验。相关较早 PR 是否列为 Open 或 Merged 是协作元数据，判定功能是否已经上机以 82ec1f7 的代码和安装回执为准。

## 固定定位

| 域 | 定位入口及边界 |
| --- | --- |
| 素材、旧折叠入口和底栏 | [App.tsx 参考入口](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/App.tsx#L178-L210)，[App.tsx 编号、配方、隐藏开关、反推和底栏](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/App.tsx#L615-L728)，[GenerationReferences.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/GenerationReferences.tsx)，[ReferencePicker.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/ReferencePicker.tsx)，[Settings.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/Settings.tsx) |
| 人物、配方及按用途冻结 | [Characters.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/Characters.tsx)，[domain.ts:26–53](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/shared/domain.ts#L26-L53)，[preparation-snapshot.ts](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/shared/preparation-snapshot.ts)，[requirements.ts](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/shared/requirements.ts)，[Templates.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/Templates.tsx) |
| 资产、草稿、任务和历史 | [原后台白名单](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/background/index.ts#L286-L399)，[DraftStore](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/background/draft.ts)，[JobManager](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/background/jobs.ts#L405-L465)，[Look 哈希重验](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/background/look-generation.ts#L91-L111)，[Assets.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/Assets.tsx)，[Continue.tsx](https://github.com/870090934/yingzuo-studio/blob/82ec1f7c88c88d96b453fc0f1deac2726a323784/src/ui/Continue.tsx) |
| 原方案/专业交付 | [#48 妆服姿规范](https://github.com/870090934/yingzuo-studio/pull/48)，[#52 妆造](https://github.com/870090934/yingzuo-studio/pull/52)，[#53 服装](https://github.com/870090934/yingzuo-studio/pull/53)，[#55 姿态](https://github.com/870090934/yingzuo-studio/pull/55)，[#57 特效](https://github.com/870090934/yingzuo-studio/pull/57)，[#58 场景](https://github.com/870090934/yingzuo-studio/pull/58)，[#59 分镜](https://github.com/870090934/yingzuo-studio/pull/59)，[#62 艺术](https://github.com/870090934/yingzuo-studio/pull/62)，[#65 面部和人物卡](https://github.com/870090934/yingzuo-studio/pull/65)，[#68 专业反推](https://github.com/870090934/yingzuo-studio/pull/68) |
| 实装后的保留和缺口 | [#85 当次身份用途](https://github.com/870090934/yingzuo-studio/pull/85)，[#86 灯实例锁](https://github.com/870090934/yingzuo-studio/pull/86)，[#88 最终预算](https://github.com/870090934/yingzuo-studio/pull/88)，[#94–103 Agent 证据](https://github.com/870090934/yingzuo-studio/pull/103)，[#108 角色事实及逐镜待决](https://github.com/870090934/yingzuo-studio/pull/108)，[#109/#112 资产 A1/B1](https://github.com/870090934/yingzuo-studio/pull/112)，[#110 特效场景引用](https://github.com/870090934/yingzuo-studio/pull/110)，[#114 外部资产参考](https://github.com/870090934/yingzuo-studio/pull/114) |

## 隐藏入口与重复判决

| 编号 | 位置与重复现象 | 建议及限制 |
| --- | --- | --- |
| D01 | 样片栏勾选、传入设置折叠、设置里的默认生图模式都出现“是否传样片” | 前两处共享当次 `inputs.source` 的控件或跳转。保留设置默认层及旧任务 `mode` 兼容。旧“用作参考”会自动勾选，此交互与 B17、A 分类只作参考不同，保留动作区别及文案。 |
| D02 | 样片添加号、历史下拉、追加/粘贴、素材详情、作品详情都能加图；部分入口只在悬停或取得结果时出现 | 使用同一选图面板和当前有权素材投影，跳回焦点和原筛选。各入口明确传真实用途。主样片、拆解、白模、线稿和身份不可混成一个通用字段。局改保留当前作品唯一底图。 |
| D03 | 工作台和设置都可选反推配方、输出、模型或默认值；专业方式显示独立按钮后，确认输出仍在 | 保留前置处理指令、输出掩码、原固定配方和各自执行链。分类入口可沿用同一主样片、原整体模板选择和任务定位，保留旧的原版/专业方式。 |
| D04 | 工作台多图方式、底栏弹层、设置快捷默认、继续创作、多处“拍一套” | 同一当前稿的重复切换可复用；快捷默认、继承父作及逐镜实际任务分别保留。B18 沿既有 `planId + revision + shotId`，避免初始化第二个分镜或派发服务。 |
| D05 | 顶部人物卡、素材主角下拉、同框折叠、作品历史人物链接、快捷设置 | 共享同一人物查看与选择宿主，保留各入口意图。管理卡、当次加入、默认选择、历史查看权限相互独立。正侧背预审和面部三视图不能互相代替。 |
| D06 | 配方显示、底部生图配方、专业模板库、编辑正文和固定附加提示词都出现“配方” | 共用导航和版本标签。保留 `reverse`、`generation`、`continue`、`body` 和 B 新组合方案的类型。草稿正文和附加正文持有独立勾选，换源仅处理相关自动稿。 |
| D07 | 作品、队列、任务详情、历史、通知定位都可回到同一任务或资产 | 共用权威 Job、Creation 和 Asset 关系以及查看投影。用户执行动作保持区别：查看、隐藏、停止、原号核对、重试、继续创作、修改这张。 |
| D08 | 角色标签、字段锁、冲突、系列一致性与成片审核都类似“保护” | 只共用名称/来源/锁状态展示。保留是提示词的来源约束，锁针对实际 owner 和字段/实例，一致性按镜及事实核对；参数审批和成片判断各有独立对象和证据。 |

## 可共享契约和真实新增

| 可共享 | 现有控制与扩展条件 |
| --- | --- |
| 素材身份与展示 | `AssetMeta/Blob` 用原库；`CharacterCard`、`Creation`、模板及候选只引用原 ID。目录显示、单张本地冻结、模型发送、商用和再分发逐用途授权。缓存和 Agent 投影只能减少可见范围。 |
| 读、采用和撤销 | 零写目录/差异投影可共用。受信 UI 再发正式发现、预览、确认和原号查询；实际变更的摘要、修订、锁、权限和回执同事务，异来源需要真实适配。A 的分类 `outputId` 不用于伪造其他来源。旧预览不可借当次新草稿修订。 |
| 当前草稿和专业 owner | 多入口沿单一 AppState 与现有 CAS；ParameterBlock 由既有 owner 逐键编译。既有专业库与 Look 六 owner 分开，不能把自由文本、头模、照片或资产标签转成锁定事实。 |
| 任务和执行证据 | 继续沿 JobManager 和原 ID。生成执行与资格预览、采用确认及成片检查都有独立记录。各图、角色与通道用同一原请求/尝试坐标，重试用冻结而非当前选择。 |
| 归档与恢复 | 继续复用 ZIP 原码和依赖校验。恢复保留来源及证据，活许可另复核。旧记录缺字段标未知。成片元数据、当前草稿、模板、短时缓存和失败任务的留存/恢复策略分开。 |

B 的真实新增包括逐稿身份与 CAS、多个草稿和切换隔离、组合方案版本谱系与提取、五空间内共享承载、限域全局索引和通知、可选项目和会话，以及外部授权适配和逐镜资产/一致性。现有模板原始版本、普通素材搜索、队列通知、单稿读回、分镜选镜及 G1–G4 已完成的能力是复用起点。B18 先延续单主体静态系列。体态、妆发、衣物实体、场景位置和手部接触都保留原 owner；已确认的历史身份及事实随原任务。现有普通同框入口和预审三图均不自动扩展系列能力。

## 定稿修订建议

1. **五栏和专业页保持同一套业务态。** B15 显示原位置的回跳，常规与专业切换、打开已选作品及全局搜索均不改草稿或任务。所有规格草图为“当次”和“默认”加清楚标识，尤其样片使用、快捷反推、反推配方、固定附加词和模型。
2. **素材卡标清「已选」「绑定参考」「参与本次发送」。** 旧的样片/加工手选默认行为单独保留，A 分类新增参考沿已有离线守卫且不自动勾，外源添加与发送独立。外部源 7 类先做分类导航，真图片槽待宿主。仅有通用槽且能承接时须明确用途；通用样片副图不取代用户主样片。图像路径及媒体响应头不能发放授权。
3. **把作品里的「实际传入的参考图」按 B08 更新为分段证明。** 当前 `finishInner` 用 `snapshotReferences(j.snapshot)` 写 `actualReferenceIds`。可展示「归档选图」，只有同 Job/同 attempt/同资产与哈希的租约、通道交接或独立可信回执可展示实际上传与用途。缺任一项分别显示未知。不得从其他镜头、后来的重试或当前选图推断。
4. **为外源及历史加逐图权利和字节门槛。** 目录权利允许项必须绑定逐用途证据与修订，处理同用途冲突、撤权、未映射以及同像素异授权。已有 Look 单独保存 `contentSha256`，普通/快生/分镜要在宿主正式支持后另纳入冻结和出站校验；所选图跨版本改变、热链失败或 403 不得悄悄换图。B17-08 的单张外部图仅指定镜头仍待映射，既有镜头 `omit` 仅整体角色。外部缓存、闭包或导出决定未明时保持可查元数据。
5. **人物、锁、作品区分编辑对象。** 从历史继续沿原身份版本，局部修改只送本次底图和当次获准附件。身份版、特殊妆造预设、独立全身预审、角色事实各有独立入口、生命周期和权限。界面保留原明确标签、现值、原锁与冲突理由，不从改写的配方补回旧持锁字段。
6. **定稿别用统一术语抹掉状态。** 方案库暂留原模板分类，未来创作方案版本另说明。执行预设包含当次画幅、张数、模型等，创作方案携带有来源的内容与版本。配置审核的单位是差异与风险，成片审核的单位是实际结果和逐镜证据。

## 回归及移交

- **一级回归。** 用合成资产实捕同一输入在确认输出、普通生成、一键生成、继续、局改、单镜和重试的正文来源、附件身份、用途顺序。验证身份关闭、显式空选、主样片只发一张加工、历史图新引用、反推模型独立、禁用配方/附加正文、局改单底图和可见多图上限。回归索引见 AR01–20、23–26。
- **A/B 合流。** 延续 #115 的零分类整体、图成功文字失败刷新、按原尝试计量和三动作原子性，并在设计定稿后的真实改版宿主另验回焦、专业预选、受信确认及按用途重试。保留生产通道能力、价格和收费边界。B08/B11 的零写和真实交接分段需另跑。回归索引见 AR10–11、23、29–33。
- **外源和多稿。** #116 B17-01–09、B15-18–27、B18 仍待修订/运行。重点是分级缺证、逐图许可、响应头与真实字节、绑定时两窗 CAS、关闭清理、跨稿晚结果、备份同 ID 不同内容、单张逐镜、历史撤权后另用与原记录只读。复用 E001 同形合成数据可证明链路；真实图库的所选视角须先核许可。
- **交付范围。** 本岗在独立工作树只交 `global-feature-audit/assets/` 下两文件。矩阵与建议供 B 收录、前端用来改设计、主开发核任务及冻结，最终定稿由负责人确认。本轮回归使用既有证据，产品验收没有新增执行。
