# 全局创作 Agent · 前端 G1

依据 [#50 负责人开工记录](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7203730659) 与 [#94 固定配置包](https://github.com/870090934/yingzuo-studio/tree/fc4d1c458c4377bfa7ef5ae4f2ef3f16246f0ae0/collaboration/specifications/global-creative-agent/2026-11-27/v1)。代码参考 0.1.67 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`，联调宿主和专业帧为 [#96](https://github.com/870090934/yingzuo-studio/pull/96) 的 `069c0218e3d19aaca0b33cf632870feb21176989`。原 [#93 前端研究](https://github.com/870090934/yingzuo-studio/pull/93) 的折叠、范围、差异、失效与键盘行为在本地工程会话中复用。

## 本轮行为

- 创作助手只有一个消息输入。合成宿主识别咨询、配置意图、方案歧义及生成待授权，前端渲染宿主给出的结果。没有模式开关。一句普通肯定不触发配置，明确指向当前方案的请求才关联宿主提供的方案版本。
- 整套差异可选展开，按专业模块展示原值、建议、引用和限制。G1 宿主返回方案 ID 和修订、没有真实逐项差异投影。验证页仅对同一会话、范围、方案 ID 与修订展示明确标为合成的多模块差异。版本不匹配时保留真实方案引用并显示 `BLOCKED_MAPPING`。
- 资产查询沿用实际 `search_assets` 和独立授权的 `search_cards`。同名项显示各自类型、标识和版本。检索与选图分开，界面不显示或加载原照。能力枚举展示已核实的读取映射与缺口。
- 会话依会话 ID 与范围修订归属。撤销范围会隐藏该范围内既有助手数据和检索结果，用户主动输入仍保留。关闭侧栏不停止等待；断开或停止等待时丢弃迟到结果，恢复连接后需主动发起新请求。
- 工程组件与适配器在 `src/ui/global-creative-agent/`，入口仅在下方隔离验证页。旧工作台、`App.tsx`、既有后台 RPC、数据格式及安装路径不变。没有实际应用、生成、模型调用或账户接入。

## 复跑

在独立工作树根目录，Node 24 和项目现有依赖下执行。现有 Chrome/Chromium 和 Playwright Core 可复用，无需新装。普通工程构建不挂载 G1 验证入口。

```powershell
npm ci --offline --no-audit --no-fund
npm run check
node --import tsx --test --test-concurrency=4 tests/*.test.ts
npm run build
$study = 'collaboration/verification/global-creative-agent-fe-g1'
Start-Process (node "$study/build.mjs")
$env:PLAYWRIGHT_CORE = '<本机已有的 playwright-core 包目录>'
$env:CHROMIUM_PATH = '<本机 Chromium 可执行文件>'
node "$study/verify.mjs"
```

浏览器脚本默认将截图和 JSON 写到本目录的 evidence，也可附一个输出目录。验证页使用主开发的 `createAgentSession`、`readonlyAgentReader` 和 `syntheticTurn`，由浏览器内隔离的 fake IndexedDB 提供种子资料，数据库初始化后才开始统计事务。无远程传输、真实账号、系统权限和私有素材。

## 证据与门禁

[浏览器记录](evidence/browser-results.json) · [桌面会话及整套差异](evidence/桌面-统一会话.png) · [375px 预览](evidence/窄屏-整套预览.png)

| 用例 | 前端联合离线证据 |
| --- | --- |
| GA01–04 | 同一会话内咨询、普通肯定、模糊方案澄清、配置引用和合成整套差异；#94 的九张原句到待任务授权。咨询和意图阶段零数据库事务。 |
| GA05、GA07–09 | 真实能力枚举、缺映射、同名图片/人物卡分离、始终保留原图选择、撤权后丢弃迟到结果。 |
| GA12–14 | 对话文字作为纯文本，真实只读适配无写事务，收起、停止等待和断开相互独立。现用工作台通过原工程回归。 |
| GA40 子集 | 隔离侧栏在 375、570、900、1280px 无横向溢出，Enter、Esc 和焦点恢复。G4 联合产品态仍待验。 |

整个浏览器实测记录为只读事务 6、写事务 0、对话 10，外部 HTTP/WS 和页面错误均为 0。GA06 动态枚举扩展与 GA11 冻结历史由宿主离线用例负责。真实外发、产品挂载、跨模块应用、实际任务、配额、真实账户通道、升级安装及真人图像均未执行。本 PR 不修改 #94 的验收矩阵；GA15–44 除前述隔离界面子集外保持待后续门禁。

回退仅撤下本前端工程提交或不挂载该组件。共享契约和宿主由主开发版本独立管理，无需迁移旧数据。
