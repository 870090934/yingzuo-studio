# 映作｜完整版体验版开发规格

沿 [唯一登记 #50](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7222299590) 与 [总控索引](https://github.com/870090934/yingzuo-studio/blob/9ad0c8eca010615ee2709c51d2de576bf74185d5/collaboration/experience/PACKAGES.md)。本目录只含统一规格和验收，原型、实现、真实浏览器与运行证据由各原岗维护。逐包审核通过的成熟切片可先在隔离候选开工，最终面向负责人只交一份完整体验版。[负责人授权](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795793737349859)

- 现用源码基线 `82ec1f7c88c88d96b453fc0f1deac2726a323784`（0.1.67.4）。独立工程与文档候选起点 `8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560`。A 历史验证执行对象 `995d39cb90b8c38b671df6196be4d47d9259954b` 独立归因。
- [固定来源](SOURCES.md) · [共同接口及文件归属](CONTRACTS.md) · [正反产品验收](acceptance.csv)。
- 交审、送达、接手、开工、产品通过、真实成片与可安装分别记录。分项准入以 #50 固定回执为准。

## 首批交审规格

| 包 | 先行范围 | 责任 |
| --- | --- | --- |
| [P00 总体架构](P00/README.md) | 当前接口和单写边界，承载与独立任务 | 主开发 |
| [P13 迁移去重](P13/README.md) | 已确认等价场景和原语义，未决删并保持 | 前端＋原宿主 |
| [P14 联合验收](P14/README.md) | 候选验证、旧数据回退证据和完整交付门禁 | 主开发＋各原岗 |
