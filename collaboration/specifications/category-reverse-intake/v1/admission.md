# 准入与再现

**工程起点** 82ec1f7c88c88d96b453fc0f1deac2726a323784。此次独占分支 codex/category-reverse-intake，原咨询证据断点 ccdc7a7 与原反推树保留。负责范围为同一份实现输入与离线复核，不包含业务 UI 或生产数据库变动。仅在主分支目录以外写这个包。

|已核对固定来源|用途|
|---|---|
|#63 · 380fe105badced48161c61e4aaca1ae55d11c758|全图专业反推既有固定规范|
|#68 · 1fb343f3b7f1e7a120f19ea91281453c54169df5|原整图反推与确认采用实装|
|#109 · ae75cd5295efbb5026c73818cf752d88d3ff720c|资产预检与临时参考的约束|
|#112 · 896134649e5e874b783e5ede56e55c615c941c89|参数 CAS 与内存三视图边界|
|#104 · e26dca58fbcbbf079b0b5e48c70d8588b1f55efa|本地调用预算及工作台链路|
|#113 · 82ec1f7（实装源码）|纯文字咨询无图像分析权限|

**接口名称仅为本包提案。** request.schema.json 列调用参数，budget.schema.json 列内部预算输入，processors.json 列冻结字段与行为。preview 返回每类可执行性、用途、理由、展开指令摘要，短期 token 绑定版本、来源和当前授权。在 start/retry-one/accept 重新预检。缺少 owner 写入目标或有效修订时，允许保存观察，不得猜测目标。

**核对方法。** 从树根运行：

```powershell
node collaboration/specifications/category-reverse-intake/v1/verify.mjs
node --import tsx --test --test-concurrency=2 tests/preparation.test.ts tests/preparation-jobs.test.ts tests/preparation-background.test.ts tests/preparation-backup.test.ts tests/professional-reverse-protocol.test.ts tests/professional-reverse-adoption.test.ts tests/professional-reverse-jobs.test.ts tests/body-view-review.test.ts
```

已实际复跑第二条，95/95 通过。这些测试覆盖已存在的加工、专业反推、参数采用、备份与临时图片边界；22 项新产品矩阵全部保留 NOT_RUN_PRODUCT。静态完整性、旧功能运行、新功能真实运行、供应商成片须分别登记。新增接口仅在批准的注册表及模拟资料上开展后续工程，不启用真实通道。
