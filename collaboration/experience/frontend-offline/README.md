# 映作 Yingzuo Studio · 离线前端冻结版

解压候选 ZIP 后，用 Chrome 或 Chromium 打开 [index.html](index.html)。ZIP 内含构建后的 `workbench.js`，可离线运行。顶部主导航进入工作台、专业库、人物卡和我的资产。工作台右侧四栏可展开直切。「系列」进入静态照片分镜，「工具」汇总 UI-09 至 UI-20 的入口。左下「拍摄单」汇总本次拟发送内容。

这次冻结用于负责人已确认的离线体验及后续接口审查。来源为本机验收预览目录 `codex-workbench-mockup`，独立仓库快照 `d938b7b82881411cf175b43885b9197393659fd7`，最后一次运行源码提交 `62569be8ad809e4827dda6324696b72a3886ea0c`。[原预览字节清单](PREVIEW_SHA256.json) 记录 42 个运行文件、源码和必需素材，冻结时逐一核对。浏览器的会话状态和缓存不随发布。

## 文档与证据

- [设计系统及公共组件](DESIGN_SYSTEM.md)
- [UI-01 至 UI-20 逐页及跨页验收矩阵](ACCEPTANCE.md) · [CSV](evidence/统一修正/页面入口验收矩阵.csv)
- [前端模拟适配器与状态](MOCK_ADAPTER.md) · [功能状态](FEATURE_STATUS.md)
- [后端适配台账](BACKEND_ADAPTATION.md) · [参数映射](PARAMETER_MAPPING.md)
- [缺陷修正、复审及隐私范围](FREEZE_REVIEW.md)
- [2K 与 1080P Chromium 截图](evidence/统一修正/隔离%20Chromium/) · [拍摄单实测](evidence/拍摄单/) · [浏览器读回](evidence/统一修正/实际入口与字体.json)

## 构建与复验

运行源码需要 Node.js 24，构建依赖 React 19.3.1、React DOM 19.3.1 和 esbuild 0.28.2。让 `YINGZUO_DEPENDENCIES` 指向已经装好三项依赖的目录（该目录含 `package.json`）。构建只更新本目录的 `workbench.js`。随包版本已经编译，体验时可跳过构建。

```powershell
$env:YINGZUO_DEPENDENCIES = '<本地依赖目录>'
node build.mjs
node --test tests-workflows.mjs
```

浏览器复验可在候选副本中执行，避免覆盖冻结证据。设置 `PLAYWRIGHT_CORE` 为本机 `playwright-core` 模块路径，`CHROMIUM_PATH` 为 Chromium 可执行文件路径。解压的 ZIP 没有 Git 元数据，设置以下版本环境变量：

```powershell
$env:YINGZUO_COMPLETE_SHA = '62569be8ad809e4827dda6324696b72a3886ea0c'
node verify-complete.mjs
node verify-unified.mjs
node verify-shooting-sheet.mjs
node verify-eight.mjs
```

浏览器测试用独立资料及本地合成输入。运行信息与布局偏好留在该浏览器，刷新复位业务演示。拍摄单上的参数和状态只代表本地预检。正式写入、通道权限、预算、任务及作品回收将按原宿主接线另验。
