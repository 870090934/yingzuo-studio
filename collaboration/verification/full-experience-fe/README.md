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

## 恢复开发后的前端联验

联合候选以 #117 的 `e1eb3a5` 加前端搜索焦点和作品检视增量构建，源码固定 `c17682394f31a05ec5e835584c250a8669d21bb9`。使用真实 App、后台 Worker 与隔离本机资料。作品、参考资料和任务历史来自测试专用资料；实际任务派发路径只走卸除 Native 权限、无网络的独立副本。阶段实测见 [浏览器回执](installed-c176823.json)。

~~~powershell
node collaboration/verification/full-experience-fe/verify-installed.mjs <隔离扩展目录> <独立证据目录> c17682394f31a05ec5e835584c250a8669d21bb9 --require-readable-references --surfaces --resumed --local-request
~~~

| 范围 | 实测 | 尚需验证或接入 |
| --- | --- | --- |
| P01/P02 | 深浅五宽和 40 次参考标签几何复跑；光标键导航、两组可改快捷定位、输入时保焦、原返回锚点、搜索、任务通知、参考选择器的无效混合拖放零写。生成快捷键默认关闭，启用只定位原按钮。 | 三种启动偏好、多草稿版本及跨窗口切稿需要权威草稿能力。其余精细拖放目标保持原入口。 |
| P06 | 常规/最大化共用同一手写稿；三个编辑页签，执行预检实际读取预算；局改原底图与原动作。 | 逐段原稿、自动块归属、锁与段级撤销依赖共享版本及写入协议；真实通道逐图回执未验证。 |
| P07 | 真实归档结构的合成记录验证单图/双图/网格、父作品、缺图、局改、原任务、隐藏待核对和进行中、两侧收起保持对照。修复复用相册在伸缩容器内首图无法点击。 | 实际远端取消和结果未知核对、正式选片、方案恢复差异及收费评片不在本机结论内。 |
| P09 | 独立专业库的搜索/空态、真实镜头配置器与工作台入口一致。目录筛选只用已注册库元数据；收藏、维护和采用沿既有属主。 | 新的跨库混合、扩展例图权利及独立试拍待相应宿主。 |
| P13 | 单一样片主控；正文显式排除与清空后重开；拆解、白模、线稿按型按源选择、取消零写和选择不自动发送；作品详情继续创作保留父作；两种普通生成供 JobManager 实际按输入掩码冻结。 | 保留旧嵌入入口和快捷默认。旧历史的所有组合、全通道执行证据和 VIKO 历史仍需各自核验。 |
| API 快速配置 | 从正常生成栏打开，使用已有 EvoLink 模型偏好，实际写入后回读。连接检查保持显式入口，本轮未运行。 | 真实登录、能力及扣费均未测试。 |

同源码 Node 24 类型检查、构建和定向 45/45 通过。两组本机生成任务只用于冻结快照取证，断开的 Codex 通道未发送模型请求，页面外联和异常均为零。

上述范围已在 #117 固定源码 `2cc59baf8c4aa211524f9328ff95574c7be6e810` 再跑一遍，开始前逐项比较 `src/`、`scripts/` 和 npm 清单与该固定提交一致。定向覆盖同时加入资产导入与引用保护，共 53/53。Chromium 的九组结果和两笔请求快照保持一致。此回执 SHA-256 为 `1fff0b99bdff59218122ce1f533a6d198fe5623a2f72e8b32a540cf1de94f907`。[联合候选独立回执](installed-2cc59ba.json)

### 固定联合版的系列与冻结方案

以 #117 `5da0f7d85c3a3c8ef3016fa25978b8ddc997aba1` 构建并逐项比对 `src/`、`scripts/` 和 npm 清单。浏览器实读版本为 `0.1.67.4`。在前述验收命令追加 `--series-and-freeze`。十二组通过，新增覆盖非空本机搜索一次 Esc 回原按钮、冻结方案与左右收起后原状态还原、丢入有效 PNG 与无效文本时整组零写，以及系列重排。分镜实际冻结在修订 2，仅有已选的第 2、3 镜，原镜头 ID 保持。两组单张依输入掩码分别冻结空正文和只有文字的请求。四笔本机任务均在无 Native 权限的断网副本中，真实模型请求、外联和页面异常均为零。

类型检查、构建及定向 70/70 通过，定向额外包括分镜与旧 App 测试。回执完整 SHA-256 为 `cb3ddf2d9076a1a895a152c8ae1cbedec9ce17a694a0254770ffd2d2ce8bd5e4`。[浏览器实测回执](installed-5da0f7d.json)
