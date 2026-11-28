# 集成候选 A–G 独立实测

受测集成提交 `4d6d3dd8b1ac556dd9c3ee23202b52fda56fb613`，产品 `31351a7de0aeb8652dac9d379c00729428c357ee`。统一进入本轮新建的临时 Chromium、合成资料与真实 IndexedDB。原样制品用于持久工作台和原条件回退。另有同源制品替换执行通道以复验实际输入交接。

| 场景 | 结论 | 正反向证据 |
| --- | --- | --- |
| A 旧稿、分叉和回退 | 通过 | 四种旧档实际旧→新→旧→新。保留 JSON 原字节、未知字段、缺 inputs 的历史、原稿与副本。模拟事务失败时副本未落库，旧端新写触发分叉而不覆写。 [四阶段证据](evidence-4d6d3dd/four-goldens.json) |
| B 同图不同稿、双窗、迟到 | 通过 | 同图 A/B 的草稿与历史独立。A 的 S5 Job 延迟完成只归原稿，B 不获得采用。A 重新授权后明确核对并采用一次。跨窗旧写失败，未保存原文可恢复。 [原工作台事务](evidence-4d6d3dd/s1-actual.json) · [反推采用](evidence-4d6d3dd/reverse-adopt-permissions.json) |
| C 专业贡献和用户手改 | 通过 | 来源代次、手改、锁、撤回、排除和无法映射的全文保持各自边界。双来源的同一有效贡献只出一次，异源同文不错误合并。配方升版及人物切换需重采新版本。 [编辑](evidence-4d6d3dd/s2.json) · [专业](evidence-4d6d3dd/s3.json) · [配方](evidence-4d6d3dd/recipe-before-sync.json) · [换人物](evidence-4d6d3dd/recipe-person-switch.json) |
| D 导演建议和人工决定 | 通过 | 双入口按当前会话授权读取及建议，未授权段与他稿拒绝。人工选差异后确认、撤销与原号复用。撤权重授不恢复旧回执。人工预览接管后可继续按原句保存。 [会话](evidence-4d6d3dd/s4.json) · [预览归属](evidence-4d6d3dd/s4-ownership.json) |
| E 预检、原三操作与冻结历史 | 通过 | 画幅变化改变摘要。取消和换选撤掉旧票，原样无通道阻断。准备、直接生成及一键阶段分别运行。当前状态、冻结、实际隔离交接及历史授权分层。并行成片与不相关目录项不误拒，选中的卡/模板变化拒绝。 [原三操作](evidence-4d6d3dd/ui.json) · [权威目录](evidence-4d6d3dd/catalog-atomicity.json) · [执行与回执](evidence-4d6d3dd/receipt-policies.json) |
| F 稳定镜、唯一父作与当前参考 | 通过 | 重排后按镜的稳定 ID，继承和显式清空/覆盖隔离，旧计划与锁定镜拒绝。局改只带当前父作底图和本次明确参考，历史图和正文不流入。 [稳定镜](evidence-4d6d3dd/negative.json) · [父作及参考](evidence-4d6d3dd/retention-and-parent-final.json) |
| G 事务、未知结果和按原号恢复 | 通过 | 事务期间权限代次变更无半份回执、任务或派发。已落库的成功回复丢失后按原号恢复。两个有效并发意图各一次，晚到旧预检不复活，原稿与原历史不混。 [真实 IDB 切点](evidence-4d6d3dd/idb-policy-cut.json) · [并发](evidence-4d6d3dd/concurrent.json) · [晚到](evidence-4d6d3dd/late-cross-window.json) |

浏览器证据记录真实加载的 worker/UI 和实际请求差量。本机隔离通道交接用于核验字段、字节及回执。真实供应商送达、费用和视觉成片仍待原专项。 [ED 20 组与证据](ED-01至20集成复验.csv) · [制品指纹](evidence-4d6d3dd/artifacts.json)
