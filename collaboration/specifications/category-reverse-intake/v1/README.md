# 单图多分类反推与素材录入 · 实施包 V1

方案从工作台参考素材栏的一个「分类反推」按钮进入。选择线稿并指定「仅图片」，得到一张线稿图；只选「整体提示词反推」，使用现有反推配方得到完整正文；两者并选，得到两个可以分别核对的任务。确认分类图片与采用整体提示词是两种独立操作。

**本次交付是实施规格和离线验收基准。** 实装版本为 0.1.67.4。白模、线稿和整体反推已有独立执行链；新面板、分类批事务及确认后入库尚待运行验收。十类都可以表达文字、图片或两者的目标；是否能执行取决于分类、通道、模型、已验证的输出能力及报价。原图像加工和原专业文字解析仅证明各自既有能力。

- [20:26 双向联动与专业配置指南](bidirectional.md) · [批量采用与兼容验收](bidirectional-cases.json) · [工程暂停断点](checkpoint.md)
- [A01–A08 规格与实施顺序](specification.md) · [面板交互](panel.md)
- [处理器目录](processors.json) · [请求结构](request.schema.json) · [预算结构](budget.schema.json)
- [实际宿主与缺口](host.md) · [状态图](state.md) · [派发及原号查询](dispatch.md)
- [十类模板及视觉判据](professional/) · [确认、资产关系与备份](assets/)
- [验收矩阵](acceptance.json) · [准入与复现](admission.md) · [走通示例](handoff.md)

[唯一事项 #50](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7217716812) 汇集[原要求](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795780695299929)、[三分区与统一按钮](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795781189446399)、[20:07 整体项与既有配方](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795781249203689)、[20:08 提示词结果操作](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795781281617159)。另见[20:09 分类结果三段查看](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795781371798449)。[20:13 分类文字与逐项覆盖定案](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795781582355889) 更新了分类输出。整体提示词、分类提取文本和三段调用溯源分别留有独立记录。
**当前状态**　20:26 增量已补入同一实施包。工程与联测已在各自断点暂停，等待负责人确认新版。完整归属、三个可组合的处置、历史兼容及未验项见[双向联动指南](bidirectional.md)。
