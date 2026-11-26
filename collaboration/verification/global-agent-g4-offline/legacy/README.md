# GA39 原工作台兼容复测

工程基线 [#101 固定提交](https://github.com/870090934/yingzuo-studio/commit/3d6a613b536c8d60d61469df50d05799184b3759)。Node 24 构建 v0.1.67 后，以下三个原脚本均以退出码 0 结束。实际加载的是同一次构建的扩展副本；每个脚本新建 Chromium 148.0.7778.96 临时资料，用本地回执替换 Native Messaging，对副本移除 Native 权限、网页权限及内容脚本，并在浏览器内阻断 HTTP(S)。现用 Chrome、桥注册和用户资料均未参与。

| 路径 | 实际执行和验证 | 证据边界 |
|---|---|---|
| 原版反推 | 扩展页面向原后台发送 `job.create`，原 JobManager 向本地捕获端提交 reverse。上传 1 张 source 样片；现有人物卡参考没有自动加入。后台保存了返回的反推配方。 | `results.json → reverse`。此例检查原 RPC 及回包，没有模拟用户点击反推按钮。 |
| 白模 | 扩展原 `job.prepare` 冻结单个 white 请求，用一张合成样片生成 PNG。随后在工作台启用白模、人物身份和姿态，仅改眼神。真实生成请求按白模、人物顺序发送两个 SHA-256 可比对的图像，结果进入相册。 | `whiteThenGenerate`。记录的是后续生成对前一次白模输出的实际采用，未在此项测真人图或白模质量。 |
| 作品局部修改 | 从作品打开「修改这张」，选择局部面部调整并生成。提交包含指定修改，唯一 source 的哈希等于父作输出；实际写入新作品并保留父作 ID。 | `edit`。原 UI、后台、冻结和回收入库经过验证。 |
| 继续创作 | 后台请求从父作品继续，同时选择另一张人物卡。核对结果仍取父作品冻结的身份及参考图。另从作品详情实际点击「继续创作 → 从这张作品拍一套」，核对六镜预览；工作台另实际提交三镜，三件作品入库。 | `continue`、`storyboardUi`。六镜从作品入口走到预览；不要把其三镜工作台请求算作继续创作提交。 |

原始任务和通道编号、附件角色、正文 SHA-256、输出资产、父作关系，以及完整本地日志的长度与 SHA-256 见 `results.json`。本机原始日志在 `D:/YingzuoStudio/verification/global-agent-g4-offline/legacy`。每次运行使用新的任务 ID；合成图片、正文断言与实际父子关系应继续满足。原脚本另外覆盖的十八组人物卡记录及四组姿态回归已随结果列出。

## 复跑

从此固定提交的隔离工作树根目录执行，以下命令中的临时目录只保存本次验收结果。若本机 Playwright 安装位置不同，指定对应路径即可。

~~~powershell
$env:PLAYWRIGHT_CORE=(Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName)).Trim()
$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
$dir=Join-Path $env:TEMP ('yingzuo-g4-legacy-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $dir | Out-Null
npm ci --offline
npm run build *> "$dir/build.log"
$env:FACE_CAPTURE_JSON="$dir/face-raw.json"
node scripts/face-morphology-browser.cjs *> "$dir/face.log"
node scripts/verify-pose-expression.cjs "$dir/pose" *> "$dir/pose.log"
node scripts/verify-storyboard.cjs "$dir/story" *> "$dir/story.log"
node collaboration/verification/global-agent-g4-offline/legacy/summarize.mjs "$dir" "$dir/results.json"
~~~
