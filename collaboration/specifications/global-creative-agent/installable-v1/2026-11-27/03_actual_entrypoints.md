# 实际入口映射

基线为 #103 固定 `81fd564dfb815d5b5f3ecb886a67d74540bf3383`。下表是仓库实查和预定接法。新增 RPC 的名称与字段由主开发在统一包锁定。

| 场景 | 基线存在的路径 | 前端接入及仍待的依赖 |
| --- | --- | --- |
| 工作台启动 | `scripts/build.mjs` 生成 `index.html`、`ui.js`、`background.js`。 `src/ui/main.tsx` 挂载 `App`，`src/ui/App.tsx` 的 `Workbench` 用同一布局处理独立及嵌入态。 | 工作台只挂一个折叠入口。基线 `CreativeAgentPanel` 没有生产调用者。用已保存状态申请范围，不用测试页。 |
| 消息来源 | `src/ui/api.ts:rpc` 通过 `chrome.runtime.sendMessage`；`src/background/index.ts:handler/authorized` 分流已有白名单及嵌入来源令牌。 | 主开发定义助手的精确白名单和绑定短时会话。既有页面授权不等同于助手写权限；普通 content 消息不获得助手能力。需验证独立工作台可用、嵌入与 content 不获得写权限，以及过期、断线和撤权。 |
| 本地建议 | `src/background/global-agent.ts:createAgentSession`、`src/ui/global-creative-agent/adapter.ts:createCreativeAgentPort`、`CreativeAgentPanel`。 | 以后台投影当次场景、人物及显式参考 scope；不得直接透传现有全量 `state` 给助手，也不注册任意工具代理。读取状态以实际范围版本为准。 |
| 事务确认 | `src/background/global-agent-g2.ts:createAgentTransactions`；`src/shared/global-agent-g2.ts` 的 `preview/apply/check`、稳定操作号；`PlanTransactionReview`。 | #98 的可信回调目前只来自隔离入口。生产由受信确认事件及短期批准绑定预览令牌、原号、方案、owner 和草稿版本；是否可生产写由宿主提供。前端只发精确操作和批准凭据，不在本地事务模拟成功。 |
| 原生成与详情 | `App.tsx:workbenchRequest/previewStoryboard`；后台 `storyboard.preview`、`job.create`、`job.cancel`、`job.reconcile`、`job.retry`；`JobDetail`、`Queue`、作品详情。 | 保留现有按钮路径。G3 只可将已批准、可计量、真实绑定的任务接原队列。返回已有确认时不触发提交，任务、作品链接按已有 ID 打开。 |
| G3 任务展示 | `LocalCreativeTask.tsx` 和 `TaskPresentation.tsx` 直接依赖 `localChannel` 和合成单位形状；`src/background/global-agent-g3.ts:createTaskHost` 及 `src/shared/global-agent-g3.ts`。 | 只复用已验证的状态机、键盘、原号及回执组件。生产宿主没有可信报价或能力时，显示明确阻断。正式计价、渠道、持久恢复以及输出映射待主开发。禁止把合成单位换标签当真实报价。 |
| 摄影组合保存和配置器写回 | `src/ui/color-studio/LinkPanel.tsx` 调 `parameters.list`、`template.save`、`parameters.applyChoices`；`photography-registry.ts`、`parameter-catalog.ts`；后台以记录版本、库版本、绑定与锁检查选中范围。 | 扩展既有提示与确认时保留两类对象的边界。模板版本与配置器写回要走同一真实校验边界才可声明阻止过期。M13 继续从稳定实例字段映射。 |
| 采用生图配方 | `src/ui/Templates.tsx` 的「使用这套」调用 `Workbench.useSavedRecipe`，更新 `inputs.generationRecipeId`，遵循 `draft.save` 与现有生成时冻结。 | 展示选中模板版本及影响范围；既有配方正文保留。摄影组合写回不会代替此操作，采用配方不会改保存的配置器。 |
| 历史、备份、回退 | `src/background/jobs.ts` 冻结生成输入；`src/ui/JobDetail.tsx` 及 `Assets` 读现有快照；#103 已有 GA41 双版本隔离实测。 | 不在本轮注册旧模板检出、通用新资产或迁移生产资料。联合候选必须再次用隔离资料副本验证兼容。 |
