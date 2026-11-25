# FE06 · PortraitLook 生成与作品记录

后端基线为 [#45 的固定提交](https://github.com/870090934/yingzuo-studio/commit/d518099ef46d22d03e2b26c4253435fb9a0d6d42)。沿用工作台的「人像风格预览」「生成」、采用确认和任务队列。生成确认、任务详情与作品记录共用已冻结的正文、画幅、参考用途和逐参数来源。

## 本地联调

在 Node 24 上执行 `npm ci`、`npm run check`、`npm test` 和 `npm run build`。将 `PLAYWRIGHT_CORE` 指向本机的 Playwright Core 模块路径，将 `CHROMIUM_PATH` 指向支持加载解包扩展的 Chromium。执行 `node scripts/portrait-look-d-host.cjs <证据目录>`。

脚本在临时 Chromium 资料运行真实扩展，经过工作台、消息、后台队列及存储。本机通道由本地捕获端接管，返回 32 × 24 的合成色块。断言包括正文原文、画幅、两个参考图的顺序及内容摘要。脚本也覆盖任务待核对、重启后按原编号回收、撤销后再次生成、取消与重试，以及普通创作和备份恢复。无真实模型调用。

## 浏览器走查

- 从工作台浏览候选、采用相机和摄影色彩，验证不会入队。采用后多张和一键生成提示使用受支持的单张流程。
- 「生成」显示实际正文，返回工作台不会入队；再次打开后连点确认只加入一条任务，可在任务详情查看执行状态。[生成确认](generation-preview.png)
- 提交后修改草稿并撤销色彩。重启核对原任务后相册收到已解码的固定样图。任务和作品页面的正文、画幅、来源与既有回执均保留。[任务详情](task-look-record.png) · [作品记录](album-look-record.png)

验证结果见 [final-results.json](final-results.json)。[普通作品基线截图](ordinary-work-record.png)保留作对照。
