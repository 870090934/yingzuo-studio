# P03 · 分类反推和参考

首片复用 #115 工作台与实际 IDB，不增第二套处理器、资产表或设置。前端负责按钮和焦点，主开发负责 categoryReverse.request 与能力边界，资产岗独占三动作、收据、目标发现与备份。A03 专业岗维护十类真实分类标准和专业提示词。定位 src/ui/category-reverse/CategoryReversePanel.tsx、src/shared/category-reverse-host.ts、category-reverse-preview.ts、src/shared/category-reverse-professional.json 和 src/background/category-reverse-runtime.ts。分类提示词使用已冻结类别/输出模式，文字轨须是真实提取结果；执行指令或图例不能当返回。沿[原规格](https://github.com/870090934/yingzuo-studio/tree/92c80263e280354f0f4edff02f02c6fe0e065a25/collaboration/specifications/category-reverse-intake/v1)。

**交互走查**　生成参考或底栏快捷按钮 → 同一面板 → 从四种来源中选一张 → 单勾整体，或勾分类并选全局输出 → 高级逐项覆盖 → 预检。展开只改变视图。关闭后回原触发点。独立专业模块入口可预选已有分类，取消不写原配置。保留旧整体反推、模板变量、专业反推和三按钮原行为。底栏挂载为本轮联验项。

**请求和恢复**　preview 接收 sourceAssetId、categories、globalMode、overrides、includeOverallPrompt 及可选 selectedRecipe。自动继承与显式同值覆盖分别冻结；来源/版本变动须重新预检。start 使用 previewId、previewDigest、operationId，只消费一次批准。query-operation 读原号；按 batchId、childId、attemptId 核对。单轨重试以原 callId、previousAttemptId、track 绑定新预检，只允许结果明确的失败轨。当前正式 adapter 缺可信远端报价/权利，呈现不可派发原因；隔离专用 worker 才注入合成 adapter。合成计量不得显示成货币。

**处置**　discover-actions(outputId,outputRevision) → 选保存/引用/专业采用 → preview-actions → 受信工作台 confirm-actions。三项独立，未映射只读；实际键、用途权限、目标锁和版本由后台取得。结果页与资产详情共用逐段授权追溯。原操作回执限定精确撤销，已存在的同值不回滚，跨存储不能保证原子一致的组合拒绝。首次仅引用无可信持久目标时禁用。整体结果沿同源编辑/精确撤销。旧结构分析保留原 reversePrompt+analysis 宿主，不从新整体结果伪造十二项。旧资产 ZIP 和新分类档按版本读取，导入不授予发送权限。

现有真实交互原型即上述 React 面板；浏览器固定证据及复跑见 P14。通过 H-P03-01–06 后才接新快捷入口。资产接受和目录展示的新改动来自同一原岗。
