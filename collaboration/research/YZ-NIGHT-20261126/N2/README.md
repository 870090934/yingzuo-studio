# N2｜Cosplay 角色忠实度跨模块研究

| 项目 | 本轮基线 |
| --- | --- |
| 任务 | YZ-NIGHT-20261126 · V1.2.1 · N2 |
| 负责人 | 映作 · 服装与配饰 |
| 日期 | 2026-11-26（北京时间） |
| 产品 | v0.1.66，`1fb343f3b7f1e7a120f19ea91281453c54169df5` |
| 输入 | 原包 #69，`397caba527ed6292c025d077a9ddbbd24eac5792`。N2 专项目录含任务说明、14 个原始案例及概念 schema／样例 |
| 任务范围 | 静态源码阅读、跨模块保真契约和独立合成探针。覆盖写真、角色还原、指定衣料写实转译 |
| 授权 | [#50 负责人授权原文](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7180999657) |

来源见 [原包 Draft PR #69](https://github.com/870090934/yingzuo-studio/pull/69)、[固定 N2 指导](https://github.com/870090934/yingzuo-studio/tree/397caba527ed6292c025d077a9ddbbd24eac5792/collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/05_N2_COSPLAY_FIDELITY)和[映作 v0.1.66 源码](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/)。

## 验证结果

服装与配饰继续使用 `wardrobe_styling`。现有配置器能够冻结值、字段锁与编译正文。逐镜显式继承保留冻结的服装和人物身份。已选线稿按姿态用途说明，取消勾选的参考不进入请求。局部修改取当前作品底图与本次明确选入的修改参考。已注册场景对象的引用失效可被拦截。角色随身物与自由文字姿态仍可能冲突。启用人物身份时，旧卡的自由文字说明仍会进入正文。 [服装采用](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/wardrobe.ts#L131-L159) · [参考列表](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/domain.ts#L25-L39) · [分镜继承](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/domain.ts#L144-L162) · [场景接触校验](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/scene-styling.ts#L126-L140)

| 研究产物 | 内容 |
| --- | --- |
| [事实字典](facts.json) | 29 个研究属性及负责人、可接受来源、修改界限、证据状态和固定基线锚点 |
| [逐案结果](results.md) · [结构化结果](results.json) | 原包 14 个案例和 5 个边界案例，均有正例、反例和核验结论 |
| [四组虚构角色夹具](character-examples.json) | 燕尾折扇、墨绿裙与珍珠白外披、科幻徽章、东方幻想 |
| [复现探针](evidence/probes.test.ts) · [核验记录](evidence/probe-report.txt) | 直接运行基线共享层，另检查合成研究候选的字段引用 |
| [缺口与决策](gap_and_decision.md) | 基线能力边界、需要人工确认的条件、供 X 读取的最小字段 |
| [恢复断点](resume_checkpoint.md) · [交付回执](delivery_receipt.md) | 原任务保存点、研究交付和后续责任 |

研究夹具采用独立的来源、确认、锁和逐镜观察栏，作为原包概念 schema 的语义扩展。用于阅读、讨论及合成验收；产品注册和正式采用另走所属模块。四组人物、附件 ID、镜头和观察全部虚构。真实人物成片与像素级保真均为 `NOT_RUN`。
