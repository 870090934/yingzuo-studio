# X 交付回执

| 层次 | 当前证据与状态 |
| --- | --- |
| 已接手 | 已完成旧任务安全断点、治理及完整专项输入阅读，已独立附加 D 盘工作树和固定基线。 |
| 研究核心 | 20 项静态源码证据、两套候选 schema 和合成样例、35＋16 条产品用例登记、全身正侧背及两层锚点／采用方案。 |
| 合成本地证据 | 运行 PowerShell 7.6.9 的 `Test-Json`。26 个结构判据按预期（4 个接受，22 个拒绝）；另 3 个边界样例虽能解析，需后续应用层验证。原包两套 schema 的原始样例也可解析。另以 Node 24.16.0 重跑 v0.1.66 的 domain、requirements、evolink-domain，共 33 项通过。 |
| 整体验收 | X01–X35 与 PE-01–PE-16 的产品路径均为 `NOT_RUN`。这些条目另分列候选 schema 或静态证据。 |
| 基线运行方法 | 读取已经存在且与锁文件版本一致的 tsx、fflate 和 sharp，研究树仅用 `evidence/baseline-resolve.mjs` 限定解析。首次试跑的 Windows URL 和依赖解析问题在验证命令内修复。结果不扩大到 51 个正式产品路径。 |
| 上游收口 | `COMPLETE_RESEARCH`。M #72 固定 `1a42274b1c38973d41b35f1beb02bb4dfd8bdd20` 和 N2 #75 固定 `b64b4f3cd01f5d0bd37691147b3414979561328a` 均已归并。 |
| 部署和视觉 | 研究独立 Draft PR。应用实现、集成、安装、真实模型和图像效果不属于本轮。 |

复现命令为 `pwsh -NoProfile -File collaboration/research/YZ-NIGHT-20261126/X/evidence/validate-fixtures.ps1`。基线回归命令为 `node --import ./collaboration/research/YZ-NIGHT-20261126/X/evidence/baseline-resolve.mjs --import tsx --test tests/domain.test.ts tests/requirements.test.ts tests/evolink-domain.test.ts`，先将 `YZ_X_EXISTING_DEPENDENCIES` 指向已有相同依赖版本的签出目录。冻结 SHA 使用本文件所在提交；另由 Draft PR、[统一原包 PR](https://github.com/870090934/yingzuo-studio/pull/69) 和总控回执记录精确 HEAD。两项固定上游及本次引用结果如下。

| 上游 | 固定证据及范围 | X 更新 |
| --- | --- | --- |
| M | 已归并。区分六库写回配置器与整份配方使用，M13 灯重排复现了实例错锁。[固定差距与样例](https://github.com/870090934/yingzuo-studio/blob/1a42274b1c38973d41b35f1beb02bb4dfd8bdd20/collaboration/research/night-20261126/M/gap_and_decision.md) | `schemeRef`、X19/X24/X25/X27/PE-13/PE-15 已补边界。 |
| N2 | 已归并确认及授权用途、主体侧别、四种证据状态、N2-10 手部冲突和 N2-19 自由身份说明夹带属性复现。[N2 固定事实边界](https://github.com/870090934/yingzuo-studio/blob/b64b4f3cd01f5d0bd37691147b3414979561328a/collaboration/research/YZ-NIGHT-20261126/N2/gap_and_decision.md) | `factSet`、X13–X17、X34、PE-08、PE-11 已补证据边界。 |

无在途命令时保持研究树可恢复。状态区分研究核心、M/N2 接入、产品实现和真实验收。
