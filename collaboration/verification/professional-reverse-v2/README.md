# 专业参数反推 · v0.1.66 联合验收

工作台的「反推方式」默认选原版。选择「专业参数反推」后，点击「反推主样片…」核对当前主样片。完成后在任务详情查看各项可见证据。勾选可用项，点击「核对所选差异」，逐项确认后才写入当前草稿。需要灯源或对象的项目可打开所属配置器。人物面部形态在本模式只供观察。

## 输入与证据

- 产品输入为 [#63 固定配置包](https://github.com/870090934/yingzuo-studio/tree/380fe105badced48161c61e4aaca1ae55d11c758/collaboration/specifications/professional-reverse/config-pack-v2)。
- 37 个种子与 20 个研究用例见 [#67 固定参照](https://github.com/870090934/yingzuo-studio/tree/a13fb81381368037aac5bd09281ff0c12d9f6bbd/collaboration/verification/professional-reverse-v2/research)。其中 17 个种子的词义匹配还需要结合现场条件判定。工程使用已注册的真实库、人物及锁定状态作第二次核对。
- 扩展中以合成样片和本地通道捕获验证。前台选择、后台提交、IndexedDB 写入和再次读取均为真实执行。[浏览器结果](./browser.json)

| 操作 | 实际核对结果 |
| --- | --- |
| 首次打开、切换、刷新后重开 | 默认原版，主动选择的专业模式可单独保存 |
| 专业分析、取消与再次发起 | 每次确认的操作仅送一张主样片，各提交一次。取消针对原任务 |
| 打开完成的任务 | 初始勾选为空，显示画面证据、已保护发型与仅观察的人脸。打开详情不写入草稿 |
| 选择中近景并在另一窗口编辑正文 | 旧预览被拒绝。重新预览后仅写入真实 Camera S10；手写正文和其他样片顺序保留 |
| 取消采用、打开灯光配置器并返回 | 草稿内容保持一致，可返回同一任务 |
| 刷新并以 375px 宽度查看历史 | 原记录可重开，弹窗在视口内；换样片后原记录可读，采用受限 |
| 专业模式下点原「确认输出」 | 沿用原模板及变量；通道回执仍按原反推处理 |

## 复现

从项目根目录运行以下命令。浏览器脚本支持通过 `CHROMIUM_PATH` 和 `PLAYWRIGHT_CORE` 指定本机 Chromium 及 Playwright。

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
node scripts/verify-professional-reverse.cjs <截图目录>
node scripts/face-morphology-browser.cjs
```

载入整段提示词也需要单独确认，可独立于参数采用。

本轮类型检查、构建及全量 640 项通过。面部形态另跑 10 组浏览器回归，包括候选建卡、妆发局部变化和单底图编辑。单测覆盖无效 JSON、锁变化、人物卡修订、通道切换、未知结果核对、旧任务及备份恢复。测试使用本地模型回执，真实供应商的识别质量与图像专业判断仍需实际使用评估。
