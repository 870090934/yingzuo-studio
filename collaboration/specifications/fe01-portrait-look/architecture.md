# FE01 · 前端架构勘察

工作台固定树 `409e7c39e34d990653bb12a5e8b753d386678f45`。以下「现状」来自该树。位置链接均固定到同一提交。源读、自动化浏览器观察与后续建议分别标明。

## 组件树

```text
src/ui/main.tsx
├─ App → ImagePreviewProvider → Workbench
│  ├─ 顶部导航／连接反馈／浮窗宿主交互
│  ├─ 创作区
│  │  ├─ 样片工具／PalettePanel／VariableFields／画面配方
│  │  ├─ ModificationEditor／PreserveEditor
│  │  ├─ GenerationReferences／人物卡下拉／身材模板
│  │  └─ PreparationControls／ProviderSwitch／生成动作栏
│  ├─ 右侧栏 StudioRail
│  │  ├─ TaskSummary／Queue
│  │  └─ RecentWorks
│  ├─ StudioDialog → Studio
│  └─ Modal（Workbench 的 DialogState）
│     ├─ VerticalConfigurator → 预设／参数分组／正文／ParameterDataEditor
│     │  ├─ CandidatePalette／ParameterHelp／ParameterReference／LightPlot
│     │  └─ StudioDialog → Studio（传入作用目标及允许的返回类型）
│     ├─ Characters／ReferencePicker／Templates／Settings
│     ├─ Assets → AssetDetail／LibraryPreview
│     ├─ Queue → JobDetail／AssetDetail／VisualAnalysis
│     └─ Continue／GenerationExtraPromptEditor
└─ tool=color-studio → Studio（单独窗口路径）
```

`main.tsx` 同时加载 `styles.css`、`vertical-configurator.css` 和 `color-studio/studio.css`。通用 UI 由 `common.tsx` 提供。扩展页面通过 `api.ts` 将操作交给 Chrome runtime。后台验证并写入，经状态刷新／广播回到界面。三栏在宽窗仍以现有工作台的「画面配方 · 生成参考 · 最近作品/队列」呈现。 [UI 入口](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/main.tsx) · [前端请求入口](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/api.ts)

## App.tsx 的现有职责

| 源位置 | 现有职责与依赖 | FE01 判断 |
| --- | --- | --- |
| 约 44–145 行 | 草稿归一、初始化 / 刷新、宿主消息、写入串行化、CAS 对照、本地编辑和远端冲突、通知、入口焦点 | 每个弹窗打开时应取得宿主提供的创作视图。原型独立持有模拟状态，集成时优先通过受控 props 接入。 |
| 约 146–190 行 | 导入 / 粘贴、换样片、勾选即保存、为加工参考槽选择历史结果及精确解绑 | 选择素材与允许它用于生成是两个动作。选用主样片和追加样片按槽位处理。保持这条入口链。 |
| 约 191–260 行 | Color Studio 会话、当前创作版本、颜色应用、S02 撤销，处理等待与晚到响应 | 现有模式可参考，颜色撤销语义属于 S02。PortraitLook 的跨所有者撤销由后台提供。 |
| 约 261–379 行 | 配方／身材模板选择、人员选择、输入掩码、提交前原因、确认输出／生成／一键生成、队列与草稿冲突 | Look 入口先做只读加载与差异预览。保留现有任务提交路径和历史回读。 |
| 约 380–517 行 | 组装主工作台、窄窗侧栏、弹窗分派与上下文返回 | 对后续独立入口优先考虑页面组件和宿主适配层。跨段落重构需单独审查。 |

[App.tsx](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/App.tsx)

## 主要界面与状态

| 界面 | 交互入口与归属 | 观察 |
| --- | --- | --- |
| 人物卡 | 导航与生成参考进入 `Characters`。当前卡、预览、参与生成的勾选分别表达；卡编辑独立保存。 | 实测空资料下打开与 Esc 关闭。正式集成需区分只取面部身份和显式采用的妆发、肤色与衣装。 |
| 样片与参考 | `ReferencePicker` 按样片／拆解／白模／线稿槽位支持上传、拖入、粘贴和资产选择。`GenerationReferences` 显示当前及历史参考、版本选择和参与状态。 | 实测样片选择弹窗。#26 的勾选即保存、原值和并发草稿由现有 App 及相应测试负责。入库、勾选、上传给通道按用途独立。 |
| 资产库 | `Assets` 过滤、网格/详情、回收及恢复视图状态；`AssetDetail` 可接续创作、设参考、进入三个色彩入口。 | 实测打开空资产库，Color Studio 脚本用合成图检查同名来源和回到资产详情。 |
| 队列 | `TaskSummary` 概况与待处理，`Queue` 列表与动作，`JobDetail` 独立呈现冻结结果和回执。 | 实测展开右栏、从侧栏进任务中心并 Esc 返回。进度、取消、待核对和真实完成以后台记录为准。 |
| 方案管理 | `Templates` 管理反推、生成、身材及摄影方案，支持导入审阅和旧版本只读；读入工作台经调用方显式采用。 | 实测打开方案库。S02 脚本实测六库摄影方案写回、旧模块恢复和显式重新采用。 |
| Color Studio | `StudioDialog` 从工作台、资产详情、配置器进入。另有 `studio.colors.open` 路径由后台复用独立窗。 | 浏览器复跑确认内嵌重复打开仅一层、独立窗复用、来源同步、失效窗重建、窄窗、参数预览与版本冲突。 |

