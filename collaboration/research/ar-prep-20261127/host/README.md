# AR-PREP · 导演可读哪些数据，建议如何回到工作台

**建议首版先验证“文本咨询 → 授权摘要 → 可选差异 → 原配置器复核”。** 现有工作台能提供注册表、实例锁、逐镜事实和已选参考元数据。直接把工作台的“打开、预览、查询”转交导演会违反只读约定。离线对照中，三个同名义的操作分别创建了账本、签发了采用凭据、封存了原操作号。

属于 #90 主开发研究。2026-11-27 核对。软件固定 v0.1.67 / `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`；研究包固定 [8b362333](https://github.com/870090934/yingzuo-studio/tree/8b36233395c14604fdb1643c3962e277638d422a/collaboration/specifications/ar-director-preparation/2026-11-27/v1)。本目录的 JS 和证据只在合成环境运行。原 28 项产品验收登记仍在原包。

## 宿主现状

| .67 实际符号 | 已核对的行为 | 导演侧取舍 |
|---|---|---|
| `src/background/index.ts` ready、handler、getState | 后台初始化可能 seed、恢复账本及作业；整页状态会枚举相册、人物、作业和作品。网页 content 与扩展 UI 现有信任边界不同。 | 使用已就绪宿主提供的最小投影；无 scope 的咨询只收本轮提问。不能以全量 state 筛选后的“展示很少”证明读取最少。 |
| `LookDraft.current/get`、`Store.get` | current 读单个 meta；无账本时 get 可回退旧存储。assets 与含二进制的 images 分表。Store.open 首次可创建库。 | 专业资料用精确键、现用版本。元数据只读用户已选条目，过滤删除与修订变化。离线探针先建合成库再观测事务；首次安装或 worker 冷启动另验。 |
| `createLookAPI` schema 1、`readLookContext` | 合成库 open 未发起写事务；其上下文构造读取整组模板、六库、指定卡和引用，部分情况下还要处理色板。 | 纯读与最小授权是两个独立问题。可复用底层投影和编译函数，整个 schema 1 输出不应直接发送。 |
| `look-write.ts`、`look-draft.ts` schema 2 | open → start/recover 首次写 ledger；inspect 的有效勾选会生成限时 approval；check 默认查回执，settleMissing=true 会写负回执。dispatch 可登记 pending/结果、采用或撤销。 | 工具清单排除上述写宿主。原 UI 收到建议后重新预览并由用户确认。导演输出内的“建议采用”不构成凭据。 |
| `workspaceParameterLibraries` / `photographyLibraries` / `readOwners` | 实际为 12 个工作台库、6 个 Look 写入 owner。ArtStyle 有独立宿主。readOwners 还处理用户自定义库的摘要、设置修订与适配器版本。 | 搜到真实选项与可采用该选项分别展示。历史定义缺失、未核实版本、缺少目标或独立 owner 无只读映射时进原编辑器。 |
| `src/shared/parameter-locks.ts`、`scenePoseIssue`、`storyboard.ts` | RGB 是实际灯实例上的自定义值。删除已显式绑定的物件会得到宿主错误；自由词句本身不足以确定物件。分镜按 plan/shot ID 及修订，逐镜有例外。 | 输出 owner、字段、实例、镜号、当前值与来源。重名灯不按下标配对；结构绑定的错误交原 owner；审美取舍由用户决定。 |
| `DraftStore.save`、`job.create`、`job.prepare`、`JobManager` | 普通草稿按 expectedDraft、相关颜色/人物前置条件比较；Look 另有 ledger/preview/approval。合成实测过期写被拒并保留另一窗口的文字。创建、准备、恢复和核对任务分别有自己的语义。 | 用户要采用时由原 UI 重新编译，包括派生画幅、锁、版本和图序。生成仍是单独的用户操作；关闭导演、停止某次咨询与取消已有作品任务相互独立。 |

