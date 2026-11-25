# FE02 · 弹窗焦点与六库窄窗导航

[Issue #32](https://github.com/870090934/yingzuo-studio/issues/32) 记录了本轮范围和公共 UI 变更建议。工作从 PR #26 的固定提交 `409e7c39e34d990653bb12a5e8b753d386678f45` 开始。UI 与浏览器探针提交为 `597f46ad02f0f8608831717bb4facbd5f7823208`，其后的提交只收录证据。本轮 Draft PR 对比 PR #26 所在分支，因此可单独审查 FE02 增量。[FE01 阶段审核](https://github.com/870090934/yingzuo-studio/pull/31#pullrequestreview-6062284688)

## 实际修改

- `src/ui/common.tsx` 将可见标题关联到原生 dialog。关闭按钮与 Esc 走同一个调用方动作，保留调用方对返回上一级的决定。弹窗退出优先恢复原入口，入口卸载、禁用或隐藏时回到父弹窗控件或工作台入口。
- `src/ui/Assets.tsx` 沿用详情返回原图和滚动位置的路径。原图已不在筛选结果时，返回可见的资产搜索框。
- `src/ui/styles.css` 保持窄窗顶栏的图标尺寸和位置，通过视觉隐藏方式保留导航文字的可访问名称。
- `src/ui/VerticalConfigurator.tsx` 与 `src/ui/vertical-configurator.css` 沿用现有 970px 单列断点，增加随滚动保留的「预设目录」「参数配置」「正文预览」。按键或点击后聚焦对应标题，在弹窗正文滚动范围内定位。六库的选择和预览状态由原组件继续维护。

生产修改集中在上述五个 UI 文件。PR #26 的 App 业务逻辑、共享业务规则、草稿与模型通道均沿用原树。本轮回退时撤回 FE02 的 UI 提交与证据提交。

## 实测

在 Windows 隔离 Chromium 148.0.7778.96 使用合成资料复跑。探针从临时扩展副本移除 Native Messaging、网络站点权限和内容脚本，并拦截 HTTP 请求。浏览器记录的异常和 HTTP 请求均为零。实测环境是扩展顶层页面，未覆盖真实网页悬浮 iframe、正式用户资料或系统屏幕阅读器。

| 场景 | 修改前 | 修改后 |
| --- | --- | --- |
| 人物卡、资产库、方案库、添加样片参考、任务中心 | 5 个均无可访问名称。Esc 和关闭按钮后焦点均落到 BODY。 | 5 个名称均可读取，两种关闭方式都返回各自入口。Tab 和 Shift+Tab 保持在打开的弹窗内。 |
| 多层弹窗与入口失效 | 以原有资产返回回归为对照。 | 资产图片预览和 Color Studio 图源选择只关闭当前层。隐藏子层入口回到 Color Studio；移除工作台入口回到工作台。 |
| 资产详情返回 | 遵循原 Back／Close／Esc 的返回路径。 | 三条路径均保留筛选、选中、原图焦点和滚动。原图移出筛选时焦点回到搜索框。 |
| 375、570、970px | 单列。正文在长参数区之后，缺少区域快捷入口。 | 保持单列。三处均能以 Enter 或 Space 跳转并聚焦；目标标题可见，Tab 从正文标题进入控件。 |
| 1024、1440px | 三栏。 | 三栏，隐藏窄窗导航。五档页面和弹窗无横向溢出。 |
| 六库操作 | 原默认编辑状态。 | 预设、编号搜索、收藏、锁和完整／精简正文跨区域保留。独立手改焦距及验证正文也通过。 |
| PR #19 样片即时保存 | 原有行为。 | 在弹窗仍打开时验证主样片和追加顺序已保存并广播到第二个工作台，Esc 后回焦，重开恢复勾选。 |

[修改前浏览器结果](before-browser.json) · [修改后浏览器结果](after-browser.json) · [原工程与原色彩脚本汇总](regression-summary.json)

原工程在基线和 FE02 均通过类型检查、533/533 和构建。Color Studio 原验收脚本通过，摄影色彩 48 套逐一通过。快照和实际模型发送未纳入本轮测试。

## 前后截图

| 画面 | 修改前 | 修改后 |
| --- | --- | --- |
| 键盘打开人物卡 | [修改前](before-modal-open.png) | [修改后](after-modal-open.png) |
| Esc 返回触发器 | [修改前](before-modal-return.png) | [修改后](after-modal-return.png) |
| 570px 配置器 | [修改前](before-config-570.png) | [修改后](after-config-570.png) |
| 1440px 配置器 | [修改前](before-config-1440.png) | [修改后](after-config-1440.png) |

[375px 跳转后正文](after-preview-375.png) · [570px 跳转后正文](after-preview-570.png) · [资产详情 → Color Studio → 图源选择](after-nested-modal.png)

## 复现

需要 Node 24、Playwright Core 1.60.0、Chromium 148 和锁文件依赖。脚本既可从 FE02 仓库运行，也可传入另一个已构建的 checkout。输出目录可选，默认在系统临时目录。原脚本和探针均只在本地测试资料上使用。

```powershell
$fe02 = (Resolve-Path collaboration/evidence/FE02).Path
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
npm.cmd ci
npm.cmd run verify
node "$fe02/verify-browser.cjs" after .
node scripts/verify-color-studio.cjs "$env:TEMP/yingzuo-fe02-color"
node scripts/verify-photographic-color.cjs "$env:TEMP/yingzuo-fe02-s02"
```

改前取固定基线，在独立目录构建并调用同一探针。

```powershell
$baseline = Join-Path $env:TEMP 'yingzuo-fe02-reference'
git fetch origin refs/pull/26/head
git worktree add --detach $baseline 409e7c39e34d990653bb12a5e8b753d386678f45
Push-Location -LiteralPath $baseline
npm.cmd ci
npm.cmd run verify
node "$fe02/verify-browser.cjs" before .
Pop-Location
```
