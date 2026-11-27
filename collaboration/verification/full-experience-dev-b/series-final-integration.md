# P07／P08 正式片接线

以 Draft #117 的 `992d87c` 为基线。正式片是用户对同镜已归档候选的选择，受当前评片修订保护。原图、原任务、候选 Creation 和既有锚点保留。操作只修改本地指针和回执，无排程或模型动作。

## 主开发注册

- 在原扩展权限守卫内注册唯一 `series.finalSelection`，将 `m.request` 交给 `seriesFinalRequest(store, m.request)`。登记来自受信扩展界面的操作。Agent、内容页和预览不得提交 `select`。`read`、`check` 无写入，`select` 成功后沿宿主现有广播刷新。
- `src/shared/series-final.ts` 固定共享 DTO。写入沿原 `Store.write`，在既有 meta、图片、资产、作品和任务表的同一事务中重验候选、评片修订和重放键。无 IndexedDB schema 升级。
- `retainsSeriesFinalAsset` 供原永久删除事务的 meta 守卫调用。应保护当前和旧正式片，备份的正式片条目、重放键及依赖闭包交现有存储 owner 接线。接线前不得宣称随备份／恢复保存。正式片换图不写现有锚点；若要改锚点，走另一次明确确认。
- 已归档素材使用原 `Creation.id/assetId/jobId`、`Job.resultIds`、`planId/shotId/planRevision` 和可读取的 Blob。原任务必须已完成且恰好归档一张。刷新取得 `creationVersion`，它绑定 Creation 的归档版本。缺图、逻辑删除、跨镜或回执不一致均拒绝。

## 前端接线

1. 选择作品候选后发送 `{op:'read',planId,shotId,creationId}`。用结果的 `reviewRevision`、`selection`、`candidate` 展示原正式片和待选候选。显示字段缺失时保留未知。
2. 在明确确认定稿或替换后发送 `{op:'select',planId,shotId,creationId,creationVersion,expectedReviewRevision,requestId}`。`requestId` 在一次确认中固定。过期或候选撤回应重新读取并要求新确认。
3. 成功使用 `receipt.selection` 更新显示，用 `previousSelection` 保留追溯。重复请求返回原回执，不重选。回退旧片时重新选择原候选并使用当前修订。收藏、回收、任务完成均不触发该动作。
4. 候选记录可复用 `seriesCandidates` 的同镜原任务校验。正式片写入不复用收藏或生成按钮。跨镜调度、多候选并行、锚点改绑、正式系列导出是独立能力。
5. 通信结果未知时发送 `check`，绑定原 `planId`、`shotId`、`requestId`。它返回原回执或 `null`，后者表示本次尚无可读回执。独立刷新当前正式片供对照，保留同一请求标识，禁止自动重发 `select`。

## 当前验证

`node --import tsx --test tests/series-final.test.ts` 验证真实 Store 事务中的首选、替换、精确回退、两连接争用、同请求幂等、过期、归档冲突、撤回、旧资产/锚点保持。离线本地共享设定文件使用原分镜，只写被选中的已映射列，尊重目标锁和镜号；完整方案库接线仍需 P04/P08 的版本化方案宿主。

用 `node --import tsx collaboration/verification/full-experience-dev-b/verify-workbench.mjs` 验证工作台先生成第 1、3 镜，终态后只拍第 1 镜并实际归档两张同镜图。已入库的共享设定在导入、预览与导出中留有正反证据。注册真实宿主 RPC 后给同一命令追加 `--series-final-rpc`，核对过期 CAS、替换、原回执查询和原数据保持。运行时使用离线合成桥。

并行多候选与跨镜依赖仍未映射。现有 `job.regenerate` 的冻结请求与带 `request.storyboard` 的批量请求在 JobManager 分支不同，不能据现有稳定镜号去重验收并行候选。正式片替换仅改变评片指针，调度与锚点改绑需单独的稳定请求槽和确认。

## 正式片 ZIP 闭包与接线

`src/background/series-final-backup.ts` 提供 `SeriesFinalArchive` sidecar 和可拼进原事务的操作。外层 ZIP 的正式片版本、文件摘要、原资产权利、旧包兼容与入口继续由原备份 owner 管理。

| 步骤 | 函数及约束 |
| --- | --- |
| 全量导出 | `collectSeriesFinalArchive(rows, evidence)` 从既有 meta 取方案评片修订与回执。如果没有正式片，返回 `undefined`，原人卡与模板包不扩范围。`evidence` 用同一批次的 `assets/jobs/creations/imageIds`。在最终写 ZIP 前重读并比对 sidecar，旧片进回收站仍应保存其原字节和历史。 |
| 输入校验 | `validateSeriesFinalArchive(value, evidence)` 校验当前与历史 candidate 的真实资产、字节索引、原 Job、Creation、计划／镜号、归档指纹。按评片代次重放历史，核替换前值、同值请求与当前指针。闭包缺一条历史或候选时拒绝。外层负责 ZIP 字节摘要和大小。 |
| 映射计划 | `seriesFinalRestorePlanIds(archive, policy)` 在组装通用写操作前调用一次。所有同系列的 Job 与 Creation snapshot 使用同一个 `remapSeriesFinalSnapshot(snapshot, planIds)`，别漏掉未选正式片的镜头。`groupId` 由原 Job 复制规则单独重映射。`shotId`、镜序、计划及评片修订保留。若完整草稿仍带原 `planId`，副本不要把它按原号复入现用草稿。 |
| 保留现有 | plan、Job、Creation、Asset 与重放键均保留原 ID。只接受同源的实体、完整候选归档指纹和一致的目标记录。当前目标已改或有同 ID 异内容时整批拒绝，历史不会覆盖目标。原回执可按原号读取。 |
| 另存副本 | 新 `planId` 绑定同一批映射出的新 Job、Creation、Asset 和字节，按实际 remapped Creation 重算 `creationVersion`。副本收据有新请求键，原回执原样保留在 `original`。原 `requestId` 在新计划中查不到，源系列的重放记录继续指向原操作。副本的旧片与当前片同样进入原回收保护。 |
| 统一提交 | `await prepareSeriesFinalRestore(archive, {policy, planIds, remap, projected})` 返回 ops。`projected` 是通用映射后实际要保留／写入的 records。将返回项追加在原候选数据项之后，一次 `Store.write` 检查写后实体、图像可用、收据键与目标修订。失败时应回滚所有写入。 |

主流程待验含空库保留、原库重复保留、同 ID 异候选拒绝、重复另存分域、旧正式片在回收站、删旧收据／Blob／改哈希、目标并发改选及旧格式无 sidecar。验证 `tests/series-final.test.ts` 已通过业务 helper 的正常闭包、原号读取、复制新域、丢旧候选零写及保留历史回收保护；实际 ZIP 读写仍沿资产岗接线验收。
