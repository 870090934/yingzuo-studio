# P00 · 公共宿主与集成

主开发持有 src/background/index.ts 的 RPC 注册和 src/ui/App.tsx 最终挂载点。前端独占 src/ui/experience/、交互原型及前端测试；专业、资产、导演适配由原岗递交固定提交。App 继续持有当前草稿编辑缓冲、请求构造、按原 jobId 订阅及已打开的对话框。新外壳订阅既有视图状态，用户按钮回调交回原 App。前端交付组件导出、props 清单、焦点返回规则和旧动作对应表后，主开发才接该单点。每片先核已包含的 Git 树，再择入，注册点冲突按具体行为解决。

**交互走查**　独立工作台 → 打开专业空间 → 选择原角色的参考 → 返回同一草稿与焦点 → 打开第五栏原任务。前四个导航动作不得入队。嵌入页按现有边界引导到独立工作台，当作普通网页进入时不得获得专业采用权限。复用 [B15 原型](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1/B15-workspace)。

| 业务对象 | 真实接缝与兼容 |
|---|---|
| 当前草稿 | src/background/draft.ts、look-draft.ts、index.ts 的 draft.save。沿当前预期内容/修订比较，过期返回原宿主的冲突结果，保留本地未提交输入。单键老稿照读。开另一页面不能新造草稿 ID；多稿目录、迁移与迟到结果的跨稿归属待单独映射。 |
| 配置及方案 | parameters.save 写配置记录；明确应用才改工作台参数；方案/模板另有 ID、版本、锁。仅真实原子域可批量承诺同成同败。 |
| 执行 | App.workbenchRequest、src/shared/preparation-snapshot.ts、src/background/jobs.ts。确认输出走 job.prepare(generateAfter:false)；普通一键走 true；就绪生成走 job.create。分镜一键沿既有拒绝；继续创作有原 parentCreationId 和 operation。切视图不取消任务。 |
| 冻结与作品 | snapshotReferences、generationPrompt 及 jobs.finishInner。当前试算、原任务冻结、原 attempt 真实发出分别取证；未知结果按原号核对。 |
| 宿主权限 | isTrustedAgentPage 校验本扩展独立文档及顶层窗口；数据发现/预览/确认/撤销沿各原 owner 和版本。网页输入、模型文本、静态原型不能产生授权。 |

本包不需要模型提示词。依据 H-P00-01–04 验收。优先准入范围是对现有候选做只读接口取证及对接 P01/P02 壳；后者依赖真实 props 与截图。
