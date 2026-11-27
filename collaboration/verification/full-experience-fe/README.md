# P01/P02 React 外壳独立验收

运行代码位于 `src/ui/experience/`，导出 `ExperienceShell` 及受控 props。在隔离服务器即时打包真实 React 模块与主题 CSS。夹具仅提供明确标记的合成槽与回调，真实扩展入口、App 草稿、任务队列、资料和模型均不参与。外部请求或页面错误即失败。

~~~powershell
$env:PLAYWRIGHT_CORE='D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core'
$env:CHROMIUM_PATH='C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
npm run check
node collaboration/verification/full-experience-fe/verify-shell.mjs D:/YingzuoStudio/verification/full-experience-fe/shell-pointer
~~~

[机器回执](shell-browser.json)。Chromium 148.0.7778.96 通过八档宽度、容器比视口窄、五专业空间、主题切换、真实 DOM 焦点、各页面滚动宿主、人物／资产的承接意图、区域保留、按 scope 布局写回。原型回归仍单列。首次组件夹具发现子节点在首轮挂载的布局 effect 早于父滚动容器 ref，故壳先提交 scroll host，再挂载实际槽；同一 DOM 节点在之后切页持续。导航期间没有执行回调；只有明确点击才分派 `reverse.open`、`prepare`、`generate`、`pipeline`，分镜一键被传入的真实原因禁用。夹具调用仅记操作名。

## 接入

主开发在集成树从 `src/ui/experience/index.ts` 导入。CSS 在 `src/ui/main.tsx` 显式加载 `./experience/experience.css`。需要稳定 JSX 槽、App 现有回调、真实 `available/reason`、`generateLabel` 与受信独立界面门禁。资产接 `getScrollHost()`，进入语义由原 App `pageEntry` 提供。独立页和区域的 `returnToWorkbench()` 回到原触发点，触发点缺失时回工作台标题；`restoreFocus` 仍用于当前容器。原 App 通过 `onPageChange` 清除已消费的 `pageEntry`，导航不派发、授权或保存草稿。

## 正常独立扩展复验

联合树 #117 `03984c3f622e2ad0d00f306b8c566901092ada7c` 的 49 文件隔离制品逐件核对后加载到新 Chromium 资料。实际 `index.html?standalone=1` 通过四主页、五栏专业切换、Esc 回焦、五宽页面无横向滚动、原分类反推和设置弹窗。资产和人物选择入口关闭时回原触发器，导航阶段 Draft/Job/Creation 与基线一致。明确选择不同的合成样片后，权威稿按原动作更新 sourceId，没有新增任务或作品。使用合成资料，页面外联和错误均为零。[03984c3 回执](installed-03984c3.json)

该版本 1440px 的参考区仍有局部问题。四个参考槽各 36px，文字/复选框宽 60px；深色下旧参考槽仍用浅背景，继承浅字，存在低对比。页面整体无溢出的结果不能覆盖这个控件问题。已报主开发核对 `src/ui/experience-host.css`。当前 App 的五空间接了原业务中央内容，所有可选左右槽的产品内容、跨稿、锁、同原 attempt 与新规范迁移继续待验。

从联合只读制品复验时，先用原 `build-category-reverse-fixture.mjs` 生成通信受限的独立副本，再从前端工作树执行：

~~~powershell
node collaboration/verification/full-experience-fe/verify-installed.mjs <隔离扩展目录> <独立证据目录> <联合源码完整SHA>
~~~

### 双修复验

联合树 #117 `a6371f54247d07beb4a31a10656ec6aeed0848f3` 同一隔离制品的 49 个文件逐件核对 SHA-256，扩展实读为 `0.1.67.4`，Chromium `148.0.7778.96`。以 `--require-readable-references` 追加检查 375、570、970、1024、1440px 下深浅两种主题的样片、拆解、白模和线稿参考。40 处标签全部落在各自卡片内，五档均无页面横向滚动。1440px 参考卡实际宽 102px，标签宽 60px。深色最低对比度 11.96∶1，浅色最低 13.22∶1。真实资产与人物入口取消回焦、草稿保留、显式选样片、底栏只打开原分类反推面板一并复跑。外部请求和页面错误均为零。[a6371f5 回执与制品散列](installed-a6371f5.json)

脚本仅接受前端专用验收根内、已去除 Native Messaging、确认合成通道标识的副本。回执会单独记录实际脚本、worker、manifest 哈希。截图是实际扩展和合成资料，产品真实模型验收、当前个人浏览器、安装均不在这份证据中。
