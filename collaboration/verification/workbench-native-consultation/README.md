# 工作台 → Chrome Native → Codex 文字咨询

Windows Chromium 按宿主注册位置启动 Native 程序。独立浏览器资料本身不会切换宿主。本验证使用程序当前登记的扩展 ID 和宿主名，以真实浏览器子进程的 `USERPROFILE` 设置独立数据目录和启动器互斥名。探针核对专用目录的锁 PID，其父进程必须是项目既有 `PortraitStudioHost.exe`。Codex 登录由 CLI 自行处理，探针仅传已有 Codex 配置目录路径。每轮只读回登录布尔值与程序版本。[Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

## 已执行的无费用预检

基线 `e26dca58fbcbbf079b0b5e48c70d8588b1f55efa` 使用 Node 24 重新构建。真实 Chromium 148.0.7778.96 加载扩展 ID `njiggaadepdfngcneidcciogcaiacpnc`，从真实工作台后台调用 `status`，登记的启动器启动了隔离 home 的 Node host。实际回执显示桥版本 0.1.9、Codex 0.171.0-alpha.13.2、已登录。浏览器前后的人物卡、资产、作品及队列记录均为零。模型按钮点击为零。[原始状态回执](baseline-status.json)

## 复跑

在已安装本仓依赖的 Windows 工作树中执行。候选须有原扩展 ID 和 nativeMessaging 权限。参数依次为模式、开发或候选程序目录、完整源码 SHA、待验收构建的 Native host SHA-256。两次执行必须指向相同程序文件。首次预检使用全新的专用 Chromium 和程序 home；其成功结果解锁该制品的一次性脚本入口。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
$source=(git rev-parse HEAD).Trim()
$extension=(Resolve-Path dist/extension).Path
$hostHash=(Get-FileHash dist/native/host.cjs -Algorithm SHA256).Hash.ToLowerInvariant()
node collaboration/verification/workbench-native-consultation/verify.mjs --preflight $extension $source $hostHash
~~~

预检只打开工作台「展开创作助手 → Codex 文字咨询」，确认对话框、咨询问题和发送按钮存在。命令只在已登记 host.cjs 的实际字节与给定构建摘要一致时继续。`--status-only` 可在尚无咨询入口的旧版验证浏览器、桥、已登录 CLI 与数据隔离，不能作为新版就绪记录。

正式执行者在获得此次模型调用授权后，将上例的 `--preflight` 改为 `--send-once`。问题由两段随机标记与两个整数生成，回复首行须含倒序标记与正确计算结果，第二行用中文回答北窗人像补光问题，且完整答案不会出现在输入中。验收从「Codex 回复」区分别读取原问题与回答，不读取页面中的任意相似字串作为结果。浏览器禁止网页外联；被授权的 CLI 可以走其原生通道。回执记录真实 UI 是否返回正确答案、桥及程序摘要、合成资料计数。供应商侧用量需另据实际可用记录核对。

所有运行输出在 `D:/YingzuoStudio/verification/workbench-native-consultation/run-*/result.json`。真实按钮点击前在该验证根原子保留 `single-model-request.json`。并行执行、新资料夹、换制品或重启均不能覆盖此标记。若发生超时、拒绝或回复未验证，保留现场和原标记交主开发核对；脚本不自动重发。原注册、正式用户数据、本机现用 Chrome 和正在工作的桥均不由脚本修改。