版本差异：#80/#77 的研究基线为 .66。#85/#86 已进入此处固定的 .67，新的卡用途投影、旧冻结兼容及灯层 ID 锁需沿用。#77 的 24/56 条是艺术岗的知识分类输入，不能直接充当本分支新增的运行时硬拦。#84 的 V1.1 排除项、#87 的模型预算与新旧身份冻结结论继续适用。[#80](https://github.com/870090934/yingzuo-studio/pull/80) · [#77](https://github.com/870090934/yingzuo-studio/pull/77) · [#84](https://github.com/870090934/yingzuo-studio/pull/84) · [#88 预算研究](https://github.com/870090934/yingzuo-studio/pull/88)

## 五个只读候选接口

[离线参照](director-reference.mjs)以宿主传入的当前授权投影和按 ID 读元数据的函数为依赖。每次调用重新读 scope，异步读完元数据后再比对授权。宿主须把 scope 绑定到用户、资料、创作、会话、用途、通道与修订，并只给此次选择的 owner/镜/资产；本探针通过闭包代替真实身份/会话系统。scopeRef 只是引用，不能单独用作远端认证。

| 研究名 | 输入、返回与权限 |
|---|---|
| describe_context | 按已授权镜号与 owner 请求当前字段、真实值、锁、修订。返回为副本。请求未授权 owner 或其他镜时拒绝。 |
| search_professional_library | 指定 owner 及查询词，只在实际库版本对应时返回字段和选项。探针仅支持已核对的内建库，用户改过的同版本库须额外比较定义摘要及用户修订；未取得可信绑定时不应授予查询能力。 |
| describe_selected_assets | 按角色返回当前已选项的序号、ID、用途及修订，不接收外部指定任意图片 ID。元数据授权与像素、模型上传、作品评析授权分开。没有获准图片时，评片显示“缺图”。 |
| describe_storyboard | 只返回本次已授权计划投影内的共享事实、镜号和例外。探针的九镜计划只授权第一镜，查询结果只含第一镜。 |
| validate_candidate_readonly | 校验 schema、scope、镜号、修订、owner、字段、实例、before、选项及锁，意图/效果/证据/未知项/确认要求均在建议中。样本只支持单一内建平面字段建议；多项关联、派生画幅、自由值采用、局部转译和正式 CAS 归原 owner。通过结果仅表示可交原编辑器预览。 |

建议输入带当前草稿/人物/授权/方案/专业库等**实际影响本项的修订**。旧草稿还没有统一修订号时，复用原宿主的比较对象与签名；缺失历史修订时返回缺映射。不得为了凑字段把“当前最新版”写回历史。合成夹具中的 draftRevision 与 authorizationRevision 是测试宿主提供的事实。可信 scope 的签发/过期/撤回、跨进程隔离及多 owner 联编均待正式实施包。

## 通道选择与 MCP

本次支持判断分四层：官方产品能力、当前映作已有适配、合成消息试验、真实账户运行。最后一层全部未测。各通道由用户显式选择。断开后保留已有差异，提示实际状态；无原响应可核对时保持未知。不得自动换通道或重发。成本与耗时按未来所选模型、计费账户、输入图文及实际回执登记。

