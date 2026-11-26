# 首次隔离安装复验

## 两份独立制品

| 专用候选 | 源码 SHA | 四次实际启动 |
| --- | --- | --- |
| 0.1.67.1 | `7795a5a0dd5a7b531ec9971faa7b76f69da89e90` | .67 → .67.1 → .67 → .67.1 |
| 0.1.67.2 | `3bb98a674f203e473263c106b21556e8da29896f` | .67 → .67.2 → .67 → .67.2 |

每份制品使用各自专用资料目录。0.1.67.2 的回退目标也是包内的 0.1.67。两份 ZIP 已分别重算散列；两趟均通过实际启动、草稿与图片回读、新旧后台辨别及新会话门禁。0.1.67.2 原始结果摘要为 `7b65ea6c0bd017fe060a6ab23b3e9360020b7de9127e3e227e2394cf099f83ae`。本轮覆盖制品安装与回退，场景和特效业务另见对应模块验证。[两包运行结果及截图摘要](two-package-roundtrips.json)

## 首版运行记录

候选源码 `7795a5a0dd5a7b531ec9971faa7b76f69da89e90` 的四次实际启动均通过。Chromium 148.0.7778.96 在同一专用资料中依次加载 0.1.67、0.1.67.1、0.1.67、0.1.67.1。每次有 47 个程序资源与 ZIP 匹配，扩展 ID 始终为 `njiggaadepdfngcneidcciogcaiacpnc`。机器结果记录了登记路径、真实工作进程名、助手的实际响应、合成旧资料校验和截图摘要。现用程序 142 项前后摘要一致。[实测结果](package-roundtrip-result.json) · [宽窗截图](4-current-workbench.png) · [390 像素截图](4-current-narrow.png)

两次旧版均拒绝打开新助手会话，两次新版均可打开助手并执行读取。第二次进入新版时，第一次的会话编号已失效。两次实际请求准备助手任务均得到 `BLOCKED_MAPPING`，队列只保留原先写入的合成历史。原始 results.json 的 SHA-256 为 `63a3edca58208449432c5c778e15329855fff9811d6917b136bc66db40319d43`。截图接口在初次窄窗取证中超时，当时 DOM 已展开；最终四次启动改用 CDP 区域截屏，四张 PNG 的像素尺寸均已核对。

本脚本核对打包人提供的固定源码目录。四次启动共用该候选专用资料，依次打开旧副本、新候选、回退旧副本、再次打开新候选。每次实际执行制品的 `start.ps1`，观察脚本仅给专用 Chromium 附加无头、环回调试与自动化标志。原有程序校验、资料路径、版本切换和启动 URL 均由制品决定。驱动比对 PID 与专用资料路径，验证 `chrome://extensions/` 返回的安装目录、版本、扩展 ID 与启用状态，再读取真实工作台、活动后台脚本及后台接口。每个包内文件均验证三处 SHA-256，即 ZIP、解包目录和浏览器扩展资源 URL。每次结束通过调试协议关闭所启动的进程，确认退出后才切换版本。

仅在第一次启动的空测试资料中写入两块本地绘制的色片、一张合成人物卡、已保存草稿及一条预置的已完成历史作品。历史记录为夹具；没有通过远端生成。升级和回退后读取相同编号、身份、草稿和 PNG 原始字节。每次新候选实际打开助手，窄屏使用键盘开启和退出；最后一次验证先前会话编号拒绝，只有重新开启的会话可读。原程序只在显式许可的现用 extension 和 bridge 目录读取程序散列。

`hashes.json`、两个 ZIP、`previous/extension` 与 `current/extension` 由隔离打包脚本提供。首次运行前 `profile` 必须为空或不存在。脚本不会清理已有资料，也不会访问现用浏览器或调用安装器。复验结果和界面截图输出到候选目录的 `verification/roundtrip-时间戳/`；首次失败会输出已完成阶段、原因及程序散列回读。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
node collaboration/verification/first-install-candidate/roundtrip.mjs D:/YingzuoStudio/candidates/<40位源码SHA>
~~~

需从已安装依赖的工程工作树运行。发布脚本使用本机已有的专用 Chromium，独立调试通道仅连接本进程的环回端口。旧版须拒绝新助手的 RPC；两次新版须接受新会话，重启后第一次新版的会话须失效。每份清单同时核对现用程序前后散列，PNG 图片来自隔离夹具。助手执行真实模型、现用 Chrome 数据与人工视觉体验留待单独验收。
