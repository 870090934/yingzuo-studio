# DEV-B · P04／P08 开工回执

2026-11-27（UTC+8）。当前无负载冲突。独立树 `D:/YingzuoStudio/worktrees/yingzuo-dev-b-p04-p08`，分支 `codex/dev-b-p04-p08`，从 #115 `8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560` 建立，复用 #116 `d94f389` 中 B08、B11、B18，原工程断点 `ca5e9e78` 保持干净。按统一目录落可独立挑入的 [P04](P04/README.md)、[P08](P08/README.md) 和 [复跑证据](../../verification/full-experience-dev-b/README.md)。[负责人授权](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795793737349859) · [总控唯一登记](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7222299590) · [总控包索引](https://github.com/870090934/yingzuo-studio/blob/9ad0c8eca010615ee2709c51d2de576bf74185d5/collaboration/experience/PACKAGES.md)

## 实际开工点

- P04 已完成 B08/B11 隔离审阅样件。B08 调用实际 Store 的只读读面，验证归档、缺项、撤权、正文改动过期。可信原 attempt 的位置匹配为合成正反例。B11 纯比较验证三视图、同案顺序、锁、缺项、重复键保守冲突和修订过期。无功能注册、账本、写入口、模型或批准。
- P08 已跑同一九镜计划的非连续选镜真实编译，本地素材和现有作品分别验证源/父作，且验证整槽省略。原三镜队列的独立派发、保存、原号核对跑过既有隔离回归。资产入口的新导航、同一候选的真实 Chromium 接线、跨镜成片依赖及逐图外部槽位均待。
- 交付文件限定 `collaboration/experience/dev-b/` 和 `collaboration/verification/full-experience-dev-b/`。主开发持冻结、共享 RPC 和调度；A 持写事务、权限、回执和撤销；原分镜规格岗持系列定义；前端持原入口及承载。总控登记当前尚未放行 P04/P08 产品接线，现阶段为固定包和实证审阅。
- 基线类型通过。既有定向 20/20，用时 1.63 秒。新样件严格类型检查通过，6/6，用时约 0.52 秒。#115 独立树串行全量 746/746，用时 163.52 秒。测试计时是复跑成本，不能推导产品总工期。

## 首批可凭证的估时

| 经准入后的实施段 | 工作量估计及依据 | 开始条件 |
| --- | --- | --- |
| P04 B08/B11 接原宿主并锁定最小范围 | DEV-B 0.5–1 工日。已有 6 项样件，剩精确宿主授权、两入口同案、浏览零副作用和过期实测。另留主开发、前端合测 0.5–1 工日。 | 先核谁供作品/方案 scope、是否沿原只读读面，以及两块独占文件边界。若无不可变原 attempt，首版沿未知值验收。 |
| P08 资产/作品进入准备态及多选冻结 | DEV-B 与前端联动 1–2 工日。原分镜定向已覆独立执行和未知核对，需验证两条资产入口、回焦、同计划稳定镜号、多选和编译，最后跑原号回归。 | 依赖 P04 的冻结投影和主开发确认实际入口参数。现有整槽限制保持明示。 |
| P08 依赖、锚点与正式片 | 暂无可靠工期。跨镜成片依赖、冻结版本、原子保存和回执都还需要现有宿主能力签收，不能从原加工依赖的测试推算。 | 主开发与资产岗核调度、逐图授权、CAS／备份和能力，确定单镜候选和依赖再估。 |

艺术岗另估四包各取一正一反的人工专业复核合计 1–2 小时，以收到可运行候选为条件。产品运行及真人成片、远端成本、现用安装、发布和迁移的授权沿既有登记。[艺术固定对照](https://github.com/870090934/yingzuo-studio/blob/2becb1ebe66aa2cf99b078b75661eadbef473860/collaboration/experience/professional/四包专业接入对照.md)

## 资产岗交叉依赖

资产／人物分包已固定在 `8b1fdd0d8d08ae80425f7114be51409f4336acfa`。整包索引可引用此提交下的三个条目，验收沿原资产岗的 `AR-` 编号。DEV-B 继续使用 B08/B11 与 B18 编号。[P03 分类处置](https://github.com/870090934/yingzuo-studio/blob/8b1fdd0d8d08ae80425f7114be51409f4336acfa/collaboration/experience/assets/P03.md) · [P10 人物卡](https://github.com/870090934/yingzuo-studio/blob/8b1fdd0d8d08ae80425f7114be51409f4336acfa/collaboration/experience/assets/P10.md) · [P11 资产与外源](https://github.com/870090934/yingzuo-studio/blob/8b1fdd0d8d08ae80425f7114be51409f4336acfa/collaboration/experience/assets/P11.md) · [AR 验收矩阵](https://github.com/870090934/yingzuo-studio/blob/8b1fdd0d8d08ae80425f7114be51409f4336acfa/collaboration/experience/assets/acceptance.csv)

固定原型文件的 SHA-256 与资产岗 Chromium 148 记录一致。记录涵盖 390／1440 像素、深浅主题四组，外部请求与页面错误均为零。固定矩阵 32 项均为 `NOT_RUN`，包括 P03 十项、P10 十项、P11 十二项。资格、逐图媒体数据、正式通道和任何产品点击均取各自的工程证据。

## 统一规格 b38c2b4 回签

B08、B11、P08 的既有隔离证据已对照统一规格。P08 的新补测用真实 JobManager 覆盖活动及中断镜在修订变化、重排和 forceNew 后返回旧任务，以及同组终态镜的指纹复用。新样件 7/7；全部结果只作隔离证据。共同准入缺口为可信作品／配置授权入口、同一候选两入口的纯差异实测、原 attempt 的逐附件证据及 P02/P07/P11 的实际接线。在述边界内可先评审只读切片。外发、并行流、锚点及正式片分别核准。[统一规格](https://github.com/870090934/yingzuo-studio/tree/b38c2b462de24feef23c8db26ff7324179468fae/collaboration/experience/spec) · [续审证据](../../verification/full-experience-dev-b/README.md#b38c2b4-续审复跑)
