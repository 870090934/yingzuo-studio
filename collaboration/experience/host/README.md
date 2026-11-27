# 完整体验版 · 公共宿主开发包

产品目标是在一个隔离候选上交付连贯体验。内部以实测功能集成，用户侧只接收最后一个版本。[分工和状态索引](../PACKAGES.md)由总控维护。

| 基准 | 用途 |
|---|---|
| 现用 0.1.67.4，82ec1f7c88c88d96b453fc0f1deac2726a323784 | 旧资料、旧入口及预期行为 |
| [#115 的工程与证据](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560/collaboration/verification/category-reverse-integration) | 本树产品起点。候选包含分类反推，现用版本另列 |
| [#116 的业务规格](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1) | B01–B18、60 行迁移审查及 125 条待跑产品用例 |
| [处置单](https://github.com/870090934/yingzuo-studio/blob/a854d466a96bc1367261e79baffefc27c34d5d45/collaboration/audits/2026-11-27/disposition.md) | 保留分支、PR 和未提交断点。处置另待负责人决定 |

进入 [P00](P00/README.md)、[P03](P03/README.md)、[P05](P05/README.md)、[P14](P14/README.md) 可查各包的正常操作、代码入口、权限、兼容和交互走查。联验按[用例矩阵](cases.csv)记录真实实现版本。编包及基线复跑只证明起点；技术准入按具体切片和依赖回签。正式生成报价、配方引擎统一、多稿存储及三个去重取舍各自保留，不能成为导航与原入口复用的依赖。
