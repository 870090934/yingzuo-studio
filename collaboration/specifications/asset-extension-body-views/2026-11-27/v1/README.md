# 资产批首版实施配置 V1

专业库扩展与人物卡独立全身正／侧／背。负责人授权见 [#50 最新事项](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7204843174)。这份提交是工程读包与分项准入依据。总控、主开发和原岗核对后，按单项范围恢复生产代码；其中产品待决项仍需明确放行。

- 实际安装基线为 **0.1.67 / `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`**，分支 `codex/night-selective-20261127`。
- 联合离线证据基线为 [#103](https://github.com/870090934/yingzuo-studio/pull/103) **`81fd564dfb815d5b5f3ecb886a67d74540bf3383`**，运行代码点 `86a52f64ad14c106370b8a600a54294bb88aa116`。GA39–41 及 677 项结果是该点的旧能力证据。生产实施从总控指定的统一候选精确 SHA 起步；先读实际差异，避免平行另做 #103。
- 统一候选和隔离安装按 [#104](https://github.com/870090934/yingzuo-studio/tree/13cbb50f4ebe345750d0721e03565fac52559cbc/collaboration/specifications/first-install-candidate/v1) 的固定指导，工作台以 #103 为开发起点。N2/P04 对照 [#108](https://github.com/870090934/yingzuo-studio/pull/108)，只读协调候选引用和原 owner 边界。
- 来源 [#89 X-EXT](https://github.com/870090934/yingzuo-studio/pull/89)、[#76 X](https://github.com/870090934/yingzuo-studio/pull/76)、[#72 M](https://github.com/870090934/yingzuo-studio/pull/72)、[#84 V1.1](https://github.com/870090934/yingzuo-studio/pull/84) 和 [#75 N2](https://github.com/870090934/yingzuo-studio/pull/75) 各自固定输入列于 [sources.json](sources.json)。

| 文件 | 用途 |
| --- | --- |
| [01 专业规格](01_product_specification.md) | 可实施范围、独立三视、逐张权限、版本和旧卡保护 |
| [02 实际接口映射](02_runtime_mapping.md) | 已有入口、建议增量和 #103 差异 |
| [03 决策与边界](03_decisions.md) | P02／P03／P08 选择及推荐，相关依赖和分项放行条件 |
| [04 岗位执行词](04_owner_instructions.md) | 读包、职责、测试、集成与隔离安装回退 |
| [implementation.json](implementation.json) | 机器可读范围、确切白名单、状态、写入和授权约束 |
| [acceptance.csv](acceptance.csv) | 分项验收、实际动作与预期证据、运行状态及原例追溯 |
| [fixtures](fixtures/) | 三张独立抽象 PNG、逐张哈希与已有库声明样例 |
| [验证脚本](verify-pack.ps1) | 复核固定源、真字段、原 schema 和合成 PNG 解码。运行 `pwsh -NoProfile -File collaboration/specifications/asset-extension-body-views/2026-11-27/v1/verify-pack.ps1` |
| [断点](resume_checkpoint.md) | 独立工作树、原成果、读包及恢复门槛 |

安装候选需实测真实界面、原宿主写入、实际请求边界与副本回退。合成 PNG 只供验证文件、状态、权限及附件选择，真实生成和视觉验收有独立状态。现用覆盖、付费、私人资料外发、不可逆迁移及正式发布仍由负责人单独确认。