Color Studio 在 `Studio` 管理当前来源、配色、调色、色库和应用面板。宿主传入版本、作用目标和允许采用的输出。`CreationBar` 展示本次创作预览，`LinkPanel` 处理配置器联动预览和确认。`Photo` 等子组件及 Worker 负责像素和分析。照片调色历史、配色编辑历史及工作台 S02 撤销各有作用域。脚本验证 Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y，文本编辑仍走浏览器原生撤销；Esc 按层关闭，未保存编辑有确认。 [Studio 入口](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/color-studio/Studio.tsx) · [独立窗所有者](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/background/index.ts#L129)

## 六套专业配置器

`VerticalConfigurator` 从内建库和用户库构建预设、分组与控件，调用共享 `effective`、`preview`、参数目录与锁工具。选择、收藏、显示模式和库编辑各按库维护，通过 `parameters.list/save` 持久化编辑器配置；点击「应用到本次生图」或追加才走工作台草稿写入。单库保存和本次应用是两类操作。 [配置器](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/VerticalConfigurator.tsx) · [参数目录](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/shared/parameter-catalog.ts)

Chromium 六库均实测按首条编号筛选、切换收藏、切换首个锁及完整／精简非空正文。下表字符数为干净浏览器资料夹的默认配置观察值。专业差异来自源读。

| 库 | 预设数 / 锁控件数 | 完整 / 精简字符 | 专业交互差异 |
| --- | --- | --- | --- |
| 光影照明 | 36 / 44 | 561 / 339 | 灯具分层、启用和排序，灯位图、EV、配色对象。照明模式可限制灯具操作。 |
| 肤质与体表材质 | 27 / 24 | 540 / 234 | 基础肤质和局部材质分层，材质层有区域及颜色，已选作用对象要显式。 |
| 女性身材 | 20 / 15 | 737 / 341 | 体型与骨架派生，另有身材模板路径。人物卡参与与采用体型是独立意图。 |
| 镜头变化 | 18 / 9 | 533 / 417 | 焦距、取景、机位与画幅。应用可能联动画幅，同一差异应让用户核查。 |
| 相机成像与画质 | 42 / 31 | 931 / 306 | 高光、噪点及色温，摄影调色可通过 Color Studio 返回；成像响应归画质。 |
| 专业摄影色彩 | 48 / 37 | 225 / 159 | 30 组、真实摄影/艺术美学两类、候选色板采用及工作台撤销。 |

通用三栏、搜索、收藏、解释、锁、预览和应用有复用价值。灯层、肤质层、身材派生、画幅联动、调色、候选色板继续由各专业拥有。六库浏览器实测约束见 [结果](evidence/baseline-browser-results.json)，48 套逐个实测和 S02 多窗口回归见 [基线摘要](evidence/baseline-regression-summary.json)。

## 问题与优先级

| 优先级 | 发现与证据 | 下一轮建议 |
| --- | --- | --- |
| P1 | **通用弹窗可访问名称和返回焦点缺失。** 五个主入口的可访问树均为无名称的 dialog，Esc 后焦点落在 BODY。源中有可见标题但没有 `aria-labelledby`。 [浏览器记录](evidence/baseline-browser-results.json) | 在通用弹窗层绑定标题和触发者，覆盖 Esc、按钮、二级弹窗和卸载。让 PortraitLook 的确认弹窗先用该行为验收。 |
| P1 | **窄窗预览操作链过长。** 同一摄影色彩默认布局在 1024×720 为三列；970×720 变单列，弹窗正文滚动高度 4880px。570×820 为 7240px，完整／精简正文在首屏外。375×800 窗宽无横向溢出。 [1024 界面](evidence/baseline-configurator-1024.png) · [570 界面](evidence/baseline-configurator-570.png) | 保留现有三列和单列降级。单列加区域导航，跳转应聚焦目标标题，保留查询、选中项和位置。原型已验证跳转。 |
| P1 · 集成门槛 | **确认不能沿用逐个应用。** 目前通用应用接收单个参数块，S02 有专门版本/撤销分支。#27 最新复审仍有最终正文裁决与授权状态的两项 P1 未关单。 [App 应用入口](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/src/ui/App.tsx#L505) · [最新独立复审](https://github.com/870090934/yingzuo-studio/pull/27#pullrequestreview-6062098416) | 多模块确认由后端返回整组权威结果；现有单库控制器保持所有权。 |
| P2 | **禁用和异步反馈分散。** 配置器警告走 `window.confirm` 和内联信息，工作台操作原因有 popover，Color Studio 管理局部提示和未保存确认。源码可观察三套反馈入口。 | 先规范可见原因、选择恢复和成功语义，再考虑公共状态组件。 |
| P2 | **样式存在多处继承与覆盖。** 同时使用全局 `.pc-*`、局部 `.vc-*`、`.cs-*`；工作台在 900px 切侧栏、由 creator 容器 660px 切创作单/双列，配置器用 970px、Color Studio 用 800px。 | 各入口以本身内容宽度与可操作性校验；整理语义 token 时维持现有视觉层级和适配，先检查截图再迁移。 |
| P3 | `App.tsx` 集中管理草稿、路由和右栏，同时复用多个独立组件。 | 后续优先规范入口 props、状态所有者和导航能力。大型拆分单独排期。 |

浏览器证据来自空白/合成测试资料，顶级扩展页面与 Color Studio 已验证。真实悬浮 iframe 的拖拽/跨网页回焦、系统级屏幕阅读器和生产 Chrome 用户资料没有纳入本轮运行验证。 [工作台截图](evidence/baseline-workbench.png) · [Color Studio 窄窗](evidence/baseline-color-studio-narrow.png)
