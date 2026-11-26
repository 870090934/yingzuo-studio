# 场景与静态视觉特效显式引用实施包 V1.1

原岗位 A14/A15，沿用 [#74](https://github.com/870090934/yingzuo-studio/pull/74) 与 [#84 V1.1](https://github.com/870090934/yingzuo-studio/pull/84)。[负责人本轮授权](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7204843174)要求推进首版可安装候选。本包供总控、原场景及特效负责人在同一固定提交上核对，通过前只提交规格。

| 文件 | 用途 |
| --- | --- |
| [01_spec.md](01_spec.md) | 产品行为、结构生命周期、锁与历史 |
| [02_contract.json](02_contract.json) | 拟议字段、规则、范围、基线和来源 |
| [03_entrypoints.md](03_entrypoints.md) | .67 实际入口和 #103 联验接点 |
| [04_agent_execution.md](04_agent_execution.md) | 原岗执行词、顺序、职责、交付 |
| [05_acceptance.csv](05_acceptance.csv) | 待验收的实际入口、预期和证据 |

原场景负责人已完成源码只读核对，确认场景角色范围、可见性与删除的区分、逐镜与底图的所有权，并确认无重复实施包。V1.1 纳入总控与场景原岗同版复核后的四项细节：未提交重置与已提交移除、后台唯一采用与 CAS、同源成对继承、离线请求证据边界。

工程基线 v0.1.67 为 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`（远端 `codex/night-selective-20261127`）。[#103 离线联验](https://github.com/870090934/yingzuo-studio/pull/103) 固定 `81fd564dfb815d5b5f3ecb886a67d74540bf3383`，只供对照。旧实施断点位于 `D:/YingzuoStudio/worktrees/yingzuo-visual-effects-v2`，分支 `codex/night-A14-A15-effect-targets`，HEAD `1fb343f3b7f1e7a120f19ea91281453c54169df5`，8 个原改动保留。暂停前的请求捕获在 `D:/YingzuoStudio/cache/yingzuo-a14-a15/capture.json`，保留作历史证据。

本包仅含实施规格。包的固定版本以同一 PR 提交 SHA 为准。生产实现、免费联验、隔离安装和实际成片分别出具证据，验收矩阵初始均为 `NOT_RUN`。本机现用版本、正式发布和收费通道仍由负责人决定。