| 选项 | 能力、约束与首版建议 |
|---|---|
| ChatGPT 网页 | 普通对话可先由用户手动转交最小文字摘要并读建议。ChatGPT 自定义 MCP 的适用套餐、工作区配置及管理员权限另核；官方连接远端服务，私网服务需受支持的连接方式。当前 Native Messaging 和扩展 RPC 没有自动变成网页工具。现有工作台复用对话的生图自动化不证明导演获得正式工具或结构输出。建议首版仅在手动模式显示文字，单独标明不可逐项采用；线上程序化读取/抓取输出不能作为默认方案。 [ChatGPT 自定义 MCP](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) · [使用条款](https://openai.com/policies/row-terms-of-use/) |
| 模型 API | 推荐作为**首个正式结构化适配候选**。例如 OpenAI Responses 可用 strict function calling/结构化响应，应用在本机执行白名单读函数并校验返回。schema 约束之外仍需检查权限、锁和版本。拒绝、未完成、格式错误均不能生成可采用差异。视觉只向所选且支持图像的模型发送明确授权的图；文本和图像均可能计费。后台 response 可按原 ID 取消，普通同步连接关闭与服务端已终止分别报告。当前 EvoLink 仅有生图/反推受限路径，不能假定其所有模型兼容此工具契约。账号接通、时延、精确金额与授权通道待定。 [工具调用](https://developers.openai.com/api/docs/guides/function-calling) · [结构化结果](https://developers.openai.com/api/docs/guides/structured-outputs) · [图像输入](https://developers.openai.com/api/docs/guides/images-vision) · [取消](https://developers.openai.com/api/docs/guides/background) · [计费](https://developers.openai.com/api/docs/pricing) |
| Codex App Server | 官方支持 thread/start、turn/start 及对原 thread/turn 的 interrupt。dynamicTools、item/tool/call 是实验性能力，需能力协商。当前 native/codex.ts 开临时只读任务；native/app-server.ts 禁用继承的 MCP 和 shell 等能力，而且会拒绝服务端发来的工具/approval 请求。当前桥直接执行导演工具为 BLOCKED_MAPPING。后续若选此通道，应为本产品另设只读会话绑定并在相符版本核实事件、输出和取消；不复用开发会话、shell、全局配置或通用文件系统。实际安装版导演握手、限额、耗时及费用未知。 [官方 App Server](https://learn.chatgpt.com/docs/app-server) |
| MCP | 属于读工具协议，可配 stdio 或 Streamable HTTP。主机内优先评估受约束的本地读函数，首版无需远端暴露。若后续明确选远端 MCP，HTTP 授权、令牌接收方、会话/资料 scope 与选图权限都要逐项验证。远端 MCP 的数据共享审批独立于映作的采用凭据；readOnlyHint 也不能证明服务端没有写入。此轮未运行 MCP 服务或建立云隧道。 [协议传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) · [协议授权](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) · [Responses 远端 MCP](https://developers.openai.com/api/docs/guides/tools-connectors-mcp) |

## 合成验收及复跑

[重放脚本](replay.mts)先建内存 IndexedDB，仅用合成相片、计划及草稿；对真实事务进行计数。只读组跑完再执行可产生写入的宿主对照。请求清单和预期在脚本中，输出记录见[证据](evidence.json)。

- **10 组检查通过**。含咨询未授权、隐藏资产、同名义不同实例、灯色实值、锁、旧库缺失、过期差异、单镜投影、非法响应、引用文字保持数据、取消/拒绝/断线。候选侧 0 次 readwrite、0 账本、0 采用凭据、0 作业；两次元数据访问均为已选合成图，第二次模拟读取期间撤权，结果被舍弃。
- **实际宿主对照**。schema 1 的本次读取为 0 次写事务；schema 2 首次 open 创建账本，选中有效相机差异的 inspect 签发 approval；带 settleMissing 的 check 增加 1 条结果。基于过期草稿的写入被拒，另一窗口的手写文字保留。旧工程 Look B/D 及实例锁定向测试 22/22 通过。
- **边界**。AR01、06–14、16–22、25–26 在本岗仅覆盖脚本标明的分支：AR10 模拟旧库绑定缺失；AR12 观测丢弃预览；AR13/14 检查有无结构化物件绑定；AR19/20/21 仅本地权能和合成事件；AR22 只检查候选离线返回。AR02–05/15 的专业内容与 AR23 的侧栏体验由对应原岗交付。AR24 未看真实成片，AR27/28 留待后续 UX。没有把研究检查写成整体验收通过。

仓库根目录、Node 24 和项目已有依赖下运行：

```powershell
node --import tsx collaboration/research/ar-prep-20261127/host/replay.mts
node --import tsx --test --test-concurrency=2 tests/portrait-look-b.test.ts tests/parameter-locks.test.ts
```

工程证据为 UTF-8/LF JSON，SHA-256 `a2826dd24d1b5dafb9138aaf77fcca474f8fd49a2d0aa768e6364b8f09060967`。正式决策留给负责人：首个结构化通道及费用范围、首版是否只发送文字与选项元数据、是否需要独立远端 MCP；确认后再拟运行实施包。
