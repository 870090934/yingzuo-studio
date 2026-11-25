# D1 离线重放数据契约

适用 `d1-647074d-r3` 的[内容库](art-style-library-d1.json)与[重放夹具](replay-fixtures-d1.json)。两份 JSON 的 `schemaVersion: 2` 用于此交接格式。生产导入、正式选项登记和运行时权限以 [S03 V2](../S03-V2-设计规范.md) 为准。

## 装载与来源

1. 固定检查包类型、库版本、基线 SHA 和用例 ID。从 `cases` 取场景副本，按照 `runnerContract.executionOrder` 逐例运行，实例、当前授权、会话状态和模拟储存均在新用例开始时重置。T01 先运行。
2. 用 `entry.kind` 选择表。`library` 查内容库正式预设。`fixture` 仅查夹具内 `fixturePresets`。二者均要求填入已存在的 `presetId`、`presetRevision`、`libraryVersion`。虚拟来源还要求用例、层、目标和内联选择完全匹配。虚拟来源不能在库中注册或被其他用例引用。
3. `initialSelections` 是已经投影到用例的候选全集。每行引用当前用例的 `entryId`、该来源允许的 `optionId` 与已绑定目标。对正式预设，允许从其默认选择或可编辑列表取值。对虚拟预设，只接受定义中的内联选择。缺失、未知、重复或额外的虚拟贡献都拒绝装载。辅助项按这里列出的键贡献属性。
4. 根据实际对象解析叶区，以 `(owner, instanceId, leafRegionId, property)` 为裁决键。目标失效、规则冲突和选项越权分别给出对应状态。只读基础媒介可用于显示与保留已有值。只有当前绑定和记录允许的选项成为候选。

| 虚拟来源 | 可引用用例与层 | 完整贡献 |
| --- | --- | --- |
| `editorial-portrait-fixture@fixture-r1` | T01 主项 | A 的 `V04.photography` 保留值。背景摄影底由场景提供具名的 B/base-photo。 |
| `AS44-fixture@fixture-r1` | T08 辅项 | B/outer-edge 的 `V13.frayed-paper-edge`，对应唯一 `edgeHardness` 键。 |

## 操作输入校验

每个主线步骤是 `{id, operation, expected}`，可另含 `assertionProbes`。`id` 在用例内唯一。`operation.type` 是唯一分派键，其他输入字段按 `operationContracts[type].input` 的必需项和可选项检查，额外字段、未知类型、类型错误或未知及跨用例引用返回加载诊断 `invalid-fixture-input`。该诊断终止用例且零操作、零持久化、零传输。能解析且已登记于当前用例的事件，需继续检查签发记录和当前输入。授权匹配失败属于操作结果 `blocked`，预期状态与提示词均留在断言层。

| 类型 | 输入和校验 |
| --- | --- |
| `TargetRef`、`StableTargetId` | 目标引用支持当前对象别名、稳定对象 ID、`targetAliases` 中的叶区别名、稳定叶区及格位。复合选择符 `scene-bound-targets` 展开为 `requiredBindings` 所列当前修订对象。根对象使用 `defaultLeafByTarget` 的叶区或该选项定义的人物根作用域。稳定对象 ID 的输入直接匹配 `scene.targets[].ref`。 |
| `PersonRevisionRef`、`PersonLeafRef` | 分别为 `person-id@revision`、`person-id@revision/leaf`。按当前角色实例和修订核验，替换目的实例须在 `replacementTargets`，已授权叶区与待扩区分开判断。 |
| `GridCellRef`、`LayerOperands` | 格位为 `gridId/cellId`，须在版面网格中登记。操作数是 `{base, overlay}` 或 `{upperLayer, lowerLayer}`，二者为互斥形状。值须引用目标的两个不同具名层及其媒介。解析只读其具名角色。 |
| `EntryId`、`OptionId`、`PropertyId`、`ScreenTraceId` | 分别取当前条目、专业选项表、该表的属性、两个 V25 丝印圆点选项之一。手工切值须在相关预设候选内。网点探针先显式建立副本投影，再绑定目标。 |
| `FusionMode`、`Winner[]` | 融合模式取 `by-target`、`process-overlay` 或 `property-borrow`。每个归属记录为 `{target, property, entryId}`，键唯一，条目须对该键提供当前候选。 |
| `TrustedEventId`、`DraftRevision` | 先查 `scene.trustedEvents`、`scene.draftRevisions`，核验存在性及当前用例。事件类型、签发方、对象或格位、完整修订及撤回状态由执行期核验。撤权通过确认 ID 指向同一上下文的原批准。 |
| `CharacterRevisionFixtureId` | 查 `scene.characterRevisionFixtures`，目标实例和实例修订固定，副本仅切换其独立的人物卡修订。 |
| `ContextControlId`、`UntrustedSource`、`UntrustedMirrorPayload` | 供负向装载探针。控制 ID 查 `contextControls`。来源取 `import` 或 `art-style-selection`。负载分别为 `{target, attemptedOperation}` 或 `{target, requestedText}`。字段保留用于诊断，无法建立外部许可。 |
| `AssetRef`、`ArchiveRef` | 查 `scene.sourceRefs` 和 `scene.archiveFixtures`。归档入口须匹配用例及快照类型。源图记录仅用于生成计划断言。 |
| `HalftoneScenario` | `without-person` 移除人物、保护语与其关系。 `person-present-target-not-adjacent` 保留场景人物，只把丝印重新投影到无当前邻接的指定物件面。 |
| 余下标量与数组 | `Disabled` 固定为 `disabled`，`Graphite` 固定为 `graphite`，`True` 固定为布尔真。`ExactText` 在形状层要求非空字符串，在执行期与有效批准逐字匹配。 `Revision` 对照对象修订。`PriorStepId` 须是先前主线检查点。`BranchId`、`RequestId` 与 `string` 为非空字符串。`[]` 按元素类型逐项核验。 |

