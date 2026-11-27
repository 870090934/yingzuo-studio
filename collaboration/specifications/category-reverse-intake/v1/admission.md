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

**接口名称仅为本包提案。** request.schema.json 列调用参数，budget.schema.json 列内部预算输入，processors.json 列冻结字段与行为。preview 返回每类可执行性、用途、理由、展开指令摘要，短期 token 绑定版本、来源和当前授权。派发在 start/retry-one 重新核对，分类处置走 preview-actions/confirm-actions，撤销单独预览。未映射分类不得启动；经真实提取的分类文字可按其权限独立保存。缺少目标、用途或专业库映射时，保持原文可审阅，禁用相关写入。

**核对方法。** 下述命令对应 20:13 已固定规格 642d6cc1 的历史证据；20:26 修改的是实施契约，未重跑产品或工程验证。

```powershell
node collaboration/specifications/category-reverse-intake/v1/verify.mjs
pwsh -NoProfile -File collaboration/specifications/category-reverse-intake/v1/schema-probe.ps1
node --import tsx --test --test-concurrency=2 tests/preparation.test.ts tests/preparation-jobs.test.ts tests/preparation-background.test.ts tests/preparation-backup.test.ts tests/professional-reverse-protocol.test.ts tests/professional-reverse-adoption.test.ts tests/professional-reverse-jobs.test.ts tests/body-view-review.test.ts
```

已复跑现有工作台相关用例，95/95 通过。这些测试覆盖已存在的加工、专业反推、参数采用、备份与临时图片边界；30 项新产品矩阵全部保留 NOT_RUN_PRODUCT。静态完整性、旧功能运行、新功能真实运行、供应商成片须分别登记。新增接口仅在批准的注册表及模拟资料上开展后续工程，不启用真实通道。

### 20:13 定案后的核对结果

|核对对象|实际证据|可得结论|
|---|---|---|
|A03 专业分片|固定提交 `35572a4e8ce5d90dc9b90d7f23271799d9a46970`，十分类 × 三模式。主包脚本将三份探针各跑两遍，逐项比较固定 JSON；其中模式 12 例、三段溯源 11 例。|模板与参照谓词可复跑，真实供应商输出质量待验。|
|A05–07 资产分片|固定提交 `0a5850648980d1884c5dced7759debfbce50ec1a`，44 条带编号的资产／权限／兼容验收条件。|条件已对齐，运行状态均为 NOT_RUN。|
|前端只读核对|原前端以 0.1.67.4 源码复核工作台、模板选择器、旧回填监听及预算入口，并核对 20:13 交互和计量字段。|原位高级选项保留覆盖；首个启动丢回包可按原操作号查；新面板浏览器验收待实施。|
|主包契约|19 个请求／费用结构正反例，核对真实源码符号、十类标识、三段字段及处置能力。|验证输入约束。30 条 CR 和 44 条 ACI 分属两张相关矩阵，不能合计为产品通过数。|

后续先用合成资料打通可复用的旧链。已证的原配方、白模与线稿入口仍需隔离旧自动回填／入库行为。其余八类图片和十类分类文字的正式派发、图文报价与权限、同存储采用/撤销以及备份往返分别按相应矩阵验收。

20:26 及原岗只读复核共新增 14 条 CR 与 10 条资产处置条件，均待真实产品验收。新增的动作、输入与回执见[配置指南](bidirectional.md)；固定版本 642d6cc1 的旧处置枚举仅用于理解前版资料。
