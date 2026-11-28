# 统一后端 P06 宿主复验

受测候选 `4d6d3dd8b1ac556dd9c3ee23202b52fda56fb613` 从 #117 基线 `2a818128fce998df59d28e7345040f9e88cf5593` 继承 P06。已对导出的 546 个源码、Native、测试、构建、依赖和接口文件核对 Git 对象，文本允许 Git 换行转换。Node 24.16.0 类型检查及完整 Windows 构建通过，扩展 49 文件、Native host.cjs、启动器与扩展 ID 已留摘要。全量串行 **867/867**，零失败、零跳过；下面八组另行执行，**138/138**。两组统计有重叠。[运行及指纹](evidence/run.json) · [全量 TAP](evidence/full.tap.gz) · [逐例名称、脚本与计数](evidence/modules.json) · [统一接口与依赖](接口与依赖.md)

## 八个模块原有能力

| 模块 | 另跑用例 | 本轮从原入口验证的行为和边界 |
| --- | ---: | --- |
| P00 设置与绑定 | 6/6 | 白模、线稿可分别冻结已登记模型；探针只回允许的能力字段；持久设置间隔发生后继写入时，旧撤销不能覆盖新值。实际工作台快速设置保存模型偏好。本轮连接器为离线替身，凭据和远端能力未参与。[TAP](evidence/P00.tap.gz) · [工作台](evidence/workbench.json) |
| P02 工作台 | 9/9 | 四个主页、五种宽度、明暗主题、原选择器返回触发位置、搜索与通知读取当前 AppState。切换页或取消选择保留当前草稿与任务，只有明确选择才换样片。旧稿并发保存复核预期值。启动器和系统安装未在本轮操作。[TAP](evidence/P02.tap.gz) · [工作台](evidence/workbench.json) |
| P04 专业混合 | 20/20 | 已注册的 professionalMix.review 核对两套来源零写入；选 camera_variation 画幅交原采用入口，旧窗口拒绝、原号回执和撤销均实测。单字段、同值多来源、锁及光影包装另由专项核对。未注册映射保持受限。[TAP](evidence/P04.tap.gz) · [真实目录及账本](evidence/mix.json) |
| P05 导演 | 17/17 | 单张合成草稿中，对话/建议入口对同一方案给出相同差异，取消零写，仅采用用户勾选的一项。丢失撤销回包只查同一原号，后继改稿使旧撤销过期。原 G2 摄影组合的可写范围限于已登记字段和单张工作台；见下方系列反例。本轮没有远端推理或自动生图。[TAP](evidence/P05.tap.gz) · [双入口](evidence/director.json) |
| P07 作品与原任务 | 14/14 | 原作品详情展示父作品、冻结与缺图，归档选择不改旧任务。正式片从 r1 替换到 r2，第二窗过期写拒绝，回包丢失后刷新仅以同一 requestId 查询。归档 keep/copy 和损坏包拒绝由专项覆盖。历史缺送达证据继续显示缺项。[TAP](evidence/P07.tap.gz) · [作品与正式片](evidence/workbench.json) |
| P08 静态系列 | 11/11 | 正常分镜界面选两镜、重排后仅将所选稳定 shotId 对应的位置 2、3 送入原队列，冻结修订均为 2；专项验证并行、共享反推、失败及中断核对。此处证据截至本地冻结/合成作业，未评估真实镜头画质。[TAP](evidence/P08.tap.gz) · [逐镜冻结](evidence/workbench.json) |
| P12 配方与阶段 | 40/40 | 实际采用确切配方 v1，单白模及反推＋线稿按精确作业 ID 运行；下游使用本次线稿。续作一次提交、两次原号查询。缺源、空选择、错用专业入口、无 provider、任意 DAG 等六种负例无新增派发。远端模型与未注册执行适配器未测。[TAP](evidence/P12.tap.gz) · [实际阶段和父作](evidence/recipe.json) |
| P13 旧入口兼容 | 21/21 | 原生成按钮冻结两组相反掩码：仅参考时保留来源、正文长度 0；仅正文时关闭来源、正文长度 13。清空后重开、分类历史筛选和选历史图不自动勾发送通过。真实模型对图像的解读不在这些断言内。[TAP](evidence/P13.tap.gz) · [两份冻结摘要](evidence/workbench.json) |

## 两次未通过的尝试

- 串接所有旧前端探针时，选镜探针先保存了系列计划。下一项 G2 画幅采用探针以为自己仍在单张草稿，等不到单张预检。保留首次超时，另在同版重新取出当时工作台可见信息：草稿带 storyboard，宿主提示缺少已核实的映射。原 G2 入口对带 storyboard 的草稿显式拒绝。分开的单张 profile 走同一制品通过了双入口原号采用和撤销；系列的限制仍然有效。[首跑](evidence/browser.log.txt) · [复现与实际提示](evidence/combined-diagnostic.log.txt) · [原条件](../../../../src/background/global-agent-g2.ts)
- 旧 P14 浏览器探针首启时，其验证根目录白名单拒绝了通用宿主证据路径，尚未启动产品。用同一 SHA 的完整导出和同一构建制品在探针规定的专用 D 盘子目录复跑。三种浏览器工作副本实载的 ui.js 均与原构建逐字节相同；各 worker 与 manifest 按实际注入分别记录。P14 原 JSON 的 digests.ui 实际是 index.html 的摘要，本轮同时补记 ui.js 与 index.html 的摘要。[路径拒绝](evidence/recipe.log.txt) · [制品对应关系](evidence/run.json)

## 复跑

在 D 盘新目录导出上述 SHA 的 Git 归档，使用同一锁文件的现有 Node 依赖。将 TEMP、TMP、TMPDIR、npm 缓存和浏览器 profile 指向该次隔离目录。在导出目录运行 `npm run check`、`npm run build` 和 `node --import tsx --test --test-concurrency=1 --test-reporter=tap "tests/*.test.ts"`。用 `python module-checks.py <导出目录> <新结果目录>` 另跑八组。完整原始 TAP 解压后的 SHA-256 见 run.json。

浏览器使用 Chromium 148、本机合成图片、独立 profile 和真实 IndexedDB。本轮原检查脚本及入口如下，专用目录沿原脚本要求：

- 工作台、正式片、导演：`prepare-browser.mjs <导出目录> <专用目录/extension>` 生成仅用于验证的副本，再运行 [verify-installed.mjs](../../full-experience-fe/verify-installed.mjs)。工作台组附 `--require-readable-references --surfaces --resumed --local-request --series-and-freeze --protected-prompt --exact-recipe --formal-selection --restore-formal-receipt`；单张导演组用独立 profile，附 `--director-adoption --director-undo`。
- 专业混合：用同一源码及构建副本在 D 盘 worktrees 下的专用临时目录运行 [verify-professional-mix.mjs](../../full-experience-dev-b/verify-professional-mix.mjs) 的 `--registered` 模式，使用产品已有的注册入口。
- 配方和原队列：在 D 盘 full-experience-spec 验证根目录运行 [offline-loop.mjs](../../../experience/spec/P14/offline-loop.mjs)，传入同一源码目录、独立输出目录和完整 SHA。本地合成桥替换 Native 边界，实际 JobManager 及持久化照常工作。

以上浏览器成功场景分别记录零外联、零页面错误。运行均限于隔离制品和合成资料。
