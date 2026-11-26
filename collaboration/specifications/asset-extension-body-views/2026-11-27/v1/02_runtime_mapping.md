# 实际入口及增量映射

路径以 .67 固定源码为准。对照 #103 时，表中的新入口均属待开发。两条线按共享文件拆提交，并事先由主开发核对统一候选 SHA。

| 事项 | 现有入口与实际标识 | 本批增量与证据 |
| --- | --- | --- |
| 注册、读取和普通导入 | `src/shared/parameter-catalog.ts` 的 `photographyLibraries/builtinLibraries/workspaceParameterLibraries`，`src/shared/configurator.ts` 的 `readLibrary/validateChoice/preview`，`src/ui/VerticalConfigurator.tsx` 的 `importFile`，`ParameterDataEditor.tsx` | A1 只在当前已打开配置器内从其已载入的记录取不可变副本。原 JSON 整库导入接受整套定义，不能兼作声明包预检。原手动新增／删除／保存照常。 |
| 读取副作用 | `src/background/parameter-upgrade.ts:listParameterLibraries` 会用 `readwrite` 初始化或升级定义，`parameters.list` 调用它；`src/background/look-write.ts:LookWriter.open/inspect` 也有账本或审批副作用 | A1 预检独立执行纯函数，不额外触发这些入口、`updateAt`、`persist`、`onApply` 或工作台任务操作。预检零写入的采样起点在原配置器完成初始化以后。需后端复核时使用现有副本或隔离的只读查询，经主开发验收。 |
| 原定义和版本 | `src/background/look-owners.ts:digest` 以稳定序列化 `draftSignature` 后求 SHA-256；`readOwners` 仍只登记摄影六库。配置器原记录有 `SavedParameters.version`，库定义为 `Library.version`。 | 区分整库定义摘要、包语义版本、配置器 CAS 版本和模板版本。A1 可复用相同摘要算法校验实际单库，不借此扩大 Look owner。用 #89 固定摘要作正对照；安装后的真实自定义摘要必须重新读取，示例不得覆盖。 |
| 锁、保存和生图分层 | `parameter-locks.ts:retainLockedFields`，`VerticalConfigurator.tsx:pick/persist`；`background/index.ts:parameters.save` 比较记录版本，`parameters.applyChoices` 是六库事务入口。 | 对确认载入的一条 A1 预设，依据已捕获的 owner/version + 摘要 + 当前 Choice／锁构造差异和要保存的同一配置器记录。原保留锁算法必须先用。序列化保存后以捕获的 version 调一次现有 `parameters.save`，不动态替换为更新后的 version；晚到 UI 响应仅更新本会话对应 owner。已有的工作台应用由原 `App.tsx` + `draft.save` 路径另行触发。 |
| 妆造、姿态和源语义 | `makeup-styling.ts:chooseMakeupPreset`；`pose-expression.ts:previewPose/pickPosePreset/poseLockIssue`；`scene-styling.ts` 负责实际接触对象 | 妆容和发型按当前范围经 owner 编译，面形、基底肤色、肤质锁和身份从原路径取值。姿态从实际 `App` context 取源和保留设置，切换接触控制器时处理现有依赖与旧目标，不从包文本推断真实实例。无法在当前入口提供 context 的姿态记录可读不可载入。 |
| 历史摄影方案 | `Template.photography`、`template.save`、`Templates.tsx`、`photography-registry.ts:checkModule` | M 三种宿主继续独立。现有可证当前模板 `id/version/digest` 可以在 A1 内显示解析结果，旧修订不可检出时只读缺失。无通用跨模板写入、自动设默认或通用恢复新记录。P02 与 M 共同决定。 |
| 人物卡入口 | `src/ui/Characters.tsx`、`src/ui/common.tsx:ImagePicker`、`src/shared/types.ts:CardVersion/CharacterCard/IdentitySnapshot`、`domain.ts:identitySnapshot/cardSnapshot`、`defaults.ts:CHARACTER_RECIPE` | B1 新本地草稿子组件读取已选保存卡，不调用卡写 RPC，独立显示三槽。本机选档重用 UI，图片 I/O 和确认均在内存。接受旧卡未定义选择；沿原选择语义读取，明确空选不给自动人物依据。 |
| 本机图片及删除 | `background/images.ts:makeAsset/MAX_IMAGE_BYTES`，`background/index.ts:asset.add/asset.get/asset.purge/card.trash`，`Store` 事务 | `asset.add(setDraft=false)` 仍可能写资料库，B1 使用独立安全解码／哈希。B2 批准后才将确定资产引用接入同事务与 `asset.purge` 保护。异步响应还需卡 ID、草稿修订和槽位签名。 |
| 实际请求及旧数据 | `src/shared/types.ts:GenerationInputs/Snapshot`、`src/shared/domain.ts:snapshotReferences`、`src/background/jobs.ts`、`Continue.tsx`、`src/background/backup.ts` | B1 无新附件清单、Job 或备份字段；全面回归原身份和历史。B2 需实际附件分组、逐图授权、备份闭包和收据；无权限时不调用。旧卡、面部三联、继续创作、局改和旧任务重试沿现有路径。 |
| #103 联合差异 | #103 相对 .67 在上述共享任务路径有 `jobs.ts` 的新 `createBoundShots` 和事务入队能力；本批用到的卡类型、身份编译、配置器和备份源码在两固定点间未改。 | 任务联调需在同一候选复核旧 GA39–41。本批不借 Agent 扩大图片读取或触发队列。B2 在受批准的原任务链上改，主开发协调 G3 新入队代码并控制引用权限。 |

A1 预检无新 runtime RPC；B1 无新持久化 RPC。未来 B2 的附属资源及权限存取接口必须另外写入配置，由主开发和人物卡 owner 核实权限和 CAS 后再注册。Chrome 内存 UI 在非测试环境仍须按计划开关控制，隔离样例须通过真实界面读取而非测试接口注入。
