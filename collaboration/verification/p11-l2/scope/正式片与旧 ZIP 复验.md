# P11 L2 · G-02/G-04 作用域复验

本记录只覆盖批准包 `2238747f01465797f9586467369bffc606c18eee` 的 G-02/G-04。隔离业务树从 `0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2` 开始。使用 Chromium 148 独立资料、程序绘制的 PNG/WebP、真实 IndexedDB、原 Store/ZIP 及原工作台消息。所有临时文件和浏览器资料在 D 盘。两套浏览器均移除 Native Messaging，禁止外联。未使用外部图片或实际用户资料。

## 读端识别

旧读端是源码 `87329041be1d60fcc1386545abedf6ee3474023f` 构建的历史隔离候选，产品版本 **0.1.67.4**。它的实际工作台备份读端支持 v1/v2。同版本号的新候选另以固定提交和实载程序散列识别。旧读端在独立空白资料里读入 v1 并 keep、读入 v2 并 copy。明确空数组和实际图片 SHA-256 均在旧读端持久库里复核。旧读端对 v3 的预检、keep、copy 分别返回「不是支持的人物卡工作台备份（版本1/2）」，原 v3 字节、旧库七表和偏好完全保持。

## 首版与修订记录

候选 `0d276db959352463d99a0c46e13e25ccd1334ac5` 首验通过了 22 个作用域用例。其中，用真实 `images.put` 的 success 回调注入事务中止后，七表均完整回滚，Store 的失败值为 `null`。主开发在真实 `backup.import` RPC 另行复现为 `{ok:false,error:'null'}` 并承接修正。归档参考四个稳定错误码与这一故障的错误回传各自独立。原基线报告保留旧行为。较早一次夹具将关闭来源后才能成立的明确空档误配为发送来源，修正后按实际 `snapshotReferences` 建造闭包。 [0d276db 首验](evidence-0d276db/scope-browser.json) · [旧基线对照](evidence-0d276db/old-baseline-control.json)

## 验收判据

| 用例 | 正反验证及证据要求 |
| --- | --- |
| G-02 原库 | 字段缺失/错误时，回收项和字节保留。退出操作后原作品、原任务和七表不变。明确空列表继续原守卫；合法非空列表即使是唯一历史关系也继续保留。核同一工作台的失败码，业务状态仍可读取旧作品。 |
| G-04 文件往返 | 由真实 Store 导出 v1/v2/v3 字节，分别走 read、keep 和 copy。验证旧数据的明确空列表及图像散列。分类 v2 单用于格式兼容，恢复不授予归档导出权。 |
| G-04 正式片 | v3 keep 恢复原镜身份、当前选择、被替换且已回收的旧正式片、历史收据和原重放键。原号、完整原意图重放不写；同号不同意图拒绝。copy 使用新计划、作品、任务、素材与重放键，稳定镜号不变，重新计算作品版本。 |
| G-04 错误及隔离回退 | 缺旧收据、缺资产记录、缺字节或改图片均拒绝，原 ZIP 和目标七表保持。旧读端仅对兼容 v1/v2 启用导入，v3 保留原件。 |
| G-04 并发与中止 | 两个实际 Store 连接写同一目标，失败保留竞争写入且无半份恢复。图像 put 已成功后触发真实 IndexedDB abort，等待完整回滚，返回可读的事务中断原因。解除故障后明确重新导入，复查两份回执。 |

原工作台的旧作品“未知”界面和完整工程回归由原主开发、独审另取证。本岗跑实际 Studio RPC 与真实 Store，未重复全量。

## 最终同源结论

运行源码 `ae5a6d2b42d6858eaf67770f39ec3737f43f7440` 正反 **23/23**。最终验证提交 `bd63baeda4b7d544d8bc0cf26389bfdf3471a557` 相对上述运行源码只改 `tests/photography-restore.test.ts`，实载产品源码一致。候选及旧读端均使用 Chromium 148.0.7778.96，零外联、零页面错误。 [用例、实载指纹及 ZIP 目录](evidence-ae5a6d2/scope-browser.json) · [运行源码与最终验证提交](evidence-ae5a6d2/source-equivalence.json)

- 真实图像 put 成功后中断，读回中文「资料库事务中断」，全部七表保持同一散列；解除故障后显式再次导入，两个原作品及两份正式片收据完整恢复。中间修订已给出可读原因，最终版进一步保持旧工作台依赖的原中文。 [中间修订原证据](evidence-6e73d25/scope-browser.json) · [最终原始记录](evidence-ae5a6d2/scope-browser.json)
- v3 keep 保持旧正式片回收时间、原作品与图像、两份收据各自的原操作号。按原内容重放只读返回，同号不同选择拒绝。copy 保持稳定镜号，新计划、作品、任务、图片和重放键各自闭合；不能用原操作号在副本回读。缺旧收据、缺资产、缺图片字节及改动字节均独立通过零写负例。
- 候选原工作台实作上传预检、keep、读取旧回执、旧原号重放和导出。重导的归档中正式片闭包及旧图字节 SHA-256 与原包一致。隔离旧读端恢复兼容包后拒绝原 v3，原 v3 文件与旧目标库均保留。 [v1 原件](evidence-ae5a6d2/valid-v1.zip) · [v2 原件](evidence-ae5a6d2/valid-v2.zip) · [v3 原件](evidence-ae5a6d2/valid-v3.zip) · [原接口重导 v3](evidence-ae5a6d2/workbench-v3-roundtrip.zip) · [原始字节散列](evidence-ae5a6d2/SHA256.txt)

在 D 盘用归档的两个固定提交构建，核对两份 build JSON。将本次进程 TEMP/TMP 指向 D 盘独立目录，设置既有 `CHROMIUM_PATH` 和 `PLAYWRIGHT_CORE`，运行 `node browser-l2.mjs 候选build.json 旧读端build.json D盘证据目录 --expect-readable-abort`。附录构建 JSON 与本次运行所用目录对应。 [候选构建](evidence-ae5a6d2/candidate-build.json) · [旧读端构建](evidence-ae5a6d2/old-build.json)
