# 映作｜场景布景、视觉特效、分镜叙事开发入口

本轮由三个独立专业 Agent 各自负责研究、设计、全栈开发和必要自测。三个方向来自 [总控交接](https://github.com/870090934/yingzuo-studio/blob/66338d67dd2d39a79dd141ba9444f0a41793a49f/collaboration/PROJECT_CONTROL_HANDOFF_CODEX_V1.md)。下面的变量划分、预设和首版范围是实施安排，由各 Agent 根据研究和真实接口落实。已有工作按原负责人继续。

- [场景布景与道具](场景布景与道具-V1.md)
- [视觉特效](视觉特效-V1.md)
- [分镜叙事](分镜叙事-V1.md)

## 新 Agent 初始化

1. 读本页、自己的专业指导，以及 [#48 共用并行开发指导](https://github.com/870090934/yingzuo-studio/blob/0312571a12cef88f4e34add3562ca55413074093/collaboration/specifications/portrait-specialist-modules/共用并行开发指导-V1.0.md)。同目录前三个模块的产品规则与属性归属继续有效。可用 [#28 人像方法与视觉证据](https://github.com/870090934/yingzuo-studio/blob/437bdfa573c6bdd97100239b3e6ccb4f87668aca/collaboration/PORTRAIT_METHODS_AND_VISUAL_EVIDENCE_2026-11-26.md) 和 [#46 风格库指导](https://github.com/870090934/yingzuo-studio/pull/46) 作研究索引。
2. 以 [统一集成分支](https://github.com/870090934/yingzuo-studio/tree/codex/portrait-look-installable) 的可用 HEAD 为准，开独立工作树及分支。写入前确认工作树没有其他负责人的变更。共用注册、实际任务快照、备份、版本与安装由主开发统一协调。有技术依赖直接找主开发。
3. 实际功能开工后，研究和实现并行。优先复用现有工作台、配置器、参数、已有持久化和生成路径。源资产、展示图例和发送给模型的参考各有用途。完整与精简正文使用同一有效选择，历史回执保留当时所选内容。
4. 独立测试验证选项、锁定、清除、实际编译和结果记录，交付可集成提交、必要图例及来源、试用入口和已知限制。主开发负责联合验证和本机更新。额外付费、不可逆数据迁移、删除用户资料、正式合并或发布沿用负责人单独授权。

## 长期交付回报规则

- 每次完成当前任务后，主动通过 Codex 跨对话消息向「映作 总控」（`01a214ca-73b7-7aa1-846a-dde45ab3e6e5`）报告已完成功能及实际成果、GitHub 分支/PR/固定 SHA、当前是否可以集成、遗留问题及需要协调的事项。
- 需要工程集成时，同时直接通知「映作 · 主开发」（`01a18f1d-b6ca-71e0-9198-a45b391625d1`）。
- 只在任务完成、出现实际阻塞或需要产品决策时发送消息。总控接收后自行协调后续工作。
- 跨对话消息发送失败时，将结果记录在对应 GitHub PR，明确标记未成功送达。
