# PortraitLook 首批生产接入契约 · 讨论稿 v1

## 里程碑 A · 共享协议 v1

后端权威定义在 [src/shared/portrait-look.ts](../../../src/shared/portrait-look.ts)。下方早期设计表涵盖 B–D，A 的实际能力以本节为准。普通工作台 RPC 携带 `schema:1`。本期仅开放 `portraitLook.open` 与 `portraitLook.inspect`。open 直接返回当前 context、目录、readOnly 和 operations；dispatch(Operation) 与 check(creationKey,requestId) 的请求和返回保留在版本化类型中，A 不注册这两个 RPC。无审批串或持久回执。目录项是经指定的 Camera R02 与 S02 真实色相选项的联调组合；缺少对应库选项时目录为空并给出原因。

inspect 的 choice.picked 只收主差异 ID；响应 picked 是已识别的主项集合，confirmationIds 是完整成组集合，含 task.ratio。直接勾选派生行得到 DEPENDENCY。阻断行仍可见。mode、context.basis 与 previewDigest 绑定返回原文；bodyState 为 current / candidate / fallback / unavailable，最后一种返回空字符串、空正文附件和 null 画幅。当前可查看的附件另见 context.references。逐键 effective 读模型和差异 beforeOrigin 反映当前草稿或原采用回执里的 Look 修订；afterOrigin 表示建议来源。切换正在浏览的卡片不能修改历史来源。

本期读取已保存工作台数据；窗口中未保存的修改需先按工作台既有流程同步。临时创作键限定当前服务工作线程和当前人物／样片，线程重启后重新 open。本期不把临时键写入资料库。前端对当前创作、选择及读取序号作失效检查；目录下线或切换上下文后重新 open。B 增加持久创作键、带标题和主体的回执、后台按提交顺序分页读和跨草稿未决索引。C 对接正式界面，D 冻结并核对生成请求。

## 初始设计记录

供总控、后端和 FE03 对齐。候选分支从 FE02 的固定提交建立。此 PR 只交付设计和独立类型声明，生产文件树沿用 FE02。[接口声明](contract.d.ts) · [前端对照、实施与验收](FE03与实施计划.md)

## 集成来源

