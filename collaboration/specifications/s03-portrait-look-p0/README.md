# PortraitLook 人像风格卡｜P0 工程接入勘察

**建议把 Look 接在工作台“本次创作”的草稿层。** 以人物和这次拍摄意图为起点，一张卡提出各专业模块的可选修改。摄影师可以只采用灯光，保留镜头、色彩和妆造；也可以整张跳过。摄影卡允许零 ArtStyle 技法。系列中按固定卡修订提出逐镜建议，镜头顺序、例外与版本升级归 ArtDirection。

本 PR 交付接口、接入次序、验收计划和可执行源码探针。独立审查对 #21 的结论为“产品方向通过，实施规格需要修订”。当前三项 P1 分别涉及独立编排契约、真实参数及最终正文的归属冲突、可执行的人像保护。下文是对应工程提案，范围和内容准入仍由 #21 修订审定。[完整接口与原子操作](接口与事务.md) · [八例与负向验收](八例验收.md) · [源码探针](baseline.test.ts)

## 固定来源

| 来源 | 本次用途 |
|---|---|
| [实际 dev · 00e0693](https://github.com/870090934/yingzuo-studio/tree/00e0693a92cf5d80bb85cbe62ac6d7d3536c346e) | 工作台、五库、人物、草稿和任务的可用能力 |
| [#21 · c2561ac](https://github.com/870090934/yingzuo-studio/tree/c2561ac7ae38e03a50d6fc087a94a888d34ead90/collaboration/specifications/s03-art-direction/portrait-first) | 规划说明、跨项目核查、候选目录、运行契约草案及 [PR 审查意见](https://github.com/870090934/yingzuo-studio/pull/21#pullrequestreview-6060141728)；PS 是候选编号 |
| [#16 · 647074d](https://github.com/870090934/yingzuo-studio/tree/647074df7ad59f1e47136a9b0687ad5beed92222/collaboration/specifications/s03-art-direction) | V2 内容判据、统一融合、逐镜授权和发送交接、历史兼容 |
| [#20 · ec6053f](https://github.com/870090934/yingzuo-studio/tree/ec6053fd46be75c6bec06ba4e148fc126cb7bf32/scripts/art-style-e01) | 正式 r3 研究包 c2b2d5a 的 E01 离线执行与比较。44 主线、8 隔离、28 对长短是 D1 的已有证据 |
| [#14 · 7e9314b](https://github.com/870090934/yingzuo-studio/tree/7e9314bf03709e67e10840bdcd463c700659fbdc/src/shared/color) | 可选的 S02 接口参照；本次 dev 原生五库中没有 photographic_color |

## 现有代码与接入缺口

下列相对链接在本 PR 的 dev 基线上打开。每行的“补齐”均为后续开发范围。

| 接入点 | 当前行为 | 需要补齐 |
|---|---|---|
| [App.tsx](../../../src/ui/App.tsx) 与 [VerticalConfigurator.apply](../../../src/ui/VerticalConfigurator.tsx) | 接收单个 ParameterBlock，按 id 替换，另可追加文字；参数库编辑会单独保存。 | 只读预览从当前草稿取基线，工作台设一个逐项确认动作。应用只改本次草稿，不能同步改“下次默认”的参数库、卡或方案。 |
| [parameter-catalog](../../../src/shared/parameter-catalog.ts)、[configurator](../../../src/shared/configurator.ts)、[parameter-locks](../../../src/shared/parameter-locks.ts) | 五库有版本化 SavedParameters、Choice、fromPreset、effective、preview、validateChoice 和 retainLockedFields。多灯／材质有重复层，锁可按父变量影响子项。 | 从实际所有者选择重构 before；对最终受影响键（含默认/层/衍生值）求差后编译。层要有稳定实例 ID，不能用可排序的“光源1”；保存库版本和用户覆盖版本。 |
| [parameter-blocks](../../../src/shared/parameter-blocks.ts)、[preparation](../../../src/shared/preparation.ts) | 块含 id/name/text，optionIds 等可选，校验时重建白名单。没有结构化 Look 回执，也不能由 text 逆算层和选择。 | 增加有显式能力版本的事务记录和编译快照；旧块过于粗糙时给出“保留／打开原模块重建／显式整块替换”。禁止猜测局部旧值或静默丢新字段。 |
| [DraftStore.save](../../../src/background/draft.ts)、[后台消息入口](../../../src/background/index.ts) | 草稿在 storage 中串行保存，支持 expectedDraft；换样片会清理部分派生引用。库、作品存储和草稿不属于同一数据库事务。 | 在后台确立一个权威事务域，包含 adopted choices、模块块、修订和回执；其余存储只能是可重建投影。引入跨窗口 CAS、幂等和重启恢复。现有串行 Promise 单独不能保证跨存储原子性。 |
| [identitySnapshot / makeSnapshot](../../../src/shared/domain.ts)、[types](../../../src/shared/types.ts) | 按勾选冻结主卡及 additionalIdentities；已确认三视图可有 versionId，仅原照时可能没有。继续创作可继承父作品快照。 | 为人物实例、原照集合和造型绑定稳定修订，区分“人物卡存在”“勾选参与”“人物转译许可”。纯原照不能用空 versionId 当通配许可。 |
| [snapshotReferences / generationPrompt](../../../src/shared/domain.ts)、[Jobs](../../../src/background/jobs.ts) | 显式 inputs 决定角色和顺序，有旧 mode 兼容。makeSnapshot 在入口校验，任务生成时由真实快照再编正文、包装 provider 请求，并保存 effectivePrompt / actualReferenceIds。反推等加工有独立路径。 | 在确认、排队冻结、每次外部交接校验同一份有效键和有序附件。冻结用户选择的 provider 及引用修订；依赖加工产物只可填已批准的角色槽。反推/拆解/白模不继承成片 Look。局部修改在 generationPrompt 提前返回专用编辑指令，首期保持底图与明确修改用途；不得把普通生图建议穿透此分支。 |
| [导出和恢复](../../../src/background/backup.ts)、[模板校验](../../../src/shared/domain.ts) | 有备份导入校验、keep/copy、历史作品及摄影组合模块白名单，dev 上组合至多五库。 | 新版封套 requiredCapabilities，未知必需能力只读或整包拒绝；引用 ID 迁移限新副本。重放旧任务只读冻结正文；另发和继续创作必须取得当前范围的批准。 |
| [S02 色盘采用](https://github.com/870090934/yingzuo-studio/blob/7e9314b/src/shared/color/photographic.ts)、[色彩撤销](https://github.com/870090934/yingzuo-studio/blob/7e9314b/src/background/draft.ts) | renderPhotographic、matchesAdoption 及 colorRevision 能验证采用的色盘和色块代次。dev 已有的 Color Studio 配色／调色块是另一种能力。 | 读取版本化摄影色彩候选；明确采用后才可贡献值。缺少 S02 时显示不可用，禁止用旧配色块冒充 S02。现有单色块撤销不能串成多个所有者的原子回滚。 |
| [D1 resolve](https://github.com/870090934/yingzuo-studio/blob/ec6053f/src/shared/art-style/resolve.ts) 与 [正式 E01 执行器](https://github.com/870090934/yingzuo-studio/tree/ec6053f/scripts/art-style-e01) | 早期 typed resolver 和固定 r3 重放是两个接口；后者验证逐属性、来源、条件渲染、可信批准与拒绝恢复，使用合成场景。 | 将正式 r3 判定和渲染提取为无测试依赖的适配器；工作台提供真实对象树、逐叶绑定、邻接关系和授权账本，缺绑定就待确认。禁止用旧样本 JSON、夹具授权或 expected 文案运行产品。 |

## 七个所有者的建议边界

| 所有者 | 实际可引用的数据 | Look 交接的单位和判断 |
|---|---|---|
| Camera | camera_variation，9 变量／18 预设 | 焦距、距离、视点、取景、画幅。改变机位与改变动作分开；相机变化若违背指定姿态的可见关系，列冲突并保留原姿态。画幅还影响任务 ratio，要显示衍生差异。 |
| Lighting | lighting，28 变量／36 预设 | 每盏灯的方向、硬度、光色、强度和环境贡献；LIGHT18 中 LS04 是一盏光源。肤色、相机白平衡均不随灯色改写。 |
| ImageQuality | image_quality，56 变量／42 预设 | 传感器、噪声、高光响应、光学扩散；IQ07/IQ11 同含 CS11 冷青与 HI06 高光。锁定背景青灰时可以只建议 HI06；不能把全套 CS11 藏进文字块。 |
| Skin | skin_surface，24 变量／27 预设 | 肤理与体表材料分层。SKIN07 含 TX02 和缎面妆 MK05；已有妆造时可建议肤理，MK05 单列受保护。固有肤色与受光明暗各有来源。 |
| Body | female_body，15 变量／20 预设 | 仅对明确适用的单个人物、已选体型用途提议。多人、角色性别与适用性未知时缺省保留；与旧身材模板的互斥必须预览。 |
| S02 Color | photographic_color，30 组／37 变量／48 色彩预设（PR #14） | 摄影色彩分级、对象关系与用户采用的版本色板。PC_PRE_PHOTO_019 只负责夜间 CCD 配色；PC_PRE_ART_002 只负责 Sugar Rot 配色。设计权重、像素占比、灯光强度各算各的。 |
| S03 ArtStyle | 34 候选变量；D1 r3 的 8 套技法 | 仅媒介、笔触、边线、印版、分区、强度、融合。一主最多两辅，按对象实例／修订／叶区裁决。AS07 的背景网点与墨层可共存；图例仅供查看，采用技法不勾选图例。 |

**跨库冲突以成片语义裁决。** 同一镜头、目标和叶区内，把“物体固有色、光源色、相机白平衡、后期调色”分成独立属性。空间有雾与镜头扩散、光源直闪与高光溢出可以并存；IQ 的 grading_shadow_hue 和 S02 同一暗部调色若冲突，仅用户指定的所有者出词。同义重复只保留一个有来源的贡献。色彩保护跨目标优先于全图调色，不能表达人物例外时阻断全图指令。库模板前后缀、层默认、手写、旧方案、继续创作和 seriesPrompt 都要在两种最终正文中复查；无法可靠剥离的自由文保留原文，先让用户消解矛盾。

## 接入顺序与出口

1. **P0（本 PR）** 锚定源码，运行 dev 编译器和合成冻结探针；提交接口与待测矩阵。
2. **内容准入** #21 三项 P1 与首批场景经独立审查、产品签定。研究方提交版本化卡定义、选项与近邻判据；运行方校验可用所有者、真实选项 ID 和能力清单。未知项报告缺失，草案与匿名导入不给执行权。
3. **后台只读预览** 先接五库与实际工作台上下文，输出 before/after 与拒绝原因。S02／D1 各按独立能力引入；无适配器的场景、妆造、道具提示跳原编辑器，待重新读取后再预览。用合成双窗口跑完竞态、锁与授权用例。
4. **显式采用与回执** 接 draft RPC、跨窗口广播和撤销。验收局部采用、过期预览、重复点击、迟到回执、重启及不可拆旧块。不得代改全局参数默认。
5. **冻结与兼容** 接 makeSnapshot、队列、三通道离线请求构造、作品历史、父图继续创作、备份往返。红线为冻结后语义漂移、未确认附件或未知提交自动重发。
6. **产品验收** 再接工作台可跳过入口，进行八卡同题比较。正式数据、E11 成片、系列连续性和更多卡另行验收。PS、AS 和 S02 的预设分别计数。

**需要产品与内容方收口**：八个优先场景如何调整 PS13 的贴纸语义与真正 CCD 的席位；写实日常／指定服装 Cosplay／多人系列是否独立占位；哪些未实现模块首版只给手动操作。P0 建议保留草案编号历史，先以测试场景覆盖，不提前登记新编号。
