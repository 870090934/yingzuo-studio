# P06 S2 段落与全文意图

最新受测源码为 `839093149118e61b75453dde04fc9aa8a0f90354`，见[人像风格跨模块写入复验](8390931/复验.md)。前版源码为 `d267eaa4d3e1d894e6c1c1f019e1839cdf5e6001`。两项复审修订及同版回归见[来源撤回与有效正文复验](d267eaa/复验.md)。本目录根部既有 JSON、TAP 与下述记录保留在各自的原受测版本。

## 前版记录

受测源码 `c9a1e7630d5fd03ea4f7bb0f6fcd7ab1a1252d0e`，分支 `codex/p06-s2-edit-intent`。测试从正常独立工作台进入「创作编辑 → 画面配方 → 创作草稿 → 查看段落」。素材、用户操作、账本与任务均用隔离合成资料。工作台点击、后台回读和重新启动后读回的数据都在本目录保留。

类型检查和构建通过，S0–S2 定向 20/20，整仓串行 826/826，零跳过。DEV-B 在同一源码的隔离 Chromium 独立复核四域 12/12；其原始记录由该岗位留在 scope/。

|原验收项|本版可复核结果|
|---|---|
|ED-03|段内改空、整稿明确清空、面板排除、删除段落分别持久；迟到反推仍在原稿历史。明确恢复结构与重新采用各有预览和确认。|
|ED-04/05|实际采用的镜头、光影整块分别拥有稳定段号。同文手改保持手动归属，旧采入与新候选版本分开，显式恢复才更新基线。撤回源后自动段退役，手改段保留；恢复或撤销删除会重核当前来源。在预览后撤回也拒绝写入。|
|ED-06|已锁段允许有权显式手改。旧稿或旧段修订被拒后，本窗手稿在刷新、切换同图稿与重载后仍可比较。原生 IndexedDB 在写入成功回执处中断，段、参与位、草稿修订与收据一起回滚。|
|ED-08|非空段可排除。用原快照和预算编译器分别核单张、组照全局、稳定单镜和局改；同文换账本拒绝，旧单键资料只读有效输出无需建账。合法独立配方/附加仍受其原开关控制。|
|ED-15|自由全文逐码元保留 CRLF、组合音标、非 BMP 字符与尾空格，同时保留原段顺序、锁和参与位。无法隔离保护段时返回 UNMAPPED_FULL_TEXT；明确恢复结构后可单独查看原全文。|
|S0/S1 回归|旧→候选→旧→候选四次加载验证副本、旧键与分叉。单镜第一次覆盖撤销后回到真实继承，下一次全局修改继续下传。复用同一编译制品验证原号、旧窗、失权和事务回滚。|

[原消息入口、作用域与错误](宿主接口与数据字典.md) · [主开发浏览器记录](browser-result.json) · [同版四域复跑](four-scope.json) · [采入基线](source-baseline.json) · [来源身份](source-identity.json) · [S0 四次启动](s0-roundtrip.json) · [S1 正常入口回归](s1-regression.json) · [工程汇总](engineering.json)

## 复跑

在该工作树使用 Node 24。Chromium 探针需要 `PLAYWRIGHT_CORE` 指向可用的 Playwright Core，`CHROMIUM_PATH` 指向 Chromium。每次运行自动创建新的隔离资料并核实所加载的 worker/UI，浏览器替身限制在复制的扩展与合成数据中。

```powershell
npm run check
npm run build
node --import tsx --test 'tests/p06-*.test.ts'
node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts'
$proof = Join-Path $env:TEMP ('p06-s2-' + [guid]::NewGuid())
node collaboration/verification/p06-s2/browser.mjs dist/extension $proof
node collaboration/verification/p06-s1/browser.mjs dist/extension (Join-Path $proof 's1')
$old = 'D:/YingzuoStudio/verification/p06-s0/ebefe426b50d4cde9e1f79f8eb7c61f6/old'
node collaboration/verification/p06-s0/browser.mjs $old dist/extension (Join-Path $proof 's0')
```

主开发的浏览器探针验证真实工作台、原稿和回执事务、两种来源恢复、浏览器重启及逐字回读。四域探针由 DEV-B 编写，本目录的 four-scope.json 是主开发在同一候选副本上的复跑。其迟到反推用合成历史 Job；S1 探针另通过正常「对本稿样片发起反推」进入 JobManager 并由本地桥替身返回。两者分别记账。独立复核岗原件分别留在 scope/、professional/、review/。

完整本机制品和隔离运行记录在 `D:/YingzuoStudio/verification/p06-s2/c9a1e7630d5fd03ea4f7bb0f6fcd7ab1a1252d0e`。版本号沿用 0.1.67.4，以源码和实际加载文件的 SHA-256 辨认候选。S2 证明到本地有效正文；逐变量专业编译、Agent 采用、新生成冻结、真实发送与成片属于后续验收范围。
