# P01/P02 React 外壳独立验收

运行代码位于 `src/ui/experience/`，导出 `ExperienceShell` 及受控 props。在隔离服务器即时打包真实 React 模块与主题 CSS。夹具仅提供明确标记的合成槽与回调，真实扩展入口、App 草稿、任务队列、资料和模型均不参与。外部请求或页面错误即失败。

~~~powershell
$env:PLAYWRIGHT_CORE='D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core'
$env:CHROMIUM_PATH='C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
npm run check
node collaboration/verification/full-experience-fe/verify-shell.mjs D:/YingzuoStudio/verification/full-experience-fe/shell-return
~~~

[机器回执](shell-browser.json)。Chromium 148.0.7778.96 通过八档宽度、容器比视口窄、五专业空间、主题切换、真实 DOM 焦点、各页面滚动宿主、人物／资产的承接意图、区域保留、按 scope 布局写回。原型回归仍单列。首次组件夹具发现子节点在首轮挂载的布局 effect 早于父滚动容器 ref，故壳先提交 scroll host，再挂载实际槽；同一 DOM 节点在之后切页持续。导航期间没有执行回调；只有明确点击才分派 `reverse.open`、`prepare`、`generate`、`pipeline`，分镜一键被传入的真实原因禁用。夹具调用仅记操作名。

## 接入

主开发在集成树从 `src/ui/experience/index.ts` 导入。CSS 在 `src/ui/main.tsx` 显式加载 `./experience/experience.css`。需要稳定 JSX 槽、App 现有回调、真实 `available/reason`、`generateLabel` 与受信独立界面门禁。资产接 `getScrollHost()`，进入语义由原 App `pageEntry` 提供。独立页和区域的 `returnToWorkbench()` 回到原触发点，触发点缺失时回工作台标题；`restoreFocus` 仍用于当前容器。原 App 通过 `onPageChange` 清除已消费的 `pageEntry`，导航不派发、授权或保存草稿。

应用接线、旧嵌入、配色工具、跨稿、锁、同原 attempt 和真实任务 P00/P13/P14 回归由联合树另行记录。本证据只用于技术切片，保持正式产品用例待验。
