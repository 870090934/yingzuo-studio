# 分类反推前端 A 线 · 隔离 Chromium 验证

范围为正常工作台入口、专业模块预选、来源选择、输出覆盖、整体配方与分轨运行。真实运行验证只使用隔离构建内的免费合成通道。没有访问个人资料、原装扩展目录、Native Messaging 或外部模型。

- `browser.mjs` 载入真实 App 和 CSS，工作台资料及浏览器消息只用明确标记的只读夹具。覆盖四种来源、临时 URL 释放、继承与显式覆盖、既有原文与缺字段、五种宽度、Escape 回焦及旧工作台状态。
- `installed-browser.mjs` 加载另一个临时 Chromium profile。使用生产工作台入口和真实 IndexedDB 后台。验证仅整体时不建分类子任务、保存副本后才采用和撤销、实际图片解码、部分成功后刷新并只重试文字、原图与计量一致、专业入口预选与关闭回焦。

运行环境为 Node 24，`PLAYWRIGHT_CORE` 与 `CHROMIUM_PATH` 指向已有工具。从工作树根执行 `npm run check`、`npm run build`。只读试验执行 `node collaboration/verification/category-reverse-panel/browser.mjs <证据目录>`。扩展试验用 `node scripts/build-category-reverse-fixture.mjs <专用证据目录下尚不存在的子目录>` 生成隔离副本，再移除副本 manifest 的 `nativeMessaging` 权限，执行 `node collaboration/verification/category-reverse-panel/installed-browser.mjs <副本目录> <证据目录>`。脚本核验隔离路径、离线构建和权限，并使用临时 profile。

本机证据根目录为 `D:/YingzuoStudio/verification/category-reverse-panel`。截图是合成资料，不随工程提交。产品安装、真实供应商计费和结果质量均未校验。
