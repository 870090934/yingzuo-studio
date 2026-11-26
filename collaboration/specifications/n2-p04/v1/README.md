# 映作 N2 角色事实与逐镜控制实施配置包

| 项目 | 固定依据 |
| --- | --- |
| 原岗位与任务 | 服装与配饰 · YZ-NIGHT-20261126 N2 · P04 |
| 当前阶段 | `IMPLEMENTATION_PACKAGE_FOR_OWNER_REVIEW`。产品 P04 待决定，生产改动尚未开始 |
| .67 实装对照 | `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`，`codex/night-selective-20261127`。只读本机 manifest 为 0.1.67 |
| 离线联合对照 | #103 `81fd564dfb815d5b5f3ecb886a67d74540bf3383`，运行代码 `86a52f64ad14c106370b8a600a54294bb88aa116`。该证据范围含隔离浏览器与合成备份，真实通道与成片尚未验收 |
| 统一候选规格对照 | #104 `13cbb50f4ebe345750d0721e03565fac52559cbc`。固定树在 #103 之上只增加统一候选指导，未改 N2 宿主映射 |
| 独立规格树 | `D:/YingzuoStudio/worktrees/yingzuo-n2-p04-spec`，`codex/n2-p04-implementation-spec` |
| 原断点 | #75 `b64b4f3cd01f5d0bd37691147b3414979561328a`。旧 N2-10 `babd0f857e25b749d4241e817fde6f4682fbd501` 保留未暂存行尾差异，作为历史证据封存 |
| 授权 | [#50 / 7204843174](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7204843174) · [#84 V1.1](https://github.com/870090934/yingzuo-studio/tree/91d9edc22c42a516d3371b16f54f6fa386e85cff/collaboration/specifications/night-implementation/2026-11-27/v1) |

- [专业规格与 P04 决策](01_spec.md)
- [候选结构](02_contract.schema.json) · [合成数据与对照](03_examples.synthetic.json) · [宿主映射](04_runtime_mapping.json)
- [验收矩阵](05_acceptance.csv) · [给原岗的执行词与先后顺序](06_owner_execution.md) · [依赖、兼容与回退](07_compatibility.md)

首版推荐仅做**关联现有角色和分镜的任务内手动确认、逐镜标注及单键预览**。角色事实、可见性与明确移除有各自的数据和授权。现有程序校验继续负责锁、真实引用、版本和事务。候选结构不进入产品注册、备份或提示词，直到总控与原岗完成固定包核对、负责人选定 P04，并按项批准实施。先按当前批准的字段与操作开发，测试矩阵中的 `NOT_RUN` 保留至获得对应证据。

证据链 [N2 #75](https://github.com/870090934/yingzuo-studio/tree/b64b4f3cd01f5d0bd37691147b3414979561328a/collaboration/research/YZ-NIGHT-20261126/N2) · [X #76](https://github.com/870090934/yingzuo-studio/tree/9d91384d71f63654e3a3b76e92fd40abb9f998ae/collaboration/research/YZ-NIGHT-20261126/X) · [X-EXT #89](https://github.com/870090934/yingzuo-studio/pull/89) · [#103](https://github.com/870090934/yingzuo-studio/pull/103)

## 本包结构核对

PowerShell 7 的 `Test-Json -SchemaFile 02_contract.schema.json` 接受 03 中的合成正例。更改观察状态为 `removed`、移除可见依据、将胸针映射为随身道具的移除选项、把确认标记设为 false，四个结构反例均被拒绝。静态对应 10 条映射、24 条矩阵项与两个固定版本的真实服饰字段和选项。产品交互、逐镜输出、工作台、备份和安装尚未执行。
