# 完整版体验候选 · 人物、素材与分类处置

对应总包 P10、P11 及 P03 的资产边界。负责人 [正式授权](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795793737349859) 与 [唯一登记](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7222299590) 共同约束本包。此固定稿供逐片准入，内部工程证据仅进入同一完整候选。

| 资料 | 固定依据 |
| --- | --- |
| 候选起点 | [#115 工程及隔离回执 8bf95ec](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560)。实际执行代码 995d39cb90b8c38b671df6196be4d47d9259954b。串行 746/746、隔离 Chromium 与真实 IndexedDB 既有证据可复用。正式远端分类适配器及报价仍缺。 |
| 现用保护 | [0.1.67.4 / 82ec1f7](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)。本轮直接复核现用 manifest 的 SHA-256 为 `6e67c68120ddc63d9530759339f2810098a76771ff00ef646e80755a3d8f1e21`，与既有审核记录一致。不要以候选包替换现用副本、改扩展 ID 或复制个人资料。 |
| B 线与审核 | [#116 / d94f389](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1)。复用全局审核 AR01–04、AR10–15、AR20–23、AR27–33，B08/B11/B15/B17/B18 的给定边界。#116 的 125 项产品验收仍按原矩阵。 |
| 总包与处置 | [统一 P00–P14 索引](https://github.com/870090934/yingzuo-studio/blob/9ad0c8eca010615ee2709c51d2de576bf74185d5/collaboration/experience/PACKAGES.md) · [处置单 a854d466](https://github.com/870090934/yingzuo-studio/blob/a854d466a96bc1367261e79baffefc27c34d5d45/collaboration/audits/2026-11-27/disposition.md)。处置单待批。保留旧 PR、未提交成果及现用状态。 |

## 子包与准入

| 切片 | 工程边界 | 当前判定 |
| --- | --- | --- |
| [P10 人物](P10.md) | 原人物网格、编辑、版本查看、明确使用、临时全身预审移到同一人物空间。历史版、候选选择、生成三视图继续通过原宿主。 | 成熟切片待 P00/P02 挂载接口回签和本包准入。新身体、表情、正式全身来源及关系事实留待映射。 |
| [P11 我的资产与外源](P11.md) | 复用我的资产原网格、筛选、详情、回焦、已支持的常规用途。现有风险或模态假设先收紧。 | 去重取舍、外部真实媒体、隐藏资产的外发/导出权利、隐式跨镜附件暂不进入成熟范围。 |
| [P03 分类反推的资产边界](P03.md) | 复用 #115 单一受信面板、三独立动作、零泄露的历史、目标版本、回执和撤销。主开发承担队列/路由，前端承担视图。 | 原隔离能力可迁移。缺提供商、用途或槽位的操作继续显示原因。 |

[本地交互原型](prototype.html) · [正反验收矩阵](acceptance.csv) · [只读数据与挂载契约](contract.json)

## 单写与依赖

- **原资产/人物岗**负责 `Characters`、`BodyViewReview`、`Assets`、`ReferencePicker` 在现成宿主里的适配，以及 `category-reverse-actions*.ts`、公共资产收据、独立备份映射和本岗测试。只在项目所有者确认对应切片后改运行代码。
- **主开发**负责候选集成、App 状态装配、`index.ts`、JobManager、共享草稿/路由、普通与分类出站守卫和最终集成。共享文件改动先单点协调，成熟迁移无需创建 RPC。
- **前端**负责 P01/P02 导航、五栏、五专业空间及主题。提供滚动宿主、返回焦点目标、进入时的意图和选中状态。约定后在自有组件实施，无双写。
- **DEV-B**负责其他候选的来源适配与只读投影。A 的分类输出 ID 不能代替外部图 ID 或 B13 方案 ID。保持 B11 浏览与正式签批分离。P07 读取原 Job/Creation 和同次发送证据。P08 依稳定镜号和选镜。P12 停留原配方。

## 工期与验证

按有效工程时间估算，起算条件是本包准入、P02 可挂载容器及原实现回签齐备。P10 仅迁移既有入口，预计 2–3 小时。P11 本地网格、详情和复用既有引用，预计 3–5 小时，关键改点是 Modal 与独立页共享滚动回焦。P03 同一隔离面板迁移和回执回归，预计 2–3 小时，前提是主开发复用原路由。另需约 2 小时作本岗共享浏览器、两窗与备份联验。可并行于其余团队工作，不用求和充当整版 ETA。范围未定的通道、外部权利与新人物制作没有可信时间。

复用候选的安装前固定证据，使用独立临时 Chromium 和合成 PNG/JPEG。回归要有点击/请求、真实 IndexedDB/草稿、字节、回执与异常复现。正式/真实模型及用户资料均不在这次验收。原型仅验证交互和容器，不回填任何产品项。工程包准入后依矩阵执行，当前产品条目全部为待运行。

编包阶段用独立 Chromium 148.0.7778.96 检查了原型的 390/1440 像素及深/浅主题四种组合。键盘进入、焦点、展开视角、本地检索命中和空态、表格查看及全页无横向溢出均通过，外联及页面错误均为零。文件 SHA-256 为 `905f85b60e488fea4f643d506abcaa93d1b6e1bc52caab204b730802578c5f82`。本机原始结果位于 `D:/YingzuoStudio/verification/full-experience-assets-admission/prototype.json`。主开发同基线 63/63 定向复跑见 [P14 既有宿主报告](https://github.com/870090934/yingzuo-studio/blob/58d2a292518b2affa9fcec85af8d68fb72f6a7ad/collaboration/experience/host/P14/baseline.json)，与原型结果及后续工程分别统计。
