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
| G-04 并发与中止（v3） | 两个实际 Store 连接写同一目标，失败保留竞争写入且无半份恢复。图像 put 已成功后触发真实 IndexedDB abort，等待完整回滚，返回可读的事务中断原因。解除故障后明确重新导入，复查两份回执。 |

原工作台的旧作品“未知”界面和完整工程回归由原主开发、独审另取证。本岗跑实际 Studio RPC 与真实 Store，未重复全量。

## 事务错误回传修订复验

运行源码 `ae5a6d2b42d6858eaf67770f39ec3737f43f7440` 正反 **23/23**。该轮验证提交 `bd63baeda4b7d544d8bc0cf26389bfdf3471a557` 相对上述运行源码只改 `tests/photography-restore.test.ts`，实载产品源码一致。候选及旧读端均使用 Chromium 148.0.7778.96，零外联、零页面错误。 [用例、实载指纹及 ZIP 目录](evidence-ae5a6d2/scope-browser.json) · [运行源码与最终验证提交](evidence-ae5a6d2/source-equivalence.json)

- 真实图像 put 成功后中断，读回中文「资料库事务中断」，全部七表保持同一散列；解除故障后显式再次导入，两个原作品及两份正式片收据完整恢复。中间修订已给出可读原因，最终版进一步保持旧工作台依赖的原中文。 [中间修订原证据](evidence-6e73d25/scope-browser.json) · [最终原始记录](evidence-ae5a6d2/scope-browser.json)
- v3 keep 保持旧正式片回收时间、原作品与图像、两份收据各自的原操作号。按原内容重放只读返回，同号不同选择拒绝。copy 保持稳定镜号，新计划、作品、任务、图片和重放键各自闭合；不能用原操作号在副本回读。缺旧收据、缺资产、缺图片字节及改动字节均独立通过零写负例。
- 候选原工作台实作上传预检、keep、读取旧回执、旧原号重放和导出。重导的归档中正式片闭包及旧图字节 SHA-256 与原包一致。隔离旧读端恢复兼容包后拒绝原 v3，原 v3 文件与旧目标库均保留。 [v1 原件](evidence-ae5a6d2/valid-v1.zip) · [v2 原件](evidence-ae5a6d2/valid-v2.zip) · [v3 原件](evidence-ae5a6d2/valid-v3.zip) · [原接口重导 v3](evidence-ae5a6d2/workbench-v3-roundtrip.zip) · [原始字节散列](evidence-ae5a6d2/SHA256.txt)

在 D 盘用归档的两个固定提交构建，核对两份 build JSON。将本次进程 TEMP/TMP 指向 D 盘独立目录，设置既有 `CHROMIUM_PATH` 和 `PLAYWRIGHT_CORE`，运行 `node browser-l2.mjs 候选build.json 旧读端build.json D盘证据目录 --expect-readable-abort`。附录构建 JSON 与本次运行所用目录对应。 [候选构建](evidence-ae5a6d2/candidate-build.json) · [旧读端构建](evidence-ae5a6d2/old-build.json)

## 普通 v1/v2 任务占号补验

普通保留和副本场景均使用上节已经入档的同一份 v1/v2 实际 ZIP。两份清单均无正式片附加清单。修订前后的输入尺寸与 SHA-256 一致。切点位于真实 `importBackup` 已规划单一写事务后、该事务实际开始前。另一独立 Store 连接先完成占号、替换尝试或删除。以该连接已经合法提交后的七张表和图片字节散列为零差量基线。 [v1 原件](evidence-ae5a6d2/valid-v1.zip) · [v2 原件](evidence-ae5a6d2/valid-v2.zip)

`ae5a6d2` 首测的 16 格中，4 格无竞争对照通过，12 格应拒案例被放行。直接目标以及实际重映射的副本任务号都可覆盖竞争者。保持同号任务时，原尝试改变或任务被删除仍会写入作品。已有同号异尝试时也会连错。v2 的错误写入还包含分类元数据。 [修订前原始复现](evidence-ordinary-ae5a6d2/scope-browser.json)

`439e5b597ee16dc711c6adea3a325a246e2f66b2` 用同一批字节复验 **16/16**。实际目标号遭竞争占用、应保留的原任务在规划后变化或消失、预先有同号异尝试，均返回「恢复期间作品关联任务已变化或被占用，请重新导入」。七表无额外变化，竞争者的任务和尝试保留，ZIP 文件字节一致。正常 keep 复用匹配原尝试，正常 copy 绑定实际重映射任务并保留已有原号。 [修订后的实际 Chromium](evidence-ordinary-439e5b5/scope-browser.json)

