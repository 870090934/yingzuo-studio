# 首版实包前端联验

被测隔离包源码固定 `7795a5a0dd5a7b531ec9971faa7b76f69da89e90`，Chrome 回读版本 `0.1.67.1`、扩展 ID `njiggaadepdfngcneidcciogcaiacpnc`。ZIP SHA-256 为 `82027ddf023afc84a122e626fbc45756535db078de6cc4bd0cb5d7c44b14daa1`。装入文件、ZIP 内文件和清单逐项相符。入口由 Chromium 扩展图标启动，独立测试资料位于候选 `verification/frontend-JoYDAC`，无需演示页授权。

[前端实施附件 #105](https://github.com/870090934/yingzuo-studio/pull/105) · [机器记录](evidence/browser-results.json) · [窄窗](evidence/375px-实际工作台.png) · [确认](evidence/确认选择性应用.png) · [回执](evidence/所选项目回执.png) · [预算](evidence/正文与附件分层预算.png) · [六库写回对象](evidence/摄影组合写回目标.png) · [已采用 Look 冻结预算](evidence/已采用Look冻结预算.png)

| 前端用例 | 本轮记录 |
| --- | --- |
| FI-FE01 正常入口 | 实包通过。图标打开真实 Workbench，助手显示本地规则、空摄影目录、键盘收起后回到入口。嵌入仅导向独立窗口由源代码核对，隔离包没有网页 content 脚本。 |
| FI-FE02 范围 | 实包局部通过。两个同名样片、两个同名人物仅返回本次勾选、已选对象。源/模板版本变更、旧会话与来源拒绝由 installed-agent 定向自动测试通过。 |
| FI-FE03 差异 | 实包通过。取真实模板预检，排除光影，明确显示镜头派生画幅；按 Esc 后草稿画幅仍为 1:1。 |
| FI-FE04 实际采用 | 实包通过所选镜头写入与光影排除，并保留手写正文。双窗口竞争、过期版本及原号幂等由 installed-agent 定向测试通过。 |
| FI-FE05 原操作 | 实包通过。测试仅丢弃后台已提交后的传输结果，真实 UI 双击产生一次确认。按同一原操作号只查询一次，存储及回执相符。非跨浏览器重启恢复。 |
| FI-FE06 缺能力阻断 | 实包通过。无可验证报价或隔离任务通道时显示具体原因，作业数为零。 |
| FI-FE07 隔离任务 | 未映射到本包的正常助手任务提交；未将 G3 演示桥当成实包执行。 |
| FI-FE08 GA40 | 实包在 320/375/570/1024/1440 像素键盘进入和退出焦点正确，无横向溢出。授权确认和原操作由正常工作台键盘实测。 |
| FI-FE09 六库保存 | 实包通过。现有色彩工作室勾选六库，回读 schema 1 和六个正式 owner。 |
| FI-FE10 写回配置器 | 实包通过所选光影记录版本递增、其他配置器版本不变，草稿配方 ID 与完整草稿保持。错锁、过期库和冲突另以已有定向用例核对。 |
| FI-FE11 配方采用／历史 | 实包「使用这套」持久读回所选配方。生成冻结部分未执行，沿用 #103 离线与候选统一验收。 |
| FI-FE12 M13 | #86 集成祖先已核。重排、删除、同名重建、旧无 ID 在 `parameter-locks.test.ts` 通过，本次实包没有另造一笔真实多灯写入。 |
| FI-FE13 原流程／备份 | 前端定向和 #103 已有隔离回归。统一候选的升级回退由主开发的 PK 验收另记录。 |
| FI-FE14 包来源 | 本脚本逐一对照 SHA、ZIP、解包文件及 Chrome 装入路径、版本、ID；外联和页面异常均为 0。 |
| FI-FE15 待验边界 | 跨浏览器恢复、通用新资产、供应商实际取消、真实成片、真实账户费用及现用覆盖仍待范围或授权。 |
| FI-FE16 PB | 实包读回三种文本单位、48,000/32,768 的不同层、样片与人物图的实际顺序。34,000 UTF-16 原文仍在编辑器，明确指出原生超限，零作业。九镜、旧身份与附图实际限制另通过提示词预算定向测试。已采用 PS01 短正文的工作台预算和原生成确认共用冻结包装散列、画幅和逐图顺序，零作业。 |

定向测试 `installed-agent`、`prompt-budget`、`prompt-budget-queue`、`parameter-locks`、`photography-restore` 共 21 项通过。旧工作台、需求 UI、Look 生成展示共 98 项通过，测试有既有 React 控件告警。G1、G2 和 GA40 既有离线浏览器回归通过。P01 的新跨库草稿写入与 P02 的旧版可编辑恢复保持待决。仅使用隔离资料中的自制色块和文字，外部生成未执行。

## 复跑

在安装依赖的 Node 24 工作树执行。使用 `PLAYWRIGHT_CORE` 及 `CHROMIUM_PATH` 指定已有测试依赖。脚本会新建自己的隔离 profile，保持统一回退脚本使用的 profile 原样。

~~~powershell
node collaboration/verification/first-install-frontend/verify.mjs "D:/YingzuoStudio/candidates/7795a5a0dd5a7b531ec9971faa7b76f69da89e90" --active-look
node --import tsx --test tests/installed-agent.test.ts tests/prompt-budget.test.ts tests/prompt-budget-queue.test.ts tests/parameter-locks.test.ts tests/photography-restore.test.ts
~~~
