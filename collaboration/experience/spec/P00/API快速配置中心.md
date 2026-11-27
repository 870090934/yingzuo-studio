# P00｜API 快速配置中心

设置内提供服务连接、功能模型绑定与能力状态的快速访问。沿原设置和原持久化接缝；产品入口、schema 和框架是实施稿，当前候选只证明既有分散功能。[设置与全局辅助决定](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7222354187) · [P12 模型路由](../P12/功能绑定与裁决.md)

| 产品区 | #117@9b9367a 真实入口 | 共享适配与待验证 |
| --- | --- | --- |
| 连接卡 | Settings → status → Native.status。EvoLinkSettings → evolink.status。ChatGPT 固定项目/对话来自 Preferences | 分列账户、连接、鉴权状态、本轮能力证据和费用可见性。网页对话地址仅以原项目/对话解析器核定。此处无统一 connection profile CRUD。 |
| 模型／参数 | EvolinkOptionsFields，evolinkOptions()/evolinkInput()，Preferences.evolink；完整清单由实际注册表验证 | 原生图选项和预算上限是现有能力。禁止接受任意 base URL、命令、参数或工具，把新增适配独立送核。现有归一化只用于兼容读取，新的显式错误不可静默重写。 |
| 功能绑定 | App 的 provider/reverseProvider、工作台执行参数；EvoLink 文字反推按现有 Gemini 适配；普通生成及加工按实际 Job 快照 | P12 功能绑定中心共用同一权威绑定。生图、反推、Agent 推理分别显示当前来源、适用阶段、状态与用法，不因同服务共用凭据。只有已映射操作可写，Agent 对全局默认只读。 |
| 检测与回读 | status/evolink.status 查询，JobDetail 原任务通道、模型、费用/等待信息 | 检查连接需用户显式触发，生产检查无授权不开真实通道。可用、已登录、支持、未测、有实际回执五者分开。费用显示实际来源或未知。 |

交互顺序为「查看配置 → 显式检查连接 → 查看按能力筛选的模型 → 确认更改 → 回读有效绑定 → 下一任务预检」。页面进入只读已有安全状态，禁止在渲染、路由切换或修复提示时自动发请求。承载只暴露白名单连接元数据，例如 connectionId、provider、authState、capabilities 和 evidenceRef。凭据维持原 Native/CLI 专用路径，不进界面、快照、日志、Agent 或导出。临时设置只作用于本次草稿或阶段。持久写用真实 owner 和版本比较，旧 prefs 原样兼容。冻结任务按原来源说明；不知道原字段时标未知，不随设置重编。

首片可先复用原 Settings 的只读投影和真实状态展示。统一绑定存储、快捷编辑及错误/回读由主开发保管，前端只接原 props。此包不授予新供应商、真实收费检查或旧配置迁移。
