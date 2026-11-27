# B18｜Series Studio 专业系列创作配置包

阶段为负责人审阅规格。Series Studio 延续「拍一套」，把系列置于工作台全局创作模式。当前只交设计、候选数据和验收，布局比例和专业分类仍为草案。[负责人确认](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795786308338079)

## 工作范围

- 策划系列、维护共享设定、增删复制排序、可选预演、逐镜精修和一致性审核。支持全量、选镜和单镜独立生成及返工。每镜有独立快照、任务、成片与历史，合照分镜板只供人工策划。
- 继续支持静态单主体计划、独立构图和叙事。三镜、六镜、九镜和自定义长度按原宿主容量与通道预算核验。不同镜数可以改目标数量、选用来源镜、手动映射，或让原导演 Agent 拟写衍生映射。视频、自动运镜、完整 ArtDirection 和多主体拍摄沿原范围排除。
- 系列方案进入现有方案库。支持完整保存、模块提取、选择性采用、另存版本与衍生。共享型设定与序列型内容用各自的继承规则。旧方案、旧快照、人物版本、手写值、本次用途和已有锁继续按原语义读写。

[数据、方案与兼容](数据与方案.md) · [轨道、五栏、资产入口及执行](工作台与执行.md) · [一致性与依赖](一致性与依赖.md) · [现有导演的能力与提示词](导演指南.md) · [验收与交付](验收.md)

## 真实宿主核对

实装对照 [0.1.67.4 / 82ec1f7](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)。下列调用均指固定版，已有接口接不过来的能力保留缺口。

| 宿主 | 已核实能力和限制 | Series Studio 规格 |
| --- | --- | --- |
| `App.activeStoryboard/openStoryboard/updateStoryboard/workbenchRequest`、`Storyboard.tsx` | `batch=series` 时读取当前计划；「拍一套」送全计划，编辑器「只拍本镜」附该稳定 ID。已有逐镜编辑和上移、下移、删除。 | 延用这两个路由与同一草稿，顶部轨道替换承载时兼容旧入口。补多选、复制、全局/逐镜上下文及最大化，禁止增第二种派发。 |
| `Continue.requestsForContinuation` 与 `domain.makeSnapshot` | 父作继续创作和局改独立。继续创作具有显式继承参数和场景特效绑定选择。局改指定当前作品底图。 | 历史只读并且从同一父作开始。新镜继续走原 create，局改走原 edit。沿 B08 保存确认后的作品依据。 |
| `AssetDetail` 与 `App.openContinue` | 资产可带作品关系，也可为普通素材。已有作品可在 `Continue` 选择「从这张作品拍一套」。 | 两种资产统一进入同一系列。普通素材不伪造 Creation，已有作品保留历史，方案准备与发送分离。 |
| `storyboard.preview`、`JobManager.storyboardPreview` | 冻结选镜、画幅、有效正文、已勾参考和已采用块；检查本地图像存在。RPC 经 `enqueueCurrent` 走宿主，补做副作用审查后方可复用给纯读 Agent。 | 明确“当前试算”，图像预演另有权限。预览不证明已上传。禁止把浏览动作接到调度或签批准。 |
| `makeStoryboardSnapshots`、`freezeStoryboard` | 可接受非空且不重复的 `storyboardShotIds`，严格使用计划顺序，位置是原计划位置。schema 1 的形状及 200,000 字符容量上限先通过，对选择集再做语义重复和镜头校验。锁定的整组画幅/事实拒绝对应覆盖。 | 复用既有选镜和冻结，新通道另验证容量和按次上限。结构化继承/锁、方案修订映射和逐镜资产/参数公开入口待补。不得把屏幕序号用作身份。 |
| `jobs.createInner/execute/finishInner` | 所选镜各有独立 Job/Snapshot。活动或中断镜先按 `planId + shotId` 命中原任务，跨修订且设置 `forceNew` 仍复用原 jobId 和冻结修订。未命中时，仅普通请求可在仍有活动或中断镜的旧批次中按完整指纹复用非换通道重试的任务。按图准备及上传后提交，分镜只收一张有效图。 | 批次分别显示新建、按稳定镜号复用、按指纹复用和待核对。归档查原 Job、Creation 和同 attempt 逐项证据，任务记录不随草稿变。 |
| `Template`、`Assets/JobDetail/Queue`、`global-agent` | 模板同 ID 存当前修订。作品和任务已有原查看、重试、核对及隐藏，导演 G1–G4 有隔离证据。 | 版本谱系、B08 保存与恢复、B15 检视、B16 可选项目继续走原宿主。系列公共处置经 #115 已有通道，非分类来源仍需适配。 |

