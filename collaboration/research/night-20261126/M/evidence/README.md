# M｜证据索引和复跑

执行于 2026-11-26（UTC+08:00），Windows，Node 24.16.0，Chromium 148.0.7778.96。源码基线为 `1fb343f3b7f1e7a120f19ea91281453c54169df5`。研究分支对 `src/`、`scripts/`、`tests/` 无变更；可在研究分支使用仓库原脚本复跑。

## 实际结果

| 文件 | 运行范围 |
|---|---|
| [unit-75.log](unit-75.log) | 75/75。现有编译、色彩层、模板读写、老备份、分镜、Look 事务和反推采用测试。 |
| [probe.json](probe.json) | [probe.ts](probe.ts) 对生产纯函数及实际注册库执行合成断言。验到 M01、M03、M04、M07–M10、M13、M14；过程无浏览器写入。 |
| [combination-chromium.json](combination-chromium.json) | [combination-chromium.mjs](combination-chromium.mjs) 使用构建后的真实 React UI、扩展后台及临时 IndexedDB。关闭 Native 和 HTTP(S)。验到六库持久保存、关闭预览无写、两 owner 选择性写回、过期配置拒绝、同 ID 版本和 M13 实际错写。 |
| [photographic-color-summary.json](photographic-color-summary.json) | 原有 S02 浏览器脚本 48 个预设和辅助回归通过。原始 JSON 的 SHA-256 在摘要中；完整 JSON 和截图见本机证据目录。S02 复跑禁用 Native。 |
| [storyboard-browser.json](storyboard-browser.json) | 原有分镜浏览器脚本捕获三条本地 Native 请求，核对逐镜差异、断点及合成回执。报告 `creations=3` 为本地夹具回收，从真实模型取得的成片为 0。 |

本机完整日志和图片保留在 `D:/YingzuoStudio/verification/night-m-multiplan`。所有数据使用合成文本、色值或合成图。未连接用户浏览器资料或已装扩展。

## 命令

从该 Git 工作树根执行。现有本地 Chromium 和 Playwright Core 路径可按机器替换。

```powershell
npm.cmd ci --offline --no-audit --no-fund
npm.cmd run check
npm.cmd run build
node --import tsx --test --test-concurrency=2 tests/color-r02.test.ts tests/color-studio.test.ts tests/photographic-color.test.ts tests/template-file.test.ts tests/template-import.test.ts tests/backup.test.ts tests/preparation-backup.test.ts tests/storyboard.test.ts tests/portrait-look-b.test.ts tests/professional-reverse-adoption.test.ts
node --import tsx collaboration/research/night-20261126/M/evidence/probe.ts
$env:PLAYWRIGHT_CORE = 'D:/CodexInstalls/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright-core'
$env:CHROMIUM_PATH = 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
node --import tsx collaboration/research/night-20261126/M/evidence/combination-chromium.mjs
node scripts/verify-photographic-color.cjs D:/YingzuoStudio/verification/night-m-multiplan/摄影色彩
node scripts/verify-storyboard.cjs D:/YingzuoStudio/verification/night-m-multiplan/分镜
```

M13 的探针是发现刻画。当前版本应复现并记录错绑，修复后要将断言反转为「稳定 ID 一致或阻断」，旧新版的日志不可互相替代。

## 固定源码定位

| 编号 | 佐证 |
|---|---|
| S00 | [Color Studio R02 原始联动顺序](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/collaboration/specifications/ColorStudio_R02/workflow.md#L2-L5) |
| S01 | [Studio 工作台条件应用栏](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/color-studio/Studio.tsx#L106-L115) · [独立窗口不注入草稿宿主](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/main.tsx#L18) |
| S02 | [预览取消及三种输出](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/color-studio/CreationBar.tsx#L11-L21) · [追加与结构化写入去重](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/color/creation.ts#L15-L24) |
| S03 | [真实组合保存、逐模块预览与确认](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/color-studio/LinkPanel.tsx#L28-L62) |
| S04 | [草稿签名与采用](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/App.tsx#L211-L228) · [草稿 CAS](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/draft.ts#L16-L39) |
| S05 | [摄影六库与其他注册模块分界](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-catalog.ts#L24-L35) · [后台受限版本写回](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/index.ts#L209-L220) |
| S06 | [光影、肤质和画质实际目标及映射](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/color/mapping.ts#L21-L63) |
| S07 | [重复层保锁按索引](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-locks.ts#L15-L22) · [分层校验只检查层和绑定数据](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/configurator.ts#L206-L220) |
| S08 | [Template 和普通草稿字段](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/types.ts#L20-L51) · [同 ID 配方更新及版本比较](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/index.ts#L300-L315) · [Look 草稿独立键](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/look-draft.ts#L17-L45) |
| S09 | [工作台「使用这套」的实际效果](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/App.tsx#L303-L312) · [任务冻结配方与独立参数记录](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/domain.ts#L261-L285) |
| S10 | [继续创作输入和选入继承](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/Continue.tsx#L89-L103) · [单镜参考掩码](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/storyboard.ts#L127-L152) |
| S11 | [旧备份检测并标注失效模块](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/backup.ts#L84-L95) · [导入保存待复核历史](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/backup.ts#L347-L375) |
| S12 | [现有摄影注册和库版本校验](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/photography-registry.ts#L5-L36) · [相同模板正文中色彩块替换冲突](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/domain.ts#L69-L97) |
