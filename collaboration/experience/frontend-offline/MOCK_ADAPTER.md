# 前端模拟适配器与状态管理

| 层 | 实现 | 生命周期及约束 |
| --- | --- | --- |
| 共用工作台状态 | [workbench.jsx](workbench.jsx) 的 `App`、`patch`、`act` | React 内存状态在工作台和展开区共用。草稿按拍摄范围和提示词类别取值；切换模式保持各自设置；展开区域、对话输入和滚动按 UI 生命周期保留。 |
| 演示输入 | [studio-data.js](studio-data.js) 及 `studio-workflows.js#mediaFor/createWorkflow` | 固定的设计素材和演示条目。浏览器读取本机图片后先预览，明确确认才进入当前会话内存。无账户数据，关闭或重载清空该会话业务数据。 |
| 动作与版本 | [studio-workflows.js](studio-workflows.js) 的 `workflowUpdate`、`effectiveSeriesShot` | 同一 reducer 模拟确认、按稳定镜头 ID 查找、锁、原操作回执、冲突拦截和撤销。配方和岗位使用独立演示版本。失败只更新提示或按原流程保留已有状态。 |
| 预检和冻结 | [studio-flow-operations.jsx](studio-flow-operations.jsx) 的 `makePreflightSnapshot`、[studio-shooting-sheet.jsx](studio-shooting-sheet.jsx)、[studio-task-preview.jsx](studio-task-preview.jsx) | 编辑、底栏及执行预检读同一套参与设置。生成确认读取同一预检快照，保存的仅为本地任务草稿；断开、核原号、取消仅在本地演示。 |
| Agent 能力 | [studio-agent-adapter.js](studio-agent-adapter.js)、[类型](studio-agent-adapter.d.ts) | 只读投影角色和动作需求，`authority:'none'`；不触发调用、真实授权或业务状态写入。 |
| 本机显示偏好 | `workbench.jsx` 的 `readVisual/writeVisual` | 当前浏览器以 `yingzuo-mockup-visual-v2` 保存主题、密度、栏宽记忆及默认模式。角色、图片、正文、回执和任务状态不写入此项。 |

后续把 `patch/act` 的业务动作接到受信宿主的已有读写能力，保留界面状态为本地。按当前草稿及资源修订预检，采用/撤销按原令牌与原操作查询。模拟标识不能挂到真实任务或资料库，正式记录采用权威稳定 ID。
