# P04 固定缺口与联验入口

规格 #116 `d94f389099186983d5a1be1bc0cc0d679adc3f9b`，工程 #117 `d97c7c0a4450421746eac7e468b14b0a3d764830`。原 797／797 是该基线证据。保留 P08 已入库的冻结快照与候选回执。

## 真接口

| 场景 | 实际宿主 | 本轮边界 |
| --- | --- | --- |
| 读源、混合和差异 | `templates` 精确 ID/修订、`meta` 的 `lookDraftId` 与 `parameter-library:owner`，原 owner 的 `recoverChoice/effective` | 同一 readonly 事务。已采用草稿、编辑器当前值、保存的方案及旧冻结各自呈现。全局和稳定灯实例。无未知强度，不触碰模型。 |
| 同一基线的两入口采用 | `installed-agent` 的 `agent.open/preview/confirm/check` 和原双入口，`global-agent-g2` | 只接受原已支持四字段。描述只给精确候选、来源版本及 `excluded`；需要独立进入原受信确认。未知结果查原号。 |
| 原回执撤销 | `agent.undoPreview/undoConfirm/undoCheck` | 只恢复原事务涉及的值与代次。后续草稿或 owner 变更后拒绝，保持手写及后续编辑。 |
| 保存 | 原 `template.save` / `Template.photography` 与 `validatePhotography` | 可准备结构化单 owner 另存草稿。当前宿主仍持有真正保存、版本及权利。新建缺可查询的操作回执，未知结果不得自动重试。不可将旧成片冻结改为新方案或把多来源写冒充单事务。 |
| 关联和媒介 | `scenePoseIssue`、`effectSceneIssue`、`art-style/recipe` | 可解释当前实际绑定；关联建议仍为只读，ArtStyle 保留原主辅、范围和属性裁决。无明确字段能力时给定位提示。 |
| 跨 owner 或跨草稿 | P04 无独立多来源联合提交接口，G2 受限为已绑定原模板及事务 | 多 owner/跨镜仅预览；多个来源的选择未被同一固定源方案覆盖时只预览。 |

## 原编号正反验收

| 编号 | 正例 | 反例 |
| --- | --- | --- |
| P04-01 / B11-03 | 读取已采用值，纯函数同序，保留旧冻结并核对零写 | 缺权威草稿、旧版灯实例无 ID、未知值保持未知。 |
| P04-02 / B03-01/02/03 / B11-01/02 | 主辅同键同值合组；以实例 ID 区分两盏同名灯；当前／拟改分别显示 | 同键异值先择一，锁和用户手写保护优先；任意强度、已过期来源、未知 owner 不可提交。 |
| P04-03 / B04-01 / B05-02 / B06-01 | 只选有效条目，跳回确证的 owner；独立比较不改变状态 | 同案跨 owner、跨镜或不能固定到同一来源保持只读，原权威确认遇跨窗修订拒绝。 |
| P04-04 / B11-04 | 结构化方案保存接口就绪后走原模板；现有采用／撤销走已验证的 G2 回执 | 过期预览、重放、后续动作、旧作品缺字段、重复另存风险均分开证据；保存草稿预览本身零写。 |

主开发负责共享入口注册和合流。本岗仅提供纯业务、可接类型、现有宿主适配和证据。前端保持原树及视觉实现。

## 接线 DTO 与状态

- `src/shared/professional-mix.ts` 导出 `professionalMixReviewOperation`、`ProfessionalMixRequest`、`ProfessionalMixReadback`、`professionalMixRows`、`professionalMixExclusions` 和 `assertProfessionalMixPreview`。
- 独立工作台入口在原受信宿主登记 `professionalMix.review`，调用 `readProfessionalMix(store, m.request, allowedOwners)`。允许范围由宿主提供。四条映射为镜头的 `aspect_ratio/focal_length` 和光影的 `CR`、带稳定实例 ID 的 `LH`。
- `status` 为 `available/same/locked/conflict/unknown/unmapped/manual`。选项给出来源 ID、版本与主辅角色。缺失值保留未知，无强度映射跳过该贡献。用 `professionalMixRows` 切换全部、已配置和差异。关联建议只引用当前已采用的场景物件关系。
- `handoff` 仅涵盖同一现存方案修订、单 owner、未锁、已明选的字段。用它打开原 `agent.open`，对原计划算排除集，再经原 `agent.preview`。显示确认前比较草稿 `creationKey`、代次、owner 代次和逐键现值。新确认拒绝缺 `creationKey` 的原预览。旧收据的只读兼容沿原路径。确认、查询和撤销使用同一原会话和操作号。
- 可生成附带精确选项及原参数库编译正文的 `draftForSave`，来源 ID 与修订记录在方案说明。用原 `template.save` 保存需单独用户动作。现有新建方式缺持续幂等键及查询回执，不能在网络结果未知后自动重发。本轮不注册新写入口。

## 复验

- `node --import tsx --test tests/professional-mix.test.ts` 使用真实 Store 与原 `createInstalledAgent`。覆盖同源去重、草稿／owner 修订变化、另一窗口过期、锁、手写、原回执和撤销。
- `node --import tsx collaboration/verification/full-experience-dev-b/verify-professional-mix.mjs` 使用真实独立 Chromium 和原 IndexedDB。需要从本固定点运行 `npm run build`，并设置 `PLAYWRIGHT_CORE`、`CHROMIUM_PATH`、`TEST_SOURCE_SHA`。默认只在隔离副本中注册只读混合适配。保存、受信采用、幂等和撤销使用原实装路由。主开发登记新入口后，追加 `--registered` 复验无注入模式。