| 来源 | 固定版本 | 用途 |
|---|---|---|
| [PR #26](https://github.com/870090934/yingzuo-studio/pull/26) | `409e7c39e34d990653bb12a5e8b753d386678f45` | 已验收 S02 与样片勾选即保存 |
| [PR #33](https://github.com/870090934/yingzuo-studio/pull/33) | `01cd46152ca0ccba8f396f58cf61b1d570f1a249` | 已包含 #26；本分支的直接父基线。两者间生产差异为五个 UI 文件 |
| [PR #27](https://github.com/870090934/yingzuo-studio/pull/27) | `217fbac47d8d52f5bcbc260151b7465fddb359cd` | 行为参照。最后两项已完成工程整改，仍待前端非作者定向复测 |
| [FE03 #34](https://github.com/870090934/yingzuo-studio/issues/34) | [PR #35 · a7b123a](https://github.com/870090934/yingzuo-studio/commit/a7b123a577309b08f54359f2be7cdb0808cd3b58) | 校核前端需要什么；原型继续独立演进 |

候选产品树指纹：src 为 `2feded55639338b8bf4996d694689ca167cc7914`，native 为 `db0112073170a04e11f06b9d6c4f374396c6e5a7`。用 `git diff 01cd461 HEAD -- src native` 可复核。交付 PR 以 #33 分支为比较基准，便于单独审阅此次接口提案。

首批只支持当前工作台的一位已选择人物、一个镜头、普通「生成」一张。相机与摄影色彩可独立或共同采用。样片、人物参考和色板采用状态由当前勾选决定；Look 卡的图例只用于浏览。多人、人物附加外观转译、系列、拍一套、局部修改和一键预加工遇到带 Look 的输入，首期返回明确原因，允许用户返回普通流程显式移除绑定。既有非 Look 流程照旧。

## 对照实际生产路径

以下链接均指向候选的生产父提交。表中“拟接入”须经总控批准。

| 业务 | 当前实现 | 与离线参照的差异及拟接入 |
|---|---|---|
| 工作台上下文 | [types.ts](../../../src/shared/types.ts) 的 WorkbenchDraft、GenerationInputs、CharacterCard；[domain.ts](../../../src/shared/domain.ts) 的 identitySnapshot、snapshotReferences | 草稿没有持久 creationKey 或单镜 ID。卡的 updatedAt、activeVersionId、实际勾选原照／三视图是不同概念。新增宿主生成的草稿身份、镜头坐标、世代与上下文摘要。没有三视图时按实际已选原照与摘要冻结，禁止捏造版本。只有恰好一位人物且身份已勾选才可采用。 |
| 模块与锁 | [VerticalConfigurator.tsx](../../../src/ui/VerticalConfigurator.tsx) 从真实选择编译 block 和画幅；[index.ts](../../../src/background/index.ts) 中 parameters.list / parameters.applyChoices 校验库版本、选项和锁后写 meta | 后台复用实际库、用户自定义覆盖、选择和锁；增设所有者纯编译适配器，返回 full、short、有效键与派生值。parameters.applyChoices 会改全局配置，不能作为“仅采用到本次草稿”的写接口。 |
| 参数归属 | [parameter-blocks.ts](../../../src/shared/parameter-blocks.ts) 重建白名单字段；[photographic.ts](../../../src/shared/color/photographic.ts) 维护摄影色彩语义 | 相机原 ID 为 camera_variation，拥有取景参数及派生 task.ratio；固定模板人物外观保留语义随正文参与裁决。色彩原 ID 为 photographic_color，拥有色彩映射及已明确采用的色板引用／版本／设计权重，不拥有肤色身份、相机曝光、灯源或材质参数。旧 Camera 块可能带 optionIds，应由当前编译器验证，不照搬 #27 的合成块形状。 |
| 采用／撤销 | [App.tsx](../../../src/ui/App.tsx) 经 draft.save 写当前草稿；[draft.ts](../../../src/background/draft.ts) 在 chrome.storage.local 中串行比较 expectedDraft、colorRevision，现有 ColorUndoEntry 在前端 | #27 Ledger 的回执、所有权和世代只在内存。新路径需要后台持久回执、逐键世代、跨窗口失效通知、崩溃后的原请求查询。手写提示词仍归用户，仅更改已确认的模块块及派生结果。 |
| 冻结与发送 | [jobs.ts](../../../src/background/jobs.ts) 的 createInner、photographyGuards、freezePalette、Store.write；执行时重新取 references 并包装 effectivePrompt，作品复制 snapshot | #27 没有真实入队、幂等或通道写入。新增可选 FrozenLook，以相同编译计划产生两个正文。把最终采用的模块块、实际 ratio、人物与附件身份和本次所选正文绑定到 Job.snapshot。发送前验证有序附件和所选文本；通道包装允许有独立摘要，不能改变已选内容、用途或画幅。 |
| 恢复 | [backup.ts](../../../src/background/backup.ts) 的 exportBackup/importBackup 显式枚举内容，meta 不会作为任意扩展字段自动往返 | 增加已版本化的 Look 记录映射和迁移。旧作品继续读取原快照；未知必需能力只读，不能重新采用。备份恢复重建新宿主世代，历史回执可展示，旧预览／撤销权限失效。 |

## 读写接口与业务裁决

共享字段定义见 [contract.d.ts](contract.d.ts)。拟在获批后置于 src/shared 的独立契约文件，由工作台 RPC 与后台共用；FE03 的显示类型保持在 UI 层。草稿、人物、库及色板版本均由宿主解析。前端仅上传选项意图、已勾选的差异 ID、模式及不透明的确认引用。

| 调用能力（拟议） | 服务行为与返回 | 写入 |
|---|---|---|
| open | 给出当前创作键、支持模块、已审核可用的卡目录。缺人物／多角色时可浏览，返回不可采用原因。正式卡内容的来源与核准由总控决定 | 只读；草稿身份在创建或迁移时生成，打开窗口不改档 |
| inspect | 输入 creationKey、look.id/revision、picked、full/short。空选显示当前稿和全部建议。返回当前上下文、稳定差异 ID、正文、实际派生画幅、附件用途、阻断原因及本创作已有回执 | 只生成临时 plan；重启丢失则 expired。不同窗口各自持有预览 |
| dispatch/apply | approval 绑定确切模式、所勾选集合、自动派生项、输入版本和预览摘要。后台重新读取权威状态，按相同规则复编；整组成功或整组阻断。返回操作状态、回执 ID、草稿新修订 | 只写当前稿、模块有效键、回执和幂等结果，不修改全局模块预设、相册、人物卡或图例 |
| dispatch/undo | 指定本次创作的 apply 回执。检查每个被写键的世代与当前归属，并按当前上下文检查逆差异。撤销产生新回执；不回放整份旧草稿 | 只反转原回执的键；不相关的新手写文字保留。任一键冲突则整组拒绝 |
| check | 以原 creationKey + requestId 查后台持久操作结果。成功与拒绝均可查；相同请求和负载重放同一结果，复用 ID 携带不同操作则拒绝 | 只读；未知结果期间前端保留原请求。重启时从宿主恢复未决操作，而非重新提交 |
| 普通 job.create（后台内部 freeze） | 前端只发创作键与预期修订等引用；后台对当前有效配置、镜头、卡和用途重新核对，生成不可变回执关联及冻结记录。生成按钮与采用按钮保持独立 | 校验成功后仅在既有入队事务写 Job；失败返回原因，入队数为零 |

**协议版本与失败返回。** open 返回协议版本与本草稿未决请求索引，前端不支持 v1 时仅展示已有可读历史，不发任何写操作。服务端先从当前工作台解析项目、主体和上下文；首期只有一个本地工作区，不假定存在项目管理模块。effect key 由工作区、草稿、镜头、目标、所有者、属性共同定位。check 的 unknown 可区分处理中与暂无权威回执；客户端保留原 ID。服务端核实写入确定未发生后才给 blocked；发生了持久写入就能查到同批回执。广播为失效通知，界面按创作键重读。查询不需要 approval，也不会隐式采用。

**差异的粒度。** 建议按语义归属到所有者、变量及目标。差异按有效键列出新增、替换、移除或重新确认，每行有 before/after、来源、依赖和可读理由。稳定行 ID 绑定创作、Look 修订、目标及键；approval 另绑定精确版本和值。同一变量附带的派生项与主项同组展示，一起确认；不可隐藏采纳，也不可剥离派生值。被锁行／越界行仍可查看。勾选含阻断项，则不给整组 approval；取消该项，允许重新预览其余有效项。仅更换界面筛选或展示标签不会写入。

**示例。** 当前画幅 1:1、Camera 的 R02 建议 3:4，并有一条摄影色彩色相建议。只勾 Camera，预览须展示 Camera 选项及 task.ratio 1:1 → 3:4，色彩块保留原状。若两项都勾但色相被锁，整单不产生采用回执；显式去掉色彩行后才确认 Camera。若原文要求保持中性而色彩改变全幅色相，显示原文冲突，保留原文。来源不明或无法权威重建的旧块返回 REBUILD_OWNER。用户在原编辑器改好后重新预览。

**可显示的预览。** 有不可采用的勾选时，两种正文显示最后有效配置的结果，并以 stopReason 标明阻断；提议变化仍逐行显示。不得把含相互矛盾内容的拼接正文显示为可发送结果。对可采用的选择，两种正文均来自重新编译后的同一组有效键。初次接入建议用真实 Camera 的 R02 与摄影色彩库中的 PC_A01_HUE_BIAS_ROSE 作为联调选项，后者只在无中性色锁且所有者验证通过时采用。二者是联调输入，不构成新的正式 Look 目录。

**身份与图片。** 保留已勾选卡片的面部身份，保护明确衣装、姿态、妆造及场景。相机模板本身的固定保留条款也参加比较。既有身份快照可含整段 description；Look 路径必须投影本镜允许的面部结构，不能把历史卡中的身材、发型或妆容混入正文。首期对需要转译或不能可靠区分的附加属性返回 SCOPE_UNSUPPORTED。Slot 以实际 snapshotReferences 顺序编号，引用包含版本或内容摘要、角色、人物、素材用途与使用通道；未确认的色板仅是候选，未勾选图片和图例不进入 Slot。若宽用途白模正文与授权不一致则阻断。

## 写入、重启与任务边界

建议把 Look 感知的草稿、逐键世代、请求结果作为同一个 IndexedDB 事务的权威记录。复用 Store.meta 与 Store.write 的条件更新；DraftStore 作为唯一草稿门面，保留普通工作台原来的调用形式。批准实施前先列齐 draft / colorRevision 的直接读取、写入、源图切换和准备任务回绑调用点。现有 draft.save 和 S02 摄影色彩修改也须经过同一协调器更新相关世代。用新的草稿身份／字段世代识别“删除再写入同值”。跨窗口广播只在事务提交后发送，丢广播时以再次读取为准。

迁移建议为首次使用时导入原 storage 草稿和色彩修订，原子记录完成标志与初始世代；之后所有受影响入口以同一数据源写入。若为兼容保留旧 storage 投影，投影失败可重建，不能参与权威裁决。账户偏好、通道或角色变动须推进宿主上下文世代。若总控希望保留原存储作为主记录，应先批准等价的跨存储恢复协议，并通过中断与多窗口回归，不能串接两次写操作后返回成功。

回执 DTO 的 Value 为显示投影。后台另存完整的每键旧值／新值、所有者选择（含自定义项）、来源块和派生值、世代、当时的模板／色板修订及请求负载摘要，才能在重启后重编与反转。按键粒度不能可靠还原的历史块应交原编辑器重建。仅有展示字符串或哈希不能当作撤销数据。持久化前将当前普通编辑器的未保存输入经既有保存流程提交；CAS 失配时返回新读版本，保留本地尚未提交的输入。

采用事务按 expectedBasis、有效键世代、所有者版本、色板与人物／素材版本作条件更新，并同时登记 requestId 的结果。操作回执携带 write-set、世代、模式与正文摘要。延迟回执仅同步所涉及键；已发生后续本地编辑时重读合并，不能覆盖用户此后键入的内容。普通不相关手写编辑后仍可尝试撤销，但须重新核验逆差异。已知授权事件有缺口时，依赖该授权的操作暂停，完整按序赶上后需刷新受影响的旧预览。

带 Look 的入队在同一 Store.write 事务中复核草稿、卡、模块、色板及素材记录，并写冻结后的任务。jobFingerprint 须考虑 Look 版本、所选正文摘要、采用键和有序附件身份，避免不同 Look 错误去重。普通 dispatch 不入队；任务重试沿用原冻结记录，切换通道另行确认用途。prepare / continueMany / 捕获快捷入口 / 再生成如遇不支持的 Look 操作应明确阻断，不能静默降级为普通任务。历史详情直接读冻结正文；未来从历史继续创作时生成新创作键，重新预览。
