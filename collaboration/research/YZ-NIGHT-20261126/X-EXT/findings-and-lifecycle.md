# 现有能力、候选契约与生命周期

## 实际注册和写入边界

| 层 | 0.1.67 实际入口 | 适用范围 |
| --- | --- | --- |
| 摄影注册与人像风格 | `parameter-catalog.ts` 的 `photographyLibraries`、`photography-registry.ts`、`look-owners.ts` | 六库 `camera_variation`、`photographic_color`、`lighting`、`skin_surface`、`female_body`、`image_quality`。各有稳定 ID、定义版本与 `Choice`。 |
| 内置专业编辑 | `builtinLibraries`、`VerticalConfigurator`、`ParameterDataEditor` | 摄影六库另加 `makeup_styling`、`pose_expression`。当前配置器可以编辑授权范围内的选项、变量和自定义预设，也可按现有入口保存整库 JSON。与专业适配规则相连的变量或选项更改要经过对应 owner 审核。 |
| 工作台手动专业适配 | `workspaceParameterLibraries`、各 owner 预览和参数块 | 再加入 `face_morphology`、`wardrobe_styling`、`scene_styling`、`visual_effects`。服装、场景、特效的专有应用与备份路径有额外限制。妆造与面形亦有各自采用边界。 |
| 独立编译 | `src/shared/art-style/catalog.ts` 和该模块的 recipe/arbitrate | `art_style` 使用专有方案、主体和授权校验。既有人工入口与摄影六库的写回能力各有实际宿主。 |
| 配方、配置器及已采用风格 | `Template.photography`、`template.save`、`parameters.save`、`parameters.applyChoices`、Look ledger | 配方「使用这套」使用整份已选正文。摄影组合可把六库的所选项写回配置器。人像风格另有逐键预览和采用回执。沿用 [M #72 LINK-010](https://github.com/870090934/yingzuo-studio/blob/1a42274b1c38973d41b35f1beb02bb4dfd8bdd20/collaboration/research/night-20261126/M/link_status.md) 的三种宿主区别。 |

上表和 [运行库清单](evidence/offline-results.json) 来自 .67 导出对象。摄影 6、内置 8、工作台 12 是嵌套范围。`art_style` 独立登记。当前有同编号整库导入时可明确创建本地副本，后端按配置器记录版本比较后写入。副本 `lib-…` 不能直接作为六库的注册目标。具体代码入口见固定基线的 [parameter-catalog](https://github.com/870090934/yingzuo-studio/blob/3a055f6a107a3521d0fa33ff3f2b60f87009fa1d/src/shared/parameter-catalog.ts)、[VerticalConfigurator](https://github.com/870090934/yingzuo-studio/blob/3a055f6a107a3521d0fa33ff3f2b60f87009fa1d/src/ui/VerticalConfigurator.tsx) 和 [background/index](https://github.com/870090934/yingzuo-studio/blob/3a055f6a107a3521d0fa33ff3f2b60f87009fa1d/src/background/index.ts)。

### .66 到 .67

- M #72 的 M13 在 .66 复现灯序重排串锁。.67 中 `retainLockedFields` 按 `Choice.layers[].instanceId` 绑定灯层，并验证 RGB 的 `target_id`。本次探针以 LC 锁异值重排复现锁继续跟随灯 ID。RGB 绑定的完整浏览器验证沿用 #86 证据。肤质重复层仍有不同的实现，不能根据灯层推导它已有同样的实例寻址。
- A03/N2-19 在 .67 已采用。新生图快照把人物卡自由文字留在卡和快照中，引用与明确用途沿现有机制；旧任务保留其冻结行为。妆造样例仅编译配置器参数，人物身份、面形与参考限制交既有宿主。
- .67 可恢复带旧任务与较新当前方案的同一备份。XEXT06 实际恢复了旧任务 v1 正文和当前方案 v2。可编辑的方案版本检出、任意旧版本库回填仍留在 P02。

固定依据为 [#85](https://github.com/870090934/yingzuo-studio/pull/85)、[#86](https://github.com/870090934/yingzuo-studio/pull/86) 与 [实装分支固定提交](https://github.com/870090934/yingzuo-studio/commit/3a055f6a107a3521d0fa33ff3f2b60f87009fa1d)。

## L1、L2 和 L3

| 层 | 可用能力或候选 | 当前适用结论 |
| --- | --- | --- |
| L1 已注册 owner 内容 | 通过原 owner 的 `Variable/Choice/Preset`、专有预览、锁与保存新增本地内容。库定义和当前配置分别标版本。 | 离线用三类实证。现有妆造本地受信定义可以新增选项，随后必须通过实际库的类型、去重和作用范围；姿态选择仍要求有效来源与接触对象。 |
| L2 既有 owner 的声明式包 | 重用 #76 `owner-preset`、`composition-ref`、`reference-note`。`options`、`custom-text`、`custom-number` 只是候选表达；保留和采用由宿主决定。 | `BLOCKED_MAPPING`。正式包适配器、闭包验证和引用账本尚缺。已有整库 JSON 和备份导入依各自接口处理；候选包独立验证后仍需显式采用。 |
| L3 新专业模块或执行能力 | 新 owner、新工具、写权限、新资产实体、通用参数包运行适配器。 | 独立立项和实施包。未知 owner 仅展示研究缺口。后续纯读元数据采用固定证据与权限视图。 |

### 对 #76 schema 的核实

- 保留原结构、内容来源、许可证、精确依赖版本与摘要、稳定条目 ID，以及仅展示的 `reference-note`。本次直接读原 schema 验证，不为三类样例创设另一套 schema 或全局配置。
- **严格版本格式已证实冲突。** 原 `definitionVersion` 仅接受数字 `主.次.修订`。真实 `lighting 1.0`、`skin_surface/image_quality 2.0`、`photographic_color 1.0.0-s02` 无法原样表示。XEXT01 两库组合的实测形状拒绝，镜头单 owner 范围形状通过。建议今后批准后把 owner 定义版本作为原值保留的非空有界稳定标识，按实际注册比较；内容包自身版本可继续独立采用三段数字。禁止把 `2.0` 补写为 `2.0.0`。
- `uniqueItems` 能拒绝相同整对象，两个不同内容的同 `entryId` 仍可通过。未知 owner/变量、缺依赖、仅本地自定义 ID 也可能结构通过。候选语义层需以包版本坐标与摘要、包内条目 ID、唯一变量、注册定义与依赖闭包分别校验。依赖冲突不能以同名、最新或数组位置补齐。数值需由 owner 校验单位、上下限及实际接受类型。
- 现有 `owner-preset` 主要引用值，无法携带一套可执行新选项定义、拆独立作用域或重建灯 RGB 绑定。`reference-note` 是展示文字，适合解释来源、适用限制和人工步骤。长短表达从已登记 owner 编译，三样例说明为离线伴随元数据。缺编译能力时标缺口，保留研究输入。
- `origin` 是声明。它可以解释许可证，不能自行授权访问照片、执行路径、Agent 读写或网络请求。XEXT07 用惰性的无效字段验证严格白名单。真实产品中的运行权限、引用再绑定、网络读取仍需宿主实施与验证。

### 版本、锁与采用回退

1. 设计候选按 `包 ID/版本/摘要 → 条目 ID → owner/实际定义版本/摘要 → 字段与值` 固定来源。涉及重复层、人物、镜头时另加当前宿主已支持的稳定实例、主体和范围。未知地址显式标 `BLOCKED_MAPPING`。当前草稿版本、库设置版本、色彩修订和人物选择各自核对。
2. 用实际 owner 校验字段、值、手动条件、引用权限和上下文，比较已选项与被锁项。显示采用目标、实际会写的字段、未采用及将失效的引用。保护手写正文、未选 owner、身份、原锁和已冻结上下文。与 M 共享的 RGB 为实值绑定，锁住的层以原 ID 定位。
3. 用户按现有宿主明确采用，事务内复核原记录与版本。取消应保持现有数据。过期目标明确重预览；冲突先显示当前值与候选值，确认不能越过真实锁。既有任一宿主失败均按该宿主真实读回判定。
4. 同名另存需新 ID，后续版本保存历史引用及摘要。自定义选项删除前展示受影响的本地预设；全局跨包删除保护仍属候选，在有依赖时建议先保留旧版本只读或明确重绑。当前产品可以有失效快照，XEXT06 证明旧正文可读、旧选项对新选择失效。逐镜/角色关系和全身资产补充继续走原 P03/P04。
5. 备份恢复先核源/目标定义、引用闭包和冲突策略。XEXT08 在隔离存储证明同 ID 可另存独立库而保护原注册项，语义定义冲突时事务零写入。工程验收前仍应核原程序副本回滚和旧备份重放；包采用和 schema 迁移另确认。

### P08 需要分别处理的两个散列面

纯帮助更新使 XEXT08 的实际完整/精简正文逐字相等，`readOwners` 整库摘要仍变化。现有摄影模板可移植备份使用 `libraryDefinition` 比较，剔除帮助和插图；只有帮助变化时无需导出 owner 定义。两个行为分别服务于当前风格确认与模板可移植性。P08 仍待决定。后续需验证旧预览、已采用旧草稿、冻结任务和备份回放；本次不改变原摘要、不新增迁移或兼容承诺。

### 三个样例的长短偏差

| 样例 | 已测长短差异 | 保护与手动条件 |
| --- | --- | --- |
| 自然光头肩人像 | 85 mm、头肩、眼平、光学锐度在长短两版都在；短版少了距离和锐化理由。 | 原焦距锁 50 mm 留存，文案不保证成片。自然光来自既有场景。 |
| 赤陶短眼线与侧分 | 长版含上睫根落点、低饱和赤陶、外眼角短收及原眼裂限制，短版保留主色、短收、眼型保护；具体贴合和边缘柔度留在长版。 | 只采用妆容时原分缝保留，采用组合时原发色锁保留。固有肤色、肤质、五官结构和发饰各遵守原 owner。 |
| 矮凳坐姿 | 两版都给出现有配方、坐骨承重、支撑物和转头锁。短版省去接触与腿部细节。 | 移除配方或支撑点分别出现缺项，保留样片姿态时现有保护生效。支撑物仅为文字用途，不能据此发布真实对象绑定。 |

## 后续依赖与验收

待确认 P01 当前六库范围、P02 旧模板/作品恢复、P03 独立全身三槽与权限、P04 角色事实和逐镜、P08 帮助散列及兼容。若实施获批，首轮先选两个现有 owner 做只读解析、版本/锁审查与差异预览，再由既有宿主确认采用。草稿 CAS、依赖闭包、删除回放和旧方案兼容完成后方可接更复杂或专有 owner。三类样例的视觉与正式导入等待产品验收；离线结构及宿主用例在 [新增矩阵](results.csv) 中单列。导演及 Agent 执行层沿 [#84 V1.1](https://github.com/870090934/yingzuo-studio/tree/91d9edc22c42a516d3371b16f54f6fa386e85cff/collaboration/specifications/night-implementation/2026-11-27/v1) 后置。
