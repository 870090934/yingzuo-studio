# 首次隔离安装复验

本脚本核对打包人提供的固定源码目录。四次启动共用该候选专用资料。顺序为旧副本、新候选、回退旧副本、再次打开新候选。每次先关闭前一次的 Chromium 进程，再指定本轮扩展路径。Chromium 通过调试协议触发扩展默认动作，并回报真正装入的路径、版本及扩展 ID。每个包内文件均验证三处 SHA-256，即 ZIP、解包目录和浏览器扩展资源 URL。外联尝试和页面异常均会导致本轮失败。

仅在第一次启动的空测试资料中写入两块本地绘制的色片、一张合成人物卡、已保存草稿及一条预置的已完成历史作品。历史记录为夹具；没有通过远端生成。升级和回退后读取相同编号、身份、草稿和 PNG 原始字节。每次新候选实际打开助手，窄屏使用键盘开启和退出；最后一次验证先前会话编号拒绝，只有重新开启的会话可读。原程序只在显式许可的现用 extension 和 bridge 目录读取程序散列。

`hashes.json`、两个 ZIP、`previous/extension` 与 `current/extension` 由隔离打包脚本提供。首次运行前 `profile` 必须为空或不存在。脚本不会清理已有资料，也不会访问现用浏览器或调用安装器。复验结果和界面截图输出到候选目录的 `verification/roundtrip-时间戳/`；首次失败会输出已完成阶段、原因及程序散列回读。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
node collaboration/verification/first-install-candidate/roundtrip.mjs D:/YingzuoStudio/candidates/<40位源码SHA>
~~~

需从已安装依赖的工程工作树运行。实际验收记录以脚本成功退出后写出的 results.json 为准。本文件描述复跑方式。
