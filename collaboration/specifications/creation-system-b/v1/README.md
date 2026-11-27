# 映作 B 线｜创作系统实施准备包 V1

工程基线为实装 0.1.67.4 的固定提交 [82ec1f7c88c88d96b453fc0f1deac2726a323784](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)。规格在独立 `codex/creation-system-spec` 工作树维护。复用原分镜开发岗位，主开发和 B 共同审核公共契约，A 资产岗承担公共采用、撤销、回执及存储的唯一写实现。

规格覆盖负责人原定的 15 项，以及建议面板与对话方案卡、上下文与 @ 引用、多对话与可选项目、外部资产源 V1。[原授权](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795783769340309) · [两入口建议](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795783966337099) · [上下文](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795784200748029) · [多对话](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795784481286289) · [外部资产源 V1](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795784986465229) · [总控原事项](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7218774072)

## 规格分项

| 编号 | 分项 | 首次可审阅产物 |
| --- | --- | --- |
| B01 | [专业子配置侧展与最大化](B01-configurator/README.md) | 原配置器的两种承载与回焦契约 |
| B02 | [方案卡片与说明](B02-plan-cards/README.md) | 可对照来源、版本和影响范围的卡片 |
| B03 | [单选及主辅混合](B03-mixing/README.md) | 已映射能力表、确定性主辅分配与拒绝条件 |
| B04 | [锁定、协同和自由适配](B04-adaptation/README.md) | 逐键策略、锁和保护跨入口统一 |
| B05 | [冲突审阅与定位](B05-conflicts/README.md) | 集中定位、逐项取舍和原方案保留 |
| B06 | [跨模块关联推荐](B06-related/README.md) | 本地显式关联图与来源提示 |
| B07 | [分类反推双向联动](B07-reverse/README.md) | #115 既有接口及所有权映射 |
| B08 | [生成前后保存方案](B08-freeze-save/README.md) | 冻结作品转方案预览，无写入离线样例 |
| B09 | [组合方案、版本、封面与局部提取](B09-versions/README.md) | 版本和派生谱系、封面用途隔离 |
| B10 | [完整、补全及选择性调用](B10-invocation/README.md) | 三种预览覆盖范围及冲突例 |
| B11 | [全部、已配置及差异视图](B11-diff-view/README.md) | 零写入差异、真实有效键和定位 |
| B12 | [归类、命名、标签、去重和子方案归档](B12-archive/README.md) | 普通程序优先的建议和稳定去重 |
| B13 | [导演建议、对话方案卡和反馈](B13-director/README.md) | 同案共用差异／确认／撤销，六目标 |
| B14 | [后台职能按需调用](B14-capabilities/README.md) | 原导演与普通程序的请求边界 |
| B15 | [常规五栏与专业统一导航](B15-workspace/README.md) | 五空间直切、共享状态、第四栏编辑与第五栏检视 |
| B16 | [导演多对话与可选项目](B16-sessions-projects/README.md) | 工作台、对话、项目和明确授权偏好边界 |
| B17 | [外部资产源 V1](B17-external-assets/README.md) | PoseWear 固定证据、共用只读适配和按用途加入原冻结 |
| B18 | [Series Studio 专业系列创作](B18-series-studio/README.md) | 原「拍一套」、全局轨道、逐镜冻结、一致性策略、系列作品管理 |

## 共用材料

- [岗位启动卡与系统提示词](ROLE.md)
- [真实宿主映射与联合审核差异](HOST.md)
- [共用接口、权限、费用、兼容与撤销](CONTRACT.md) · [候选 JSON Schema](schema.json)
- [发布顺序与回执模板](DELIVERY.md) · [全量验收矩阵](acceptance.csv)
- [资料坐标](SOURCES.md) · [可独立开工候选与离线证据](READY.md)
- [导演上下文与 @ 引用](CONTEXT.md) · [多对话与项目存储候选](SESSIONS.md)
- [全局功能迁移、整合与去重审核](global-feature-audit/README.md)

本包只交规格、可审阅的操作草图和合成参考重放。工程子项的产品验收标为 `NOT_RUN`。待总控逐项审核依赖后独立开工。已经冻结的分镜、层、作品和引用继续由各真实 owner 与当前任务快照承担。
