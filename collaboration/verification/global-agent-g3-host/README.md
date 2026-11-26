# G3 有界任务隔离验收

基线是 [G2 联合候选](https://github.com/870090934/yingzuo-studio/commit/f0bb087c4585f86fa4a5ba43bb273b0ad5aac413)。验收编号取自 [固定规格](https://github.com/870090934/yingzuo-studio/tree/fc4d1c458c4377bfa7ef5ae4f2ef3f16246f0ae0/collaboration/specifications/global-creative-agent/2026-11-27/v1)。九镜焦点复用 [#95 的 AR02](https://github.com/870090934/yingzuo-studio/blob/d722e3e4d9bcfd493699af2d4ca55552b340d3ae/collaboration/verification/global-agent-g1/professional/shots.json)。

在独立 Chromium 148.0.7778.96 的临时浏览器资料中运行。浏览器使用原生 IndexedDB、原分镜编译器和 JobManager，逐镜实际写入 jobs、images、assets、creations 四张表，合成通道返回可解码的 3×4 PNG。新数据集包括一张身份色块和一张带版本的人物卡。local-unit 是测试计量单位；供应商消耗与结算未知。本轮浏览器证据记录 HTTP 请求 0、WebSocket 连接 0、页面异常 0。强制离线并禁用 service worker。

| 编号 | 实际覆盖 | 回执字段及未验边界 |
|---|---|---|
| GA27 | 9 个镜头分别获得 jobId、通道 ID、新资产 ID；9 段提交正文摘要互异。逐镜比对用途、构图画幅、原身份用途与附件摘要、冻结身份版本及作品快照。 | `nine.shots`；真实通道未发送。 |
| GA28 | 初次缺批准或授权过期不能入队；分别将最大张数、尝试数、预算设为低于所需，整批零作业、零提交。9 镜各 2 local-unit，预留和已提交各 18。报价未知则阻断。 | `nine.failures`、`unknownQuote`；未读取提供方账单。 |
| GA29 | 默认零额外输出，失败后不会自行再发；单独批准 1 次返工后，明确查询原通道号，确认失败才产生新作业。再次点旧作业无法增加第三次提交。 | `noRetake`、`oneRetake`；原 job 与重做 job 同时保留。 |
| GA30 | 首次合成通道提交断开，原 job 中断；点击 start 及 retry 均未新增请求，按原通道号核对并收回原图。 | `recovery`，一次提交；供应商回执丢失为本地模拟。 |
| GA31 | 向原通道号取消。收到合成取消后显示 cancelled；模拟未确认时仅登记本地停止请求，本地任务仍 interrupted，显式查询原号得到 cancelled 后才可结束。 | `confirmCancel`、`unknownCancel`；真实供应商取消/退款语义未验。 |
| GA32 | 作业只有中断回执、无输出资产时，评片返回 NO_IMAGE。 | `recovery.noImage`。 |
| GA33 | 针对九张实际回收的 PNG 执行逐镜评片，用独立 canvas 再次抽样比对尺寸和中心 RGB，对照冻结镜头目的、焦点及连续性。决策要求人工复核。 | `nine.shots`；合成色块不能验证真实身份、表演、审美或模型视觉能力。 |
| GA34 | 传入另一通道的授权遭拒，原合成通道中断后只查询原号。构建时校验浏览器验收包没有运行用的 Native、网页或 EvoLink 适配器。 | `nine.failures.unauthorizedChannel`、`recovery`、`bundledExternalProviders`；未做线上切换。 |
| GA35 | 本地宿主拒绝 web 授权，只有合成接口得以准备任务。 | 网页产品中能力缺失的呈现、真实网页工具能力仍待验。 |
| GA36 | 测试页面只装入自有 bundle，构建检查排除生产后台与 Native 入口。普通开发会话未接入。 | 隔离夹具范围；实际 Codex 产品会话的权限边界未验。 |
| GA37 | 其他 session、非本任务 job、撤权、无 review 权限分别遭到宿主拒绝。 | `nine.crossScope`；真实 MCP 暴露、传输和审批未接入。 |
| GA38 | 生成后身份图逐字节摘要与人物卡记录保持一致，累积九个独立结果资产，每张匹配其作品和原作业。 | `nine.inputSha256`、`nine.shots`；合成版本，不涉及私人资料。 |

**首次红项与修正。** 第一次 Chromium 重放停在 `bounded → host.prepare()`，结果为 `BLOCKED_MAPPING`。原编译器在 `src/shared/domain.ts` 采用 `count = storyboard.total`，九镜冻结的每条快照均记总数 9。G3 早期断言要求快照 count 等于 1，误拒了真实九镜。现以原编译器总镜数校验快照，每镜的独立作业和单张输出由原队列保证。相同九镜输入已通过；机器记录见本目录 browser-results.json。

**事务与授权回归。** 隔离存储回归还在任务持久入队后、通道提交前暂停一次真实调用链并撤回授权。队列保留原任务，通道提交次数与已用合成单位均为 0。另一次在写入同一事务时主动触发失败，任务和账本均回滚。运行 `node --import tsx --test tests/global-agent-g3*.test.ts` 可复现此组用例。保留的预算是批准的上界，`submittedUnits` 记录交给合成通道的计量；真实供应商账单需要对应通道回执。

**复现。** 在工作树根目录使用 Node 24、已安装的依赖和 Playwright Chromium。输出参数可指定到临时位置，便于保留已提交的原始回执。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
node collaboration/verification/global-agent-g3-host/browser.mjs "$env:TEMP/yingzuo-g3-result.json"
~~~

browser-results.json 保存原始 ID 与实际像素，正文使用 SHA-256；每次执行使用独立数据库并生成新的作业编号。脚本会逐条断言后才写出整份记录。