## 固定来源和复用口径

| 依据 | 复用事项与证据状态 |
| --- | --- |
| [#56@9cf45836](https://github.com/870090934/yingzuo-studio/tree/9cf45836fdfbe2146e7a310576a52d46c15c6920/collaboration/specifications/portrait-production-modules/v2)、[#59 分镜交付](https://github.com/870090934/yingzuo-studio/pull/59) | 延用分镜共享事实、原姿态/服饰 owner、独立出图、梦核九镜与商业时装六镜。三镜同房间用于接口和回归。 |
| [#74@97a38039](https://github.com/870090934/yingzuo-studio/tree/97a38039cca8e92d614f3f6b02f11b14289300d0/collaboration/verification/night-20261126-A) | v0.1.66 历史本地 30 项、26 满足、4 复现缺口。A16–A19 九镜身份、选镜、重排和未知原号属合成/本地记录。不能证明本轮产品实装、真实供应商或视觉一致性。 |
| [#108@a8570b3e](https://github.com/870090934/yingzuo-studio/tree/a8570b3ee48b8e7f132d216688018af42d15a0e7/collaboration/specifications/n2-p04/v1) | N2M03/04 的稳定坐标、任务内事实、遮挡/出画/未知与移除分开。P04 后置。只有负责人批准相应选项且原宿主实际单键编译时，才可能启用胸针操作。 |
| [#94@fc4d1c45](https://github.com/870090934/yingzuo-studio/tree/fc4d1c458c4377bfa7ef5ae4f2ef3f16246f0ae0/collaboration/specifications/global-creative-agent/2026-11-27/v1)、[#103@81fd564d 固定 G1–G4 复跑索引](https://github.com/870090934/yingzuo-studio/tree/81fd564dfb815d5b5f3ecb886a67d74540bf3383/collaboration/verification/global-agent-g4-offline) | #95–97 确定专业提示词、纯读宿主及界面，#98–99 证明两库事务，#100–101 检验有界逐镜任务，#102 修复焦点，#103 汇总合成备份/回退与旧流程。九镜合成图来自隔离宿主，不能举作商业成片。 |
| [B08 冻结方案预览](../B08-freeze-save/README.md)、[B15 五栏](../B15-workspace/README.md)、[B16 会话和项目](../SESSIONS.md) · [#115 公共处置](../CONTRACT.md) | 保持同一工作台、来源、锁、确认及撤销。项目可选，场景/妆服/姿态/光效 owner 保留，导演无独立任务或持久写入口。 |

## 审阅顺序与待决

先审查旧「拍一套」多选适配、预览纯读副作用与单镜冻结；再审锁和跨镜方案映射、模板持久化、Agent 能力注册；最后才可按原岗位范围分别批准工程与真实成片测试。待负责人决定顶部轨道层级和命名、锁的解锁权限、不同镜数默认映射呈现、预演渠道与上限、底部三个动作的视觉布局、选镜上限与事务失败反馈、系列历史与备份版本、是否启用 P04。规格审阅本身不会派人、注册产品接口、启动工程、收费、安装或迁移。

## 交付回执

固定 PR、SHA、实装对照 SHA、范围与未映射项、实际执行的离线检查及证据、未运行矩阵、最终权限缺口和回退边界。沿 [B 线回执模板](../DELIVERY.md)。
