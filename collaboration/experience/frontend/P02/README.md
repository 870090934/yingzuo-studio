# P02 四主页、常规五栏与专业空间

启动直进工作台。四主页面为「工作台／专业库／人物卡／我的资产」，设置、搜索、通知与账户是系统工具，独立专业页与全局导航层不同。仅工作台承载全局控制栏；原嵌入、网页悬浮、配色独立工具和资源入口保持既有行为。原稿及正在工作的原任务不因布局更换而重挂或取消。

## 页面与状态接缝

| 普通工作台固定顺序 | 专业最大化三栏 | 实际宿主 |
| --- | --- | --- |
| 导演 | 会话／当前对话／建议 | 原 `WorkbenchCreativeAgent`，受信权限沿 P05 |
| 参考素材 | 来源分类／可选图库／详情许可 | `GenerationReferences、ReferencePicker、Assets`；分类反推复用 #115 |
| 专业配置 | 专业导航／方案／参数说明 | `VerticalConfigurator、Templates、PortraitLookReadOnly` |
| 创作编辑 | 正文导航／本次正文／执行预览 | 原 App 正文、`PreserveEditor、ModificationEditor`，试算归原宿主 |
| 作品与任务 | 作品导航／作品主画布／冻结证明 | `StudioRail、Queue、JobDetail、AssetDetail` |

每个标题右上最大化，专业方式有五空间独立直切，Esc 或「返回常规」回选择当时触发点。失效触发点先回有资格的原标题，标题不可用时回工作台标题。所选素材、过滤、编辑、滚动、未确认输入保持在同一 App 或同一挂载区域。传递中的业务冲突交宿主，视图仍可读。保持已打开的原 Modal 高于区域导航，先由弹层消费 Esc。

布局以实际 CSS 可用宽度和容器身份为依据。工作台、系列轨道以及五个专业空间分别记忆，拖/键盘调宽、恢复预设、独立折叠可与其他区域业务并行。常规栏序固定。窗口不足以容纳测量出的最小可用宽度时收敛至多行、区域导航或窄窗堆叠；所有区域可达，禁页面横向溢出。负责人给出的 18/16/20/24/22 与 240/200/240/300/260 仅为草案，不能同时强行写成约束。原型的可拖最小值、1180/760/575 阈值只证明候选行为，应用定稿需验证多类型真实内容。作品区的左右栏可独立收起。系列的镜头选择继续由 App 与已有稳定 `shot.id` 管理；原型镜头名称不作真实记录。

## 组件出口和请求边界

计划在 `src/ui/experience/index.ts` 导出 `ExperienceShell` 与本页 [ExperienceShellProps](experience-contract.d.ts)。本目录类型用于审核，运行代码须经实际类型锁定后才放入 `src/ui/experience/`。App 已有的 JSX 通过稳定槽、现有动作回调进入壳，不能在壳中注册 RPC、写入业务存储或复制 `AppState`、草稿、任务队列。主体节点保持同一 React 位置，专业和常规只改布置。P00 负责最终唯一挂载；`main.tsx` 显式引入 scoped 样式，避免老 esbuild 测试因 `App.tsx` 导入 CSS 失败。

`ExperienceSurfaceContext` 向资产和人物组件提供稳定容器。独立资产页的滚动 host 必须能直接供旧回焦与 IntersectionObserver，`.modal-body` 只保留旧模态回退。人物卡区分 `browse` 和 `pickForWorkbench`，用户明确「用于创作」后走原 App 的选择语义与原触发点；沿同一卡 ID 和版本，无新权限。`pageEntry.origin` 仅用于返回焦点。设置类平铺或打开原 Modal，资产/专业库内部查询不挂执行控制栏。P06 尚无逐段归属、P07 尚无新通道逐附件执行证据，真实缺口显示原因。[原资产人物包](https://github.com/870090934/yingzuo-studio/tree/8b1fdd0d8d08ae80425f7114be51409f4336acfa/collaboration/experience/assets)

| 操作 | 原回调或数据 | 处理 |
| --- | --- | --- |
| 确认输出 | `submit('prepare')`、现有 `currentOutputs()` | 只加工，延续 `job.prepare(generateAfter:false)` |
| 一键生成 | `submit('pipeline')` | 普通先加工后生成。当前分镜禁用，保留门禁和提示 |
| 生成／拍一套 | `submit('generate', shotId?)` | 已就绪→原 Job；原 Look 和艺术确认继续生效 |
| 反推加工快捷 | App 打开 `dialog.kind='category-reverse'` | 参考区、底栏同一面板。打开、勾选和关闭不派发。保留原反推设置 |
| 预览／任务入口 | 原 `agent.budget`、`openJob/openAsset`、原配置器 | 原业务回调，壳只定位；当前试算、冻结选图、同原尝试证据分开 |
| 样片/资料/旧稿 | `selectManualReference`、`DraftStore.save(expected)`、同一 `App` | 应用、局改、撤销仍走真实主管。多稿目录/CAS 尚缺，不能作试装已支持 |

全局搜索和通知首片只绑定已权威且获准的投影。找不到或撤权后不得自动用旧数据替代。任务栏写“进行中”的范围沿实际状态，冻结未知只按原号核对。布局偏好不产生批准，也不恢复过期授权。

[原型](../prototype/index.html) · [产品验收](../acceptance.csv)
