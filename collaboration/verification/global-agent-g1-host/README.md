# 全局创作 Agent 的 G1 宿主验收

工程基线为 0.1.67（3a055f6a），规格固定于 [#94](https://github.com/870090934/yingzuo-studio/pull/94)。专业岗 [#95](https://github.com/870090934/yingzuo-studio/pull/95) 的两个提交按原内容纳入，合成适配器实际调用 buildProfessionalSystemPrompt。源文件固定于 474ba1eca8445b709e607fa94a6836eb241792d6。宿主为进程内接口，供隔离测试和侧栏注入。

| 用例 | 实际执行及判定 |
|---|---|
| GA01–04、GA12 | 原专业夹具 12 组 18 轮通过同一个 discuss。另测指定另一套、编号、具名方案和其他目标。计划 ID、修订来自受信范围。向本地系统帧传专业知识选择，资料文字与用户意图分开。原简报“直接出九张”停在 NEEDS_AUTH。 |
| GA05–06 | 枚举八领域及真实 workspaceParameterLibraries，包括六个摄影配置器和六个独立专业库。技法只读 ArtStyle 原目录。注入另一份注册库后，以同一查询代码找到其真实选项。 |
| GA07–08 | 两张同名图和两张同名卡按 ID、修订消歧。卡另需卡 ID 范围。检索前后已选列表相同，隐藏任务及已删除图片不展示。 |
| GA09–10 | 默认仅检索所选图片，授予目录范围才使用 assets 游标。异步等待期间撤权、过期或切换空间时不返回数据。合成外发帧逐个重读显式许可的固定图片元数据，整批失败时无帧。无像素或传输服务。 |
| GA11 | 冻结作品的快照摘要、当前草稿修订和分镜版本分别核对。同一作品 ID 被换内容时旧引用返回 STALE。 |
| GA13 | fake-indexeddb 中打开真实 Store 表，监测 IDBDatabase.transaction 模式，比较调用前后七张表；读取均为 readonly。账本缺失返回 BLOCKED_MAPPING。任务状态直读，素材图片表与原图未进入读路径。 |
| GA14 | 旧 preparation/workbench-actions 的 32 项断言，包括原反推取样片、队列回收与普通生成。在未装配新宿主的原入口执行。 |

## 接口与范围

从已打开的本空间 IDBDatabase 构建 readonlyAgentReader，再以 createAgentSession(reader, getScope) 创建会话。scope 由宿主管理，每次授权变化递增 revision；不得把客户端提供的范围对象直接作为 getScope。页面结果按 sessionId/scopeRevision 绑定。专业和前端可以共享 src/shared/global-agent.ts 的 AgentSession。合成适配器位于 src/background/global-agent-synthetic.ts，唯一意图裁决在宿主 discuss。

- 图片版本为本次最小元数据的摘要，人物卡用 updatedAt 和 activeVersionId。照片像素、人物卡正文、历史正文、URL 均未开放。
- read_context 返回可证明的已采用选项编号、保存的字段锁和版本；纯文字历史块或缺编号的块阻断。复杂灯层与逐叶区锁尚无完整投影。
- 本阶段未创建持久授权、预算或审批记录。受信范围注入由本地夹具提供。真实提供方、像素外发、整套写回、生成、取消和费用待后续门。
- 分镜只展示获准镜头的目的与镜头自带画幅；共享事实与穿透到各专业层的有效值待映射。任务只读本地 job 状态，供应商回执留给原任务入口。
- 原 Look open/check 涉及账本或审批。registry 将专用 Look 流程、准备工具、继续创作、保存方案和设置列为待接入。对话识别是本地受限规则，尚无真实模型的自然语言或成片结论。
- GUI 另由前端岗在独立树联调。常用 Chrome、个人数据库及 Native 安装保持原版本。撤去本 PR 即可回退新增的进程内能力，无持久格式迁移。

## 复现

在隔离源码树的根目录使用 Node 24。results.json 记录本树实际返回的意图、状态和通过的测试名称。重放两次得到相同内容摘要 3e1c882e867b71f79639cd533994e0f17ffe18e8aa07397e308968487d41ebbf。原错绑及修正前后记录保存在同级 global-agent-g1/professional 下。

~~~powershell
npm ci
npm run check
node --import tsx collaboration/verification/global-agent-g1-host/replay.mjs
node --import tsx collaboration/verification/global-agent-g1/professional/replay-host.mjs 474ba1eca8445b709e607fa94a6836eb241792d6
node --import tsx --test --test-concurrency=2 "tests/*.test.ts"
npm run build
~~~
