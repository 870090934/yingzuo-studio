# 首版可安装候选｜工作台前端实施附件

状态 **待总控和相关原岗核对**。本附件是主开发统一实施包 `collaboration/specifications/first-install-candidate/v1` 的前端输入，对齐 #104 固定 13cbb50f4ebe345750d0721e03565fac52559cbc。当前变更只含实施规格、结构化配置、岗位执行词、实际入口和验收矩阵。生产代码须在共同固定主包核对后开始。

## 依据与断点

- [负责人范围及隔离权限](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7204843174)。准许开发、免费联验和隔离安装。现用覆盖、收费、私人数据外发、不可逆迁移及发布仍待明确授权。
- 现用工程基线 v0.1.67 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d` 是 [#103 离线联合版](https://github.com/870090934/yingzuo-studio/pull/103) `81fd564dfb815d5b5f3ecb886a67d74540bf3383` 的祖先。#103 已包含 [#102](https://github.com/870090934/yingzuo-studio/pull/102) 的焦点修正，固定 `3905d874f933f1baa572794055b75266bc64b1c9`。正式工作台尚未挂载助手。保留 #103 的 GA39–41、G1–G3 离线证据和原安装回退资料。
- [#72 M](https://github.com/870090934/yingzuo-studio/pull/72) `1a42274b1c38973d41b35f1beb02bb4dfd8bdd20` 保留 LINK-001–010、M01–M14、配置器与草稿差异。独立 M13 [#86](https://github.com/870090934/yingzuo-studio/pull/86) 固定 `864684fb3a0ba9688d6cd820df9672122629c1b7`，集成提交 `a9d786540016101ad805b064baeb49a3254864b2` 是 #103 的祖先。本包复用该修正，按既有定向验收做防回归。
- [#84 V1.1](https://github.com/870090934/yingzuo-studio/pull/84) `91d9edc22c42a516d3371b16f54f6fa386e85cff` 的 `09_decision_register.json` 是 P01/P02 决策来源，区别于 #72 的 P1/P2 缺口编号。
- 独立规格树 `D:/YingzuoStudio/worktrees/yingzuo-global-creative-install-prep`，分支 `codex/global-agent-install-fe-prep`。已核 #102、#72 原工作树干净。统一候选由主开发在 `D:/YingzuoStudio/worktrees/yingzuo-first-install-candidate` 负责。M13 原树保留既有 `extension-id.txt` 构建换行。

## 文件

| 文件 | 用途 |
| --- | --- |
| [前端规格及 P 决策](01_frontend_spec.md) | 工作台行为、授权边界、六库成熟范围 |
| [结构化实施配置](02_frontend_config.json) | 已确认基线、阶段、状态、生产禁项和能力依赖 |
| [实际入口映射](03_actual_entrypoints.md) | 文件、符号、现有通信入口与需要共享契约的部分 |
| [岗位执行词](04_role_prompts.md) | 前端、主开发和复核交接 |
| [验收矩阵](05_acceptance.csv) | 基线、新增目标与独立隔离安装操作的判据 |