## 权限与提示词

- `options` 只含 ArtStyle 的专业选项。`contextControls` 的 V10 和 V28 来自人物或创作上下文，用作只读显示或本次收紧。将外部控制作为候选、覆盖或普通导入值提交时，严格加载器拒绝。用例中的负向探针保留该尝试以断言拒绝及零副作用。
- `trustedEvents` 是离线模拟签发方记录，驱动以事件 ID 和完整修订绑定注入。普通操作传入的文案、对象或批准标记只用于比对。导入、归档和重启不会从历史恢复当前批准。人物授权撤回后残留石墨选择继续等待确认。文案授权撤回后残留并置选择解析为无新增文字，批准的逐字文本和格位都从提示词中消失。
- AS31 的 `V05.graphite`、`V23.form-hatch`、`V23.parallel-hatch` 和 `V26.visible-paper-tooth` 各自声明同一授权要求。按最终选中属性逐键比较当前草稿修订、人物实例、实例修订、人物卡修订、叶区与 `graphite` 操作。单键融合、导入及恢复后的候选，两个渲染模式和实际应用均需满足该要求。卡修订的变更可以发生在实例及实例修订都相同的情况下。
- AS07 的摄影是已有摄影人物的固定保留值，独立显示有效媒介。`V04.screenprint` 只接受绑定明确的非人物叶区，而且该条目须赢得基础媒介。T01 的叠加由具名摄影底和 V05 丝印墨层结算，V25 只写网点。
- 只有当前印刷叶区和受保护人物轮廓具有可信、可分离的邻接关系，才在同一次裁决里向两个渲染模式注入 `protected-person-adjacency`。缺席或明确不邻接时省略该句。不安全、未能区分的边界停在预览。人物的一般保护与这条网点边界条件分开裁决。

## 操作状态与结果

每个操作的 `outputStates` 指定可断言的状态，`runnerContract.expectedByState` 给出该状态的必需字段。实际结果同时记录 `alwaysObserve`。预览成功时都从同一有效属性、目标与授权状态分别渲染完整和精简文本。`effectiveKeyAssertions` 检查必要属性，`excludedOrAbsent` 检查语义禁项。声明 `conditionalPromptRuleIds` 时精确比较当前实际生效规则集合。失败时完整和精简正文均为空，写入、上传和提交计数为零。

| 操作效果 | 主线和失败处置 |
| --- | --- |
| `read-only` | 检查前后预览、许可、草稿和来源相等。负向加载失败以后仍可继续当前主线。 |
| `preview-session` | 可调整预览输入。真实草稿不写入。明确要求保留拒绝、未绑定或待选择的用例继续显示相应状态，禁止应用。 |
| `isolated` | 复制预览、许可及模拟储存，运行并记录结果后无条件恢复主线，`restoreMainState` 必须为真。撤权探针在副本确认真实会话结果应停止或降级，主线继续测试后续转换。 |
| `trusted-fixture-event` | 仅匹配已登记且仍有效的合成授权事件时可更新模拟上下文。已撤回返回 `blocked / trusted-event-revoked`，其他有效输入的上下文失配返回 `blocked / trusted-event-context-mismatch`。先判撤回，再判匹配。拒绝时批准状态和批准记录、会话、草稿、任务快照逐项相等，应用、写入、上传、提交、核对均为零。 |
| `synthetic-commit` | 仅修改用例专有模拟存储。重复确认以同一请求 ID 返回同一回执。撤销仅比较当次写后版本并还原相应风格块。默认检测写入次数及手写原文。 |

隔离断言使用主操作的输入副本（`before-step`）、输出副本（`after-step`）或隔离主操作恢复前的副本（`isolated-after-step`）。各探针独立复制对应检查点，按同一个操作契约校验结果，先比对拒绝前后快照，再丢弃副本。T06/T07 的既有任务记录由 `taskStateFixtures` 初始化。44 步主线与 28 组长短预期的计数不含这些断言。

T02 的分支移除从 `borrow` 检查点启动，观察失败后恢复该点。后续显式重选才可恢复观察式摄影。T04 移除 X 后保持失效绑定直到用例结束。T08 移除获选辅项后保持未决归属，下一步必须显式选回仍存在的主项。归档读取不生成新授权，T06 冻结任务的原提交核对只在记录器查询一次。

上述约定供 E01 离线驱动实现和独立复核。图例制作、实际应用和成片表现另按 [工程验收矩阵](../S03-V2-工程验收.md) 留证。