修订版新增 **8/8** 条缺旧 Job 对照。每个版本分别执行 keep、copy 的空目标和已有同号两种情况。目标未占用时，旧作品保留原任务编号，任务仍缺证；已有另一尝试占号时拒绝并保持各表。普通 ZIP 补验共 **24/24**。 [实载构建及原始证据散列](evidence-ordinary-439e5b5/SHA256.txt)

只复跑普通 ZIP 时，加 `--ordinary-zip-only` 参数。脚本从已入档的实际 v1/v2 ZIP 取值，逐份核对首轮散列。

## 最终候选同源复验

产品源码 `7d69266d3ef91f69202c357e263e1cb260e668a2` 使用同一构建的 Chromium 148 独立资料。三组实测均为零外联、零页面错误。负例按竞争连接完成后的真实 IndexedDB 七表、图片字节及原 ZIP 对照，验证候选额外写入为零。 [构建来源及制品指纹](evidence-7d69266/candidate-build.json) · [归档 SHA-256](evidence-7d69266/SHA256.txt)

| 复验组 | 通过 | 核对结果 |
| --- | ---: | --- |
| G-02、G-04 原 23 格 | 23/23 | 原工作台上传预检、keep、旧回执原号回读及重放、重导 v3。真实事务中断返回「资料库事务中断」，七表回滚，可重新确认导入。历史读端真实恢复 v1/v2，拒绝 v3 且原字节与旧库保留。 [原工作台与旧读端回执](evidence-7d69266/prior-scope-regression.json) · [重导 v3](evidence-7d69266/workbench-v3-roundtrip.zip) |
| G-04 普通 v1/v2 | 24/24 | 原 16 格及缺旧 Job 的 8 格。keep 对应原任务和尝试，copy 对应实际重映射后的任务。保留竞争写入，同号异任务、尝试变化或删除各自拒绝。旧 Job 确实缺失且目标空闲时保留原号和未知状态。 [普通 v1/v2 回执](evidence-7d69266/ordinary-races.json) |
| G-04 P06 原号及冻结 | 22/22 | v1/v2 分别验证 S1 原操作号及迟到稿目标，S5 原操作号、稿域、修订、预定尝试、配置快照散列、实际交接证据及结果尝试的差异拒绝。keep 的本地任务和 copy 的实际副本均保留正例原始身份。 [逐格原号及混合包回执](evidence-7d69266/p06-origins-mixed.json) |
| G-04 混合 v3 | 12/12 | 同一 ZIP 含普通作品与正式片历史。普通任务占号、保留任务或尝试变化、旧 Job 不兼容各自拒绝且整包零写。正常 keep/copy 均恢复普通作品和两份正式片收据，copy 继续使用新计划与新重放键。 [混合 v3 测试包](evidence-7d69266/v3-with-ordinary-work.zip) · [逐格回执](evidence-7d69266/p06-origins-mixed.json) |

前版 `ea834c190ad45fa8f5b86aa363937940ca9a39ce` 同测 **29/34**。P06 原号 22 格均通过。混合 v3 的五项真实失败分别为保留任务的尝试变更、保留任务被删除、已有不兼容任务、缺旧 Job 时 keep 目标被占，以及同情形的 copy。固定候选在相同字节五项均拒绝，且保留竞争连接提交的状态。首次衍生 ZIP 由打包默认时间决定；归档复验仅将测试打包时间固定，再跑前后两份制品。三份原始输入和三份对应衍生 ZIP 的 SHA-256 均逐份一致。 [前版首次回执](evidence-origins-mixed-ea834c1/first-packaging-report.json) · [前版同字节复跑](evidence-origins-mixed-ea834c1/scope-browser.json) · [原号 v1 测试包](evidence-7d69266/p06-origins-v1.zip) · [原号 v2 测试包](evidence-7d69266/p06-origins-v2.zip)

复跑普通 ZIP 使用 `--ordinary-zip-only`，复跑 P06 原号及混合包使用 `--origins-and-mixed-zip`，复跑原工作台和旧读端使用 `--expect-readable-abort`。本记录为 DEV-B 作用域独立取证。宿主整仓回归与放行沿原岗位回执。
