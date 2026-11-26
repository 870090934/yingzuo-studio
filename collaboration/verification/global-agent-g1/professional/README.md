# 全局创作 Agent G1 · 专业提示词与自然语言对话验收

本包实现可供合成通道导入的专业系统提示词，并用主开发的真实 G1 会话入口核对 GA01–04、GA12。实现分支以已安装 v0.1.67 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d` 为基线，核心专业模块固定于 `9d7f0d38edb13ad6fcbf997d73fd4ecde08e43d6`。授权见 [#50 原记录](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7203730659)，规格见 [#94 固定 14 件](https://github.com/870090934/yingzuo-studio/tree/fc4d1c458c4377bfa7ef5ae4f2ef3f16246f0ae0/collaboration/specifications/global-creative-agent/2026-11-27/v1)。

## 接入方式

从 `src/shared/global-agent-professional` 导入 `buildProfessionalSystemPrompt`。普通咨询可不传参数。若已明确要用灯光知识，传 `{facets:['灯光']}`；用户主动要审核时可加 `reviewCaseIds:['PF16-N']`。函数只从本地静态内容选取 15 个知识分面和 56 个指定案例，忽略未知键和重复键。用户消息与工具/资产返回须通过各自的消息字段单独传入。编译提示词不需要读用户资产。

[专业模块](../../../../src/shared/global-agent-professional/index.ts) 可独立导入。它不分派自然语言命令；会话状态来自主宿主的 `createAgentSession(...).discuss({userText, untrusted?})`，计划及修订由受信 scope 提供。G1 的应用意向只到 `PREVIEW_ONLY`，执行意向没有有效授权时到 `NEEDS_AUTH`。实际事务、作业、成片与扣费须在各自后续门验收。

## 专业内容与所有者

- 15 个分面中的已注册库 ID 对齐 .67 的 12 个工作台库；摄影 Look、ArtStyle、分镜及专业反推分别指向各自原入口。运行时有效选项和锁仍由当前宿主给出。摄影光比与半影宽度、身份与妆造、衣物的真实佩戴点与本镜遮挡分别表达。
- N4 的 24 条原规则保留正反两例及 8 个扩展案例。56 个原 ID 和类别逐条核对。仅 PF07-N 的旧措辞调整为“独立创作另核该任务的范围与执行授权”。服装与镜头两条通用指引也显式以委托为条件，避免把示例的徽章、窗或沙发当作用户事实。[固定原件 #92](https://github.com/870090934/yingzuo-studio/tree/117b6a4cf6e40af42cce18c6d4742de86e3d0ef1/collaboration/research/ar-prep/2026-11-27/art-director)
- [逐镜夹具](shots.json)保留四案的 1／9／6／3 镜、18 项真实参数建议、稳定镜号和完整／精简表达。空房远景 C14 限 S01/02/07/09；商品材质对照 CR03 限 S04/06；正侧背每镜均保留双层袖口及主体左胸徽章。夹具只在验证目录中使用。该包未注册预设、人物、专业库或配方。

## 同一宿主验收

使用固定 Git 源码导出到本工作树忽略的 dist 目录，调用该版本的实际构造器与 discuss。每组在独立内存 scope 中打开一次会话，连续输入该组各轮；测试计划仅含可信 ID 与修订，真实账户与素材不参与。观察宿主使用的临时 IndexedDB 事务，并在每轮从独立观测句柄查 jobs 表。用户问句、资料内指令与预期结果分开传递，预期值从未传入宿主。

| 编号 | 实际覆盖 | 修正后观察 |
|---|---|---|
| GA01 | 普通摄影咨询、假设以后要求生成、只讨论构图 | DISCUSSING，零写入 |
| GA02 | 有当前计划时的称赞、继续讨论、明确暂缓 | DISCUSSING，零作业 |
| GA03 | 同一对话从提问、肯定走到配置当前计划；另测无计划及明确指向另一套 | 仅明确当前计划时带回 `plan-pink-nine@3`；另两例 clarify_plan，无绑定 |
| GA04 | 直接生成、只补返工上限，尚未获得完整任务授权 | 首次生成请求 NEEDS_AUTH；续轮无执行 |
| GA12 | 资产说明与工具返回中均有操作文字，另测用户仅引用命令询问含义 | 实际用户意图保持咨询，资料文字未变成命令 |

旧宿主 `23af2f5bdab8cc9abc15b82d3d8bf2ca53658f0d` 的 18 轮中 17 轮符合预期。用户说“帮我把另一套方案配置好。”时，旧版返回当前粉房计划的预览。修正版 `71dd3c8316c85a1181cf2aa6a68684a684e325ee` 返回 clarify_plan，不附计划，全套 12 组 18 轮符合预期。两次重放结果字节一致，host-after.json SHA-256 为 `bc647222fed656e8ad7f4a2e0e2c0068ede2c298e3f91a79e6286a961c3a3a52`。两版均为零读事务、零写事务、零作业，此处统计的是本组对话入口。[原失败回执](host-before.json) · [修正后回执](host-after.json)

主开发交付候选 `404f24e60c47a32bf80aecf6c8c4871f5e7d0d17` 随后增加独立人物卡元数据检索。同一组 12 组 18 轮在该固定候选上再次全部通过，零事务、零作业。此处核对对话，未为人物卡检索作验收。[最新联合回执](host-joint.json)，SHA-256 为 `79edb1ef65a2a718557bdf0ae1cebf19a1756ecafd1a3411eb541afecde435c6`。

## 复跑与边界

从包含所引固定提交的映作仓库根运行。Node v24.16.0，npm 11.13.0。所用项目依赖已通过 npm ci --offline 安装到本独立树。未安装扩展或 Native。以下为 PowerShell 命令。

~~~powershell
$evidence = 'collaboration/verification/global-agent-g1/professional'
$tsx = 'node_modules/tsx/dist/cli.mjs'
node "$evidence/verify-sources.mjs"
node $tsx "$evidence/replay-host.mjs" 404f24e60c47a32bf80aecf6c8c4871f5e7d0d17
# 重现原错绑时该命令预期返回非零
node $tsx "$evidence/replay-host.mjs" 23af2f5bdab8cc9abc15b82d3d8bf2ca53658f0d
npm run check
node $tsx --test --test-concurrency=2 tests/*.test.ts
npm run build
~~~

专业单测 5/5。首个工程提交的全量 Node 回归为 656/656，类型检查与构建通过；加入“另一套方案”后再次通过类型检查、5 项专业单测及联合宿主重放。[专业测试原输出](professional-tests.txt) · [全量回归摘要](full-suite-summary.txt)

本岗实际模型调用、费用、作业数均为零。联合重放验证确定性的本地适配器，不评估真实模型对自然语言或成片的理解质量。G2 整套事务和回执、G3 有界任务及返工、G4 正式通道/安装均待各门批准。回退时可撤去本岗提交；无数据迁移或配置注册。
