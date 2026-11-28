# 独立浏览器复现

使用固定 SHA 的隔离检出，运行 npm.cmd run build。PLAYWRIGHT_CORE 指向 Playwright Core 模块目录，CHROMIUM_PATH 指向本机测试 Chromium。REVIEW_SHA 和 REVIEW_TREE 分别填当前固定 SHA 和源码根。不要在现用 Chrome profile 运行。

从固定源码根目录执行以下命令，将 $probe 替换为要复现的证据脚本，将 $auditScripts 设为本目录的 repro 子目录。每次使用新的空输出目录。

```powershell
node --import tsx (Join-Path $auditScripts $probe) (Join-Path $env:REVIEW_TREE 'dist/extension') $newOutput
```

- exact-unsynced-audit.mjs 比较未同步段的已采用精确配方，最小可读红绿探针。
- exact-subject-switch-audit.mjs 加入同样片的正常人物选择后重跑。把 source 与 recipe 参与保留，读回权威采用记录及正文出现次数。
- preserve-toggle-audit.mjs 核实际原编译器、本地有效正文和取消人物参与的对照。
- hand-edit-explicit-no-identity.mjs 用普通草稿确认保存光影手稿，另改 Camera，同步并读回；再锁定光影并改实际光比，验证原稿和候选分离。

各脚本仅使用合成数据。扩展副本使用临时 profile、阻止 HTTP(S)、解除 Native Messaging 权限。证据比较实际进入本地编译的文本及存储状态。时间戳和合成记录 ID 每次生成。

legacy-recipe-recovery-ui-control.mjs 复现 P1-03。LEGACY_PANEL=empty 保持原工作台正文未定义，LEGACY_PANEL=nonempty 填写一段合成正文作对照。使用同一源构建和不同临时 profile。
