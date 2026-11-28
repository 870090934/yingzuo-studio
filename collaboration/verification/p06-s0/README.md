# P06 S0 旧档兼容验收

当前受测源码为 `400bfb1eadd90234e695c94fe3cf270e16c01f8a`，旧程序为 `05decb897db999839a080b9d74c151b0b2b22ef6`，规格基线为 `40115869d5842a9ce86901eff4dccd9c244ff2bb`。[独立首验](review/独立验收.md)保留了上一版的两个失败结果。当前交付限 ED-12、ED-18。

| 产品入口 | 复验结果 |
| --- | --- |
| 独立工作台 → 画面配方 → 旧稿与兼容副本 | 实际展开和读取旧稿，四份数据分别原样另存。原始正文换行、非 BMP 字符、未知嵌套字段、缺省字段及显式关闭的掩码按字段比较一致。通过工作台重开读取成功。浏览器文本框展示时会规范化换行，原样另存直接复制后端记录。 |
| 正文焦点直接进入已展开的兼容副本面板 | 一次真实鼠标操作的按下、松开、点击均在同一另存按钮上，写入修订 1。Tab 到达原生按钮时写入为零，Enter 和空格各自单次激活成功。两标签都读取修订 0 后竞争另存，只有一份修订 1 生效。 |
| 普通保存受阻后另存 | 原正文区内修改含未知字段的旧稿，普通自动保存拒绝。点击「另存兼容副本」时在 IDB 的 put 成功事件中中断事务。工作台显示中断原因并保留当前输入，原键保持一致，资料库查无半份副本。重新读取并明确另存后，副本修订为 1，可在刷新后查看。 |
| 旧程序再次编辑同一样片的原稿 | 候选复开时同时展示当前原稿、创建副本时的原稿及副本。后台拒绝以已分叉的基线再次写副本，两份正文和原历史均可读。 |
| 已归档任务和作品 | 历史缺少 `inputs` 时，按冻结的 `mode` 判断实际输入。通过原 `job.regenerate`，纯文字的旧作品可使用原正文，重新排入一条隔离任务。引用模式缺必需样片时拒绝，任务集合保持一致。原 Job 和 Creation 的存储值保持一致。 |
| 非法数据和竞争 | 定向测试覆盖不存在的旧键、已有空稿、无效输入、过长正文、普通写入保护、可选 Look 账本优先及并发切换。 |

[当前浏览器实测记录](evidence-400bfb1/browser.json)含旧版、候选、回退、再开候选四个工作台阶段、各阶段实载脚本的摘要、四份金样的摘要及拒绝结果。[当前工程记录](evidence-400bfb1/engineering.json)列出类型检查、构建、定向和串行全量结果。每次运行还会在实测输出目录写入「另存旧稿副本.png」和「回退后原稿与副本分叉.png」，本次原始目录与图片散列见工程记录。

[上一轮独立验收](review/最终验收.md)保留了鼠标首次点击未保存的反例。原工作台在正文失焦时重试普通保存，短暂将两行错误收成一行，滚动区域在松开鼠标前回缩 17 像素。修订后，焦点直接转向另存按钮时沿用原自动保存计划，显式副本写入仍由原生点击触发。[上轮浏览器证据](browser-result.json)与[上轮工程记录](engineering.json)仍对应 `ef65e55`。

更早的 `64a1b5f` 的浏览器另存和回退通过，全量为 809/814。五个失败均来自原嵌入工作台套件。该套件将浏览器窗口对象传给另一个 JavaScript 环境中的 DraftStore，新增的对象原型比较误拒了合法保存。修订后普通保存沿既有规范化路径核对数据字段，持久旧档复制仍要求可无损复制的记录。原失败日志留在工程记录中。

## 重跑

需要 Node.js 24、已缓存的项目依赖、Playwright Core 和 Chromium。两份源码均导入一次性目录，保留现用安装和现用资料。以下 PowerShell 命令在存有上述两个提交的工作树中运行，`$probe` 取自本证据提交。

```powershell
$probe = (Resolve-Path collaboration/verification/p06-s0/browser.mjs).Path
$s0Lab = Join-Path ([System.IO.Path]::GetTempPath()) ('p06-s0-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $s0Lab | Out-Null
$versions = @{old='05decb897db999839a080b9d74c151b0b2b22ef6'; candidate='400bfb1eadd90234e695c94fe3cf270e16c01f8a'}
foreach ($variant in $versions.Keys) {
  $archive = Join-Path $s0Lab "$variant.zip"
  $checkout = Join-Path $s0Lab $variant
  git archive --format=zip -o $archive $versions[$variant]
  if ($LASTEXITCODE) { throw "git archive failed" }
  Expand-Archive -LiteralPath $archive -DestinationPath $checkout
  Push-Location $checkout
  try {
    npm.cmd ci --offline --no-audit --no-fund
    if ($LASTEXITCODE) { throw "npm ci failed" }
    npm.cmd run build
    if ($LASTEXITCODE) { throw "build failed" }
    if ($variant -eq 'candidate') {
      npm.cmd run check
      if ($LASTEXITCODE) { throw "typecheck failed" }
      node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts' > (Join-Path $s0Lab 'full.tap')
      if ($LASTEXITCODE) { throw "tests failed" }
    }
  } finally { Pop-Location }
}
# 将下列两个变量设为本机已有的实际路径
$env:PLAYWRIGHT_CORE = 'D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core'
$env:CHROMIUM_PATH = 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
node $probe "$s0Lab/old/dist/extension" "$s0Lab/candidate/dist/extension" "$s0Lab/results"
```

脚本每次创建独立资料目录。两版产品原 manifest 版本均为 `0.1.67.4`。测试包装保留扩展 ID、UI 和后台 JS 字节，移除 Native Messaging 权限，给每一阶段的 manifest 和后台文件名加可区分标记。版本切换时先让 Chromium 完成扩展注册，退出后以相同资料和测试包启动工作台。脚本核对注册路径、版本、后台 URL 和浏览器读取的脚本摘要。DNS 与页面 HTTP 请求隔离，实测记录包含外部请求和页面异常计数。

兼容副本限于该浏览器资料的既有 IndexedDB。原单键与副本分属 Chrome storage 和 IDB，旧端并发修改通过下次读回识别分叉。普通 ZIP 尚无该副本的备份协议。真实旧用户资料、现场降级、外部生成及 S1 多草稿均留待各自验收。
