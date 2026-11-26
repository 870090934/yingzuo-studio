# AR · 摄影导演只读建议的接入边界

2026-11-26，映作艺术风格研究。任务 YZ-NIGHT-20261126-AR。软件基线为 0.1.66。可复核的交付物是[四例摄影简报与逐镜计划](四例.json)、[职责与能力缺口](gap_and_decision.md)、[只读契约](concept_tool_contract.json)和[离线验证](evidence/README.md)。

## 一页职责图

~~~mermaid
flowchart TD
  I[用户意图及当前勾选] --> R[导演概念层 · 只读拆解与候选差异]
  L[B · PortraitLook 摄影语言和适用限制] --> R
  M[M · 已保存六库方案及版本] --> R
  X[X · 已许可内容与资产的状态摘要] --> R
  R --> S[单张简报 · 工作台]
  R --> D[系列简报 · ArtDirection 历史设计中的共享规则与镜头例外]
  D --> T[现有分镜 · 稳定镜头 ID 和逐镜冻结]
  S --> O[专业 owner · 解释选项和锁]
  T --> O
  O --> V[N4 · 呈现已有校验和未知项]
  V --> U[用户返回原界面 · 核对本次差异和版本]
  U --> Q[用户另行选择生成 · 现有队列冻结和核对]
~~~

单张 3:4 意图在工作台按一张构图处理。系列先定共同规则、可变项与独立镜号，再由用户选择具体镜头。读、建议和预检都停在候选差异。现有队列只接收其自身受信入口产生的任务。本研究离线重放到分镜冻结为止。

## 固定来源

| 来源 | 固定 SHA | 实际使用 |
|---|---|---|
| [#69 专项配置](https://github.com/870090934/yingzuo-studio/pull/69) | 397caba527ed6292c025d077a9ddbbd24eac5792 | 07 三个原件、06 诊断契约、00 和 99 |
| [#78 B](https://github.com/870090934/yingzuo-studio/pull/78) | bf21ce4fa83e2b7366d0725e562422ce7ee24ed2 | 四例选项依照真实编译记录逐键核对 |
| [#72 M](https://github.com/870090934/yingzuo-studio/pull/72) | 1a42274b1c38973d41b35f1beb02bb4dfd8bdd20 | LINK-001 至 010，M13 灯实例错绑与现有方案读取 |
| [#77 N4](https://github.com/870090934/yingzuo-studio/pull/77) | 14725b3f6fe5888cabbdc3e90907b280d73ab8e1 | PF 分级、coverage 和 owner 证据来源 |
| [#76 X](https://github.com/870090934/yingzuo-studio/pull/76) | 9d91384d71f63654e3a3b76e92fd40abb9f998ae | 内容与人物资产候选引用、三视图权利、缺失或失效绑定 |
| [S03 V2](https://github.com/870090934/yingzuo-studio/tree/647074df7ad59f1e47136a9b0687ad5beed92222/collaboration/specifications/s03-art-direction) | 647074df7ad59f1e47136a9b0687ad5beed92222 | ArtDirection 设计所有权、例外和版本，工程状态另核 |
| [0.1.66](https://github.com/870090934/yingzuo-studio/tree/1fb343f3b7f1e7a120f19ea91281453c54169df5) | 1fb343f3b7f1e7a120f19ea91281453c54169df5 | 实际工作台、分镜、参数采用、任务冻结和历史 |

四例里的服装、场景和镜头都是本地合成的文字条件。未采集人物、照片或提示词历史。拍摄判据供未来评片，当前无成片。
