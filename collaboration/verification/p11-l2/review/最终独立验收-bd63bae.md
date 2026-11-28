# P11 L2 独立工程复验

**结论：需要返工，G-04 及 AR-P11-08 的并发保护未通过。** G-02 及 AR-P11-07 的本片旧作品引用保护实测通过。普通兼容 ZIP 的无竞争读、导出、保留/另存，以及 v3 正式片与旧读端回退实测通过。L1 混批组合仍待 G-04 阻断关闭。

| 对象 | 固定提交 |
| --- | --- |
| 本轮工程验证提交 | `bd63baeda4b7d544d8bc0cf26389bfdf3471a557` |
| 运行源码 | `ae5a6d2b42d6858eaf67770f39ec3737f43f7440`。与上述验证提交的源码树相同，验证提交仅修改摄影备份测试。 |
| 实施基础 / 批准包 | `0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2` / `2238747f01465797f9586467369bffc606c18eee` |
| 旧 ZIP 读端 | `87329041be1d60fcc1386545abedf6ee3474023f`，独立构建 0.1.67.4。候选和旧读端以 worker/UI 实载摘要区分。 |

## P1 普通 ZIP 恢复覆盖另一连接已提交的作品任务

- 位置为 `src/background/backup.ts:428–436` 的预读与重映射，`:486–521` 的作品关联守卫，以及 `:539–552` 的 Job、Creation 写入。`guardNewSeriesRow` 只有 ZIP 含正式片附加清单时才为 `jobs` 提交前验空。普通 v1/v2 的作品图、归档参考及新作品均有守卫，恢复作品直接引用的 Job 缺相应保护。
- 用合成 ZIP v1/v2 分别运行原 `importBackup` 的 `keep` 和 `copy`。当导入已经计算要写的行、但还未启动写事务时，让真实 Chromium 中另一 IndexedDB 连接先提交 `jobs[l2-job-new]`。该行记录 `local-original-attempt`，恢复的 Creation 亦通过 `jobId` 指向 `l2-job-new`。竞争只发生在 Job 表的这一键。
- 四个组合均返回导入成功，并把另一连接的原尝试覆盖为 `l2-attempt-new`。作品、图像、资产随之提交，v2 还写入分类元数据。ZIP 原字节未变，目标库已变。原始报告的 `passed:true` 表示探针测完，`contractPass:false` 是验收失败。该反例在 `0d276db`、`6e73d25` 与本次 `bd63bae` 分别复现。
- 同一 P1 的已有同号分支也缺复核。隔离 Chromium 预先保存一个不同原尝试但 ID 相同的 Job，v1、v2 的 keep 均保留该 Job，却仍把新恢复的 Creation 连到它。按同样入口用真正匹配的原历史 Job 作对照，两种 ZIP 都正常恢复。已有同号但不是原历史任务的组合应拒绝且目标库零写。[两组匹配与错配对照](evidence-bd63bae/job-provenance.json)
- 预期是在同一持久事务内对本次将恢复作品所依赖的实际 Job 目标 ID 校验占用。包括 copy 最终重映射后的 ID。若有后继占用，返回明确信息并整笔拒绝，保留对方原 Job 和原尝试，七张表、偏好、草稿及原 ZIP 保全。最小修订在原 `Store.write` 绑定本次用到的 Job，按原规则复核已被有意保留的关系。修订后沿相同两连接切点重跑四格，并以无竞争通路确认原包仍可恢复。

[候选同版实测](evidence-bd63bae/independent-race.json) · [可复跑扩展探针](evidence-bd63bae/store-zip-probe.ts) · [0d276db 首验](独立首验-0d276db.md)

## 已核范围

| 项目 | 实际结果 |
| --- | --- |
| G-02 / AR-P11-07 限域 | 基于真实公共 RPC 验证缺字段返回 `ARCHIVED_REFERENCES_UNKNOWN`，null、字符串及非法成员返回 `ARCHIVED_REFERENCES_INVALID`，中文原因可见。历史详情只读呈现未知，原始 IndexedDB 行、图片和任务保留。把合法命中放在错误行之前或之后，四种排列均得到同一对应错误码、七表零差，合法记录及顺序不改写。明确 `[]` 继续其他守卫，有效非空精确保护被引用图片。 |
| G-04 / AR-P11-08 形状和旧读端 | v1/v2 异常形状在导出、inspect、keep/copy 返回对应 `BACKUP_ARCHIVED_REFERENCES_UNKNOWN/INVALID`，源库和目标库未写。Chromium 验证 v1、v2、v3 的正常恢复、旧正式片字节和原收据、copy 原号独立、缺资产/收据/字节及摘要错误。旧程序经原 RPC 正常读入 v1/v2，拒绝 v3，原包与旧库摘要不变。一般冲突路径经过核验，作品关联的普通 Job 竞争见 P1。 |
| 中断与重试 | 在实际 `images.put` 成功后触发 IndexedDB 事务中止。候选公共 RPC 得到「资料库事务中断」，七表及偏好回读不变；用户再次明确导入后成功。版本 `0d276db` 的空错误值已修。 |
| P06 旧档回退 | Chromium 使用同一隔离资料完成旧版→候选→旧版→候选，四金样的原文、未知字段、兼容副本、无 `inputs` 历史及分叉保全。注入中止后副本无写入，正常工作台保留未存正文并显示专用提示。`6e73d25` 首次在该提示断言超时，本次同版复跑通过。 |
| 工程 | 类型检查及完整构建通过，P06/L2 与摄影兼容定向 79/79。全量串行 879/879，零跳过。两份前版的摄影坏包断言失败分别保留。最终版本仍分别验证稳定的导出拒绝和独立输入 ZIP 的读取拒绝。 |

[公共 RPC 证据](evidence-bd63bae/rpc-browser.json) · [P06 四阶段](evidence-bd63bae/p06-s0.json) · [定向 TAP](evidence-bd63bae/targeted.tap) · [构建](evidence-bd63bae/build.log) · [完整串行 TAP](evidence-bd63bae/full.tap.gz) · [0d276db 全量首跑](evidence-0d276db/full.tap.gz) · [6e73d25 全量首跑](evidence-6e73d25/full.tap.gz) · [前版 S0 首跑日志](evidence-6e73d25/p06-s0.log)

两套独立 Chromium 148 制品实载 worker 分别为 `bf7803dbdfd0639bd3aed7a71f5cde9e3246f67002440d8733273e3a71349f84`、`3285f7d8f78deb1dbef3cb0c8a3073c6ea348160a9a7a6e15b2fdfeeb38f2411`。两套浏览器、公共 RPC 与 P06 四阶段均记录零外联和零页面错误。测试使用新建的合成资料与隔离制品。

下一步由开发方修复 P1 后交付新的固定 SHA。复审保留本轮原始失败，以新 SHA 核四格零写、正常读写及 P06，才裁定 L2 准入。本轮产品范围仅 G-02/G-04。AR-P11-07/08 的完整产品结论仍按原矩阵。
