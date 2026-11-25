# FE03 · PortraitLook React 组件

独立任务 [Issue #34](https://github.com/870090934/yingzuo-studio/issues/34)。生产工作台参考 [PR #26](https://github.com/870090934/yingzuo-studio/pull/26) 的 `409e7c39e34d990653bb12a5e8b753d386678f45`。继承 FE01 的三栏流程与合成示意，参照 FE02 的原生弹窗、关闭回焦和 970px 窄窗区域导航。交付分支基于 `dev` 的 `00e0693a92cf5d80bb85cbe62ac6d7d3536c346e`，演示入口和回归均在本目录。 [FE01 固定审核](https://github.com/870090934/yingzuo-studio/pull/31#pullrequestreview-6062284688) · [FE02 固定审核](https://github.com/870090934/yingzuo-studio/pull/33#pullrequestreview-6062619840)

## 运行和复用

从仓库根目录执行。构建沿用原仓库的 React、TypeScript 与 esbuild。构建完成后用 Chromium 或 Chrome 打开命令打印的 `index.html`。目录包含 HTML、样式和本地打包脚本，支持离线打开。

```powershell
npm.cmd ci
node collaboration/specifications/fe03-portrait-look/build.mjs
```

- [src/PortraitLook.tsx](src/PortraitLook.tsx) 的 `PortraitLook` 是可挂载组件，接收风格目录、当前创作和稳定的适配器实例，可选传入预览标记。宿主加载 [styles.css](styles.css)。可提供获准的参考图地址、说明及替代文本。
- [src/usePortraitLook.ts](src/usePortraitLook.ts) 管理每个创作的操作和每个风格的选择，协调读取、确认、采用、撤销及核对。[src/view.ts](src/view.ts) 约束前端展示所需信息。
- [src/demo.tsx](src/demo.tsx) 在顶部提供两个合成创作及模拟回执选项。[src/mockAdapter.ts](src/mockAdapter.ts) 与 [src/scenarios.ts](src/scenarios.ts) 仅在演示中使用，内容、图例与事务均为合成数据。刷新页面重置演示。接口和集成前置条件见 [后端能力清单](integration.md)。

## 操作路径

1. 搜索或分类过滤风格，收藏和选择风格分别操作。中栏说明当前人物、镜头、参考图用途，以及专业模块的原值、建议值和阻断原因。
2. 在「夜间直闪 CCD」选择光源、高光、旧背景网点与样片用途。分别展示新增、替换、移除和重新确认。切换完整／精简，核对当前正文与选中建议。确认弹窗包含对应创作、风格、正文模式和逐项差异。
3. 采用后选「指定妆服 Cosplay」，在同一草稿采用焦距。前次直闪仍保留，两次回执可分别展开。撤销第一份回执只恢复它涉及的模拟值，后续焦距仍在。
4. 将下次回执设为「结果未知」。确认后可换同一创作中的风格，或切到另一创作。回到原创作可查看原操作并核对。模拟核对第一次返回未确定，第二次返回实际模拟结果。如果创作回读先显示了关联回执，界面会标出原操作仍待核对。在结果未确定期间暂停该创作的新写入。
5. 设为「预览过期」后确认。此时显示过期和重预览按钮，保留尚可用的勾选。刷新后仍须重新确认。

## 验证

| 项目 | 检查 |
| --- | --- |
| 原工程 | #26 固定树 `npm run verify`，533/533。基于 dev 的交付分支 `npm run verify`，495/495。两者类型检查和构建均通过。 |
| FE03 类型和构建 | 独立 TypeScript 检查、esbuild 演示产物构建均通过。 |
| 模拟单测 8/8 | 四种变更与阻断、预览读而不写、跨风格连续采用、交集撤销阻断、上下文归属、按原操作核对和模拟防重、拒绝及过期。 |
| Chromium B01–B03 | 目录搜索、分类、收藏、空态，视觉说明与参考用途，四种变更和受限状态，两种正文，Esc 焦点及连点防重。 |
| Chromium B04–B06 | 换风格保留同一草稿、两份回执及其原模式、撤销保留无关项、换风格后按原操作核对未知结果。 |
| Chromium B07–B09 | 跨创作迟到回执隔离、衣装保护、过期与核对拒绝、375／570／970／1024／1440px 布局。窄窗按键跳转聚焦，宽窗三列，五档无横向溢出。 |

[浏览器结果](evidence/browser-results.json) 记录 Chromium 版本、测试场景、尺寸和网络／页面异常数。浏览器禁用网络并从临时文件加载合成演示。屏幕阅读器、真实扩展嵌入、多窗口持久化和正式服务待集成验收。

```powershell
$fe03 = 'collaboration/specifications/fe03-portrait-look'
npm.cmd exec -- tsc -p "$fe03/tsconfig.json"
node --import tsx --test "$fe03/test/mockAdapter.test.ts"
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node "$fe03/test/verify-browser.cjs"
```

Chromium 回归默认把结果及截图写入系统临时目录 `yingzuo-fe03-evidence`，也可传入输出目录。

## 截图

![桌面三栏与四类差异](evidence/desktop-review.png)

[逐项确认](evidence/confirmation.png) · [连续采用的回执](evidence/receipt-history.png) · [未知结果待核对](evidence/unknown-result.png) · [375px 正文与回执](evidence/narrow-preview.png)
