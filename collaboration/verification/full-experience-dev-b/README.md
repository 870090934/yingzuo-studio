# P04／P08 独立审核证据

本目录的 TypeScript 不参与运行包，供总控、主开发与 DEV-B 联审。代码直接调用既有只读 Store 适配器与分镜编译器。合成权限来自测试宿主，仅用于核结构、过期和撤权，逐图传输角色样例使用人为构造的同源回执。

## 复跑

在 #115 同基线的隔离源码树使用 Node 24 和锁定依赖。

```powershell
npm ci --offline --no-audit --no-fund
npm run check
$probe = 'collaboration/verification/full-experience-dev-b/read-only-review.test.ts'
.\node_modules\.bin\tsc.cmd --ignoreConfig --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022,DOM,DOM.Iterable --resolveJsonModule --skipLibCheck --esModuleInterop --types node,chrome,react,react-dom $probe
node --import tsx --test $probe
node --import tsx --test tests/global-agent-g1.test.ts tests/storyboard.test.ts tests/category-reverse-actions.test.ts
node --import tsx --test --test-concurrency=1 'tests/*.test.ts'
```

## 本轮记录

- Node v24.16.0。类型检查、审核样件严格类型检查通过。样件 6/6（末轮约 0.52 秒），原定向 20/20（约 1.63 秒），串行原回归 746/746（约 163.52 秒）。
- 已验真实只读路径仅访问 creations/jobs/assets，事务全为 readonly，所有数据表前后相同。B11 对冻结前后两份已授权投影执行纯比较，测试确认原输入不变、无批准或操作编号。现用宿主中权威签批、账本和执行计数的跨入口联验尚未运行。
- 同 ID 原请求出现两次时凭位置分别还原 source／identity。不同 attempt、缺记录及同位置冲突返回未知。真实来源接线保持归档选图，原 attempt 未联验时不会补逐项角色。
- Series 用原九镜计划非连续选两镜，编译输出仍依计划顺序。本地普通素材无父作，已有工作使用真实 Creation 的底图。此证据未点击产品入口和新多选控件。分镜依赖与预算、正式片和回退保留在后续验收。
- 所有实验使用隔离数据库或合成通道，运行代码和本机安装未变。正常产品浏览器操作、模型实测及产品矩阵仍待准入。

## b38c2b4 续审复跑

统一规格固定于 `b38c2b462de24feef23c8db26ff7324179468fae`。既有 P04/P08 的总包产品用例仍以正式候选验收为准。末轮严格类型检查通过，隔离样件 7/7（约 0.49 秒）。[统一 P04](https://github.com/870090934/yingzuo-studio/blob/b38c2b462de24feef23c8db26ff7324179468fae/collaboration/experience/spec/P04/README.md) · [统一 P08](https://github.com/870090934/yingzuo-studio/blob/b38c2b462de24feef23c8db26ff7324179468fae/collaboration/experience/spec/P08/README.md)

- B11 同目标同值去重，并保持异值冲突、已知锁和原输入。受信确认前真实工作台的事务、批准缓存、作业计数，仍须在同一候选联验。样件比较已授权数据，不负责组装真实权限、引用版本或配置 owner。
- P08 在实际 JobManager 与隔离 Store 写入三条合成原作业，然后尝试跨修订重排和非连续选择。带 forceNew 的活动镜和中断镜返回原 Job 与原冻结修订；同组仍有活动镜时，常规同指纹请求可读回已完成镜。三条存量记录前后相同，通道调用为零。额外负例确认新请求仍要先通过当前素材守卫，失效样片不能用复用旁路。核对已有作业状态仍走原 Job 编号。
- 现有作品归档只证明冻结选图；逐图发送、角色与通道回执仅取可核实的同一原 attempt。缺证显示未知。原费用未知时查原号，禁止重发或产生新增费用。跨镜依赖、并行候选、锚点与正式片保持独立待准入。

## #117 隔离联验

在候选源码树运行 `npm run build` 后，使用 `PLAYWRIGHT_CORE` 和 `CHROMIUM_PATH` 指向本机验证运行时。以下命令复制扩展到独立目录、移除 Native 和网络权限、将模型通道换为本地合成桥，并输出 JSON 及界面截图。工作台与 IndexedDB 使用原产品代码。

```powershell
$env:TEST_SOURCE_SHA = git rev-parse HEAD
node --import tsx collaboration/verification/full-experience-dev-b/verify-workbench.mjs
```

| 用例 | 隔离证据 | 仍需验证 |
| --- | --- | --- |
| P04-01 | 资产详情和最大化作品页复用同一个冻结审阅。已保存草稿中的艺术锁和失效的姿态场景关联可定位。审阅前后核对草稿、任务、作品、资产、模板、偏好。 | 同次原通道逐图证据和历史版本权限联验。 |
| P04-02 至 04 | B11 样件验证同值去重、冲突检测和锁保留。候选界面可进入原配置器核对，当前对照为只读。 | 资产岗的版本化方案写入、受信采用、共用回执与精确撤销。 |
| P08-01 至 02 | 两种来源从真实资产入口打开，普通源只提交第 1、3 镜，选中状态随镜头移动。作品入口提交第 2 镜，冻结携带实际父作和当前底图。原 Job 复用另有 Store 定向样件。 | 系列编辑留在当前会话，支持主动导入或导出分镜文件。跨会话持久化系列及候选列表仍需共用宿主。 |
| P08-03 至 05 | 原分镜与专业测试验证场景、画幅、姿态及特效的锁和隔离行为。候选通过本地合成通道。 | 跨镜依赖、独立并行候选、正式片 CAS、锚点替换、系列批量导出和真实视觉验收。 |
