# P11 资产关系与外源 V1 实施分片

本分片固定统一候选中的实际接口，并给出下一轮隔离验收的正反用例。行为基线为 `31351a7de0aeb8652dac9d379c00729428c357ee`，台账基线为 `0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2`。本轮交付为文档、接口候选和合成夹具。表内验收均待对应行为复跑。

## 1. 原专项与统一候选

| 证据 | 可据此确认的事项 |
| --- | --- |
| [#117 原资产／人物联验](https://github.com/870090934/yingzuo-studio/blob/524a95bd122e1f4fc5e513f44b05c621254b97d1/collaboration/verification/full-experience-assets/资产人物联验.md) | 原专线合成 Chromium 验证资产列表、参考单入口、分类权限及实 ZIP 导出和恢复。程序固定 `8943ee714ddf5ef0dd8a028ce1d030c0a8e3c434`，当轮定向 34/34、串行 791/791。该验证专线提交不是统一候选祖先。 |
| [正式片 ZIP 集成](https://github.com/870090934/yingzuo-studio/commit/ca928bff8d7ad63e488d5b72b5aa25b02c46480b) | 主开发集成提交是统一行为基线的祖先。普通资产守卫、分类归档和正式片恢复在统一源码可定位。统一候选还在删除守卫读取 P06 持久草稿的 `sourceId`，并对恢复 Look 草稿递增账本修订。 |
| [#115 分类反推合同](https://github.com/870090934/yingzuo-studio/tree/92c80263e280354f0f4edff02f02c6fe0e065a25/collaboration/specifications/category-reverse-intake/v1) | 分类图、文字、整体各有输出与处置边界。资产关系复用原分类记录、权限、差异、收据和撤销。真实模型报价及生产分类通道仍随 P03 验收。 |
| [统一候选剩余台账](https://github.com/870090934/yingzuo-studio/blob/0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2/collaboration/verification/unified-backend-p06/后端剩余任务台账.csv) | 混批删除保护仍为实现待组合验收。外源逐视角许可、真实字节和原子挂载均有依赖。原矩阵 P11-01 至 04 保持 `NOT_RUN`。 |
| [#116 B17 固定规格](https://github.com/870090934/yingzuo-studio/blob/b1f6fddbe531da146e00e63079f4fd81f483175d/collaboration/specifications/creation-system-b/v1/B17-external-assets/README.md) | 上游 PoseWear 源码固定 `2dbaabc9cbf19521e0b4242af023884d9f8d1694`，标签 v1.4.0。原记录采用源码、目录文字和 HEAD。MIT 针对代码。E001 场景和 H037 发型仍为元数据样本，单张图片的视角、字节及许可均待核。 |

## 2. 已有资产接口

源码与测试锚点按行为基线定位。记录出现时间、可变元数据摘要或字节摘要时，读取方保留各自语义。

| 对象／入口 | 实际读取、写入和拒绝条件 | 代码及定向证据 |
| --- | --- | --- |
| 资产、作品、任务 | `AssetMeta.id` 指向 `assets` 与 `images` 中的同一个本地 ID。普通资产有 `createdAt`、字节以及可选网页来源，缺通用递增版本和逐图授权字段。作品详情按 `Creation.assetId` 核对关联，任务按真实 `jobId` 查询。作品的 `actualReferenceIds` 是归档关系。未记录逐图送达时显示未知。 | `src/shared/types.ts` 中 `AssetMeta`、`Job`、`Creation`，`src/ui/Assets.tsx` 中 `AssetDetail` |
| 普通采集与去重 | `asset.add` 走 `saveSourceAsset`，用输入字节 SHA-256 与实际传入的 `sourceUrl/pageUrl` 字符串对组成索引。仅同源、在用且实存图片可复用。回收项、文件存在性和并发索引均再次检查。导入普通图片与显式写入工作台按原有两步语义。 | `src/background/index.ts` 的 `asset.add` 与 `add`，`src/background/asset-intake.ts`，`tests/asset-intake.test.ts` |
| 浏览、原图、调色 | `asset.get` 可按既有参数取普通原图或缩略图。分类素材需当前来源和 `localPreview`，返回缩略图，读取后复核。普通原图用 `asset.download`，分类原图单独下载及分类 `asset.colorSource` 当前固定拒绝。分类授权归档走独立的 ZIP 路径。 | `src/background/index.ts` 中 `asset.get`、`asset.download`、`asset.colorSource`，`src/background/asset-access.ts`，`tests/asset-access.test.ts` |
| 当前稿参考 | `source` 对应草稿 `sourceId`；`decompose/white` 对应主 ID 与原追加数组；`sketch` 对应单图。应用经原稿 CAS，改变相应输入和加工绑定。旧历史候选通过真实 Creation 或完成 Job 与结果 ID 关联。关闭后迟到普通上传仍可能留在资产库，草稿保持原样。 | `src/ui/App.tsx` 的 `selectSource`、`selectReference`、`selectManualReference`，`src/ui/ReferencePicker.tsx`，`src/ui/preparationReferences.ts` |
| 分类材料、确认与撤销 | 权威材料键由 `outputId+outputRevision` 组成，关联 `outputSetId`、轨道、`callId/attemptId`、来源 ID/修订、内容摘要和权限修订。旧数字 `sourceRevision` 对应来源资产 `createdAt`，哈希字符串对来源实存字节。授权与可用来源独立复核。三动作可独立选择，当前引用按真实目标和版本确认，撤销按收据、原目标和后值判断。模型发送还要 `modelSend`，已归档素材需更新的明确权限。 | `src/background/category-reverse-actions.ts`、`category-reverse-actions-targets.ts`、`category-reverse-runtime.ts`、`jobs.ts`，`tests/category-reverse-actions.test.ts`、`tests/category-reverse-runtime.test.ts` |
| 任务与冻结 | 普通快照和历史继续使用原字段。Look 的附件包含本地资产 ID、来源修订、用途和 `contentSha256`，对实存原图复核摘要。当前许可在出站和重试相关入口再次检查。任务处于待核对时按原号查，资产整理无权创建、取消或重派任务。 | `src/background/look-context.ts`、`look-generation.ts`、`jobs.ts`、`p06-history.ts`，原资产联验与统一候选相应域证据 |
| Agent 资产目录 | `search_assets/read_asset` 依据宿主给定的目录／所选 ID 和目的限制，返回元数据投影。该投影的摘要识别本次元数据视图。当前源码路径没有在这两个分支逐条调用分类 `localPreview` 守卫。新增分类范围或外源目录接入之前，需要证明未获权条目的名称、索引命中和分页均不可发现。 | `src/background/global-agent.ts` 中 `assetSummary` 及两个分支。接线由主开发负责，按验收矩阵 G-01 限域验证。 |
| 人物关系 | `CharacterCard` 的真实卡 ID、主照、原照、已选参考及版本图用于引用和保留。旧已有来源可以按原规则保留，为新人物卡新增分类素材作为原照当前拒绝。外部角色、体态、发型名称仅为目录证据。 | `src/background/character-source-write.ts`、`asset-retention.ts`，`tests/asset-access.test.ts`；人物卡写入由主开发单写。 |

### 混合历史、删除与恢复

1. 收藏、集合、标签、回收和恢复使用 `asset.update`，在 Store 写事务更新最新资产行。已清除的 ID 保持缺失。软删保留资产字节和历史关系。移除当前稿引用仅调用原草稿 CAS，历史和任务继续保留。
2. 永久删除以已回收、普通资产为门槛。原后台 `asset.purge` 复核同一事务的资产行、权威 Look 草稿和快捷输入、已绑定加工输出、人物卡（含旧版本）、Jobs 的快照／结果／依赖、作品关系、分类产物与在途尝试、正式片的当前与历史收据。统一候选的额外 P06 草稿行检查限于 `sourceId`，P06 独立草稿若未来持有额外参考字段，须补真实闭包再准入。
3. 批量永久删除由前端逐 ID 请求，结果逐项记录。受保护、冲突或缺证项目保留。并发恢复、换来源、增加引用应在后写前再读拒绝。已有任务状态、原请求 ID 与产物保持。首审用隔离 Store 证实，旧 Creation 缺 `actualReferenceIds` 时，清理守卫直接调用 `.includes`，即使待删项与该作品无关也抛原生异常，事务无写且保留字节。修订要求在关系闭包校验中保留三态。字段缺失或未定义为未知，永久删除固定返回候选码 `ARCHIVED_REFERENCES_UNKNOWN`（旧作品的归档参考不完整，无法安全清除）。字段在场但为 null、非数组或条目格式不合法时返回 `ARCHIVED_REFERENCES_INVALID`（归档参考格式无效，无法安全清除）。两类拒绝均保留资产、图片、作品、草稿和任务。明确 `[]` 作为已知无归档参考进入其他原守卫；有效非空引用照常保护。历史详情继续按权限只读，无法查实的归档关系展示未知。该拒绝契约和 ZIP G-02 验收是 L1 混批删除与归档的准入条件。
4. 分类材料的目录可见、查看、引用、模型发送、单独下载和 ZIP 权利逐用途判断。软删除、撤销和恢复须区分资产行、目录记录和收据；精确撤销只恢复仍等于本次后值的动作目标。分类元数据和源关系在混批中不得作为同像素普通图合并。

### ZIP 往返和旧档回退

- `backup.export`、`readBackup`、`importBackup` 保持既有 ZIP 宿主。v1 用于普通归档；仅增加许可分类内容时为 v2；全量导出含正式片历史时为 v3，可同时含分类归档。普通选集不附整个正式片计划。每张分类归档图片应先核当前 `archiveExport`；单图分类原图能力独立阻断。
- `keep` 核对目标及闭包，保留当前正式片、旧收据和原重放键。 `copy` 重映射新计划、资产、任务、作品与对应依赖／收据，独立记录副本的重放身份。原 ZIP 字节、任务原号和权利证据保留为历史。恢复分类档不会授予可用的当前发送或导出许可。
- 缺归档参考字段的旧 ZIP 在 `readBackup` 预检给候选码 `BACKUP_ARCHIVED_REFERENCES_UNKNOWN`，格式错误的字段给 `BACKUP_ARCHIVED_REFERENCES_INVALID`。当前 `backup.ts` 在校验和重映射分别直接 `.forEach`／`.map`；改进目标是类型化预检，任何 `keep/copy` 在持久写之前一致拒绝。本机旧库导出遇相同形状时应给对应原因，不产出可导入 ZIP。保留输入 ZIP 原件、字节、摘要，及目标库的表、图片、草稿、偏好、收据和版本；不得默认填成 `[]`，不得部分导入或覆盖。字段明确为 `[]` 且闭包完好的旧 ZIP 可按原版本读回并完成 keep/copy；有效非空列表按目标 ID 映射，缺实际引用仍按既有闭包拒绝。
- 错版本、缺老收据、假图、改字节及目标并发抢占用事务零写验收。回退先核原 ZIP 摘要及读端支持版本，在隔离副本选择已知有效、与旧读端相符的 v1/v2；原 v3 和未知字段原包分别保留。只保有不可兼容原档时，隔离只读审阅可证字段，回退写入保持关闭。禁止降写 v3、补造归档引用或覆盖运行资料。Look 草稿恢复只在明确选择时写，采用新版本。锚点见 `src/background/backup.ts` 的 `validateManifest/readBackup/importBackup`、`category-reverse-actions-backup.ts`、`series-final-backup.ts` 及同名测试。

## 3. 外源 V1 判定和原子挂载

[外源接口与单写边界](外源接口与切片.md) 记录与固定 B17 的映射、未来宿主分工、逐视角证据和可采用范围。[候选接口](external-asset.schema.json) 仅用于包内核对。[正反矩阵](acceptance.csv) 分开记录统一源码、原专线回执及未验项。[合成夹具](fixtures.json) 的 PNG 为程序合成，地址只用于拒绝输入用例，交付不访问外网或读取个人资产。
