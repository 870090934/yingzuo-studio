# 首次隔离安装复验

本脚本核对打包人提供的固定源码目录。四次启动共用该候选专用资料，依次打开旧副本、新候选、回退旧副本、再次打开新候选。每次实际执行制品的 `start.ps1`，观察脚本仅给专用 Chromium 附加无头、环回调试与自动化标志。原有程序校验、资料路径、版本切换和启动 URL 均由制品决定。驱动比对 PID 与专用资料路径，验证 `chrome://extensions/` 返回的安装目录、版本、扩展 ID 与启用状态，再读取真实工作台、活动后台脚本及后台接口。每个包内文件均验证三处 SHA-256，即 ZIP、解包目录和浏览器扩展资源 URL。每次结束通过调试协议关闭所启动的进程，确认退出后才切换版本。

仅在第一次启动的空测试资料中写入两块本地绘制的色片、一张合成人物卡、已保存草稿及一条预置的已完成历史作品。历史记录为夹具；没有通过远端生成。升级和回退后读取相同编号、身份、草稿和 PNG 原始字节。每次新候选实际打开助手，窄屏使用键盘开启和退出；最后一次验证先前会话编号拒绝，只有重新开启的会话可读。原程序只在显式许可的现用 extension 和 bridge 目录读取程序散列。

`hashes.json`、两个 ZIP、`previous/extension` 与 `current/extension` 由隔离打包脚本提供。首次运行前 `profile` 必须为空或不存在。脚本不会清理已有资料，也不会访问现用浏览器或调用安装器。复验结果和界面截图输出到候选目录的 `verification/roundtrip-时间戳/`；首次失败会输出已完成阶段、原因及程序散列回读。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
node collaboration/verification/first-install-candidate/roundtrip.mjs D:/YingzuoStudio/candidates/<40位源码SHA>
~~~

需从已安装依赖的工程工作树运行。发布脚本使用本机已有的专用 Chromium，独立调试通道仅连接本进程的环回端口。旧版须拒绝新助手的 RPC；两次新版须接受新会话，重启后第一次新版的会话须失效。每份清单同时核对现用程序前后散列，PNG 图片来自隔离夹具。助手执行真实模型、现用 Chrome 数据与人工视觉体验留待单独验收。
