# 从已打开的工作台获得能力

**实际断点。** `src/ui/main.tsx` 挂载 `App`，`src/ui/App.tsx` 的 Workbench 持有当前草稿和窗口状态。#103 的 `CreativeAgentPanel` 只在验证页注入端口。`src/ui/global-creative-agent/adapter.ts` 的 SyntheticPlan 与 syntheticTurn 及各测试目录仅可作为离线证据。安装构建检查依赖图，禁止导入演示页、夹具、虚构的方案及合成报价。入口提供可发现的「创作助手」，返回原工作台保留已编辑内容和键盘焦点。初次打开只有读取与讨论，未连接模型时说明使用本地规则；不得显示收到模型回复。方案来源须能定位到实际方案 ID、修订和具体参数。

**信任边界。** 扩展受信工作台页通过 `src/background/index.ts` 的现有消息分发机制打开会话。后台核验 sender 的本扩展 ID、扩展 URL 与工作台页，并绑定文档/窗口和新会话。网页悬浮窗及内容脚本不能打开授权会话。后台从当前 Store、现行草稿及工作台已保存的实际选择投影 `AgentScope`；传来的 id 只是定位请求。按需开放允许的 owner、已勾资产、明确选择的人物卡、当前镜号、可读历史和作业。目录搜索单独获准，只给元数据；同名结果返回不同 id/修订。枚举资料不代表可发送像素。后台不采信消息中的 scope、计量、批准状态或附件替换。未保存编辑先沿既有保存流程或显示待保存；切换人物、草稿、范围、文档、重连或到期时使旧预览失效。未知状态保留原操作/作业 ID。

| 能力 | 真实实现或接入点 | 采用条件 |
| --- | --- | --- |
| 读取与讨论 | `src/background/global-agent.ts` 的 readonlyAgentReader、createAgentSession；`src/shared/global-agent-professional/index.ts` | 同一授权范围；权限撤回后丢弃迟到结果；不创建任务 |
| 方案预检、应用与读取原回执 | `src/background/global-agent-g2.ts` 的 createAgentTransactions；`src/shared/global-agent-g2.ts` 的 AgentPlan、PlanApproval | 首版 Camera/Lighting 同库事务，草稿关联画幅随主项确认。方案须由真实选择生成；一份宿主确认绑定纳入项、版本、排除项、operationId。两窗 CAS、字段锁、已编辑草稿继续生效。若真实方案来源/批准输入无法证明，允许读而阻断写 |
| 任务准备、批准与执行 | `src/background/global-agent-g3.ts` 的任务约束及 `src/background/jobs.ts` 的 JobManager；原单张和静态分镜冻结 | G3 现契约的 local-unit 属于离线测试。安装版不能把该单位换算成货币、沿用其 grant、导入 fixture 或自动改走 Codex。逐镜展开实际计划，显示冻结引用、模型/通道、画幅、未知状态、提交数及默认 0 返工。只有通道拥有可核验身份、批准、报价/明确无费用权限和隔离边界才开放提交。首版未获真实外发许可 |
| 查询/停止/回看 | 原 jobId/nativeId、JobManager.reconcile/cancel、作品记录 | 查询不能重发。停止编排和通道已取消分开显示；凭有效授权查已持久回执，跨会话无法重建时提示，保留旧作品。恢复 ZIP 不恢复执行授权 |

拟新增命名空间 `agent.*`，复用现有消息来回结构。操作语义分为 open/read/discuss、preview/confirm/check、taskPrepare/taskStatus/taskReconcile/taskCancel。确认接口由当前真实页的明确动作触发，按预览 token、操作号幂等；服务端二次核对全部版本。单一真实任务派发与计费授权在运行时可证之前设为不可用。不得让普通手动生图继承 Agent 的权限。旧反推、白模、局改、继续创作保持原入口。

**隔离候选验收。** 用解包扩展从它自己的正常工作台进入。对候选安装进行全局通道隔离，包括启动时状态查询、原工作的恢复、模板快捷操作和后台调度，不只屏蔽助手按钮。可证明的本地侧验证与真实远端传输分别记录；缺独立桥时一律报告阻塞。普通生产通道实现继续保留在原工程。
