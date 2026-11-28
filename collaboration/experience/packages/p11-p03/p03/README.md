# P03 分类反推与结果收录配置包

**准入建议**：沿用现有面板、独立工作台 RPC、IndexedDB 批次和分类处置入口。原样产品可做选择、预检及有权历史读取；生产分类模型尚无注册适配器。离线夹具已证明分类批次与尝试持久化及分轨恢复。正文及编辑副本的独立复制权限待补。两种执行身份及字段权限见[正文权限与两类回执](正文权限与两类回执.md)。正式供应商派发与结算、VIKO 现用配方的十二栏对应、结构历史批量收录应分别验收。

基线为统一后端 `0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2`，产品行为 `31351a7de0aeb8652dac9d379c00729428c357ee`。本包只做源码、历史证据和合成用例的静态核对。下文“已证”均有以前的固定测试或浏览器记录；本轮没有运行产品。源码链接相对于本包所在仓库。

| 依据 | 本轮如何使用 |
| --- | --- |
| [#115 冻结规格 92c80263](https://github.com/870090934/yingzuo-studio/tree/92c80263e280354f0f4edff02f02c6fe0e065a25/collaboration/specifications/category-reverse-intake/v1) | request/budget/processors、CR、ACI、D1–D5 是验收目标。冻结 Schema 与当前 RPC 有差异，开发接线以当前实现为准。 |
| [#115 离线产品 8bf95ec5](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560/collaboration/verification/category-reverse-panel/evidence) | 已有 Chromium 回执：仅整体得到 1 次尝试、0 个分类；服装图文首次图成文败，刷新后仅补文字，旧图可解码，总计 3 次本地单位；三动作和整体正文各有独立回执。 |
| [#116 VIKO 与明确保留审查](https://github.com/870090934/yingzuo-studio/blob/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1/global-feature-audit/reverse-and-preserve.md) | 只沿用获准登记的旧配方哈希、十二项口径和映射缺口。本轮没有读取个人配方或历史。 |
| [原 P03-01 至 04](../../../../experience/spec/P03/README.md) · [接口正反矩阵](接口正反矩阵.csv) · [合成输入](合成用例.json) | 矩阵沿用原编号，增加本包行号，标明哪些是当前行为、哪些只可作为将来的放行条件。 |

## 分类、来源及继承

四组只负责展示。整体提示词是独立勾选项。来源四选一：当前主样片、本地上传、素材库单选、最近成片单选。本地图先在面板预览，明确保存后调用 upload(file,name,false) 取得持久 ID，重新预检。工作台底栏只打开同一面板；原确认输出只加工、生成使用已就绪材料、一键生成等待本轮加工结果。旧专业反推、整体画面结构和原拆解各有其入口。[面板](../../../../../src/ui/category-reverse/CategoryReversePanel.tsx) · [预检登记及 30 格测试](../../../../../tests/category-reverse-preview.test.ts)

| 组 | categoryId（显示名） | 已有内容来源及可写边界 |
| --- | --- | --- |
| 结构参考 | white（白模）、sketch（线稿） | 图指令复用原 preparationPlan；明确引用仅认 whiteId/sketchId。旧加工完成即入库的路径不能直接充当分类待确认暂存。 |
| 人物造型 | wardrobe（服装）、hair（发型）、makeup（妆容） | 服装有 wardrobe_styling 的观察映射；发妆共享 makeup_styling，按 hair_ 真实字段分界。当前专业写入只开放已登记的发妆字段与真实选项。 |
| 人物演绎 | pose（姿态） | 可按 pose_expression 提取观察；当前分类处置不提供姿态参数写目标。 |
| 画面元素 | scene（场景）、prop（道具）、lighting（光影）、composition（构图） | 场景有 scene_styling 观察；道具无已注册 owner。光影、构图分别只允许 lighting、camera_variation 的已登记字段。构图单类结果不代替原结构化历史。 |

十类各有 text、image、both 三种可请求模式，30 格合成规格不代表 30 格远端就绪。text 是该分类实际提取的描述，须经分类解析；执行指令、回显、三段溯源均不能填充缺失文字。image 必须有可解码的独立图。both 在现有夹具中按 image、text 两次调用；真实模型一次双输出须另有能力与费用证据。[类别内容](../../../../../src/shared/category-reverse-professional.json) · [输出校验](../../../../../src/shared/category-reverse-professional.ts) · [四类可写字段白名单](../../../../../src/background/category-reverse-actions-targets.ts)

`globalMode` 为默认，`overrides[categoryId]` 的键存在即为显式覆盖，即使值等于全局。改全局仅影响继承项。折叠高级区保留覆盖；取消分类只在本会话暂存其覆盖，送预检前过滤，重选可恢复。点“恢复全局”才移除该键。仅整体时 categories=[]、overrides={}，selectedRecipe 必须对应未删除的 reverse 类型和同一 revision。源、模式、配方等变更后重新预检。[宿主选择 DTO](../../../../../src/shared/category-reverse-host.ts) · [专业十类定向](../../../../../tests/category-reverse-professional.test.ts)

## 当前可复用的写入口与限制

| 边界 | 当前宿主及返回 | 授权与剩余能力 |
| --- | --- | --- |
| 预检、开批 | 顶层受信工作台发 `{portraitStudio:1,op:"categoryReverse.request",request:{op,...}}`。preview 返回 previewId/previewDigest/canDispatch/rows/totalCost/unit。start 用原 previewId、摘要及 operationId；一次批准只消费一次，开批和原号关系同事务持久。重新预检时按来源字节摘要、选择、配方和报价复核。 | 未映射、缺源、收费未知/过期均不可派发。原样构建的 adapter 为 undefined。旧加工存在不授予分类调用权。[宿主路由](../../../../../src/background/index.ts) · [原样适配器](../../../../../src/background/category-reverse-adapter.ts) |
| 批次和计量 | categoryReverse:v1 前缀的 meta 记录，非普通 Job 列表。batchId → childId/categoryId/outputSetId → track/callId/attemptId；成功项带 outputId，按 outputRevision 读取。尝试保留 quoted、charged（可 null）、unit、state。刷新 list(sourceAssetId)，丢回包 query-operation(operationId)。未知交接 check(batchId,childId,attemptId) 按原尝试 lookup。 | 合成通道的批次、图片 Blob、计量确有落库；本地单位不折算现金。拟接远端应分清供应商、账户、单位域、报价来源/有效期、授权上限和原调用结算。按实际调用去重；缺结算继续未知。实际扣款/退款不可由界面推断。[批次宿主](../../../../../src/background/category-reverse-runtime.ts) · [分轨测试](../../../../../tests/category-reverse-runtime.test.ts) |
| 取消、局部失败和重试 | queued 可取消，running/pendingCheck 只记意图。仅对该轨最后一个 failed/cancelled 尝试做 preview-retry-one，绑定 previousAttemptId、callId、childId、track；retry-one 携新预检摘要和原操作号。有效重试新增一条独立尝试；已成图 ID、字节、旧计量保持。 | 成功或未知禁止补发。同一联合付费调用若不能单独重试，只核对并保留成功轨；当前宿主只覆盖独立合成调用。远端任务 ID、取消竞争、晚到终态、失败仍计费均待实账证明。[任务界面](../../../../../src/ui/category-reverse/CategoryReverseRuns.tsx) · [既有浏览器记录](../../../../verification/category-reverse-panel/evidence/actions-browser.json) |
| 分类保存及采用 | discover-actions(outputId,outputRevision) 先读权威目标。preview-actions(rows) → confirm-actions(previewId,previewDigest,operationId)。每行有 outputSetId/outputId/outputRevision/track，三布尔 saveAsset/referenceImage/adoptParameters 可独立选择。图保存与文字保存分别授权；专业参数只写实际草稿字段，经明确确认。撤销走 preview-undo-actions(receiptId,actionIds) → undo-actions，按具体变更组及后继版本复验。 | 保存默认选中可关闭，确认前不入库。首次图片“仅引用”缺持久隐藏宿主时须先保存或同批显式保存；不自动打开模型发送。已勾发送槽位换另一图须先处理原发送选择。无映射文字保原文；同值共同变更不可拆撤销，already-present 不回滚既有值。旧 Chrome 草稿无法跨存储原子写时阻断组合。[动作类型](../../../../../src/shared/category-reverse-actions.ts) · [目标/收据测试](../../../../../tests/category-reverse-actions.test.ts) |
| 结果行和资产详情 | output-read 要求来源、输出及修订一致。原始指令 originalInstruction、确证发出的 submittedPrompt、可选实际返回 returnedDescription 按同一 attempt 与用途投影。素材详情走 asset-trace，保存、查看、复制的权利分别复核。 | 旧档显示 legacy-missing，未返回、不可证、受限分别显示；不得重编旧模板或补调模型。原图导出、模型发送与 localPreview 分开。来源撤回、权限过期/变化须拒绝相应用途。[三段投影](../../../../../src/shared/category-reverse-preview.ts) · [共享查看组件](../../../../../src/ui/category-reverse/CategoryTraceView.tsx) |
| 整体反推 | 单独子项 overall/text 复用原 reverse 配方与变量生成指令，记录冻结来源、配方名/ID/修订。save-overall(outputId,baseResultRevision,editedText,operationId) 保存版本副本。preview-apply-overall / apply-overall 才写同源画面配方正文；preview-undo-overall / undo-overall 按原收据、版本、目标与当前后值撤销。 | 浏览、放大及保存副本不写工作台。现有复制动作未独立授权原文或指定副本，暂缓准入；不走分类三动作。新 P06 稳定稿不能只凭同 sourceId 冒认旧 Look 草稿；若要互通须明确真实 draftId/scope/修订、批准与回执。原结果仍留历史。[整体实现](../../../../../src/background/category-reverse-overall.ts) · [正常工作台操作](../../../../../src/ui/category-reverse/CategoryOverallResult.tsx) |

## VIKO 历史、收录与旧档回退

同一次旧反推 Job 可有 reversePrompt、analysis.sections 及可选 variant；兼容 sections 或 imageType/breakdown/prompt，按真实原序显示。StructurePanel 单项或选段收录调用 structure.collect，prefs.structureNotes 按 label/value 去重。该操作没有批量来源 ID、逐条写库权限或采用收据。现分类面板整体结果只持久化正文与冻结配方；从分类 overall 不能还原旧 Job 的十二栏。旧 VIKO 1.0.4 的两个副本仅作格式线索。现用 VIKO 的模板 ID/修订、变量与同次历史结果仍需获准的脱敏原件。无来源时标未核，不派模型补历史。[解析与 Job 写入](../../../../../src/shared/visual-analysis.ts) · [历史结果与单项收录](../../../../../src/ui/VisualAnalysis.tsx) · [旧历史测试](../../../../../tests/visual-results.test.ts)

合成金样给出十二项核对顺序，另有缺栏与变体反例。兼容读取保留实际栏目与值，不能为达到十二项而补造。新批量收录须预览逐项原文、来源 Job/模板修订和重复项，待权限与目标有据后显式提交；收录文字、采用专业字段、采用整体正文分别批准。人物与参考的明确保留沿原两组标签，当前没有逐图保留凭证。

回退时保留旧 Job、原正文/结构和已确认分类关系；单次预检在内存过期，重开只读原号及已持久批次。旧 save/reference/save-and-reference 枚举只作只读解释，不推断历史专业采用。普通整库 ZIP v1、含分类材料 v2、含正式片关系 v3 要分开验证。分类档只导出获 archiveExport 的材料及来源闭包；keep/copy 核原字节和关系，恢复时不提升权限或恢复批准。不得以 ZIP 声称完整恢复分类运行队列、全部预检和支付历史。旧读端不能表达新清单则用原版或兼容副本，拒绝有损覆盖。D1 暂存/仅引用、D2 备份、D3 权利撤回、D4 各类能力与目标、D5 旧草稿组合原子性分别保留。[旧合同 D1–D5](../../../../specifications/category-reverse-intake/v1/assets/README.md) · [分类 ZIP 实现](../../../../../src/background/category-reverse-actions-backup.ts) · [整库版本入口](../../../../../src/background/backup.ts)

## 交付切片

| 切片与顺序 | 依赖及建议准入判据 |
| --- | --- |
| A 入口、十类配置与只读历史 | 直接复用受信入口、四来源和逐类覆盖，按原 P03-01/02 验仅整体零分类、跨源不串记录、已确认与未执行分开。无有效结果可明确显示空态。 |
| B 分轨与预算 | 先复验离线批次的原号恢复及独立重试，再逐模型登记能力、报价、调用与费用域；先有每类正负样本、按次交接和分轨结算证据，才开放对应生产行。 |
| C 保存、参考、专业采用 | 与 P11 共享 grant 和材料/关系记录，依赖资产保存事务、目标槽及字段白名单。分类正文的逐版本复制与随材披露待宿主按用途验证。分别覆盖撤权、回收、锁/冲突、两窗同号/异号、精确撤销及 ZIP 回退，再放对应动作。 |
| D 整体与旧结构 | 先保留原 Job 只读、单项摘录和分类整体正文的明确采用。原 Job 与批次 overall/text 各按原号核对。整体原文和编辑副本的受控复制待独立权限正反例通过。获准取得模板及同次脱敏历史后核十二栏，再另审批量收录及更细的采用目标；只读历史零新增任务。 |

本包没有新的模型、报价、数据迁移或业务入口。逐行真实操作、前置、观测和状态见矩阵；未执行的合成向量只供后续独审使用。
