# S3 独立复验证据

从固定源码 8e936aa7101e3236a31bfc3d39459de147968da2 的隔离副本执行 npm.cmd run build，并使用该副本的 dist/extension。PLAYWRIGHT_CORE 指向本机 Playwright Core 模块，CHROMIUM_PATH 指向验收用 Chromium。运行独立 .mjs 探针时将 REVIEW_TREE 设为固定源码根，REVIEW_SHA 设为其完整 SHA；从该根目录运行 Node。每个脚本复制制品到临时扩展并移除 Native Messaging，浏览器使用临时 profile 和外联拦截。

```powershell
node --import tsx (Join-Path $auditScripts $probe) (Join-Path $env:REVIEW_TREE 'dist/extension') $newOutput
```

将 auditScripts 指向本证据目录的 repro。legacy-recipe-intents-audit.mjs 读取 LEGACY_PANEL，取 empty、cleared、nonempty，分别验证缺正文键、明确清空和有正文。legacy-recipe-cas-audit.mjs 在空正文上开启另一窗口提交，再验证过期确认反例，LEGACY_PANEL=empty。其余复现脚本说明见上一版 evidence-8368a52。测试关闭实际通道。

S3 四域结果使用真实后台和原编辑界面，case 文件已复制到 repro。S2 复跑使用上轮归档的正常无人像夹具，来源、回执、双窗仲裁和预期均保持。S0/S1 独立回退用的原源码基线分别为 05decb897db999839a080b9d74c151b0b2b22ef6 与 70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6。
